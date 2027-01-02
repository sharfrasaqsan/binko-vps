"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import {
  formatAdminDate,
  type TicketDoc,
  type TicketMessageDoc,
  type TicketStatus,
} from "@/components/admin/types";

export function ticketStatusBadgeClass(status: TicketStatus): string {
  switch (status) {
    case "open":
      return "bg-surface-subtle text-foreground";
    case "in_progress":
      return "bg-amber-soft text-amber-text";
    case "resolved":
      return "bg-teal-soft text-teal-text";
    case "closed":
      return "bg-surface-subtle text-muted";
  }
}

export function formatTicketStatus(status: TicketStatus): string {
  return status === "in_progress" ? "In progress" : status;
}

interface TicketThreadProps {
  ticket: TicketDoc;
  viewerRole: "client" | "admin";
  viewerUid: string;
  viewerName: string;
}

export function TicketThread({
  ticket,
  viewerRole,
  viewerUid,
  viewerName,
}: TicketThreadProps) {
  const [messages, setMessages] = useState<TicketMessageDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const db = getFirebaseDb();
    const unsub = onSnapshot(
      query(
        collection(db, "tickets", ticket.id, "messages"),
        orderBy("createdAt", "asc")
      ),
      (snap) => {
        setMessages(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<TicketMessageDoc, "id">),
          }))
        );
        setLoading(false);
      },
      () => {
        setError("Could not load messages.");
        setLoading(false);
      }
    );
    return () => unsub();
  }, [ticket.id]);

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    const clean = body.trim();
    if (!clean) return;

    setError(null);
    setSending(true);
    try {
      const db = getFirebaseDb();
      const batch = writeBatch(db);
      const msgRef = doc(collection(db, "tickets", ticket.id, "messages"));
      batch.set(msgRef, {
        senderUid: viewerUid,
        senderName: viewerName.slice(0, 120),
        senderRole: viewerRole,
        body: clean,
        createdAt: serverTimestamp(),
      });

      const ticketRef = doc(db, "tickets", ticket.id);
      if (viewerRole === "admin") {
        batch.update(ticketRef, {
          status: ticket.status === "open" ? "in_progress" : ticket.status,
          updatedAt: serverTimestamp(),
          lastMessageAt: serverTimestamp(),
          lastMessageBy: "admin",
          needsAdminAlert: false,
        });
      } else {
        batch.update(ticketRef, {
          status: "open",
          updatedAt: serverTimestamp(),
          lastMessageAt: serverTimestamp(),
          lastMessageBy: "client",
          needsAdminAlert: true,
        });
      }

      await batch.commit();
      setBody("");
    } catch {
      setError("Could not send reply.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="text-xs text-danger-text">
          {error}
        </p>
      )}

      <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
        {loading ? (
          <p className="text-xs text-muted">Loading messages...</p>
        ) : messages.length === 0 ? (
          <p className="text-xs text-muted">No messages yet.</p>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.senderRole === viewerRole;
            return (
              <div
                key={msg.id}
                className={`rounded-xl border p-3.5 text-xs ${
                  isOwn
                    ? "ml-6 border-border bg-surface-subtle"
                    : "mr-6 border-border bg-background"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    {msg.senderName}{" "}
                    <span className="font-normal text-muted">
                      ({msg.senderRole === "admin" ? "Support" : "Client"})
                    </span>
                  </span>
                  <span className="text-[11px] text-muted">
                    {formatAdminDate(msg.createdAt)}
                  </span>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-foreground">
                  {msg.body}
                </p>
              </div>
            );
          })
        )}
      </div>

      <form onSubmit={handleSend} className="space-y-2 border-t border-border pt-3">
        <textarea
          rows={3}
          maxLength={2000}
          required
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write a reply..."
          aria-label="Reply message"
          className="w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground placeholder:text-muted focus:border-foreground focus:outline-none"
        />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={sending || !body.trim()}
            className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60 motion-reduce:transition-none"
          >
            {sending ? "Sending..." : "Send reply"}
          </button>
        </div>
      </form>
    </div>
  );
}
