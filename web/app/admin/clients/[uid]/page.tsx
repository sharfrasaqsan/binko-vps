"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { DataGauge } from "@/components/DataGauge";
import { CardSkeleton, ListSkeleton } from "@/components/LoadingSkeleton";
import { PaginationControls } from "@/components/PaginationControls";
import {
  formatAdminDate,
  formatAdminMsDate,
  formatBytesGb,
  formatExpiryCountdown,
  type AdminClientDoc,
  type AdminOrderDoc,
  type TicketDoc,
} from "@/components/admin/types";
import {
  formatConnectionsLabel,
  formatPlanName,
  type PlanDoc,
} from "@/components/plans/types";

const BYTES_PER_GB = 1024 ** 3;

function toLocalDatetimeInput(ms: number | undefined): string {
  if (!ms || ms <= 0) return "";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function AdminClientProfileContent({ clientId }: { clientId: string }) {
  const [client, setClient] = useState<AdminClientDoc | null>(null);
  const [userProfile, setUserProfile] = useState<{
    name?: string;
    phone?: string;
  } | null>(null);
  const [currentOrder, setCurrentOrder] = useState<AdminOrderDoc | null>(null);
  const [history, setHistory] = useState<AdminOrderDoc[]>([]);
  const [tickets, setTickets] = useState<TicketDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const [phoneInput, setPhoneInput] = useState("");
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneSaved, setPhoneSaved] = useState(false);
  const [plans, setPlans] = useState<PlanDoc[]>([]);
  const [editPlanId, setEditPlanId] = useState("p150");
  const [editLimitGb, setEditLimitGb] = useState("150");
  const [editDevices, setEditDevices] = useState<1 | 2 | 3>(2);
  const [editExpiryInput, setEditExpiryInput] = useState("");
  const [editManualOverride, setEditManualOverride] = useState(false);
  const [editSyncStatus, setEditSyncStatus] = useState<{
    status?: string;
    error?: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editSaved, setEditSaved] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revokeStatus, setRevokeStatus] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(0);
  const [ticketsPage, setTicketsPage] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const db = getFirebaseDb();

    const unsubClient = onSnapshot(
      doc(db, "clients", clientId),
      (snap) => {
        setError(null);
        setNowMs(Date.now());
        if (snap.exists()) {
          const data = snap.data() as Omit<AdminClientDoc, "id">;
          setClient({ id: snap.id, ...data });
          setPhoneInput(data.phone ?? "");
          setEditPlanId(data.planId || "p150");
          setEditLimitGb(
            typeof data.limit === "number"
              ? String(Math.round(data.limit / BYTES_PER_GB))
              : "0"
          );
          setEditDevices(data.devices === 3 ? 3 : data.devices === 2 ? 2 : 1);
          setEditExpiryInput(toLocalDatetimeInput(data.expiry));
          setEditManualOverride(Boolean(data.manualOverride));
        } else {
          setClient(null);
        }
        setLoading(false);
      },
      () => {
        setError("Could not load client profile.");
        setLoading(false);
      }
    );

    let cancelled = false;
    getDocs(collection(db, "plans"))
      .then((snap) => {
        if (cancelled) return;
        const list: PlanDoc[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              gb: typeof data.gb === "number" ? data.gb : 0,
              prices: {},
              extraDevicePrice: 0,
            };
          })
          .sort((a, b) => {
            const aVal = a.gb === 0 ? Number.POSITIVE_INFINITY : a.gb;
            const bVal = b.gb === 0 ? Number.POSITIVE_INFINITY : b.gb;
            return aVal - bVal;
          });
        setPlans(list);
      })
      .catch(() => {});

    const unsubEdit = onSnapshot(doc(db, "clientEdits", clientId), (snap) => {
      setEditSyncStatus(
        snap.exists()
          ? (snap.data() as { status?: string; error?: string })
          : null
      );
    });

    const unsubDel = onSnapshot(doc(db, "clientDeletions", clientId), (snap) => {
      if (snap.exists()) {
        const d = snap.data() as { status?: string };
        setRevokeStatus(d.status ?? null);
      } else {
        setRevokeStatus(null);
      }
    });

    return () => {
      cancelled = true;
      unsubClient();
      unsubEdit();
      unsubDel();
    };
  }, [clientId]);

  const ownerUid = client ? client.uid || client.id : null;

  useEffect(() => {
    if (!ownerUid) return;
    const db = getFirebaseDb();

    const unsubUser = onSnapshot(doc(db, "users", ownerUid), (snap) => {
      setUserProfile(
        snap.exists() ? (snap.data() as { name?: string; phone?: string }) : null
      );
    });

    const unsubOrders = onSnapshot(
      query(collection(db, "orders"), where("uid", "==", ownerUid), limit(20)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminOrderDoc, "id">),
          }))
          .sort(
            (a, b) =>
              (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
          );
        const forThisClient = list.find(
          (o) => o.targetClientId === clientId || o.id === clientId
        );
        setCurrentOrder(forThisClient ?? list[0] ?? null);
      },
      () => {}
    );

    const unsubHistory = onSnapshot(
      query(
        collection(db, "orderHistory"),
        where("uid", "==", ownerUid),
        limit(100)
      ),
      (snap) => {
        setHistory(
          snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AdminOrderDoc, "id">),
            }))
            .sort(
              (a, b) =>
                (b.completedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0) -
                (a.completedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0)
            )
        );
      },
      () => {
        setError("Could not load payment history.");
      }
    );

    const unsubTickets = onSnapshot(
      query(collection(db, "tickets"), where("uid", "==", ownerUid), limit(100)),
      (snap) => {
        setTickets(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<TicketDoc, "id">) }))
            .sort(
              (a, b) =>
                (b.lastMessageAt?.toMillis?.() ?? 0) -
                (a.lastMessageAt?.toMillis?.() ?? 0)
            )
        );
      },
      () => {
        setError("Could not load support tickets.");
      }
    );

    return () => {
      unsubUser();
      unsubOrders();
      unsubHistory();
      unsubTickets();
    };
  }, [ownerUid, clientId]);

  async function handleSavePhone(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPhoneSaved(false);
    setSavingPhone(true);
    try {
      const db = getFirebaseDb();
      await updateDoc(doc(db, "clients", clientId), {
        phone: phoneInput.trim().slice(0, 32),
      });
      setPhoneSaved(true);
    } catch {
      setError("Could not save WhatsApp number.");
    } finally {
      setSavingPhone(false);
    }
  }

  async function handleRevokeClient() {
    if (!client) return;
    setError(null);
    setRevoking(true);
    try {
      const db = getFirebaseDb();
      await setDoc(doc(db, "clientDeletions", client.id), {
        clientId: client.id,
        uid: client.uid || client.id,
        xuiName: client.xuiName || "",
        requestedBy: "admin",
        status: "pending",
        createdAt: serverTimestamp(),
      });
      setConfirmRevoke(false);
    } catch {
      setError("Could not queue client deletion. Check Firestore rules.");
    } finally {
      setRevoking(false);
    }
  }

  async function handleSaveClientEdit(e: React.FormEvent) {
    e.preventDefault();
    const gbNum = Number(editLimitGb);
    if (!Number.isFinite(gbNum) || gbNum < 0) {
      setError("Data limit must be 0 (Unlimited) or higher.");
      return;
    }
    const expiryMs = editExpiryInput
      ? new Date(editExpiryInput).getTime()
      : 0;
    if (editExpiryInput && (!Number.isFinite(expiryMs) || expiryMs < 0)) {
      setError("Invalid expiry date.");
      return;
    }

    const limitBytes = Math.round(gbNum * BYTES_PER_GB);
    const expiryRounded = Math.round(expiryMs);

    setError(null);
    setEditSaved(false);
    setSavingEdit(true);
    try {
      const db = getFirebaseDb();
      await updateDoc(doc(db, "clients", clientId), {
        planId: editPlanId,
        devices: editDevices,
        limit: limitBytes,
        expiry: expiryRounded,
        paidUntil: expiryRounded,
        manualOverride: editManualOverride,
        pendingPanelSync: true,
      });
      await setDoc(doc(db, "clientEdits", clientId), {
        clientId,
        planId: editPlanId,
        devices: editDevices,
        limit: limitBytes,
        expiry: expiryRounded,
        manualOverride: editManualOverride,
        status: "pending",
        updatedAt: serverTimestamp(),
      });
      setEditSaved(true);
    } catch {
      setError("Could not save client changes. Check Firestore rules.");
    } finally {
      setSavingEdit(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <CardSkeleton lines={4} />
          </div>
          <div className="lg:col-span-7">
            <CardSkeleton lines={5} />
          </div>
        </div>
        <ListSkeleton count={2} columns={2} />
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger-text"
      >
        {error}
      </div>
    );
  }

  if (!client) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-muted">
        Client record not found for ID <code className="text-foreground">{clientId}</code>.
      </div>
    );
  }

  const upload = client.upload ?? 0;
  const download = client.download ?? 0;
  const used = upload + download;
  const limitBytes = client.limit ?? 0;
  const isUnlimited = limitBytes <= 0;
  const remainingBytes = Math.max(0, limitBytes - used);
  const percentLeft = isUnlimited
    ? 100
    : Math.max(0, Math.min(100, Math.round((remainingBytes / limitBytes) * 100)));
  const isExpired = Boolean(
    nowMs > 0 && client.expiry && client.expiry > 0 && client.expiry <= nowMs
  );
  const tone: "healthy" | "low" | "danger" = isExpired
    ? "danger"
    : !isUnlimited && used / limitBytes >= 0.8
    ? "low"
    : "healthy";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-3 text-xs font-medium">
            <Link
              href="/admin/clients"
              className="text-brand-text hover:underline"
            >
              ← Back to accounts
            </Link>
            <span className="text-border">·</span>
            <Link
              href={`/admin/accounts/${encodeURIComponent(
                client.uid || client.id
              )}`}
              className="text-muted hover:text-foreground hover:underline"
            >
              Account profile →
            </Link>
          </div>
          <h2 className="mt-1 text-xl font-bold text-foreground">
            {userProfile?.name || client.name || client.xuiName || client.id}
          </h2>
          <p className="text-xs text-muted">
            {[
              client.xuiName ? `3X-UI: ${client.xuiName}` : null,
              userProfile?.phone || client.phone
                ? `Phone: ${userProfile?.phone || client.phone}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ") || "VPN connection"}
          </p>
        </div>

        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${
            isExpired
              ? "bg-danger-soft text-danger-text"
              : "bg-teal-soft text-teal-text"
          }`}
        >
          {isExpired ? "Expired" : "Active"}
        </span>
      </div>

      {/* Usage & Plan Details */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Column: Usage, Contact & Danger Zone */}
        <div className="space-y-6 lg:col-span-5">
          <section className="flex flex-col items-center justify-center rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <DataGauge
              percentLeft={percentLeft}
              primaryLabel={
                isUnlimited ? formatBytesGb(used) : formatBytesGb(remainingBytes)
              }
              secondaryLabel={
                isUnlimited
                  ? "Used (Unlimited)"
                  : `left of ${formatBytesGb(limitBytes)}`
              }
              tone={tone}
            />
            <div className="mt-4 grid w-full grid-cols-2 gap-3 border-t border-border pt-4 text-center text-xs">
              <div>
                <p className="text-muted">Upload</p>
                <p className="mt-0.5 font-semibold tabular-nums text-foreground">
                  {formatBytesGb(upload)}
                </p>
              </div>
              <div>
                <p className="text-muted">Download</p>
                <p className="mt-0.5 font-semibold tabular-nums text-foreground">
                  {formatBytesGb(download)}
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Customer contact
            </h3>
            <form
              onSubmit={handleSavePhone}
              className="mt-3 flex flex-wrap items-end gap-2"
            >
              <div className="min-w-[180px] flex-1">
                <label className="block text-[11px] font-medium text-muted">
                  WhatsApp / Phone number
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value);
                    setPhoneSaved(false);
                  }}
                  placeholder="e.g. +94771234567"
                  className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-1.5 text-xs text-foreground focus:border-brand focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingPhone}
                className="rounded-xl bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
              >
                {savingPhone ? "Saving..." : "Save number"}
              </button>
            </form>
            {phoneSaved && (
              <p className="mt-2 text-xs font-medium text-teal-text">Saved</p>
            )}

            {currentOrder && (
              <div className="mt-4 rounded-xl border border-border bg-surface-subtle/60 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    Latest order ({currentOrder.status})
                  </span>
                  <Link
                    href="/admin/orders"
                    className="font-medium text-brand-text hover:underline"
                  >
                    Open orders →
                  </Link>
                </div>
                <p className="mt-1 text-muted">
                  {formatPlanName(
                    currentOrder.planId,
                    plans.find((p) => p.id === currentOrder.planId)?.gb
                  )}{" "}
                  · {currentOrder.months ?? "—"}{" "}
                  {currentOrder.months === 1 ? "month" : "months"} ·{" "}
                  {typeof currentOrder.amount === "number"
                    ? `Rs ${currentOrder.amount}`
                    : "—"}
                </p>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-danger/30 bg-danger-soft/15 p-5 text-xs shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground">
                  Revoke &amp; delete connection
                </p>
                <p className="mt-0.5 text-muted">
                  Deletes this client from 3X-UI and removes it from Firestore.
                </p>
                {revokeStatus && (
                  <p className="mt-1 font-medium text-amber-text">
                    Deletion status: {revokeStatus}
                  </p>
                )}
              </div>
              {revokeStatus === "pending" || revokeStatus === "completed" ? (
                <span className="shrink-0 self-start rounded-full border border-border bg-surface px-3 py-1.5 text-[11px] font-medium text-muted sm:self-center">
                  {revokeStatus === "pending"
                    ? "Deletion queued..."
                    : "Deleted from server"}
                </span>
              ) : confirmRevoke ? (
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={revoking}
                    onClick={handleRevokeClient}
                    className="rounded-xl bg-danger px-3.5 py-1.5 font-semibold text-white hover:opacity-90 disabled:opacity-60"
                  >
                    {revoking ? "Deleting..." : "Confirm Delete"}
                  </button>
                  <button
                    type="button"
                    disabled={revoking}
                    onClick={() => setConfirmRevoke(false)}
                    className="rounded-xl border border-border bg-surface px-3 py-1.5 font-medium text-foreground"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmRevoke(true)}
                  className="shrink-0 self-start rounded-xl border border-danger/40 bg-surface px-3.5 py-1.5 font-semibold text-danger-text hover:bg-danger-soft/40 sm:self-center"
                >
                  {revokeStatus === "failed"
                    ? "Retry delete"
                    : "Delete from server"}
                </button>
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Subscription Overview & Edit Form */}
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Subscription &amp; connection
            </h3>
            <dl className="mt-4 grid grid-cols-2 gap-4 text-xs sm:grid-cols-3">
              <div>
                <dt className="text-muted">Plan</dt>
                <dd className="mt-1 font-semibold text-foreground">
                  {client.limit === 0
                    ? "Unlimited"
                    : formatPlanName(
                        client.planId,
                        plans.find((p) => p.id === client.planId)?.gb
                      )}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Connections</dt>
                <dd className="mt-1 font-semibold text-foreground">
                  {formatConnectionsLabel(client.devices)}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Plan ends</dt>
                <dd className="mt-1 font-semibold tabular-nums text-foreground">
                  {client.expiry ? (
                    <>
                      {formatAdminMsDate(client.expiry)}
                      {(() => {
                        const cd = formatExpiryCountdown(client.expiry, nowMs);
                        return cd ? (
                          <span className="ml-1.5 text-xs font-medium text-muted">
                            ({cd})
                          </span>
                        ) : null;
                      })()}
                    </>
                  ) : (
                    "No expiry"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Period started</dt>
                <dd className="mt-1 font-semibold text-foreground">
                  {formatAdminMsDate(client.periodStart)}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Connection link</dt>
                <dd className="mt-1 font-semibold text-foreground">
                  {client.v2rayUrl ? "Provisioned" : "Not set"}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Last synced</dt>
                <dd className="mt-1 font-semibold text-foreground">
                  {formatAdminDate(client.updatedAt)}
                </dd>
              </div>
              <div className="col-span-2 border-t border-border pt-4 sm:col-span-3">
                <dt className="text-muted">
                  {(() => {
                    const usedCount =
                      typeof client.connectedIpCount === "number"
                        ? client.connectedIpCount
                        : Array.isArray(client.connectedIps)
                        ? client.connectedIps.length
                        : 0;
                    if (client.devices === 0) {
                      return `Connected IPs (${usedCount} / Unlimited)`;
                    }
                    const maxDevices =
                      typeof client.devices === "number" && client.devices > 0
                        ? client.devices
                        : 1;
                    const remaining = Math.max(0, maxDevices - usedCount);
                    return `Connected IPs (${usedCount} / ${maxDevices} · ${remaining} remaining)`;
                  })()}
                </dt>
                <dd className="mt-2">
                  {Array.isArray(client.connectedIps) &&
                  client.connectedIps.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {client.connectedIps.map((entry) => (
                        <span
                          key={entry}
                          className="rounded-lg border border-border bg-surface-subtle px-2.5 py-1 font-mono text-[11px] text-foreground"
                        >
                          {entry}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-muted">
                      No active IPs recorded yet
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <form onSubmit={handleSaveClientEdit} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Edit subscription &amp; sync to 3X-UI
                </h3>
                {editSyncStatus?.status && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                      editSyncStatus.status === "applied"
                        ? "bg-teal-soft text-teal-text"
                        : editSyncStatus.status === "failed"
                        ? "bg-danger-soft text-danger-text"
                        : "bg-amber-soft text-amber-text"
                    }`}
                  >
                    3X-UI sync: {editSyncStatus.status}
                  </span>
                )}
              </div>

              {editSyncStatus?.status === "failed" && editSyncStatus.error && (
                <p className="text-xs text-danger-text">
                  {editSyncStatus.error}
                </p>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium text-muted">
                    Plan
                  </label>
                  <select
                    value={editPlanId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setEditPlanId(nextId);
                      const matched = plans.find((p) => p.id === nextId);
                      if (matched) setEditLimitGb(String(matched.gb));
                      setEditSaved(false);
                    }}
                    className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {formatPlanName(p.id, p.gb)}
                      </option>
                    ))}
                    {!plans.some((p) => p.id === editPlanId) && (
                      <option value={editPlanId}>
                        {formatPlanName(editPlanId)}
                      </option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-muted">
                    Data (GB, 0=Unlim)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={editLimitGb}
                    onChange={(e) => {
                      setEditLimitGb(e.target.value);
                      setEditSaved(false);
                    }}
                    className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs tabular-nums text-foreground focus:border-brand focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-muted">
                    Connections
                  </label>
                  <select
                    value={editDevices}
                    onChange={(e) => {
                      setEditDevices(Number(e.target.value) as 1 | 2 | 3);
                      setEditSaved(false);
                    }}
                    className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                  >
                    {(client.devices === 1 || editDevices === 1) && (
                      <option value={1}>1 connection</option>
                    )}
                    <option value={2}>2 connections (Default)</option>
                    <option value={3}>3 connections (+1)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-muted">
                    Expiry (blank = No expiry)
                  </label>
                  <input
                    type="datetime-local"
                    value={editExpiryInput}
                    onChange={(e) => {
                      setEditExpiryInput(e.target.value);
                      setEditSaved(false);
                    }}
                    className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
                  <input
                    type="checkbox"
                    checked={editManualOverride}
                    onChange={(e) => {
                      setEditManualOverride(e.target.checked);
                      setEditSaved(false);
                    }}
                    className="h-4 w-4 rounded border-border accent-brand"
                  />
                  Skip 30-day auto-reset (keep manual quota/expiry)
                </label>

                <div className="flex items-center gap-3">
                  {editSaved && (
                    <span className="text-xs font-medium text-teal-text">
                      Queued for 3X-UI sync
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60 motion-reduce:transition-none"
                  >
                    {savingEdit ? "Saving..." : "Save & sync to 3X-UI"}
                  </button>
                </div>
              </div>
            </form>
          </section>
        </div>
      </div>

      {/* History & Tickets */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Payment history ({history.length})
          </h3>
          {history.length === 0 ? (
            <p className="mt-3 text-xs text-muted">No completed orders yet.</p>
          ) : (
            <>
              <ul className="mt-3 space-y-2">
                {history
                  .slice(historyPage * 5, (historyPage + 1) * 5)
                  .map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3 rounded-xl bg-surface-subtle/60 px-3 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-foreground">
                          {formatPlanName(
                            item.planId,
                            plans.find((p) => p.id === item.planId)?.gb
                          )}
                        </p>
                        <p className="text-muted">
                          {item.months ?? "—"}{" "}
                          {item.months === 1 ? "month" : "months"} ·{" "}
                          {formatConnectionsLabel(item.devices)}
                        </p>
                        <p className="text-[11px] text-muted">
                          {formatAdminDate(item.completedAt ?? item.createdAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        {typeof item.amount === "number" && (
                          <p className="font-semibold tabular-nums text-foreground">
                            Rs {item.amount}
                          </p>
                        )}
                        <span className="mt-0.5 inline-block rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium capitalize text-muted">
                          {item.status ?? "completed"}
                        </span>
                      </div>
                    </li>
                  ))}
              </ul>
              <div className="mt-3">
                <PaginationControls
                  page={historyPage}
                  totalPages={Math.max(1, Math.ceil(history.length / 5))}
                  onPageChange={setHistoryPage}
                />
              </div>
            </>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Support tickets ({tickets.length})
          </h3>
          {tickets.length === 0 ? (
            <p className="mt-3 text-xs text-muted">
              No support tickets from this client.
            </p>
          ) : (
            <>
              <ul className="mt-3 space-y-2">
                {tickets
                  .slice(ticketsPage * 5, (ticketsPage + 1) * 5)
                  .map((t) => (
                    <li
                      key={t.id}
                      className="flex items-start justify-between gap-3 rounded-xl bg-surface-subtle/60 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/admin/tickets?id=${encodeURIComponent(t.id)}`}
                          className="block truncate font-semibold text-foreground hover:text-brand-text"
                        >
                          {t.subject}
                        </Link>
                        <p className="text-muted">
                          {t.category} · {t.priority} priority
                        </p>
                        <p className="text-[11px] text-muted">
                          {formatAdminDate(t.lastMessageAt)}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium capitalize text-muted">
                        {t.status.replace("_", " ")}
                      </span>
                    </li>
                  ))}
              </ul>
              <div className="mt-3">
                <PaginationControls
                  page={ticketsPage}
                  totalPages={Math.max(1, Math.ceil(tickets.length / 5))}
                  onPageChange={setTicketsPage}
                />
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function AdminClientProfileWithParams() {
  const params = useParams<{ uid: string }>();
  const clientId = decodeURIComponent(params.uid);
  return <AdminClientProfileContent clientId={clientId} />;
}

export default function AdminClientDetailPage() {
  return (
    <AdminGuard
      title="Client profile"
      subtitle="Detailed usage, subscription, and history"
    >
      {() => (
        <Suspense
          fallback={
            <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-muted">
              Loading client profile...
            </div>
          }
        >
          <AdminClientProfileWithParams />
        </Suspense>
      )}
    </AdminGuard>
  );
}
