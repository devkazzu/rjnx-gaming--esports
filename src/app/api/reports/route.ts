/**
 * GET  /api/reports  — moderation queue (report.manage)
 * POST /api/reports  — file a report against a player, team or match
 */
import { z } from "zod";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { profiles, reports } from "@/db/schema";
import { enforceRateLimit, forbidden, ok, readBody, readQuery } from "@/lib/http";
import { safePlain } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { can, getSessionUser, PERMISSIONS } from "@/lib/rbac";
import { listQuerySchema, reportSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = safePlain(async (req) => {
  const actor = await getSessionUser();
  if (!actor || !can(actor, PERMISSIONS.REPORT_MANAGE)) throw forbidden("report.manage permission required");
  const query = readQuery(new URL(req.url), listQuerySchema);
  const conditions = query.status ? [eq(reports.status, query.status)] : [];

  const rows = await db
    .select({
      id: reports.id,
      category: reports.category,
      reason: reports.reason,
      details: reports.details,
      status: reports.status,
      targetType: reports.targetType,
      createdAt: reports.createdAt,
      handledAt: reports.handledAt,
      resolution: reports.resolution,
      targetName: profiles.username,
      targetUserId: reports.targetUserId,
    })
    .from(reports)
    .leftJoin(profiles, eq(profiles.userId, reports.targetUserId))
    .where(conditions.length ? conditions[0] : undefined)
    .orderBy(desc(reports.createdAt))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit);

  const [open] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(reports).where(eq(reports.status, "open"));
  return ok({ items: rows, open: Number(open?.n ?? 0), total: rows.length });
});

export const POST = safePlain(async (req) => {
  await enforceRateLimit("report:create", 6, 3600);
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to file a report");
  const input = await readBody(req, reportSchema.extend({ targetId: z.string().uuid().optional().nullable() }));

  const [row] = await db
    .insert(reports)
    .values({
      reporterId: actor.id,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      targetUserId: input.targetUserId ?? null,
      category: input.category,
      reason: input.reason,
      details: input.details ?? null,
    })
    .returning();

  await audit({ actorId: actor.id, actorEmail: actor.email, action: "report.created", entity: "report", entityId: row.id, severity: "warning", meta: { category: input.category, targetType: input.targetType } });
  return ok(row, { status: 201 });
});
