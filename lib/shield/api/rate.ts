import { db } from "@/lib/db";
import { log } from "@/lib/log";

/**
 * Per-address rate limits for the public API. The counters live in Postgres (the existing RateLimit table), so they hold
 * across serverless instances. If the database cannot be reached, each instance counts on its own instead of letting
 * everyone through. Limits are per network address; the docs explain how API keys would replace the address later.
 */

export type Window = { key: string; limit: number; windowSeconds: number };
export type Hit = { allowed: boolean; limit: number; remaining: number; resetSeconds: number };
export type Limiter = (w: Window) => Promise<Hit>;

/** What one address may do: a short burst limit and a daily limit. Each check can use AI and a bank lookup. */
export function windowsFor(ip: string): Window[] {
  return [
    { key: `shield-api:${ip}`, limit: 20, windowSeconds: 600 },
    { key: `shield-api-day:${ip}`, limit: 100, windowSeconds: 86_400 },
  ];
}

export const postgresLimiter: Limiter = async ({ key, limit, windowSeconds }) => {
  const rows = await db().$queryRaw<Array<{ count: number; windowStart: Date }>>`
    INSERT INTO "RateLimit" ("key", "windowStart", "count") VALUES (${key}, now(), 1)
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."windowStart" < now() - make_interval(secs => ${windowSeconds}) THEN 1 ELSE "RateLimit"."count" + 1 END,
      "windowStart" = CASE WHEN "RateLimit"."windowStart" < now() - make_interval(secs => ${windowSeconds}) THEN now() ELSE "RateLimit"."windowStart" END
    RETURNING "count", "windowStart"`;
  const row = rows[0];
  const count = row ? Number(row.count) : 1;
  const resetSeconds = row ? Math.max(1, Math.ceil((row.windowStart.getTime() + windowSeconds * 1000 - Date.now()) / 1000)) : windowSeconds;
  return { allowed: count <= limit, limit, remaining: Math.max(0, limit - count), resetSeconds };
};

const local = new Map<string, { count: number; startedAt: number }>();

export const memoryLimiter: Limiter = async ({ key, limit, windowSeconds }) => {
  const now = Date.now();
  if (local.size > 5_000) for (const [k, v] of local) if (now - v.startedAt > 86_400_000) local.delete(k);
  let entry = local.get(key);
  if (!entry || now - entry.startedAt >= windowSeconds * 1000) {
    entry = { count: 0, startedAt: now };
    local.set(key, entry);
  }
  entry.count += 1;
  const resetSeconds = Math.max(1, Math.ceil((entry.startedAt + windowSeconds * 1000 - now) / 1000));
  return { allowed: entry.count <= limit, limit, remaining: Math.max(0, limit - entry.count), resetSeconds };
};

/** The limiter the routes use: Postgres first, this instance's memory when Postgres fails. */
export const defaultLimiter: Limiter = async (w) => {
  try {
    return await postgresLimiter(w);
  } catch (err) {
    log.warn({ err: String(err) }, "shield api: rate limit store unavailable, counting in memory");
    return memoryLimiter(w);
  }
};

/** Counts one request against every window. Returns the first window that is full, or the tightest one that is not. */
export async function takeRequest(limiter: Limiter, ip: string): Promise<Hit> {
  let tightest: Hit | null = null;
  for (const w of windowsFor(ip)) {
    const hit = await limiter(w);
    if (!hit.allowed) return hit;
    if (!tightest || hit.remaining < tightest.remaining) tightest = hit;
  }
  return tightest as Hit;
}

export function rateHeaders(hit: Hit): Record<string, string> {
  return {
    "RateLimit-Limit": String(hit.limit),
    "RateLimit-Remaining": String(hit.remaining),
    "RateLimit-Reset": String(hit.resetSeconds),
    ...(hit.allowed ? {} : { "Retry-After": String(hit.resetSeconds) }),
  };
}

/** Test hook: forget this instance's counters. */
export function resetMemoryLimiter(): void {
  local.clear();
}
