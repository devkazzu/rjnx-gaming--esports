import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, matchResults, matches, tournamentRegistrations } from "@/db/schema";
import { Badge, Button, Card, LinkButton, Stat, StatusPill } from "@/components/ui";
import { BarChart, DonutChart, TimeSeries } from "@/components/charts";
import { IconAlert, IconChart, IconClipboard, IconGamepad, IconLifebuoy, IconShield, IconTrophy, IconUsers, IconWallet } from "@/components/icons";
import { formatNumber, relativeTime, STATUS_LABELS } from "@/lib/format";
import { getSessionUser } from "@/lib/rbac";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin overview", robots: { index: false } };

export default async function AdminOverview() {
  const user = await getSessionUser();
  if (!user) return null;

  const [
    [players], [activePlayers], [suspended], [verified],
    [totalTournaments], [activeTournaments], [completedTournaments], [totalTeams],
    [pendingRegistrations], [pendingResults], [openDisputes], [openReports],
    [totalMatches], [liveMatches],
    [openTickets], [financePending], [prizePending],
    signups, registrationsByDay, tournamentsByStatus, matchesByStatus, gamePopularity, activity, queue,
  ] = await Promise.all([
    db.select({ n: sql<number>`COUNT(*)::int` }).from(sql`users`),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(sql`users WHERE status = 'active' AND last_login_at > now() - interval '30 days'`),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(sql`users WHERE status = 'suspended'`),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(sql`users WHERE email_verified_at IS NOT NULL`),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(sql`tournaments`),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(sql`tournaments WHERE status IN ('published','registration_open','registration_closed','live')`),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(sql`tournaments WHERE status = 'completed'`),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(sql`teams WHERE status = 'active'`),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(tournamentRegistrations).where(eq(tournamentRegistrations.status, "pending")),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(matchResults).where(eq(matchResults.status, "submitted")),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(sql`disputes WHERE status IN ('open','investigating')`),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(sql`reports WHERE status = 'open'`),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(matches),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(matches).where(sql`${matches.status} IN ('live','awaiting_results')`),
    db.select({ n: sql<number>`COUNT(*)::int` }).from(sql`support_tickets WHERE status IN ('open','pending_staff')`),
    db.select({ total: sql<number>`COALESCE(SUM(amount),0)::bigint` }).from(sql`financial_transactions WHERE status = 'pending'`),
    db.select({ total: sql<number>`COALESCE(SUM(amount),0)::bigint` }).from(sql`prize_distributions WHERE status IN ('scheduled','approved')`),
    db.execute(sql`SELECT to_char(date_trunc('day', created_at),'YYYY-MM-DD') AS day, COUNT(*)::int AS n FROM users WHERE created_at > now() - interval '14 days' GROUP BY day ORDER BY day`),
    db.execute(sql`SELECT to_char(date_trunc('day', created_at),'YYYY-MM-DD') AS day, COUNT(*)::int AS n FROM tournament_registrations WHERE created_at > now() - interval '14 days' GROUP BY day ORDER BY day`),
    db.execute(sql`SELECT status, COUNT(*)::int AS n FROM tournaments GROUP BY status ORDER BY n DESC`),
    db.execute(sql`SELECT status, COUNT(*)::int AS n FROM matches GROUP BY status ORDER BY n DESC`),
    db.execute(sql`SELECT g.name, COUNT(t.id)::int AS n FROM games g LEFT JOIN tournaments t ON t.game_id = g.id GROUP BY g.id, g.name ORDER BY n DESC LIMIT 6`),
    db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(10),
    db
      .select({ id: matchResults.id, status: matchResults.status, createdAt: matchResults.createdAt, matchName: matches.name, matchCode: matches.matchCode, evidence: matchResults.evidenceCount })
      .from(matchResults)
      .innerJoin(matches, eq(matches.id, matchResults.matchId))
      .where(eq(matchResults.status, "submitted"))
      .orderBy(matchResults.createdAt)
      .limit(6),
  ]);

  const counters = [
    { label: "Registered players", value: Number(players?.n ?? 0), icon: <IconUsers size={14} />, tone: "default" as const, hint: `${Number(verified?.n ?? 0)} verified` },
    { label: "Active players", value: Number(activePlayers?.n ?? 0), icon: <IconChart size={14} />, tone: "mint" as const, hint: "last 30 days" },
    { label: "Total tournaments", value: Number(totalTournaments?.n ?? 0), icon: <IconTrophy size={14} />, tone: "default" as const, hint: `${Number(activeTournaments?.n ?? 0)} active · ${Number(completedTournaments?.n ?? 0)} completed` },
    { label: "Total teams", value: Number(totalTeams?.n ?? 0), icon: <IconUsers size={14} />, tone: "default" as const, hint: "active rosters" },
    { label: "Pending registrations", value: Number(pendingRegistrations?.n ?? 0), icon: <IconClipboard size={14} />, tone: "gold" as const, hint: "awaiting approval" },
    { label: "Pending results", value: Number(pendingResults?.n ?? 0), icon: <IconShield size={14} />, tone: "gold" as const, hint: "verification queue" },
    { label: "Open disputes", value: Number(openDisputes?.n ?? 0), icon: <IconAlert size={14} />, tone: "red" as const, hint: `${Number(openReports?.n ?? 0)} open reports` },
    { label: "Matches", value: Number(totalMatches?.n ?? 0), icon: <IconGamepad size={14} />, tone: "default" as const, hint: `${Number(liveMatches?.n ?? 0)} live now · ${Number(suspended?.n ?? 0)} suspended accounts` },
    { label: "Open support tickets", value: Number(openTickets?.n ?? 0), icon: <IconLifebuoy size={14} />, tone: "gold" as const, hint: "support desk queue" },
    { label: "Pending finance", value: `$${formatNumber(Math.round(Number(Number(financePending?.total ?? 0)) / 100))}`, icon: <IconWallet size={14} />, tone: "gold" as const, hint: "awaiting reconciliation" },
    { label: "Prize payouts queued", value: `$${formatNumber(Math.round(Number(Number(prizePending?.total ?? 0)) / 100))}`, icon: <IconTrophy size={14} />, tone: "mint" as const, hint: "payments module disabled" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.24em] text-rjnx-red">Command center</p>
          <h1 className="mt-1 font-display text-3xl font-bold uppercase tracking-tight text-white">Platform overview</h1>
          <p className="mt-2 text-sm text-rjnx-muted">
            Signed in as {user.profile?.username ?? user.email} · roles {user.roles.join(", ")} · {user.permissions.length} granular permissions
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/api/admin/export/players"><Button variant="outline" size="sm">Players CSV</Button></Link>
          <Link href="/api/admin/export/players?format=pdf"><Button variant="outline" size="sm">Players PDF</Button></Link>
          <LinkButton href="/admin/results" size="sm">Verification queue</LinkButton>
          <LinkButton href="/admin/brackets" variant="outline" size="sm">Brackets</LinkButton>
          <LinkButton href="/admin/support" variant="outline" size="sm">Support desk</LinkButton>
          <LinkButton href="/admin/finance" variant="outline" size="sm">Finance</LinkButton>
          <LinkButton href="/admin/health" variant="outline" size="sm">System health</LinkButton>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-6">
        {counters.map((c) => <Stat key={c.label} label={c.label} value={typeof c.value === "string" ? c.value : formatNumber(c.value)} hint={c.hint} tone={c.tone} icon={c.icon} />)}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Player signups — 14 days</h2>
          <div className="mt-4"><TimeSeries rows={(signups.rows ?? []) as Array<{ day: string; n: number }>} label="signups" /></div>
        </Card>
        <Card className="p-5">
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Tournament registrations — 14 days</h2>
          <div className="mt-4"><TimeSeries rows={(registrationsByDay.rows ?? []) as Array<{ day: string; n: number }>} label="entries" /></div>
        </Card>
        <Card className="p-5">
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Tournaments by status</h2>
          <div className="mt-4">
            <DonutChart data={((tournamentsByStatus.rows ?? []) as Array<{ status: string; n: number }>).map((r) => ({ label: STATUS_LABELS[r.status] ?? r.status, value: Number(r.n) }))} />
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Matches by status</h2>
          <div className="mt-4">
            <BarChart data={((matchesByStatus.rows ?? []) as Array<{ status: string; n: number }>).map((r) => ({ label: r.status.slice(0, 8), value: Number(r.n) }))} tone="#22e6ff" />
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Tournaments per game</h2>
          <div className="mt-4">
            <BarChart data={((gamePopularity.rows ?? []) as Array<{ name: string; n: number }>).map((r) => ({ label: r.name.slice(0, 10), value: Number(r.n) }))} tone="#ffc94a" />
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="flex items-center justify-between gap-3 font-display text-sm font-bold uppercase tracking-[0.14em] text-white">
            Verification queue
            <Link href="/admin/results" className="font-display text-[11px] uppercase tracking-[0.14em] text-rjnx-red hover:text-white">Open</Link>
          </h2>
          {queue.length === 0 ? (
            <p className="mt-4 text-sm text-rjnx-muted">Queue is clear — every submitted result has been reviewed.</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {queue.map((q) => (
                <li key={q.id} className="flex items-center justify-between gap-3 rounded-lg border border-rjnx-line bg-rjnx-black/40 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate font-display text-xs font-semibold text-white">{q.matchName}</span>
                    <span className="block font-mono text-[10px] text-rjnx-muted">{q.matchCode} · {relativeTime(q.createdAt)} · {q.evidence} evidence</span>
                  </span>
                  <StatusPill status={q.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <div className="flex items-center justify-between gap-3 border-b border-rjnx-line px-5 py-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Recent activity</h2>
          <Link href="/admin/audit" className="font-display text-[11px] uppercase tracking-[0.14em] text-rjnx-red hover:text-white">Full audit log</Link>
        </div>
        <ul className="divide-y divide-rjnx-line/60">
          {activity.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <Badge tone={entry.severity === "critical" ? "border-red-500/40 bg-red-500/10 text-red-300" : entry.severity === "warning" ? "border-amber-500/40 bg-amber-500/10 text-amber-300" : undefined}>
                {entry.severity}
              </Badge>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-xs text-white">{entry.action}</span>
                <span className="block truncate text-[11px] text-rjnx-muted">{entry.entity ?? "platform"}{entry.entityId ? ` · ${entry.entityId}` : ""}</span>
              </span>
              <span className="text-[11px] text-rjnx-muted">{entry.actorEmail ?? "system"}</span>
              <span className="text-[11px] text-rjnx-muted">{relativeTime(entry.createdAt)}</span>
            </li>
          ))}
          {activity.length === 0 ? <li className="px-5 py-6 text-sm text-rjnx-muted">No activity recorded yet.</li> : null}
        </ul>
      </Card>
    </div>
  );
}
