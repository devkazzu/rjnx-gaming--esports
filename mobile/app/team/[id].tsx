/** Team detail: roster, statistics, invitations management and captain actions. */
import { useCallback, useEffect, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api, ApiError } from "@/api";
import { useAuth } from "@/auth";
import { Avatar, Button, Card, ErrorState, Field, Input, LoadingBlock, Screen, ScreenHeader, SectionTitle, StatTile, StatusBadge } from "@/ui";
import { colors, spacing, typography } from "@/theme";

type TeamDetail = {
  team: { id: string; name: string; tag: string | null; description: string | null; rating: number; wins: number; losses: number; matchesPlayed: number; points: number; captainId: string | null; status: string; country: string | null };
  members: Array<{ id: string; userId: string; username: string; role: string; rating: number; wins: number; matchesPlayed: number }>;
  history: Array<{ id: string; name: string; matchCode: string; scheduledAt: string; won: boolean; status: string }>;
  upcoming: Array<{ id: string; name: string; scheduledAt: string; status: string }>;
  canManage: boolean;
  isMember: boolean;
};

export default function TeamDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, refresh } = useAuth();
  const router = useRouter();
  const [detail, setDetail] = useState<TeamDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setError(null);
    try { setDetail(await api.get<TeamDetail>(`/teams/${id}`)); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load the team"); }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const invite = async () => {
    setBusy(true);
    try {
      await api.post(`/teams/${id}/invite`, { usernameOrEmail: identifier.trim(), role: "member" });
      Alert.alert("Invitation sent", `${identifier.trim()} will be notified in app and by push.`);
      setIdentifier(""); setInviting(false);
    } catch (e) { Alert.alert("Invite failed", e instanceof ApiError ? e.message : "Try again."); }
    finally { setBusy(false); }
  };

  const memberAction = (userId: string, action: "remove" | "promote", username: string) => {
    Alert.alert(action === "remove" ? `Remove ${username}?` : `Promote ${username}?`, action === "remove" ? "They lose roster access immediately." : "They become a full member.", [
      { text: "Cancel", style: "cancel" },
      { text: "Confirm", style: action === "remove" ? "destructive" : "default", onPress: async () => {
        setBusy(true);
        try { await api.post(`/teams/${id}/members`, { userId, action }); await Promise.all([load(), refresh()]); }
        catch (e) { Alert.alert("Action failed", e instanceof ApiError ? e.message : "Try again."); }
        finally { setBusy(false); }
      } },
    ]);
  };

  const leave = () => {
    Alert.alert("Leave team?", "You lose roster access and any team tournament entries.", [
      { text: "Stay", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: async () => {
        setBusy(true);
        try { await api.post(`/teams/${id}/leave`, {}); await Promise.all([load(), refresh()]); router.back(); }
        catch (e) { Alert.alert("Could not leave", e instanceof ApiError ? e.message : "Captains must transfer captaincy first."); }
        finally { setBusy(false); }
      } },
    ]);
  };

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const team = detail?.team;
  const winRate = team && team.matchesPlayed ? Math.round((team.wins / team.matchesPlayed) * 1000) / 10 : 0;

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} header={<ScreenHeader title={team?.name ?? "Team"} subtitle={team ? `${team.tag ? `[${team.tag}] · ` : ""}${team.country ?? ""}` : undefined} />}>
      {error ? <ErrorState message={error} onRetry={load} /> : null}
      {!detail || !team ? <LoadingBlock rows={4} /> : (
        <>
          <Card glow>
            <View style={styles.titleRow}>
              <Avatar name={team.name} size={52} />
              <View style={{ flex: 1, marginLeft: spacing.md }}>
                <Text style={[typography.h2, { color: colors.white }]}>{team.name}</Text>
                <Text style={[typography.small, { color: colors.muted, marginTop: 2 }]}>{team.description ?? "No description yet."}</Text>
              </View>
              <StatusBadge status={team.status} />
            </View>
            <View style={styles.statRow}>
              <StatTile label="Rating" value={team.rating} tone={colors.mint} />
              <StatTile label="Record" value={`${team.wins}-${team.losses}`} />
              <StatTile label="Win %" value={`${winRate}`} />
              <StatTile label="Points" value={team.points} tone={colors.gold} />
            </View>
          </Card>

          <Card>
            <SectionTitle action={detail.canManage ? (
              <Text style={[typography.micro, { color: colors.red }]} onPress={() => setInviting((v) => !v)}>{inviting ? "CLOSE" : "INVITE"}</Text>
            ) : undefined}>ROSTER ({detail.members.length}/10)</SectionTitle>
            {inviting && detail.canManage ? (
              <View style={{ gap: spacing.sm, marginVertical: spacing.md }}>
                <Field label="Username or email"><Input value={identifier} onChangeText={setIdentifier} placeholder="SavageKing" /></Field>
                <Button label="Send invitation" icon="paper-plane-outline" loading={busy} disabled={identifier.trim().length < 3} onPress={invite} full />
              </View>
            ) : null}
            {detail.members.map((m) => (
              <View key={m.id} style={styles.memberRow}>
                <Avatar name={m.username} size={34} />
                <View style={{ flex: 1, marginLeft: spacing.md }}>
                  <Text style={[typography.small, { color: colors.white }]}>{m.username}</Text>
                  <Text style={[typography.small, { color: colors.muted }]}>{m.rating} rating · {m.wins}W/{m.matchesPlayed}M</Text>
                </View>
                <StatusBadge status={m.role === "captain" ? "approved" : "active"} label={m.role} />
                {detail.canManage && m.role !== "captain" ? (
                  <View style={{ flexDirection: "row", gap: 4 }}>
                    <Button label="+" variant="ghost" onPress={() => memberAction(m.userId, "promote", m.username)} />
                    <Button label="−" variant="danger" onPress={() => memberAction(m.userId, "remove", m.username)} />
                  </View>
                ) : null}
              </View>
            ))}
            {detail.isMember ? <Button label="Leave team" variant="danger" icon="log-out-outline" loading={busy} onPress={leave} full /> : null}
          </Card>

          {detail.upcoming.length ? (
            <Card>
              <SectionTitle>UPCOMING FIXTURES</SectionTitle>
              {detail.upcoming.map((m) => (
                <View key={m.id} style={styles.memberRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.small, { color: colors.white }]} numberOfLines={1}>{m.name}</Text>
                    <Text style={[typography.small, { color: colors.muted }]}>{new Date(m.scheduledAt).toLocaleString()}</Text>
                  </View>
                  <Button label="Open" variant="outline" onPress={() => router.push({ pathname: "/match/[id]", params: { id: m.id } })} />
                </View>
              ))}
            </Card>
          ) : null}

          <Card>
            <SectionTitle>MATCH HISTORY</SectionTitle>
            {detail.history.length === 0 ? <Text style={[typography.small, { color: colors.muted, marginTop: spacing.sm }]}>No verified results yet.</Text> : detail.history.map((m) => (
              <View key={m.id} style={styles.memberRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.small, { color: colors.white }]} numberOfLines={1}>{m.name}</Text>
                  <Text style={[typography.small, { color: colors.muted }]}>{m.matchCode} · {new Date(m.scheduledAt).toLocaleDateString()}</Text>
                </View>
                <StatusBadge status={m.won ? "approved" : "completed"} label={m.won ? "WIN" : "LOSS"} />
              </View>
            ))}
          </Card>
        </>
      )}
      {user ? null : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "center" },
  statRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  memberRow: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line, gap: spacing.sm },
});
