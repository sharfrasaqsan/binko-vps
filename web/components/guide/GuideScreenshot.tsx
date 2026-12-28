"use client";

import { useState } from "react";
import Image from "next/image";

interface GuideScreenshotProps {
  src: string;
  alt: string;
  placeholderLabel: string;
  tapToEnlargeLabel: string;
  closeLabel: string;
}

export function GuideScreenshot({
  src,
  alt,
  placeholderLabel,
  tapToEnlargeLabel,
  closeLabel,
}: GuideScreenshotProps) {
  const [missing, setMissing] = useState(false);
  const [enlarged, setEnlarged] = useState(false);

  if (missing) {
    return (
      <div className="flex aspect-[4/3] w-full items-center justify-center rounded-xl border border-dashed border-border bg-surface-subtle px-4 py-8 text-center text-xs text-muted">
        <div>
          <p className="font-medium text-foreground">{placeholderLabel}</p>
          <p className="mt-1 font-mono text-[11px] text-muted">{src}</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setEnlarged(true)}
        className="group flex w-full flex-col overflow-hidden rounded-xl border border-border bg-surface text-left shadow-sm transition-colors hover:border-foreground/40 motion-reduce:transition-none"
      >
        <div className="flex w-full items-center justify-center bg-surface-subtle p-2">
          <Image
            src={src}
            alt={alt}
            width={1200}
            height={1200}
            sizes="(max-width: 768px) 92vw, (max-width: 1200px) 44vw, 340px"
            loading="lazy"
            onError={() => setMissing(true)}
            className="block h-[260px] w-auto max-w-full rounded-lg object-contain"
          />
        </div>
        <div className="w-full border-t border-border bg-surface px-3 py-1.5 text-center text-[11px] font-medium text-muted group-hover:text-foreground">
          {tapToEnlargeLabel}
        </div>
      </button>

      {enlarged && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          onClick={() => setEnlarged(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[92vh] max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-surface p-3 shadow-xl"
          >
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="truncate text-xs font-medium text-foreground">
                {alt}
              </p>
              <button
                type="button"
                onClick={() => setEnlarged(false)}
                className="shrink-0 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-surface-subtle"
              >
                {closeLabel}
              </button>
            </div>
            <div className="overflow-auto rounded-xl bg-surface-subtle">
              <Image
                src={src}
                alt={alt}
                width={2000}
                height={1600}
                sizes="95vw"
                className="block h-auto max-h-[80vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
