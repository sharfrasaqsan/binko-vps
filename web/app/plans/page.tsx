"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { collection, doc, onSnapshot } from "firebase/firestore";
import {
  getFirebaseAuth,
  getFirebaseDb,
  hasFirebaseConfig,
} from "@/lib/firebase";
import { AppShell } from "@/components/AppShell";
import {
  generatePaymentReference,
  ISP_GROUPS,
} from "@/components/plans/ispPackages";
import { OrderStatusCard } from "@/components/plans/OrderStatusCard";
import { PaymentAndUpload } from "@/components/plans/PaymentAndUpload";
import { PlanSelector } from "@/components/plans/PlanSelector";
import type { OrderDoc, PlanDoc } from "@/components/plans/types";

interface ClientSubscription {
  planId?: string;
  devices?: number;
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

  const [order, setOrder] = useState<OrderDoc | null>(null);
  const [orderLoading, setOrderLoading] = useState(true);
  const [clientSub, setClientSub] = useState<ClientSubscription | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [selectedIspPackage, setSelectedIspPackage] = useState<string>(
    ISP_GROUPS[0].packages[0].id
  );
  const [paymentReference, setPaymentReference] = useState<string>("");
  const [months, setMonths] = useState<1 | 2 | 3>(1);
  const [devices, setDevices] = useState<1 | 2>(1);
  const appliedQueryRef = useRef(false);

  useEffect(() => {
    const id = setTimeout(() => {
      setNowMs(Date.now());
      setPaymentReference(generatePaymentReference());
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
        void nextUser.reload().then(async () => {
          if (auth.currentUser?.emailVerified) {
            await auth.currentUser.getIdToken(true);
          }
          setUser(auth.currentUser);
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
          if (queryDevices === "1" || queryDevices === "2") {
            setDevices(queryDevices === "2" ? 2 : 1);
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
      doc(db, "orders", user.uid),
      (snap) => {
        setOrder(snap.exists() ? (snap.data() as OrderDoc) : null);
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
    const unsubscribe = onSnapshot(
      doc(db, "clients", user.uid),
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
  const lockedDevices: 1 | 2 | null = hasActivePlan
    ? clientSub?.devices === 2
      ? 2
      : 1
    : null;

  const effectivePlanId = lockedPlanId ?? selectedPlanId;
  const effectiveDevices = lockedDevices ?? devices;
  const lockMessage =
    hasActivePlan && activeUntil !== null
      ? `You can change plan after ${new Intl.DateTimeFormat(undefined, {
          dateStyle: "medium",
        }).format(new Date(activeUntil))}`
      : null;

  const selectedPlan = plans.find((p) => p.id === effectivePlanId) ?? null;
  const hasOpenOrder =
    order !== null &&
    order.status !== "completed" &&
    order.status !== "rejected";

  return (
    <AppShell
      title="Plans"
      subtitle="1 month = 30 days · quota resets every 30 days"
      userEmail={user?.email}
      onLogout={handleLogout}
    >
      <div className="space-y-4">
        {user && !user.emailVerified && (
          <div
            role="status"
            className="rounded-2xl bg-amber-soft px-4 py-3 text-sm text-amber-text"
          >
            Please{" "}
            <Link href="/signup" className="font-medium underline">
              verify your email
            </Link>{" "}
            before placing an order.
          </div>
        )}

        {!orderLoading && order && (
          <OrderStatusCard order={order} hasOpenOrder={hasOpenOrder} />
        )}

        {plansLoading ? (
          <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="animate-pulse space-y-3">
              <div className="h-16 rounded-xl bg-surface-subtle" />
              <div className="h-16 rounded-xl bg-surface-subtle" />
              <div className="h-16 rounded-xl bg-surface-subtle" />
            </div>
          </section>
        ) : plansError ? (
          <section
            role="alert"
            className="rounded-2xl bg-danger-soft p-5 text-sm text-danger-text"
          >
            {plansError}
          </section>
        ) : plans.length === 0 ? (
          <section className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <h2 className="text-base font-semibold text-foreground">
              No plans available
            </h2>
            <p className="mt-1 text-sm text-muted">
              Plans have not been added yet. Please check back soon.
            </p>
          </section>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-6">
            <PlanSelector
              plans={plans}
              selectedPlanId={effectivePlanId}
              selectedIspPackage={selectedIspPackage}
              months={months}
              devices={effectiveDevices}
              lockedPlanId={lockedPlanId}
              lockedDevices={lockedDevices}
              lockMessage={lockMessage}
              onSelectPlan={setSelectedPlanId}
              onSelectIspPackage={setSelectedIspPackage}
              onSelectMonths={setMonths}
              onSelectDevices={setDevices}
            />

            {user && (
              <PaymentAndUpload
                user={user}
                selectedPlan={selectedPlan}
                selectedIspPackage={selectedIspPackage}
                paymentReference={paymentReference}
                months={months}
                devices={effectiveDevices}
                order={order}
                hasOpenOrder={hasOpenOrder}
              />
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
