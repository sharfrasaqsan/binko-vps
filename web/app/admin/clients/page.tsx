"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, limit, onSnapshot, query } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ListSkeleton } from "@/components/LoadingSkeleton";
import { PaginationControls } from "@/components/PaginationControls";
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
  const [plansGbMap, setPlansGbMap] = useState<Record<string, number>>({});
  const [inboundsMap, setInboundsMap] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ClientFilter>("all");
  const [page, setPage] = useState(0);
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    const db = getFirebaseDb();
    const ready = new Set<string>();
    const markReady = (key: string) => {
      ready.add(key);
      if (ready.size >= 3) {
        setLoading(false);
      }
    };

    const unsubClients = onSnapshot(
      query(collection(db, "clients"), limit(500)),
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
        markReady("clients");
      },
      () => {
        setError("Could not load clients. Check Firestore rules.");
        markReady("clients");
      }
    );

    const unsubPlans = onSnapshot(
      collection(db, "plans"),
      (snap) => {
        const map: Record<string, number> = {};
        for (const d of snap.docs) {
          const gb = d.data()?.gb;
          if (typeof gb === "number") map[d.id] = gb;
        }
        setPlansGbMap(map);
        markReady("plans");
      },
      () => markReady("plans")
    );

    const unsubInbounds = onSnapshot(
      collection(db, "inbounds"),
      (snap) => {
        const map: Record<number, string> = {};
        for (const d of snap.docs) {
          const data = d.data() as {
            id?: number;
            displayName?: string;
            xuiRemark?: string;
            name?: string;
          };
          const numId = typeof data.id === "number" ? data.id : Number(d.id);
          const label =
            data.displayName?.trim() ||
            data.name?.trim() ||
            data.xuiRemark?.trim();
          if (Number.isFinite(numId) && label) {
            map[numId] = label;
          }
        }
        setInboundsMap(map);
        markReady("inbounds");
      },
      () => markReady("inbounds")
    );

    return () => {
      unsubClients();
      unsubPlans();
      unsubInbounds();
    };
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
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="border-l-2 border-danger bg-danger-soft/60 px-4 py-3 text-xs text-danger-text"
        >
          {error}
        </div>
      )}

      <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
          placeholder="Search client name, XUI name, UID, or plan..."
          aria-label="Search clients"
          className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-xs text-foreground placeholder:text-muted focus:border-foreground focus:outline-none sm:max-w-sm"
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
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors motion-reduce:transition-none ${
                filter === key
                  ? "border border-foreground bg-surface-subtle text-foreground"
                  : "border border-border bg-transparent text-muted hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <ListSkeleton count={4} columns={2} />
      ) : filtered.length === 0 ? (
        <p className="py-6 text-sm text-muted">No matching clients found.</p>
      ) : (
        <>
          <div className="divide-y divide-border border-b border-border">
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
                  className="grid grid-cols-1 items-center gap-3 py-3.5 transition-colors hover:bg-surface-subtle/50 md:grid-cols-12 md:gap-4 motion-reduce:transition-none"
                >
                  <div className="min-w-0 md:col-span-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {client.name || client.xuiName || client.id}
                      </p>
                      {client.serverMissing && (
                        <span className="shrink-0 rounded-full bg-danger-soft px-2 py-0.5 text-[10px] font-medium text-danger-text">
                          Missing on server
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] font-mono text-muted">
                      {client.xuiName || client.id}
                      {typeof client.inboundId === "number" &&
                      inboundsMap[client.inboundId]
                        ? ` · ${inboundsMap[client.inboundId]}`
                        : ""}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {client.limit === 0
                        ? "Unlimited"
                        : formatPlanName(
                            client.planId,
                            client.planId ? plansGbMap[client.planId] : undefined
                          )}{" "}
                      ·{" "}
                      {client.devices === 3
                        ? "3 connections"
                        : client.devices === 2
                        ? "2 connections"
                        : "1 connection"}
                    </p>
                  </div>

                  <div className="md:col-span-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted">
                        <strong className="font-medium text-foreground tabular-nums">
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

                  <div className="flex items-center justify-between gap-3 md:col-span-4 md:justify-end">
                    <span className="text-xs text-muted">
                      {client.expiry ? formatAdminMsDate(client.expiry) : "No expiry"}
                    </span>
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
                </Link>
              );
            })}
          </div>

          <PaginationControls
            page={safePage}
            totalPages={totalPages}
            totalItems={filtered.length}
            itemLabel="clients"
            onPageChange={setPage}
          />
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
