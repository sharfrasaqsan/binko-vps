"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import type { AdminClientDoc } from "@/components/admin/types";
import {
  DURATIONS,
  computeOrderTotal,
  formatPlanName,
  generatePaymentReference,
  type InboundDoc,
  type PlanDoc,
} from "@/components/plans/types";

interface UserOption {
  uid: string;
  label: string;
  sublabel: string;
}

interface CashOrderFormProps {
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function CashOrderForm({ onClose, onSuccess }: CashOrderFormProps) {
  const [usersMap, setUsersMap] = useState<
    Record<string, { name?: string; phone?: string; isPersonal?: boolean }>
  >({});
  const [clients, setClients] = useState<AdminClientDoc[]>([]);
  const [plans, setPlans] = useState<PlanDoc[]>([]);
  const [inbounds, setInbounds] = useState<InboundDoc[]>([]);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const [clientSearch, setClientSearch] = useState("");
  const [selectedUid, setSelectedUid] = useState("");
  const [targetClientId, setTargetClientId] = useState<string>("");
  const [selectedInboundId, setSelectedInboundId] = useState<number | null>(
    null
  );
  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [months, setMonths] = useState<1 | 2 | 3>(1);
  const [devices, setDevices] = useState<1 | 2 | 3>(2);
  const [isPersonalOverride, setIsPersonalOverride] = useState<boolean | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const db = getFirebaseDb();
    let cancelled = false;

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
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError("Could not load users.");
        setLoading(false);
      });

    getDocs(query(collection(db, "clients"), limit(500)))
      .then((snap) => {
        if (cancelled) return;
        setNowMs(Date.now());
        setClients(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminClientDoc, "id">),
          }))
        );
      })
      .catch(() => {});

    getDocs(collection(db, "plans"))
      .then((snap) => {
        if (cancelled) return;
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
        setSelectedPlanId((prev) =>
          prev && list.some((p) => p.id === prev) ? prev : (list[0]?.id ?? "")
        );
      })
      .catch(() => {});

    getDocs(collection(db, "inbounds"))
      .then((snap) => {
        if (cancelled) return;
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
            };
          })
          .filter((inb) => Number.isInteger(inb.id) && inb.id > 0 && inb.enable)
          .sort((a, b) => a.id - b.id);
        setInbounds(list);
        setSelectedInboundId((prev) =>
          prev && list.some((i) => i.id === prev) ? prev : (list[0]?.id ?? null)
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const userOptions = useMemo(() => {
    const map = new Map<string, UserOption>();
    for (const [uid, u] of Object.entries(usersMap)) {
      map.set(uid, {
        uid,
        label: u.name?.trim() || uid,
        sublabel: u.phone?.trim() || uid,
      });
    }
    for (const c of clients) {
      const uid = c.uid || c.id;
      if (!map.has(uid)) {
        map.set(uid, {
          uid,
          label: c.name || c.xuiName || uid,
          sublabel: c.email || c.phone || uid,
        });
      }
    }
    const q = clientSearch.trim().toLowerCase();
    const all = Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label)
    );
    if (!q) return all;
    return all.filter(
      (u) =>
        u.label.toLowerCase().includes(q) ||
        u.sublabel.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [usersMap, clients, clientSearch]);

  const userConnections = useMemo(
    () =>
      clients.filter((c) => (c.uid || c.id) === selectedUid.trim()),
    [clients, selectedUid]
  );

  const selectedClientRecord =
    userConnections.find((c) => c.id === targetClientId) ?? null;

  const isLockedRenewal = Boolean(
    selectedClientRecord &&
      selectedClientRecord.planId &&
      (!selectedClientRecord.expiry ||
        (nowMs !== null && selectedClientRecord.expiry > nowMs))
  );

  const effectivePlanId = isLockedRenewal
    ? (selectedClientRecord?.planId ?? selectedPlanId)
    : selectedPlanId;
  const effectiveDevices: 1 | 2 | 3 = isLockedRenewal
    ? selectedClientRecord?.devices === 3
      ? 3
      : selectedClientRecord?.devices === 2
      ? 2
      : 1
    : devices;
  const effectiveInboundId =
    selectedClientRecord &&
    typeof selectedClientRecord.inboundId === "number" &&
    selectedClientRecord.inboundId > 0
      ? selectedClientRecord.inboundId
      : selectedInboundId;

  const cleanSelectedUid = selectedUid.trim();
  const isPersonal =
    isPersonalOverride ??
    (Boolean(cleanSelectedUid) &&
      usersMap[cleanSelectedUid]?.isPersonal === true);

  const selectedPlan = plans.find((p) => p.id === effectivePlanId) ?? null;
  const total = computeOrderTotal(selectedPlan, months, effectiveDevices);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanUid = selectedUid.trim();
    if (!cleanUid || cleanUid.length > 128) {
      setError("Please select a client or enter a valid user UID.");
      return;
    }
    if (!selectedPlan) {
      setError("Please select a plan.");
      return;
    }

    const cashRef = `CASH-${generatePaymentReference().replace(/^PAY-/, "")}`;

    setSubmitting(true);
    try {
      const db = getFirebaseDb();
      await setDoc(doc(collection(db, "orders")), {
        uid: cleanUid,
        planId: selectedPlan.id,
        months,
        devices: effectiveDevices,
        paymentMethod: "cash",
        paymentReference: cashRef,
        status: "approved",
        createdAt: serverTimestamp(),
        ...(isPersonal ? { isPersonal: true } : {}),
        ...(targetClientId ? { targetClientId } : {}),
        ...(typeof effectiveInboundId === "number" && effectiveInboundId > 0
          ? { inboundId: effectiveInboundId }
          : {}),
      });
      onSuccess(
        `Cash order (${cashRef}) recorded and approved for ${
          usersMap[cleanUid]?.name || cleanUid
        }. Provisioning will run shortly.`
      );
      onClose();
    } catch {
      setError("Could not record cash order. Check Firestore rules and inputs.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-border bg-surface p-5 shadow-sm"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Record cash order (in person)
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Creates an approved order directly without a bank slip so it
            provisions automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-surface-subtle hover:text-foreground"
        >
          ✕
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 border-l-2 border-danger bg-danger-soft/60 px-3.5 py-2.5 text-xs text-danger-text"
        >
          {error}
        </div>
      )}

      {loading ? (
        <p className="mt-4 text-xs text-muted">Loading clients and plans...</p>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-muted">
                Find client (name, phone, or UID)
              </label>
              <input
                type="search"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Search registered users..."
                className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none"
              />
              <select
                value={selectedUid}
                onChange={(e) => {
                  setSelectedUid(e.target.value);
                  setTargetClientId("");
                  setIsPersonalOverride(null);
                }}
                required
                className="mt-2 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none"
              >
                <option value="">Select client...</option>
                {userOptions.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.label} ({u.sublabel})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-muted">
                Order type
              </label>
              <select
                value={targetClientId}
                onChange={(e) => setTargetClientId(e.target.value)}
                disabled={!selectedUid}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none disabled:opacity-50"
              >
                <option value="">New connection</option>
                {userConnections.map((c) => (
                  <option key={c.id} value={c.id}>
                    Renew: {c.xuiName || c.id} ({formatPlanName(c.planId)})
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-[11px] text-muted">
                Or paste UID directly if not listed:{" "}
                <input
                  type="text"
                  value={selectedUid}
                  onChange={(e) => {
                    setSelectedUid(e.target.value);
                    setTargetClientId("");
                    setIsPersonalOverride(null);
                  }}
                  placeholder="Firebase UID"
                  className="mt-1 w-full rounded-lg border border-border bg-surface-subtle px-2.5 py-1 font-mono text-[11px] text-foreground focus:border-foreground focus:outline-none"
                />
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            {inbounds.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-muted">
                  Server
                </label>
                <select
                  value={effectiveInboundId ?? ""}
                  disabled={Boolean(selectedClientRecord?.inboundId)}
                  onChange={(e) => setSelectedInboundId(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none disabled:opacity-50"
                >
                  {inbounds.map((inb) => (
                    <option key={inb.id} value={inb.id}>
                      {inb.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-muted">
                Plan
              </label>
              <select
                value={effectivePlanId}
                disabled={isLockedRenewal}
                onChange={(e) => setSelectedPlanId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none disabled:opacity-50"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {formatPlanName(p.id, p.gb)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-muted">
                Duration
              </label>
              <select
                value={months}
                onChange={(e) =>
                  setMonths(Number(e.target.value) as 1 | 2 | 3)
                }
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none"
              >
                {DURATIONS.map((d) => (
                  <option key={d} value={d}>
                    {d} {d === 1 ? "month" : "months"}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-muted">
                Connections
              </label>
              <select
                value={effectiveDevices}
                disabled={isLockedRenewal}
                onChange={(e) =>
                  setDevices(Number(e.target.value) as 1 | 2 | 3)
                }
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none disabled:opacity-50"
              >
                {isLockedRenewal && effectiveDevices === 1 && (
                  <option value={1}>1 connection</option>
                )}
                <option value={2}>2 connections (Default)</option>
                <option value={3}>3 connections (+1 extra)</option>
              </select>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-surface-subtle/50 px-3 py-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={isPersonal}
              onChange={(e) => setIsPersonalOverride(e.target.checked)}
              className="h-4 w-4 rounded border-border accent-brand"
            />
            <span>Personal / Free (Rs 0 — exclude from revenue)</span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-sm font-semibold text-foreground tabular-nums">
              Cash received:{" "}
              {isPersonal
                ? "Rs 0 (Personal)"
                : typeof total === "number"
                ? `Rs ${total}`
                : "—"}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-surface-subtle"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedUid || !selectedPlan}
                className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60 motion-reduce:transition-none"
              >
                {submitting ? "Recording..." : "Record & approve cash order"}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
