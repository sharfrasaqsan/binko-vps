import type { Timestamp } from "firebase/firestore";

export interface AdminOrderDoc {
  id: string;
  uid?: string;
  targetClientId?: string;
  targetXuiName?: string;
  clientId?: string;
  clientExpiry?: number;
  inboundId?: number;
  inboundName?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  planId?: string;
  planGb?: number;
  months?: number;
  devices?: number;
  amount?: number;
  isPersonal?: boolean;
  paymentReference?: string;
  slipPublicId?: string;
  status?: string;
  error?: string;
  rejectionReason?: string;
  rejectedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  completedAt?: Timestamp | null;
}

export interface AdminClientDoc {
  id: string;
  uid?: string;
  name?: string;
  email?: string;
  phone?: string;
  xuiName?: string;
  inboundId?: number;
  v2rayUrl?: string;
  planId?: string;
  devices?: number;
  connectedIps?: string[];
  connectedIpCount?: number;
  upload?: number;
  download?: number;
  limit?: number;
  expiry?: number;
  periodStart?: number;
  manualOverride?: boolean;
  serverMissing?: boolean;
  updatedAt?: Timestamp | null;
}

export type LeadStatus = "new" | "contacted" | "trial" | "converted" | "lost";

export interface LeadDoc {
  id: string;
  name: string;
  contact: string;
  source: string;
  status: LeadStatus;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type TicketStatus = "open" | "in_progress" | "resolved" | "closed";
export type TicketPriority = "low" | "normal" | "high";
export type TicketCategory = "connection" | "billing" | "account" | "other";

export interface TicketDoc {
  id: string;
  uid: string;
  customerName: string;
  customerEmail: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  lastMessageAt?: Timestamp | null;
  lastMessageBy: "client" | "admin";
}

export interface TicketMessageDoc {
  id: string;
  senderUid: string;
  senderName: string;
  senderRole: "client" | "admin";
  body: string;
  createdAt?: Timestamp | null;
}

export interface ServerBandwidthDoc {
  month?: string;
  usedBytes?: number;
  lastRawTotalBytes?: number;
  updatedAt?: Timestamp | null;
}

export function formatAdminDate(ts: Timestamp | null | undefined): string {
  if (!ts || typeof ts.toMillis !== "function") return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(ts.toMillis()));
}

export function formatAdminMsDate(ms: number | undefined): string {
  if (!ms) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
  }).format(new Date(ms));
}

export function formatBytesGb(bytes: number): string {
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

export function formatExpiryCountdown(
  expiryMs: number | undefined | null,
  nowMs: number
): string | null {
  if (!expiryMs || expiryMs <= 0 || !nowMs || nowMs <= 0) return null;
  const diffMs = expiryMs - nowMs;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const HOUR_MS = 60 * 60 * 1000;
  const MIN_MS = 60 * 1000;

  if (diffMs <= 0) {
    const absMs = Math.abs(diffMs);
    const daysAgo = Math.floor(absMs / DAY_MS);
    const hoursAgo = Math.floor((absMs % DAY_MS) / HOUR_MS);
    if (daysAgo > 0) return `Expired ${daysAgo}d ${hoursAgo}h ago`;
    if (hoursAgo > 0) return `Expired ${hoursAgo}h ago`;
    return "Expired just now";
  }

  const days = Math.floor(diffMs / DAY_MS);
  const hours = Math.floor((diffMs % DAY_MS) / HOUR_MS);
  const mins = Math.floor((diffMs % HOUR_MS) / MIN_MS);
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}
