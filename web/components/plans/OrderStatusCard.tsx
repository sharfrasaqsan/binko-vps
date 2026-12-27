import {
  formatOrderSummary,
  type OrderDoc,
  type OrderStatus,
} from "@/components/plans/types";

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
  const trimmedError = order.error?.trim() ?? "";
  const rejectionReason =
    order.status === "rejected"
      ? trimmedError && trimmedError !== "Rejected by owner."
        ? trimmedError
        : "Payment could not be verified. Please check the transfer amount and upload a clear payment slip, or contact support."
      : trimmedError || null;

  const isInProgress =
    order.status === "pending" ||
    order.status === "approved" ||
    order.status === "processing";

  return (
    <section className="animate-fade-up overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
      {isInProgress && (
        <div
          className="h-1 w-full overflow-hidden bg-surface-subtle"
          aria-hidden="true"
        >
          <div
            className={`animate-indeterminate h-full w-2/5 rounded-full motion-reduce:animate-none ${
              order.status === "pending" ? "bg-amber" : "bg-brand"
            }`}
          />
        </div>
      )}
      <div className="p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Current order
          </h2>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${style.badgeClass}`}
          >
            {isInProgress && (
              <svg
                viewBox="0 0 16 16"
                className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="8"
                  cy="8"
                  r="6"
                  stroke="currentColor"
                  strokeOpacity="0.25"
                  strokeWidth="2"
                />
                <path
                  d="M14 8a6 6 0 0 0-6-6"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            )}
            {style.label}
          </span>
        </div>
        <p className="mt-2 text-sm text-muted">{style.description}</p>
        <dl className="mt-3 flex flex-wrap items-start justify-between gap-4 border-t border-border pt-3 text-xs">
          <div className="min-w-0 flex-1">
            <dt className="text-muted">Plan</dt>
            <dd className="mt-0.5 font-medium text-foreground">
              {formatOrderSummary(order.planId, order.months, order.devices)}
            </dd>
          </div>
          {typeof order.amount === "number" && (
            <div className="shrink-0 text-right">
              <dt className="text-muted">Amount</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                Rs {order.amount}
              </dd>
            </div>
          )}
        </dl>
        {rejectionReason && (
          <div
            role="alert"
            className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger-text"
          >
            <span className="font-semibold">Reason: </span>
            {rejectionReason}
          </div>
        )}
        {hasOpenOrder && (
          <p className="mt-3 text-xs font-medium text-muted">
            You cannot place another order while this order is open.
          </p>
        )}
      </div>
    </section>
  );
}
