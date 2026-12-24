/** Settings: API connection, push, deep links, session, theme, about, sign out. */
import { useEffect, useState } from "react";
import { Alert, Linking, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import Constants from "expo-constants";
import { Ionicons } from "@expo/vector-icons";
import { API_URL, api } from "@/api";
import { useAuth } from "@/auth";
import { Badge, Button, Card, Row, Screen, ScreenHeader, SectionTitle, StatusBadge } from "@/ui";
import { colors, spacing, typography } from "@/theme";
import { registerForPush, syncDeviceToken, unregisterDevice } from "@/notifications";

type Health = { ok: boolean; version?: string; environment?: string; database?: { connected: boolean; migrated: boolean }; email?: { provider: string }; push?: { expoEnabled: boolean }; latencyMs?: number };

export default function SettingsScreen() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  const [health, setHealth] = useState<Health | null>(null);
  const [pushToken, setPushToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const res = await fetch(`${API_URL.replace(/\/api$/, "")}/api/health`).then((r) => r.json() as Promise<Health>);
      setHealth(res);
    } catch {
      setHealth({ ok: false });
    }
    const token = await registerForPush();
    setPushToken(token);
  };

  useEffect(() => { void load(); }, []);

  const enablePush = async () => {
    setBusy(true);
    const token = await syncDeviceToken();
    setBusy(false);
    Alert.alert(token ? "Push enabled" : "Push unavailable", token ? "Your device is registered for match and tournament alerts." : "Push needs a physical device with a configured Expo project id.");
    void load();
  };

  const disablePush = async () => {
    setBusy(true);
    await unregisterDevice();
    setBusy(false);
    Alert.alert("Push disabled", "This device will stop receiving notifications.");
  };

  const testDeepLink = () => {
    void Linking.openURL("rjnxesports://tournament/savage-cup-season-7").catch(() =>
      Alert.alert("Deep link", "rjnxesports:// is registered in app.json and resolves once the app is installed as a native build."),
    );
  };

  return (
    <Screen onRefresh={load} header={<ScreenHeader title="Settings" subtitle="Connection, notifications, session and about" />}>
      <Card>
        <SectionTitle>CONNECTION</SectionTitle>
        <Row title="API base URL" subtitle={API_URL} right={<StatusBadge status={health?.ok ? "active" : "rejected"} label={health?.ok ? "online" : "offline"} />} />
        <Row title="API version" subtitle={`v${health?.version ?? "—"} · ${health?.environment ?? "—"}`} right={<Badge label={`${health?.latencyMs ?? "—"} ms`} />} />
        <Row title="Database" subtitle={health?.database?.connected ? "connected · migrations applied" : "unreachable"} right={<Ionicons name={health?.database?.connected ? "checkmark-circle" : "close-circle"} size={18} color={health?.database?.connected ? colors.mint : colors.danger} />} />
        <Row title="Email provider" subtitle={health?.email?.provider === "outbox" ? "stored in admin outbox" : health?.email?.provider ?? "—"} />
        <Row title="App version" subtitle={`${Constants.expoConfig?.version ?? "1.0.0"} · ${Constants.expoConfig?.android?.package ?? "com.rjnxgamingesports.app"}`} />
      </Card>

      <Card>
        <SectionTitle>NOTIFICATIONS</SectionTitle>
        <Row title="Push token" subtitle={pushToken ? pushToken.slice(0, 34) + "…" : "not registered"} right={<StatusBadge status={pushToken ? "approved" : "pending"} label={pushToken ? "ready" : "idle"} />} />
        <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
          <Button label="Enable push" icon="notifications" loading={busy} onPress={enablePush} />
          <Button label="Disable" variant="ghost" loading={busy} onPress={disablePush} />
        </View>
        <Text style={[typography.small, { color: colors.muted, marginTop: spacing.md }]}>
          Alerts cover registration confirmations, match reminders, room releases, result updates, team invitations, winner announcements and security notices.
        </Text>
      </Card>

      <Card>
        <SectionTitle>DEEP LINKS</SectionTitle>
        <Row title="Scheme" subtitle="rjnxesports://tournament/:slug · /match/:id · /team/:id" />
        <Row title="Verified App Links" subtitle="https://rjnxgamingesports.com/tournaments/*" />
        <Button label="Test deep link" variant="outline" icon="link" onPress={testDeepLink} full />
      </Card>

      <Card>
        <SectionTitle>SESSION</SectionTitle>
        <Row title="Signed in as" subtitle={user ? `${user.email} · ${user.profile?.playerId ?? ""}` : "not signed in"} />
        <Row title="Token storage" subtitle="Expo SecureStore (Android Keystore backed)" right={<Ionicons name="lock-closed" size={16} color={colors.mint} />} />
        <Row title="Roles" subtitle={user ? user.roles.join(", ") : "—"} />
        <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
          <Button label="Support tickets" variant="outline" icon="help-buoy" onPress={() => router.push("/support")} />
          {user ? <Button label="Sign out" variant="danger" icon="log-out" onPress={() => Alert.alert("Sign out", "Revoke this session?", [{ text: "Cancel", style: "cancel" }, { text: "Sign out", style: "destructive", onPress: async () => { await signOut(); router.replace("/(auth)/login"); } }])} /> : null}
        </View>
      </Card>

      <Card>
        <SectionTitle>ABOUT</SectionTitle>
        <Text style={[typography.h2, { color: colors.white }]}>RJNX GAMING ESPORTS</Text>
        <Text style={[typography.micro, { color: colors.red, marginTop: 4 }]}>PLAY. COMPETE. CONQUER.</Text>
        <Text style={[typography.small, { color: colors.muted, marginTop: spacing.sm }]}>
          Native Android client for the RJNX competitive ecosystem: tournaments, private match rooms, verified results, teams,
          rankings, achievements, notifications and support — all backed by the same PostgreSQL API as the website.
        </Text>
        <Text style={[typography.micro, { color: colors.muted, marginTop: spacing.md, textAlign: "center" }]}>BE SAVAGE. NOT AVERAGE.</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row" } });
void styles;
