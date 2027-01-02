"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import {
  collection,
  doc,
  getDocs,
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
import { MyConnectionCard } from "@/components/MyConnectionCard";
import { PushPermissionBanner } from "@/components/PushPermissionBanner";
import {
  OrderStatusCard,
  shouldShowClosedOrder,
} from "@/components/plans/OrderStatusCard";
import {
  formatConnectionsLabel,
  formatPlanName,
  type OrderDoc,
} from "@/components/plans/types";
import { DashboardAlerts } from "@/components/dashboard/DashboardAlerts";
import { DashboardHero } from "@/components/dashboard/DashboardHero";
import { PeriodTimeline } from "@/components/dashboard/PeriodTimeline";
import {
  buildTimelinePeriods,
  DAY_MS,
  EXPIRY_WARN_MS,
  formatExpiry,
  formatTimestamp,
  STALE_THRESHOLD_MS,
  type ClientRecord,
} from "@/components/dashboard/types";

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
  const [plansGbMap, setPlansGbMap] = useState<Record<string, number>>({});
  const [orderLoading, setOrderLoading] = useState(true);
  const [dismissedOrderIds, setDismissedOrderIds] = useState<string[]>([]);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [confirmDeleteSub, setConfirmDeleteSub] = useState(false);
  const [deletingSub, setDeletingSub] = useState(false);
  const [deleteSubError, setDeleteSubError] = useState<string | null>(null);
  const [deleteQueuedIds, setDeleteQueuedIds] = useState<string[]>([]);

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
    let queryReady = false;
    let legacyReady = false;

    function mergeAndSet() {
      const map = new Map<string, ClientRecord>();
      if (legacyDoc && !legacyDoc.serverMissing) map.set(legacyDoc.id, legacyDoc);
      for (const item of queryDocs) {
        if (!item.serverMissing) map.set(item.id, item);
      }
      const list = Array.from(map.values()).sort((a, b) =>
        (a.xuiName || a.id).localeCompare(b.xuiName || b.id)
      );
      setSubscriptions(list);
      setSelectedSubId((prev) =>
        prev && list.some((s) => s.id === prev) ? prev : list[0]?.id ?? null
      );
      setDocError(null);
      if (queryReady && legacyReady) {
        setDocLoading(false);
      }
    }

    const unsubQuery = onSnapshot(
      query(collection(db, "clients"), where("uid", "==", user.uid)),
      (snap) => {
        queryDocs = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ClientRecord, "id">),
        }));
        queryReady = true;
        mergeAndSet();
      },
      () => {
        queryReady = true;
        setDocError("Could not load your usage data. Please try again.");
        if (legacyReady) setDocLoading(false);
      }
    );

    const unsubLegacy = onSnapshot(
      doc(db, "clients", user.uid),
      (snap) => {
        legacyDoc = snap.exists()
          ? { id: snap.id, ...(snap.data() as Omit<ClientRecord, "id">) }
          : null;
        legacyReady = true;
        mergeAndSet();
      },
      () => {
        legacyReady = true;
        if (queryReady) setDocLoading(false);
      }
    );

    let cancelled = false;
    void getDocs(collection(db, "plans"))
      .then((snap) => {
        if (cancelled) return;
        const map: Record<string, number> = {};
        for (const d of snap.docs) {
          const data = d.data() as { gb?: unknown };
          if (typeof data.gb === "number") {
            map[d.id] = data.gb;
          }
        }
        setPlansGbMap(map);
      })
      .catch(() => {
        // Non-blocking: falls back to inferPlanGb
      });

    return () => {
      cancelled = true;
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
        const dismissed: string[] = [];
        for (const ord of list) {
          if (!ord.id) continue;
          try {
            if (window.localStorage.getItem(`binko_dismissed_order_${ord.id}`)) {
              dismissed.push(ord.id);
            }
          } catch {
            // ignore storage errors
          }
        }
        if (dismissed.length > 0) {
          setDismissedOrderIds((prev) =>
            Array.from(new Set([...prev, ...dismissed]))
          );
        }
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

  async function handleDeleteExpiredConnection() {
    if (!user || !record) return;
    setDeleteSubError(null);
    setDeletingSub(true);
    try {
      const db = getFirebaseDb();
      await setDoc(doc(db, "clientDeletions", record.id), {
        clientId: record.id,
        uid: user.uid,
        xuiName: record.xuiName || "",
        requestedBy: "user",
        status: "pending",
        createdAt: serverTimestamp(),
      });
      setDeleteQueuedIds((prev) =>
        prev.includes(record.id) ? prev : [...prev, record.id]
      );
      setConfirmDeleteSub(false);
    } catch {
      setDeleteSubError(
        "Could not delete this connection. Only expired connections can be deleted."
      );
    } finally {
      setDeletingSub(false);
    }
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
  const openOrders = orders.filter((o) => {
    if (o.status === "completed") return false;
    if (o.status === "rejected" || o.status === "failed") {
      return shouldShowClosedOrder(o, orders, dismissedOrderIds, nowMs);
    }
    return true;
  });
  const primaryOrder = openOrders[0] ?? null;

  function dismissOrderNotice(orderId: string | undefined) {
    if (!orderId) return;
    try {
      window.localStorage.setItem(`binko_dismissed_order_${orderId}`, "1");
    } catch {
      // ignore storage errors
    }
    setDismissedOrderIds((prev) => Array.from(new Set([...prev, orderId])));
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

  const {
    periods: timelinePeriods,
    upcomingCount,
    upcomingTotalBytes,
    nextResetLabel,
  } = buildTimelinePeriods({
    periodStart: record?.periodStart,
    expiry: record?.expiry,
    nowMs,
    limitBytes: limit,
    usedBytes: used,
    remainingBytes: remaining,
  });

  const updatedLabel =
    updatedAtMs !== null ? formatTimestamp(updatedAtMs) : "Unknown";

  const v2rayUrl =
    typeof record?.v2rayUrl === "string" ? record.v2rayUrl.trim() : "";

  const renewParams = new URLSearchParams();
  if (record?.id) renewParams.set("renewClientId", record.id);
  if (record?.planId) renewParams.set("planId", record.planId);
  if (record?.devices === 1 || record?.devices === 2 || record?.devices === 3) {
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
  if (record?.limit === 0) {
    subtitleParts.push("Unlimited");
  } else if (record?.planId) {
    const limitGb =
      typeof record.limit === "number" && record.limit > 0
        ? Math.round(record.limit / (1024 ** 3))
        : undefined;
    subtitleParts.push(formatPlanName(record.planId, limitGb));
  }
  if (typeof record?.devices === "number") {
    subtitleParts.push(formatConnectionsLabel(record.devices));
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
      {docLoading || orderLoading ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7 xl:col-span-8">
            <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
              <div className="animate-pulse space-y-5 motion-reduce:animate-none">
                <div className="flex flex-col items-center gap-6 sm:flex-row">
                  <div className="h-36 w-36 shrink-0 rounded-full bg-surface-subtle" />
                  <div className="w-full flex-1 space-y-3">
                    <div className="h-3 w-24 rounded bg-surface-subtle" />
                    <div className="h-8 w-40 rounded bg-surface-subtle" />
                    <div className="h-3 w-52 rounded bg-surface-subtle" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-4 border-t border-border pt-4">
                  <div className="h-10 rounded bg-surface-subtle" />
                  <div className="h-10 rounded bg-surface-subtle" />
                  <div className="h-10 rounded bg-surface-subtle" />
                </div>
              </div>
            </section>
          </div>
          <div className="lg:col-span-5 xl:col-span-4">
            <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
              <div className="animate-pulse space-y-3 motion-reduce:animate-none">
                <div className="h-4 w-32 rounded bg-surface-subtle" />
                <div className="h-12 rounded-xl bg-surface-subtle" />
              </div>
            </section>
          </div>
        </div>
      ) : docError ? (
        <div
          role="alert"
          className="border-l-2 border-danger bg-danger-soft/60 px-4 py-3 text-sm text-danger-text"
        >
          {docError}
        </div>
      ) : !docExists ? (
        primaryOrder ? (
          <div className="space-y-4">
            {openOrders.slice(0, 3).map((ord) => (
              <OrderStatusCard
                key={ord.id ?? ord.planId}
                order={ord}
                planGb={ord.planId ? plansGbMap[ord.planId] : undefined}
                onDismiss={
                  (ord.status === "rejected" || ord.status === "failed") &&
                  ord.id
                    ? () => dismissOrderNotice(ord.id)
                    : undefined
                }
              />
            ))}
            {primaryOrder.status === "rejected" && (
              <Link
                href="/plans"
                className="inline-flex items-center rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover motion-reduce:transition-none"
              >
                Submit a new order
              </Link>
            )}
          </div>
        ) : (
          <section className="animate-fade-up rounded-2xl border border-border bg-surface p-6 shadow-sm motion-reduce:animate-none">
            <h2 className="text-base font-semibold text-foreground">
              No active plan yet
            </h2>
            <p className="mt-1.5 text-sm text-muted">
              Your account is signed in, but no client usage record has been set
              up yet. Choose a plan to get started, or contact the
              administrator.
            </p>
            <Link
              href="/plans"
              className="mt-4 inline-flex items-center rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover motion-reduce:transition-none"
            >
              View plans
            </Link>
          </section>
        )
      ) : !isSynced ? (
        <div className="space-y-4">
          {openOrders.slice(0, 3).map((ord) => (
            <OrderStatusCard
              key={ord.id ?? ord.planId}
              order={ord}
              planGb={ord.planId ? plansGbMap[ord.planId] : undefined}
              onDismiss={
                (ord.status === "rejected" || ord.status === "failed") && ord.id
                  ? () => dismissOrderNotice(ord.id)
                  : undefined
              }
            />
          ))}
          <section className="animate-fade-up rounded-2xl border border-border bg-surface p-6 shadow-sm motion-reduce:animate-none">
            <h2 className="text-base font-semibold text-foreground">
              Not synced yet
            </h2>
            <p className="mt-1.5 text-sm text-muted">
              Your profile is registered, but usage data has not been synced yet.
              Check back in a few minutes.
            </p>
          </section>
        </div>
      ) : (
        <div className="space-y-8">
          {user && <PushPermissionBanner uid={user.uid} />}

          {subscriptions.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
              <div className="flex flex-wrap gap-5" role="tablist">
                {subscriptions.map((sub, idx) => {
                  const active = sub.id === record?.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setSelectedSubId(sub.id);
                        setConfirmDeleteSub(false);
                        setDeleteSubError(null);
                      }}
                      className={`-mb-px border-b-2 pb-2.5 text-xs font-medium transition-colors motion-reduce:transition-none ${
                        active
                          ? "border-foreground text-foreground"
                          : "border-transparent text-muted hover:text-foreground"
                      }`}
                    >
                      Connection {idx + 1} ·{" "}
                      {sub.limit === 0
                        ? "Unlimited"
                        : formatPlanName(
                            sub.planId,
                            typeof sub.limit === "number" && sub.limit > 0
                              ? Math.round(sub.limit / (1024 ** 3))
                              : undefined
                          )}
                    </button>
                  );
                })}
              </div>
              <Link
                href="/plans"
                className="pb-2.5 text-xs font-medium text-muted hover:text-foreground"
              >
                + New connection
              </Link>
            </div>
          )}

          {openOrders.length > 0 && (
            <div className="space-y-4">
              {openOrders.slice(0, 3).map((ord) => (
                <OrderStatusCard
                  key={ord.id ?? ord.planId}
                  order={ord}
                  planGb={ord.planId ? plansGbMap[ord.planId] : undefined}
                  onDismiss={
                    (ord.status === "rejected" || ord.status === "failed") &&
                    ord.id
                      ? () => dismissOrderNotice(ord.id)
                      : undefined
                  }
                />
              ))}
            </div>
          )}

          <DashboardAlerts
            isStale={isStale}
            isLowData={isLowData}
            usedPct={usedPct}
            remaining={remaining}
            isExpiringSoon={isExpiringSoon}
            daysUntilExpiry={hasTimedExpiry ? daysUntilExpiry : null}
            isOverLimit={isOverLimit}
            isExpired={expiryInfo.isExpired}
            renewHref={renewHref}
          />

          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            {/* Primary Column: Hero + 30-day Periods Timeline */}
            <div className="space-y-8 lg:col-span-7 xl:col-span-8">
              <DashboardHero
                isUnlimited={isUnlimited}
                isLowData={isLowData}
                isOverLimit={isOverLimit}
                isExpired={expiryInfo.isExpired}
                percentLeft={percentLeft}
                remaining={remaining}
                used={used}
                limit={limit}
                expiryLabel={expiryInfo.label}
                daysUntilExpiry={hasTimedExpiry ? daysUntilExpiry : null}
                hasTimedExpiry={hasTimedExpiry}
                timeLeftPct={timeLeftPct}
                nextResetLabel={nextResetLabel}
                updatedLabel={updatedLabel}
                renewHref={renewHref}
                gaugeTone={gaugeTone}
              />

              <PeriodTimeline
                periods={timelinePeriods}
                isUnlimited={isUnlimited}
                upcomingCount={upcomingCount}
                upcomingTotalBytes={upcomingTotalBytes}
              />

              <div className="flex flex-wrap items-center gap-6 border-t border-border pt-4 text-xs text-muted">
                <Link
                  href="/guide"
                  className="font-medium transition-colors hover:text-foreground motion-reduce:transition-none"
                >
                  Setup guide
                </Link>
                <Link
                  href="/faq"
                  className="font-medium transition-colors hover:text-foreground motion-reduce:transition-none"
                >
                  FAQ
                </Link>
                <Link
                  href="/tickets"
                  className="font-medium transition-colors hover:text-foreground motion-reduce:transition-none"
                >
                  Tickets
                </Link>
              </div>
            </div>

            {/* Secondary Column: My Connection */}
            <div className="lg:col-span-5 xl:col-span-4">
              {docExists && !docLoading && !docError && v2rayUrl && (
                <MyConnectionCard v2rayUrl={v2rayUrl} />
              )}

              {docExists && !docLoading && !docError && record && expiryInfo.isExpired && (
                <div className="mt-4 rounded-2xl border border-danger/30 bg-danger-soft/20 p-4 text-xs">
                  <p className="font-semibold text-foreground">
                    Connection expired
                  </p>
                  <p className="mt-1 text-muted">
                    Delete this expired connection to free up a slot (max 3 per
                    account).
                  </p>
                  {deleteSubError && (
                    <p className="mt-2 text-danger-text">{deleteSubError}</p>
                  )}
                  {deleteQueuedIds.includes(record.id) ? (
                    <p className="mt-2 font-medium text-teal-text">
                      Deletion queued — this connection will be removed shortly.
                    </p>
                  ) : confirmDeleteSub ? (
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={deletingSub}
                        onClick={handleDeleteExpiredConnection}
                        className="rounded-xl bg-danger px-3.5 py-2 font-semibold text-white hover:opacity-90 disabled:opacity-60"
                      >
                        {deletingSub ? "Deleting..." : "Confirm delete"}
                      </button>
                      <button
                        type="button"
                        disabled={deletingSub}
                        onClick={() => setConfirmDeleteSub(false)}
                        className="rounded-xl border border-border bg-surface px-3 py-2 font-medium text-foreground"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSub(true)}
                      className="mt-3 rounded-xl border border-danger/40 bg-surface px-3.5 py-2 font-semibold text-danger-text hover:bg-danger-soft/40"
                    >
                      Delete expired connection
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
