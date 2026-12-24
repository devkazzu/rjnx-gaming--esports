/**
 * ADMIN COMMAND CENTER API — every handler re-checks permissions server side
 * against the database (roles + granular permissions). Client role claims are
 * never trusted.
 *
 * GET    /api/admin/stats                     real counters, charts, activity feed
 * GET    /api/admin/players?q=&status=&page=  player management list
 * GET    /api/admin/players/:id               full player dossier
 * GET    /api/admin/teams | tournaments | registrations | matches | results
 * GET    /api/admin/disputes | reports | audit | staff | outbox
 * GET    /api/admin/content/:entity           news | announcements | banners | faqs | pages | settings
 * GET    /api/admin/export/:entity            CSV export
 * POST   /api/admin/staff                     create staff account with roles
 * POST   /api/admin/disputes/:id              resolve dispute
 * POST   /api/admin/reports/:id               resolve report
 * POST   /api/admin/broadcast                 announcement + push/in-app broadcast
 * POST   /api/admin/recalculate               recompute all stats, ranks, achievements
 * POST   /api/admin/content/:entity           create content record
 * PATCH  /api/admin/players/:id               suspend/unsuspend, roles, profile fields
 * PATCH  /api/admin/teams/:id                 moderate team
 * PATCH  /api/admin/staff/:id                 change staff roles
 * PATCH  /api/admin/content/:entity/:id       update content record
 * DELETE /api/admin/content/:entity/:id       delete content record
 * DELETE /api/admin/staff/:id                 revoke all staff roles from a user
 */
import { z } from "zod";
import { and, desc, eq, ilike, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  announcements,
  appSettings,
  auditLogs,
  banners,
  disputes,
  emailOutbox,
  faqs,
  financialTransactions,
  matchEvents,
  prizeDistributions,
  sessions,
  supportTickets,
  ticketAttachments,
  ticketMessages,
  games,
  matchParticipants,
  matchResults,
  matches,
  news,
  notifications,
  pages,
  permissions as permissionsTable,
  playerAchievements,
  profiles,
  rolePermissions,
  reports,
  resultRevisions,
  roles,
  teamMembers,
  teams,
  tournamentRegistrations,
  tournaments,
  userRoles,
  users,
} from "@/db/schema";
import { badRequest, conflict, enforceRateLimit, forbidden, notFound, ok, readBody, readQuery } from "@/lib/http";
import { safe } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { can, getSessionUser, PERMISSIONS, ROLE_KEYS, type PermissionKey, type SessionUser } from "@/lib/rbac";
import { listQuerySchema, announcementSchema, bannerSchema, faqSchema, newsSchema, pageSchema, playerAdminSchema, settingSchema, staffCreateSchema } from "@/lib/validation";
import { broadcast, notify } from "@/lib/notify";
import { hashPassword } from "@/lib/crypto";
import { tournamentStandings } from "@/lib/standings";
import { invalidateMaintenanceCache } from "@/lib/maintenance";
import { recalcAll } from "@/lib/stats";
import { slugify } from "@/lib/format";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";
type Params = { rest: string[] };

async function require(actor: SessionUser | null, key: PermissionKey): Promise<SessionUser> {
  if (!actor) throw forbidden("Sign in with a staff account");
  if (actor.status === "suspended") throw forbidden("This account is suspended");
  if (!actor.isStaff && !can(actor, key)) throw forbidden("Staff access required");
  if (!can(actor, key)) throw forbidden(`${key} permission required`);
  return actor;
}

type NonNullish<T> = { [K in keyof T]?: Exclude<T[K], null | undefined> };

/** Drizzle rejects `null` for NOT NULL columns — drop absent optionals instead. */
function stripNulls<T extends Record<string, unknown>>(value: T): NonNullish<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) if (v !== null && v !== undefined) out[k] = v;
  return out as NonNullish<T>;
}

function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const escape = (value: unknown) => {
    const str = value === null || value === undefined ? "" : String(value);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  return [headers.join(","), ...rows.map((r) => headers.map((h) => escape(r[h])).join(","))].join("\n");
}

export const GET = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const url = new URL(req.url);
  const resource = rest[0];
  const actor = await getSessionUser();

  switch (resource) {
    case "stats": {
      await require(actor, PERMISSIONS.ANALYTICS_VIEW);
      const [totalPlayers] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(users);
      const [activePlayers] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(users).where(and(eq(users.status, "active"), sql`${users.lastLoginAt} > now() - interval '30 days'`));
      const [suspended] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(users).where(eq(users.status, "suspended"));
      const [verified] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(users).where(sql`${users.emailVerifiedAt} IS NOT NULL`);
      const [totalTournaments] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(tournaments);
      const [activeTournaments] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(tournaments).where(inArray(tournaments.status, ["published", "registration_open", "registration_closed", "live"]));
      const [completedTournaments] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(tournaments).where(eq(tournaments.status, "completed"));
      const [totalTeams] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(teams);
      const [pendingRegistrations] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(tournamentRegistrations).where(eq(tournamentRegistrations.status, "pending"));
      const [pendingResults] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(matchResults).where(eq(matchResults.status, "submitted"));
      const [openDisputes] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(disputes).where(inArray(disputes.status, ["open", "investigating"]));
      const [openReports] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(reports).where(eq(reports.status, "open"));
      const [totalMatches] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(matches);
      const [liveMatches] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(matches).where(inArray(matches.status, ["live", "awaiting_results"]));
      const [unreadOnly] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(notifications).where(sql`${notifications.readAt} IS NULL`);

      const rangeParam = Number(url.searchParams.get("range") ?? "14");
      const rangeDays = [7, 14, 30, 90].includes(rangeParam) ? rangeParam : 14;
      const range = sql.raw(`interval '${rangeDays} days'`);

      const signups = await db.execute(
        sql`SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, COUNT(*)::int AS n
            FROM users WHERE created_at > now() - ${range} GROUP BY day ORDER BY day`,
      );
      const registrations = await db.execute(
        sql`SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, COUNT(*)::int AS n
            FROM tournament_registrations WHERE created_at > now() - ${range} GROUP BY day ORDER BY day`,
      );
      const retention = await db.execute(
        sql`WITH first_match AS (
              SELECT mp.user_id, MIN(m.completed_at) AS first_at
              FROM match_participants mp JOIN matches m ON m.id = mp.match_id
              WHERE m.result_status = 'published' AND mp.user_id IS NOT NULL
              GROUP BY mp.user_id
            ),
            later_match AS (
              SELECT DISTINCT mp.user_id FROM match_participants mp
              JOIN matches m ON m.id = mp.match_id
              WHERE m.result_status = 'published' AND m.completed_at > (SELECT first_at FROM first_match fm WHERE fm.user_id = mp.user_id)
            )
            SELECT COUNT(*)::int AS cohort, COUNT(lm.user_id)::int AS returned
            FROM first_match fm LEFT JOIN later_match lm ON lm.user_id = fm.user_id`,
      );
      const supportStats = await db.execute(
        sql`SELECT status, COUNT(*)::int AS n FROM support_tickets GROUP BY status ORDER BY n DESC`,
      );
      const financeStats = await db.execute(
        sql`SELECT type, COALESCE(SUM(amount),0)::bigint AS total, COUNT(*)::int AS n FROM financial_transactions GROUP BY type ORDER BY total DESC`,
      );
      const tournamentsByStatus = await db.execute(
        sql`SELECT status, COUNT(*)::int AS n FROM tournaments GROUP BY status ORDER BY n DESC`,
      );
      const matchesByStatus = await db.execute(
        sql`SELECT status, COUNT(*)::int AS n FROM matches GROUP BY status ORDER BY n DESC`,
      );
      const gamePopularity = await db.execute(
        sql`SELECT g.name, COUNT(t.id)::int AS n FROM games g LEFT JOIN tournaments t ON t.game_id = g.id GROUP BY g.id, g.name ORDER BY n DESC LIMIT 6`,
      );
      const activity = await db
        .select({ id: auditLogs.id, action: auditLogs.action, entity: auditLogs.entity, entityId: auditLogs.entityId, actorEmail: auditLogs.actorEmail, severity: auditLogs.severity, createdAt: auditLogs.createdAt })
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(12);

      const queue = await db
        .select({ id: matchResults.id, status: matchResults.status, createdAt: matchResults.createdAt, matchName: matches.name, matchCode: matches.matchCode })
        .from(matchResults)
        .innerJoin(matches, eq(matches.id, matchResults.matchId))
        .where(eq(matchResults.status, "submitted"))
        .orderBy(matchResults.createdAt)
        .limit(6);

      return ok({
        counters: {
          totalPlayers: Number(totalPlayers?.n ?? 0),
          activePlayers: Number(activePlayers?.n ?? 0),
          suspendedPlayers: Number(suspended?.n ?? 0),
          verifiedPlayers: Number(verified?.n ?? 0),
          totalTournaments: Number(totalTournaments?.n ?? 0),
          activeTournaments: Number(activeTournaments?.n ?? 0),
          completedTournaments: Number(completedTournaments?.n ?? 0),
          totalTeams: Number(totalTeams?.n ?? 0),
          pendingRegistrations: Number(pendingRegistrations?.n ?? 0),
          pendingResults: Number(pendingResults?.n ?? 0),
          openDisputes: Number(openDisputes?.n ?? 0),
          openReports: Number(openReports?.n ?? 0),
          totalMatches: Number(totalMatches?.n ?? 0),
          liveMatches: Number(liveMatches?.n ?? 0),
          unreadNotifications: Number(unreadOnly?.n ?? 0),
        },
        range: rangeDays,
        retention: (retention.rows ?? [])[0] as { cohort: number; returned: number } | undefined,
        supportBreakdown: (supportStats.rows ?? []) as Array<{ status: string; n: number }>,
        financeBreakdown: (financeStats.rows ?? []) as Array<{ type: string; total: string; n: number }>,
        charts: {
          signups: (signups.rows ?? []) as Array<{ day: string; n: number }>,
          registrations: (registrations.rows ?? []) as Array<{ day: string; n: number }>,
          tournamentsByStatus: (tournamentsByStatus.rows ?? []) as Array<{ status: string; n: number }>,
          matchesByStatus: (matchesByStatus.rows ?? []) as Array<{ status: string; n: number }>,
          gamePopularity: (gamePopularity.rows ?? []) as Array<{ name: string; n: number }>,
        },
        activity,
        verificationQueue: queue,
        generatedAt: new Date().toISOString(),
      });
    }

    case "players": {
      await require(actor, PERMISSIONS.PLAYER_VIEW_ALL);
      const query = readQuery(url, listQuerySchema);
      const conditions = [];
      if (query.status) conditions.push(eq(users.status, query.status));
      if (query.q) {
        conditions.push(sql`(${users.email} ILIKE ${`%${query.q}%`} OR ${profiles.username} ILIKE ${`%${query.q}%`} OR ${profiles.playerId} ILIKE ${`%${query.q}%`} OR ${profiles.inGameName} ILIKE ${`%${query.q}%`})`);
      }
      const where = conditions.length ? and(...conditions) : undefined;
      const [totalRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(profiles).innerJoin(users, eq(users.id, profiles.userId)).where(where);
      const rows = await db
        .select({
          userId: users.id,
          email: users.email,
          status: users.status,
          emailVerifiedAt: users.emailVerifiedAt,
          createdAt: users.createdAt,
          lastLoginAt: users.lastLoginAt,
          playerId: profiles.playerId,
          username: profiles.username,
          displayName: profiles.displayName,
          country: profiles.country,
          region: profiles.region,
          rating: profiles.rating,
          wins: profiles.wins,
          losses: profiles.losses,
          matchesPlayed: profiles.matchesPlayed,
          globalRank: profiles.globalRank,
          rankTier: profiles.rankTier,
          teamName: teams.name,
        })
        .from(profiles)
        .innerJoin(users, eq(users.id, profiles.userId))
        .leftJoin(teams, eq(teams.id, profiles.teamId))
        .where(where)
        .orderBy(desc(users.createdAt))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

      const ids = rows.map((r) => r.userId);
      const roleRows = ids.length
        ? await db.select({ userId: userRoles.userId, key: roles.key }).from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId)).where(inArray(userRoles.userId, ids))
        : [];
      const roleMap = new Map<string, string[]>();
      for (const r of roleRows) roleMap.set(r.userId, [...(roleMap.get(r.userId) ?? []), r.key]);

      return ok({ items: rows.map((r) => ({ ...r, roles: roleMap.get(r.userId) ?? ["player"] })), total: Number(totalRow?.n ?? 0), page: query.page, limit: query.limit });
    }

    case "teams": {
      await require(actor, PERMISSIONS.PLAYER_VIEW_ALL);
      const query = readQuery(url, listQuerySchema);
      const rows = await db
        .select({ team: teams, captainName: profiles.username })
        .from(teams)
        .leftJoin(profiles, eq(profiles.userId, teams.captainId))
        .where(query.status ? eq(teams.status, query.status) : undefined)
        .orderBy(desc(teams.createdAt))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);
      return ok({ items: rows.map((r) => ({ ...r.team, captainName: r.captainName })), total: rows.length });
    }

    case "tournaments": {
      await require(actor, PERMISSIONS.TOURNAMENT_VIEW_ALL);
      const query = readQuery(url, listQuerySchema);
      const conditions = [];
      if (query.status) conditions.push(eq(tournaments.status, query.status));
      if (query.q) conditions.push(ilike(tournaments.name, `%${query.q}%`));
      const rows = await db
        .select({ tournament: tournaments, gameName: games.name })
        .from(tournaments)
        .innerJoin(games, eq(games.id, tournaments.gameId))
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(tournaments.createdAt))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);

      const ids = rows.map((r) => r.tournament.id);
      const counts = ids.length
        ? await db
            .select({ tournamentId: tournamentRegistrations.tournamentId, approved: sql<number>`COUNT(*) FILTER (WHERE ${tournamentRegistrations.status}='approved')::int`, pending: sql<number>`COUNT(*) FILTER (WHERE ${tournamentRegistrations.status}='pending')::int` })
            .from(tournamentRegistrations)
            .where(inArray(tournamentRegistrations.tournamentId, ids))
            .groupBy(tournamentRegistrations.tournamentId)
        : [];
      const countMap = new Map(counts.map((c) => [c.tournamentId, c]));

      return ok({
        items: rows.map((r) => ({ ...r.tournament, gameName: r.gameName, approved: countMap.get(r.tournament.id)?.approved ?? 0, pending: countMap.get(r.tournament.id)?.pending ?? 0 })),
        total: rows.length,
      });
    }

    case "registrations": {
      await require(actor, PERMISSIONS.REGISTRATION_MANAGE);
      const tournamentId = url.searchParams.get("tournamentId");
      const status = url.searchParams.get("status");
      const conditions = [];
      if (tournamentId) conditions.push(eq(tournamentRegistrations.tournamentId, tournamentId));
      if (status) conditions.push(eq(tournamentRegistrations.status, status));
      const rows = await db
        .select({
          id: tournamentRegistrations.id,
          status: tournamentRegistrations.status,
          ign: tournamentRegistrations.ign,
          gameUid: tournamentRegistrations.gameUid,
          notes: tournamentRegistrations.notes,
          waitlistPosition: tournamentRegistrations.waitlistPosition,
          createdAt: tournamentRegistrations.createdAt,
          reviewedAt: tournamentRegistrations.reviewedAt,
          userId: users.id,
          email: users.email,
          username: profiles.username,
          playerId: profiles.playerId,
          rating: profiles.rating,
          tournamentId: tournaments.id,
          tournamentName: tournaments.name,
          teamName: teams.name,
        })
        .from(tournamentRegistrations)
        .innerJoin(users, eq(users.id, tournamentRegistrations.userId))
        .innerJoin(profiles, eq(profiles.userId, users.id))
        .innerJoin(tournaments, eq(tournaments.id, tournamentRegistrations.tournamentId))
        .leftJoin(teams, eq(teams.id, tournamentRegistrations.teamId))
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(tournamentRegistrations.createdAt))
        .limit(200);
      return ok({ items: rows, total: rows.length });
    }

    case "matches": {
      await require(actor, PERMISSIONS.MATCH_UPDATE);
      const query = readQuery(url, listQuerySchema);
      const rows = await db
        .select({
          id: matches.id,
          matchCode: matches.matchCode,
          name: matches.name,
          stage: matches.stage,
          scheduledAt: matches.scheduledAt,
          status: matches.status,
          resultStatus: matches.resultStatus,
          roomReleasedAt: matches.roomReleasedAt,
          maxParticipants: matches.maxParticipants,
          tournamentName: tournaments.name,
          gameName: games.name,
        })
        .from(matches)
        .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
        .leftJoin(games, eq(games.id, matches.gameId))
        .where(query.status ? eq(matches.status, query.status) : undefined)
        .orderBy(desc(matches.scheduledAt))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);
      return ok({ items: rows, total: rows.length });
    }

    case "results": {
      await require(actor, PERMISSIONS.RESULT_REVIEW);
      const query = readQuery(url, listQuerySchema);
      const rows = await db
        .select({
          id: matchResults.id,
          status: matchResults.status,
          submittedAs: matchResults.submittedAs,
          createdAt: matchResults.createdAt,
          reviewedAt: matchResults.reviewedAt,
          publishedAt: matchResults.publishedAt,
          summary: matchResults.summary,
          evidenceCount: matchResults.evidenceCount,
          matchId: matches.id,
          matchName: matches.name,
          matchCode: matches.matchCode,
          matchStatus: matches.status,
          submittedBy: profiles.username,
        })
        .from(matchResults)
        .innerJoin(matches, eq(matches.id, matchResults.matchId))
        .leftJoin(profiles, eq(profiles.userId, matchResults.submittedBy))
        .where(query.status ? eq(matchResults.status, query.status) : undefined)
        .orderBy(desc(matchResults.createdAt))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);
      return ok({ items: rows, total: rows.length });
    }

    case "disputes": {
      await require(actor, PERMISSIONS.DISPUTE_MANAGE);
      const rows = await db
        .select({
          id: disputes.id,
          reason: disputes.reason,
          details: disputes.details,
          status: disputes.status,
          createdAt: disputes.createdAt,
          resolution: disputes.resolution,
          matchId: matches.id,
          matchName: matches.name,
          raisedBy: profiles.username,
        })
        .from(disputes)
        .innerJoin(matches, eq(matches.id, disputes.matchId))
        .leftJoin(profiles, eq(profiles.userId, disputes.raisedBy))
        .orderBy(desc(disputes.createdAt))
        .limit(100);
      return ok({ items: rows, total: rows.length });
    }

    case "reports": {
      await require(actor, PERMISSIONS.REPORT_MANAGE);
      const rows = await db
        .select({
          id: reports.id,
          category: reports.category,
          reason: reports.reason,
          details: reports.details,
          status: reports.status,
          createdAt: reports.createdAt,
          resolution: reports.resolution,
          targetUsername: profiles.username,
          targetUserId: reports.targetUserId,
        })
        .from(reports)
        .leftJoin(profiles, eq(profiles.userId, reports.targetUserId))
        .orderBy(desc(reports.createdAt))
        .limit(100);
      return ok({ items: rows, total: rows.length });
    }

    case "audit": {
      await require(actor, PERMISSIONS.AUDIT_VIEW);
      const query = readQuery(url, listQuerySchema.extend({ action: z.string().max(96).optional(), severity: z.enum(["info", "warning", "critical"]).optional() }));
      const conditions = [];
      if (query.action) conditions.push(eq(auditLogs.action, query.action));
      if (query.severity) conditions.push(eq(auditLogs.severity, query.severity));
      if (query.q) conditions.push(sql`(${auditLogs.actorEmail} ILIKE ${`%${query.q}%`} OR ${auditLogs.action} ILIKE ${`%${query.q}%`})`);
      const [totalRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(auditLogs).where(conditions.length ? and(...conditions) : undefined);
      const rows = await db
        .select()
        .from(auditLogs)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(auditLogs.createdAt))
        .limit(query.limit)
        .offset((query.page - 1) * query.limit);
      return ok({ items: rows, total: Number(totalRow?.n ?? 0), page: query.page, limit: query.limit });
    }

    case "staff": {
      await require(actor, PERMISSIONS.STAFF_MANAGE);
      const rows = await db
        .select({ userId: users.id, email: users.email, status: users.status, username: profiles.username, roleKey: roles.key, roleName: roles.name, level: roles.level, grantedAt: userRoles.grantedAt })
        .from(userRoles)
        .innerJoin(users, eq(users.id, userRoles.userId))
        .innerJoin(roles, eq(roles.id, userRoles.roleId))
        .innerJoin(profiles, eq(profiles.userId, users.id))
        .where(eq(roles.isStaff, true))
        .orderBy(desc(roles.level));
      const grouped = new Map<string, { userId: string; email: string; username: string; status: string; roles: Array<{ key: string; name: string; level: number }> }>();
      for (const r of rows) {
        const entry = grouped.get(r.userId) ?? { userId: r.userId, email: r.email, username: r.username, status: r.status, roles: [] };
        entry.roles.push({ key: r.roleKey, name: r.roleName, level: r.level });
        grouped.set(r.userId, entry);
      }
      return ok({ items: [...grouped.values()], total: grouped.size, permissionCatalog: await permissionCatalog() });
    }

    case "outbox": {
      await require(actor, PERMISSIONS.OUTBOX_VIEW);
      const rows = await db.select().from(emailOutbox).orderBy(desc(emailOutbox.createdAt)).limit(100);
      return ok({ items: rows, total: rows.length, provider: config.email.provider });
    }

    case "content": {
      await require(actor, PERMISSIONS.CONTENT_MANAGE);
      const entity = rest[1];
      if (entity === "news") return ok({ items: await db.select().from(news).orderBy(desc(news.createdAt)).limit(100) });
      if (entity === "announcements") return ok({ items: await db.select().from(announcements).orderBy(desc(announcements.createdAt)).limit(100) });
      if (entity === "banners") return ok({ items: await db.select().from(banners).orderBy(banners.position).limit(100) });
      if (entity === "faqs") return ok({ items: await db.select().from(faqs).orderBy(faqs.sortOrder).limit(100) });
      if (entity === "pages") return ok({ items: await db.select().from(pages).limit(100) });
      if (entity === "settings") return ok({ items: await db.select().from(appSettings).limit(100) });
      if (entity === "games") return ok({ items: await db.select().from(games).orderBy(games.sortOrder) });
      throw notFound(`Unknown content entity: ${entity ?? "(none)"}`);
    }

    case "support": {
      await require(actor, PERMISSIONS.SUPPORT_MANAGE);
      const status = url.searchParams.get("status");
      const rows = await db
        .select({
          id: supportTickets.id,
          ticketCode: supportTickets.ticketCode,
          subject: supportTickets.subject,
          category: supportTickets.category,
          priority: supportTickets.priority,
          status: supportTickets.status,
          createdAt: supportTickets.createdAt,
          lastMessageAt: supportTickets.lastMessageAt,
          satisfaction: supportTickets.satisfaction,
          username: profiles.username,
          email: users.email,
          assignee: sql<string | null>`(SELECT p2.username FROM profiles p2 WHERE p2.user_id = ${supportTickets.assignedTo})`,
        })
        .from(supportTickets)
        .leftJoin(profiles, eq(profiles.userId, supportTickets.userId))
        .leftJoin(users, eq(users.id, supportTickets.userId))
        .where(status ? eq(supportTickets.status, status) : undefined)
        .orderBy(desc(supportTickets.lastMessageAt))
        .limit(200);
      const [openRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(supportTickets).where(sql`${supportTickets.status} IN ('open','pending_staff')`);
      const avgRow = await db.execute(sql`SELECT COALESCE(ROUND(AVG(satisfaction)::numeric,2),0)::text AS avg FROM support_tickets WHERE satisfaction IS NOT NULL`);
      return ok({ items: rows, total: rows.length, open: Number(openRow?.n ?? 0), averageSatisfaction: Number((avgRow.rows?.[0] as { avg: string } | undefined)?.avg ?? 0) });
    }

    case "finance": {
      await require(actor, PERMISSIONS.FINANCE_VIEW);
      const type = url.searchParams.get("type");
      const status = url.searchParams.get("status");
      const conditions = [];
      if (type) conditions.push(eq(financialTransactions.type, type));
      if (status) conditions.push(eq(financialTransactions.status, status));
      const rows = await db
        .select({
          id: financialTransactions.id,
          reference: financialTransactions.reference,
          type: financialTransactions.type,
          amount: financialTransactions.amount,
          currency: financialTransactions.currency,
          status: financialTransactions.status,
          method: financialTransactions.method,
          description: financialTransactions.description,
          createdAt: financialTransactions.createdAt,
          reconciledAt: financialTransactions.reconciledAt,
          username: profiles.username,
          tournamentName: tournaments.name,
        })
        .from(financialTransactions)
        .leftJoin(profiles, eq(profiles.userId, financialTransactions.userId))
        .leftJoin(tournaments, eq(tournaments.id, financialTransactions.tournamentId))
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(financialTransactions.createdAt))
        .limit(300);

      const totals = await db.execute(
        sql`SELECT type, status, COALESCE(SUM(amount),0)::bigint AS total, COUNT(*)::int AS n
            FROM financial_transactions GROUP BY type, status ORDER BY type`,
      );
      const prizes = await db
        .select({
          id: prizeDistributions.id,
          place: prizeDistributions.place,
          amount: prizeDistributions.amount,
          currency: prizeDistributions.currency,
          status: prizeDistributions.status,
          method: prizeDistributions.method,
          reference: prizeDistributions.reference,
          paidAt: prizeDistributions.paidAt,
          tournamentName: tournaments.name,
          tournamentId: tournaments.id,
          username: profiles.username,
          teamName: teams.name,
        })
        .from(prizeDistributions)
        .leftJoin(tournaments, eq(tournaments.id, prizeDistributions.tournamentId))
        .leftJoin(profiles, eq(profiles.userId, prizeDistributions.userId))
        .leftJoin(teams, eq(teams.id, prizeDistributions.teamId))
        .orderBy(prizeDistributions.place)
        .limit(200);

      return ok({
        items: rows,
        prizes,
        totals: (totals.rows ?? []) as Array<{ type: string; status: string; total: string; n: number }>,
        paymentsEnabled: false,
        notice: "Live payment processing is intentionally disabled. Records are manual/off-platform until a compliant provider is approved.",
      });
    }

    case "sessions": {
      await require(actor, PERMISSIONS.SESSION_MANAGE);
      const rows = await db
        .select({
          id: sessions.id,
          userId: sessions.userId,
          platform: sessions.platform,
          ip: sessions.ip,
          userAgent: sessions.userAgent,
          createdAt: sessions.createdAt,
          lastSeenAt: sessions.lastSeenAt,
          expiresAt: sessions.expiresAt,
          revokedAt: sessions.revokedAt,
          username: profiles.username,
          email: users.email,
        })
        .from(sessions)
        .leftJoin(profiles, eq(profiles.userId, sessions.userId))
        .innerJoin(users, eq(users.id, sessions.userId))
        .orderBy(desc(sessions.createdAt))
        .limit(200);
      return ok({ items: rows, total: rows.length });
    }

    case "security": {
      await require(actor, PERMISSIONS.AUDIT_VIEW);
      const events = await db
        .select()
        .from(auditLogs)
        .where(sql`${auditLogs.action} LIKE 'auth.%' OR ${auditLogs.severity} IN ('warning','critical')`)
        .orderBy(desc(auditLogs.createdAt))
        .limit(200);
      const loginRows = await db.execute(
        sql`SELECT to_char(date_trunc('day', created_at),'YYYY-MM-DD') AS day,
                   COUNT(*) FILTER (WHERE action = 'auth.login')::int AS success,
                   COUNT(*) FILTER (WHERE action = 'auth.login_failed')::int AS failed
            FROM audit_logs WHERE created_at > now() - interval '14 days' AND action LIKE 'auth.login%'
            GROUP BY day ORDER BY day`,
      );
      const [lockedRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(users).where(sql`${users.lockedUntil} > now()`);
      const [suspendedRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(users).where(eq(users.status, "suspended"));
      return ok({
        items: events,
        loginTrend: (loginRows.rows ?? []) as Array<{ day: string; success: number; failed: number }>,
        lockedAccounts: Number(lockedRow?.n ?? 0),
        suspendedAccounts: Number(suspendedRow?.n ?? 0),
      });
    }

    case "standings": {
      await require(actor, PERMISSIONS.WINNER_PUBLISH);
      const tournamentId = url.searchParams.get("tournamentId");
      if (!tournamentId) throw badRequest("tournamentId query parameter is required");
      const items = await tournamentStandings(tournamentId);
      const [tournament] = await db.select({ id: tournaments.id, name: tournaments.name, scoringConfig: tournaments.scoringConfig, standingsPublishedAt: tournaments.standingsPublishedAt, winnerUserId: tournaments.winnerUserId }).from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
      return ok({ tournament, items, total: items.length });
    }

    case "export": {
      await require(actor, PERMISSIONS.AUDIT_VIEW);
      const entity = rest[1];
      let rows: Array<Record<string, unknown>> = [];
      if (entity === "players") {
        rows = (await db.select({ playerId: profiles.playerId, username: profiles.username, email: users.email, status: users.status, rating: profiles.rating, wins: profiles.wins, losses: profiles.losses, matchesPlayed: profiles.matchesPlayed, globalRank: profiles.globalRank }).from(profiles).innerJoin(users, eq(users.id, profiles.userId)).orderBy(desc(profiles.rating)).limit(5000)) as Array<Record<string, unknown>>;
      } else if (entity === "tournaments") {
        rows = (await db.select({ code: tournaments.tournamentCode, name: tournaments.name, status: tournaments.status, startsAt: tournaments.startsAt, maxParticipants: tournaments.maxParticipants, prizePool: tournaments.prizePool }).from(tournaments).orderBy(desc(tournaments.startsAt)).limit(5000)) as Array<Record<string, unknown>>;
      } else if (entity === "results") {
        rows = (await db.select({ matchCode: matches.matchCode, match: matches.name, status: matchResults.status, submittedAt: matchResults.createdAt, publishedAt: matchResults.publishedAt }).from(matchResults).innerJoin(matches, eq(matches.id, matchResults.matchId)).orderBy(desc(matchResults.createdAt)).limit(5000)) as Array<Record<string, unknown>>;
      } else if (entity === "audit") {
        rows = (await db.select({ action: auditLogs.action, actorEmail: auditLogs.actorEmail, entity: auditLogs.entity, entityId: auditLogs.entityId, severity: auditLogs.severity, createdAt: auditLogs.createdAt }).from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(5000)) as Array<Record<string, unknown>>;
      } else if (entity === "finance") {
        rows = (await db.select({ reference: financialTransactions.reference, type: financialTransactions.type, amount: financialTransactions.amount, currency: financialTransactions.currency, status: financialTransactions.status, method: financialTransactions.method, description: financialTransactions.description, createdAt: financialTransactions.createdAt }).from(financialTransactions).orderBy(desc(financialTransactions.createdAt)).limit(5000)) as Array<Record<string, unknown>>;
      } else if (entity === "support") {
        rows = (await db.select({ ticketCode: supportTickets.ticketCode, subject: supportTickets.subject, category: supportTickets.category, priority: supportTickets.priority, status: supportTickets.status, createdAt: supportTickets.createdAt, satisfaction: supportTickets.satisfaction }).from(supportTickets).orderBy(desc(supportTickets.createdAt)).limit(5000)) as Array<Record<string, unknown>>;
      } else {
        throw badRequest("Export supports players, tournaments, results, audit, finance and support");
      }
      const format = url.searchParams.get("format");
      await audit({ actorId: actor!.id, actorEmail: actor!.email, action: `admin.export.${entity}`, entity, severity: "info", meta: { rows: rows.length, format: format ?? "csv" } });

      if (format === "pdf") {
        // Print-ready report: browsers/CI can render it to PDF (Cmd/Ctrl+P or
        // headless Chrome --print-to-pdf). No binary PDF dependency is bundled.
        const headers = rows.length ? Object.keys(rows[0]) : [];
        const body = rows
          .map((r) => `<tr>${headers.map((h) => `<td>${String(r[h] ?? "").replace(/</g, "&lt;")}</td>`).join("")}</tr>`)
          .join("");
        const html = `<!doctype html><html><head><meta charset="utf-8"><title>RJNX ${entity} report</title>
<style>@page{size:A4 landscape;margin:14mm}body{font-family:Barlow,Inter,Arial,sans-serif;color:#120b20;background:#fff;padding:24px}
h1{font-family:"Saira Condensed",Impact,sans-serif;text-transform:uppercase;letter-spacing:.08em;margin:0 0 4px;font-size:22px;color:#2a1648}
p.meta{margin:0 0 16px;color:#6b5b7d;font-size:11px}table{width:100%;border-collapse:collapse;font-size:10px}
th{background:#2a1648;color:#fff;text-align:left;padding:6px;text-transform:uppercase;letter-spacing:.06em;font-size:9px}
td{padding:5px 6px;border-bottom:1px solid #e6dff2}tr:nth-child(even) td{background:#faf8ff}
footer{margin-top:18px;font-size:9px;color:#6b5b7d;letter-spacing:.14em;text-transform:uppercase}</style></head>
<body><h1>RJNX GAMING ESPORTS — ${entity} report</h1>
<p class="meta">Generated ${new Date().toISOString()} by ${actor?.email ?? "system"} · ${rows.length} record(s) · PLAY. COMPETE. CONQUER.</p>
<table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>
<footer>Confidential — internal operations report. Be savage. Not average.</footer></body></html>`;
        return new Response(html, {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Disposition": `inline; filename="rjnx-${entity}-report.html"`,
          },
        });
      }

      return new Response(toCsv(rows), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="rjnx-${entity}-${Date.now()}.csv"`,
        },
      });
    }

    default: {
      // GET /api/admin/players/:id — full dossier
      if (resource === "players" && rest[1]) break;
      throw notFound(`Unknown admin resource: ${resource ?? "(none)"}`);
    }
  }

  if (resource === "players" && rest[1]) {
    await require(actor, PERMISSIONS.PLAYER_VIEW_ALL);
    const [row] = await db
      .select({ profile: profiles, user: users, team: teams })
      .from(profiles)
      .innerJoin(users, eq(users.id, profiles.userId))
      .leftJoin(teams, eq(teams.id, profiles.teamId))
      .where(sql`${profiles.userId}::text = ${rest[1]} OR ${profiles.playerId} = ${rest[1]}`)
      .limit(1);
    if (!row) throw notFound("Player not found");

    const roleRows = await db.select({ key: roles.key, name: roles.name }).from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId)).where(eq(userRoles.userId, row.user.id));
    const registrations = await db
      .select({ id: tournamentRegistrations.id, status: tournamentRegistrations.status, createdAt: tournamentRegistrations.createdAt, tournamentName: tournaments.name, tournamentId: tournaments.id })
      .from(tournamentRegistrations)
      .innerJoin(tournaments, eq(tournaments.id, tournamentRegistrations.tournamentId))
      .where(eq(tournamentRegistrations.userId, row.user.id))
      .orderBy(desc(tournamentRegistrations.createdAt))
      .limit(30);
    const matchesRows = await db
      .select({ id: matches.id, name: matches.name, matchCode: matches.matchCode, scheduledAt: matches.scheduledAt, status: matches.status, score: matchParticipants.score, placement: matchParticipants.placement })
      .from(matchParticipants)
      .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
      .where(eq(matchParticipants.userId, row.user.id))
      .orderBy(desc(matches.scheduledAt))
      .limit(30);
    const achievementsRows = await db
      .select({ name: playerAchievements.id, awardedAt: playerAchievements.awardedAt })
      .from(playerAchievements)
      .where(eq(playerAchievements.userId, row.user.id))
      .limit(30);
    const reportRows = await db.select().from(reports).where(eq(reports.targetUserId, row.user.id)).orderBy(desc(reports.createdAt)).limit(20);
    const auditRows = await db.select().from(auditLogs).where(eq(auditLogs.actorId, row.user.id)).orderBy(desc(auditLogs.createdAt)).limit(20);

    return ok({
      user: { id: row.user.id, email: row.user.email, status: row.user.status, emailVerifiedAt: row.user.emailVerifiedAt, createdAt: row.user.createdAt, lastLoginAt: row.user.lastLoginAt, suspensionReason: row.user.suspensionReason },
      profile: row.profile,
      team: row.team ? { id: row.team.id, name: row.team.name, tag: row.team.tag } : null,
      roles: roleRows,
      registrations,
      matches: matchesRows,
      achievements: achievementsRows,
      reports: reportRows,
      recentActivity: auditRows,
    });
  }

  throw notFound("Unknown admin resource");
});

async function addCorrectionTimeline(matchId: string, actorId: string, reason: string) {
  const [row] = await db.select({ n: sql<number>`COALESCE(MAX(${matchEvents.sequence}),0)::int` }).from(matchEvents).where(eq(matchEvents.matchId, matchId));
  await db.insert(matchEvents).values({
    matchId,
    sequence: Number(row?.n ?? 0) + 1,
    type: "score_corrected",
    title: "Score corrected by staff",
    description: reason,
    actorId,
  });
}

async function permissionCatalog() {
  return db
    .select({ roleKey: roles.key, permission: permissionsTable.key, name: permissionsTable.name, group: permissionsTable.group })
    .from(rolePermissions)
    .innerJoin(roles, eq(roles.id, rolePermissions.roleId))
    .innerJoin(permissionsTable, eq(permissionsTable.id, rolePermissions.permissionId));
}

export const PATCH = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const actor = await getSessionUser();
  const resource = rest[0];

  if (resource === "players" && rest[1]) {
    const staff = await require(actor, PERMISSIONS.PLAYER_UPDATE_ANY);
    const [user] = await db.select().from(users).where(eq(users.id, rest[1])).limit(1);
    if (!user) throw notFound("Player not found");
    const input = await readBody(req, playerAdminSchema);

    if (input.roleKeys && !can(staff, PERMISSIONS.STAFF_MANAGE)) throw forbidden("staff.manage permission required to change roles");
    if (input.roleKeys?.includes(ROLE_KEYS.SUPER_ADMIN) && !can(staff, PERMISSIONS.PERMISSION_MANAGE)) {
      throw forbidden("Only a super admin with permission.manage can grant super admin");
    }
    if ((input.status === "suspended" || input.status === "banned") && !can(staff, PERMISSIONS.PLAYER_SUSPEND)) throw forbidden("player.suspend permission required");
    // Privilege escalation guard: staff cannot raise their own role level.
    if (input.roleKeys && user.id === staff.id) throw conflict("You cannot modify your own roles — ask another super admin");
    if (input.roleKeys && input.roleKeys.includes(ROLE_KEYS.SUPER_ADMIN) && user.id === staff.id) {
      throw forbidden("Self escalation to super admin is blocked");
    }
    if (user.id === staff.id && (input.status === "suspended" || input.status === "banned")) throw conflict("You cannot suspend or ban your own account");

    if (input.status) {
      await db.update(users).set({ status: input.status, suspensionReason: input.status === "suspended" ? (input.suspensionReason ?? null) : null, updatedAt: new Date() }).where(eq(users.id, user.id));
      if (input.status === "suspended" || input.status === "banned") {
        const { revokeAllUserSessions } = await import("@/lib/session");
        await revokeAllUserSessions(user.id);
        const { sendEmail, mailTemplates } = await import("@/lib/mailer");
        const mail = mailTemplates.accountSuspended(user.email.split("@")[0], input.suspensionReason ?? "Violation of competition rules");
        await sendEmail({ to: user.email, subject: mail.subject, body: mail.body, template: "account_suspended", userId: user.id });
        await notify({ userId: user.id, type: "account", title: "Account suspended", body: input.suspensionReason ?? "Contact the integrity team to appeal.", link: "/dashboard", push: false });
      }
      await audit({ actorId: staff.id, actorEmail: staff.email, action: `player.${input.status}`, entity: "user", entityId: user.id, severity: input.status === "suspended" ? "critical" : "info", meta: { reason: input.suspensionReason ?? null } });
    }

    if (input.roleKeys) {
      const allRoles = await db.select().from(roles);
      const wanted = allRoles.filter((r) => input.roleKeys!.includes(r.key as never));
      await db.delete(userRoles).where(eq(userRoles.userId, user.id));
      if (wanted.length) await db.insert(userRoles).values(wanted.map((r) => ({ userId: user.id, roleId: r.id, grantedBy: staff.id })));
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "player.roles_changed", entity: "user", entityId: user.id, severity: "critical", meta: { roles: input.roleKeys } });
      const { revokeAllUserSessions } = await import("@/lib/session");
      await revokeAllUserSessions(user.id);
    }

    if (input.profile) {
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      for (const [k, v] of Object.entries(input.profile)) if (v !== undefined && k !== "teamId") patch[k] = v;
      await db.update(profiles).set(patch).where(eq(profiles.userId, user.id));
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "player.profile_updated", entity: "profile", entityId: user.id, meta: { fields: Object.keys(patch) } });
    }

    const [updated] = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
    return ok({ id: updated.id, status: updated.status });
  }

  if (resource === "teams" && rest[1]) {
    const staff = await require(actor, PERMISSIONS.TEAM_MANAGE_ANY);
    const [team] = await db.select().from(teams).where(eq(teams.id, rest[1])).limit(1);
    if (!team) throw notFound("Team not found");
    const input = await readBody(req, z.object({ status: z.enum(["active", "suspended", "disbanded"]), name: z.string().max(80).optional(), description: z.string().max(2000).optional() }));
    await db.update(teams).set({ ...input, updatedAt: new Date() }).where(eq(teams.id, team.id));
    await audit({ actorId: staff.id, actorEmail: staff.email, action: "team.moderated", entity: "team", entityId: team.id, severity: input.status === "suspended" ? "warning" : "info", meta: input });
    return ok({ updated: true });
  }

  if (resource === "staff" && rest[1]) {
    const staff = await require(actor, PERMISSIONS.STAFF_MANAGE);
    const input = await readBody(req, z.object({ roleKeys: z.array(z.enum(["super_admin", "admin", "moderator", "tournament_manager", "player"])).min(1) }));
    if (rest[1] === staff.id && !input.roleKeys.some((r) => r !== "player")) throw conflict("You cannot remove your own staff access");
    const allRoles = await db.select().from(roles);
    const wanted = allRoles.filter((r) => input.roleKeys.includes(r.key as never));
    await db.delete(userRoles).where(eq(userRoles.userId, rest[1]));
    if (wanted.length) await db.insert(userRoles).values(wanted.map((r) => ({ userId: rest[1], roleId: r.id, grantedBy: staff.id })));
    const { revokeAllUserSessions } = await import("@/lib/session");
    await revokeAllUserSessions(rest[1]);
    await audit({ actorId: staff.id, actorEmail: staff.email, action: "staff.roles_changed", entity: "user", entityId: rest[1], severity: "critical", meta: { roleKeys: input.roleKeys } });
    return ok({ updated: true, roles: input.roleKeys });
  }

  if (resource === "settings" && rest[1] === "maintenance") {
    const staff = await require(actor, PERMISSIONS.MAINTENANCE_MANAGE);
    const input = await readBody(req, z.object({ enabled: z.boolean(), message: z.string().max(400).optional() }));
    await db
      .insert(appSettings)
      .values({ key: "maintenance_mode", value: { enabled: input.enabled, message: input.message ?? "RJNX GAMING ESPORTS is undergoing scheduled maintenance." }, isPublic: true, updatedBy: staff.id })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: { enabled: input.enabled, message: input.message ?? "RJNX GAMING ESPORTS is undergoing scheduled maintenance." }, updatedAt: new Date(), updatedBy: staff.id } });
    invalidateMaintenanceCache();
    await audit({ actorId: staff.id, actorEmail: staff.email, action: input.enabled ? "platform.maintenance_enabled" : "platform.maintenance_disabled", entity: "app_setting", entityId: "maintenance_mode", severity: "critical" });
    return ok({ enabled: input.enabled });
  }

  if (resource === "verify" && rest[1]) {
    const staff = await require(actor, PERMISSIONS.PLAYER_VERIFY);
    const input = await readBody(req, z.object({ verified: z.boolean(), note: z.string().max(240).optional() }));
    const [updated] = await db
      .update(profiles)
      .set({ isVerified: input.verified, verifiedAt: input.verified ? new Date() : null, verifiedBy: input.verified ? staff.id : null, verificationNote: input.note ?? null, updatedAt: new Date() })
      .where(eq(profiles.userId, rest[1]))
      .returning({ userId: profiles.userId, isVerified: profiles.isVerified });
    if (!updated) throw notFound("Player not found");
    await notify({ userId: rest[1], type: "account", title: input.verified ? "Player verified" : "Verification removed", body: input.note ?? (input.verified ? "Your identity is verified — a badge now shows on your public profile." : "Contact support to re-verify."), link: "/dashboard/profile", push: false });
    await audit({ actorId: staff.id, actorEmail: staff.email, action: input.verified ? "player.verified" : "player.unverified", entity: "profile", entityId: rest[1], meta: { note: input.note ?? null } });
    return ok(updated);
  }

  if (resource === "content" && rest[1] && rest[2]) {
    const staff = await require(actor, PERMISSIONS.CONTENT_MANAGE);
    const entity = rest[1];
    const id = rest[2];
    if (entity === "news") {
      const input = await readBody(req, newsSchema.partial());
      const [row] = await db.update(news).set({ ...stripNulls(input), updatedAt: new Date() }).where(eq(news.id, id)).returning();
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "content.news_updated", entity: "news", entityId: id });
      return ok(row);
    }
    if (entity === "announcements") {
      const input = await readBody(req, announcementSchema.partial());
      const [row] = await db.update(announcements).set({ ...stripNulls(input), expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined }).where(eq(announcements.id, id)).returning();
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "content.announcement_updated", entity: "announcement", entityId: id });
      return ok(row);
    }
    if (entity === "banners") {
      const input = await readBody(req, bannerSchema.partial());
      const [row] = await db.update(banners).set(stripNulls(input)).where(eq(banners.id, id)).returning();
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "content.banner_updated", entity: "banner", entityId: id });
      return ok(row);
    }
    if (entity === "faqs") {
      const input = await readBody(req, faqSchema.partial());
      const [row] = await db.update(faqs).set(stripNulls(input)).where(eq(faqs.id, id)).returning();
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "content.faq_updated", entity: "faq", entityId: id });
      return ok(row);
    }
    if (entity === "pages") {
      const input = await readBody(req, pageSchema.partial());
      const [row] = await db.update(pages).set({ ...stripNulls(input), updatedAt: new Date(), updatedBy: staff.id }).where(eq(pages.slug, id)).returning();
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "content.page_updated", entity: "page", entityId: id });
      return ok(row);
    }
    if (entity === "settings") {
      const input = await readBody(req, z.object({ value: z.unknown(), isPublic: z.boolean().optional() }));
      const [row] = await db
        .update(appSettings)
        .set({ value: input.value as never, isPublic: input.isPublic ?? undefined, updatedAt: new Date(), updatedBy: staff.id })
        .where(eq(appSettings.key, id))
        .returning();
      if (id === "maintenance_mode") invalidateMaintenanceCache();
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "settings.updated", entity: "app_setting", entityId: id, severity: "warning" });
      return ok(row);
    }
    if (entity === "games") {
      const input = await readBody(req, z.object({ name: z.string().max(160).optional(), isActive: z.boolean().optional(), sortOrder: z.coerce.number().int().optional(), accentColor: z.string().max(16).optional() }));
      const [row] = await db.update(games).set(stripNulls(input)).where(eq(games.id, id)).returning();
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "content.game_updated", entity: "game", entityId: id });
      return ok(row);
    }
    throw notFound(`Unknown content entity: ${entity}`);
  }

  throw badRequest(`Unknown admin PATCH target: ${rest.join("/")}`);
});

export const POST = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const actor = await getSessionUser();
  const resource = rest[0];

  if (resource === "staff") {
    await enforceRateLimit("admin:staff", 10, 3600);
    const staff = await require(actor, PERMISSIONS.STAFF_MANAGE);
    const input = await readBody(req, staffCreateSchema);
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email.toLowerCase())).limit(1);
    if (existing) throw conflict("An account with that email already exists");

    const [user] = await db.insert(users).values({ email: input.email.toLowerCase(), passwordHash: await hashPassword(input.password), status: "active", emailVerifiedAt: new Date() }).returning({ id: users.id });
    await db.insert(profiles).values({ userId: user.id, playerId: `RJNX-${String(900000 + Math.floor(Math.random() * 99999))}`, username: input.username, displayName: input.username });

    const allRoles = await db.select().from(roles);
    const wanted = allRoles.filter((r) => input.roleKeys.includes(r.key as never));
    if (!wanted.length) throw badRequest("No valid roles supplied");
    if (input.roleKeys.includes(ROLE_KEYS.SUPER_ADMIN) && !can(staff, PERMISSIONS.PERMISSION_MANAGE)) throw forbidden("permission.manage required to create a super admin");
    await db.insert(userRoles).values(wanted.map((r) => ({ userId: user.id, roleId: r.id, grantedBy: staff.id })));

    await audit({ actorId: staff.id, actorEmail: staff.email, action: "staff.created", entity: "user", entityId: user.id, severity: "critical", meta: { email: user.id ? input.email : "", roles: input.roleKeys } });
    return ok({ userId: user.id, roles: input.roleKeys }, { status: 201 });
  }

  if (resource === "disputes" && rest[1]) {
    const staff = await require(actor, PERMISSIONS.DISPUTE_MANAGE);
    const input = await readBody(req, z.object({ status: z.enum(["investigating", "upheld", "overturned", "closed"]), resolution: z.string().min(3).max(2000) }));
    const [dispute] = await db.select().from(disputes).where(eq(disputes.id, rest[1])).limit(1);
    if (!dispute) throw notFound("Dispute not found");

    await db.update(disputes).set({ status: input.status, resolution: input.resolution, handledBy: staff.id, handledAt: new Date() }).where(eq(disputes.id, dispute.id));

    if (input.status === "overturned") {
      await db.update(matches).set({ status: "awaiting_results", resultStatus: "rejected", updatedAt: new Date() }).where(eq(matches.id, dispute.matchId));
      await db.update(matchResults).set({ status: "rejected", reviewNotes: input.resolution, reviewedBy: staff.id, reviewedAt: new Date() }).where(and(eq(matchResults.matchId, dispute.matchId), eq(matchResults.isCurrent, true)));
    } else if (input.status === "upheld" || input.status === "closed") {
      await db.update(matches).set({ status: "completed", updatedAt: new Date() }).where(eq(matches.id, dispute.matchId));
    }

    if (dispute.raisedBy) {
      await notify({ userId: dispute.raisedBy, type: "dispute_update", title: `Dispute ${input.status}`, body: input.resolution, link: "/dashboard/matches" });
    }
    await audit({ actorId: staff.id, actorEmail: staff.email, action: `dispute.${input.status}`, entity: "dispute", entityId: dispute.id, severity: "warning", meta: { matchId: dispute.matchId } });
    return ok({ updated: true });
  }

  if (resource === "reports" && rest[1]) {
    const staff = await require(actor, PERMISSIONS.REPORT_MANAGE);
    const input = await readBody(req, z.object({ status: z.enum(["under_review", "resolved", "dismissed"]), resolution: z.string().min(3).max(2000), suspendTarget: z.boolean().optional() }));
    const [report] = await db.select().from(reports).where(eq(reports.id, rest[1])).limit(1);
    if (!report) throw notFound("Report not found");
    await db.update(reports).set({ status: input.status, resolution: input.resolution, handledBy: staff.id, handledAt: new Date() }).where(eq(reports.id, report.id));

    if (input.suspendTarget && report.targetUserId && can(staff, PERMISSIONS.PLAYER_SUSPEND)) {
      await db.update(users).set({ status: "suspended", suspensionReason: `Report ${report.id}: ${input.resolution}`.slice(0, 500) }).where(eq(users.id, report.targetUserId));
      const { revokeAllUserSessions } = await import("@/lib/session");
      await revokeAllUserSessions(report.targetUserId);
      await notify({ userId: report.targetUserId, type: "account", title: "Account suspended", body: input.resolution, link: "/dashboard", push: false });
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "player.suspended", entity: "user", entityId: report.targetUserId, severity: "critical", meta: { viaReport: report.id } });
    }
    await audit({ actorId: staff.id, actorEmail: staff.email, action: `report.${input.status}`, entity: "report", entityId: report.id, meta: { suspendTarget: input.suspendTarget ?? false } });
    return ok({ updated: true });
  }

  if (resource === "finance" && rest[1]) {
    const staff = await require(actor, PERMISSIONS.FINANCE_MANAGE);
    const action = rest[1];

    if (action === "record") {
      const input = await readBody(req, z.object({
        type: z.enum(["entry_fee", "prize", "refund", "adjustment", "sponsorship"]),
        amount: z.coerce.number().int().min(-10_000_000).max(10_000_000),
        currency: z.string().length(3).default("USD"),
        userId: z.string().uuid().optional().nullable(),
        tournamentId: z.string().uuid().optional().nullable(),
        method: z.string().max(48).default("manual"),
        description: z.string().min(3).max(1000),
        status: z.enum(["pending", "completed", "failed", "refunded", "voided"]).default("pending"),
      }));
      const [countRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(financialTransactions);
      const reference = `RJNX-FIN-${String(Number(countRow?.n ?? 0) + 1).padStart(4, "0")}`;
      const [row] = await db.insert(financialTransactions).values({
        reference, type: input.type, amount: input.amount, currency: input.currency.toUpperCase(),
        userId: input.userId ?? null, tournamentId: input.tournamentId ?? null, method: input.method,
        description: input.description, status: input.status, recordedBy: staff.id,
        reconciledAt: input.status === "completed" ? new Date() : null,
      }).returning();
      if (input.userId) {
        await notify({ userId: input.userId, type: "finance_update", title: `${input.type.replace("_", " ")} record ${reference}`, body: `${input.description} — ${(input.amount / 100).toFixed(2)} ${input.currency.toUpperCase()} (${input.status}).`, link: "/dashboard/support", push: false });
      }
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "finance.recorded", entity: "financial_transaction", entityId: row.id, severity: "warning", meta: { reference, type: input.type, amount: input.amount, status: input.status } });
      return ok(row, { status: 201 });
    }

    if (action === "reconcile") {
      const input = await readBody(req, z.object({ id: z.string().uuid(), status: z.enum(["pending", "completed", "failed", "refunded", "voided"]) }));
      const [row] = await db.update(financialTransactions).set({ status: input.status, reconciledAt: input.status === "completed" ? new Date() : null, updatedAt: new Date() }).where(eq(financialTransactions.id, input.id)).returning();
      if (!row) throw notFound("Transaction not found");
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "finance.reconciled", entity: "financial_transaction", entityId: row.id, meta: { reference: row.reference, status: row.status } });
      return ok(row);
    }

    if (action === "prize") {
      const input = await readBody(req, z.object({
        tournamentId: z.string().uuid(),
        userId: z.string().uuid().optional().nullable(),
        teamId: z.string().uuid().optional().nullable(),
        place: z.coerce.number().int().min(1).max(100),
        amount: z.coerce.number().int().min(0).max(10_000_000),
        status: z.enum(["scheduled", "approved", "paid", "failed", "cancelled"]).default("scheduled"),
        method: z.string().max(48).default("bank_transfer"),
        notes: z.string().max(1000).optional(),
      }));
      const [row] = await db.insert(prizeDistributions).values({
        tournamentId: input.tournamentId, userId: input.userId ?? null, teamId: input.teamId ?? null,
        place: input.place, amount: input.amount, status: input.status, method: input.method,
        reference: `RJNX-PRIZE-${input.place}-${Date.now().toString().slice(-6)}`,
        approvedBy: staff.id, paidAt: input.status === "paid" ? new Date() : null, notes: input.notes ?? null,
      }).onConflictDoUpdate({ target: [prizeDistributions.tournamentId, prizeDistributions.place], set: { amount: input.amount, status: input.status, method: input.method, approvedBy: staff.id, paidAt: input.status === "paid" ? new Date() : null, notes: input.notes ?? null } }).returning();
      if (input.userId) {
        await notify({ userId: input.userId, type: "finance_update", title: `Prize payout ${input.status}`, body: `Place ${input.place} — ${(input.amount / 100).toFixed(2)} USD (${input.status}).`, link: "/dashboard/support" });
      }
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "finance.prize_recorded", entity: "prize_distribution", entityId: row.id, severity: "warning", meta: { place: input.place, amount: input.amount, status: input.status } });
      return ok(row, { status: 201 });
    }

    throw badRequest(`Unknown finance action: ${action}`);
  }

  if (resource === "score-correction" && rest[1]) {
    const staff = await require(actor, PERMISSIONS.RESULT_PUBLISH);
    const input = await readBody(req, z.object({
      matchId: z.string().uuid(),
      scores: z.array(z.object({ slot: z.coerce.number().int().min(1).max(200), score: z.coerce.number().int().min(0).max(100000), kills: z.coerce.number().int().min(0).max(10000).optional(), placement: z.coerce.number().int().min(1).max(200).optional() })).min(1),
      reason: z.string().min(5).max(1000),
    }));
    const [match] = await db.select().from(matches).where(eq(matches.id, input.matchId)).limit(1);
    if (!match) throw notFound("Match not found");

    await db.transaction(async (tx) => {
      for (const entry of input.scores) {
        await tx.update(matchParticipants).set({ score: entry.score, kills: entry.kills ?? 0, placement: entry.placement ?? null }).where(and(eq(matchParticipants.matchId, match.id), eq(matchParticipants.slot, entry.slot)));
      }
      const [current] = await tx.select().from(matchResults).where(and(eq(matchResults.matchId, match.id), eq(matchResults.isCurrent, true))).limit(1);
      if (current) {
        await tx.update(matchResults).set({ scores: input.scores.map((sc) => ({ slot: sc.slot, score: sc.score, kills: sc.kills, placement: sc.placement })), updatedAt: new Date() }).where(eq(matchResults.id, current.id));
        await tx.insert(resultRevisions).values({ resultId: current.id, revisionNumber: 900, action: "edited", payload: { correction: input.scores, reason: input.reason }, notes: `Score correction by staff: ${input.reason}`, actorId: staff.id });
      }
    });

    const { recalcAll } = await import("@/lib/stats");
    await recalcAll();
    await addCorrectionTimeline(match.id, staff.id, input.reason);
    await audit({ actorId: staff.id, actorEmail: staff.email, action: "result.score_corrected", entity: "match", entityId: match.id, severity: "critical", meta: { reason: input.reason, entries: input.scores.length } });
    return ok({ corrected: input.scores.length, recalculated: true });
  }

  if (resource === "support" && rest[1]) {
    const staff = await require(actor, PERMISSIONS.SUPPORT_RESPOND);
    const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, rest[1])).limit(1);
    if (!ticket) throw notFound("Ticket not found");
    const input = await readBody(req, z.object({
      body: z.string().min(2).max(8000).optional(),
      status: z.enum(["open", "pending_player", "pending_staff", "resolved", "closed"]).optional(),
      assignedTo: z.string().uuid().nullable().optional(),
      internal: z.boolean().optional(),
    }));

    if (input.body) {
      await db.insert(ticketMessages).values({ ticketId: ticket.id, authorId: staff.id, isStaff: true, body: input.body, internal: Boolean(input.internal) });
    }
    await db.update(supportTickets).set({
      status: input.status ?? (input.body && !input.internal ? "pending_player" : ticket.status),
      assignedTo: input.assignedTo !== undefined ? input.assignedTo : (ticket.assignedTo ?? staff.id),
      lastMessageAt: new Date(),
      closedAt: input.status === "closed" ? new Date() : null,
      updatedAt: new Date(),
    }).where(eq(supportTickets.id, ticket.id));

    if (input.body && !input.internal) {
      await notify({ userId: ticket.userId, type: "ticket_update", title: `Support replied on ${ticket.ticketCode}`, body: input.body.slice(0, 180), link: "/dashboard/support" });
    }
    await audit({ actorId: staff.id, actorEmail: staff.email, action: "support.staff_reply", entity: "support_ticket", entityId: ticket.id, meta: { status: input.status ?? null, internal: Boolean(input.internal) } });
    return ok({ updated: true });
  }

  if (resource === "broadcast") {
    const staff = await require(actor, PERMISSIONS.CONTENT_MANAGE);
    const input = await readBody(req, announcementSchema);
    const audience = await (async () => {
      if (input.audience === "staff") {
        const rows = await db.selectDistinct({ userId: userRoles.userId }).from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId)).where(eq(roles.isStaff, true));
        return rows.map((r) => r.userId);
      }
      if (input.audience === "players") {
        const rows = await db.select({ userId: profiles.userId }).from(profiles);
        return rows.map((r) => r.userId);
      }
      const rows = await db.select({ id: users.id }).from(users).where(eq(users.status, "active"));
      return rows.map((r) => r.id);
    })();

    const [row] = await db
      .insert(announcements)
      .values({
        title: input.title,
        body: input.body,
        category: input.category ?? "general",
        priority: input.priority,
        audience: input.audience,
        isPinned: input.isPinned ?? false,
        status: input.status,
        authorId: staff.id,
        notifyUsers: input.notifyUsers ?? true,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      })
      .returning();

    const notified = input.status === "published" && (input.notifyUsers ?? true)
      ? await broadcast({ title: input.title, body: input.body, type: "admin_announcement", link: "/announcements", userIds: audience })
      : 0;

    await audit({ actorId: staff.id, actorEmail: staff.email, action: "announcement.broadcast", entity: "announcement", entityId: row.id, meta: { audience: input.audience, recipients: notified } });
    return ok({ announcement: row, notified }, { status: 201 });
  }

  if (resource === "recalculate") {
    const staff = await require(actor, PERMISSIONS.RESULT_PUBLISH);
    const result = await recalcAll();
    await audit({ actorId: staff.id, actorEmail: staff.email, action: "platform.recalculated", severity: "warning", meta: result });
    return ok(result);
  }

  if (resource === "content" && rest[1]) {
    const staff = await require(actor, PERMISSIONS.CONTENT_MANAGE);
    const entity = rest[1];

    if (entity === "news") {
      const input = await readBody(req, newsSchema);
      const slug = input.slug ? slugify(input.slug) : slugify(input.title);
      const [row] = await db
        .insert(news)
        .values({
          slug,
          title: input.title,
          excerpt: input.excerpt ?? null,
          body: input.body,
          coverImage: input.coverImage ?? null,
          authorName: input.authorName ?? "RJNX Media",
          tags: input.tags ?? [],
          gameId: input.gameId ?? null,
          status: input.status,
        })
        .returning();
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "content.news_created", entity: "news", entityId: row.id });
      return ok(row, { status: 201 });
    }

    if (entity === "banners") {
      const input = await readBody(req, bannerSchema);
      const [row] = await db.insert(banners).values({ title: input.title, subtitle: input.subtitle ?? null, imageUrl: input.imageUrl ?? null, linkUrl: input.linkUrl ?? null, ctaLabel: input.ctaLabel ?? null, position: input.position, isActive: input.isActive }).returning();
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "content.banner_created", entity: "banner", entityId: row.id });
      return ok(row, { status: 201 });
    }

    if (entity === "faqs") {
      const input = await readBody(req, faqSchema);
      const [row] = await db.insert(faqs).values({ question: input.question, answer: input.answer, category: input.category ?? "general", sortOrder: input.sortOrder, isActive: input.isActive }).returning();
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "content.faq_created", entity: "faq", entityId: row.id });
      return ok(row, { status: 201 });
    }

    if (entity === "pages") {
      const input = await readBody(req, pageSchema);
      const [row] = await db
        .insert(pages)
        .values({ slug: input.slug, title: input.title, body: input.body, metaDescription: input.metaDescription ?? null, status: input.status, updatedBy: staff.id })
        .onConflictDoUpdate({ target: pages.slug, set: { title: input.title, body: input.body, metaDescription: input.metaDescription ?? null, status: input.status, updatedAt: new Date(), updatedBy: staff.id } })
        .returning();
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "content.page_saved", entity: "page", entityId: row.slug });
      return ok(row, { status: 201 });
    }

    if (entity === "settings") {
      const input = await readBody(req, settingSchema);
      const [row] = await db
        .insert(appSettings)
        .values({ key: input.key, value: input.value as never, isPublic: input.isPublic ?? false, updatedBy: staff.id })
        .onConflictDoUpdate({ target: appSettings.key, set: { value: input.value as never, isPublic: input.isPublic ?? false, updatedAt: new Date(), updatedBy: staff.id } })
        .returning();
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "settings.saved", entity: "app_setting", entityId: row.key, severity: "warning" });
      return ok(row, { status: 201 });
    }

    if (entity === "games") {
      const input = await readBody(req, z.object({ slug: z.string().min(2).max(80), name: z.string().min(2).max(160), shortName: z.string().max(32).optional(), accentColor: z.string().max(16).optional(), defaultModes: z.array(z.string()).optional(), defaultMaps: z.array(z.string()).optional() }));
      const [row] = await db.insert(games).values({ slug: slugify(input.slug), name: input.name, shortName: input.shortName ?? null, accentColor: input.accentColor ?? "#9b55ff", defaultModes: input.defaultModes ?? [], defaultMaps: input.defaultMaps ?? [] }).onConflictDoNothing().returning();
      await audit({ actorId: staff.id, actorEmail: staff.email, action: "content.game_created", entity: "game", entityId: row?.id ?? null });
      return ok(row, { status: 201 });
    }

    throw notFound(`Unknown content entity: ${entity}`);
  }

  throw badRequest(`Unknown admin POST target: ${rest.join("/")}`);
});

export const DELETE = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const actor = await getSessionUser();

  if (rest[0] === "content" && rest[1] && rest[2]) {
    const staff = await require(actor, PERMISSIONS.CONTENT_MANAGE);
    const entity = rest[1];
    const id = rest[2];
    if (entity === "news") await db.delete(news).where(eq(news.id, id));
    else if (entity === "announcements") await db.delete(announcements).where(eq(announcements.id, id));
    else if (entity === "banners") await db.delete(banners).where(eq(banners.id, id));
    else if (entity === "faqs") await db.delete(faqs).where(eq(faqs.id, id));
    else if (entity === "pages") await db.delete(pages).where(eq(pages.slug, id));
    else if (entity === "settings") {
      if (!can(staff, PERMISSIONS.SETTINGS_MANAGE)) throw forbidden("settings.manage permission required");
      await db.delete(appSettings).where(eq(appSettings.key, id));
    } else throw notFound(`Unknown content entity: ${entity}`);

    await audit({ actorId: staff.id, actorEmail: staff.email, action: `content.${entity}_deleted`, entity, entityId: id, severity: "warning" });
    return ok({ deleted: true });
  }

  if (rest[0] === "sessions" && rest[1]) {
    const staff = await require(actor, PERMISSIONS.SESSION_MANAGE);
    await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, rest[1]));
    await audit({ actorId: staff.id, actorEmail: staff.email, action: "session.revoked", entity: "session", entityId: rest[1], severity: "critical" });
    return ok({ revoked: true });
  }

  if (rest[0] === "staff" && rest[1]) {
    const staff = await require(actor, PERMISSIONS.STAFF_MANAGE);
    if (rest[1] === staff.id) throw conflict("You cannot revoke your own staff access");
    await db.delete(userRoles).where(eq(userRoles.userId, rest[1]));
    const { revokeAllUserSessions } = await import("@/lib/session");
    await revokeAllUserSessions(rest[1]);
    await audit({ actorId: staff.id, actorEmail: staff.email, action: "staff.revoked", entity: "user", entityId: rest[1], severity: "critical" });
    return ok({ revoked: true });
  }

  throw badRequest(`Unknown admin DELETE target: ${rest.join("/")}`);
});
