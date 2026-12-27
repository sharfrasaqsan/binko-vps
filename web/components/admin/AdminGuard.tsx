"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { AdminShell } from "@/components/admin/AdminShell";
import { useAdminAuth } from "@/components/admin/useAdminAuth";

interface AdminGuardProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: (ctx: {
    userEmail: string | null;
    userUid: string;
    userName: string;
    getIdToken: () => Promise<string>;
  }) => ReactNode;
}

export function AdminGuard({
  title,
  subtitle,
  actions,
  children,
}: AdminGuardProps) {
  const { configured, user, isAdmin, authLoading, logout } = useAdminAuth();

  if (!configured) {
    return (
      <main className="mx-auto max-w-md px-4 py-12 text-center">
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <h1 className="text-lg font-semibold">Firebase not configured</h1>
          <p className="mt-2 text-sm text-muted">
            Set NEXT_PUBLIC_FIREBASE_* in .env.local.
          </p>
        </div>
      </main>
    );
  }

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted">
        Checking access...
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <h1 className="text-lg font-semibold">Admin access required</h1>
          <p className="mt-2 text-sm text-muted">
            This account does not have the admin claim.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              href="/"
              className="rounded-xl bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover"
            >
              Go to dashboard
            </Link>
            <button
              type="button"
              onClick={logout}
              className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-subtle"
            >
              Log out
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <AdminShell
      title={title}
      subtitle={subtitle}
      userEmail={user.email}
      onLogout={logout}
      actions={actions}
    >
      {children({
        userEmail: user.email,
        userUid: user.uid,
        userName: user.displayName || user.email || "Admin",
        getIdToken: () => user.getIdToken(),
      })}
    </AdminShell>
  );
}
