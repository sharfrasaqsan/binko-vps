"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { doc, onSnapshot, type Timestamp } from "firebase/firestore";
import {
  getFirebaseAuth,
  getFirebaseDb,
  hasFirebaseConfig,
} from "@/lib/firebase";
import { ChangePasswordCard } from "@/components/ChangePasswordCard";
import { MyConnectionCard } from "@/components/MyConnectionCard";

const BYTES_PER_GB = 1024 ** 3;
const STALE_THRESHOLD_MS = 30 * 60 * 1000;

interface ClientRecord {
  name?: string;
  xuiName?: string;
  v2rayUrl?: string;
  upload?: number;
  download?: number;
  limit?: number;
  expiry?: number;
  updatedAt?: Timestamp | null;
}

function formatGb(bytes: number): string {
  return `${(bytes / BYTES_PER_GB).toFixed(2)} GB`;
}

function formatTimestamp(ms: number): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(ms));
}

function formatExpiry(expiry: number | undefined, nowMs: number | null): {
  label: string;
  isExpired: boolean;
} {
  if (expiry === undefined || expiry === 0) {
    return { label: "No expiry", isExpired: false };
  }
  if (expiry < 0) {
    return { label: "Starts on first use", isExpired: false };
  }
  const isExpired = nowMs !== null && expiry <= nowMs;
  return {
    label: formatTimestamp(expiry),
    isExpired,
  };
}

export default function DashboardPage() {
  const router = useRouter();
  const configured = hasFirebaseConfig();

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(configured);
  const [docLoading, setDocLoading] = useState(true);
  const [docExists, setDocExists] = useState(false);
  const [record, setRecord] = useState<ClientRecord | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const initialId = setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const intervalId = setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => {
      clearTimeout(initialId);
      clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    if (!configured) return;
    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!nextUser) {
        setUser(null);
        setAuthLoading(false);
        router.replace("/login");
        return;
      }
      try {
        const tokenResult = await nextUser.getIdTokenResult();
        if (tokenResult.claims.admin === true) {
          router.replace("/admin");
          return;
        }
      } catch {
        // Fall through to normal user dashboard if claims check fails
      }
      setUser(nextUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, [configured, router]);

  useEffect(() => {
    if (!configured || !user) return;

    const db = getFirebaseDb();
    const ref = doc(db, "clients", user.uid);

    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        setDocError(null);
        setDocExists(snap.exists());
        setRecord(snap.exists() ? (snap.data() as ClientRecord) : null);
        setDocLoading(false);
      },
      () => {
        setDocError("Could not load your usage data. Please try again.");
        setDocLoading(false);
      }
    );

    return () => unsubscribe();
  }, [configured, user]);

  async function handleLogout() {
    const auth = getFirebaseAuth();
    await signOut(auth);
    router.replace("/login");
  }

  if (!configured) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 dark:bg-zinc-950">
        <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-6 text-sm text-amber-900 shadow-sm dark:border-amber-900/50 dark:bg-zinc-900 dark:text-amber-200">
          Firebase client configuration is missing. Set the{" "}
          <code className="font-mono">NEXT_PUBLIC_FIREBASE_*</code> variables in{" "}
          <code className="font-mono">.env.local</code>.
        </div>
      </main>
    );
  }

  if (authLoading || (!user && !authLoading)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 dark:bg-zinc-950">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900 dark:border-zinc-700 dark:border-t-zinc-100" />
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Loading...</p>
        </div>
      </main>
    );
  }

  const isSynced =
    record !== null &&
    record.updatedAt != null &&
    typeof record.upload === "number" &&
    typeof record.download === "number";

  const upload = record?.upload ?? 0;
  const download = record?.download ?? 0;
  const used = upload + download;
  const limit = record?.limit ?? 0;
  const isUnlimited = limit === 0;
  const isOverLimit = !isUnlimited && used >= limit;
  const remaining = isUnlimited ? null : Math.max(0, limit - used);
  const progressPct = isUnlimited
    ? 0
    : Math.min(100, Math.round((used / limit) * 100));

  const updatedAtMs = record?.updatedAt?.toMillis?.() ?? null;
  const isStale =
    nowMs !== null &&
    updatedAtMs !== null &&
    nowMs - updatedAtMs > STALE_THRESHOLD_MS;
  const expiryInfo = formatExpiry(record?.expiry, nowMs);
  const v2rayUrl =
    typeof record?.v2rayUrl === "string" ? record.v2rayUrl.trim() : "";

  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-6 dark:bg-zinc-950">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              {record?.name || "Binko"}
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Data usage
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Log out
          </button>
        </header>

        {docLoading ? (
          <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <div className="animate-pulse space-y-4">
              <div className="h-4 w-28 rounded bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-8 w-40 rounded bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-3 w-full rounded-full bg-zinc-200 dark:bg-zinc-800" />
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="h-12 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
                <div className="h-12 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
              </div>
            </div>
          </section>
        ) : docError ? (
          <section
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          >
            {docError}
          </section>
        ) : !docExists ? (
          <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
              No record found
            </h2>
            <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
              Your account is signed in, but no client usage record has been set
              up for you yet. Please contact the administrator.
            </p>
          </section>
        ) : !isSynced ? (
          <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
              Not synced yet
            </h2>
            <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
              Your profile is registered, but usage data has not been synced
              yet. Check back in a few minutes.
            </p>
          </section>
        ) : (
          <>
            {isStale && (
              <div
                role="status"
                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
              >
                Usage data is more than 30 minutes old and may be out of date.
              </div>
            )}

            <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Used
                  </p>
                  <p className="mt-1 text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                    {formatGb(used)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {isUnlimited && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      Unlimited
                    </span>
                  )}
                  {isOverLimit && (
                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-300">
                      Over limit
                    </span>
                  )}
                  {expiryInfo.isExpired && (
                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-300">
                      Expired
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                  <span>
                    {isUnlimited
                      ? "No data cap"
                      : `${progressPct}% of ${formatGb(limit)}`}
                  </span>
                  <span>
                    {isUnlimited
                      ? "Unlimited remaining"
                      : `${formatGb(remaining ?? 0)} remaining`}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isUnlimited
                        ? "w-full bg-emerald-500/30 dark:bg-emerald-500/25"
                        : isOverLimit
                        ? "bg-red-600 dark:bg-red-500"
                        : progressPct >= 85
                        ? "bg-amber-500"
                        : "bg-zinc-900 dark:bg-zinc-100"
                    }`}
                    style={
                      isUnlimited ? undefined : { width: `${progressPct}%` }
                    }
                  />
                </div>
              </div>

              <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-zinc-100 pt-4 text-sm dark:border-zinc-800">
                <div className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-950">
                  <dt className="text-xs text-zinc-500 dark:text-zinc-400">
                    Limit
                  </dt>
                  <dd className="mt-0.5 font-medium text-zinc-900 dark:text-zinc-50">
                    {isUnlimited ? "Unlimited" : formatGb(limit)}
                  </dd>
                </div>

                <div className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-950">
                  <dt className="text-xs text-zinc-500 dark:text-zinc-400">
                    Remaining
                  </dt>
                  <dd className="mt-0.5 font-medium text-zinc-900 dark:text-zinc-50">
                    {isUnlimited ? "Unlimited" : formatGb(remaining ?? 0)}
                  </dd>
                </div>

                <div className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-950">
                  <dt className="text-xs text-zinc-500 dark:text-zinc-400">
                    Expiry
                  </dt>
                  <dd
                    className={`mt-0.5 font-medium ${
                      expiryInfo.isExpired
                        ? "text-red-600 dark:text-red-400"
                        : "text-zinc-900 dark:text-zinc-50"
                    }`}
                  >
                    {expiryInfo.isExpired
                      ? `Expired (${expiryInfo.label})`
                      : expiryInfo.label}
                  </dd>
                </div>

                <div className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-950">
                  <dt className="text-xs text-zinc-500 dark:text-zinc-400">
                    Last updated
                  </dt>
                  <dd className="mt-0.5 font-medium text-zinc-900 dark:text-zinc-50">
                    {updatedAtMs !== null
                      ? formatTimestamp(updatedAtMs)
                      : "Unknown"}
                  </dd>
                </div>
              </dl>
            </section>
          </>
        )}

        {docExists && !docLoading && !docError && v2rayUrl && (
          <MyConnectionCard v2rayUrl={v2rayUrl} />
        )}

        {user && <ChangePasswordCard user={user} />}
      </div>
    </main>
  );
}
