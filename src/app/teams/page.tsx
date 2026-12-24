import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { games, profiles, teamMembers, teams } from "@/db/schema";
import { SiteFooter, SiteNav } from "@/components/site-shell";
import { Avatar, Badge, Card, EmptyState, LinkButton, SectionHeading } from "@/components/ui";
import { IconUsers } from "@/components/icons";
import { formatNumber, winRate } from "@/lib/format";
import { getChrome } from "@/lib/server-data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Teams", description: "RJNX GAMING ESPORTS team directory — rosters, ratings and tournament history." };

export default async function TeamsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const chrome = await getChrome();
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const gameSlug = typeof params.game === "string" ? params.game : undefined;

  const conditions = [eq(teams.status, "active")];
  if (q) conditions.push(sql`(${teams.name} ILIKE ${`%${q}%`} OR ${teams.tag} ILIKE ${`%${q}%`})`);
  if (gameSlug) {
    const [game] = await db.select({ id: games.id }).from(games).where(eq(games.slug, gameSlug)).limit(1);
    conditions.push(eq(teams.gameId, game?.id ?? "__none__"));
  }

  const rows = await db
    .select({ team: teams, game: games, captain: profiles.username })
    .from(teams)
    .leftJoin(games, eq(games.id, teams.gameId))
    .leftJoin(profiles, eq(profiles.userId, teams.captainId))
    .where(and(...conditions))
    .orderBy(desc(teams.rating), desc(teams.wins))
    .limit(60);

  const gamesList = await db.select({ id: games.id, slug: games.slug, name: games.name, shortName: games.shortName }).from(games).where(eq(games.isActive, true)).orderBy(games.sortOrder);
  const memberCounts = rows.length
    ? await db.select({ teamId: teamMembers.teamId, n: sql<number>`COUNT(*)::int` }).from(teamMembers).where(and(eq(teamMembers.status, "active"), inArray(teamMembers.teamId, rows.map((r) => r.team.id)))).groupBy(teamMembers.teamId)
    : [];
  const countMap = new Map(memberCounts.map((m) => [m.teamId, Number(m.n)]));

  return (
    <div className="min-h-screen">
      <SiteNav me={chrome.me} unread={chrome.unread} />
      <main id="main" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <SectionHeading eyebrow={`${rows.length} rosters`} title="Team directory" subtitle="Create a squad, invite your roster and enter team events together." />

        <Card className="mb-8 flex flex-wrap items-center gap-3 p-4">
          <form className="flex flex-1 gap-2" action="/teams" method="get">
            <input name="q" defaultValue={q} placeholder="Search team name or tag…" className="w-full rounded-lg border border-rjnx-line-2 bg-rjnx-black/70 px-3.5 py-2.5 text-sm text-white placeholder:text-rjnx-muted/60 focus:border-rjnx-red focus:outline-none" />
            <button type="submit" className="rounded-lg border border-rjnx-line-2 px-4 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.12em] text-white hover:border-rjnx-red">Search</button>
          </form>
          <div className="flex flex-wrap gap-1.5">
            <Link href="/teams"><Badge tone={!gameSlug ? "border-rjnx-red/50 bg-rjnx-red/15 text-rjnx-red" : undefined}>All games</Badge></Link>
            {gamesList.map((g) => (
              <Link key={g.id} href={`/teams?game=${g.slug}`}><Badge tone={gameSlug === g.slug ? "border-rjnx-red/50 bg-rjnx-red/15 text-rjnx-red" : undefined}>{g.shortName ?? g.name}</Badge></Link>
            ))}
          </div>
          {chrome.me ? <LinkButton href="/dashboard/teams" variant="outline" size="sm">Manage my team</LinkButton> : <LinkButton href="/register" size="sm">Create a team</LinkButton>}
        </Card>

        {rows.length === 0 ? (
          <EmptyState icon={<IconUsers size={28} />} title="No teams found" description="Adjust the search, or create the first roster for your squad." action={<LinkButton href={chrome.me ? "/dashboard/teams" : "/register"}>Create team</LinkButton>} />
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {rows.map(({ team, game, captain }) => (
              <Link key={team.id} href={`/teams/${team.id}`}>
                <Card className="group flex h-full flex-col p-5 transition-colors hover:border-rjnx-red/50">
                  <div className="flex items-start gap-3">
                    <Avatar name={team.name} src={team.logoUrl} size={48} />
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate font-display text-base font-bold uppercase tracking-wide text-white transition-colors group-hover:text-rjnx-red">{team.name}</h2>
                      <p className="mt-0.5 text-xs text-rjnx-muted">{team.tag ? `[${team.tag}] · ` : ""}{game?.name ?? "Multi-game"} · Captain {captain ?? "—"}</p>
                    </div>
                    <span className="font-display text-lg font-bold text-rjnx-mint">{team.rating}</span>
                  </div>
                  <p className="mt-3 line-clamp-2 text-sm text-rjnx-muted">{team.description ?? "No description yet."}</p>
                  <dl className="mt-4 grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-md border border-rjnx-line bg-rjnx-black/40 p-2"><dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Players</dt><dd className="font-display text-sm font-bold text-white">{countMap.get(team.id) ?? 0}</dd></div>
                    <div className="rounded-md border border-rjnx-line bg-rjnx-black/40 p-2"><dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">W-L</dt><dd className="font-display text-sm font-bold text-white">{team.wins}-{team.losses}</dd></div>
                    <div className="rounded-md border border-rjnx-line bg-rjnx-black/40 p-2"><dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Win %</dt><dd className="font-display text-sm font-bold text-white">{winRate(team.wins, team.matchesPlayed)}</dd></div>
                    <div className="rounded-md border border-rjnx-line bg-rjnx-black/40 p-2"><dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Points</dt><dd className="font-display text-sm font-bold text-rjnx-gold">{formatNumber(team.points)}</dd></div>
                  </dl>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </main>
      <SiteFooter socials={chrome.socials} />
    </div>
  );
}
