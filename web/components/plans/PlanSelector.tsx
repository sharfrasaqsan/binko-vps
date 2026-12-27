"use client";

import { useState } from "react";
import { ISP_GROUPS, type IspKey } from "@/components/plans/ispPackages";
import {
  DURATIONS,
  computeOrderTotal,
  formatPlanCopy,
  type PlanDoc,
} from "@/components/plans/types";

interface PlanSelectorProps {
  plans: PlanDoc[];
  selectedPlanId: string | null;
  selectedIspPackage: string;
  months: 1 | 2 | 3;
  devices: 1 | 2;
  lockedPlanId?: string | null;
  lockedDevices?: 1 | 2 | null;
  lockMessage?: string | null;
  onSelectPlan: (id: string) => void;
  onSelectIspPackage: (pkgId: string) => void;
  onSelectMonths: (months: 1 | 2 | 3) => void;
  onSelectDevices: (devices: 1 | 2) => void;
}

export function PlanSelector({
  plans,
  selectedPlanId,
  selectedIspPackage,
  months,
  devices,
  lockedPlanId = null,
  lockedDevices = null,
  lockMessage = null,
  onSelectPlan,
  onSelectIspPackage,
  onSelectMonths,
  onSelectDevices,
}: PlanSelectorProps) {
  const [activeIsp, setActiveIsp] = useState<IspKey>("slt");
  const currentGroup =
    ISP_GROUPS.find((g) => g.key === activeIsp) ?? ISP_GROUPS[0];

  return (
    <div className="space-y-4">
      {/* Step 1: Choose ISP Package & Data Plan */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-white">
            1
          </span>
          <h2 className="text-sm font-semibold text-foreground">
            Choose ISP package &amp; data plan
          </h2>
        </div>

        <p className="mt-1 text-xs text-muted">
          Select your ISP add-on package (SG Server · P2P/Torrent restricted).
        </p>

        {/* ISP Tabs */}
        <div
          role="tablist"
          aria-label="ISP selection"
          className="mt-3 flex flex-wrap gap-1.5"
        >
          {ISP_GROUPS.map((group) => {
            const active = group.key === activeIsp;
            return (
              <button
                key={group.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveIsp(group.key)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "bg-brand text-white"
                    : "border border-border bg-surface-subtle text-muted hover:text-foreground"
                }`}
              >
                {group.label}
              </button>
            );
          })}
        </div>

        {/* ISP Packages */}
        <div className="mt-3 space-y-2">
          {currentGroup.packages.map((pkg) => {
            const selected = selectedIspPackage === pkg.id;
            return (
              <button
                key={pkg.id}
                type="button"
                onClick={() => onSelectIspPackage(pkg.id)}
                className={`w-full rounded-xl border p-3 text-left text-xs transition-colors ${
                  selected
                    ? "border-brand bg-brand-soft/20 ring-1 ring-brand"
                    : "border-border bg-surface-subtle hover:bg-surface"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    {pkg.name}
                  </span>
                  {pkg.tag && (
                    <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-medium text-brand-text">
                      {pkg.tag}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-muted">
                  {pkg.notes.join(" · ")}
                </p>
              </button>
            );
          })}
        </div>

        {/* Data Quota Plan */}
        <div className="mt-4 space-y-2 border-t border-border pt-4">
          <p className="text-xs font-medium text-muted">Data quota</p>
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
                    ? "border-brand bg-surface ring-1 ring-brand"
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
