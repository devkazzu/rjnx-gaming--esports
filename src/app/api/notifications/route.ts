/**
 * GET  /api/notifications          my notification feed (+ unread count)
 * POST /api/notifications          mark read / unread / read_all / delete
 */
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { badRequest, forbidden, notFound, ok, readBody } from "@/lib/http";
import { safePlain } from "@/lib/handler";
import { getSessionUser } from "@/lib/rbac";
import { notificationActionSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = safePlain(async (req) => {
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to view notifications");
  const url = new URL(req.url);
  const limit = Math.min(Number(url.searchParams.get("limit") ?? "30"), 100);
  const unreadOnly = url.searchParams.get("unread") === "true";

  const rows = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, actor.id), unreadOnly ? isNull(notifications.readAt) : undefined))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);

  const [unread] = await db
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, actor.id), isNull(notifications.readAt)));

  return ok({ items: rows, unread: Number(unread?.n ?? 0) });
});

export const POST = safePlain(async (req) => {
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to manage notifications");
  const input = await readBody(req, notificationActionSchema);

  if (input.action === "read_all") {
    const result = await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, actor.id), isNull(notifications.readAt)))
      .returning({ id: notifications.id });
    return ok({ updated: result.length });
  }

  if (!input.notificationId) throw badRequest("notificationId is required");
  const [row] = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.id, input.notificationId), eq(notifications.userId, actor.id)))
    .limit(1);
  if (!row) throw notFound("Notification not found");

  if (input.action === "read") await db.update(notifications).set({ readAt: new Date() }).where(eq(notifications.id, row.id));
  if (input.action === "unread") await db.update(notifications).set({ readAt: null }).where(eq(notifications.id, row.id));
  if (input.action === "delete") await db.delete(notifications).where(eq(notifications.id, row.id));
  return ok({ action: input.action, id: row.id });
});

