import type { OrderDoc, OrderStatus } from "@/components/plans/types";

interface OrderStatusCardProps {
  order: OrderDoc;
  hasOpenOrder: boolean;
}

function getOrderStatusStyle(status: OrderStatus | undefined): {
  label: string;
  badgeClass: string;
  description: string;
} {
  switch (status) {
    case "pending":
      return {
        label: "Pending review",
        badgeClass: "bg-amber-soft text-amber-text",
        description:
          "Your payment slip was received and is waiting for owner approval.",
      };
    case "approved":
      return {
        label: "Approved",
        badgeClass: "bg-brand-soft text-brand-text",
        description:
          "Your order is approved and queued for activation on the server.",
      };
    case "processing":
      return {
        label: "Processing",
        badgeClass: "bg-brand-soft text-brand-text",
        description: "Activating your plan now. This usually takes a minute.",
      };
    case "completed":
      return {
        label: "Completed",
        badgeClass: "bg-teal-soft text-teal-text",
        description: "Your plan is active. Check the dashboard for your usage.",
      };
    case "rejected":
      return {
        label: "Rejected",
        badgeClass: "bg-danger-soft text-danger-text",
        description:
          "Your previous order was rejected. You can submit a new order below.",
      };
    case "failed":
      return {
        label: "Failed",
        badgeClass: "bg-danger-soft text-danger-text",
        description:
          "Activation encountered an error. Please contact the administrator.",
      };
    default:
      return {
        label: "Unknown",
        badgeClass: "bg-surface-subtle text-muted",
        description: "Order status is unavailable.",
      };
  }
}

export function OrderStatusCard({ order, hasOpenOrder }: OrderStatusCardProps) {
  const style = getOrderStatusStyle(order.status);

  return (
    <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Current order</h2>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${style.badgeClass}`}
        >
          {style.label}
        </span>
      </div>
      <p className="mt-2 text-sm text-muted">{style.description}</p>
      <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3 text-xs">
        <div>
          <dt className="text-muted">Plan</dt>
          <dd className="font-medium text-foreground">
            {order.planId ?? "—"} · {order.months ?? "—"}{" "}
            {order.months === 1 ? "month" : "months"} ·{" "}
            {order.devices === 2 ? "2 connections" : "1 connection"}
          </dd>
        </div>
        {typeof order.amount === "number" && (
          <div>
            <dt className="text-muted">Amount</dt>
            <dd className="font-medium tabular-nums text-foreground">
              Rs {order.amount}
            </dd>
          </div>
        )}
      </dl>
      {order.error && (
        <div
          role="alert"
          className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger-text"
        >
          {order.error}
        </div>
      )}
      {hasOpenOrder && (
        <p className="mt-3 text-xs font-medium text-muted">
          You cannot place another order while this order is open.
        </p>
      )}
    </section>
  );
}
