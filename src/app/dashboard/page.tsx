import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { matchParticipants, matches, notifications, teamInvitations, teams, tournamentRegistrations, tournaments } from "@/db/schema";
import { Avatar, Badge, Card, Countdown, EmptyState, LinkButton, ProgressBar, Stat, StatusPill } from "@/components/ui";
import { IconBell, IconBolt, IconFlame, IconGamepad, IconTrophy, IconUsers } from "@/components/icons";
import { formatDateTime, formatNumber, relativeTime, winRate } from "@/lib/format";
import { getSessionUser } from "@/lib/rbac";
import { playerLeaderboard } from "@/lib/stats";
import { DashboardQuickActions } from "@/components/dashboard-quick-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Player dashboard", robots: { index: false } };

export default async function DashboardHome() {
  const user = await getSessionUser();
  if (!user || !user.profile) return null;
  const profile = user.profile;

  const [myMatches, registrations, upcomingEvents, myNotifications, invitations, team, board] = await Promise.all([
    db
      .select({ match: matches, tournament: tournaments })
      .from(matchParticipants)
      .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
      .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
      .where(and(eq(matchParticipants.userId, user.id), inArray(matches.status, ["scheduled", "live", "awaiting_results", "completed"])))
      .orderBy(matches.scheduledAt)
      .limit(12),
    db
      .select({ reg: tournamentRegistrations, tournament: tournaments })
      .from(tournamentRegistrations)
      .innerJoin(tournaments, eq(tournaments.id, tournamentRegistrations.tournamentId))
      .where(eq(tournamentRegistrations.userId, user.id))
      .orderBy(desc(tournamentRegistrations.createdAt))
      .limit(6),
    db
      .select({ t: tournaments })
      .from(tournaments)
      .where(and(inArray(tournaments.status, ["registration_open", "published", "live"]), sql`${tournaments.registrationClosesAt} > now()`))
      .orderBy(tournaments.startsAt)
      .limit(4),
    db.select().from(notifications).where(eq(notifications.userId, user.id)).orderBy(desc(notifications.createdAt)).limit(6),
    db
      .select({ inv: teamInvitations, team: teams })
      .from(teamInvitations)
      .innerJoin(teams, eq(teams.id, teamInvitations.teamId))
      .where(and(eq(teamInvitations.invitedUserId, user.id), eq(teamInvitations.status, "pending")))
      .limit(5),
    profile.teamId ? db.select().from(teams).where(eq(teams.id, profile.teamId)).limit(1).then((r) => r[0] ?? null) : Promise.resolve(null),
    playerLeaderboard({ limit: 10 }),
  ]);

  const live = myMatches.filter((m) => m.match.status === "live" || m.match.status === "awaiting_results");
  const upcoming = myMatches.filter((m) => m.match.status === "scheduled");
  const completed = myMatches.filter((m) => m.match.status === "completed");
  const myRank = board.findIndex((r) => r.userId === user.id);
  const rate = winRate(profile.wins, profile.matchesPlayed);

  return (
    <div className="space-y-6">
      <Card className="relative overflow-hidden p-6" glow>
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div>
            <p className="font-display text-[11px] font-bold uppercase tracking-[0.24em] text-rjnx-red">Welcome back, competitor</p>
            <h1 className="mt-2 font-display text-3xl font-bold uppercase tracking-tight text-white">{profile.displayName ?? profile.username}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-rjnx-muted">
              <span className="font-mono">{profile.playerId}</span>
              {profile.inGameName ? <span>IGN {profile.inGameName}</span> : null}
              {profile.gameUid ? <span className="font-mono">UID {profile.gameUid}</span> : null}
              {team ? <Link href={`/teams/${team.id}`} className="text-rjnx-red hover:underline">{team.name}</Link> : <span>No team</span>}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <StatusPill status={profile.rankTier} label={profile.rankTier} />
              {profile.globalRank ? <Badge tone="border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold">Global #{profile.globalRank}</Badge> : null}
              {profile.currentStreak > 0 ? <Badge tone="border-rjnx-red/40 bg-rjnx-red/10 text-rjnx-red"><IconFlame size={11} /> {profile.currentStreak} win streak</Badge> : null}
              <Badge>{user.emailVerifiedAt ? "Email verified" : "Email not verified"}</Badge>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Rating" value={profile.rating} tone="mint" icon={<IconBolt size={13} />} />
            <Stat label="Win rate" value={`${rate}%`} hint={`${profile.wins}W-${profile.losses}L`} />
            <Stat label="Matches" value={profile.matchesPlayed} icon={<IconGamepad size={13} />} />
            <Stat label="Points" value={formatNumber(profile.points)} tone="gold" />
          </div>
        </div>
        <div className="relative mt-6"><DashboardQuickActions hasTeam={Boolean(team)} /></div>
      </Card>

      {live.length > 0 ? (
        <Card className="border-rjnx-red/40 p-5">
          <div className="mb-4 flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rjnx-red opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rjnx-red" /></span>
            <h2 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white">Live now</h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {live.map(({ match, tournament }) => (
              <Link key={match.id} href={`/matches/${match.id}`}>
                <Card className="p-4 transition-colors hover:border-rjnx-red">
                  <div className="flex items-center justify-between gap-3">
                    <StatusPill status={match.status} />
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">{match.matchCode}</span>
                  </div>
                  <p className="mt-2 font-display text-sm font-bold uppercase tracking-wide text-white">{match.name}</p>
                  <p className="mt-1 text-xs text-rjnx-muted">{tournament?.name ?? "Friendly"} · {match.mapName ?? "Map TBA"}</p>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="text-[11px] text-rjnx-muted">{match.roomReleasedAt ? "Room credentials released" : "Room credentials pending"}</span>
                    <Countdown target={match.scheduledAt} labels={false} />
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Card>
            <div className="flex items-center justify-between gap-3 border-b border-rjnx-line px-5 py-4">
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Upcoming matches</h2>
              <Link href="/dashboard/matches" className="font-display text-[11px] uppercase tracking-[0.14em] text-rjnx-red hover:text-white">All matches</Link>
            </div>
            {upcoming.length === 0 ? (
              <div className="p-5"><EmptyState icon={<IconGamepad size={24} />} title="No upcoming fixtures" description="Register for a tournament and your matches will appear here with countdowns and room access." action={<LinkButton href="/tournaments" size="sm">Browse tournaments</LinkButton>} /></div>
            ) : (
              <ul className="divide-y divide-rjnx-line/60">
                {upcoming.slice(0, 5).map(({ match, tournament }) => (
                  <li key={match.id}>
                    <Link href={`/matches/${match.id}`} className="flex flex-wrap items-center gap-4 px-5 py-3.5 transition-colors hover:bg-white/[0.03]">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-display text-sm font-semibold text-white">{match.name}</span>
                        <span className="block text-xs text-rjnx-muted">{tournament?.name ?? "Friendly"} · {formatDateTime(match.scheduledAt)}</span>
                      </span>
                      <Countdown target={match.scheduledAt} labels={false} />
                      <StatusPill status={match.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <div className="flex items-center justify-between gap-3 border-b border-rjnx-line px-5 py-4">
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">My tournaments</h2>
              <Link href="/dashboard/tournaments" className="font-display text-[11px] uppercase tracking-[0.14em] text-rjnx-red hover:text-white">Manage</Link>
            </div>
            {registrations.length === 0 ? (
              <div className="p-5"><EmptyState icon={<IconTrophy size={24} />} title="No registrations yet" description="Enter a free tournament to start building your record." action={<LinkButton href="/tournaments" size="sm">Find an event</LinkButton>} /></div>
            ) : (
              <ul className="divide-y divide-rjnx-line/60">
                {registrations.map(({ reg, tournament }) => (
                  <li key={reg.id}>
                    <Link href={`/tournaments/${tournament.slug}`} className="flex flex-wrap items-center gap-3 px-5 py-3.5 transition-colors hover:bg-white/[0.03]">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-display text-sm font-semibold text-white">{tournament.name}</span>
                        <span className="block text-xs text-rjnx-muted">Starts {formatDateTime(tournament.startsAt)} · registered {relativeTime(reg.createdAt)}</span>
                      </span>
                      <StatusPill status={reg.status} />
                      <StatusPill status={tournament.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {completed.length ? (
            <Card>
              <div className="border-b border-rjnx-line px-5 py-4"><h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Recent results</h2></div>
              <ul className="divide-y divide-rjnx-line/60">
                {completed.slice(0, 5).map(({ match }) => (
                  <li key={match.id}>
                    <Link href={`/matches/${match.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 transition-colors hover:bg-white/[0.03]">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-display text-sm font-semibold text-white">{match.name}</span>
                        <span className="block text-xs text-rjnx-muted">{relativeTime(match.completedAt)}</span>
                      </span>
                      <StatusPill status={match.resultStatus} label={`Result ${match.resultStatus}`} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>

        <aside className="space-y-5">
          {invitations.length ? (
            <Card className="border-rjnx-gold/30 p-5">
              <h3 className="flex items-center gap-2 font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-gold"><IconUsers size={13} /> Team invitations</h3>
              <ul className="mt-3 space-y-2">
                {invitations.map(({ inv, team: t }) => (
                  <li key={inv.id} className="rounded-lg border border-rjnx-line bg-rjnx-black/40 p-3">
                    <p className="font-display text-sm font-semibold text-white">{t.name}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-rjnx-muted">{inv.message ?? "You have been invited to join the roster."}</p>
                    <Link href="/dashboard/teams" className="mt-2 inline-block font-display text-[11px] uppercase tracking-[0.14em] text-rjnx-red hover:text-white">Respond</Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card className="p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red"><IconBell size={13} className="mr-1 inline" /> Notifications</h3>
              <Link href="/dashboard/notifications" className="text-[11px] uppercase tracking-[0.14em] text-rjnx-muted hover:text-white">All</Link>
            </div>
            <ul className="mt-3 space-y-2">
              {myNotifications.map((n) => (
                <li key={n.id} className={`rounded-lg border p-3 ${n.readAt ? "border-rjnx-line bg-rjnx-black/30" : "border-rjnx-red/30 bg-rjnx-red/5"}`}>
                  <p className="font-display text-xs font-semibold text-white">{n.title}</p>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-rjnx-muted">{n.body}</p>
                  <p className="mt-1.5 text-[10px] uppercase tracking-[0.14em] text-rjnx-muted/70">{relativeTime(n.createdAt)}</p>
                </li>
              ))}
              {myNotifications.length === 0 ? <li className="text-xs text-rjnx-muted">Nothing yet — notifications appear for registrations, rooms and results.</li> : null}
            </ul>
          </Card>

          <Card className="p-5">
            <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Global leaderboard</h3>
            <ul className="mt-3 space-y-1.5">
              {board.slice(0, 5).map((row, i) => (
                <li key={row.userId}>
                  <Link href={`/players/${row.playerId}`} className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-white/5 ${row.userId === user.id ? "bg-rjnx-red/10" : ""}`}>
                    <span className="w-4 font-display text-xs font-bold text-rjnx-muted">{i + 1}</span>
                    <Avatar name={row.username} src={row.avatarUrl} size={24} />
                    <span className="min-w-0 flex-1 truncate font-display text-xs font-semibold text-white">{row.username}</span>
                    <span className="font-display text-xs font-bold text-rjnx-mint">{row.rating}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-4 border-t border-rjnx-line pt-3">
              <p className="text-[11px] text-rjnx-muted">Your position</p>
              <p className="mt-1 font-display text-lg font-bold text-white">{profile.globalRank ? `#${profile.globalRank}` : myRank >= 0 ? `#${myRank + 1}` : "Unranked"}</p>
              <div className="mt-2"><ProgressBar value={Math.max(0, 100 - (profile.globalRank ?? board.length + 1) * 4)} max={100} tone="mint" /></div>
              <p className="mt-2 text-[11px] text-rjnx-muted">Top 10 shown of {board.length} ranked players.</p>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Open events</h3>
            <ul className="mt-3 space-y-2">
              {upcomingEvents.map(({ t }) => (
                <li key={t.id}>
                  <Link href={`/tournaments/${t.slug}`} className="block rounded-lg border border-rjnx-line bg-rjnx-black/40 p-3 transition-colors hover:border-rjnx-red/50">
                    <p className="truncate font-display text-xs font-semibold text-white">{t.name}</p>
                    <p className="mt-1 text-[11px] text-rjnx-muted">Closes {relativeTime(t.registrationClosesAt)} · {t.maxParticipants} slots</p>
                  </Link>
                </li>
              ))}
              {upcomingEvents.length === 0 ? <li className="text-xs text-rjnx-muted">No open registrations right now.</li> : null}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}
