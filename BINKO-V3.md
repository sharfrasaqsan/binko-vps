# Binko version 3: Brand & UI Redesign

Extends [BINKO.md](BINKO.md) and [BINKO-V2.md](BINKO-V2.md). Visual and UX redesign for **invited and referred users** — a calm, private utility experience, not a public SEO marketing site.

## Standing Rules

- **Do not change order, payment, provisioning, or bot behaviour** unless a step explicitly says so.
- **Never deploy, push, or publish rules** automatically.
- **Never log secrets** (tokens, API secrets, service account keys, `v2rayUrl`, or slip URLs).
- **No monthly reset or pricing changes** (keep `1 month = 30 days`, existing plan quotas, and `extraDevicePrice` logic intact).
- **Stop after each step** for owner review and approval.

## Brand Identity & Logo Options (Data Gauge Motif)

Three original SVG logo concepts centered on a **data gauge** motif:

1. **Option A — Precision Dial**: 240° deep indigo gauge track with a teal active arc and an angled needle pointing toward remaining capacity.
2. **Option B — Quota Ring**: Concentric split ring with a subtle indigo outer track, a 270° teal remaining-data arc, and a solid center hub.
3. **Option C — Signal Arc**: Three stepped gauge arcs (deep indigo base, teal mid-arc, amber low-threshold accent) forming a compact meter.

## Color System (Light & Dark)

| Role | Light Value | Dark Value | Usage |
|---|---|---|---|
| **Brand / Primary (Deep Indigo)** | `#1E1B4B` (hover `#312E81`, tint `#EEF2FF`) | `#6366F1` (accent `#818CF8`, tint `#1E1B4B`) | Primary buttons, active borders, focus rings, logo base |
| **Data Left / Healthy (Teal)** | `#0D9488` (bg `#CCFBF1`, text `#115E59`) | `#2DD4BF` (bg `#042F2E`, text `#5EEAD4`) | Gauge fill, healthy remaining-data state, active status |
| **Low Data / Warning (Amber)** | `#D97706` (bg `#FEF3C7`, text `#92400E`) | `#FBBF24` (bg `#451A03`, text `#FDE68A`) | Low remaining data (`<= 20%`), stale sync (`> 30 min`) |
| **Danger / Expired / Over Limit** | `#DC2626` (bg `#FEE2E2`, text `#991B1B`) | `#F87171` (bg `#450A0A`, text `#FCA5A5`) | Over limit, expired, rejected/failed states |
| **Background** | `#F8FAFC` | `#090D16` | Page canvas |
| **Surface / Card** | `#FFFFFF` | `#111827` | Cards, modals, inputs |
| **Border** | `#E2E8F0` | `#1E293B` | Card hairlines, dividers |
| **Text Primary / Muted** | `#0F172A` / `#475569` | `#F8FAFC` / `#94A3B8` | Headings, labels, secondary metadata |

## Typography (English, Tamil, Sinhala)

- **Latin / UI**: `Geist` (or `Plus Jakarta Sans`) + `Geist Mono` for connection strings, account numbers, and byte/GB figures (`tabular-nums`).
- **Tamil (`ta`)**: `Noto Sans Tamil` (weights 400, 500, 600, 700).
- **Sinhala (`si`)**: `Noto Sans Sinhala` (weights 400, 500, 600, 700).
- **Stack**: `var(--font-sans), var(--font-noto-tamil), var(--font-noto-sinhala), system-ui, sans-serif` with `line-height >= 1.5` so Tamil and Sinhala vowel signs never clip.

## Responsive Layouts

- **Mobile (`< 768px`)**: Single-column stack with fixed bottom navigation (`Dashboard`, `Plans`, `Guide`, `Log out`).
- **Tablet (`768px – 1023px`)**: Clean top bar + two-column grid.
- **Desktop (`>= 1024px`)**: Persistent left sidebar + wide asymmetric grid.

## User Experience Features

1. **One-tap renew**: Opens `/plans` with the user's current `planId` and `devices` preselected via query parameters (`/plans?planId=...&devices=...`). Payment and approval flow stay unchanged. When a same-plan renewal is approved and the client's live panel data is used up, a new 30-day period starts immediately, usage resets, and `paidUntil = now + (unused full later periods + new months) * 30 days`; otherwise early renewal extends `paidUntil` and keeps current usage.
2. **Low-data & expiry banners**: Show warning banners on `/` when data usage reaches **80% used** (20% left) or when expiry is within **3 days left** (and a danger banner when expired). The low-data banner notes that renewing early adds time but no extra data until the next reset.
3. **User's own payment history**: Show the signed-in user's completed orders from `orderHistory` (filtered by `uid == request.auth.uid`, requiring an explicit `firestore.rules` update approved before applying).
4. **WhatsApp support button**: Reads `NEXT_PUBLIC_WHATSAPP_NUMBER` and opens `https://wa.me/<number>`; hidden automatically when the env var is empty.
5. **Multilingual setup guides (`/guide`)**: Step-by-step setup instructions for **Android**, **iPhone**, and **Windows** in **English**, **தமிழ் (Tamil)**, and **සිංහල (Sinhala)**.

## Build Order (Stop After Each Step)

1. **Design proposal & `/design-preview`** (this step — temporary preview with sample data; no app code changes).
2. **Design tokens, fonts & shared shell**: load English/Tamil/Sinhala fonts, CSS theme tokens, and approved SVG logo component.
3. **Auth screens**: redesign `/login` and `/signup` (preserving all Firebase Auth & verification logic).
4. **Dashboard (`/`)**: redesign usage view with SVG Data Gauge, My Connection, and Account Security (preserving live Firestore listener & states).
5. **Plans & Admin (`/plans`, `/admin`)**: apply new design system while keeping order, slip upload, and admin claim logic unchanged.
6. **Cleanup & verification**: remove `/design-preview`, run tests, lint, and build.
