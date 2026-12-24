/**
 * GET /api/evidence/:id — streams a private evidence image.
 * Access requires staff review rights or participation in the match.
 * Evidence is never served from a public URL.
 */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { resultEvidence } from "@/db/schema";
import { forbidden, notFound } from "@/lib/http";
import { safe } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { can, getSessionUser, isMatchParticipant, PERMISSIONS } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export const GET = safe<{ id: string }>(async (req, ctx) => {
  const { id } = await ctx.params;
  const actor = await getSessionUser();
  if (!actor) throw forbidden("Sign in to view evidence");

  const [row] = await db.select().from(resultEvidence).where(eq(resultEvidence.id, id)).limit(1);
  if (!row) throw notFound("Evidence not found");

  const staff = can(actor, PERMISSIONS.RESULT_REVIEW);
  const participant = await isMatchParticipant(row.matchId, actor);
  const uploader = row.uploadedBy === actor.id;
  if (!staff && !participant && !uploader) throw forbidden("You are not authorised to view this evidence");

  await audit({ actorId: actor.id, actorEmail: actor.email, action: "evidence.viewed", entity: "result_evidence", entityId: row.id, meta: { matchId: row.matchId } });

  const buffer = Buffer.from(row.dataBase64, "base64");
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": row.mimeType,
      "Content-Length": String(buffer.byteLength),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="${row.fileName.replace(/"/g, "")}"`,
    },
  });
});
