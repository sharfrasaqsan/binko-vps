"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { CardSkeleton, ListSkeleton } from "@/components/LoadingSkeleton";
import { PaginationControls } from "@/components/PaginationControls";
import {
  formatAdminDate,
  formatAdminMsDate,
  formatBytesGb,
  formatExpiryCountdown,
  type AdminClientDoc,
  type AdminOrderDoc,
  type TicketDoc,
} from "@/components/admin/types";
import { formatPlanName } from "@/components/plans/types";

function AdminAccountDetail({ uid }: { uid: string }) {
  const [userDoc, setUserDoc] = useState<{
    name?: string;
    phone?: string;
    blocked?: boolean;
    isPersonal?: boolean;
  } | null>(null);
  const [connections, setConnections] = useState<AdminClientDoc[]>([]);
  const [orders, setOrders] = useState<AdminOrderDoc[]>([]);
  const [history, setHistory] = useState<AdminOrderDoc[]>([]);
  const [tickets, setTickets] = useState<TicketDoc[]>([]);
  const [plansGbMap, setPlansGbMap] = useState<Record<string, number>>({});
  const [inboundsMap, setInboundsMap] = useState<Record<number, string>>({});

  const [nameInput, setNameInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [blockedInput, setBlockedInput] = useState(false);
  const [personalInput, setPersonalInput] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const [ordersPage, setOrdersPage] = useState(0);
  const [ticketsPage, setTicketsPage] = useState(0);
  const [confirmDeleteOrderKey, setConfirmDeleteOrderKey] = useState<
    string | null
  >(null);
  const [deletingOrderKey, setDeletingOrderKey] = useState<string | null>(null);

  useEffect(() => {
    const db = getFirebaseDb();
    const ready = new Set<string>();
    const markReady = (key: string) => {
      ready.add(key);
      if (ready.size >= 6) setLoading(false);
    };

    const unsubUser = onSnapshot(
      doc(db, "users", uid),
      (snap) => {
        setNowMs(Date.now());
        if (snap.exists()) {
          const data = snap.data() as {
            name?: string;
            phone?: string;
            blocked?: boolean;
            isPersonal?: boolean;
          };
          setUserDoc(data);
          setNameInput(data.name ?? "");
          setPhoneInput(data.phone ?? "");
          setBlockedInput(data.blocked === true);
          setPersonalInput(data.isPersonal === true);
        } else {
          setUserDoc(null);
        }
        markReady("user");
      },
      () => {
        setNowMs(Date.now());
        markReady("user");
      }
    );

    const unsubClients = onSnapshot(
      query(collection(db, "clients"), where("uid", "==", uid), limit(20)),
      (snap) => {
        setNowMs(Date.now());
        setConnections(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminClientDoc, "id">),
          }))
        );
        markReady("clients");
      },
      () => {
        setNowMs(Date.now());
        markReady("clients");
      }
    );

    const unsubOrders = onSnapshot(
      query(collection(db, "orders"), where("uid", "==", uid), limit(50)),
      (snap) => {
        setOrders(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminOrderDoc, "id">),
          }))
        );
        markReady("orders");
      },
      () => markReady("orders")
    );

    const unsubHistory = onSnapshot(
      query(
        collection(db, "orderHistory"),
        where("uid", "==", uid),
        limit(100)
      ),
      (snap) => {
        setHistory(
          snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AdminOrderDoc, "id">),
            }))
            .sort(
              (a, b) =>
                (b.completedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0) -
                (a.completedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0)
            )
        );
        markReady("history");
      },
      () => markReady("history")
    );

    const unsubTickets = onSnapshot(
      query(collection(db, "tickets"), where("uid", "==", uid), limit(50)),
      (snap) => {
        setTickets(
          snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<TicketDoc, "id">),
            }))
            .sort(
              (a, b) =>
                (b.lastMessageAt?.toMillis?.() ?? 0) -
                (a.lastMessageAt?.toMillis?.() ?? 0)
            )
        );
        markReady("tickets");
      },
      () => markReady("tickets")
    );

    getDocs(collection(db, "plans"))
      .then((snap) => {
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
          if (Number.isFinite(numId) && label) map[numId] = label;
        }
        setInboundsMap(map);
      })
      .catch(() => {});

    const timer = setInterval(() => setNowMs(Date.now()), 60_000);

    return () => {
      clearInterval(timer);
      unsubUser();
      unsubClients();
      unsubOrders();
      unsubHistory();
      unsubTickets();
    };
  }, [uid]);

  async function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!userDoc) return;
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      const db = getFirebaseDb();
      await updateDoc(doc(db, "users", uid), {
        name: nameInput.trim().slice(0, 120) || "Client",
        phone: phoneInput.trim().slice(0, 32),
        blocked: blockedInput,
        isPersonal: personalInput,
        updatedAt: serverTimestamp(),
      });
      setSaved(true);
    } catch {
      setError("Could not update account. Check Firestore rules.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <CardSkeleton lines={3} />
        <ListSkeleton count={3} />
      </div>
    );
  }

  async function handleDeleteOrderItem(item: {
    id: string;
    inOrders: boolean;
    inHistory: boolean;
  }) {
    setError(null);
    setDeletingOrderKey(item.id);
    try {
      const db = getFirebaseDb();
      const tasks: Promise<void>[] = [];
      if (item.inOrders) {
        tasks.push(deleteDoc(doc(db, "orders", item.id)));
      }
      if (item.inHistory) {
        tasks.push(deleteDoc(doc(db, "orderHistory", item.id)));
      }
      await Promise.all(tasks);
      setConfirmDeleteOrderKey(null);
    } catch {
      setError(
        "Could not delete order record. Make sure updated Firestore rules are published."
      );
    } finally {
      setDeletingOrderKey(null);
    }
  }

  const activeConnections = connections.filter((c) => !c.serverMissing);
  const combinedOrders = (() => {
    const byId = new Map<
      string,
      AdminOrderDoc & { inOrders: boolean; inHistory: boolean }
    >();
    for (const o of orders) {
      byId.set(o.id, { ...o, inOrders: true, inHistory: false });
    }
    for (const h of history) {
      const existing = byId.get(h.id);
      if (existing) {
        byId.set(h.id, { ...existing, ...h, inOrders: true, inHistory: true });
      } else {
        byId.set(h.id, { ...h, inOrders: false, inHistory: true });
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) =>
        (b.completedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0) -
        (a.completedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0)
    );
  })();
  const totalOrdersCount = combinedOrders.length;
  const isPersonalAccount = userDoc?.isPersonal === true;
  const totalSpent = isPersonalAccount
    ? 0
    : history
        .filter(
          (h) => (h.status ?? "completed") === "completed" && !h.isPersonal
        )
        .reduce(
          (sum, h) => sum + (typeof h.amount === "number" ? h.amount : 0),
          0
        );
  const displayName =
    userDoc?.name ||
    connections[0]?.name ||
    connections[0]?.xuiName ||
    uid;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/admin/clients"
            className="text-xs font-medium text-brand-text hover:underline"
          >
            ← Back to accounts
          </Link>
          <h2 className="mt-1 text-xl font-bold text-foreground">
            {displayName}
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {[userDoc?.phone, connections[0]?.email]
              .filter(Boolean)
              .join(" · ") || "Customer account"}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-muted select-all">
            UID: {uid}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPersonalAccount && (
            <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-medium text-brand-text">
              Personal account
            </span>
          )}
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              userDoc?.blocked
                ? "bg-danger-soft text-danger-text"
                : "bg-teal-soft text-teal-text"
            }`}
          >
            {userDoc?.blocked ? "Orders blocked" : "Active account"}
          </span>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-muted">Connections</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            {activeConnections.length} / 3
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-muted">Total orders</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            {totalOrdersCount}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-muted">Total spent</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            Rs {totalSpent.toLocaleString()}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs font-medium text-muted">Support tickets</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            {tickets.length}
          </p>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger-text"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Profile & Access */}
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm lg:col-span-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Profile &amp; access
          </h3>

          {!userDoc ? (
            <p className="mt-3 text-xs text-muted">
              This user hasn&apos;t saved a profile document yet.
            </p>
          ) : (
            <form onSubmit={handleSaveAccount} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-[11px] font-medium text-muted">
                  Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={nameInput}
                  onChange={(e) => {
                    setNameInput(e.target.value);
                    setSaved(false);
                  }}
                  className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-muted">
                  WhatsApp / Phone number
                </label>
                <input
                  type="tel"
                  maxLength={32}
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value);
                    setSaved(false);
                  }}
                  placeholder="+94771234567"
                  className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-surface-subtle/50 px-3 py-2.5 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={personalInput}
                  onChange={(e) => {
                    setPersonalInput(e.target.checked);
                    setSaved(false);
                  }}
                  className="h-4 w-4 rounded border-border accent-brand"
                />
                <span>Personal / Free account (exclude from revenue)</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-surface-subtle/50 px-3 py-2.5 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={blockedInput}
                  onChange={(e) => {
                    setBlockedInput(e.target.checked);
                    setSaved(false);
                  }}
                  className="h-4 w-4 rounded border-border accent-danger"
                />
                <span>Block this account from placing new orders</span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-1">
                {saved && (
                  <span className="text-xs font-medium text-teal-text">
                    Saved
                  </span>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save account"}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Right: Connections, Orders & Tickets stacked cleanly */}
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                VPN connections ({activeConnections.length} / 3)
              </h3>
              <Link
                href="/admin/orders"
                className="text-xs font-medium text-brand-text hover:underline"
              >
                Open orders →
              </Link>
            </div>

            {connections.length === 0 ? (
              <p className="mt-3 text-xs text-muted">
                No VPN connections provisioned for this account yet.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {connections.map((c) => {
                  const used = (c.upload ?? 0) + (c.download ?? 0);
                  const limitBytes = c.limit ?? 0;
                  const isExpired = Boolean(
                    c.expiry && c.expiry > 0 && c.expiry <= nowMs
                  );
                  return (
                    <Link
                      key={c.id}
                      href={`/admin/clients/${encodeURIComponent(c.id)}`}
                      className="flex items-center justify-between gap-3 rounded-xl bg-surface-subtle/60 p-3 text-xs transition-colors hover:bg-surface-subtle"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono font-semibold text-foreground">
                          {c.xuiName || c.id}
                          {typeof c.inboundId === "number" &&
                          inboundsMap[c.inboundId]
                            ? ` · ${inboundsMap[c.inboundId]}`
                            : ""}
                        </p>
                        <p className="mt-0.5 text-muted">
                          {c.limit === 0
                            ? "Unlimited"
                            : formatPlanName(
                                c.planId,
                                c.planId ? plansGbMap[c.planId] : undefined
                              )}{" "}
                          ·{" "}
                          {c.devices === 0
                            ? "Unlim"
                            : c.devices === 3
                            ? "3"
                            : c.devices === 2
                            ? "2"
                            : "1"}{" "}
                          conn · {formatBytesGb(used)}
                          {limitBytes > 0
                            ? ` / ${formatBytesGb(limitBytes)}`
                            : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            c.serverMissing
                              ? "bg-danger-soft text-danger-text"
                              : isExpired
                              ? "bg-danger-soft text-danger-text"
                              : "bg-teal-soft text-teal-text"
                          }`}
                        >
                          {c.serverMissing
                            ? "Missing"
                            : isExpired
                            ? "Expired"
                            : "Active"}
                        </span>
                        <p className="mt-1 text-[11px] tabular-nums text-muted">
                          {c.expiry ? (
                            <>
                              {formatAdminMsDate(c.expiry)}
                              {(() => {
                                const cd = formatExpiryCountdown(
                                  c.expiry,
                                  nowMs
                                );
                                return cd ? ` · ${cd}` : "";
                              })()}
                            </>
                          ) : (
                            "No expiry"
                          )}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Orders ({totalOrdersCount})
            </h3>
            {totalOrdersCount === 0 ? (
              <p className="mt-3 text-xs text-muted">No orders yet.</p>
            ) : (
              <>
                <ul className="mt-3 space-y-2 text-xs">
                  {combinedOrders
                    .slice(
                      Math.min(
                        ordersPage,
                        Math.max(0, Math.ceil(totalOrdersCount / 5) - 1)
                      ) * 5,
                      (Math.min(
                        ordersPage,
                        Math.max(0, Math.ceil(totalOrdersCount / 5) - 1)
                      ) +
                        1) *
                        5
                    )
                    .map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-subtle/60 px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-foreground">
                        {formatPlanName(
                          item.planId,
                          item.planId ? plansGbMap[item.planId] : undefined
                        )}{" "}
                        · {item.months ?? "—"} mo ·{" "}
                        {item.devices === 3
                          ? "3"
                          : item.devices === 2
                          ? "2"
                          : "1"}{" "}
                        conn
                      </p>
                      <p className="mt-0.5 text-muted">
                        {formatAdminDate(item.completedAt ?? item.createdAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <div className="text-right">
                        {isPersonalAccount || item.isPersonal ? (
                          <p className="font-semibold tabular-nums">
                            Rs 0{" "}
                            <span className="text-[10px] font-medium text-brand-text">
                              (Personal)
                            </span>
                          </p>
                        ) : (
                          typeof item.amount === "number" && (
                            <p className="font-semibold tabular-nums">
                              Rs {item.amount}
                            </p>
                          )
                        )}
                        <span className="text-[11px] capitalize text-muted">
                          {item.status ?? "completed"}
                        </span>
                      </div>

                      {confirmDeleteOrderKey === item.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingOrderKey === item.id}
                            onClick={() => handleDeleteOrderItem(item)}
                            className="rounded-lg bg-danger px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-60"
                          >
                            {deletingOrderKey === item.id
                              ? "Removing..."
                              : "Confirm"}
                          </button>
                          <button
                            type="button"
                            disabled={deletingOrderKey === item.id}
                            onClick={() => setConfirmDeleteOrderKey(null)}
                            className="rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-medium text-muted hover:text-foreground"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label="Delete order"
                          title="Delete order"
                          onClick={() => setConfirmDeleteOrderKey(item.id)}
                          className="rounded-lg border border-danger/30 bg-surface p-1.5 text-danger-text transition-colors hover:bg-danger-soft/40 motion-reduce:transition-none"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 20 20"
                            fill="currentColor"
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          >
                            <path
                              fillRule="evenodd"
                              d="M8.75 1A2.75 2.75 0 0 0 6 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 1 0 .23 1.482l.149-.022.841 10.518A2.75 2.75 0 0 0 7.596 19h4.807a2.75 2.75 0 0 0 2.742-2.53l.841-10.52.149.023a.75.75 0 0 0 .23-1.482A41.03 41.03 0 0 0 14 4.193V3.75A2.75 2.75 0 0 0 11.25 1h-2.5ZM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4ZM8.58 7.72a.75.75 0 0 0-1.5.06l.3 7.5a.75.75 0 1 0 1.5-.06l-.3-7.5Zm4.34.06a.75.75 0 1 0-1.5-.06l-.3 7.5a.75.75 0 1 0 1.5.06l.3-7.5Z"
                              clipRule="evenodd"
                            />
                          </svg>
                        </button>
                      )}
                    </div>
                  </li>
                    ))}
                </ul>
                <div className="mt-3">
                  <PaginationControls
                    page={Math.min(
                      ordersPage,
                      Math.max(0, Math.ceil(totalOrdersCount / 5) - 1)
                    )}
                    totalPages={Math.max(1, Math.ceil(totalOrdersCount / 5))}
                    totalItems={totalOrdersCount}
                    itemLabel="orders"
                    onPageChange={setOrdersPage}
                  />
                </div>
              </>
            )}
          </section>

          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Support tickets ({tickets.length})
            </h3>
            {tickets.length === 0 ? (
              <p className="mt-3 text-xs text-muted">No tickets opened.</p>
            ) : (
              <>
                <ul className="mt-3 space-y-2 text-xs">
                  {tickets
                    .slice(
                      Math.min(
                        ticketsPage,
                        Math.max(0, Math.ceil(tickets.length / 5) - 1)
                      ) * 5,
                      (Math.min(
                        ticketsPage,
                        Math.max(0, Math.ceil(tickets.length / 5) - 1)
                      ) +
                        1) *
                        5
                    )
                    .map((t) => (
                  <li key={t.id}>
                    <Link
                      href={`/admin/tickets?id=${encodeURIComponent(t.id)}`}
                      className="flex items-center justify-between gap-3 rounded-xl bg-surface-subtle/60 px-3 py-2.5 hover:bg-surface-subtle"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-foreground">
                          {t.subject}
                        </p>
                        <p className="mt-0.5 text-muted">
                          {t.category} · {formatAdminDate(t.lastMessageAt)}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-medium capitalize text-muted">
                        {t.status}
                      </span>
                    </Link>
                  </li>
                    ))}
                </ul>
                <div className="mt-3">
                  <PaginationControls
                    page={Math.min(
                      ticketsPage,
                      Math.max(0, Math.ceil(tickets.length / 5) - 1)
                    )}
                    totalPages={Math.max(1, Math.ceil(tickets.length / 5))}
                    totalItems={tickets.length}
                    itemLabel="tickets"
                    onPageChange={setTicketsPage}
                  />
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default function AdminAccountDetailPage() {
  const params = useParams<{ uid: string }>();
  const uid = params?.uid ? decodeURIComponent(params.uid) : "";

  return (
    <AdminGuard
      title="Account details"
      subtitle="Manage user profile, connections, and order access"
    >
      {() => (uid ? <AdminAccountDetail uid={uid} /> : null)}
    </AdminGuard>
  );
}
