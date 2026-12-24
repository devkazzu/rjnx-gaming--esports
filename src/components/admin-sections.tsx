"use client";

/**
 * Admin Command Center panels. Data tables with search, filters, pagination,
 * confirmation dialogs, CSV export and full CRUD against the permission-checked
 * admin API.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, ApiClientError } from "@/lib/client-api";
import {
  Avatar, Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, Input,
  Modal, Pagination, ProgressBar, SearchInput, Select, Skeleton, StatusPill, Tabs, Textarea, useToast,
} from "./ui";
import { IconAlert, IconBell, IconCheck, IconDownload, IconPlus, IconRefresh, IconShield, IconX } from "./icons";
import { BarChart, DonutChart, TimeSeries } from "./charts";
import { formatDateTime, formatNumber, relativeTime } from "@/lib/format";

export type AdminSection =
  | "tournaments" | "registrations" | "matches" | "results" | "players" | "teams"
  | "disputes" | "reports" | "content" | "announcements" | "staff" | "settings" | "audit" | "outbox"
  | "support" | "finance" | "sessions" | "security" | "analytics" | "health" | "brackets" | "leaderboard";

const TITLES: Record<AdminSection, { title: string; subtitle: string }> = {
  tournaments: { title: "Tournament management", subtitle: "Create, edit, publish, open and close registrations, cancel or archive events." },
  registrations: { title: "Registration approvals", subtitle: "Approve, reject or waitlist entries. Waitlist promotion is automatic." },
  matches: { title: "Match management", subtitle: "Schedule fixtures, assign competitors and release private room credentials." },
  results: { title: "Result verification", subtitle: "Review evidence, verify or reject, then publish to update the leaderboard." },
  players: { title: "Player management", subtitle: "Search accounts, inspect dossiers, suspend or restore access." },
  teams: { title: "Team moderation", subtitle: "Inspect rosters and moderate team status." },
  disputes: { title: "Dispute resolution", subtitle: "Investigate, uphold or overturn disputed results." },
  reports: { title: "Player reports", subtitle: "Cheating, toxicity, impersonation and smurfing reports." },
  content: { title: "Content management", subtitle: "News, banners, FAQs, static pages and games." },
  announcements: { title: "Announcements & broadcast", subtitle: "Publish announcements and push them to players or staff." },
  staff: { title: "Staff & roles", subtitle: "Create staff accounts and manage granular role permissions." },
  settings: { title: "Application settings", subtitle: "Brand, socials, registration defaults, mobile build info." },
  audit: { title: "Audit log", subtitle: "Every staff action with actor, timestamp and entity. Secrets are redacted." },
  outbox: { title: "Email outbox", subtitle: "Transactional mail. With no provider configured, messages are stored here." },
  support: { title: "Support desk", subtitle: "Player tickets with categories, priority, assignment, replies and satisfaction." },
  finance: { title: "Financial operations", subtitle: "Entry fee records, refunds, prize distribution and reconciliation. Live payment processing is disabled." },
  sessions: { title: "Session management", subtitle: "Active and revoked sessions per account, device and IP. Revoke instantly." },
  security: { title: "Security events", subtitle: "Login activity, lockouts, suspensions and every warning/critical audit event." },
  analytics: { title: "Platform analytics", subtitle: "Signups, registrations, retention, game popularity and finance — with date range filters and exports." },
  health: { title: "System health", subtitle: "Database connectivity, migration state, connected services and queue depth." },
  brackets: { title: "Brackets & standings", subtitle: "Generate multi-stage brackets, review live standings and publish winners." },
  leaderboard: { title: "Leaderboard control", subtitle: "Recompute ratings, ranks and achievements from published results." },
};

export function AdminSections({ section, permissions, roles, userId, email }: { section: AdminSection; permissions: string[]; roles: string[]; userId: string; email: string }) {
  const copy = TITLES[section];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-tight text-white">{copy.title}</h1>
          <p className="mt-1 text-sm text-rjnx-muted">{copy.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["players", "tournaments", "results", "audit"] as const).includes(section as "players" | "tournaments" | "results" | "audit") ? (
            <a href={`/api/admin/export/${section}`}><Button variant="outline" size="sm" icon={<IconDownload size={13} />}>Export CSV</Button></a>
          ) : null}
          <Link href="/admin"><Button variant="ghost" size="sm">Overview</Button></Link>
        </div>
      </div>

      {section === "tournaments" ? <TournamentsAdmin /> : null}
      {section === "registrations" ? <RegistrationsAdmin /> : null}
      {section === "matches" ? <MatchesAdmin /> : null}
      {section === "results" ? <ResultsAdmin /> : null}
      {section === "players" ? <PlayersAdmin currentUserId={userId} /> : null}
      {section === "teams" ? <TeamsAdmin /> : null}
      {section === "disputes" ? <DisputesAdmin /> : null}
      {section === "reports" ? <ReportsAdmin /> : null}
      {section === "content" ? <ContentAdmin /> : null}
      {section === "announcements" ? <AnnouncementsAdmin /> : null}
      {section === "staff" ? <StaffAdmin roles={roles} /> : null}
      {section === "settings" ? <SettingsAdmin /> : null}
      {section === "audit" ? <AuditAdmin /> : null}
      {section === "outbox" ? <OutboxAdmin actorEmail={email} /> : null}
      {section === "support" ? <SupportAdmin /> : null}
      {section === "finance" ? <FinanceAdmin /> : null}
      {section === "sessions" ? <SessionsAdmin /> : null}
      {section === "security" ? <SecurityAdmin /> : null}
      {section === "analytics" ? <AnalyticsAdmin /> : null}
      {section === "health" ? <HealthAdmin /> : null}
      {section === "brackets" ? <BracketsAdmin /> : null}
      {section === "leaderboard" ? <LeaderboardAdmin /> : null}
      <span className="hidden">{permissions.length}</span>
    </div>
  );
}

/* ------------------------------ shared hook ------------------------------- */

function useResource<T>(path: string, deps: unknown[] = []) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // A stable literal key keeps the useCallback dependency list an array literal
  // while still reacting to caller supplied filters.
  const depsKey = `${path}|${deps.map((d) => String(d)).join(",")}`;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ items: T[]; total?: number }>(depsKey.split("|")[0]);
      setRows(res.items);
      setTotal(res.total ?? res.items.length);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Request failed");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [depsKey]);

  useEffect(() => { void load(); }, [load]);
  return { rows, total, error, loading, reload: load };
}

function Panel({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rjnx-line px-5 py-4">
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">{title}</h2>
          {subtitle ? <p className="mt-1 text-xs text-rjnx-muted">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

/* ------------------------------- tournaments ------------------------------ */

type TournamentRow = { id: string; tournamentCode: string; name: string; slug: string; status: string; gameName: string; mode: string; startsAt: string; registrationOpensAt: string; registrationClosesAt: string; maxParticipants: number; prizePool: number; isFeatured: boolean; approved: number; pending: number };

function TournamentsAdmin() {
  const { push } = useToast();
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const { rows, total, error, loading, reload } = useResource<TournamentRow>(`/admin/tournaments?status=${status === "all" ? "" : status}&q=${encodeURIComponent(q)}&page=${page}&limit=15`, [status, q, page]);
  const [createOpen, setCreateOpen] = useState(false);
  const [games, setGames] = useState<Array<{ id: string; name: string; slug: string }> | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: "", gameId: "", mode: "squad", teamSize: "4", mapName: "", prizePool: "0", maxParticipants: "64",
    summary: "", rules: "", entryRequirements: "", region: "South Asia", format: "points_league",
    startsAt: "", registrationOpensAt: "", registrationClosesAt: "", status: "draft", isFeatured: false, requiresApproval: false,
    minParticipants: "2", serverRegion: "South Asia", killPoint: "1", winBonus: "10",
  });

  useEffect(() => {
    api.get<{ items: Array<{ id: string; name: string; slug: string }> }>("/public/games").then((r) => { setGames(r.items); if (r.items[0]) setForm((f) => ({ ...f, gameId: r.items[0].id })); }).catch(() => setGames([]));
  }, []);

  const setTournamentStatus = async (id: string, next: string) => {
    try {
      await api.post(`/tournaments/${id}/status`, { status: next });
      push(`Tournament set to ${next.replace("_", " ")}`, "success");
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Failed", "error"); }
  };

  const generate = async (id: string) => {
    try {
      const res = await api.post<{ created: number }>(`/tournaments/${id}/generate-matches`, { count: 1, stage: "group" });
      push(`Generated ${res.created} match(es) from approved entries`, "success");
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Generation failed", "error"); }
  };

  const create = async () => {
    setBusy(true);
    try {
      await api.post("/tournaments", {
        ...form,
        teamSize: Number(form.teamSize),
        prizePool: Number(form.prizePool),
        maxParticipants: Number(form.maxParticipants),
        minParticipants: Number(form.minParticipants),
        serverRegion: form.serverRegion || undefined,
        scoringConfig: { killPoint: Number(form.killPoint), winBonus: Number(form.winBonus) },
        startsAt: form.startsAt || new Date(Date.now() + 7 * 86400_000).toISOString(),
        registrationOpensAt: form.registrationOpensAt || new Date().toISOString(),
        registrationClosesAt: form.registrationClosesAt || new Date(Date.now() + 6 * 86400_000).toISOString(),
      });
      push("Tournament created", "success");
      setCreateOpen(false);
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Could not create the tournament", "error"); }
    finally { setBusy(false); }
  };

  const filtered = useMemo(() => rows ?? [], [rows]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Search tournament name or code…" onSubmit={() => { setPage(1); void reload(); }} />
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-52">
          <option value="all">All statuses</option>
          {["draft", "published", "registration_open", "registration_closed", "live", "completed", "cancelled", "archived"].map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
        </Select>
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
        <Button size="sm" icon={<IconPlus size={13} />} onClick={() => setCreateOpen(true)}>New tournament</Button>
      </div>

      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Tournaments" subtitle={`${total} records`}>
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <>
            <DataTable
              rows={filtered}
              keyFor={(r) => r.id}
              empty="No tournaments match this filter"
              columns={[
                { key: "name", label: "Tournament", render: (r) => (
                  <span>
                    <Link href={`/tournaments/${r.slug}`} className="block font-display text-sm font-semibold text-white hover:text-rjnx-red">{r.name}</Link>
                    <span className="block font-mono text-[10px] text-rjnx-muted">{r.tournamentCode} · {r.gameName} · {r.mode}{r.isFeatured ? " · featured" : ""}</span>
                  </span>
                ) },
                { key: "starts", label: "Starts", render: (r) => <span className="text-xs text-rjnx-muted">{formatDateTime(r.startsAt)}<span className="block text-[10px]">{relativeTime(r.startsAt)}</span></span> },
                { key: "entries", label: "Entries", render: (r) => <span className="text-xs"><span className="font-display font-bold text-white">{r.approved}</span><span className="text-rjnx-muted">/{r.maxParticipants}</span>{r.pending ? <Badge tone="border-amber-500/40 bg-amber-500/10 text-amber-300" className="ml-2">{r.pending} pending</Badge> : null}</span>, className: "text-right" },
                { key: "prize", label: "Prize", render: (r) => <span className="font-display text-sm font-bold text-rjnx-gold">{r.prizePool ? `$${formatNumber(r.prizePool)}` : "Free"}</span>, className: "text-right" },
                { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
                { key: "actions", label: "Actions", render: (r) => (
                  <span className="flex flex-wrap justify-end gap-1.5">
                    {r.status === "draft" ? <Button size="sm" variant="outline" onClick={() => setTournamentStatus(r.id, "registration_open")}>Publish + open</Button> : null}
                    {r.status === "published" ? <Button size="sm" variant="outline" onClick={() => setTournamentStatus(r.id, "registration_open")}>Open registration</Button> : null}
                    {r.status === "registration_open" ? <Button size="sm" variant="outline" onClick={() => setTournamentStatus(r.id, "registration_closed")}>Close reg.</Button> : null}
                    {["registration_closed", "published"].includes(r.status) ? <Button size="sm" onClick={() => generate(r.id)}>Generate matches</Button> : null}
                    {r.status !== "live" && !["completed", "cancelled", "archived"].includes(r.status) ? <Button size="sm" variant="neon" onClick={() => setTournamentStatus(r.id, "live")}>Go live</Button> : null}
                    {r.status === "live" ? <Button size="sm" variant="outline" onClick={() => setTournamentStatus(r.id, "completed")}>Complete</Button> : null}
                    {!["cancelled", "archived"].includes(r.status) ? <Button size="sm" variant="ghost" onClick={() => setTournamentStatus(r.id, "cancelled")}>Cancel</Button> : null}
                    {r.status === "cancelled" || r.status === "completed" ? <Button size="sm" variant="ghost" onClick={() => setTournamentStatus(r.id, "archived")}>Archive</Button> : null}
                  </span>
                ), className: "text-right" },
              ]}
            />
            <Pagination page={page} limit={15} total={total} onChange={setPage} />
          </>
        )}
      </Panel>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create tournament"
        description="Drafts stay hidden until published. Registration windows are validated server side."
        size="lg"
        footer={<><Button variant="ghost" size="sm" onClick={() => setCreateOpen(false)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} disabled={!form.name || !form.gameId} onClick={create}>Create tournament</Button></>}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Name" required><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={160} placeholder="RJNX Savage Cup — Season 8" /></Field></div>
          <Field label="Game" required><Select value={form.gameId} onChange={(e) => setForm({ ...form, gameId: e.target.value })}>{(games ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select></Field>
          <Field label="Mode"><Select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>{["solo", "duo", "squad", "custom"].map((m) => <option key={m} value={m}>{m}</option>)}</Select></Field>
          <Field label="Team size"><Input type="number" min={1} value={form.teamSize} onChange={(e) => setForm({ ...form, teamSize: e.target.value })} /></Field>
          <Field label="Map"><Input value={form.mapName} onChange={(e) => setForm({ ...form, mapName: e.target.value })} placeholder="Erangel" /></Field>
          <Field label="Max participants"><Input type="number" min={2} value={form.maxParticipants} onChange={(e) => setForm({ ...form, maxParticipants: e.target.value })} /></Field>
          <Field label="Min participants"><Input type="number" min={2} value={form.minParticipants} onChange={(e) => setForm({ ...form, minParticipants: e.target.value })} /></Field>
          <Field label="Server region"><Input value={form.serverRegion} onChange={(e) => setForm({ ...form, serverRegion: e.target.value })} placeholder="Asia / India" /></Field>
          <Field label="Kill point"><Input type="number" min={0} value={form.killPoint} onChange={(e) => setForm({ ...form, killPoint: e.target.value })} /></Field>
          <Field label="Win bonus"><Input type="number" min={0} value={form.winBonus} onChange={(e) => setForm({ ...form, winBonus: e.target.value })} /></Field>
          <Field label="Prize pool (USD)"><Input type="number" min={0} value={form.prizePool} onChange={(e) => setForm({ ...form, prizePool: e.target.value })} /></Field>
          <Field label="Starts at"><Input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></Field>
          <Field label="Registration opens"><Input type="datetime-local" value={form.registrationOpensAt} onChange={(e) => setForm({ ...form, registrationOpensAt: e.target.value })} /></Field>
          <Field label="Registration closes"><Input type="datetime-local" value={form.registrationClosesAt} onChange={(e) => setForm({ ...form, registrationClosesAt: e.target.value })} /></Field>
          <Field label="Initial status"><Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{["draft", "published", "registration_open"].map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}</Select></Field>
          <Field label="Format"><Select value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })}>{["points_league", "single_elimination", "double_elimination", "round_robin"].map((f) => <option key={f} value={f}>{f.replace(/_/g, " ")}</option>)}</Select></Field>
          <Field label="Region"><Input value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Summary"><Input value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} maxLength={500} /></Field></div>
          <div className="sm:col-span-2"><Field label="Rules"><Textarea value={form.rules} onChange={(e) => setForm({ ...form, rules: e.target.value })} /></Field></div>
          <div className="sm:col-span-2"><Field label="Entry requirements"><Input value={form.entryRequirements} onChange={(e) => setForm({ ...form, entryRequirements: e.target.value })} /></Field></div>
          <label className="flex items-center gap-2 text-xs text-rjnx-muted"><input type="checkbox" checked={form.isFeatured} onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })} className="accent-rjnx-red" /> Featured on homepage</label>
          <label className="flex items-center gap-2 text-xs text-rjnx-muted"><input type="checkbox" checked={form.requiresApproval} onChange={(e) => setForm({ ...form, requiresApproval: e.target.checked })} className="accent-rjnx-red" /> Require staff approval</label>
        </div>
      </Modal>
    </div>
  );
}

/* ------------------------------ registrations ----------------------------- */

type RegistrationRow = { id: string; status: string; ign: string | null; gameUid: string | null; createdAt: string; email: string; username: string; playerId: string; rating: number; tournamentId: string; tournamentName: string; teamName: string | null; waitlistPosition: number | null };

function RegistrationsAdmin() {
  const { push } = useToast();
  const [status, setStatus] = useState("pending");
  const { rows, error, loading, reload } = useResource<RegistrationRow>(`/admin/registrations?status=${status === "all" ? "" : status}`, [status]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const review = async (id: string, decision: "approved" | "rejected" | "waitlisted") => {
    setBusyId(id);
    try {
      const row = (rows ?? []).find((r) => r.id === id);
      await api.post(`/tournaments/${row?.tournamentId}/registrations`, { registrationId: id, status: decision });
      push(`Registration ${decision}`, "success");
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Review failed", "error"); }
    finally { setBusyId(null); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs active={status as "pending"} onChange={(v) => setStatus(v)} tabs={[{ key: "pending" as const, label: "Pending" }, { key: "approved" as const, label: "Approved" }, { key: "waitlisted" as const, label: "Waitlist" }, { key: "rejected" as const, label: "Rejected" }, { key: "all" as const, label: "All" }]} />
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Registrations" subtitle="Approving promotes waitlisted players automatically when capacity frees up">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <DataTable
            rows={rows}
            keyFor={(r) => r.id}
            empty="No registrations in this state"
            columns={[
              { key: "player", label: "Player", render: (r) => (
                <span className="flex items-center gap-2.5">
                  <Avatar name={r.username} size={28} />
                  <span>
                    <Link href={`/admin/players`} className="block font-display text-sm font-semibold text-white hover:text-rjnx-red">{r.username}</Link>
                    <span className="block font-mono text-[10px] text-rjnx-muted">{r.playerId} · {r.email}</span>
                  </span>
                </span>
              ) },
              { key: "tournament", label: "Tournament", render: (r) => <span className="text-xs text-white">{r.tournamentName}{r.teamName ? <span className="block text-[10px] text-rjnx-muted">team {r.teamName}</span> : null}</span> },
              { key: "ign", label: "IGN / UID", render: (r) => <span className="font-mono text-[11px] text-rjnx-muted">{r.ign ?? "—"}<span className="block">{r.gameUid ?? ""}</span></span> },
              { key: "rating", label: "Rating", render: (r) => <span className="font-display text-sm font-bold text-rjnx-mint">{r.rating}</span>, className: "text-right" },
              { key: "when", label: "Applied", render: (r) => <span className="text-[11px] text-rjnx-muted">{relativeTime(r.createdAt)}{r.waitlistPosition ? <span className="block">waitlist #{r.waitlistPosition}</span> : null}</span> },
              { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
              { key: "actions", label: "Actions", render: (r) => (
                <span className="flex justify-end gap-1.5">
                  {r.status !== "approved" ? <Button size="sm" icon={<IconCheck size={12} />} loading={busyId === r.id} onClick={() => review(r.id, "approved")}>Approve</Button> : null}
                  {r.status === "pending" ? <Button size="sm" variant="outline" loading={busyId === r.id} onClick={() => review(r.id, "waitlisted")}>Waitlist</Button> : null}
                  {r.status !== "rejected" ? <Button size="sm" variant="danger" icon={<IconX size={12} />} loading={busyId === r.id} onClick={() => review(r.id, "rejected")}>Reject</Button> : null}
                </span>
              ), className: "text-right" },
            ]}
          />
        )}
      </Panel>
    </div>
  );
}

/* --------------------------------- matches -------------------------------- */

type MatchRow = { id: string; matchCode: string; name: string; stage: string; scheduledAt: string; status: string; resultStatus: string; roomReleasedAt: string | null; tournamentName: string | null; gameName: string | null; maxParticipants: number };

function MatchesAdmin() {
  const { push } = useToast();
  const [status, setStatus] = useState("all");
  const { rows, error, loading, reload } = useResource<MatchRow>(`/admin/matches?status=${status === "all" ? "" : status}&limit=30`, [status]);
  const [tournaments, setTournaments] = useState<Array<{ id: string; name: string; tournamentCode: string }> | null>(null);
  const [roomMatch, setRoomMatch] = useState<MatchRow | null>(null);
  const [assignMatch, setAssignMatch] = useState<MatchRow | null>(null);
  const [room, setRoom] = useState({ roomName: "", roomId: "", roomPassword: "" });
  const [roster, setRoster] = useState<Array<{ userId: string; username: string; ign: string | null; teamName: string | null; teamId: string | null }> | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<{ items: Array<{ id: string; name: string; tournamentCode: string }> }>("/admin/tournaments?limit=100")
      .then((r) => setTournaments(r.items))
      .catch(() => setTournaments([]));
  }, []);

  const openAssign = async (match: MatchRow) => {
    setAssignMatch(match);
    setSelected({});
    setRoster(null);
    try {
      const regs = await api.get<{ items: Array<{ userId: string; username: string; ign: string | null; teamName: string | null; status: string }> }>(`/admin/registrations?status=approved${match.tournamentName ? "" : ""}`);
      const filtered = regs.items;
      setRoster(filtered.map((r) => ({ userId: r.userId, username: r.username, ign: r.ign, teamName: r.teamName, teamId: null })));
    } catch {
      setRoster([]);
    }
  };

  const assign = async () => {
    if (!assignMatch) return;
    setBusy(true);
    try {
      const picks = (roster ?? []).filter((r) => selected[r.userId]);
      await api.post(`/matches/${assignMatch.id}/participants`, {
        participants: picks.map((p, i) => ({ slot: i + 1, userId: p.userId, teamId: p.teamId, ign: p.ign, seed: i + 1 })),
      });
      push(`${picks.length} competitor(s) assigned`, "success");
      setAssignMatch(null);
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Assignment failed", "error"); }
    finally { setBusy(false); }
  };

  const releaseRoom = async () => {
    if (!roomMatch) return;
    setBusy(true);
    try {
      const res = await api.post<{ notified: number }>(`/matches/${roomMatch.id}/room`, room);
      push(`Room released — ${res.notified} participant(s) notified`, "success");
      setRoomMatch(null);
      setRoom({ roomName: "", roomId: "", roomPassword: "" });
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Release failed", "error"); }
    finally { setBusy(false); }
  };

  const setStatusFor = async (match: MatchRow, next: string) => {
    try {
      await api.post(`/matches/${match.id}/status`, { status: next });
      push(`Match set to ${next}`, "success");
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Update failed", "error"); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-52">
          <option value="all">All statuses</option>
          {["scheduled", "live", "awaiting_results", "completed", "disputed", "cancelled"].map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
        </Select>
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
        <Link href="/admin/tournaments"><Button variant="outline" size="sm">Generate from tournament</Button></Link>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Matches" subtitle="Room credentials are never listed here — release them per match">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <DataTable
            rows={rows}
            keyFor={(r) => r.id}
            empty="No matches scheduled"
            columns={[
              { key: "match", label: "Match", render: (r) => (
                <span>
                  <Link href={`/matches/${r.id}`} className="block font-display text-sm font-semibold text-white hover:text-rjnx-red">{r.name}</Link>
                  <span className="block font-mono text-[10px] text-rjnx-muted">{r.matchCode} · {r.stage} · {r.tournamentName ?? "friendly"} · {r.gameName ?? ""}</span>
                </span>
              ) },
              { key: "when", label: "Scheduled", render: (r) => <span className="text-xs text-rjnx-muted">{formatDateTime(r.scheduledAt)}<span className="block text-[10px]">{relativeTime(r.scheduledAt)}</span></span> },
              { key: "room", label: "Room", render: (r) => (r.roomReleasedAt ? <Badge tone="border-emerald-500/40 bg-emerald-500/10 text-emerald-300">Released {relativeTime(r.roomReleasedAt)}</Badge> : <Badge>Sealed</Badge>) },
              { key: "result", label: "Result", render: (r) => <StatusPill status={r.resultStatus} label={r.resultStatus} /> },
              { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
              { key: "actions", label: "Actions", render: (r) => (
                <span className="flex flex-wrap justify-end gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => openAssign(r)}>Assign</Button>
                  <Button size="sm" onClick={() => { setRoomMatch(r); setRoom({ roomName: `RJNX ${r.matchCode}`, roomId: "", roomPassword: "" }); }}>Release room</Button>
                  {r.status === "scheduled" ? <Button size="sm" variant="neon" onClick={() => setStatusFor(r, "live")}>Start</Button> : null}
                  {r.status === "live" ? <Button size="sm" variant="outline" onClick={() => setStatusFor(r, "awaiting_results")}>Await results</Button> : null}
                  {r.status !== "cancelled" ? <Button size="sm" variant="ghost" onClick={() => setStatusFor(r, "cancelled")}>Cancel</Button> : null}
                </span>
              ), className: "text-right" },
            ]}
          />
        )}
      </Panel>

      <Modal open={Boolean(roomMatch)} onClose={() => setRoomMatch(null)} title={`Release room — ${roomMatch?.matchCode ?? ""}`} description="Participants are notified instantly. Credentials are stored privately and never appear in public payloads or audit logs." size="sm"
        footer={<><Button variant="ghost" size="sm" onClick={() => setRoomMatch(null)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} disabled={!room.roomId || !room.roomPassword} onClick={releaseRoom}>Release to participants</Button></>}>
        <div className="space-y-4">
          <Field label="Room name"><Input value={room.roomName} onChange={(e) => setRoom({ ...room, roomName: e.target.value })} /></Field>
          <Field label="Room ID" required><Input value={room.roomId} onChange={(e) => setRoom({ ...room, roomId: e.target.value })} placeholder="88421234" /></Field>
          <Field label="Room password" required><Input value={room.roomPassword} onChange={(e) => setRoom({ ...room, roomPassword: e.target.value })} placeholder="RJNX-SAVAGE" /></Field>
          <p className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-[11px] text-amber-200">Releasing also flips the match to LIVE and starts the clock.</p>
        </div>
      </Modal>

      <Modal open={Boolean(assignMatch)} onClose={() => setAssignMatch(null)} title={`Assign competitors — ${assignMatch?.matchCode ?? ""}`} description="Select approved registrations to seat in this lobby." size="lg"
        footer={<><Button variant="ghost" size="sm" onClick={() => setAssignMatch(null)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} disabled={Object.values(selected).filter(Boolean).length === 0} onClick={assign}>Assign {Object.values(selected).filter(Boolean).length} competitor(s)</Button></>}>
        {!roster ? <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div> : roster.length === 0 ? (
          <EmptyState title="No approved registrations" description="Approve registrations first, then generate or assign the lobby." />
        ) : (
          <ul className="max-h-[50vh] space-y-1.5 overflow-y-auto pr-1">
            {roster.map((r) => (
              <li key={r.userId}>
                <label className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 transition-colors ${selected[r.userId] ? "border-rjnx-red/50 bg-rjnx-red/10" : "border-rjnx-line bg-rjnx-black/40 hover:border-rjnx-line-2"}`}>
                  <input type="checkbox" className="accent-rjnx-red" checked={Boolean(selected[r.userId])} onChange={(e) => setSelected((s) => ({ ...s, [r.userId]: e.target.checked }))} />
                  <Avatar name={r.username} size={26} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-sm text-white">{r.username}</span>
                    <span className="block font-mono text-[10px] text-rjnx-muted">{r.ign ?? "—"}{r.teamName ? ` · ${r.teamName}` : ""}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </Modal>
      <span className="hidden">{tournaments?.length ?? 0}</span>
    </div>
  );
}

/* --------------------------------- results -------------------------------- */

type ResultRow = { id: string; status: string; submittedAs: string; createdAt: string; reviewedAt: string | null; publishedAt: string | null; summary: string | null; evidenceCount: number; matchId: string; matchName: string; matchCode: string; matchStatus: string; submittedBy: string | null };
type ResultDetail = {
  result: { id: string; status: string; scores: Array<{ slot: number; score: number; kills?: number; placement?: number | null; userId?: string | null; teamId?: string | null }>; summary: string | null; reviewNotes: string | null };
  participants: Array<{ slot: number; username: string | null; ign: string | null; score: number; kills: number; placement: number | null; userId: string | null }>;
  evidence: Array<{ id: string; fileName: string; mimeType: string; sizeBytes: number; createdAt: string }>;
  revisions: Array<{ id: string; revisionNumber: number; action: string; notes: string | null; createdAt: string; actorEmail: string | null; actorUsername: string | null }>;
};

function ResultsAdmin() {
  const { push } = useToast();
  const [status, setStatus] = useState("submitted");
  const { rows, error, loading, reload } = useResource<ResultRow>(`/admin/results?status=${status === "all" ? "" : status}&limit=30`, [status]);
  const [detail, setDetail] = useState<ResultDetail | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const openDetail = async (id: string) => {
    setDetailId(id);
    setDetail(null);
    setNotes("");
    try {
      const res = await api.get<ResultDetail>(`/results/${id}`);
      setDetail(res);
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Could not load the submission", "error");
      setDetailId(null);
    }
  };

  const act = async (decision: "verified" | "rejected" | "published") => {
    if (!detailId) return;
    setBusy(true);
    try {
      if (decision === "published") {
        await api.post(`/results/${detailId}/publish`, { notes: notes || undefined });
        push("Result published — leaderboard updated", "success");
      } else {
        await api.post(`/results/${detailId}/review`, { decision, notes: notes || undefined });
        push(`Result ${decision}`, "success");
      }
      setDetailId(null);
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Action failed", "error"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs active={status as "submitted"} onChange={setStatus} tabs={[{ key: "submitted" as const, label: "Awaiting review" }, { key: "verified" as const, label: "Verified" }, { key: "published" as const, label: "Published" }, { key: "rejected" as const, label: "Rejected" }, { key: "all" as const, label: "All" }]} />
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Verification queue" subtitle="Submission → evidence review → verify/reject → publish → leaderboard recompute">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <DataTable
            rows={rows}
            keyFor={(r) => r.id}
            empty="No submissions in this state"
            columns={[
              { key: "match", label: "Match", render: (r) => (
                <span>
                  <Link href={`/matches/${r.matchId}`} className="block font-display text-sm font-semibold text-white hover:text-rjnx-red">{r.matchName}</Link>
                  <span className="block font-mono text-[10px] text-rjnx-muted">{r.matchCode} · submitted by {r.submittedBy ?? "unknown"} ({r.submittedAs})</span>
                </span>
              ) },
              { key: "when", label: "Submitted", render: (r) => <span className="text-[11px] text-rjnx-muted">{relativeTime(r.createdAt)}</span> },
              { key: "evidence", label: "Evidence", render: (r) => <Badge tone={r.evidenceCount > 0 ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-amber-500/40 bg-amber-500/10 text-amber-300"}>{r.evidenceCount} file(s)</Badge>, className: "text-right" },
              { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
              { key: "actions", label: "Actions", render: (r) => <span className="flex justify-end"><Button size="sm" variant="outline" onClick={() => openDetail(r.id)}>Review</Button></span>, className: "text-right" },
            ]}
          />
        )}
      </Panel>

      <Modal open={Boolean(detailId)} onClose={() => setDetailId(null)} title="Result verification" description="Compare the submission against the evidence before deciding." size="xl"
        footer={
          detail?.result.status === "verified" ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setDetailId(null)} disabled={busy}>Close</Button>
              <Button size="sm" icon={<IconCheck size={13} />} loading={busy} onClick={() => act("published")}>Publish result</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" size="sm" onClick={() => setDetailId(null)} disabled={busy}>Close</Button>
              <Button variant="danger" size="sm" loading={busy} onClick={() => act("rejected")}>Reject</Button>
              <Button size="sm" icon={<IconShield size={13} />} loading={busy} onClick={() => act("verified")}>Verify</Button>
            </>
          )
        }>
        {!detail ? <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <div className="space-y-5">
            <div>
              <h4 className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-rjnx-red">Submitted scoreline</h4>
              <ul className="mt-2 space-y-1.5">
                {(detail.result.scores ?? []).map((s) => {
                  const p = detail.participants.find((x) => x.slot === s.slot);
                  return (
                    <li key={s.slot} className="flex items-center justify-between gap-3 rounded-lg border border-rjnx-line bg-rjnx-black/40 px-3 py-2 text-sm">
                      <span className="font-display text-xs text-rjnx-muted">#{s.placement ?? s.slot}</span>
                      <span className="flex-1 truncate text-white">{p?.username ?? p?.ign ?? `Slot ${s.slot}`}</span>
                      <span className="font-display font-bold text-rjnx-mint">{s.score} pts</span>
                      <span className="text-xs text-rjnx-muted">{s.kills ?? 0} kills</span>
                    </li>
                  );
                })}
              </ul>
              {detail.result.summary ? <p className="mt-3 rounded-lg border border-rjnx-line bg-rjnx-black/40 p-3 text-xs text-rjnx-muted">{detail.result.summary}</p> : null}
            </div>

            <div>
              <h4 className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-rjnx-red">Evidence ({detail.evidence.length})</h4>
              {detail.evidence.length === 0 ? (
                <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">No screenshots attached. You may still verify from referee logs, but rejecting is recommended.</p>
              ) : (
                <ul className="mt-2 grid gap-3 sm:grid-cols-2">
                  {detail.evidence.map((f) => (
                    <li key={f.id} className="overflow-hidden rounded-lg border border-rjnx-line bg-rjnx-black/40">
                      <img src={`/api/evidence/${f.id}`} alt={f.fileName} className="h-40 w-full object-cover" />
                      <span className="flex items-center justify-between gap-2 px-3 py-2 text-[11px] text-rjnx-muted">
                        <span className="truncate">{f.fileName}</span><span>{Math.round(f.sizeBytes / 1024)} KB</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h4 className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-rjnx-red">Revision history</h4>
              <ul className="mt-2 space-y-1.5">
                {detail.revisions.map((rev) => (
                  <li key={rev.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-rjnx-line bg-rjnx-black/30 px-3 py-2 text-xs">
                    <Badge>r{rev.revisionNumber}</Badge>
                    <span className="font-mono text-white">{rev.action}</span>
                    <span className="text-rjnx-muted">{rev.actorUsername ?? rev.actorEmail ?? "system"}</span>
                    <span className="ml-auto text-rjnx-muted">{formatDateTime(rev.createdAt)}</span>
                    {rev.notes ? <span className="w-full text-rjnx-muted/80">{rev.notes}</span> : null}
                  </li>
                ))}
              </ul>
            </div>

            <Field label="Reviewer notes" hint="Sent to the submitter and stored in the revision history">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Scoreboard screenshot matches referee log — approved." />
            </Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* --------------------------------- players -------------------------------- */

type PlayerRow = { userId: string; email: string; status: string; isVerified?: boolean; playerId: string; username: string; displayName: string | null; country: string | null; rating: number; wins: number; losses: number; matchesPlayed: number; globalRank: number | null; rankTier: string; teamName: string | null; createdAt: string; lastLoginAt: string | null; emailVerifiedAt: string | null; roles: string[] };
type Dossier = { user: { id: string; email: string; status: string; suspensionReason: string | null; createdAt: string; lastLoginAt: string | null }; profile: { playerId: string; rating: number; wins: number; losses: number; matchesPlayed: number; globalRank: number | null; gameUid: string | null }; roles: Array<{ key: string; name: string }>; registrations: Array<{ id: string; status: string; tournamentName: string; createdAt: string }>; matches: Array<{ id: string; name: string; matchCode: string; scheduledAt: string; status: string; score: number; placement: number | null }>; reports: Array<{ id: string; category: string; reason: string; status: string; createdAt: string }>; recentActivity: Array<{ id: string; action: string; createdAt: string; severity: string }> };

function PlayersAdmin({ currentUserId }: { currentUserId: string }) {
  const { push } = useToast();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const { rows, total, error, loading, reload } = useResource<PlayerRow>(`/admin/players?q=${encodeURIComponent(q)}&status=${status === "all" ? "" : status}&page=${page}&limit=15`, [q, status, page]);
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [dossierFor, setDossierFor] = useState<PlayerRow | null>(null);
  const [suspendFor, setSuspendFor] = useState<PlayerRow | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const openDossier = async (player: PlayerRow) => {
    setDossierFor(player);
    setDossier(null);
    try {
      setDossier(await api.get<Dossier>(`/admin/players/${player.userId}`));
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Could not load the dossier", "error"); setDossierFor(null); }
  };

  const verify = async (player: PlayerRow) => {
    try {
      await api.patch(`/admin/verify/${player.userId}`, { verified: !player.isVerified });
      push(player.isVerified ? `${player.username} unverified` : `${player.username} verified`, "success");
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Verification failed", "error"); }
  };

  const ban = async (player: PlayerRow) => {
    try {
      await api.patch(`/admin/players/${player.userId}`, { status: "banned", suspensionReason: "Permanent ban — competition integrity violation" });
      push(`${player.username} banned — sessions revoked`, "success");
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Ban failed", "error"); }
  };

  const toggleSuspension = async (player: PlayerRow, next: "suspended" | "active") => {
    setBusy(true);
    try {
      await api.patch(`/admin/players/${player.userId}`, { status: next, suspensionReason: next === "suspended" ? reason || "Violation of competition rules" : null });
      push(next === "suspended" ? `${player.username} suspended — sessions revoked` : `${player.username} reinstated`, "success");
      setSuspendFor(null);
      setReason("");
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Action failed", "error"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Search email, username, player ID or IGN…" onSubmit={() => { setPage(1); void reload(); }} />
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-44">
          <option value="all">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="banned">Banned</option>
        </Select>
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Players" subtitle={`${total} accounts`}>
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <>
            <DataTable
              rows={rows}
              keyFor={(r) => r.userId}
              empty="No players match this search"
              columns={[
                { key: "player", label: "Player", render: (r) => (
                  <span className="flex items-center gap-2.5">
                    <Avatar name={r.username} size={30} />
                    <span>
                      <span className="block font-display text-sm font-semibold text-white">{r.username}{r.userId === currentUserId ? <span className="ml-2 text-[10px] uppercase text-rjnx-red">you</span> : null}</span>
                      <span className="block font-mono text-[10px] text-rjnx-muted">{r.playerId} · {r.email}</span>
                    </span>
                  </span>
                ) },
                { key: "roles", label: "Roles", render: (r) => <span className="flex flex-wrap gap-1">{r.roles.map((role) => <Badge key={role} tone={role === "player" ? undefined : "border-rjnx-red/40 bg-rjnx-red/10 text-rjnx-red"}>{role.replace("_", " ")}</Badge>)}</span> },
                { key: "stats", label: "Record", render: (r) => <span className="text-xs text-white">{r.wins}W-{r.losses}L<span className="block text-[10px] text-rjnx-muted">{r.rating} · {r.rankTier}{r.globalRank ? ` · #${r.globalRank}` : ""}</span></span>, className: "text-right" },
                { key: "team", label: "Team", render: (r) => <span className="text-xs text-rjnx-muted">{r.teamName ?? "—"}</span> },
                { key: "status", label: "Status", render: (r) => <span className="flex flex-col items-end gap-1"><StatusPill status={r.status === "banned" ? "rejected" : r.status} label={r.status} />{r.emailVerifiedAt ? <Badge tone="border-rjnx-success/40 bg-rjnx-success/10 text-rjnx-success">email verified</Badge> : <Badge tone="border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold">email pending</Badge>}{r.isVerified ? <Badge tone="border-rjnx-pink/40 bg-rjnx-pink/10 text-rjnx-pink">player verified</Badge> : null}</span>, className: "text-right" },
                { key: "actions", label: "Actions", render: (r) => (
                  <span className="flex flex-wrap justify-end gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => openDossier(r)}>Dossier</Button>
                    <Button size="sm" variant="ghost" onClick={() => verify(r)}>{r.isVerified ? "Unverify" : "Verify"}</Button>
                    {r.status === "active" ? (
                      <>
                        <Button size="sm" variant="danger" disabled={r.userId === currentUserId} onClick={() => { setSuspendFor(r); setReason(""); }}>Suspend</Button>
                        <Button size="sm" variant="danger" disabled={r.userId === currentUserId} onClick={() => ban(r)}>Ban</Button>
                      </>
                    ) : (
                      <Button size="sm" onClick={() => toggleSuspension(r, "active")}>Restore</Button>
                    )}
                  </span>
                ), className: "text-right" },
              ]}
            />
            <Pagination page={page} limit={15} total={total} onChange={setPage} />
          </>
        )}
      </Panel>

      <Modal open={Boolean(dossierFor)} onClose={() => setDossierFor(null)} title={`Player dossier — ${dossierFor?.username ?? ""}`} size="lg"
        footer={<Button variant="ghost" size="sm" onClick={() => setDossierFor(null)}>Close</Button>}>
        {!dossier ? <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-rjnx-line bg-rjnx-black/40 p-3"><p className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Email</p><p className="mt-1 truncate text-sm text-white">{dossier.user.email}</p></div>
              <div className="rounded-lg border border-rjnx-line bg-rjnx-black/40 p-3"><p className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Status</p><p className="mt-1 text-sm text-white">{dossier.user.status}{dossier.user.suspensionReason ? ` — ${dossier.user.suspensionReason}` : ""}</p></div>
              <div className="rounded-lg border border-rjnx-line bg-rjnx-black/40 p-3"><p className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Last login</p><p className="mt-1 text-sm text-white">{dossier.user.lastLoginAt ? relativeTime(dossier.user.lastLoginAt) : "never"}</p></div>
            </div>
            <div>
              <h4 className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-rjnx-red">Tournament history</h4>
              <ul className="mt-2 space-y-1.5">
                {dossier.registrations.length === 0 ? <li className="text-xs text-rjnx-muted">No registrations.</li> : dossier.registrations.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 rounded-lg border border-rjnx-line bg-rjnx-black/30 px-3 py-2 text-xs">
                    <span className="truncate text-white">{r.tournamentName}</span><StatusPill status={r.status} /><span className="text-rjnx-muted">{relativeTime(r.createdAt)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-rjnx-red">Match activity</h4>
              <ul className="mt-2 space-y-1.5">
                {dossier.matches.length === 0 ? <li className="text-xs text-rjnx-muted">No matches played.</li> : dossier.matches.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 rounded-lg border border-rjnx-line bg-rjnx-black/30 px-3 py-2 text-xs">
                    <Link href={`/matches/${m.id}`} className="truncate text-white hover:text-rjnx-red">{m.name}</Link>
                    <span className="text-rjnx-muted">{m.score} pts · #{m.placement ?? "—"}</span><StatusPill status={m.status} />
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <h4 className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-rjnx-red">Reports</h4>
                <ul className="mt-2 space-y-1.5">
                  {dossier.reports.length === 0 ? <li className="text-xs text-rjnx-muted">Clean record.</li> : dossier.reports.map((r) => (
                    <li key={r.id} className="rounded-lg border border-rjnx-line bg-rjnx-black/30 px-3 py-2 text-xs">
                      <span className="text-white">{r.category}: {r.reason}</span><span className="mt-1 block text-rjnx-muted">{r.status} · {relativeTime(r.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-rjnx-red">Recent actions</h4>
                <ul className="mt-2 space-y-1.5">
                  {dossier.recentActivity.length === 0 ? <li className="text-xs text-rjnx-muted">No audit entries.</li> : dossier.recentActivity.slice(0, 6).map((a) => (
                    <li key={a.id} className="rounded-lg border border-rjnx-line bg-rjnx-black/30 px-3 py-2 font-mono text-[11px] text-rjnx-muted">{a.action} · {relativeTime(a.createdAt)}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog open={Boolean(suspendFor)} title={`Suspend ${suspendFor?.username ?? ""}?`} message="All sessions are revoked immediately, an email is queued and the player cannot register or compete until reinstated." confirmLabel="Suspend account" loading={busy}
        onConfirm={() => suspendFor && toggleSuspension(suspendFor, "suspended")} onCancel={() => setSuspendFor(null)} />
      <Modal open={Boolean(suspendFor)} onClose={() => setSuspendFor(null)} title="Suspension reason" size="sm"
        footer={<><Button variant="ghost" size="sm" onClick={() => setSuspendFor(null)}>Cancel</Button><Button variant="danger" size="sm" loading={busy} onClick={() => suspendFor && toggleSuspension(suspendFor, "suspended")}>Confirm suspension</Button></>}>
        <Field label="Reason" required hint="Sent to the player and stored on the account">
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Result falsification in RJNX-M-0004" />
        </Field>
      </Modal>
    </div>
  );
}

/* ---------------------------------- teams --------------------------------- */

type TeamRow = { id: string; teamCode: string; name: string; tag: string | null; status: string; captainName: string | null; rating: number; wins: number; losses: number; matchesPlayed: number; createdAt: string };

function TeamsAdmin() {
  const { push } = useToast();
  const [q, setQ] = useState("");
  const { rows, error, loading, reload } = useResource<TeamRow>(`/admin/teams?limit=50`, []);
  const [busyId, setBusyId] = useState<string | null>(null);

  const moderate = async (team: TeamRow, status: "active" | "suspended" | "disbanded") => {
    setBusyId(team.id);
    try {
      await api.patch(`/admin/teams/${team.id}`, { status });
      push(`${team.name} → ${status}`, "success");
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Moderation failed", "error"); }
    finally { setBusyId(null); }
  };

  const filtered = useMemo(() => (rows ?? []).filter((t) => !q || t.name.toLowerCase().includes(q.toLowerCase()) || (t.tag ?? "").toLowerCase().includes(q.toLowerCase())), [rows, q]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Filter loaded teams…" />
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Teams" subtitle="Suspension blocks the roster from entering team events">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <DataTable rows={filtered} keyFor={(r) => r.id} empty="No teams registered"
            columns={[
              { key: "team", label: "Team", render: (r) => (
                <span className="flex items-center gap-2.5"><Avatar name={r.name} size={30} />
                  <span><Link href={`/teams/${r.id}`} className="block font-display text-sm font-semibold text-white hover:text-rjnx-red">{r.name}</Link>
                  <span className="block font-mono text-[10px] text-rjnx-muted">{r.teamCode}{r.tag ? ` · [${r.tag}]` : ""}</span></span>
                </span>
              ) },
              { key: "captain", label: "Captain", render: (r) => <span className="text-xs text-rjnx-muted">{r.captainName ?? "—"}</span> },
              { key: "record", label: "Record", render: (r) => <span className="text-xs text-white">{r.wins}W-{r.losses}L<span className="block text-[10px] text-rjnx-muted">{r.rating} rating · {r.matchesPlayed} matches</span></span>, className: "text-right" },
              { key: "created", label: "Created", render: (r) => <span className="text-[11px] text-rjnx-muted">{relativeTime(r.createdAt)}</span> },
              { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
              { key: "actions", label: "Actions", render: (r) => (
                <span className="flex flex-wrap justify-end gap-1.5">
                  {r.status !== "active" ? <Button size="sm" loading={busyId === r.id} onClick={() => moderate(r, "active")}>Reinstate</Button> : null}
                  {r.status === "active" ? <Button size="sm" variant="danger" loading={busyId === r.id} onClick={() => moderate(r, "suspended")}>Suspend</Button> : null}
                  {r.status !== "disbanded" ? <Button size="sm" variant="ghost" loading={busyId === r.id} onClick={() => moderate(r, "disbanded")}>Disband</Button> : null}
                </span>
              ), className: "text-right" },
            ]} />
        )}
      </Panel>
    </div>
  );
}

/* --------------------------------- disputes ------------------------------- */

type DisputeRow = { id: string; reason: string; details: string; status: string; createdAt: string; resolution: string | null; matchId: string; matchName: string; raisedBy: string | null };

function DisputesAdmin() {
  const { push } = useToast();
  const { rows, error, loading, reload } = useResource<DisputeRow>("/admin/disputes", []);
  const [target, setTarget] = useState<DisputeRow | null>(null);
  const [status, setStatus] = useState("investigating");
  const [resolution, setResolution] = useState("");
  const [busy, setBusy] = useState(false);

  const resolve = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await api.post(`/admin/disputes/${target.id}`, { status, resolution });
      push(`Dispute ${status}${status === "overturned" ? " — result rejected, match reopened" : ""}`, "success");
      setTarget(null);
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Resolution failed", "error"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Disputes" subtitle="Overturning rejects the current result and reopens the match for a corrected submission">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <DataTable rows={rows} keyFor={(r) => r.id} empty="No disputes filed"
            columns={[
              { key: "match", label: "Match", render: (r) => (<span><Link href={`/matches/${r.matchId}`} className="block font-display text-sm font-semibold text-white hover:text-rjnx-red">{r.matchName}</Link><span className="block text-[10px] text-rjnx-muted">raised by {r.raisedBy ?? "unknown"} · {relativeTime(r.createdAt)}</span></span>) },
              { key: "reason", label: "Reason", render: (r) => <Badge tone="border-amber-500/40 bg-amber-500/10 text-amber-300">{r.reason.replace(/_/g, " ")}</Badge> },
              { key: "details", label: "Details", render: (r) => <span className="line-clamp-2 max-w-md text-xs text-rjnx-muted">{r.details}</span> },
              { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
              { key: "actions", label: "Actions", render: (r) => <span className="flex justify-end"><Button size="sm" variant="outline" onClick={() => { setTarget(r); setStatus(r.status === "open" ? "investigating" : r.status); setResolution(r.resolution ?? ""); }}>Resolve</Button></span>, className: "text-right" },
            ]} />
        )}
      </Panel>

      <Modal open={Boolean(target)} onClose={() => setTarget(null)} title="Resolve dispute" size="md"
        footer={<><Button variant="ghost" size="sm" onClick={() => setTarget(null)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} disabled={resolution.trim().length < 3} onClick={resolve}>Save resolution</Button></>}>
        {target ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-rjnx-line bg-rjnx-black/40 p-3 text-xs text-rjnx-muted">
              <p className="font-display text-sm font-semibold text-white">{target.matchName}</p>
              <p className="mt-1">{target.reason.replace(/_/g, " ")} — raised by {target.raisedBy ?? "unknown"} {relativeTime(target.createdAt)}</p>
              <p className="mt-2 text-white/80">{target.details}</p>
            </div>
            <Field label="Decision">
              <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="investigating">Investigating</option><option value="upheld">Uphold result</option><option value="overturned">Overturn result</option><option value="closed">Close without action</option>
              </Select>
            </Field>
            <Field label="Resolution notes" required hint="Shared with the player who filed the dispute"><Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} /></Field>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

/* --------------------------------- reports -------------------------------- */

type ReportRow = { id: string; category: string; reason: string; details: string | null; status: string; createdAt: string; resolution: string | null; targetUsername: string | null; targetUserId: string | null };

function ReportsAdmin() {
  const { push } = useToast();
  const { rows, error, loading, reload } = useResource<ReportRow>("/admin/reports", []);
  const [target, setTarget] = useState<ReportRow | null>(null);
  const [status, setStatus] = useState("under_review");
  const [resolution, setResolution] = useState("");
  const [suspend, setSuspend] = useState(false);
  const [busy, setBusy] = useState(false);

  const resolve = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await api.post(`/admin/reports/${target.id}`, { status, resolution, suspendTarget: suspend });
      push(`Report ${status}${suspend ? " — target suspended" : ""}`, "success");
      setTarget(null);
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Resolution failed", "error"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Player reports" subtitle="Filed by competitors from public profiles and match pages">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <DataTable rows={rows} keyFor={(r) => r.id} empty="No reports — the community is behaving"
            columns={[
              { key: "target", label: "Target", render: (r) => <span className="font-display text-sm font-semibold text-white">{r.targetUsername ?? "—"}</span> },
              { key: "category", label: "Category", render: (r) => <Badge tone="border-red-500/40 bg-red-500/10 text-red-300">{r.category}</Badge> },
              { key: "reason", label: "Reason", render: (r) => <span className="text-xs text-white">{r.reason}{r.details ? <span className="block line-clamp-2 text-[11px] text-rjnx-muted">{r.details}</span> : null}</span> },
              { key: "created", label: "Filed", render: (r) => <span className="text-[11px] text-rjnx-muted">{relativeTime(r.createdAt)}</span> },
              { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
              { key: "actions", label: "Actions", render: (r) => <span className="flex justify-end"><Button size="sm" variant="outline" onClick={() => { setTarget(r); setStatus(r.status === "open" ? "under_review" : r.status); setResolution(r.resolution ?? ""); setSuspend(false); }}>Handle</Button></span>, className: "text-right" },
            ]} />
        )}
      </Panel>

      <Modal open={Boolean(target)} onClose={() => setTarget(null)} title="Handle report" size="md"
        footer={<><Button variant="ghost" size="sm" onClick={() => setTarget(null)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} disabled={resolution.trim().length < 3} onClick={resolve}>Save decision</Button></>}>
        {target ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-rjnx-line bg-rjnx-black/40 p-3 text-xs text-rjnx-muted">
              <p className="font-display text-sm font-semibold text-white">{target.targetUsername ?? "Unknown player"} — {target.category}</p>
              <p className="mt-1 text-white/80">{target.reason}</p>
              {target.details ? <p className="mt-2 text-rjnx-muted">{target.details}</p> : null}
            </div>
            <Field label="Status">
              <Select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="under_review">Under review</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option>
              </Select>
            </Field>
            <Field label="Resolution" required><Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} /></Field>
            <label className="flex items-center gap-2 text-xs text-rjnx-muted">
              <input type="checkbox" className="accent-rjnx-red" checked={suspend} onChange={(e) => setSuspend(e.target.checked)} />
              Also suspend the reported account (requires player.suspend permission)
            </label>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

/* --------------------------------- content -------------------------------- */

type NewsRow = { id: string; title: string; slug: string; status: string; publishedAt: string; views: number; authorName: string };
type BannerRow = { id: string; title: string; subtitle: string | null; linkUrl: string | null; ctaLabel: string | null; position: number; isActive: boolean };
type FaqRow = { id: string; question: string; answer: string; category: string; sortOrder: number; isActive: boolean };
type PageRow = { slug: string; title: string; body: string; status: string; updatedAt: string };

function ContentAdmin() {
  const { push } = useToast();
  const [tab, setTab] = useState<"news" | "banners" | "faqs" | "pages">("news");
  const news = useResource<NewsRow>("/admin/content/news", [tab]);
  const banners = useResource<BannerRow>("/admin/content/banners", [tab]);
  const faqs = useResource<FaqRow>("/admin/content/faqs", [tab]);
  const pageList = useResource<PageRow>("/admin/content/pages", [tab]);

  const [newsForm, setNewsForm] = useState({ title: "", excerpt: "", body: "", authorName: "RJNX Media", status: "published" });
  const [bannerForm, setBannerForm] = useState({ title: "", subtitle: "", linkUrl: "/tournaments", ctaLabel: "Register", position: "0", isActive: true });
  const [faqForm, setFaqForm] = useState({ question: "", answer: "", category: "general" });
  const [pageForm, setPageForm] = useState<PageRow | null>(null);
  const [modal, setModal] = useState<null | "news" | "banner" | "faq" | "page">(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | { entity: string; id: string; label: string }>(null);

  const save = async () => {
    setBusy(true);
    try {
      if (modal === "news") { await api.post("/admin/content/news", newsForm); push("Article published", "success"); void news.reload(); }
      if (modal === "banner") { await api.post("/admin/content/banners", { ...bannerForm, position: Number(bannerForm.position) }); push("Banner saved", "success"); void banners.reload(); }
      if (modal === "faq") { await api.post("/admin/content/faqs", { ...faqForm, sortOrder: 0, isActive: true }); push("FAQ saved", "success"); void faqs.reload(); }
      if (modal === "page" && pageForm) { await api.post("/admin/content/pages", pageForm); push("Page saved", "success"); void pageList.reload(); }
      setModal(null);
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Save failed", "error"); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      await api.del(`/admin/content/${confirm.entity}/${confirm.id}`);
      push(`${confirm.label} deleted`, "success");
      if (confirm.entity === "news") void news.reload();
      if (confirm.entity === "banners") void banners.reload();
      if (confirm.entity === "faqs") void faqs.reload();
      if (confirm.entity === "pages") void pageList.reload();
      setConfirm(null);
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Delete failed", "error"); }
    finally { setBusy(false); }
  };

  const toggle = async (entity: "news" | "banners" | "faqs", id: string, patch: Record<string, unknown>, reloadFn: () => void) => {
    try {
      await api.patch(`/admin/content/${entity}/${id}`, patch);
      push("Updated", "success");
      reloadFn();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Update failed", "error"); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs active={tab} onChange={setTab} tabs={[{ key: "news" as const, label: "News" }, { key: "banners" as const, label: "Homepage banners" }, { key: "faqs" as const, label: "FAQs" }, { key: "pages" as const, label: "Static pages" }]} />
        <Button size="sm" icon={<IconPlus size={13} />} onClick={() => {
          if (tab === "news") { setNewsForm({ title: "", excerpt: "", body: "", authorName: "RJNX Media", status: "published" }); setModal("news"); }
          if (tab === "banners") { setBannerForm({ title: "", subtitle: "", linkUrl: "/tournaments", ctaLabel: "Register", position: "0", isActive: true }); setModal("banner"); }
          if (tab === "faqs") { setFaqForm({ question: "", answer: "", category: "general" }); setModal("faq"); }
          if (tab === "pages") { setPageForm({ slug: "", title: "", body: "", status: "published", updatedAt: new Date().toISOString() }); setModal("page"); }
        }}>New {tab === "faqs" ? "FAQ" : tab === "pages" ? "page" : tab === "news" ? "article" : "banner"}</Button>
      </div>

      {tab === "news" ? (
        <Panel title="News articles" subtitle="Published articles power /news and the mobile news feed">
          {news.error ? <ErrorState message={news.error} onRetry={news.reload} /> : !news.rows ? <div className="space-y-2 p-5">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
            <DataTable rows={news.rows} keyFor={(r) => r.id} empty="No articles yet"
              columns={[
                { key: "title", label: "Article", render: (r) => (<span><Link href={`/news/${r.slug}`} className="block font-display text-sm font-semibold text-white hover:text-rjnx-red">{r.title}</Link><span className="block font-mono text-[10px] text-rjnx-muted">/{r.slug} · {r.authorName}</span></span>) },
                { key: "published", label: "Published", render: (r) => <span className="text-[11px] text-rjnx-muted">{relativeTime(r.publishedAt)}</span> },
                { key: "views", label: "Views", render: (r) => <span className="text-xs text-white">{formatNumber(r.views)}</span>, className: "text-right" },
                { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
                { key: "actions", label: "Actions", render: (r) => (
                  <span className="flex justify-end gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => toggle("news", r.id, { status: r.status === "published" ? "draft" : "published" }, news.reload)}>{r.status === "published" ? "Unpublish" : "Publish"}</Button>
                    <Button size="sm" variant="danger" onClick={() => setConfirm({ entity: "news", id: r.id, label: r.title })}>Delete</Button>
                  </span>
                ), className: "text-right" },
              ]} />
          )}
        </Panel>
      ) : null}

      {tab === "banners" ? (
        <Panel title="Homepage banners" subtitle="Rotating hero promotions on the landing page">
          {!banners.rows ? <div className="space-y-2 p-5">{Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
            <DataTable rows={banners.rows} keyFor={(r) => r.id} empty="No banners configured"
              columns={[
                { key: "title", label: "Banner", render: (r) => (<span><span className="block font-display text-sm font-semibold text-white">{r.title}</span><span className="block text-[11px] text-rjnx-muted">{r.subtitle ?? ""}</span></span>) },
                { key: "link", label: "Link", render: (r) => <span className="font-mono text-[11px] text-rjnx-muted">{r.linkUrl ?? "—"} {r.ctaLabel ? `· ${r.ctaLabel}` : ""}</span> },
                { key: "position", label: "Order", render: (r) => <span className="text-xs text-white">{r.position}</span>, className: "text-right" },
                { key: "active", label: "Active", render: (r) => <StatusPill status={r.isActive ? "active" : "draft"} label={r.isActive ? "Live" : "Hidden"} /> },
                { key: "actions", label: "Actions", render: (r) => (
                  <span className="flex justify-end gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => toggle("banners", r.id, { isActive: !r.isActive }, banners.reload)}>{r.isActive ? "Hide" : "Show"}</Button>
                    <Button size="sm" variant="danger" onClick={() => setConfirm({ entity: "banners", id: r.id, label: r.title })}>Delete</Button>
                  </span>
                ), className: "text-right" },
              ]} />
          )}
        </Panel>
      ) : null}

      {tab === "faqs" ? (
        <Panel title="FAQs" subtitle="Rendered on the homepage and /info/faq">
          {!faqs.rows ? <div className="space-y-2 p-5">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
            <DataTable rows={faqs.rows} keyFor={(r) => r.id} empty="No FAQs yet"
              columns={[
                { key: "q", label: "Question", render: (r) => (<span><span className="block font-display text-sm font-semibold text-white">{r.question}</span><span className="block line-clamp-1 text-[11px] text-rjnx-muted">{r.answer}</span></span>) },
                { key: "category", label: "Category", render: (r) => <Badge>{r.category}</Badge> },
                { key: "active", label: "Active", render: (r) => <StatusPill status={r.isActive ? "active" : "draft"} label={r.isActive ? "Visible" : "Hidden"} /> },
                { key: "actions", label: "Actions", render: (r) => (
                  <span className="flex justify-end gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => toggle("faqs", r.id, { isActive: !r.isActive }, faqs.reload)}>{r.isActive ? "Hide" : "Show"}</Button>
                    <Button size="sm" variant="danger" onClick={() => setConfirm({ entity: "faqs", id: r.id, label: r.question })}>Delete</Button>
                  </span>
                ), className: "text-right" },
              ]} />
          )}
        </Panel>
      ) : null}

      {tab === "pages" ? (
        <Panel title="Static pages" subtitle="About, rules, privacy, terms and contact — rendered at /info/<slug>">
          {!pageList.rows ? <div className="space-y-2 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
            <DataTable rows={pageList.rows} keyFor={(r) => r.slug} empty="No pages"
              columns={[
                { key: "title", label: "Page", render: (r) => (<span><Link href={`/info/${r.slug}`} className="block font-display text-sm font-semibold text-white hover:text-rjnx-red">{r.title}</Link><span className="block font-mono text-[10px] text-rjnx-muted">/info/{r.slug}</span></span>) },
                { key: "updated", label: "Updated", render: (r) => <span className="text-[11px] text-rjnx-muted">{relativeTime(r.updatedAt)}</span> },
                { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
                { key: "actions", label: "Actions", render: (r) => (
                  <span className="flex justify-end gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => { setPageForm({ ...r }); setModal("page"); }}>Edit</Button>
                    <Button size="sm" variant="danger" onClick={() => setConfirm({ entity: "pages", id: r.slug, label: r.title })}>Delete</Button>
                  </span>
                ), className: "text-right" },
              ]} />
          )}
        </Panel>
      ) : null}

      <Modal open={modal === "news"} onClose={() => setModal(null)} title="Publish an article" size="lg"
        footer={<><Button variant="ghost" size="sm" onClick={() => setModal(null)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} disabled={!newsForm.title || !newsForm.body} onClick={save}>Publish</Button></>}>
        <div className="space-y-4">
          <Field label="Title" required><Input value={newsForm.title} onChange={(e) => setNewsForm({ ...newsForm, title: e.target.value })} maxLength={220} /></Field>
          <Field label="Excerpt"><Input value={newsForm.excerpt} onChange={(e) => setNewsForm({ ...newsForm, excerpt: e.target.value })} maxLength={500} /></Field>
          <Field label="Author"><Input value={newsForm.authorName} onChange={(e) => setNewsForm({ ...newsForm, authorName: e.target.value })} /></Field>
          <Field label="Body" required hint="Blank lines become paragraphs"><Textarea value={newsForm.body} onChange={(e) => setNewsForm({ ...newsForm, body: e.target.value })} className="min-h-[220px]" /></Field>
          <Field label="Status"><Select value={newsForm.status} onChange={(e) => setNewsForm({ ...newsForm, status: e.target.value })}><option value="published">Published</option><option value="draft">Draft</option></Select></Field>
        </div>
      </Modal>

      <Modal open={modal === "banner"} onClose={() => setModal(null)} title="Homepage banner" size="md"
        footer={<><Button variant="ghost" size="sm" onClick={() => setModal(null)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} disabled={!bannerForm.title} onClick={save}>Save banner</Button></>}>
        <div className="space-y-4">
          <Field label="Title" required><Input value={bannerForm.title} onChange={(e) => setBannerForm({ ...bannerForm, title: e.target.value })} /></Field>
          <Field label="Subtitle"><Input value={bannerForm.subtitle} onChange={(e) => setBannerForm({ ...bannerForm, subtitle: e.target.value })} /></Field>
          <Field label="Link URL"><Input value={bannerForm.linkUrl} onChange={(e) => setBannerForm({ ...bannerForm, linkUrl: e.target.value })} /></Field>
          <Field label="CTA label"><Input value={bannerForm.ctaLabel} onChange={(e) => setBannerForm({ ...bannerForm, ctaLabel: e.target.value })} /></Field>
          <Field label="Position"><Input type="number" min={0} value={bannerForm.position} onChange={(e) => setBannerForm({ ...bannerForm, position: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-xs text-rjnx-muted"><input type="checkbox" className="accent-rjnx-red" checked={bannerForm.isActive} onChange={(e) => setBannerForm({ ...bannerForm, isActive: e.target.checked })} /> Active immediately</label>
        </div>
      </Modal>

      <Modal open={modal === "faq"} onClose={() => setModal(null)} title="FAQ entry" size="md"
        footer={<><Button variant="ghost" size="sm" onClick={() => setModal(null)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} disabled={!faqForm.question || !faqForm.answer} onClick={save}>Save FAQ</Button></>}>
        <div className="space-y-4">
          <Field label="Question" required><Input value={faqForm.question} onChange={(e) => setFaqForm({ ...faqForm, question: e.target.value })} /></Field>
          <Field label="Answer" required><Textarea value={faqForm.answer} onChange={(e) => setFaqForm({ ...faqForm, answer: e.target.value })} /></Field>
          <Field label="Category"><Input value={faqForm.category} onChange={(e) => setFaqForm({ ...faqForm, category: e.target.value })} /></Field>
        </div>
      </Modal>

      <Modal open={modal === "page"} onClose={() => setModal(null)} title={pageForm?.slug ? `Edit /info/${pageForm.slug}` : "New static page"} size="lg"
        footer={<><Button variant="ghost" size="sm" onClick={() => setModal(null)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} disabled={!pageForm?.slug || !pageForm?.title || !pageForm?.body} onClick={save}>Save page</Button></>}>
        {pageForm ? (
          <div className="space-y-4">
            <Field label="Slug" required hint="about, rules, privacy, terms, contact…"><Input value={pageForm.slug} onChange={(e) => setPageForm({ ...pageForm, slug: e.target.value })} disabled={Boolean(pageForm.updatedAt)} /></Field>
            <Field label="Title" required><Input value={pageForm.title} onChange={(e) => setPageForm({ ...pageForm, title: e.target.value })} /></Field>
            <Field label="Body" required><Textarea value={pageForm.body} onChange={(e) => setPageForm({ ...pageForm, body: e.target.value })} className="min-h-[240px]" /></Field>
            <Field label="Status"><Select value={pageForm.status} onChange={(e) => setPageForm({ ...pageForm, status: e.target.value })}><option value="published">Published</option><option value="draft">Draft</option></Select></Field>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog open={Boolean(confirm)} title={`Delete ${confirm?.label ?? ""}?`} message="This removes the record permanently. Audit logging records the deletion." confirmLabel="Delete" loading={busy} onConfirm={remove} onCancel={() => setConfirm(null)} />
    </div>
  );
}

/* ------------------------------- announcements ---------------------------- */

type AnnouncementRow = { id: string; title: string; body: string; category: string; priority: string; audience: string; status: string; isPinned: boolean; publishedAt: string; notifyUsers: boolean };

function AnnouncementsAdmin() {
  const { push } = useToast();
  const { rows, error, loading, reload } = useResource<AnnouncementRow>("/admin/content/announcements", []);
  const [form, setForm] = useState({ title: "", body: "", category: "general", priority: "normal", audience: "all", status: "published", isPinned: false, notifyUsers: true });
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<AnnouncementRow | null>(null);

  const send = async () => {
    setBusy(true);
    try {
      const res = await api.post<{ notified: number }>("/admin/broadcast", form);
      push(`Announcement published — ${res.notified} recipient(s) notified`, "success");
      setForm({ title: "", body: "", category: "general", priority: "normal", audience: "all", status: "published", isPinned: false, notifyUsers: true });
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Broadcast failed", "error"); }
    finally { setBusy(false); }
  };

  const toggle = async (row: AnnouncementRow, patch: Record<string, unknown>) => {
    try { await api.patch(`/admin/content/announcements/${row.id}`, patch); push("Announcement updated", "success"); void reload(); }
    catch (e) { push(e instanceof ApiClientError ? e.message : "Update failed", "error"); }
  };

  const remove = async () => {
    if (!confirm) return;
    setBusy(true);
    try { await api.del(`/admin/content/announcements/${confirm.id}`); push("Announcement deleted", "success"); setConfirm(null); void reload(); }
    catch (e) { push(e instanceof ApiClientError ? e.message : "Delete failed", "error"); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
      <Card className="p-5 lg:sticky lg:top-6 lg:self-start">
        <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.14em] text-white"><IconBell size={14} className="text-rjnx-red" /> New announcement</h2>
        <p className="mt-1 text-xs text-rjnx-muted">Publishing with notifications creates an in-app entry for every recipient and dispatches Android push where a device token exists.</p>
        <div className="mt-4 space-y-4">
          <Field label="Title" required><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={200} placeholder="Savage Cup S8 registration opens" /></Field>
          <Field label="Body" required><Textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Full details, deadlines and links…" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category"><Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
            <Field label="Priority"><Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>{["low", "normal", "high", "critical"].map((p) => <option key={p} value={p}>{p}</option>)}</Select></Field>
            <Field label="Audience"><Select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>{["all", "players", "staff"].map((a) => <option key={a} value={a}>{a}</option>)}</Select></Field>
            <Field label="Status"><Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="published">Published</option><option value="draft">Draft</option></Select></Field>
          </div>
          <label className="flex items-center gap-2 text-xs text-rjnx-muted"><input type="checkbox" className="accent-rjnx-red" checked={form.notifyUsers} onChange={(e) => setForm({ ...form, notifyUsers: e.target.checked })} /> Notify recipients</label>
          <label className="flex items-center gap-2 text-xs text-rjnx-muted"><input type="checkbox" className="accent-rjnx-red" checked={form.isPinned} onChange={(e) => setForm({ ...form, isPinned: e.target.checked })} /> Pin to the top</label>
          <Button fullWidth loading={busy} disabled={!form.title || !form.body} onClick={send}>Publish announcement</Button>
        </div>
      </Card>

      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
        </div>
        {error ? <ErrorState message={error} onRetry={reload} /> : null}
        <Panel title="Published announcements" subtitle="Shown on /news and the public homepage feed">
          {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div> : rows.length === 0 ? (
            <EmptyState icon={<IconBell size={24} />} title="No announcements yet" description="Publish your first announcement using the form." />
          ) : (
            <ul className="divide-y divide-rjnx-line/60">
              {rows.map((a) => (
                <li key={a.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display text-sm font-semibold text-white">{a.title}</p>
                        <Badge tone={a.priority === "critical" ? "border-red-500/40 bg-red-500/10 text-red-300" : undefined}>{a.priority}</Badge>
                        <Badge>{a.audience}</Badge>
                        <StatusPill status={a.status} />
                        {a.isPinned ? <Badge tone="border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold">pinned</Badge> : null}
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-rjnx-muted">{a.body}</p>
                      <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-rjnx-muted/70">{a.category} · {relativeTime(a.publishedAt)}</p>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => toggle(a, { isPinned: !a.isPinned })}>{a.isPinned ? "Unpin" : "Pin"}</Button>
                      <Button size="sm" variant="ghost" onClick={() => toggle(a, { status: a.status === "published" ? "archived" : "published" })}>{a.status === "published" ? "Archive" : "Publish"}</Button>
                      <Button size="sm" variant="danger" icon={<IconX size={12} />} onClick={() => setConfirm(a)}>Delete</Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <ConfirmDialog open={Boolean(confirm)} title="Delete announcement?" message="Players who already received the notification keep their copy; the announcement disappears from public feeds." confirmLabel="Delete" loading={busy} onConfirm={remove} onCancel={() => setConfirm(null)} />
    </div>
  );
}

/* ---------------------------------- staff --------------------------------- */

type StaffRow = { userId: string; email: string; username: string; status: string; roles: Array<{ key: string; name: string; level: number }> };

function StaffAdmin({ roles: myRoles }: { roles: string[] }) {
  const { push } = useToast();
  const { rows, error, loading, reload } = useResource<StaffRow>("/admin/staff", []);
  const [catalog, setCatalog] = useState<Array<{ roleKey: string; permission: string; name: string; group: string }> | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<StaffRow | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [form, setForm] = useState({ email: "", username: "", password: "", roleKeys: ["tournament_manager"] });
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<StaffRow | null>(null);
  const [recalculateBusy, setRecalculateBusy] = useState(false);

  const canManagePermissions = myRoles.includes("super_admin");

  useEffect(() => {
    api.get<{ permissionCatalog: Array<{ roleKey: string; permission: string; name: string; group: string }> }>("/admin/staff")
      .then((r) => setCatalog(r.permissionCatalog))
      .catch(() => setCatalog([]));
  }, []);

  const create = async () => {
    setBusy(true);
    try {
      await api.post("/admin/staff", form);
      push("Staff account created", "success");
      setCreateOpen(false);
      setForm({ email: "", username: "", password: "", roleKeys: ["tournament_manager"] });
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Could not create the account", "error"); }
    finally { setBusy(false); }
  };

  const saveRoles = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await api.patch(`/admin/staff/${editing.userId}`, { roleKeys: selectedRoles });
      push("Roles updated — the account was signed out everywhere", "success");
      setEditing(null);
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Could not update roles", "error"); }
    finally { setBusy(false); }
  };

  const revoke = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      await api.del(`/admin/staff/${confirm.userId}`);
      push("Staff access revoked", "success");
      setConfirm(null);
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Could not revoke access", "error"); }
    finally { setBusy(false); }
  };

  const recalculate = async () => {
    setRecalculateBusy(true);
    try {
      const res = await api.post<{ players: number; teams: number }>("/admin/recalculate", {});
      push(`Recomputed ${res.players} players and ${res.teams} teams`, "success");
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Recalculation failed", "error"); }
    finally { setRecalculateBusy(false); }
  };

  const groups = useMemo(() => {
    const map = new Map<string, Array<{ permission: string; name: string }>>();
    for (const item of catalog ?? []) {
      const list = map.get(item.group) ?? [];
      list.push({ permission: item.permission, name: item.name });
      map.set(item.group, list);
    }
    return [...map.entries()];
  }, [catalog]);

  const ROLE_OPTIONS = ["super_admin", "admin", "moderator", "tournament_manager", "player"];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" icon={<IconPlus size={13} />} onClick={() => setCreateOpen(true)}>New staff account</Button>
        <Button variant="outline" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
        <Button variant="neon" size="sm" icon={<IconShield size={13} />} onClick={recalculate} loading={recalculateBusy}>Recalculate all stats</Button>
        <span className="ml-auto text-[11px] text-rjnx-muted">Your roles: {myRoles.join(", ")}</span>
      </div>

      {error ? <ErrorState message={error} onRetry={reload} /> : null}

      <Panel title="Staff accounts" subtitle="Role changes revoke every active session immediately">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <DataTable rows={rows} keyFor={(r) => r.userId} empty="No staff accounts"
            columns={[
              { key: "who", label: "Account", render: (r) => (<span className="flex items-center gap-2.5"><Avatar name={r.username} size={30} /><span><span className="block font-display text-sm font-semibold text-white">{r.username}</span><span className="block font-mono text-[10px] text-rjnx-muted">{r.email}</span></span></span>) },
              { key: "roles", label: "Roles", render: (r) => <span className="flex flex-wrap gap-1">{r.roles.map((role) => <Badge key={role.key} tone="border-rjnx-red/40 bg-rjnx-red/10 text-rjnx-red">{role.name}</Badge>)}</span> },
              { key: "level", label: "Level", render: (r) => <span className="font-display text-sm font-bold text-rjnx-mint">{Math.max(...r.roles.map((x) => x.level))}</span>, className: "text-right" },
              { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
              { key: "actions", label: "Actions", render: (r) => (
                <span className="flex flex-wrap justify-end gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => { setEditing(r); setSelectedRoles(r.roles.map((x) => x.key)); }}>Edit roles</Button>
                  <Button size="sm" variant="danger" onClick={() => setConfirm(r)}>Revoke</Button>
                </span>
              ), className: "text-right" },
            ]} />
        )}
      </Panel>

      {canManagePermissions ? (
        <Panel title="Permission matrix" subtitle="Effective permissions granted by each role (read from role_permissions)">
          {groups.length === 0 ? <div className="p-5 text-sm text-rjnx-muted">Loading permission catalog…</div> : (
            <div className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
              {groups.map(([group, items]) => (
                <div key={group} className="rounded-lg border border-rjnx-line bg-rjnx-black/40 p-4">
                  <p className="font-display text-[11px] font-bold uppercase tracking-[0.16em] text-rjnx-red">{group}</p>
                  <ul className="mt-2 space-y-1.5">
                    {items.map((item) => (
                      <li key={item.permission} className="flex items-start justify-between gap-2 text-[11px]">
                        <span className="text-rjnx-muted">{item.name}</span>
                        <span className="font-mono text-[10px] text-white/70">{item.permission}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Panel>
      ) : null}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create staff account" description="A profile and player ID are generated automatically." size="md"
        footer={<><Button variant="ghost" size="sm" onClick={() => setCreateOpen(false)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} disabled={!form.email || !form.username || form.password.length < 10} onClick={create}>Create account</Button></>}>
        <div className="space-y-4">
          <Field label="Email" required><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Username" required><Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
          <Field label="Temporary password" required hint="10+ characters with upper, lower, number and symbol. Share it through a secure channel and ask them to rotate it."><Input type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <Field label="Roles" required>
            <div className="flex flex-wrap gap-2">
              {ROLE_OPTIONS.map((role) => (
                <label key={role} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs ${form.roleKeys.includes(role) ? "border-rjnx-red/50 bg-rjnx-red/10 text-white" : "border-rjnx-line text-rjnx-muted"}`}>
                  <input type="checkbox" className="accent-rjnx-red" checked={form.roleKeys.includes(role)}
                    onChange={(e) => setForm({ ...form, roleKeys: e.target.checked ? [...form.roleKeys, role] : form.roleKeys.filter((r) => r !== role) })} />
                  {role.replace("_", " ")}
                </label>
              ))}
            </div>
          </Field>
        </div>
      </Modal>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={`Roles — ${editing?.username ?? ""}`} description="Saving revokes all sessions for this account." size="md"
        footer={<><Button variant="ghost" size="sm" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} disabled={selectedRoles.length === 0} onClick={saveRoles}>Save roles</Button></>}>
        <div className="flex flex-wrap gap-2">
          {ROLE_OPTIONS.map((role) => (
            <label key={role} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs ${selectedRoles.includes(role) ? "border-rjnx-red/50 bg-rjnx-red/10 text-white" : "border-rjnx-line text-rjnx-muted"}`}>
              <input type="checkbox" className="accent-rjnx-red" checked={selectedRoles.includes(role)}
                onChange={(e) => setSelectedRoles(e.target.checked ? [...selectedRoles, role] : selectedRoles.filter((r) => r !== role))} />
              {role.replace("_", " ")}
            </label>
          ))}
        </div>
      </Modal>

      <ConfirmDialog open={Boolean(confirm)} title={`Revoke staff access for ${confirm?.username ?? ""}?`} message="All roles are removed and every session is revoked. The account remains as a player." confirmLabel="Revoke access" loading={busy} onConfirm={revoke} onCancel={() => setConfirm(null)} />
    </div>
  );
}

/* --------------------------------- settings ------------------------------- */

type SettingRow = { key: string; value: unknown; isPublic: boolean; updatedAt: string };

function SettingsAdmin() {
  const { push } = useToast();
  const { rows, error, loading, reload } = useResource<SettingRow>("/admin/content/settings", []);
  const [editing, setEditing] = useState<SettingRow | null>(null);
  const [draft, setDraft] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [busy, setBusy] = useState(false);

  const open = (row: SettingRow) => {
    setEditing(row);
    setDraft(JSON.stringify(row.value, null, 2));
    setIsPublic(row.isPublic);
  };

  const save = async () => {
    if (!editing) return;
    let parsed: unknown;
    try { parsed = JSON.parse(draft); } catch { push("Value must be valid JSON", "error"); return; }
    setBusy(true);
    try {
      await api.patch(`/admin/content/settings/${editing.key}`, { value: parsed, isPublic });
      push(`Setting ${editing.key} saved`, "success");
      setEditing(null);
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Save failed", "error"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
        <span className="text-[11px] text-rjnx-muted">Public settings are exposed through /api/public/settings and the mobile app.</span>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <MaintenanceCard />
      <Panel title="Application settings" subtitle="Brand, socials, support info, registration defaults, scoring defaults, connected services, payment module flag, Android build info">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <DataTable rows={rows} keyFor={(r) => r.key} empty="No settings"
            columns={[
              { key: "key", label: "Key", render: (r) => <span className="font-mono text-xs text-white">{r.key}</span> },
              { key: "value", label: "Value", render: (r) => <span className="line-clamp-2 max-w-md font-mono text-[11px] text-rjnx-muted">{JSON.stringify(r.value)}</span> },
              { key: "public", label: "Visibility", render: (r) => <Badge tone={r.isPublic ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : undefined}>{r.isPublic ? "public" : "internal"}</Badge> },
              { key: "updated", label: "Updated", render: (r) => <span className="text-[11px] text-rjnx-muted">{relativeTime(r.updatedAt)}</span> },
              { key: "actions", label: "Actions", render: (r) => <span className="flex justify-end"><Button size="sm" variant="outline" onClick={() => open(r)}>Edit</Button></span>, className: "text-right" },
            ]} />
        )}
      </Panel>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={`Edit ${editing?.key ?? ""}`} description="Values are stored as JSON." size="md"
        footer={<><Button variant="ghost" size="sm" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} onClick={save}>Save setting</Button></>}>
        <div className="space-y-4">
          <Field label="JSON value" required><Textarea value={draft} onChange={(e) => setDraft(e.target.value)} className="min-h-[220px] font-mono text-xs" /></Field>
          <label className="flex items-center gap-2 text-xs text-rjnx-muted"><input type="checkbox" className="accent-rjnx-red" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} /> Expose publicly through /api/public/settings</label>
        </div>
      </Modal>
    </div>
  );
}

/* ---------------------------------- audit --------------------------------- */

type AuditRow = { id: string; action: string; entity: string | null; entityId: string | null; actorEmail: string | null; severity: string; createdAt: string; ip: string | null; meta: Record<string, unknown> };

function AuditAdmin() {
  const [q, setQ] = useState("");
  const [severity, setSeverity] = useState("all");
  const [page, setPage] = useState(1);
  const { rows, total, error, loading, reload } = useResource<AuditRow>(`/admin/audit?q=${encodeURIComponent(q)}&severity=${severity === "all" ? "" : severity}&page=${page}&limit=25`, [q, severity, page]);
  const [detail, setDetail] = useState<AuditRow | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Search action or actor…" onSubmit={() => { setPage(1); void reload(); }} />
        <Select value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }} className="w-44">
          <option value="all">All severities</option><option value="info">info</option><option value="warning">warning</option><option value="critical">critical</option>
        </Select>
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
        <a href="/api/admin/export/audit" className="ml-auto"><Button variant="outline" size="sm" icon={<IconDownload size={13} />}>Export CSV</Button></a>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Audit log" subtitle="Passwords, tokens and room credentials are redacted before persistence">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div> : (
          <>
            <DataTable rows={rows} keyFor={(r) => r.id} empty="No audit entries"
              onRowClick={(r) => setDetail(r)}
              columns={[
                { key: "when", label: "When", render: (r) => <span className="text-[11px] text-rjnx-muted">{formatDateTime(r.createdAt)}<span className="block text-[10px]">{relativeTime(r.createdAt)}</span></span> },
                { key: "action", label: "Action", render: (r) => <span className="font-mono text-xs text-white">{r.action}</span> },
                { key: "entity", label: "Entity", render: (r) => <span className="text-[11px] text-rjnx-muted">{r.entity ?? "—"}{r.entityId ? <span className="block font-mono text-[10px]">{r.entityId.slice(0, 8)}</span> : null}</span> },
                { key: "actor", label: "Actor", render: (r) => <span className="text-[11px] text-rjnx-muted">{r.actorEmail ?? "system"}</span> },
                { key: "severity", label: "Severity", render: (r) => <Badge tone={r.severity === "critical" ? "border-red-500/40 bg-red-500/10 text-red-300" : r.severity === "warning" ? "border-amber-500/40 bg-amber-500/10 text-amber-300" : undefined}>{r.severity}</Badge> },
              ]} />
            <Pagination page={page} limit={25} total={total} onChange={setPage} />
          </>
        )}
      </Panel>

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.action ?? ""} description={detail ? `${detail.entity ?? "platform"} · ${formatDateTime(detail.createdAt)}` : undefined} size="md"
        footer={<Button variant="ghost" size="sm" onClick={() => setDetail(null)}>Close</Button>}>
        <pre className="overflow-x-auto rounded-lg border border-rjnx-line bg-rjnx-black/70 p-4 font-mono text-[11px] leading-relaxed text-rjnx-mint">{JSON.stringify(detail?.meta ?? {}, null, 2)}</pre>
      </Modal>
    </div>
  );
}

/* --------------------------------- outbox --------------------------------- */

type OutboxRow = { id: string; toEmail: string; subject: string; body: string; template: string; status: string; provider: string; error: string | null; createdAt: string; sentAt: string | null };

function OutboxAdmin({ actorEmail }: { actorEmail: string }) {
  const { rows, error, loading, reload } = useResource<OutboxRow>("/admin/outbox", []);
  const [detail, setDetail] = useState<OutboxRow | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
        <span className="text-[11px] text-rjnx-muted">Signed in as {actorEmail}. With no email provider configured, messages are stored here with status <code className="font-mono text-white/80">simulated</code>.</span>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Transactional email" subtitle="Verification, password reset, suspension and announcement mail">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <DataTable rows={rows} keyFor={(r) => r.id} empty="No email has been queued yet" onRowClick={(r) => setDetail(r)}
            columns={[
              { key: "to", label: "Recipient", render: (r) => <span className="font-mono text-xs text-white">{r.toEmail}</span> },
              { key: "subject", label: "Subject", render: (r) => <span className="text-xs text-white">{r.subject}</span> },
              { key: "template", label: "Template", render: (r) => <Badge>{r.template}</Badge> },
              { key: "status", label: "Status", render: (r) => <StatusPill status={r.status === "sent" ? "approved" : r.status === "failed" ? "rejected" : "pending"} label={r.status} /> },
              { key: "when", label: "Queued", render: (r) => <span className="text-[11px] text-rjnx-muted">{relativeTime(r.createdAt)}</span>, className: "text-right" },
            ]} />
        )}
      </Panel>

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.subject ?? ""} description={detail ? `${detail.toEmail} · ${detail.template} · ${detail.status}` : undefined} size="md"
        footer={<Button variant="ghost" size="sm" onClick={() => setDetail(null)}>Close</Button>}>
        {detail ? (
          <div className="space-y-3">
            {detail.error ? <p className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">{detail.error}</p> : null}
            <pre className="whitespace-pre-wrap rounded-lg border border-rjnx-line bg-rjnx-black/70 p-4 font-body text-xs leading-relaxed text-rjnx-white/85">{detail.body}</pre>
            <p className="text-[11px] text-rjnx-muted">Delivery links contain single-use tokens hashed at rest. Configure RESEND_API_KEY (or SMTP) to send for real — see DEPLOYMENT.md.</p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

/* --------------------------------- support -------------------------------- */

type SupportRow = { id: string; ticketCode: string; subject: string; category: string; priority: string; status: string; createdAt: string; lastMessageAt: string; username: string | null; email: string | null; assignee: string | null; satisfaction: number | null };
type SupportThread = {
  ticket: SupportRow & { assignedTo: string | null };
  messages: Array<{ id: string; body: string; isStaff: boolean; internal: boolean; createdAt: string; authorName: string | null }>;
  attachments: Array<{ id: string; fileName: string; mimeType: string; sizeBytes: number }>;
  owner: { username: string; email: string; playerId: string } | null;
};

function SupportAdmin() {
  const { push } = useToast();
  const [status, setStatus] = useState("all");
  const { rows, error, loading, reload } = useResource<SupportRow>(`/admin/support?status=${status === "all" ? "" : status}`, [status]);
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);

  const open = async (id: string) => {
    setThreadId(id); setThread(null); setReply(""); setInternal(false);
    try { setThread(await api.get<SupportThread>(`/support/${id}`)); }
    catch (e) { push(e instanceof ApiClientError ? e.message : "Could not open the ticket", "error"); setThreadId(null); }
  };

  const send = async () => {
    if (!threadId) return;
    setBusy(true);
    try {
      await api.post(`/admin/support/${threadId}`, { body: reply, internal });
      push(internal ? "Internal note added" : "Reply sent to the player", "success");
      setReply("");
      void open(threadId);
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Could not send the reply", "error"); }
    finally { setBusy(false); }
  };

  const changeStatus = async (next: string) => {
    if (!threadId) return;
    setBusy(true);
    try {
      await api.post(`/admin/support/${threadId}`, { status: next });
      push(`Ticket set to ${next.replace("_", " ")}`, "success");
      void open(threadId);
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Update failed", "error"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs active={status as "all"} onChange={setStatus} tabs={[{ key: "all" as const, label: "All" }, { key: "open" as const, label: "Open" }, { key: "pending_staff" as const, label: "Awaiting staff" }, { key: "pending_player" as const, label: "Awaiting player" }, { key: "resolved" as const, label: "Resolved" }, { key: "closed" as const, label: "Closed" }]} />
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
        <a href="/api/admin/export/support?format=pdf" className="ml-auto"><Button variant="outline" size="sm" icon={<IconDownload size={13} />}>PDF report</Button></a>
        <a href="/api/admin/export/support"><Button variant="outline" size="sm" icon={<IconDownload size={13} />}>CSV</Button></a>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Support tickets" subtitle="Replies notify the player in app and by Android push">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <DataTable rows={rows} keyFor={(r) => r.id} empty="No tickets" onRowClick={(r) => open(r.id)}
            columns={[
              { key: "code", label: "Ticket", render: (r) => (<span><span className="block font-display text-sm font-semibold text-white">{r.subject}</span><span className="block font-mono text-[10px] text-rjnx-muted">{r.ticketCode} · {r.category}</span></span>) },
              { key: "player", label: "Player", render: (r) => (<span className="text-xs text-white">{r.username ?? "—"}<span className="block font-mono text-[10px] text-rjnx-muted">{r.email}</span></span>) },
              { key: "priority", label: "Priority", render: (r) => <Badge tone={r.priority === "urgent" ? "border-rjnx-danger/50 bg-rjnx-danger/12 text-rjnx-danger" : r.priority === "high" ? "border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold" : undefined}>{r.priority}</Badge> },
              { key: "assignee", label: "Assignee", render: (r) => <span className="text-xs text-rjnx-muted">{r.assignee ?? "unassigned"}</span> },
              { key: "updated", label: "Updated", render: (r) => <span className="text-[11px] text-rjnx-muted">{relativeTime(r.lastMessageAt)}</span> },
              { key: "status", label: "Status", render: (r) => <span className="flex flex-col items-end gap-1"><StatusPill status={r.status} label={r.status.replace(/_/g, " ")} />{r.satisfaction ? <Badge tone="border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold">{r.satisfaction}/5</Badge> : null}</span>, className: "text-right" },
            ]} />
        )}
      </Panel>

      <Modal open={Boolean(threadId)} onClose={() => setThreadId(null)} title={thread ? `${thread.ticket.ticketCode} — ${thread.ticket.subject}` : "Ticket"} size="lg"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setThreadId(null)}>Close</Button>
            <Button variant="outline" size="sm" loading={busy} onClick={() => changeStatus("resolved")}>Mark resolved</Button>
            <Button size="sm" loading={busy} disabled={reply.trim().length < 2} onClick={send}>{internal ? "Add internal note" : "Send reply"}</Button>
          </>
        }>
        {!thread ? <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={thread.ticket.status} label={thread.ticket.status.replace(/_/g, " ")} />
              <Badge>{thread.ticket.category}</Badge>
              <Badge tone="border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold">{thread.ticket.priority}</Badge>
              <span className="text-[11px] text-rjnx-muted">opened {relativeTime(thread.ticket.createdAt)} by {thread.owner?.username ?? thread.ticket.username ?? "player"} ({thread.owner?.email ?? thread.ticket.email})</span>
            </div>
            <ul className="max-h-[45vh] space-y-3 overflow-y-auto pr-1">
              {thread.messages.filter((m) => !m.internal || true).map((m) => (
                <li key={m.id} className={`rounded-lg border p-3 ${m.internal ? "border-amber-500/30 bg-amber-950/15" : m.isStaff ? "border-rjnx-purple/40 bg-rjnx-purple/8" : "border-rjnx-line bg-rjnx-black/40"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-white">
                      {m.internal ? "Internal note" : m.isStaff ? `RJNX support${m.authorName ? ` · ${m.authorName}` : ""}` : (m.authorName ?? "Player")}
                    </span>
                    <span className="text-[10px] text-rjnx-muted">{formatDateTime(m.createdAt)}</span>
                  </div>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-rjnx-white/85">{m.body}</p>
                </li>
              ))}
            </ul>
            {thread.attachments.length ? (
              <div>
                <p className="mb-2 font-display text-[11px] font-bold uppercase tracking-[0.16em] text-rjnx-muted">Attachments</p>
                <ul className="flex flex-wrap gap-2">
                  {thread.attachments.map((a) => (
                    <li key={a.id}><a href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-rjnx-line"><img src={`/api/attachments/${a.id}`} alt={a.fileName} className="h-20 w-28 object-cover" /><span className="block px-2 py-1 text-[10px] text-rjnx-muted">{a.fileName} · {Math.round(a.sizeBytes / 1024)}KB</span></a></li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="space-y-3 border-t border-rjnx-line pt-4">
              <Field label="Reply"><Textarea value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Answer the player…" /></Field>
              <label className="flex items-center gap-2 text-xs text-rjnx-muted"><input type="checkbox" className="accent-rjnx-purple" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Internal note (not visible to the player)</label>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" loading={busy} onClick={() => changeStatus("pending_staff")}>Set awaiting staff</Button>
                <Button variant="outline" size="sm" loading={busy} onClick={() => changeStatus("closed")}>Close ticket</Button>
                <Button variant="outline" size="sm" loading={busy} onClick={() => changeStatus("open")}>Reopen</Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* --------------------------------- finance -------------------------------- */

type FinanceRow = { id: string; reference: string; type: string; amount: number; currency: string; status: string; method: string | null; description: string | null; createdAt: string; reconciledAt: string | null; username: string | null; tournamentName: string | null };
type PrizeRow = { id: string; place: number; amount: number; currency: string; status: string; method: string | null; reference: string | null; paidAt: string | null; tournamentName: string | null; tournamentId: string; username: string | null; teamName: string | null };

function FinanceAdmin() {
  const { push } = useToast();
  const [tab, setTab] = useState<"ledger" | "prizes" | "record">("ledger");
  const { rows, error, loading, reload } = useResource<FinanceRow>("/admin/finance", [tab]);
  const [prizes, setPrizes] = useState<PrizeRow[] | null>(null);
  const [totals, setTotals] = useState<Array<{ type: string; status: string; total: string; n: number }> | null>(null);
  const [busy, setBusy] = useState(false);
  const [tournaments, setTournaments] = useState<Array<{ id: string; name: string }> | null>(null);
  const [form, setForm] = useState({ type: "prize", amount: "0", currency: "USD", description: "", method: "manual", status: "pending", tournamentId: "", userId: "" });
  const [prizeForm, setPrizeForm] = useState({ tournamentId: "", place: "1", amount: "0", status: "scheduled", method: "bank_transfer", notes: "" });

  useEffect(() => {
    api.get<{ items: FinanceRow[]; prizes: PrizeRow[]; totals: Array<{ type: string; status: string; total: string; n: number }> }>("/admin/finance")
      .then((res) => { setPrizes(res.prizes); setTotals(res.totals); })
      .catch(() => { setPrizes([]); setTotals([]); });
    api.get<{ items: Array<{ id: string; name: string }> }>("/admin/tournaments?limit=100").then((r) => setTournaments(r.items)).catch(() => setTournaments([]));
  }, [tab]);

  const record = async () => {
    setBusy(true);
    try {
      await api.post("/admin/finance/record", {
        type: form.type,
        amount: Math.round(Number(form.amount) * 100),
        currency: form.currency,
        description: form.description,
        method: form.method,
        status: form.status,
        tournamentId: form.tournamentId || null,
        userId: form.userId || null,
      });
      push("Financial record created", "success");
      setForm({ ...form, description: "", amount: "0" });
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Could not record the transaction", "error"); }
    finally { setBusy(false); }
  };

  const savePrize = async () => {
    setBusy(true);
    try {
      await api.post("/admin/finance/prize", {
        tournamentId: prizeForm.tournamentId,
        place: Number(prizeForm.place),
        amount: Math.round(Number(prizeForm.amount) * 100),
        status: prizeForm.status,
        method: prizeForm.method,
        notes: prizeForm.notes || undefined,
      });
      push("Prize distribution updated", "success");
      const res = await api.get<{ prizes: PrizeRow[] }>("/admin/finance");
      setPrizes(res.prizes);
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Could not save the payout", "error"); }
    finally { setBusy(false); }
  };

  const reconcile = async (row: FinanceRow, status: string) => {
    try {
      await api.post("/admin/finance/reconcile", { id: row.id, status });
      push(`${row.reference} → ${status}`, "success");
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Reconciliation failed", "error"); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs active={tab} onChange={setTab} tabs={[{ key: "ledger" as const, label: "Ledger" }, { key: "prizes" as const, label: "Prize distribution" }, { key: "record" as const, label: "Record entry" }]} />
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
        <a href="/api/admin/export/finance?format=pdf" className="ml-auto"><Button variant="outline" size="sm" icon={<IconDownload size={13} />}>Financial report</Button></a>
      </div>

      <Card className="border-amber-500/30 bg-amber-950/10 p-4">
        <p className="text-xs leading-relaxed text-amber-200">
          <strong className="font-display uppercase tracking-wide">Payments module disabled.</strong> RJNX records financial activity only — entry fee logs, refunds,
          prize distribution and reconciliation. Live money collection, wagering and gambling features require a separately designed, legally compliant and explicitly
          approved implementation and are intentionally not activated.
        </p>
      </Card>

      {totals?.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {totals.slice(0, 8).map((t) => (
            <Card key={`${t.type}-${t.status}`} className="p-4">
              <p className="font-display text-[10px] font-bold uppercase tracking-[0.18em] text-rjnx-muted">{t.type} · {t.status}</p>
              <p className="mt-1 font-display text-xl font-bold text-white">{(Number(t.total) / 100).toFixed(2)} <span className="text-xs text-rjnx-muted">USD</span></p>
              <p className="mt-1 text-[11px] text-rjnx-muted">{t.n} record(s)</p>
            </Card>
          ))}
        </div>
      ) : null}

      {error ? <ErrorState message={error} onRetry={reload} /> : null}

      {tab === "ledger" ? (
        <Panel title="Transaction ledger" subtitle="Amounts are stored in cents">
          {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
            <DataTable rows={rows} keyFor={(r) => r.id} empty="No financial records"
              columns={[
                { key: "ref", label: "Reference", render: (r) => (<span><span className="block font-mono text-xs text-white">{r.reference}</span><span className="block text-[10px] text-rjnx-muted">{relativeTime(r.createdAt)}</span></span>) },
                { key: "type", label: "Type", render: (r) => <Badge>{r.type.replace("_", " ")}</Badge> },
                { key: "who", label: "Player / event", render: (r) => <span className="text-xs text-white">{r.username ?? "—"}<span className="block text-[10px] text-rjnx-muted">{r.tournamentName ?? ""}</span></span> },
                { key: "amount", label: "Amount", render: (r) => <span className="font-display text-sm font-bold text-rjnx-gold">{(r.amount / 100).toFixed(2)} {r.currency}</span>, className: "text-right" },
                { key: "status", label: "Status", render: (r) => <StatusPill status={r.status === "completed" ? "approved" : r.status === "failed" || r.status === "voided" ? "rejected" : "pending"} label={r.status} /> },
                { key: "actions", label: "Reconcile", render: (r) => (
                  <span className="flex justify-end gap-1.5">
                    {r.status !== "completed" ? <Button size="sm" variant="outline" onClick={() => reconcile(r, "completed")}>Mark completed</Button> : null}
                    {r.status !== "refunded" ? <Button size="sm" variant="ghost" onClick={() => reconcile(r, "refunded")}>Refund</Button> : null}
                    {r.status !== "voided" ? <Button size="sm" variant="danger" onClick={() => reconcile(r, "voided")}>Void</Button> : null}
                  </span>
                ), className: "text-right" },
              ]} />
          )}
        </Panel>
      ) : null}

      {tab === "prizes" ? (
        <Panel title="Prize distribution" subtitle="One record per tournament place — approvals and payouts are audited">
          {!prizes ? <div className="space-y-2 p-5">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : prizes.length === 0 ? (
            <EmptyState title="No prize payouts recorded" description="Publish a tournament's final standings, then record the payouts here." />
          ) : (
            <DataTable rows={prizes} keyFor={(r) => r.id}
              columns={[
                { key: "tournament", label: "Tournament", render: (r) => <span className="text-xs text-white">{r.tournamentName ?? "—"}</span> },
                { key: "place", label: "Place", render: (r) => <Badge tone="border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold">#{r.place}</Badge> },
                { key: "winner", label: "Winner", render: (r) => <span className="text-xs text-white">{r.username ?? r.teamName ?? "—"}</span> },
                { key: "amount", label: "Amount", render: (r) => <span className="font-display text-sm font-bold text-rjnx-gold">{(r.amount / 100).toFixed(2)} {r.currency}</span>, className: "text-right" },
                { key: "method", label: "Method", render: (r) => <span className="font-mono text-[11px] text-rjnx-muted">{r.method ?? "—"}</span> },
                { key: "status", label: "Status", render: (r) => <StatusPill status={r.status === "paid" ? "approved" : r.status === "failed" || r.status === "cancelled" ? "rejected" : "pending"} label={r.status} /> },
                { key: "paid", label: "Paid", render: (r) => <span className="text-[11px] text-rjnx-muted">{r.paidAt ? formatDateTime(r.paidAt) : "—"}</span>, className: "text-right" },
              ]} />
          )}
        </Panel>
      ) : null}

      {tab === "record" ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="p-5">
            <h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Record a transaction</h3>
            <div className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Type"><Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{["entry_fee", "prize", "refund", "adjustment", "sponsorship"].map((t) => <option key={t} value={t}>{t.replace("_", " ")}</option>)}</Select></Field>
                <Field label="Status"><Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{["pending", "completed", "failed", "refunded", "voided"].map((t) => <option key={t} value={t}>{t}</option>)}</Select></Field>
                <Field label="Amount (major units)"><Input type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
                <Field label="Currency"><Input value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} maxLength={3} /></Field>
                <Field label="Tournament"><Select value={form.tournamentId} onChange={(e) => setForm({ ...form, tournamentId: e.target.value })}><option value="">Not linked</option>{(tournaments ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
                <Field label="Player user id" hint="Optional — from the players table"><Input value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} placeholder="uuid" /></Field>
              </div>
              <Field label="Description" required><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={1000} /></Field>
              <Button loading={busy} disabled={form.description.trim().length < 3} onClick={record}>Record transaction</Button>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Prize payout</h3>
            <div className="mt-4 space-y-4">
              <Field label="Tournament" required><Select value={prizeForm.tournamentId} onChange={(e) => setPrizeForm({ ...prizeForm, tournamentId: e.target.value })}><option value="">Select…</option>{(tournaments ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Place"><Input type="number" min={1} value={prizeForm.place} onChange={(e) => setPrizeForm({ ...prizeForm, place: e.target.value })} /></Field>
                <Field label="Amount (major units)"><Input type="number" step="0.01" value={prizeForm.amount} onChange={(e) => setPrizeForm({ ...prizeForm, amount: e.target.value })} /></Field>
                <Field label="Status"><Select value={prizeForm.status} onChange={(e) => setPrizeForm({ ...prizeForm, status: e.target.value })}>{["scheduled", "approved", "paid", "failed", "cancelled"].map((t) => <option key={t} value={t}>{t}</option>)}</Select></Field>
                <Field label="Method"><Input value={prizeForm.method} onChange={(e) => setPrizeForm({ ...prizeForm, method: e.target.value })} /></Field>
              </div>
              <Field label="Notes"><Textarea value={prizeForm.notes} onChange={(e) => setPrizeForm({ ...prizeForm, notes: e.target.value })} /></Field>
              <Button loading={busy} disabled={!prizeForm.tournamentId} onClick={savePrize}>Save prize record</Button>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------- sessions -------------------------------- */

type SessionRow = { id: string; userId: string; platform: string; ip: string | null; userAgent: string | null; createdAt: string; lastSeenAt: string | null; expiresAt: string; revokedAt: string | null; username: string | null; email: string };

function SessionsAdmin() {
  const { push } = useToast();
  const { rows, error, loading, reload } = useResource<SessionRow>("/admin/sessions", []);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const revoke = async () => {
    if (!confirmId) return;
    setBusyId(confirmId);
    try {
      await api.del(`/admin/sessions/${confirmId}`);
      push("Session revoked", "success");
      setConfirmId(null);
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Could not revoke the session", "error"); }
    finally { setBusyId(null); }
  };

  const active = (rows ?? []).filter((r) => !r.revokedAt && new Date(r.expiresAt).getTime() > Date.now());

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
        <span className="text-[11px] text-rjnx-muted">{active.length} active session(s) · tokens are stored as SHA-256 digests only</span>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Sessions" subtitle="Revoking signs the device out immediately">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <DataTable rows={rows} keyFor={(r) => r.id} empty="No sessions recorded"
            columns={[
              { key: "who", label: "Account", render: (r) => (<span><span className="block font-display text-sm font-semibold text-white">{r.username ?? "—"}</span><span className="block font-mono text-[10px] text-rjnx-muted">{r.email}</span></span>) },
              { key: "platform", label: "Platform", render: (r) => <Badge tone={r.platform === "android" ? "border-rjnx-success/40 bg-rjnx-success/10 text-rjnx-success" : undefined}>{r.platform}</Badge> },
              { key: "ip", label: "IP", render: (r) => <span className="font-mono text-[11px] text-rjnx-muted">{r.ip ?? "—"}</span> },
              { key: "ua", label: "User agent", render: (r) => <span className="line-clamp-1 max-w-xs text-[11px] text-rjnx-muted">{r.userAgent ?? "—"}</span> },
              { key: "created", label: "Created", render: (r) => <span className="text-[11px] text-rjnx-muted">{relativeTime(r.createdAt)}</span> },
              { key: "state", label: "State", render: (r) => <StatusPill status={r.revokedAt ? "cancelled" : new Date(r.expiresAt).getTime() > Date.now() ? "active" : "completed"} label={r.revokedAt ? "revoked" : new Date(r.expiresAt).getTime() > Date.now() ? "active" : "expired"} />, className: "text-right" },
              { key: "actions", label: "", render: (r) => (!r.revokedAt ? <span className="flex justify-end"><Button size="sm" variant="danger" loading={busyId === r.id} onClick={() => setConfirmId(r.id)}>Revoke</Button></span> : null), className: "text-right" },
            ]} />
        )}
      </Panel>
      <ConfirmDialog open={Boolean(confirmId)} title="Revoke this session?" message="The device is signed out immediately and must authenticate again." confirmLabel="Revoke session" loading={Boolean(busyId)} onConfirm={revoke} onCancel={() => setConfirmId(null)} />
    </div>
  );
}

/* -------------------------------- security -------------------------------- */

type SecurityRow = { id: string; action: string; actorEmail: string | null; entity: string | null; entityId: string | null; severity: string; createdAt: string; ip: string | null };

function SecurityAdmin() {
  const { rows, error, loading, reload } = useResource<SecurityRow & Record<string, never>>("/admin/security", []);
  const [meta, setMeta] = useState<{ loginTrend: Array<{ day: string; success: number; failed: number }>; lockedAccounts: number; suspendedAccounts: number } | null>(null);

  useEffect(() => {
    api.get<{ loginTrend: Array<{ day: string; success: number; failed: number }>; lockedAccounts: number; suspendedAccounts: number }>("/admin/security")
      .then((res) => setMeta({ loginTrend: res.loginTrend, lockedAccounts: res.lockedAccounts, suspendedAccounts: res.suspendedAccounts }))
      .catch(() => setMeta({ loginTrend: [], lockedAccounts: 0, suspendedAccounts: 0 }));
  }, []);

  const totalSuccess = meta?.loginTrend.reduce((s, d) => s + Number(d.success ?? 0), 0) ?? 0;
  const totalFailed = meta?.loginTrend.reduce((s, d) => s + Number(d.failed ?? 0), 0) ?? 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4"><p className="font-display text-[10px] uppercase tracking-[0.18em] text-rjnx-muted">Successful logins (14d)</p><p className="mt-1 font-display text-2xl font-bold text-rjnx-success">{formatNumber(totalSuccess)}</p></Card>
        <Card className="p-4"><p className="font-display text-[10px] uppercase tracking-[0.18em] text-rjnx-muted">Failed logins (14d)</p><p className="mt-1 font-display text-2xl font-bold text-rjnx-danger">{formatNumber(totalFailed)}</p></Card>
        <Card className="p-4"><p className="font-display text-[10px] uppercase tracking-[0.18em] text-rjnx-muted">Locked accounts</p><p className="mt-1 font-display text-2xl font-bold text-rjnx-gold">{formatNumber(meta?.lockedAccounts ?? 0)}</p></Card>
        <Card className="p-4"><p className="font-display text-[10px] uppercase tracking-[0.18em] text-rjnx-muted">Suspended accounts</p><p className="mt-1 font-display text-2xl font-bold text-white">{formatNumber(meta?.suspendedAccounts ?? 0)}</p></Card>
      </div>
      <Card className="p-5">
        <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Login activity — 14 days</h2>
        <div className="mt-4"><TimeSeries rows={(meta?.loginTrend ?? []).map((d) => ({ day: d.day, n: Number(d.success ?? 0) + Number(d.failed ?? 0) }))} label="attempts" /></div>
      </Card>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Security events" subtitle="Authentication attempts, lockouts, suspensions, permission changes and every warning/critical action">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div> : (
          <DataTable rows={rows as unknown as SecurityRow[]} keyFor={(r) => r.id} empty="No security events"
            columns={[
              { key: "when", label: "When", render: (r) => <span className="text-[11px] text-rjnx-muted">{formatDateTime(r.createdAt)}</span> },
              { key: "action", label: "Event", render: (r) => <span className="font-mono text-xs text-white">{r.action}</span> },
              { key: "actor", label: "Actor", render: (r) => <span className="text-[11px] text-rjnx-muted">{r.actorEmail ?? "anonymous"}</span> },
              { key: "ip", label: "IP", render: (r) => <span className="font-mono text-[11px] text-rjnx-muted">{r.ip ?? "—"}</span> },
              { key: "severity", label: "Severity", render: (r) => <Badge tone={r.severity === "critical" ? "border-rjnx-danger/50 bg-rjnx-danger/12 text-rjnx-danger" : r.severity === "warning" ? "border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold" : undefined}>{r.severity}</Badge>, className: "text-right" },
            ]} />
        )}
      </Panel>
    </div>
  );
}

/* ------------------------------- analytics -------------------------------- */

type StatsPayload = {
  counters: Record<string, number>;
  range: number;
  retention?: { cohort: number; returned: number };
  supportBreakdown: Array<{ status: string; n: number }>;
  financeBreakdown: Array<{ type: string; total: string; n: number }>;
  charts: {
    signups: Array<{ day: string; n: number }>;
    registrations: Array<{ day: string; n: number }>;
    tournamentsByStatus: Array<{ status: string; n: number }>;
    matchesByStatus: Array<{ status: string; n: number }>;
    gamePopularity: Array<{ name: string; n: number }>;
  };
};

function AnalyticsAdmin() {
  const [range, setRange] = useState("14");
  const [data, setData] = useState<StatsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setData(await api.get<StatsPayload>(`/admin/stats?range=${range}`)); }
    catch (e) { setError(e instanceof ApiClientError ? e.message : "Could not load analytics"); }
  }, [range]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs active={range} onChange={setRange} tabs={[{ key: "7", label: "7 days" }, { key: "14", label: "14 days" }, { key: "30", label: "30 days" }, { key: "90", label: "90 days" }]} />
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={load}>Refresh</Button>
        <div className="ml-auto flex gap-2">
          <a href="/api/admin/export/players?format=pdf"><Button variant="outline" size="sm" icon={<IconDownload size={13} />}>Players PDF</Button></a>
          <a href="/api/admin/export/tournaments?format=pdf"><Button variant="outline" size="sm" icon={<IconDownload size={13} />}>Tournaments PDF</Button></a>
        </div>
      </div>

      {error ? <ErrorState message={error} onRetry={load} /> : null}
      {!data ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-20" />)}</div> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(data.counters).slice(0, 8).map(([key, value]) => (
              <Card key={key} className="p-4">
                <p className="font-display text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">{key.replace(/([A-Z])/g, " $1")}</p>
                <p className="mt-1 font-display text-2xl font-bold text-white">{formatNumber(value)}</p>
              </Card>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-5"><h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Signups — {data.range} days</h3><div className="mt-4"><TimeSeries rows={data.charts.signups} label="signups" /></div></Card>
            <Card className="p-5"><h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Registrations — {data.range} days</h3><div className="mt-4"><TimeSeries rows={data.charts.registrations} label="entries" /></div></Card>
            <Card className="p-5"><h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Game popularity</h3><div className="mt-4"><BarChart data={data.charts.gamePopularity.map((g) => ({ label: g.name.slice(0, 10), value: Number(g.n) }))} tone="#ff79c6" /></div></Card>
            <Card className="p-5">
              <h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Player retention</h3>
              <p className="mt-2 text-xs text-rjnx-muted">Competitors who played a published match and returned for at least one more.</p>
              <div className="mt-4 flex items-end gap-4">
                <p className="font-display text-3xl font-bold text-rjnx-success">
                  {data.retention && data.retention.cohort > 0 ? `${Math.round((Number(data.retention.returned) / Number(data.retention.cohort)) * 100)}%` : "—"}
                </p>
                <p className="pb-1 text-xs text-rjnx-muted">{Number(data.retention?.returned ?? 0)} of {Number(data.retention?.cohort ?? 0)} returned</p>
              </div>
              <div className="mt-3"><ProgressBar value={Number(data.retention?.returned ?? 0)} max={Math.max(1, Number(data.retention?.cohort ?? 1))} tone="mint" /></div>
            </Card>
            <Card className="p-5"><h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Support load</h3><div className="mt-4"><DonutChart data={data.supportBreakdown.map((s) => ({ label: s.status.replace(/_/g, " "), value: Number(s.n) }))} /></div></Card>
            <Card className="p-5"><h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Financial volume</h3><div className="mt-4"><BarChart data={data.financeBreakdown.map((f) => ({ label: f.type.slice(0, 8), value: Math.round(Number(f.total) / 100) }))} tone="#ffc94a" valueSuffix=" USD" /></div></Card>
          </div>
        </>
      )}
    </div>
  );
}

/* --------------------------------- health --------------------------------- */

function HealthAdmin() {
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [stats, setStats] = useState<{ counters: Record<string, number> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { push } = useToast();

  const load = useCallback(async () => {
    setError(null);
    try {
      const [h, s] = await Promise.all([
        fetch("/api/health").then((r) => r.json()) as Promise<Record<string, unknown>>,
        api.get<{ counters: Record<string, number> }>("/admin/stats"),
      ]);
      setHealth(h);
      setStats(s);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load system health"); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const recalculate = async () => {
    setBusy(true);
    try {
      const res = await api.post<{ players: number; teams: number }>("/admin/recalculate", {});
      push(`Recomputed ${res.players} players and ${res.teams} teams`, "success");
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Recalculation failed", "error"); }
    finally { setBusy(false); }
  };

  const database = (health?.database ?? {}) as Record<string, unknown>;
  const email = (health?.email ?? {}) as Record<string, unknown>;
  const pushConfig = (health?.push ?? {}) as Record<string, unknown>;

  return (
    <div className="space-y-4">
      {error ? <ErrorState message={error} onRetry={load} /> : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4"><p className="font-display text-[10px] uppercase tracking-[0.18em] text-rjnx-muted">API</p><p className={`mt-1 font-display text-xl font-bold ${health?.ok ? "text-rjnx-success" : "text-rjnx-danger"}`}>{health?.ok ? "Operational" : "Degraded"}</p><p className="mt-1 text-[11px] text-rjnx-muted">latency {String(health?.latencyMs ?? "—")} ms · v{String(health?.version ?? "—")}</p></Card>
        <Card className="p-4"><p className="font-display text-[10px] uppercase tracking-[0.18em] text-rjnx-muted">Database</p><p className={`mt-1 font-display text-xl font-bold ${database.connected ? "text-rjnx-success" : "text-rjnx-danger"}`}>{database.connected ? "Connected" : "Offline"}</p><p className="mt-1 text-[11px] text-rjnx-muted">migrations {database.migrated ? "applied" : "pending"}</p></Card>
        <Card className="p-4"><p className="font-display text-[10px] uppercase tracking-[0.18em] text-rjnx-muted">Email provider</p><p className="mt-1 font-display text-xl font-bold text-white">{String(email.provider ?? "outbox")}</p><p className="mt-1 text-[11px] text-rjnx-muted">{email.provider === "outbox" ? "messages stored in outbox" : "delivering"}</p></Card>
        <Card className="p-4"><p className="font-display text-[10px] uppercase tracking-[0.18em] text-rjnx-muted">Android push</p><p className={`mt-1 font-display text-xl font-bold ${pushConfig.expoEnabled ? "text-rjnx-success" : "text-rjnx-muted"}`}>{pushConfig.expoEnabled ? "Enabled" : "Disabled"}</p><p className="mt-1 text-[11px] text-rjnx-muted">Expo Push → FCM</p></Card>
      </div>

      <Panel title="Queue depth" subtitle="Backlogs that need staff attention right now" action={<Button size="sm" variant="neon" loading={busy} onClick={recalculate}>Recalculate rankings</Button>}>
        {stats ? (
          <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Pending registrations", stats.counters.pendingRegistrations],
              ["Results awaiting review", stats.counters.pendingResults],
              ["Open disputes", stats.counters.openDisputes],
              ["Open reports", stats.counters.openReports],
            ].map(([label, value]) => (
              <Card key={String(label)} className="p-4">
                <p className="font-display text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">{label}</p>
                <p className={`mt-1 font-display text-2xl font-bold ${Number(value) > 0 ? "text-rjnx-gold" : "text-rjnx-success"}`}>{formatNumber(Number(value ?? 0))}</p>
              </Card>
            ))}
          </div>
        ) : <div className="space-y-2 p-5">{Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>}
      </Panel>
    </div>
  );
}

/* -------------------------------- brackets -------------------------------- */

type BracketTournament = { id: string; name: string; tournamentCode: string; status: string; approved: number; pending: number; maxParticipants: number; minParticipants?: number; startsAt: string; slug: string };

function BracketsAdmin() {
  const { push } = useToast();
  const { rows, error, loading, reload } = useResource<BracketTournament>("/admin/tournaments?limit=50", []);
  const [target, setTarget] = useState<BracketTournament | null>(null);
  const [stages, setStages] = useState<string[]>(["group", "semifinal", "final"]);
  const [minutesBetween, setMinutesBetween] = useState("90");
  const [firstStart, setFirstStart] = useState("");
  const [standings, setStandings] = useState<Array<{ position: number; name: string; sub: string | null; matchesPlayed: number; wins: number; kills: number; totalPoints: number }> | null>(null);
  const [busy, setBusy] = useState(false);

  const openStandings = async (tournament: BracketTournament) => {
    setTarget(tournament);
    setStandings(null);
    try {
      const res = await api.get<{ items: typeof standings }>(`/admin/standings?tournamentId=${tournament.id}`);
      setStandings(res.items ?? []);
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Could not compute standings", "error"); }
  };

  const generate = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const res = await api.post<{ created: number; stagePlan: Array<{ stage: string; label: string; rounds: number }> }>(`/tournaments/${target.id}/generate-bracket`, {
        count: 1, stage: stages[0] ?? "group", stages, minutesBetween: Number(minutesBetween), firstStart: firstStart || undefined,
      });
      push(`Bracket generated — ${res.created} fixtures across ${res.stagePlan.length} stages`, "success");
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Bracket generation failed", "error"); }
    finally { setBusy(false); }
  };

  const publish = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const res = await api.post<{ winner: { name: string; totalPoints: number } }>(`/tournaments/${target.id}/publish-standings`, { announce: true });
      push(`Standings published — champion ${res.winner.name} (${res.winner.totalPoints} pts)`, "success");
      setTarget(null);
      void reload();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Could not publish standings", "error"); }
    finally { setBusy(false); }
  };

  const STAGE_OPTIONS = ["group", "qualifier", "quarterfinal", "semifinal", "final"];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={reload} loading={loading}>Refresh</Button>
        <span className="text-[11px] text-rjnx-muted">Seeding uses verified player ratings; group lobbies are distributed round-robin.</span>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : null}
      <Panel title="Tournaments" subtitle="Generate a multi-stage bracket or publish final standings">
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <DataTable rows={rows} keyFor={(r) => r.id} empty="No tournaments"
            columns={[
              { key: "name", label: "Tournament", render: (r) => (<span><Link href={`/tournaments/${r.slug}`} className="block font-display text-sm font-semibold text-white hover:text-rjnx-pink">{r.name}</Link><span className="block font-mono text-[10px] text-rjnx-muted">{r.tournamentCode} · starts {relativeTime(r.startsAt)}</span></span>) },
              { key: "entries", label: "Entries", render: (r) => <span className="text-xs text-white">{r.approved}/{r.maxParticipants}{r.pending ? <span className="block text-[10px] text-rjnx-gold">{r.pending} pending</span> : null}</span>, className: "text-right" },
              { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} /> },
              { key: "actions", label: "Actions", render: (r) => (
                <span className="flex justify-end gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => openStandings(r)}>Standings</Button>
                  <Button size="sm" onClick={() => { setTarget(r); setStandings(null); }}>Bracket</Button>
                </span>
              ), className: "text-right" },
            ]} />
        )}
      </Panel>

      <Modal open={Boolean(target)} onClose={() => setTarget(null)} title={target ? `${target.name}` : ""} description={standings ? "Live standings computed from published results" : "Multi-stage bracket generation"} size="lg"
        footer={
          standings ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setTarget(null)}>Close</Button>
              <Button size="sm" loading={busy} disabled={!standings.length} onClick={publish}>Publish standings &amp; winner</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" size="sm" onClick={() => setTarget(null)}>Cancel</Button>
              <Button size="sm" loading={busy} onClick={generate}>Generate bracket</Button>
            </>
          )
        }>
        {standings ? (
          standings.length === 0 ? <EmptyState title="No published results" description="Standings can only be computed from verified, published matches." /> : (
            <DataTable rows={standings} keyFor={(r) => String(r.position)}
              columns={[
                { key: "pos", label: "#", render: (r) => <span className="font-display text-sm font-bold text-white">{r.position}</span> },
                { key: "who", label: "Competitor", render: (r) => (<span><span className="block font-display text-sm text-white">{r.name}</span><span className="block font-mono text-[10px] text-rjnx-muted">{r.sub ?? ""}</span></span>) },
                { key: "m", label: "M", render: (r) => <span className="text-xs">{r.matchesPlayed}</span>, className: "text-right" },
                { key: "w", label: "W", render: (r) => <span className="text-xs">{r.wins}</span>, className: "text-right" },
                { key: "k", label: "Kills", render: (r) => <span className="text-xs">{r.kills}</span>, className: "text-right" },
                { key: "pts", label: "Points", render: (r) => <span className="font-display text-sm font-bold text-rjnx-success">{r.totalPoints}</span>, className: "text-right" },
              ]} />
          )
        ) : (
          <div className="space-y-4">
            <Field label="Stages" hint="Ordered — the last stage is the final">
              <div className="flex flex-wrap gap-2">
                {STAGE_OPTIONS.map((stage) => (
                  <label key={stage} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs ${stages.includes(stage) ? "border-rjnx-purple/50 bg-rjnx-purple/12 text-white" : "border-rjnx-line text-rjnx-muted"}`}>
                    <input type="checkbox" className="accent-rjnx-purple" checked={stages.includes(stage)}
                      onChange={(e) => setStages(e.target.checked ? [...stages, stage] : stages.filter((s) => s !== stage))} />
                    {stage}
                  </label>
                ))}
              </div>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="First fixture"><Input type="datetime-local" value={firstStart} onChange={(e) => setFirstStart(e.target.value)} /></Field>
              <Field label="Minutes between fixtures"><Input type="number" min={15} max={1440} value={minutesBetween} onChange={(e) => setMinutesBetween(e.target.value)} /></Field>
            </div>
            <p className="rounded-lg border border-rjnx-line bg-rjnx-black/40 p-3 text-xs text-rjnx-muted">
              {target?.approved ?? 0} approved entries · minimum required {target?.minParticipants ?? 2}. Competitors are seeded by rating; group stages split
              round-robin into lobbies and knockout stages take the top seeds.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ------------------------------ leaderboard ctl --------------------------- */

function LeaderboardAdmin() {
  const { push } = useToast();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ players: number; teams: number } | null>(null);
  const [board, setBoard] = useState<Array<{ position: number; username: string; playerId: string; rating: number; wins: number; losses: number; matchesPlayed: number; winRate: number; rankTier: string }> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ items: Array<{ position: number; username: string; playerId: string; rating: number; wins: number; losses: number; matchesPlayed: number; winRate: number; rankTier: string }> }>("/leaderboard?limit=25");
      setBoard(res.items);
    } catch { setBoard([]); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const recalculate = async () => {
    setBusy(true);
    try {
      const res = await api.post<{ players: number; teams: number }>("/admin/recalculate", {});
      setResult(res);
      push(`Recomputed ${res.players} players and ${res.teams} teams`, "success");
      void load();
    } catch (e) { push(e instanceof ApiClientError ? e.message : "Recalculation failed", "error"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Ranking engine</h2>
        <p className="mt-2 text-xs leading-relaxed text-rjnx-muted">
          Ratings, global ranks and achievements are derived from published match results. Use recalculation after a bulk score correction,
          a restored backup or a rules change to rebuild every aggregate from source data.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button loading={busy} icon={<IconRefresh size={13} />} onClick={recalculate}>Recalculate all rankings</Button>
          {result ? <span className="text-xs text-rjnx-success">Last run: {result.players} players · {result.teams} teams</span> : null}
        </div>
      </Card>
      <Panel title="Current global leaderboard" subtitle="Top 25 by rating, then points, then wins">
        {!board ? <div className="space-y-2 p-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div> : (
          <DataTable rows={board} keyFor={(r) => r.playerId} empty="No ranked players yet"
            columns={[
              { key: "pos", label: "#", render: (r) => <span className="font-display text-sm font-bold text-white">{r.position}</span> },
              { key: "who", label: "Player", render: (r) => (<span><Link href={`/players/${r.playerId}`} className="block font-display text-sm font-semibold text-white hover:text-rjnx-pink">{r.username}</Link><span className="block font-mono text-[10px] text-rjnx-muted">{r.playerId}</span></span>) },
              { key: "tier", label: "Tier", render: (r) => <Badge>{r.rankTier}</Badge> },
              { key: "record", label: "Record", render: (r) => <span className="text-xs text-white">{r.wins}W-{r.losses}L · {r.winRate}%</span>, className: "text-right" },
              { key: "matches", label: "Matches", render: (r) => <span className="text-xs text-rjnx-muted">{r.matchesPlayed}</span>, className: "text-right" },
              { key: "rating", label: "Rating", render: (r) => <span className="font-display text-sm font-bold text-rjnx-success">{r.rating}</span>, className: "text-right" },
            ]} />
        )}
      </Panel>
    </div>
  );
}

/* ------------------------------ maintenance ------------------------------- */

function MaintenanceCard() {
  const { push } = useToast();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<{ settings: Record<string, { enabled?: boolean; message?: string }> }>("/public/settings")
      .then((res) => {
        const mode = res.settings.maintenance_mode;
        setEnabled(Boolean(mode?.enabled));
        setMessage(mode?.message ?? "");
      })
      .catch(() => setEnabled(false));
  }, []);

  const save = async (next: boolean) => {
    setBusy(true);
    try {
      await api.patch("/admin/settings/maintenance", { enabled: next, message: message || undefined });
      setEnabled(next);
      push(next ? "Maintenance mode enabled — non-staff traffic receives 503" : "Maintenance mode disabled", "success");
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Could not update maintenance mode", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className={`p-5 ${enabled ? "border-rjnx-gold/45" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Maintenance mode</h2>
          <p className="mt-1 max-w-2xl text-xs text-rjnx-muted">
            When enabled every non-staff API request returns <code className="font-mono text-white/80">503 maintenance_mode</code> and players see the message below.
            Auth and health endpoints stay reachable so staff can always recover the platform.
          </p>
        </div>
        <StatusPill status={enabled ? "disputed" : "active"} label={enabled === null ? "loading" : enabled ? "enabled" : "disabled"} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
        <Field label="Public message">
          <Input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={400} placeholder="Scheduled maintenance — live lobbies unaffected." />
        </Field>
        <div className="flex items-end">
          <Button variant={enabled ? "outline" : "danger"} loading={busy} disabled={enabled === null} onClick={() => save(!enabled)}>
            {enabled ? "Disable maintenance" : "Enable maintenance"}
          </Button>
        </div>
      </div>
    </Card>
  );
}
