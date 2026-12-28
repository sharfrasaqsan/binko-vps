"use client";

import { useMemo, useState } from "react";
import {
  formatAdminDate,
  type AdminOrderDoc,
} from "@/components/admin/types";
import { formatPlanName } from "@/components/plans/types";

interface OrderHistoryListProps {
  recentOrders: AdminOrderDoc[];
  history: AdminOrderDoc[];
  page?: number;
  hasNext?: boolean;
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
      ? `${order.months} ${order.months === 1 ? "month" : "months"} (${
          order.months * 30
        } days)`
      : null;
  const connText = order.devices === 2 ? "2 connections" : "1 connection";
  return [durationText, connText].filter(Boolean).join(" · ");
}

type HistoryStatusFilter = "all" | "completed" | "rejected" | "failed";

export function OrderHistoryList({
  recentOrders,
  history,
  page = 0,
  hasNext = false,
  onPrevPage,
  onNextPage,
}: OrderHistoryListProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<HistoryStatusFilter>("all");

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
        item.uid,
        item.id,
        formatPlanName(item.planId),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [history, search, statusFilter]);

  return (
    <div className="space-y-5">
      {recentOrders.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            In progress / needs attention ({recentOrders.length})
          </h2>
          <div className="divide-y divide-border border-y border-border">
            {recentOrders.map((order) => (
              <div
                key={order.id}
                className="flex items-start justify-between gap-4 py-3 text-xs"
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
                    {formatPlanName(order.planId)}
                  </p>
                  <p className="mt-0.5 text-muted">{formatOrderMeta(order)}</p>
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
                    className={`mt-1 inline-block rounded-full px-2.5 py-0.5 font-medium ${statusPillClass(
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

      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Order history ({filteredHistory.length}
            {page > 0 || hasNext ? ` · page ${page + 1}` : ""})
          </h2>
        </div>

        {(history.length > 0 || page > 0) && (
          <div className="space-y-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter this page by name, email, or plan..."
              aria-label="Filter order history on this page"
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground placeholder:text-muted focus:border-brand focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {(["all", "completed", "rejected", "failed"] as const).map(
                (status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium capitalize transition-colors motion-reduce:transition-none ${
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
          </div>
        )}

        {filteredHistory.length === 0 ? (
          <p className="border-t border-border pt-4 text-sm text-muted">
            {history.length === 0
              ? "No completed orders in history yet."
              : "No matching orders on this page."}
          </p>
        ) : (
          <div className="divide-y divide-border border-y border-border">
            {filteredHistory.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {item.customerName || item.customerEmail || item.uid || item.id}
                  </p>
                  {item.customerName && item.customerEmail && (
                    <p className="truncate text-[11px] text-muted">
                      {item.customerEmail}
                    </p>
                  )}
                  <p className="mt-1.5 font-medium text-foreground">
                    {formatPlanName(item.planId)}
                  </p>
                  <p className="mt-0.5 text-muted">{formatOrderMeta(item)}</p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {formatAdminDate(item.completedAt ?? item.createdAt)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  {typeof item.amount === "number" && (
                    <p className="text-sm font-semibold tabular-nums text-foreground">
                      Rs {item.amount}
                    </p>
                  )}
                  <span
                    className={`mt-1 inline-block rounded-full px-2.5 py-0.5 font-medium ${statusPillClass(
                      item.status ?? "completed"
                    )}`}
                  >
                    {item.status ?? "completed"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {(page > 0 || hasNext) && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onPrevPage}
              disabled={page === 0}
              className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-xs text-muted">Page {page + 1}</span>
            <button
              type="button"
              onClick={onNextPage}
              disabled={!hasNext}
              className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
