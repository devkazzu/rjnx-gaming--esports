/** Premium bottom navigation: Home · Tournaments · Matches · Teams · Board · Profile */
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Platform, StyleSheet, View } from "react-native";
import { colors } from "@/theme";

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.red,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: styles.tabBar,
        tabBarLabelStyle: styles.label,
        headerStyle: { backgroundColor: colors.black },
        headerTintColor: colors.white,
        headerTitleStyle: { fontWeight: "700", letterSpacing: 0.6 },
        sceneStyle: { backgroundColor: colors.void },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: ({ color, size }) => <Ionicons name="home" size={size} color={color} /> }} />
      <Tabs.Screen name="tournaments" options={{ title: "Events", tabBarIcon: ({ color, size }) => <Ionicons name="trophy" size={size} color={color} /> }} />
      <Tabs.Screen name="matches" options={{ title: "Matches", tabBarIcon: ({ color, size }) => <Ionicons name="game-controller" size={size} color={color} /> }} />
      <Tabs.Screen name="teams" options={{ title: "Teams", tabBarIcon: ({ color, size }) => <Ionicons name="people" size={size} color={color} /> }} />
      <Tabs.Screen name="leaderboard" options={{ title: "Board", tabBarIcon: ({ color, size }) => <Ionicons name="bar-chart" size={size} color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: ({ color, size }) => <Ionicons name="person" size={size} color={color} /> }} />
      <Tabs.Screen name="settings" options={{ title: "Settings", tabBarIcon: ({ color, size }) => <Ionicons name="settings" size={size} color={color} /> }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.black,
    borderTopColor: colors.line,
    borderTopWidth: 1,
    height: Platform.OS === "ios" ? 84 : 62,
    paddingTop: 6,
  },
  label: { fontSize: 9, letterSpacing: 0.8, textTransform: "uppercase", fontWeight: "700" },
});

export function BadgeDot() {
  return <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.red }} />;
}
