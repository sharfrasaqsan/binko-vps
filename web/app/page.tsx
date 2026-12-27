"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  type Timestamp,
} from "firebase/firestore";
import {
  getFirebaseAuth,
  getFirebaseDb,
  hasFirebaseConfig,
} from "@/lib/firebase";
import { AppShell } from "@/components/AppShell";
import { DataGauge } from "@/components/DataGauge";
import { MyConnectionCard } from "@/components/MyConnectionCard";
import { OrderStatusCard } from "@/components/plans/OrderStatusCard";
import { formatPlanName, type OrderDoc } from "@/components/plans/types";

const BYTES_PER_GB = 1024 ** 3;
const STALE_THRESHOLD_MS = 30 * 60 * 1000;
const EXPIRY_WARN_MS = 3 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

interface ClientRecord {
  id: string;
  uid?: string;
  name?: string;
  xuiName?: string;
  v2rayUrl?: string;
  planId?: string;
  devices?: number;
  connectedIps?: string[];
  connectedIpCount?: number;
  upload?: number;
  download?: number;
  limit?: number;
  expiry?: number;
  periodStart?: number;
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

function formatExpiry(
  expiry: number | undefined,
  nowMs: number | null
): {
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
  const [subscriptions, setSubscriptions] = useState<ClientRecord[]>([]);
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [orders, setOrders] = useState<OrderDoc[]>([]);
  const [orderLoading, setOrderLoading] = useState(true);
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
    let legacyDoc: ClientRecord | null = null;
    let queryDocs: ClientRecord[] = [];

    function mergeAndSet() {
      const map = new Map<string, ClientRecord>();
      if (legacyDoc) map.set(legacyDoc.id, legacyDoc);
      for (const item of queryDocs) map.set(item.id, item);
      const list = Array.from(map.values());
      setSubscriptions(list);
      setSelectedSubId((prev) =>
        prev && list.some((s) => s.id === prev) ? prev : list[0]?.id ?? null
      );
      setDocError(null);
      setDocLoading(false);
    }

    const unsubQuery = onSnapshot(
      query(collection(db, "clients"), where("uid", "==", user.uid)),
      (snap) => {
        queryDocs = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ClientRecord, "id">),
        }));
        mergeAndSet();
      },
      () => {
        setDocError("Could not load your usage data. Please try again.");
        setDocLoading(false);
      }
    );

    const unsubLegacy = onSnapshot(
      doc(db, "clients", user.uid),
      (snap) => {
        legacyDoc = snap.exists()
          ? { id: snap.id, ...(snap.data() as Omit<ClientRecord, "id">) }
          : null;
        mergeAndSet();
      },
      () => {
        // Ignore legacy doc error if query succeeds
      }
    );

    return () => {
      unsubQuery();
      unsubLegacy();
    };
  }, [configured, user]);

  useEffect(() => {
    if (!configured || !user) return;
    const db = getFirebaseDb();
    const unsubscribe = onSnapshot(
      query(collection(db, "orders"), where("uid", "==", user.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OrderDoc, "id">),
          }))
          .sort(
            (a, b) =>
              (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
          );
        setOrders(list);
        setOrderLoading(false);
      },
      () => {
        setOrderLoading(false);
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
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-sm text-amber-text shadow-sm">
          Firebase client configuration is missing. Set the{" "}
          <code className="font-mono">NEXT_PUBLIC_FIREBASE_*</code> variables in{" "}
          <code className="font-mono">.env.local</code>.
        </div>
      </main>
    );
  }

  if (authLoading || (!user && !authLoading)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-brand" />
          <p className="text-sm text-muted">Loading...</p>
        </div>
      </main>
    );
  }

  const record =
    subscriptions.find((s) => s.id === selectedSubId) ??
    subscriptions[0] ??
    null;
  const docExists = record !== null;
  const openOrders = orders.filter((o) => o.status !== "completed");
  const primaryOrder = openOrders[0] ?? null;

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
  const usedRatio = !isUnlimited && limit > 0 ? used / limit : 0;
  const usedPct = Math.min(100, Math.round(usedRatio * 100));
  const percentLeft = isUnlimited
    ? 100
    : limit > 0
    ? Math.max(0, Math.min(100, Math.round(((limit - used) / limit) * 100)))
    : 0;
  const isLowData = !isUnlimited && !isOverLimit && usedRatio >= 0.8;

  const updatedAtMs = record?.updatedAt?.toMillis?.() ?? null;
  const isStale =
    nowMs !== null &&
    updatedAtMs !== null &&
    nowMs - updatedAtMs > STALE_THRESHOLD_MS;
  const expiryInfo = formatExpiry(record?.expiry, nowMs);
  const msUntilExpiry =
    typeof record?.expiry === "number" && record.expiry > 0 && nowMs !== null
      ? record.expiry - nowMs
      : null;
  const isExpiringSoon =
    msUntilExpiry !== null &&
    msUntilExpiry > 0 &&
    msUntilExpiry <= EXPIRY_WARN_MS;
  const daysUntilExpiry =
    msUntilExpiry !== null && msUntilExpiry > 0
      ? Math.ceil(msUntilExpiry / DAY_MS)
      : 0;

  const hasTimedExpiry =
    typeof record?.expiry === "number" &&
    record.expiry > 0 &&
    nowMs !== null;
  const totalWindowMs =
    hasTimedExpiry &&
    typeof record?.periodStart === "number" &&
    (record.expiry ?? 0) > record.periodStart
      ? (record.expiry ?? 0) - record.periodStart
      : 30 * DAY_MS;
  const timeLeftPct =
    hasTimedExpiry && msUntilExpiry !== null && msUntilExpiry > 0
      ? Math.max(2, Math.min(100, Math.round((msUntilExpiry / totalWindowMs) * 100)))
      : 0;

  const monthMs = 30 * DAY_MS;
  let nextResetLabel: string | null = null;
  let upcomingResets = 0;
  let currentPeriodNumber = 1;
  const upcomingResetPeriods: {
    periodNumber: number;
    startLabel: string;
    endLabel: string;
  }[] = [];

  if (
    hasTimedExpiry &&
    !expiryInfo.isExpired &&
    typeof record?.periodStart === "number" &&
    nowMs !== null &&
    typeof record?.expiry === "number"
  ) {
    const currentPeriod = Math.max(
      0,
      Math.floor((nowMs - record.periodStart) / monthMs)
    );
    currentPeriodNumber = currentPeriod + 1;
    const nextResetMs = record.periodStart + (currentPeriod + 1) * monthMs;
    const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
    if (nextResetMs < record.expiry) {
      nextResetLabel = dateFmt.format(new Date(nextResetMs));
      upcomingResets = Math.max(
        1,
        Math.ceil((record.expiry - nextResetMs) / monthMs)
      );
      for (let i = 0; i < upcomingResets; i += 1) {
        const startMs = nextResetMs + i * monthMs;
        const endMs = Math.min(record.expiry, startMs + monthMs);
        upcomingResetPeriods.push({
          periodNumber: currentPeriodNumber + i + 1,
          startLabel: dateFmt.format(new Date(startMs)),
          endLabel: dateFmt.format(new Date(endMs)),
        });
      }
    }
  }
  const upcomingTotalBytes = !isUnlimited && limit > 0 ? upcomingResets * limit : 0;

  const v2rayUrl =
    typeof record?.v2rayUrl === "string" ? record.v2rayUrl.trim() : "";

  const renewParams = new URLSearchParams();
  if (record?.id) renewParams.set("renewClientId", record.id);
  if (record?.planId) renewParams.set("planId", record.planId);
  if (record?.devices === 1 || record?.devices === 2) {
    renewParams.set("devices", String(record.devices));
  }
  const renewHref = renewParams.toString()
    ? `/plans?${renewParams.toString()}`
    : "/plans";

  const gaugeTone: "healthy" | "low" | "danger" =
    isOverLimit || expiryInfo.isExpired
      ? "danger"
      : isLowData || isExpiringSoon
      ? "low"
      : "healthy";

  const subtitleParts: string[] = [];
  if (record?.planId) subtitleParts.push(formatPlanName(record.planId));
  if (typeof record?.devices === "number") {
    subtitleParts.push(
      record.devices === 2 ? "2 connections" : "1 connection"
    );
  }
  const headerSubtitle =
    subtitleParts.length > 0 ? subtitleParts.join(" · ") : "Data usage";

  return (
    <AppShell
      title={record?.name || user?.displayName || "Binko"}
      subtitle={headerSubtitle}
      userEmail={user?.email}
      onLogout={handleLogout}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-12 lg:gap-6">
        {/* Primary Column (Hero Usage / Status) */}
        <div className="space-y-4 md:col-span-2 lg:col-span-7">
          {docLoading || orderLoading ? (
            <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
              <div className="animate-pulse space-y-4">
                <div className="h-4 w-28 rounded bg-surface-subtle" />
                <div className="flex flex-col items-center gap-5 sm:flex-row">
                  <div className="h-36 w-36 rounded-full bg-surface-subtle" />
                  <div className="grid w-full flex-1 grid-cols-2 gap-3">
                    <div className="h-14 rounded-xl bg-surface-subtle" />
                    <div className="h-14 rounded-xl bg-surface-subtle" />
                    <div className="h-14 rounded-xl bg-surface-subtle" />
                    <div className="h-14 rounded-xl bg-surface-subtle" />
                  </div>
                </div>
              </div>
            </section>
          ) : docError ? (
            <section
              role="alert"
              className="rounded-2xl bg-danger-soft p-5 text-sm text-danger-text"
            >
              {docError}
            </section>
          ) : !docExists ? (
            primaryOrder ? (
              <div className="space-y-4">
                {openOrders.slice(0, 3).map((ord) => (
                  <OrderStatusCard key={ord.id ?? ord.planId} order={ord} />
                ))}
                {primaryOrder.status === "rejected" && (
                  <Link
                    href="/plans"
                    className="inline-flex items-center rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover"
                  >
                    Submit a new order
                  </Link>
                )}
              </div>
            ) : (
              <section className="animate-fade-up rounded-2xl border border-border bg-surface p-6 shadow-sm">
                <h2 className="text-base font-semibold text-foreground">
                  No active plan yet
                </h2>
                <p className="mt-1.5 text-sm text-muted">
                  Your account is signed in, but no client usage record has been
                  set up yet. Choose a plan to get started, or contact the
                  administrator.
                </p>
                <Link
                  href="/plans"
                  className="mt-4 inline-flex items-center rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover"
                >
                  View plans
                </Link>
              </section>
            )
          ) : !isSynced ? (
            <div className="space-y-4">
              {openOrders.slice(0, 3).map((ord) => (
                <OrderStatusCard key={ord.id ?? ord.planId} order={ord} />
              ))}
              <section className="animate-fade-up rounded-2xl border border-border bg-surface p-6 shadow-sm">
                <h2 className="text-base font-semibold text-foreground">
                  Not synced yet
                </h2>
                <p className="mt-1.5 text-sm text-muted">
                  Your profile is registered, but usage data has not been synced
                  yet. Check back in a few minutes.
                </p>
              </section>
            </div>
          ) : (
            <>
              {subscriptions.length > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface p-2 shadow-sm">
                  <div className="flex flex-wrap gap-1.5">
                    {subscriptions.map((sub, idx) => {
                      const active = sub.id === record?.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => setSelectedSubId(sub.id)}
                          className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? "bg-brand text-white"
                              : "bg-surface-subtle text-muted hover:text-foreground"
                          }`}
                        >
                          Connection {idx + 1} · {formatPlanName(sub.planId)}
                        </button>
                      );
                    })}
                  </div>
                  <Link
                    href="/plans"
                    className="px-2 text-xs font-medium text-brand-text hover:underline"
                  >
                    + New connection
                  </Link>
                </div>
              )}

              {openOrders.slice(0, 3).map((ord) => (
                <OrderStatusCard key={ord.id ?? ord.planId} order={ord} />
              ))}
              {isStale && (
                <div
                  role="status"
                  className="rounded-2xl bg-amber-soft px-4 py-3 text-sm text-amber-text"
                >
                  Usage data is more than 30 minutes old and may be out of date.
                </div>
              )}

              {isLowData && (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-soft px-4 py-3 text-sm text-amber-text"
                >
                  <span>
                    Low data: {usedPct}% used ({formatGb(remaining ?? 0)} left).
                    Renewing early adds time, not extra data, until the next
                    reset.
                  </span>
                  <Link
                    href={renewHref}
                    className="shrink-0 rounded-lg bg-brand px-3 py-1 text-xs font-semibold text-white hover:bg-brand-hover"
                  >
                    Renew
                  </Link>
                </div>
              )}

              {isExpiringSoon && (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-soft px-4 py-3 text-sm text-amber-text"
                >
                  <span>
                    Expiring soon:{" "}
                    {daysUntilExpiry === 1
                      ? "1 day left"
                      : `${daysUntilExpiry} days left`}
                    .
                  </span>
                  <Link
                    href={renewHref}
                    className="shrink-0 rounded-lg bg-brand px-3 py-1 text-xs font-semibold text-white hover:bg-brand-hover"
                  >
                    Renew
                  </Link>
                </div>
              )}

              {(isOverLimit || expiryInfo.isExpired) && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger-text"
                >
                  <span>
                    {expiryInfo.isExpired
                      ? "Your plan has expired. Renew to restore access."
                      : "You have reached your data limit."}
                  </span>
                  <Link
                    href={renewHref}
                    className="shrink-0 rounded-lg bg-brand px-3 py-1 text-xs font-semibold text-white hover:bg-brand-hover"
                  >
                    Renew now
                  </Link>
                </div>
              )}

              <section className="animate-fade-up overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
                <div className="h-1 w-full bg-gradient-to-r from-brand via-teal to-brand" />
                <div className="p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">
                        Current 30-day data
                      </h2>
                      <p className="text-[11px] text-muted">
                        Resets every 30 days while your plan is active
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                    {isUnlimited && (
                      <span className="rounded-full bg-teal-soft px-2.5 py-0.5 text-xs font-medium text-teal-text">
                        Unlimited
                      </span>
                    )}
                    {!isUnlimited && !isOverLimit && !isLowData && (
                      <span className="rounded-full bg-teal-soft px-2.5 py-0.5 text-xs font-medium text-teal-text">
                        {percentLeft}% left
                      </span>
                    )}
                    {isLowData && (
                      <span className="rounded-full bg-amber-soft px-2.5 py-0.5 text-xs font-medium text-amber-text">
                        Low data
                      </span>
                    )}
                    {isOverLimit && (
                      <span className="rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-medium text-danger-text">
                        Over limit
                      </span>
                    )}
                    {expiryInfo.isExpired && (
                      <span className="rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-medium text-danger-text">
                        Expired
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
                  <DataGauge
                    percentLeft={percentLeft}
                    primaryLabel={
                      isUnlimited ? "Unlimited" : formatGb(remaining ?? 0)
                    }
                    secondaryLabel={
                      isUnlimited
                        ? `${formatGb(used)} used`
                        : `left of ${formatGb(limit)}`
                    }
                    tone={gaugeTone}
                  />

                  <dl className="grid min-w-0 w-full flex-1 grid-cols-2 gap-3 text-xs">
                    <div className="min-w-0 rounded-xl border border-border/70 bg-surface-subtle p-3">
                      <dt className="text-muted">Used this period</dt>
                      <dd className="mt-0.5 whitespace-nowrap text-sm font-semibold tabular-nums text-foreground">
                        {formatGb(used)}
                      </dd>
                    </div>

                    <div className="min-w-0 rounded-xl border border-border/70 bg-surface-subtle p-3">
                      <dt className="text-muted">Period limit</dt>
                      <dd className="mt-0.5 whitespace-nowrap text-sm font-semibold tabular-nums text-foreground">
                        {isUnlimited ? "Unlimited" : formatGb(limit)}
                      </dd>
                    </div>

                    <div className="min-w-0 rounded-xl border border-border/70 bg-surface-subtle p-3">
                      <dt className="text-muted">Plan ends</dt>
                      <dd
                        className={`mt-0.5 text-sm font-semibold ${
                          expiryInfo.isExpired
                            ? "text-danger-text"
                            : "text-foreground"
                        }`}
                      >
                        {expiryInfo.isExpired
                          ? `Expired (${expiryInfo.label})`
                          : expiryInfo.label}
                      </dd>
                    </div>

                    <div className="min-w-0 rounded-xl border border-border/70 bg-surface-subtle p-3">
                      <dt className="text-muted">Last synced</dt>
                      <dd className="mt-0.5 text-sm font-semibold text-foreground">
                        {updatedAtMs !== null
                          ? formatTimestamp(updatedAtMs)
                          : "Unknown"}
                      </dd>
                    </div>
                  </dl>
                </div>

                {hasTimedExpiry && (
                  <div className="mt-5 rounded-xl bg-surface-subtle p-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-muted">
                        Time left on plan
                      </span>
                      <span
                        className={`font-semibold tabular-nums ${
                          expiryInfo.isExpired
                            ? "text-danger-text"
                            : isExpiringSoon
                            ? "text-amber-text"
                            : "text-teal-text"
                        }`}
                      >
                        {expiryInfo.isExpired
                          ? "Expired"
                          : `${daysUntilExpiry} ${
                              daysUntilExpiry === 1 ? "day" : "days"
                            } left`}
                      </span>
                    </div>
                    <div
                      className="mt-2 h-2 w-full overflow-hidden rounded-full bg-border"
                      role="progressbar"
                      aria-label="Time left on plan"
                      aria-valuenow={timeLeftPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className={`h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none ${
                          expiryInfo.isExpired
                            ? "bg-danger"
                            : isExpiringSoon
                            ? "bg-amber"
                            : "bg-teal"
                        }`}
                        style={{ width: `${timeLeftPct}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted">
                      {expiryInfo.isExpired
                        ? `Expired on ${expiryInfo.label}`
                        : `Plan ends on ${expiryInfo.label}`}
                    </p>
                    {nextResetLabel && (
                      <p className="mt-0.5 text-[11px] text-muted">
                        Next data reset: {nextResetLabel}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <Link
                      href="/guide"
                      className="font-medium text-muted transition-colors hover:text-foreground"
                    >
                      Setup guide
                    </Link>
                    <Link
                      href="/faq"
                      className="font-medium text-muted transition-colors hover:text-foreground"
                    >
                      FAQ
                    </Link>
                    <Link
                      href="/tickets"
                      className="font-medium text-brand-text transition-colors hover:underline"
                    >
                      Tickets →
                    </Link>
                  </div>
                  <Link
                    href={renewHref}
                    className="inline-flex items-center rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover"
                  >
                    One-tap renew
                  </Link>
                </div>
                </div>
              </section>

              {upcomingResetPeriods.length > 0 && (
                <section className="animate-fade-up rounded-2xl border border-border bg-surface p-5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">
                        30-day data schedule
                      </h2>
                      <p className="mt-0.5 text-[11px] text-muted">
                        Unused data expires at each 30-day reset
                      </p>
                    </div>
                    <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-text">
                      {isUnlimited
                        ? `${upcomingResets} more ${
                            upcomingResets === 1 ? "cycle" : "cycles"
                          }`
                        : `+${formatGb(upcomingTotalBytes)} still to come`}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {/* Current active period */}
                    <div className="rounded-xl border border-teal/40 bg-teal-soft/20 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          Period {currentPeriodNumber}
                        </span>
                        <span className="rounded-full bg-teal-soft px-2 py-0.5 text-[10px] font-semibold text-teal-text">
                          Active now
                        </span>
                      </div>
                      <p className="mt-2 text-sm font-bold tabular-nums text-foreground">
                        {isUnlimited
                          ? "Unlimited"
                          : `${formatGb(remaining ?? 0)} left`}
                      </p>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
                        <div
                          className="h-full rounded-full bg-teal"
                          style={{ width: `${percentLeft}%` }}
                        />
                      </div>
                      <p className="mt-2 text-[11px] text-muted">
                        Resets {nextResetLabel}
                      </p>
                    </div>

                    {/* Upcoming periods */}
                    {upcomingResetPeriods.map((period) => (
                      <div
                        key={period.periodNumber}
                        className="rounded-xl border border-border bg-surface-subtle p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">
                            Period {period.periodNumber}
                          </span>
                          <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium text-muted">
                            Upcoming
                          </span>
                        </div>
                        <p className="mt-2 text-sm font-bold tabular-nums text-brand-text">
                          {isUnlimited ? "Unlimited" : `+${formatGb(limit)}`}
                        </p>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
                          <div className="h-full w-full rounded-full bg-brand/30" />
                        </div>
                        <p className="mt-2 text-[11px] text-muted">
                          {period.startLabel} – {period.endLabel}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        {/* Secondary Column (My Connection) */}
        <div className="space-y-4 md:col-span-2 lg:col-span-5">
          {docExists && !docLoading && !docError && v2rayUrl && (
            <MyConnectionCard
              v2rayUrl={v2rayUrl}
              devicesAllowed={record?.devices === 2 ? 2 : 1}
              connectedIps={
                Array.isArray(record?.connectedIps) ? record.connectedIps : []
              }
              connectedIpCount={record?.connectedIpCount}
            />
          )}
        </div>
      </div>
    </AppShell>
  );
}
