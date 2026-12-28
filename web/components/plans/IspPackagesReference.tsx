"use client";

import { useState } from "react";

type IspKey = "slt" | "airtel" | "dialog" | "hutch" | "mobitel";

interface IspPackage {
  name: string;
  tag?: string;
  notes: string[];
}

const ISP_GROUPS: { key: IspKey; label: string; packages: IspPackage[] }[] = [
  {
    key: "slt",
    label: "SLT",
    packages: [
      {
        name: "SLT Zoom (Fibre, 4G, ADSL)",
        notes: [
          "Works with Meet Lite / Max & Flash 5 / 10",
          "No speed limit",
        ],
      },
      {
        name: "SLT Netflix (Fibre, 4G, ADSL)",
        tag: "Popular",
        notes: [
          "Works with 1990 Netflix package",
          "SLT Fibre / 4G · No speed limit",
        ],
      },
      {
        name: "SLT Zoom Prepaid 235",
        notes: ["SLT 4G Prepaid only (235 package)", "No speed limit"],
      },
    ],
  },
  {
    key: "airtel",
    label: "Airtel",
    packages: [
      {
        name: "Airtel TikTok 297 / 997",
        tag: "Popular",
        notes: ["Works with 297 / 997 package", "No speed limit"],
      },
      {
        name: "Airtel 135 / 260 YouTube",
        notes: ["Works with 135 / 260 package", "No speed limit"],
      },
      {
        name: "Airtel Zoom 215",
        tag: "Best value",
        notes: ["Works with 215 Zoom package", "No speed limit"],
      },
    ],
  },
  {
    key: "dialog",
    label: "Dialog",
    packages: [
      {
        name: "Dialog SIM Video Conferencing 224 / 724",
        notes: [
          "Mobile SIM package (works with 724)",
          "No speed limit (test first; ISP may throttle)",
        ],
      },
      {
        name: "Dialog Zoom 298 / 724 (Router)",
        tag: "Popular",
        notes: ["Dialog Router package (298 / 724)", "No speed limit"],
      },
      {
        name: "Dialog TikTok 297 / 997 (Mobile SIM)",
        notes: [
          "Router / Mobile package (297 / 997)",
          "Dialog SIM: 2 Mbps speed limit",
        ],
      },
    ],
  },
  {
    key: "hutch",
    label: "Hutch",
    packages: [
      {
        name: "Hutch Zoom 224 / 494 / 794",
        tag: "Popular",
        notes: [
          "224: no speed limit (30 GB ISP cap)",
          "474 / 794: 2 Mbps speed limit",
        ],
      },
    ],
  },
  {
    key: "mobitel",
    label: "Mobitel",
    packages: [
      {
        name: "Mobitel Zoom",
        tag: "Android only",
        notes: [
          "No speed limit · ISP GB cap applies",
          "IP Hunt needed (Android only)",
        ],
      },
    ],
  },
];

export function IspPackagesReference() {
  const [activeIsp, setActiveIsp] = useState<IspKey>("slt");
  const currentGroup =
    ISP_GROUPS.find((g) => g.key === activeIsp) ?? ISP_GROUPS[0];

  return (
    <section className="space-y-4 border-t border-border pt-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="inline-block rounded-full bg-amber-soft px-2.5 py-0.5 text-[11px] font-semibold text-amber-text">
            Important before connecting
          </span>
          <h2 className="mt-1.5 text-sm font-semibold text-foreground">
            Compatible ISP packages (reference)
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Activate one of these base ISP add-ons on your SIM or router. P2P /
            Torrent is restricted.
          </p>
        </div>
        <span className="text-xs font-medium text-muted">SG Server</span>
      </div>

      <div
        role="tablist"
        aria-label="ISP package reference"
        className="flex flex-wrap gap-4 border-b border-border"
      >
        {ISP_GROUPS.map((group) => {
          const active = group.key === activeIsp;
          return (
            <button
              key={group.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveIsp(group.key)}
              className={`-mb-px border-b-2 pb-2 text-xs font-medium transition-colors motion-reduce:transition-none ${
                active
                  ? "border-foreground text-foreground"
                  : "border-transparent text-muted hover:text-foreground"
              }`}
            >
              {group.label}
            </button>
          );
        })}
      </div>

      <ul className="divide-y divide-border">
        {currentGroup.packages.map((pkg) => (
          <li
            key={pkg.name}
            className="flex flex-col gap-1 py-3 text-xs sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
          >
            <div className="flex items-center gap-2">
              <p className="font-semibold text-foreground">{pkg.name}</p>
              {pkg.tag && (
                <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-muted">
                  {pkg.tag}
                </span>
              )}
            </div>
            <p className="text-muted sm:text-right">{pkg.notes.join(" · ")}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
