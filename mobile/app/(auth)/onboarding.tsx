/** Onboarding carousel shown before the first sign in. */
import { useRef, useState } from "react";
import { Dimensions, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Button, Card } from "@/ui";
import { colors, spacing, typography } from "@/theme";

const SLIDES = [
  { icon: "trophy" as const, title: "PLAY.", body: "Free-entry solo, duo and squad tournaments across BGMI, Free Fire MAX, Valorant, COD Mobile, CS2 and EA FC." },
  { icon: "shield-checkmark" as const, title: "COMPETE.", body: "Private room credentials, referee supervision and four-stage result verification keep every lobby honest." },
  { icon: "flame" as const, title: "CONQUER.", body: "Ratings, global ranks and achievements recompute from published results only. Real progress, no fake numbers." },
];

export const ONBOARDING_KEY = "rjnx.onboarding.seen";

export default function OnboardingScreen() {
  const router = useRouter();
  const scroll = useRef<ScrollView | null>(null);
  const [index, setIndex] = useState(0);
  const width = Dimensions.get("window").width;

  const finish = async () => {
    await AsyncStorage.setItem(ONBOARDING_KEY, "1").catch(() => undefined);
    router.replace("/(auth)/login");
  };

  return (
    <View style={styles.wrap}>
      <ScrollView
        ref={scroll}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
      >
        {SLIDES.map((slide) => (
          <View key={slide.title} style={[styles.slide, { width }]}>
            <View style={styles.iconWrap}>
              <Ionicons name={slide.icon} size={44} color={colors.neon} />
            </View>
            <Text style={[typography.h1, { color: colors.white, letterSpacing: 2 }]}>{slide.title}</Text>
            <Text style={[typography.body, { color: colors.muted, textAlign: "center", marginTop: spacing.md, paddingHorizontal: spacing.lg }]}>{slide.body}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={styles.dots}>
        {SLIDES.map((slide, i) => (
          <View key={slide.title} style={[styles.dot, i === index && { backgroundColor: colors.red, width: 22 }]} />
        ))}
      </View>

      <Card style={styles.footer}>
        <Text style={[typography.micro, { color: colors.red, textAlign: "center" }]}>BE SAVAGE. NOT AVERAGE.</Text>
        <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
          <Button label="Skip" variant="ghost" full onPress={finish} />
          <Button
            label={index === SLIDES.length - 1 ? "Get started" : "Next"}
            full
            icon={index === SLIDES.length - 1 ? "flash" : "arrow-forward"}
            onPress={() => (index === SLIDES.length - 1 ? finish() : scroll.current?.scrollTo({ x: width * (index + 1), animated: true }))}
          />
        </View>
        <Pressable onPress={finish} style={{ marginTop: spacing.md }}>
          <Text style={[typography.small, { color: colors.muted, textAlign: "center" }]}>Already have an account? Sign in</Text>
        </Pressable>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.void },
  slide: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl, paddingBottom: 120 },
  iconWrap: { width: 96, height: 96, borderRadius: 28, alignItems: "center", justifyContent: "center", backgroundColor: colors.card, borderWidth: 1, borderColor: `${colors.red}55`, marginBottom: spacing.xl },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginBottom: spacing.lg },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.line2 },
  footer: { marginHorizontal: spacing.lg, marginBottom: spacing.xl },
});
