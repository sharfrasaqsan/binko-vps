"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ListSkeleton } from "@/components/LoadingSkeleton";
import { PaginationControls } from "@/components/PaginationControls";
import {
  formatAdminDate,
  type TicketDoc,
  type TicketPriority,
  type TicketStatus,
} from "@/components/admin/types";
import {
  formatTicketStatus,
  ticketStatusBadgeClass,
  TicketThread,
} from "@/components/tickets/TicketThread";

const STATUS_FILTERS: { value: TicketStatus | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In progress" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
];

function AdminTicketsContent({
  userUid,
  userName,
}: {
  userUid: string;
  userName: string;
}) {
  const searchParams = useSearchParams();
  const initialId = searchParams.get("id");

  const [tickets, setTickets] = useState<TicketDoc[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialId);
  const [statusFilter, setStatusFilter] = useState<TicketStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [page, setPage] = useState(0);

  useEffect(() => {
    const db = getFirebaseDb();
    const unsub = onSnapshot(
      query(
        collection(db, "tickets"),
        orderBy("lastMessageAt", "desc"),
        limit(200)
      ),
      (snap) => {
        setError(null);
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TicketDoc, "id">),
        }));
        setTickets(list);
        setSelectedId((prev) => {
          if (prev && list.some((t) => t.id === prev)) return prev;
          if (initialId && list.some((t) => t.id === initialId)) return initialId;
          return list[0]?.id ?? null;
        });
        setLoading(false);
      },
      () => {
        setError("Could not load tickets.");
        setLoading(false);
      }
    );
    return () => unsub();
  }, [initialId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [t.subject, t.customerName, t.customerEmail, t.category]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [tickets, statusFilter, search]);

  const selectedTicket = tickets.find((t) => t.id === selectedId) ?? null;

  async function handleUpdateMeta(
    ticket: TicketDoc,
    patch: { status?: TicketStatus; priority?: TicketPriority }
  ) {
    setError(null);
    setUpdating(true);
    try {
      const db = getFirebaseDb();
      await updateDoc(doc(db, "tickets", ticket.id), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch {
      setError("Could not update ticket.");
    } finally {
      setUpdating(false);
    }
  }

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
          placeholder="Search tickets by subject, customer, or email..."
          aria-label="Search tickets"
          className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-xs text-foreground placeholder:text-muted focus:border-foreground focus:outline-none sm:max-w-sm"
        />

        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => {
                setStatusFilter(s.value);
                setPage(0);
              }}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors motion-reduce:transition-none ${
                statusFilter === s.value
                  ? "border border-foreground bg-surface-subtle text-foreground"
                  : "border border-border bg-transparent text-muted hover:text-foreground"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <ListSkeleton count={4} />
      ) : filtered.length === 0 ? (
        <p className="py-6 text-sm text-muted">No tickets found.</p>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
              {filtered
                .slice(
                  Math.min(page, Math.max(0, Math.ceil(filtered.length / 10) - 1)) *
                    10,
                  (Math.min(page, Math.max(0, Math.ceil(filtered.length / 10) - 1)) +
                    1) *
                    10
                )
                .map((t) => {
                const active = t.id === selectedId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`w-full border-l-2 px-3 py-3.5 text-left text-xs transition-colors motion-reduce:transition-none ${
                      active
                        ? "border-foreground bg-surface-subtle/80"
                        : "border-transparent hover:bg-surface-subtle/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-foreground">{t.subject}</p>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${ticketStatusBadgeClass(
                          t.status
                        )}`}
                      >
                        {formatTicketStatus(t.status)}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-muted">
                      {t.customerName || t.customerEmail} · {t.category}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                      <span>{formatAdminDate(t.lastMessageAt)}</span>
                      <span className="capitalize">
                        {t.priority} · last: {t.lastMessageBy}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="mt-3">
              <PaginationControls
                page={Math.min(
                  page,
                  Math.max(0, Math.ceil(filtered.length / 10) - 1)
                )}
                totalPages={Math.max(1, Math.ceil(filtered.length / 10))}
                totalItems={filtered.length}
                itemLabel="tickets"
                onPageChange={setPage}
              />
            </div>
          </div>

          <div className="lg:col-span-7">
            {selectedTicket ? (
              <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-foreground">
                      {selectedTicket.subject}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted">
                      {selectedTicket.customerName} (
                      {selectedTicket.customerEmail}) ·{" "}
                      <Link
                        href={`/admin/accounts/${encodeURIComponent(
                          selectedTicket.uid
                        )}`}
                        className="font-medium text-brand-text hover:underline"
                      >
                        View account →
                      </Link>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Ticket status"
                      disabled={updating}
                      value={selectedTicket.status}
                      onChange={(e) =>
                        handleUpdateMeta(selectedTicket, {
                          status: e.target.value as TicketStatus,
                        })
                      }
                      className="rounded-lg border border-border bg-surface-subtle px-2.5 py-1.5 text-xs text-foreground focus:border-foreground focus:outline-none"
                    >
                      <option value="open">Open</option>
                      <option value="in_progress">In progress</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </select>

                    <select
                      aria-label="Ticket priority"
                      disabled={updating}
                      value={selectedTicket.priority}
                      onChange={(e) =>
                        handleUpdateMeta(selectedTicket, {
                          priority: e.target.value as TicketPriority,
                        })
                      }
                      className="rounded-lg border border-border bg-surface-subtle px-2.5 py-1.5 text-xs text-foreground focus:border-foreground focus:outline-none"
                    >
                      <option value="low">Low priority</option>
                      <option value="normal">Normal priority</option>
                      <option value="high">High priority</option>
                    </select>
                  </div>
                </div>

                <div className="mt-4">
                  <TicketThread
                    ticket={selectedTicket}
                    viewerRole="admin"
                    viewerUid={userUid}
                    viewerName={userName}
                  />
                </div>
              </section>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminTicketsPage() {
  return (
    <AdminGuard
      title="Support Tickets"
      subtitle="Reply to clients and track support requests"
    >
      {({ userUid, userName }) => (
        <Suspense
          fallback={
            <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-muted">
              Loading tickets...
            </div>
          }
        >
          <AdminTicketsContent userUid={userUid} userName={userName} />
        </Suspense>
      )}
    </AdminGuard>
  );
}
