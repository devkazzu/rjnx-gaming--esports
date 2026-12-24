/**
 * GET   /api/players/me              my full profile (private fields included)
 * PATCH /api/players/me              update permitted profile fields
 * GET   /api/players/me/history      my match + tournament history
 * GET   /api/players/me/achievements my achievement progress
 * GET   /api/players/:id             public player card + stats + history
 * POST  /api/players/:id/report      report a player to moderators
 */
import { and, desc, eq, ilike, sql } from "drizzle-orm";
import { db } from "@/db";
import { achievements, matchParticipants, matchResults, matches, playerAchievements, profiles, reports, teams, tournamentRegistrations, tournaments, users } from "@/db/schema";
import { conflict, enforceRateLimit, forbidden, notFound, ok, readBody } from "@/lib/http";
import { safe } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { can, getSessionUser, PERMISSIONS } from "@/lib/rbac";
import { reportSchema, updateProfileSchema } from "@/lib/validation";
import { notify } from "@/lib/notify";

export const dynamic = "force-dynamic";
type Params = { rest: string[] };

export const GET = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const actor = await getSessionUser();
  const target = rest[0] === "me" ? actor?.id ?? null : rest[0];
  if (!target) throw forbidden("Sign in to view your profile");

  const [profile] = await db
    .select({ profile: profiles, team: teams, user: users })
    .from(profiles)
    .leftJoin(teams, eq(teams.id, profiles.teamId))
    .innerJoin(users, eq(users.id, profiles.userId))
    .where(sql`${profiles.userId}::text = ${target} OR ${profiles.playerId} = ${target} OR lower(${profiles.username}) = lower(${target})`)
    .limit(1);
  if (!profile) throw notFound("Player not found");

  const isSelf = actor?.id === profile.profile.userId;
  const staff = can(actor, PERMISSIONS.PLAYER_VIEW_ALL);
  if (!isSelf && !staff && !profile.profile.isPublic) throw notFound("This profile is private");

  const achievementsRows = await db
    .select({
      id: achievements.id,
      key: achievements.key,
      name: achievements.name,
      description: achievements.description,
      icon: achievements.icon,
      tier: achievements.tier,
      points: achievements.points,
      criteria: achievements.criteria,
      awardedAt: playerAchievements.awardedAt,
    })
    .from(achievements)
    .leftJoin(playerAchievements, and(eq(playerAchievements.achievementId, achievements.id), eq(playerAchievements.userId, profile.profile.userId)))
    .where(eq(achievements.isActive, true))
    .orderBy(achievements.sortOrder);

  const history = await db
    .select({
      id: matches.id,
      matchCode: matches.matchCode,
      name: matches.name,
      scheduledAt: matches.scheduledAt,
      status: matches.status,
      placement: matchParticipants.placement,
      score: matchParticipants.score,
      kills: matchParticipants.kills,
      won: sql<boolean>`(${matchResults.winnerUserId} = ${profile.profile.userId})`,
      tournamentName: tournaments.name,
      resultPublished: matchResults.publishedAt,
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .leftJoin(matchResults, and(eq(matchResults.matchId, matches.id), eq(matchResults.status, "published")))
    .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
    .where(eq(matchParticipants.userId, profile.profile.userId))
    .orderBy(desc(matches.scheduledAt))
    .limit(rest[1] === "history" ? 50 : 10);

  const tournamentHistory = await db
    .select({
      id: tournaments.id,
      name: tournaments.name,
      slug: tournaments.slug,
      status: tournaments.status,
      startsAt: tournaments.startsAt,
      registrationStatus: tournamentRegistrations.status,
    })
    .from(tournamentRegistrations)
    .innerJoin(tournaments, eq(tournaments.id, tournamentRegistrations.tournamentId))
    .where(eq(tournamentRegistrations.userId, profile.profile.userId))
    .orderBy(desc(tournaments.startsAt))
    .limit(20);

  const winRate = profile.profile.matchesPlayed ? Math.round((profile.profile.wins / profile.profile.matchesPlayed) * 1000) / 10 : 0;

  return ok({
    profile: {
      ...profile.profile,
      // Private identifiers stay private unless it is your own profile or staff.
      ...(isSelf || staff ? {} : {}),
      email: isSelf || staff ? profile.user.email : undefined,
      emailVerifiedAt: isSelf || staff ? profile.user.emailVerifiedAt : undefined,
      status: isSelf || staff ? profile.user.status : undefined,
    },
    team: profile.team ? { id: profile.team.id, name: profile.team.name, tag: profile.team.tag, logoUrl: profile.team.logoUrl } : null,
    stats: {
      matchesPlayed: profile.profile.matchesPlayed,
      wins: profile.profile.wins,
      losses: profile.profile.losses,
      winRate,
      kills: profile.profile.kills,
      points: profile.profile.points,
      rating: profile.profile.rating,
      rankTier: profile.profile.rankTier,
      globalRank: profile.profile.globalRank,
      currentStreak: profile.profile.currentStreak,
      bestStreak: profile.profile.bestStreak,
      tournamentsPlayed: profile.profile.tournamentsPlayed,
      tournamentsWon: profile.profile.tournamentsWon,
      achievementPoints: profile.profile.achievementPoints,
      rewardPoints: profile.profile.rewardPoints,
    },
    achievements: achievementsRows,
    history,
    tournamentHistory,
  });
});

export const PATCH = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to edit a profile");
  if (rest[0] !== "me") throw forbidden("Only your own profile can be edited here");

  const input = await readBody(req, updateProfileSchema);
  if (input.username) {
    const [taken] = await db.select({ userId: profiles.userId }).from(profiles).where(and(ilike(profiles.username, input.username), sql`${profiles.userId} <> ${actor.id}`)).limit(1);
    if (taken) throw conflict("That username is already taken");
  }

  const patch: Record<string, unknown> = { updatedAt: new Date() };
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined) continue;
    if (k === "teamId") continue; // team membership is managed through the teams API
    patch[k] = v;
  }

  const [updated] = await db.update(profiles).set(patch).where(eq(profiles.userId, actor.id)).returning();
  await audit({ actorId: actor.id, actorEmail: actor.email, action: "profile.updated", entity: "profile", entityId: actor.id, meta: { fields: Object.keys(patch) } });
  return ok(updated);
});

export const POST = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  if (rest[1] !== "report") throw notFound("Unknown player action");
  await enforceRateLimit("report:create", 6, 3600);
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to report a player");

  const input = await readBody(req, reportSchema);
  const targetKey = rest[0];
  const [target] = await db
    .select({ userId: profiles.userId, username: profiles.username })
    .from(profiles)
    .where(sql`${profiles.userId}::text = ${targetKey} OR ${profiles.playerId} = ${targetKey} OR lower(${profiles.username}) = lower(${targetKey})`)
    .limit(1);
  if (!target) throw notFound("Player not found");
  if (target.userId === actor.id) throw conflict("You cannot report yourself");

  const [row] = await db
    .insert(reports)
    .values({
      reporterId: actor.id,
      targetType: "player",
      targetUserId: target.userId,
      targetId: target.userId,
      category: input.category,
      reason: input.reason,
      details: input.details ?? null,
      status: "open",
    })
    .returning();

  await audit({ actorId: actor.id, actorEmail: actor.email, action: "report.created", entity: "report", entityId: row.id, severity: "warning", meta: { targetUserId: target.userId, category: input.category } });

  const moderators = await db.execute(
    sql`SELECT DISTINCT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.key IN ('moderator','admin','super_admin')`,
  );
  for (const row2 of (moderators.rows ?? []) as Array<{ user_id: string }>) {
    await notify({
      userId: row2.user_id,
      type: "admin_announcement",
      title: `New report against ${target.username}`,
      body: `${input.category}: ${input.reason}`,
      link: "/admin/reports",
    });
  }
  return ok({ reportId: row.id, status: row.status }, { status: 201 });
});


