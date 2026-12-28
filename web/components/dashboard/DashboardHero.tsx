import Link from "next/link";
import { DataGauge } from "../DataGauge";
import { formatGb } from "./types";

interface DashboardHeroProps {
  isUnlimited: boolean;
  isLowData: boolean;
  isOverLimit: boolean;
  isExpired: boolean;
  percentLeft: number;
  remaining: number | null;
  used: number;
  limit: number;
  expiryLabel: string;
  daysUntilExpiry: number | null;
  hasTimedExpiry: boolean;
  timeLeftPct: number;
  nextResetLabel: string | null;
  updatedLabel: string;
  renewHref: string;
  gaugeTone: "healthy" | "low" | "danger";
}

export function DashboardHero({
  isUnlimited,
  isLowData,
  isOverLimit,
  isExpired,
  percentLeft,
  remaining,
  used,
  limit,
  expiryLabel,
  daysUntilExpiry,
  hasTimedExpiry,
  timeLeftPct,
  nextResetLabel,
  updatedLabel,
  renewHref,
  gaugeTone,
}: DashboardHeroProps) {
  const heroFigure = isUnlimited ? "Unlimited" : formatGb(remaining ?? 0);
  const gaugePrimary = isUnlimited ? "Unlimited" : formatGb(remaining ?? 0);
  const gaugeSecondary = isUnlimited ? "this period" : `${percentLeft}% left`;

  const statusBadge = isExpired
    ? { label: "Expired", cls: "bg-danger-soft text-danger-text" }
    : isOverLimit
      ? { label: "Over limit", cls: "bg-danger-soft text-danger-text" }
      : isLowData
        ? { label: "Low data", cls: "bg-amber-soft text-amber-text" }
        : isUnlimited
          ? { label: "Unlimited", cls: "bg-teal-soft text-teal-text" }
          : { label: `${percentLeft}% left`, cls: "bg-teal-soft text-teal-text" };

  return (
    <section className="animate-fade-up rounded-2xl border border-border bg-surface p-5 shadow-sm transition-shadow duration-300 sm:p-7 motion-reduce:animate-none motion-reduce:transition-none">
      <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
          <div className="shrink-0">
            <DataGauge
              percentLeft={percentLeft}
              primaryLabel={gaugePrimary}
              secondaryLabel={gaugeSecondary}
              tone={gaugeTone}
            />
          </div>

          <div className="min-w-0 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <span className="text-xs font-medium uppercase tracking-wider text-muted">
                Data left now
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadge.cls}`}
              >
                {statusBadge.label}
              </span>
            </div>

            <p className="mt-1.5 text-3xl font-bold tracking-tight text-foreground tabular-nums sm:text-4xl">
              {heroFigure}
            </p>

            <p className="mt-2 text-sm text-muted">
              Plan ends{" "}
              <span className="font-medium text-foreground">{expiryLabel}</span>
              {daysUntilExpiry !== null && !isExpired && (
                <span className="ml-1.5 text-xs text-muted">
                  (
                  {daysUntilExpiry === 1
                    ? "1 day left"
                    : `${daysUntilExpiry} days left`}
                  )
                </span>
              )}
            </p>
            {nextResetLabel && (
              <p className="mt-0.5 text-xs text-muted">
                Next data reset:{" "}
                <span className="font-medium text-foreground">
                  {nextResetLabel}
                </span>
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-center md:justify-end">
          <Link
            href={renewHref}
            className="inline-flex w-full items-center justify-center rounded-xl bg-brand px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover sm:w-auto motion-reduce:transition-none"
          >
            {isExpired ? "Renew now" : "Renew"}
          </Link>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 border-t border-border pt-5 sm:grid-cols-3 sm:gap-6">
        <div className="min-w-0">
          <p className="text-xs text-muted">Used this period</p>
          <p className="mt-0.5 text-base font-semibold text-foreground tabular-nums">
            {formatGb(used)}
          </p>
        </div>

        <div className="min-w-0">
          <p className="text-xs text-muted">30-day allowance</p>
          <p className="mt-0.5 text-base font-semibold text-teal-text tabular-nums">
            {isUnlimited ? "Unlimited" : formatGb(limit)}
          </p>
        </div>

        <div className="min-w-0">
          <p className="text-xs text-muted">Last synced</p>
          <p className="mt-0.5 truncate text-sm font-medium text-foreground">
            {updatedLabel}
          </p>
        </div>
      </div>

      {hasTimedExpiry && (
        <div className="mt-5 border-t border-border pt-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted">Time left on plan</span>
            <span className="font-medium text-foreground tabular-nums">
              {isExpired
                ? "Expired"
                : daysUntilExpiry === 1
                  ? "1 day left"
                  : `${daysUntilExpiry} days left`}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
            <div
              className={`h-full rounded-full transition-all duration-500 motion-reduce:transition-none ${
                isExpired
                  ? "bg-danger"
                  : daysUntilExpiry !== null && daysUntilExpiry <= 3
                    ? "bg-amber"
                    : "bg-teal"
              }`}
              style={{ width: `${timeLeftPct}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
