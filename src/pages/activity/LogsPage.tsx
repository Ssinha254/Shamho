import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormSelect } from "../../components/forms/FormSelect";
import { LoadingSkeleton } from "../../components/shared/LoadingSkeleton";
import { PageHeader } from "../../components/shared/PageHeader";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../providers/AuthProvider";

const pageSize = 30;
const timestamp = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "medium" });

const actionOptions = [
  { value: "", label: "All actions" },
  { value: "added", label: "Added" },
  { value: "updated", label: "Updated" },
  { value: "deleted", label: "Deleted" },
  { value: "restored", label: "Restored" },
];

const entityLabels: Record<string, string> = {
  members: "Member",
  products: "Product",
  product_categories: "Product category",
  product_batch: "Inventory batch",
  locations: "Location",
  technician: "Technician",
  transactions: "Transaction",
  transaction_items: "Transaction item",
  ai_record: "AI record",
  users: "User",
};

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
        throw new Error("Logs require the ADMIN role in Supabase app metadata.");
      }

      let query = supabase
        .from("activity_logs")
        .select("id, occurred_at, actor_id, actor_email, action, entity, record_id, record_label, changed_fields")
        .order("id", { ascending: false })
        .limit(pageSize + 1);
      if (action) query = query.eq("action", action);
      if (cursor !== undefined) query = query.lt("id", cursor);

      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return data;
    },
    retry: false,
  });
  const entries = data.slice(0, pageSize);

  return (
    <div className="space-y-6">
      <PageHeader title="Logs" description="Record additions, updates, deletions, and restorations." />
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

        {isPending && <LoadingSkeleton type="table" count={5} />}
        {error && <p role="alert" className="text-sm text-danger">Could not load logs. {error.message}</p>}
        {!isPending && !error && !entries.length && (
          <p className="py-6 text-sm text-text-secondary">No matching activity has been recorded.</p>
        )}
        {entries.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-text-secondary">
                <tr className="border-b border-border">
                  {["Time", "Action", "Record", "Actor", "Changed fields"].map((heading) => (
                    <th key={heading} scope="col" className="px-3 py-2">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} className="border-b border-border align-top">
                    <td className="whitespace-nowrap px-3 py-3">
                      <time dateTime={entry.occurred_at}>{timestamp.format(new Date(entry.occurred_at))}</time>
                    </td>
                    <td className="px-3 py-3 capitalize">{entry.action}</td>
                    <td className="px-3 py-3">
                      <p className="font-medium">{entityLabels[entry.entity] ?? entry.entity}</p>
                      <p className="break-all text-text-secondary" title={entry.record_id}>
                        {entry.record_label || entry.record_id}
                      </p>
                    </td>
                    <td className="break-all px-3 py-3">{entry.actor_email || entry.actor_id || "System"}</td>
                    <td className="px-3 py-3 text-text-secondary">
                      {entry.changed_fields.map((field: string) => field.replaceAll("_", " ")).join(", ") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
