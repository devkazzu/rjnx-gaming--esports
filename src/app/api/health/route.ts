import { db } from "@/db";
import { sql } from "drizzle-orm";
import { ensureReady, isMigrated } from "@/db/migrate";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";

/**
 * Health check used by the platform runtime and by uptime monitoring.
 * Verifies the database connection, migration state and baseline data.
 */
export async function GET() {
  const started = Date.now();
  try {
    await ensureReady();
    const [counts] = await db
      .execute<{ users: string; tournaments: string; matches: string }>(
        sql`SELECT (SELECT COUNT(*) FROM users)::text AS users,
                   (SELECT COUNT(*) FROM tournaments)::text AS tournaments,
                   (SELECT COUNT(*) FROM matches)::text AS matches`,
      )
      .then((r) => r.rows as [{ users: string; tournaments: string; matches: string }]);

    return Response.json({
      ok: true,
      service: "rjnx-gaming-esports-api",
      version: "1.0.0",
      environment: config.env,
      database: { connected: true, migrated: isMigrated(), users: Number(counts?.users ?? 0), tournaments: Number(counts?.tournaments ?? 0), matches: Number(counts?.matches ?? 0) },
      email: { provider: config.email.provider },
      push: { expoEnabled: config.push.expoEnabled },
      latencyMs: Date.now() - started,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "database unavailable", latencyMs: Date.now() - started },
      { status: 500 },
    );
  }
}
