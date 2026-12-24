import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { games, matchParticipants, matchResults, matches, profiles, teamMembers, teams, tournaments } from "@/db/schema";
import { SiteFooter, SiteNav } from "@/components/site-shell";
import { TeamActions } from "@/components/team-actions";
import { Avatar, Badge, Card, EmptyState, Stat, StatusPill } from "@/components/ui";
import { IconTrophy, IconUsers } from "@/components/icons";
import { formatDate, formatDateTime, formatNumber, relativeTime, winRate } from "@/lib/format";
import { can, getSessionUser, PERMISSIONS } from "@/lib/rbac";
import { getChrome } from "@/lib/server-data";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const [team] = await db.select({ name: teams.name, description: teams.description }).from(teams).where(sql`${teams.id}::text = ${id} OR ${teams.teamCode} = ${id}`).limit(1);
  return team ? { title: team.name, description: team.description ?? `${team.name} on RJNX GAMING ESPORTS` } : { title: "Team not found" };
}

export default async function TeamDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [row] = await db
    .select({ team: teams, game: games, captainName: profiles.username })
    .from(teams)
    .leftJoin(games, eq(games.id, teams.gameId))
    .leftJoin(profiles, eq(profiles.userId, teams.captainId))
    .where(sql`${teams.id}::text = ${id} OR ${teams.teamCode} = ${id}`)
    .limit(1);
  if (!row) notFound();
  const { team, game, captainName } = row;

  const chrome = await getChrome();
  const sessionUser = await getSessionUser();

  const members = await db
    .select({ id: teamMembers.id, userId: teamMembers.userId, role: teamMembers.role, joinedAt: teamMembers.joinedAt, username: profiles.username, displayName: profiles.displayName, avatarUrl: profiles.avatarUrl, playerId: profiles.playerId, inGameName: profiles.inGameName, country: profiles.country, rating: profiles.rating, wins: profiles.wins, matchesPlayed: profiles.matchesPlayed })
    .from(teamMembers)
    .innerJoin(profiles, eq(profiles.userId, teamMembers.userId))
    .where(and(eq(teamMembers.teamId, team.id), eq(teamMembers.status, "active")))
    .orderBy(sql`CASE WHEN ${teamMembers.role} = 'captain' THEN 0 ELSE 1 END`, desc(profiles.rating));

  const history = await db
    .select({ id: matches.id, matchCode: matches.matchCode, name: matches.name, scheduledAt: matches.scheduledAt, status: matches.status, score: matchParticipants.score, placement: matchParticipants.placement, won: sql<boolean>`(${matchResults.winnerTeamId} = ${team.id})`, tournamentName: tournaments.name })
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
    .where(and(eq(matchParticipants.teamId, team.id), sql`${matches.status} IN ('scheduled','live','awaiting_results')`))
    .orderBy(matches.scheduledAt)
    .limit(5);

  const isMember = members.some((m) => m.userId === sessionUser?.id);
  const isCaptain = team.captainId === sessionUser?.id;
  const staff = can(sessionUser, PERMISSIONS.TEAM_MANAGE_ANY);

  return (
    <div className="min-h-screen">
      <SiteNav me={chrome.me} unread={chrome.unread} />
      <main id="main">
        <section className="relative overflow-hidden border-b border-rjnx-line">
          <div className="absolute inset-0 bg-gradient-to-br from-rjnx-red/18 via-rjnx-black to-rjnx-void" />
          <div className="grid-bg absolute inset-0 opacity-40" />
          <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6">
            <nav className="mb-4 flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-rjnx-muted">
              <Link href="/teams" className="hover:text-white">Teams</Link><span>/</span><span className="text-white">{team.tag ?? team.name}</span>
            </nav>
            <div className="flex flex-wrap items-center gap-5">
              <Avatar name={team.name} src={team.logoUrl} size={72} />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-3xl font-bold uppercase tracking-tight text-white">{team.name}</h1>
                  <StatusPill status={team.status} />
                  {game ? <Badge>{game.name}</Badge> : null}
                </div>
                <p className="mt-2 text-sm text-rjnx-muted">
                  {team.teamCode} · Captain {captainName ?? "—"} · {team.country ?? "—"} · Founded {formatDate(team.createdAt)}
                </p>
              </div>
            </div>
            <p className="mt-5 max-w-3xl text-sm leading-relaxed text-rjnx-white/75">{team.description ?? "This team has not published a description yet."}</p>
          </div>
        </section>

        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[1.6fr_1fr]">
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Rating" value={team.rating} tone="mint" icon={<IconTrophy size={14} />} />
              <Stat label="Record" value={`${team.wins}-${team.losses}`} hint={`${winRate(team.wins, team.matchesPlayed)}% win rate`} />
              <Stat label="Matches" value={team.matchesPlayed} icon={<IconUsers size={14} />} />
              <Stat label="Points" value={formatNumber(team.points)} tone="gold" />
            </div>

            <Card>
              <div className="border-b border-rjnx-line px-5 py-4">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Roster ({members.length})</h2>
              </div>
              {members.length === 0 ? (
                <div className="p-5"><EmptyState title="Empty roster" description="This team has no active members." /></div>
              ) : (
                <ul className="divide-y divide-rjnx-line/60">
                  {members.map((m) => (
                    <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                      <Avatar name={m.username} src={m.avatarUrl} size={34} />
                      <div className="min-w-0 flex-1">
                        <Link href={`/players/${m.playerId}`} className="block truncate font-display text-sm font-semibold text-white hover:text-rjnx-red">{m.username}</Link>
                        <span className="block font-mono text-[10px] text-rjnx-muted">{m.playerId}{m.inGameName ? ` · IGN ${m.inGameName}` : ""}{m.country ? ` · ${m.country}` : ""}</span>
                      </div>
                      <Badge tone={m.role === "captain" ? "border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold" : undefined}>{m.role}</Badge>
                      <span className="text-xs text-rjnx-muted">{m.rating} rating · {winRate(m.wins, m.matchesPlayed)}%</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card>
              <div className="border-b border-rjnx-line px-5 py-4">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Match history</h2>
                <p className="mt-1 text-xs text-rjnx-muted">Only verified and published results appear here.</p>
              </div>
              {history.length === 0 ? (
                <div className="p-5"><EmptyState title="No matches played yet" description="Register for a team tournament to open this team's record." /></div>
              ) : (
                <ul className="divide-y divide-rjnx-line/60">
                  {history.map((m) => (
                    <li key={m.id}>
                      <Link href={`/matches/${m.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 transition-colors hover:bg-white/[0.03]">
                        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-md font-display text-xs font-bold ${m.won ? "bg-rjnx-mint/15 text-rjnx-mint" : "bg-white/5 text-rjnx-muted"}`}>{m.won ? "W" : "L"}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-display text-sm font-semibold text-white">{m.name}</span>
                          <span className="block text-xs text-rjnx-muted">{m.tournamentName ?? "Friendly"} · {formatDate(m.scheduledAt)}</span>
                        </span>
                        <span className="text-xs text-rjnx-muted">{m.score} pts</span>
                        <StatusPill status={m.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <aside className="space-y-5">
            <TeamActions teamId={team.id} canManage={staff || isCaptain} isMember={isMember} isCaptain={isCaptain} members={members.map((m) => ({ id: m.id, userId: m.userId, username: m.username, role: m.role, joinedAt: m.joinedAt }))} maxed={members.length >= 10} />

            {upcoming.length ? (
              <Card className="p-5">
                <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Upcoming fixtures</h3>
                <ul className="mt-3 space-y-2">
                  {upcoming.map((m) => (
                    <li key={m.id}>
                      <Link href={`/matches/${m.id}`} className="block rounded-lg border border-rjnx-line bg-rjnx-black/40 p-3 transition-colors hover:border-rjnx-red/50">
                        <span className="block truncate font-display text-xs font-semibold text-white">{m.name}</span>
                        <span className="mt-1 block text-[11px] text-rjnx-muted">{formatDateTime(m.scheduledAt)} · {relativeTime(m.scheduledAt)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </aside>
        </div>
      </main>
      <SiteFooter socials={chrome.socials} />
    </div>
  );
}
