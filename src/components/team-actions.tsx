"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiClientError } from "@/lib/client-api";
import { Button, Card, ConfirmDialog, Field, Input, Modal, StatusPill, useToast } from "./ui";
import { IconPlus, IconUsers } from "./icons";

type Member = { id: string; userId: string; username: string; role: string; joinedAt: string | Date };

export function TeamActions({
  teamId,
  canManage,
  isMember,
  isCaptain,
  members,
  maxed,
}: {
  teamId: string;
  canManage: boolean;
  isMember: boolean;
  isCaptain: boolean;
  members: Member[];
  maxed: boolean;
}) {
  const router = useRouter();
  const { push } = useToast();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<Member | null>(null);
  const [identifier, setIdentifier] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>, successMessage: string) => {
    setBusy(true);
    try {
      await fn();
      push(successMessage, "success");
      setInviteOpen(false);
      setLeaveOpen(false);
      setRemoveTarget(null);
      setIdentifier("");
      setMessage("");
      router.refresh();
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Action failed", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card className="p-5">
        <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Roster management</h3>
        <p className="mt-2 text-xs text-rjnx-muted">
          {members.length}/10 players{maxed ? " · roster full" : ""}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {canManage ? (
            <Button size="sm" icon={<IconPlus size={13} />} disabled={maxed} onClick={() => setInviteOpen(true)}>
              Invite player
            </Button>
          ) : null}
          {isMember ? (
            <Button size="sm" variant={isCaptain ? "outline" : "danger"} icon={<IconUsers size={13} />} onClick={() => setLeaveOpen(true)}>
              {isCaptain ? "Leave (transfer first)" : "Leave team"}
            </Button>
          ) : null}
          {!canManage && !isMember ? (
            <p className="text-xs text-rjnx-muted">Only the captain and staff can manage this roster. Ask the captain for an invitation.</p>
          ) : null}
        </div>

        {canManage ? (
          <ul className="mt-5 space-y-2">
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 rounded-lg border border-rjnx-line bg-rjnx-black/40 px-3 py-2">
                <span className="flex items-center gap-2 text-sm text-white">
                  {m.username}
                  <StatusPill status={m.role === "captain" ? "approved" : "active"} label={m.role} />
                </span>
                <span className="flex gap-1.5">
                  {m.role !== "captain" ? (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => run(() => api.post(`/teams/${teamId}/members`, { userId: m.userId, action: "promote" }), "Promoted to member")}>
                        Promote
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => setRemoveTarget(m)}>Remove</Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const next = members.find((x) => x.role !== "captain");
                        if (!next) return push("No other member to transfer captaincy to", "error");
                        void run(() => api.patch(`/teams/${teamId}`, { captainId: next.userId }), `Captaincy transferred to ${next.username}`);
                      }}
                    >
                      Transfer captaincy
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite a player"
        description="Search by username or email. Invitations expire after 7 days."
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setInviteOpen(false)} disabled={busy}>Cancel</Button>
            <Button size="sm" loading={busy} disabled={identifier.trim().length < 3} onClick={() => run(() => api.post(`/teams/${teamId}/invite`, { usernameOrEmail: identifier.trim(), message: message.trim() || undefined, role: "member" }), "Invitation sent")}>
              Send invitation
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Username or email" required>
            <Input value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="SavageKing or player@rjnx.gg" />
          </Field>
          <Field label="Message" hint="Optional — shown in the invitation notification">
            <Input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="We need an IGL for the Savage Cup." />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={leaveOpen}
        title="Leave this team?"
        message={isCaptain ? "Captains must transfer captaincy to another member before leaving." : "You will lose roster access and any pending tournament entries with this team."}
        confirmLabel="Leave team"
        loading={busy}
        onConfirm={() => run(() => api.post(`/teams/${teamId}/leave`, {}), "You left the team")}
        onCancel={() => setLeaveOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title={`Remove ${removeTarget?.username ?? "player"}?`}
        message="They will be removed from the roster immediately and notified."
        confirmLabel="Remove member"
        loading={busy}
        onConfirm={() => removeTarget && run(() => api.post(`/teams/${teamId}/members`, { userId: removeTarget.userId, action: "remove" }), "Member removed")}
        onCancel={() => setRemoveTarget(null)}
      />
    </>
  );
}
