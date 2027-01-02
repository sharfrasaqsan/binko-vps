export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

export interface RateLimitStore {
  check(
    key: string,
    limit: number,
    windowMs: number
  ): Promise<RateLimitResult>;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateBucket>();

function pruneExpired(now: number) {
  if (buckets.size < 500) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const vercelForwarded = request.headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = vercelForwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  return "unknown";
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  pruneExpired(now);

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= limit) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((existing.resetAt - now) / 1000)
    );
    return { allowed: false, retryAfterSec };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

export function createInMemoryRateLimitStore(): RateLimitStore {
  return {
    async check(key, limit, windowMs) {
      return checkRateLimit(key, limit, windowMs);
    },
  };
}

export function createUpstashRateLimitStore(
  restUrl: string,
  restToken: string
): RateLimitStore {
  const baseUrl = restUrl.replace(/\/+$/, "");

  return {
    async check(key, limit, windowMs) {
      const redisKey = `rl:${key}`;
      try {
        const res = await fetch(`${baseUrl}/pipeline`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${restToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify([
            ["INCR", redisKey],
            ["PTTL", redisKey],
          ]),
          signal: AbortSignal.timeout(3_000),
        });
        if (!res.ok) {
          return checkRateLimit(key, limit, windowMs);
        }
        const results = (await res.json()) as Array<{ result?: unknown }>;
        const count = Number(results?.[0]?.result ?? 0);
        let pttl = Number(results?.[1]?.result ?? -1);

        if (count === 1 || pttl < 0) {
          await fetch(`${baseUrl}/pexpire/${encodeURIComponent(redisKey)}/${Math.max(1, Math.floor(windowMs))}`, {
            method: "POST",
            headers: { Authorization: `Bearer ${restToken}` },
            signal: AbortSignal.timeout(3_000),
          }).catch(() => {});
          pttl = windowMs;
        }

        if (count > limit) {
          return {
            allowed: false,
            retryAfterSec: Math.max(1, Math.ceil(pttl / 1000)),
          };
        }
        return { allowed: true, retryAfterSec: 0 };
      } catch {
        return checkRateLimit(key, limit, windowMs);
      }
    },
  };
}

const inMemoryStore = createInMemoryRateLimitStore();
let cachedUpstashKey: string | null = null;
let cachedUpstashStore: RateLimitStore | null = null;

export function getDefaultRateLimitStore(): RateLimitStore {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return inMemoryStore;

  const cacheKey = `${url}:${token}`;
  if (cachedUpstashStore && cachedUpstashKey === cacheKey) {
    return cachedUpstashStore;
  }
  cachedUpstashKey = cacheKey;
  cachedUpstashStore = createUpstashRateLimitStore(url, token);
  return cachedUpstashStore;
}

export async function checkRateLimitAsync(
  key: string,
  limit: number,
  windowMs: number,
  store: RateLimitStore = getDefaultRateLimitStore()
): Promise<RateLimitResult> {
  return store.check(key, limit, windowMs);
}
