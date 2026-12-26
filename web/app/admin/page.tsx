"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  updateDoc,
  type Timestamp,
} from "firebase/firestore";
import {
  getFirebaseAuth,
  getFirebaseDb,
  hasFirebaseConfig,
} from "@/lib/firebase";

interface AdminOrderDoc {
  id: string;
  uid?: string;
  customerName?: string;
  customerEmail?: string;
  planId?: string;
  months?: number;
  devices?: number;
  amount?: number;
  slipPublicId?: string;
  status?: string;
  error?: string;
  createdAt?: Timestamp | null;
  completedAt?: Timestamp | null;
}

function formatDate(ts: Timestamp | null | undefined): string {
  if (!ts || typeof ts.toMillis !== "function") return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(ts.toMillis()));
}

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
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AdminOrderDoc, "id">) }))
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
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AdminOrderDoc, "id">) }))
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

  async function handleLogout() {
    const auth = getFirebaseAuth();
    await signOut(auth);
    router.replace("/login");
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
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 dark:bg-zinc-950">
        <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-6 text-sm text-amber-900 shadow-sm dark:border-amber-900/50 dark:bg-zinc-900 dark:text-amber-200">
          Firebase client configuration is missing.
        </div>
      </main>
    );
  }

  if (authLoading || (!user && !authLoading)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 dark:bg-zinc-950">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900 dark:border-zinc-700 dark:border-t-zinc-100" />
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 dark:bg-zinc-950">
        <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
            Access denied
          </h1>
          <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
            This page requires the Firebase Auth admin claim.
          </p>
          <Link
            href="/"
            className="mt-4 inline-block rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Back to dashboard
          </Link>
        </div>
      </main>
    );
  }

  const pendingOrders = orders.filter((o) => o.status === "pending");
  const otherOrders = orders.filter((o) => o.status !== "pending");

  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-6 dark:bg-zinc-950">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              Admin — Orders
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Review pending orders and view history
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Log out
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            Pending orders ({pendingOrders.length})
          </h2>

          {loadingData ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-6 text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
              Loading orders...
            </div>
          ) : pendingOrders.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-6 text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              No pending orders.
            </div>
          ) : (
            pendingOrders.map((order) => {
              const isConfirming = confirming?.uid === order.id;
              const isBusy = busyUid === order.id;
              const connections = order.devices === 2 ? 2 : 1;

              return (
                <div
                  key={order.id}
                  className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-zinc-900 dark:text-zinc-50">
                        {order.customerName || "Unknown customer"}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {order.customerEmail || order.id}
                      </p>
                    </div>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                      pending
                    </span>
                  </div>

                  <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-zinc-100 pt-3 text-xs sm:grid-cols-4 dark:border-zinc-800">
                    <div>
                      <dt className="text-zinc-500 dark:text-zinc-400">Plan</dt>
                      <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                        {order.planId ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-500 dark:text-zinc-400">
                        Duration
                      </dt>
                      <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                        {order.months ?? "—"}{" "}
                        {order.months === 1 ? "month" : "months"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-500 dark:text-zinc-400">
                        Connections
                      </dt>
                      <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                        {connections}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-500 dark:text-zinc-400">
                        Amount
                      </dt>
                      <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                        {typeof order.amount === "number"
                          ? `Rs ${order.amount}`
                          : "—"}
                      </dd>
                    </div>
                  </dl>

                  <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                    Submitted: {formatDate(order.createdAt)}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {order.slipPublicId && (
                      <button
                        type="button"
                        disabled={slipLoadingUid === order.id}
                        onClick={() => handleViewSlip(order)}
                        className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        {slipLoadingUid === order.id
                          ? "Opening slip..."
                          : "View slip"}
                      </button>
                    )}

                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleDecision(order.id, confirming.action)
                          }
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60 ${
                            confirming.action === "approved"
                              ? "bg-emerald-600 hover:bg-emerald-700"
                              : "bg-red-600 hover:bg-red-700"
                          }`}
                        >
                          {isBusy
                            ? "Saving..."
                            : confirming.action === "approved"
                            ? "Confirm Approve"
                            : "Confirm Reject"}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirming(null)}
                          className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirming({ uid: order.id, action: "approved" })
                          }
                          className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirming({ uid: order.id, action: "rejected" })
                          }
                          className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:text-red-300 dark:hover:bg-red-950/40"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </section>

        {otherOrders.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
              Recent orders ({otherOrders.length})
            </h2>
            {otherOrders.map((order) => (
              <div
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200 bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div>
                  <p className="font-medium text-zinc-900 dark:text-zinc-100">
                    {order.customerName || order.customerEmail || order.id}
                  </p>
                  <p className="text-zinc-500 dark:text-zinc-400">
                    {order.planId} · {order.months}m ·{" "}
                    {order.devices === 2 ? 2 : 1} conn
                    {typeof order.amount === "number"
                      ? ` · Rs ${order.amount}`
                      : ""}
                  </p>
                </div>
                <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {order.status}
                </span>
              </div>
            ))}
          </section>
        )}

        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            Order history ({history.length})
          </h2>
          {history.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              No completed orders in history yet.
            </div>
          ) : (
            history.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200 bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div>
                  <p className="font-medium text-zinc-900 dark:text-zinc-100">
                    {item.customerName || item.customerEmail || item.uid || item.id}
                  </p>
                  <p className="text-zinc-500 dark:text-zinc-400">
                    {item.planId} · {item.months}m ·{" "}
                    {item.devices === 2 ? 2 : 1} conn
                    {typeof item.amount === "number"
                      ? ` · Rs ${item.amount}`
                      : ""}{" "}
                    · {formatDate(item.completedAt ?? item.createdAt)}
                  </p>
                </div>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  {item.status ?? "completed"}
                </span>
              </div>
            ))
          )}
        </section>
      </div>
    </main>
  );
}
