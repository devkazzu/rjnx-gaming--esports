/**
 * Authentication API — shared by the website and the native Android app.
 *
 * POST /api/auth/register            create account + profile, send verification mail
 * POST /api/auth/login               email/password login (web cookie or bearer for mobile)
 * POST /api/auth/logout              revoke session, clear cookies
 * POST /api/auth/refresh             extend the sliding session
 * GET  /api/auth/me                  current principal (roles + permissions from DB)
 * POST /api/auth/forgot-password     issue reset token (always 200 — no user enumeration)
 * POST /api/auth/reset-password      consume reset token, rotate password, revoke sessions
 * POST /api/auth/verify-email        consume verification token
 * POST /api/auth/resend-verification re-send verification mail
 * POST /api/auth/change-password     authenticated password rotation
 * GET  /api/auth/csrf                double submit CSRF token for browser clients
 */
import { and, eq, ilike, sql } from "drizzle-orm";
import { db } from "@/db";
import { profiles, roles, userRoles, users } from "@/db/schema";
import { config } from "@/lib/config";
import { hashPassword, passwordIssues, randomToken, sha256Hex, verifyPassword } from "@/lib/crypto";
import { ApiError, enforceRateLimit, fail, forbidden, ok, readBody, unauthorized } from "@/lib/http";
import { safe } from "@/lib/handler";
import { audit } from "@/lib/audit";
import { getSessionUser, ROLE_KEYS } from "@/lib/rbac";
import { createSession, csrfTokenFor, revokeAllUserSessions, revokeSession, setSessionCookies, clearSessionCookies, touchSession } from "@/lib/session";
import { mailTemplates, sendEmail } from "@/lib/mailer";
import { notify } from "@/lib/notify";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

async function nextPlayerId(): Promise<string> {
  const rows = await db.execute<{ n: string }>(sql`SELECT COUNT(*)::text AS n FROM profiles`);
  const count = Number(rows.rows?.[0]?.n ?? "0");
  return `RJNX-${String(100001 + count)}`;
}

async function publicUser(userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  const roleRows = await db
    .select({ key: roles.key, name: roles.name, isStaff: roles.isStaff })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(eq(userRoles.userId, userId));
  return {
    id: user?.id,
    email: user?.email,
    status: user?.status,
    emailVerifiedAt: user?.emailVerifiedAt ?? null,
    createdAt: user?.createdAt,
    roles: roleRows.map((r) => ({ key: r.key, name: r.name, isStaff: r.isStaff })),
    profile,
  };
}

async function attachCsrf(token: string) {
  return { csrfToken: csrfTokenFor(token) };
}

export const GET = safe(async (req) => {
  const action = new URL(req.url).pathname.split("/").pop() ?? "";

  if (action === "csrf") {
    const { cookies } = await import("next/headers");
    const jar = await cookies();
    return ok({ csrfToken: jar.get(config.session.csrfCookieName)?.value ?? null });
  }

  if (action === "me") {
    const user = await getSessionUser();
    if (!user) return fail(401, "unauthorized", "Not authenticated");
    if (user.status === "suspended") {
      return fail(403, "account_suspended", "Your account is suspended. Contact the integrity team to appeal.");
    }
    return ok({
      id: user.id,
      email: user.email,
      status: user.status,
      emailVerifiedAt: user.emailVerifiedAt,
      roles: user.roles,
      permissions: user.permissions,
      isStaff: user.isStaff,
      profile: user.profile,
    });
  }

  return fail(404, "not_found", `Unknown auth action: ${action}`);
});

export const POST = safe(async (req) => {
  const url = new URL(req.url);
  const action = url.pathname.split("/").pop() ?? "";

  switch (action) {
    case "register": {
      await enforceRateLimit("auth:register", 8, 3600);
      const input = await readBody(req, registerSchema);

      const existingEmail = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email.toLowerCase())).limit(1);
      if (existingEmail.length) throw new ApiError(409, "email_taken", "An account with this email already exists");

      const existingUsername = await db
        .select({ userId: profiles.userId })
        .from(profiles)
        .where(ilike(profiles.username, input.username))
        .limit(1);
      if (existingUsername.length) throw new ApiError(409, "username_taken", "That username is already taken");

      const passwordHash = await hashPassword(input.password);
      const verificationToken = randomToken(24);

      const [user] = await db
        .insert(users)
        .values({
          email: input.email.toLowerCase(),
          passwordHash,
          status: "active",
          verificationTokenHash: sha256Hex(verificationToken),
          verificationTokenExpiresAt: new Date(Date.now() + 86400_000),
        })
        .returning({ id: users.id });

      const playerId = await nextPlayerId();
      let favoriteGameId: string | null = null;
      if (input.favoriteGameSlug) {
        const { games } = await import("@/db/schema");
        const [game] = await db.select({ id: games.id }).from(games).where(eq(games.slug, input.favoriteGameSlug)).limit(1);
        favoriteGameId = game?.id ?? null;
      }

      await db.insert(profiles).values({
        userId: user.id,
        playerId,
        username: input.username,
        displayName: input.displayName ?? input.username,
        inGameName: input.inGameName ?? null,
        gameUid: input.gameUid ?? null,
        favoriteGameId,
        country: input.country ?? null,
        region: input.region ?? null,
        referralCode: `RJNX${input.username.slice(0, 6).toUpperCase()}`,
      });

      const [playerRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.key, ROLE_KEYS.PLAYER)).limit(1);
      if (playerRole) await db.insert(userRoles).values({ userId: user.id, roleId: playerRole.id }).onConflictDoNothing();

      if (input.referralCode) {
        const [referrer] = await db.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.referralCode, input.referralCode.toUpperCase())).limit(1);
        if (referrer && referrer.userId !== user.id) {
          await db.update(profiles).set({ referredBy: referrer.userId }).where(eq(profiles.userId, user.id));
          await db.update(profiles).set({ rewardPoints: sql`${profiles.rewardPoints} + 25` }).where(eq(profiles.userId, referrer.userId));
          await notify({
            userId: referrer.userId,
            type: "account",
            title: "Referral reward unlocked",
            body: `${input.username} joined RJNX with your referral code. +25 reward points.`,
            link: "/dashboard/profile",
          });
        }
      }

      const link = `${config.appUrl}/verify-email?token=${verificationToken}`;
      const mail = mailTemplates.verifyEmail(input.username, link);
      await sendEmail({ to: user ? input.email.toLowerCase() : input.email.toLowerCase(), subject: mail.subject, body: mail.body, template: "verify_email", userId: user.id });

      const session = await createSession(user.id, "web");
      await setSessionCookies(session.token, session.expiresAt);

      await audit({ actorId: user.id, actorEmail: input.email, action: "auth.register", entity: "user", entityId: user.id, meta: { username: input.username, playerId } });
      await notify({
        userId: user.id,
        type: "account",
        title: "Welcome to RJNX GAMING ESPORTS",
        body: `Your player ID is ${playerId}. Verify your email to unlock ranked events. PLAY. COMPETE. CONQUER.`,
        link: "/dashboard",
        push: false,
      });

      return ok({ user: await publicUser(user.id), playerId, ...(await attachCsrf(session.token)) }, { status: 201 });
    }

    case "login": {
      await enforceRateLimit("auth:login", config.security.loginRateLimit, 900);
      const input = await readBody(req, loginSchema);
      const email = input.email.toLowerCase();

      const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (!user) {
        await audit({ action: "auth.login_failed", entity: "user", severity: "warning", meta: { email, reason: "unknown_email" } });
        throw unauthorized("Invalid email or password");
      }
      if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
        throw new ApiError(423, "account_locked", "Too many failed attempts. Account temporarily locked, try again later.");
      }
      if (user.status === "suspended") {
        await audit({ actorId: user.id, actorEmail: email, action: "auth.login_blocked", severity: "warning", meta: { reason: "suspended" } });
        throw forbidden(`Account suspended. ${user.suspensionReason ?? "Contact the integrity team to appeal."}`);
      }

      const valid = await verifyPassword(input.password, user.passwordHash);
      if (!valid) {
        const attempts = user.failedLoginAttempts + 1;
        const lock = attempts >= 8 ? new Date(Date.now() + config.security.lockoutMinutes * 60_000) : null;
        await db.update(users).set({ failedLoginAttempts: attempts, lockedUntil: lock }).where(eq(users.id, user.id));
        await audit({ actorId: user.id, actorEmail: email, action: "auth.login_failed", severity: "warning", meta: { attempt: attempts } });
        throw unauthorized("Invalid email or password");
      }

      await db
        .update(users)
        .set({ failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() })
        .where(eq(users.id, user.id));

      const session = await createSession(user.id, input.platform ?? "web");
      if ((input.platform ?? "web") === "web") await setSessionCookies(session.token, session.expiresAt);

      await audit({ actorId: user.id, actorEmail: user.email, action: "auth.login", entity: "user", entityId: user.id, meta: { platform: input.platform } });

      const payload = await publicUser(user.id);
      return ok({
        ...payload,
        // Mobile clients store this token in SecureStore and send it as a bearer token.
        accessToken: input.platform === "web" ? undefined : session.token,
        expiresAt: session.expiresAt,
        ...(input.platform === "web" ? await attachCsrf(session.token) : {}),
      });
    }

    case "logout": {
      const user = await getSessionUser();
      if (user) {
        await revokeSession(user.sessionId);
        await audit({ actorId: user.id, actorEmail: user.email, action: "auth.logout", entity: "user", entityId: user.id });
      }
      await clearSessionCookies();
      return ok({ loggedOut: true });
    }

    case "refresh": {
      const user = await getSessionUser();
      if (!user) throw unauthorized("Session expired, please sign in again");
      await touchSession(user.sessionId);
      return ok({ refreshed: true, expiresInDays: config.session.ttlDays });
    }

    case "forgot-password": {
      await enforceRateLimit("auth:forgot", 5, 900);
      const input = await readBody(req, forgotPasswordSchema);
      const email = input.email.toLowerCase();
      const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

      if (user) {
        const token = randomToken(24);
        await db
          .update(users)
          .set({ resetTokenHash: sha256Hex(token), resetTokenExpiresAt: new Date(Date.now() + 3600_000) })
          .where(eq(users.id, user.id));
        const link = `${config.appUrl}/reset-password?token=${token}`;
        const mail = mailTemplates.resetPassword(user.email.split("@")[0], link);
        await sendEmail({ to: email, subject: mail.subject, body: mail.body, template: "reset_password", userId: user.id });
        await audit({ actorId: user.id, actorEmail: email, action: "auth.password_reset_requested", entity: "user", entityId: user.id });
      } else {
        await audit({ action: "auth.password_reset_requested", severity: "info", meta: { email, found: false } });
      }
      // Identical response whether or not the account exists (no enumeration).
      return ok({ sent: true, message: "If that email is registered, a reset link is on its way." });
    }

    case "reset-password": {
      await enforceRateLimit("auth:reset", 6, 900);
      const input = await readBody(req, resetPasswordSchema);
      const hash = sha256Hex(input.token);
      const [user] = await db
        .select()
        .from(users)
        .where(and(eq(users.resetTokenHash, hash), sql`${users.resetTokenExpiresAt} > now()`))
        .limit(1);
      if (!user) throw new ApiError(400, "invalid_token", "Reset link is invalid or has expired");

      const passwordHash = await hashPassword(input.password);
      await db
        .update(users)
        .set({ passwordHash, resetTokenHash: null, resetTokenExpiresAt: null, failedLoginAttempts: 0, lockedUntil: null, updatedAt: new Date() })
        .where(eq(users.id, user.id));
      await revokeAllUserSessions(user.id);
      await audit({ actorId: user.id, actorEmail: user.email, action: "auth.password_reset", entity: "user", entityId: user.id, severity: "warning" });
      await notify({ userId: user.id, type: "account", title: "Password changed", body: "Your password was reset and all sessions were signed out.", link: "/dashboard/profile", push: false });
      return ok({ reset: true });
    }

    case "verify-email": {
      const input = await readBody(req, verifyEmailSchema);
      const hash = sha256Hex(input.token);
      const [user] = await db
        .select()
        .from(users)
        .where(and(eq(users.verificationTokenHash, hash), sql`${users.verificationTokenExpiresAt} > now()`))
        .limit(1);
      if (!user) throw new ApiError(400, "invalid_token", "Verification link is invalid or has expired");
      await db
        .update(users)
        .set({ emailVerifiedAt: new Date(), verificationTokenHash: null, verificationTokenExpiresAt: null })
        .where(eq(users.id, user.id));
      await audit({ actorId: user.id, actorEmail: user.email, action: "auth.email_verified", entity: "user", entityId: user.id });
      await notify({ userId: user.id, type: "account", title: "Email verified", body: "Your account is fully unlocked. Time to conquer.", link: "/tournaments", push: false });
      return ok({ verified: true });
    }

    case "resend-verification": {
      await enforceRateLimit("auth:resend", 4, 900);
      const input = await readBody(req, resendVerificationSchema);
      const [user] = await db.select().from(users).where(eq(users.email, input.email.toLowerCase())).limit(1);
      if (user && !user.emailVerifiedAt) {
        const token = randomToken(24);
        await db.update(users).set({ verificationTokenHash: sha256Hex(token), verificationTokenExpiresAt: new Date(Date.now() + 86400_000) }).where(eq(users.id, user.id));
        const link = `${config.appUrl}/verify-email?token=${token}`;
        const mail = mailTemplates.verifyEmail(user.email.split("@")[0], link);
        await sendEmail({ to: user.email, subject: mail.subject, body: mail.body, template: "verify_email", userId: user.id });
      }
      return ok({ sent: true });
    }

    case "change-password": {
      const actor = await getSessionUser();
      if (!actor) throw unauthorized();
      const input = await readBody(req, changePasswordSchema);
      const [user] = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
      if (!user) throw unauthorized();
      const valid = await verifyPassword(input.currentPassword, user.passwordHash);
      if (!valid) throw new ApiError(400, "invalid_password", "Current password is incorrect");
      const issues = passwordIssues(input.newPassword);
      if (issues.length) throw new ApiError(400, "weak_password", `New password needs ${issues.join(", ")}`);
      await db.update(users).set({ passwordHash: await hashPassword(input.newPassword), updatedAt: new Date() }).where(eq(users.id, user.id));
      await audit({ actorId: user.id, actorEmail: user.email, action: "auth.password_changed", entity: "user", entityId: user.id, severity: "warning" });
      return ok({ changed: true });
    }

    default:
      return fail(404, "not_found", `Unknown auth action: ${action}`);
  }
});
