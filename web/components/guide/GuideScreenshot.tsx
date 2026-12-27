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
      <div className="mt-3 flex items-center justify-center rounded-xl border border-dashed border-border bg-surface-subtle px-4 py-6 text-center text-xs text-muted">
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
        className="group mt-3 block w-full overflow-hidden rounded-xl border border-border bg-surface-subtle text-left transition-colors hover:border-brand/50"
      >
        <div className="relative aspect-[16/10] w-full">
          <Image
            src={src}
            alt={alt}
            fill
            sizes="(max-width: 768px) 100vw, 640px"
            loading="lazy"
            onError={() => setMissing(true)}
            className="object-contain"
          />
        </div>
        <div className="border-t border-border bg-surface px-3 py-1.5 text-[11px] text-muted group-hover:text-foreground">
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
            className="relative max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-2xl border border-border bg-surface p-3 shadow-xl"
          >
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="truncate text-xs font-medium text-foreground">
                {alt}
              </p>
              <button
                type="button"
                onClick={() => setEnlarged(false)}
                className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-foreground hover:bg-surface-subtle"
              >
                {closeLabel}
              </button>
            </div>
            <div className="relative aspect-[16/10] w-full">
              <Image
                src={src}
                alt={alt}
                fill
                sizes="100vw"
                className="object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
