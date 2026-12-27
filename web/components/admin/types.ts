import type { Timestamp } from "firebase/firestore";

export interface AdminOrderDoc {
  id: string;
  uid?: string;
  customerName?: string;
  customerEmail?: string;
  planId?: string;
  months?: number;
  devices?: number;
  amount?: number;
  slipPublicId?: string;
  status?: string;
  error?: string;
  createdAt?: Timestamp | null;
  completedAt?: Timestamp | null;
}

export function formatAdminDate(ts: Timestamp | null | undefined): string {
  if (!ts || typeof ts.toMillis !== "function") return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(ts.toMillis()));
}
