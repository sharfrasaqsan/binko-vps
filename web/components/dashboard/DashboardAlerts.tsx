import Link from "next/link";
import { formatGb } from "./types";

interface DashboardAlertsProps {
  isStale: boolean;
  isLowData: boolean;
  usedPct: number;
  remaining: number | null;
  isExpiringSoon: boolean;
  daysUntilExpiry: number | null;
  isOverLimit: boolean;
  isExpired: boolean;
  renewHref: string;
}

export function DashboardAlerts({
  isStale,
  isLowData,
  usedPct,
  remaining,
  isExpiringSoon,
  daysUntilExpiry,
  isOverLimit,
  isExpired,
  renewHref,
}: DashboardAlertsProps) {
  const hasAny = isStale || isLowData || isExpiringSoon || isOverLimit || isExpired;
  if (!hasAny) return null;

  return (
    <div className="divide-y divide-border border-y border-border">
      {isStale && (
        <div
          role="status"
          className="flex items-center gap-3 bg-amber-soft/60 px-4 py-3 text-sm text-amber-text"
        >
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full bg-amber"
          />
          <span>Usage data is more than 30 minutes old and may be out of date.</span>
        </div>
      )}

      {isLowData && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 bg-amber-soft/60 px-4 py-3 text-sm text-amber-text"
        >
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full bg-amber"
            />
            <span>
              Low data: {usedPct}% used ({formatGb(remaining ?? 0)} left).
              Renewing early adds time, not extra data, until the next reset.
            </span>
          </div>
          <Link
            href={renewHref}
            className="shrink-0 text-xs font-semibold underline underline-offset-4 hover:opacity-80"
          >
            Renew
          </Link>
        </div>
      )}

      {isExpiringSoon && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 bg-amber-soft/60 px-4 py-3 text-sm text-amber-text"
        >
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full bg-amber"
            />
            <span>
              Expiring soon:{" "}
              {daysUntilExpiry === 1
                ? "1 day left"
                : `${daysUntilExpiry} days left`}
              .
            </span>
          </div>
          <Link
            href={renewHref}
            className="shrink-0 text-xs font-semibold underline underline-offset-4 hover:opacity-80"
          >
            Renew
          </Link>
        </div>
      )}

      {(isOverLimit || isExpired) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 bg-danger-soft/70 px-4 py-3 text-sm text-danger-text"
        >
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full bg-danger"
            />
            <span>
              {isExpired
                ? "Your plan has expired. Renew to restore access."
                : "You have reached your data limit."}
            </span>
          </div>
          <Link
            href={renewHref}
            className="shrink-0 text-xs font-semibold underline underline-offset-4 hover:opacity-80"
          >
            Renew now
          </Link>
        </div>
      )}
    </div>
  );
}
