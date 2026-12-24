/**
 * GET /api/leaderboard?type=players|teams&scope=global|weekly|monthly&game=<slug>&limit=<n>
 *
 * Every value is computed from verified + published match results.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { games } from "@/db/schema";
import { ok, readQuery } from "@/lib/http";
import { safePlain } from "@/lib/handler";
import { playerLeaderboard, teamLeaderboard } from "@/lib/stats";
import { tournamentStandings } from "@/lib/standings";
import { tournaments } from "@/db/schema";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  type: z.enum(["players", "teams"]).default("players"),
  scope: z.enum(["global", "weekly", "monthly"]).default("global"),
  game: z.string().max(80).optional(),
  tournament: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const GET = safePlain(async (req) => {
  const url = new URL(req.url);
  const query = readQuery(url, querySchema);

  let gameId: string | null = null;
  if (query.game) {
    const [game] = await db.select({ id: games.id }).from(games).where(eq(games.slug, query.game)).limit(1);
    gameId = game?.id ?? null;
  }

  if (query.tournament) {
    const [tournament] = await db
      .select({ id: tournaments.id, name: tournaments.name, slug: tournaments.slug, scoringConfig: tournaments.scoringConfig, standingsPublishedAt: tournaments.standingsPublishedAt })
      .from(tournaments)
      .where(eq(tournaments.id, query.tournament))
      .limit(1);
    if (!tournament) return ok({ type: "tournament", items: [], total: 0 });
    const items = await tournamentStandings(tournament.id);
    return ok({
      type: "tournament",
      tournament: { id: tournament.id, name: tournament.name, slug: tournament.slug, standingsPublishedAt: tournament.standingsPublishedAt },
      scoringConfig: tournament.scoringConfig,
      items: items.slice(0, query.limit),
      total: items.length,
      generatedAt: new Date().toISOString(),
    });
  }

  if (query.type === "teams") {
    const items = await teamLeaderboard({ gameId, limit: query.limit });
    return ok({ type: "teams", scope: query.scope, game: query.game ?? null, items, total: items.length, generatedAt: new Date().toISOString() });
  }

  const items = await playerLeaderboard({ scope: query.scope, gameId, limit: query.limit });
  return ok({ type: "players", scope: query.scope, game: query.game ?? null, items, total: items.length, generatedAt: new Date().toISOString() });
});
