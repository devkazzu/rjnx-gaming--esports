/**
 * Match detail: countdown, PRIVATE room credentials (authorised participants
 * only), check-in, result submission with photo evidence and disputes.
 */
import { useCallback, useEffect, useState } from "react";
import { Alert, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { api, ApiError } from "@/api";
import { useAuth } from "@/auth";
import { Badge, Button, Card, ErrorState, Field, Input, LoadingBlock, Screen, ScreenHeader, SectionTitle, StatusBadge } from "@/ui";
import { colors, spacing, typography } from "@/theme";

type MatchDetail = {
  match: { id: string; matchCode: string; name: string; stage: string; round: number; mapName: string | null; mode: string; scheduledAt: string; status: string; resultStatus: string; roomReleasedAt: string | null; tournamentName: string | null; notes: string | null };
  participants: Array<{ id: string; slot: number; username: string | null; teamName: string | null; ign: string | null; score: number; kills: number; placement: number | null; userId: string | null; teamId: string | null; checkInAt: string | null }>;
  result: { id: string; status: string; summary: string | null; scores: Array<{ slot: number; score: number; kills?: number; placement?: number | null }> } | null;
  roomVisible: boolean;
  isParticipant: boolean;
  canSubmit: boolean;
  canManage: boolean;
};
type Room = { roomName: string | null; roomId: string; roomPassword: string | null; releasedAt: string };

const MAX_EVIDENCE_BYTES = 2 * 1024 * 1024;

export default function MatchDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [roomVisible, setRoomVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [scores, setScores] = useState<Record<number, { score: string; kills: string; placement: string }>>({});
  const [summary, setSummary] = useState("");
  const [evidence, setEvidence] = useState<Array<{ fileName: string; mimeType: string; dataBase64: string; uri: string }>>([]);
  const [dispute, setDispute] = useState<{ reason: string; details: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      const res = await api.get<MatchDetail>(`/matches/${id}`);
      setDetail(res);
      const initial: Record<number, { score: string; kills: string; placement: string }> = {};
      res.participants.forEach((p, i) => { initial[p.slot] = { score: String(p.score ?? 0), kills: String(p.kills ?? 0), placement: String(p.placement ?? i + 1) }; });
      setScores(initial);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the match");
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const loadRoom = async () => {
    setBusy(true);
    try {
      const res = await api.get<Room>(`/matches/${id}/room`);
      setRoom(res);
      setRoomVisible(true);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      Alert.alert("Room unavailable", e instanceof ApiError ? e.message : "Credentials are not released yet.");
    } finally { setBusy(false); }
  };

  const checkIn = async () => {
    setBusy(true);
    try {
      await api.post(`/matches/${id}/checkin`, {});
      await load();
    } catch (e) { Alert.alert("Check-in failed", e instanceof ApiError ? e.message : "Try again."); }
    finally { setBusy(false); }
  };

  const pickEvidence = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert("Permission needed", "Allow photo access to attach scoreboard screenshots."); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsMultipleSelection: true, selectionLimit: 4, quality: 0.7 });
    if (result.canceled) return;
    const next = [...evidence];
    for (const asset of result.assets) {
      if (asset.fileSize && asset.fileSize > MAX_EVIDENCE_BYTES) { Alert.alert("Too large", `${asset.fileName ?? "Image"} exceeds the 2MB limit.`); continue; }
      const response = await fetch(asset.uri);
      const blob = await response.blob();
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      next.push({ fileName: asset.fileName ?? `screenshot-${next.length + 1}.jpg`, mimeType: asset.mimeType ?? "image/jpeg", dataBase64: base64, uri: asset.uri });
    }
    setEvidence(next);
  };

  const submitResult = async () => {
    if (!detail) return;
    setSubmitting(true);
    try {
      await api.post(`/matches/${id}/result`, {
        scores: detail.participants.map((p) => ({
          slot: p.slot, userId: p.userId, teamId: p.teamId,
          score: Number(scores[p.slot]?.score ?? 0),
          kills: Number(scores[p.slot]?.kills ?? 0),
          placement: Number(scores[p.slot]?.placement ?? p.slot),
        })),
        summary: summary || undefined,
        evidence: evidence.length ? evidence.map(({ fileName, mimeType, dataBase64 }) => ({ fileName, mimeType, dataBase64 })) : undefined,
      });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert("Result submitted", "A referee will verify it. You will be notified when it is published.");
      setEvidence([]); setSummary("");
      await load();
    } catch (e) { Alert.alert("Submission failed", e instanceof ApiError ? e.message : "Try again."); }
    finally { setSubmitting(false); }
  };

  const submitDispute = async () => {
    if (!dispute) return;
    setSubmitting(true);
    try {
      await api.post(`/matches/${id}/dispute`, { reason: dispute.reason, details: dispute.details });
      Alert.alert("Dispute filed", "Moderators are reviewing it.");
      setDispute(null);
      await load();
    } catch (e) { Alert.alert("Could not file", e instanceof ApiError ? e.message : "Try again."); }
    finally { setSubmitting(false); }
  };

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const match = detail?.match;
  const countdown = match ? Math.max(0, new Date(match.scheduledAt).getTime() - Date.now()) : 0;
  const countdownLabel = countdown === 0 ? "LIVE" : `${Math.floor(countdown / 86400000)}d ${Math.floor((countdown % 86400000) / 3600000)}h ${Math.floor((countdown % 3600000) / 60000)}m`;

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} header={<ScreenHeader title={match?.name ?? "Match"} subtitle={match ? `${match.matchCode} · ${match.tournamentName ?? "Friendly"}` : undefined} />}>
      {error ? <ErrorState message={error} onRetry={load} /> : null}
      {!detail || !match ? <LoadingBlock rows={4} /> : (
        <>
          <Card glow>
            <View style={styles.row}>
              <StatusBadge status={match.status} />
              <Badge label={`starts in ${countdownLabel}`} tone={colors.neon} />
            </View>
            <Text style={[typography.small, { color: colors.muted, marginTop: spacing.sm }]}>
              {new Date(match.scheduledAt).toLocaleString()} · {match.stage} round {match.round}{match.mapName ? ` · ${match.mapName}` : ""}
            </Text>
            {match.notes ? <Text style={[typography.small, { color: colors.muted, marginTop: spacing.sm }]}>{match.notes}</Text> : null}
            <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.lg, flexWrap: "wrap" }}>
              {detail.isParticipant && !detail.participants.find((p) => p.userId === user?.id)?.checkInAt ? (
                <Button label="Check in" icon="checkmark-circle-outline" variant="outline" loading={busy} onPress={checkIn} />
              ) : null}
              {match.tournamentName ? <Button label="Tournament" icon="trophy-outline" variant="ghost" onPress={() => router.back()} /> : null}
            </View>
          </Card>

          <Card>
            <SectionTitle>PRIVATE ROOM ACCESS</SectionTitle>
            {!match.roomReleasedAt ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.sm }}>
                <Ionicons name="lock-closed" size={16} color={colors.gold} />
                <Text style={[typography.small, { color: colors.muted, flex: 1 }]}>
                  {detail.isParticipant ? "You are cleared for this lobby. Staff release credentials 15 minutes before start." : "Room credentials are private to approved participants."}
                </Text>
              </View>
            ) : !detail.roomVisible ? (
              <Text style={[typography.small, { color: colors.muted, marginTop: spacing.sm }]}>Room released but you are not an authorised participant.</Text>
            ) : room ? (
              <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
                {[["Room name", room.roomName ?? "—"], ["Room ID", room.roomId], ["Password", room.roomPassword ?? "—"]].map(([label, value]) => (
                  <View key={label} style={styles.credential}>
                    <Text style={[typography.micro, { color: colors.muted }]}>{label.toUpperCase()}</Text>
                    <Text style={[typography.h3, { color: label === "Password" ? colors.gold : colors.neon, marginTop: 2 }]}>{roomVisible ? value : "••••••"}</Text>
                  </View>
                ))}
                <Text style={[typography.small, { color: colors.muted }]}>Never share these publicly — leaking room details is a bannable offence.</Text>
                <Button label={roomVisible ? "Hide credentials" : "Show credentials"} variant="ghost" icon={roomVisible ? "eye-off-outline" : "eye-outline"} onPress={() => setRoomVisible((v) => !v)} full />
              </View>
            ) : (
              <Button label="Load room credentials" icon="key-outline" loading={busy} onPress={loadRoom} full />
            )}
          </Card>

          <Card>
            <SectionTitle>PARTICIPANTS ({detail.participants.length})</SectionTitle>
            {detail.participants.map((p) => (
              <View key={p.id} style={styles.row}>
                <Text style={[typography.micro, { color: colors.muted, width: 24 }]}>#{p.slot}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.small, { color: colors.white }]}>{p.username ?? p.teamName ?? p.ign ?? "TBA"}</Text>
                  <Text style={[typography.small, { color: colors.muted }]}>{p.ign ?? ""}{p.checkInAt ? " · checked in" : ""}</Text>
                </View>
                {p.placement ? <Badge label={`#${p.placement}`} tone={colors.gold} /> : null}
                <Text style={[typography.small, { color: colors.mint }]}>{p.score} pts</Text>
              </View>
            ))}
          </Card>

          {detail.result ? (
            <Card>
              <SectionTitle action={<StatusBadge status={detail.result.status} />}>CURRENT SUBMISSION</SectionTitle>
              {detail.result.summary ? <Text style={[typography.small, { color: colors.muted, marginTop: spacing.sm }]}>{detail.result.summary}</Text> : null}
              {detail.result.scores.map((s) => {
                const p = detail.participants.find((x) => x.slot === s.slot);
                return (
                  <View key={s.slot} style={styles.row}>
                    <Text style={[typography.small, { color: colors.white, flex: 1 }]}>{p?.username ?? p?.teamName ?? `Slot ${s.slot}`}</Text>
                    <Text style={[typography.small, { color: colors.mint }]}>{s.score} pts · {s.kills ?? 0} kills</Text>
                  </View>
                );
              })}
            </Card>
          ) : null}

          {detail.canSubmit && match.status !== "completed" ? (
            <Card>
              <SectionTitle>SUBMIT RESULT</SectionTitle>
              <Text style={[typography.small, { color: colors.muted, marginTop: spacing.sm }]}>Enter the final scoreline and attach a scoreboard screenshot. Submissions are verified by a referee before publication.</Text>
              <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
                {detail.participants.map((p) => (
                  <View key={p.id} style={styles.scoreRow}>
                    <Text style={[typography.small, { color: colors.white, flex: 1 }]} numberOfLines={1}>#{p.slot} {p.username ?? p.teamName ?? p.ign ?? "TBA"}</Text>
                    <Input value={scores[p.slot]?.score ?? "0"} onChangeText={(v) => setScores((s) => ({ ...s, [p.slot]: { ...s[p.slot], score: v } }))} keyboardType="numeric" />
                    <Input value={scores[p.slot]?.kills ?? "0"} onChangeText={(v) => setScores((s) => ({ ...s, [p.slot]: { ...s[p.slot], kills: v } }))} keyboardType="numeric" />
                  </View>
                ))}
              </View>
              <View style={{ marginTop: spacing.md }}>
                <Field label="Summary"><Input value={summary} onChangeText={setSummary} multiline placeholder="Context for the referee…" /></Field>
              </View>
              <Button label="Attach screenshot evidence" icon="image-outline" variant="outline" onPress={pickEvidence} full />
              {evidence.length ? (
                <View style={styles.evidenceRow}>
                  {evidence.map((f) => (
                    <Pressable key={f.uri} onLongPress={() => setEvidence((prev) => prev.filter((x) => x.uri !== f.uri))}>
                      <Image source={{ uri: f.uri }} style={styles.thumb} />
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <Button label="Submit for verification" icon="shield-checkmark-outline" loading={submitting} onPress={submitResult} full />
              <Button label="Raise a dispute" variant="ghost" icon="alert-circle-outline" onPress={() => setDispute({ reason: "wrong_score", details: "" })} full />
            </Card>
          ) : null}

          {dispute ? (
            <Card>
              <SectionTitle>DISPUTE</SectionTitle>
              <View style={{ gap: spacing.md, marginTop: spacing.sm }}>
                <Field label="Details" required hint="Minimum 10 characters"><Input value={dispute.details} onChangeText={(v) => setDispute({ ...dispute, details: v })} multiline /></Field>
                <View style={{ flexDirection: "row", gap: spacing.sm }}>
                  <Button label="File dispute" variant="danger" loading={submitting} disabled={dispute.details.trim().length < 10} onPress={submitDispute} />
                  <Button label="Cancel" variant="ghost" onPress={() => setDispute(null)} />
                </View>
              </View>
            </Card>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line },
  credential: { borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: spacing.md, backgroundColor: colors.black },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  evidenceRow: { flexDirection: "row", gap: spacing.sm, marginVertical: spacing.sm, flexWrap: "wrap" },
  thumb: { width: 72, height: 72, borderRadius: 8, borderWidth: 1, borderColor: colors.line },
});
