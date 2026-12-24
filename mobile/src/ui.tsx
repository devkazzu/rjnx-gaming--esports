/** Reusable native UI primitives matching the web design system. */
import React from "react";
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, statusColor, typography } from "./theme";

export function Screen({
  children,
  onRefresh,
  refreshing,
  header,
  contentStyle,
}: {
  children: React.ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  header?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={styles.screen}>
      {header}
      <ScrollView
        contentContainerStyle={[styles.scroll, contentStyle]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.red} colors={[colors.red]} />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
    </View>
  );
}

export function ScreenHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.headerTitle, typography.micro]}>RJNX GAMING ESPORTS</Text>
        <Text style={[styles.headerName, typography.h2, { color: colors.white }]}>{title}</Text>
        {subtitle ? <Text style={[typography.small, { color: colors.muted, marginTop: 2 }]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Card({ children, style, glow }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; glow?: boolean }) {
  return <View style={[styles.card, glow && styles.cardGlow, style]}>{children}</View>;
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={[typography.micro, { color: colors.red }]}>{children}</Text>
      {action}
    </View>
  );
}

type ButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: "primary" | "outline" | "ghost" | "danger";
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  full?: boolean;
};

export function Button({ label, onPress, variant = "primary", loading, disabled, icon, full }: ButtonProps) {
  const stylesFor = {
    primary: styles.btnPrimary,
    outline: styles.btnOutline,
    ghost: styles.btnGhost,
    danger: styles.btnDanger,
  }[variant];
  const textColor = variant === "outline" || variant === "ghost" ? colors.white : variant === "danger" ? colors.red : colors.white;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [styles.btn, stylesFor, full && styles.btnFull, (disabled || loading) && styles.btnDisabled, pressed && styles.btnPressed]}
    >
      {loading ? <ActivityIndicator size="small" color={textColor} /> : null}
      {!loading && icon ? <Ionicons name={icon} size={15} color={textColor} style={{ marginRight: 6 }} /> : null}
      <Text style={[typography.micro, { color: textColor, textTransform: "uppercase" }]}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ label, tone }: { label: string; tone?: string }) {
  const color = tone ?? colors.muted;
  return (
    <View style={[styles.badge, { borderColor: `${color}66`, backgroundColor: `${color}1a` }]}>
      <Text style={[typography.micro, { color, fontSize: 9 }]}>{label.toUpperCase()}</Text>
    </View>
  );
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <Badge label={label ?? status.replace(/_/g, " ")} tone={statusColor(status)} />;
}

export function Field({ label, error, hint, required, children }: { label: string; error?: string | null; hint?: string; required?: boolean; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={[typography.micro, { color: colors.muted }]}>
        {label.toUpperCase()}
        {required ? <Text style={{ color: colors.neon }}> *</Text> : null}
      </Text>
      <View style={{ marginTop: 6 }}>{children}</View>
      {hint && !error ? <Text style={[typography.small, { color: colors.muted, marginTop: 4 }]}>{hint}</Text> : null}
      {error ? <Text style={[typography.small, { color: colors.red, marginTop: 4 }]}>{error}</Text> : null}
    </View>
  );
}

export function Input({
  value, onChangeText, placeholder, secure, autoCapitalize = "none", keyboardType = "default", multiline, invalid,
}: {
  value: string; onChangeText: (v: string) => void; placeholder?: string; secure?: boolean;
  autoCapitalize?: "none" | "sentences" | "words" | "characters"; keyboardType?: "default" | "email-address" | "numeric";
  multiline?: boolean; invalid?: boolean;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={`${colors.muted}99`}
      secureTextEntry={secure}
      autoCapitalize={autoCapitalize}
      keyboardType={keyboardType}
      multiline={multiline}
      style={[styles.input, multiline && styles.inputMultiline, invalid && { borderColor: colors.red }]}
    />
  );
}

export function StatTile({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[typography.micro, { color: colors.muted, fontSize: 9 }]}>{label.toUpperCase()}</Text>
      <Text style={[typography.h3, { color: tone ?? colors.white, marginTop: 4 }]}>{value}</Text>
    </View>
  );
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = name
    .split(/[\s_.-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size * 0.24 }]}>
      <Text style={[typography.h3, { color: colors.red, fontSize: size * 0.36 }]}>{initials || "RJ"}</Text>
    </View>
  );
}

export function Skeleton({ height = 64, style }: { height?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.skeleton, { height }, style]} />;
}

export function LoadingBlock({ rows = 4 }: { rows?: number }) {
  return (
    <View style={{ gap: spacing.sm }}>
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} />)}
    </View>
  );
}

export function EmptyState({ title, message, icon = "game-controller-outline" }: { title: string; message?: string; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={30} color={`${colors.red}aa`} />
      <Text style={[typography.h3, { color: colors.white, marginTop: spacing.md }]}>{title}</Text>
      {message ? <Text style={[typography.small, { color: colors.muted, marginTop: 6, textAlign: "center" }]}>{message}</Text> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={[styles.empty, { borderColor: `${colors.red}55` }]}>
      <Ionicons name="alert-circle-outline" size={28} color={colors.red} />
      <Text style={[typography.small, { color: colors.red, marginTop: spacing.sm, textAlign: "center" }]}>{message}</Text>
      {onRetry ? <Button label="Try again" variant="outline" onPress={onRetry} /> : null}
    </View>
  );
}

export function Row({ title, subtitle, right, onPress }: { title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void }) {
  const inner = (
    <>
      <View style={{ flex: 1, paddingRight: spacing.sm }}>
        <Text style={[typography.h3, { color: colors.white, fontSize: 14 }]} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={[typography.small, { color: colors.muted, marginTop: 2 }]} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {right}
    </>
  );
  return onPress ? <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.panel2 }]}>{inner}</Pressable> : <View style={styles.row}>{inner}</View>;
}

export function Divider() {
  return <View style={styles.divider} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.void },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl * 2, gap: spacing.md },
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, gap: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.black },
  headerTitle: { color: colors.red, fontSize: 9 },
  headerName: { marginTop: 2 },
  card: { backgroundColor: colors.charcoal, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
  cardGlow: { borderColor: `${colors.red}55`, shadowColor: colors.red, shadowOpacity: 0.25, shadowRadius: 18, elevation: 6 },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.sm },
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.md },
  btnFull: { width: "100%" },
  btnPrimary: { backgroundColor: colors.red },
  btnOutline: { borderWidth: 1, borderColor: colors.line2, backgroundColor: "transparent" },
  btnGhost: { backgroundColor: colors.panel2 },
  btnDanger: { borderWidth: 1, borderColor: `${colors.red}66`, backgroundColor: `${colors.red}1a` },
  btnDisabled: { opacity: 0.45 },
  btnPressed: { transform: [{ scale: 0.985 }] },
  badge: { alignSelf: "flex-start", borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3 },
  field: { gap: 2 },
  input: { borderWidth: 1, borderColor: colors.line2, borderRadius: radius.md, backgroundColor: colors.black, color: colors.white, paddingHorizontal: spacing.md, paddingVertical: spacing.md, fontSize: 14 },
  inputMultiline: { minHeight: 90, textAlignVertical: "top" },
  stat: { flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.black, padding: spacing.md },
  avatar: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: `${colors.red}55`, backgroundColor: colors.panel2 },
  skeleton: { borderRadius: radius.md, backgroundColor: colors.panel, overflow: "hidden" },
  empty: { alignItems: "center", justifyContent: "center", padding: spacing.xl, borderWidth: 1, borderColor: colors.line, borderStyle: "dashed", borderRadius: radius.lg, backgroundColor: `${colors.black}99`, gap: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: spacing.sm },
});
