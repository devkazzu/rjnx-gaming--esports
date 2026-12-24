import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { achievements, games, matchParticipants, matchResults, matches, playerAchievements, profiles, teams, tournamentRegistrations, tournaments, users } from "@/db/schema";
import { SiteFooter, SiteNav } from "@/components/site-shell";
import { ReportPlayerButton } from "@/components/player-actions";
import { Avatar, Badge, Card, EmptyState, ProgressBar, Stat } from "@/components/ui";
import { ACHIEVEMENT_ICONS, IconBolt, IconFlame, IconGamepad, IconGlobe, IconTrophy } from "@/components/icons";
import { formatDate, formatNumber, relativeTime, winRate } from "@/lib/format";
import { can, getSessionUser, PERMISSIONS } from "@/lib/rbac";
import { getChrome } from "@/lib/server-data";

export const dynamic = "force-dynamic";

async function findPlayer(key: string) {
  const [row] = await db
    .select({ profile: profiles, user: users, team: teams, game: games })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId))
    .leftJoin(teams, eq(teams.id, profiles.teamId))
    .leftJoin(games, eq(games.id, profiles.favoriteGameId))
    .where(sql`${profiles.playerId} = ${key} OR ${profiles.userId}::text = ${key} OR lower(${profiles.username}) = lower(${key})`)
    .limit(1);
  return row ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const player = await findPlayer(id);
  if (!player) return { title: "Player not found" };
  return {
    title: `${player.profile.username} — player profile`,
    description: `${player.profile.displayName ?? player.profile.username} · ${player.profile.rankTier} · rating ${player.profile.rating} · ${player.profile.wins}W-${player.profile.losses}L on RJNX GAMING ESPORTS.`,
  };
}

export default async function PlayerProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const player = await findPlayer(id);
  if (!player) notFound();
  const { profile, user, team, game } = player;

  if (!profile.isPublic && !(await getSessionUser())?.id) notFound();

  const chrome = await getChrome();
  const sessionUser = await getSessionUser();
  const isSelf = sessionUser?.id === profile.userId;
  const staff = can(sessionUser, PERMISSIONS.PLAYER_VIEW_ALL);
  if (!profile.isPublic && !isSelf && !staff) notFound();

  const [earnedAchievements, allAchievements, history, tournamentHistory, teamMembersCount] = await Promise.all([
    db.select({ achievement: achievements, awardedAt: playerAchievements.awardedAt }).from(playerAchievements).innerJoin(achievements, eq(achievements.id, playerAchievements.achievementId)).where(eq(playerAchievements.userId, profile.userId)),
    db.select().from(achievements).where(eq(achievements.isActive, true)).orderBy(achievements.sortOrder),
    db
      .select({ id: matches.id, name: matches.name, matchCode: matches.matchCode, scheduledAt: matches.scheduledAt, status: matches.status, score: matchParticipants.score, kills: matchParticipants.kills, placement: matchParticipants.placement, won: sql<boolean>`(${matchResults.winnerUserId} = ${profile.userId})`, tournamentName: tournaments.name })
      .from(matchParticipants)
      .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
      .leftJoin(matchResults, and(eq(matchResults.matchId, matches.id), eq(matchResults.status, "published")))
      .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
      .where(eq(matchParticipants.userId, profile.userId))
      .orderBy(desc(matches.scheduledAt))
      .limit(25),
    db
      .select({ id: tournaments.id, name: tournaments.name, slug: tournaments.slug, status: tournaments.status, startsAt: tournaments.startsAt, registrationStatus: tournamentRegistrations.status })
      .from(tournamentRegistrations)
      .innerJoin(tournaments, eq(tournaments.id, tournamentRegistrations.tournamentId))
      .where(eq(tournamentRegistrations.userId, profile.userId))
      .orderBy(desc(tournaments.startsAt))
      .limit(15),
    team ? db.select({ n: sql<number>`COUNT(*)::int` }).from(playerAchievements).where(eq(playerAchievements.userId, profile.userId)) : Promise.resolve([{ n: 0 }]),
  ]);

  const earnedKeys = new Set(earnedAchievements.map((a) => a.achievement.key));
  const rate = winRate(profile.wins, profile.matchesPlayed);

  return (
    <div className="min-h-screen">
      <SiteNav me={chrome.me} unread={chrome.unread} />
      <main id="main">
        <section className="relative overflow-hidden border-b border-rjnx-line">
          <div className="absolute inset-0 bg-gradient-to-br from-rjnx-red/15 via-rjnx-black to-rjnx-void" />
          <div className="grid-bg absolute inset-0 opacity-40" />
          <div className="relative mx-auto max-w-6xl px-4 py-12 sm:px-6">
            <div className="flex flex-wrap items-start justify-between gap-5">
              <div className="flex items-center gap-4">
                <Avatar name={profile.username} src={profile.avatarUrl} size={80} />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-display text-3xl font-bold uppercase tracking-tight text-white">{profile.displayName ?? profile.username}</h1>
                    <Badge tone="border-rjnx-red/40 bg-rjnx-red/10 text-rjnx-red">{profile.rankTier}</Badge>
                    {profile.globalRank ? <Badge tone="border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold">Global #{profile.globalRank}</Badge> : null}
                  </div>
                  <p className="mt-1.5 font-mono text-xs text-rjnx-muted">@{profile.username} · {profile.playerId}</p>
                  <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-rjnx-muted">
                    {profile.inGameName ? <span className="flex items-center gap-1"><IconGamepad size={12} className="text-rjnx-red" />IGN {profile.inGameName}</span> : null}
                    {profile.gameUid ? <span className="font-mono">UID {profile.gameUid}</span> : null}
                    {game ? <span className="flex items-center gap-1"><IconTrophy size={12} className="text-rjnx-red" />{game.name}</span> : null}
                    {profile.country ? <span className="flex items-center gap-1"><IconGlobe size={12} className="text-rjnx-red" />{profile.country}{profile.region ? ` · ${profile.region}` : ""}</span> : null}
                    <span>Joined {formatDate(user.createdAt)}</span>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {isSelf ? <Link href="/dashboard/profile" className="rounded-lg bg-gradient-to-b from-rjnx-red to-rjnx-red-deep px-4 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.12em] text-white">Edit profile</Link> : null}
                {team ? <Link href={`/teams/${team.id}`} className="rounded-lg border border-rjnx-line-2 px-4 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.12em] text-white hover:border-rjnx-red">{team.name}</Link> : null}
                {!isSelf && sessionUser ? <ReportPlayerButton targetId={profile.userId} username={profile.username} signedIn /> : null}
              </div>
            </div>
            {profile.bio ? <p className="mt-6 max-w-3xl text-sm leading-relaxed text-rjnx-white/75">{profile.bio}</p> : null}
          </div>
        </section>

        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:px-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Rating" value={profile.rating} tone="mint" icon={<IconBolt size={14} />} />
            <Stat label="Matches" value={profile.matchesPlayed} />
            <Stat label="Wins" value={profile.wins} tone="gold" />
            <Stat label="Losses" value={profile.losses} />
            <Stat label="Win rate" value={`${rate}%`} hint={`${profile.wins}W-${profile.losses}L`} />
            <Stat label="Points" value={formatNumber(profile.points)} />
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
            <div className="space-y-6">
              <Card>
                <div className="border-b border-rjnx-line px-5 py-4">
                  <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Match history</h2>
                  <p className="mt-1 text-xs text-rjnx-muted">Published results only — {history.length} shown</p>
                </div>
                {history.length === 0 ? (
                  <div className="p-5"><EmptyState icon={<IconGamepad size={26} />} title="No matches yet" description="Register for a tournament to start building this record." action={<Link href="/tournaments" className="font-display text-xs uppercase tracking-[0.14em] text-rjnx-red hover:text-white">Browse tournaments</Link>} /></div>
                ) : (
                  <ul className="divide-y divide-rjnx-line/60">
                    {history.map((m) => (
                      <li key={m.id}>
                        <Link href={`/matches/${m.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 transition-colors hover:bg-white/[0.03]">
                          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-md font-display text-xs font-bold ${m.won ? "bg-rjnx-mint/15 text-rjnx-mint" : "bg-white/5 text-rjnx-muted"}`}>{m.won ? "W" : "L"}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-display text-sm font-semibold text-white">{m.name}</span>
                            <span className="block text-xs text-rjnx-muted">{m.tournamentName ?? "Friendly"} · {formatDate(m.scheduledAt)} · {relativeTime(m.scheduledAt)}</span>
                          </span>
                          <span className="text-right text-xs text-rjnx-muted">
                            <span className="block font-display text-sm font-bold text-white">{m.score} pts</span>
                            <span>{m.kills} kills · #{m.placement ?? "—"}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card>
                <div className="border-b border-rjnx-line px-5 py-4">
                  <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Tournament history</h2>
                </div>
                {tournamentHistory.length === 0 ? (
                  <div className="p-5"><EmptyState title="No tournament entries" /></div>
                ) : (
                  <ul className="divide-y divide-rjnx-line/60">
                    {tournamentHistory.map((t) => (
                      <li key={t.id}>
                        <Link href={`/tournaments/${t.slug}`} className="flex flex-wrap items-center gap-3 px-5 py-3 transition-colors hover:bg-white/[0.03]">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-display text-sm font-semibold text-white">{t.name}</span>
                            <span className="block text-xs text-rjnx-muted">{formatDate(t.startsAt)}</span>
                          </span>
                          <Badge>{t.registrationStatus}</Badge>
                          <Badge tone="border-rjnx-line-2 bg-white/5 text-rjnx-muted">{t.status.replace("_", " ")}</Badge>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <aside className="space-y-5">
              <Card className="p-5">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Achievements</h2>
                <p className="mt-1 text-xs text-rjnx-muted">{earnedAchievements.length}/{allAchievements.length} unlocked · {profile.achievementPoints} pts</p>
                <div className="mt-3"><ProgressBar value={earnedAchievements.length} max={allAchievements.length || 1} tone="gold" /></div>
                <ul className="mt-4 space-y-2">
                  {allAchievements.map((a) => {
                    const earned = earnedKeys.has(a.key);
                    const Icon = ACHIEVEMENT_ICONS[a.icon] ?? IconTrophy;
                    return (
                      <li key={a.id} className={`flex items-start gap-3 rounded-lg border p-3 ${earned ? "border-rjnx-gold/35 bg-rjnx-gold/8" : "border-rjnx-line bg-rjnx-black/40 opacity-70"}`}>
                        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-md ${earned ? "bg-rjnx-gold/20 text-rjnx-gold" : "bg-white/5 text-rjnx-muted"}`}>
                          <Icon size={16} />
                        </span>
                        <span className="min-w-0">
                          <span className="block font-display text-xs font-bold uppercase tracking-wide text-white">{a.name}</span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-rjnx-muted">{a.description}</span>
                          <span className="mt-1 block text-[10px] uppercase tracking-[0.14em] text-rjnx-muted">{a.tier} · +{a.points}{earned ? " · unlocked" : " · locked"}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </Card>

              <Card className="p-5">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Form</h2>
                <ul className="mt-3 space-y-2 text-xs">
                  <li className="flex justify-between gap-3"><span className="text-rjnx-muted">Current streak</span><span className="flex items-center gap-1 font-display font-bold text-white"><IconFlame size={12} className="text-rjnx-red" />{profile.currentStreak}</span></li>
                  <li className="flex justify-between gap-3"><span className="text-rjnx-muted">Best streak</span><span className="font-display font-bold text-white">{profile.bestStreak}</span></li>
                  <li className="flex justify-between gap-3"><span className="text-rjnx-muted">Total kills</span><span className="font-display font-bold text-white">{formatNumber(profile.kills)}</span></li>
                  <li className="flex justify-between gap-3"><span className="text-rjnx-muted">Tournaments</span><span className="font-display font-bold text-white">{profile.tournamentsPlayed} played · {profile.tournamentsWon} won</span></li>
                  {team ? <li className="flex justify-between gap-3"><span className="text-rjnx-muted">Team</span><Link href={`/teams/${team.id}`} className="font-display font-bold text-rjnx-red hover:text-white">{team.name}</Link></li> : null}
                  {team ? <li className="flex justify-between gap-3"><span className="text-rjnx-muted">Achievement records</span><span className="font-display font-bold text-white">{Number(teamMembersCount[0]?.n ?? 0)}</span></li> : null}
                </ul>
              </Card>
            </aside>
          </div>
        </div>
      </main>
      <SiteFooter socials={chrome.socials} />
    </div>
  );
}
