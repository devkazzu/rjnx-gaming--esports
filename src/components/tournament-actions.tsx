"use client";

/**
 * Tournament interaction island: registration, cancellation, roster refresh and
 * private room access. All mutations hit the validated API; the UI never stores
 * room credentials — they are fetched on demand from an authorised endpoint.
 */
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiClientError } from "@/lib/client-api";
import { Avatar, Badge, Button, Card, ConfirmDialog, CopyButton, DataTable, EmptyState, Modal, ProgressBar, StatusPill, useToast } from "./ui";
import { IconChevronRight, IconLock, IconRefresh } from "./icons";
import { formatDateTime, relativeTime } from "@/lib/format";

type Registration = {
  id: string;
  status: string;
  ign: string | null;
  gameUid: string | null;
  waitlistPosition: number | null;
  createdAt: string | Date;
};

type Participant = {
  id: string;
  status: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  playerId: string;
  country: string | null;
  rating: number;
  ign: string | null;
  teamName: string | null;
};

export function TournamentActions({
  tournamentId,
  slug,
  isAuthenticated,
  registrationOpen,
  slotsLeft,
  maxParticipants,
  registered,
  initialRegistration,
  requiresApproval,
  mode,
  teamSize,
}: {
  tournamentId: string;
  slug: string;
  isAuthenticated: boolean;
  registrationOpen: boolean;
  slotsLeft: number;
  maxParticipants: number;
  registered: number;
  initialRegistration: Registration | null;
  requiresApproval: boolean;
  mode: string;
  teamSize: number;
}) {
  const router = useRouter();
  const { push } = useToast();
  const [registration, setRegistration] = useState<Registration | null>(initialRegistration);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [dialog, setDialog] = useState<{ title: string; body: string; tone: "success" | "error" | "info" } | null>(null);

  const submit = useCallback(
    async (action: "register" | "cancel") => {
      if (!isAuthenticated) {
        router.push(`/login?next=/tournaments/${slug}`);
        return;
      }
      setBusy(true);
      try {
        if (action === "register") {
          const res = await api.post<{ registration: Registration; status: string; waitlistPosition: number | null }>(
            `/tournaments/${tournamentId}/register`,
            {},
          );
          setRegistration(res.registration);
          setDialog({
            title: res.status === "approved" ? "Registration confirmed" : res.status === "waitlisted" ? "Added to the waiting list" : "Registration pending approval",
            body:
              res.status === "approved"
                ? "You are in. Room credentials appear in Match Center once the organiser releases them."
                : res.status === "waitlisted"
                  ? `You are at position #${res.waitlistPosition}. You will be promoted automatically when a slot frees up.`
                  : "This event requires staff approval — you will be notified as soon as it is reviewed.",
            tone: res.status === "approved" ? "success" : "info",
          });
          push("Registration submitted", "success");
        } else {
          await api.post(`/tournaments/${tournamentId}/cancel`, {});
          setRegistration(null);
          push("Registration cancelled", "info");
        }
        router.refresh();
      } catch (error) {
        const message = error instanceof ApiClientError ? error.message : "Something went wrong";
        setDialog({ title: "Action failed", body: message, tone: "error" });
        push(message, "error");
      } finally {
        setBusy(false);
        setConfirmCancel(false);
      }
    },
    [isAuthenticated, push, router, slug, tournamentId],
  );

  const status = registration?.status ?? null;
  const canRegister = registrationOpen && (!status || status === "cancelled" || status === "rejected");

  return (
    <>
      <Card className="p-5" glow>
        <div className="flex items-center justify-between gap-3">
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Registration</p>
          <StatusPill status={status ?? (registrationOpen ? "registration_open" : "registration_closed")} label={status ?? undefined} />
        </div>

        <div className="mt-4">
          <div className="mb-1.5 flex justify-between text-xs text-rjnx-muted">
            <span>{registered} / {maxParticipants} confirmed</span>
            <span>{slotsLeft} slots left</span>
          </div>
          <ProgressBar value={registered} max={maxParticipants} tone={slotsLeft === 0 ? "gold" : "red"} />
        </div>

        <ul className="mt-5 space-y-2 text-xs text-rjnx-muted">
          <li className="flex justify-between gap-3"><span>Format</span><span className="font-semibold text-white">{mode.toUpperCase()} · {teamSize} per entry</span></li>
          <li className="flex justify-between gap-3"><span>Approval</span><span className="font-semibold text-white">{requiresApproval ? "Staff approval required" : "Instant confirmation"}</span></li>
          <li className="flex justify-between gap-3"><span>Waitlist</span><span className="font-semibold text-white">{slotsLeft > 0 ? "Not needed" : "Automatic promotion"}</span></li>
        </ul>

        <div className="mt-5 space-y-2">
          {canRegister ? (
            <Button fullWidth size="lg" loading={busy} onClick={() => submit("register")}>
              {slotsLeft > 0 ? "Register free" : "Join waitlist"}
            </Button>
          ) : null}
          {status === "approved" ? (
            <>
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/25 p-3 text-xs text-emerald-200">
                Your slot is confirmed. Check Match Center 15 minutes before the first fixture for room credentials.
              </div>
              <Button fullWidth variant="danger" size="sm" disabled={busy} onClick={() => setConfirmCancel(true)}>
                Cancel registration
              </Button>
            </>
          ) : null}
          {status === "pending" ? (
            <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">
              Registration received — waiting for staff approval.
            </div>
          ) : null}
          {status === "waitlisted" ? (
            <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">
              Waiting list position #{registration?.waitlistPosition ?? "—"}. You will be promoted automatically if a slot frees up.
            </div>
          ) : null}
          {status === "rejected" ? (
            <div className="rounded-lg border border-red-500/30 bg-red-950/25 p-3 text-xs text-red-200">Your registration was rejected. You may register again before the deadline.</div>
          ) : null}
          {!registrationOpen && !status ? (
            <Button fullWidth variant="secondary" size="lg" disabled>Registration closed</Button>
          ) : null}
          {!isAuthenticated ? (
            <p className="pt-1 text-center text-[11px] text-rjnx-muted">
              You will be asked to sign in — <a href="/register" className="text-rjnx-red hover:underline">create a free account</a>.
            </p>
          ) : null}
        </div>
      </Card>

      <ConfirmDialog
        open={confirmCancel}
        title="Cancel registration?"
        message="Your slot will be released to the waiting list. You can register again until the deadline."
        confirmLabel="Yes, cancel it"
        loading={busy}
        onConfirm={() => submit("cancel")}
        onCancel={() => setConfirmCancel(false)}
      />

      <Modal
        open={Boolean(dialog)}
        onClose={() => setDialog(null)}
        title={dialog?.title ?? ""}
        size="sm"
        footer={<Button size="sm" onClick={() => setDialog(null)}>Got it</Button>}
      >
        <p className="text-sm text-rjnx-muted">{dialog?.body}</p>
      </Modal>
    </>
  );
}

export function ParticipantList({ tournamentId }: { tournamentId: string }) {
  const [rows, setRows] = useState<Participant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ items: Participant[] }>(`/tournaments/${tournamentId}/participants`);
      setRows(res.items);
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Could not load participants");
    } finally {
      setLoading(false);
    }
  }, [tournamentId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card>
      <div className="flex items-center justify-between gap-3 border-b border-rjnx-line px-5 py-4">
        <div>
          <h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Confirmed competitors</h3>
          <p className="mt-1 text-xs text-rjnx-muted">{rows ? `${rows.length} entries` : "Loading roster…"}</p>
        </div>
        <Button variant="ghost" size="sm" icon={<IconRefresh size={13} />} onClick={load} loading={loading}>
          Refresh
        </Button>
      </div>
      {error ? (
        <div className="p-5 text-sm text-red-300">{error}</div>
      ) : !rows ? (
        <div className="space-y-2 p-5">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-12 rounded-lg" />)}
        </div>
      ) : rows.length === 0 ? (
        <div className="p-5">
          <EmptyState title="No confirmed entries yet" description="Be the first to lock in a slot for this tournament." />
        </div>
      ) : (
        <DataTable
          rows={rows}
          keyFor={(r) => r.id}
          columns={[
            {
              key: "player",
              label: "Player",
              render: (r) => (
                <a href={`/players/${r.playerId}`} className="flex items-center gap-2.5 hover:text-rjnx-red">
                  <Avatar name={r.username} src={r.avatarUrl} size={28} />
                  <span>
                    <span className="block font-display text-sm font-semibold text-white">{r.username}</span>
                    <span className="block font-mono text-[10px] text-rjnx-muted">{r.playerId}{r.country ? ` · ${r.country}` : ""}</span>
                  </span>
                </a>
              ),
            },
            { key: "ign", label: "In-game name", render: (r) => <span className="text-xs text-rjnx-muted">{r.ign ?? "—"}</span> },
            { key: "team", label: "Team", render: (r) => (r.teamName ? <Badge>{r.teamName}</Badge> : <span className="text-xs text-rjnx-muted">Solo</span>) },
            { key: "rating", label: "Rating", render: (r) => <span className="font-display text-sm font-bold text-rjnx-mint">{r.rating}</span>, className: "text-right" },
            { key: "status", label: "Status", render: (r) => <StatusPill status={r.status} />, className: "text-right" },
          ]}
        />
      )}
    </Card>
  );
}

export function TournamentSchedule({ tournamentId, slug }: { tournamentId: string; slug: string }) {
  type Fixture = { id: string; matchCode: string; name: string; stage: string; scheduledAt: string | Date; status: string; mapName: string | null; roomReleasedAt: string | null };
  const [rows, setRows] = useState<Fixture[] | null>(null);

  useEffect(() => {
    api
      .get<{ items: Fixture[] }>(`/matches?tournamentId=${tournamentId}&limit=25`)
      .then((res) => setRows(res.items))
      .catch(() => setRows([]));
  }, [tournamentId]);

  if (rows && rows.length === 0) {
    return (
      <Card className="p-5">
        <EmptyState title="Schedule not published yet" description="Fixtures and room credentials appear here once the organiser generates the bracket." />
      </Card>
    );
  }

  return (
    <Card>
      <div className="border-b border-rjnx-line px-5 py-4">
        <h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Match schedule</h3>
        <p className="mt-1 text-xs text-rjnx-muted">Room credentials are released by staff and shown only to approved participants.</p>
      </div>
      {!rows ? (
        <div className="space-y-2 p-5">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-14 rounded-lg" />)}</div>
      ) : (
        <ul className="divide-y divide-rjnx-line/70">
          {rows.map((m) => (
            <li key={m.id}>
              <a href={`/matches/${m.id}`} className="flex flex-wrap items-center gap-4 px-5 py-4 transition-colors hover:bg-white/[0.03]">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">{m.matchCode}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-sm font-semibold text-white">{m.name}</span>
                  <span className="block text-xs text-rjnx-muted">{formatDateTime(m.scheduledAt)} · {m.mapName ?? "Map TBA"} · {relativeTime(m.scheduledAt)}</span>
                </span>
                {m.roomReleasedAt ? <Badge tone="border-emerald-500/40 bg-emerald-500/10 text-emerald-300"><IconLock size={11} /> Room live</Badge> : null}
                <StatusPill status={m.status} />
                <IconChevronRight size={15} className="text-rjnx-muted" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
