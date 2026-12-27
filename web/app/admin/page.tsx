"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  where,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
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
  const fromUserProfile = extractPhoneDigits(userProfiles[client.id]?.phone);
  if (fromUserProfile) return fromUserProfile;

  const direct = extractPhoneDigits(client.phone);
  if (direct) return direct;

  const clientName = (
    userProfiles[client.id]?.name ||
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

function buildExpiryWhatsAppUrl(phoneDigits: string, client: AdminClientDoc): string {
  const name = client.name || client.xuiName || "there";
  const plan = formatPlanName(client.planId);
  const endDate = formatAdminMsDate(client.expiry);
  const text = `Hi ${name}, your Binko ${plan} plan ends on ${endDate}. Renew anytime on your Binko dashboard to stay connected.`;
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`;
}

function AdminDashboardContent() {
  const [orders, setOrders] = useState<AdminOrderDoc[]>([]);
  const [clients, setClients] = useState<AdminClientDoc[]>([]);
  const [tickets, setTickets] = useState<TicketDoc[]>([]);
  const [leads, setLeads] = useState<LeadDoc[]>([]);
  const [monthHistory, setMonthHistory] = useState<AdminOrderDoc[]>([]);
  const [userProfiles, setUserProfiles] = useState<
    Record<string, { name?: string; phone?: string }>
  >({});
  const [bandwidth, setBandwidth] = useState<ServerBandwidthDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const db = getFirebaseDb();
    const now = new Date();
    const monthKey = now.toISOString().slice(0, 7);
    const monthStart = Timestamp.fromDate(
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    );

    const unsubOrders = onSnapshot(collection(db, "orders"), (snap) => {
      setOrders(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AdminOrderDoc, "id">) }))
          .sort(
            (a, b) =>
              (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
          )
      );
      setLoading(false);
    });

    const unsubClients = onSnapshot(collection(db, "clients"), (snap) => {
      setNowMs(Date.now());
      setClients(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AdminClientDoc, "id">),
        }))
      );
    });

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
      }
    );

    const unsubLeads = onSnapshot(
      query(collection(db, "leads"), orderBy("updatedAt", "desc"), limit(50)),
      (snap) => {
        setLeads(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<LeadDoc, "id">),
          }))
        );
      }
    );

    const unsubMonthHistory = onSnapshot(
      query(
        collection(db, "orderHistory"),
        where("completedAt", ">=", monthStart),
        orderBy("completedAt", "desc")
      ),
      (snap) => {
        setMonthHistory(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminOrderDoc, "id">),
          }))
        );
      }
    );

    const unsubBandwidth = onSnapshot(
      doc(db, "serverStats", monthKey),
      (snap) => {
        setBandwidth(
          snap.exists() ? (snap.data() as ServerBandwidthDoc) : null
        );
      }
    );

    const unsubUsers = onSnapshot(collection(db, "users"), (snap) => {
      const map: Record<string, { name?: string; phone?: string }> = {};
      for (const d of snap.docs) {
        map[d.id] = d.data() as { name?: string; phone?: string };
      }
      setUserProfiles(map);
    });

    return () => {
      unsubOrders();
      unsubClients();
      unsubTickets();
      unsubLeads();
      unsubMonthHistory();
      unsubBandwidth();
      unsubUsers();
    };
  }, []);

  const pendingOrders = orders.filter((o) => o.status === "pending");
  const attentionOrders = orders.filter(
    (o) => o.status === "approved" || o.status === "failed"
  );
  const openTickets = tickets.filter(
    (t) => t.status === "open" || t.status === "in_progress"
  );
  const activeLeads = leads.filter(
    (l) => l.status !== "converted" && l.status !== "lost"
  );

  const activeClientsCount =
    nowMs === null
      ? clients.length
      : clients.filter((c) => !c.expiry || c.expiry > nowMs).length;

  const expiringSoon =
    nowMs === null
      ? []
      : clients
          .filter(
            (c) =>
              typeof c.expiry === "number" &&
              c.expiry > nowMs &&
              c.expiry <= nowMs + FIVE_DAYS_MS
          )
          .sort((a, b) => (a.expiry ?? 0) - (b.expiry ?? 0));

  const completedMonthOrders = monthHistory.filter(
    (item) => (item.status ?? "completed") === "completed"
  );
  const monthlyRevenue = completedMonthOrders.reduce(
    (sum, item) => sum + (typeof item.amount === "number" ? item.amount : 0),
    0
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
    <div className="space-y-6">
      {/* KPI Overview */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <Link
          href="/admin/orders"
          className="rounded-2xl border border-border bg-surface p-4 shadow-sm transition-colors hover:border-brand/50"
        >
          <p className="text-xs font-medium text-muted">Pending orders</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {loading ? "—" : pendingOrders.length}
          </p>
          <p className="mt-1 text-[11px] text-brand-text">
            {attentionOrders.length > 0
              ? `${attentionOrders.length} in progress / failed`
              : "Review & approve →"}
          </p>
        </Link>

        <Link
          href="/admin/clients"
          className="rounded-2xl border border-border bg-surface p-4 shadow-sm transition-colors hover:border-brand/50"
        >
          <p className="text-xs font-medium text-muted">Clients</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {clients.length}
          </p>
          <p className="mt-1 text-[11px] text-teal-text">
            {activeClientsCount} active · view usage →
          </p>
        </Link>

        <Link
          href="/admin/tickets"
          className="rounded-2xl border border-border bg-surface p-4 shadow-sm transition-colors hover:border-brand/50"
        >
          <p className="text-xs font-medium text-muted">Open tickets</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {openTickets.length}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {tickets.length} recent total →
          </p>
        </Link>

        <Link
          href="/admin/leads"
          className="rounded-2xl border border-border bg-surface p-4 shadow-sm transition-colors hover:border-brand/50"
        >
          <p className="text-xs font-medium text-muted">Active leads</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {activeLeads.length}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            Manage pipeline →
          </p>
        </Link>

        <Link
          href="/admin/orders"
          className="col-span-2 rounded-2xl border border-border bg-surface p-4 shadow-sm transition-colors hover:border-brand/50 lg:col-span-1"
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
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Server Bandwidth Meter */}
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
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

          <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-surface-subtle">
            <div
              className={`h-full rounded-full transition-all ${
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
            <p className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-xs font-medium text-danger-text">
              Warning: Monthly server traffic has reached {bandwidthPct}% (90%+ threshold).
            </p>
          ) : bandwidthTone === "warning" ? (
            <p className="mt-3 rounded-xl bg-amber-soft px-3 py-2 text-xs font-medium text-amber-text">
              Notice: Monthly server traffic has reached {bandwidthPct}% (70%+ threshold).
            </p>
          ) : (
            <p className="mt-3 text-[11px] text-muted">
              {bandwidth?.updatedAt
                ? `Last updated ${formatAdminDate(bandwidth.updatedAt)}`
                : "Awaiting next 10-minute sync update from VPS."}
            </p>
          )}
        </section>

        {/* Expiring Soon (Next 5 Days) */}
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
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
            <p className="mt-3 text-xs text-muted">
              No clients expiring in the next 5 days.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {expiringSoon.slice(0, 6).map((client) => {
                const phoneDigits = findClientPhone(client, userProfiles, leads);
                return (
                  <li
                    key={client.id}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/admin/clients/${encodeURIComponent(client.id)}`}
                        className="block truncate text-sm font-medium text-foreground hover:text-brand-text"
                      >
                        {client.name || client.xuiName || client.id}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted">
                        {formatPlanName(client.planId)} · Ends{" "}
                        {formatAdminMsDate(client.expiry)}
                      </p>
                    </div>
                    {phoneDigits ? (
                      <a
                        href={buildExpiryWhatsAppUrl(phoneDigits, client)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 rounded-xl bg-teal-soft px-3 py-1.5 text-xs font-semibold text-teal-text transition-opacity hover:opacity-90"
                      >
                        WhatsApp
                      </a>
                    ) : (
                      <Link
                        href={`/admin/clients/${encodeURIComponent(client.id)}`}
                        className="shrink-0 rounded-xl border border-border px-2.5 py-1.5 text-[11px] font-medium text-muted hover:text-foreground"
                      >
                        Add phone →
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
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Pending Orders Preview */}
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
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
            <p className="mt-3 text-xs text-muted">No pending orders.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {pendingOrders.slice(0, 5).map((order) => (
                <li
                  key={order.id}
                  className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {order.customerName || order.customerEmail || order.id}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {formatPlanName(order.planId)} · {order.months ?? "—"}{" "}
                      {order.months === 1 ? "month" : "months"} ·{" "}
                      {order.devices === 2 ? "2 conn" : "1 conn"}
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
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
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
            <p className="mt-3 text-xs text-muted">No open tickets.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {openTickets.slice(0, 5).map((ticket) => (
                <li
                  key={ticket.id}
                  className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-0"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/admin/tickets?id=${encodeURIComponent(ticket.id)}`}
                      className="block truncate text-sm font-medium text-foreground hover:text-brand-text"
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
                        : "bg-brand-soft text-brand-text"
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
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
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
          <p className="mt-3 text-xs text-muted">
            No leads recorded yet. Add prospects in the Leads tab.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {leads.slice(0, 6).map((lead) => (
              <div
                key={lead.id}
                className="rounded-xl border border-border bg-surface-subtle p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-semibold text-foreground">
                    {lead.name}
                  </p>
                  <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium capitalize text-muted">
                    {lead.status}
                  </span>
                </div>
                <p className="mt-1 truncate text-muted">{lead.contact}</p>
                {lead.source && (
                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    Source: {lead.source}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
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
