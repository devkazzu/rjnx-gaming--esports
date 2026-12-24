/**
 * Session lifecycle: create, rotate, revoke. Tokens are random 256-bit values
 * and only their SHA-256 digest is stored in the database.
 */
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { config } from "./config";
import { randomToken, sha256Hex } from "./crypto";

export const SESSION_TTL_MS = config.session.ttlDays * 24 * 60 * 60 * 1000;

export async function createSession(userId: string, platform: "web" | "android" | "ios" | "api" = "web") {
  const token = randomToken(32);
  const tokenHash = sha256Hex(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  let userAgent: string | null = null;
  let ip: string | null = null;
  try {
    const h = await headers();
    userAgent = h.get("user-agent");
    ip = h.get("x-forwarded-for")?.split(",")[0].trim() ?? h.get("x-real-ip");
  } catch {
    /* script context */
  }

  const [row] = await db
    .insert(sessions)
    .values({ tokenHash, userId, platform, userAgent, ip, expiresAt })
    .returning({ id: sessions.id });

  return { token, sessionId: row.id, expiresAt };
}

export async function setSessionCookies(token: string, expiresAt: Date) {
  const jar = await cookies();
  jar.set(config.session.cookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProduction,
    path: "/",
    expires: expiresAt,
  });
  // CSRF token is readable by JS on purpose (double submit cookie pattern).
  jar.set(config.session.csrfCookieName, sha256Hex(`${token}:csrf`).slice(0, 48), {
    httpOnly: false,
    sameSite: "lax",
    secure: config.isProduction,
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookies() {
  const jar = await cookies();
  jar.delete(config.session.cookieName);
  jar.delete(config.session.csrfCookieName);
}

export function csrfTokenFor(sessionToken: string) {
  return sha256Hex(`${sessionToken}:csrf`).slice(0, 48);
}

export async function revokeSession(sessionId: string) {
  await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, sessionId));
}

export async function revokeAllUserSessions(userId: string) {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
}

export async function touchSession(sessionId: string) {
  await db
    .update(sessions)
    .set({ expiresAt: new Date(Date.now() + SESSION_TTL_MS) })
    .where(and(eq(sessions.id, sessionId), gt(sessions.expiresAt, new Date())));
}

export async function purgeExpiredSessions() {
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}
