/** Teams: pending invitations, my roster and the public team directory. */
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { api, ApiError } from "@/api";
import { useAuth } from "@/auth";
import { Avatar, Button, Card, EmptyState, ErrorState, Field, Input, LoadingBlock, Screen, ScreenHeader, SectionTitle, StatusBadge } from "@/ui";
import { colors, spacing, typography } from "@/theme";

type Invitation = { id: string; teamId: string; teamName: string; teamTag: string | null; message: string | null; createdAt: string; status: string };
type Team = { id: string; name: string; tag: string | null; rating: number; wins: number; losses: number; matchesPlayed: number; country: string | null };

export default function TeamsScreen() {
  const { user, refresh } = useAuth();
  const router = useRouter();
  const [invitations, setInvitations] = useState<Invitation[] | null>(null);
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [tag, setTag] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const directory = await api.get<{ items: Team[] }>("/teams?limit=25");
      setTeams(directory.items);
      if (user) {
        const inv = await api.get<{ items: Invitation[] }>("/invitations");
        setInvitations(inv.items.filter((i) => i.status === "pending"));
      } else {
        setInvitations([]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load teams");
    }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  const respond = async (invitationId: string, decision: "accepted" | "rejected") => {
    setBusy(true);
    try {
      await api.post("/invitations", { invitationId, decision });
      await Promise.all([load(), refresh()]);
    } catch (e) { setError(e instanceof ApiError ? e.message : "Could not respond"); }
    finally { setBusy(false); }
  };

  const create = async () => {
    setBusy(true);
    try {
      const created = await api.post<{ id: string }>("/teams", { name, tag: tag || undefined });
      setCreating(false);
      setName(""); setTag("");
      await Promise.all([load(), refresh()]);
      router.push({ pathname: "/team/[id]", params: { id: created.id } });
    } catch (e) { setError(e instanceof ApiError ? e.message : "Could not create the team"); }
    finally { setBusy(false); }
  };

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} header={<ScreenHeader title="Teams" subtitle={user?.profile?.teamId ? "Manage your roster" : "Create or join a squad"} />}>
      {error ? <ErrorState message={error} onRetry={load} /> : null}

      {invitations && invitations.length > 0 ? (
        <Card glow>
          <SectionTitle>INVITATIONS</SectionTitle>
          {invitations.map((inv) => (
            <View key={inv.id} style={styles.invite}>
              <Avatar name={inv.teamName} size={38} />
              <View style={{ flex: 1, marginLeft: spacing.md }}>
                <Text style={[typography.h3, { color: colors.white }]}>{inv.teamName}{inv.teamTag ? ` [${inv.teamTag}]` : ""}</Text>
                <Text style={[typography.small, { color: colors.muted, marginTop: 2 }]} numberOfLines={2}>{inv.message ?? "You have been invited to join the roster."}</Text>
                <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm }}>
                  <Button label="Accept" icon="checkmark" loading={busy} onPress={() => respond(inv.id, "accepted")} />
                  <Button label="Reject" variant="ghost" loading={busy} onPress={() => respond(inv.id, "rejected")} />
                </View>
              </View>
            </View>
          ))}
        </Card>
      ) : null}

      {creating ? (
        <Card>
          <SectionTitle>NEW TEAM</SectionTitle>
          <Field label="Team name"><Input value={name} onChangeText={setName} placeholder="Savage Legion" autoCapitalize="words" /></Field>
          <Field label="Tag" hint="2–8 characters"><Input value={tag} onChangeText={(v) => setTag(v.toUpperCase())} placeholder="SVGL" autoCapitalize="characters" /></Field>
          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
            <Button label="Create team" loading={busy} disabled={name.trim().length < 3} onPress={create} />
            <Button label="Cancel" variant="ghost" onPress={() => setCreating(false)} />
          </View>
        </Card>
      ) : (
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <Button label={user ? "Create team" : "Sign in to create"} icon="add" variant="outline" onPress={() => (user ? setCreating(true) : router.push("/(auth)/login"))} />
          {user?.profile?.teamId ? <Button label="My team" icon="people" onPress={() => router.push({ pathname: "/team/[id]", params: { id: user.profile!.teamId! } })} /> : null}
        </View>
      )}

      <Card>
        <SectionTitle>DIRECTORY</SectionTitle>
        {!teams ? <LoadingBlock rows={3} /> : teams.length === 0 ? (
          <EmptyState title="No teams yet" message="Be the first to create a roster." icon="people-outline" />
        ) : teams.map((t) => (
          <Pressable key={t.id} onPress={() => router.push({ pathname: "/team/[id]", params: { id: t.id } })}>
            <View style={styles.teamRow}>
              <Avatar name={t.name} size={38} />
              <View style={{ flex: 1, marginLeft: spacing.md }}>
                <Text style={[typography.h3, { color: colors.white }]} numberOfLines={1}>{t.name}</Text>
                <Text style={[typography.small, { color: colors.muted }]}>{t.tag ? `[${t.tag}] · ` : ""}{t.wins}W-{t.losses}L{t.country ? ` · ${t.country}` : ""}</Text>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={[typography.h3, { color: colors.mint }]}>{t.rating}</Text>
                <StatusBadge status="active" label="rating" />
              </View>
            </View>
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  invite: { flexDirection: "row", alignItems: "flex-start", paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  teamRow: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.line },
});
