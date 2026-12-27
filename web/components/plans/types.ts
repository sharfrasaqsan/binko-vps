import type { Timestamp } from "firebase/firestore";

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
  uid?: string;
  planId?: string;
  months?: number;
  devices?: number;
  amount?: number;
  status?: OrderStatus;
  error?: string;
  createdAt?: Timestamp | null;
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
      headline: "Unlimited",
      subline: `${totalDays} days`,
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

export function computeOrderTotal(
  plan: PlanDoc | null,
  months: 1 | 2 | 3,
  devices: 1 | 2
): number | undefined {
  if (!plan) return undefined;
  const basePrice = plan.prices[String(months)];
  if (typeof basePrice !== "number") return undefined;
  return basePrice + (devices === 2 ? plan.extraDevicePrice * months : 0);
}
