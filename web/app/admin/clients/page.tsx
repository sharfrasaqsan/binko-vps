"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, onSnapshot } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
import {
  formatAdminMsDate,
  formatBytesGb,
  type AdminClientDoc,
} from "@/components/admin/types";
import { formatPlanName } from "@/components/plans/types";

const PAGE_SIZE = 15;
type ClientFilter = "all" | "active" | "low" | "expired";

function getClientStatus(
  client: AdminClientDoc,
  nowMs: number
): { isExpired: boolean; isLow: boolean; usedBytes: number; pct: number } {
  const usedBytes = (client.upload ?? 0) + (client.download ?? 0);
  const limitBytes = client.limit ?? 0;
  const pct =
    limitBytes > 0 ? Math.min(100, Math.round((usedBytes / limitBytes) * 100)) : 0;
  const isExpired = Boolean(client.expiry && client.expiry > 0 && client.expiry <= nowMs);
  const isLow = limitBytes > 0 && usedBytes / limitBytes >= 0.8;
  return { isExpired, isLow, usedBytes, pct };
}

function AdminClientsContent() {
  const [clients, setClients] = useState<AdminClientDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ClientFilter>("all");
  const [page, setPage] = useState(0);
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    const db = getFirebaseDb();
    const unsub = onSnapshot(
      collection(db, "clients"),
      (snap) => {
        setError(null);
        setNowMs(Date.now());
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminClientDoc, "id">),
          }))
          .sort((a, b) =>
            (a.name || a.xuiName || a.id).localeCompare(
              b.name || b.xuiName || b.id
            )
          );
        setClients(list);
        setLoading(false);
      },
      () => {
        setError("Could not load clients. Check Firestore rules.");
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      const { isExpired, isLow } = getClientStatus(c, nowMs);
      if (filter === "active" && isExpired) return false;
      if (filter === "expired" && !isExpired) return false;
      if (filter === "low" && !isLow) return false;
      if (!q) return true;
      const hay = [c.name, c.email, c.xuiName, c.id, formatPlanName(c.planId)]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [clients, search, filter, nowMs]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = filtered.slice(
    safePage * PAGE_SIZE,
    (safePage + 1) * PAGE_SIZE
  );

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger-text"
        >
          {error}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          placeholder="Search client name, XUI name, UID, or plan..."
          aria-label="Search clients"
          className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-xs text-foreground placeholder:text-muted focus:border-brand focus:outline-none sm:max-w-sm"
        />

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "All"],
              ["active", "Active"],
              ["low", "Low data (80%+)"],
              ["expired", "Expired"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setFilter(key);
                setPage(0);
              }}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                filter === key
                  ? "bg-brand text-white"
                  : "border border-border bg-surface text-muted hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-muted">
          Loading clients...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-muted">
          No matching clients found.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {pageItems.map((client) => {
              const { isExpired, isLow, usedBytes, pct } = getClientStatus(
                client,
                nowMs
              );
              const limitLabel =
                client.limit && client.limit > 0
                  ? formatBytesGb(client.limit)
                  : "Unlimited";

              return (
                <Link
                  key={client.id}
                  href={`/admin/clients/${encodeURIComponent(client.id)}`}
                  className="block rounded-2xl border border-border bg-surface p-4 shadow-sm transition-colors hover:border-brand/50"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {client.name || client.xuiName || client.id}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {formatPlanName(client.planId)} ·{" "}
                        {client.devices === 2 ? "2 connections" : "1 connection"}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        isExpired
                          ? "bg-danger-soft text-danger-text"
                          : isLow
                          ? "bg-amber-soft text-amber-text"
                          : "bg-teal-soft text-teal-text"
                      }`}
                    >
                      {isExpired ? "Expired" : isLow ? "Low data" : "Active"}
                    </span>
                  </div>

                  <div className="mt-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted">
                        Used:{" "}
                        <strong className="font-medium text-foreground">
                          {formatBytesGb(usedBytes)}
                        </strong>{" "}
                        / {limitLabel}
                      </span>
                      {client.limit && client.limit > 0 ? (
                        <span className="tabular-nums text-muted">{pct}%</span>
                      ) : null}
                    </div>
                    {client.limit && client.limit > 0 ? (
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-subtle">
                        <div
                          className={`h-full rounded-full ${
                            isExpired
                              ? "bg-danger"
                              : isLow
                              ? "bg-amber"
                              : "bg-teal"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] text-muted">
                    <span>
                      Ends: {client.expiry ? formatAdminMsDate(client.expiry) : "No expiry"}
                    </span>
                    <span className="font-medium text-brand-text">
                      View profile →
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={safePage === 0}
                className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs text-muted">
                Page {safePage + 1} of {totalPages} ({filtered.length} clients)
              </span>
              <button
                type="button"
                onClick={() =>
                  setPage((p) => Math.min(totalPages - 1, p + 1))
                }
                disabled={safePage >= totalPages - 1}
                className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-40"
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

export default function AdminClientsPage() {
  return (
    <AdminGuard
      title="Clients"
      subtitle="Live client data usage, plans, and profiles"
    >
      {() => <AdminClientsContent />}
    </AdminGuard>
  );
}
