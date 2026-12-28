"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ListSkeleton } from "@/components/LoadingSkeleton";
import {
  formatPlanName,
  type InboundDoc,
  type PlanDoc,
} from "@/components/plans/types";

interface InboundDraft {
  displayName: string;
  enable: boolean;
}

interface PlanDraft {
  gb: string;
  p1: string;
  p2: string;
  p3: string;
  extra: string;
}

function AdminSettingsContent() {
  const [inbounds, setInbounds] = useState<InboundDoc[]>([]);
  const [inboundDrafts, setInboundDrafts] = useState<
    Record<string, InboundDraft>
  >({});
  const [plans, setPlans] = useState<PlanDoc[]>([]);
  const [planDrafts, setPlanDrafts] = useState<Record<string, PlanDraft>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  useEffect(() => {
    const db = getFirebaseDb();

    const unsubInbounds = onSnapshot(
      collection(db, "inbounds"),
      (snap) => {
        const list: InboundDoc[] = snap.docs
          .map((d) => {
            const data = d.data();
            const id = typeof data.id === "number" ? data.id : Number(d.id);
            return {
              id,
              name:
                typeof data.name === "string" && data.name.trim()
                  ? data.name.trim()
                  : `Server ${id}`,
              displayName:
                typeof data.displayName === "string" ? data.displayName : "",
              xuiRemark:
                typeof data.xuiRemark === "string" ? data.xuiRemark : "",
              enable: data.enable !== false,
              protocol:
                typeof data.protocol === "string" ? data.protocol : undefined,
              port: typeof data.port === "number" ? data.port : undefined,
            };
          })
          .filter((inb) => Number.isInteger(inb.id) && inb.id > 0)
          .sort((a, b) => a.id - b.id);

        setInbounds(list);
        setInboundDrafts((prev) => {
          const next = { ...prev };
          for (const inb of list) {
            const key = String(inb.id);
            if (!next[key]) {
              next[key] = {
                displayName: inb.displayName || inb.name,
                enable: inb.enable,
              };
            }
          }
          return next;
        });
        setLoading(false);
      },
      () => {
        setError("Could not load servers/inbounds.");
        setLoading(false);
      }
    );

    const unsubPlans = onSnapshot(
      collection(db, "plans"),
      (snap) => {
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
        setPlanDrafts((prev) => {
          const next = { ...prev };
          for (const p of list) {
            if (!next[p.id]) {
              next[p.id] = {
                gb: String(p.gb ?? 0),
                p1: String(p.prices["1"] ?? ""),
                p2: String(p.prices["2"] ?? ""),
                p3: String(p.prices["3"] ?? ""),
                extra: String(p.extraDevicePrice ?? 0),
              };
            }
          }
          return next;
        });
      },
      () => {
        setError("Could not load plans.");
      }
    );

    return () => {
      unsubInbounds();
      unsubPlans();
    };
  }, []);

  async function handleSaveInbound(e: FormEvent, inb: InboundDoc) {
    e.preventDefault();
    const key = String(inb.id);
    const draft = inboundDrafts[key];
    if (!draft) return;

    const cleanName = draft.displayName.trim();
    if (cleanName.length > 120) {
      setError("Server name must be 120 characters or fewer.");
      return;
    }

    setError(null);
    setSavedId(null);
    setSavingId(`inbound:${key}`);
    try {
      const db = getFirebaseDb();
      await updateDoc(doc(db, "inbounds", key), {
        displayName: cleanName,
        enable: draft.enable,
        updatedAt: serverTimestamp(),
      });
      setSavedId(`inbound:${key}`);
    } catch {
      setError("Could not save server settings. Check Firestore rules.");
    } finally {
      setSavingId(null);
    }
  }

  async function handleSavePlan(e: FormEvent, plan: PlanDoc) {
    e.preventDefault();
    const draft = planDrafts[plan.id];
    if (!draft) return;

    const gb = Number(draft.gb);
    const p1 = Number(draft.p1);
    const p2 = Number(draft.p2);
    const p3 = Number(draft.p3);
    const extra = Number(draft.extra);

    if (
      ![gb, p1, p2, p3, extra].every((n) => Number.isFinite(n) && n >= 0) ||
      !Number.isInteger(gb)
    ) {
      setError("GB (whole number, 0 = Unlimited) and prices must be 0 or higher.");
      return;
    }

    setError(null);
    setSavedId(null);
    setSavingId(`plan:${plan.id}`);
    try {
      const db = getFirebaseDb();
      await updateDoc(doc(db, "plans", plan.id), {
        gb,
        prices: {
          "1": Math.round(p1),
          "2": Math.round(p2),
          "3": Math.round(p3),
        },
        extraDevicePrice: Math.round(extra),
        updatedAt: serverTimestamp(),
      });
      setSavedId(`plan:${plan.id}`);
    } catch {
      setError("Could not save plan pricing. Check Firestore rules.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="max-w-4xl space-y-10">
      {error && (
        <div
          role="alert"
          className="border-l-2 border-danger bg-danger-soft/60 px-4 py-3 text-xs text-danger-text"
        >
          {error}
        </div>
      )}

      {/* Servers / Inbounds */}
      <section className="space-y-4">
        <div className="border-b border-border pb-2">
          <h2 className="text-sm font-semibold text-foreground">
            Servers (3X-UI Inbounds)
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Rename inbounds for customers on /plans or hide unused ones. Technical
            3X-UI routing stays untouched.
          </p>
        </div>

        {loading ? (
          <ListSkeleton count={2} />
        ) : inbounds.length === 0 ? (
          <p className="text-xs text-muted">
            No inbounds synced yet. Run{" "}
            <code className="font-mono">node /opt/binko-sync/index.mjs</code>{" "}
            on your VPS.
          </p>
        ) : (
          <div className="divide-y divide-border border-b border-border">
            {inbounds.map((inb) => {
              const key = String(inb.id);
              const draft = inboundDrafts[key] ?? {
                displayName: inb.displayName || inb.name,
                enable: inb.enable,
              };
              const isSaving = savingId === `inbound:${key}`;
              const isSaved = savedId === `inbound:${key}`;

              return (
                <form
                  key={key}
                  onSubmit={(e) => handleSaveInbound(e, inb)}
                  className="grid grid-cols-1 items-end gap-4 py-4 sm:grid-cols-12"
                >
                  <div className="sm:col-span-5">
                    <label className="block text-xs font-medium text-muted">
                      Inbound #{inb.id} ({inb.xuiRemark || inb.name}
                      {inb.port ? ` · :${inb.port}` : ""})
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={draft.displayName}
                      onChange={(e) => {
                        setSavedId(null);
                        setInboundDrafts((prev) => ({
                          ...prev,
                          [key]: { ...draft, displayName: e.target.value },
                        }));
                      }}
                      placeholder={inb.name}
                      className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-foreground focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-2 sm:col-span-4 sm:pb-2">
                    <input
                      id={`enable-${key}`}
                      type="checkbox"
                      checked={draft.enable}
                      onChange={(e) => {
                        setSavedId(null);
                        setInboundDrafts((prev) => ({
                          ...prev,
                          [key]: { ...draft, enable: e.target.checked },
                        }));
                      }}
                      className="h-4 w-4 rounded border-border accent-brand"
                    />
                    <label
                      htmlFor={`enable-${key}`}
                      className="text-xs font-medium text-foreground"
                    >
                      Show to customers
                    </label>
                  </div>

                  <div className="flex items-center justify-end gap-3 sm:col-span-3">
                    {isSaved && (
                      <span className="text-xs font-medium text-teal-text">
                        Saved
                      </span>
                    )}
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60 motion-reduce:transition-none"
                    >
                      {isSaving ? "Saving..." : "Save"}
                    </button>
                  </div>
                </form>
              );
            })}
          </div>
        )}
      </section>

      {/* Plans & Pricing */}
      <section className="space-y-4">
        <div className="border-b border-border pb-2">
          <h2 className="text-sm font-semibold text-foreground">
            Plans &amp; pricing (Rs)
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Changes apply immediately to /plans checkout and order provisioning.
          </p>
        </div>

        {plans.length === 0 ? (
          <p className="text-xs text-muted">No plans found in Firestore.</p>
        ) : (
          <div className="space-y-4">
            {plans.map((plan) => {
              const draft = planDrafts[plan.id] ?? {
                gb: String(plan.gb ?? 0),
                p1: String(plan.prices["1"] ?? ""),
                p2: String(plan.prices["2"] ?? ""),
                p3: String(plan.prices["3"] ?? ""),
                extra: String(plan.extraDevicePrice ?? 0),
              };
              const isSaving = savingId === `plan:${plan.id}`;
              const isSaved = savedId === `plan:${plan.id}`;

              return (
                <form
                  key={plan.id}
                  onSubmit={(e) => handleSavePlan(e, plan)}
                  className="space-y-3 rounded-2xl border border-border bg-surface p-5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-foreground">
                      {formatPlanName(plan.id, plan.gb)}{" "}
                      <span className="font-mono text-xs font-normal text-muted">
                        ({plan.id})
                      </span>
                    </h3>
                    <div className="flex items-center gap-3">
                      {isSaved && (
                        <span className="text-xs font-medium text-teal-text">
                          Saved
                        </span>
                      )}
                      <button
                        type="submit"
                        disabled={isSaving}
                        className="rounded-xl bg-brand px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60 motion-reduce:transition-none"
                      >
                        {isSaving ? "Saving..." : "Save prices"}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <div>
                      <label className="block text-[11px] font-medium text-muted">
                        Data (GB, 0=Unlim)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        required
                        value={draft.gb}
                        onChange={(e) => {
                          setSavedId(null);
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [plan.id]: { ...draft, gb: e.target.value },
                          }));
                        }}
                        className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs tabular-nums text-foreground focus:border-foreground focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-muted">
                        1 month (Rs)
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={draft.p1}
                        onChange={(e) => {
                          setSavedId(null);
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [plan.id]: { ...draft, p1: e.target.value },
                          }));
                        }}
                        className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs tabular-nums text-foreground focus:border-foreground focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-muted">
                        2 months (Rs)
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={draft.p2}
                        onChange={(e) => {
                          setSavedId(null);
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [plan.id]: { ...draft, p2: e.target.value },
                          }));
                        }}
                        className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs tabular-nums text-foreground focus:border-foreground focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-muted">
                        3 months (Rs)
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={draft.p3}
                        onChange={(e) => {
                          setSavedId(null);
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [plan.id]: { ...draft, p3: e.target.value },
                          }));
                        }}
                        className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs tabular-nums text-foreground focus:border-foreground focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-muted">
                        +1 conn / mo (Rs)
                      </label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={draft.extra}
                        onChange={(e) => {
                          setSavedId(null);
                          setPlanDrafts((prev) => ({
                            ...prev,
                            [plan.id]: { ...draft, extra: e.target.value },
                          }));
                        }}
                        className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs tabular-nums text-foreground focus:border-foreground focus:outline-none"
                      />
                    </div>
                  </div>
                </form>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default function AdminSettingsPage() {
  return (
    <AdminGuard
      title="Settings"
      subtitle="Manage server names and plan pricing"
    >
      {() => <AdminSettingsContent />}
    </AdminGuard>
  );
}
