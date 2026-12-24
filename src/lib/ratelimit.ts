/**
 * Database backed sliding window rate limiter. Works across serverless
 * instances (unlike in-memory limiters) and survives restarts.
 */
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { rateLimits } from "@/db/schema";

const memory = new Map<string, { count: number; resetAt: number }>();

export type RateLimitResult = {
  ok: boolean;
  remaining: number;
  resetAt: number;
  message: string;
};

export async function checkRateLimit(key: string, limit: number, windowSeconds = 60): Promise<RateLimitResult> {
  const now = Date.now();
  const resetAt = now + windowSeconds * 1000;

  if (process.env.RATE_LIMIT_DRIVER === "memory") {
    const entry = memory.get(key);
    if (!entry || entry.resetAt < now) {
      memory.set(key, { count: 1, resetAt });
      return { ok: true, remaining: limit - 1, resetAt, message: "" };
    }
    entry.count += 1;
    const allowed = entry.count <= limit;
    return {
      ok: allowed,
      remaining: Math.max(0, limit - entry.count),
      resetAt: entry.resetAt,
      message: allowed ? "" : `Rate limit exceeded. Retry in ${Math.ceil((entry.resetAt - now) / 1000)}s.`,
    };
  }

  try {
    await db
      .insert(rateLimits)
      .values({ key, count: 1, windowStart: new Date(now) })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          count: sql`CASE WHEN ${rateLimits.windowStart} < ${new Date(now - windowSeconds * 1000)}::timestamptz THEN 1 ELSE ${rateLimits.count} + 1 END`,
          windowStart: sql`CASE WHEN ${rateLimits.windowStart} < ${new Date(now - windowSeconds * 1000)}::timestamptz THEN ${new Date(now)}::timestamptz ELSE ${rateLimits.windowStart} END`,
        },
      });

    const [row] = await db
      .select({ count: rateLimits.count, windowStart: rateLimits.windowStart, blockedUntil: rateLimits.blockedUntil })
      .from(rateLimits)
      .where(sql`${rateLimits.key} = ${key}`)
      .limit(1);

    if (!row) return { ok: true, remaining: limit, resetAt, message: "" };
    if (row.blockedUntil && row.blockedUntil.getTime() > now) {
      return {
        ok: false,
        remaining: 0,
        resetAt: row.blockedUntil.getTime(),
        message: `Temporarily blocked. Retry in ${Math.ceil((row.blockedUntil.getTime() - now) / 1000)}s.`,
      };
    }
    const allowed = row.count <= limit;
    return {
      ok: allowed,
      remaining: Math.max(0, limit - row.count),
      resetAt: row.windowStart.getTime() + windowSeconds * 1000,
      message: allowed ? "" : `Rate limit exceeded. Retry in ${Math.ceil((row.windowStart.getTime() + windowSeconds * 1000 - now) / 1000)}s.`,
    };
  } catch (error) {
    // Fail open for availability, but log loudly for the ops team.
    console.error("[rjnx:ratelimit] falling back to permissive mode", error);
    return { ok: true, remaining: limit, resetAt, message: "" };
  }
}

export async function blockKey(key: string, minutes: number) {
  await db
    .insert(rateLimits)
    .values({ key, count: 0, windowStart: new Date(), blockedUntil: new Date(Date.now() + minutes * 60_000) })
    .onConflictDoUpdate({ target: rateLimits.key, set: { blockedUntil: new Date(Date.now() + minutes * 60_000) } });
}
