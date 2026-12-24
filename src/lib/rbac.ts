/**
 * Role based access control. Roles/permissions live in the database, so the
 * server never trusts client supplied role information.
 */

import { cache } from "react";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { db } from "@/db";
import {
  permissions as permissionsTable,
  profiles,
  rolePermissions,
  roles,
  sessions,
  userRoles,
  users,
} from "@/db/schema";
import { sha256Hex } from "./crypto";
import { config } from "./config";

export const ROLE_KEYS = {
  SUPER_ADMIN: "super_admin",
  ADMIN: "admin",
  MODERATOR: "moderator",
  TOURNAMENT_MANAGER: "tournament_manager",
  FINANCE_MANAGER: "finance_manager",
  CONTENT_MANAGER: "content_manager",
  SUPPORT_STAFF: "support_staff",
  PLAYER: "player",
} as const;

export type RoleKey = (typeof ROLE_KEYS)[keyof typeof ROLE_KEYS];

export const PERMISSIONS = {
  // tournaments
  TOURNAMENT_VIEW_ALL: "tournament.view_all",
  TOURNAMENT_CREATE: "tournament.create",
  TOURNAMENT_UPDATE: "tournament.update",
  TOURNAMENT_PUBLISH: "tournament.publish",
  TOURNAMENT_DELETE: "tournament.delete",
  REGISTRATION_MANAGE: "registration.manage",
  // matches & results
  MATCH_CREATE: "match.create",
  MATCH_UPDATE: "match.update",
  MATCH_ROOM_RELEASE: "match.room_release",
  RESULT_SUBMIT: "result.submit",
  RESULT_REVIEW: "result.review",
  RESULT_PUBLISH: "result.publish",
  DISPUTE_MANAGE: "dispute.manage",
  REPORT_MANAGE: "report.manage",
  // people
  PLAYER_VIEW_ALL: "player.view_all",
  PLAYER_UPDATE_ANY: "player.update_any",
  PLAYER_SUSPEND: "player.suspend",
  TEAM_MANAGE_ANY: "team.manage_any",
  // platform
  STAFF_MANAGE: "staff.manage",
  PERMISSION_MANAGE: "permission.manage",
  CONTENT_MANAGE: "content.manage",
  SETTINGS_MANAGE: "settings.manage",
  AUDIT_VIEW: "audit.view",
  OUTBOX_VIEW: "outbox.view",
  ANALYTICS_VIEW: "analytics.view",
  ANALYTICS_EXPORT: "analytics.export",
  SESSION_MANAGE: "session.manage",
  MAINTENANCE_MANAGE: "maintenance.manage",
  // finance (records only — live payment processing is intentionally disabled)
  FINANCE_VIEW: "finance.view",
  FINANCE_MANAGE: "finance.manage",
  // support desk
  SUPPORT_MANAGE: "support.manage",
  SUPPORT_RESPOND: "support.respond",
  // verification & competitive operations
  PLAYER_VERIFY: "player.verify",
  TEAM_VERIFY: "team.verify",
  BRACKET_MANAGE: "bracket.manage",
  WINNER_PUBLISH: "winner.publish",
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const PERMISSION_SEEDS: Array<{ key: PermissionKey; name: string; group: string }> = [
  { key: PERMISSIONS.TOURNAMENT_VIEW_ALL, name: "View all tournaments (incl. drafts)", group: "tournaments" },
  { key: PERMISSIONS.TOURNAMENT_CREATE, name: "Create tournaments", group: "tournaments" },
  { key: PERMISSIONS.TOURNAMENT_UPDATE, name: "Edit tournaments", group: "tournaments" },
  { key: PERMISSIONS.TOURNAMENT_PUBLISH, name: "Publish, cancel and archive tournaments", group: "tournaments" },
  { key: PERMISSIONS.TOURNAMENT_DELETE, name: "Delete tournaments", group: "tournaments" },
  { key: PERMISSIONS.REGISTRATION_MANAGE, name: "Approve/reject registrations", group: "tournaments" },
  { key: PERMISSIONS.MATCH_CREATE, name: "Create and schedule matches", group: "matches" },
  { key: PERMISSIONS.MATCH_UPDATE, name: "Edit matches and assign competitors", group: "matches" },
  { key: PERMISSIONS.MATCH_ROOM_RELEASE, name: "Release private room credentials", group: "matches" },
  { key: PERMISSIONS.RESULT_SUBMIT, name: "Submit match results", group: "results" },
  { key: PERMISSIONS.RESULT_REVIEW, name: "Review and verify match results", group: "results" },
  { key: PERMISSIONS.RESULT_PUBLISH, name: "Publish verified results", group: "results" },
  { key: PERMISSIONS.DISPUTE_MANAGE, name: "Handle result disputes", group: "moderation" },
  { key: PERMISSIONS.REPORT_MANAGE, name: "Handle player reports", group: "moderation" },
  { key: PERMISSIONS.PLAYER_VIEW_ALL, name: "View every player profile", group: "players" },
  { key: PERMISSIONS.PLAYER_UPDATE_ANY, name: "Edit any player profile", group: "players" },
  { key: PERMISSIONS.PLAYER_SUSPEND, name: "Suspend / unsuspend accounts", group: "players" },
  { key: PERMISSIONS.TEAM_MANAGE_ANY, name: "Moderate any team", group: "players" },
  { key: PERMISSIONS.STAFF_MANAGE, name: "Manage staff accounts and roles", group: "administration" },
  { key: PERMISSIONS.PERMISSION_MANAGE, name: "Manage granular permissions", group: "administration" },
  { key: PERMISSIONS.CONTENT_MANAGE, name: "Manage website content", group: "administration" },
  { key: PERMISSIONS.SETTINGS_MANAGE, name: "Manage application settings", group: "administration" },
  { key: PERMISSIONS.AUDIT_VIEW, name: "View audit logs", group: "administration" },
  { key: PERMISSIONS.OUTBOX_VIEW, name: "View email outbox", group: "administration" },
  { key: PERMISSIONS.ANALYTICS_VIEW, name: "View platform analytics", group: "administration" },
  { key: PERMISSIONS.ANALYTICS_EXPORT, name: "Export analytics, CSV and PDF reports", group: "administration" },
  { key: PERMISSIONS.SESSION_MANAGE, name: "Inspect and revoke staff/player sessions", group: "administration" },
  { key: PERMISSIONS.MAINTENANCE_MANAGE, name: "Toggle maintenance mode", group: "administration" },
  { key: PERMISSIONS.FINANCE_VIEW, name: "View financial records", group: "finance" },
  { key: PERMISSIONS.FINANCE_MANAGE, name: "Record transactions, refunds and prize payouts", group: "finance" },
  { key: PERMISSIONS.SUPPORT_MANAGE, name: "Manage support tickets", group: "support" },
  { key: PERMISSIONS.SUPPORT_RESPOND, name: "Reply to support tickets", group: "support" },
  { key: PERMISSIONS.PLAYER_VERIFY, name: "Verify player identities", group: "players" },
  { key: PERMISSIONS.TEAM_VERIFY, name: "Verify teams", group: "players" },
  { key: PERMISSIONS.BRACKET_MANAGE, name: "Generate and edit brackets / stages", group: "tournaments" },
  { key: PERMISSIONS.WINNER_PUBLISH, name: "Publish final standings and winners", group: "results" },
];

export const ROLE_SEEDS: Array<{
  key: RoleKey;
  name: string;
  level: number;
  isStaff: boolean;
  description: string;
  permissions: PermissionKey[];
}> = [
  {
    key: ROLE_KEYS.SUPER_ADMIN,
    name: "Super Admin",
    level: 100,
    isStaff: true,
    description: "Full system access: staff, permissions, settings, audit logs and every module.",
    permissions: Object.values(PERMISSIONS),
  },
  {
    key: ROLE_KEYS.ADMIN,
    name: "Admin",
    level: 80,
    isStaff: true,
    description: "Manages tournaments, registrations, matches, results, players and teams.",
    permissions: [
      PERMISSIONS.TOURNAMENT_VIEW_ALL,
      PERMISSIONS.TOURNAMENT_CREATE,
      PERMISSIONS.TOURNAMENT_UPDATE,
      PERMISSIONS.TOURNAMENT_PUBLISH,
      PERMISSIONS.REGISTRATION_MANAGE,
      PERMISSIONS.MATCH_CREATE,
      PERMISSIONS.MATCH_UPDATE,
      PERMISSIONS.MATCH_ROOM_RELEASE,
      PERMISSIONS.RESULT_SUBMIT,
      PERMISSIONS.RESULT_REVIEW,
      PERMISSIONS.RESULT_PUBLISH,
      PERMISSIONS.DISPUTE_MANAGE,
      PERMISSIONS.REPORT_MANAGE,
      PERMISSIONS.PLAYER_VIEW_ALL,
      PERMISSIONS.PLAYER_UPDATE_ANY,
      PERMISSIONS.PLAYER_SUSPEND,
      PERMISSIONS.TEAM_MANAGE_ANY,
      PERMISSIONS.CONTENT_MANAGE,
      PERMISSIONS.ANALYTICS_VIEW,
      PERMISSIONS.ANALYTICS_EXPORT,
      PERMISSIONS.OUTBOX_VIEW,
      PERMISSIONS.SUPPORT_MANAGE,
      PERMISSIONS.SUPPORT_RESPOND,
      PERMISSIONS.FINANCE_VIEW,
      PERMISSIONS.PLAYER_VERIFY,
      PERMISSIONS.TEAM_VERIFY,
      PERMISSIONS.BRACKET_MANAGE,
      PERMISSIONS.WINNER_PUBLISH,
      PERMISSIONS.SESSION_MANAGE,
    ],
  },
  {
    key: ROLE_KEYS.MODERATOR,
    name: "Moderator",
    level: 60,
    isStaff: true,
    description: "Reviews reports and disputes, moderates players and teams, inspects suspicious activity.",
    permissions: [
      PERMISSIONS.TOURNAMENT_VIEW_ALL,
      PERMISSIONS.PLAYER_VIEW_ALL,
      PERMISSIONS.DISPUTE_MANAGE,
      PERMISSIONS.REPORT_MANAGE,
      PERMISSIONS.RESULT_REVIEW,
      PERMISSIONS.ANALYTICS_VIEW,
      PERMISSIONS.SUPPORT_RESPOND,
      PERMISSIONS.PLAYER_VERIFY,
    ],
  },
  {
    key: ROLE_KEYS.TOURNAMENT_MANAGER,
    name: "Tournament Manager",
    level: 40,
    isStaff: true,
    description: "Creates tournaments, manages participants, schedules matches and enters results.",
    permissions: [
      PERMISSIONS.TOURNAMENT_VIEW_ALL,
      PERMISSIONS.TOURNAMENT_CREATE,
      PERMISSIONS.TOURNAMENT_UPDATE,
      PERMISSIONS.REGISTRATION_MANAGE,
      PERMISSIONS.MATCH_CREATE,
      PERMISSIONS.MATCH_UPDATE,
      PERMISSIONS.MATCH_ROOM_RELEASE,
      PERMISSIONS.RESULT_SUBMIT,
      PERMISSIONS.RESULT_REVIEW,
      PERMISSIONS.PLAYER_VIEW_ALL,
      PERMISSIONS.CONTENT_MANAGE,
      PERMISSIONS.BRACKET_MANAGE,
      PERMISSIONS.WINNER_PUBLISH,
      PERMISSIONS.ANALYTICS_EXPORT,
    ],
  },
  {
    key: ROLE_KEYS.FINANCE_MANAGER,
    name: "Finance Manager",
    level: 50,
    isStaff: true,
    description: "Owns entry fee records, refunds, prize distribution and payment reconciliation. No live payment processing.",
    permissions: [
      PERMISSIONS.FINANCE_VIEW,
      PERMISSIONS.FINANCE_MANAGE,
      PERMISSIONS.ANALYTICS_VIEW,
      PERMISSIONS.ANALYTICS_EXPORT,
      PERMISSIONS.PLAYER_VIEW_ALL,
      PERMISSIONS.TOURNAMENT_VIEW_ALL,
      PERMISSIONS.OUTBOX_VIEW,
      PERMISSIONS.SUPPORT_RESPOND,
    ],
  },
  {
    key: ROLE_KEYS.CONTENT_MANAGER,
    name: "Content Manager",
    level: 45,
    isStaff: true,
    description: "Publishes news, banners, FAQs, static pages and announcements.",
    permissions: [
      PERMISSIONS.CONTENT_MANAGE,
      PERMISSIONS.ANALYTICS_VIEW,
      PERMISSIONS.PLAYER_VIEW_ALL,
      PERMISSIONS.TOURNAMENT_VIEW_ALL,
      PERMISSIONS.SUPPORT_RESPOND,
    ],
  },
  {
    key: ROLE_KEYS.SUPPORT_STAFF,
    name: "Support Staff",
    level: 30,
    isStaff: true,
    description: "Handles player support tickets and first line assistance.",
    permissions: [
      PERMISSIONS.SUPPORT_MANAGE,
      PERMISSIONS.SUPPORT_RESPOND,
      PERMISSIONS.PLAYER_VIEW_ALL,
      PERMISSIONS.TOURNAMENT_VIEW_ALL,
      PERMISSIONS.ANALYTICS_VIEW,
    ],
  },
  {
    key: ROLE_KEYS.PLAYER,
    name: "Player",
    level: 10,
    isStaff: false,
    description: "Registered competitor: registrations, teams, matches and result submissions.",
    permissions: [PERMISSIONS.RESULT_SUBMIT],
  },
];

export type SessionUser = {
  id: string;
  email: string;
  status: string;
  emailVerifiedAt: Date | null;
  sessionId: string;
  profile: {
    playerId: string;
    username: string;
    displayName: string | null;
    avatarUrl: string | null;
    inGameName: string | null;
    gameUid: string | null;
    favoriteGameId: string | null;
    teamId: string | null;
    country: string | null;
    region: string | null;
    bio: string | null;
    matchesPlayed: number;
    wins: number;
    losses: number;
    kills: number;
    points: number;
    rating: number;
    currentStreak: number;
    bestStreak: number;
    tournamentsPlayed: number;
    tournamentsWon: number;
    rankTier: string;
    globalRank: number | null;
    achievementPoints: number;
    referralCode: string | null;
    rewardPoints: number;
  } | null;
  roles: string[];
  permissions: string[];
  isStaff: boolean;
};

async function readBearerToken(): Promise<string | null> {
  const headerList = await headers();
  const auth = headerList.get("authorization");
  if (!auth) return null;
  const [scheme, token] = auth.split(" ");
  if (!token || scheme.toLowerCase() !== "bearer") return null;
  return token.trim();
}

/** Resolves the authenticated principal from the session cookie or bearer token. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  let token: string | null = null;
  try {
    const jar = await cookies();
    token = jar.get(config.session.cookieName)?.value ?? null;
  } catch {
    token = null;
  }
  if (!token) token = await readBearerToken();
  if (!token) return null;

  const tokenHash = sha256Hex(token);
  const rows = await db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      revokedAt: sessions.revokedAt,
      userId: users.id,
      email: users.email,
      status: users.status,
      emailVerifiedAt: users.emailVerifiedAt,
      passwordHash: users.passwordHash,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, tokenHash))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  if (row.revokedAt) return null;
  if (row.expiresAt.getTime() < Date.now()) return null;
  if (row.status === "suspended") {
    return {
      id: row.userId,
      email: row.email,
      status: row.status,
      emailVerifiedAt: row.emailVerifiedAt,
      sessionId: row.sessionId,
      profile: null,
      roles: [],
      permissions: [],
      isStaff: false,
    };
  }

  const [profileRow] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.userId, row.userId))
    .limit(1);

  const roleRows = await db
    .select({
      key: roles.key,
      isStaff: roles.isStaff,
      permission: permissionsTable.key,
    })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
    .leftJoin(permissionsTable, eq(permissionsTable.id, rolePermissions.permissionId))
    .where(eq(userRoles.userId, row.userId));

  const roleSet = new Set<string>();
  const permissionSet = new Set<string>();
  let isStaff = false;
  for (const r of roleRows) {
    roleSet.add(r.key);
    if (r.isStaff) isStaff = true;
    if (r.permission) permissionSet.add(r.permission);
  }

  return {
    id: row.userId,
    email: row.email,
    status: row.status,
    emailVerifiedAt: row.emailVerifiedAt,
    sessionId: row.sessionId,
    profile: profileRow
      ? {
          playerId: profileRow.playerId,
          username: profileRow.username,
          displayName: profileRow.displayName,
          avatarUrl: profileRow.avatarUrl,
          inGameName: profileRow.inGameName,
          gameUid: profileRow.gameUid,
          favoriteGameId: profileRow.favoriteGameId,
          teamId: profileRow.teamId,
          country: profileRow.country,
          region: profileRow.region,
          bio: profileRow.bio,
          matchesPlayed: profileRow.matchesPlayed,
          wins: profileRow.wins,
          losses: profileRow.losses,
          kills: profileRow.kills,
          points: profileRow.points,
          rating: profileRow.rating,
          currentStreak: profileRow.currentStreak,
          bestStreak: profileRow.bestStreak,
          tournamentsPlayed: profileRow.tournamentsPlayed,
          tournamentsWon: profileRow.tournamentsWon,
          rankTier: profileRow.rankTier,
          globalRank: profileRow.globalRank,
          achievementPoints: profileRow.achievementPoints,
          referralCode: profileRow.referralCode,
          rewardPoints: profileRow.rewardPoints,
        }
      : null,
    roles: [...roleSet],
    permissions: [...permissionSet],
    isStaff,
  };
});

export function can(user: SessionUser | null, permission: PermissionKey): boolean {
  if (!user) return false;
  if (user.roles.includes(ROLE_KEYS.SUPER_ADMIN)) return true;
  return user.permissions.includes(permission);
}

export function hasRole(user: SessionUser | null, ...keys: RoleKey[]): boolean {
  if (!user) return false;
  return keys.some((k) => user.roles.includes(k));
}

/**
 * True when the user is an approved participant (or staff with match access) —
 * the gate used before private room credentials are ever returned.
 */
export async function isMatchParticipant(matchId: string, user: SessionUser): Promise<boolean> {
  if (can(user, PERMISSIONS.MATCH_ROOM_RELEASE) || can(user, PERMISSIONS.MATCH_UPDATE)) return true;
  const { matchParticipants } = await import("@/db/schema");
  const rows = await db
    .select({ id: matchParticipants.id })
    .from(matchParticipants)
    .where(
      and(
        eq(matchParticipants.matchId, matchId),
        eq(matchParticipants.userId, user.id),
        inArray(matchParticipants.status, ["confirmed", "pending"]),
      ),
    )
    .limit(1);
  if (rows.length > 0) return true;
  const teamRows = await db
    .select({ id: matchParticipants.id })
    .from(matchParticipants)
    .innerJoin(profiles, eq(profiles.teamId, matchParticipants.teamId))
    .where(
      and(
        eq(matchParticipants.matchId, matchId),
        eq(profiles.userId, user.id),
        isNull(matchParticipants.userId),
      ),
    )
    .limit(1);
  return teamRows.length > 0;
}

export async function isTournamentStaff(user: SessionUser | null, _tournamentId?: string) {
  return can(user, PERMISSIONS.TOURNAMENT_UPDATE);
}

export const rankTierFor = (rating: number): string => {
  if (rating >= 2200) return "Conqueror";
  if (rating >= 1900) return "Savage";
  if (rating >= 1650) return "Elite";
  if (rating >= 1400) return "Diamond";
  if (rating >= 1200) return "Platinum";
  if (rating >= 1050) return "Gold";
  if (rating > 900) return "Silver";
  return "Bronze";
};

export { sql };
