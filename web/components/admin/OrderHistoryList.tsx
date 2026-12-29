"use client";

import { useEffect, useMemo, useState } from "react";
import {
  formatAdminDate,
  formatAdminMsDate,
  formatExpiryCountdown,
  type AdminOrderDoc,
} from "@/components/admin/types";
import { formatPlanName } from "@/components/plans/types";

interface OrderHistoryListProps {
  recentOrders: AdminOrderDoc[];
  history: AdminOrderDoc[];
  page?: number;
  pageSize?: number;
  hasNext?: boolean;
  onPageSizeChange?: (size: number) => void;
  onPrevPage?: () => void;
  onNextPage?: () => void;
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

function formatOrderMeta(order: AdminOrderDoc): string {
  const durationText =
    typeof order.months === "number"
      ? `${order.months} ${order.months === 1 ? "mo" : "mos"}`
      : null;
  const connText =
    order.devices === 3
      ? "3 conn"
      : order.devices === 2
      ? "2 conn"
      : "1 conn";
  return [durationText, connText].filter(Boolean).join(" · ");
}

type HistoryStatusFilter = "all" | "completed" | "rejected" | "failed";

export function OrderHistoryList({
  recentOrders,
  history,
  page = 0,
  pageSize = 10,
  hasNext = false,
  onPageSizeChange,
  onPrevPage,
  onNextPage,
}: OrderHistoryListProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<HistoryStatusFilter>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  async function handleCopyId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // ignore clipboard errors
    }
  }

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      const itemStatus = item.status ?? "completed";
      if (statusFilter !== "all" && itemStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const hay = [
        item.customerName,
        item.customerEmail,
        item.paymentReference,
        item.uid,
        item.id,
        formatPlanName(item.planId, item.planGb),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [history, search, statusFilter]);

  return (
    <div className="space-y-6">
      {recentOrders.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            In progress / needs attention ({recentOrders.length})
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {recentOrders.map((order) => (
              <div
                key={order.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-border bg-surface p-4 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {order.customerName || order.customerEmail || order.id}
                  </p>
                  {order.customerName && order.customerEmail && (
                    <p className="truncate text-[11px] text-muted">
                      {order.customerEmail}
                    </p>
                  )}
                  <p className="mt-1.5 font-medium text-foreground">
                    {formatPlanName(order.planId, order.planGb)}{" "}
                    <span className="font-normal text-muted">
                      · {formatOrderMeta(order)}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {formatAdminDate(order.createdAt)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  {typeof order.amount === "number" && (
                    <p className="text-sm font-semibold tabular-nums text-foreground">
                      Rs {order.amount}
                    </p>
                  )}
                  <span
                    className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${statusPillClass(
                      order.status
                    )}`}
                  >
                    {order.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Order history ({filteredHistory.length}
            {page > 0 || hasNext ? ` · page ${page + 1}` : ""})
          </h2>

          {(history.length > 0 || page > 0) && (
            <div className="flex flex-wrap gap-1.5">
              {(["all", "completed", "rejected", "failed"] as const).map(
                (status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`rounded-full px-3 py-1 text-[11px] font-medium capitalize transition-colors motion-reduce:transition-none ${
                      statusFilter === status
                        ? "border border-foreground bg-surface-subtle text-foreground"
                        : "border border-border bg-transparent text-muted hover:text-foreground"
                    }`}
                  >
                    {status}
                  </button>
                )
              )}
            </div>
          )}
        </div>

        {(history.length > 0 || page > 0) && (
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter this page by customer name, email, reference, or plan..."
            aria-label="Filter order history on this page"
            className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-xs text-foreground placeholder:text-muted focus:border-brand focus:outline-none sm:max-w-sm"
          />
        )}

        {filteredHistory.length === 0 ? (
          <div className="rounded-2xl border border-border bg-surface px-4 py-6 text-center text-sm text-muted">
            {history.length === 0
              ? "No completed orders in history yet."
              : "No matching orders on this page."}
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-hidden rounded-2xl border border-border bg-surface md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-surface-subtle/60 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredHistory.map((item) => (
                    <tr
                      key={item.id}
                      title={`Order History ID: ${item.id}`}
                      className="group transition-colors hover:bg-surface-subtle/40"
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-foreground">
                          {item.customerName ||
                            item.customerEmail ||
                            item.targetXuiName ||
                            "Customer"}
                        </p>
                        {((item.customerName && item.customerEmail) ||
                          item.targetXuiName ||
                          item.inboundName) && (
                          <p className="truncate text-[11px] text-muted">
                            {[
                              item.customerName ? item.customerEmail : null,
                              item.targetXuiName,
                              item.inboundName,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">
                        {formatPlanName(item.planId, item.planGb)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-muted">
                        {item.paymentReference || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted">
                        <p>{formatAdminDate(item.completedAt ?? item.createdAt)}</p>
                        {item.clientExpiry && (
                          <p className="mt-0.5 text-[11px] tabular-nums text-muted">
                            Exp: {formatAdminMsDate(item.clientExpiry)}
                            {(() => {
                              const cd = formatExpiryCountdown(
                                item.clientExpiry,
                                nowMs
                              );
                              return cd ? ` · ${cd}` : "";
                            })()}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                        {item.isPersonal ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span>Rs 0</span>
                            <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-medium text-brand-text">
                              Personal
                            </span>
                          </span>
                        ) : typeof item.amount === "number" ? (
                          `Rs ${item.amount}`
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="relative whitespace-nowrap px-4 py-3 text-right">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${statusPillClass(
                            item.status ?? "completed"
                          )}`}
                        >
                          {item.status ?? "completed"}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyId(item.id)}
                          title={`Copy Order History ID: ${item.id}`}
                          className="absolute -top-2.5 right-3 z-10 hidden items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[10px] text-muted shadow-sm hover:text-foreground group-hover:inline-flex focus:inline-flex"
                        >
                          <span>
                            {copiedId === item.id ? "Copied!" : `ID: ${item.id}`}
                          </span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile list */}
            <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface md:hidden">
              {filteredHistory.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 px-4 py-3.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {item.customerName ||
                        item.customerEmail ||
                        item.targetXuiName ||
                        "Customer"}
                    </p>
                    {((item.customerName && item.customerEmail) ||
                      item.targetXuiName ||
                      item.inboundName) && (
                      <p className="truncate text-[11px] text-muted">
                        {[
                          item.customerName ? item.customerEmail : null,
                          item.targetXuiName,
                          item.inboundName,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                    <p className="mt-1.5 font-medium text-foreground">
                      {formatPlanName(item.planId, item.planGb)}
                      {item.paymentReference && (
                        <span className="ml-1.5 font-mono text-[11px] font-normal text-muted">
                          · {item.paymentReference}
                        </span>
                      )}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                      <span>
                        {formatAdminDate(item.completedAt ?? item.createdAt)}
                      </span>
                      {item.clientExpiry && (
                        <span className="tabular-nums">
                          · Exp: {formatAdminMsDate(item.clientExpiry)}
                          {(() => {
                            const cd = formatExpiryCountdown(
                              item.clientExpiry,
                              nowMs
                            );
                            return cd ? ` (${cd})` : "";
                          })()}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopyId(item.id)}
                        className="rounded border border-border bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-muted hover:text-foreground"
                      >
                        {copiedId === item.id ? "Copied!" : item.id}
                      </button>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    {item.isPersonal ? (
                      <p className="text-sm font-semibold tabular-nums text-foreground">
                        Rs 0{" "}
                        <span className="ml-1 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-medium text-brand-text">
                          Personal
                        </span>
                      </p>
                    ) : (
                      typeof item.amount === "number" && (
                        <p className="text-sm font-semibold tabular-nums text-foreground">
                          Rs {item.amount}
                        </p>
                      )
                    )}
                    <span
                      className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${statusPillClass(
                        item.status ?? "completed"
                      )}`}
                    >
                      {item.status ?? "completed"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {(history.length > 0 || page > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-xs text-muted">
              <span>Per page</span>
              <select
                aria-label="Order history page size"
                value={pageSize}
                onChange={(e) => onPageSizeChange?.(Number(e.target.value))}
                className="rounded-lg border border-border bg-surface px-2 py-1 text-xs text-foreground focus:border-brand focus:outline-none"
              >
                {[10, 25, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onPrevPage}
                disabled={page === 0}
                className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <span className="px-1 text-xs text-muted">Page {page + 1}</span>
              <button
                type="button"
                onClick={onNextPage}
                disabled={!hasNext}
                className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
