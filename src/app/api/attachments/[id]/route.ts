/**
 * GET /api/attachments/:id — private support ticket attachment stream.
 * Accessible only to the ticket owner and support staff.
 */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { supportTickets, ticketAttachments } from "@/db/schema";
import { forbidden, notFound } from "@/lib/http";
import { safe } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { can, getSessionUser, PERMISSIONS } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export const GET = safe<{ id: string }>(async (req, ctx) => {
  const { id } = await ctx.params;
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to view attachments");

  const [file] = await db.select().from(ticketAttachments).where(eq(ticketAttachments.id, id)).limit(1);
  if (!file) throw notFound("Attachment not found");

  const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, file.ticketId)).limit(1);
  if (!ticket) throw notFound("Ticket not found");

  const isStaff = can(actor, PERMISSIONS.SUPPORT_MANAGE) || can(actor, PERMISSIONS.SUPPORT_RESPOND);
  if (!isStaff && ticket.userId !== actor.id) throw forbidden("You are not authorised to view this attachment");

  await audit({ actorId: actor.id, actorEmail: actor.email, action: "support.attachment_viewed", entity: "ticket_attachment", entityId: file.id });

  const buffer = Buffer.from(file.dataBase64, "base64");
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(buffer.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="${file.fileName.replace(/"/g, "")}"`,
    },
  });
});
