"use client";

/**
 * Match Center interactions: private room reveal (authorised participants only),
 * check-in, result submission with screenshot evidence, and disputes.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiClientError, fileToDataUrl } from "@/lib/client-api";
import { Badge, Button, Card, CopyButton, DataTable, Field, Input, Modal, Select, StatusPill, Textarea, useToast } from "./ui";
import { IconAlert, IconEye, IconEyeOff, IconLock, IconUpload } from "./icons";
import { formatDateTime } from "@/lib/format";
import { config } from "@/lib/config";

type Room = { matchId: string; matchCode: string; roomName: string | null; roomId: string; roomPassword: string | null; releasedAt: string; scheduledAt: string };
type Participant = { id: string; slot: number; userId: string | null; teamId: string | null; username: string | null; ign: string | null; teamName: string | null; score: number; kills: number; placement: number | null; checkInAt: string | Date | null };

export function RoomCredentials({ matchId, canAccess, released }: { matchId: string; canAccess: boolean; released: boolean }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { push } = useToast();

  const reveal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<Room>(`/matches/${matchId}/room`);
      setRoom(res);
      setVisible(true);
      push("Room credentials loaded", "success");
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Could not load room credentials");
      push("Room credentials unavailable", "error");
    } finally {
      setLoading(false);
    }
  }, [matchId, push]);

  if (!canAccess) {
    return (
      <Card className="p-5">
        <div className="flex items-center gap-2 text-rjnx-muted">
          <IconLock size={15} className="text-rjnx-red" />
          <p className="text-sm">Room credentials are private. Approved participants see them here after the organiser releases them.</p>
        </div>
      </Card>
    );
  }

  if (!released) {
    return (
      <Card className="p-5">
        <div className="flex items-center gap-2 text-rjnx-muted">
          <IconLock size={15} className="text-rjnx-gold" />
          <p className="text-sm">You are cleared for this lobby. Credentials are released by staff 15 minutes before start — check your notifications.</p>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-5" glow>
      <div className="flex items-center justify-between gap-3">
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Private room access</p>
        {room ? (
          <button onClick={() => setVisible((v) => !v)} className="text-rjnx-muted hover:text-white" aria-label={visible ? "Hide credentials" : "Show credentials"}>
            {visible ? <IconEyeOff size={15} /> : <IconEye size={15} />}
          </button>
        ) : null}
      </div>

      {!room ? (
        <div className="mt-4">
          <Button onClick={reveal} loading={loading} icon={<IconLock size={14} />}>Load room credentials</Button>
          <p className="mt-2 text-[11px] text-rjnx-muted">Every access is recorded in the audit log.</p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-rjnx-line bg-rjnx-black/60 p-3">
              <p className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Room name</p>
              <p className="mt-1 font-display text-sm font-bold text-white">{visible ? (room.roomName ?? "—") : "••••••••"}</p>
            </div>
            <div className="rounded-lg border border-rjnx-line bg-rjnx-black/60 p-3">
              <p className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Room ID</p>
              <p className="mt-1 font-mono text-sm font-bold text-rjnx-neon">{visible ? room.roomId : "••••••••"}</p>
            </div>
            <div className="rounded-lg border border-rjnx-line bg-rjnx-black/60 p-3">
              <p className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Password</p>
              <p className="mt-1 font-mono text-sm font-bold text-rjnx-gold">{visible ? (room.roomPassword ?? "—") : "••••••••"}</p>
            </div>
          </div>
          {visible ? (
            <div className="flex flex-wrap gap-2">
              <CopyButton value={room.roomId} label="Copy room ID" />
              {room.roomPassword ? <CopyButton value={room.roomPassword} label="Copy password" tone="secondary" /> : null}
            </div>
          ) : null}
          <p className="text-[11px] text-rjnx-muted/80">
            Never share these credentials publicly. Leaking room details is a bannable offence under the competition rules.
          </p>
        </div>
      )}
      {error ? <p className="mt-3 flex items-center gap-1.5 text-xs text-red-300"><IconAlert size={12} />{error}</p> : null}
    </Card>
  );
}

export function CheckInButton({ matchId, isParticipant, checkedIn }: { matchId: string; isParticipant: boolean; checkedIn: boolean }) {
  const router = useRouter();
  const { push } = useToast();
  const [done, setDone] = useState(checkedIn);
  const [loading, setLoading] = useState(false);
  if (!isParticipant) return null;
  return (
    <Button
      variant={done ? "secondary" : "neon"}
      size="sm"
      loading={loading}
      disabled={done}
      onClick={async () => {
        setLoading(true);
        try {
          await api.post(`/matches/${matchId}/checkin`, {});
          setDone(true);
          push("Checked in — good luck", "success");
          router.refresh();
        } catch (e) {
          push(e instanceof ApiClientError ? e.message : "Check-in failed", "error");
        } finally {
          setLoading(false);
        }
      }}
    >
      {done ? "Checked in" : "Check in"}
    </Button>
  );
}

export function SubmitResultPanel({
  matchId,
  participants,
  canSubmit,
  existingStatus,
}: {
  matchId: string;
  participants: Participant[];
  canSubmit: boolean;
  existingStatus: string | null;
}) {
  const router = useRouter();
  const { push } = useToast();
  const [open, setOpen] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [scores, setScores] = useState<Record<number, { score: string; kills: string; placement: string }>>({});
  const [summary, setSummary] = useState("");
  const [winnerSlot, setWinnerSlot] = useState<string>("");
  const [evidence, setEvidence] = useState<Array<{ fileName: string; mimeType: string; dataBase64: string }>>([]);
  const [disputeReason, setDisputeReason] = useState("wrong_score");
  const [disputeDetails, setDisputeDetails] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const initial: Record<number, { score: string; kills: string; placement: string }> = {};
    participants.forEach((p, i) => {
      initial[p.slot] = { score: String(p.score ?? 0), kills: String(p.kills ?? 0), placement: String(p.placement ?? i + 1) };
    });
    setScores(initial);
    if (participants[0]) setWinnerSlot(String(participants[0].slot));
  }, [participants]);

  if (!canSubmit) return null;

  const uploadEvidence = async (files: FileList | null) => {
    if (!files?.length) return;
    const next = [...evidence];
    for (const file of Array.from(files).slice(0, 6 - next.length)) {
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
        push(`${file.name}: only PNG, JPEG or WEBP screenshots are allowed`, "error");
        continue;
      }
      if (file.size > config.security.maxEvidenceBytes) {
        push(`${file.name} is larger than ${Math.round(config.security.maxEvidenceBytes / 1024 / 1024)}MB`, "error");
        continue;
      }
      next.push(await fileToDataUrl(file));
    }
    setEvidence(next);
  };

  const submit = async () => {
    setBusy(true);
    try {
      const payload = {
        scores: participants.map((p) => ({
          slot: p.slot,
          userId: p.userId,
          teamId: p.teamId,
          score: Number(scores[p.slot]?.score ?? 0),
          kills: Number(scores[p.slot]?.kills ?? 0),
          placement: Number(scores[p.slot]?.placement ?? p.slot),
        })),
        summary: summary || undefined,
        evidence: evidence.length ? evidence : undefined,
      };
      await api.post(`/matches/${matchId}/result`, payload);
      push("Result submitted — a referee will verify it", "success");
      setOpen(false);
      router.refresh();
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Could not submit the result", "error");
    } finally {
      setBusy(false);
    }
  };

  const submitDispute = async () => {
    setBusy(true);
    try {
      await api.post(`/matches/${matchId}/dispute`, { reason: disputeReason, details: disputeDetails });
      push("Dispute filed — moderators are reviewing it", "success");
      setDisputeOpen(false);
      router.refresh();
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Could not file the dispute", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={<IconUpload size={14} />} onClick={() => setOpen(true)}>
          {existingStatus ? "Submit revised result" : "Submit result"}
        </Button>
        <Button size="sm" variant="outline" icon={<IconAlert size={14} />} onClick={() => setDisputeOpen(true)}>
          Raise dispute
        </Button>
        {existingStatus ? <StatusPill status={existingStatus} label={`Result: ${existingStatus}`} /> : null}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Submit match result"
        description="Scorelines must match your scoreboard screenshot. False submissions are penalised."
        size="lg"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button size="sm" onClick={submit} loading={busy}>Submit for verification</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Winner" hint="Select the competitor credited with first place">
            <Select value={winnerSlot} onChange={(e) => setWinnerSlot(e.target.value)}>
              {participants.map((p) => (
                <option key={p.id} value={p.slot}>Slot {p.slot} — {p.username ?? p.ign ?? p.teamName ?? "Participant"}</option>
              ))}
            </Select>
          </Field>

          <div className="overflow-x-auto rounded-lg border border-rjnx-line">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-white/[0.03]">
                <tr>
                  {["Slot", "Competitor", "Score", "Kills", "Place"].map((h) => (
                    <th key={h} className="px-3 py-2 text-left font-display text-[10px] font-semibold uppercase tracking-[0.14em] text-rjnx-muted">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {participants.map((p) => (
                  <tr key={p.id} className={`border-t border-rjnx-line/60 ${String(p.slot) === winnerSlot ? "bg-rjnx-red/5" : ""}`}>
                    <td className="px-3 py-2 font-mono text-xs text-rjnx-muted">{p.slot}</td>
                    <td className="px-3 py-2 text-white">{p.username ?? p.teamName ?? p.ign ?? "—"}</td>
                    <td className="px-3 py-2"><Input type="number" min={0} className="w-24 py-1.5 text-xs" value={scores[p.slot]?.score ?? "0"} onChange={(e) => setScores((s) => ({ ...s, [p.slot]: { ...s[p.slot], score: e.target.value } }))} /></td>
                    <td className="px-3 py-2"><Input type="number" min={0} className="w-20 py-1.5 text-xs" value={scores[p.slot]?.kills ?? "0"} onChange={(e) => setScores((s) => ({ ...s, [p.slot]: { ...s[p.slot], kills: e.target.value } }))} /></td>
                    <td className="px-3 py-2"><Input type="number" min={1} className="w-20 py-1.5 text-xs" value={scores[p.slot]?.placement ?? String(p.slot)} onChange={(e) => setScores((s) => ({ ...s, [p.slot]: { ...s[p.slot], placement: e.target.value } }))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Field label="Match summary" hint="Optional context for the referee">
            <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Final circle was a 1v2, no reconnects, all players present." />
          </Field>

          <Field label="Screenshot evidence" hint={`PNG, JPEG or WEBP up to ${Math.round(config.security.maxEvidenceBytes / 1024 / 1024)}MB each. Stored privately — only referees and participants can view it.`}>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(e) => void uploadEvidence(e.target.files)} className="block w-full text-xs text-rjnx-muted file:mr-3 file:rounded-md file:border file:border-rjnx-line-2 file:bg-rjnx-panel file:px-3 file:py-2 file:font-display file:text-xs file:uppercase file:tracking-wide file:text-white" />
          </Field>
          {evidence.length ? (
            <ul className="space-y-1.5">
              {evidence.map((f) => (
                <li key={f.fileName} className="flex items-center justify-between gap-3 rounded-md border border-rjnx-line bg-rjnx-black/50 px-3 py-2 text-xs">
                  <span className="truncate text-white">{f.fileName}</span>
                  <button onClick={() => setEvidence((prev) => prev.filter((x) => x.fileName !== f.fileName))} className="text-rjnx-muted hover:text-rjnx-red">Remove</button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={disputeOpen}
        onClose={() => setDisputeOpen(false)}
        title="Raise a dispute"
        description="Disputes must be filed within 2 hours of result publication."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDisputeOpen(false)} disabled={busy}>Cancel</Button>
            <Button variant="danger" size="sm" onClick={submitDispute} loading={busy} disabled={disputeDetails.trim().length < 10}>File dispute</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Reason">
            <Select value={disputeReason} onChange={(e) => setDisputeReason(e.target.value)}>
              <option value="wrong_score">Incorrect scoreline</option>
              <option value="cheating">Cheating / hacks</option>
              <option value="no_show">Opponent no-show</option>
              <option value="rules_violation">Rules violation</option>
              <option value="other">Other</option>
            </Select>
          </Field>
          <Field label="Details" hint="Minimum 10 characters — include timestamps and evidence references">
            <Textarea value={disputeDetails} onChange={(e) => setDisputeDetails(e.target.value)} placeholder="At 21:14 IST slot 3 used a recoil macro; screenshot attached to my submission." />
          </Field>
        </div>
      </Modal>
    </>
  );
}

export function MatchParticipantsTable({ participants }: { participants: Participant[] }) {
  return (
    <Card>
      <div className="border-b border-rjnx-line px-5 py-4">
        <h3 className="font-display text-sm font-bold uppercase tracking-[0.14em] text-white">Participants</h3>
        <p className="mt-1 text-xs text-rjnx-muted">{participants.length} confirmed entries · scores appear once a result is published</p>
      </div>
      <DataTable
        rows={participants}
        keyFor={(p) => p.id}
        empty="No competitors assigned yet"
        columns={[
          { key: "slot", label: "#", render: (p) => <span className="font-mono text-xs text-rjnx-muted">{p.slot}</span> },
          {
            key: "who",
            label: "Competitor",
            render: (p) => (
              <span className="flex flex-col">
                <span className="font-display text-sm font-semibold text-white">{p.username ?? p.teamName ?? p.ign ?? "TBA"}</span>
                {p.ign ? <span className="font-mono text-[10px] text-rjnx-muted">{p.ign}</span> : null}
              </span>
            ),
          },
          { key: "team", label: "Team", render: (p) => (p.teamName ? <Badge>{p.teamName}</Badge> : <span className="text-xs text-rjnx-muted">—</span>) },
          { key: "score", label: "Score", render: (p) => <span className="font-display text-sm font-bold text-white">{p.score}</span>, className: "text-right" },
          { key: "kills", label: "Kills", render: (p) => <span className="text-sm text-rjnx-muted">{p.kills}</span>, className: "text-right" },
          { key: "placement", label: "Place", render: (p) => (p.placement ? <Badge tone="border-rjnx-gold/40 bg-rjnx-gold/10 text-rjnx-gold">#{p.placement}</Badge> : <span className="text-xs text-rjnx-muted">—</span>), className: "text-right" },
          { key: "checkin", label: "Check-in", render: (p) => (p.checkInAt ? <StatusPill status="approved" label={formatDateTime(p.checkInAt)} /> : <Badge>Pending</Badge>), className: "text-right" },
        ]}
      />
    </Card>
  );
}
