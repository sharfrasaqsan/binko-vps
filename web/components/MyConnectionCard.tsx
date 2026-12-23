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
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
          My connection
        </h2>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setShowLink((prev) => !prev)}
            className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {showLink ? "Hide" : "Show"}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={() => setShowQr((prev) => !prev)}
            className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {showQr ? "Hide QR" : "Show QR"}
          </button>
        </div>
      </div>

      <div className="mt-3 rounded-xl bg-zinc-50 px-3 py-2.5 font-mono text-xs text-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
        {showLink ? (
          <span className="break-all select-all">{v2rayUrl}</span>
        ) : (
          <span aria-label="Connection link hidden" className="tracking-wider">
            ••••••••••••••••••••••••
          </span>
        )}
      </div>

      {copyError && (
        <p
          role="alert"
          className="mt-2 text-xs text-red-600 dark:text-red-400"
        >
          {copyError}
        </p>
      )}

      {showQr && (
        <div className="mt-4 flex justify-center">
          <div className="rounded-xl bg-white p-3 ring-1 ring-zinc-200">
            <QRCodeSVG
              value={v2rayUrl}
              size={192}
              level="M"
              includeMargin={false}
            />
          </div>
        </div>
      )}
    </section>
  );
}
