/**
 * GET  /api/tournaments  — public list with filters (status, game, mode, q, featured)
 * POST /api/tournaments  — staff only (tournament.create permission)
 */
import { z } from "zod";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { games, tournamentRegistrations, tournaments } from "@/db/schema";
import { conflict, enforceRateLimit, forbidden, ok, readBody, readQuery } from "@/lib/http";
import { safePlain } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { can, getSessionUser, PERMISSIONS } from "@/lib/rbac";
import { listQuerySchema, tournamentSchema } from "@/lib/validation";
import { slugify } from "@/lib/format";

export const dynamic = "force-dynamic";

const listSchema = listQuerySchema.extend({
  mode: z.enum(["solo", "duo", "squad", "custom"]).optional(),
  featured: z.enum(["true", "false"]).optional(),
});

const PUBLIC_STATUSES = ["published", "registration_open", "registration_closed", "live", "completed"];

export const GET = safePlain(async (req) => {
  const url = new URL(req.url);
  const query = readQuery(url, listSchema);
  const viewer = await getSessionUser();
  const includeHidden = can(viewer, PERMISSIONS.TOURNAMENT_VIEW_ALL);

  const conditions = [];
  if (!includeHidden) conditions.push(inArray(tournaments.status, PUBLIC_STATUSES));
  if (query.status) conditions.push(eq(tournaments.status, query.status));
  if (query.mode) conditions.push(eq(tournaments.mode, query.mode));
  if (query.featured === "true") conditions.push(eq(tournaments.isFeatured, true));
  if (query.q) {
    conditions.push(
      sql`(${tournaments.name} ILIKE ${`%${query.q}%`} OR ${tournaments.tournamentCode} ILIKE ${`%${query.q}%`})`,
    );
  }
  if (query.game) {
    const [game] = await db.select({ id: games.id }).from(games).where(eq(games.slug, query.game)).limit(1);
    if (!game) return ok({ items: [], total: 0, page: query.page, limit: query.limit });
    conditions.push(eq(tournaments.gameId, game.id));
  }

  const where = conditions.length ? and(...conditions) : undefined;
  const totalRows = await db.select({ n: sql<number>`COUNT(*)::int` }).from(tournaments).where(where);
  const total = Number(totalRows[0]?.n ?? 0);

  const rows = await db
    .select({
      id: tournaments.id,
      tournamentCode: tournaments.tournamentCode,
      slug: tournaments.slug,
      name: tournaments.name,
      mode: tournaments.mode,
      teamSize: tournaments.teamSize,
      mapName: tournaments.mapName,
      bannerUrl: tournaments.bannerUrl,
      summary: tournaments.summary,
      entryFee: tournaments.entryFee,
      prizePool: tournaments.prizePool,
      prizeBreakdown: tournaments.prizeBreakdown,
      region: tournaments.region,
      format: tournaments.format,
      startsAt: tournaments.startsAt,
      endsAt: tournaments.endsAt,
      registrationOpensAt: tournaments.registrationOpensAt,
      registrationClosesAt: tournaments.registrationClosesAt,
      maxParticipants: tournaments.maxParticipants,
      status: tournaments.status,
      isFeatured: tournaments.isFeatured,
      requiresApproval: tournaments.requiresApproval,
      views: tournaments.views,
      createdAt: tournaments.createdAt,
      gameId: games.id,
      gameName: games.name,
      gameSlug: games.slug,
      gameShort: games.shortName,
    })
    .from(tournaments)
    .innerJoin(games, eq(games.id, tournaments.gameId))
    .where(where)
    .orderBy(desc(tournaments.isFeatured), desc(tournaments.startsAt))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit);

  const ids = rows.map((r) => r.id);
  const counts = ids.length
    ? await db
        .select({
          tournamentId: tournamentRegistrations.tournamentId,
          approved: sql<number>`COUNT(*) FILTER (WHERE ${tournamentRegistrations.status} = 'approved')::int`,
          pending: sql<number>`COUNT(*) FILTER (WHERE ${tournamentRegistrations.status} = 'pending')::int`,
          waitlisted: sql<number>`COUNT(*) FILTER (WHERE ${tournamentRegistrations.status} = 'waitlisted')::int`,
        })
        .from(tournamentRegistrations)
        .where(inArray(tournamentRegistrations.tournamentId, ids))
        .groupBy(tournamentRegistrations.tournamentId)
    : [];
  const countMap = new Map(counts.map((c) => [c.tournamentId, c]));

  let myRegistrations = new Map<string, string>();
  if (viewer && ids.length) {
    const mine = await db
      .select({ tournamentId: tournamentRegistrations.tournamentId, status: tournamentRegistrations.status })
      .from(tournamentRegistrations)
      .where(and(inArray(tournamentRegistrations.tournamentId, ids), eq(tournamentRegistrations.userId, viewer.id)));
    myRegistrations = new Map(mine.map((m) => [m.tournamentId, m.status]));
  }

  const now = new Date();
  return ok({
    items: rows.map((r) => {
      const c = countMap.get(r.id);
      const approved = c?.approved ?? 0;
      return {
        ...r,
        registered: approved,
        pending: c?.pending ?? 0,
        waitlisted: c?.waitlisted ?? 0,
        slotsLeft: Math.max(0, r.maxParticipants - approved),
        myStatus: myRegistrations.get(r.id) ?? null,
        registrationOpen:
          r.status === "registration_open" ||
          (r.registrationOpensAt <= now &&
            r.registrationClosesAt >= now &&
            !["completed", "cancelled", "archived", "draft"].includes(r.status)),
      };
    }),
    total,
    page: query.page,
    limit: query.limit,
  });
});

export const POST = safePlain(async (req) => {
  await enforceRateLimit("tournament:create", 30, 3600);
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to manage tournaments");
  if (!can(actor, PERMISSIONS.TOURNAMENT_CREATE)) throw forbidden("tournament.create permission required");

  const input = await readBody(req, tournamentSchema);
  if (new Date(input.registrationClosesAt).getTime() > new Date(input.startsAt).getTime()) {
    throw conflict("Registration must close before the tournament starts");
  }
  if (input.endsAt && new Date(input.endsAt).getTime() < new Date(input.startsAt).getTime()) {
    throw conflict("End time must be after the start time");
  }
  const [game] = await db.select({ id: games.id }).from(games).where(eq(games.id, input.gameId)).limit(1);
  if (!game) throw conflict("Unknown game");

  const countRows = await db.select({ n: sql<number>`COUNT(*)::int` }).from(tournaments);
  const seq = Number(countRows[0]?.n ?? 0) + 1;
  const baseSlug = slugify(input.name);
  const slug = `${baseSlug}-${seq}`;

  const [row] = await db
    .insert(tournaments)
    .values({
      tournamentCode: `RJNX-T-${String(seq).padStart(4, "0")}`,
      slug,
      name: input.name,
      gameId: input.gameId,
      mode: input.mode,
      teamSize: input.teamSize,
      mapName: input.mapName ?? null,
      bannerUrl: input.bannerUrl ?? null,
      summary: input.summary ?? null,
      description: input.description ?? null,
      rules: input.rules ?? null,
      entryRequirements: input.entryRequirements ?? null,
      entryFee: input.entryFee ?? 0,
      prizePool: input.prizePool ?? 0,
      prizeBreakdown: input.prizeBreakdown ?? [],
      region: input.region ?? null,
      format: input.format,
      startsAt: new Date(input.startsAt),
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
      registrationOpensAt: new Date(input.registrationOpensAt),
      registrationClosesAt: new Date(input.registrationClosesAt),
      maxParticipants: input.maxParticipants,
      minParticipants: input.minParticipants ?? 2,
      serverRegion: input.serverRegion ?? input.region ?? null,
      scoringConfig: input.scoringConfig ?? {},
      stagePlan: input.stagePlan ?? [],
      status: input.status ?? "draft",
      isFeatured: input.isFeatured ?? false,
      requiresApproval: input.requiresApproval ?? false,
      allowWaitlist: input.allowWaitlist ?? true,
      createdBy: actor.id,
    })
    .returning();

  await audit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "tournament.created",
    entity: "tournament",
    entityId: row.id,
    meta: { name: row.name, code: row.tournamentCode, status: row.status },
  });

  return ok(row, { status: 201 });
});
