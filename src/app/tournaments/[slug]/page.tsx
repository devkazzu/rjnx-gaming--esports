import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { games, tournamentRegistrations, tournaments } from "@/db/schema";
import { SiteFooter, SiteNav } from "@/components/site-shell";
import { ParticipantList, TournamentActions, TournamentSchedule } from "@/components/tournament-actions";
import { Badge, Card, LinkButton, StatusPill } from "@/components/ui";
import { IconCalendar, IconGamepad, IconGlobe, IconLock, IconTrophy, IconUsers } from "@/components/icons";
import { formatDate, formatDateTime, formatPrize, MODE_LABELS } from "@/lib/format";
import { getChrome, getRegistrationCounts } from "@/lib/server-data";
import { tournamentStandings } from "@/lib/standings";
import { profiles as profilesTable, teams as teamsTable } from "@/db/schema";

export const dynamic = "force-dynamic";

async function findTournament(key: string) {
  const [row] = await db
    .select({ t: tournaments, game: games })
    .from(tournaments)
    .innerJoin(games, eq(games.id, tournaments.gameId))
    .where(sql`${tournaments.slug} = ${key} OR ${tournaments.tournamentCode} = ${key} OR ${tournaments.id}::text = ${key}`)
    .limit(1);
  return row ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const row = await findTournament(slug);
  if (!row) return { title: "Tournament not found" };
  return {
    title: row.t.name,
    description: row.t.summary ?? `${row.t.name} — ${row.game.name} ${MODE_LABELS[row.t.mode]} tournament on RJNX GAMING ESPORTS.`,
    openGraph: { title: row.t.name, description: row.t.summary ?? undefined },
  };
}

export default async function TournamentDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const row = await findTournament(slug);
  if (!row) notFound();
  const { t, game } = row;

  const chrome = await getChrome();
  const counts = await getRegistrationCounts([t.id]);
  const approved = counts.get(t.id)?.approved ?? 0;
  const now = new Date();
  const registrationOpen =
    t.status === "registration_open" ||
    (t.registrationOpensAt <= now && t.registrationClosesAt >= now && !["completed", "cancelled", "archived", "draft"].includes(t.status));

  const myRegistration = chrome.me
    ? ((
        await db
          .select()
          .from(tournamentRegistrations)
          .where(and(eq(tournamentRegistrations.tournamentId, t.id), eq(tournamentRegistrations.userId, chrome.me.id)))
          .limit(1)
      )[0] ?? null)
    : null;

  const prizes = t.prizeBreakdown ?? [];

  const showStandings = Boolean(t.standingsPublishedAt) || ["live", "completed"].includes(t.status);
  const standings = showStandings ? await tournamentStandings(t.id) : [];
  const winner = t.winnerUserId
    ? ((await db.select({ username: profilesTable.username, playerId: profilesTable.playerId }).from(profilesTable).where(eq(profilesTable.userId, t.winnerUserId)).limit(1))[0] ?? null)
    : t.winnerTeamId
      ? ((await db.select({ name: teamsTable.name }).from(teamsTable).where(eq(teamsTable.id, t.winnerTeamId)).limit(1))[0] ?? null)
      : null;

  return (
    <div className="min-h-screen">
      <SiteNav me={chrome.me} unread={chrome.unread} />
      <main id="main">
        <section className="relative overflow-hidden border-b border-rjnx-line">
          <div className="absolute inset-0 bg-gradient-to-br from-rjnx-red/25 via-rjnx-black to-rjnx-void" />
          <div className="grid-bg absolute inset-0 opacity-50" />
          {t.bannerUrl ? <img src={t.bannerUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" /> : null}
          <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6">
            <nav className="mb-5 flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-rjnx-muted">
              <Link href="/" className="hover:text-white">Home</Link><span>/</span>
              <Link href="/tournaments" className="hover:text-white">Tournaments</Link><span>/</span>
              <span className="text-white">{t.tournamentCode}</span>
            </nav>
            <div className="flex flex-wrap items-center gap-3">
              <StatusPill status={t.status} />
              <Badge>{game.name}</Badge>
              <Badge>{MODE_LABELS[t.mode]}{t.teamSize > 1 ? ` ×${t.teamSize}` : ""}</Badge>
              {t.mapName ? <Badge>{t.mapName}</Badge> : null}
              {t.isFeatured ? <Badge tone="border-rjnx-gold/50 bg-rjnx-gold/10 text-rjnx-gold">Featured</Badge> : null}
            </div>
            <h1 className="mt-4 max-w-4xl font-display text-[clamp(1.9rem,5vw,3.4rem)] font-bold uppercase leading-[1.02] tracking-tight text-white">{t.name}</h1>
            <p className="mt-4 max-w-2xl text-base text-rjnx-white/75">{t.summary}</p>
            <div className="mt-6 flex flex-wrap gap-5 text-sm text-rjnx-muted">
              <span className="flex items-center gap-2"><IconCalendar size={14} className="text-rjnx-red" /> Starts {formatDateTime(t.startsAt)}</span>
              <span className="flex items-center gap-2"><IconLock size={14} className="text-rjnx-red" /> Registration closes {formatDateTime(t.registrationClosesAt)}</span>
              <span className="flex items-center gap-2"><IconUsers size={14} className="text-rjnx-red" /> {approved}/{t.maxParticipants} entries</span>
              <span className="flex items-center gap-2"><IconTrophy size={14} className="text-rjnx-red" /> {formatPrize(t.prizePool)} prize pool</span>
            </div>
          </div>
        </section>

        {winner ? (
          <section className="border-b border-rjnx-purple/25 bg-gradient-to-r from-rjnx-purple/18 via-rjnx-card/40 to-rjnx-pink/12">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-6 sm:px-6">
              <span className="grid h-12 w-12 place-items-center rounded-xl border border-rjnx-gold/50 bg-rjnx-gold/12 text-rjnx-gold"><IconTrophy size={22} /></span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-[10px] font-bold uppercase tracking-[0.28em] text-rjnx-gold">Tournament champion</p>
                <p className="mt-1 font-display text-xl font-bold uppercase tracking-wide text-white">
                  {"username" in winner ? winner.username : winner.name}
                </p>
                <p className="mt-1 text-xs text-rjnx-muted">
                  {"playerId" in winner ? <Link href={`/players/${winner.playerId}`} className="text-rjnx-pink hover:underline">{winner.playerId}</Link> : "Team champion"}
                  {t.standingsPublishedAt ? ` · standings published ${formatDateTime(t.standingsPublishedAt)}` : ""}
                  {standings[0] ? ` · ${standings[0].totalPoints} points` : ""}
                </p>
              </div>
              <Link href="#standings"><Badge tone="border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold">Final standings</Badge></Link>
            </div>
          </section>
        ) : null}

        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1.6fr_1fr]">
          <div className="space-y-6">
            <Card className="p-6">
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white">About this event</h2>
              <div className="mt-4 space-y-4 whitespace-pre-line text-sm leading-relaxed text-rjnx-muted">
                {(t.description ?? t.summary ?? "").split("\n\n").map((para, i) => <p key={i}>{para}</p>)}
              </div>
              <dl className="mt-6 grid gap-3 border-t border-rjnx-line pt-5 sm:grid-cols-2">
                <div><dt className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Format</dt><dd className="mt-1 text-sm text-white">{t.format.replace(/_/g, " ")}</dd></div>
                <div><dt className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Region</dt><dd className="mt-1 text-sm text-white">{t.region ?? "Global"}</dd></div>
                <div><dt className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Entry fee</dt><dd className="mt-1 text-sm text-white">{t.entryFee === 0 ? "Free entry" : formatPrize(t.entryFee)}</dd></div>
                <div><dt className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Entry requirements</dt><dd className="mt-1 text-sm text-white">{t.entryRequirements ?? "None"}</dd></div>
                <div><dt className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Registration window</dt><dd className="mt-1 text-sm text-white">{formatDate(t.registrationOpensAt)} → {formatDate(t.registrationClosesAt)}</dd></div>
                <div><dt className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Tournament ID</dt><dd className="mt-1 font-mono text-sm text-rjnx-neon">{t.tournamentCode}</dd></div>
              </dl>
            </Card>

            {prizes.length ? (
              <Card className="p-6">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white">Prize distribution</h2>
                <ul className="mt-4 grid gap-2 sm:grid-cols-3">
                  {prizes.map((p) => (
                    <li key={p.place} className="rounded-lg border border-rjnx-line bg-rjnx-black/50 p-4 text-center">
                      <p className="font-display text-[10px] uppercase tracking-[0.2em] text-rjnx-muted">Place {p.place}</p>
                      <p className="mt-1 font-display text-xl font-bold text-rjnx-gold">{formatPrize(p.amount)}</p>
                      {p.note ? <p className="mt-1 text-[11px] text-rjnx-muted">{p.note}</p> : null}
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-[11px] text-rjnx-muted/80">
                  Payouts are handled off-platform by the operations team within 72 hours of result publication. RJNX does not operate gambling or wagering features.
                </p>
              </Card>
            ) : null}

            <Card className="p-6">
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white">Tournament rules</h2>
              <pre className="mt-4 whitespace-pre-wrap font-body text-sm leading-relaxed text-rjnx-muted">{t.rules ?? "Rules will be published before the first fixture."}</pre>
            </Card>

            {t.stagePlan?.length ? (
              <Card className="p-6">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white">Competition stages</h2>
                <ol className="mt-4 flex flex-wrap items-center gap-2">
                  {t.stagePlan.map((stage, index) => (
                    <li key={`${stage.stage}-${index}`} className="flex items-center gap-2">
                      <span className={`rounded-lg border px-3 py-2 font-display text-[11px] font-bold uppercase tracking-[0.12em] ${t.currentStage === stage.stage ? "border-rjnx-pink/50 bg-rjnx-pink/12 text-rjnx-pink" : "border-rjnx-line bg-rjnx-black/40 text-rjnx-muted"}`}>
                        {stage.label} · {stage.rounds} {stage.rounds > 1 ? "lobbies" : "lobby"}
                      </span>
                      {index < (t.stagePlan?.length ?? 0) - 1 ? <span className="text-rjnx-line-2">→</span> : null}
                    </li>
                  ))}
                </ol>
                <p className="mt-3 text-[11px] text-rjnx-muted">Scoring: placement points + {String((t.scoringConfig as { killPoint?: number } | null)?.killPoint ?? 1)} per kill, tie-breakers {((t.scoringConfig as { tieBreaker?: string[] } | null)?.tieBreaker ?? ["kills", "best_placement", "rating"]).join(" → ")}.</p>
              </Card>
            ) : null}

            {showStandings ? (
              <Card id="standings" className="overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-rjnx-line px-5 py-4">
                  <div>
                    <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Final standings</h2>
                    <p className="mt-1 text-xs text-rjnx-muted">
                      {t.standingsPublishedAt ? `Official — published ${formatDateTime(t.standingsPublishedAt)}` : "Live standings from published results"}
                    </p>
                  </div>
                  <Badge tone="border-rjnx-purple/40 bg-rjnx-purple/10 text-rjnx-purple">{standings.length} ranked</Badge>
                </div>
                {standings.length === 0 ? (
                  <p className="p-6 text-sm text-rjnx-muted">No published results yet — standings appear as soon as the first result is verified.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-sm">
                      <thead>
                        <tr className="border-b border-rjnx-line bg-white/[0.02] text-left">
                          {["#", "Competitor", "Matches", "Wins", "Kills", "Best", "Place pts", "Kill pts", "Bonus", "Total"].map((h) => (
                            <th key={h} className="px-4 py-3 font-display text-[10px] font-semibold uppercase tracking-[0.14em] text-rjnx-muted">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {standings.map((row) => (
                          <tr key={row.key} className={`border-b border-rjnx-line/60 ${row.position === 1 ? "bg-rjnx-gold/6" : ""}`}>
                            <td className="px-4 py-3 font-display text-sm font-bold text-white">{row.position}</td>
                            <td className="px-4 py-3">
                              {row.userId ? (
                                <Link href={`/players/${row.sub}`} className="font-display text-sm font-semibold text-white hover:text-rjnx-pink">{row.name}</Link>
                              ) : (
                                <span className="font-display text-sm font-semibold text-white">{row.name}</span>
                              )}
                              <span className="block font-mono text-[10px] text-rjnx-muted">{row.sub ?? ""}</span>
                            </td>
                            <td className="px-4 py-3 text-xs text-rjnx-muted">{row.matchesPlayed}</td>
                            <td className="px-4 py-3 text-xs text-white">{row.wins}</td>
                            <td className="px-4 py-3 text-xs text-rjnx-muted">{row.kills}</td>
                            <td className="px-4 py-3 text-xs text-rjnx-muted">{row.bestPlacement ? `#${row.bestPlacement}` : "—"}</td>
                            <td className="px-4 py-3 text-xs text-rjnx-muted">{row.placementPoints}</td>
                            <td className="px-4 py-3 text-xs text-rjnx-muted">{row.killPoints}</td>
                            <td className="px-4 py-3 text-xs text-rjnx-muted">{row.bonusPoints}</td>
                            <td className="px-4 py-3 font-display text-sm font-bold text-rjnx-success">{row.totalPoints}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            ) : null}

            <TournamentSchedule tournamentId={t.id} slug={t.slug} />
            <ParticipantList tournamentId={t.id} />
          </div>

          <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
            <TournamentActions
              tournamentId={t.id}
              slug={t.slug}
              isAuthenticated={Boolean(chrome.me)}
              registrationOpen={registrationOpen}
              slotsLeft={Math.max(0, t.maxParticipants - approved)}
              maxParticipants={t.maxParticipants}
              registered={approved}
              requiresApproval={t.requiresApproval}
              mode={MODE_LABELS[t.mode] ?? t.mode}
              teamSize={t.teamSize}
              initialRegistration={
                myRegistration
                  ? { id: myRegistration.id, status: myRegistration.status, ign: myRegistration.ign, gameUid: myRegistration.gameUid, waitlistPosition: myRegistration.waitlistPosition, createdAt: myRegistration.createdAt }
                  : null
              }
            />
            <Card className="p-5">
              <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Key dates</h3>
              <ul className="mt-3 space-y-2 text-xs">
                <li className="flex justify-between gap-3"><span className="text-rjnx-muted">Registration opens</span><span className="text-white">{formatDateTime(t.registrationOpensAt)}</span></li>
                <li className="flex justify-between gap-3"><span className="text-rjnx-muted">Registration closes</span><span className="text-white">{formatDateTime(t.registrationClosesAt)}</span></li>
                <li className="flex justify-between gap-3"><span className="text-rjnx-muted">First fixture</span><span className="text-white">{formatDateTime(t.startsAt)}</span></li>
                {t.endsAt ? <li className="flex justify-between gap-3"><span className="text-rjnx-muted">Finals</span><span className="text-white">{formatDateTime(t.endsAt)}</span></li> : null}
              </ul>
            </Card>
            <Card className="p-5">
              <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Fair play</h3>
              <ul className="mt-3 space-y-2 text-xs text-rjnx-muted">
                <li className="flex gap-2"><IconLock size={13} className="mt-0.5 shrink-0 text-rjnx-red" /> Room credentials are private and released by staff only.</li>
                <li className="flex gap-2"><IconGamepad size={13} className="mt-0.5 shrink-0 text-rjnx-red" /> Results require screenshot evidence and referee verification.</li>
                <li className="flex gap-2"><IconGlobe size={13} className="mt-0.5 shrink-0 text-rjnx-red" /> Leaderboard points are computed from published results only.</li>
              </ul>
              <div className="mt-4"><LinkButton href="/info/rules" variant="outline" size="sm" fullWidth>Read competition rules</LinkButton></div>
            </Card>
          </aside>
        </div>
      </main>
      <SiteFooter socials={chrome.socials} />
    </div>
  );
}
