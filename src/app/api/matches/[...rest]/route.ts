/**
 * Match Center API.
 *
 * GET    /api/matches/:id                 match detail, participants, published result
 * GET    /api/matches/:id/room            PRIVATE room credentials (approved participants only,
 *                                         and only after staff released them)
 * GET    /api/matches/:id/evidence        evidence metadata for authorised reviewers
 * PATCH  /api/matches/:id                 staff edit (match.update)
 * POST   /api/matches/:id/participants    assign competitors (match.update)
 * POST   /api/matches/:id/room            release room credentials (match.room_release)
 * POST   /api/matches/:id/status          set live / cancelled (match.update)
 * POST   /api/matches/:id/checkin         participant check-in
 * POST   /api/matches/:id/result          submit result + screenshot evidence (result.submit)
 * POST   /api/matches/:id/dispute         raise a dispute (participant or staff)
 */
import { z } from "zod";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  disputes,
  matchEvents,
  matchParticipants,
  matchResults,
  matches,
  profiles,
  resultEvidence,
  resultRevisions,
  teams,
  tournaments,
} from "@/db/schema";
import { badRequest, conflict, enforceRateLimit, forbidden, notFound, ok, readBody } from "@/lib/http";
import { sql } from "drizzle-orm";
import { safe } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { can, getSessionUser, isMatchParticipant, PERMISSIONS, type SessionUser } from "@/lib/rbac";
import { assignParticipantsSchema, disputeSchema, matchPatchSchema, roomReleaseSchema, submitResultSchema } from "@/lib/validation";
import { publishResult, reviewResult, submitResult } from "@/lib/results";
import { notify } from "@/lib/notify";

export const dynamic = "force-dynamic";

type Params = { rest: string[] };

async function loadMatch(key: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)) {
    const [byCode] = await db
      .select({ match: matches, tournamentName: tournaments.name, tournamentSlug: tournaments.slug })
      .from(matches)
      .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
      .where(eq(matches.matchCode, key))
      .limit(1);
    if (!byCode) throw notFound("Match not found");
    return { ...byCode.match, tournamentName: byCode.tournamentName, tournamentSlug: byCode.tournamentSlug };
  }
  const [row] = await db
    .select({ match: matches, tournamentName: tournaments.name, tournamentSlug: tournaments.slug })
    .from(matches)
    .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
    .where(eq(matches.id, key))
    .limit(1);
  if (!row) throw notFound("Match not found");
  return { ...row.match, tournamentName: row.tournamentName, tournamentSlug: row.tournamentSlug };
}

async function loadParticipants(matchId: string) {
  return db
    .select({
      id: matchParticipants.id,
      slot: matchParticipants.slot,
      seed: matchParticipants.seed,
      status: matchParticipants.status,
      score: matchParticipants.score,
      kills: matchParticipants.kills,
      placement: matchParticipants.placement,
      ign: matchParticipants.ign,
      checkInAt: matchParticipants.checkInAt,
      userId: matchParticipants.userId,
      teamId: matchParticipants.teamId,
      username: profiles.username,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      playerId: profiles.playerId,
      rating: profiles.rating,
      teamName: teams.name,
      teamTag: teams.tag,
    })
    .from(matchParticipants)
    .leftJoin(profiles, eq(profiles.userId, matchParticipants.userId))
    .leftJoin(teams, eq(teams.id, matchParticipants.teamId))
    .where(eq(matchParticipants.matchId, matchId))
    .orderBy(asc(matchParticipants.slot));
}

function requirePermission(actor: SessionUser | null, key: keyof typeof PERMISSIONS): SessionUser {
  if (!actor) throw forbidden("Sign in to continue");
  if (!can(actor, PERMISSIONS[key])) throw forbidden(`${PERMISSIONS[key]} permission required`);
  return actor;
}

export const GET = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const match = await loadMatch(rest[0]);
  const actor = await getSessionUser();
  const action = rest[1];
  const participant = actor ? await isMatchParticipant(match.id, actor) : false;
  const staff = can(actor, PERMISSIONS.MATCH_UPDATE) || can(actor, PERMISSIONS.RESULT_REVIEW);

  if (action === "room") {
    if (!actor) throw forbidden("Sign in to view room credentials");
    if (!match.roomReleasedAt || !match.roomId) {
      throw conflict("Room credentials have not been released by the organiser yet");
    }
    if (!participant && !staff) throw forbidden("Only approved participants can view room credentials");
    await audit({
      actorId: actor.id,
      actorEmail: actor.email,
      action: "match.room_viewed",
      entity: "match",
      entityId: match.id,
      severity: "info",
      meta: { matchCode: match.matchCode },
    });
    // Credentials are intentionally returned only here, never in list payloads.
    return ok({
      matchId: match.id,
      matchCode: match.matchCode,
      roomName: match.roomName,
      roomId: match.roomId,
      roomPassword: match.roomPassword,
      releasedAt: match.roomReleasedAt,
      scheduledAt: match.scheduledAt,
    });
  }

  if (action === "timeline") {
    const events = await db
      .select({
        id: matchEvents.id,
        sequence: matchEvents.sequence,
        type: matchEvents.type,
        title: matchEvents.title,
        description: matchEvents.description,
        createdAt: matchEvents.createdAt,
        actor: profiles.username,
      })
      .from(matchEvents)
      .leftJoin(profiles, eq(profiles.userId, matchEvents.actorId))
      .where(eq(matchEvents.matchId, match.id))
      .orderBy(asc(matchEvents.sequence), asc(matchEvents.createdAt));
    return ok({ items: events, total: events.length });
  }

  if (action === "evidence") {
    if (!actor || (!staff && !participant)) throw forbidden("Evidence is restricted to reviewers and participants");
    const rows = await db
      .select({
        id: resultEvidence.id,
        resultId: resultEvidence.resultId,
        fileName: resultEvidence.fileName,
        mimeType: resultEvidence.mimeType,
        sizeBytes: resultEvidence.sizeBytes,
        note: resultEvidence.note,
        createdAt: resultEvidence.createdAt,
        uploadedBy: profiles.username,
      })
      .from(resultEvidence)
      .leftJoin(profiles, eq(profiles.userId, resultEvidence.uploadedBy))
      .where(eq(resultEvidence.matchId, match.id))
      .orderBy(desc(resultEvidence.createdAt));
    return ok({ items: rows, total: rows.length });
  }

  const participants = await loadParticipants(match.id);
  const results = await db
    .select()
    .from(matchResults)
    .where(eq(matchResults.matchId, match.id))
    .orderBy(desc(matchResults.createdAt));

  const published = results.find((r) => r.status === "published") ?? null;
  const current = results.find((r) => r.isCurrent) ?? published;
  const canSeeResult = Boolean(published) || staff || participant;

  const revisions = current && (staff || participant)
    ? await db.select().from(resultRevisions).where(eq(resultRevisions.resultId, current.id)).orderBy(desc(resultRevisions.createdAt))
    : [];

  const openDisputes = await db
    .select({ id: disputes.id, status: disputes.status, reason: disputes.reason, createdAt: disputes.createdAt })
    .from(disputes)
    .where(eq(disputes.matchId, match.id))
    .orderBy(desc(disputes.createdAt))
    .limit(5);

  return ok({
    match: { ...match, roomId: undefined, roomPassword: undefined },
    participants,
    result: canSeeResult ? current : null,
    published,
    revisions,
    disputes: staff || participant ? openDisputes : openDisputes.filter((d) => d.status === "closed"),
    roomVisible: Boolean(match.roomReleasedAt) && (participant || staff),
    isParticipant: participant,
    canSubmit: participant || staff,
    canManage: staff,
  });
});

export const PATCH = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const actor = requirePermission(await getSessionUser(), "MATCH_UPDATE");
  const match = await loadMatch(rest[0]);
  const input = await readBody(req, matchPatchSchema);

  const patch: Record<string, unknown> = { updatedAt: new Date() };
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined) continue;
    patch[k] = k === "scheduledAt" ? new Date(v as string) : v;
  }
  const [updated] = await db.update(matches).set(patch).where(eq(matches.id, match.id)).returning();
  await audit({ actorId: actor.id, actorEmail: actor.email, action: "match.updated", entity: "match", entityId: match.id, meta: { fields: Object.keys(patch) } });
  return ok({ ...updated, roomId: undefined, roomPassword: undefined });
});

export const POST = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const match = await loadMatch(rest[0]);
  const action = rest[1];
  const actor = await getSessionUser();

  switch (action) {
    case "participants": {
      const staff = requirePermission(actor, "MATCH_UPDATE");
      const input = await readBody(req, assignParticipantsSchema);
      if (input.participants.length > match.maxParticipants) throw conflict(`Match accepts at most ${match.maxParticipants} participants`);

      await db.transaction(async (tx) => {
        await tx.delete(matchParticipants).where(eq(matchParticipants.matchId, match.id));
        for (const p of input.participants) {
          if (!p.userId && !p.teamId) throw badRequest("Each participant needs a player or a team");
          await tx.insert(matchParticipants).values({
            matchId: match.id,
            userId: p.userId ?? null,
            teamId: p.teamId ?? null,
            slot: p.slot,
            seed: p.seed ?? null,
            ign: p.ign ?? null,
            status: "confirmed",
          });
        }
      });

      await db.insert(matchEvents).values({
        matchId: match.id,
        sequence: 1,
        type: "participants_assigned",
        title: "Competitors assigned",
        description: `${input.participants.length} slot(s) seeded for this lobby.`,
        actorId: staff.id,
      });
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "match.participants_assigned", entity: "match", entityId: match.id, meta: { count: input.participants.length } });

      for (const p of input.participants) {
        if (!p.userId) continue;
        await notify({
          userId: p.userId,
          type: "match_reminder",
          title: `You are in: ${match.name}`,
          body: `${match.matchCode} is scheduled for ${new Date(match.scheduledAt).toUTCString()}. Room credentials appear once released.`,
          link: `/dashboard/matches`,
        });
      }
      return ok({ assigned: input.participants.length });
    }

    case "room": {
      const staff = requirePermission(actor, "MATCH_ROOM_RELEASE");
      const input = await readBody(req, roomReleaseSchema);
      const [updated] = await db
        .update(matches)
        .set({
          roomName: input.roomName ?? match.roomName ?? `RJNX ${match.matchCode}`,
          roomId: input.roomId,
          roomPassword: input.roomPassword,
          roomReleasedAt: new Date(),
          roomReleasedBy: staff.id,
          status: match.status === "scheduled" ? "live" : match.status,
          startedAt: match.startedAt ?? new Date(),
          updatedAt: new Date(),
        })
        .where(eq(matches.id, match.id))
        .returning({ id: matches.id });

      const [roomEventSeq] = await db.select({ n: sql<number>`COALESCE(MAX(${matchEvents.sequence}),0)::int` }).from(matchEvents).where(eq(matchEvents.matchId, match.id));
      await db.insert(matchEvents).values({
        matchId: match.id,
        sequence: Number(roomEventSeq?.n ?? 0) + 1,
        type: "room_released",
        title: "Room credentials released",
        description: "Private room ID and password delivered to approved participants only.",
        actorId: staff.id,
      });

      // Room credentials are never written to the audit log — only the fact of release.
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "match.room_released", entity: "match", entityId: match.id, meta: { matchCode: match.matchCode } });

      const participants = await loadParticipants(match.id);
      for (const p of participants) {
        if (!p.userId) continue;
        await notify({
          userId: p.userId,
          type: "room_released",
          title: `Room released: ${match.name}`,
          body: "Your private room ID and password are now visible in Match Center.",
          link: `/dashboard/matches`,
          data: { matchId: match.id },
        });
      }
      return ok({ released: true, notified: participants.filter((p) => p.userId).length, matchId: updated.id });
    }

    case "status": {
      const staff = requirePermission(actor, "MATCH_UPDATE");
      const input = await readBody(req, z.object({ status: z.enum(["scheduled", "live", "awaiting_results", "completed", "disputed", "cancelled"]) }));
      const [updated] = await db
        .update(matches)
        .set({
          status: input.status,
          startedAt: input.status === "live" ? (match.startedAt ?? new Date()) : match.startedAt,
          completedAt: input.status === "completed" ? new Date() : match.completedAt,
          updatedAt: new Date(),
        })
        .where(eq(matches.id, match.id))
        .returning({ id: matches.id, status: matches.status });
      const [statusSeq] = await db.select({ n: sql<number>`COALESCE(MAX(${matchEvents.sequence}),0)::int` }).from(matchEvents).where(eq(matchEvents.matchId, match.id));
      await db.insert(matchEvents).values({
        matchId: match.id,
        sequence: Number(statusSeq?.n ?? 0) + 1,
        type: input.status,
        title: `Match ${input.status.replace("_", " ")}`,
        description: `Status changed from ${match.status.replace("_", " ")} to ${input.status.replace("_", " ")} by staff.`,
        actorId: staff.id,
      });
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "match.status_changed", entity: "match", entityId: match.id, meta: { from: match.status, to: input.status } });
      return ok(updated);
    }

    case "checkin": {
      if (!actor) throw forbidden("Sign in to check in");
      const [row] = await db
        .select()
        .from(matchParticipants)
        .where(and(eq(matchParticipants.matchId, match.id), eq(matchParticipants.userId, actor.id)))
        .limit(1);
      if (!row) throw forbidden("You are not a participant of this match");
      await db.update(matchParticipants).set({ checkInAt: new Date() }).where(eq(matchParticipants.id, row.id));
      await audit({ actorId: actor.id, actorEmail: actor.email, action: "match.checkin", entity: "match", entityId: match.id });
      return ok({ checkedIn: true });
    }

    case "result": {
      await enforceRateLimit("result:submit", 12, 600);
      if (!actor) throw forbidden("Sign in to submit a result");
      const body = await readBody(req, submitResultSchema.omit({ matchId: true }));
      const resultId = await submitResult({
        matchId: match.id,
        actor,
        scores: body.scores,
        summary: body.summary ?? undefined,
        evidence: body.evidence,
      });
      return ok({ resultId, status: "submitted" }, { status: 201 });
    }

    case "dispute": {
      await enforceRateLimit("dispute:create", 6, 3600);
      if (!actor) throw forbidden("Sign in to raise a dispute");
      const participant = await isMatchParticipant(match.id, actor);
      const staff = can(actor, PERMISSIONS.DISPUTE_MANAGE);
      if (!participant && !staff) throw forbidden("Only participants can dispute a match");

      const input = await readBody(req, disputeSchema.omit({ matchId: true }));
      const [current] = await db
        .select()
        .from(matchResults)
        .where(and(eq(matchResults.matchId, match.id), eq(matchResults.isCurrent, true)))
        .limit(1);

      const [row] = await db
        .insert(disputes)
        .values({
          matchId: match.id,
          resultId: input.resultId ?? current?.id ?? null,
          raisedBy: actor.id,
          reason: input.reason,
          details: input.details,
          status: "open",
        })
        .returning();

      await db.update(matches).set({ status: "disputed", updatedAt: new Date() }).where(eq(matches.id, match.id));
      await audit({ actorId: actor.id, actorEmail: actor.email, action: "dispute.created", entity: "dispute", entityId: row.id, severity: "warning", meta: { matchId: match.id, reason: input.reason } });
      return ok(row, { status: 201 });
    }

    default:
      throw badRequest(`Unknown match action: ${action ?? "(none)"}`);
  }
});


