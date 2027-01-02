"use client";

import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import {
  collection,
  getDocs,
  limit,
  query,
  where,
  type Timestamp,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import {
  formatConnectionsLabel,
  formatPlanName,
} from "@/components/plans/types";

interface PaymentHistoryItem {
  id: string;
  planId?: string;
  months?: number;
  devices?: number;
  amount?: number;
  status?: string;
  createdAt?: Timestamp | null;
  completedAt?: Timestamp | null;
}

interface PaymentHistoryCardProps {
  user: User;
}

function formatDate(ts: Timestamp | null | undefined): string {
  if (!ts || typeof ts.toMillis !== "function") return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
  }).format(new Date(ts.toMillis()));
}

const PAGE_SIZE = 5;

export function PaymentHistoryCard({ user }: PaymentHistoryCardProps) {
  const [items, setItems] = useState<PaymentHistoryItem[]>([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const db = getFirebaseDb();
    let cancelled = false;
    const q = query(
      collection(db, "orderHistory"),
      where("uid", "==", user.uid),
      limit(100)
    );

    getDocs(q)
      .then((snap) => {
        if (cancelled) return;
        setError(null);
        const list: PaymentHistoryItem[] = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PaymentHistoryItem, "id">),
          }))
          .sort(
            (a, b) =>
              (b.completedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0) -
              (a.completedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0)
          );
        setItems(list);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError("Could not load payment history.");
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user.uid]);

  return (
    <div>
      {!loading && !error && items.length > 0 && (
        <p className="mb-2 text-xs text-muted">
          {items.length} {items.length === 1 ? "order" : "orders"}
        </p>
      )}

      {loading ? (
        <div className="animate-pulse space-y-2 motion-reduce:animate-none">
          <div className="h-12 rounded-xl bg-surface-subtle" />
          <div className="h-12 rounded-xl bg-surface-subtle" />
        </div>
      ) : error ? (
        <p role="alert" className="text-xs text-danger-text">
          {error}
        </p>
      ) : items.length === 0 ? (
        <p className="text-xs text-muted">No completed payments yet.</p>
      ) : (
        <>
          <ul className="divide-y divide-border">
            {items
              .slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
              .map((item) => {
                const months = item.months;
                const durationText =
                  typeof months === "number"
                    ? `${months} ${months === 1 ? "month" : "months"} (${
                        months * 30
                      } days)`
                    : null;
                const connText = formatConnectionsLabel(item.devices);
                const details = [durationText, connText]
                  .filter(Boolean)
                  .join(" · ");
                const dateText = formatDate(item.completedAt ?? item.createdAt);

                return (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">
                        {formatPlanName(item.planId)}
                      </p>
                      {details && (
                        <p className="mt-0.5 text-xs text-muted">{details}</p>
                      )}
                      <p className="mt-0.5 text-[11px] text-muted">
                        {dateText}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      {typeof item.amount === "number" && (
                        <p className="text-sm font-semibold tabular-nums text-foreground">
                          Rs {item.amount}
                        </p>
                      )}
                      <span className="mt-0.5 inline-block rounded-full bg-teal-soft px-2 py-0.5 text-[11px] font-medium text-teal-text">
                        {item.status ?? "completed"}
                      </span>
                    </div>
                  </li>
                );
              })}
          </ul>
          {items.length > PAGE_SIZE && (
            <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-xs">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="rounded-lg border border-border px-2.5 py-1 font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none"
              >
                Previous
              </button>
              <span className="text-muted tabular-nums">
                Page {page + 1} of {Math.ceil(items.length / PAGE_SIZE)}
              </span>
              <button
                type="button"
                disabled={(page + 1) * PAGE_SIZE >= items.length}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-border px-2.5 py-1 font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
