"use client";

import { useState } from "react";
import Link from "next/link";
import {
  formatAdminDate,
  type AdminOrderDoc,
} from "@/components/admin/types";
import { formatPlanName } from "@/components/plans/types";

const REJECT_PRESETS = [
  "Slip unclear / unreadable",
  "Wrong transfer amount",
  "Duplicate order",
  "Payment not received",
];

interface PendingOrderCardProps {
  order: AdminOrderDoc;
  confirmAction: "approved" | "rejected" | null;
  isBusy: boolean;
  isSlipLoading: boolean;
  onViewSlip: () => void;
  onStartConfirm: (action: "approved" | "rejected") => void;
  onCancelConfirm: () => void;
  onConfirmDecision: (
    action: "approved" | "rejected",
    rejectionReason?: string
  ) => void;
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
  const [rejectReason, setRejectReason] = useState("");
  const connections = order.devices === 3 ? 3 : order.devices === 2 ? 2 : 1;
  const durationLabel =
    typeof order.months === "number"
      ? `${order.months} ${order.months === 1 ? "month" : "months"}`
      : "—";
  const clientHref = order.targetClientId
    ? `/admin/clients/${encodeURIComponent(order.targetClientId)}`
    : order.uid
    ? `/admin/accounts/${encodeURIComponent(order.uid)}`
    : null;
  const clientLinkLabel = order.targetClientId
    ? "Connection →"
    : "Account →";

  return (
    <article className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      {/* Header: Customer + Amount & Type */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-foreground sm:text-base">
              {order.customerName || "Unknown customer"}
            </h3>
            <span className="shrink-0 rounded-full bg-amber-soft px-2.5 py-0.5 text-[11px] font-medium text-amber-text">
              {order.targetClientId
                ? order.targetXuiName
                  ? `Renewal · ${order.targetXuiName}`
                  : "Renewal"
                : "New connection"}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-muted">
            {[order.customerEmail, order.customerPhone]
              .filter(Boolean)
              .join(" · ") || order.id}
          </p>
        </div>

        <div className="shrink-0 text-right">
          <p className="text-base font-bold tabular-nums text-foreground sm:text-lg">
            {typeof order.amount === "number" ? `Rs ${order.amount}` : "—"}
          </p>
          <p className="text-[11px] text-muted">
            {formatAdminDate(order.createdAt)}
          </p>
        </div>
      </div>

      {/* Order specs */}
      <dl className="mt-3.5 grid grid-cols-2 gap-2 rounded-xl bg-surface-subtle/70 px-3 py-2.5 text-xs sm:grid-cols-4">
        <div className="min-w-0">
          <dt className="text-[11px] text-muted">Plan</dt>
          <dd className="mt-0.5 truncate font-semibold text-foreground">
            {formatPlanName(order.planId, order.planGb)}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Duration</dt>
          <dd className="mt-0.5 font-semibold text-foreground">
            {durationLabel}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Connections</dt>
          <dd className="mt-0.5 font-semibold text-foreground">
            {connections} {connections === 1 ? "device" : "devices"}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] text-muted">Server</dt>
          <dd className="mt-0.5 truncate font-semibold text-foreground">
            {order.inboundName ||
              (typeof order.inboundId === "number"
                ? `Server #${order.inboundId}`
                : "Default server")}
          </dd>
        </div>
      </dl>

      {confirmAction === "rejected" && (
        <div className="mt-3 space-y-2 rounded-xl border border-danger/30 bg-danger-soft/30 p-3">
          <p className="text-[11px] font-semibold text-danger-text">
            Rejection reason (shown to customer for 5 minutes):
          </p>
          <div className="flex flex-wrap gap-1.5">
            {REJECT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setRejectReason(preset)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                  rejectReason === preset
                    ? "border-danger bg-danger text-white"
                    : "border-border bg-surface text-muted hover:text-foreground"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Optional custom reason..."
            maxLength={300}
            className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted focus:border-danger focus:outline-none"
          />
        </div>
      )}

      {/* Footer: Payment ref + Actions */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {order.paymentReference && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-subtle/50 px-2.5 py-1 font-mono text-[11px] font-medium text-foreground">
              <span className="font-sans text-muted">Ref</span>
              {order.paymentReference}
            </span>
          )}
          {order.slipPublicId && (
            <button
              type="button"
              disabled={isSlipLoading}
              onClick={onViewSlip}
              className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-60 motion-reduce:transition-none"
            >
              {isSlipLoading ? "Opening slip..." : "View slip"}
            </button>
          )}
          {clientHref && (
            <Link
              href={clientHref}
              className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-foreground"
            >
              {clientLinkLabel}
            </Link>
          )}
        </div>

        {confirmAction ? (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                const reasonToSend =
                  confirmAction === "rejected" ? rejectReason : undefined;
                if (confirmAction === "rejected") setRejectReason("");
                onConfirmDecision(confirmAction, reasonToSend);
              }}
              className={`rounded-xl px-4 py-2 text-xs font-semibold text-white transition-opacity disabled:opacity-60 motion-reduce:transition-none ${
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
              onClick={() => {
                setRejectReason("");
                onCancelConfirm();
              }}
              className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-medium text-foreground hover:bg-surface-subtle"
            >
              Cancel
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <button
              type="button"
              onClick={() => {
                setRejectReason("");
                onStartConfirm("rejected");
              }}
              className="rounded-xl border border-danger/40 bg-danger-soft/40 px-4 py-2 text-xs font-semibold text-danger-text transition-colors hover:bg-danger-soft motion-reduce:transition-none"
            >
              Reject
            </button>
            <button
              type="button"
              onClick={() => onStartConfirm("approved")}
              className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover motion-reduce:transition-none"
            >
              Approve
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
