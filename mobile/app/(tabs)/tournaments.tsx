/** Tournaments: filterable list with live registration state, pull to refresh. */
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { api } from "@/api";
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, Screen, ScreenHeader, StatusBadge } from "@/ui";
import { colors, modeLabel, spacing, typography } from "@/theme";

type Tournament = { id: string; slug: string; name: string; tournamentCode: string; gameName: string; mode: string; teamSize: number; mapName: string | null; summary: string | null; prizePool: number; startsAt: string; registrationClosesAt: string; maxParticipants: number; registered: number; status: string; myStatus: string | null; registrationOpen: boolean };

const FILTERS = [
  { key: "", label: "ALL" },
  { key: "registration_open", label: "OPEN" },
  { key: "live", label: "LIVE" },
  { key: "completed", label: "DONE" },
];

export default function TournamentsScreen() {
  const router = useRouter();
  const [rows, setRows] = useState<Tournament[] | null>(null);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api.get<{ items: Tournament[] }>(`/tournaments?limit=30${filter ? `&status=${filter}` : ""}`);
      setRows(res.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load tournaments");
      setRows([]);
    }
  }, [filter]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} header={<ScreenHeader title="Tournaments" subtitle="Free entry · verified results · real prizes" />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: spacing.sm }}>
        {FILTERS.map((f) => (
          <Pressable key={f.key || "all"} onPress={() => setFilter(f.key)} style={[styles.chip, filter === f.key && styles.chipActive]}>
            <Text style={[typography.micro, { color: filter === f.key ? colors.red : colors.muted }]}>{f.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {error ? <ErrorState message={error} onRetry={load} /> : null}
      {!rows ? <LoadingBlock rows={4} /> : rows.length === 0 ? (
        <EmptyState title="No tournaments found" message="Try another filter — new events publish weekly." icon="trophy-outline" />
      ) : rows.map((t) => (
        <Pressable key={t.id} onPress={() => router.push({ pathname: "/tournament/[slug]", params: { slug: t.slug } })}>
          <Card>
            <View style={styles.topRow}>
              <Badge label={t.gameName} />
              <StatusBadge status={t.status} />
            </View>
            <Text style={[typography.h3, { color: colors.white, marginTop: spacing.sm }]} numberOfLines={2}>{t.name}</Text>
            <Text style={[typography.small, { color: colors.muted, marginTop: 4 }]} numberOfLines={2}>{t.summary}</Text>
            <View style={styles.metaRow}>
              <Text style={[typography.small, { color: colors.muted }]}>{modeLabel(t.mode, t.teamSize)}{t.mapName ? ` · ${t.mapName}` : ""}</Text>
              <Text style={[typography.small, { color: colors.muted }]}>{new Date(t.startsAt).toLocaleString()}</Text>
            </View>
            <View style={styles.bottomRow}>
              <Text style={[typography.h3, { color: colors.gold }]}>{t.prizePool ? `$${t.prizePool}` : "FREE ENTRY"}</Text>
              <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                {t.myStatus ? <Badge label={`you: ${t.myStatus}`} tone={colors.mint} /> : null}
                <Text style={[typography.small, { color: colors.muted }]}>{t.registered}/{t.maxParticipants}</Text>
              </View>
            </View>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chip: { borderWidth: 1, borderColor: colors.line2, borderRadius: 8, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, backgroundColor: colors.black },
  chipActive: { borderColor: `${colors.red}88`, backgroundColor: `${colors.red}14` },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.sm },
  metaRow: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.sm, gap: spacing.sm },
  bottomRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.line },
});
