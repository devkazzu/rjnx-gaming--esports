import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { games, matches, profiles, tournaments } from "@/db/schema";
import { SiteFooter, SiteNav } from "@/components/site-shell";
import { Card, EmptyState, SectionHeading, StatusPill } from "@/components/ui";
import { IconCalendar, IconLock } from "@/components/icons";
import { formatDateTime, MODE_LABELS, relativeTime } from "@/lib/format";
import { getChrome } from "@/lib/server-data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Match Center",
  description: "Upcoming, live and completed RJNX GAMING ESPORTS fixtures with private room access for approved participants.",
};

export default async function MatchesPage() {
  const chrome = await getChrome();
  let teamId: string | null = null;
  if (chrome.me) {
    const [p] = await db.select({ teamId: profiles.teamId }).from(profiles).where(eq(profiles.userId, chrome.me.id)).limit(1);
    teamId = p?.teamId ?? null;
  }

  const upcoming = await db
    .select({ match: matches, tournament: tournaments, game: games })
    .from(matches)
    .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
    .leftJoin(games, eq(games.id, matches.gameId))
    .where(inArray(matches.status, ["scheduled", "live", "awaiting_results"]))
    .orderBy(asc(matches.scheduledAt))
    .limit(20);

  const completed = await db
    .select({ match: matches, tournament: tournaments, game: games })
    .from(matches)
    .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
    .leftJoin(games, eq(games.id, matches.gameId))
    .where(eq(matches.status, "completed"))
    .orderBy(desc(matches.completedAt))
    .limit(10);

  const mine = chrome.me
    ? await db
        .select({ match: matches, tournament: tournaments })
        .from(matches)
        .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
        .where(
          and(
            inArray(matches.status, ["scheduled", "live", "awaiting_results", "completed"]),
            sql`EXISTS (SELECT 1 FROM match_participants mp WHERE mp.match_id = ${matches.id} AND (mp.user_id = ${chrome.me.id}${teamId ? sql` OR mp.team_id = ${teamId}` : sql``}))`,
          ),
        )
        .orderBy(desc(matches.scheduledAt))
        .limit(20)
    : [];

  return (
    <div className="min-h-screen">
      <SiteNav me={chrome.me} unread={chrome.unread} />
      <main id="main" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <SectionHeading
          eyebrow="Match center"
          title="Fixtures & results"
          subtitle="Room credentials are private — they appear on the match page only for approved participants, after staff release them."
        />

        {chrome.me && mine.length > 0 ? (
          <section className="mb-12">
            <h2 className="mb-4 font-display text-sm font-bold uppercase tracking-[0.2em] text-rjnx-red">My matches</h2>
            <div className="grid gap-3">
              {mine.map(({ match, tournament }) => (
                <Link key={match.id} href={`/matches/${match.id}`}>
                  <Card className="flex flex-wrap items-center gap-4 border-rjnx-red/25 p-4 transition-colors hover:border-rjnx-red/60">
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">{match.matchCode}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-sm font-semibold text-white">{match.name}</span>
                      <span className="block text-xs text-rjnx-muted">{tournament?.name ?? "Friendly"} · {formatDateTime(match.scheduledAt)} · {relativeTime(match.scheduledAt)}</span>
                    </span>
                    {match.roomReleasedAt ? <StatusPill status="live" label="Room live" /> : <span className="flex items-center gap-1 text-[11px] text-rjnx-muted"><IconLock size={12} /> Sealed</span>}
                    <StatusPill status={match.status} />
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <section className="mb-12">
          <h2 className="mb-4 font-display text-sm font-bold uppercase tracking-[0.2em] text-white">Upcoming &amp; live</h2>
          <div className="grid gap-3">
            {upcoming.map(({ match, tournament, game }) => (
              <Link key={match.id} href={`/matches/${match.id}`}>
                <Card className="flex flex-wrap items-center gap-4 p-4 transition-colors hover:border-rjnx-red/50">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-rjnx-line bg-rjnx-black/60 text-rjnx-red">
                    <IconCalendar size={16} />
                  </span>
                  <span className="min-w-[180px] flex-1">
                    <span className="block truncate font-display text-sm font-semibold text-white">{match.name}</span>
                    <span className="block text-xs text-rjnx-muted">
                      {tournament?.name ?? "Friendly"} · {game?.name ?? "TBA"} · {match.mapName ?? "Map TBA"} · {MODE_LABELS[match.mode] ?? match.mode}
                    </span>
                  </span>
                  <span className="text-xs text-rjnx-muted">{formatDateTime(match.scheduledAt)}</span>
                  <StatusPill status={match.status} />
                  {match.roomReleasedAt ? <StatusPill status="live" label="Room released" /> : null}
                </Card>
              </Link>
            ))}
            {upcoming.length === 0 ? <EmptyState title="No fixtures scheduled" description="Tournaments publish their brackets closer to start time." /> : null}
          </div>
        </section>

        <section>
          <h2 className="mb-4 font-display text-sm font-bold uppercase tracking-[0.2em] text-white">Completed</h2>
          <div className="grid gap-3">
            {completed.map(({ match, tournament }) => (
              <Link key={match.id} href={`/matches/${match.id}`}>
                <Card className="flex flex-wrap items-center gap-4 p-4 transition-colors hover:border-rjnx-red/50">
                  <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">{match.matchCode}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-sm font-semibold text-white">{match.name}</span>
                    <span className="block text-xs text-rjnx-muted">{tournament?.name ?? "Friendly"} · finished {relativeTime(match.completedAt)}</span>
                  </span>
                  <StatusPill status="completed" />
                  <StatusPill status={match.resultStatus} label={`Result ${match.resultStatus}`} />
                </Card>
              </Link>
            ))}
            {completed.length === 0 ? <EmptyState title="No completed matches yet" description="Verified results will show up here." /> : null}
          </div>
        </section>
      </main>
      <SiteFooter socials={chrome.socials} />
    </div>
  );
}
