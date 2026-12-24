/**
 * GET  /api/results — verification queue for staff, own submissions for players.
 * POST /api/results — review or publish a result (staff, permission checked in lib/results).
 */
import { z } from "zod";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matchResults, matches, profiles, tournaments } from "@/db/schema";
import { forbidden, ok, readBody, readQuery } from "@/lib/http";
import { safePlain } from "@/lib/handler";
import { can, getSessionUser, PERMISSIONS } from "@/lib/rbac";
import { listQuerySchema, reviewResultSchema } from "@/lib/validation";
import { publishResult, reviewResult } from "@/lib/results";

export const dynamic = "force-dynamic";

const querySchema = listQuerySchema.extend({
  matchId: z.string().uuid().optional(),
  mine: z.enum(["true", "false"]).optional(),
});

export const GET = safePlain(async (req) => {
  const url = new URL(req.url);
  const query = readQuery(url, querySchema);
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to view results");

  const conditions = [];
  if (query.status) conditions.push(eq(matchResults.status, query.status));
  else if (can(actor, PERMISSIONS.RESULT_REVIEW)) conditions.push(inArray(matchResults.status, ["submitted", "verified", "published"]));
  if (query.matchId) conditions.push(eq(matchResults.matchId, query.matchId));
  if (query.mine === "true" || !can(actor, PERMISSIONS.RESULT_REVIEW)) {
    conditions.push(eq(matchResults.submittedBy, actor.id));
  }

  const where = conditions.length ? and(...conditions) : undefined;
  const totalRows = await db.select({ n: sql<number>`COUNT(*)::int` }).from(matchResults).where(where);
  const rows = await db
    .select({
      id: matchResults.id,
      matchId: matchResults.matchId,
      status: matchResults.status,
      submittedAs: matchResults.submittedAs,
      submittedAt: matchResults.createdAt,
      reviewedAt: matchResults.reviewedAt,
      publishedAt: matchResults.publishedAt,
      summary: matchResults.summary,
      reviewNotes: matchResults.reviewNotes,
      evidenceCount: matchResults.evidenceCount,
      scores: matchResults.scores,
      winnerUserId: matchResults.winnerUserId,
      winnerTeamId: matchResults.winnerTeamId,
      matchName: matches.name,
      matchCode: matches.matchCode,
      matchStatus: matches.status,
      scheduledAt: matches.scheduledAt,
      tournamentName: tournaments.name,
      submittedByUsername: profiles.username,

    })
    .from(matchResults)
    .innerJoin(matches, eq(matches.id, matchResults.matchId))
    .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
    .leftJoin(profiles, eq(profiles.userId, matchResults.submittedBy))
    .where(where)
    .orderBy(desc(matchResults.createdAt))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit);

  const pendingCount = await db
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(matchResults)
    .where(eq(matchResults.status, "submitted"));

  return ok({
    items: rows,
    total: Number(totalRows[0]?.n ?? 0),
    pendingReview: Number(pendingCount[0]?.n ?? 0),
    page: query.page,
    limit: query.limit,
    canReview: can(actor, PERMISSIONS.RESULT_REVIEW),
    canPublish: can(actor, PERMISSIONS.RESULT_PUBLISH),
  });
});

export const POST = safePlain(async (req) => {
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to review results");
  const input = await readBody(req, reviewResultSchema);

  if (input.decision === "published") {
    const result = await publishResult({ resultId: input.resultId, actor, notes: input.notes ?? undefined });
    return ok(result);
  }
  const status = await reviewResult({ resultId: input.resultId, actor, decision: input.decision, notes: input.notes ?? undefined });
  return ok({ resultId: input.resultId, status });
});

