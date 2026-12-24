/** Support: open tickets, follow threads and reply from the device. */
import { useCallback, useEffect, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { api, ApiError } from "@/api";
import { useAuth } from "@/auth";
import { Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Row, Screen, ScreenHeader, SectionTitle, StatusBadge } from "@/ui";
import { colors, spacing, typography } from "@/theme";

type Ticket = { id: string; ticketCode: string; subject: string; category: string; priority: string; status: string; lastMessageAt: string };
type Thread = { messages: Array<{ id: string; body: string; isStaff: boolean; createdAt: string; authorName: string | null }> };

export default function SupportScreen() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Ticket[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ subject: "", category: "tournament", priority: "normal", body: "" });
  const [busy, setBusy] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [reply, setReply] = useState("");

  const load = useCallback(async () => {
    if (!user) { setRows([]); return; }
    setError(null);
    try {
      const res = await api.get<{ items: Ticket[] }>("/support?limit=40");
      setRows(res.items);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load tickets"); }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    setBusy(true);
    try {
      const res = await api.post<{ ticketCode: string }>("/support", form);
      Alert.alert("Ticket opened", `${res.ticketCode} — support replies within 24 hours.`);
      setCreating(false);
      setForm({ subject: "", category: "tournament", priority: "normal", body: "" });
      void load();
    } catch (e) { Alert.alert("Could not open the ticket", e instanceof ApiError ? e.message : "Try again."); }
    finally { setBusy(false); }
  };

  const openThread = async (id: string) => {
    setThreadId(id); setThread(null);
    try { setThread(await api.get<Thread>(`/support/${id}`)); }
    catch (e) { Alert.alert("Could not open", e instanceof ApiError ? e.message : "Try again."); setThreadId(null); }
  };

  const send = async () => {
    if (!threadId) return;
    setBusy(true);
    try {
      await api.post(`/support/${threadId}/messages`, { body: reply });
      setReply("");
      void openThread(threadId);
    } catch (e) { Alert.alert("Could not send", e instanceof ApiError ? e.message : "Try again."); }
    finally { setBusy(false); }
  };

  if (!user) {
    return (
      <Screen header={<ScreenHeader title="Support" />}>
        <EmptyState title="Sign in required" message="Support tickets are tied to your competitor account." icon="help-buoy-outline" />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={load} header={<ScreenHeader title="Support" subtitle="Tickets, categories, priority and staff replies" />}>
      {threadId ? (
        <Card>
          <SectionTitle action={<Text style={[typography.micro, { color: colors.red }]} onPress={() => setThreadId(null)}>BACK</Text>}>THREAD</SectionTitle>
          {!thread ? <LoadingBlock rows={3} /> : thread.messages.map((m) => (
            <View key={m.id} style={[styles.message, m.isStaff && { borderColor: `${colors.red}66`, backgroundColor: `${colors.red}14` }]}>
              <Text style={[typography.micro, { color: m.isStaff ? colors.neon : colors.muted }]}>{m.isStaff ? "RJNX SUPPORT" : (m.authorName ?? "YOU").toUpperCase()} · {new Date(m.createdAt).toLocaleString()}</Text>
              <Text style={[typography.small, { color: colors.white, marginTop: 6 }]}>{m.body}</Text>
            </View>
          ))}
          <Field label="Reply"><Input value={reply} onChangeText={setReply} multiline placeholder="Add more detail…" /></Field>
          <Button label="Send reply" icon="send" loading={busy} disabled={reply.trim().length < 2} onPress={send} full />
        </Card>
      ) : null}

      {!threadId ? (
        <>
          {creating ? (
            <Card>
              <SectionTitle action={<Text style={[typography.micro, { color: colors.red }]} onPress={() => setCreating(false)}>CLOSE</Text>}>NEW TICKET</SectionTitle>
              <Field label="Subject" required><Input value={form.subject} onChangeText={(v) => setForm({ ...form, subject: v })} placeholder="Room ID never appeared" /></Field>
              <Field label="Category"><Input value={form.category} onChangeText={(v) => setForm({ ...form, category: v })} placeholder="account | tournament | payment | technical | report" /></Field>
              <Field label="Priority"><Input value={form.priority} onChangeText={(v) => setForm({ ...form, priority: v })} placeholder="low | normal | high | urgent" /></Field>
              <Field label="Details" required><Input value={form.body} onChangeText={(v) => setForm({ ...form, body: v })} multiline /></Field>
              <Button label="Submit ticket" icon="paper-plane" loading={busy} disabled={form.subject.trim().length < 5 || form.body.trim().length < 10} onPress={create} full />
            </Card>
          ) : (
            <Button label="Open a support ticket" icon="add" full onPress={() => setCreating(true)} />
          )}

          {error ? <ErrorState message={error} onRetry={load} /> : null}
          <Card>
            <SectionTitle>MY TICKETS</SectionTitle>
            {!rows ? <LoadingBlock rows={3} /> : rows.length === 0 ? (
              <EmptyState title="No tickets yet" message="Open a ticket if anything blocks your competition." icon="help-buoy-outline" />
            ) : rows.map((t) => (
              <Row
                key={t.id}
                title={t.subject}
                subtitle={`${t.ticketCode} · ${t.category} · updated ${new Date(t.lastMessageAt).toLocaleDateString()}`}
                onPress={() => openThread(t.id)}
                right={<View style={{ gap: 4, alignItems: "flex-end" }}><StatusBadge status={t.status} label={t.status.replace(/_/g, " ")} /><StatusBadge status={t.priority} label={t.priority} /></View>}
              />
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  message: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: spacing.md, backgroundColor: colors.black, marginBottom: spacing.sm },
});
