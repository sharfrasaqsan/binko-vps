"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import {
  getFirebaseAuth,
  getFirebaseDb,
  hasFirebaseConfig,
} from "@/lib/firebase";
import { AppShell } from "@/components/AppShell";
import type { TicketDoc } from "@/components/admin/types";

function normalizeWhatsAppNumber(raw: string | undefined): string {
  if (!raw) return "";
  return raw.replace(/\D/g, "");
}

export default function HelpPage() {
  const router = useRouter();
  const configured = hasFirebaseConfig();

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(configured);
  const [tickets, setTickets] = useState<TicketDoc[]>([]);

  const waDigits = normalizeWhatsAppNumber(
    process.env.NEXT_PUBLIC_WHATSAPP_NUMBER
  );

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
          router.replace("/admin");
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
        setTickets(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<TicketDoc, "id">),
          }))
        );
      }
    );
    return () => unsub();
  }, [configured, user]);

  async function handleLogout() {
    const auth = getFirebaseAuth();
    await signOut(auth);
    router.replace("/login");
  }

  if (!configured || authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted">
        Loading...
      </div>
    );
  }

  const unreadAdminReplies = tickets.filter(
    (t) => t.lastMessageBy === "admin" && t.status !== "closed"
  ).length;

  return (
    <AppShell
      title="Help"
      subtitle="Guides, answers, and support"
      userEmail={user.email}
      onLogout={handleLogout}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* FAQ */}
        <Link
          href="/faq"
          className="rounded-2xl border border-border bg-surface p-5 shadow-sm transition-colors hover:border-brand/50"
        >
          <h2 className="text-base font-semibold text-foreground">FAQ</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Search answers on plans, 30-day resets, renewals, payments, and
            connections in English, தமிழ், and සිංහල.
          </p>
          <p className="mt-4 text-xs font-medium text-brand-text">
            Browse FAQ →
          </p>
        </Link>

        {/* Setup Guide */}
        <Link
          href="/guide"
          className="rounded-2xl border border-border bg-surface p-5 shadow-sm transition-colors hover:border-brand/50"
        >
          <h2 className="text-base font-semibold text-foreground">
            Setup guide
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Step-by-step NetMod instructions for Android and Windows in English,
            தமிழ், and සිංහල.
          </p>
          <p className="mt-4 text-xs font-medium text-brand-text">
            Open setup guide →
          </p>
        </Link>

        {/* My Tickets */}
        <Link
          href="/tickets"
          className="rounded-2xl border border-border bg-surface p-5 shadow-sm transition-colors hover:border-brand/50"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-foreground">
              My tickets
            </h2>
            {unreadAdminReplies > 0 && (
              <span className="rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-semibold text-white">
                {unreadAdminReplies} new{" "}
                {unreadAdminReplies === 1 ? "reply" : "replies"}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            View your support conversations and reply to updates from the team.
          </p>
          <p className="mt-4 text-xs font-medium text-brand-text">
            View {tickets.length}{" "}
            {tickets.length === 1 ? "ticket" : "tickets"} →
          </p>
        </Link>

        {/* New Ticket */}
        <Link
          href="/tickets?new=1"
          className="rounded-2xl border border-border bg-surface p-5 shadow-sm transition-colors hover:border-brand/50"
        >
          <h2 className="text-base font-semibold text-foreground">
            New ticket
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Need help with your connection, payment, or account? Open a support
            ticket.
          </p>
          <p className="mt-4 text-xs font-medium text-brand-text">
            Open a ticket →
          </p>
        </Link>

        {/* WhatsApp Support */}
        {waDigits && (
          <a
            href={`https://wa.me/${waDigits}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-2xl border border-border bg-surface p-5 shadow-sm transition-colors hover:border-teal/60"
          >
            <h2 className="text-base font-semibold text-foreground">
              WhatsApp support
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Message us directly on WhatsApp for quick assistance.
            </p>
            <p className="mt-4 text-xs font-medium text-teal-text">
              Chat on WhatsApp ↗
            </p>
          </a>
        )}
      </div>
    </AppShell>
  );
}
