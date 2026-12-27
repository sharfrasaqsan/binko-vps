import {
  formatAdminDate,
  type AdminOrderDoc,
} from "@/components/admin/types";

interface OrderHistoryListProps {
  recentOrders: AdminOrderDoc[];
  history: AdminOrderDoc[];
}

function statusPillClass(status: string | undefined): string {
  switch (status) {
    case "completed":
      return "bg-teal-soft text-teal-text";
    case "approved":
    case "processing":
      return "bg-brand-soft text-brand-text";
    case "rejected":
    case "failed":
      return "bg-danger-soft text-danger-text";
    default:
      return "bg-surface-subtle text-muted";
  }
}

export function OrderHistoryList({
  recentOrders,
  history,
}: OrderHistoryListProps) {
  return (
    <div className="space-y-5">
      {recentOrders.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Recent orders ({recentOrders.length})
          </h2>
          {recentOrders.map((order) => (
            <div
              key={order.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 text-xs shadow-sm"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold text-foreground">
                  {order.customerName || order.customerEmail || order.id}
                </p>
                <p className="mt-0.5 text-muted">
                  {order.planId} · {order.months}m ·{" "}
                  {order.devices === 2 ? 2 : 1} conn
                  {typeof order.amount === "number"
                    ? ` · Rs ${order.amount}`
                    : ""}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 font-medium ${statusPillClass(
                  order.status
                )}`}
              >
                {order.status}
              </span>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Order history ({history.length})
        </h2>
        {history.length === 0 ? (
          <div className="rounded-2xl border border-border bg-surface p-5 text-sm text-muted">
            No completed orders in history yet.
          </div>
        ) : (
          history.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 text-xs shadow-sm"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold text-foreground">
                  {item.customerName || item.customerEmail || item.uid || item.id}
                </p>
                <p className="mt-0.5 text-muted">
                  {item.planId} · {item.months}m · {item.devices === 2 ? 2 : 1}{" "}
                  conn
                  {typeof item.amount === "number"
                    ? ` · Rs ${item.amount}`
                    : ""}{" "}
                  · {formatAdminDate(item.completedAt ?? item.createdAt)}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 font-medium ${statusPillClass(
                  item.status ?? "completed"
                )}`}
              >
                {item.status ?? "completed"}
              </span>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
