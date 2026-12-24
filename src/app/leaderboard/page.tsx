import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteNav } from "@/components/site-shell";
import { Avatar, Badge, Card, ProgressBar, SectionHeading } from "@/components/ui";
import { IconCrown, IconFlame, IconTrophy, IconUsers } from "@/components/icons";
import { formatNumber } from "@/lib/format";
import { getActiveGames, getChrome } from "@/lib/server-data";
import { playerLeaderboard, teamLeaderboard, type LeaderboardScope } from "@/lib/stats";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Leaderboard",
  description: "Global, weekly and monthly RJNX GAMING ESPORTS rankings computed from verified and published match results.",
};

const SCOPES: Array<{ key: LeaderboardScope; label: string }> = [
  { key: "global", label: "Global" },
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
];

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const chrome = await getChrome();
  const games = await getActiveGames();

  const scope = (typeof params.scope === "string" && SCOPES.some((s) => s.key === params.scope) ? params.scope : "global") as LeaderboardScope;
  const type = params.type === "teams" ? "teams" : "players";
  const gameSlug = typeof params.game === "string" ? params.game : undefined;
  const game = games.find((g) => g.slug === gameSlug);

  const [players, teams] = await Promise.all([
    playerLeaderboard({ scope, gameId: game?.id ?? null, limit: 50 }),
    teamLeaderboard({ gameId: game?.id ?? null, limit: 20 }),
  ]);

  const buildHref = (next: { scope?: string; type?: string; game?: string }) =>
    `/leaderboard?scope=${next.scope ?? scope}&type=${next.type ?? type}${next.game === "" ? "" : `&game=${next.game ?? gameSlug ?? ""}`}`.replace(/&game=$/, "");

  const topThree = players.slice(0, 3);

  return (
    <div className="min-h-screen">
      <SiteNav me={chrome.me} unread={chrome.unread} />
      <main id="main" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <SectionHeading
          eyebrow="Rankings"
          title="Leaderboard"
          subtitle="Ratings move +25 per verified win and -20 per verified loss. Global ranks are rebuilt automatically whenever a result is published."
        />

        <Card className="mb-6 p-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex gap-1.5">
              {SCOPES.map((s) => (
                <Link key={s.key} href={buildHref({ scope: s.key })}>
                  <Badge tone={scope === s.key ? "border-rjnx-red/50 bg-rjnx-red/15 text-rjnx-red" : undefined}>{s.label}</Badge>
                </Link>
              ))}
            </div>
            <span className="h-5 w-px bg-rjnx-line" />
            <div className="flex gap-1.5">
              <Link href={buildHref({ type: "players" })}><Badge tone={type === "players" ? "border-rjnx-red/50 bg-rjnx-red/15 text-rjnx-red" : undefined}>Players</Badge></Link>
              <Link href={buildHref({ type: "teams" })}><Badge tone={type === "teams" ? "border-rjnx-red/50 bg-rjnx-red/15 text-rjnx-red" : undefined}>Teams</Badge></Link>
            </div>
            <span className="h-5 w-px bg-rjnx-line" />
            <div className="flex flex-wrap gap-1.5">
              <Link href={buildHref({ game: "" })}><Badge tone={!gameSlug ? "border-rjnx-neon/50 bg-rjnx-neon/10 text-rjnx-neon" : undefined}>All games</Badge></Link>
              {games.map((g) => (
                <Link key={g.id} href={buildHref({ game: g.slug })}>
                  <Badge tone={gameSlug === g.slug ? "border-rjnx-neon/50 bg-rjnx-neon/10 text-rjnx-neon" : undefined}>{g.shortName ?? g.name}</Badge>
                </Link>
              ))}
            </div>
          </div>
        </Card>

        {type === "players" && topThree.length >= 3 ? (
          <div className="mb-8 grid gap-4 md:grid-cols-3">
            {[topThree[1], topThree[0], topThree[2]].map((row, idx) => {
              const place = idx === 1 ? 1 : idx === 0 ? 2 : 3;
              const medal = place === 1 ? "text-rjnx-gold border-rjnx-gold/40 bg-rjnx-gold/10" : place === 2 ? "text-slate-200 border-slate-400/40 bg-slate-400/10" : "text-amber-500 border-amber-600/40 bg-amber-600/10";
              return (
                <Card key={row.userId} className={`p-5 ${place === 1 ? "md:-mt-4" : ""}`} glow={place === 1}>
                  <div className="flex items-center gap-3">
                    <span className={`grid h-10 w-10 place-items-center rounded-lg border font-display text-sm font-bold ${medal}`}>
                      {place === 1 ? <IconCrown size={18} /> : place}
                    </span>
                    <Avatar name={row.username} src={row.avatarUrl} size={44} />
                    <div className="min-w-0">
                      <Link href={`/players/${row.playerId}`} className="block truncate font-display text-base font-bold uppercase tracking-wide text-white hover:text-rjnx-red">
                        {row.username}
                      </Link>
                      <p className="text-xs text-rjnx-muted">{row.rankTier} · {row.country ?? "—"}</p>
                    </div>
                  </div>
                  <dl className="mt-4 grid grid-cols-4 gap-2 text-center">
                    <div><dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Rating</dt><dd className="font-display text-sm font-bold text-rjnx-mint">{row.rating}</dd></div>
                    <div><dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Wins</dt><dd className="font-display text-sm font-bold text-white">{row.wins}</dd></div>
                    <div><dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Win %</dt><dd className="font-display text-sm font-bold text-white">{row.winRate}</dd></div>
                    <div><dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Points</dt><dd className="font-display text-sm font-bold text-white">{row.points}</dd></div>
                  </dl>
                </Card>
              );
            })}
          </div>
        ) : null}

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-rjnx-line px-5 py-4">
            <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.14em] text-white">
              {type === "players" ? <IconTrophy size={15} className="text-rjnx-red" /> : <IconUsers size={15} className="text-rjnx-red" />}
              {type === "players" ? "Player rankings" : "Team rankings"} · {scope}
            </h2>
            <span className="text-[11px] text-rjnx-muted">Live from PostgreSQL · {new Date().toISOString().slice(0, 10)}</span>
          </div>

          {type === "players" ? (
            players.length === 0 ? (
              <p className="p-8 text-center text-sm text-rjnx-muted">No published results in this window yet. Rankings appear as soon as the first result is verified.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="border-b border-rjnx-line bg-white/[0.02] text-left">
                      {["#", "Player", "Team", "Tier", "Rating", "W-L", "Win %", "Matches", "Kills", "Points", "Streak"].map((h) => (
                        <th key={h} className="px-4 py-3 font-display text-[10px] font-semibold uppercase tracking-[0.14em] text-rjnx-muted">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {players.map((row, i) => {
                      const isMe = chrome.me?.profile?.username === row.username;
                      return (
                        <tr key={row.userId} className={`border-b border-rjnx-line/60 transition-colors hover:bg-white/[0.03] ${isMe ? "bg-rjnx-red/8" : ""}`}>
                          <td className="px-4 py-3 font-display text-sm font-bold text-rjnx-muted">{i + 1}</td>
                          <td className="px-4 py-3">
                            <Link href={`/players/${row.playerId}`} className="flex items-center gap-2.5 hover:text-rjnx-red">
                              <Avatar name={row.username} src={row.avatarUrl} size={30} />
                              <span>
                                <span className="block font-display text-sm font-semibold text-white">{row.username}{isMe ? <span className="ml-2 text-[10px] uppercase tracking-wide text-rjnx-red">you</span> : null}</span>
                                <span className="block font-mono text-[10px] text-rjnx-muted">{row.playerId}{row.country ? ` · ${row.country}` : ""}</span>
                              </span>
                            </Link>
                          </td>
                          <td className="px-4 py-3 text-xs text-rjnx-muted">{row.teamName ? <Link href={`/teams/${row.teamName.toLowerCase().replace(/\s+/g, "-")}`} className="hover:text-rjnx-red">{row.teamName}</Link> : "—"}</td>
                          <td className="px-4 py-3"><Badge>{row.rankTier}</Badge></td>
                          <td className="px-4 py-3 font-display text-sm font-bold text-rjnx-mint">{row.rating}</td>
                          <td className="px-4 py-3 text-xs text-white">{row.wins}-{row.losses}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className="w-10 text-xs text-white">{row.winRate}%</span>
                              <span className="w-16"><ProgressBar value={row.winRate} max={100} tone={row.winRate >= 60 ? "mint" : "red"} /></span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-rjnx-muted">{row.matchesPlayed}</td>
                          <td className="px-4 py-3 text-xs text-rjnx-muted">{formatNumber(row.kills)}</td>
                          <td className="px-4 py-3 text-xs text-white">{formatNumber(row.points)}</td>
                          <td className="px-4 py-3 text-xs">
                            {"bestStreak" in row ? (
                              <span className="flex items-center gap-1 text-rjnx-gold"><IconFlame size={12} />{(row as unknown as { bestStreak?: number }).bestStreak ?? 0}</span>
                            ) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : teams.length === 0 ? (
            <p className="p-8 text-center text-sm text-rjnx-muted">No active teams yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-rjnx-line bg-white/[0.02] text-left">
                    {["#", "Team", "Rating", "W-L", "Win %", "Matches", "Points"].map((h) => (
                      <th key={h} className="px-4 py-3 font-display text-[10px] font-semibold uppercase tracking-[0.14em] text-rjnx-muted">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {teams.map((row, i) => (
                    <tr key={row.id} className="border-b border-rjnx-line/60 transition-colors hover:bg-white/[0.03]">
                      <td className="px-4 py-3 font-display text-sm font-bold text-rjnx-muted">{i + 1}</td>
                      <td className="px-4 py-3">
                        <Link href={`/teams/${row.id}`} className="flex items-center gap-2.5 hover:text-rjnx-red">
                          <Avatar name={row.name} src={row.logoUrl} size={30} />
                          <span>
                            <span className="block font-display text-sm font-semibold text-white">{row.name}</span>
                            <span className="block font-mono text-[10px] text-rjnx-muted">{row.tag ?? "—"}{row.country ? ` · ${row.country}` : ""}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-display text-sm font-bold text-rjnx-mint">{row.rating}</td>
                      <td className="px-4 py-3 text-xs text-white">{row.wins}-{row.losses}</td>
                      <td className="px-4 py-3 text-xs text-white">{row.winRate}%</td>
                      <td className="px-4 py-3 text-xs text-rjnx-muted">{row.matchesPlayed}</td>
                      <td className="px-4 py-3 text-xs text-white">{formatNumber(row.points)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </main>
      <SiteFooter socials={chrome.socials} />
    </div>
  );
}
