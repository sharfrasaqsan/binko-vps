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
import {
  formatConnectionsLabel,
  formatPlanName,
} from "@/components/plans/types";

const DAY_MS = 24 * 60 * 60 * 1000;

interface ClientPlanSnapshot {
  id: string;
  xuiName?: string;
  planId?: string;
  limit?: number;
  devices?: number;
  expiry?: number;
  periodStart?: number;
  serverMissing?: boolean;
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

  const [clientDocs, setClientDocs] = useState<ClientPlanSnapshot[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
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

    const unsubProfile = onSnapshot(
      doc(db, "users", user.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { name?: string; phone?: string };
          if (typeof data.name === "string" && data.name) {
            setName(data.name);
          }
          if (typeof data.phone === "string") {
            setPhone(data.phone);
          }
        }
      },
      () => {
        setLoadError("Could not load profile details.");
      }
    );

    let legacyDoc: ClientPlanSnapshot | null = null;
    let queryDocs: ClientPlanSnapshot[] = [];

    function syncClientDocs() {
      const byId = new Map<string, ClientPlanSnapshot>();
      for (const d of queryDocs) {
        if (d.serverMissing !== true) {
          byId.set(d.id, d);
        }
      }
      if (
        legacyDoc &&
        legacyDoc.serverMissing !== true &&
        !byId.has(legacyDoc.id)
      ) {
        byId.set(legacyDoc.id, legacyDoc);
      }
      const sorted = Array.from(byId.values()).sort((a, b) =>
        (a.xuiName || a.id).localeCompare(b.xuiName || b.id)
      );
      setClientDocs(sorted);
    }

    const unsubClientQuery = onSnapshot(
      query(collection(db, "clients"), where("uid", "==", user.uid)),
      (snap) => {
        setNowMs(Date.now());
        queryDocs = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ClientPlanSnapshot, "id">),
        }));
        syncClientDocs();
      },
      () => {
        setLoadError("Could not load subscription details.");
      }
    );

    const unsubClient = onSnapshot(
      doc(db, "clients", user.uid),
      (snap) => {
        setNowMs(Date.now());
        legacyDoc = snap.exists()
          ? {
              id: snap.id,
              ...(snap.data() as Omit<ClientPlanSnapshot, "id">),
            }
          : null;
        syncClientDocs();
      },
      () => {
        // Ignore legacy fallback error when query succeeds
      }
    );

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
      await setDoc(
        doc(db, "users", user.uid),
        {
          name: cleanName,
          phone: cleanPhone,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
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

  return (
    <AppShell
      title="Profile"
      subtitle="Account details, plan summary, and payment history"
      userEmail={user.email}
      onLogout={handleLogout}
    >
      <div className="max-w-4xl divide-y divide-border">
        {loadError && (
          <div
            role="alert"
            className="mb-4 border-l-2 border-danger bg-danger-soft/60 px-3.5 py-2.5 text-xs text-danger-text"
          >
            {loadError}
          </div>
        )}
        {/* Personal details */}
        <section className="grid grid-cols-1 gap-4 pb-8 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-4">
            <h2 className="text-sm font-semibold text-foreground">
              Personal details
            </h2>
            <p className="mt-1 text-xs text-muted">
              Your display name and WhatsApp contact number.
            </p>
          </div>

          <div className="md:col-span-8">
            {saveError && (
              <div
                role="alert"
                className="mb-4 border-l-2 border-danger bg-danger-soft/60 px-3.5 py-2.5 text-xs text-danger-text"
              >
                {saveError}
              </div>
            )}
            {saveSuccess && (
              <div
                role="status"
                className="mb-4 border-l-2 border-teal bg-teal-soft/60 px-3.5 py-2.5 text-xs text-teal-text"
              >
                {saveSuccess}
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4">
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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none"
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
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-brand px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60 motion-reduce:transition-none"
                >
                  {saving ? "Saving..." : "Save profile"}
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* Current Plan Summary */}
        <section className="grid grid-cols-1 gap-4 py-8 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-4">
            <h2 className="text-sm font-semibold text-foreground">
              Current plan
            </h2>
            <Link
              href="/plans"
              className="mt-1 inline-block text-xs font-medium text-muted underline underline-offset-4 hover:text-foreground"
            >
              Manage plan
            </Link>
          </div>

          <div className="md:col-span-8">
            {clientDocs.length > 0 ? (
              <div className="divide-y divide-border">
                {clientDocs.map((conn, idx) => {
                  const limitGb =
                    typeof conn.limit === "number"
                      ? conn.limit === 0
                        ? 0
                        : Math.round(conn.limit / 1024 ** 3)
                      : undefined;
                  const nextReset = computeNextResetLabel(
                    conn.periodStart,
                    conn.expiry,
                    nowMs
                  );
                  return (
                    <div
                      key={conn.id}
                      className="py-4 first:pt-0 last:pb-0"
                    >
                      {clientDocs.length > 1 && (
                        <p className="mb-2 font-mono text-[11px] font-medium text-muted">
                          {conn.xuiName || `Connection ${idx + 1}`}
                        </p>
                      )}
                      <dl className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
                        <div>
                          <dt className="text-muted">Plan</dt>
                          <dd className="mt-0.5 font-semibold text-foreground">
                            {formatPlanName(conn.planId, limitGb)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">Connections</dt>
                          <dd className="mt-0.5 font-semibold text-foreground">
                            {formatConnectionsLabel(conn.devices)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">Plan ends on</dt>
                          <dd className="mt-0.5 font-semibold text-foreground">
                            {formatDateMs(conn.expiry)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">Next data reset</dt>
                          <dd className="mt-0.5 font-semibold text-foreground">
                            {nextReset ?? "—"}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted">
                No active plan yet. Choose a plan to get started.
              </p>
            )}
          </div>
        </section>

        {/* Account Security */}
        <section className="grid grid-cols-1 gap-4 py-8 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-4">
            <h2 className="text-sm font-semibold text-foreground">
              Account security
            </h2>
            <p className="mt-1 truncate text-xs text-muted">{user.email}</p>
          </div>
          <div className="md:col-span-8">
            <ChangePasswordCard user={user} />
          </div>
        </section>

        {/* Payment History */}
        <section className="grid grid-cols-1 gap-4 py-8 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-4">
            <h2 className="text-sm font-semibold text-foreground">
              Payment history
            </h2>
            <p className="mt-1 text-xs text-muted">
              Completed orders and renewals.
            </p>
          </div>
          <div className="md:col-span-8">
            <PaymentHistoryCard user={user} />
          </div>
        </section>

        {/* Theme & Log out */}
        <section className="grid grid-cols-1 gap-4 pt-8 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-4">
            <h2 className="text-sm font-semibold text-foreground">
              Preferences &amp; session
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:max-w-sm md:col-span-8">
            <ThemeToggle fullWidth />
            <button
              type="button"
              onClick={handleLogout}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle motion-reduce:transition-none"
            >
              Log out
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
