/**
 * Root navigator. Handles the auth gate, splash screen, push registration and
 * notification deep links. Android hardware back is handled by expo-router's
 * native stack (pops the route, exits from the root tabs).
 */
import { useEffect } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AuthProvider, useAuth } from "@/auth";
import { colors } from "@/theme";
import { routeForNotification, syncDeviceToken, unregisterDevice, requestPermissions } from "@/notifications";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ONBOARDING_KEY } from "./(auth)/onboarding";

void SplashScreen.preventAutoHideAsync();

function Gate() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    if (loading) return;
    const inAuthGroup = segments[0] === "(auth)";
    void (async () => {
      if (!user) {
        const seen = await AsyncStorage.getItem(ONBOARDING_KEY).catch(() => null);
        if (!seen && !inAuthGroup) {
          router.replace("/(auth)/onboarding");
        } else if (!inAuthGroup) {
          router.replace("/(auth)/login");
        }
      } else if (inAuthGroup) {
        router.replace("/(tabs)");
      }
      void SplashScreen.hideAsync();
    })();
  }, [user, loading, segments, router]);

  // Push registration follows the session lifecycle.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      const granted = await requestPermissions();
      if (!granted || cancelled) return;
      await syncDeviceToken();

      const sub = Notifications.addNotificationResponseReceivedListener((response) => {
        const data = (response.notification.request.content.data ?? {}) as Record<string, unknown>;
        const route = routeForNotification(data, data.link as string | undefined);
        if (!route) return;
        router.push(route.params ? ({ pathname: route.screen, params: route.params } as never) : ({ pathname: route.screen } as never));
      });
      return () => sub.remove();
    })();
    return () => {
      cancelled = true;
    };
  }, [user, router]);

  useEffect(() => {
    if (user === null && !loading) void unregisterDevice();
  }, [user, loading]);

  if (loading) {
    return (
      <View style={styles.boot}>
        <Ionicons name="game-controller" size={40} color={colors.red} />
        <Text style={styles.bootTitle}>RJNX GAMING ESPORTS</Text>
        <Text style={styles.bootTag}>PLAY. COMPETE. CONQUER.</Text>
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.black },
        headerTintColor: colors.white,
        headerTitleStyle: { color: colors.white, fontWeight: "700", letterSpacing: 0.6 },
        contentStyle: { backgroundColor: colors.void },
        animation: "slide_from_right",
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="tournament/[slug]" options={{ title: "Tournament" }} />
      <Stack.Screen name="match/[id]" options={{ title: "Match center" }} />
      <Stack.Screen name="team/[id]" options={{ title: "Team" }} />
      <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
      <Stack.Screen name="support" options={{ title: "Support" }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="light" backgroundColor={colors.void} />
      <Gate />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  boot: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.void, gap: 8 },
  bootTitle: { color: colors.white, fontWeight: "800", letterSpacing: 3, fontSize: 15, marginTop: 10 },
  bootTag: { color: colors.red, letterSpacing: 2, fontSize: 10, fontWeight: "700" },
});
