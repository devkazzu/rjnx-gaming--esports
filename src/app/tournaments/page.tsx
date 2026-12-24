import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { games, tournamentRegistrations, tournaments } from "@/db/schema";
import { SiteFooter, SiteNav } from "@/components/site-shell";
import { Badge, Card, LinkButton, ProgressBar, SectionHeading, StatusPill } from "@/components/ui";
import { IconCalendar, IconGamepad, IconTrophy } from "@/components/icons";
import { formatDateTime, formatPrize, MODE_LABELS, relativeTime } from "@/lib/format";
import { getActiveGames, getChrome } from "@/lib/server-data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Tournaments",
  description: "Free-entry solo, duo and squad esports tournaments with verified results and real prizes.",
};

const PUBLIC_STATUSES = ["published", "registration_open", "registration_closed", "live", "completed"];

export default async function TournamentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const chrome = await getChrome();
  const allGames = await getActiveGames();

  const gameSlug = typeof params.game === "string" ? params.game : undefined;
  const status = typeof params.status === "string" ? params.status : undefined;
  const mode = typeof params.mode === "string" ? params.mode : undefined;

  const conditions = [inArray(tournaments.status, PUBLIC_STATUSES)];
  if (gameSlug) {
    const [game] = await db.select({ id: games.id }).from(games).where(eq(games.slug, gameSlug)).limit(1);
    conditions.push(eq(tournaments.gameId, game?.id ?? "__none__"));
  }
  if (status && PUBLIC_STATUSES.includes(status)) conditions.push(eq(tournaments.status, status));
  if (mode && ["solo", "duo", "squad", "custom"].includes(mode)) conditions.push(eq(tournaments.mode, mode));

  const rows = await db
    .select({ t: tournaments, game: games })
    .from(tournaments)
    .innerJoin(games, eq(games.id, tournaments.gameId))
    .where(and(...conditions))
    .orderBy(desc(tournaments.isFeatured), desc(tournaments.startsAt))
    .limit(60);

  const counts = await getRegistrationCounts(rows.map((r) => r.t.id));
  const [totalRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(tournaments).where(inArray(tournaments.status, PUBLIC_STATUSES));

  return (
    <div className="min-h-screen">
      <SiteNav me={chrome.me} unread={chrome.unread} />
      <main id="main" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <SectionHeading
          eyebrow={`${Number(totalRow?.n ?? 0)} events`}
          title="Tournament arena"
          subtitle="Filter by title, format and status. Every event publishes its rules, prize split and registration deadline up front."
        />

        <Card className="mb-8 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/tournaments">
              <Badge tone={!gameSlug && !status && !mode ? "border-rjnx-red/50 bg-rjnx-red/15 text-rjnx-red" : undefined}>All events</Badge>
            </Link>
            {allGames.map((game) => (
              <Link key={game.id} href={`/tournaments?game=${game.slug}`}>
                <Badge tone={gameSlug === game.slug ? "border-rjnx-red/50 bg-rjnx-red/15 text-rjnx-red" : undefined}>{game.shortName ?? game.name}</Badge>
              </Link>
            ))}
            <span className="mx-1 hidden h-5 w-px bg-rjnx-line sm:block" />
            {["registration_open", "live", "completed"].map((s) => (
              <Link key={s} href={`/tournaments?status=${s}${gameSlug ? `&game=${gameSlug}` : ""}`}>
                <Badge tone={status === s ? "border-rjnx-red/50 bg-rjnx-red/15 text-rjnx-red" : undefined}>{s.replace("_", " ")}</Badge>
              </Link>
            ))}
            <span className="mx-1 hidden h-5 w-px bg-rjnx-line sm:block" />
            {["solo", "duo", "squad"].map((m) => (
              <Link key={m} href={`/tournaments?mode=${m}${gameSlug ? `&game=${gameSlug}` : ""}`}>
                <Badge tone={mode === m ? "border-rjnx-red/50 bg-rjnx-red/15 text-rjnx-red" : undefined}>{MODE_LABELS[m]}</Badge>
              </Link>
            ))}
          </div>
        </Card>

        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ t, game }) => {
            const c = counts.get(t.id);
            const approved = c?.approved ?? 0;
            const slotsLeft = Math.max(0, t.maxParticipants - approved);
            const open = t.status === "registration_open" || (t.registrationOpensAt <= new Date() && t.registrationClosesAt >= new Date() && !["completed", "cancelled", "archived"].includes(t.status));
            return (
              <Link key={t.id} href={`/tournaments/${t.slug}`}>
                <Card className="group flex h-full flex-col overflow-hidden transition-colors hover:border-rjnx-red/50">
                  <div className="relative h-28 overflow-hidden border-b border-rjnx-line bg-gradient-to-br from-rjnx-red/20 via-rjnx-panel to-rjnx-black">
                    <div className="grid-bg absolute inset-0 opacity-60" />
                    {t.bannerUrl ? <img src={t.bannerUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" /> : null}
                    <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-4">
                      <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/70">{t.tournamentCode}</span>
                      <StatusPill status={t.status} />
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center gap-2 text-[11px] text-rjnx-muted">
                      <IconGamepad size={12} className="text-rjnx-red" />
                      {game.name}
                      <span className="text-rjnx-line-2">|</span>
                      <span>{MODE_LABELS[t.mode]}{t.teamSize > 1 ? ` ×${t.teamSize}` : ""}</span>
                      {t.mapName ? <><span className="text-rjnx-line-2">|</span><span>{t.mapName}</span></> : null}
                    </div>
                    <h2 className="mt-2 font-display text-lg font-bold uppercase leading-tight text-white transition-colors group-hover:text-rjnx-red">{t.name}</h2>
                    <p className="mt-2 line-clamp-2 text-sm text-rjnx-muted">{t.summary}</p>

                    <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-md border border-rjnx-line bg-rjnx-black/40 p-2">
                        <dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Prize</dt>
                        <dd className="font-display text-xs font-bold text-rjnx-gold">{formatPrize(t.prizePool)}</dd>
                      </div>
                      <div className="rounded-md border border-rjnx-line bg-rjnx-black/40 p-2">
                        <dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Entry</dt>
                        <dd className="font-display text-xs font-bold text-rjnx-mint">{t.entryFee === 0 ? "FREE" : formatPrize(t.entryFee)}</dd>
                      </div>
                      <div className="rounded-md border border-rjnx-line bg-rjnx-black/40 p-2">
                        <dt className="text-[9px] uppercase tracking-[0.14em] text-rjnx-muted">Starts</dt>
                        <dd className="font-display text-xs font-bold text-white">{relativeTime(t.startsAt)}</dd>
                      </div>
                    </dl>

                    <div className="mt-4">
                      <div className="mb-1.5 flex justify-between text-[11px] text-rjnx-muted">
                        <span>{approved} confirmed</span>
                        <span>{slotsLeft} left</span>
                      </div>
                      <ProgressBar value={approved} max={t.maxParticipants} tone={slotsLeft === 0 ? "gold" : "red"} />
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-rjnx-line/70 pt-4">
                      <span className="flex items-center gap-1.5 text-[11px] text-rjnx-muted">
                        <IconCalendar size={12} /> {formatDateTime(t.startsAt)}
                      </span>
                      {open ? <Badge tone="border-emerald-500/40 bg-emerald-500/10 text-emerald-300">Open</Badge> : <Badge>Closed</Badge>}
                    </div>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>

        {rows.length === 0 ? (
          <Card className="p-10 text-center">
            <IconTrophy size={30} className="mx-auto text-rjnx-red/60" />
            <p className="mt-4 font-display text-base font-bold uppercase tracking-wide text-white">No tournaments match those filters</p>
            <p className="mt-2 text-sm text-rjnx-muted">Clear the filters or check back shortly — new events are published every week.</p>
            <div className="mt-5 flex justify-center"><LinkButton href="/tournaments" variant="outline">Show all events</LinkButton></div>
          </Card>
        ) : null}
      </main>
      <SiteFooter socials={chrome.socials} />
    </div>
  );
}

async function getRegistrationCounts(ids: string[]) {
  if (!ids.length) return new Map<string, { approved: number; pending: number }>();
  const rows = await db
    .select({
      tournamentId: tournamentRegistrations.tournamentId,
      approved: sql<number>`COUNT(*) FILTER (WHERE ${tournamentRegistrations.status} = 'approved')::int`,
      pending: sql<number>`COUNT(*) FILTER (WHERE ${tournamentRegistrations.status} = 'pending')::int`,
    })
    .from(tournamentRegistrations)
    .where(inArray(tournamentRegistrations.tournamentId, ids))
    .groupBy(tournamentRegistrations.tournamentId);
  return new Map(rows.map((r) => [r.tournamentId, { approved: Number(r.approved), pending: Number(r.pending) }]));
}
