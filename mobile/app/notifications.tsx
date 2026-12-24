/** Notification feed with read/unread management and deep links into screens. */
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api, ApiError } from "@/api";
import { Button, Card, EmptyState, ErrorState, LoadingBlock, Screen, ScreenHeader, SectionTitle } from "@/ui";
import { colors, spacing, typography } from "@/theme";
import { routeForNotification } from "@/notifications";

type Notification = { id: string; type: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string; pushStatus: string };

export default function NotificationsScreen() {
  const router = useRouter();
  const [rows, setRows] = useState<Notification[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api.get<{ items: Notification[]; unread: number }>("/notifications?limit=60");
      setRows(res.items);
      setUnread(res.unread);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load notifications"); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const act = async (action: "read" | "read_all" | "delete", notificationId?: string) => {
    try {
      await api.post("/notifications", { action, notificationId });
      await load();
    } catch (e) { setError(e instanceof ApiError ? e.message : "Action failed"); }
  };

  const open = (n: Notification) => {
    if (!n.readAt) void act("read", n.id);
    const route = routeForNotification({ matchId: undefined }, n.link ?? undefined);
    if (!route) return;
    router.push(route.params ? ({ pathname: route.screen, params: route.params } as never) : ({ pathname: route.screen } as never));
  };

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} header={<ScreenHeader title="Notifications" subtitle={`${unread} unread`} />}>
      <Card>
        <SectionTitle action={<Text style={[typography.micro, { color: colors.red }]} onPress={() => act("read_all")}>MARK ALL READ</Text>}>INBOX</SectionTitle>
        {error ? <ErrorState message={error} onRetry={load} /> : null}
        {!rows ? <LoadingBlock rows={5} /> : rows.length === 0 ? (
          <EmptyState title="No notifications" message="Room releases, results, invitations and announcements land here." icon="notifications-outline" />
        ) : rows.map((n) => (
          <Pressable key={n.id} onPress={() => open(n)}>
            <View style={[styles.item, !n.readAt && styles.unread]}>
              <View style={[styles.dot, { backgroundColor: n.readAt ? colors.line2 : colors.red }]} />
              <View style={{ flex: 1 }}>
                <Text style={[typography.h3, { color: colors.white, fontSize: 13 }]} numberOfLines={2}>{n.title}</Text>
                <Text style={[typography.small, { color: colors.muted, marginTop: 2 }]} numberOfLines={3}>{n.body}</Text>
                <View style={styles.metaRow}>
                  <Text style={[typography.micro, { color: colors.muted }]}>{n.type.replace(/_/g, " ").toUpperCase()}</Text>
                  <Text style={[typography.micro, { color: colors.muted }]}>{new Date(n.createdAt).toLocaleString()}</Text>
                </View>
              </View>
              <View style={{ gap: 4 }}>
                {n.link ? <Ionicons name="chevron-forward" size={16} color={colors.muted} /> : null}
                <Pressable onPress={() => act("delete", n.id)} hitSlop={8}><Ionicons name="trash-outline" size={15} color={colors.muted} /></Pressable>
              </View>
            </View>
          </Pressable>
        ))}
      </Card>
      <Button label="Refresh" variant="outline" icon="refresh" onPress={load} full />
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  unread: { backgroundColor: `${colors.red}0d` },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  metaRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 6, gap: spacing.sm },
});
