import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { profiles, teamMembers, teams, tournaments } from "@/db/schema";
import { SiteFooter, SiteNav } from "@/components/site-shell";
import { AndroidCta, AnnouncementTicker, CommunityLinks, FaqAccordion, HowItWorks, RegisterCta, RegistrationCountdown } from "@/components/home-islands";
import { Avatar, Badge, Button, Card, LinkButton, ProgressBar, SectionHeading, StatusPill } from "@/components/ui";
import { IconBolt, IconChevronRight, IconFlame, IconGamepad, IconGlobe, IconTrophy, IconUsers } from "@/components/icons";
import { formatDateTime, formatNumber, formatPrize, MODE_LABELS, relativeTime, winRate } from "@/lib/format";
import {
  getActiveGames,
  getChrome,
  getFaqs,
  getFeaturedTournaments,
  getLatestAnnouncements,
  getLatestNews,
  getPlatformStats,
  getRegistrationCounts,
  getUpcomingMatches,
} from "@/lib/server-data";
import { playerLeaderboard } from "@/lib/stats";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "RJNX GAMING ESPORTS — PLAY. COMPETE. CONQUER.",
  description:
    "Free-entry esports tournaments with verified results, private match rooms and real leaderboards across BGMI, Free Fire MAX, Valorant, COD Mobile, CS2 and EA FC.",
};

export default async function HomePage() {
  const [chrome, stats, featured, upcoming, latestNews, announcements, games, faqs, board, liveTournaments] = await Promise.all([
    getChrome(),
    getPlatformStats(),
    getFeaturedTournaments(3),
    getUpcomingMatches(5),
    getLatestNews(3),
    getLatestAnnouncements(4),
    getActiveGames(),
    getFaqs(),
    playerLeaderboard({ limit: 6 }),
    db.select().from(tournaments).where(eq(tournaments.status, "live")).orderBy(desc(tournaments.startsAt)).limit(3),
  ]);

  const counts = await getRegistrationCounts(featured.map((f) => f.t.id));

  const [featuredTeams, highlights, nextClosing, community] = await Promise.all([
    db
      .select({ team: teams, captain: profiles.username })
      .from(teams)
      .leftJoin(profiles, eq(profiles.userId, teams.captainId))
      .where(eq(teams.status, "active"))
      .orderBy(desc(teams.rating))
      .limit(4),
    db
      .select({ id: tournaments.id, slug: tournaments.slug, name: tournaments.name, prizePool: tournaments.prizePool, winnerName: profiles.username, winnerId: profiles.playerId, publishedAt: tournaments.standingsPublishedAt })
      .from(tournaments)
      .innerJoin(profiles, eq(profiles.userId, tournaments.winnerUserId))
      .where(sql`${tournaments.standingsPublishedAt} IS NOT NULL`)
      .orderBy(desc(tournaments.standingsPublishedAt))
      .limit(3),
    db
      .select()
      .from(tournaments)
      .where(and(eq(tournaments.status, "registration_open"), sql`${tournaments.registrationClosesAt} > now()`))
      .orderBy(tournaments.registrationClosesAt)
      .limit(1),
    db.execute(
      sql`SELECT (SELECT COUNT(*) FROM profiles)::int AS players,
                 (SELECT COUNT(*) FROM teams WHERE status = 'active')::int AS teams,
                 (SELECT COUNT(*) FROM matches WHERE result_status = 'published')::int AS verified,
                 (SELECT COUNT(DISTINCT user_id) FROM match_participants)::int AS competitors,
                 (SELECT COUNT(*) FROM tournaments)::int AS events,
                 (SELECT COALESCE(SUM(prize_pool),0) FROM tournaments)::int AS prizePool`,
    ),
  ]);

  const teamMemberCounts = featuredTeams.length
    ? await db
        .select({ teamId: teamMembers.teamId, n: sql<number>`COUNT(*)::int` })
        .from(teamMembers)
        .where(and(eq(teamMembers.status, "active"), inArray(teamMembers.teamId, featuredTeams.map((f) => f.team.id))))
        .groupBy(teamMembers.teamId)
    : [];
  const teamCountMap = new Map(teamMemberCounts.map((c) => [c.teamId, Number(c.n)]));
  const communityStats = (community.rows?.[0] ?? {}) as Record<string, number>;
  const openTournaments = await db
    .select({ t: tournaments })
    .from(tournaments)
    .where(and(eq(tournaments.status, "registration_open")))
    .orderBy(tournaments.startsAt)
    .limit(4);

  return (
    <div className="min-h-screen">
      <SiteNav me={chrome.me} unread={chrome.unread} />

      <main id="main">
        {/* HERO */}
        <section className="relative overflow-hidden">
          <div className="grid-bg pointer-events-none absolute inset-0 opacity-60" />
          <div className="pointer-events-none absolute -left-24 top-10 h-72 w-72 rounded-full bg-rjnx-red/20 blur-[120px] animate-glow" />
          <div className="pointer-events-none absolute right-0 top-40 h-64 w-64 rounded-full bg-rjnx-neon/10 blur-[110px]" />
          <div className="relative mx-auto max-w-7xl px-4 pb-14 pt-14 sm:px-6 sm:pt-20">
            <div className="grid items-center gap-12 lg:grid-cols-[1.15fr_0.85fr]">
              <div>
                <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-rjnx-red/30 bg-rjnx-red/10 px-3 py-1.5">
                  <IconFlame size={13} className="text-rjnx-red" />
                  <span className="font-display text-[10px] font-bold uppercase tracking-[0.28em] text-rjnx-red">Season 7 live</span>
                  <span className="text-[11px] text-rjnx-muted">{stats.live} lobbies running now</span>
                </div>
                <h1 className="font-display text-[clamp(2.4rem,7vw,4.6rem)] font-bold uppercase leading-[0.95] tracking-tight text-white">
                  Play. Compete.
                  <span className="block text-gradient-red">Conquer.</span>
                </h1>
                <p className="mt-5 max-w-xl text-base leading-relaxed text-rjnx-muted sm:text-lg">
                  RJNX GAMING ESPORTS is a competitive ecosystem with staffed referees, private match rooms, four-stage result
                  verification and rankings built only from published results. Free entry. Real prizes.
                </p>
                <p className="mt-3 font-display text-sm font-semibold uppercase tracking-[0.3em] text-rjnx-white/70">
                  Be savage. Not average.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <LinkButton href={chrome.me ? "/tournaments" : "/register"} size="lg" icon={<IconTrophy size={16} />}>
                    {chrome.me ? "Enter a tournament" : "Create free account"}
                  </LinkButton>
                  <LinkButton href="/leaderboard" size="lg" variant="outline" icon={<IconBolt size={16} />}>
                    View leaderboard
                  </LinkButton>
                  {chrome.me ? null : (
                    <LinkButton href="/login" size="lg" variant="ghost">
                      I already have an account
                    </LinkButton>
                  )}
                </div>
                <dl className="mt-10 grid max-w-2xl grid-cols-2 gap-4 sm:grid-cols-4">
                  {[
                    { label: "Registered players", value: formatNumber(stats.players), icon: <IconUsers size={14} /> },
                    { label: "Tournaments", value: formatNumber(stats.tournaments), icon: <IconTrophy size={14} /> },
                    { label: "Verified results", value: formatNumber(stats.verifiedResults), icon: <IconGamepad size={14} /> },
                    { label: "Prize pool", value: formatPrize(stats.prizePool), icon: <IconGlobe size={14} /> },
                  ].map((item) => (
                    <div key={item.label} className="rounded-lg border border-rjnx-line bg-rjnx-black/50 p-3">
                      <dt className="flex items-center gap-1.5 font-display text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">
                        <span className="text-rjnx-red">{item.icon}</span>
                        {item.label}
                      </dt>
                      <dd className="mt-1.5 font-display text-xl font-bold text-white">{item.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <Card className="relative overflow-hidden p-5" glow>
                <div className="mb-4 flex items-center justify-between">
                  <p className="font-display text-[11px] font-bold uppercase tracking-[0.22em] text-rjnx-red">Global top 6</p>
                  <Link href="/leaderboard" className="flex items-center gap-1 text-[11px] uppercase tracking-[0.14em] text-rjnx-muted hover:text-white">
                    Full board <IconChevronRight size={12} />
                  </Link>
                </div>
                <ul className="space-y-2">
                  {board.map((row, i) => (
                    <li key={row.userId}>
                      <Link href={`/players/${row.playerId}`} className="flex items-center gap-3 rounded-lg border border-rjnx-line/70 bg-rjnx-black/40 px-3 py-2 transition-colors hover:border-rjnx-red/40">
                        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-md font-display text-xs font-bold ${i === 0 ? "bg-rjnx-red text-white" : i < 3 ? "bg-white/10 text-white" : "bg-white/5 text-rjnx-muted"}`}>
                          {i + 1}
                        </span>
                        <Avatar name={row.username} src={row.avatarUrl} size={28} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-display text-sm font-semibold text-white">{row.username}</span>
                          <span className="block text-[11px] text-rjnx-muted">
                            {row.rankTier} · {row.wins}W-{row.losses}L · {winRate(row.wins, row.matchesPlayed)}%
                          </span>
                        </span>
                        <span className="font-display text-sm font-bold text-rjnx-mint">{row.rating}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-[11px] leading-relaxed text-rjnx-muted/80">
                  Ratings recompute from verified, published match results only — never from static data.
                </p>
              </Card>
            </div>
          </div>
        </section>

        {/* ANNOUNCEMENTS */}
        <section className="mx-auto max-w-7xl px-4 sm:px-6">
          <AnnouncementTicker items={announcements.map((a) => ({ id: a.id, title: a.title, priority: a.priority, publishedAt: a.publishedAt }))} />
        </section>

        {/* LIVE */}
        {liveTournaments.length > 0 ? (
          <section className="mx-auto mt-12 max-w-7xl px-4 sm:px-6">
            <div className="mb-4 flex items-center gap-3">
              <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rjnx-red opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rjnx-red" /></span>
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.24em] text-white">Live tournaments</h2>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {liveTournaments.map((t) => (
                <Link key={t.id} href={`/tournaments/${t.slug}`}>
                  <Card className="h-full border-rjnx-red/30 p-5 transition-colors hover:border-rjnx-red">
                    <StatusPill status="live" />
                    <p className="mt-3 font-display text-base font-bold uppercase tracking-wide text-white">{t.name}</p>
                    <p className="mt-1 text-xs text-rjnx-muted">Started {formatDateTime(t.startsAt)} · {t.mode.toUpperCase()}</p>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {/* FEATURED TOURNAMENTS */}
        <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6">
          <SectionHeading
            eyebrow="Featured events"
            title="Tournaments open right now"
            subtitle="Free entry, published rules, referee supervision and verified payouts."
          />
          <div className="grid gap-5 lg:grid-cols-3">
            {featured.map(({ t, game }) => {
              const c = counts.get(t.id);
              const approved = c?.approved ?? 0;
              const open = t.status === "registration_open" || (t.registrationOpensAt <= new Date() && t.registrationClosesAt >= new Date());
              return (
                <Card key={t.id} className="group flex h-full flex-col overflow-hidden">
                  <div className="relative h-32 overflow-hidden border-b border-rjnx-line bg-gradient-to-br from-rjnx-red/25 via-rjnx-panel to-rjnx-black">
                    <div className="grid-bg absolute inset-0 opacity-60" />
                    {t.bannerUrl ? <img src={t.bannerUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" /> : null}
                    <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-4">
                      <Badge tone="border-white/20 bg-black/60 text-white">{game.shortName ?? game.name}</Badge>
                      <StatusPill status={t.status} />
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-rjnx-muted">{t.tournamentCode}</p>
                    <h3 className="mt-1 font-display text-lg font-bold uppercase leading-tight tracking-wide text-white transition-colors group-hover:text-rjnx-red">
                      {t.name}
                    </h3>
                    <p className="mt-2 line-clamp-2 text-sm text-rjnx-muted">{t.summary}</p>
                    <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-md border border-rjnx-line bg-rjnx-black/40 p-2">
                        <dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Mode</dt>
                        <dd className="font-display text-xs font-bold text-white">{MODE_LABELS[t.mode]}{t.teamSize > 1 ? ` ${t.teamSize}` : ""}</dd>
                      </div>
                      <div className="rounded-md border border-rjnx-line bg-rjnx-black/40 p-2">
                        <dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Prize</dt>
                        <dd className="font-display text-xs font-bold text-rjnx-gold">{formatPrize(t.prizePool)}</dd>
                      </div>
                      <div className="rounded-md border border-rjnx-line bg-rjnx-black/40 p-2">
                        <dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Starts</dt>
                        <dd className="font-display text-xs font-bold text-white">{relativeTime(t.startsAt)}</dd>
                      </div>
                    </dl>
                    <div className="mt-4">
                      <div className="mb-1.5 flex justify-between text-[11px] text-rjnx-muted">
                        <span>{approved} / {t.maxParticipants} slots</span>
                        <span>{Math.max(0, t.maxParticipants - approved)} left</span>
                      </div>
                      <ProgressBar value={approved} max={t.maxParticipants} tone={approved >= t.maxParticipants ? "gold" : "red"} />
                    </div>
                    <div className="mt-5 flex items-center justify-between gap-3 pt-1">
                      <Link href={`/tournaments/${t.slug}`} className="font-display text-xs font-semibold uppercase tracking-[0.14em] text-rjnx-red hover:text-white">
                        Full details
                      </Link>
                      <RegisterCta href={chrome.me ? `/tournaments/${t.slug}` : "/login"} open={open} slotsLeft={t.maxParticipants - approved} />
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
          <div className="mt-6 flex justify-center">
            <LinkButton href="/tournaments" variant="outline">Browse all tournaments</LinkButton>
          </div>
        </section>

        {/* UPCOMING MATCHES */}
        <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
          <SectionHeading eyebrow="Match center" title="Upcoming fixtures" subtitle="Room credentials appear here for approved participants once staff release them." />
          <div className="grid gap-3">
            {upcoming.map(({ match, tournament }) => (
              <Card key={match.id} className="flex flex-wrap items-center gap-4 p-4">
                <div className="min-w-[130px]">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">{match.matchCode}</p>
                  <p className="font-display text-xs font-bold uppercase tracking-wide text-white">{formatDateTime(match.scheduledAt)}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-sm font-semibold text-white">{match.name}</p>
                  <p className="truncate text-xs text-rjnx-muted">
                    {tournament?.name ?? "Friendly"} · {match.mapName ?? "TBA"} · {MODE_LABELS[match.mode] ?? match.mode}
                  </p>
                </div>
                <StatusPill status={match.status} />
                <Link href={`/matches/${match.id}`}>
                  <Button variant="outline" size="sm">Match details</Button>
                </Link>
              </Card>
            ))}
            {upcoming.length === 0 ? (
              <Card className="p-8 text-center text-sm text-rjnx-muted">No fixtures scheduled yet — new tournaments publish matches every week.</Card>
            ) : null}
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
          <SectionHeading eyebrow="How it works" title="From registration to ranked points" align="center" />
          <HowItWorks />
        </section>

        {/* GAMES + OPEN REGISTRATION */}
        <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr]">
            <div>
              <SectionHeading eyebrow="Titles" title="Six games, one ladder" />
              <div className="grid grid-cols-2 gap-3">
                {games.map((game) => (
                  <Link key={game.id} href={`/tournaments?game=${game.slug}`}>
                    <Card className="h-full p-4 transition-colors hover:border-rjnx-red/50">
                      <span className="inline-block h-1.5 w-8 rounded-full" style={{ background: game.accentColor ?? "#9b55ff" }} />
                      <p className="mt-3 font-display text-sm font-bold uppercase tracking-wide text-white">{game.name}</p>
                      <p className="mt-1 text-xs text-rjnx-muted">{(game.defaultModes ?? []).map((m) => MODE_LABELS[m] ?? m).join(" · ")}</p>
                    </Card>
                  </Link>
                ))}
              </div>
            </div>
            <div>
              <SectionHeading eyebrow="Registration open" title="Jump into a lobby" />
              <div className="space-y-3">
                {openTournaments.map(({ t }) => (
                  <Link key={t.id} href={`/tournaments/${t.slug}`}>
                    <Card className="flex items-center gap-4 p-4 transition-colors hover:border-rjnx-red/50">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-rjnx-red/30 bg-rjnx-red/10 font-display text-xs font-bold text-rjnx-red">
                        {t.mode.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-display text-sm font-semibold text-white">{t.name}</span>
                        <span className="block text-xs text-rjnx-muted">
                          Closes {relativeTime(t.registrationClosesAt)} · {formatPrize(t.prizePool)} · {t.maxParticipants} slots
                        </span>
                      </span>
                      <IconChevronRight size={16} className="shrink-0 text-rjnx-muted" />
                    </Card>
                  </Link>
                ))}
                {openTournaments.length === 0 ? (
                  <Card className="p-6 text-sm text-rjnx-muted">No open registrations right now. Check the tournament list for upcoming events.</Card>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        {/* NEWS */}
        <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
          <SectionHeading eyebrow="Newsroom" title="Latest from the arena" />
          <div className="grid gap-5 md:grid-cols-3">
            {latestNews.map((article) => (
              <Link key={article.id} href={`/news/${article.slug}`}>
                <Card className="group flex h-full flex-col overflow-hidden">
                  <div className="h-28 border-b border-rjnx-line bg-gradient-to-br from-rjnx-panel-2 via-rjnx-black to-rjnx-red/15">
                    {article.coverImage ? <img src={article.coverImage} alt="" className="h-full w-full object-cover opacity-80" /> : null}
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">{relativeTime(article.publishedAt)} · {article.authorName}</p>
                    <h3 className="mt-2 font-display text-base font-bold leading-snug text-white transition-colors group-hover:text-rjnx-red">{article.title}</h3>
                    <p className="mt-2 line-clamp-3 text-sm text-rjnx-muted">{article.excerpt}</p>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </section>

        {/* FEATURED TEAMS */}
        {featuredTeams.length ? (
          <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
            <SectionHeading eyebrow="Rosters" title="Featured teams" subtitle="Highest rated active rosters, computed from verified match results." />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {featuredTeams.map(({ team, captain }) => (
                <Link key={team.id} href={`/teams/${team.id}`}>
                  <Card className="group h-full p-5 transition-all hover:border-rjnx-purple/60">
                    <div className="flex items-center gap-3">
                      <Avatar name={team.name} src={team.logoUrl} size={44} />
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-bold uppercase tracking-wide text-white transition-colors group-hover:text-rjnx-pink">{team.name}</p>
                        <p className="truncate text-[11px] text-rjnx-muted">{team.tag ? `[${team.tag}] · ` : ""}Captain {captain ?? "—"}</p>
                      </div>
                    </div>
                    <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-md border border-rjnx-line bg-rjnx-black/40 p-2">
                        <dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Rating</dt>
                        <dd className="font-display text-sm font-bold text-rjnx-success">{team.rating}</dd>
                      </div>
                      <div className="rounded-md border border-rjnx-line bg-rjnx-black/40 p-2">
                        <dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">W-L</dt>
                        <dd className="font-display text-sm font-bold text-white">{team.wins}-{team.losses}</dd>
                      </div>
                      <div className="rounded-md border border-rjnx-line bg-rjnx-black/40 p-2">
                        <dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Players</dt>
                        <dd className="font-display text-sm font-bold text-white">{teamCountMap.get(team.id) ?? 0}</dd>
                      </div>
                    </dl>
                    <p className="mt-3 text-[11px] text-rjnx-muted">{winRate(team.wins, team.matchesPlayed)}% win rate{team.isVerified ? " · verified" : ""}</p>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {/* TOURNAMENT HIGHLIGHTS + COUNTDOWN */}
        <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <div>
              <SectionHeading eyebrow="Hall of conquerors" title="Tournament highlights" subtitle="Final standings are published from verified results only." />
              <div className="space-y-3">
                {highlights.length ? highlights.map((h) => (
                  <Link key={h.id} href={`/tournaments/${h.slug}`}>
                    <Card className="flex flex-wrap items-center gap-4 p-5 transition-all hover:border-rjnx-pink/50">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold">
                        <IconTrophy size={18} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-display text-sm font-bold uppercase tracking-wide text-white">{h.name}</span>
                        <span className="block text-xs text-rjnx-muted">
                          Champion <Link href={`/players/${h.winnerId}`} className="text-rjnx-pink hover:underline">{h.winnerName}</Link>
                          {h.publishedAt ? ` · crowned ${relativeTime(h.publishedAt)}` : ""}
                        </span>
                      </span>
                      <span className="font-display text-base font-bold text-rjnx-gold">{formatPrize(h.prizePool)}</span>
                    </Card>
                  </Link>
                )) : (
                  <Card className="p-6 text-sm text-rjnx-muted">
                    No final standings published yet. The first completed tournament will crown its champion here.
                  </Card>
                )}
              </div>
            </div>

            <div>
              <SectionHeading eyebrow="Don't miss the drop" title="Registration countdown" />
              <Card className="p-6" glow>
                {nextClosing[0] ? (
                  <>
                    <p className="font-display text-lg font-bold uppercase leading-tight tracking-wide text-white">{nextClosing[0].name}</p>
                    <p className="mt-1 text-xs text-rjnx-muted">{MODE_LABELS[nextClosing[0].mode]} · {formatPrize(nextClosing[0].prizePool)} · {nextClosing[0].maxParticipants} slots</p>
                    <div className="mt-5">
                      <RegistrationCountdown target={nextClosing[0].registrationClosesAt} label="Registration closes in" />
                    </div>
                    <div className="mt-6">
                      <RegisterCta href={`/tournaments/${nextClosing[0].slug}`} open slotsLeft={1} label="Register now" />
                    </div>
                  </>
                ) : (
                  <>
                    <p className="font-display text-base font-bold uppercase tracking-wide text-white">No open registrations</p>
                    <p className="mt-2 text-sm text-rjnx-muted">The next event window will be announced here with a live countdown.</p>
                    <div className="mt-4"><LinkButton href="/tournaments" variant="outline" size="sm">Browse tournaments</LinkButton></div>
                  </>
                )}
              </Card>
            </div>
          </div>
        </section>

        {/* COMMUNITY STATISTICS */}
        <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
          <SectionHeading eyebrow="The numbers" title="Community statistics" align="center" subtitle="Live counters queried from PostgreSQL on every request." />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Registered players", value: formatNumber(Number(communityStats.players ?? stats.players)) },
              { label: "Active teams", value: formatNumber(Number(communityStats.teams ?? 0)) },
              { label: "Competitors seated", value: formatNumber(Number(communityStats.competitors ?? 0)) },
              { label: "Tournaments run", value: formatNumber(Number(communityStats.events ?? stats.tournaments)) },
              { label: "Verified results", value: formatNumber(Number(communityStats.verified ?? stats.verifiedResults)) },
              { label: "Prize value", value: formatPrize(Number(communityStats.prizePool ?? stats.prizePool)) },
            ].map((item) => (
              <Card key={item.label} className="p-5 text-center">
                <p className="font-display text-2xl font-bold text-gradient-brand">{item.value}</p>
                <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">{item.label}</p>
              </Card>
            ))}
          </div>
        </section>

        {/* COMMUNITY LINKS */}
        <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
          <SectionHeading eyebrow="Join the squad" title="Community channels" subtitle="Lobby invites, scrim partners, result appeals and tournament alerts." />
          <CommunityLinks socials={chrome.socials} />
        </section>

        {/* FAQ */}
        <section className="mx-auto mt-20 max-w-4xl px-4 sm:px-6">
          <SectionHeading eyebrow="FAQ" title="Questions competitors actually ask" align="center" />
          <FaqAccordion items={faqs.map((f) => ({ id: f.id, question: f.question, answer: f.answer, category: f.category }))} />
        </section>

        {/* ANDROID */}
        <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
          <AndroidCta />
        </section>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "Organization",
                  name: "RJNX GAMING ESPORTS",
                  slogan: "PLAY. COMPETE. CONQUER.",
                  url: config.appUrl,
                  sameAs: Object.values(chrome.socials).filter(Boolean),
                },
                {
                  "@type": "WebSite",
                  name: "RJNX GAMING ESPORTS",
                  url: config.appUrl,
                  potentialAction: { "@type": "SearchAction", target: `${config.appUrl}/tournaments?q={search_term_string}`, "query-input": "required name=search_term_string" },
                },
                ...featured.map(({ t, game }) => ({
                  "@type": "SportsEvent",
                  name: t.name,
                  startDate: new Date(t.startsAt).toISOString(),
                  endDate: t.endsAt ? new Date(t.endsAt).toISOString() : undefined,
                  eventStatus: t.status === "cancelled" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
                  location: { "@type": "VirtualLocation", url: `${config.appUrl}/tournaments/${t.slug}` },
                  description: t.summary ?? t.name,
                  offers: { "@type": "Offer", price: t.entryFee ?? 0, priceCurrency: "USD", availability: t.status === "registration_open" ? "https://schema.org/InStock" : "https://schema.org/SoldOut", url: `${config.appUrl}/tournaments/${t.slug}` },
                  sport: game.name,
                })),
              ],
            }),
          }}
        />
      </main>

      <SiteFooter socials={chrome.socials} />
    </div>
  );
}
