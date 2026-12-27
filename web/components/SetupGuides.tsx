"use client";

import { useState } from "react";
import Link from "next/link";
import {
  GUIDE_CONTENT,
  type GuideLang,
  type GuidePlatform,
} from "@/components/guide/guideData";
import { GuideScreenshot } from "@/components/guide/GuideScreenshot";

const LANG_KEYS: GuideLang[] = ["en", "ta", "si"];
const PLATFORM_KEYS: GuidePlatform[] = ["android", "windows"];

export function SetupGuides() {
  const [lang, setLang] = useState<GuideLang>("en");
  const [platform, setPlatform] = useState<GuidePlatform>("android");

  const content = GUIDE_CONTENT[lang];
  const guide = content.platforms[platform];

  return (
    <div className="space-y-6">
      {/* Language Switcher + Dashboard Link */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Guide language"
          className="inline-flex rounded-xl border border-border bg-surface p-1 shadow-sm"
        >
          {LANG_KEYS.map((key) => {
            const active = lang === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setLang(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-brand text-white"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {GUIDE_CONTENT[key].label}
              </button>
            );
          })}
        </div>

        <Link
          href="/"
          className="text-xs font-medium text-brand-text hover:underline"
        >
          {content.dashboardLink} →
        </Link>
      </div>

      {/* Platform Tabs (Android & Windows only) */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <p className="text-sm text-muted">{content.intro}</p>

        <div
          role="tablist"
          aria-label="Device platform"
          className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-surface-subtle p-1"
        >
          {PLATFORM_KEYS.map((key) => {
            const active = platform === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPlatform(key)}
                className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {content.platforms[key].label}
              </button>
            );
          })}
        </div>

        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              {guide.appName}
            </h2>
          </div>

          <ol className="mt-4 space-y-4">
            {guide.steps.map((step, index) => (
              <li
                key={step.imageSrc}
                className="rounded-xl border border-border bg-surface-subtle/50 p-4"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand-text">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-foreground">
                      {step.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      {step.body}
                    </p>

                    {step.checkLabel && (
                      <p className="mt-2 inline-block rounded-lg bg-amber-soft px-2.5 py-1 text-[11px] font-medium text-amber-text">
                        {content.checkBadgeLabel}: {step.checkLabel}
                      </p>
                    )}

                    {step.link && (
                      <div className="mt-2.5">
                        <a
                          href={step.link.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center rounded-xl bg-brand px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover"
                        >
                          {step.link.label} ↗
                        </a>
                      </div>
                    )}

                    <GuideScreenshot
                      src={step.imageSrc}
                      alt={step.imageAlt}
                      placeholderLabel={content.placeholderLabel}
                      tapToEnlargeLabel={content.tapToEnlargeLabel}
                      closeLabel={content.closeLabel}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ol>

          <p className="mt-4 rounded-xl bg-surface-subtle px-3.5 py-2.5 text-xs text-muted">
            {guide.note}
          </p>
        </div>
      </section>

      {/* Using Binko & Troubleshooting */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-foreground">
            {content.usingBinkoTitle}
          </h2>
          <dl className="mt-3 divide-y divide-border text-xs">
            {content.usingBinkoItems.map((item) => (
              <div key={item.title} className="py-3 first:pt-1 last:pb-0">
                <dt className="font-semibold text-foreground">{item.title}</dt>
                <dd className="mt-1 leading-relaxed text-muted">
                  {item.detail}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-foreground">
            {content.troubleshootingTitle}
          </h2>
          <dl className="mt-3 divide-y divide-border text-xs">
            {content.troubleshootingItems.map((item) => (
              <div key={item.title} className="py-3 first:pt-1 last:pb-0">
                <dt className="font-semibold text-foreground">{item.title}</dt>
                <dd className="mt-1 leading-relaxed text-muted">
                  {item.detail}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}
