"use client";

import {
  DURATIONS,
  computeOrderTotal,
  formatPlanCopy,
  type InboundDoc,
  type PlanDoc,
} from "@/components/plans/types";

interface PlanSelectorProps {
  inbounds?: InboundDoc[];
  selectedInboundId?: number | null;
  lockedInboundId?: number | null;
  onSelectInbound?: (id: number) => void;
  plans: PlanDoc[];
  selectedPlanId: string | null;
  months: 1 | 2 | 3;
  devices: 1 | 2 | 3;
  lockedPlanId?: string | null;
  lockedDevices?: 1 | 2 | 3 | null;
  lockMessage?: string | null;
  onSelectPlan: (id: string) => void;
  onSelectMonths: (months: 1 | 2 | 3) => void;
  onSelectDevices: (devices: 1 | 2 | 3) => void;
}

export function PlanSelector({
  inbounds = [],
  selectedInboundId = null,
  lockedInboundId = null,
  onSelectInbound,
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
  const hasInbounds = inbounds.length > 0;
  const stepOffset = hasInbounds ? 1 : 0;
  const fmtStep = (n: number) => String(n + stepOffset).padStart(2, "0");

  return (
    <div className="divide-y divide-border">
      {hasInbounds && (
        <section className="pb-6">
          <div className="flex items-baseline gap-2.5">
            <span className="text-xs font-semibold tabular-nums text-muted">
              01
            </span>
            <h2 className="text-sm font-semibold text-foreground">
              Choose server
            </h2>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {inbounds.map((inb) => {
              const isSelected = inb.id === selectedInboundId;
              const isDisabled =
                lockedInboundId !== null && inb.id !== lockedInboundId;
              return (
                <button
                  key={inb.id}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => onSelectInbound?.(inb.id)}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none ${
                    isSelected
                      ? "border-foreground bg-surface-subtle"
                      : "border-border bg-transparent hover:bg-surface-subtle/60"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {inb.name}
                    </p>
                    {inb.protocol && (
                      <p className="mt-0.5 text-[11px] uppercase text-muted">
                        {inb.protocol}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Choose data plan */}
      <section className={hasInbounds ? "py-6" : "pb-6"}>
        <div className="flex items-baseline gap-2.5">
          <span className="text-xs font-semibold tabular-nums text-muted">
            {fmtStep(1)}
          </span>
          <h2 className="text-sm font-semibold text-foreground">
            Choose data plan
          </h2>
        </div>

        <div className="mt-3 space-y-2">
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
                className={`flex w-full items-center justify-between gap-4 rounded-xl border px-4 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none ${
                  isSelected
                    ? "border-foreground bg-surface-subtle"
                    : "border-border bg-transparent hover:bg-surface-subtle/60"
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">
                    {copy.headline}
                  </p>
                  {copy.subline && (
                    <p className="mt-0.5 text-xs text-muted">{copy.subline}</p>
                  )}
                </div>
                <div className="shrink-0 text-right">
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
            className="mt-3 border-l-2 border-amber bg-amber-soft/60 px-3.5 py-2 text-xs font-medium text-amber-text"
          >
            {lockMessage}
          </p>
        )}
      </section>

      {/* Duration */}
      <section className="py-6">
        <div className="flex items-baseline gap-2.5">
          <span className="text-xs font-semibold tabular-nums text-muted">
            {fmtStep(2)}
          </span>
          <h2 className="text-sm font-semibold text-foreground">
            Choose duration
          </h2>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {DURATIONS.map((d) => {
            const active = months === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => onSelectMonths(d)}
                className={`rounded-xl border px-3 py-2 text-sm transition-colors motion-reduce:transition-none ${
                  active
                    ? "border-foreground bg-surface-subtle font-semibold text-foreground"
                    : "border-border bg-transparent font-medium text-muted hover:text-foreground"
                }`}
              >
                {d} {d === 1 ? "month" : "months"}
              </button>
            );
          })}
        </div>
      </section>

      {/* Connections */}
      <section className="pt-6">
        <div className="flex items-baseline gap-2.5">
          <span className="text-xs font-semibold tabular-nums text-muted">
            {fmtStep(3)}
          </span>
          <h2 className="text-sm font-semibold text-foreground">
            Choose connections
          </h2>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          {lockedDevices === 1 && (
            <button
              type="button"
              disabled
              className="col-span-2 rounded-xl border border-foreground bg-surface-subtle px-3 py-2 text-sm font-semibold text-foreground disabled:cursor-not-allowed"
            >
              1 connection (IP) — Current plan
            </button>
          )}
          <button
            type="button"
            disabled={lockedDevices !== null && lockedDevices !== 2}
            onClick={() => onSelectDevices(2)}
            className={`rounded-xl border px-3 py-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none ${
              devices === 2
                ? "border-foreground bg-surface-subtle font-semibold text-foreground"
                : "border-border bg-transparent font-medium text-muted hover:text-foreground"
            }`}
          >
            2 connections
            <span className="block text-[11px] font-normal text-muted">
              Default (included)
            </span>
          </button>
          <button
            type="button"
            disabled={lockedDevices !== null && lockedDevices !== 3}
            onClick={() => onSelectDevices(3)}
            className={`rounded-xl border px-3 py-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none ${
              devices === 3
                ? "border-foreground bg-surface-subtle font-semibold text-foreground"
                : "border-border bg-transparent font-medium text-muted hover:text-foreground"
            }`}
          >
            3 connections (+1)
            <span className="block text-[11px] font-normal text-muted">
              +Rs {plans.find((p) => p.id === selectedPlanId)?.extraDevicePrice ?? 100}/mo
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
