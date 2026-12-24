/**
 * Public content API used by the marketing site and the Android app.
 * No credentials are ever included here — private data lives behind the
 * authenticated tournament/match endpoints.
 *
 * GET /api/public/home          aggregated landing payload
 * GET /api/public/games         playable titles
 * GET /api/public/news[/:slug]  esports news
 * GET /api/public/announcements published announcements
 * GET /api/public/banners       homepage banners
 * GET /api/public/faqs          FAQ list
 * GET /api/public/pages/:slug   about | rules | privacy | terms | contact
 * GET /api/public/settings      public application settings
 * GET /api/public/stats         platform counters (real database statistics)
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { announcements, appSettings, banners, faqs, games, matches, news, pages, teams, tournaments, users } from "@/db/schema";
import { notFound, ok } from "@/lib/http";
import { safe } from "@/lib/handler";
import { config } from "@/lib/config";
import { playerLeaderboard } from "@/lib/stats";

export const dynamic = "force-dynamic";
type Params = { rest: string[] };

async function platformStats() {
  const [playerRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(users);
  const [activeRow] = await db
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(users)
    .where(and(eq(users.status, "active"), sql`${users.lastLoginAt} > now() - interval '30 days'`));
  const [tournamentRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(tournaments);
  const [liveRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(tournaments).where(eq(tournaments.status, "live"));
  const [teamRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(teams).where(eq(teams.status, "active"));
  const [matchRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(matches);
  const [publishedRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(matches).where(eq(matches.resultStatus, "published"));
  const [prizeRow] = await db.select({ total: sql<number>`COALESCE(SUM(${tournaments.prizePool}),0)::int` }).from(tournaments).where(inArray(tournaments.status, ["published", "registration_open", "registration_closed", "live", "completed"]));

  return {
    players: Number(playerRow?.n ?? 0),
    activePlayers: Number(activeRow?.n ?? 0),
    tournaments: Number(tournamentRow?.n ?? 0),
    liveTournaments: Number(liveRow?.n ?? 0),
    teams: Number(teamRow?.n ?? 0),
    matches: Number(matchRow?.n ?? 0),
    verifiedResults: Number(publishedRow?.n ?? 0),
    prizePool: Number(prizeRow?.total ?? 0),
  };
}

export const GET = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const resource = rest[0] ?? "home";
  const now = new Date();

  switch (resource) {
    case "home": {
      const activeBanners = await db
        .select()
        .from(banners)
        .where(and(eq(banners.isActive, true), sql`(${banners.startsAt} IS NULL OR ${banners.startsAt} <= ${now}) AND (${banners.endsAt} IS NULL OR ${banners.endsAt} >= ${now})`))
        .orderBy(banners.position)
        .limit(4);

      const featured = await db
        .select({
          id: tournaments.id,
          slug: tournaments.slug,
          name: tournaments.name,
          tournamentCode: tournaments.tournamentCode,
          mode: tournaments.mode,
          teamSize: tournaments.teamSize,
          mapName: tournaments.mapName,
          summary: tournaments.summary,
          bannerUrl: tournaments.bannerUrl,
          prizePool: tournaments.prizePool,
          startsAt: tournaments.startsAt,
          registrationClosesAt: tournaments.registrationClosesAt,
          maxParticipants: tournaments.maxParticipants,
          status: tournaments.status,
          gameName: games.name,
          gameSlug: games.slug,
        })
        .from(tournaments)
        .innerJoin(games, eq(games.id, tournaments.gameId))
        .where(and(eq(tournaments.isFeatured, true), inArray(tournaments.status, ["published", "registration_open", "registration_closed", "live"])))
        .orderBy(desc(tournaments.startsAt))
        .limit(3);

      const live = await db
        .select({
          id: tournaments.id,
          slug: tournaments.slug,
          name: tournaments.name,
          status: tournaments.status,
          startsAt: tournaments.startsAt,
          gameName: games.name,
        })
        .from(tournaments)
        .innerJoin(games, eq(games.id, tournaments.gameId))
        .where(eq(tournaments.status, "live"))
        .limit(5);

      const upcomingMatches = await db
        .select({
          id: matches.id,
          matchCode: matches.matchCode,
          name: matches.name,
          stage: matches.stage,
          scheduledAt: matches.scheduledAt,
          status: matches.status,
          mapName: matches.mapName,
          tournamentName: tournaments.name,
          tournamentSlug: tournaments.slug,
        })
        .from(matches)
        .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
        .where(and(inArray(matches.status, ["scheduled", "live", "awaiting_results"]), sql`${matches.scheduledAt} >= ${new Date(Date.now() - 3600_000)}`))
        .orderBy(matches.scheduledAt)
        .limit(6);

      const latestNews = await db
        .select({ id: news.id, slug: news.slug, title: news.title, excerpt: news.excerpt, coverImage: news.coverImage, publishedAt: news.publishedAt, authorName: news.authorName, tags: news.tags })
        .from(news)
        .where(eq(news.status, "published"))
        .orderBy(desc(news.publishedAt))
        .limit(4);

      const latestAnnouncements = await db
        .select({ id: announcements.id, title: announcements.title, body: announcements.body, category: announcements.category, priority: announcements.priority, isPinned: announcements.isPinned, publishedAt: announcements.publishedAt })
        .from(announcements)
        .where(and(eq(announcements.status, "published"), sql`(${announcements.expiresAt} IS NULL OR ${announcements.expiresAt} >= ${now})`))
        .orderBy(desc(announcements.isPinned), desc(announcements.publishedAt))
        .limit(4);

      const leaderboard = await playerLeaderboard({ limit: 8 });
      const stats = await platformStats();
      const gameRows = await db.select({ id: games.id, slug: games.slug, name: games.name, shortName: games.shortName, accentColor: games.accentColor }).from(games).where(eq(games.isActive, true)).orderBy(games.sortOrder);
      const settingsRows = await db.select().from(appSettings).where(eq(appSettings.isPublic, true));

      return ok({
        banners: activeBanners,
        featuredTournaments: featured,
        liveTournaments: live,
        upcomingMatches,
        news: latestNews,
        announcements: latestAnnouncements,
        leaderboard,
        stats,
        games: gameRows,
        settings: Object.fromEntries(settingsRows.map((s) => [s.key, s.value])),
        brand: config.brand,
        generatedAt: now.toISOString(),
      });
    }

    case "games": {
      const rows = await db.select().from(games).where(eq(games.isActive, true)).orderBy(games.sortOrder);
      return ok({ items: rows });
    }

    case "news": {
      if (rest[1]) {
        const [row] = await db.select().from(news).where(and(eq(news.slug, rest[1]), eq(news.status, "published"))).limit(1);
        if (!row) throw notFound("Article not found");
        await db.update(news).set({ views: sql`${news.views} + 1` }).where(eq(news.id, row.id));
        const related = await db
          .select({ id: news.id, slug: news.slug, title: news.title, excerpt: news.excerpt, publishedAt: news.publishedAt })
          .from(news)
          .where(and(eq(news.status, "published"), sql`${news.id} <> ${row.id}`))
          .orderBy(desc(news.publishedAt))
          .limit(3);
        return ok({ article: row, related });
      }
      const rows = await db
        .select({ id: news.id, slug: news.slug, title: news.title, excerpt: news.excerpt, coverImage: news.coverImage, publishedAt: news.publishedAt, authorName: news.authorName, tags: news.tags, views: news.views })
        .from(news)
        .where(eq(news.status, "published"))
        .orderBy(desc(news.publishedAt))
        .limit(30);
      return ok({ items: rows, total: rows.length });
    }

    case "announcements": {
      const rows = await db
        .select()
        .from(announcements)
        .where(and(eq(announcements.status, "published"), sql`(${announcements.expiresAt} IS NULL OR ${announcements.expiresAt} >= ${now})`))
        .orderBy(desc(announcements.isPinned), desc(announcements.publishedAt))
        .limit(50);
      return ok({ items: rows });
    }

    case "banners": {
      const rows = await db.select().from(banners).where(eq(banners.isActive, true)).orderBy(banners.position).limit(10);
      return ok({ items: rows });
    }

    case "faqs": {
      const rows = await db.select().from(faqs).where(eq(faqs.isActive, true)).orderBy(faqs.sortOrder).limit(50);
      return ok({ items: rows });
    }

    case "pages": {
      const slug = rest[1];
      if (!slug) throw notFound("Page slug required");
      const [row] = await db.select().from(pages).where(and(eq(pages.slug, slug), eq(pages.status, "published"))).limit(1);
      if (!row) throw notFound("Page not found");
      return ok({ page: row });
    }

    case "settings": {
      const rows = await db.select().from(appSettings).where(eq(appSettings.isPublic, true));
      return ok({ settings: Object.fromEntries(rows.map((s) => [s.key, s.value])) });
    }

    case "stats": {
      return ok(await platformStats());
    }

    default:
      throw notFound(`Unknown public resource: ${resource}`);
  }
});

