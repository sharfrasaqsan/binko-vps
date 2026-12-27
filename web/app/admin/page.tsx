"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { collection, doc, onSnapshot, updateDoc } from "firebase/firestore";
import {
  getFirebaseAuth,
  getFirebaseDb,
  hasFirebaseConfig,
} from "@/lib/firebase";
import { BinkoLogo } from "@/components/BinkoLogo";
import { OrderHistoryList } from "@/components/admin/OrderHistoryList";
import { PendingOrderCard } from "@/components/admin/PendingOrderCard";
import type { AdminOrderDoc } from "@/components/admin/types";

export default function AdminPage() {
  const router = useRouter();
  const configured = hasFirebaseConfig();

  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authLoading, setAuthLoading] = useState(configured);

  const [orders, setOrders] = useState<AdminOrderDoc[]>([]);
  const [history, setHistory] = useState<AdminOrderDoc[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<"pending" | "history">("pending");

  const [confirming, setConfirming] = useState<{
    uid: string;
    action: "approved" | "rejected";
  } | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [slipLoadingUid, setSlipLoadingUid] = useState<string | null>(null);

  useEffect(() => {
    if (!configured) return;
    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!nextUser) {
        setUser(null);
        setIsAdmin(false);
        setAuthLoading(false);
        router.replace("/login");
        return;
      }

      try {
        const tokenResult = await nextUser.getIdTokenResult(true);
        setUser(nextUser);
        setIsAdmin(tokenResult.claims.admin === true);
      } catch {
        setUser(nextUser);
        setIsAdmin(false);
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsubscribe();
  }, [configured, router]);

  useEffect(() => {
    if (!configured || !user || !isAdmin) return;
    const db = getFirebaseDb();

    const unsubOrders = onSnapshot(
      collection(db, "orders"),
      (snap) => {
        setError(null);
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminOrderDoc, "id">),
          }))
          .sort(
            (a, b) =>
              (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
          );
        setOrders(list);
        setLoadingData(false);
      },
      () => {
        setError("Failed to load orders.");
        setLoadingData(false);
      }
    );

    const unsubHistory = onSnapshot(
      collection(db, "orderHistory"),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminOrderDoc, "id">),
          }))
          .sort(
            (a, b) =>
              (b.completedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0) -
              (a.completedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0)
          );
        setHistory(list);
      },
      () => {
        setError("Failed to load order history.");
      }
    );

    return () => {
      unsubOrders();
      unsubHistory();
    };
  }, [configured, user, isAdmin]);

  async function handleLogout() {
    const auth = getFirebaseAuth();
    await signOut(auth);
    router.replace("/login");
  }

  async function handleViewSlip(order: AdminOrderDoc) {
    if (!user || !order.slipPublicId) return;
    setError(null);
    setSlipLoadingUid(order.id);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/admin/slips/url", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ slipPublicId: order.slipPublicId }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Could not get slip URL.");
      }
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open slip.");
    } finally {
      setSlipLoadingUid(null);
    }
  }

  async function handleDecision(uid: string, status: "approved" | "rejected") {
    setError(null);
    setBusyUid(uid);
    try {
      const db = getFirebaseDb();
      await updateDoc(doc(db, "orders", uid), { status });
      setConfirming(null);
    } catch {
      setError(`Could not mark order as ${status}.`);
    } finally {
      setBusyUid(null);
    }
  }

  if (!configured) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-sm text-amber-text shadow-sm">
          Firebase client configuration is missing.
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

  if (!isAdmin) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <BinkoLogo showWordmark size="sm" />
          <h1 className="mt-4 text-lg font-semibold text-foreground">
            Access denied
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            This page requires the Firebase Auth admin claim.
          </p>
          <Link
            href="/"
            className="mt-4 inline-block rounded-xl border border-border px-3.5 py-2 text-xs font-medium text-foreground hover:bg-surface-subtle"
          >
            Back to dashboard
          </Link>
        </div>
      </main>
    );
  }

  const pendingOrders = orders.filter((o) => o.status === "pending");
  const recentOrders = orders.filter((o) => o.status !== "pending");

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 lg:px-8">
          <div className="flex items-center gap-2.5">
            <BinkoLogo showWordmark size="sm" />
            <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand-text">
              Admin
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-xl border border-border bg-surface px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle"
          >
            Log out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5 lg:px-8 lg:py-8">
        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger-text"
          >
            {error}
          </div>
        )}

        {/* Mobile/Tablet Quick Switcher (< lg) */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-border bg-surface p-1.5 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileTab("pending")}
            className={`rounded-xl py-2 text-xs font-semibold transition-colors ${
              mobileTab === "pending"
                ? "bg-brand text-white"
                : "text-muted hover:text-foreground"
            }`}
          >
            Pending ({pendingOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("history")}
            className={`rounded-xl py-2 text-xs font-semibold transition-colors ${
              mobileTab === "history"
                ? "bg-brand text-white"
                : "text-muted hover:text-foreground"
            }`}
          >
            History ({history.length + recentOrders.length})
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Pending Queue */}
          <section
            className={`space-y-3 lg:col-span-7 ${
              mobileTab === "pending" ? "block" : "hidden lg:block"
            }`}
          >
            <h1 className="hidden text-xs font-semibold uppercase tracking-wider text-muted lg:block">
              Pending orders ({pendingOrders.length})
            </h1>

            {loadingData ? (
              <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-muted">
                Loading orders...
              </div>
            ) : pendingOrders.length === 0 ? (
              <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-muted">
                No pending orders.
              </div>
            ) : (
              pendingOrders.map((order) => (
                <PendingOrderCard
                  key={order.id}
                  order={order}
                  confirmAction={
                    confirming?.uid === order.id ? confirming.action : null
                  }
                  isBusy={busyUid === order.id}
                  isSlipLoading={slipLoadingUid === order.id}
                  onViewSlip={() => handleViewSlip(order)}
                  onStartConfirm={(action) =>
                    setConfirming({ uid: order.id, action })
                  }
                  onCancelConfirm={() => setConfirming(null)}
                  onConfirmDecision={(action) =>
                    handleDecision(order.id, action)
                  }
                />
              ))
            )}
          </section>

          {/* Recent & History */}
          <div
            className={`lg:col-span-5 ${
              mobileTab === "history" ? "block" : "hidden lg:block"
            }`}
          >
            <OrderHistoryList recentOrders={recentOrders} history={history} />
          </div>
        </div>
      </main>
    </div>
  );
}
