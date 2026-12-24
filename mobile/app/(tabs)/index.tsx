/** Home: personalised welcome, profile summary, featured events, fixtures, live status, news, board preview, quick actions. */
import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View, StyleSheet, ScrollView } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/api";
import { useAuth } from "@/auth";
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, LoadingBlock, Row, Screen, ScreenHeader, SectionTitle, StatTile, StatusBadge } from "@/ui";
import { colors, modeLabel, spacing, typography } from "@/theme";

type HomePayload = {
  featuredTournaments: Array<{ id: string; slug: string; name: string; summary: string | null; prizePool: number; startsAt: string; status: string; gameName: string; mode: string; teamSize: number; maxParticipants: number }>;
  liveTournaments: Array<{ id: string; slug: string; name: string; status: string; startsAt: string }>;
  upcomingMatches: Array<{ id: string; name: string; matchCode: string; scheduledAt: string; status: string; tournamentName: string | null }>;
  news: Array<{ id: string; slug: string; title: string; excerpt: string | null; publishedAt: string }>;
  announcements: Array<{ id: string; title: string; body: string; priority: string }>;
  leaderboard: Array<{ userId: string; playerId: string; username: string; rating: number; wins: number; losses: number; rankTier: string }>;
  stats: { players: number; tournaments: number; liveTournaments: number; prizePool: number; verifiedResults: number };
};

export default function HomeScreen() {
  const { user, refresh } = useAuth();
  const router = useRouter();
  const [home, setHome] = useState<HomePayload | null>(null);
  const [myMatches, setMyMatches] = useState<Array<{ id: string; name: string; scheduledAt: string; status: string; matchCode: string }>>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const payload = await api.get<HomePayload>("/public/home");
      setHome(payload);
      if (user) {
        const [matches, notifications] = await Promise.all([
          api.get<{ items: typeof myMatches }>("/matches?mine=true&limit=5"),
          api.get<{ unread: number }>("/notifications?limit=1"),
        ]);
        setMyMatches(matches.items);
        setUnread(notifications.unread);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the arena");
    }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([load(), refresh()]);
    setRefreshing(false);
  };

  const profile = user?.profile;

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} header={
      <ScreenHeader
        title={profile ? `Hey ${profile.username}` : "Welcome to the arena"}
        subtitle={profile ? `${profile.playerId} · ${profile.rankTier}${profile.globalRank ? ` · Global #${profile.globalRank}` : ""}` : "Sign in to enter tournaments"}
        right={
          <Pressable accessibilityRole="button" onPress={() => router.push("/notifications")} style={styles.bell}>
            <Ionicons name="notifications-outline" size={20} color={colors.white} />
            {unread > 0 ? <View style={styles.dot}><Text style={styles.dotText}>{unread > 9 ? "9+" : unread}</Text></View> : null}
          </Pressable>
        }
      />
    }>
      {error ? <ErrorState message={error} onRetry={load} /> : null}

      {profile ? (
        <Card glow>
          <View style={styles.profileRow}>
            <Avatar name={profile.username} size={52} />
            <View style={{ flex: 1, marginLeft: spacing.md }}>
              <Text style={[typography.h3, { color: colors.white }]}>{profile.displayName ?? profile.username}</Text>
              <Text style={[typography.small, { color: colors.muted }]}>{profile.inGameName ? `IGN ${profile.inGameName}` : "No IGN set"}{profile.country ? ` · ${profile.country}` : ""}</Text>
              <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
                <Badge label={profile.rankTier} tone={colors.red} />
                {profile.currentStreak > 0 ? <Badge label={`${profile.currentStreak} streak`} tone={colors.gold} /> : null}
                {user?.isStaff ? <Badge label="staff" tone={colors.neon} /> : null}
              </View>
            </View>
          </View>
          <View style={styles.statRow}>
            <StatTile label="Rating" value={profile.rating} tone={colors.mint} />
            <StatTile label="W-L" value={`${profile.wins}-${profile.losses}`} />
            <StatTile label="Matches" value={profile.matchesPlayed} />
            <StatTile label="Points" value={profile.points} tone={colors.gold} />
          </View>
        </Card>
      ) : null}

      <View style={styles.quickRow}>
        <Button label="Events" icon="trophy-outline" variant="outline" onPress={() => router.push("/(tabs)/tournaments")} />
        <Button label="Matches" icon="game-controller-outline" variant="outline" onPress={() => router.push("/(tabs)/matches")} />
        <Button label="Board" icon="bar-chart-outline" variant="outline" onPress={() => router.push("/(tabs)/leaderboard")} />
        <Button label="Profile" icon="person-outline" variant="outline" onPress={() => router.push("/(tabs)/profile")} />
      </View>

      {home?.liveTournaments.length ? (
        <Card style={{ borderColor: `${colors.red}66` }}>
          <SectionTitle>LIVE NOW</SectionTitle>
          {home.liveTournaments.map((t) => (
            <Row key={t.id} title={t.name} subtitle={`Started ${new Date(t.startsAt).toUTCString().slice(5, 22)} UTC`} onPress={() => router.push({ pathname: "/tournament/[slug]", params: { slug: t.slug } })} right={<StatusBadge status="live" />} />
          ))}
        </Card>
      ) : null}

      {user && myMatches.length ? (
        <Card>
          <SectionTitle action={<Pressable onPress={() => router.push("/(tabs)/matches")}><Text style={[typography.micro, { color: colors.muted }]}>SEE ALL</Text></Pressable>}>YOUR FIXTURES</SectionTitle>
          {myMatches.slice(0, 3).map((m) => (
            <Row key={m.id} title={m.name} subtitle={`${m.matchCode} · ${new Date(m.scheduledAt).toLocaleString()}`} onPress={() => router.push({ pathname: "/match/[id]", params: { id: m.id } })} right={<StatusBadge status={m.status} />} />
          ))}
        </Card>
      ) : null}

      <Card>
        <SectionTitle action={<Pressable onPress={() => router.push("/(tabs)/tournaments")}><Text style={[typography.micro, { color: colors.muted }]}>BROWSE</Text></Pressable>}>FEATURED TOURNAMENTS</SectionTitle>
        {!home ? <LoadingBlock rows={2} /> : home.featuredTournaments.length === 0 ? (
          <EmptyState title="No featured events" message="New tournaments are published every week." icon="trophy-outline" />
        ) : home.featuredTournaments.map((t) => (
          <Pressable key={t.id} onPress={() => router.push({ pathname: "/tournament/[slug]", params: { slug: t.slug } })}>
            <Row
              title={t.name}
              subtitle={`${t.gameName} · ${modeLabel(t.mode, t.teamSize)} · ${t.maxParticipants} slots`}
              right={<View style={{ alignItems: "flex-end", gap: 4 }}><Text style={[typography.h3, { color: colors.gold }]}>{t.prizePool ? `$${t.prizePool}` : "FREE"}</Text><StatusBadge status={t.status} /></View>}
            />
          </Pressable>
        ))}
      </Card>

      {home?.announcements.length ? (
        <Card>
          <SectionTitle>ANNOUNCEMENTS</SectionTitle>
          {home.announcements.slice(0, 3).map((a) => (
            <View key={a.id} style={styles.announce}>
              <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                <Badge label={a.priority} tone={a.priority === "critical" ? colors.red : colors.gold} />
                <Text style={[typography.h3, { color: colors.white, fontSize: 13, flex: 1 }]} numberOfLines={1}>{a.title}</Text>
              </View>
              <Text style={[typography.small, { color: colors.muted, marginTop: 4 }]} numberOfLines={2}>{a.body}</Text>
            </View>
          ))}
        </Card>
      ) : null}

      {home?.leaderboard.length ? (
        <Card>
          <SectionTitle action={<Pressable onPress={() => router.push("/(tabs)/leaderboard")}><Text style={[typography.micro, { color: colors.muted }]}>FULL BOARD</Text></Pressable>}>GLOBAL TOP PLAYERS</SectionTitle>
          {home.leaderboard.slice(0, 5).map((row, i) => (
            <Row key={row.userId} title={`${i + 1}. ${row.username}`} subtitle={`${row.rankTier} · ${row.wins}W-${row.losses}L`} right={<Text style={[typography.h3, { color: colors.mint }]}>{row.rating}</Text>} />
          ))}
        </Card>
      ) : null}

      {home?.news.length ? (
        <Card>
          <SectionTitle>LATEST NEWS</SectionTitle>
          {home.news.slice(0, 3).map((n) => (
            <Row key={n.id} title={n.title} subtitle={n.excerpt ?? ""} onPress={() => undefined} right={<Ionicons name="newspaper-outline" size={18} color={colors.muted} />} />
          ))}
        </Card>
      ) : null}

      {home ? (
        <Card>
          <SectionTitle>PLATFORM</SectionTitle>
          <View style={styles.statRow}>
            <StatTile label="Players" value={home.stats.players} />
            <StatTile label="Events" value={home.stats.tournaments} />
            <StatTile label="Verified" value={home.stats.verifiedResults} tone={colors.mint} />
            <StatTile label="Prize pool" value={`$${home.stats.prizePool}`} tone={colors.gold} />
          </View>
        </Card>
      ) : null}

      <Text style={[typography.micro, { color: colors.muted, textAlign: "center", marginTop: spacing.md }]}>BE SAVAGE. NOT AVERAGE.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bell: { position: "relative", padding: 6 },
  dot: { position: "absolute", top: 0, right: 0, backgroundColor: colors.red, borderRadius: 8, minWidth: 16, height: 16, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  dotText: { color: colors.white, fontSize: 9, fontWeight: "800" },
  profileRow: { flexDirection: "row", alignItems: "center" },
  statRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  quickRow: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  announce: { paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line },
});
