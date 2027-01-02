import type { Metadata } from "next";
import Link from "next/link";
import { BinkoLogo } from "@/components/BinkoLogo";

export const metadata: Metadata = {
  title: "Terms of Service",
  robots: { index: false, follow: false },
};

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-foreground">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/" className="inline-flex items-center">
          <BinkoLogo showWordmark size="sm" />
        </Link>
        <Link
          href="/signup"
          className="text-xs font-medium text-brand-text hover:underline"
        >
          Back to sign up →
        </Link>
      </div>

      <article className="space-y-4 rounded-2xl border border-border bg-surface p-6 text-xs leading-relaxed text-muted shadow-sm">
        <h1 className="text-lg font-bold text-foreground">Terms of Service</h1>

        <section className="space-y-1.5">
          <h2 className="text-sm font-semibold text-foreground">
            1. Private Invited Service
          </h2>
          <p>
            Binko is a private service for invited and referred users. You are
            responsible for keeping your account credentials and personal
            connection link private.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-sm font-semibold text-foreground">
            2. Plans, Servers, Resets &amp; Connections
          </h2>
          <p>
            Data allowances reset every 30 days during an active plan, and
            unused data expires at each reset. Existing connections keep their
            selected server, plan, and simultaneous connection limit (1, 2 by
            default, or 3 depending on the order) until expiry; separate new
            connections can be ordered independently at any time. P2P / Torrent
            traffic is restricted.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-sm font-semibold text-foreground">
            3. Payments &amp; Non-Refundable Policy
          </h2>
          <p>
            Bank transfer orders are verified manually after slip upload, and
            in-person cash payments may be recorded by an admin. All approved
            orders are non-refundable.
          </p>
        </section>
      </article>
    </main>
  );
}
