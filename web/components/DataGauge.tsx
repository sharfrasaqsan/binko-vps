interface DataGaugeProps {
  percentLeft: number;
  primaryLabel: string;
  secondaryLabel: string;
  tone: "healthy" | "low" | "danger";
}

export function DataGauge({
  percentLeft,
  primaryLabel,
  secondaryLabel,
  tone,
}: DataGaugeProps) {
  const clamped = Math.max(0, Math.min(100, percentLeft));
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const arcLength = circumference * 0.75;
  const filled = (arcLength * clamped) / 100;

  const strokeColor =
    tone === "danger"
      ? "var(--danger)"
      : tone === "low"
      ? "var(--amber)"
      : "var(--teal)";

  return (
    <div className="relative flex h-40 w-40 shrink-0 items-center justify-center">
      <svg viewBox="0 0 140 140" className="h-40 w-40" aria-hidden="true">
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke="var(--border)"
          strokeWidth="11"
          strokeDasharray={`${arcLength} ${circumference}`}
          strokeLinecap="round"
          transform="rotate(135 70 70)"
        />
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="11"
          strokeDasharray={`${filled} ${circumference}`}
          strokeLinecap="round"
          transform="rotate(135 70 70)"
          className="transition-[stroke-dasharray,stroke] duration-500 ease-out motion-reduce:transition-none"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center px-3 pt-2 text-center">
        <span className="text-xl font-bold tracking-tight tabular-nums text-foreground">
          {primaryLabel}
        </span>
        <span className="mt-0.5 text-xs text-muted">{secondaryLabel}</span>
      </div>
    </div>
  );
}
