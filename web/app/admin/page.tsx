"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
import {
  formatAdminDate,
  type AdminClientDoc,
  type AdminOrderDoc,
  type LeadDoc,
  type TicketDoc,
} from "@/components/admin/types";
import { formatPlanName } from "@/components/plans/types";

function AdminDashboardContent() {
  const [orders, setOrders] = useState<AdminOrderDoc[]>([]);
  const [clients, setClients] = useState<AdminClientDoc[]>([]);
  const [tickets, setTickets] = useState<TicketDoc[]>([]);
  const [leads, setLeads] = useState<LeadDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const db = getFirebaseDb();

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
      query(collection(db, "leads"), orderBy("updatedAt", "desc"), limit(25)),
      (snap) => {
        setLeads(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<LeadDoc, "id">),
          }))
        );
      }
    );

    return () => {
      unsubOrders();
      unsubClients();
      unsubTickets();
      unsubLeads();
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

  return (
    <div className="space-y-6">
      {/* KPI Overview */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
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
      </section>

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
