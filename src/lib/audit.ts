/**
 * Audit logging. Records actor, action, timestamp and entity ids.
 * NEVER logs passwords, session tokens or private room credentials —
 * sensitive keys are stripped before persistence.
 */
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { clientIp } from "./http";
import { headers } from "next/headers";

const REDACTED_KEYS = new Set([
  "password",
  "passwordhash",
  "currentpassword",
  "newpassword",
  "confirmpassword",
  "token",
  "accesstoken",
  "refreshtoken",
  "sessiontoken",
  "authorization",
  "secret",
  "pushtoken",
  "roomid",
  "roompassword",
  "data_base64",
  "database64",
]);

export function redact(value: unknown, depth = 0): Record<string, unknown> {
  if (!value || typeof value !== "object" || depth > 4) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const key = k.toLowerCase().replace(/[_-]/g, "");
    if (REDACTED_KEYS.has(key) || key.includes("password") || key.includes("token") || key.includes("secret")) {
      out[k] = "[redacted]";
    } else if (v && typeof v === "object") {
      out[k] = Array.isArray(v) ? `[array:${v.length}]` : redact(v, depth + 1);
    } else if (typeof v === "string" && v.length > 400) {
      out[k] = `${v.slice(0, 400)}…`;
    } else {
      out[k] = v;
    }
  }
  return out;
}

export type AuditInput = {
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  entity?: string;
  entityId?: string | null;
  severity?: "info" | "warning" | "critical";
  meta?: Record<string, unknown>;
};

export async function audit(input: AuditInput): Promise<void> {
  try {
    let ip: string | null = null;
    let userAgent: string | null = null;
    try {
      ip = await clientIp();
      const h = await headers();
      userAgent = h.get("user-agent");
    } catch {
      /* called outside a request scope (scripts) */
    }
    await db.insert(auditLogs).values({
      actorId: input.actorId ?? null,
      actorEmail: input.actorEmail ?? null,
      action: input.action,
      entity: input.entity ?? null,
      entityId: input.entityId ? String(input.entityId).slice(0, 64) : null,
      severity: input.severity ?? "info",
      meta: redact(input.meta ?? {}),
      ip,
      userAgent,
    });
  } catch (error) {
    console.error("[rjnx:audit] failed to persist audit log", error);
  }
}
