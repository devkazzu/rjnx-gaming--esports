/**
 * CLI migration runner:  npx tsx scripts/migrate.ts
 * Applies every pending SQL migration from src/db/migrations.ts.
 */
import "dotenv/config";
import { closePool, runMigrations } from "@/db/migrate";

async function main() {
  const applied = await runMigrations();
  console.log(`[rjnx:migrate] applied ${applied.length} migration(s)${applied.length ? `: ${applied.join(", ")}` : " (database up to date)"}`);
  await closePool();
}

main().catch(async (error) => {
  console.error("[rjnx:migrate] failed", error);
  await closePool();
  process.exit(1);
});
