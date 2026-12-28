"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BinkoLogo } from "@/components/BinkoLogo";

// Set NEXT_PUBLIC_MAINTENANCE_MODE=false (or change this default) when migration is complete.
const MAINTENANCE_ENABLED =
  process.env.NEXT_PUBLIC_MAINTENANCE_MODE !== "false";

function isBypassedPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname === "/login" ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/")
  );
}

export function MaintenanceGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  if (!MAINTENANCE_ENABLED || isBypassedPath(pathname)) {
    return <>{children}</>;
  }

  const whatsappRaw = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER?.trim() || "";
  const whatsappDigits = whatsappRaw.replace(/\D/g, "");
  const whatsappHref = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
        "Hi, I have a question during Binko maintenance."
      )}`
    : null;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12 text-foreground">
      <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-7 text-center shadow-sm sm:p-9">
        <div className="flex justify-center">
          <BinkoLogo showWordmark size="md" />
        </div>

        {/* Animated server migration illustration */}
        <div
          className="relative mx-auto mt-7 flex h-28 w-28 items-center justify-center"
          aria-hidden="true"
        >
          {/* Outer pulsing halo */}
          <span className="absolute inset-0 rounded-full bg-brand/15 animate-ping motion-reduce:animate-none" />
          {/* Rotating dashed orbit */}
          <svg
            viewBox="0 0 112 112"
            className="absolute inset-0 h-full w-full animate-[spin_10s_linear_infinite] motion-reduce:animate-none"
          >
            <circle
              cx="56"
              cy="56"
              r="50"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="6 6"
              className="text-brand/45"
            />
          </svg>

          {/* Center server icon card */}
          <div className="relative flex h-16 w-16 flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-surface-subtle shadow-sm">
            <div className="flex w-10 items-center justify-between rounded bg-surface px-1.5 py-1">
              <span className="h-1.5 w-4 rounded-full bg-muted/40" />
              <span className="h-1.5 w-1.5 rounded-full bg-teal animate-pulse motion-reduce:animate-none" />
            </div>
            <div className="flex w-10 items-center justify-between rounded bg-surface px-1.5 py-1">
              <span className="h-1.5 w-5 rounded-full bg-muted/40" />
              <span className="h-1.5 w-1.5 rounded-full bg-amber animate-pulse [animation-delay:300ms] motion-reduce:animate-none" />
            </div>
            <div className="flex w-10 items-center justify-between rounded bg-surface px-1.5 py-1">
              <span className="h-1.5 w-3 rounded-full bg-muted/40" />
              <span className="h-1.5 w-1.5 rounded-full bg-brand animate-pulse [animation-delay:600ms] motion-reduce:animate-none" />
            </div>
          </div>
        </div>

        <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-amber/30 bg-amber-soft/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-text">
          <span className="h-1.5 w-1.5 rounded-full bg-amber animate-pulse motion-reduce:animate-none" />
          Server Maintenance
        </div>

        <h1 className="mt-4 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          We&apos;re upgrading our servers
        </h1>

        <p className="mt-2.5 text-sm leading-relaxed text-muted">
          Binko is temporarily down for scheduled server maintenance and
          migration. Your account and plan data are safe — we&apos;ll be back
          online shortly.
        </p>

        {/* Subtle animated progress bar */}
        <div
          className="mt-6 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle"
          aria-hidden="true"
        >
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-brand via-teal to-brand animate-pulse motion-reduce:animate-none" />
        </div>

        <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          {whatsappHref && (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center rounded-xl bg-teal px-4 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
            >
              Contact support on WhatsApp
            </a>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle"
          >
            Refresh page
          </button>
        </div>

        <p className="mt-6 border-t border-border pt-4 text-[11px] text-muted">
          <Link href="/login" className="hover:text-foreground hover:underline">
            Admin sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
