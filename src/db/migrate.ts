/**
 * Idempotent migration runner.
 *
 * Tracks applied migrations in a `_rjnx_migrations` table and executes pending
 * statements one by one. Safe to call on every server boot (see
 * `src/instrumentation.ts`) and from `scripts/migrate.ts`.
 */
import { sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { migrations } from "./migrations";

const TRACK_TABLE = "_rjnx_migrations";

let inflight: Promise<string[]> | null = null;
let migrated = false;

export function isMigrated() {
  return migrated;
}

export async function runMigrations(): Promise<string[]> {
  if (migrated) return [];
  if (inflight) return inflight;

  inflight = (async () => {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "${sql.raw(TRACK_TABLE)}" (
        id varchar(200) PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const appliedRows = await db.execute<{ id: string }>(
      sql`SELECT id FROM "${sql.raw(TRACK_TABLE)}" ORDER BY id`,
    );
    const rows = (appliedRows.rows ?? []) as { id: string }[];
    const applied = new Set(rows.map((r) => r.id));

    const freshlyApplied: string[] = [];
    for (const migration of migrations) {
      if (applied.has(migration.id)) continue;
      for (const statement of migration.statements) {
        try {
          await db.execute(sql.raw(statement));
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          // Tolerate re-runs against a database created with `drizzle-kit push`
          // before the tracking table existed.
          if (!/already exists/i.test(message)) {
            throw new Error(`Migration ${migration.id} failed: ${message}`);
          }
        }
      }
      await db.execute(
        sql`INSERT INTO "${sql.raw(TRACK_TABLE)}" (id) VALUES (${migration.id}) ON CONFLICT (id) DO NOTHING`,
      );
      freshlyApplied.push(migration.id);
    }
    migrated = true;
    return freshlyApplied;
  })();

  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

/** Ensures schema + baseline data exist. Called at boot and by the health check. */
export async function ensureReady(): Promise<void> {
  await runMigrations();
  const { ensureSeed } = await import("./seed");
  await ensureSeed();
}

export async function closePool() {
  await pool.end();
}
