/**
 * Android push notifications through expo-notifications (Expo Push Service →
 * FCM). Tokens are registered against the signed-in account so the backend can
 * target them; notification taps deep link into the matching screen.
 */
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import Constants from "expo-constants";
import { api } from "./api";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function ensureAndroidChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("rjnx-default", {
    name: "RJNX match & tournament alerts",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#9b55ff",
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    bypassDnd: false,
  });
}

export async function registerForPush(): Promise<string | null> {
  if (!Device.isDevice) {
    console.warn("[rjnx:push] push notifications require a physical device");
    return null;
  }
  await ensureAndroidChannel();

  const existing = await Notifications.getExpoPushTokenAsync({
    projectId: Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId,
  }).catch(() => null);

  const token = existing?.data ?? null;
  if (!token) return null;

  if (Platform.OS === "android") {
    const androidToken = await Notifications.getDevicePushTokenAsync().catch(() => null);
    if (androidToken && typeof androidToken.data === "string") return token;
  }
  return token;
}

/** Registers the device with the backend for the signed-in user. */
export async function syncDeviceToken(): Promise<string | null> {
  try {
    const token = await registerForPush();
    if (!token) return null;
    await api.post("/notifications/devices", {
      platform: Platform.OS === "ios" ? "ios" : "android",
      pushToken: token,
      deviceName: `${Platform.OS} ${Device.modelName ?? "device"}`,
    });
    return token;
  } catch (error) {
    console.warn("[rjnx:push] device registration failed", error);
    return null;
  }
}

export async function unregisterDevice() {
  try {
    const token = await registerForPush();
    if (token) await api.del(`/notifications/devices?token=${encodeURIComponent(token)}`);
  } catch {
    /* non fatal */
  }
}

export type NotificationRoute = { screen: string; params?: Record<string, string> };

/** Maps notification payloads/links to native screens (deep link handling). */
export function routeForNotification(
  data: Record<string, unknown> | undefined,
  link?: string,
): NotificationRoute | null {
  const matchId = (data?.matchId as string | undefined) ?? link?.match(/\/matches\/([\w-]+)/)?.[1];
  if (matchId) return { screen: "match/[id]", params: { id: matchId } };

  const tournamentSlug = link?.match(/\/tournaments\/([\w-]+)/)?.[1];
  if (tournamentSlug) return { screen: "tournament/[slug]", params: { slug: tournamentSlug } };

  const teamId = link?.match(/\/teams\/([\w-]+)/)?.[1];
  if (teamId) return { screen: "team/[id]", params: { id: teamId } };

  if (link?.includes("/dashboard/teams")) return { screen: "(tabs)/teams" };
  if (link?.includes("/dashboard/notifications")) return { screen: "notifications" };
  if (link?.includes("/dashboard")) return { screen: "(tabs)/profile" };
  if (link?.includes("/leaderboard")) return { screen: "(tabs)/leaderboard" };
  if (link?.includes("/tournaments")) return { screen: "(tabs)/tournaments" };
  return null;
}

export async function requestPermissions(): Promise<boolean> {
  const settings = await Notifications.getPermissionsAsync();
  if (settings.granted) return true;
  const request = await Notifications.requestPermissionsAsync();
  return request.granted;
}

export async function getDeliveredCount(): Promise<number> {
  const delivered = await Notifications.getPresentedNotificationsAsync().catch(() => []);
  return delivered.length;
}
