/** Password recovery: request a reset link, then consume the token. */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/auth";
import { Button, Card, Field, Input } from "@/ui";
import { colors, spacing, typography } from "@/theme";

export default function ForgotScreen() {
  const { requestReset, resetPassword } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<"request" | "reset">("request");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const request = async () => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const result = await requestReset(email.trim().toLowerCase());
      setMessage(`${result} If no mail provider is configured the link is stored in the admin email outbox.`);
      setStep("reset");
    } catch (e) { setError(e instanceof Error ? e.message : "Request failed"); }
    finally { setBusy(false); }
  };

  const reset = async () => {
    setBusy(true); setError(null);
    try {
      await resetPassword(token.trim(), password);
      setMessage("Password updated. Sign in with the new password.");
      setTimeout(() => router.replace("/(auth)/login"), 1200);
    } catch (e) { setError(e instanceof Error ? e.message : "Reset failed"); }
    finally { setBusy(false); }
  };

  return (
    <View style={styles.wrap}>
      <Text style={[typography.h2, { color: colors.white }]}>Reset password</Text>
      <Card>
        {step === "request" ? (
          <View style={{ gap: spacing.md }}>
            <Field label="Account email" required><Input value={email} onChangeText={setEmail} keyboardType="email-address" placeholder="you@example.com" /></Field>
            <Button label="Send reset link" icon="mail-outline" loading={busy} disabled={!email} onPress={request} full />
            <Button label="Back to sign in" variant="ghost" onPress={() => router.back()} full />
          </View>
        ) : (
          <View style={{ gap: spacing.md }}>
            {message ? <Text style={[typography.small, { color: colors.mint }]}>{message}</Text> : null}
            <Field label="Reset token" required hint="From the emailed link"><Input value={token} onChangeText={setToken} placeholder="paste token" /></Field>
            <Field label="New password" required><Input value={password} onChangeText={setPassword} secure placeholder="••••••••••" /></Field>
            {error ? <Text style={[typography.small, { color: colors.red }]}>{error}</Text> : null}
            <Button label="Update password" icon="key-outline" loading={busy} disabled={!token || password.length < 10} onPress={reset} full />
          </View>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { flex: 1, backgroundColor: colors.void, padding: spacing.lg, gap: spacing.md, justifyContent: "center" } });
