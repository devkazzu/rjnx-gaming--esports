/** Profile: identity, statistics, achievements, editable fields, push devices, sign out. */
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { api, ApiError } from "@/api";
import { useAuth } from "@/auth";
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Screen, ScreenHeader, SectionTitle, StatTile, StatusBadge } from "@/ui";
import { colors, spacing, typography } from "@/theme";
import { syncDeviceToken } from "@/notifications";

type Achievement = { id: string; name: string; description: string; icon: string; tier: string; points: number; awardedAt: string | Date | null };
type Dossier = { stats: Record<string, number>; achievements: Achievement[]; history: Array<{ id: string; name: string; won: boolean; scheduledAt: string }> };

export default function ProfileScreen() {
  const { user, signOut, refresh } = useAuth();
  const router = useRouter();
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ displayName: "", inGameName: "", gameUid: "", country: "", region: "", bio: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const profile = user?.profile;

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const res = await api.get<Dossier>(`/players/${profile?.playerId ?? "me"}`);
      setDossier(res);
      setForm({
        displayName: profile?.displayName ?? "",
        inGameName: profile?.inGameName ?? "",
        gameUid: profile?.gameUid ?? "",
        country: profile?.country ?? "",
        region: profile?.region ?? "",
        bio: profile?.bio ?? "",
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the profile");
    }
  }, [user, profile]);

  useEffect(() => { void load(); }, [load]);

  if (!user || !profile) {
    return (
      <Screen header={<ScreenHeader title="Profile" />}>
        <EmptyState title="Not signed in" message="Sign in to see your player ID, rating, record and achievements." icon="person-outline" />
        <Button label="Sign in" full icon="log-in-outline" onPress={() => router.push("/(auth)/login")} />
      </Screen>
    );
  }

  const save = async () => {
    setBusy(true);
    try {
      await api.patch("/players/me", { ...form });
      await refresh();
      setEditing(false);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) { setError(e instanceof ApiError ? e.message : "Could not save the profile"); }
    finally { setBusy(false); }
  };

  const confirmSignOut = () => {
    Alert.alert("Sign out", "Your session token is removed from secure storage and revoked on the server.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: async () => { await signOut(); router.replace("/(auth)/login"); } },
    ]);
  };

  const winRate = profile.matchesPlayed ? Math.round((profile.wins / profile.matchesPlayed) * 1000) / 10 : 0;
  const unlocked = (dossier?.achievements ?? []).filter((a) => a.awardedAt);

  const onRefresh = async () => { setRefreshing(true); await Promise.all([load(), refresh()]); setRefreshing(false); };

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} header={<ScreenHeader title="Player profile" subtitle={`${profile.playerId} · ${profile.rankTier}`} />}>
      <Card glow>
        <View style={styles.headerRow}>
          <Avatar name={profile.username} size={60} />
          <View style={{ flex: 1, marginLeft: spacing.md }}>
            <Text style={[typography.h2, { color: colors.white }]}>{profile.displayName ?? profile.username}</Text>
            <Text style={[typography.small, { color: colors.muted, marginTop: 2 }]}>@{profile.username} · {user.email}</Text>
            <View style={{ flexDirection: "row", gap: 6, marginTop: spacing.sm, flexWrap: "wrap" }}>
              <Badge label={profile.rankTier} tone={colors.red} />
              {profile.globalRank ? <Badge label={`global #${profile.globalRank}`} tone={colors.gold} /> : null}
              {user.emailVerifiedAt ? <Badge label="verified" tone={colors.mint} /> : <Badge label="email unverified" tone={colors.gold} />}
              {user.isStaff ? <Badge label="staff" tone={colors.neon} /> : null}
            </View>
          </View>
        </View>

        <View style={styles.statGrid}>
          <StatTile label="Rating" value={profile.rating} tone={colors.mint} />
          <StatTile label="Win rate" value={`${winRate}%`} />
          <StatTile label="Matches" value={profile.matchesPlayed} />
          <StatTile label="Points" value={profile.points} tone={colors.gold} />
        </View>
        <View style={styles.statGrid}>
          <StatTile label="Wins" value={profile.wins} />
          <StatTile label="Losses" value={profile.losses} />
          <StatTile label="Kills" value={profile.kills} />
          <StatTile label="Best streak" value={profile.bestStreak} tone={colors.red} />
        </View>
      </Card>

      <Card>
        <SectionTitle action={<Pressable onPress={() => setEditing((v) => !v)}><Text style={[typography.micro, { color: colors.red }]}>{editing ? "CLOSE" : "EDIT"}</Text></Pressable>}>COMPETITIVE IDENTITY</SectionTitle>
        {editing ? (
          <View style={{ gap: spacing.md, marginTop: spacing.md }}>
            <Field label="Display name"><Input value={form.displayName} onChangeText={(v) => setForm({ ...form, displayName: v })} autoCapitalize="words" /></Field>
            <Field label="In-game name"><Input value={form.inGameName} onChangeText={(v) => setForm({ ...form, inGameName: v })} /></Field>
            <Field label="Game UID" hint="Must match the ID you compete with"><Input value={form.gameUid} onChangeText={(v) => setForm({ ...form, gameUid: v })} keyboardType="numeric" /></Field>
            <Field label="Country"><Input value={form.country} onChangeText={(v) => setForm({ ...form, country: v })} autoCapitalize="words" /></Field>
            <Field label="Region"><Input value={form.region} onChangeText={(v) => setForm({ ...form, region: v })} autoCapitalize="words" /></Field>
            <Field label="Bio"><Input value={form.bio} onChangeText={(v) => setForm({ ...form, bio: v })} multiline /></Field>
            <Button label="Save profile" icon="save-outline" loading={busy} onPress={save} full />
          </View>
        ) : (
          <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
            {[
              ["In-game name", profile.inGameName ?? "—"],
              ["Game UID", profile.gameUid ?? "—"],
              ["Country", profile.country ?? "—"],
              ["Region", profile.region ?? "—"],
              ["Team", profile.teamId ? "See Teams tab" : "No team"],
              ["Referral code", profile.referralCode ?? "—"],
              ["Reward points", String(profile.rewardPoints)],
            ].map(([label, value]) => (
              <View key={label} style={styles.metaRow}>
                <Text style={[typography.small, { color: colors.muted }]}>{label}</Text>
                <Text style={[typography.small, { color: colors.white }]}>{value}</Text>
              </View>
            ))}
          </View>
        )}
      </Card>

      <Card>
        <SectionTitle action={<Text style={[typography.micro, { color: colors.muted }]}>{unlocked.length}/{dossier?.achievements.length ?? 0}</Text>}>ACHIEVEMENTS</SectionTitle>
        {!dossier ? <LoadingBlock rows={3} /> : dossier.achievements.length === 0 ? <EmptyState title="No achievements configured" /> : (
          <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
            {dossier.achievements.map((a) => (
              <View key={a.id} style={[styles.achievement, a.awardedAt && { borderColor: `${colors.gold}66`, backgroundColor: `${colors.gold}12` }]}>
                <Ionicons name={a.awardedAt ? "ribbon" : "ribbon-outline"} size={18} color={a.awardedAt ? colors.gold : colors.muted} />
                <View style={{ flex: 1, marginLeft: spacing.md }}>
                  <Text style={[typography.h3, { color: colors.white, fontSize: 13 }]}>{a.name}</Text>
                  <Text style={[typography.small, { color: colors.muted }]} numberOfLines={2}>{a.description}</Text>
                </View>
                <Text style={[typography.micro, { color: a.awardedAt ? colors.gold : colors.muted }]}>{a.awardedAt ? "UNLOCKED" : `+${a.points}`}</Text>
              </View>
            ))}
          </View>
        )}
      </Card>

      <Card>
        <SectionTitle>MATCH HISTORY</SectionTitle>
        {!dossier ? <LoadingBlock rows={2} /> : dossier.history.length === 0 ? (
          <EmptyState title="No matches played" message="Register for an event to open your record." icon="game-controller-outline" />
        ) : dossier.history.slice(0, 8).map((m) => (
          <Pressable key={m.id} onPress={() => router.push({ pathname: "/match/[id]", params: { id: m.id } })}>
            <View style={styles.metaRow}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.small, { color: colors.white }]} numberOfLines={1}>{m.name}</Text>
                <Text style={[typography.small, { color: colors.muted }]}>{new Date(m.scheduledAt).toLocaleDateString()}</Text>
              </View>
              <StatusBadge status={m.won ? "approved" : "completed"} label={m.won ? "WIN" : "LOSS"} />
            </View>
          </Pressable>
        ))}
      </Card>

      <Card>
        <SectionTitle>DEVICE & SESSION</SectionTitle>
        <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
          <Button label="Enable push notifications" icon="notifications-outline" variant="outline" full onPress={() => void syncDeviceToken()} />
          <Button label="Change password" icon="key-outline" variant="outline" full onPress={() => router.push("/(auth)/forgot")} />
          <Button label="Sign out" icon="log-out-outline" variant="danger" full onPress={confirmSignOut} />
        </View>
        {error ? <Text style={[typography.small, { color: colors.red, marginTop: spacing.sm }]}>{error}</Text> : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: "row", alignItems: "center" },
  statGrid: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  metaRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line },
  achievement: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: spacing.md, backgroundColor: colors.black },
});
