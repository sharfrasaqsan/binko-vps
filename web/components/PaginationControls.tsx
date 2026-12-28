interface PaginationControlsProps {
  page: number;
  totalPages: number;
  totalItems?: number;
  pageSize?: number;
  pageSizeOptions?: number[];
  onPageSizeChange?: (nextSize: number) => void;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
}

function getVisiblePages(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i);
  }
  const pages: Array<number | "ellipsis"> = [0];
  const start = Math.max(1, current - 1);
  const end = Math.min(total - 2, current + 1);

  if (start > 1) pages.push("ellipsis");
  for (let i = start; i <= end; i += 1) {
    pages.push(i);
  }
  if (end < total - 2) pages.push("ellipsis");
  pages.push(total - 1);
  return pages;
}

export function PaginationControls({
  page,
  totalPages,
  totalItems,
  pageSize,
  pageSizeOptions,
  onPageSizeChange,
  itemLabel = "items",
  onPageChange,
}: PaginationControlsProps) {
  if (totalPages <= 1 && !onPageSizeChange && typeof totalItems !== "number") {
    return null;
  }
  if (totalPages <= 1 && typeof totalItems === "number" && totalItems === 0) {
    return null;
  }

  const safePage = Math.max(0, Math.min(page, Math.max(0, totalPages - 1)));
  const visiblePages = getVisiblePages(safePage, Math.max(1, totalPages));

  const rangeStart =
    typeof pageSize === "number" && typeof totalItems === "number" && totalItems > 0
      ? safePage * pageSize + 1
      : null;
  const rangeEnd =
    typeof pageSize === "number" && typeof totalItems === "number" && totalItems > 0
      ? Math.min((safePage + 1) * pageSize, totalItems)
      : null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
      <div className="flex flex-wrap items-center gap-3 text-muted">
        {rangeStart !== null && rangeEnd !== null && typeof totalItems === "number" ? (
          <span className="tabular-nums">
            Showing <strong className="font-medium text-foreground">{rangeStart}–{rangeEnd}</strong> of{" "}
            <strong className="font-medium text-foreground">{totalItems}</strong> {itemLabel}
          </span>
        ) : typeof totalItems === "number" ? (
          <span className="tabular-nums">
            <strong className="font-medium text-foreground">{totalItems}</strong> {itemLabel}
          </span>
        ) : (
          <span className="tabular-nums">
            Page {safePage + 1} of {totalPages}
          </span>
        )}

        {onPageSizeChange && pageSizeOptions && typeof pageSize === "number" && (
          <label className="inline-flex items-center gap-1.5">
            <span>Per page</span>
            <select
              aria-label={`${itemLabel} per page`}
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="rounded-lg border border-border bg-surface px-2 py-1 text-xs text-foreground focus:border-brand focus:outline-none"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {totalPages > 1 && (
        <nav aria-label="Pagination" className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(0, safePage - 1))}
            disabled={safePage <= 0}
            className="rounded-xl border border-border bg-surface px-3 py-1.5 font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-40"
          >
            ← Prev
          </button>

          <div className="hidden items-center gap-1 sm:flex">
            {visiblePages.map((item, idx) =>
              item === "ellipsis" ? (
                <span key={`e-${idx}`} className="px-1.5 text-muted">
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  aria-current={item === safePage ? "page" : undefined}
                  onClick={() => onPageChange(item)}
                  className={`min-w-[30px] rounded-lg px-2 py-1.5 text-center font-medium tabular-nums transition-colors ${
                    item === safePage
                      ? "border border-foreground bg-surface-subtle font-semibold text-foreground"
                      : "border border-transparent text-muted hover:border-border hover:text-foreground"
                  }`}
                >
                  {item + 1}
                </button>
              )
            )}
          </div>

          <span className="px-1.5 tabular-nums text-muted sm:hidden">
            {safePage + 1} / {totalPages}
          </span>

          <button
            type="button"
            onClick={() => onPageChange(Math.min(totalPages - 1, safePage + 1))}
            disabled={safePage >= totalPages - 1}
            className="rounded-xl border border-border bg-surface px-3 py-1.5 font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next →
          </button>
        </nav>
      )}
    </div>
  );
}
