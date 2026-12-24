/**
 * GET  /api/matches — schedule. Public: upcoming/live/completed metadata.
 *                     ?mine=true returns only matches the caller participates in.
 * POST /api/matches — staff only (match.create)
 */
import { z } from "zod";
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { games, matchParticipants, matches, profiles, teams, tournaments } from "@/db/schema";
import { conflict, enforceRateLimit, forbidden, notFound, ok, readBody, readQuery } from "@/lib/http";
import { safePlain } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { can, getSessionUser, PERMISSIONS } from "@/lib/rbac";
import { listQuerySchema, matchSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

const querySchema = listQuerySchema.extend({
  mine: z.enum(["true", "false"]).optional(),
  tournamentId: z.string().uuid().optional(),
  stage: z.string().max(32).optional(),
});

export const GET = safePlain(async (req) => {
  const url = new URL(req.url);
  const query = readQuery(url, querySchema);
  const actor = await getSessionUser();

  const conditions = [];
  if (query.tournamentId) conditions.push(eq(matches.tournamentId, query.tournamentId));
  if (query.stage) conditions.push(eq(matches.stage, query.stage));
  if (query.status) {
    if (query.status === "upcoming") conditions.push(inArray(matches.status, ["scheduled", "live", "awaiting_results"]));
    else conditions.push(eq(matches.status, query.status));
  } else if (!can(actor, PERMISSIONS.MATCH_UPDATE)) {
    // Hide draft/cancelled internal matches from anonymous traffic.
    conditions.push(inArray(matches.status, ["scheduled", "live", "awaiting_results", "completed", "disputed"]));
  }

  if (query.mine === "true") {
    if (!actor) throw forbidden("Sign in to view your matches");
    const [myProfile] = await db.select({ teamId: profiles.teamId }).from(profiles).where(eq(profiles.userId, actor.id)).limit(1);
    const teamId = myProfile?.teamId ?? null;
    const matchConditions = conditions.filter((c) => c !== undefined);
    const rows = await db
      .selectDistinct({
        id: matches.id,
        matchCode: matches.matchCode,
        name: matches.name,
        stage: matches.stage,
        round: matches.round,
        mode: matches.mode,
        mapName: matches.mapName,
        scheduledAt: matches.scheduledAt,
        status: matches.status,
        resultStatus: matches.resultStatus,
        roomReleasedAt: matches.roomReleasedAt,
        tournamentId: matches.tournamentId,
        tournamentName: tournaments.name,
        tournamentSlug: tournaments.slug,
        gameName: games.name,
        gameSlug: games.slug,
      })
      .from(matches)
      .innerJoin(matchParticipants, eq(matchParticipants.matchId, matches.id))
      .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
      .leftJoin(games, eq(games.id, matches.gameId))
      .where(
        and(
          or(eq(matchParticipants.userId, actor.id), teamId ? eq(matchParticipants.teamId, teamId) : sql`false`),
          ...matchConditions,
        ),
      )
      .orderBy(asc(matches.scheduledAt))
      .limit(query.limit)
      .offset((query.page - 1) * query.limit);
    return ok({ items: rows, total: rows.length, page: query.page, limit: query.limit, scope: "mine" });
  }

  const where = conditions.length ? and(...conditions) : undefined;
  const totalRows = await db.select({ n: sql<number>`COUNT(*)::int` }).from(matches).where(where);
  const rows = await db
    .select({
      id: matches.id,
      matchCode: matches.matchCode,
      name: matches.name,
      stage: matches.stage,
      round: matches.round,
      mode: matches.mode,
      mapName: matches.mapName,
      scheduledAt: matches.scheduledAt,
      startedAt: matches.startedAt,
      completedAt: matches.completedAt,
      status: matches.status,
      resultStatus: matches.resultStatus,
      roomReleasedAt: matches.roomReleasedAt,
      maxParticipants: matches.maxParticipants,
      tournamentId: matches.tournamentId,
      tournamentName: tournaments.name,
      tournamentSlug: tournaments.slug,
      tournamentCode: tournaments.tournamentCode,
      gameName: games.name,
      gameSlug: games.slug,
    })
    .from(matches)
    .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
    .leftJoin(games, eq(games.id, matches.gameId))
    .where(where)
    .orderBy(query.sort === "latest" ? desc(matches.scheduledAt) : asc(matches.scheduledAt))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit);

  const ids = rows.map((r) => r.id);
  const participants = ids.length
    ? await db
        .select({ matchId: matchParticipants.matchId, n: sql<number>`COUNT(*)::int` })
        .from(matchParticipants)
        .where(inArray(matchParticipants.matchId, ids))
        .groupBy(matchParticipants.matchId)
    : [];
  const pMap = new Map(participants.map((p) => [p.matchId, p.n]));

  return ok({
    items: rows.map((r) => ({ ...r, participantCount: pMap.get(r.id) ?? 0, roomReleased: Boolean(r.roomReleasedAt) })),
    total: Number(totalRows[0]?.n ?? 0),
    page: query.page,
    limit: query.limit,
  });
});

export const POST = safePlain(async (req) => {
  await enforceRateLimit("match:create", 40, 3600);
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to schedule matches");
  if (!can(actor, PERMISSIONS.MATCH_CREATE)) throw forbidden("match.create permission required");

  const input = await readBody(req, matchSchema);
  let tournamentId: string | null = input.tournamentId ?? null;
  let gameId: string | null = input.gameId ?? null;

  if (tournamentId) {
    const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
    if (!tournament) throw notFound("Tournament not found");
    gameId = gameId ?? tournament.gameId;
  }
  if (!gameId) {
    const [game] = await db.select({ id: games.id }).from(games).limit(1);
    gameId = game?.id ?? null;
  }

  const countRows = await db.select({ n: sql<number>`COUNT(*)::int` }).from(matches);
  const seq = Number(countRows[0]?.n ?? 0) + 1;

  const [row] = await db
    .insert(matches)
    .values({
      matchCode: `RJNX-M-${String(seq).padStart(4, "0")}`,
      tournamentId,
      gameId,
      name: input.name,
      stage: input.stage,
      round: input.round,
      mode: input.mode,
      mapName: input.mapName ?? null,
      scheduledAt: new Date(input.scheduledAt),
      maxParticipants: input.maxParticipants,
      notes: input.notes ?? null,
      createdBy: actor.id,
    })
    .returning();

  await audit({ actorId: actor.id, actorEmail: actor.email, action: "match.created", entity: "match", entityId: row.id, meta: { name: row.name, code: row.matchCode } });
  return ok(row, { status: 201 });
});
