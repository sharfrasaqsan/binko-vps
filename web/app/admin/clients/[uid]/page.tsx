"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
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
  type AdminClientDoc,
  type AdminOrderDoc,
  type TicketDoc,
} from "@/components/admin/types";
import { formatPlanName } from "@/components/plans/types";

function AdminClientProfileContent({ uid }: { uid: string }) {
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
  const [historyPage, setHistoryPage] = useState(0);
  const [ticketsPage, setTicketsPage] = useState(0);

  useEffect(() => {
    const db = getFirebaseDb();

    const unsubClient = onSnapshot(
      doc(db, "clients", uid),
      (snap) => {
        setError(null);
        setNowMs(Date.now());
        if (snap.exists()) {
          const data = snap.data() as Omit<AdminClientDoc, "id">;
          setClient({ id: snap.id, ...data });
          setPhoneInput(data.phone ?? "");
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

    const unsubUser = onSnapshot(doc(db, "users", uid), (snap) => {
      setUserProfile(
        snap.exists() ? (snap.data() as { name?: string; phone?: string }) : null
      );
    });

    const unsubOrder = onSnapshot(doc(db, "orders", uid), (snap) => {
      setCurrentOrder(
        snap.exists()
          ? { id: snap.id, ...(snap.data() as Omit<AdminOrderDoc, "id">) }
          : null
      );
    });

    const unsubHistory = onSnapshot(
      query(collection(db, "orderHistory"), where("uid", "==", uid), limit(100)),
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
      query(collection(db, "tickets"), where("uid", "==", uid), limit(100)),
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
      unsubClient();
      unsubUser();
      unsubOrder();
      unsubHistory();
      unsubTickets();
    };
  }, [uid]);

  async function handleSavePhone(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPhoneSaved(false);
    setSavingPhone(true);
    try {
      const db = getFirebaseDb();
      await updateDoc(doc(db, "clients", uid), {
        phone: phoneInput.trim().slice(0, 32),
      });
      setPhoneSaved(true);
    } catch {
      setError("Could not save WhatsApp number.");
    } finally {
      setSavingPhone(false);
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
        Client record not found for UID <code className="text-foreground">{uid}</code>.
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
          <Link
            href="/admin/clients"
            className="text-xs font-medium text-brand-text hover:underline"
          >
            ← Back to clients
          </Link>
          <h2 className="mt-1 text-xl font-bold text-foreground">
            {userProfile?.name || client.name || client.xuiName || client.id}
          </h2>
          <p className="text-xs text-muted">
            UID: {client.id}
            {client.xuiName ? ` · 3X-UI: ${client.xuiName}` : ""}
            {(userProfile?.phone || client.phone)
              ? ` · Phone: ${userProfile?.phone || client.phone}`
              : ""}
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
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="flex flex-col items-center justify-center rounded-2xl border border-border bg-surface p-6 shadow-sm lg:col-span-5">
          <DataGauge
            percentLeft={percentLeft}
            primaryLabel={isUnlimited ? formatBytesGb(used) : formatBytesGb(remainingBytes)}
            secondaryLabel={
              isUnlimited ? "Used (Unlimited)" : `left of ${formatBytesGb(limitBytes)}`
            }
            tone={tone}
          />
          <div className="mt-4 grid w-full grid-cols-2 gap-3 border-t border-border pt-4 text-center text-xs">
            <div>
              <p className="text-muted">Upload</p>
              <p className="mt-0.5 font-semibold text-foreground">
                {formatBytesGb(upload)}
              </p>
            </div>
            <div>
              <p className="text-muted">Download</p>
              <p className="mt-0.5 font-semibold text-foreground">
                {formatBytesGb(download)}
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-7">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Subscription &amp; connection
          </h3>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-muted">Plan</dt>
              <dd className="mt-1 font-semibold text-foreground">
                {formatPlanName(client.planId)}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Connections</dt>
              <dd className="mt-1 font-semibold text-foreground">
                {client.devices === 2 ? "2 connections" : "1 connection"}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Plan ends</dt>
              <dd className="mt-1 font-semibold text-foreground">
                {client.expiry ? formatAdminMsDate(client.expiry) : "No expiry"}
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
            <div className="col-span-2 sm:col-span-3">
              <dt className="text-muted">
                Connected IPs (
                {typeof client.connectedIpCount === "number"
                  ? client.connectedIpCount
                  : Array.isArray(client.connectedIps)
                  ? client.connectedIps.length
                  : 0}{" "}
                / {client.devices === 2 ? 2 : 1} ·{" "}
                {Math.max(
                  0,
                  (client.devices === 2 ? 2 : 1) -
                    (typeof client.connectedIpCount === "number"
                      ? client.connectedIpCount
                      : Array.isArray(client.connectedIps)
                      ? client.connectedIps.length
                      : 0)
                )}{" "}
                remaining)
              </dt>
              <dd className="mt-1.5">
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
                  <span className="text-muted">No active IPs recorded yet</span>
                )}
              </dd>
            </div>
          </dl>

          <form
            onSubmit={handleSavePhone}
            className="mt-5 flex flex-wrap items-end gap-2 border-t border-border pt-4"
          >
            <div className="min-w-[200px] flex-1">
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
            {phoneSaved && (
              <span className="text-xs font-medium text-teal-text">Saved</span>
            )}
          </form>

          {currentOrder && (
            <div className="mt-5 rounded-xl border border-border bg-surface-subtle p-3.5 text-xs">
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
                {formatPlanName(currentOrder.planId)} ·{" "}
                {currentOrder.months ?? "—"} months ·{" "}
                {typeof currentOrder.amount === "number"
                  ? `Rs ${currentOrder.amount}`
                  : "—"}
              </p>
            </div>
          )}
        </section>
      </div>

      {/* History & Tickets */}
      <div className="grid grid-cols-1 gap-8 border-t border-border pt-8 lg:grid-cols-2">
        <section>
          <h3 className="border-b border-border pb-2 text-sm font-semibold text-foreground">
            Payment history ({history.length})
          </h3>
          {history.length === 0 ? (
            <p className="mt-3 text-xs text-muted">No completed orders yet.</p>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {history
                  .slice(historyPage * 5, (historyPage + 1) * 5)
                  .map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-medium text-foreground">
                          {formatPlanName(item.planId)}
                        </p>
                        <p className="text-muted">
                          {item.months ?? "—"}{" "}
                          {item.months === 1 ? "month" : "months"} ·{" "}
                          {item.devices === 2 ? "2 connections" : "1 connection"}
                        </p>
                        <p className="text-[11px] text-muted">
                          {formatAdminDate(item.completedAt ?? item.createdAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        {typeof item.amount === "number" && (
                          <p className="font-semibold text-foreground">
                            Rs {item.amount}
                          </p>
                        )}
                        <span className="mt-0.5 inline-block rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-muted">
                          {item.status ?? "completed"}
                        </span>
                      </div>
                    </li>
                  ))}
              </ul>
              <PaginationControls
                page={historyPage}
                totalPages={Math.max(1, Math.ceil(history.length / 5))}
                onPageChange={setHistoryPage}
              />
            </>
          )}
        </section>

        <section>
          <h3 className="border-b border-border pb-2 text-sm font-semibold text-foreground">
            Support tickets ({tickets.length})
          </h3>
          {tickets.length === 0 ? (
            <p className="mt-3 text-xs text-muted">
              No support tickets from this client.
            </p>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {tickets
                  .slice(ticketsPage * 5, (ticketsPage + 1) * 5)
                  .map((t) => (
                    <li
                      key={t.id}
                      className="flex items-start justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/admin/tickets?id=${encodeURIComponent(t.id)}`}
                          className="block truncate font-medium text-foreground hover:text-brand-text"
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
                      <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-medium capitalize text-muted">
                        {t.status.replace("_", " ")}
                      </span>
                    </li>
                  ))}
              </ul>
              <PaginationControls
                page={ticketsPage}
                totalPages={Math.max(1, Math.ceil(tickets.length / 5))}
                onPageChange={setTicketsPage}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function AdminClientProfileWithParams() {
  const params = useParams<{ uid: string }>();
  const uid = decodeURIComponent(params.uid);
  return <AdminClientProfileContent uid={uid} />;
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
