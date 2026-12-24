/**
 * GET    /api/teams/:id               team card, roster, stats, tournament history
 * PATCH  /api/teams/:id               captain or staff edit
 * POST   /api/teams/:id/invite        captain invites a player (by username or email)
 * POST   /api/teams/:id/members       captain removes/promotes a member
 * POST   /api/teams/:id/leave         member leaves (captain must transfer first)
 * GET    /api/teams/:id/invitations   captain sees outgoing invitations
 * POST   /api/teams/:id/disband       captain or staff disbands
 */
import { z } from "zod";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matchResults, matches, profiles, teamInvitations, teamMembers, teams, tournaments, users } from "@/db/schema";
import { badRequest, conflict, enforceRateLimit, forbidden, notFound, ok, readBody } from "@/lib/http";
import { safe } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { can, getSessionUser, PERMISSIONS, type SessionUser } from "@/lib/rbac";
import { inviteSchema, memberActionSchema, teamUpdateSchema } from "@/lib/validation";
import { notify } from "@/lib/notify";

export const dynamic = "force-dynamic";
type Params = { rest: string[] };

async function loadTeam(key: string) {
  const [row] = await db
    .select({ team: teams, captainName: profiles.username })
    .from(teams)
    .leftJoin(profiles, eq(profiles.userId, teams.captainId))
    .where(sql`${teams.id}::text = ${key} OR ${teams.teamCode} = ${key} OR lower(${teams.name}) = lower(${key})`)
    .limit(1);
  if (!row) throw notFound("Team not found");
  return { ...row.team, captainName: row.captainName };
}

async function requireCaptain(actor: SessionUser | null, teamId: string): Promise<SessionUser> {
  if (!actor) throw forbidden("Sign in to manage this team");
  if (can(actor, PERMISSIONS.TEAM_MANAGE_ANY)) return actor;
  const [team] = await db.select({ captainId: teams.captainId }).from(teams).where(eq(teams.id, teamId)).limit(1);
  if (team?.captainId !== actor.id) throw forbidden("Only the team captain can perform this action");
  return actor;
}

export const GET = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const team = await loadTeam(rest[0]);
  const actor = await getSessionUser();
  const staff = can(actor, PERMISSIONS.TEAM_MANAGE_ANY);

  if (rest[1] === "invitations") {
    await requireCaptain(actor, team.id);
    const rows = await db
      .select({
        id: teamInvitations.id,
        status: teamInvitations.status,
        message: teamInvitations.message,
        role: teamInvitations.role,
        createdAt: teamInvitations.createdAt,
        expiresAt: teamInvitations.expiresAt,
        invitedUsername: profiles.username,
        invitedEmail: teamInvitations.invitedEmail,
      })
      .from(teamInvitations)
      .leftJoin(profiles, eq(profiles.userId, teamInvitations.invitedUserId))
      .where(eq(teamInvitations.teamId, team.id))
      .orderBy(desc(teamInvitations.createdAt))
      .limit(100);
    return ok({ items: rows, total: rows.length });
  }

  const members = await db
    .select({
      id: teamMembers.id,
      userId: teamMembers.userId,
      role: teamMembers.role,
      status: teamMembers.status,
      joinedAt: teamMembers.joinedAt,
      username: profiles.username,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      playerId: profiles.playerId,
      inGameName: profiles.inGameName,
      country: profiles.country,
      rating: profiles.rating,
      wins: profiles.wins,
      matchesPlayed: profiles.matchesPlayed,
    })
    .from(teamMembers)
    .innerJoin(profiles, eq(profiles.userId, teamMembers.userId))
    .where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.status, "active")))
    .orderBy(sql`CASE WHEN ${teamMembers.role} = 'captain' THEN 0 ELSE 1 END`, desc(profiles.rating));

  const history = await db
    .select({
      id: matches.id,
      matchCode: matches.matchCode,
      name: matches.name,
      scheduledAt: matches.scheduledAt,
      status: matches.status,
      tournamentName: tournaments.name,
      won: sql<boolean>`(${matchResults.winnerTeamId} = ${team.id})`,
      score: matchParticipants.score,
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .leftJoin(matchResults, and(eq(matchResults.matchId, matches.id), eq(matchResults.status, "published")))
    .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
    .where(eq(matchParticipants.teamId, team.id))
    .orderBy(desc(matches.scheduledAt))
    .limit(20);

  const upcoming = await db
    .select({ id: matches.id, name: matches.name, scheduledAt: matches.scheduledAt, status: matches.status, matchCode: matches.matchCode })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .where(and(eq(matchParticipants.teamId, team.id), inArray(matches.status, ["scheduled", "live", "awaiting_results"])))
    .orderBy(matches.scheduledAt)
    .limit(5);

  return ok({
    team,
    members,
    history,
    upcoming,
    canManage: staff || team.captainId === actor?.id,
    isMember: members.some((m) => m.userId === actor?.id),
  });
});

export const PATCH = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const team = await loadTeam(rest[0]);
  const actor = await requireCaptain(await getSessionUser(), team.id);
  const input = await readBody(req, teamUpdateSchema);

  if (input.status && input.status !== "active" && !can(actor, PERMISSIONS.TEAM_MANAGE_ANY)) {
    throw forbidden("Only staff can change a team's moderation status");
  }
  if (input.captainId && input.captainId !== actor.id && !can(actor, PERMISSIONS.TEAM_MANAGE_ANY)) {
    const [member] = await db
      .select({ id: teamMembers.id })
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.userId, input.captainId), eq(teamMembers.status, "active")))
      .limit(1);
    if (!member) throw conflict("The new captain must be an active member of the team");
  }

  const patch: Record<string, unknown> = { updatedAt: new Date() };
  for (const [k, v] of Object.entries(input)) if (v !== undefined) patch[k] = v;

  const [updated] = await db.update(teams).set(patch).where(eq(teams.id, team.id)).returning();

  if (input.captainId && input.captainId !== team.captainId) {
    await db.update(teamMembers).set({ role: "member" }).where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.userId, team.captainId!)));
    await db.update(teamMembers).set({ role: "captain" }).where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.userId, input.captainId)));
    await notify({ userId: input.captainId, type: "team_update", title: `You are the new captain of ${updated.name}`, body: "Roster management and tournament registration are now yours.", link: `/teams/${updated.id}` });
  }

  await audit({ actorId: actor.id, actorEmail: actor.email, action: "team.updated", entity: "team", entityId: team.id, meta: { fields: Object.keys(patch) } });
  return ok(updated);
});

export const POST = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const team = await loadTeam(rest[0]);
  const action = rest[1];
  const actor = await getSessionUser();

  switch (action) {
    case "invite": {
      await enforceRateLimit("team:invite", 20, 600);
      const captain = await requireCaptain(actor, team.id);
      const input = await readBody(req, inviteSchema);
      const identifier = input.usernameOrEmail.trim();

      const [target] = identifier.includes("@")
        ? await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.email, identifier.toLowerCase())).limit(1)
        : await db.select({ id: profiles.userId, email: users.email }).from(profiles).innerJoin(users, eq(users.id, profiles.userId)).where(sql`lower(${profiles.username}) = lower(${identifier})`).limit(1);
      if (!target?.id) throw notFound("No player found with that username or email");

      const [member] = await db
        .select({ id: teamMembers.id })
        .from(teamMembers)
        .where(and(eq(teamMembers.userId, target.id), eq(teamMembers.status, "active")))
        .limit(1);
      if (member) throw conflict("That player already belongs to a team");

      const [pending] = await db
        .select({ id: teamInvitations.id })
        .from(teamInvitations)
        .where(and(eq(teamInvitations.teamId, team.id), eq(teamInvitations.invitedUserId, target.id), eq(teamInvitations.status, "pending")))
        .limit(1);
      if (pending) throw conflict("An invitation is already pending for that player");

      const roster = await db.select({ n: sql<number>`COUNT(*)::int` }).from(teamMembers).where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.status, "active")));
      if ((roster[0]?.n ?? 0) >= 10) throw conflict("Roster limit reached (10 players)");

      const [invite] = await db
        .insert(teamInvitations)
        .values({
          teamId: team.id,
          invitedUserId: target.id,
          invitedEmail: target.email,
          invitedBy: captain.id,
          message: input.message ?? null,
          role: input.role,
          status: "pending",
          expiresAt: new Date(Date.now() + 7 * 86400_000),
        })
        .returning();

      await audit({ actorId: captain.id, actorEmail: captain.email, action: "team.invitation_sent", entity: "team_invitation", entityId: invite.id, meta: { teamId: team.id } });
      await notify({
        userId: target.id,
        type: "team_invitation",
        title: `${team.name} invited you`,
        body: input.message ?? `Captain ${team.captainName ?? team.name} wants you on the roster.`,
        link: "/dashboard/teams",
        data: { teamId: team.id, invitationId: invite.id },
      });
      return ok(invite, { status: 201 });
    }

    case "invitations": {
      await requireCaptain(actor, team.id);
      const input = await readBody(req, z.object({ invitationId: z.string().uuid(), action: z.enum(["cancel"]) }));
      const [updated] = await db
        .update(teamInvitations)
        .set({ status: "cancelled", respondedAt: new Date() })
        .where(and(eq(teamInvitations.id, input.invitationId), eq(teamInvitations.teamId, team.id), eq(teamInvitations.status, "pending")))
        .returning();
      if (!updated) throw notFound("Pending invitation not found");
      await audit({ actorId: actor!.id, actorEmail: actor!.email, action: "team.invitation_cancelled", entity: "team_invitation", entityId: updated.id });
      return ok(updated);
    }

    case "members": {
      const captain = await requireCaptain(actor, team.id);
      const input = await readBody(req, memberActionSchema);
      const [member] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.userId, input.userId), eq(teamMembers.status, "active")))
        .limit(1);
      if (!member) throw notFound("Member not found");

      if (input.action === "remove") {
        if (member.role === "captain" && !can(captain, PERMISSIONS.TEAM_MANAGE_ANY)) throw conflict("Transfer captaincy before removing the captain");
        await db.update(teamMembers).set({ status: "removed" }).where(eq(teamMembers.id, member.id));
        await db.update(profiles).set({ teamId: null }).where(eq(profiles.userId, input.userId));
        await notify({ userId: input.userId, type: "team_update", title: `You were removed from ${team.name}`, body: "The captain updated the roster.", link: "/dashboard/teams", push: false });
        await audit({ actorId: captain.id, actorEmail: captain.email, action: "team.member_removed", entity: "team", entityId: team.id, meta: { removedUserId: input.userId } });
        return ok({ removed: true });
      }

      if (input.action === "promote") {
        await db.update(teamMembers).set({ role: "member" }).where(eq(teamMembers.id, member.id));
        await audit({ actorId: captain.id, actorEmail: captain.email, action: "team.member_promoted", entity: "team", entityId: team.id, meta: { userId: input.userId } });
        return ok({ promoted: true });
      }

      await db.update(teamMembers).set({ role: "substitute" }).where(eq(teamMembers.id, member.id));
      await audit({ actorId: captain.id, actorEmail: captain.email, action: "team.member_demoted", entity: "team", entityId: team.id, meta: { userId: input.userId } });
      return ok({ demoted: true });
    }

    case "leave": {
      if (!actor) throw forbidden("Sign in to leave a team");
      const [member] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.userId, actor.id), eq(teamMembers.status, "active")))
        .limit(1);
      if (!member) throw notFound("You are not a member of this team");
      if (member.role === "captain" && !can(actor, PERMISSIONS.TEAM_MANAGE_ANY)) {
        throw conflict("Transfer captaincy to another member before leaving");
      }
      await db.update(teamMembers).set({ status: "left" }).where(eq(teamMembers.id, member.id));
      await db.update(profiles).set({ teamId: null }).where(eq(profiles.userId, actor.id));
      await audit({ actorId: actor.id, actorEmail: actor.email, action: "team.left", entity: "team", entityId: team.id });
      return ok({ left: true });
    }

    case "disband": {
      const captain = await requireCaptain(actor, team.id);
      await db.update(teamMembers).set({ status: "removed" }).where(eq(teamMembers.teamId, team.id));
      await db.update(profiles).set({ teamId: null }).where(eq(profiles.teamId, team.id));
      const [updated] = await db.update(teams).set({ status: "disbanded", updatedAt: new Date() }).where(eq(teams.id, team.id)).returning();
      await audit({ actorId: captain.id, actorEmail: captain.email, action: "team.disbanded", entity: "team", entityId: team.id, severity: "warning" });
      return ok(updated);
    }

    default:
      throw badRequest(`Unknown team action: ${action ?? "(none)"}`);
  }
});
