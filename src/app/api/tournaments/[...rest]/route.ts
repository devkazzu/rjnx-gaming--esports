/**
 * Tournament resource API.
 *
 * GET    /api/tournaments/:idOrSlug              details + counters + my registration + schedule
 * GET    /api/tournaments/:id/participants       approved/pending roster (public fields only)
 * PATCH  /api/tournaments/:id                    staff edit
 * DELETE /api/tournaments/:id                    staff delete (super admin / tournament.delete)
 * POST   /api/tournaments/:id/register           player registers (window, capacity, waitlist)
 * POST   /api/tournaments/:id/cancel             player cancels own registration
 * POST   /api/tournaments/:id/status             staff status transitions
 * POST   /api/tournaments/:id/registrations      staff approve/reject/waitlist
 * POST   /api/tournaments/:id/generate-matches   automatic bracket / lobby generation
 * POST   /api/tournaments/:id/announce           broadcast to registered players
 */
import { z } from "zod";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  games,
  matchParticipants,
  matches,
  notifications,
  profiles,
  teams,
  tournamentRegistrations,
  tournaments,
  users,
} from "@/db/schema";
import { badRequest, conflict, enforceRateLimit, forbidden, notFound, ok, readBody } from "@/lib/http";
import { safe } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { can, getSessionUser, PERMISSIONS, type SessionUser } from "@/lib/rbac";
import { broadcast, notify } from "@/lib/notify";
import { bracketSchema, registrationReviewSchema, registrationSchema, standingsSchema, tournamentPatchSchema } from "@/lib/validation";
import { planStages, tournamentStandings } from "@/lib/standings";
import { matchEvents } from "@/db/schema";

export const dynamic = "force-dynamic";

type Params = { rest: string[] };

async function findTournament(key: string) {
  const [row] = await db
    .select({ t: tournaments, game: games })
    .from(tournaments)
    .innerJoin(games, eq(games.id, tournaments.gameId))
    .where(sql`${tournaments.id}::text = ${key} OR ${tournaments.slug} = ${key} OR ${tournaments.tournamentCode} = ${key}`)
    .limit(1);
  if (!row) return null;
  return { ...row.t, game: { id: row.game.id, name: row.game.name, slug: row.game.slug, shortName: row.game.shortName } };
}

function requireStaff(actor: SessionUser | null, permission: keyof typeof PERMISSIONS): SessionUser {
  if (!actor) throw forbidden("Sign in to continue");
  if (!can(actor, PERMISSIONS[permission])) throw forbidden(`${PERMISSIONS[permission]} permission required`);
  return actor;
}

export const GET = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const key = rest[0];
  if (!key) throw notFound("Tournament not found");

  const tournament = await findTournament(key);
  if (!tournament) throw notFound("Tournament not found");

  const actor = await getSessionUser();
  const hidden = ["draft", "archived", "cancelled"].includes(tournament.status);
  if (hidden && !can(actor, PERMISSIONS.TOURNAMENT_VIEW_ALL)) throw notFound("Tournament not found");

  if (rest[1] === "standings") {
    const rows = await tournamentStandings(tournament.id);
    return ok({
      tournamentId: tournament.id,
      scoringConfig: tournament.scoringConfig ?? {},
      publishedAt: tournament.standingsPublishedAt,
      winnerUserId: tournament.winnerUserId,
      winnerTeamId: tournament.winnerTeamId,
      items: rows,
      total: rows.length,
    });
  }

  if (rest[1] === "participants") {
    const rows = await db
      .select({
        id: tournamentRegistrations.id,
        status: tournamentRegistrations.status,
        ign: tournamentRegistrations.ign,
        waitlistPosition: tournamentRegistrations.waitlistPosition,
        createdAt: tournamentRegistrations.createdAt,
        userId: profiles.userId,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        playerId: profiles.playerId,
        country: profiles.country,
        rating: profiles.rating,
        teamName: teams.name,
        teamId: teams.id,
      })
      .from(tournamentRegistrations)
      .innerJoin(profiles, eq(profiles.userId, tournamentRegistrations.userId))
      .leftJoin(teams, eq(teams.id, profiles.teamId))
      .where(eq(tournamentRegistrations.tournamentId, tournament.id))
      .orderBy(asc(tournamentRegistrations.createdAt));

    const isStaff = can(actor, PERMISSIONS.REGISTRATION_MANAGE);
    // Public view exposes competition data only — never emails or private ids.
    const items = rows
      .filter((r) => isStaff || r.status === "approved")
      .map((r) =>
        isStaff
          ? r
          : {
              id: r.id,
              status: r.status,
              username: r.username,
              displayName: r.displayName,
              avatarUrl: r.avatarUrl,
              playerId: r.playerId,
              country: r.country,
              rating: r.rating,
              ign: r.ign,
              teamName: r.teamName,
            },
      );
    return ok({ tournamentId: tournament.id, items, total: items.length });
  }

  const counters = await db
    .select({
      approved: sql<number>`COUNT(*) FILTER (WHERE ${tournamentRegistrations.status} = 'approved')::int`,
      pending: sql<number>`COUNT(*) FILTER (WHERE ${tournamentRegistrations.status} = 'pending')::int`,
      waitlisted: sql<number>`COUNT(*) FILTER (WHERE ${tournamentRegistrations.status} = 'waitlisted')::int`,
    })
    .from(tournamentRegistrations)
    .where(eq(tournamentRegistrations.tournamentId, tournament.id));

  const schedule = await db
    .select({
      id: matches.id,
      matchCode: matches.matchCode,
      name: matches.name,
      stage: matches.stage,
      round: matches.round,
      mapName: matches.mapName,
      scheduledAt: matches.scheduledAt,
      status: matches.status,
      resultStatus: matches.resultStatus,
      roomReleasedAt: matches.roomReleasedAt,
    })
    .from(matches)
    .where(eq(matches.tournamentId, tournament.id))
    .orderBy(asc(matches.scheduledAt));

  let myRegistration = null;
  if (actor) {
    const [mine] = await db
      .select()
      .from(tournamentRegistrations)
      .where(and(eq(tournamentRegistrations.tournamentId, tournament.id), eq(tournamentRegistrations.userId, actor.id)))
      .limit(1);
    myRegistration = mine ?? null;
    await db.update(tournaments).set({ views: sql`${tournaments.views} + 1` }).where(eq(tournaments.id, tournament.id));
  }

  const standings = tournament.status === "live" || tournament.status === "completed" || tournament.standingsPublishedAt
    ? await tournamentStandings(tournament.id)
    : [];

  return ok({
    tournament,
    standings,
    registered: counters[0]?.approved ?? 0,
    pending: counters[0]?.pending ?? 0,
    waitlisted: counters[0]?.waitlisted ?? 0,
    slotsLeft: Math.max(0, tournament.maxParticipants - (counters[0]?.approved ?? 0)),
    registrationOpen:
      tournament.status === "registration_open" ||
      (tournament.registrationOpensAt <= new Date() &&
        tournament.registrationClosesAt >= new Date() &&
        !["completed", "cancelled", "archived", "draft"].includes(tournament.status)),
    schedule,
    myRegistration,
    canManage: can(actor, PERMISSIONS.TOURNAMENT_UPDATE),
  });
});

export const PATCH = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const actor = requireStaff(await getSessionUser(), "TOURNAMENT_UPDATE");
  const tournament = await findTournament(rest[0]);
  if (!tournament) throw notFound("Tournament not found");

  const input = await readBody(req, tournamentPatchSchema);
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  const dateFields = ["startsAt", "endsAt", "registrationOpensAt", "registrationClosesAt"] as const;
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined) continue;
    if ((dateFields as readonly string[]).includes(k)) {
      patch[k] = v === null ? null : new Date(v as string);
    } else {
      patch[k] = v;
    }
  }

  const [updated] = await db
    .update(tournaments)
    .set(patch)
    .where(eq(tournaments.id, tournament.id))
    .returning();

  await audit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "tournament.updated",
    entity: "tournament",
    entityId: tournament.id,
    meta: { fields: Object.keys(patch).filter((k) => k !== "updatedAt") },
  });

  return ok(updated);
});

export const DELETE = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const actor = requireStaff(await getSessionUser(), "TOURNAMENT_DELETE");
  const tournament = await findTournament(rest[0]);
  if (!tournament) throw notFound("Tournament not found");

  const registrations = await db
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(tournamentRegistrations)
    .where(eq(tournamentRegistrations.tournamentId, tournament.id));
  if ((registrations[0]?.n ?? 0) > 0 && tournament.status !== "draft") {
    throw conflict("Tournaments with registrations must be cancelled or archived, not deleted");
  }

  await db.delete(tournaments).where(eq(tournaments.id, tournament.id));
  await audit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: "tournament.deleted",
    entity: "tournament",
    entityId: tournament.id,
    severity: "critical",
    meta: { name: tournament.name },
  });
  return ok({ deleted: true });
});

export const POST = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const key = rest[0];
  const action = rest[1];
  const tournament = await findTournament(key);
  if (!tournament) throw notFound("Tournament not found");

  switch (action) {
    case "register": {
      await enforceRateLimit("tournament:register", 20, 600);
      const actor = await getSessionUser();
      if (!actor) throw forbidden("Sign in to register");
      if (actor.status === "suspended") throw forbidden("Suspended accounts cannot register");

      const [user] = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
      const requiresVerification = actor.emailVerifiedAt === null && user?.emailVerifiedAt === null;
      if (requiresVerification) throw forbidden("Verify your email address before registering");

      const now = new Date();
      if (now < tournament.registrationOpensAt) throw conflict("Registration has not opened yet");
      if (now > tournament.registrationClosesAt) throw conflict("Registration is closed");
      if (["completed", "cancelled", "archived", "draft"].includes(tournament.status)) throw conflict("This tournament is not accepting registrations");

      const input = await readBody(req, registrationSchema);

      const [existing] = await db
        .select()
        .from(tournamentRegistrations)
        .where(and(eq(tournamentRegistrations.tournamentId, tournament.id), eq(tournamentRegistrations.userId, actor.id)))
        .limit(1);
      if (existing && existing.status !== "cancelled" && existing.status !== "rejected") {
        throw conflict(`You already have a ${existing.status} registration for this tournament`);
      }

      const teamRoster = tournament.teamSize > 1;
      let teamId = input.teamId ?? actor.profile?.teamId ?? null;
      if (teamRoster) {
        if (!teamId) throw conflict(`This is a ${tournament.mode} event — join or create a team first`);
        const [team] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
        if (!team) throw notFound("Team not found");
        if (team.status !== "active") throw conflict("That team is not active");
      }

      const approvedCount = await db
        .select({ n: sql<number>`COUNT(*)::int` })
        .from(tournamentRegistrations)
        .where(and(eq(tournamentRegistrations.tournamentId, tournament.id), eq(tournamentRegistrations.status, "approved")));
      const full = (approvedCount[0]?.n ?? 0) >= tournament.maxParticipants;

      let status: "pending" | "approved" | "waitlisted" = "approved";
      if (full) {
        if (!tournament.allowWaitlist) throw conflict("This tournament is full");
        status = "waitlisted";
      } else if (tournament.requiresApproval) {
        status = "pending";
      }

      const waitlistPosition =
        status === "waitlisted"
          ? Number(
              (
                await db
                  .select({ n: sql<number>`COALESCE(MAX(${tournamentRegistrations.waitlistPosition}),0)::int` })
                  .from(tournamentRegistrations)
                  .where(and(eq(tournamentRegistrations.tournamentId, tournament.id), eq(tournamentRegistrations.status, "waitlisted")))
              )[0]?.n ?? 0,
            ) + 1
          : null;

      const payload = {
        tournamentId: tournament.id,
        userId: actor.id,
        teamId,
        status,
        waitlistPosition,
        ign: input.ign ?? actor.profile?.inGameName ?? actor.profile?.username ?? null,
        gameUid: input.gameUid ?? actor.profile?.gameUid ?? null,
        notes: input.notes ?? null,
        updatedAt: new Date(),
      };

      const [row] = existing
        ? await db.update(tournamentRegistrations).set({ ...payload, reviewedAt: null, reviewedBy: null }).where(eq(tournamentRegistrations.id, existing.id)).returning()
        : await db.insert(tournamentRegistrations).values(payload).returning();

      await audit({
        actorId: actor.id,
        actorEmail: actor.email,
        action: "registration.created",
        entity: "tournament_registration",
        entityId: row.id,
        meta: { tournamentId: tournament.id, status },
      });

      await notify({
        userId: actor.id,
        type: status === "approved" ? "registration_confirmed" : status === "waitlisted" ? "registration_waitlisted" : "registration_confirmed",
        title:
          status === "approved"
            ? `Registration confirmed: ${tournament.name}`
            : status === "waitlisted"
              ? `You are on the waiting list: ${tournament.name}`
              : `Registration received: ${tournament.name}`,
        body:
          status === "approved"
            ? `You are in. Room credentials appear in Match Center 15 minutes before your first match.`
            : status === "waitlisted"
              ? `Position #${waitlistPosition}. You will be promoted automatically if a slot frees up.`
              : `This event requires staff approval — we will notify you as soon as it is reviewed.`,
        link: `/tournaments/${tournament.slug}`,
      });

      return ok({ registration: row, status, waitlistPosition }, { status: 201 });
    }

    case "cancel": {
      const actor = await getSessionUser();
      if (!actor) throw forbidden("Sign in to cancel a registration");
      const [row] = await db
        .select()
        .from(tournamentRegistrations)
        .where(and(eq(tournamentRegistrations.tournamentId, tournament.id), eq(tournamentRegistrations.userId, actor.id)))
        .limit(1);
      if (!row) throw notFound("You are not registered for this tournament");
      if (row.status === "cancelled") throw conflict("Registration already cancelled");

      const [matchRow] = await db
        .select({ id: matches.id })
        .from(matches)
        .innerJoin(matchParticipants, eq(matchParticipants.matchId, matches.id))
        .where(and(eq(matches.tournamentId, tournament.id), eq(matchParticipants.userId, actor.id), inArray(matches.status, ["live", "completed"])))
        .limit(1);
      if (matchRow) throw conflict("You cannot cancel after your matches have started");

      await db.update(tournamentRegistrations).set({ status: "cancelled", updatedAt: new Date() }).where(eq(tournamentRegistrations.id, row.id));
      await promoteFromWaitlist(tournament.id);

      await audit({ actorId: actor.id, actorEmail: actor.email, action: "registration.cancelled", entity: "tournament_registration", entityId: row.id });
      await notify({ userId: actor.id, type: "registration_rejected", title: `Registration cancelled: ${tournament.name}`, body: "Your slot has been released. You can register again until the deadline.", link: `/tournaments/${tournament.slug}`, push: false });
      return ok({ cancelled: true });
    }

    case "status": {
      const actor = requireStaff(await getSessionUser(), "TOURNAMENT_PUBLISH");
      const body = await readBody(req, z.object({ status: z.enum(["draft", "published", "registration_open", "registration_closed", "live", "completed", "cancelled", "archived"]), isFeatured: z.boolean().optional() }));
      const [updated] = await db
        .update(tournaments)
        .set({ status: body.status, isFeatured: body.isFeatured ?? tournament.isFeatured, updatedAt: new Date() })
        .where(eq(tournaments.id, tournament.id))
        .returning();

      await audit({ actorId: actor.id, actorEmail: actor.email, action: "tournament.status_changed", entity: "tournament", entityId: tournament.id, meta: { from: tournament.status, to: body.status } });

      if (["live", "cancelled", "completed", "registration_open"].includes(body.status)) {
        const registered = await db
          .select({ userId: tournamentRegistrations.userId })
          .from(tournamentRegistrations)
          .where(and(eq(tournamentRegistrations.tournamentId, tournament.id), inArray(tournamentRegistrations.status, ["approved", "waitlisted"])));
        const label =
          body.status === "live"
            ? `${tournament.name} is LIVE`
            : body.status === "cancelled"
              ? `${tournament.name} was cancelled`
              : body.status === "completed"
                ? `${tournament.name} completed`
                : `Registration open: ${tournament.name}`;
        await broadcast({
          title: label,
          body:
            body.status === "live"
              ? "Head to Match Center now — room credentials are being released."
              : body.status === "cancelled"
                ? "The organiser cancelled this event. Any prize eligibility is void."
                : body.status === "completed"
                  ? "Final results are published and the leaderboard has been updated."
                  : "Slots are limited — secure yours before the deadline.",
          type: "tournament_announcement",
          link: `/tournaments/${tournament.slug}`,
          userIds: registered.map((r) => r.userId),
        });
      }
      return ok(updated);
    }

    case "registrations": {
      const actor = requireStaff(await getSessionUser(), "REGISTRATION_MANAGE");
      const input = await readBody(req, registrationReviewSchema.extend({ registrationId: z.string().uuid() }));
      const [registration] = await db
        .select()
        .from(tournamentRegistrations)
        .where(and(eq(tournamentRegistrations.id, input.registrationId), eq(tournamentRegistrations.tournamentId, tournament.id)))
        .limit(1);
      if (!registration) throw notFound("Registration not found");

      const [updated] = await db
        .update(tournamentRegistrations)
        .set({ status: input.status, reviewedBy: actor.id, reviewedAt: new Date(), reviewNotes: input.notes ?? null, updatedAt: new Date() })
        .where(eq(tournamentRegistrations.id, registration.id))
        .returning();

      if (input.status === "approved") await promoteFromWaitlist(tournament.id);

      await audit({ actorId: actor.id, actorEmail: actor.email, action: `registration.${input.status}`, entity: "tournament_registration", entityId: registration.id, meta: { tournamentId: tournament.id, notes: input.notes ?? null } });
      await notify({
        userId: registration.userId,
        type: input.status === "approved" ? "registration_confirmed" : input.status === "rejected" ? "registration_rejected" : "registration_waitlisted",
        title: `Registration ${input.status}: ${tournament.name}`,
        body: input.notes ?? (input.status === "approved" ? "Your slot is confirmed. Good luck." : `Status updated to ${input.status}.`),
        link: `/tournaments/${tournament.slug}`,
      });
      return ok(updated);
    }

    case "generate-matches": {
      const actor = requireStaff(await getSessionUser(), "MATCH_CREATE");
      const body = await readBody(req, z.object({ count: z.coerce.number().int().min(1).max(12).default(1), stage: z.enum(["group", "qualifier", "quarterfinal", "semifinal", "final"]).default("group"), firstStart: z.string().optional() }));

      const approved = await db
        .select({ userId: tournamentRegistrations.userId, teamId: tournamentRegistrations.teamId, ign: tournamentRegistrations.ign })
        .from(tournamentRegistrations)
        .where(and(eq(tournamentRegistrations.tournamentId, tournament.id), eq(tournamentRegistrations.status, "approved")))
        .orderBy(asc(tournamentRegistrations.createdAt));
      if (approved.length < 2) throw conflict("At least two approved participants are required to generate matches");

      const countRows = await db.select({ n: sql<number>`COUNT(*)::int` }).from(matches);
      let seq = Number(countRows[0]?.n ?? 0);
      const start = body.firstStart ? new Date(body.firstStart).getTime() : tournament.startsAt.getTime();
      const created: string[] = [];

      for (let i = 0; i < body.count; i += 1) {
        seq += 1;
        const [match] = await db
          .insert(matches)
          .values({
            matchCode: `RJNX-M-${String(seq).padStart(4, "0")}`,
            tournamentId: tournament.id,
            gameId: tournament.gameId,
            name: `${tournament.name} — ${body.stage} ${i + 1}`,
            stage: body.stage,
            round: i + 1,
            mode: tournament.mode,
            mapName: tournament.mapName,
            scheduledAt: new Date(start + i * 3600_000),
            status: "scheduled",
            maxParticipants: Math.max(tournament.maxParticipants, approved.length),
            createdBy: actor.id,
          })
          .returning({ id: matches.id });

        let slot = 0;
        for (const participant of approved) {
          slot += 1;
          await db.insert(matchParticipants).values({
            matchId: match.id,
            userId: tournament.teamSize > 1 ? null : participant.userId,
            teamId: tournament.teamSize > 1 ? participant.teamId : null,
            slot,
            seed: slot,
            ign: participant.ign ?? null,
            status: "confirmed",
          });
        }
        created.push(match.id);
      }

      await audit({ actorId: actor.id, actorEmail: actor.email, action: "match.generated", entity: "tournament", entityId: tournament.id, meta: { matches: created.length, stage: body.stage, participants: approved.length } });
      return ok({ created: created.length, matchIds: created }, { status: 201 });
    }

    case "generate-bracket": {
      const actor = requireStaff(await getSessionUser(), "BRACKET_MANAGE");
      const body = await readBody(req, bracketSchema);

      const approved = await db
        .select({ userId: tournamentRegistrations.userId, teamId: tournamentRegistrations.teamId, ign: tournamentRegistrations.ign, rating: profiles.rating })
        .from(tournamentRegistrations)
        .innerJoin(profiles, eq(profiles.userId, tournamentRegistrations.userId))
        .where(and(eq(tournamentRegistrations.tournamentId, tournament.id), eq(tournamentRegistrations.status, "approved")));

      if (approved.length < tournament.minParticipants) {
        throw conflict(`At least ${tournament.minParticipants} approved participants are required (currently ${approved.length})`);
      }

      const plan = planStages(approved.length, tournament.teamSize, body.stages);
      // Seed by rating so stronger competitors are distributed across lobbies.
      const seeded = [...approved].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
      const countRows = await db.select({ n: sql<number>`COUNT(*)::int` }).from(matches);
      let seq = Number(countRows[0]?.n ?? 0);
      const created: Array<{ id: string; stage: string; name: string }> = [];
      const stagePlan: Array<{ stage: string; rounds: number; label: string }> = [];

      for (const [stageIndex, stage] of plan.entries()) {
        const perLobby = tournament.teamSize > 1 ? Math.min(8, Math.max(2, stage.slots)) : Math.min(16, Math.max(2, stage.slots));
        const lobbyCount = stage.stage === "group" ? Math.max(1, Math.ceil(seeded.length / perLobby)) : 1;
        stagePlan.push({ stage: stage.stage, rounds: lobbyCount, label: stage.label });

        for (let lobby = 0; lobby < lobbyCount; lobby += 1) {
          seq += 1;
          const scheduledAt = new Date(
            (body.firstStart ? new Date(body.firstStart).getTime() : tournament.startsAt.getTime()) +
              stageIndex * body.minutesBetween * 60_000 * lobbyCount +
              lobby * body.minutesBetween * 60_000,
          );
          const [match] = await db
            .insert(matches)
            .values({
              matchCode: `RJNX-M-${String(seq).padStart(4, "0")}`,
              tournamentId: tournament.id,
              gameId: tournament.gameId,
              name: `${tournament.name} — ${stage.label}${lobbyCount > 1 ? ` Lobby ${lobby + 1}` : ""}`,
              stage: stage.stage as "group",
              round: lobby + 1,
              mode: tournament.mode,
              mapName: tournament.mapName,
              scheduledAt,
              status: "scheduled",
              maxParticipants: perLobby,
              createdBy: actor.id,
            })
            .returning({ id: matches.id });

          const slice = stage.stage === "group"
            ? seeded.filter((_, i) => i % lobbyCount === lobby).slice(0, perLobby)
            : seeded.slice(0, perLobby);

          let slot = 0;
          for (const participant of slice) {
            slot += 1;
            await db.insert(matchParticipants).values({
              matchId: match.id,
              userId: tournament.teamSize > 1 ? null : participant.userId,
              teamId: tournament.teamSize > 1 ? participant.teamId : null,
              slot,
              seed: slot,
              ign: participant.ign ?? null,
              status: "confirmed",
            });
          }
          created.push({ id: match.id, stage: stage.stage, name: `${stage.label}${lobbyCount > 1 ? ` Lobby ${lobby + 1}` : ""}` });

          await db.insert(matchEvents).values({
            matchId: match.id,
            sequence: 1,
            type: "scheduled",
            title: "Fixture generated",
            description: `Auto-seeded ${stage.label} lobby from ${approved.length} approved entries (rating seeding).`,
            actorId: actor.id,
          });
        }
      }

      await db
        .update(tournaments)
        .set({ stagePlan, currentStage: plan[0]?.stage ?? null, status: tournament.status === "draft" ? "published" : tournament.status, updatedAt: new Date() })
        .where(eq(tournaments.id, tournament.id));

      await audit({
        actorId: actor.id,
        actorEmail: actor.email,
        action: "bracket.generated",
        entity: "tournament",
        entityId: tournament.id,
        meta: { stages: stagePlan, matches: created.length, participants: approved.length },
      });

      const registered = await db
        .select({ userId: tournamentRegistrations.userId })
        .from(tournamentRegistrations)
        .where(and(eq(tournamentRegistrations.tournamentId, tournament.id), eq(tournamentRegistrations.status, "approved")));
      await broadcast({
        title: `Bracket published: ${tournament.name}`,
        body: `${created.length} fixture(s) across ${stagePlan.length} stage(s). Room credentials are released 15 minutes before each lobby.`,
        type: "match_reminder",
        link: `/tournaments/${tournament.slug}`,
        userIds: registered.map((r) => r.userId),
      });

      return ok({ created, stagePlan, matches: created.length }, { status: 201 });
    }

    case "publish-standings": {
      const actor = requireStaff(await getSessionUser(), "WINNER_PUBLISH");
      const body = await readBody(req, standingsSchema);
      const standings = await tournamentStandings(tournament.id);
      if (!standings.length) throw conflict("No published results yet — standings cannot be computed");

      const winner = standings[0];
      await db
        .update(tournaments)
        .set({
          winnerUserId: winner.userId,
          winnerTeamId: winner.teamId,
          standingsPublishedAt: new Date(),
          status: "completed",
          currentStage: "final",
          updatedAt: new Date(),
        })
        .where(eq(tournaments.id, tournament.id));

      await audit({
        actorId: actor.id,
        actorEmail: actor.email,
        action: "tournament.standings_published",
        entity: "tournament",
        entityId: tournament.id,
        severity: "warning",
        meta: { winner: winner.name, winnerPoints: winner.totalPoints, note: body.note ?? null },
      });

      if (body.announce) {
        const participants = await db
          .select({ userId: tournamentRegistrations.userId })
          .from(tournamentRegistrations)
          .where(and(eq(tournamentRegistrations.tournamentId, tournament.id), inArray(tournamentRegistrations.status, ["approved", "waitlisted"])));

        await broadcast({
          title: `${tournament.name} — final standings`,
          body: `Champion: ${winner.name} with ${winner.totalPoints} points. Full standings are published on the tournament page.`,
          type: "winner_announcement",
          link: `/tournaments/${tournament.slug}`,
          userIds: participants.map((p) => p.userId),
        });

        if (winner.userId) {
          await notify({
            userId: winner.userId,
            type: "winner_announcement",
            title: `You conquered ${tournament.name}`,
            body: `Champion with ${winner.totalPoints} points. Prize distribution is handled by the finance team.`,
            link: `/tournaments/${tournament.slug}`,
          });
        }
      }

      return ok({ standings, winner, published: true });
    }

    case "announce": {
      const actor = requireStaff(await getSessionUser(), "CONTENT_MANAGE");
      const body = await readBody(req, z.object({ title: z.string().min(3).max(200), body: z.string().min(3).max(4000) }));
      const registered = await db
        .select({ userId: tournamentRegistrations.userId })
        .from(tournamentRegistrations)
        .where(and(eq(tournamentRegistrations.tournamentId, tournament.id), eq(tournamentRegistrations.status, "approved")));
      const count = await broadcast({ title: body.title, body: body.body, type: "tournament_announcement", link: `/tournaments/${tournament.slug}`, userIds: registered.map((r) => r.userId) });
      await audit({ actorId: actor.id, actorEmail: actor.email, action: "tournament.announced", entity: "tournament", entityId: tournament.id, meta: { recipients: count } });
      return ok({ notified: count });
    }

    default:
      throw badRequest(`Unknown tournament action: ${action ?? "(none)"}`);
  }
});

/** Promotes waitlisted players when a slot frees up. */
async function promoteFromWaitlist(tournamentId: string) {
  const [capacity] = await db.select({ max: tournaments.maxParticipants }).from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  if (!capacity) return;
  const [countRow] = await db
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(tournamentRegistrations)
    .where(and(eq(tournamentRegistrations.tournamentId, tournamentId), eq(tournamentRegistrations.status, "approved")));
  let free = capacity.max - (countRow?.n ?? 0);
  if (free <= 0) return;

  const waiting = await db
    .select()
    .from(tournamentRegistrations)
    .where(and(eq(tournamentRegistrations.tournamentId, tournamentId), eq(tournamentRegistrations.status, "waitlisted")))
    .orderBy(asc(tournamentRegistrations.waitlistPosition))
    .limit(free);

  for (const row of waiting) {
    await db.update(tournamentRegistrations).set({ status: "approved", waitlistPosition: null, updatedAt: new Date() }).where(eq(tournamentRegistrations.id, row.id));
    await notify({
      userId: row.userId,
      type: "registration_confirmed",
      title: "You moved off the waiting list",
      body: "A slot opened up and your registration is now confirmed.",
      link: "/dashboard/tournaments",
    });
    free -= 1;
  }
}
