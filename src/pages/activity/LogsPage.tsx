import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormSelect } from "../../components/forms/FormSelect";
import { PageHeader } from "../../components/shared/PageHeader";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../providers/AuthProvider";

const pageSize = 30;
const timestamp = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });

const actionLabels = {
  added: "Added",
  updated: "Updated",
  deleted: "Removed",
  restored: "Restored",
};

const actionOptions = [
  { value: "", label: "All actions" },
  ...Object.entries(actionLabels).map(([value, label]) => ({ value, label })),
];

const entityLabels: Record<string, string> = {
  members: "member",
  products: "product",
  product_categories: "product category",
  product_batch: "inventory batch",
  locations: "location",
  technician: "technician",
  transactions: "transaction",
  transaction_items: "transaction item",
  ai_record: "artificial insemination record for animal",
  users: "user account",
};

const fieldLabels: Record<string, string> = {
  assigned_area: "assigned area",
  batch_code: "batch code",
  batch_id: "inventory batch",
  cost_per_unit: "cost per unit",
  credit_limit: "credit limit",
  expiry_date: "expiry date",
  is_active: "account status",
  location_id: "storage location",
  manufacture_date: "manufacture date",
  member_id: "member",
  member_name: "member name",
  mobile: "mobile number",
  outstanding_amount: "outstanding balance",
  payment_type: "payment method",
  product_category: "category",
  product_id: "product",
  quantity: "quantity",
  rate: "price per unit",
  share_count: "number of shares",
  technician_id: "technician",
  total_amount: "transaction amount",
};

const list = new Intl.ListFormat("en-IN");

const formatChanges = (fields: string[]) => list.format(
  fields
    .filter((field) => field !== "updated_at")
    .map((field) => fieldLabels[field] ?? field.replaceAll("_", " ")),
);

export const LogsPage = () => {
  const { user } = useAuth();
  const [action, setAction] = useState("");
  const [history, setHistory] = useState<number[]>([]);
  const cursor = history.at(-1);

  const { data = [], isPending, error, refetch } = useQuery({
    queryKey: ["activity-logs", user?.id, action, cursor],
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const role = session?.user.app_metadata.role;
      if (typeof role !== "string" || role.trim().toUpperCase() !== "ADMIN") {
        throw new Error("Your account needs administrator access to view the logs.");
      }

      let query = supabase
        .from("activity_logs")
        .select("id, occurred_at, actor_id, actor_email, actor_name, action, entity, record_label, record_name, changed_fields")
        .order("id", { ascending: false })
        .limit(pageSize + 1);
      if (action) query = query.eq("action", action);
      if (cursor !== undefined) query = query.lt("id", cursor);

      const { data, error } = await query;
      if (error) throw new Error("Could not load recent activity. Try refreshing the page.");
      return data;
    },
    retry: false,
  });
  const entries = data.slice(0, pageSize);

  return (
    <div className="space-y-6">
      <PageHeader title="Logs" description="See what changed, who did it, and when." />
      <div className="card space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-48">
            <FormSelect
              aria-label="Filter activity by action"
              options={actionOptions}
              value={action}
              onChange={(event) => {
                setAction(event.target.value);
                setHistory([]);
              }}
            />
          </div>
          <button type="button" className="btn-secondary" onClick={() => void refetch()}>
            Refresh
          </button>
        </div>

        {isPending && <p role="status" className="py-6 text-sm text-text-secondary">Loading activity…</p>}
        {error && <p role="alert" className="text-sm text-danger">{error.message}</p>}
        {!isPending && !error && !entries.length && (
          <p className="py-6 text-sm text-text-secondary">No activity matches this filter.</p>
        )}
        {entries.length > 0 && (
          <ol className="divide-y divide-border border-y border-border">
            {entries.map((entry) => {
              const action = actionLabels[entry.action as keyof typeof actionLabels];
              const entity = entityLabels[entry.entity] ?? "record";
              const storedReference = entry.record_label as string | null;
              const readableReference = storedReference && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(storedReference)
                ? storedReference
                : null;
              const name = entry.record_name || readableReference;
              const reference = entry.record_name && readableReference !== entry.record_name
                ? readableReference
                : null;
              const actor = entry.actor_name || entry.actor_email || (entry.actor_id ? "Staff account" : "System");
              const email = entry.actor_name ? entry.actor_email : null;
              const changes = entry.action === "updated" ? formatChanges(entry.changed_fields) : "";
              return (
                <li key={entry.id} className="flex flex-col gap-2 py-4 text-sm sm:flex-row sm:justify-between sm:gap-6">
                  <div className="min-w-0 break-words">
                    <p className="font-semibold text-text">
                      {action} {entity}{name && <> <span>{name}</span></>}
                      {reference && <span className="font-normal text-text-secondary"> ({reference})</span>}
                    </p>
                    {changes && <p className="mt-1 text-text-secondary">Changed {changes}.</p>}
                    <p className="mt-1 text-text-secondary">By {actor}{email && <> ({email})</>}</p>
                  </div>
                  <time dateTime={entry.occurred_at} className="shrink-0 text-text-secondary">
                    {timestamp.format(new Date(entry.occurred_at))}
                  </time>
                </li>
              );
            })}
          </ol>
        )}
        {(history.length > 0 || data.length > pageSize) && (
          <div className="flex items-center justify-end gap-3">
            <button type="button" className="btn-secondary" disabled={!history.length} onClick={() => setHistory(history.slice(0, -1))}>
              Previous
            </button>
            <span className="text-sm text-text-secondary">Page {history.length + 1}</span>
            <button type="button" className="btn-secondary" disabled={data.length <= pageSize} onClick={() => setHistory([...history, entries[entries.length - 1].id])}>
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
