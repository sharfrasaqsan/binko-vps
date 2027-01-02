"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  where,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { CardSkeleton, ListSkeleton } from "@/components/LoadingSkeleton";
import {
  formatAdminDate,
  formatAdminMsDate,
  formatBytesGb,
  type AdminClientDoc,
  type AdminOrderDoc,
  type LeadDoc,
  type ServerBandwidthDoc,
  type TicketDoc,
} from "@/components/admin/types";
import { formatPlanName } from "@/components/plans/types";

const BANDWIDTH_LIMIT_BYTES = 2000 * 1024 ** 3;
const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

function extractPhoneDigits(raw: string | undefined): string {
  if (!raw || raw.includes("@")) return "";
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 7 ? digits : "";
}

function findClientPhone(
  client: AdminClientDoc,
  userProfiles: Record<string, { name?: string; phone?: string }>,
  leads: LeadDoc[]
): string {
  const ownerUid = client.uid || client.id;
  const fromUserProfile = extractPhoneDigits(userProfiles[ownerUid]?.phone);
  if (fromUserProfile) return fromUserProfile;

  const direct = extractPhoneDigits(client.phone);
  if (direct) return direct;

  const clientName = (
    userProfiles[ownerUid]?.name ||
    client.name ||
    client.xuiName ||
    ""
  )
    .trim()
    .toLowerCase();
  if (!clientName) return "";
  const matchedLead = leads.find(
    (l) => l.name.trim().toLowerCase() === clientName
  );
  return extractPhoneDigits(matchedLead?.contact);
}

function resolveClientPlanLabel(
  client: AdminClientDoc,
  plansGbMap: Record<string, number>
): string {
  if (typeof client.limit === "number") {
    if (client.limit === 0) return "Unlimited";
    if (client.limit > 0) {
      return formatPlanName(
        client.planId,
        Math.round(client.limit / 1024 ** 3)
      );
    }
  }
  const planGb = client.planId ? plansGbMap[client.planId] : undefined;
  return formatPlanName(client.planId, planGb);
}

function buildExpiryWhatsAppUrl(
  phoneDigits: string,
  client: AdminClientDoc,
  plansGbMap: Record<string, number>
): string {
  const name = client.name || client.xuiName || "there";
  const plan = resolveClientPlanLabel(client, plansGbMap);
  const endDate = formatAdminMsDate(client.expiry);
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (typeof window !== "undefined" ? window.location.origin : "") ||
    "https://binko-vps.vercel.app";
  const renewParams = new URLSearchParams();
  if (client.id) renewParams.set("renewClientId", client.id);
  if (client.planId) renewParams.set("planId", client.planId);
  if (client.devices === 1 || client.devices === 2 || client.devices === 3) {
    renewParams.set("devices", String(client.devices));
  }
  const query = renewParams.toString();
  const renewUrl = `${appUrl.replace(/\/+$/, "")}/plans${
    query ? `?${query}` : ""
  }`;
  const text = [
    `Hi ${name},`,
    "",
    `Your Binko *${plan}* plan ends on *${endDate}*.`,
    "Renew anytime from your dashboard to stay connected without interruption:",
    renewUrl,
  ].join("\n");
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`;
}

function AdminDashboardContent() {
  const [orders, setOrders] = useState<AdminOrderDoc[]>([]);
  const [clients, setClients] = useState<AdminClientDoc[]>([]);
  const [tickets, setTickets] = useState<TicketDoc[]>([]);
  const [leads, setLeads] = useState<LeadDoc[]>([]);
  const [monthHistory, setMonthHistory] = useState<AdminOrderDoc[]>([]);
  const [userProfiles, setUserProfiles] = useState<
    Record<string, { name?: string; phone?: string; isPersonal?: boolean }>
  >({});
  const [plansGbMap, setPlansGbMap] = useState<Record<string, number>>({});
  const [bandwidth, setBandwidth] = useState<ServerBandwidthDoc | null>(null);
  const [health, setHealth] = useState<{
    lastSyncAt?: Timestamp | null;
    lastProvisionAt?: Timestamp | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const db = getFirebaseDb();
    const now = new Date();
    const monthKey = now.toISOString().slice(0, 7);
    const monthStart = Timestamp.fromDate(
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    );

    let cancelled = false;
    const ready = new Set<string>();
    const markReady = (key: string) => {
      if (cancelled) return;
      ready.add(key);
      if (ready.size >= 8) {
        setLoading(false);
      }
    };

    const onListenerError = (key: string) => () => {
      if (cancelled) return;
      setError("Some dashboard data could not be loaded. Please refresh.");
      markReady(key);
    };

    const unsubOrders = onSnapshot(
      query(
        collection(db, "orders"),
        where("status", "in", ["pending", "approved", "processing", "failed"]),
        limit(200)
      ),
      (snap) => {
        setOrders(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AdminOrderDoc, "id">) }))
            .sort(
              (a, b) =>
                (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
            )
        );
        markReady("orders");
      },
      onListenerError("orders")
    );

    const unsubClients = onSnapshot(
      query(collection(db, "clients"), limit(500)),
      (snap) => {
        setNowMs(Date.now());
        setClients(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminClientDoc, "id">),
          }))
        );
        markReady("clients");
      },
      onListenerError("clients")
    );

    const unsubTickets = onSnapshot(
      query(
        collection(db, "tickets"),
        orderBy("lastMessageAt", "desc"),
        limit(25)
      ),
      (snap) => {
        setTickets(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<TicketDoc, "id">),
          }))
        );
        markReady("tickets");
      },
      onListenerError("tickets")
    );

    getDocs(
      query(collection(db, "leads"), orderBy("updatedAt", "desc"), limit(50))
    )
      .then((snap) => {
        if (cancelled) return;
        setLeads(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<LeadDoc, "id">),
          }))
        );
        markReady("leads");
      })
      .catch(onListenerError("leads"));

    const unsubMonthHistory = onSnapshot(
      query(
        collection(db, "orderHistory"),
        where("completedAt", ">=", monthStart),
        orderBy("completedAt", "desc"),
        limit(500)
      ),
      (snap) => {
        setMonthHistory(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminOrderDoc, "id">),
          }))
        );
        markReady("monthHistory");
      },
      onListenerError("monthHistory")
    );

    const unsubBandwidth = onSnapshot(
      doc(db, "serverStats", monthKey),
      (snap) => {
        setBandwidth(
          snap.exists() ? (snap.data() as ServerBandwidthDoc) : null
        );
        markReady("bandwidth");
      },
      onListenerError("bandwidth")
    );

    const unsubHealth = onSnapshot(
      doc(db, "serverStats", "health"),
      (snap) => {
        setHealth(
          snap.exists()
            ? (snap.data() as {
                lastSyncAt?: Timestamp | null;
                lastProvisionAt?: Timestamp | null;
              })
            : null
        );
        markReady("health");
      },
      () => {
        markReady("health");
      }
    );

    getDocs(query(collection(db, "users"), limit(500)))
      .then((snap) => {
        if (cancelled) return;
        const map: Record<
          string,
          { name?: string; phone?: string; isPersonal?: boolean }
        > = {};
        for (const d of snap.docs) {
          map[d.id] = d.data() as {
            name?: string;
            phone?: string;
            isPersonal?: boolean;
          };
        }
        setUserProfiles(map);
        markReady("users");
      })
      .catch(onListenerError("users"));

    getDocs(collection(db, "plans"))
      .then((snap) => {
        if (cancelled) return;
        const map: Record<string, number> = {};
        for (const d of snap.docs) {
          const gb = d.data()?.gb;
          if (typeof gb === "number") map[d.id] = gb;
        }
        setPlansGbMap(map);
      })
      .catch(() => {});

    const nowInitTimer = setTimeout(() => setNowMs(Date.now()), 0);
    const nowInterval = setInterval(() => setNowMs(Date.now()), 60_000);

    return () => {
      cancelled = true;
      clearTimeout(nowInitTimer);
      clearInterval(nowInterval);
      unsubOrders();
      unsubClients();
      unsubTickets();
      unsubMonthHistory();
      unsubBandwidth();
      unsubHealth();
    };
  }, []);

  const pendingOrders = useMemo(
    () => orders.filter((o) => o.status === "pending"),
    [orders]
  );
  const attentionOrders = useMemo(
    () =>
      orders.filter((o) => o.status === "approved" || o.status === "failed"),
    [orders]
  );
  const openTickets = useMemo(
    () =>
      tickets.filter((t) => t.status === "open" || t.status === "in_progress"),
    [tickets]
  );
  const activeLeads = useMemo(
    () => leads.filter((l) => l.status !== "converted" && l.status !== "lost"),
    [leads]
  );

  const commercialClients = useMemo(
    () =>
      clients.filter((c) => {
        if (c.serverMissing === true) return false;
        const ownerUid = c.uid || c.id;
        return userProfiles[ownerUid]?.isPersonal !== true;
      }),
    [clients, userProfiles]
  );

  const personalClientsCount = clients.length - commercialClients.length;

  const activeClientsCount = useMemo(
    () =>
      nowMs === null
        ? commercialClients.length
        : commercialClients.filter((c) => !c.expiry || c.expiry > nowMs).length,
    [commercialClients, nowMs]
  );

  const expiringSoon = useMemo(
    () =>
      nowMs === null
        ? []
        : commercialClients
            .filter(
              (c) =>
                typeof c.expiry === "number" &&
                c.expiry > nowMs &&
                c.expiry <= nowMs + FIVE_DAYS_MS
            )
            .sort((a, b) => (a.expiry ?? 0) - (b.expiry ?? 0)),
    [commercialClients, nowMs]
  );

  const completedMonthOrders = useMemo(
    () =>
      monthHistory.filter((item) => {
        if ((item.status ?? "completed") !== "completed") return false;
        if (item.isPersonal === true) return false;
        if (item.uid && userProfiles[item.uid]?.isPersonal === true) return false;
        return true;
      }),
    [monthHistory, userProfiles]
  );
  const monthlyRevenue = useMemo(
    () =>
      completedMonthOrders.reduce(
        (sum, item) => sum + (typeof item.amount === "number" ? item.amount : 0),
        0
      ),
    [completedMonthOrders]
  );

  const bandwidthUsed = bandwidth?.usedBytes ?? 0;
  const bandwidthPct = Math.min(
    100,
    Math.round((bandwidthUsed / BANDWIDTH_LIMIT_BYTES) * 100)
  );
  const bandwidthTone =
    bandwidthPct >= 90
      ? "danger"
      : bandwidthPct >= 70
      ? "warning"
      : "healthy";

  return (
    <div className="space-y-8">
      {error && (
        <div
          role="alert"
          className="border-l-2 border-danger bg-danger-soft/60 px-4 py-3 text-xs text-danger-text"
        >
          {error}
        </div>
      )}
      {/* KPI Strip */}
      {loading ? (
        <div className="space-y-6">
          <CardSkeleton lines={3} />
          <ListSkeleton count={4} columns={2} />
        </div>
      ) : (
        <>
      {health && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                nowMs !== null &&
                health.lastSyncAt?.toMillis?.() &&
                nowMs - health.lastSyncAt.toMillis() < 15 * 60 * 1000
                  ? "bg-teal"
                  : "bg-amber"
              }`}
            />
            <span className="font-medium text-foreground">
              {nowMs !== null &&
              health.lastSyncAt?.toMillis?.() &&
              nowMs - health.lastSyncAt.toMillis() < 15 * 60 * 1000
                ? "VPS Sync Online"
                : "VPS Sync Delayed / Offline"}
            </span>
          </div>
          <span className="text-muted">
            Last sync: {formatAdminDate(health.lastSyncAt)}
          </span>
        </div>
      )}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Link
          href="/admin/orders"
          className="rounded-2xl border border-border bg-surface p-4 transition-colors hover:bg-surface-subtle/60 motion-reduce:transition-none"
        >
          <p className="text-xs font-medium text-muted">Pending orders</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {pendingOrders.length}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {attentionOrders.length > 0
              ? `${attentionOrders.length} in progress / failed`
              : "Review & approve"}
          </p>
        </Link>

        <Link
          href="/admin/clients"
          className="rounded-2xl border border-border bg-surface p-4 transition-colors hover:bg-surface-subtle/60 motion-reduce:transition-none"
        >
          <p className="text-xs font-medium text-muted">Clients</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {commercialClients.length}
          </p>
          <p className="mt-1 text-[11px] text-teal-text">
            {activeClientsCount} active
            {personalClientsCount > 0 ? ` · +${personalClientsCount} personal` : ""}
          </p>
        </Link>

        <Link
          href="/admin/tickets"
          className="rounded-2xl border border-border bg-surface p-4 transition-colors hover:bg-surface-subtle/60 motion-reduce:transition-none"
        >
          <p className="text-xs font-medium text-muted">Open tickets</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {openTickets.length}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {tickets.length} recent total
          </p>
        </Link>

        <Link
          href="/admin/leads"
          className="rounded-2xl border border-border bg-surface p-4 transition-colors hover:bg-surface-subtle/60 motion-reduce:transition-none"
        >
          <p className="text-xs font-medium text-muted">Active leads</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {activeLeads.length}
          </p>
          <p className="mt-1 text-[11px] text-muted">Pipeline</p>
        </Link>

        <Link
          href="/admin/orders"
          className="col-span-2 rounded-2xl border border-border bg-surface p-4 transition-colors hover:bg-surface-subtle/60 lg:col-span-1 motion-reduce:transition-none"
        >
          <p className="text-xs font-medium text-muted">Monthly revenue</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            Rs {monthlyRevenue.toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-teal-text">
            {completedMonthOrders.length} completed this month
          </p>
        </Link>
      </section>

      {/* Server Bandwidth & Expiring Soon */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
        {/* Server Bandwidth Meter */}
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Server bandwidth (this month)
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {formatBytesGb(bandwidthUsed)} used of 2,000 GB
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                bandwidthTone === "danger"
                  ? "bg-danger-soft text-danger-text"
                  : bandwidthTone === "warning"
                  ? "bg-amber-soft text-amber-text"
                  : "bg-teal-soft text-teal-text"
              }`}
            >
              {bandwidthPct}%
            </span>
          </div>

          <div className="h-2 overflow-hidden rounded-full bg-surface-subtle">
            <div
              className={`h-full rounded-full transition-all motion-reduce:transition-none ${
                bandwidthTone === "danger"
                  ? "bg-danger"
                  : bandwidthTone === "warning"
                  ? "bg-amber"
                  : "bg-teal"
              }`}
              style={{ width: `${bandwidthPct}%` }}
            />
          </div>

          {bandwidthTone === "danger" ? (
            <p className="border-l-2 border-danger bg-danger-soft/60 px-3 py-2 text-xs font-medium text-danger-text">
              Warning: Monthly server traffic has reached {bandwidthPct}% (90%+ threshold).
            </p>
          ) : bandwidthTone === "warning" ? (
            <p className="border-l-2 border-amber bg-amber-soft/60 px-3 py-2 text-xs font-medium text-amber-text">
              Notice: Monthly server traffic has reached {bandwidthPct}% (70%+ threshold).
            </p>
          ) : (
            <p className="text-[11px] text-muted">
              {bandwidth?.updatedAt
                ? `Last updated ${formatAdminDate(bandwidth.updatedAt)}`
                : "Awaiting next 10-minute sync update from VPS."}
            </p>
          )}
        </section>

        {/* Expiring Soon (Next 5 Days) */}
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Expiring soon (next 5 days)
            </h2>
            <Link
              href="/admin/clients"
              className="text-xs font-medium text-brand-text hover:underline"
            >
              All clients →
            </Link>
          </div>

          {expiringSoon.length === 0 ? (
            <p className="text-xs text-muted">
              No clients expiring in the next 5 days.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {expiringSoon.slice(0, 6).map((client) => {
                const phoneDigits = findClientPhone(client, userProfiles, leads);
                return (
                  <li
                    key={client.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-surface-subtle/60 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/admin/clients/${encodeURIComponent(client.id)}`}
                        className="block truncate text-sm font-medium text-foreground hover:underline"
                      >
                        {client.name || client.xuiName || client.id}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted">
                        {resolveClientPlanLabel(client, plansGbMap)} · Ends{" "}
                        {formatAdminMsDate(client.expiry)}
                      </p>
                    </div>
                    {phoneDigits ? (
                      <a
                        href={buildExpiryWhatsAppUrl(
                          phoneDigits,
                          client,
                          plansGbMap
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle motion-reduce:transition-none"
                      >
                        WhatsApp
                      </a>
                    ) : (
                      <Link
                        href={`/admin/clients/${encodeURIComponent(client.id)}`}
                        className="shrink-0 text-xs font-medium text-muted underline underline-offset-4 hover:text-foreground"
                      >
                        Add phone
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Main Queues */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
        {/* Pending Orders Preview */}
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Pending orders
            </h2>
            <Link
              href="/admin/orders"
              className="text-xs font-medium text-brand-text hover:underline"
            >
              Open orders →
            </Link>
          </div>

          {pendingOrders.length === 0 ? (
            <p className="text-xs text-muted">No pending orders.</p>
          ) : (
            <ul className="space-y-2.5">
              {pendingOrders.slice(0, 5).map((order) => (
                <li
                  key={order.id}
                  className="flex items-start justify-between gap-3 rounded-xl bg-surface-subtle/60 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {order.customerName || order.customerEmail || order.id}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {formatPlanName(
                        order.planId,
                        order.planId ? plansGbMap[order.planId] : undefined
                      )}{" "}
                      · {order.months ?? "—"}{" "}
                      {order.months === 1 ? "month" : "months"} ·{" "}
                      {order.devices === 3
                        ? "3 conn"
                        : order.devices === 2
                        ? "2 conn"
                        : "1 conn"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {formatAdminDate(order.createdAt)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    {typeof order.amount === "number" && (
                      <p className="text-sm font-semibold tabular-nums">
                        Rs {order.amount}
                      </p>
                    )}
                    <span className="mt-1 inline-block rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-medium text-amber-text">
                      Pending
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Open Tickets Preview */}
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Open support tickets
            </h2>
            <Link
              href="/admin/tickets"
              className="text-xs font-medium text-brand-text hover:underline"
            >
              Open inbox →
            </Link>
          </div>

          {openTickets.length === 0 ? (
            <p className="text-xs text-muted">No open tickets.</p>
          ) : (
            <ul className="space-y-2.5">
              {openTickets.slice(0, 5).map((ticket) => (
                <li
                  key={ticket.id}
                  className="flex items-start justify-between gap-3 rounded-xl bg-surface-subtle/60 p-3"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/admin/tickets?id=${encodeURIComponent(ticket.id)}`}
                      className="block truncate text-sm font-medium text-foreground hover:underline"
                    >
                      {ticket.subject}
                    </Link>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {ticket.customerName || ticket.customerEmail} ·{" "}
                      {ticket.category}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {formatAdminDate(ticket.lastMessageAt)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      ticket.priority === "high"
                        ? "bg-danger-soft text-danger-text"
                        : "bg-surface-subtle text-foreground"
                    }`}
                  >
                    {ticket.status === "in_progress" ? "In progress" : "Open"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Recent Leads */}
      <section className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            Recent leads
          </h2>
          <Link
            href="/admin/leads"
            className="text-xs font-medium text-brand-text hover:underline"
          >
            Manage leads →
          </Link>
        </div>

        {leads.length === 0 ? (
          <p className="text-xs text-muted">
            No leads recorded yet. Add prospects in the Leads tab.
          </p>
        ) : (
          <ul className="space-y-2">
            {leads.slice(0, 6).map((lead) => (
              <li
                key={lead.id}
                className="flex items-center justify-between gap-4 rounded-xl bg-surface-subtle/60 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-foreground">
                    {lead.name}
                  </p>
                  <p className="truncate text-muted">
                    {lead.contact}
                    {lead.source ? ` · ${lead.source}` : ""}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-medium capitalize text-muted">
                  {lead.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
        </>
      )}
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <AdminGuard
      title="Dashboard"
      subtitle="Overview of orders, clients, tickets, and leads"
    >
      {() => <AdminDashboardContent />}
    </AdminGuard>
  );
}
