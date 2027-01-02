import Link from "next/link";
import {
  formatOrderSummary,
  type OrderDoc,
  type OrderStatus,
} from "@/components/plans/types";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const FIVE_MINUTES_MS = 5 * 60 * 1000;

export function isDismissibleOrderStatus(status: OrderStatus | undefined): boolean {
  return status === "completed" || status === "rejected" || status === "failed";
}

export function shouldShowClosedOrder(
  order: OrderDoc,
  allOrders: OrderDoc[],
  dismissedIds: string[],
  nowMs: number | null
): boolean {
  if (order.id && dismissedIds.includes(order.id)) return false;
  const createdMs = order.createdAt?.toMillis?.() ?? 0;

  if (order.status === "rejected") {
    const rejectedMs =
      order.rejectedAt?.toMillis?.() ??
      order.updatedAt?.toMillis?.() ??
      createdMs;
    if (nowMs !== null && rejectedMs > 0 && nowMs - rejectedMs > FIVE_MINUTES_MS) {
      return false;
    }
  } else if (nowMs !== null && createdMs > 0 && nowMs - createdMs > SEVEN_DAYS_MS) {
    return false;
  }

  const hasNewerOrder = allOrders.some(
    (other) =>
      other.id !== order.id &&
      (other.createdAt?.toMillis?.() ?? 0) > createdMs
  );
  return !hasNewerOrder;
}

interface OrderStatusCardProps {
  order: OrderDoc;
  planGb?: number;
  onDismiss?: () => void;
}

function getOrderStatusStyle(status: OrderStatus | undefined): {
  label: string;
  badgeClass: string;
  description: string;
  stepIndex: number;
} {
  switch (status) {
    case "pending":
      return {
        label: "Pending review",
        badgeClass: "bg-amber-soft text-amber-text",
        description:
          "Your payment slip was received and is waiting for owner approval.",
        stepIndex: 0,
      };
    case "approved":
      return {
        label: "Approved",
        badgeClass: "bg-brand-soft text-brand-text",
        description:
          "Your order is approved and queued for activation on the server.",
        stepIndex: 1,
      };
    case "processing":
      return {
        label: "Building server",
        badgeClass: "bg-brand-soft text-brand-text",
        description:
          "Creating your encrypted VPN profile on the server. This takes a moment.",
        stepIndex: 2,
      };
    case "completed":
      return {
        label: "Server ready",
        badgeClass: "bg-teal-soft text-teal-text",
        description:
          "Your VPN server account is ready! Open your Dashboard to copy your link.",
        stepIndex: 3,
      };
    case "rejected":
      return {
        label: "Rejected",
        badgeClass: "bg-danger-soft text-danger-text",
        description:
          "Your previous order was rejected. You can submit a new order below.",
        stepIndex: -1,
      };
    case "failed":
      return {
        label: "Failed",
        badgeClass: "bg-danger-soft text-danger-text",
        description:
          "Activation encountered an error. Please contact the administrator.",
        stepIndex: -1,
      };
    default:
      return {
        label: "Unknown",
        badgeClass: "bg-surface-subtle text-muted",
        description: "Order status is unavailable.",
        stepIndex: -1,
      };
  }
}

function StageAnimation({ status }: { status: OrderStatus | undefined }) {
  if (status === "pending") {
    // Slip verification scanner animation
    return (
      <div
        className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-soft/70 text-amber-text"
        aria-hidden="true"
      >
        <svg viewBox="0 0 36 36" className="h-9 w-9" fill="none">
          <rect
            x="8"
            y="5"
            width="20"
            height="26"
            rx="3"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <line
            x1="12"
            y1="12"
            x2="24"
            y2="12"
            stroke="currentColor"
            strokeOpacity="0.45"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <line
            x1="12"
            y1="17"
            x2="21"
            y2="17"
            stroke="currentColor"
            strokeOpacity="0.45"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <line
            x1="12"
            y1="22"
            x2="18"
            y2="22"
            stroke="currentColor"
            strokeOpacity="0.45"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <line
            x1="6"
            y1="8"
            x2="30"
            y2="8"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            className="animate-scan motion-reduce:animate-none"
          />
        </svg>
      </div>
    );
  }

  if (status === "approved") {
    // Encrypted VPN tunnel handshake animation
    return (
      <div
        className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft/70 text-brand-text"
        aria-hidden="true"
      >
        <svg viewBox="0 0 36 36" className="h-9 w-9" fill="none">
          <rect
            x="3"
            y="12"
            width="8"
            height="12"
            rx="2"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <rect
            x="25"
            y="10"
            width="8"
            height="16"
            rx="2"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M11 18h14"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="4 4"
            strokeLinecap="round"
            className="animate-tunnel-flow motion-reduce:animate-none"
          />
          <circle
            cx="18"
            cy="11"
            r="3"
            stroke="currentColor"
            strokeWidth="1.6"
            className="animate-pulse motion-reduce:animate-none"
          />
        </svg>
      </div>
    );
  }

  if (status === "processing") {
    // Building server rack with blinking LEDs + provisioning spinner
    return (
      <div
        className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-soft/70 text-brand-text"
        aria-hidden="true"
      >
        <svg viewBox="0 0 36 36" className="h-9 w-9" fill="none">
          <rect
            x="6"
            y="6"
            width="24"
            height="7"
            rx="2"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <rect
            x="6"
            y="15"
            width="24"
            height="7"
            rx="2"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <rect
            x="6"
            y="24"
            width="24"
            height="7"
            rx="2"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <circle
            cx="11"
            cy="9.5"
            r="1.3"
            fill="currentColor"
            className="animate-rack-blink motion-reduce:animate-none"
          />
          <circle
            cx="11"
            cy="18.5"
            r="1.3"
            fill="currentColor"
            style={{ animationDelay: "0.3s" }}
            className="animate-rack-blink motion-reduce:animate-none"
          />
          <circle
            cx="11"
            cy="27.5"
            r="1.3"
            fill="currentColor"
            style={{ animationDelay: "0.6s" }}
            className="animate-rack-blink motion-reduce:animate-none"
          />
          <line
            x1="16"
            y1="9.5"
            x2="25"
            y2="9.5"
            stroke="currentColor"
            strokeOpacity="0.5"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <line
            x1="16"
            y1="18.5"
            x2="25"
            y2="18.5"
            stroke="currentColor"
            strokeOpacity="0.5"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <line
            x1="16"
            y1="27.5"
            x2="25"
            y2="27.5"
            stroke="currentColor"
            strokeOpacity="0.5"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }

  if (status === "completed") {
    // Connected VPN shield + animated checkmark draw
    return (
      <div
        className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-soft text-teal-text"
        aria-hidden="true"
      >
        <span className="absolute inset-0 rounded-xl bg-teal/20 animate-ping motion-reduce:animate-none" />
        <svg viewBox="0 0 36 36" className="relative h-9 w-9" fill="none">
          <path
            d="M18 4l10 4.5v8.2c0 6.5-4.3 12.2-10 14.3-5.7-2.1-10-7.8-10-14.3V8.5L18 4z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M13 18.5l3.5 3.5L23.5 14"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-check-draw motion-reduce:animate-none"
          />
        </svg>
      </div>
    );
  }

  return null;
}

const PIPELINE_STEPS = ["Review", "Approved", "Building", "Ready"] as const;

export function OrderStatusCard({
  order,
  planGb,
  onDismiss,
}: OrderStatusCardProps) {
  const style = getOrderStatusStyle(order.status);
  const trimmedError = order.rejectionReason?.trim() || order.error?.trim() || "";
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
    <section className="animate-fade-up overflow-hidden rounded-2xl border border-border bg-surface shadow-sm motion-reduce:animate-none">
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
      {order.status === "completed" && (
        <div className="h-1 w-full bg-teal" aria-hidden="true" />
      )}

      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <StageAnimation status={order.status} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">
                  Current order
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${style.badgeClass}`}
                >
                  {style.label}
                </span>
              </div>
              <p className="mt-1.5 text-sm text-muted">{style.description}</p>
            </div>
          </div>

          {isDismissibleOrderStatus(order.status) && onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss order notice"
              className="shrink-0 rounded-lg px-2 py-1 text-xs text-muted hover:bg-surface-subtle hover:text-foreground"
            >
              ✕
            </button>
          )}
        </div>

        {style.stepIndex >= 0 && (
          <div className="mt-4 grid grid-cols-4 gap-2">
            {PIPELINE_STEPS.map((label, idx) => {
              const reached = idx <= style.stepIndex;
              const current = idx === style.stepIndex;
              const barColor =
                order.status === "completed"
                  ? "bg-teal"
                  : order.status === "pending" && current
                  ? "bg-amber"
                  : reached
                  ? "bg-brand"
                  : "bg-surface-subtle";
              return (
                <div key={label} className="space-y-1">
                  <div
                    className={`h-1 w-full rounded-full transition-colors motion-reduce:transition-none ${barColor} ${
                      current && isInProgress ? "animate-pulse motion-reduce:animate-none" : ""
                    }`}
                  />
                  <p
                    className={`text-[10px] font-medium ${
                      current
                        ? "text-foreground"
                        : reached
                        ? "text-muted"
                        : "text-muted/60"
                    }`}
                  >
                    {label}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        <dl className="mt-4 flex flex-wrap items-start justify-between gap-4 border-t border-border pt-3 text-xs">
          <div className="min-w-0 flex-1">
            <dt className="text-muted">Plan</dt>
            <dd className="mt-0.5 font-medium text-foreground">
              {formatOrderSummary(order.planId, order.months, order.devices, planGb)}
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

        {order.status === "completed" && (
          <div className="mt-4 flex justify-end">
            <Link
              href="/"
              onClick={onDismiss}
              className="inline-flex items-center rounded-xl bg-teal px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 motion-reduce:transition-none"
            >
              Open Dashboard →
            </Link>
          </div>
        )}

        {rejectionReason && (
          <div
            role="alert"
            className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger-text"
          >
            <span className="font-semibold">Reason: </span>
            {rejectionReason}
          </div>
        )}
      </div>
    </section>
  );
}
