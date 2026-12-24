import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { disputes, games, matchEvents, matchParticipants, matchResults, matches, profiles, resultEvidence, teams, tournaments } from "@/db/schema";
import { SiteFooter, SiteNav } from "@/components/site-shell";
import { CheckInButton, MatchParticipantsTable, RoomCredentials, SubmitResultPanel } from "@/components/match-actions";
import { Badge, Card, StatusPill } from "@/components/ui";
import { IconAlert, IconCalendar, IconGamepad, IconShield } from "@/components/icons";
import { formatDateTime, MODE_LABELS, relativeTime } from "@/lib/format";
import { getChrome } from "@/lib/server-data";
import { can, isMatchParticipant, PERMISSIONS } from "@/lib/rbac";
import { getSessionUser } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const [match] = await db.select({ name: matches.name, matchCode: matches.matchCode }).from(matches).where(eq(matches.id, id)).limit(1);
  return { title: match ? `${match.matchCode} — ${match.name}` : "Match not found" };
}

export default async function MatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [row] = await db
    .select({ match: matches, tournament: tournaments, game: games })
    .from(matches)
    .leftJoin(tournaments, eq(tournaments.id, matches.tournamentId))
    .leftJoin(games, eq(games.id, matches.gameId))
    .where(eq(matches.id, id))
    .limit(1);
  if (!row) notFound();
  const { match, tournament, game } = row;

  const chrome = await getChrome();
  const sessionUser = await getSessionUser();

  const participants = await db
    .select({
      id: matchParticipants.id,
      slot: matchParticipants.slot,
      seed: matchParticipants.seed,
      userId: matchParticipants.userId,
      teamId: matchParticipants.teamId,
      ign: matchParticipants.ign,
      score: matchParticipants.score,
      kills: matchParticipants.kills,
      placement: matchParticipants.placement,
      status: matchParticipants.status,
      checkInAt: matchParticipants.checkInAt,
      username: profiles.username,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      playerId: profiles.playerId,
      teamName: teams.name,
    })
    .from(matchParticipants)
    .leftJoin(profiles, eq(profiles.userId, matchParticipants.userId))
    .leftJoin(teams, eq(teams.id, matchParticipants.teamId))
    .where(eq(matchParticipants.matchId, match.id))
    .orderBy(asc(matchParticipants.slot));

  const isParticipant = sessionUser ? await isMatchParticipant(match.id, sessionUser) : false;
  const isStaff = can(sessionUser, PERMISSIONS.MATCH_UPDATE) || can(sessionUser, PERMISSIONS.RESULT_REVIEW);

  const results = await db.select().from(matchResults).where(eq(matchResults.matchId, match.id)).orderBy(desc(matchResults.createdAt));
  const published = results.find((r) => r.status === "published") ?? null;
  const current = results.find((r) => r.isCurrent) ?? published;
  const resultVisible = Boolean(published) || isParticipant || isStaff;

  const evidence = resultVisible && current
    ? await db
        .select({ id: resultEvidence.id, fileName: resultEvidence.fileName, mimeType: resultEvidence.mimeType, sizeBytes: resultEvidence.sizeBytes, createdAt: resultEvidence.createdAt })
        .from(resultEvidence)
        .where(eq(resultEvidence.resultId, current.id))
        .orderBy(desc(resultEvidence.createdAt))
    : [];

  const matchDisputes = isParticipant || isStaff
    ? await db.select({ id: disputes.id, reason: disputes.reason, status: disputes.status, createdAt: disputes.createdAt, resolution: disputes.resolution }).from(disputes).where(eq(disputes.matchId, match.id)).orderBy(desc(disputes.createdAt)).limit(5)
    : [];

  const winnerProfile = published?.winnerUserId
    ? (await db.select({ username: profiles.username, playerId: profiles.playerId }).from(profiles).where(eq(profiles.userId, published.winnerUserId)).limit(1))[0]
    : null;
  const winnerTeam = published?.winnerTeamId
    ? (await db.select({ name: teams.name }).from(teams).where(eq(teams.id, published.winnerTeamId)).limit(1))[0]
    : null;

  const timeline = await db
    .select({ id: matchEvents.id, type: matchEvents.type, title: matchEvents.title, description: matchEvents.description, createdAt: matchEvents.createdAt, sequence: matchEvents.sequence, actor: profiles.username })
    .from(matchEvents)
    .leftJoin(profiles, eq(profiles.userId, matchEvents.actorId))
    .where(eq(matchEvents.matchId, match.id))
    .orderBy(asc(matchEvents.sequence), asc(matchEvents.createdAt));

  const myCheckIn = sessionUser ? participants.find((p) => p.userId === sessionUser.id)?.checkInAt ?? null : null;

  return (
    <div className="min-h-screen">
      <SiteNav me={chrome.me} unread={chrome.unread} />
      <main id="main" className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <nav className="mb-5 flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-rjnx-muted">
          <Link href="/matches" className="hover:text-white">Match center</Link><span>/</span>
          <span className="text-white">{match.matchCode}</span>
        </nav>

        <Card className="mb-6 overflow-hidden" glow>
          <div className="relative border-b border-rjnx-line bg-gradient-to-br from-rjnx-red/15 via-rjnx-black to-rjnx-void p-6">
            <div className="grid-bg absolute inset-0 opacity-40" />
            <div className="relative flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill status={match.status} />
                  <Badge>{match.stage.replace("_", " ")} · round {match.round}</Badge>
                  {game ? <Badge>{game.shortName ?? game.name}</Badge> : null}
                  {match.mapName ? <Badge>{match.mapName}</Badge> : null}
                </div>
                <h1 className="mt-3 font-display text-2xl font-bold uppercase leading-tight tracking-tight text-white sm:text-3xl">{match.name}</h1>
                <p className="mt-2 flex flex-wrap items-center gap-4 text-sm text-rjnx-muted">
                  <span className="flex items-center gap-1.5"><IconCalendar size={13} className="text-rjnx-red" />{formatDateTime(match.scheduledAt)} ({relativeTime(match.scheduledAt)})</span>
                  <span className="flex items-center gap-1.5"><IconGamepad size={13} className="text-rjnx-red" />{MODE_LABELS[match.mode] ?? match.mode}</span>
                  {tournament ? <Link href={`/tournaments/${tournament.slug}`} className="text-rjnx-red hover:underline">{tournament.name}</Link> : null}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <CheckInButton matchId={match.id} isParticipant={isParticipant} checkedIn={Boolean(myCheckIn)} />
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-rjnx-muted">{match.matchCode}</span>
              </div>
            </div>
          </div>

          <div className="grid gap-5 p-6 lg:grid-cols-[1.4fr_1fr]">
            <RoomCredentials matchId={match.id} canAccess={isParticipant || isStaff} released={Boolean(match.roomReleasedAt)} />
            <Card className="p-5">
              <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Result status</h3>
              <p className="mt-3 text-sm text-white">
                {published ? (
                  <span className="flex items-center gap-2"><IconShield size={15} className="text-rjnx-mint" /> Verified &amp; published {relativeTime(published.publishedAt)}</span>
                ) : current ? (
                  <span className="flex items-center gap-2"><IconAlert size={15} className="text-rjnx-gold" /> {current.status.toUpperCase()} — awaiting referee review</span>
                ) : (
                  <span className="text-rjnx-muted">No result submitted yet.</span>
                )}
              </p>
              {published && (winnerProfile || winnerTeam) ? (
                <p className="mt-3 rounded-lg border border-rjnx-gold/30 bg-rjnx-gold/10 px-3 py-2 font-display text-sm font-bold uppercase tracking-wide text-rjnx-gold">
                  Winner: {winnerTeam?.name ?? winnerProfile?.username}
                </p>
              ) : null}
              {published?.summary ? <p className="mt-3 text-xs leading-relaxed text-rjnx-muted">{published.summary}</p> : null}
              <div className="mt-4">
                <SubmitResultPanel
                  matchId={match.id}
                  canSubmit={(isParticipant || isStaff) && match.status !== "completed"}
                  existingStatus={current?.status ?? null}
                  participants={participants.map((p) => ({ id: p.id, slot: p.slot, userId: p.userId, teamId: p.teamId, username: p.username, ign: p.ign, teamName: p.teamName, score: p.score, kills: p.kills, placement: p.placement, checkInAt: p.checkInAt }))}
                />
              </div>
            </Card>
          </div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <div className="space-y-6">
            <MatchParticipantsTable
              participants={participants.map((p) => ({ id: p.id, slot: p.slot, userId: p.userId, teamId: p.teamId, username: p.username, ign: p.ign, teamName: p.teamName, score: p.score, kills: p.kills, placement: p.placement, checkInAt: p.checkInAt }))}
            />

            {resultVisible && current ? (
              <Card className="p-5">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Submitted scoreline</h3>
                <p className="mt-1 text-xs text-rjnx-muted">
                  {current.status === "published" ? "Official — counted in the leaderboard" : `Status: ${current.status}`} · submitted by a {current.submittedAs}
                </p>
                <ul className="mt-4 space-y-2">
                  {(current.scores ?? []).map((s) => {
                    const p = participants.find((x) => x.slot === s.slot);
                    return (
                      <li key={s.slot} className="flex items-center justify-between gap-3 rounded-lg border border-rjnx-line bg-rjnx-black/40 px-3 py-2 text-sm">
                        <span className="font-display text-xs text-rjnx-muted">#{s.placement ?? s.slot}</span>
                        <span className="flex-1 truncate text-white">{p?.username ?? p?.teamName ?? p?.ign ?? `Slot ${s.slot}`}</span>
                        <span className="font-display font-bold text-rjnx-mint">{s.score} pts</span>
                        <span className="text-xs text-rjnx-muted">{s.kills ?? 0} kills</span>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            ) : null}

            {evidence.length ? (
              <Card className="p-5">
                <h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Evidence</h3>
                <p className="mt-1 text-xs text-rjnx-muted">Private storage — streamed only to authorised participants and referees.</p>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {evidence.map((file) => (
                    <li key={file.id}>
                      <a href={`/api/evidence/${file.id}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-rjnx-line bg-rjnx-black/50 transition-colors hover:border-rjnx-red/50">
                        <img src={`/api/evidence/${file.id}`} alt={file.fileName} className="h-32 w-full object-cover" />
                        <span className="flex items-center justify-between gap-2 px-3 py-2 text-[11px] text-rjnx-muted">
                          <span className="truncate">{file.fileName}</span>
                          <span>{Math.round(file.sizeBytes / 1024)} KB</span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </div>

          <aside className="space-y-5">
            <Card className="p-5">
              <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Match info</h3>
              <dl className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between gap-3"><dt className="text-rjnx-muted">Max participants</dt><dd className="text-white">{match.maxParticipants}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-rjnx-muted">Assigned</dt><dd className="text-white">{participants.length}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-rjnx-muted">Room released</dt><dd className="text-white">{match.roomReleasedAt ? formatDateTime(match.roomReleasedAt) : "Not yet"}</dd></div>
                {match.startedAt ? <div className="flex justify-between gap-3"><dt className="text-rjnx-muted">Started</dt><dd className="text-white">{formatDateTime(match.startedAt)}</dd></div> : null}
                {match.completedAt ? <div className="flex justify-between gap-3"><dt className="text-rjnx-muted">Completed</dt><dd className="text-white">{formatDateTime(match.completedAt)}</dd></div> : null}
              </dl>
              {match.notes ? <p className="mt-3 rounded-md border border-rjnx-line bg-rjnx-black/40 p-3 text-xs text-rjnx-muted">{match.notes}</p> : null}
            </Card>

            <Card className="p-5">
              <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Match timeline</h3>
              {timeline.length === 0 ? (
                <p className="mt-3 text-xs text-rjnx-muted">No events recorded yet.</p>
              ) : (
                <ol className="mt-4 space-y-3 border-l border-rjnx-line pl-4">
                  {timeline.map((event) => (
                    <li key={event.id} className="relative">
                      <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border border-rjnx-purple/60 bg-rjnx-void" />
                      <p className="font-display text-xs font-bold uppercase tracking-[0.12em] text-white">{event.title}</p>
                      {event.description ? <p className="mt-1 text-[11px] leading-relaxed text-rjnx-muted">{event.description}</p> : null}
                      <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-rjnx-muted/70">
                        {formatDateTime(event.createdAt)}{event.actor ? ` · ${event.actor}` : ""}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            {matchDisputes.length ? (
              <Card className="p-5">
                <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Disputes</h3>
                <ul className="mt-3 space-y-2">
                  {matchDisputes.map((d) => (
                    <li key={d.id} className="rounded-lg border border-rjnx-line bg-rjnx-black/40 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-semibold uppercase tracking-wide text-white">{d.reason.replace("_", " ")}</span>
                        <StatusPill status={d.status} />
                      </div>
                      <p className="mt-1 text-[11px] text-rjnx-muted">{relativeTime(d.createdAt)}</p>
                      {d.resolution ? <p className="mt-2 text-xs text-rjnx-white/80">{d.resolution}</p> : null}
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}

            <Card className="p-5">
              <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Fair play reminder</h3>
              <p className="mt-3 text-xs leading-relaxed text-rjnx-muted">
                Submit only what your scoreboard shows. Falsified results, credential leaks and no-shows carry suspensions and prize forfeiture. Referee decisions are final.
              </p>
              <Link href="/info/rules" className="mt-3 inline-block font-display text-xs uppercase tracking-[0.14em] text-rjnx-red hover:text-white">Read the rules</Link>
            </Card>
          </aside>
        </div>
      </main>
      <SiteFooter socials={chrome.socials} />
    </div>
  );
}
