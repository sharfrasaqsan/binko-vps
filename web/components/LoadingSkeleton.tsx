export function PageLoadingSpinner({ label = "Loading..." }: { label?: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-4 text-xs text-muted"
    >
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-brand motion-reduce:animate-none" />
      <span>{label}</span>
    </div>
  );
}

export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div
      aria-hidden="true"
      className="animate-pulse rounded-2xl border border-border bg-surface p-5 shadow-sm motion-reduce:animate-none"
    >
      <div className="h-4 w-1/3 rounded-lg bg-surface-subtle" />
      <div className="mt-3 space-y-2">
        {Array.from({ length: lines }).map((_, idx) => (
          <div
            key={idx}
            className={`h-3 rounded-lg bg-surface-subtle ${
              idx === lines - 1 ? "w-2/3" : "w-full"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

export function ListSkeleton({
  count = 3,
  columns = 1,
}: {
  count?: number;
  columns?: 1 | 2;
}) {
  return (
    <div
      aria-hidden="true"
      className={
        columns === 2
          ? "grid grid-cols-1 gap-3 md:grid-cols-2"
          : "space-y-3"
      }
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="animate-pulse rounded-2xl border border-border bg-surface p-4 shadow-sm motion-reduce:animate-none"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="h-4 w-2/5 rounded-lg bg-surface-subtle" />
            <div className="h-5 w-16 rounded-full bg-surface-subtle" />
          </div>
          <div className="mt-3 h-3 w-3/4 rounded-lg bg-surface-subtle" />
          <div className="mt-2 h-2.5 w-1/2 rounded-lg bg-surface-subtle" />
        </div>
      ))}
    </div>
  );
}
