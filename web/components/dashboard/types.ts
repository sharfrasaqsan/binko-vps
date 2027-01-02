import type { Timestamp } from "firebase/firestore";

export const BYTES_PER_GB = 1024 ** 3;
export const STALE_THRESHOLD_MS = 30 * 60 * 1000;
export const EXPIRY_WARN_MS = 3 * 24 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const PERIOD_MS = 30 * DAY_MS;

export interface ClientRecord {
  id: string;
  uid?: string;
  name?: string;
  xuiName?: string;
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
  serverMissing?: boolean;
  updatedAt?: Timestamp | null;
}

export interface TimelinePeriod {
  index: number;
  periodNumber: number;
  status: "used" | "current" | "upcoming";
  startMs: number;
  endMs: number;
  limitBytes: number;
  usedBytes?: number;
  remainingBytes?: number;
}

export function formatGb(bytes: number): string {
  return `${(bytes / BYTES_PER_GB).toFixed(2)} GB`;
}

export function formatTimestamp(ms: number): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(ms));
}

export function formatShortDate(ms: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(ms));
}

export function formatExpiry(
  expiry: number | undefined,
  nowMs: number | null
): {
  label: string;
  isExpired: boolean;
} {
  if (expiry === undefined || expiry === 0) {
    return { label: "No expiry", isExpired: false };
  }
  if (expiry < 0) {
    return { label: "Starts on first use", isExpired: false };
  }
  const isExpired = nowMs !== null && expiry <= nowMs;
  return {
    label: formatTimestamp(expiry),
    isExpired,
  };
}

export function buildTimelinePeriods(params: {
  periodStart?: number;
  expiry?: number;
  nowMs: number | null;
  limitBytes: number;
  usedBytes: number;
  remainingBytes: number | null;
}): {
  periods: TimelinePeriod[];
  upcomingCount: number;
  upcomingTotalBytes: number;
  nextResetLabel: string | null;
} {
  const { periodStart, expiry, nowMs, limitBytes, usedBytes, remainingBytes } =
    params;

  if (!periodStart || periodStart <= 0 || !expiry || expiry <= periodStart) {
    return {
      periods: [],
      upcomingCount: 0,
      upcomingTotalBytes: 0,
      nextResetLabel: null,
    };
  }

  const totalPeriods = Math.max(
    1,
    Math.ceil((expiry - periodStart - 60_000) / PERIOD_MS)
  );
  const currentIdx =
    nowMs !== null && nowMs > periodStart
      ? Math.min(
          totalPeriods - 1,
          Math.floor((nowMs - periodStart) / PERIOD_MS)
        )
      : 0;

  const periods: TimelinePeriod[] = [];
  for (let i = 0; i < totalPeriods; i++) {
    const startMs = periodStart + i * PERIOD_MS;
    const endMs = Math.min(expiry, startMs + PERIOD_MS);
    const status: TimelinePeriod["status"] =
      i < currentIdx ? "used" : i === currentIdx ? "current" : "upcoming";

    periods.push({
      index: i,
      periodNumber: i + 1,
      status,
      startMs,
      endMs,
      limitBytes,
      usedBytes: status === "current" ? usedBytes : undefined,
      remainingBytes:
        status === "current" && remainingBytes !== null
          ? remainingBytes
          : undefined,
    });
  }

  const upcomingCount = Math.max(0, totalPeriods - 1 - currentIdx);
  const upcomingTotalBytes =
    limitBytes > 0 ? upcomingCount * limitBytes : 0;

  const nextResetMs = periodStart + (currentIdx + 1) * PERIOD_MS;
  const nextResetLabel =
    nextResetMs < expiry - 60_000 ? formatShortDate(nextResetMs) : null;

  return {
    periods,
    upcomingCount,
    upcomingTotalBytes,
    nextResetLabel,
  };
}
