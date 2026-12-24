/** Email/password sign in with session persistence through Expo SecureStore. */
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Link, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/auth";
import { Button, Card, Field, Input } from "@/ui";
import { colors, spacing, typography } from "@/theme";

export default function LoginScreen() {
  const { signIn, error: authError } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    setBusy(true);
    try {
      await signIn(email.trim().toLowerCase(), password);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace("/(tabs)");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign in failed");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.wrap}>
      <View style={styles.brand}>
        <Ionicons name="game-controller" size={34} color={colors.red} />
        <Text style={[typography.h2, { color: colors.white, letterSpacing: 3, marginTop: spacing.md }]}>RJNX GAMING ESPORTS</Text>
        <Text style={[typography.micro, { color: colors.red, marginTop: 6 }]}>PLAY. COMPETE. CONQUER.</Text>
      </View>

      <Card glow>
        <Text style={[typography.h3, { color: colors.white }]}>Sign in</Text>
        <Text style={[typography.small, { color: colors.muted, marginTop: 4 }]}>Your session is stored securely on this device and revoked on the server when you sign out.</Text>

        <View style={{ gap: spacing.md, marginTop: spacing.lg }}>
          <Field label="Email"><Input value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" /></Field>
          <Field label="Password"><Input value={password} onChangeText={setPassword} placeholder="••••••••••" secure /></Field>
          {error || authError ? <Text style={[typography.small, { color: colors.red }]}>{error ?? authError}</Text> : null}
          <Button label="Sign in" icon="log-in-outline" loading={busy} disabled={!email || !password} onPress={submit} full />
        </View>

        <View style={styles.links}>
          <Link href="/(auth)/forgot" asChild><Pressable><Text style={[typography.small, { color: colors.muted }]}>Forgot password?</Text></Pressable></Link>
          <Link href="/(auth)/register" asChild><Pressable><Text style={[typography.small, { color: colors.red }]}>Create free account</Text></Pressable></Link>
        </View>
      </Card>

      <Text style={[typography.micro, { color: colors.muted, textAlign: "center", marginTop: spacing.xl }]}>BE SAVAGE. NOT AVERAGE.</Text>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.void, padding: spacing.lg, justifyContent: "center", gap: spacing.lg },
  brand: { alignItems: "center" },
  links: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.lg },
});
