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
    <div className="space-y-8">
      {/* Top Toolbar: Platform Tabs + Language Switcher + Dashboard Link */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Guide language"
            className="inline-flex rounded-lg border border-border bg-surface-subtle p-0.5"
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
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors motion-reduce:transition-none ${
                    active
                      ? "bg-surface text-foreground shadow-sm"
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
            className="text-xs font-medium text-muted underline underline-offset-4 hover:text-foreground"
          >
            {content.dashboardLink}
          </Link>
        </div>

        <div
          role="tablist"
          aria-label="Device platform"
          className="flex gap-6 border-b border-border"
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
                className={`-mb-px border-b-2 pb-2.5 text-sm font-semibold transition-colors motion-reduce:transition-none ${
                  active
                    ? "border-foreground text-foreground"
                    : "border-transparent text-muted hover:text-foreground"
                }`}
              >
                {content.platforms[key].label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Intro + Responsive Step Grid */}
      <section className="space-y-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              {guide.appName}
            </h2>
            <p className="mt-0.5 text-sm text-muted">{content.intro}</p>
          </div>
          <p className="text-xs text-muted">{guide.note}</p>
        </div>

        <ol className="grid grid-cols-1 gap-x-6 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
          {guide.steps.map((step, index) => (
            <li
              key={step.imageSrc}
              className="flex flex-col justify-between gap-4 border-t border-border pt-4"
            >
              <div className="space-y-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-semibold tabular-nums text-muted">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="text-sm font-semibold text-foreground">
                    {step.title}
                  </h3>
                </div>

                <p className="text-xs leading-relaxed text-muted">
                  {step.body}
                </p>

                {step.checkLabel && (
                  <p className="border-l-2 border-amber bg-amber-soft/50 px-2.5 py-1 text-[11px] font-medium text-amber-text">
                    {content.checkBadgeLabel}: {step.checkLabel}
                  </p>
                )}

                {step.link && (
                  <div className="pt-1">
                    <a
                      href={step.link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover motion-reduce:transition-none"
                    >
                      {step.link.label} ↗
                    </a>
                  </div>
                )}
              </div>

              <GuideScreenshot
                src={step.imageSrc}
                alt={step.imageAlt}
                placeholderLabel={content.placeholderLabel}
                tapToEnlargeLabel={content.tapToEnlargeLabel}
                closeLabel={content.closeLabel}
              />
            </li>
          ))}
        </ol>
      </section>

      {/* Using Binko & Troubleshooting */}
      <div className="grid grid-cols-1 gap-8 border-t border-border pt-8 lg:grid-cols-2">
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            {content.usingBinkoTitle}
          </h2>
          <dl className="mt-3 divide-y divide-border border-t border-border text-xs">
            {content.usingBinkoItems.map((item) => (
              <div key={item.title} className="py-3">
                <dt className="font-semibold text-foreground">{item.title}</dt>
                <dd className="mt-1 leading-relaxed text-muted">
                  {item.detail}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            {content.troubleshootingTitle}
          </h2>
          <dl className="mt-3 divide-y divide-border border-t border-border text-xs">
            {content.troubleshootingItems.map((item) => (
              <div key={item.title} className="py-3">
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
