"use client";

/**
 * Player dashboard sections. Every panel loads from the validated REST API and
 * renders skeleton, empty and error states — no placeholder buttons anywhere.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, ApiClientError } from "@/lib/client-api";
import {
  Avatar, Badge, Button, Card, ConfirmDialog, CopyButton, DataTable, EmptyState, ErrorState, Field, Input, LinkButton,
  Modal, ProgressBar, Select, Skeleton, Stat, StatusPill, Tabs, Textarea, useToast,
} from "./ui";
import { TeamActions } from "./team-actions";
import { IconBell, IconBolt, IconCheck, IconGamepad, IconLock, IconPlus, IconRefresh, IconShield, IconTrophy, IconUsers, IconX } from "./icons";
import { ACHIEVEMENT_ICONS } from "./icons";
import { formatDateTime, formatNumber, relativeTime, winRate } from "@/lib/format";

type Section = "matches" | "tournaments" | "teams" | "achievements" | "notifications" | "support" | "profile" | "security";

type Profile = {
  playerId: string; username: string; displayName: string | null; avatarUrl: string | null; inGameName: string | null;
  gameUid: string | null; favoriteGameId: string | null; teamId: string | null; country: string | null; region: string | null;
  bio: string | null; matchesPlayed: number; wins: number; losses: number; kills: number; points: number; rating: number;
  currentStreak: number; bestStreak: number; tournamentsPlayed: number; tournamentsWon: number; rankTier: string;
  globalRank: number | null; achievementPoints: number; referralCode: string | null; rewardPoints: number;
};

type TeamLite = { id: string; name: string; tag: string | null; logoUrl: string | null; captainId: string | null; description: string | null; country: string | null; region: string | null; isPublic: boolean; gameId: string | null };

export function DashboardSections({ section, profile, email, emailVerifiedAt, roles, team }: { section: Section; profile: Profile; email: string; emailVerifiedAt: string | null; roles: string[]; team: TeamLite | null }) {
  const titles: Record<Section, { title: string; subtitle: string }> = {
    matches: { title: "My matches", subtitle: "Fixtures, countdowns, private room access, result submission and disputes." },
    tournaments: { title: "My tournaments", subtitle: "Registrations, waitlist positions and open events you can still join." },
    teams: { title: "Teams", subtitle: "Your roster, invitations and team statistics." },
    achievements: { title: "Achievements", subtitle: "Unlocked automatically when the underlying condition is genuinely met." },
    notifications: { title: "Notifications", subtitle: "Tournament, match, team and account updates. Push delivery uses Expo Push." },
    support: { title: "Support tickets", subtitle: "Open a ticket, follow the thread and rate the resolution. Staff replies notify you in app and on Android push." },
    profile: { title: "Player profile", subtitle: "Editable competitive identity. Statistics recompute from published results." },
    security: { title: "Security & sessions", subtitle: "Password, devices, sessions and account status." },
  };
  const copy = titles[section];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold uppercase tracking-tight text-white">{copy.title}</h1>
        <p className="mt-1 text-sm text-rjnx-muted">{copy.subtitle}</p>
      </div>
      {section === "matches" ? <MatchesPanel /> : null}
      {section === "tournaments" ? <TournamentsPanel profile={profile} /> : null}
      {section === "teams" ? <TeamsPanel profile={profile} team={team} /> : null}
      {section === "achievements" ? <AchievementsPanel /> : null}
      {section === "notifications" ? <NotificationsPanel /> : null}
      {section === "support" ? <SupportPanel /> : null}
      {section === "profile" ? <ProfilePanel profile={profile} email={email} emailVerifiedAt={emailVerifiedAt} roles={roles} /> : null}
      {section === "security" ? <SecurityPanel email={email} /> : null}
    </div>
  );
}

/* --------------------------------- matches -------------------------------- */

type MyMatch = { id: string; matchCode: string; name: string; stage: string; mapName: string | null; scheduledAt: string; status: string; resultStatus: string; roomReleasedAt: string | null; tournamentName: string | null };

function MatchesPanel() {
  const [rows, setRows] = useState<MyMatch[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"upcoming" | "live" | "completed">("upcoming");

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api.get<{ items: MyMatch[] }>("/matches?mine=true&limit=60");
      setRows(res.items);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Could not load matches");
      setRows([]);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    if (!rows) return [];
    if (tab === "upcoming") return rows.filter((m) => m.status === "scheduled");
    if (tab === "live") return rows.filter((m) => m.status === "live" || m.status === "awaiting_results" || m.status === "disputed");
    return rows.filter((m) => m.status === "completed" || m.status === "cancelled");
  }, [rows, tab]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          active={tab}
          onChange={setTab}
          tabs={[
            { key: "upcoming", label: "Upcoming", count: rows?.filter((m) => m.status === "scheduled").length },
            { key: "live", label: "Ongoing", count: rows?.filter((m) => ["live", "awaiting_results", "disputed"].includes(m.status)).length },
            { key: "completed", label: "Completed", count: rows?.filter((m) => ["completed", "cancelled"].includes(m.status)).length },
          ]}
        />
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={load}>Refresh</Button>
      </div>

      {error ? <ErrorState message={error} onRetry={load} /> : null}
      {!rows ? <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div> : null}
      {rows && filtered.length === 0 ? <EmptyState icon={<IconGamepad size={26} />} title={`No ${tab} matches`} description="Register for a tournament to populate this list." action={<LinkButton href="/tournaments" size="sm">Browse tournaments</LinkButton>} /> : null}

      <div className="grid gap-3">
        {filtered.map((m) => (
          <Card key={m.id} className="p-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">{m.matchCode}</p>
                <p className="mt-0.5 truncate font-display text-sm font-bold uppercase tracking-wide text-white">{m.name}</p>
                <p className="mt-1 text-xs text-rjnx-muted">{m.tournamentName ?? "Friendly"} · {m.mapName ?? "Map TBA"} · {formatDateTime(m.scheduledAt)} · {relativeTime(m.scheduledAt)}</p>
              </div>
              <div className="flex items-center gap-2">
                {m.roomReleasedAt ? <Badge tone="border-emerald-500/40 bg-emerald-500/10 text-emerald-300"><IconLock size={11} /> Room released</Badge> : <Badge><IconLock size={11} /> Sealed</Badge>}
                <StatusPill status={m.status} />
                {m.resultStatus !== "none" ? <StatusPill status={m.resultStatus} label={`Result ${m.resultStatus}`} /> : null}
                <Link href={`/matches/${m.id}`}><Button size="sm" variant="outline">Open</Button></Link>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------- tournaments ------------------------------ */

function TournamentsPanel({ profile }: { profile: Profile }) {
  const [mine, setMine] = useState<Array<{ id: string; name: string; slug: string; status: string; startsAt: string; registrationStatus: string }> | null>(null);
  const [openEvents, setOpenEvents] = useState<Array<{ id: string; name: string; slug: string; status: string; startsAt: string; prizePool: number; maxParticipants: number; registered: number; myStatus: string | null; registrationOpen: boolean }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { push } = useToast();

  const load = useCallback(async () => {
    setError(null);
    try {
      const [player, list] = await Promise.all([
        api.get<{ tournamentHistory: Array<{ id: string; name: string; slug: string; status: string; startsAt: string; registrationStatus: string }> }>(`/players/${profile.playerId}`),
        api.get<{ items: Array<{ id: string; name: string; slug: string; status: string; startsAt: string; prizePool: number; maxParticipants: number; registered: number; myStatus: string | null; registrationOpen: boolean }> }>("/tournaments?limit=30"),
      ]);
      setMine(player.tournamentHistory);
      setOpenEvents(list.items);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Could not load tournaments");
    }
  }, [profile.playerId]);

  useEffect(() => { void load(); }, [load]);

  const cancel = async (slug: string, id: string) => {
    setBusyId(id);
    try {
      await api.post(`/tournaments/${id}/cancel`, {});
      push("Registration cancelled", "info");
      void load();
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Cancel failed", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {error ? <ErrorState message={error} onRetry={load} /> : null}
      <Card>
        <div className="flex items-center justify-between gap-3 border-b border-rjnx-line px-5 py-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">My registrations</h2>
          <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={load}>Refresh</Button>
        </div>
        {!mine ? <div className="space-y-2 p-5">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div> : mine.length === 0 ? (
          <div className="p-5"><EmptyState icon={<IconTrophy size={26} />} title="No registrations" description="Enter your first free tournament." action={<LinkButton href="/tournaments" size="sm">Browse events</LinkButton>} /></div>
        ) : (
          <ul className="divide-y divide-rjnx-line/60">
            {mine.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <Link href={`/tournaments/${t.slug}`} className="min-w-0 flex-1">
                  <span className="block truncate font-display text-sm font-semibold text-white hover:text-rjnx-red">{t.name}</span>
                  <span className="block text-xs text-rjnx-muted">Starts {formatDateTime(t.startsAt)}</span>
                </Link>
                <StatusPill status={t.registrationStatus} label={`Registration ${t.registrationStatus}`} />
                <StatusPill status={t.status} />
                {["approved", "pending", "waitlisted"].includes(t.registrationStatus) ? (
                  <Button size="sm" variant="ghost" loading={busyId === t.id} onClick={() => cancel(t.slug, t.id)}>Cancel</Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <div className="border-b border-rjnx-line px-5 py-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Available events</h2>
          <p className="mt-1 text-xs text-rjnx-muted">Registration status is live from the database, including your own entry state.</p>
        </div>
        {!openEvents ? <div className="space-y-2 p-5">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div> : (
          <DataTable
            rows={openEvents}
            keyFor={(r) => r.id}
            empty="No published tournaments right now"
            columns={[
              { key: "name", label: "Tournament", render: (r) => <Link href={`/tournaments/${r.slug}`} className="font-display text-sm font-semibold text-white hover:text-rjnx-red">{r.name}</Link> },
              { key: "starts", label: "Starts", render: (r) => <span className="text-xs text-rjnx-muted">{relativeTime(r.startsAt)}</span> },
              { key: "prize", label: "Prize", render: (r) => <span className="font-display text-sm font-bold text-rjnx-gold">{r.prizePool ? `$${formatNumber(r.prizePool)}` : "Free"}</span>, className: "text-right" },
              { key: "slots", label: "Slots", render: (r) => <span className="text-xs text-white">{r.registered}/{r.maxParticipants}</span>, className: "text-right" },
              { key: "mine", label: "My status", render: (r) => (r.myStatus ? <StatusPill status={r.myStatus} /> : <span className="text-xs text-rjnx-muted">—</span>), className: "text-right" },
              { key: "action", label: "", render: (r) => (r.registrationOpen ? <Link href={`/tournaments/${r.slug}`}><Button size="sm">{r.myStatus ? "Manage" : "Register"}</Button></Link> : <Badge>Closed</Badge>), className: "text-right" },
            ]}
          />
        )}
      </Card>
    </div>
  );
}

/* ---------------------------------- teams --------------------------------- */

type Invitation = { id: string; status: string; message: string | null; createdAt: string; teamId: string; teamName: string; teamTag: string | null; captainName: string | null };
type TeamDetail = { team: { id: string; name: string; tag: string | null; logoUrl: string | null; description: string | null; rating: number; wins: number; losses: number; matchesPlayed: number; points: number; captainId: string | null }; members: Array<{ id: string; userId: string; username: string; role: string; joinedAt: string }>; canManage: boolean; isMember: boolean };

function TeamsPanel({ profile, team: initialTeam }: { profile: Profile; team: TeamLite | null }) {
  const [invitations, setInvitations] = useState<Invitation[] | null>(null);
  const [detail, setDetail] = useState<TeamDetail | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", tag: "", description: "", country: profile.country ?? "" });
  const { push } = useToast();
  const router = useRouter();

  const load = useCallback(async () => {
    setError(null);
    try {
      const inv = await api.get<{ items: Invitation[] }>("/invitations");
      setInvitations(inv.items.filter((i) => i.status === "pending"));
      if (profile.teamId) {
        const res = await api.get<TeamDetail>(`/teams/${profile.teamId}`);
        setDetail(res);
      } else {
        setDetail(null);
      }
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Could not load team data");
    }
  }, [profile.teamId]);

  useEffect(() => { void load(); }, [load]);

  const respond = async (invitationId: string, decision: "accepted" | "rejected") => {
    setBusy(true);
    try {
      await api.post("/invitations", { invitationId, decision });
      push(decision === "accepted" ? "Invitation accepted — welcome to the roster" : "Invitation rejected", "success");
      void load();
      router.refresh();
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Could not respond", "error");
    } finally {
      setBusy(false);
    }
  };

  const createTeam = async () => {
    setBusy(true);
    try {
      const created = await api.post<{ id: string }>("/teams", { name: form.name, tag: form.tag || undefined, description: form.description || undefined, country: form.country || undefined });
      push("Team created — you are the captain", "success");
      setCreateOpen(false);
      setForm({ name: "", tag: "", description: "", country: form.country });
      router.refresh();
      void load();
      void created;
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Could not create the team", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {error ? <ErrorState message={error} onRetry={load} /> : null}

      {invitations && invitations.length > 0 ? (
        <Card className="border-rjnx-gold/30">
          <div className="border-b border-rjnx-line px-5 py-4">
            <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.14em] text-rjnx-gold"><IconUsers size={14} /> Pending invitations ({invitations.length})</h2>
          </div>
          <ul className="divide-y divide-rjnx-line/60">
            {invitations.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <Avatar name={inv.teamName} size={36} />
                <div className="min-w-0 flex-1">
                  <Link href={`/teams/${inv.teamId}`} className="block truncate font-display text-sm font-semibold text-white hover:text-rjnx-red">{inv.teamName}{inv.teamTag ? ` [${inv.teamTag}]` : ""}</Link>
                  <p className="mt-0.5 line-clamp-1 text-xs text-rjnx-muted">{inv.message ?? `Invited by ${inv.captainName ?? "the captain"} · ${relativeTime(inv.createdAt)}`}</p>
                </div>
                <Button size="sm" loading={busy} icon={<IconCheck size={13} />} onClick={() => respond(inv.id, "accepted")}>Accept</Button>
                <Button size="sm" variant="ghost" loading={busy} icon={<IconX size={13} />} onClick={() => respond(inv.id, "rejected")}>Reject</Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {initialTeam && detail ? (
        <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
          <div className="space-y-5">
            <Card className="p-5">
              <div className="flex items-start gap-4">
                <Avatar name={detail.team.name} src={detail.team.logoUrl} size={56} />
                <div className="min-w-0 flex-1">
                  <Link href={`/teams/${detail.team.id}`} className="font-display text-lg font-bold uppercase tracking-wide text-white hover:text-rjnx-red">{detail.team.name}</Link>
                  <p className="mt-1 text-xs text-rjnx-muted">{detail.team.description ?? "No description yet."}</p>
                </div>
                <Badge tone="border-rjnx-mint/40 bg-rjnx-mint/10 text-rjnx-mint">{detail.team.rating} rating</Badge>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Record" value={`${detail.team.wins}-${detail.team.losses}`} />
                <Stat label="Matches" value={detail.team.matchesPlayed} />
                <Stat label="Win rate" value={`${winRate(detail.team.wins, detail.team.matchesPlayed)}%`} tone="mint" />
                <Stat label="Points" value={formatNumber(detail.team.points)} tone="gold" />
              </div>
            </Card>

            <Card>
              <div className="border-b border-rjnx-line px-5 py-4"><h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Roster</h2></div>
              <ul className="divide-y divide-rjnx-line/60">
                {detail.members.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                    <Avatar name={m.username} size={30} />
                    <span className="min-w-0 flex-1 truncate font-display text-sm text-white">{m.username}</span>
                    <Badge tone={m.role === "captain" ? "border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold" : undefined}>{m.role}</Badge>
                    <span className="text-[11px] text-rjnx-muted">joined {relativeTime(m.joinedAt)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          <TeamActions
            teamId={detail.team.id}
            canManage={detail.canManage}
            isMember={detail.isMember}
            isCaptain={detail.team.captainId === profile.playerId ? false : detail.canManage}
            members={detail.members}
            maxed={detail.members.length >= 10}
          />
        </div>
      ) : (
        <Card className="p-8 text-center">
          <IconUsers size={28} className="mx-auto text-rjnx-red/60" />
          <p className="mt-4 font-display text-base font-bold uppercase tracking-wide text-white">You are not in a team</p>
          <p className="mt-2 text-sm text-rjnx-muted">Create a roster to enter duo, squad and custom team events — or accept an invitation above.</p>
          <div className="mt-5 flex justify-center"><Button icon={<IconPlus size={14} />} onClick={() => setCreateOpen(true)}>Create a team</Button></div>
        </Card>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a team"
        description="You become captain. Roster limit is 10 players."
        size="sm"
        footer={<><Button variant="ghost" size="sm" onClick={() => setCreateOpen(false)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} disabled={form.name.trim().length < 3} onClick={createTeam}>Create team</Button></>}
      >
        <div className="space-y-4">
          <Field label="Team name" required><Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} maxLength={80} placeholder="Savage Legion" /></Field>
          <Field label="Tag" hint="2–8 characters, shown next to player names"><Input value={form.tag} onChange={(e) => setForm((f) => ({ ...f, tag: e.target.value.toUpperCase() }))} maxLength={8} placeholder="SVGL" /></Field>
          <Field label="Description"><Textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} maxLength={2000} /></Field>
          <Field label="Country"><Input value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))} maxLength={64} /></Field>
        </div>
      </Modal>
    </div>
  );
}

/* ------------------------------- achievements ----------------------------- */

function AchievementsPanel() {
  const [rows, setRows] = useState<Array<{ id: string; name: string; description: string; icon: string; tier: string; points: number; awardedAt: string | Date | null; criteria: { type: string; threshold?: number } }> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<Record<string, number> | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api.get<{ achievements: Array<{ id: string; name: string; description: string; icon: string; tier: string; points: number; awardedAt: string | Date | null; criteria: { type: string; threshold?: number } }>; stats: Record<string, number> }>("/players/me");
      setRows(res.achievements);
      setStats(res.stats);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Could not load achievements");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  const unlocked = rows?.filter((r) => r.awardedAt) ?? [];

  return (
    <div className="space-y-5">
      {stats ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Unlocked" value={`${unlocked.length}/${rows?.length ?? 0}`} tone="gold" icon={<IconShield size={14} />} />
          <Stat label="Achievement points" value={formatNumber(stats.achievementPoints ?? 0)} icon={<IconBolt size={14} />} />
          <Stat label="Reward points" value={formatNumber(stats.rewardPoints ?? 0)} tone="mint" />
          <Stat label="Tournaments won" value={stats.tournamentsWon ?? 0} icon={<IconTrophy size={14} />} />
        </div>
      ) : null}
      {error ? <ErrorState message={error} onRetry={load} /> : null}
      {!rows ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((a) => {
            const Icon = ACHIEVEMENT_ICONS[a.icon] ?? IconTrophy;
            const earned = Boolean(a.awardedAt);
            const metric = stats ? (stats as unknown as Record<string, number>)[a.criteria.type] : undefined;
            const progress = a.criteria.threshold ? Math.min(100, Math.round(((metric ?? 0) / a.criteria.threshold) * 100)) : earned ? 100 : 0;
            return (
              <Card key={a.id} className={`p-5 ${earned ? "border-rjnx-gold/30" : ""}`}>
                <div className="flex items-start gap-3">
                  <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-lg ${earned ? "bg-rjnx-gold/15 text-rjnx-gold" : "bg-white/5 text-rjnx-muted"}`}><Icon size={20} /></span>
                  <div className="min-w-0">
                    <p className="font-display text-sm font-bold uppercase tracking-wide text-white">{a.name}</p>
                    <p className="mt-1 text-xs leading-relaxed text-rjnx-muted">{a.description}</p>
                  </div>
                </div>
                <div className="mt-4"><ProgressBar value={progress} max={100} tone={earned ? "gold" : "red"} /></div>
                <div className="mt-2 flex items-center justify-between text-[11px]">
                  <span className="uppercase tracking-[0.14em] text-rjnx-muted">{a.tier} · +{a.points} pts</span>
                  {earned ? <span className="font-display font-semibold text-rjnx-gold">Unlocked {relativeTime(a.awardedAt)}</span> : <span className="text-rjnx-muted">{progress}% progress</span>}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ notifications ----------------------------- */

type Notification = { id: string; type: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string; pushStatus: string; channel: string };

function NotificationsPanel() {
  const [rows, setRows] = useState<Notification[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [error, setError] = useState<string | null>(null);
  const { push } = useToast();

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api.get<{ items: Notification[]; unread: number }>(`/notifications?limit=60${filter === "unread" ? "&unread=true" : ""}`);
      setRows(res.items);
      setUnread(res.unread);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Could not load notifications");
    }
  }, [filter]);

  useEffect(() => { void load(); }, [load]);

  const act = async (action: "read" | "read_all" | "delete", notificationId?: string) => {
    try {
      await api.post("/notifications", { action, notificationId });
      void load();
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Action failed", "error");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs active={filter} onChange={setFilter} tabs={[{ key: "all", label: "All" }, { key: "unread", label: "Unread", count: unread }]} />
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={load}>Refresh</Button>
        <Button variant="outline" size="sm" icon={<IconCheck size={13} />} onClick={() => act("read_all")} disabled={unread === 0}>Mark all read</Button>
      </div>

      {error ? <ErrorState message={error} onRetry={load} /> : null}
      {!rows ? <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div> : rows.length === 0 ? (
        <EmptyState icon={<IconBell size={26} />} title="No notifications" description="Room releases, result updates, team invitations and announcements land here and on Android push." />
      ) : (
        <div className="space-y-2">
          {rows.map((n) => (
            <Card key={n.id} className={`p-4 ${n.readAt ? "" : "border-rjnx-red/30"}`}>
              <div className="flex flex-wrap items-start gap-3">
                <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-rjnx-line-2" : "bg-rjnx-red"}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-display text-sm font-semibold text-white">{n.title}</p>
                    <Badge>{n.type.replace(/_/g, " ")}</Badge>
                    {n.pushStatus === "sent" ? <Badge tone="border-rjnx-mint/40 bg-rjnx-mint/10 text-rjnx-mint">push sent</Badge> : null}
                    {n.pushStatus === "skipped" ? <Badge tone="border-rjnx-line-2 bg-white/5 text-rjnx-muted">in-app only</Badge> : null}
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-rjnx-muted">{n.body}</p>
                  <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-rjnx-muted/70">{relativeTime(n.createdAt)}</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  {n.link ? <Link href={n.link}><Button size="sm" variant="outline">Open</Button></Link> : null}
                  {n.readAt ? <Button size="sm" variant="ghost" onClick={() => act("read", n.id)}>Mark unread</Button> : <Button size="sm" variant="ghost" onClick={() => act("read", n.id)}>Mark read</Button>}
                  <Button size="sm" variant="ghost" onClick={() => act("delete", n.id)}>Delete</Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/* --------------------------------- profile -------------------------------- */

function ProfilePanel({ profile, email, emailVerifiedAt, roles }: { profile: Profile; email: string; emailVerifiedAt: string | null; roles: string[] }) {
  const router = useRouter();
  const { push } = useToast();
  const [form, setForm] = useState({
    displayName: profile.displayName ?? "",
    inGameName: profile.inGameName ?? "",
    gameUid: profile.gameUid ?? "",
    country: profile.country ?? "",
    region: profile.region ?? "",
    bio: profile.bio ?? "",
    avatarUrl: profile.avatarUrl ?? "",
  });
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await api.patch("/players/me", {
        displayName: form.displayName || null,
        inGameName: form.inGameName || null,
        gameUid: form.gameUid || null,
        country: form.country || null,
        region: form.region || null,
        bio: form.bio || null,
        avatarUrl: form.avatarUrl || null,
      });
      push("Profile updated", "success");
      router.refresh();
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Could not save the profile", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card className="p-6">
        <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Editable profile</h2>
        <p className="mt-1 text-xs text-rjnx-muted">Your player ID, username, rating and match statistics are managed by the platform and cannot be edited.</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="Display name"><Input value={form.displayName} onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))} maxLength={80} /></Field>
          <Field label="In-game name"><Input value={form.inGameName} onChange={(e) => setForm((f) => ({ ...f, inGameName: e.target.value }))} maxLength={48} /></Field>
          <Field label="Game UID" hint="Must match the ID you compete with"><Input value={form.gameUid} onChange={(e) => setForm((f) => ({ ...f, gameUid: e.target.value }))} maxLength={64} /></Field>
          <Field label="Avatar URL"><Input value={form.avatarUrl} onChange={(e) => setForm((f) => ({ ...f, avatarUrl: e.target.value }))} placeholder="https://…" /></Field>
          <Field label="Country"><Input value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))} maxLength={64} /></Field>
          <Field label="Region"><Input value={form.region} onChange={(e) => setForm((f) => ({ ...f, region: e.target.value }))} maxLength={64} /></Field>
          <div className="sm:col-span-2"><Field label="Bio" hint="Max 1000 characters"><Textarea value={form.bio} onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))} maxLength={1000} /></Field></div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={save} loading={busy}>Save changes</Button>
          <Link href={`/players/${profile.playerId}`}><Button variant="outline">View public profile</Button></Link>
        </div>
      </Card>

      <div className="space-y-5">
        <Card className="p-5 text-center">
          <div className="flex justify-center"><Avatar name={profile.username} src={profile.avatarUrl} size={72} /></div>
          <p className="mt-3 font-display text-base font-bold uppercase tracking-wide text-white">{profile.username}</p>
          <p className="font-mono text-[11px] text-rjnx-muted">{profile.playerId}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            <Badge tone="border-rjnx-red/40 bg-rjnx-red/10 text-rjnx-red">{profile.rankTier}</Badge>
            {profile.globalRank ? <Badge tone="border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold">Global #{profile.globalRank}</Badge> : null}
            {roles.filter((r) => r !== "player").map((r) => <Badge key={r} tone="border-rjnx-neon/40 bg-rjnx-neon/10 text-rjnx-neon">{r.replace("_", " ")}</Badge>)}
          </div>
          <dl className="mt-4 space-y-2 text-xs">
            <div className="flex justify-between gap-2"><dt className="text-rjnx-muted">Email</dt><dd className="truncate text-white">{email}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-rjnx-muted">Verified</dt><dd className={emailVerifiedAt ? "text-rjnx-mint" : "text-rjnx-gold"}>{emailVerifiedAt ? relativeTime(emailVerifiedAt) : "Not verified"}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-rjnx-muted">Rating</dt><dd className="text-white">{profile.rating}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-rjnx-muted">Record</dt><dd className="text-white">{profile.wins}W-{profile.losses}L ({winRate(profile.wins, profile.matchesPlayed)}%)</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-rjnx-muted">Kills</dt><dd className="text-white">{formatNumber(profile.kills)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-rjnx-muted">Best streak</dt><dd className="text-white">{profile.bestStreak}</dd></div>
          </dl>
        </Card>

        {profile.referralCode ? (
          <Card className="p-5">
            <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Referral programme</h3>
            <p className="mt-2 text-xs text-rjnx-muted">Share your code — when a new player registers with it you earn 25 reward points.</p>
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-rjnx-line bg-rjnx-black/60 p-3">
              <span className="flex-1 font-mono text-sm font-bold text-rjnx-neon">{profile.referralCode}</span>
              <CopyButton value={profile.referralCode} label="Copy" tone="secondary" />
            </div>
            <p className="mt-2 text-[11px] text-rjnx-muted">Reward balance: {formatNumber(profile.rewardPoints)} pts</p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

/* -------------------------------- security -------------------------------- */

function SecurityPanel({ email }: { email: string }) {
  const router = useRouter();
  const { push } = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [devices, setDevices] = useState<Array<{ id: string; platform: string; deviceName: string | null; isActive: boolean; lastSeenAt: string }> | null>(null);

  useEffect(() => {
    api.get<{ items: Array<{ id: string; platform: string; deviceName: string | null; isActive: boolean; lastSeenAt: string }> }>("/notifications/devices")
      .then((res) => setDevices(res.items))
      .catch(() => setDevices([]));
  }, []);

  const changePassword = async () => {
    if (newPassword !== confirm) { push("Passwords do not match", "error"); return; }
    setBusy(true);
    try {
      await api.post("/auth/change-password", { currentPassword, newPassword });
      push("Password changed", "success");
      setCurrentPassword(""); setNewPassword(""); setConfirm("");
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Could not change the password", "error");
    } finally { setBusy(false); }
  }

  const logout = async () => {
    setBusy(true);
    try {
      await api.post("/auth/logout", {});
      push("Signed out", "success");
      router.push("/");
      router.refresh();
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Logout failed", "error");
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="p-6">
        <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.14em] text-white"><IconLock size={14} className="text-rjnx-red" /> Change password</h2>
        <p className="mt-1 text-xs text-rjnx-muted">Passwords are hashed with scrypt. Changing your password keeps this session but blocks re-use of the old one.</p>
        <div className="mt-5 space-y-4">
          <Field label="Current password" required><Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" /></Field>
          <Field label="New password" required hint="10+ characters with upper, lower, number and symbol"><Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" /></Field>
          <Field label="Confirm new password" required><Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" invalid={Boolean(confirm) && confirm !== newPassword} /></Field>
          <Button onClick={changePassword} loading={busy} disabled={!currentPassword || !newPassword || !confirm}>Update password</Button>
        </div>
      </Card>

      <div className="space-y-5">
        <Card className="p-6">
          <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.14em] text-white"><IconBell size={14} className="text-rjnx-red" /> Push devices</h2>
          <p className="mt-1 text-xs text-rjnx-muted">Registered by the Android app after login. Web sessions receive in-app notifications only.</p>
          {!devices ? <div className="mt-4 space-y-2">{Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : devices.length === 0 ? (
            <p className="mt-4 text-xs text-rjnx-muted">No push devices registered yet. Install the Android app and sign in to enable push notifications.</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {devices.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 rounded-lg border border-rjnx-line bg-rjnx-black/40 px-3 py-2 text-xs">
                  <span className="text-white">{d.platform}{d.deviceName ? ` · ${d.deviceName}` : ""}</span>
                  <span className="text-rjnx-muted">{d.isActive ? "active" : "disabled"} · seen {relativeTime(d.lastSeenAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-6">
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Session</h2>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between gap-2"><dt className="text-rjnx-muted">Signed in as</dt><dd className="truncate text-white">{email}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-rjnx-muted">Session lifetime</dt><dd className="text-white">7 days (sliding)</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-rjnx-muted">Cookie</dt><dd className="font-mono text-white">rjnx_session · HttpOnly · SameSite=Lax</dd></div>
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="danger" onClick={logout} loading={busy}>Sign out</Button>
            <Link href="/forgot-password"><Button variant="outline">Reset by email</Button></Link>
          </div>
        </Card>
      </div>
    </div>
  );
}


/* --------------------------------- support -------------------------------- */

type Ticket = {
  id: string; ticketCode: string; subject: string; category: string; priority: string; status: string;
  createdAt: string; lastMessageAt: string; messageCount?: number; satisfaction: number | null;
};
type TicketThread = {
  ticket: Ticket & { assignedTo: string | null };
  messages: Array<{ id: string; body: string; isStaff: boolean; internal: boolean; createdAt: string; authorName: string | null }>;
  attachments: Array<{ id: string; fileName: string; mimeType: string; sizeBytes: number; messageId: string | null }>;
  assignee: string | null;
};

function SupportPanel() {
  const { push } = useToast();
  const [rows, setRows] = useState<Ticket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [thread, setThread] = useState<TicketThread | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ subject: "", category: "tournament", priority: "normal", body: "" });

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api.get<{ items: Ticket[] }>("/support?limit=40");
      setRows(res.items);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Could not load tickets");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const openThread = async (id: string) => {
    setActiveId(id);
    setThread(null);
    try {
      setThread(await api.get<TicketThread>(`/support/${id}`));
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Could not open the ticket", "error");
      setActiveId(null);
    }
  };

  const create = async () => {
    setBusy(true);
    try {
      const res = await api.post<{ ticketCode: string }>("/support", form);
      push(`Ticket ${res.ticketCode} opened — support replies within 24h`, "success");
      setCreating(false);
      setForm({ subject: "", category: "tournament", priority: "normal", body: "" });
      void load();
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Could not open the ticket", "error");
    } finally { setBusy(false); }
  };

  const sendReply = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      await api.post(`/support/${activeId}/messages`, { body: reply });
      setReply("");
      push("Reply sent", "success");
      void openThread(activeId);
      void load();
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Could not send the reply", "error");
    } finally { setBusy(false); }
  };

  const rate = async (satisfaction: number) => {
    if (!activeId) return;
    setBusy(true);
    try {
      await api.post(`/support/${activeId}/rate`, { satisfaction });
      push("Thanks for the feedback", "success");
      setActiveId(null);
      void load();
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Could not rate the ticket", "error");
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" icon={<IconPlus size={13} />} onClick={() => setCreating(true)}>New ticket</Button>
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={load}>Refresh</Button>
      </div>

      {error ? <ErrorState message={error} onRetry={load} /> : null}

      <Card>
        <div className="border-b border-rjnx-line px-5 py-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">My tickets</h2>
          <p className="mt-1 text-xs text-rjnx-muted">Categories: account, tournament, payment, technical, report.</p>
        </div>
        {!rows ? <div className="space-y-2 p-5">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div> : rows.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={<IconBell size={24} />} title="No tickets yet" description="Anything blocking your competition — open a ticket and the support staff will pick it up." action={<Button size="sm" onClick={() => setCreating(true)}>Open a ticket</Button>} />
          </div>
        ) : (
          <ul className="divide-y divide-rjnx-line/60">
            {rows.map((t) => (
              <li key={t.id}>
                <button onClick={() => openThread(t.id)} className="flex w-full flex-wrap items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-white/[0.03]">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-sm font-semibold text-white">{t.subject}</span>
                    <span className="block font-mono text-[10px] text-rjnx-muted">{t.ticketCode} · {t.category} · updated {relativeTime(t.lastMessageAt)}</span>
                  </span>
                  <StatusPill status={t.priority} label={t.priority} />
                  <StatusPill status={t.status} label={t.status.replace(/_/g, " ")} />
                  {t.satisfaction ? <Badge tone="border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold">{t.satisfaction}/5</Badge> : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal open={creating} onClose={() => setCreating(false)} title="Open a support ticket" description="Include match codes and timestamps — it gets you a faster answer." size="md"
        footer={<><Button variant="ghost" size="sm" onClick={() => setCreating(false)} disabled={busy}>Cancel</Button><Button size="sm" loading={busy} disabled={form.subject.trim().length < 5 || form.body.trim().length < 10} onClick={create}>Submit ticket</Button></>}>
        <div className="space-y-4">
          <Field label="Subject" required><Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} maxLength={200} placeholder="Room ID never appeared for RJNX-M-0004" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category">
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {["account", "tournament", "payment", "technical", "report", "other"].map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Priority">
              <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                {["low", "normal", "high", "urgent"].map((p) => <option key={p} value={p}>{p}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Details" required hint="Minimum 10 characters"><Textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
        </div>
      </Modal>

      <Modal open={Boolean(activeId)} onClose={() => setActiveId(null)} title={thread ? `${thread.ticket.ticketCode} — ${thread.ticket.subject}` : "Ticket"} size="lg"
        footer={
          thread && ["resolved", "closed"].includes(thread.ticket.status) && !thread.ticket.satisfaction ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-rjnx-muted">Rate the resolution:</span>
              {[1, 2, 3, 4, 5].map((n) => <Button key={n} size="sm" variant="ghost" loading={busy} onClick={() => rate(n)}>{n}★</Button>)}
            </div>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setActiveId(null)}>Close</Button>
          )
        }>
        {!thread ? <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div> : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={thread.ticket.status} label={thread.ticket.status.replace(/_/g, " ")} />
              <Badge>{thread.ticket.category}</Badge>
              <Badge tone="border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold">{thread.ticket.priority}</Badge>
              {thread.assignee ? <Badge tone="border-rjnx-neon/40 bg-rjnx-neon/10 text-rjnx-neon">assigned: {thread.assignee}</Badge> : <Badge>unassigned</Badge>}
            </div>

            <ul className="space-y-3">
              {thread.messages.map((m) => (
                <li key={m.id} className={`rounded-lg border p-3 ${m.isStaff ? "border-rjnx-purple/40 bg-rjnx-purple/8" : "border-rjnx-line bg-rjnx-black/40"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-white">{m.isStaff ? `RJNX support${m.authorName ? ` · ${m.authorName}` : ""}` : (m.authorName ?? "You")}</span>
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
                    <li key={a.id}>
                      <a href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-rjnx-line">
                        <img src={`/api/attachments/${a.id}`} alt={a.fileName} className="h-20 w-28 object-cover" />
                        <span className="block px-2 py-1 text-[10px] text-rjnx-muted">{a.fileName}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {["closed"].includes(thread.ticket.status) ? (
              <p className="rounded-lg border border-rjnx-line bg-rjnx-black/40 p-3 text-xs text-rjnx-muted">This ticket is closed. Open a new one if you need further help.</p>
            ) : (
              <div className="space-y-2">
                <Field label="Reply"><Textarea value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Add more detail, a match code or a follow-up question…" /></Field>
                <Button size="sm" loading={busy} disabled={reply.trim().length < 2} onClick={sendReply}>Send reply</Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
