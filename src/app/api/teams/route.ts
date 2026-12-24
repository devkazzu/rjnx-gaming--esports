/**
 * GET  /api/teams — directory (search, game filter, mine=true for my roster)
 * POST /api/teams — create a team (authenticated players; captain = creator)
 */
import { z } from "zod";
import { and, desc, eq, ilike, sql } from "drizzle-orm";
import { db } from "@/db";
import { games, profiles, teamInvitations, teamMembers, teams } from "@/db/schema";
import { conflict, enforceRateLimit, forbidden, ok, readBody, readQuery } from "@/lib/http";
import { safePlain } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { can, getSessionUser, PERMISSIONS } from "@/lib/rbac";
import { listQuerySchema, teamCreateSchema } from "@/lib/validation";
import { notify } from "@/lib/notify";

export const dynamic = "force-dynamic";

const querySchema = listQuerySchema.extend({ mine: z.enum(["true", "false"]).optional(), publicOnly: z.enum(["true", "false"]).optional() });

export const GET = safePlain(async (req) => {
  const url = new URL(req.url);
  const query = readQuery(url, querySchema);
  const actor = await getSessionUser();
  const conditions = [];

  if (!can(actor, PERMISSIONS.TEAM_MANAGE_ANY)) conditions.push(eq(teams.status, "active"));
  if (query.status && can(actor, PERMISSIONS.TEAM_MANAGE_ANY)) conditions.push(eq(teams.status, query.status));
  if (query.q) conditions.push(sql`(${teams.name} ILIKE ${`%${query.q}%`} OR ${teams.tag} ILIKE ${`%${query.q}%`})`);
  if (query.game) {
    const [game] = await db.select({ id: games.id }).from(games).where(eq(games.slug, query.game)).limit(1);
    if (game) conditions.push(eq(teams.gameId, game.id));
  }

  const where = conditions.length ? and(...conditions) : undefined;
  const rows = await db
    .select({
      id: teams.id,
      teamCode: teams.teamCode,
      name: teams.name,
      tag: teams.tag,
      logoUrl: teams.logoUrl,
      description: teams.description,
      country: teams.country,
      region: teams.region,
      status: teams.status,
      rating: teams.rating,
      wins: teams.wins,
      losses: teams.losses,
      matchesPlayed: teams.matchesPlayed,
      points: teams.points,
      captainId: teams.captainId,
      gameId: teams.gameId,
      gameName: games.name,
      gameSlug: games.slug,
      captainName: profiles.username,
      createdAt: teams.createdAt,
    })
    .from(teams)
    .leftJoin(games, eq(games.id, teams.gameId))
    .leftJoin(profiles, eq(profiles.userId, teams.captainId))
    .where(where)
    .orderBy(desc(teams.rating), desc(teams.wins))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit);

  const ids = rows.map((r) => r.id);
  const memberCounts = ids.length
    ? await db
        .select({ teamId: teamMembers.teamId, n: sql<number>`COUNT(*)::int` })
        .from(teamMembers)
        .where(and(sql`${teamMembers.teamId} = ANY(${ids})`, eq(teamMembers.status, "active")))
        .groupBy(teamMembers.teamId)
    : [];
  const memberMap = new Map(memberCounts.map((m) => [m.teamId, m.n]));

  let myTeamIds = new Set<string>();
  if (actor && ids.length) {
    const mine = await db
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(and(sql`${teamMembers.teamId} = ANY(${ids})`, eq(teamMembers.userId, actor.id), eq(teamMembers.status, "active")));
    myTeamIds = new Set(mine.map((m) => m.teamId));
  }

  const items = rows.map((r) => ({ ...r, memberCount: memberMap.get(r.id) ?? 0, isMember: myTeamIds.has(r.id) }));
  return ok({ items: query.mine === "true" ? items.filter((i) => i.isMember) : items, total: items.length, page: query.page, limit: query.limit });
});

export const POST = safePlain(async (req) => {
  await enforceRateLimit("team:create", 5, 3600);
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to create a team");

  const input = await readBody(req, teamCreateSchema);
  const [existing] = await db.select({ id: teams.id }).from(teams).where(ilike(teams.name, input.name)).limit(1);
  if (existing) throw conflict("That team name is already taken");

  const [myTeam] = await db
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(and(eq(teamMembers.userId, actor.id), eq(teamMembers.status, "active")))
    .limit(1);
  const isStaff = can(actor, PERMISSIONS.TEAM_MANAGE_ANY);
  if (myTeam && !isStaff) throw conflict("You already belong to a team. Leave it before creating a new one.");

  const countRows = await db.select({ n: sql<number>`COUNT(*)::int` }).from(teams);
  const seq = Number(countRows[0]?.n ?? 0) + 1;

  const [team] = await db
    .insert(teams)
    .values({
      teamCode: `RJNX-TEAM-${String(seq).padStart(4, "0")}`,
      name: input.name,
      tag: input.tag ?? input.name.slice(0, 4).toUpperCase(),
      description: input.description ?? null,
      logoUrl: input.logoUrl ?? null,
      bannerUrl: input.bannerUrl ?? null,
      gameId: input.gameId ?? actor.profile?.favoriteGameId ?? null,
      country: input.country ?? actor.profile?.country ?? null,
      region: input.region ?? actor.profile?.region ?? null,
      isPublic: input.isPublic ?? true,
      captainId: actor.id,
    })
    .returning();

  await db.insert(teamMembers).values({ teamId: team.id, userId: actor.id, role: "captain", status: "active" });
  await db.update(profiles).set({ teamId: team.id, updatedAt: new Date() }).where(eq(profiles.userId, actor.id));

  await audit({ actorId: actor.id, actorEmail: actor.email, action: "team.created", entity: "team", entityId: team.id, meta: { name: team.name } });
  await notify({ userId: actor.id, type: "team_update", title: `${team.name} is live`, body: "You are the captain. Invite your roster from the team page.", link: `/teams/${team.id}`, push: false });

  return ok(team, { status: 201 });
});

export { teamInvitations };
