/**
 * GET  /api/results/:id            full submission, revision history, evidence metadata
 * POST /api/results/:id/review     verify | reject (result.review)
 * POST /api/results/:id/publish    publish verified result (result.publish)
 */
import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matchResults, matches, profiles, resultEvidence, resultRevisions, users } from "@/db/schema";
import { badRequest, forbidden, notFound, ok, readBody } from "@/lib/http";
import { safe } from "@/lib/handler";
import { can, getSessionUser, isMatchParticipant, PERMISSIONS } from "@/lib/rbac";
import { publishResult, reviewResult } from "@/lib/results";
import { reviewResultSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
type Params = { rest: string[] };

async function load(id: string) {
  const [row] = await db.select().from(matchResults).where(eq(matchResults.id, id)).limit(1);
  if (!row) throw notFound("Result not found");
  return row;
}

export const GET = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const result = await load(rest[0]);
  const actor = await getSessionUser();
  const staff = can(actor, PERMISSIONS.RESULT_REVIEW);
  const participant = actor ? await isMatchParticipant(result.matchId, actor) : false;
  if (!staff && !participant && result.submittedBy !== actor?.id && result.status !== "published") {
    throw forbidden("This submission is restricted");
  }

  const [match] = await db.select().from(matches).where(eq(matches.id, result.matchId)).limit(1);
  const revisions = await db
    .select({
      id: resultRevisions.id,
      revisionNumber: resultRevisions.revisionNumber,
      action: resultRevisions.action,
      notes: resultRevisions.notes,
      createdAt: resultRevisions.createdAt,
      actorEmail: users.email,
      actorUsername: profiles.username,
    })
    .from(resultRevisions)
    .leftJoin(users, eq(users.id, resultRevisions.actorId))
    .leftJoin(profiles, eq(profiles.userId, resultRevisions.actorId))
    .where(eq(resultRevisions.resultId, result.id))
    .orderBy(desc(resultRevisions.createdAt));

  const evidence = await db
    .select({
      id: resultEvidence.id,
      fileName: resultEvidence.fileName,
      mimeType: resultEvidence.mimeType,
      sizeBytes: resultEvidence.sizeBytes,
      note: resultEvidence.note,
      createdAt: resultEvidence.createdAt,
    })
    .from(resultEvidence)
    .where(eq(resultEvidence.resultId, result.id))
    .orderBy(desc(resultEvidence.createdAt));

  const participants = await db
    .select({
      slot: matchParticipants.slot,
      score: matchParticipants.score,
      kills: matchParticipants.kills,
      placement: matchParticipants.placement,
      username: profiles.username,
      ign: matchParticipants.ign,
      userId: matchParticipants.userId,
    })
    .from(matchParticipants)
    .leftJoin(profiles, eq(profiles.userId, matchParticipants.userId))
    .where(eq(matchParticipants.matchId, result.matchId));

  return ok({ result, match: { id: match?.id, name: match?.name, matchCode: match?.matchCode, status: match?.status }, revisions, evidence, participants });
});

export const POST = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const resultId = rest[0];
  const action = rest[1];
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to review results");

  if (action === "review") {
    const input = await readBody(req, reviewResultSchema.omit({ resultId: true }));
    if (input.decision === "published") throw badRequest("Use the publish action to publish a result");
    const status = await reviewResult({ resultId, actor, decision: input.decision, notes: input.notes ?? undefined });
    return ok({ resultId, status });
  }

  if (action === "publish") {
    const input = await readBody(req, z.object({ notes: z.string().max(1000).optional() }));
    const result = await publishResult({ resultId, actor, notes: input.notes });
    return ok(result);
  }

  throw badRequest(`Unknown result action: ${action ?? "(none)"}`);
});
