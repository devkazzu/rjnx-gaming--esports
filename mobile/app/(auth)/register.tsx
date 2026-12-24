/** Email registration with the same password policy enforced server side. */
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/auth";
import { Button, Card, Field, Input } from "@/ui";
import { colors, spacing, typography } from "@/theme";

export default function RegisterScreen() {
  const { signUp } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ email: "", username: "", password: "", confirm: "", inGameName: "", gameUid: "", country: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async () => {
    if (form.password !== form.confirm) { setError("Passwords do not match"); return; }
    setBusy(true);
    setError(null);
    try {
      await signUp({
        email: form.email.trim().toLowerCase(),
        username: form.username.trim(),
        password: form.password,
        inGameName: form.inGameName || undefined,
        gameUid: form.gameUid || undefined,
        country: form.country || undefined,
      });
      router.replace("/(tabs)");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Registration failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.wrap}>
      <ScrollView contentContainerStyle={{ gap: spacing.md, padding: spacing.lg }} showsVerticalScrollIndicator={false}>
        <Text style={[typography.h2, { color: colors.white }]}>Create your account</Text>
        <Text style={[typography.small, { color: colors.muted }]}>Free forever. You receive a permanent RJNX player ID and a 1000 starting rating. Verify your email to unlock registration.</Text>

        <Card>
          <View style={{ gap: spacing.md }}>
            <Field label="Email" required><Input value={form.email} onChangeText={set("email")} placeholder="you@example.com" keyboardType="email-address" /></Field>
            <Field label="Username" required hint="3–32 characters: letters, numbers, dot, dash, underscore"><Input value={form.username} onChangeText={set("username")} placeholder="SavageKing" /></Field>
            <Field label="Password" required hint="10+ characters with upper, lower, number and symbol"><Input value={form.password} onChangeText={set("password")} secure placeholder="••••••••••" /></Field>
            <Field label="Confirm password" required><Input value={form.confirm} onChangeText={set("confirm")} secure placeholder="••••••••••" invalid={Boolean(form.confirm) && form.confirm !== form.password} /></Field>
            <Field label="In-game name"><Input value={form.inGameName} onChangeText={set("inGameName")} placeholder="IGN" /></Field>
            <Field label="Game UID"><Input value={form.gameUid} onChangeText={set("gameUid")} keyboardType="numeric" placeholder="5120098471" /></Field>
            <Field label="Country"><Input value={form.country} onChangeText={set("country")} autoCapitalize="words" placeholder="India" /></Field>
            {error ? <Text style={[typography.small, { color: colors.red }]}>{error}</Text> : null}
            <Button label="Create account" icon="person-add-outline" loading={busy} disabled={!form.email || !form.username || form.password.length < 10} onPress={submit} full />
            <Button label="Back to sign in" variant="ghost" onPress={() => router.back()} full />
          </View>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({ wrap: { flex: 1, backgroundColor: colors.void } });
