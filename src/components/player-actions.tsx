"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiClientError } from "@/lib/client-api";
import { Button, Field, Input, Modal, Select, Textarea, useToast } from "./ui";
import { IconAlert } from "./icons";

export function ReportPlayerButton({ targetId, username, signedIn }: { targetId: string; username: string; signedIn: boolean }) {
  const router = useRouter();
  const { push } = useToast();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("cheating");
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      await api.post(`/players/${targetId}/report`, { targetType: "player", category, reason, details: details || undefined });
      push("Report filed — moderators will review it", "success");
      setOpen(false);
      setReason("");
      setDetails("");
      router.refresh();
    } catch (e) {
      push(e instanceof ApiClientError ? e.message : "Could not file the report", "error");
    } finally {
      setBusy(false);
    }
  };

  if (!signedIn) return null;

  return (
    <>
      <Button variant="ghost" size="sm" icon={<IconAlert size={13} />} onClick={() => setOpen(true)}>
        Report player
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Report ${username}`}
        description="False reports waste referee time and may be actioned against your account."
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button variant="danger" size="sm" loading={busy} disabled={reason.trim().length < 3} onClick={submit}>File report</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="cheating">Cheating / hacks</option>
              <option value="toxicity">Toxic behaviour</option>
              <option value="impersonation">Impersonation</option>
              <option value="smurfing">Smurfing</option>
              <option value="other">Other</option>
            </Select>
          </Field>
          <Field label="Summary" required>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Used an aimbot in match RJNX-M-0002" />
          </Field>
          <Field label="Evidence / details" hint="Include match codes, timestamps and any screenshot references">
            <Textarea value={details} onChange={(e) => setDetails(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </>
  );
}
