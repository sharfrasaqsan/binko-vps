"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import {
  getFirebaseAuth,
  getFirebaseDb,
  hasFirebaseConfig,
} from "@/lib/firebase";
import { AppShell } from "@/components/AppShell";
import { IspPackagesReference } from "@/components/plans/IspPackagesReference";
import {
  OrderStatusCard,
  shouldShowClosedOrder,
} from "@/components/plans/OrderStatusCard";
import { PaymentAndUpload } from "@/components/plans/PaymentAndUpload";
import { PlanSelector } from "@/components/plans/PlanSelector";
import {
  generatePaymentReference,
  type InboundDoc,
  type OrderDoc,
  type PlanDoc,
} from "@/components/plans/types";

interface ClientSubscription {
  planId?: string;
  devices?: number;
  inboundId?: number;
  paidUntil?: number;
  expiry?: number;
}

export default function PlansPage() {
  const router = useRouter();
  const configured = hasFirebaseConfig();

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(configured);

  const [plans, setPlans] = useState<PlanDoc[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState<string | null>(null);

  const [allInbounds, setAllInbounds] = useState<InboundDoc[]>([]);
  const [selectedInboundId, setSelectedInboundId] = useState<number | null>(
    null
  );

  const [orders, setOrders] = useState<OrderDoc[]>([]);
  const [orderLoading, setOrderLoading] = useState(true);
  const [buildingToastIds, setBuildingToastIds] = useState<string[]>([]);
  const [completedToastIds, setCompletedToastIds] = useState<string[]>([]);
  const [dismissedOrderIds, setDismissedOrderIds] = useState<string[]>([]);
  const prevOrderStatusRef = useRef<Record<string, string>>({});
  const [renewClientId, setRenewClientId] = useState<string | null>(null);
  const [clientSub, setClientSub] = useState<ClientSubscription | null>(null);
  const [userClientsCount, setUserClientsCount] = useState(0);
  const [accountBlocked, setAccountBlocked] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [paymentReference, setPaymentReference] = useState<string>("");
  const [months, setMonths] = useState<1 | 2 | 3>(1);
  const [devices, setDevices] = useState<1 | 2 | 3>(2);
  const appliedQueryRef = useRef(false);

  useEffect(() => {
    const id = setTimeout(() => {
      setNowMs(Date.now());
      setPaymentReference(generatePaymentReference());
      const params = new URLSearchParams(window.location.search);
      const rc = params.get("renewClientId")?.trim() || null;
      setRenewClientId(rc);
    }, 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!configured) return;
    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (!nextUser) {
        setUser(null);
        setAuthLoading(false);
        router.replace("/login");
        return;
      }
      if (!nextUser.emailVerified) {
        void nextUser
          .reload()
          .then(async () => {
            if (auth.currentUser?.emailVerified) {
              await auth.currentUser.getIdToken(true);
            }
            setUser(auth.currentUser ?? nextUser);
          })
          .catch(() => {
            setUser(nextUser);
          })
          .finally(() => {
            setAuthLoading(false);
          });
        return;
      }
      setUser(nextUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, [configured, router]);

  useEffect(() => {
    if (!configured || !user) return;
    const db = getFirebaseDb();
    const unsubscribe = onSnapshot(
      collection(db, "plans"),
      (snap) => {
        setPlansError(null);
        const list: PlanDoc[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              gb: typeof data.gb === "number" ? data.gb : 0,
              prices:
                data.prices && typeof data.prices === "object"
                  ? (data.prices as Record<string, number>)
                  : {},
              extraDevicePrice:
                typeof data.extraDevicePrice === "number"
                  ? data.extraDevicePrice
                  : 0,
            };
          })
          .sort((a, b) => {
            const aVal = a.gb === 0 ? Number.POSITIVE_INFINITY : a.gb;
            const bVal = b.gb === 0 ? Number.POSITIVE_INFINITY : b.gb;
            return aVal - bVal;
          });
        setPlans(list);
        const params = new URLSearchParams(window.location.search);
        const queryPlanId = params.get("planId");
        const queryDevices = params.get("devices");
        if (!appliedQueryRef.current) {
          appliedQueryRef.current = true;
          if (queryDevices === "1" || queryDevices === "2" || queryDevices === "3") {
            setDevices(
              queryDevices === "3" ? 3 : queryDevices === "1" ? 1 : 2
            );
          }
        }
        setSelectedPlanId((prev) => {
          if (prev && list.some((p) => p.id === prev)) return prev;
          if (queryPlanId && list.some((p) => p.id === queryPlanId)) {
            return queryPlanId;
          }
          return list[0]?.id ?? null;
        });
        setPlansLoading(false);
      },
      () => {
        setPlansError("Could not load plans. Please try again.");
        setPlansLoading(false);
      }
    );
    return () => unsubscribe();
  }, [configured, user]);

  useEffect(() => {
    if (!configured || !user) return;
    const db = getFirebaseDb();
    const unsubscribe = onSnapshot(
      collection(db, "inbounds"),
      (snap) => {
        const list: InboundDoc[] = snap.docs
          .map((d) => {
            const data = d.data();
            const id = typeof data.id === "number" ? data.id : Number(d.id);
            const customName =
              typeof data.displayName === "string" && data.displayName.trim()
                ? data.displayName.trim()
                : "";
            const fallbackName =
              typeof data.name === "string" && data.name.trim()
                ? data.name.trim()
                : `Server ${id}`;
            return {
              id,
              name: customName || fallbackName,
              enable: data.enable !== false,
              protocol:
                typeof data.protocol === "string" ? data.protocol : undefined,
              port: typeof data.port === "number" ? data.port : undefined,
            };
          })
          .filter((inb) => Number.isInteger(inb.id) && inb.id > 0)
          .sort((a, b) => a.id - b.id);

        const enabledList = list.filter((inb) => inb.enable);
        setAllInbounds(list);
        setSelectedInboundId((prev) => {
          if (prev && enabledList.some((i) => i.id === prev)) return prev;
          return enabledList[0]?.id ?? null;
        });
      },
      () => {
        // Non-blocking: falls back to server default if inbounds collection is empty/unavailable
      }
    );
    return () => unsubscribe();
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

        const newlyCompleted: string[] = [];
        const dismissed: string[] = [];
        for (const ord of list) {
          if (!ord.id || !ord.status) continue;
          try {
            if (window.localStorage.getItem(`binko_dismissed_order_${ord.id}`)) {
              dismissed.push(ord.id);
            }
          } catch {
            // ignore storage errors
          }
          const prevStatus = prevOrderStatusRef.current[ord.id];
          if (
            prevStatus &&
            prevStatus !== "completed" &&
            ord.status === "completed"
          ) {
            try {
              const seenKey = `binko_seen_completed_${ord.id}`;
              if (!window.localStorage.getItem(seenKey)) {
                newlyCompleted.push(ord.id);
                window.localStorage.setItem(seenKey, "1");
              }
            } catch {
              newlyCompleted.push(ord.id);
            }
          }
          prevOrderStatusRef.current[ord.id] = ord.status;
        }
        if (dismissed.length > 0) {
          setDismissedOrderIds((prev) =>
            Array.from(new Set([...prev, ...dismissed]))
          );
        }
        if (newlyCompleted.length > 0) {
          setBuildingToastIds((prev) =>
            Array.from(new Set([...prev, ...newlyCompleted]))
          );
          setTimeout(() => {
            setBuildingToastIds((prev) =>
              prev.filter((id) => !newlyCompleted.includes(id))
            );
            setCompletedToastIds((prev) =>
              Array.from(new Set([...prev, ...newlyCompleted]))
            );
          }, 1800);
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

  useEffect(() => {
    if (!configured || !user) return;
    const db = getFirebaseDb();
    const unsubUser = onSnapshot(
      doc(db, "users", user.uid),
      (snap) => {
        setAccountBlocked(snap.exists() && snap.data()?.blocked === true);
      },
      () => {}
    );
    let queryDocs: Array<{
      id: string;
      serverMissing?: boolean;
      deleted?: boolean;
    }> = [];
    let legacyDoc: {
      id: string;
      serverMissing?: boolean;
      deleted?: boolean;
    } | null = null;

    const updateClientsCount = () => {
      const byId = new Map<
        string,
        { serverMissing?: boolean; deleted?: boolean }
      >();
      for (const item of queryDocs) byId.set(item.id, item);
      if (legacyDoc) byId.set(legacyDoc.id, legacyDoc);
      let activeCount = 0;
      for (const item of byId.values()) {
        if (!item.serverMissing && !item.deleted) activeCount += 1;
      }
      setUserClientsCount(activeCount);
    };

    const unsubClientsQuery = onSnapshot(
      query(collection(db, "clients"), where("uid", "==", user.uid)),
      (snap) => {
        queryDocs = snap.docs.map((d) => {
          const data = d.data() as {
            serverMissing?: boolean;
            deleted?: boolean;
          };
          return {
            id: d.id,
            serverMissing: data.serverMissing,
            deleted: data.deleted,
          };
        });
        updateClientsCount();
      },
      () => {
        // ignore client count error
      }
    );
    const unsubLegacyClient = onSnapshot(
      doc(db, "clients", user.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as {
            serverMissing?: boolean;
            deleted?: boolean;
          };
          legacyDoc = {
            id: snap.id,
            serverMissing: data.serverMissing,
            deleted: data.deleted,
          };
        } else {
          legacyDoc = null;
        }
        updateClientsCount();
      },
      () => {
        // ignore legacy client read error
      }
    );
    return () => {
      unsubUser();
      unsubClientsQuery();
      unsubLegacyClient();
    };
  }, [configured, user]);

  useEffect(() => {
    const hasRejected = orders.some((o) => o.status === "rejected");
    if (!hasRejected) return;
    const id = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [orders]);

  useEffect(() => {
    if (!configured || !user || !renewClientId) {
      return;
    }
    const db = getFirebaseDb();
    const unsubscribe = onSnapshot(
      doc(db, "clients", renewClientId),
      (snap) => {
        setClientSub(
          snap.exists() ? (snap.data() as ClientSubscription) : null
        );
      },
      () => {
        // ignore client read error
      }
    );
    return () => unsubscribe();
  }, [configured, user, renewClientId]);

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
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-brand" />
      </main>
    );
  }

  const activeUntil =
    typeof clientSub?.paidUntil === "number"
      ? clientSub.paidUntil
      : typeof clientSub?.expiry === "number" && clientSub.expiry > 0
      ? clientSub.expiry
      : null;

  const hasActivePlan =
    activeUntil !== null &&
    nowMs !== null &&
    activeUntil > nowMs &&
    typeof clientSub?.planId === "string" &&
    clientSub.planId.length > 0;

  const lockedPlanId = hasActivePlan ? (clientSub?.planId ?? null) : null;
  const lockedDevices: 1 | 2 | 3 | null = hasActivePlan
    ? clientSub?.devices === 3
      ? 3
      : clientSub?.devices === 2
      ? 2
      : 1
    : null;
  const lockedInboundId =
    renewClientId &&
    typeof clientSub?.inboundId === "number" &&
    clientSub.inboundId > 0
      ? clientSub.inboundId
      : null;

  const enabledInbounds = allInbounds.filter((inb) => inb.enable);
  const visibleInbounds =
    lockedInboundId !== null
      ? allInbounds.filter((inb) => inb.enable || inb.id === lockedInboundId)
      : enabledInbounds;

  const effectivePlanId = lockedPlanId ?? selectedPlanId;
  const effectiveDevices: 1 | 2 | 3 =
    lockedDevices ?? (devices === 1 ? 2 : devices);
  const effectiveInboundId =
    lockedInboundId ??
    (selectedInboundId !== null &&
    enabledInbounds.some((i) => i.id === selectedInboundId)
      ? selectedInboundId
      : enabledInbounds[0]?.id ?? null);
  const selectedInboundName =
    allInbounds.find((i) => i.id === effectiveInboundId)?.name ?? null;
  const lockMessage =
    hasActivePlan && activeUntil !== null
      ? `You can change plan after ${new Intl.DateTimeFormat(undefined, {
          dateStyle: "medium",
        }).format(new Date(activeUntil))}`
      : null;

  const selectedPlan = plans.find((p) => p.id === effectivePlanId) ?? null;
  const pendingNewOrdersCount = orders.filter(
    (o) =>
      !o.targetClientId &&
      (o.status === "pending" ||
        o.status === "approved" ||
        o.status === "processing")
  ).length;
  const totalConnectionsUsed = userClientsCount + pendingNewOrdersCount;
  const maxConnectionsReached = !renewClientId && totalConnectionsUsed >= 3;

  const openOrRecentOrders = orders
    .map((o) =>
      o.id && o.status === "completed" && buildingToastIds.includes(o.id)
        ? { ...o, status: "processing" as const }
        : o
    )
    .filter((o) => {
      if (
        o.status === "pending" ||
        o.status === "approved" ||
        o.status === "processing"
      ) {
        return true;
      }
      if (o.status === "rejected" || o.status === "failed") {
        return shouldShowClosedOrder(o, orders, dismissedOrderIds, nowMs);
      }
      return (
        o.status === "completed" &&
        Boolean(o.id && completedToastIds.includes(o.id))
      );
    });

  function dismissOrderNotice(orderId: string | undefined) {
    if (!orderId) return;
    try {
      window.localStorage.setItem(`binko_dismissed_order_${orderId}`, "1");
    } catch {
      // ignore storage errors
    }
    setDismissedOrderIds((prev) => Array.from(new Set([...prev, orderId])));
    setCompletedToastIds((prev) => prev.filter((id) => id !== orderId));
  }

  return (
    <AppShell
      title="Plans"
      subtitle="1 month = 30 days · quota resets every 30 days"
      userEmail={user?.email}
      onLogout={handleLogout}
    >
      <div className="space-y-8">
        {user && !user.emailVerified && (
          <div
            role="status"
            className="border-l-2 border-amber bg-amber-soft/60 px-4 py-3 text-sm text-amber-text"
          >
            Please{" "}
            <Link href="/signup" className="font-medium underline">
              verify your email
            </Link>{" "}
            before placing an order.
          </div>
        )}

        {renewClientId && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3 text-xs">
            <span className="font-medium text-foreground">
              Renewing existing connection
            </span>
            <Link
              href="/plans"
              onClick={() => {
                setRenewClientId(null);
                setClientSub(null);
                if (devices === 1) {
                  setDevices(2);
                }
                if (
                  selectedInboundId === null ||
                  !enabledInbounds.some((inb) => inb.id === selectedInboundId)
                ) {
                  setSelectedInboundId(enabledInbounds[0]?.id ?? null);
                }
              }}
              className="font-medium text-muted underline underline-offset-4 hover:text-foreground"
            >
              Order a separate new connection instead
            </Link>
          </div>
        )}

        {accountBlocked && (
          <div
            role="alert"
            className="border-l-2 border-danger bg-danger-soft/60 px-4 py-3 text-sm text-danger-text"
          >
            Your account is currently restricted from placing new orders. Please
            contact support.
          </div>
        )}

        {maxConnectionsReached && (
          <div
            role="status"
            className="border-l-2 border-amber bg-amber-soft/60 px-4 py-3 text-sm text-amber-text"
          >
            <strong>Connection limit reached ({totalConnectionsUsed}/3).</strong>{" "}
            You can have up to 3 connections per account. Renew an existing
            connection from your{" "}
            <Link href="/" className="font-medium underline">
              Dashboard
            </Link>{" "}
            or delete an expired one to order a new connection.
          </div>
        )}

        {!orderLoading && openOrRecentOrders.length > 0 && (
          <div className="space-y-4">
            {openOrRecentOrders.slice(0, 3).map((ord) => (
              <OrderStatusCard
                key={ord.id ?? ord.planId}
                order={ord}
                planGb={plans.find((p) => p.id === ord.planId)?.gb}
                onDismiss={
                  (ord.status === "completed" ||
                    ord.status === "rejected" ||
                    ord.status === "failed") &&
                  ord.id
                    ? () => dismissOrderNotice(ord.id)
                    : undefined
                }
              />
            ))}
          </div>
        )}

        {plansLoading ? (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="animate-pulse space-y-4 lg:col-span-7 motion-reduce:animate-none">
              <div className="h-14 rounded-xl bg-surface-subtle" />
              <div className="h-14 rounded-xl bg-surface-subtle" />
              <div className="h-14 rounded-xl bg-surface-subtle" />
            </div>
            <div className="animate-pulse lg:col-span-5 motion-reduce:animate-none">
              <div className="h-72 rounded-2xl bg-surface-subtle" />
            </div>
          </div>
        ) : plansError ? (
          <div
            role="alert"
            className="border-l-2 border-danger bg-danger-soft/60 px-4 py-3 text-sm text-danger-text"
          >
            {plansError}
          </div>
        ) : plans.length === 0 ? (
          <div className="border-t border-border pt-6">
            <h2 className="text-base font-semibold text-foreground">
              No plans available
            </h2>
            <p className="mt-1 text-sm text-muted">
              Plans have not been added yet. Please check back soon.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            <div className="space-y-8 lg:col-span-7">
              <PlanSelector
                inbounds={visibleInbounds}
                selectedInboundId={effectiveInboundId}
                lockedInboundId={lockedInboundId}
                onSelectInbound={setSelectedInboundId}
                plans={plans}
                selectedPlanId={effectivePlanId}
                months={months}
                devices={effectiveDevices}
                lockedPlanId={lockedPlanId}
                lockedDevices={lockedDevices}
                lockMessage={lockMessage}
                onSelectPlan={setSelectedPlanId}
                onSelectMonths={setMonths}
                onSelectDevices={setDevices}
              />
              <IspPackagesReference />
            </div>

            {user && (
              <div className="lg:col-span-5">
                <PaymentAndUpload
                  user={user}
                  selectedPlan={selectedPlan}
                  selectedInboundId={effectiveInboundId}
                  selectedInboundName={selectedInboundName}
                  hasInbounds={visibleInbounds.length > 0}
                  paymentReference={paymentReference}
                  months={months}
                  devices={effectiveDevices}
                  targetClientId={renewClientId}
                  existingOrders={orders}
                  maxConnectionsReached={maxConnectionsReached}
                  accountBlocked={accountBlocked}
                  onOrderSubmitted={() =>
                    setPaymentReference(generatePaymentReference())
                  }
                />
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
