import type { Metadata } from "next";
import Link from "next/link";
import { BinkoLogo } from "@/components/BinkoLogo";

export const metadata: Metadata = {
  title: "Privacy Policy",
  robots: { index: false, follow: false },
};

export default function PrivacyPage() {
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
        <h1 className="text-lg font-bold text-foreground">Privacy Policy</h1>

        <section className="space-y-1.5">
          <h2 className="text-sm font-semibold text-foreground">
            1. Information We Collect
          </h2>
          <p>
            We store only the account details you provide (name, email address,
            and optional mobile number), your order records and payment slips
            for manual verification, support tickets, active connected IP counts
            to enforce connection limits, and aggregate byte-count data usage
            needed to run your plan.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-sm font-semibold text-foreground">
            2. How We Use Information
          </h2>
          <p>
            Your information is used strictly to provision your access, track
            30-day data limits, verify bank transfers, and respond to support
            tickets. We do not sell or share your personal data with third-party
            advertisers.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-sm font-semibold text-foreground">
            3. Access &amp; Updates
          </h2>
          <p>
            You can view and update your name and mobile number on your Profile
            page, or open a support ticket if you need help with your account.
          </p>
        </section>
      </article>
    </main>
  );
}
