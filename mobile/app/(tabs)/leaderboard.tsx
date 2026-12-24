/** Leaderboard: global / weekly / monthly, players and teams, per game. */
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { api } from "@/api";
import { Avatar, Card, EmptyState, ErrorState, LoadingBlock, Screen, ScreenHeader, SectionTitle } from "@/ui";
import { colors, spacing, typography } from "@/theme";

type PlayerRow = { userId: string; playerId: string; username: string; rating: number; wins: number; losses: number; matchesPlayed: number; points: number; rankTier: string; winRate: number; avatarUrl: string | null };
type TeamRow = { id: string; name: string; tag: string | null; rating: number; wins: number; losses: number; winRate: number };
type Game = { id: string; slug: string; name: string; shortName: string | null };

const SCOPES = ["global", "weekly", "monthly"] as const;

export default function LeaderboardScreen() {
  const router = useRouter();
  const [scope, setScope] = useState<(typeof SCOPES)[number]>("global");
  const [type, setType] = useState<"players" | "teams">("players");
  const [game, setGame] = useState<string>("");
  const [games, setGames] = useState<Game[]>([]);
  const [players, setPlayers] = useState<PlayerRow[] | null>(null);
  const [teams, setTeams] = useState<TeamRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    api.get<{ items: Game[] }>("/public/games").then((r) => setGames(r.items)).catch(() => setGames([]));
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const path = `/leaderboard?type=${type}&scope=${scope}${game ? `&game=${game}` : ""}&limit=30`;
      if (type === "players") {
        const res = await api.get<{ items: PlayerRow[] }>(path);
        setPlayers(res.items);
        setTeams(null);
      } else {
        const res = await api.get<{ items: TeamRow[] }>(path);
        setTeams(res.items);
        setPlayers(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the leaderboard");
    }
  }, [scope, type, game]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} header={<ScreenHeader title="Leaderboard" subtitle="Computed from verified, published results" />}>
      <View style={styles.tabs}>
        {SCOPES.map((s) => (
          <Pressable key={s} onPress={() => setScope(s)} style={[styles.tab, scope === s && styles.tabActive]}>
            <Text style={[typography.micro, { color: scope === s ? colors.white : colors.muted }]}>{s.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.tabs}>
        {(["players", "teams"] as const).map((t) => (
          <Pressable key={t} onPress={() => setType(t)} style={[styles.tab, type === t && styles.tabActive]}>
            <Text style={[typography.micro, { color: type === t ? colors.white : colors.muted }]}>{t.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>

      <Card>
        <SectionTitle>FILTER BY GAME</SectionTitle>
        <View style={styles.chips}>
          <Pressable onPress={() => setGame("")} style={[styles.chip, !game && styles.chipActive]}>
            <Text style={[typography.micro, { color: !game ? colors.red : colors.muted }]}>ALL</Text>
          </Pressable>
          {games.map((g) => (
            <Pressable key={g.id} onPress={() => setGame(g.slug)} style={[styles.chip, game === g.slug && styles.chipActive]}>
              <Text style={[typography.micro, { color: game === g.slug ? colors.red : colors.muted }]}>{(g.shortName ?? g.name).toUpperCase()}</Text>
            </Pressable>
          ))}
        </View>
      </Card>

      {error ? <ErrorState message={error} onRetry={load} /> : null}

      <Card>
        <SectionTitle>{type === "players" ? "PLAYER RANKINGS" : "TEAM RANKINGS"}</SectionTitle>
        {type === "players" ? (
          !players ? <LoadingBlock rows={5} /> : players.length === 0 ? (
            <EmptyState title="No ranked players yet" message="Rankings appear once the first result is verified and published." icon="bar-chart-outline" />
          ) : players.map((row, i) => (
            <Pressable key={row.userId} onPress={() => router.push("/(tabs)/profile")}>
              <View style={styles.rankRow}>
                <Text style={[typography.h3, { color: i < 3 ? colors.gold : colors.muted, width: 26 }]}>{i + 1}</Text>
                <Avatar name={row.username} size={34} />
                <View style={{ flex: 1, marginLeft: spacing.md }}>
                  <Text style={[typography.h3, { color: colors.white }]} numberOfLines={1}>{row.username}</Text>
                  <Text style={[typography.small, { color: colors.muted }]}>{row.rankTier} · {row.wins}W-{row.losses}L · {row.winRate}%</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={[typography.h3, { color: colors.mint }]}>{row.rating}</Text>
                  <Text style={[typography.small, { color: colors.muted }]}>{row.points} pts</Text>
                </View>
              </View>
            </Pressable>
          ))
        ) : !teams ? <LoadingBlock rows={4} /> : teams.length === 0 ? (
          <EmptyState title="No ranked teams yet" icon="people-outline" />
        ) : teams.map((row, i) => (
          <Pressable key={row.id} onPress={() => router.push({ pathname: "/team/[id]", params: { id: row.id } })}>
            <View style={styles.rankRow}>
              <Text style={[typography.h3, { color: i < 3 ? colors.gold : colors.muted, width: 26 }]}>{i + 1}</Text>
              <Avatar name={row.name} size={34} />
              <View style={{ flex: 1, marginLeft: spacing.md }}>
                <Text style={[typography.h3, { color: colors.white }]} numberOfLines={1}>{row.name}</Text>
                <Text style={[typography.small, { color: colors.muted }]}>{row.wins}W-{row.losses}L · {row.winRate}%</Text>
              </View>
              <Text style={[typography.h3, { color: colors.mint }]}>{row.rating}</Text>
            </View>
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", gap: spacing.sm },
  tab: { flex: 1, alignItems: "center", paddingVertical: spacing.md, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.black },
  tabActive: { backgroundColor: colors.red, borderColor: colors.red },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.sm },
  chip: { borderWidth: 1, borderColor: colors.line2, borderRadius: 8, paddingHorizontal: spacing.md, paddingVertical: 6, backgroundColor: colors.black },
  chipActive: { borderColor: `${colors.red}88`, backgroundColor: `${colors.red}14` },
  rankRow: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.line },
});
