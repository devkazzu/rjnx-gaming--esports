/**
 * Server component data helpers. Public pages read straight from PostgreSQL
 * (SEO friendly, no client round trip) while mutations always go through the
 * validated API routes.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { announcements, appSettings, faqs, games, matches, news, profiles, tournamentRegistrations, tournaments } from "@/db/schema";
import { getSessionUser } from "@/lib/rbac";
import { unreadCount } from "@/lib/notify";

export async function getChrome() {
  const user = await getSessionUser();
  const unread = user ? await unreadCount(user.id) : 0;
  const socials = await getPublicSetting<Record<string, string>>("socials");
  const brand = await getPublicSetting<{ name: string; tagline: string; secondaryTagline: string; supportEmail: string }>("brand");
  return {
    me: user
      ? { id: user.id, isStaff: user.isStaff, roles: user.roles, permissions: user.permissions, profile: user.profile }
      : null,
    unread,
    socials: socials ?? {},
    brand,
  };
}

export async function getPublicSetting<T>(key: string): Promise<T | null> {
  const [row] = await db.select().from(appSettings).where(and(eq(appSettings.key, key), eq(appSettings.isPublic, true))).limit(1);
  return (row?.value as T) ?? null;
}

export async function getActiveGames() {
  return db.select().from(games).where(eq(games.isActive, true)).orderBy(games.sortOrder);
}

export async function getFeaturedTournaments(limit = 3) {
  return db
    .select({ t: tournaments, game: games })
    .from(tournaments)
    .innerJoin(games, eq(games.id, tournaments.gameId))
    .where(and(eq(tournaments.isFeatured, true), inArray(tournaments.status, ["published", "registration_open", "registration_closed", "live"])))
    .orderBy(desc(tournaments.startsAt))
    .limit(limit);
}

export async function getUpcomingMatches(limit = 6) {
  return db
    .select({ match: matches, tournament: tournaments })
    .from(matches)
    .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
    .where(inArray(matches.status, ["scheduled", "live", "awaiting_results"]))
    .orderBy(matches.scheduledAt)
    .limit(limit);
}

export async function getLatestNews(limit = 4) {
  return db.select().from(news).where(eq(news.status, "published")).orderBy(desc(news.publishedAt)).limit(limit);
}

export async function getLatestAnnouncements(limit = 4) {
  return db
    .select()
    .from(announcements)
    .where(and(eq(announcements.status, "published"), sql`(${announcements.expiresAt} IS NULL OR ${announcements.expiresAt} >= now())`))
    .orderBy(desc(announcements.isPinned), desc(announcements.publishedAt))
    .limit(limit);
}

export async function getFaqs() {
  return db.select().from(faqs).where(eq(faqs.isActive, true)).orderBy(faqs.sortOrder);
}

export async function getRegistrationCounts(tournamentIds: string[]) {
  if (!tournamentIds.length) return new Map<string, { approved: number; pending: number }>();
  const rows = await db
    .select({
      tournamentId: tournamentRegistrations.tournamentId,
      approved: sql<number>`COUNT(*) FILTER (WHERE ${tournamentRegistrations.status} = 'approved')::int`,
      pending: sql<number>`COUNT(*) FILTER (WHERE ${tournamentRegistrations.status} = 'pending')::int`,
    })
    .from(tournamentRegistrations)
    .where(inArray(tournamentRegistrations.tournamentId, tournamentIds))
    .groupBy(tournamentRegistrations.tournamentId);
  return new Map(rows.map((r) => [r.tournamentId, { approved: Number(r.approved), pending: Number(r.pending) }]));
}

export async function getPlatformStats() {
  const [players] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(profiles);
  const [tournamentsRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(tournaments);
  const [liveRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(tournaments).where(eq(tournaments.status, "live"));
  const [prizeRow] = await db.select({ total: sql<number>`COALESCE(SUM(${tournaments.prizePool}),0)::int` }).from(tournaments);
  const [verifiedRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(matches).where(eq(matches.resultStatus, "published"));
  return {
    players: Number(players?.n ?? 0),
    tournaments: Number(tournamentsRow?.n ?? 0),
    live: Number(liveRow?.n ?? 0),
    prizePool: Number(prizeRow?.total ?? 0),
    verifiedResults: Number(verifiedRow?.n ?? 0),
  };
}
