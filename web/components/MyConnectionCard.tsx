"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";

interface MyConnectionCardProps {
  v2rayUrl: string;
}

export function MyConnectionCard({ v2rayUrl }: MyConnectionCardProps) {
  const [showLink, setShowLink] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  async function handleCopy() {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(v2rayUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError("Could not copy to clipboard.");
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="h-2 w-2 rounded-full bg-teal"
            aria-hidden="true"
          />
          <h2 className="text-sm font-semibold text-foreground">
            My connection
          </h2>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setShowLink((prev) => !prev)}
            className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle"
          >
            {showLink ? "Hide" : "Show"}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle"
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={() => setShowQr((prev) => !prev)}
            className="rounded-lg border border-border bg-surface-subtle px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-surface motion-reduce:transition-none"
          >
            {showQr ? "Hide QR" : "Show QR"}
          </button>
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-border bg-surface-subtle px-3 py-2.5 font-mono text-xs text-muted">
        {showLink ? (
          <span className="break-all select-all text-foreground">
            {v2rayUrl}
          </span>
        ) : (
          <span aria-label="Connection link hidden" className="tracking-wider">
            ••••••••••••••••••••••••
          </span>
        )}
      </div>

      {copyError && (
        <p role="alert" className="mt-2 text-xs text-danger-text">
          {copyError}
        </p>
      )}

      {showQr && (
        <div className="mt-4 flex flex-col items-center gap-2">
          <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-border">
            <QRCodeSVG
              value={v2rayUrl}
              size={192}
              level="M"
              includeMargin={false}
            />
          </div>
          <p className="text-[11px] text-muted">
            Scan this QR code in NetMod on Android
          </p>
        </div>
      )}
    </section>
  );
}
