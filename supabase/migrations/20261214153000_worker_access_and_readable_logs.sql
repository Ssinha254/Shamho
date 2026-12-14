begin;

alter table public.activity_logs
  add column if not exists actor_name text,
  add column if not exists record_name text;

create or replace function public.is_shamho_worker()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(upper(btrim(auth.jwt() -> 'app_metadata' ->> 'role')) = 'WORKER', false);
$$;

create or replace function public.capture_entity_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_row jsonb;
  new_row jsonb;
  record_row jsonb;
  display_reference text;
  log_action text;
  changes text[] := '{}';
begin
  -- Also cover writes performed inside a security-definer business function.
  if public.is_shamho_worker() and tg_table_name not in ('members', 'product_batch') then
    raise insufficient_privilege using message = 'Workers can only change members and inventory.';
  end if;

  if tg_op = 'INSERT' then
    record_row := to_jsonb(new);
    log_action := 'added';
  elsif tg_op = 'DELETE' then
    record_row := to_jsonb(old);
    log_action := 'deleted';
  else
    old_row := to_jsonb(old);
    new_row := to_jsonb(new);
    record_row := new_row;
    select coalesce(array_agg(field order by field), '{}') into changes
    from jsonb_object_keys(new_row) as fields(field)
    where (old_row -> field) is distinct from (new_row -> field);

    if cardinality(changes) = 0 then
      return null;
    end if;

    if (old_row ->> 'deleted_at' is null and new_row ->> 'deleted_at' is not null)
      or (old_row ->> 'is_active' is distinct from 'false' and new_row ->> 'is_active' = 'false')
      or (tg_table_name = 'product_batch' and old_row ->> 'status' is distinct from 'DELETED'
          and new_row ->> 'status' = 'DELETED') then
      log_action := 'deleted';
    elsif (old_row ->> 'deleted_at' is not null and new_row ->> 'deleted_at' is null)
      or (old_row ->> 'is_active' = 'false' and new_row ->> 'is_active' = 'true')
      or (tg_table_name = 'product_batch' and old_row ->> 'status' = 'DELETED'
          and new_row ->> 'status' is distinct from 'DELETED') then
      log_action := 'restored';
    else
      log_action := 'updated';
    end if;
  end if;

  display_reference := record_row ->> tg_argv[1];
  if tg_table_name = 'transaction_items' then
    select transaction_code into display_reference from public.transactions
    where transaction_id = case when tg_op = 'DELETE' then old.transaction_id else new.transaction_id end;
  end if;

  insert into public.activity_logs (
    actor_id, actor_email, actor_name, action, entity, record_id, record_label, record_name, changed_fields
  )
  values (
    auth.uid(), auth.jwt() ->> 'email',
    coalesce(nullif(btrim(auth.jwt() -> 'user_metadata' ->> 'full_name'), ''),
             nullif(btrim(auth.jwt() -> 'user_metadata' ->> 'name'), '')),
    log_action, tg_table_name,
    coalesce(record_row ->> tg_argv[0], record_row ->> 'id'), display_reference,
    coalesce(record_row ->> 'member_name', record_row ->> 'product_name',
             record_row ->> 'technician_name', record_row ->> 'name'), changes
  );

  return null;
end;
$$;

revoke all on function public.capture_entity_activity() from public, anon, authenticated;

-- Give workers access through RLS even on installations with admin-only policies.
do $$
declare
  table_name text;
begin
  foreach table_name in array array['members', 'product_batch', 'products', 'locations']
  loop
    if to_regclass(format('public.%I', table_name)) is null then
      continue;
    end if;

    execute format('drop policy if exists "Worker operations" on public.%I', table_name);
    if table_name in ('members', 'product_batch') then
      execute format(
        'create policy "Worker operations" on public.%I for all to authenticated
         using (public.is_shamho_worker()) with check (public.is_shamho_worker())',
        table_name
      );
    else
      execute format(
        'create policy "Worker operations" on public.%I for select to authenticated
         using (public.is_shamho_worker())',
        table_name
      );
    end if;
  end loop;
end;
$$;

-- Restrict direct reads of unrelated records as well as the browser routes.
do $$
declare
  target record;
  definition text;
begin
  for target in
    select relname, relrowsecurity from pg_class
    where relnamespace = 'public'::regnamespace and relkind in ('r', 'p')
      and relname in ('transactions', 'transaction_items', 'technician', 'ai_record', 'users', 'product_categories')
  loop
    if not target.relrowsecurity then
      -- Preserve the access provided by existing SQL grants for other roles.
      execute format(
        'create policy "Existing grant access" on public.%I for all using (true) with check (true)',
        target.relname
      );
      execute format('alter table public.%I enable row level security', target.relname);
    end if;

    execute format('drop policy if exists "Limit worker records" on public.%I', target.relname);
    execute format(
      'create policy "Limit worker records" on public.%I as restrictive for all to authenticated
       using (not public.is_shamho_worker()) with check (not public.is_shamho_worker())',
      target.relname
    );
  end loop;

  -- Most existing views run with the owner's permissions. Keep current view options and grants.
  for target in
    select oid, relname from pg_class
    where relnamespace = 'public'::regnamespace and relkind = 'v'
      and relname in ('transaction_detail_view', 'ai_analytics_view')
  loop
    definition := rtrim(pg_get_viewdef(target.oid), E';\n ');
    if position('is_shamho_worker()' in definition) = 0 then
      execute format(
        'create or replace view public.%I as
         select * from (%s) as existing_records where not public.is_shamho_worker()',
        target.relname, definition
      );
    end if;
  end loop;
end;
$$;

commit;
