import {
  formatGb,
  formatShortDate,
  type TimelinePeriod,
} from "./types";

interface PeriodTimelineProps {
  periods: TimelinePeriod[];
  isUnlimited: boolean;
  upcomingCount: number;
  upcomingTotalBytes: number;
}

export function PeriodTimeline({
  periods,
  isUnlimited,
  upcomingCount,
  upcomingTotalBytes,
}: PeriodTimelineProps) {
  if (periods.length === 0) return null;

  return (
    <section
      aria-label="30-day periods timeline"
      className="animate-fade-up space-y-4 motion-reduce:animate-none"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            30-day periods
          </h2>
          {!isUnlimited && upcomingCount > 0 && (
            <p className="mt-0.5 text-xs text-muted">
              Unused data expires at each reset.
            </p>
          )}
        </div>

        {!isUnlimited && upcomingTotalBytes > 0 && (
          <p className="text-sm font-semibold text-teal-text tabular-nums">
            {formatGb(upcomingTotalBytes)} still to come
          </p>
        )}
      </div>

      {/* Mobile: vertical timeline (< md) */}
      <ol className="relative space-y-4 border-l border-border pl-5 md:hidden">
        {periods.map((period) => {
          const isCurrent = period.status === "current";
          const isUsed = period.status === "used";

          const dotClass = isCurrent
            ? "border-teal bg-teal ring-4 ring-teal-soft"
            : isUsed
              ? "border-border bg-muted/40"
              : "border-teal/60 bg-background";

          const statusLabel = isCurrent
            ? "Current"
            : isUsed
              ? "Used"
              : "Upcoming";

          const dataLabel = isUnlimited
            ? null
            : isCurrent
              ? `${formatGb(period.remainingBytes ?? 0)} left of ${formatGb(period.limitBytes)}`
              : formatGb(period.limitBytes);

          return (
            <li key={period.index} className="relative">
              <span
                aria-hidden="true"
                className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 ${dotClass}`}
              />
              <div className="flex items-baseline justify-between gap-3">
                <span
                  className={`text-xs font-semibold ${
                    isCurrent
                      ? "text-teal-text"
                      : isUsed
                        ? "text-muted"
                        : "text-foreground"
                  }`}
                >
                  Period {period.periodNumber} · {statusLabel}
                </span>
                {dataLabel && (
                  <span
                    className={`text-xs font-semibold tabular-nums ${
                      isUsed ? "text-muted" : "text-teal-text"
                    }`}
                  >
                    {dataLabel}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-muted">
                {formatShortDate(period.startMs)} – {formatShortDate(period.endMs)}
              </p>
            </li>
          );
        })}
      </ol>

      {/* Tablet & Desktop: horizontal timeline (>= md) */}
      <div className="hidden md:block">
        <div className="overflow-x-auto pb-2">
          <ol
            className="grid min-w-full gap-4"
            style={{
              gridTemplateColumns: `repeat(${periods.length}, minmax(170px, 1fr))`,
            }}
          >
            {periods.map((period, idx) => {
              const isCurrent = period.status === "current";
              const isUsed = period.status === "used";
              const isLast = idx === periods.length - 1;

              const dotClass = isCurrent
                ? "border-teal bg-teal ring-4 ring-teal-soft"
                : isUsed
                  ? "border-border bg-muted/40"
                  : "border-teal/60 bg-background";

              const statusLabel = isCurrent
                ? "Current"
                : isUsed
                  ? "Used"
                  : "Upcoming";

              const dataLabel = isUnlimited
                ? null
                : isCurrent
                  ? `${formatGb(period.remainingBytes ?? 0)} left`
                  : formatGb(period.limitBytes);

              return (
                <li key={period.index} className="relative flex flex-col">
                  <div className="flex items-center">
                    <span
                      aria-hidden="true"
                      className={`z-10 h-2.5 w-2.5 shrink-0 rounded-full border-2 ${dotClass}`}
                    />
                    {!isLast && (
                      <div
                        aria-hidden="true"
                        className={`h-px flex-1 ${
                          isUsed ? "bg-border" : "bg-teal/35"
                        }`}
                      />
                    )}
                  </div>

                  <div className="mt-3 pr-2">
                    <p
                      className={`text-xs font-semibold ${
                        isCurrent
                          ? "text-teal-text"
                          : isUsed
                            ? "text-muted"
                            : "text-foreground"
                      }`}
                    >
                      Period {period.periodNumber} · {statusLabel}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {formatShortDate(period.startMs)} –{" "}
                      {formatShortDate(period.endMs)}
                    </p>
                    {dataLabel && (
                      <p
                        className={`mt-1 text-sm font-semibold tabular-nums ${
                          isUsed ? "text-muted" : "text-teal-text"
                        }`}
                      >
                        {dataLabel}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
