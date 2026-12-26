interface BinkoLogoProps {
  showWordmark?: boolean;
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASS = {
  sm: "h-8 w-8",
  md: "h-10 w-10",
  lg: "h-12 w-12",
} as const;

export function BinkoLogo({
  showWordmark = false,
  size = "md",
}: BinkoLogoProps) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const trackArc = (c * 240) / 360;
  const activeArc = (c * 175) / 360;

  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        viewBox="0 0 48 48"
        className={`${SIZE_CLASS[size]} shrink-0`}
        aria-hidden="true"
      >
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke="var(--brand-track)"
          strokeWidth="4.5"
          strokeDasharray={`${trackArc} ${c}`}
          strokeLinecap="round"
          transform="rotate(150 24 24)"
        />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke="var(--teal)"
          strokeWidth="4.5"
          strokeDasharray={`${activeArc} ${c}`}
          strokeLinecap="round"
          transform="rotate(150 24 24)"
        />
        <polygon points="22.3,22.4 25.7,25.6 34.4,16.5" fill="var(--brand)" />
        <circle cx="24" cy="24" r="3.4" fill="var(--brand)" />
        <circle cx="24" cy="24" r="1.2" fill="var(--teal)" />
      </svg>
      {showWordmark && (
        <span className="text-lg font-semibold tracking-tight text-foreground">
          Binko
        </span>
      )}
    </span>
  );
}
