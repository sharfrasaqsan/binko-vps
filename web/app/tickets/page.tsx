"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  onAuthStateChanged,
  sendEmailVerification,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  getFirebaseAuth,
  getFirebaseDb,
  hasFirebaseConfig,
} from "@/lib/firebase";
import { AppShell } from "@/components/AppShell";
import { ListSkeleton, PageLoadingSpinner } from "@/components/LoadingSkeleton";
import { PaginationControls } from "@/components/PaginationControls";
import {
  formatAdminDate,
  type TicketCategory,
  type TicketDoc,
  type TicketPriority,
} from "@/components/admin/types";
import {
  formatTicketStatus,
  ticketStatusBadgeClass,
  TicketThread,
} from "@/components/tickets/TicketThread";

export default function ClientTicketsPage() {
  const router = useRouter();
  const configured = hasFirebaseConfig();

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(configured);
  const [tickets, setTickets] = useState<TicketDoc[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showNew, setShowNew] = useState(false);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<TicketCategory>("connection");
  const [priority, setPriority] = useState<TicketPriority>("normal");
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [verificationNote, setVerificationNote] = useState<string | null>(null);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [page, setPage] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      const id = setTimeout(() => setShowNew(true), 0);
      return () => clearTimeout(id);
    }
  }, []);

  useEffect(() => {
    if (!configured) return;
    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!nextUser) {
        setUser(null);
        setAuthLoading(false);
        router.replace("/login");
        return;
      }
      try {
        const token = await nextUser.getIdTokenResult();
        if (token.claims.admin === true) {
          router.replace("/admin/tickets");
          return;
        }
      } catch {
        // Ignore
      }
      setUser(nextUser);
      setAuthLoading(false);
    });
    return () => unsub();
  }, [configured, router]);

  useEffect(() => {
    if (!configured || !user) return;
    const db = getFirebaseDb();
    const unsub = onSnapshot(
      query(collection(db, "tickets"), where("uid", "==", user.uid)),
      (snap) => {
        setError(null);
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TicketDoc, "id">) }))
          .sort(
            (a, b) =>
              (b.lastMessageAt?.toMillis?.() ?? 0) -
              (a.lastMessageAt?.toMillis?.() ?? 0)
          );
        setTickets(list);
        setSelectedId((prev) =>
          prev && list.some((t) => t.id === prev) ? prev : list[0]?.id ?? null
        );
        setLoading(false);
      },
      () => {
        setError("Could not load support tickets.");
        setLoading(false);
      }
    );
    return () => unsub();
  }, [configured, user]);

  async function handleLogout() {
    const auth = getFirebaseAuth();
    await signOut(auth);
    router.replace("/login");
  }

  async function handleResendVerification() {
    if (!user) return;
    setError(null);
    setVerificationNote(null);
    setResendingVerify(true);
    try {
      await sendEmailVerification(user);
      setVerificationNote(
        "Verification email sent. Check your inbox, then click Refresh status."
      );
    } catch {
      setError("Could not send verification email. Please try again shortly.");
    } finally {
      setResendingVerify(false);
    }
  }

  async function handleRefreshVerification() {
    if (!user) return;
    setError(null);
    try {
      await user.reload();
      await user.getIdToken(true);
      const refreshed = getFirebaseAuth().currentUser;
      setUser(refreshed ? refreshed : user);
      if (refreshed?.emailVerified) {
        setVerificationNote(null);
      } else {
        setVerificationNote(
          "Email is still not verified. Please open the link in your inbox first."
        );
      }
    } catch {
      setError("Could not refresh verification status. Please try again.");
    }
  }

  async function handleCreateTicket(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (!user.emailVerified) {
      setError("Please verify your email address before opening a support ticket.");
      return;
    }
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    if (!cleanSubject || !cleanMessage) {
      setError("Subject and message are required.");
      return;
    }

    setError(null);
    setCreating(true);
    try {
      const db = getFirebaseDb();
      const ticketRef = doc(collection(db, "tickets"));
      const msgRef = doc(collection(db, "tickets", ticketRef.id, "messages"));
      const customerName = (
        user.displayName ||
        user.email?.split("@")[0] ||
        "Client"
      ).slice(0, 120);

      const batch = writeBatch(db);
      batch.set(ticketRef, {
        uid: user.uid,
        customerName,
        customerEmail: (user.email || "").slice(0, 160),
        subject: cleanSubject,
        category,
        priority,
        status: "open",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastMessageAt: serverTimestamp(),
        lastMessageBy: "client",
        needsAdminAlert: true,
      });

      batch.set(msgRef, {
        senderUid: user.uid,
        senderName: customerName,
        senderRole: "client",
        body: cleanMessage,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setSubject("");
      setMessage("");
      setCategory("connection");
      setPriority("normal");
      setShowNew(false);
      setSelectedId(ticketRef.id);
    } catch {
      setError("Could not create ticket. Please try again.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleClose(ticket: TicketDoc) {
    setError(null);
    setTogglingStatus(true);
    try {
      const db = getFirebaseDb();
      await updateDoc(doc(db, "tickets", ticket.id), {
        status: ticket.status === "closed" ? "open" : "closed",
        updatedAt: serverTimestamp(),
      });
    } catch {
      setError("Could not update ticket status.");
    } finally {
      setTogglingStatus(false);
    }
  }

  if (!configured || authLoading || !user) {
    return <PageLoadingSpinner label="Loading tickets..." />;
  }

  const PAGE_SIZE = 8;
  const totalPages = Math.max(1, Math.ceil(tickets.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageTickets = tickets.slice(
    safePage * PAGE_SIZE,
    (safePage + 1) * PAGE_SIZE
  );
  const selectedTicket = tickets.find((t) => t.id === selectedId) ?? null;

  return (
    <AppShell
      title="Support Tickets"
      subtitle="Get help from the Binko team"
      userEmail={user.email}
      onLogout={handleLogout}
    >
      <div className="space-y-6">
        {error && (
          <div
            role="alert"
            className="border-l-2 border-danger bg-danger-soft/60 px-4 py-3 text-xs text-danger-text"
          >
            {error}
          </div>
        )}

        {!user.emailVerified && (
          <div
            role="status"
            className="border-l-2 border-amber bg-amber-soft/60 p-4 text-xs text-amber-text"
          >
            <p className="font-semibold">
              Please verify your email address before opening a support ticket.
            </p>
            <p className="mt-1 opacity-90">
              We sent a verification link to{" "}
              <span className="font-medium">{user.email || "your email"}</span>.
              Verify your inbox, then refresh your status below.
            </p>
            {verificationNote && (
              <p className="mt-2 font-medium text-foreground">
                {verificationNote}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={resendingVerify}
                onClick={handleResendVerification}
                className="rounded-xl border border-border bg-surface px-3 py-1.5 font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-60 motion-reduce:transition-none"
              >
                {resendingVerify ? "Sending..." : "Resend verification email"}
              </button>
              <button
                type="button"
                onClick={handleRefreshVerification}
                className="rounded-xl border border-border bg-surface px-3 py-1.5 font-semibold text-foreground transition-colors hover:bg-surface-subtle motion-reduce:transition-none"
              >
                Refresh status
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
          <p className="text-xs text-muted">
            {tickets.length} {tickets.length === 1 ? "ticket" : "tickets"}
          </p>
          <button
            type="button"
            disabled={!user.emailVerified}
            onClick={() => setShowNew((v) => !v)}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${
              tickets.length === 0 && !showNew
                ? "bg-brand text-white hover:bg-brand-hover"
                : "border border-border bg-surface text-foreground hover:bg-surface-subtle"
            }`}
          >
            {showNew ? "Cancel" : "+ New ticket"}
          </button>
        </div>

        {showNew && (
          <form
            onSubmit={handleCreateTicket}
            className="max-w-2xl space-y-4 border-b border-border pb-6"
          >
            <h2 className="text-sm font-semibold text-foreground">
              Open a support ticket
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-muted">
                  Subject *
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Brief summary of your issue"
                  className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as TicketCategory)
                  }
                  className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none"
                >
                  <option value="connection">Connection / Setup</option>
                  <option value="billing">Payment / Billing</option>
                  <option value="account">Account</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-muted">
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) =>
                    setPriority(e.target.value as TicketPriority)
                  }
                  className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none"
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-muted">
                Message *
              </label>
              <textarea
                rows={4}
                required
                maxLength={2000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Describe what happened, device used, or any error message..."
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-surface-subtle"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
              >
                {creating ? "Submitting..." : "Submit ticket"}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <ListSkeleton count={3} />
        ) : tickets.length === 0 ? (
          <div className="py-8 text-sm text-muted">
            You have no support tickets yet. Click{" "}
            <strong className="text-foreground">+ New ticket</strong> if you need
            help.
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="divide-y divide-border border-b border-border">
                {pageTickets.map((t) => {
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
                        <p className="font-semibold text-foreground">
                          {t.subject}
                        </p>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${ticketStatusBadgeClass(
                            t.status
                          )}`}
                        >
                          {formatTicketStatus(t.status)}
                        </span>
                      </div>
                      <p className="mt-1 text-muted capitalize">
                        {t.category} · {t.priority} priority
                      </p>
                      <p className="mt-1 text-[11px] text-muted">
                        Updated {formatAdminDate(t.lastMessageAt)}
                      </p>
                    </button>
                  );
                })}
              </div>
              <div className="mt-3">
                <PaginationControls
                  page={safePage}
                  totalPages={totalPages}
                  totalItems={tickets.length}
                  itemLabel="tickets"
                  onPageChange={setPage}
                />
              </div>
            </div>

            <div className="lg:col-span-7">
              {selectedTicket ? (
                <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                    <div>
                      <h2 className="text-base font-semibold text-foreground">
                        {selectedTicket.subject}
                      </h2>
                      <p className="mt-0.5 text-xs text-muted capitalize">
                        {selectedTicket.category} · {selectedTicket.priority}{" "}
                        priority
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${ticketStatusBadgeClass(
                          selectedTicket.status
                        )}`}
                      >
                        {formatTicketStatus(selectedTicket.status)}
                      </span>
                      <button
                        type="button"
                        disabled={togglingStatus}
                        onClick={() => handleToggleClose(selectedTicket)}
                        className="rounded-xl border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-subtle disabled:opacity-60"
                      >
                        {selectedTicket.status === "closed"
                          ? "Reopen"
                          : "Close ticket"}
                      </button>
                    </div>
                  </div>

                  <div className="mt-4">
                    <TicketThread
                      ticket={selectedTicket}
                      viewerRole="client"
                      viewerUid={user.uid}
                      viewerName={
                        user.displayName ||
                        user.email?.split("@")[0] ||
                        "Client"
                      }
                    />
                  </div>
                </section>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
