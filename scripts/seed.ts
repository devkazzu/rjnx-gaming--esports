/**
 * CLI seed:  npx tsx scripts/seed.ts
 * Runs migrations, then seeds baseline data when the database is empty.
 * Force a re-seed on a scratch database with: SEED_FORCE=1 npx tsx scripts/seed.ts
 */
import "dotenv/config";
import { sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { closePool, runMigrations } from "@/db/migrate";
import { ensureSeed, seed } from "@/db/seed";

const ORDERED_TABLES = [
  "result_evidence", "result_revisions", "match_results", "disputes", "match_participants", "matches",
  "tournament_registrations", "tournaments", "team_invitations", "team_members", "notifications",
  "notification_devices", "player_achievements", "audit_logs", "reports", "email_outbox",
  "user_roles", "role_permissions", "sessions", "profiles", "teams", "users", "roles", "permissions",
  "games", "achievements", "news", "announcements", "banners", "faqs", "pages", "app_settings", "rate_limits",
];

async function main() {
  await runMigrations();
  if (process.env.SEED_FORCE === "1") {
    if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production") {
      throw new Error("SEED_FORCE=1 truncates every table and is refused in production");
    }
    console.log("[rjnx:seed] SEED_FORCE=1 — truncating seeded tables");
    for (const table of ORDERED_TABLES) {
      try {
        await db.execute(sql.raw(`TRUNCATE TABLE "${table}" RESTART IDENTITY CASCADE`));
      } catch {
        /* table may not exist yet */
      }
    }
    await seed();
    console.log("[rjnx:seed] re-seeded");
  } else {
    const result = await ensureSeed();
    console.log(result.seeded ? "[rjnx:seed] baseline data created" : "[rjnx:seed] database already populated — nothing to do");
  }
  await pool.end();
  await closePool().catch(() => undefined);
}

main().catch(async (error) => {
  console.error("[rjnx:seed] failed", error);
  await pool.end().catch(() => undefined);
  process.exit(1);
});
