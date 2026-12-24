/**
 * POST /api/notifications/devices   register an Android/iOS push token (Expo)
 * DELETE /api/notifications/devices unregister a push token
 * GET  /api/notifications/devices   list my registered devices
 */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notificationDevices } from "@/db/schema";
import { badRequest, forbidden, ok, readBody } from "@/lib/http";
import { safe } from "@/lib/handler";
import { getSessionUser } from "@/lib/rbac";
import { registerDevice, unregisterDevice } from "@/lib/notify";
import { deviceSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
type Params = { rest: string[] };

export const GET = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  if (rest[0] !== "devices") throw badRequest("Unknown notifications action");
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to manage devices");
  const rows = await db
    .select({ id: notificationDevices.id, platform: notificationDevices.platform, deviceName: notificationDevices.deviceName, isActive: notificationDevices.isActive, lastSeenAt: notificationDevices.lastSeenAt })
    .from(notificationDevices)
    .where(eq(notificationDevices.userId, actor.id));
  return ok({ items: rows });
});

export const POST = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  if (rest[0] !== "devices") throw badRequest("Unknown notifications action");
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to register a device");
  const input = await readBody(req, deviceSchema);
  const row = await registerDevice(actor.id, input.platform, input.pushToken, input.deviceName ?? undefined);
  return ok({ deviceId: row.id, registered: true }, { status: 201 });
});

export const DELETE = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  if (rest[0] !== "devices") throw badRequest("Unknown notifications action");
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to unregister a device");
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  if (!token) throw badRequest("token query parameter is required");
  await unregisterDevice(token);
  return ok({ unregistered: true });
});
