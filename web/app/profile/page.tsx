"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  onAuthStateChanged,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import {
  getFirebaseAuth,
  getFirebaseDb,
  hasFirebaseConfig,
} from "@/lib/firebase";
import { AppShell } from "@/components/AppShell";
import { ChangePasswordCard } from "@/components/ChangePasswordCard";
import { PageLoadingSpinner } from "@/components/LoadingSkeleton";
import { PaymentHistoryCard } from "@/components/PaymentHistoryCard";
import { ThemeToggle } from "@/components/ThemeToggle";
import { formatPlanName } from "@/components/plans/types";

const DAY_MS = 24 * 60 * 60 * 1000;

interface ClientPlanSnapshot {
  planId?: string;
  devices?: number;
  expiry?: number;
  periodStart?: number;
}

function formatDateMs(ms: number | undefined): string {
  if (!ms) return "No expiry";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
    new Date(ms)
  );
}

function computeNextResetLabel(
  periodStart: number | undefined,
  expiry: number | undefined,
  nowMs: number | null
): string | null {
  if (!periodStart || periodStart <= 0 || nowMs === null) return null;
  if (expiry && expiry > 0 && expiry <= nowMs) return null;
  const periodMs = 30 * DAY_MS;
  const elapsed = Math.max(0, nowMs - periodStart);
  const periodsElapsed = Math.floor(elapsed / periodMs);
  const nextResetMs = periodStart + (periodsElapsed + 1) * periodMs;
  if (expiry && expiry > 0 && nextResetMs >= expiry) return null;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
    new Date(nextResetMs)
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const configured = hasFirebaseConfig();

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(configured);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const [clientDoc, setClientDoc] = useState<ClientPlanSnapshot | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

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
      setName(nextUser.displayName || nextUser.email?.split("@")[0] || "");
      setAuthLoading(false);
    });
    return () => unsub();
  }, [configured, router]);

  useEffect(() => {
    if (!configured || !user) return;
    const db = getFirebaseDb();

    const unsubProfile = onSnapshot(doc(db, "users", user.uid), (snap) => {
      if (snap.exists()) {
        const data = snap.data() as { name?: string; phone?: string };
        if (typeof data.name === "string" && data.name) {
          setName(data.name);
        }
        if (typeof data.phone === "string") {
          setPhone(data.phone);
        }
      }
    });

    let legacyDoc: ClientPlanSnapshot | null = null;
    let queryDocs: ClientPlanSnapshot[] = [];

    function pickBestClient() {
      const list = [...queryDocs];
      if (legacyDoc && !list.length) list.push(legacyDoc);
      setClientDoc(list[0] ?? null);
    }

    const unsubClientQuery = onSnapshot(
      query(collection(db, "clients"), where("uid", "==", user.uid)),
      (snap) => {
        setNowMs(Date.now());
        queryDocs = snap.docs.map((d) => d.data() as ClientPlanSnapshot);
        pickBestClient();
      }
    );

    const unsubClient = onSnapshot(doc(db, "clients", user.uid), (snap) => {
      setNowMs(Date.now());
      legacyDoc = snap.exists() ? (snap.data() as ClientPlanSnapshot) : null;
      pickBestClient();
    });

    return () => {
      unsubProfile();
      unsubClientQuery();
      unsubClient();
    };
  }, [configured, user]);

  async function handleLogout() {
    const auth = getFirebaseAuth();
    await signOut(auth);
    router.replace("/login");
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    const cleanName = name.trim();
    const cleanPhone = phone.trim();

    if (!cleanName || cleanName.length > 120) {
      setSaveError("Name must be between 1 and 120 characters.");
      return;
    }
    if (
      cleanPhone !== "" &&
      !/^\+?[0-9][0-9\s-]{5,30}$/.test(cleanPhone)
    ) {
      setSaveError(
        "Enter a valid mobile number (digits, spaces, or dashes, e.g. +94 77 123 4567) or leave it blank."
      );
      return;
    }

    setSaveError(null);
    setSaveSuccess(null);
    setSaving(true);
    try {
      const db = getFirebaseDb();
      await setDoc(doc(db, "users", user.uid), {
        name: cleanName,
        phone: cleanPhone,
        updatedAt: serverTimestamp(),
      });
      await updateProfile(user, { displayName: cleanName });
      setSaveSuccess("Profile saved.");
    } catch {
      setSaveError("Could not save profile. Please check your details.");
    } finally {
      setSaving(false);
    }
  }

  if (!configured || authLoading || !user) {
    return <PageLoadingSpinner label="Loading profile..." />;
  }

  const nextResetLabel = computeNextResetLabel(
    clientDoc?.periodStart,
    clientDoc?.expiry,
    nowMs
  );

  return (
    <AppShell
      title="Profile"
      subtitle="Account details, plan summary, and payment history"
      userEmail={user.email}
      onLogout={handleLogout}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Account Details & Security */}
        <div className="space-y-4 lg:col-span-6">
          {/* Edit Profile */}
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-foreground">
              Personal details
            </h2>

            {saveError && (
              <div
                role="alert"
                className="mt-3 rounded-xl bg-danger-soft px-3.5 py-2.5 text-xs text-danger-text"
              >
                {saveError}
              </div>
            )}
            {saveSuccess && (
              <div
                role="status"
                className="mt-3 rounded-xl bg-teal-soft px-3.5 py-2.5 text-xs text-teal-text"
              >
                {saveSuccess}
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-muted">
                  Email (read-only)
                </label>
                <input
                  type="email"
                  readOnly
                  value={user.email ?? ""}
                  className="mt-1 w-full cursor-not-allowed rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-muted"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted">
                  Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setSaveSuccess(null);
                  }}
                  placeholder="Your name"
                  className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted">
                  Mobile number (WhatsApp)
                </label>
                <input
                  type="tel"
                  maxLength={32}
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setSaveSuccess(null);
                  }}
                  placeholder="e.g. +94 77 123 4567"
                  className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save profile"}
              </button>
            </form>
          </section>

          {/* Current Plan Summary */}
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                Current plan
              </h2>
              <Link
                href="/plans"
                className="text-xs font-medium text-brand-text hover:underline"
              >
                Manage plan →
              </Link>
            </div>

            {clientDoc ? (
              <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-muted">Plan</dt>
                  <dd className="mt-0.5 font-semibold text-foreground">
                    {formatPlanName(clientDoc.planId)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Connections</dt>
                  <dd className="mt-0.5 font-semibold text-foreground">
                    {clientDoc.devices === 2 ? "2 connections" : "1 connection"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Plan ends on</dt>
                  <dd className="mt-0.5 font-semibold text-foreground">
                    {formatDateMs(clientDoc.expiry)}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Next data reset</dt>
                  <dd className="mt-0.5 font-semibold text-foreground">
                    {nextResetLabel ?? "—"}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="mt-2 text-xs text-muted">
                No active plan yet. Choose a plan to get started.
              </p>
            )}
          </section>

          {/* Theme & Log out */}
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-foreground">
              Preferences &amp; session
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <ThemeToggle fullWidth />
              <button
                type="button"
                onClick={handleLogout}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle"
              >
                Log out
              </button>
            </div>
          </section>
        </div>

        {/* Right Column: Payment History & Change Password */}
        <div className="space-y-4 lg:col-span-6">
          <PaymentHistoryCard user={user} />
          <ChangePasswordCard user={user} />
        </div>
      </div>
    </AppShell>
  );
}
