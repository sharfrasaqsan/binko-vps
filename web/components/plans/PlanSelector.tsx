"use client";

import {
  DURATIONS,
  computeOrderTotal,
  formatPlanCopy,
  type PlanDoc,
} from "@/components/plans/types";

interface PlanSelectorProps {
  plans: PlanDoc[];
  selectedPlanId: string | null;
  months: 1 | 2 | 3;
  devices: 1 | 2;
  lockedPlanId?: string | null;
  lockedDevices?: 1 | 2 | null;
  lockMessage?: string | null;
  onSelectPlan: (id: string) => void;
  onSelectMonths: (months: 1 | 2 | 3) => void;
  onSelectDevices: (devices: 1 | 2) => void;
}

export function PlanSelector({
  plans,
  selectedPlanId,
  months,
  devices,
  lockedPlanId = null,
  lockedDevices = null,
  lockMessage = null,
  onSelectPlan,
  onSelectMonths,
  onSelectDevices,
}: PlanSelectorProps) {
  return (
    <div className="space-y-4">
      {/* Step 1: Choose data plan */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-white">
            1
          </span>
          <h2 className="text-sm font-semibold text-foreground">
            Choose data plan
          </h2>
        </div>

        <div className="mt-4 space-y-2">
          {plans.map((plan) => {
            const price = computeOrderTotal(plan, months, devices);
            const isSelected = plan.id === selectedPlanId;
            const isDisabled = lockedPlanId !== null && plan.id !== lockedPlanId;
            const copy = formatPlanCopy(plan.gb, months);

            return (
              <button
                key={plan.id}
                type="button"
                disabled={isDisabled}
                onClick={() => onSelectPlan(plan.id)}
                className={`flex w-full items-center justify-between rounded-xl border p-3.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  isSelected
                    ? "border-brand bg-brand-soft/20 ring-1 ring-brand"
                    : "border-border bg-surface-subtle hover:bg-surface"
                }`}
              >
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {copy.headline}
                  </p>
                  {copy.subline && (
                    <p className="mt-0.5 text-xs text-muted">{copy.subline}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold tabular-nums text-foreground">
                    {typeof price === "number" ? `Rs ${price}` : "—"}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {lockMessage && (
          <p
            role="status"
            className="mt-3 rounded-xl bg-amber-soft px-3.5 py-2.5 text-xs font-medium text-amber-text"
          >
            {lockMessage}
          </p>
        )}
      </section>

      {/* Step 2: Duration */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-white">
            2
          </span>
          <h2 className="text-sm font-semibold text-foreground">
            Choose duration
          </h2>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {DURATIONS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onSelectMonths(d)}
              className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                months === d
                  ? "border-brand bg-brand text-white"
                  : "border-border bg-surface-subtle text-foreground hover:bg-surface"
              }`}
            >
              {d} {d === 1 ? "month" : "months"}
            </button>
          ))}
        </div>
      </section>

      {/* Step 3: Connections */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-white">
            3
          </span>
          <h2 className="text-sm font-semibold text-foreground">
            Choose connections
          </h2>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={lockedDevices !== null && lockedDevices !== 1}
            onClick={() => onSelectDevices(1)}
            className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
              devices === 1
                ? "border-brand bg-brand text-white"
                : "border-border bg-surface-subtle text-foreground hover:bg-surface"
            }`}
          >
            1 connection (IP)
          </button>
          <button
            type="button"
            disabled={lockedDevices !== null && lockedDevices !== 2}
            onClick={() => onSelectDevices(2)}
            className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
              devices === 2
                ? "border-brand bg-brand text-white"
                : "border-border bg-surface-subtle text-foreground hover:bg-surface"
            }`}
          >
            2 connections
          </button>
        </div>
      </section>
    </div>
  );
}
