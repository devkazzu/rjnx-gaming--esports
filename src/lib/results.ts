/**
 * Match result verification workflow.
 *
 *  1. player / manager submits result (+ screenshot evidence)
 *  2. staff reviews -> verified | rejected (full revision history kept)
 *  3. verified result is published -> match closed, stats recomputed from real
 *     data, global ranks rebuilt, achievements evaluated, players notified.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  matchEvents,
  matchParticipants,
  matchResults,
  matches,
  profiles,
  resultEvidence,
  resultRevisions,
  tournaments,
  userRoles,
  roles,
  users,
} from "@/db/schema";
import { audit } from "./audit";
import { badRequest, conflict, forbidden, notFound } from "./http";
import { notify } from "./notify";
import { evaluateAchievements, recalcPlayer, recalcTeam, recomputeGlobalRanks } from "./stats";
import { can, PERMISSIONS, ROLE_KEYS, type SessionUser } from "./rbac";
import { checksum } from "./crypto";
import { config } from "./config";

export type ScoreEntry = {
  slot: number;
  userId?: string | null;
  teamId?: string | null;
  score: number;
  kills?: number;
  placement?: number | null;
};

async function loadMatch(matchId: string) {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) throw notFound("Match not found");
  return match;
}

async function nextRevision(resultId: string) {
  const rows = await db
    .select({ revisionNumber: resultRevisions.revisionNumber })
    .from(resultRevisions)
    .where(eq(resultRevisions.resultId, resultId))
    .orderBy(desc(resultRevisions.revisionNumber))
    .limit(1);
  return (rows[0]?.revisionNumber ?? 0) + 1;
}

async function addTimeline(matchId: string, type: string, title: string, description: string, actorId?: string | null) {
  const [row] = await db
    .select({ n: sql<number>`COALESCE(MAX(${matchEvents.sequence}),0)::int` })
    .from(matchEvents)
    .where(eq(matchEvents.matchId, matchId));
  await db.insert(matchEvents).values({
    matchId,
    sequence: Number(row?.n ?? 0) + 1,
    type,
    title,
    description,
    actorId: actorId ?? null,
  });
}

export async function submitResult(input: {
  matchId: string;
  actor: SessionUser;
  scores: ScoreEntry[];
  summary?: string;
  evidence?: Array<{ fileName: string; mimeType: string; dataBase64: string; note?: string | null }>;
}) {
  const match = await loadMatch(input.matchId);
  if (match.status === "completed") throw conflict("This match is already completed");

  const isStaffSubmitter = can(input.actor, PERMISSIONS.RESULT_REVIEW);
  const isParticipant = await isActorParticipant(match.id, input.actor);
  if (!isStaffSubmitter && !isParticipant) {
    throw forbidden("Only approved participants or tournament staff can submit results");
  }
  if (!can(input.actor, PERMISSIONS.RESULT_SUBMIT) && !isStaffSubmitter) {
    throw forbidden("Your account cannot submit results");
  }

  const participants = await db.select().from(matchParticipants).where(eq(matchParticipants.matchId, match.id));
  if (participants.length === 0) throw badRequest("Match has no participants yet");

  const winner = resolveWinner(input.scores, participants);

  return db.transaction(async (tx) => {
    await tx.update(matchResults).set({ isCurrent: false }).where(eq(matchResults.matchId, match.id));

    const [result] = await tx
      .insert(matchResults)
      .values({
        matchId: match.id,
        submittedBy: input.actor.id,
        submittedAs: isStaffSubmitter ? "staff" : "player",
        winnerUserId: winner.userId,
        winnerTeamId: winner.teamId,
        scores: input.scores,
        summary: input.summary ?? null,
        status: "submitted",
        isCurrent: true,
        evidenceCount: input.evidence?.length ?? 0,
      })
      .returning({ id: matchResults.id });

    await tx.insert(resultRevisions).values({
      resultId: result.id,
      revisionNumber: 1,
      action: "submitted",
      payload: { scores: input.scores, summary: input.summary ?? null },
      notes: `Submitted by ${input.actor.profile?.username ?? input.actor.email}`,
      actorId: input.actor.id,
    });

    for (const participant of participants) {
      const entry = input.scores.find((s) => s.slot === participant.slot);
      if (!entry) continue;
      await tx
        .update(matchParticipants)
        .set({ score: entry.score, kills: entry.kills ?? participant.kills, placement: entry.placement ?? participant.placement })
        .where(eq(matchParticipants.id, participant.id));
    }

    if (input.evidence?.length) {
      for (const file of input.evidence) {
        const allowed: readonly string[] = config.security.allowedEvidenceMimeTypes;
        if (!allowed.includes(file.mimeType)) {
          throw badRequest(`Unsupported evidence type ${file.mimeType}. Allowed: PNG, JPEG, WEBP`);
        }
        const sizeBytes = Math.round((file.dataBase64.length * 3) / 4);
        if (sizeBytes > config.security.maxEvidenceBytes) {
          throw badRequest(`Evidence ${file.fileName} exceeds the ${Math.round(config.security.maxEvidenceBytes / 1024 / 1024)}MB limit`);
        }
        await tx.insert(resultEvidence).values({
          resultId: result.id,
          matchId: match.id,
          uploadedBy: input.actor.id,
          fileName: file.fileName.slice(0, 200),
          mimeType: file.mimeType,
          sizeBytes,
          checksum: checksum(file.dataBase64),
          note: file.note ?? null,
          dataBase64: file.dataBase64,
          storageBackend: config.storage.backend,
        });
      }
    }

    await tx
      .update(matches)
      .set({ resultStatus: "submitted", status: match.status === "live" ? "awaiting_results" : match.status, updatedAt: new Date() })
      .where(eq(matches.id, match.id));

    return result.id;
  }).then(async (resultId) => {
    await audit({
      actorId: input.actor.id,
      actorEmail: input.actor.email,
      action: "result.submitted",
      entity: "match_result",
      entityId: resultId,
      meta: { matchId: match.id, matchCode: match.matchCode, scores: input.scores },
    });

    await addTimeline(match.id, "result_submitted", "Result submitted", `${input.actor.profile?.username ?? "A competitor"} submitted a scoreline for verification.`, input.actor.id);

    const reviewers = await db
      .selectDistinct({ userId: userRoles.userId })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(inArray(roles.key, [ROLE_KEYS.ADMIN, ROLE_KEYS.SUPER_ADMIN, ROLE_KEYS.MODERATOR, ROLE_KEYS.TOURNAMENT_MANAGER]));
    for (const reviewer of reviewers) {
      if (!reviewer.userId) continue;
      await notify({
        userId: reviewer.userId,
        type: "result_submitted",
        title: `Result submitted: ${match.name}`,
        body: `${input.actor.profile?.username ?? "A competitor"} submitted a result for ${match.matchCode}. Review required.`,
        link: `/admin/results?match=${match.id}`,
      });
    }
    return resultId;
  });
}

function resolveWinner(
  scores: ScoreEntry[],
  participants: Array<{ id: string; slot: number; userId: string | null; teamId: string | null }>,
) {
  const ranked = [...scores].sort((a, b) => {
    if (a.placement && b.placement) return a.placement - b.placement;
    return b.score - a.score;
  });
  const top = ranked[0];
  const participant = participants.find((p) => p.slot === top?.slot);
  const explicit = ranked.find((r) => r.placement === 1) ?? top;
  const explicitParticipant = participants.find((p) => p.slot === explicit?.slot);
  return {
    userId: explicitParticipant?.userId ?? participant?.userId ?? null,
    teamId: explicitParticipant?.teamId ?? participant?.teamId ?? null,
  };
}

async function isActorParticipant(matchId: string, actor: SessionUser) {
  const rows = await db
    .select({ id: matchParticipants.id })
    .from(matchParticipants)
    .where(and(eq(matchParticipants.matchId, matchId), eq(matchParticipants.userId, actor.id)))
    .limit(1);
  return rows.length > 0;
}

export async function reviewResult(input: {
  resultId: string;
  actor: SessionUser;
  decision: "verified" | "rejected";
  notes?: string;
}) {
  if (!can(input.actor, PERMISSIONS.RESULT_REVIEW)) throw forbidden("Result review permission required");
  const [result] = await db.select().from(matchResults).where(eq(matchResults.id, input.resultId)).limit(1);
  if (!result) throw notFound("Result not found");
  if (result.status === "published") throw conflict("Result already published");

  const status = input.decision === "verified" ? "verified" : "rejected";

  await db.transaction(async (tx) => {
    await tx
      .update(matchResults)
      .set({
        status,
        reviewedBy: input.actor.id,
        reviewedAt: new Date(),
        reviewNotes: input.notes ?? null,
        updatedAt: new Date(),
      })
      .where(eq(matchResults.id, result.id));

    await tx.insert(resultRevisions).values({
      resultId: result.id,
      revisionNumber: await nextRevision(result.id),
      action: status,
      payload: { status, notes: input.notes ?? null },
      notes: input.notes ?? null,
      actorId: input.actor.id,
    });

    await tx
      .update(matches)
      .set({
        resultStatus: status === "verified" ? "verified" : "rejected",
        status: status === "rejected" ? "awaiting_results" : matches.status,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, result.matchId));
  });

  await audit({
    actorId: input.actor.id,
    actorEmail: input.actor.email,
    action: `result.${status}`,
    entity: "match_result",
    entityId: result.id,
    severity: status === "rejected" ? "warning" : "info",
    meta: { matchId: result.matchId, notes: input.notes ?? null },
  });

  await addTimeline(result.matchId, status, status === "verified" ? "Result verified" : "Result rejected", input.notes ?? `Referee decision: ${status}.`, input.actor.id);

  if (result.submittedBy) {
    await notify({
      userId: result.submittedBy,
      type: status === "verified" ? "result_verified" : "result_rejected",
      title: status === "verified" ? "Your result was verified" : "Your result was rejected",
      body:
        status === "verified"
          ? "A referee verified your submission. It will be published to the leaderboard shortly."
          : `Rejected by staff. ${input.notes ?? "Please review the match rules and resubmit."}`,
      link: `/dashboard/matches`,
    });
  }
  return status;
}

export async function publishResult(input: { resultId: string; actor: SessionUser; notes?: string }) {
  if (!can(input.actor, PERMISSIONS.RESULT_PUBLISH)) throw forbidden("Result publish permission required");
  const [result] = await db.select().from(matchResults).where(eq(matchResults.id, input.resultId)).limit(1);
  if (!result) throw notFound("Result not found");
  if (result.status !== "verified") throw conflict("Only verified results can be published");

  const [match] = await db.select().from(matches).where(eq(matches.id, result.matchId)).limit(1);
  if (!match) throw notFound("Match not found");

  const participants = await db.select().from(matchParticipants).where(eq(matchParticipants.matchId, match.id));
  const affectedUsers = participants.map((p) => p.userId).filter((v): v is string => Boolean(v));
  const affectedTeams = participants.map((p) => p.teamId).filter((v): v is string => Boolean(v));

  await db.transaction(async (tx) => {
    await tx
      .update(matchResults)
      .set({ status: "published", publishedAt: new Date(), updatedAt: new Date() })
      .where(eq(matchResults.id, result.id));

    await tx.insert(resultRevisions).values({
      resultId: result.id,
      revisionNumber: await nextRevision(result.id),
      action: "published",
      payload: { publishedAt: new Date().toISOString(), notes: input.notes ?? null },
      notes: input.notes ?? null,
      actorId: input.actor.id,
    });

    await tx
      .update(matches)
      .set({ status: "completed", resultStatus: "published", completedAt: new Date(), updatedAt: new Date() })
      .where(eq(matches.id, match.id));

    if (match.tournamentId) {
      const remaining = await tx
        .select({ id: matches.id })
        .from(matches)
        .where(and(eq(matches.tournamentId, match.tournamentId), inArray(matches.status, ["scheduled", "live", "awaiting_results", "disputed"])))
        .limit(1);
      if (remaining.length === 0) {
        await tx.update(tournaments).set({ status: "completed", updatedAt: new Date() }).where(eq(tournaments.id, match.tournamentId));
      }
    }
  });

  await addTimeline(match.id, "published", "Result published", "Statistics, global ranks and achievements recomputed from this verified result.", input.actor.id);

  // Post-publish recalculation: real aggregates, ranks, achievements, notifications.
  for (const userId of affectedUsers) {
    await recalcPlayer(userId);
    await evaluateAchievements(userId);
  }
  for (const teamId of [...new Set(affectedTeams)]) await recalcTeam(teamId);
  await recomputeGlobalRanks();
  for (const userId of affectedUsers) await evaluateAchievements(userId);

  await audit({
    actorId: input.actor.id,
    actorEmail: input.actor.email,
    action: "result.published",
    entity: "match_result",
    entityId: result.id,
    meta: { matchId: match.id, matchCode: match.matchCode, affectedPlayers: affectedUsers.length },
  });

  for (const userId of affectedUsers) {
    await notify({
      userId,
      type: "result_published",
      title: `Result published: ${match.name}`,
      body: `Your ${match.matchCode} result is now official and the leaderboard has been updated.`,
      link: "/dashboard/matches",
    });
  }

  return { published: true, affectedPlayers: affectedUsers.length };
}

export async function listResultRevisions(resultId: string) {
  return db
    .select()
    .from(resultRevisions)
    .where(eq(resultRevisions.resultId, resultId))
    .orderBy(desc(resultRevisions.createdAt));
}

export async function canViewEvidence(actor: SessionUser | null) {
  return Boolean(actor && (can(actor, PERMISSIONS.RESULT_REVIEW) || can(actor, PERMISSIONS.RESULT_SUBMIT)));
}

export { loadMatch };
