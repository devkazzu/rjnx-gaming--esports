/**
 * Support desk API.
 * GET  /api/support          — my tickets (players) or the full queue (support.manage)
 * POST /api/support          — open a ticket with optional attachments
 */
import { z } from "zod";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { profiles, supportTickets, ticketAttachments, ticketMessages, users } from "@/db/schema";
import { conflict, enforceRateLimit, forbidden, ok, readBody, readQuery } from "@/lib/http";
import { safePlain } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { can, getSessionUser, PERMISSIONS } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { config } from "@/lib/config";
import { checksum } from "@/lib/crypto";

export const dynamic = "force-dynamic";

const listSchema = z.object({
  status: z.string().max(32).optional(),
  priority: z.string().max(24).optional(),
  q: z.string().max(120).optional(),
  page: z.coerce.number().int().min(1).max(200).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const createSchema = z.object({
  subject: z.string().trim().min(5).max(200),
  category: z.enum(["account", "tournament", "payment", "technical", "report", "other"]).default("other"),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  body: z.string().trim().min(10).max(8000),
  relatedTournamentId: z.string().uuid().optional().nullable(),
  relatedMatchId: z.string().uuid().optional().nullable(),
  attachments: z
    .array(z.object({ fileName: z.string().max(200), mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]), dataBase64: z.string().min(64) }))
    .max(4)
    .optional(),
});

export const GET = safePlain(async (req) => {
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to use the support desk");
  const query = readQuery(new URL(req.url), listSchema);
  const isStaff = can(actor, PERMISSIONS.SUPPORT_MANAGE) || can(actor, PERMISSIONS.SUPPORT_RESPOND);

  const conditions = [];
  if (!isStaff) conditions.push(eq(supportTickets.userId, actor.id));
  if (query.status) conditions.push(eq(supportTickets.status, query.status));
  if (query.priority) conditions.push(eq(supportTickets.priority, query.priority));
  if (query.q) {
    conditions.push(sql`(${supportTickets.subject} ILIKE ${`%${query.q}%`} OR ${supportTickets.ticketCode} ILIKE ${`%${query.q}%`})`);
  }
  const where = conditions.length ? and(...conditions) : undefined;

  const [totalRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(supportTickets).where(where);
  const rows = await db
    .select({
      id: supportTickets.id,
      ticketCode: supportTickets.ticketCode,
      subject: supportTickets.subject,
      category: supportTickets.category,
      priority: supportTickets.priority,
      status: supportTickets.status,
      createdAt: supportTickets.createdAt,
      lastMessageAt: supportTickets.lastMessageAt,
      userId: supportTickets.userId,
      username: profiles.username,
      email: users.email,
      assignee: sql<string | null>`(SELECT p2.username FROM profiles p2 WHERE p2.user_id = ${supportTickets.assignedTo})`,
      messageCount: sql<number>`(SELECT COUNT(*)::int FROM ticket_messages tm WHERE tm.ticket_id = ${supportTickets.id})`,
    })
    .from(supportTickets)
    .leftJoin(profiles, eq(profiles.userId, supportTickets.userId))
    .leftJoin(users, eq(users.id, supportTickets.userId))
    .where(where)
    .orderBy(desc(supportTickets.lastMessageAt))
    .limit(query.limit)
    .offset((query.page - 1) * query.limit);

  const [openRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(supportTickets).where(sql`${supportTickets.status} IN ('open','pending_staff','pending_player')`);

  return ok({ items: rows, total: Number(totalRow?.n ?? 0), open: Number(openRow?.n ?? 0), page: query.page, limit: query.limit, isStaff });
});

export const POST = safePlain(async (req) => {
  await enforceRateLimit("support:create", 10, 3600);
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to open a support ticket");
  const input = await readBody(req, createSchema);

  const [openCount] = await db
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(supportTickets)
    .where(and(eq(supportTickets.userId, actor.id), sql`${supportTickets.status} IN ('open','pending_player','pending_staff')`));
  if (Number(openCount?.n ?? 0) >= 10) throw conflict("You already have 10 open tickets. Wait for a reply before opening more.");

  const [countRow] = await db.select({ n: sql<number>`COUNT(*)::int` }).from(supportTickets);
  const ticketCode = `RJNX-S-${String(Number(countRow?.n ?? 0) + 1).padStart(4, "0")}`;

  const [ticket] = await db
    .insert(supportTickets)
    .values({
      ticketCode,
      userId: actor.id,
      subject: input.subject,
      category: input.category,
      priority: input.priority,
      status: "open",
      relatedTournamentId: input.relatedTournamentId ?? null,
      relatedMatchId: input.relatedMatchId ?? null,
    })
    .returning();

  await db.insert(ticketMessages).values({ ticketId: ticket.id, authorId: actor.id, isStaff: false, body: input.body });

  for (const file of input.attachments ?? []) {
    const allowed: readonly string[] = ["image/png", "image/jpeg", "image/webp"];
    if (!allowed.includes(file.mimeType)) throw conflict(`Unsupported attachment type ${file.mimeType}`);
    const sizeBytes = Math.round((file.dataBase64.length * 3) / 4);
    if (sizeBytes > config.security.maxEvidenceBytes) throw conflict(`${file.fileName} exceeds the ${Math.round(config.security.maxEvidenceBytes / 1024 / 1024)}MB limit`);
    await db.insert(ticketAttachments).values({
      ticketId: ticket.id,
      uploadedBy: actor.id,
      fileName: file.fileName.slice(0, 200),
      mimeType: file.mimeType,
      sizeBytes,
      checksum: checksum(file.dataBase64),
      dataBase64: file.dataBase64,
    });
  }

  await audit({ actorId: actor.id, actorEmail: actor.email, action: "support.ticket_created", entity: "support_ticket", entityId: ticket.id, meta: { ticketCode, category: input.category, priority: input.priority } });

  const staffRows = await db.execute(
    sql`SELECT DISTINCT ur.user_id FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.key IN ('support_staff','admin','super_admin','moderator')`,
  );
  for (const row of (staffRows.rows ?? []) as Array<{ user_id: string }>) {
    await notify({
      userId: row.user_id,
      type: "ticket_update",
      title: `New support ticket ${ticketCode}`,
      body: `${actor.profile?.username ?? actor.email}: ${input.subject}`,
      link: `/admin/support?ticket=${ticket.id}`,
    });
  }

  await notify({
    userId: actor.id,
    type: "ticket_update",
    title: `Ticket ${ticketCode} received`,
    body: `Our support team replies within ${input.priority === "urgent" ? "2" : "24"} hours. You can follow the thread in your dashboard.`,
    link: "/dashboard/support",
    push: false,
  });

  return ok({ ticket, ticketCode }, { status: 201 });
});
