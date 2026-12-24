/**
 * GET   /api/support/:id                 full thread (owner or staff)
 * POST  /api/support/:id/messages        reply (owner or support.respond) + attachments
 * POST  /api/support/:id/status          staff: open | pending_player | pending_staff | resolved | closed
 * POST  /api/support/:id/assign          staff: assign to a staff member (or self)
 * POST  /api/support/:id/rate            owner: satisfaction 1-5 on a resolved ticket
 */
import { z } from "zod";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { profiles, supportTickets, ticketAttachments, ticketMessages, users } from "@/db/schema";
import { badRequest, conflict, enforceRateLimit, forbidden, notFound, ok, readBody } from "@/lib/http";
import { safe } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { can, getSessionUser, PERMISSIONS } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { config } from "@/lib/config";
import { checksum } from "@/lib/crypto";

export const dynamic = "force-dynamic";
type Params = { rest: string[] };

async function loadTicket(id: string) {
  const [row] = await db.select().from(supportTickets).where(sql`${supportTickets.id}::text = ${id} OR ${supportTickets.ticketCode} = ${id}`).limit(1);
  if (!row) throw notFound("Ticket not found");
  return row;
}

export const GET = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const ticket = await loadTicket(rest[0]);
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to view this ticket");
  const isStaff = can(actor, PERMISSIONS.SUPPORT_MANAGE) || can(actor, PERMISSIONS.SUPPORT_RESPOND);
  if (!isStaff && ticket.userId !== actor.id) throw forbidden("This ticket belongs to another player");

  const messages = await db
    .select({
      id: ticketMessages.id,
      body: ticketMessages.body,
      isStaff: ticketMessages.isStaff,
      internal: ticketMessages.internal,
      createdAt: ticketMessages.createdAt,
      authorId: ticketMessages.authorId,
      authorName: profiles.username,
    })
    .from(ticketMessages)
    .leftJoin(profiles, eq(profiles.userId, ticketMessages.authorId))
    .where(eq(ticketMessages.ticketId, ticket.id))
    .orderBy(asc(ticketMessages.createdAt));

  const attachments = await db
    .select({ id: ticketAttachments.id, fileName: ticketAttachments.fileName, mimeType: ticketAttachments.mimeType, sizeBytes: ticketAttachments.sizeBytes, messageId: ticketAttachments.messageId, createdAt: ticketAttachments.createdAt })
    .from(ticketAttachments)
    .where(eq(ticketAttachments.ticketId, ticket.id))
    .orderBy(asc(ticketAttachments.createdAt));

  const [owner] = await db.select({ username: profiles.username, email: users.email, playerId: profiles.playerId }).from(profiles).innerJoin(users, eq(users.id, profiles.userId)).where(eq(profiles.userId, ticket.userId)).limit(1);
  const assignee = ticket.assignedTo
    ? (await db.select({ username: profiles.username }).from(profiles).where(eq(profiles.userId, ticket.assignedTo)).limit(1))[0]
    : null;

  return ok({
    ticket,
    owner,
    assignee: assignee?.username ?? null,
    messages: messages.filter((m) => isStaff || !m.internal),
    attachments,
    canReply: isStaff || ticket.userId === actor.id,
    isStaff,
  });
});

export const POST = safe<Params>(async (req, ctx) => {
  const { rest } = await ctx.params;
  const ticket = await loadTicket(rest[0]);
  const action = rest[1];
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to continue");
  const isStaff = can(actor, PERMISSIONS.SUPPORT_MANAGE) || can(actor, PERMISSIONS.SUPPORT_RESPOND);
  const isOwner = ticket.userId === actor.id;
  if (!isStaff && !isOwner) throw forbidden("You cannot act on this ticket");

  switch (action) {
    case "messages": {
      await enforceRateLimit("support:message", 30, 600);
      const input = await readBody(req, z.object({
        body: z.string().trim().min(2).max(8000),
        internal: z.boolean().optional(),
        attachments: z.array(z.object({ fileName: z.string().max(200), mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]), dataBase64: z.string().min(64) })).max(4).optional(),
      }));
      if (input.internal && !isStaff) throw forbidden("Only staff can add internal notes");
      if (ticket.status === "closed") throw conflict("This ticket is closed. Open a new one instead.");

      const [message] = await db
        .insert(ticketMessages)
        .values({ ticketId: ticket.id, authorId: actor.id, isStaff, body: input.body, internal: Boolean(input.internal) })
        .returning();

      for (const file of input.attachments ?? []) {
        const sizeBytes = Math.round((file.dataBase64.length * 3) / 4);
        if (sizeBytes > config.security.maxEvidenceBytes) throw conflict(`${file.fileName} exceeds the size limit`);
        await db.insert(ticketAttachments).values({
          ticketId: ticket.id, messageId: message.id, uploadedBy: actor.id,
          fileName: file.fileName.slice(0, 200), mimeType: file.mimeType, sizeBytes,
          checksum: checksum(file.dataBase64), dataBase64: file.dataBase64,
        });
      }

      const nextStatus = isStaff ? (input.internal ? ticket.status : "pending_player") : "pending_staff";
      await db.update(supportTickets).set({ status: nextStatus, lastMessageAt: new Date(), assignedTo: isStaff ? (ticket.assignedTo ?? actor.id) : ticket.assignedTo, updatedAt: new Date() }).where(eq(supportTickets.id, ticket.id));

      const recipientId = isStaff ? ticket.userId : ticket.assignedTo;
      if (recipientId && !input.internal) {
        await notify({
          userId: recipientId,
          type: "ticket_update",
          title: `New reply on ${ticket.ticketCode}`,
          body: input.body.slice(0, 180),
          link: isStaff ? "/dashboard/support" : `/admin/support?ticket=${ticket.id}`,
        });
      }
      await audit({ actorId: actor.id, actorEmail: actor.email, action: "support.message_added", entity: "support_ticket", entityId: ticket.id, meta: { internal: Boolean(input.internal), asStaff: isStaff } });
      return ok({ message: { id: message.id, createdAt: message.createdAt }, status: nextStatus }, { status: 201 });
    }

    case "status": {
      if (!isStaff) throw forbidden("Only support staff can change ticket status");
      const input = await readBody(req, z.object({ status: z.enum(["open", "pending_player", "pending_staff", "resolved", "closed"]), note: z.string().max(2000).optional() }));
      await db.update(supportTickets).set({
        status: input.status,
        closedAt: input.status === "closed" ? new Date() : null,
        lastMessageAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(supportTickets.id, ticket.id));

      if (input.note) {
        await db.insert(ticketMessages).values({ ticketId: ticket.id, authorId: actor.id, isStaff: true, body: input.note });
      }
      await notify({
        userId: ticket.userId,
        type: "ticket_update",
        title: `Ticket ${ticket.ticketCode} → ${input.status.replace("_", " ")}`,
        body: input.note ?? `Your support ticket is now ${input.status.replace("_", " ")}.`,
        link: "/dashboard/support",
      });
      await audit({ actorId: actor.id, actorEmail: actor.email, action: `support.ticket_${input.status}`, entity: "support_ticket", entityId: ticket.id, meta: { from: ticket.status } });
      return ok({ status: input.status });
    }

    case "assign": {
      if (!can(actor, PERMISSIONS.SUPPORT_MANAGE)) throw forbidden("support.manage permission required");
      const input = await readBody(req, z.object({ assignedTo: z.string().uuid().nullable(), self: z.boolean().optional() }));
      const target = input.self ? actor.id : input.assignedTo;
      await db.update(supportTickets).set({ assignedTo: target, status: target ? "pending_staff" : "open", updatedAt: new Date() }).where(eq(supportTickets.id, ticket.id));
      if (target) {
        await notify({ userId: target, type: "ticket_update", title: `Ticket ${ticket.ticketCode} assigned to you`, body: ticket.subject, link: `/admin/support?ticket=${ticket.id}`, push: false });
      }
      await audit({ actorId: actor.id, actorEmail: actor.email, action: "support.ticket_assigned", entity: "support_ticket", entityId: ticket.id, meta: { assignedTo: target } });
      return ok({ assignedTo: target });
    }

    case "rate": {
      if (!isOwner) throw forbidden("Only the ticket owner can rate the resolution");
      const input = await readBody(req, z.object({ satisfaction: z.coerce.number().int().min(1).max(5) }));
      if (!["resolved", "closed"].includes(ticket.status)) throw conflict("You can rate a ticket once it is resolved");
      await db.update(supportTickets).set({ satisfaction: input.satisfaction, status: "closed", closedAt: new Date(), updatedAt: new Date() }).where(eq(supportTickets.id, ticket.id));
      await audit({ actorId: actor.id, actorEmail: actor.email, action: "support.ticket_rated", entity: "support_ticket", entityId: ticket.id, meta: { satisfaction: input.satisfaction } });
      return ok({ satisfaction: input.satisfaction, status: "closed" });
    }

    default:
      throw badRequest(`Unknown support action: ${action ?? "(none)"}`);
  }
});
