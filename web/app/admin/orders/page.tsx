"use client";

import { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  updateDoc,
  where,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { CashOrderForm } from "@/components/admin/CashOrderForm";
import { OrderHistoryList } from "@/components/admin/OrderHistoryList";
import { PendingOrderCard } from "@/components/admin/PendingOrderCard";
import type { AdminClientDoc, AdminOrderDoc } from "@/components/admin/types";
import { ListSkeleton } from "@/components/LoadingSkeleton";
import { computeOrderTotal, type PlanDoc } from "@/components/plans/types";

const DEFAULT_HISTORY_PAGE_SIZE = 10;

function AdminOrdersContent({
  getIdToken,
}: {
  getIdToken: () => Promise<string>;
}) {
  const [orders, setOrders] = useState<AdminOrderDoc[]>([]);
  const [history, setHistory] = useState<AdminOrderDoc[]>([]);
  const [usersMap, setUsersMap] = useState<
    Record<string, { name?: string; phone?: string; isPersonal?: boolean }>
  >({});
  const [clientsByUid, setClientsByUid] = useState<
    Record<string, AdminClientDoc>
  >({});
  const [clientsById, setClientsById] = useState<
    Record<string, AdminClientDoc>
  >({});
  const [plansMap, setPlansMap] = useState<Record<string, PlanDoc>>({});
  const [inboundsMap, setInboundsMap] = useState<Record<number, string>>({});
  const [historyPage, setHistoryPage] = useState(0);
  const [historyPageSize, setHistoryPageSize] = useState(
    DEFAULT_HISTORY_PAGE_SIZE
  );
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
    let cancelled = false;
    const ready = new Set<string>();
    const markReady = (key: string) => {
      if (cancelled) return;
      ready.add(key);
      if (ready.size >= 5) {
        setLoadingData(false);
      }
    };

    const unsubOrders = onSnapshot(
      query(
        collection(db, "orders"),
        where("status", "in", ["pending", "approved", "processing", "failed"]),
        limit(200)
      ),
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
        markReady("orders");
      },
      () => {
        setError("Failed to load orders.");
        markReady("orders");
      }
    );

    getDocs(query(collection(db, "users"), limit(500)))
      .then((snap) => {
        if (cancelled) return;
        const map: Record<
          string,
          { name?: string; phone?: string; isPersonal?: boolean }
        > = {};
        for (const d of snap.docs) {
          map[d.id] = d.data() as {
            name?: string;
            phone?: string;
            isPersonal?: boolean;
          };
        }
        setUsersMap(map);
        markReady("users");
      })
      .catch(() => markReady("users"));

    getDocs(query(collection(db, "clients"), limit(500)))
      .then((snap) => {
        if (cancelled) return;
        const byUid: Record<string, AdminClientDoc> = {};
        const byId: Record<string, AdminClientDoc> = {};
        for (const d of snap.docs) {
          const c = { id: d.id, ...(d.data() as Omit<AdminClientDoc, "id">) };
          byId[d.id] = c;
          const ownerUid = c.uid || c.id;
          if (!byUid[ownerUid]) byUid[ownerUid] = c;
        }
        setClientsByUid(byUid);
        setClientsById(byId);
        markReady("clients");
      })
      .catch(() => markReady("clients"));

    getDocs(collection(db, "plans"))
      .then((snap) => {
        if (cancelled) return;
        const map: Record<string, PlanDoc> = {};
        for (const d of snap.docs) {
          const data = d.data();
          map[d.id] = {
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
        }
        setPlansMap(map);
        markReady("plans");
      })
      .catch(() => markReady("plans"));

    getDocs(collection(db, "inbounds"))
      .then((snap) => {
        if (cancelled) return;
        const map: Record<number, string> = {};
        for (const d of snap.docs) {
          const data = d.data() as {
            id?: number;
            displayName?: string;
            xuiRemark?: string;
            name?: string;
          };
          const numId = typeof data.id === "number" ? data.id : Number(d.id);
          const label =
            data.displayName?.trim() ||
            data.name?.trim() ||
            data.xuiRemark?.trim();
          if (Number.isFinite(numId) && label) {
            map[numId] = label;
          }
        }
        setInboundsMap(map);
        markReady("inbounds");
      })
      .catch(() => markReady("inbounds"));

    return () => {
      cancelled = true;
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
          limit(historyPageSize + 1)
        )
      : query(
          collection(db, "orderHistory"),
          orderBy("completedAt", "desc"),
          limit(historyPageSize + 1)
        );

    const unsubHistory = onSnapshot(
      historyQuery,
      (snap) => {
        setHasNextHistory(snap.docs.length > historyPageSize);
        const pageDocs = snap.docs.slice(0, historyPageSize);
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
  }, [historyPage, historyCursors, historyPageSize]);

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
      const data = (await res.json()) as {
        url?: string;
        format?: string;
        resourceType?: "image" | "raw";
        error?: string;
      };
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Could not get slip URL.");
      }
      const opened = window.open(data.url, "_blank", "noopener,noreferrer");
      if (!opened) {
        const link = document.createElement("a");
        link.href = data.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        if (data.format === "pdf" || data.resourceType === "raw") {
          const ext = data.format || "pdf";
          link.download = `slip-${order.id.slice(0, 8)}.${ext}`;
        }
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open slip.");
    } finally {
      setSlipLoadingUid(null);
    }
  }

  async function handleDecision(
    uid: string,
    status: "approved" | "rejected",
    rejectionReason?: string
  ) {
    setError(null);
    setBusyUid(uid);
    try {
      const db = getFirebaseDb();
      const updatePayload: Record<string, unknown> = { status };
      if (status === "rejected") {
        updatePayload.rejectedAt = serverTimestamp();
        if (rejectionReason && rejectionReason.trim()) {
          updatePayload.rejectionReason = rejectionReason.trim().slice(0, 300);
        }
      }
      await updateDoc(doc(db, "orders", uid), updatePayload);
      setConfirming(null);
    } catch {
      setError(`Could not mark order as ${status}.`);
    } finally {
      setBusyUid(null);
    }
  }

  const enrichOrder = useMemo(() => {
    return (order: AdminOrderDoc): AdminOrderDoc => {
      const ownerUid = order.uid || order.id;
      const u = usersMap[ownerUid];
      const c = clientsByUid[ownerUid];
      const targetClient = order.targetClientId
        ? clientsById[order.targetClientId]
        : undefined;
      const resolvedClient = order.clientId
        ? (clientsById[order.clientId] ?? targetClient)
        : targetClient;
      const plan = order.planId ? (plansMap[order.planId] ?? null) : null;
      const months =
        order.months === 1 || order.months === 2 || order.months === 3
          ? order.months
          : 1;
      const devices: 1 | 2 | 3 =
        order.devices === 3 ? 3 : order.devices === 2 ? 2 : 1;

      const resolvedName =
        order.customerName?.trim() ||
        u?.name?.trim() ||
        c?.name?.trim() ||
        c?.xuiName?.trim() ||
        undefined;
      const resolvedEmail =
        order.customerEmail?.trim() ||
        c?.email?.trim() ||
        undefined;
      const resolvedPhone = order.customerPhone?.trim() || u?.phone?.trim();
      const resolvedInboundId =
        typeof order.inboundId === "number"
          ? order.inboundId
          : targetClient?.inboundId;
      const resolvedInboundName =
        order.inboundName?.trim() ||
        (typeof resolvedInboundId === "number"
          ? inboundsMap[resolvedInboundId]
          : undefined);
      const resolvedTargetXuiName =
        order.targetXuiName?.trim() ||
        targetClient?.xuiName?.trim() ||
        c?.xuiName?.trim();
      const isPersonalOrder =
        order.isPersonal === true || u?.isPersonal === true;
      const resolvedAmount = isPersonalOrder
        ? 0
        : typeof order.amount === "number"
        ? order.amount
        : computeOrderTotal(plan, months, devices);

      return {
        ...order,
        ...(isPersonalOrder ? { isPersonal: true } : {}),
        ...(typeof resolvedClient?.expiry === "number" &&
        resolvedClient.expiry > 0
          ? { clientExpiry: resolvedClient.expiry }
          : {}),
        ...(resolvedName ? { customerName: resolvedName } : {}),
        ...(resolvedEmail ? { customerEmail: resolvedEmail } : {}),
        ...(resolvedPhone ? { customerPhone: resolvedPhone } : {}),
        ...(resolvedInboundName ? { inboundName: resolvedInboundName } : {}),
        ...(resolvedTargetXuiName
          ? { targetXuiName: resolvedTargetXuiName }
          : {}),
        ...(plan ? { planGb: plan.gb } : {}),
        ...(typeof resolvedAmount === "number" ? { amount: resolvedAmount } : {}),
      };
    };
  }, [usersMap, clientsByUid, clientsById, plansMap, inboundsMap]);

  const pendingOrders = useMemo(
    () => orders.filter((o) => o.status === "pending").map(enrichOrder),
    [orders, enrichOrder]
  );
  const recentOrders = useMemo(
    () =>
      orders
        .filter(
          (o) =>
            o.status === "approved" ||
            o.status === "processing" ||
            o.status === "failed"
        )
        .map(enrichOrder),
    [orders, enrichOrder]
  );
  const enrichedHistory = useMemo(
    () => history.map(enrichOrder),
    [history, enrichOrder]
  );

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

      <div className="space-y-8">
        <section
          className={`space-y-3 ${
            mobileTab === "pending" ? "block" : "hidden lg:block"
          }`}
        >
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Pending orders ({pendingOrders.length})
          </h2>

          {loadingData ? (
            <ListSkeleton count={3} />
          ) : pendingOrders.length === 0 ? (
            <div className="rounded-2xl border border-border bg-surface px-4 py-6 text-center text-sm text-muted">
              No pending orders.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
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
                  onConfirmDecision={(action, reason) =>
                    handleDecision(order.id, action, reason)
                  }
                />
              ))}
            </div>
          )}
        </section>

        <div
          className={`${mobileTab === "history" ? "block" : "hidden lg:block"}`}
        >
          {loadingData ? (
            <ListSkeleton count={3} />
          ) : (
            <OrderHistoryList
              recentOrders={recentOrders}
              history={enrichedHistory}
              page={historyPage}
              pageSize={historyPageSize}
              hasNext={hasNextHistory}
              onPageSizeChange={(size) => {
                setHistoryPageSize(size);
                setHistoryPage(0);
                setHistoryCursors([]);
              }}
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
          )}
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
