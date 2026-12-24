/**
 * GET  /api/invitations        my pending team invitations (+ outgoing if captain)
 * POST /api/invitations        accept or reject an invitation
 */
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { profiles, teamInvitations, teamMembers, teams } from "@/db/schema";
import { conflict, forbidden, notFound, ok, readBody } from "@/lib/http";
import { safePlain } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { getSessionUser } from "@/lib/rbac";
import { invitationResponseSchema } from "@/lib/validation";
import { notify } from "@/lib/notify";

export const dynamic = "force-dynamic";

export const GET = safePlain(async () => {
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to view invitations");

  const received = await db
    .select({
      id: teamInvitations.id,
      status: teamInvitations.status,
      message: teamInvitations.message,
      role: teamInvitations.role,
      createdAt: teamInvitations.createdAt,
      expiresAt: teamInvitations.expiresAt,
      teamId: teams.id,
      teamName: teams.name,
      teamTag: teams.tag,
      teamLogo: teams.logoUrl,
      captainName: profiles.username,
    })
    .from(teamInvitations)
    .innerJoin(teams, eq(teams.id, teamInvitations.teamId))
    .leftJoin(profiles, eq(profiles.userId, teams.captainId))
    .where(eq(teamInvitations.invitedUserId, actor.id))
    .orderBy(desc(teamInvitations.createdAt))
    .limit(50);

  return ok({ items: received, pending: received.filter((r) => r.status === "pending").length });
});

export const POST = safePlain(async (req) => {
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to respond to invitations");
  const input = await readBody(req, invitationResponseSchema);

  const [invite] = await db
    .select()
    .from(teamInvitations)
    .where(and(eq(teamInvitations.id, input.invitationId), eq(teamInvitations.invitedUserId, actor.id)))
    .limit(1);
  if (!invite) throw notFound("Invitation not found");
  if (invite.status !== "pending") throw conflict(`Invitation already ${invite.status}`);
  if (invite.expiresAt && invite.expiresAt.getTime() < Date.now()) {
    await db.update(teamInvitations).set({ status: "expired" }).where(eq(teamInvitations.id, invite.id));
    throw conflict("This invitation has expired");
  }

  const [team] = await db.select().from(teams).where(eq(teams.id, invite.teamId)).limit(1);
  if (!team) throw notFound("Team no longer exists");

  if (input.decision === "accepted") {
    const [existing] = await db
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(and(eq(teamMembers.userId, actor.id), eq(teamMembers.status, "active")))
      .limit(1);
    if (existing) throw conflict("You already belong to a team. Leave it first.");

    const roster = await db.select({ n: sql<number>`COUNT(*)::int` }).from(teamMembers).where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.status, "active")));
    if ((roster[0]?.n ?? 0) >= 10) throw conflict("That roster is full");

    await db.transaction(async (tx) => {
      await tx.update(teamInvitations).set({ status: "accepted", respondedAt: new Date() }).where(eq(teamInvitations.id, invite.id));
      await tx.insert(teamMembers).values({ teamId: team.id, userId: actor.id, role: invite.role, status: "active" }).onConflictDoUpdate({ target: [teamMembers.teamId, teamMembers.userId], set: { status: "active", role: invite.role, joinedAt: new Date() } });
      await tx.update(profiles).set({ teamId: team.id, updatedAt: new Date() }).where(eq(profiles.userId, actor.id));
    });

    if (team.captainId) {
      await notify({ userId: team.captainId, type: "team_update", title: `${actor.profile?.username ?? "A player"} joined ${team.name}`, body: "Your roster was updated.", link: `/teams/${team.id}`, push: false });
    }
  } else {
    await db.update(teamInvitations).set({ status: "rejected", respondedAt: new Date() }).where(eq(teamInvitations.id, invite.id));
  }

  await audit({ actorId: actor.id, actorEmail: actor.email, action: `team.invitation_${input.decision}`, entity: "team_invitation", entityId: invite.id, meta: { teamId: team.id } });
  return ok({ decision: input.decision, teamId: team.id, teamName: team.name });
});
