import type { Timestamp } from "firebase/firestore";

export interface InboundDoc {
  id: number;
  name: string;
  displayName?: string;
  xuiRemark?: string;
  enable: boolean;
  protocol?: string;
  port?: number;
}

export interface PlanDoc {
  id: string;
  gb: number;
  prices: Record<string, number>;
  extraDevicePrice: number;
}

export type OrderStatus =
  | "pending"
  | "approved"
  | "processing"
  | "completed"
  | "rejected"
  | "failed";

export interface OrderDoc {
  id?: string;
  uid?: string;
  targetClientId?: string;
  inboundId?: number;
  planId?: string;
  months?: number;
  devices?: number;
  amount?: number;
  paymentReference?: string;
  status?: OrderStatus;
  error?: string;
  rejectionReason?: string;
  rejectedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
}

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

export const DURATIONS = [1, 2, 3] as const;

export function formatPlanCopy(
  gb: number,
  months: number
): {
  headline: string;
  subline: string | null;
} {
  const totalDays = months * 30;
  if (gb === 0) {
    return {
      headline: `Unlimited for ${totalDays} days`,
      subline: null,
    };
  }
  if (months === 1) {
    return {
      headline: `${gb} GB for 30 days`,
      subline: null,
    };
  }
  return {
    headline: `${gb} GB every 30 days`,
    subline: `${gb * months} GB total over ${totalDays} days`,
  };
}

export function inferPlanGb(planId: string | undefined): number | null {
  if (!planId) return null;
  if (planId === "unlimited") return 0;
  const match = planId.match(/^p(\d+)$/i);
  if (match) return Number(match[1]);
  return null;
}

export function formatPlanName(planId: string | undefined, gb?: number): string {
  const resolvedGb = typeof gb === "number" ? gb : inferPlanGb(planId);
  if (resolvedGb === 0) return "Unlimited";
  if (typeof resolvedGb === "number") return `${resolvedGb} GB / 30 days`;
  return planId ?? "Plan";
}

export function formatConnectionsLabel(devices?: number): string {
  if (devices === 0) return "Unlimited connections";
  if (typeof devices === "number" && Number.isInteger(devices) && devices > 1) {
    return `${devices} connections`;
  }
  return "1 connection";
}

export function formatOrderSummary(
  planId: string | undefined,
  months: number | undefined,
  devices: number | undefined,
  gb?: number
): string {
  const resolvedGb = typeof gb === "number" ? gb : inferPlanGb(planId);
  const connText = formatConnectionsLabel(devices);

  if (typeof resolvedGb === "number" && typeof months === "number" && months >= 1) {
    const copy = formatPlanCopy(resolvedGb, months);
    return copy.subline
      ? `${copy.headline} (${copy.subline}) · ${connText}`
      : `${copy.headline} · ${connText}`;
  }

  const parts: string[] = [formatPlanName(planId, gb)];
  if (typeof months === "number") {
    parts.push(`${months} ${months === 1 ? "month" : "months"}`);
  }
  parts.push(connText);
  return parts.join(" · ");
}

export function computeOrderTotal(
  plan: PlanDoc | null,
  months: 1 | 2 | 3,
  devices: 1 | 2 | 3
): number | undefined {
  if (!plan) return undefined;
  const basePrice = plan.prices[String(months)];
  if (typeof basePrice !== "number") return undefined;
  return basePrice + (devices === 3 ? plan.extraDevicePrice * months : 0);
}
