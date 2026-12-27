export type IspKey = "slt" | "airtel" | "dialog" | "hutch" | "mobitel";

export interface IspPackageOption {
  id: string;
  isp: IspKey;
  ispLabel: string;
  name: string;
  tag?: string;
  notes: string[];
}

export const ISP_GROUPS: {
  key: IspKey;
  label: string;
  packages: IspPackageOption[];
}[] = [
  {
    key: "slt",
    label: "SLT",
    packages: [
      {
        id: "SLT Zoom (Fibre, 4G, ADSL)",
        isp: "slt",
        ispLabel: "SLT",
        name: "SLT Zoom (Fibre, 4G, ADSL)",
        notes: [
          "Works with Meet Lite / Max & Flash 5 / 10",
          "No speed limit",
        ],
      },
      {
        id: "SLT Netflix (Fibre, 4G, ADSL)",
        isp: "slt",
        ispLabel: "SLT",
        name: "SLT Netflix (Fibre, 4G, ADSL)",
        tag: "Popular",
        notes: [
          "Works with 1990 Netflix package",
          "SLT Fibre / 4G · No speed limit",
        ],
      },
      {
        id: "SLT Zoom Prepaid 235",
        isp: "slt",
        ispLabel: "SLT",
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
        id: "Airtel TikTok 297 / 997",
        isp: "airtel",
        ispLabel: "Airtel",
        name: "Airtel TikTok 297 / 997",
        tag: "Popular",
        notes: ["Works with 297 / 997 package", "No speed limit"],
      },
      {
        id: "Airtel 135 / 260 YouTube",
        isp: "airtel",
        ispLabel: "Airtel",
        name: "Airtel 135 / 260 YouTube",
        notes: ["Works with 135 / 260 package", "No speed limit"],
      },
      {
        id: "Airtel Zoom 215",
        isp: "airtel",
        ispLabel: "Airtel",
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
        id: "Dialog SIM Video Conferencing 224 / 724",
        isp: "dialog",
        ispLabel: "Dialog",
        name: "Dialog SIM Video Conferencing 224 / 724",
        notes: [
          "Mobile SIM package (works with 724)",
          "No speed limit (test first; ISP may throttle)",
        ],
      },
      {
        id: "Dialog Zoom 298 / 724 (Router)",
        isp: "dialog",
        ispLabel: "Dialog",
        name: "Dialog Zoom 298 / 724 (Router)",
        tag: "Popular",
        notes: ["Dialog Router package (298 / 724)", "No speed limit"],
      },
      {
        id: "Dialog TikTok 297 / 997 (Mobile SIM)",
        isp: "dialog",
        ispLabel: "Dialog",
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
        id: "Hutch Zoom 224 / 494 / 794",
        isp: "hutch",
        ispLabel: "Hutch",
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
        id: "Mobitel Zoom (Android Only, IP Hunt)",
        isp: "mobitel",
        ispLabel: "Mobitel",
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

export function generatePaymentReference(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = "";
  for (let i = 0; i < bytes.length; i += 1) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return `PAY-${code}`;
}
