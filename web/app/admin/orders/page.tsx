"use client";

import { useEffect, useState } from "react";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  updateDoc,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { CashOrderForm } from "@/components/admin/CashOrderForm";
import { OrderHistoryList } from "@/components/admin/OrderHistoryList";
import { PendingOrderCard } from "@/components/admin/PendingOrderCard";
import type { AdminOrderDoc } from "@/components/admin/types";
import { ListSkeleton } from "@/components/LoadingSkeleton";

const HISTORY_PAGE_SIZE = 10;

function AdminOrdersContent({
  getIdToken,
}: {
  getIdToken: () => Promise<string>;
}) {
  const [orders, setOrders] = useState<AdminOrderDoc[]>([]);
  const [history, setHistory] = useState<AdminOrderDoc[]>([]);
  const [historyPage, setHistoryPage] = useState(0);
  const [historyCursors, setHistoryCursors] = useState<QueryDocumentSnapshot[]>(
    []
  );
  const [lastHistoryDoc, setLastHistoryDoc] =
    useState<QueryDocumentSnapshot | null>(null);
  const [hasNextHistory, setHasNextHistory] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cashSuccess, setCashSuccess] = useState<string | null>(null);
  const [showCashForm, setShowCashForm] = useState(false);
  const [mobileTab, setMobileTab] = useState<"pending" | "history">("pending");

  const [confirming, setConfirming] = useState<{
    uid: string;
    action: "approved" | "rejected";
  } | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [slipLoadingUid, setSlipLoadingUid] = useState<string | null>(null);

  useEffect(() => {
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

    return () => {
      unsubOrders();
    };
  }, []);

  useEffect(() => {
    const db = getFirebaseDb();
    const cursor = historyPage > 0 ? historyCursors[historyPage - 1] : null;

    const historyQuery = cursor
      ? query(
          collection(db, "orderHistory"),
          orderBy("completedAt", "desc"),
          startAfter(cursor),
          limit(HISTORY_PAGE_SIZE + 1)
        )
      : query(
          collection(db, "orderHistory"),
          orderBy("completedAt", "desc"),
          limit(HISTORY_PAGE_SIZE + 1)
        );

    const unsubHistory = onSnapshot(
      historyQuery,
      (snap) => {
        setHasNextHistory(snap.docs.length > HISTORY_PAGE_SIZE);
        const pageDocs = snap.docs.slice(0, HISTORY_PAGE_SIZE);
        setLastHistoryDoc(pageDocs[pageDocs.length - 1] ?? null);
        setHistory(
          pageDocs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminOrderDoc, "id">),
          }))
        );
      },
      () => {
        setError("Failed to load order history.");
      }
    );

    return () => {
      unsubHistory();
    };
  }, [historyPage, historyCursors]);

  async function handleViewSlip(order: AdminOrderDoc) {
    if (!order.slipPublicId) return;
    setError(null);
    setSlipLoadingUid(order.id);
    try {
      const idToken = await getIdToken();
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

  const pendingOrders = orders.filter((o) => o.status === "pending");
  const recentOrders = orders.filter((o) => o.status !== "pending");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          Review bank transfer slips or record in-person cash payments.
        </p>
        <button
          type="button"
          onClick={() => {
            setShowCashForm((v) => !v);
            setCashSuccess(null);
          }}
          className="rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle motion-reduce:transition-none"
        >
          {showCashForm ? "Close cash form" : "+ Record cash order"}
        </button>
      </div>

      {cashSuccess && (
        <div
          role="status"
          className="border-l-2 border-teal bg-teal-soft/60 px-4 py-3 text-xs text-teal-text"
        >
          {cashSuccess}
        </div>
      )}

      {showCashForm && (
        <CashOrderForm
          onClose={() => setShowCashForm(false)}
          onSuccess={(msg) => setCashSuccess(msg)}
        />
      )}

      {error && (
        <div
          role="alert"
          className="border-l-2 border-danger bg-danger-soft/60 px-4 py-3 text-xs text-danger-text"
        >
          {error}
        </div>
      )}

      {/* Mobile Tab Switcher */}
      <div className="flex gap-6 border-b border-border lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab("pending")}
          className={`-mb-px border-b-2 pb-2.5 text-xs font-semibold transition-colors motion-reduce:transition-none ${
            mobileTab === "pending"
              ? "border-foreground text-foreground"
              : "border-transparent text-muted hover:text-foreground"
          }`}
        >
          Pending ({pendingOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("history")}
          className={`-mb-px border-b-2 pb-2.5 text-xs font-semibold transition-colors motion-reduce:transition-none ${
            mobileTab === "history"
              ? "border-foreground text-foreground"
              : "border-transparent text-muted hover:text-foreground"
          }`}
        >
          History ({recentOrders.length + history.length})
        </button>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section
          className={`space-y-4 lg:col-span-7 ${
            mobileTab === "pending" ? "block" : "hidden lg:block"
          }`}
        >
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Pending orders ({pendingOrders.length})
          </h2>

          {loadingData ? (
            <ListSkeleton count={3} />
          ) : pendingOrders.length === 0 ? (
            <p className="border-t border-border pt-4 text-sm text-muted">
              No pending orders.
            </p>
          ) : (
            <div className="divide-y divide-border border-y border-border">
              {pendingOrders.map((order) => (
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
              ))}
            </div>
          )}
        </section>

        <div
          className={`lg:col-span-5 ${
            mobileTab === "history" ? "block" : "hidden lg:block"
          }`}
        >
          <OrderHistoryList
            recentOrders={recentOrders}
            history={history}
            page={historyPage}
            hasNext={hasNextHistory}
            onPrevPage={() => setHistoryPage((p) => Math.max(0, p - 1))}
            onNextPage={() => {
              if (!hasNextHistory || !lastHistoryDoc) return;
              setHistoryCursors((prev) => {
                const next = prev.slice(0, historyPage);
                next[historyPage] = lastHistoryDoc;
                return next;
              });
              setHistoryPage((p) => p + 1);
            }}
          />
        </div>
      </div>
    </div>
  );
}

export default function AdminOrdersPage() {
  return (
    <AdminGuard
      title="Orders"
      subtitle="Approve payment slips and browse order history"
    >
      {({ getIdToken }) => <AdminOrdersContent getIdToken={getIdToken} />}
    </AdminGuard>
  );
}
