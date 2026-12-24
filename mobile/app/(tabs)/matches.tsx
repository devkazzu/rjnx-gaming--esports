/** My Matches: upcoming / ongoing / completed with room access and result submission entry points. */
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/api";
import { useAuth } from "@/auth";
import { Card, EmptyState, ErrorState, LoadingBlock, Screen, ScreenHeader, StatusBadge } from "@/ui";
import { colors, spacing, typography } from "@/theme";

type Match = { id: string; matchCode: string; name: string; scheduledAt: string; status: string; resultStatus: string; roomReleasedAt: string | null; tournamentName: string | null; mapName: string | null };
type Tab = "upcoming" | "live" | "completed";

export default function MatchesScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<Match[] | null>(null);
  const [tab, setTab] = useState<Tab>("upcoming");
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) { setRows([]); return; }
    setError(null);
    try {
      const res = await api.get<{ items: Match[] }>("/matches?mine=true&limit=60");
      setRows(res.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your matches");
      setRows([]);
    }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  const filtered = (rows ?? []).filter((m) =>
    tab === "upcoming" ? m.status === "scheduled" : tab === "live" ? ["live", "awaiting_results", "disputed"].includes(m.status) : ["completed", "cancelled"].includes(m.status),
  );

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  if (!user) {
    return (
      <Screen header={<ScreenHeader title="My matches" />}>
        <EmptyState title="Sign in required" message="Your fixtures, room credentials and result submissions appear here after signing in." icon="lock-closed-outline" />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} header={<ScreenHeader title="My matches" subtitle="Room credentials are private and released by staff" />}>
      <View style={styles.tabs}>
        {(["upcoming", "live", "completed"] as Tab[]).map((key) => (
          <Pressable key={key} onPress={() => setTab(key)} style={[styles.tab, tab === key && styles.tabActive]}>
            <Text style={[typography.micro, { color: tab === key ? colors.white : colors.muted }]}>{key.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>

      {error ? <ErrorState message={error} onRetry={load} /> : null}
      {!rows ? <LoadingBlock rows={4} /> : filtered.length === 0 ? (
        <EmptyState title={`No ${tab} matches`} message="Register for a tournament to get scheduled." icon="calendar-outline" />
      ) : filtered.map((m) => (
        <Pressable key={m.id} onPress={() => router.push({ pathname: "/match/[id]", params: { id: m.id } })}>
          <Card>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.micro, { color: colors.muted }]}>{m.matchCode}</Text>
                <Text style={[typography.h3, { color: colors.white, marginTop: 4 }]} numberOfLines={1}>{m.name}</Text>
                <Text style={[typography.small, { color: colors.muted, marginTop: 2 }]}>
                  {m.tournamentName ?? "Friendly"}{m.mapName ? ` · ${m.mapName}` : ""} · {new Date(m.scheduledAt).toLocaleString()}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 6 }}>
                <StatusBadge status={m.status} />
                {m.resultStatus !== "none" ? <StatusBadge status={m.resultStatus} label={`result ${m.resultStatus}`} /> : null}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Ionicons name={m.roomReleasedAt ? "lock-open-outline" : "lock-closed-outline"} size={13} color={m.roomReleasedAt ? colors.mint : colors.muted} />
                  <Text style={[typography.small, { color: m.roomReleasedAt ? colors.mint : colors.muted }]}>{m.roomReleasedAt ? "Room open" : "Sealed"}</Text>
                </View>
              </View>
            </View>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", gap: spacing.sm },
  tab: { flex: 1, alignItems: "center", paddingVertical: spacing.md, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.black },
  tabActive: { backgroundColor: colors.red, borderColor: colors.red },
  row: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
});
