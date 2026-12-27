"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BinkoLogo } from "@/components/BinkoLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { WhatsAppSupportButton } from "@/components/WhatsAppSupportButton";

interface AppShellProps {
  title: string;
  subtitle?: string;
  userEmail?: string | null;
  onLogout: () => void;
  children: ReactNode;
}

const NAV_ITEMS = [
  { href: "/", label: "Dashboard" },
  { href: "/plans", label: "Plans" },
  { href: "/help", label: "Help" },
  { href: "/profile", label: "Profile" },
] as const;

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/help") {
    return (
      pathname === "/help" ||
      pathname === "/guide" ||
      pathname === "/tickets" ||
      pathname === "/faq"
    );
  }
  return pathname === href;
}

function NavIcon({ href }: { href: string }) {
  if (href === "/") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M12 14l4-4" />
        <path d="M3.34 19a10 10 0 1 1 17.32 0" />
      </svg>
    );
  }
  if (href === "/help") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
        <line x1="12" y1="17" x2="12.01" y2="17" />
      </svg>
    );
  }
  if (href === "/profile") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

export function AppShell({
  title,
  subtitle,
  userEmail,
  onLogout,
  children,
}: AppShellProps) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-background text-foreground lg:flex">
      {/* Desktop Sidebar (>= 1024px) */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-border lg:bg-surface lg:p-5">
        <div>
          <Link href="/" className="inline-flex items-center">
            <BinkoLogo showWordmark size="md" />
          </Link>

          <nav aria-label="Main navigation" className="mt-8 space-y-1">
            {NAV_ITEMS.map((item) => {
              const active = isNavItemActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-brand-soft text-brand-text"
                      : "text-muted hover:bg-surface-subtle hover:text-foreground"
                  }`}
                >
                  <NavIcon href={item.href} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2.5 border-t border-border pt-4">
          {userEmail && (
            <p className="truncate px-1 text-xs text-muted">{userEmail}</p>
          )}
          <WhatsAppSupportButton fullWidth />
          <ThemeToggle fullWidth />
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center gap-2.5 rounded-xl border border-border px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-subtle hover:text-foreground"
          >
            <LogoutIcon />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile & Tablet Top Bar (< 1024px) */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-surface/90 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2.5">
            <BinkoLogo size="sm" />
            <div>
              <p className="text-sm font-semibold leading-tight text-foreground">
                {title}
              </p>
              {subtitle && (
                <p className="text-xs leading-tight text-muted">{subtitle}</p>
              )}
            </div>
          </div>

          {/* Mobile support + theme (< md) */}
          <div className="flex items-center gap-2 md:hidden">
            <ThemeToggle />
            <WhatsAppSupportButton compact />
          </div>

          {/* Tablet nav links (md..lg) */}
          <div className="hidden items-center gap-2 md:flex">
            <ThemeToggle />
            {NAV_ITEMS.map((item) => {
              const active = isNavItemActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "bg-brand-soft text-brand-text"
                      : "text-muted hover:bg-surface-subtle hover:text-foreground"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <WhatsAppSupportButton compact />
            <button
              type="button"
              onClick={onLogout}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-surface-subtle hover:text-foreground"
            >
              Log out
            </button>
          </div>
        </header>

        {/* Desktop Page Header (>= 1024px) */}
        <header className="hidden border-b border-border bg-surface px-8 py-5 lg:block">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
        </header>

        {/* Content */}
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-24 md:pb-8 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation (< 768px) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-border bg-surface/95 px-2 py-2 backdrop-blur md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active = isNavItemActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex flex-1 flex-col items-center gap-1 rounded-xl py-1.5 text-xs font-medium transition-colors ${
                active ? "text-brand-text" : "text-muted"
              }`}
            >
              <NavIcon href={item.href} />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={onLogout}
          className="flex flex-1 flex-col items-center gap-1 rounded-xl py-1.5 text-xs font-medium text-muted transition-colors hover:text-foreground"
        >
          <LogoutIcon />
          <span>Log out</span>
        </button>
      </nav>
    </div>
  );
}
