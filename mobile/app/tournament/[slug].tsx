/** Tournament detail: rules, prizes, schedule, roster, registration and cancellation. */
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { api, ApiError } from "@/api";
import { useAuth } from "@/auth";
import { Badge, Button, Card, ErrorState, LoadingBlock, Screen, ScreenHeader, SectionTitle, StatusBadge } from "@/ui";
import { colors, modeLabel, spacing, typography } from "@/theme";

type Detail = {
  tournament: { id: string; slug: string; name: string; tournamentCode: string; summary: string | null; description: string | null; rules: string | null; entryRequirements: string | null; prizePool: number; prizeBreakdown: Array<{ place: number; amount: number; note?: string | null }>; startsAt: string; registrationOpensAt: string; registrationClosesAt: string; maxParticipants: number; status: string; mode: string; teamSize: number; mapName: string | null; region: string | null; format: string; entryFee: number; game: { name: string } };
  registered: number; pending: number; waitlisted: number; slotsLeft: number; registrationOpen: boolean;
  schedule: Array<{ id: string; matchCode: string; name: string; scheduledAt: string; status: string; mapName: string | null }>;
  myRegistration: { id: string; status: string; waitlistPosition: number | null } | null;
};
type Participant = { id: string; username: string; playerId: string; rating: number; ign: string | null; teamName: string | null; status: string };

export default function TournamentDetailScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!slug) return;
    setError(null);
    try {
      const res = await api.get<Detail>(`/tournaments/${slug}`);
      setDetail(res);
      const roster = await api.get<{ items: Participant[] }>(`/tournaments/${res.tournament.id}/participants`);
      setParticipants(roster.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the tournament");
    }
  }, [slug]);

  useEffect(() => { void load(); }, [load]);

  const register = async () => {
    if (!user) { router.push("/(auth)/login"); return; }
    setBusy(true);
    try {
      const res = await api.post<{ status: string; waitlistPosition: number | null }>(`/tournaments/${detail!.tournament.id}/register`, {});
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        res.status === "approved" ? "Registration confirmed" : res.status === "waitlisted" ? "Added to the waiting list" : "Pending approval",
        res.status === "approved"
          ? "Room credentials appear in Match Center once staff release them."
          : res.status === "waitlisted"
            ? `You are at position #${res.waitlistPosition}.`
            : "This event requires staff approval.",
      );
      await load();
    } catch (e) {
      Alert.alert("Registration failed", e instanceof ApiError ? e.message : "Please try again.");
    } finally { setBusy(false); }
  };

  const cancel = () => {
    if (!detail) return;
    Alert.alert("Cancel registration?", "Your slot is released to the waiting list.", [
      { text: "Keep it", style: "cancel" },
      { text: "Cancel registration", style: "destructive", onPress: async () => {
        setBusy(true);
        try { await api.post(`/tournaments/${detail.tournament.id}/cancel`, {}); await load(); }
        catch (e) { Alert.alert("Could not cancel", e instanceof ApiError ? e.message : "Please try again."); }
        finally { setBusy(false); }
      } },
    ]);
  };

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const t = detail?.tournament;

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} header={<ScreenHeader title={t?.name ?? "Tournament"} subtitle={t ? `${t.game.name} · ${modeLabel(t.mode, t.teamSize)}${t.mapName ? ` · ${t.mapName}` : ""}` : undefined} />}>
      {error ? <ErrorState message={error} onRetry={load} /> : null}
      {!detail ? <LoadingBlock rows={4} /> : (
        <>
          <Card glow>
            <View style={styles.row}>
              <StatusBadge status={t!.status} />
              <Text style={[typography.micro, { color: colors.muted }]}>{t!.tournamentCode}</Text>
            </View>
            <Text style={[typography.body, { color: colors.muted, marginTop: spacing.sm }]}>{t!.summary}</Text>
            <View style={styles.statRow}>
              <View style={styles.stat}><Text style={[typography.micro, { color: colors.muted }]}>PRIZE</Text><Text style={[typography.h3, { color: colors.gold }]}>{t!.prizePool ? `$${t!.prizePool}` : "FREE"}</Text></View>
              <View style={styles.stat}><Text style={[typography.micro, { color: colors.muted }]}>SLOTS</Text><Text style={[typography.h3, { color: colors.white }]}>{detail.registered}/{t!.maxParticipants}</Text></View>
              <View style={styles.stat}><Text style={[typography.micro, { color: colors.muted }]}>FORMAT</Text><Text style={[typography.h3, { color: colors.white, fontSize: 12 }]}>{t!.format.replace(/_/g, " ")}</Text></View>
            </View>
            <View style={{ gap: spacing.xs, marginTop: spacing.md }}>
              <Text style={[typography.small, { color: colors.muted }]}>Starts {new Date(t!.startsAt).toLocaleString()}</Text>
              <Text style={[typography.small, { color: colors.muted }]}>Registration closes {new Date(t!.registrationClosesAt).toLocaleString()}</Text>
              {t!.entryRequirements ? <Text style={[typography.small, { color: colors.muted }]}>Requirements: {t!.entryRequirements}</Text> : null}
            </View>

            <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
              {detail.registrationOpen && (!detail.myRegistration || ["cancelled", "rejected"].includes(detail.myRegistration.status)) ? (
                <Button label={detail.slotsLeft > 0 ? "Register free" : "Join waitlist"} icon="flash" loading={busy} onPress={register} full />
              ) : null}
              {detail.myRegistration?.status === "approved" ? (
                <>
                  <Card style={{ backgroundColor: `${colors.mint}12`, borderColor: `${colors.mint}55` }}>
                    <Text style={[typography.small, { color: colors.mint }]}>Slot confirmed. Room credentials appear in Match Center 15 minutes before the first fixture.</Text>
                  </Card>
                  <Button label="Cancel registration" variant="danger" loading={busy} onPress={cancel} full />
                </>
              ) : null}
              {detail.myRegistration?.status === "pending" ? <Badge label="awaiting staff approval" tone={colors.gold} /> : null}
              {detail.myRegistration?.status === "waitlisted" ? <Badge label={`waitlist #${detail.myRegistration.waitlistPosition}`} tone={colors.gold} /> : null}
              {!detail.registrationOpen && !detail.myRegistration ? <Button label="Registration closed" variant="ghost" disabled full /> : null}
              {!user ? <Button label="Sign in to register" variant="outline" icon="log-in-outline" onPress={() => router.push("/(auth)/login")} full /> : null}
            </View>
          </Card>

          {t!.prizeBreakdown?.length ? (
            <Card>
              <SectionTitle>PRIZE DISTRIBUTION</SectionTitle>
              {t!.prizeBreakdown.map((p) => (
                <View key={p.place} style={styles.row}>
                  <Text style={[typography.small, { color: colors.muted }]}>Place {p.place}{p.note ? ` · ${p.note}` : ""}</Text>
                  <Text style={[typography.h3, { color: colors.gold }]}>${p.amount}</Text>
                </View>
              ))}
            </Card>
          ) : null}

          {detail.schedule.length ? (
            <Card>
              <SectionTitle>MATCH SCHEDULE</SectionTitle>
              {detail.schedule.map((m) => (
                <Pressable key={m.id} onPress={() => router.push({ pathname: "/match/[id]", params: { id: m.id } })}>
                  <View style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.small, { color: colors.white }]} numberOfLines={1}>{m.name}</Text>
                      <Text style={[typography.small, { color: colors.muted }]}>{m.matchCode} · {new Date(m.scheduledAt).toLocaleString()}</Text>
                    </View>
                    <StatusBadge status={m.status} />
                  </View>
                </Pressable>
              ))}
            </Card>
          ) : null}

          <Card>
            <SectionTitle action={<Text style={[typography.micro, { color: colors.muted }]}>{participants.length} ENTRIES</Text>}>CONFIRMED COMPETITORS</SectionTitle>
            {participants.length === 0 ? <Text style={[typography.small, { color: colors.muted, marginTop: spacing.sm }]}>No confirmed entries yet.</Text> : participants.slice(0, 20).map((p) => (
              <View key={p.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.small, { color: colors.white }]}>{p.username}</Text>
                  <Text style={[typography.small, { color: colors.muted }]}>{p.playerId}{p.teamName ? ` · ${p.teamName}` : ""}</Text>
                </View>
                <Text style={[typography.small, { color: colors.mint }]}>{p.rating}</Text>
              </View>
            ))}
          </Card>

          {t!.rules ? (
            <Card>
              <SectionTitle>RULES</SectionTitle>
              <Text style={[typography.small, { color: colors.muted, marginTop: spacing.sm, lineHeight: 20 }]}>{t!.rules}</Text>
            </Card>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line },
  statRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  stat: { flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: spacing.md, backgroundColor: colors.black, gap: 4 },
});
