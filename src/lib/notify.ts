/**
 * Notification + communication system.
 * Creates in-app notifications, persists them for every channel and dispatches
 * Android push through the Expo Push Service (works with FCM under the hood).
 * If no device tokens are registered the push step is skipped (never faked).
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { notificationDevices, notifications } from "@/db/schema";
import { config } from "./config";

export type NotificationType =
  | "tournament_announcement"
  | "registration_confirmed"
  | "registration_rejected"
  | "registration_waitlisted"
  | "match_reminder"
  | "room_released"
  | "result_submitted"
  | "result_verified"
  | "result_published"
  | "result_rejected"
  | "team_invitation"
  | "team_update"
  | "dispute_update"
  | "achievement_unlocked"
  | "account"
  | "admin_announcement"
  | "winner_announcement"
  | "tournament_completed"
  | "ticket_update"
  | "security_alert"
  | "finance_update";

export type NotifyInput = {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  data?: Record<string, unknown>;
  push?: boolean;
};

export async function notify(input: NotifyInput) {
  const [row] = await db
    .insert(notifications)
    .values({
      userId: input.userId,
      type: input.type,
      title: input.title.slice(0, 160),
      body: input.body,
      link: input.link ?? null,
      data: input.data ?? {},
      channel: input.push === false ? "in_app" : "push",
      pushStatus: input.push === false ? "skipped" : "queued",
    })
    .returning({ id: notifications.id });

  if (input.push !== false) {
    void dispatchPush(input.userId, input.title, input.body, input.data ?? {}, row.id);
  }
  return row;
}

export async function notifyMany(inputs: NotifyInput[]) {
  for (const input of inputs) {
    // Sequential inserts keep notification ordering deterministic.
    await notify(input);
  }
}

async function dispatchPush(
  userId: string,
  title: string,
  body: string,
  data: Record<string, unknown>,
  notificationId: string,
) {
  try {
    const devices = await db
      .select({ token: notificationDevices.pushToken, id: notificationDevices.id })
      .from(notificationDevices)
      .where(and(eq(notificationDevices.userId, userId), eq(notificationDevices.isActive, true)))
      .limit(10);

    if (devices.length === 0) {
      await db
        .update(notifications)
        .set({ pushStatus: "skipped" })
        .where(eq(notifications.id, notificationId));
      return;
    }

    if (!config.push.expoEnabled) {
      await db.update(notifications).set({ pushStatus: "skipped" }).where(eq(notifications.id, notificationId));
      return;
    }

    const payload = {
      to: devices.map((d) => d.token),
      sound: "default",
      title,
      body,
      data: { ...data, notificationId },
      channelId: "rjnx-default",
      priority: "high",
    };

    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip, deflate",
        "Content-Type": "application/json",
        ...(config.push.expoAccessToken ? { Authorization: `Bearer ${config.push.expoAccessToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });

    await db
      .update(notifications)
      .set({ pushStatus: res.ok ? "sent" : "failed" })
      .where(eq(notifications.id, notificationId));
  } catch (error) {
    console.error("[rjnx:push] dispatch failed", error);
    await db
      .update(notifications)
      .set({ pushStatus: "failed" })
      .where(eq(notifications.id, notificationId));
  }
}

export async function registerDevice(userId: string, platform: string, pushToken: string, deviceName?: string) {
  const [row] = await db
    .insert(notificationDevices)
    .values({ userId, platform, pushToken, deviceName: deviceName ?? null, isActive: true, lastSeenAt: new Date() })
    .onConflictDoUpdate({
      target: notificationDevices.pushToken,
      set: { userId, platform, isActive: true, lastSeenAt: new Date(), deviceName: deviceName ?? null },
    })
    .returning({ id: notificationDevices.id });
  return row;
}

export async function unregisterDevice(pushToken: string) {
  await db.update(notificationDevices).set({ isActive: false }).where(eq(notificationDevices.pushToken, pushToken));
}

export async function broadcast(input: {
  title: string;
  body: string;
  type: NotificationType;
  link?: string;
  userIds: string[];
}) {
  if (input.userIds.length === 0) return 0;
  const rows = input.userIds.map((userId) => ({
    userId,
    type: input.type,
    title: input.title.slice(0, 160),
    body: input.body,
    link: input.link ?? null,
    data: {},
    channel: "push",
    pushStatus: "queued",
  }));
  await db.insert(notifications).values(rows);
  return rows.length;
}

export async function unreadCount(userId: string) {
  const rows = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
    .limit(100);
  return rows.length;
}

export { inArray };
