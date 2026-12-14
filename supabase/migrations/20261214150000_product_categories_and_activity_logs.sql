begin;

create table if not exists public.product_categories (
  name text primary key check (char_length(name) between 1 and 100 and name = btrim(name))
);

create unique index if not exists product_categories_name_lower_idx
  on public.product_categories (lower(name));

-- Keep the categories already in use and provide defaults for new installations.
insert into public.product_categories (name)
select distinct on (lower(btrim(product_category::text))) btrim(product_category::text)
from public.products
where char_length(btrim(product_category::text)) between 1 and 100
order by lower(btrim(product_category::text)), btrim(product_category::text)
on conflict do nothing;

insert into public.product_categories (name)
values ('Feed'), ('Mineral Mixture'), ('Semen')
on conflict do nothing;

alter table public.product_categories enable row level security;
revoke all on public.product_categories from anon, authenticated;
grant select, insert on public.product_categories to authenticated;

drop policy if exists "Read product categories" on public.product_categories;
create policy "Read product categories" on public.product_categories
  for select to authenticated using (true);

-- Authorize privileged operations with server-controlled metadata.
drop policy if exists "Admins add product categories" on public.product_categories;
create policy "Admins add product categories" on public.product_categories
  for insert to authenticated
  with check (upper(btrim(auth.jwt() -> 'app_metadata' ->> 'role')) = 'ADMIN');

create table if not exists public.activity_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default clock_timestamp(),
  actor_id uuid,
  actor_email text,
  action text not null check (action in ('added', 'updated', 'deleted', 'restored')),
  entity text not null,
  record_id text not null,
  record_label text,
  changed_fields text[] not null default '{}'
);

create index if not exists activity_logs_action_id_idx
  on public.activity_logs (action, id desc);

alter table public.activity_logs enable row level security;
revoke all on public.activity_logs from anon, authenticated;
grant select on public.activity_logs to authenticated;

drop policy if exists "Admins read activity logs" on public.activity_logs;
create policy "Admins read activity logs" on public.activity_logs
  for select to authenticated
  using (upper(btrim(auth.jwt() -> 'app_metadata' ->> 'role')) = 'ADMIN');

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
  log_action text;
  changes text[] := '{}';
begin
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
      or (old_row ->> 'is_active' is distinct from 'false' and new_row ->> 'is_active' = 'false') then
      log_action := 'deleted';
    elsif (old_row ->> 'deleted_at' is not null and new_row ->> 'deleted_at' is null)
      or (old_row ->> 'is_active' = 'false' and new_row ->> 'is_active' = 'true') then
      log_action := 'restored';
    else
      log_action := 'updated';
    end if;
  end if;

  insert into public.activity_logs (actor_id, actor_email, action, entity, record_id, record_label, changed_fields)
  values (auth.uid(), auth.jwt() ->> 'email', log_action, tg_table_name,
          coalesce(record_row ->> tg_argv[0], record_row ->> 'id'), record_row ->> tg_argv[1], changes);

  return null;
end;
$$;

revoke all on function public.capture_entity_activity() from public, anon, authenticated;

do $$
declare
  target record;
begin
  for target in
    select * from (values
      ('members', 'member_id', 'member_code'),
      ('products', 'product_id', 'product_code'),
      ('product_categories', 'name', 'name'),
      ('product_batch', 'batch_id', 'batch_code'),
      ('locations', 'location_id', 'location_code'),
      ('technician', 'technician_id', 'technician_code'),
      ('transactions', 'transaction_id', 'transaction_code'),
      ('transaction_items', 'transaction_item_id', 'transaction_id'),
      ('ai_record', 'ai_record_id', 'animal_id'),
      ('users', 'user_id', 'name')
    ) as tables(table_name, id_column, label_column)
  loop
    if to_regclass(format('public.%I', target.table_name)) is not null then
      execute format('drop trigger if exists audit_activity on public.%I', target.table_name);
      execute format(
        'create trigger audit_activity after insert or update or delete on public.%I
         for each row execute function public.capture_entity_activity(%L, %L)',
        target.table_name, target.id_column, target.label_column
      );
    end if;
  end loop;
end;
$$;

commit;
