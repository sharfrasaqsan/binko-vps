"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ListSkeleton } from "@/components/LoadingSkeleton";
import { PaginationControls } from "@/components/PaginationControls";
import {
  formatAdminMsDate,
  formatBytesGb,
  formatExpiryCountdown,
  type AdminClientDoc,
  type AdminOrderDoc,
} from "@/components/admin/types";
import { formatPlanName } from "@/components/plans/types";

const DEFAULT_PAGE_SIZE = 15;
type AccountFilter =
  | "all"
  | "with_connections"
  | "no_connections"
  | "expired"
  | "blocked";

function getClientStatus(
  client: AdminClientDoc,
  nowMs: number
): { isExpired: boolean; isLow: boolean; usedBytes: number; pct: number } {
  const usedBytes = (client.upload ?? 0) + (client.download ?? 0);
  const limitBytes = client.limit ?? 0;
  const pct =
    limitBytes > 0 ? Math.min(100, Math.round((usedBytes / limitBytes) * 100)) : 0;
  const isExpired = Boolean(
    client.expiry && client.expiry > 0 && client.expiry <= nowMs
  );
  const isLow = limitBytes > 0 && usedBytes / limitBytes >= 0.8;
  return { isExpired, isLow, usedBytes, pct };
}

function AdminAccountsContent() {
  const [clients, setClients] = useState<AdminClientDoc[]>([]);
  const [users, setUsers] = useState<
    Array<{
      id: string;
      name?: string;
      phone?: string;
      blocked?: boolean;
      isPersonal?: boolean;
    }>
  >([]);
  const [history, setHistory] = useState<AdminOrderDoc[]>([]);
  const [plansGbMap, setPlansGbMap] = useState<Record<string, number>>({});
  const [inboundsMap, setInboundsMap] = useState<Record<number, string>>({});
  const [expandedUids, setExpandedUids] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<AccountFilter>("all");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [nowMs, setNowMs] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const db = getFirebaseDb();
    let cancelled = false;
    const ready = new Set<string>();
    const markReady = (key: string) => {
      if (cancelled) return;
      ready.add(key);
      if (ready.size >= 5) {
        setLoading(false);
      }
    };

    getDocs(query(collection(db, "clients"), limit(500)))
      .then((snap) => {
        if (cancelled) return;
        setError(null);
        setNowMs(Date.now());
        setClients(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminClientDoc, "id">),
          }))
        );
        markReady("clients");
      })
      .catch(() => {
        if (cancelled) return;
        setError("Could not load accounts. Check Firestore rules.");
        markReady("clients");
      });

    getDocs(query(collection(db, "users"), limit(500)))
      .then((snap) => {
        if (cancelled) return;
        setUsers(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as {
              name?: string;
              phone?: string;
              blocked?: boolean;
              isPersonal?: boolean;
            }),
          }))
        );
        markReady("users");
      })
      .catch(() => markReady("users"));

    getDocs(
      query(
        collection(db, "orderHistory"),
        orderBy("completedAt", "desc"),
        limit(500)
      )
    )
      .then((snap) => {
        if (cancelled) return;
        setHistory(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminOrderDoc, "id">),
          }))
        );
        markReady("history");
      })
      .catch(() => markReady("history"));

    getDocs(collection(db, "plans"))
      .then((snap) => {
        if (cancelled) return;
        const map: Record<string, number> = {};
        for (const d of snap.docs) {
          const gb = d.data()?.gb;
          if (typeof gb === "number") map[d.id] = gb;
        }
        setPlansGbMap(map);
        markReady("plans");
      })
      .catch(() => markReady("plans"));

    getDocs(collection(db, "inbounds"))
      .then((snap) => {
        if (cancelled) return;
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
      })
      .catch(() => markReady("inbounds"));

    const timer = setInterval(() => setNowMs(Date.now()), 60_000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [refreshTick]);

  const accounts = useMemo(() => {
    const connByUid = new Map<string, AdminClientDoc[]>();
    for (const c of clients) {
      const ownerUid = c.uid || c.id;
      const list = connByUid.get(ownerUid) ?? [];
      list.push(c);
      connByUid.set(ownerUid, list);
    }

    const spentByUid = new Map<string, { orders: number; spent: number }>();
    for (const h of history) {
      const ownerUid = h.uid;
      if (!ownerUid) continue;
      if ((h.status ?? "completed") !== "completed") continue;
      const cur = spentByUid.get(ownerUid) ?? { orders: 0, spent: 0 };
      cur.orders += 1;
      if (!h.isPersonal && typeof h.amount === "number") {
        cur.spent += h.amount;
      }
      spentByUid.set(ownerUid, cur);
    }

    const userMap = new Map(users.map((u) => [u.id, u]));
    const allUids = new Set<string>([
      ...users.map((u) => u.id),
      ...connByUid.keys(),
    ]);

    return Array.from(allUids)
      .map((uid) => {
        const u = userMap.get(uid);
        const allConns = connByUid.get(uid) ?? [];
        const activeConns = allConns.filter((c) => !c.serverMissing);
        const stats = spentByUid.get(uid) ?? { orders: 0, spent: 0 };
        const name =
          u?.name?.trim() ||
          allConns[0]?.name?.trim() ||
          allConns[0]?.xuiName?.trim() ||
          uid;
        const phone = u?.phone?.trim() || allConns[0]?.phone?.trim() || "";
        const email = allConns[0]?.email?.trim() || "";
        const hasExpired = activeConns.some(
          (c) => getClientStatus(c, nowMs).isExpired
        );
        const totalUsedBytes = activeConns.reduce(
          (sum, c) => sum + (c.upload ?? 0) + (c.download ?? 0),
          0
        );
        return {
          uid,
          name,
          phone,
          email,
          blocked: u?.blocked === true,
          isPersonal: u?.isPersonal === true,
          connections: allConns,
          activeCount: activeConns.length,
          hasExpired,
          totalUsedBytes,
          ordersCount: stats.orders,
          totalSpent: u?.isPersonal === true ? 0 : stats.spent,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [clients, users, history, nowMs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (filter === "with_connections" && acc.activeCount === 0) return false;
      if (filter === "no_connections" && acc.activeCount > 0) return false;
      if (filter === "expired" && !acc.hasExpired) return false;
      if (filter === "blocked" && !acc.blocked) return false;
      if (!q) return true;
      const connText = acc.connections
        .map((c) => [c.xuiName, c.id, formatPlanName(c.planId)].join(" "))
        .join(" ");
      const hay = [acc.name, acc.phone, acc.email, acc.uid, connText]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [accounts, search, filter]);

  const orderedFiltered = useMemo(() => {
    if (filter !== "all") return filtered;
    const withConns = filtered.filter((a) => a.connections.length > 0);
    const withoutConns = filtered.filter((a) => a.connections.length === 0);
    return [...withConns, ...withoutConns];
  }, [filtered, filter]);

  const totalPages = Math.max(1, Math.ceil(orderedFiltered.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = orderedFiltered.slice(
    safePage * pageSize,
    (safePage + 1) * pageSize
  );

  const pageWithConnections = useMemo(
    () =>
      filter === "all"
        ? pageItems.filter((a) => a.connections.length > 0)
        : pageItems,
    [pageItems, filter]
  );
  const pageWithoutConnections = useMemo(
    () =>
      filter === "all"
        ? pageItems.filter((a) => a.connections.length === 0)
        : [],
    [pageItems, filter]
  );

  function toggleExpanded(uid: string) {
    setExpandedUids((prev) => ({ ...prev, [uid]: !prev[uid] }));
  }

  const pageExpandableUids = useMemo(
    () =>
      pageItems
        .filter((a) => a.connections.length > 0)
        .map((a) => a.uid),
    [pageItems]
  );
  const allPageExpanded =
    pageExpandableUids.length > 0 &&
    pageExpandableUids.every((id) => Boolean(expandedUids[id]));

  function toggleAllOnPage() {
    if (allPageExpanded) {
      setExpandedUids((prev) => {
        const next = { ...prev };
        for (const id of pageExpandableUids) delete next[id];
        return next;
      });
    } else {
      setExpandedUids((prev) => {
        const next = { ...prev };
        for (const id of pageExpandableUids) next[id] = true;
        return next;
      });
    }
  }

  return (
    <div className="space-y-5">
      {error && (
        <div
          role="alert"
          className="border-l-2 border-danger bg-danger-soft/60 px-4 py-3 text-xs text-danger-text"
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
          placeholder="Search account name, phone, email, or XUI name..."
          aria-label="Search accounts"
          className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-xs text-foreground placeholder:text-muted focus:border-foreground focus:outline-none sm:max-w-sm"
        />

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", `All (${accounts.length})`],
              [
                "with_connections",
                `With connections (${accounts.filter((a) => a.activeCount > 0).length
                })`,
              ],
              [
                "no_connections",
                `No connections (${accounts.filter((a) => a.activeCount === 0).length
                })`,
              ],
              ["expired", "Has expired"],
              ["blocked", "Blocked"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setFilter(key);
                setPage(0);
              }}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors motion-reduce:transition-none ${filter === key
                  ? "border border-foreground bg-surface-subtle text-foreground"
                  : "border border-border bg-transparent text-muted hover:text-foreground"
                }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              setRefreshTick((t) => t + 1);
            }}
            className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-60 motion-reduce:transition-none"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {loading ? (
        <ListSkeleton count={5} />
      ) : orderedFiltered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-muted">
          No matching accounts found.
        </div>
      ) : (
        <>
          {[
            {
              key: "main",
              heading:
                filter === "all" && pageWithoutConnections.length > 0
                  ? `Accounts with connections (${pageWithConnections.length})`
                  : null,
              rows: pageWithConnections,
            },
            ...(pageWithoutConnections.length > 0
              ? [
                {
                  key: "empty",
                  heading: `Accounts without connections (${pageWithoutConnections.length})`,
                  rows: pageWithoutConnections,
                },
              ]
              : []),
          ]
            .filter((group) => group.rows.length > 0)
            .map((group) => (
              <section key={group.key} className="space-y-2.5">
                {(group.heading ||
                  (group.key === "main" && pageExpandableUids.length > 0)) && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {group.heading ? (
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                        {group.heading}
                      </h2>
                    ) : (
                      <span />
                    )}
                    {group.key === "main" && pageExpandableUids.length > 0 && (
                      <button
                        type="button"
                        onClick={toggleAllOnPage}
                        className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:bg-surface-subtle hover:text-foreground"
                      >
                        {allPageExpanded ? "Collapse all" : "Expand all"}
                      </button>
                    )}
                  </div>
                )}
              <div className="overflow-hidden rounded-2xl border border-border bg-surface">
                  {/* Desktop Column Header */}
                  <div className="hidden grid-cols-12 items-center gap-4 border-b border-border bg-surface-subtle/60 px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted md:grid">
                    <div className="col-span-4">Account</div>
                    <div className="col-span-2">Orders</div>
                    <div className="col-span-2">Total used</div>
                    <div className="col-span-2">Clients</div>
                    <div className="col-span-2 text-right">Manage</div>
                  </div>

                  <div className="divide-y divide-border">
                    {group.rows.map((acc) => {
                      const isExpanded = Boolean(expandedUids[acc.uid]);
                      const contactLine = [acc.phone, acc.email]
                        .filter(Boolean)
                        .join(" · ");
                      const hasClients = acc.connections.length > 0;

                      return (
                        <div key={acc.uid}>
                          {/* Desktop Row */}
                          <div className="hidden grid-cols-12 items-center gap-4 px-5 py-3.5 text-xs transition-colors hover:bg-surface-subtle/30 md:grid">
                            <div className="col-span-4 min-w-0">
                              <div className="flex items-center gap-2">
                                <Link
                                  href={`/admin/accounts/${encodeURIComponent(acc.uid)}`}
                                  className="truncate text-sm font-semibold text-foreground hover:text-brand-text hover:underline"
                                >
                                  {acc.name}
                                </Link>
                                {acc.isPersonal && (
                                  <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-medium text-brand-text">
                                    Personal
                                  </span>
                                )}
                                {acc.blocked && (
                                  <span className="shrink-0 rounded-full bg-danger-soft px-2 py-0.5 text-[10px] font-medium text-danger-text">
                                    Blocked
                                  </span>
                                )}
                              </div>
                              {contactLine && (
                                <p className="mt-0.5 truncate text-[11px] text-muted">
                                  {contactLine}
                                </p>
                              )}
                            </div>

                            <div className="col-span-2 tabular-nums">
                              <span className="font-semibold text-foreground">
                                {acc.ordersCount}
                              </span>{" "}
                              <span className="text-muted">
                                · Rs {acc.totalSpent.toLocaleString()}
                              </span>
                            </div>

                            <div className="col-span-2 font-semibold tabular-nums text-foreground">
                              {formatBytesGb(acc.totalUsedBytes)}
                            </div>

                            <div className="col-span-2">
                              {hasClients ? (
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() => toggleExpanded(acc.uid)}
                                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${isExpanded
                                      ? "border-foreground bg-surface-subtle text-foreground"
                                      : "border-border bg-surface text-foreground hover:bg-surface-subtle"
                                    }`}
                                >
                                  <span className="tabular-nums">
                                    {acc.activeCount} / 3
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className={`text-[10px] text-muted transition-transform ${isExpanded ? "rotate-180" : ""
                                      }`}
                                  >
                                    ▾
                                  </span>
                                </button>
                              ) : (
                                <span className="tabular-nums text-muted">0 / 3</span>
                              )}
                            </div>

                            <div className="col-span-2 text-right">
                              <Link
                                href={`/admin/accounts/${encodeURIComponent(acc.uid)}`}
                                className="font-medium text-brand-text hover:underline"
                              >
                                Manage →
                              </Link>
                            </div>
                          </div>

                          {/* Mobile Row */}
                          <div className="space-y-2.5 p-4 text-xs md:hidden">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Link
                                    href={`/admin/accounts/${encodeURIComponent(
                                      acc.uid
                                    )}`}
                                    className="truncate text-sm font-semibold text-foreground hover:text-brand-text"
                                  >
                                    {acc.name}
                                  </Link>
                                  {acc.isPersonal && (
                                    <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-medium text-brand-text">
                                      Personal
                                    </span>
                                  )}
                                  {acc.blocked && (
                                    <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[10px] font-medium text-danger-text">
                                      Blocked
                                    </span>
                                  )}
                                </div>
                                {contactLine && (
                                  <p className="mt-0.5 truncate text-[11px] text-muted">
                                    {contactLine}
                                  </p>
                                )}
                              </div>
                              <Link
                                href={`/admin/accounts/${encodeURIComponent(acc.uid)}`}
                                className="shrink-0 font-medium text-brand-text"
                              >
                                Manage →
                              </Link>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-muted">
                              <span className="tabular-nums">
                                {acc.ordersCount} orders · Rs{" "}
                                {acc.totalSpent.toLocaleString()} ·{" "}
                                {formatBytesGb(acc.totalUsedBytes)}
                              </span>
                              {hasClients ? (
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() => toggleExpanded(acc.uid)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-subtle/70 px-2.5 py-1 text-[11px] font-medium text-foreground"
                                >
                                  <span>{acc.activeCount} / 3 clients</span>
                                  <span
                                    aria-hidden="true"
                                    className={`text-[10px] transition-transform ${isExpanded ? "rotate-180" : ""
                                      }`}
                                  >
                                    ▾
                                  </span>
                                </button>
                              ) : (
                                <span>0 / 3 clients</span>
                              )}
                            </div>
                          </div>

                          {/* Expanded Clients Drawer */}
                          {isExpanded && hasClients && (
                            <div className="mx-3 mb-3 overflow-hidden rounded-xl border border-border/80 border-l-2 border-l-brand/60 bg-background/50 divide-y divide-border/60 md:mx-5 md:mb-3.5">
                              {acc.connections.map((client) => {
                                const { isExpired, isLow, usedBytes, pct } =
                                  getClientStatus(client, nowMs);
                                const limitLabel =
                                  client.limit && client.limit > 0
                                    ? formatBytesGb(client.limit)
                                    : "Unlimited";
                                const inboundLabel =
                                  typeof client.inboundId === "number"
                                    ? inboundsMap[client.inboundId]
                                    : undefined;

                                return (
                                  <Link
                                    key={client.id}
                                    href={`/admin/clients/${encodeURIComponent(
                                      client.id
                                    )}`}
                                    className="grid grid-cols-1 items-center gap-2.5 px-4 py-2.5 text-xs transition-colors hover:bg-surface-subtle/60 md:grid-cols-12 md:gap-4"
                                  >
                                    <div className="min-w-0 md:col-span-4">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="truncate font-mono text-[11px] font-medium text-foreground/90">
                                          {client.xuiName || client.id}
                                        </span>
                                        {inboundLabel && (
                                          <span className="shrink-0 rounded-md border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted">
                                            {inboundLabel}
                                          </span>
                                        )}
                                      </div>
                                      <p className="mt-0.5 truncate text-[11px] text-muted">
                                        {client.limit === 0
                                          ? "Unlimited"
                                          : formatPlanName(
                                            client.planId,
                                            client.planId
                                              ? plansGbMap[client.planId]
                                              : undefined
                                          )}{" "}
                                        ·{" "}
                                        {client.devices === 0
                                          ? "Unlim conn"
                                          : client.devices === 3
                                            ? "3 conn"
                                            : client.devices === 2
                                              ? "2 conn"
                                              : "1 conn"}
                                      </p>
                                    </div>

                                    <div className="md:col-span-4">
                                      <div className="flex items-center justify-between text-[11px]">
                                        <span className="text-muted">
                                          <strong className="font-medium text-foreground tabular-nums">
                                            {formatBytesGb(usedBytes)}
                                          </strong>{" "}
                                          / {limitLabel}
                                        </span>
                                        {client.limit && client.limit > 0 ? (
                                          <span className="tabular-nums text-muted">
                                            {pct}%
                                          </span>
                                        ) : null}
                                      </div>
                                      {client.limit && client.limit > 0 ? (
                                        <div className="mt-1 h-1 overflow-hidden rounded-full bg-border">
                                          <div
                                            className={`h-full rounded-full ${isExpired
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
                                      <span className="text-[11px] tabular-nums text-muted">
                                        {client.expiry ? (
                                          <>
                                            {formatAdminMsDate(client.expiry)}
                                            {(() => {
                                              const cd = formatExpiryCountdown(
                                                client.expiry,
                                                nowMs
                                              );
                                              return cd ? ` · ${cd}` : "";
                                            })()}
                                          </>
                                        ) : (
                                          "No expiry"
                                        )}
                                      </span>
                                      <span
                                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${client.serverMissing
                                            ? "bg-danger-soft text-danger-text"
                                            : isExpired
                                              ? "bg-danger-soft text-danger-text"
                                              : isLow
                                                ? "bg-amber-soft text-amber-text"
                                                : "bg-teal-soft text-teal-text"
                                          }`}
                                      >
                                        {client.serverMissing
                                          ? "Missing"
                                          : isExpired
                                            ? "Expired"
                                            : isLow
                                              ? "Low data"
                                              : "Active"}
                                      </span>
                                    </div>
                                  </Link>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            ))}

          <PaginationControls
            page={safePage}
            totalPages={totalPages}
            totalItems={orderedFiltered.length}
            pageSize={pageSize}
            pageSizeOptions={[10, 15, 25, 50]}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(0);
            }}
            itemLabel="accounts"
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
      title="Accounts"
      subtitle="Customer accounts, order totals, and connected VPN clients"
    >
      {() => <AdminAccountsContent />}
    </AdminGuard>
  );
}
