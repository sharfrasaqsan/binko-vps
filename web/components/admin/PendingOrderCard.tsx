import {
  formatAdminDate,
  type AdminOrderDoc,
} from "@/components/admin/types";
import { formatPlanName } from "@/components/plans/types";

interface PendingOrderCardProps {
  order: AdminOrderDoc;
  confirmAction: "approved" | "rejected" | null;
  isBusy: boolean;
  isSlipLoading: boolean;
  onViewSlip: () => void;
  onStartConfirm: (action: "approved" | "rejected") => void;
  onCancelConfirm: () => void;
  onConfirmDecision: (action: "approved" | "rejected") => void;
}

export function PendingOrderCard({
  order,
  confirmAction,
  isBusy,
  isSlipLoading,
  onViewSlip,
  onStartConfirm,
  onCancelConfirm,
  onConfirmDecision,
}: PendingOrderCardProps) {
  const connections = order.devices === 2 ? 2 : 1;

  return (
    <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-foreground">
            {order.customerName || "Unknown customer"}
          </p>
          <p className="truncate text-xs text-muted">
            {order.customerEmail || order.id}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-amber-soft px-2.5 py-0.5 text-xs font-medium text-amber-text">
          Pending
        </span>
      </div>

      <dl className="mt-3.5 grid grid-cols-2 gap-2.5 rounded-xl bg-surface-subtle p-3 text-xs sm:grid-cols-4">
        <div>
          <dt className="text-muted">Plan</dt>
          <dd className="mt-0.5 font-semibold text-foreground">
            {formatPlanName(order.planId)}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Duration</dt>
          <dd className="mt-0.5 font-semibold text-foreground">
            {order.months ?? "—"} {order.months === 1 ? "month" : "months"}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Connections</dt>
          <dd className="mt-0.5 font-semibold text-foreground">
            {connections}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Amount</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
            {typeof order.amount === "number" ? `Rs ${order.amount}` : "—"}
          </dd>
        </div>
        {order.ispPackage && (
          <div className="col-span-2">
            <dt className="text-muted">ISP Package</dt>
            <dd className="mt-0.5 font-semibold text-foreground">
              {order.ispPackage}
            </dd>
          </div>
        )}
        {order.paymentReference && (
          <div className="col-span-2">
            <dt className="text-muted">Payment Ref</dt>
            <dd className="mt-0.5 font-mono font-semibold text-foreground">
              {order.paymentReference}
            </dd>
          </div>
        )}
      </dl>

      <p className="mt-2.5 text-xs text-muted">
        Submitted: {formatAdminDate(order.createdAt)}
      </p>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {order.slipPublicId && (
          <button
            type="button"
            disabled={isSlipLoading}
            onClick={onViewSlip}
            className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-60 sm:w-auto"
          >
            {isSlipLoading ? "Opening slip..." : "View slip"}
          </button>
        )}

        {confirmAction ? (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onConfirmDecision(confirmAction)}
              className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white transition-opacity disabled:opacity-60 ${
                confirmAction === "approved"
                  ? "bg-teal hover:opacity-90"
                  : "bg-danger hover:opacity-90"
              }`}
            >
              {isBusy
                ? "Saving..."
                : confirmAction === "approved"
                ? "Confirm Approve"
                : "Confirm Reject"}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={onCancelConfirm}
              className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs font-medium text-foreground hover:bg-surface-subtle"
            >
              Cancel
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <button
              type="button"
              onClick={() => onStartConfirm("approved")}
              className="rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover"
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => onStartConfirm("rejected")}
              className="rounded-xl border border-danger/40 bg-danger-soft/40 px-4 py-2.5 text-xs font-semibold text-danger-text transition-colors hover:bg-danger-soft"
            >
              Reject
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
