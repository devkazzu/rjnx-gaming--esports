/**
 * RJNX GAMING ESPORTS — canonical database schema (PostgreSQL + Drizzle ORM).
 *
 * PLAY. COMPETE. CONQUER. / BE SAVAGE. NOT AVERAGE.
 *
 * Every table below is mirrored by the SQL migrations generated from this file
 * (`npx drizzle-kit generate` -> `src/db/migrations.ts`) and executed by the
 * idempotent migration runner in `src/db/migrate.ts`.
 */
import {
  pgTable,
  uuid,
  text,
  varchar,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
  unique,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ *
 * Identity & access management
 * ------------------------------------------------------------------ */

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 320 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    status: varchar("status", { length: 24 }).notNull().default("active"), // active | suspended | pending
    suspensionReason: text("suspension_reason"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    verificationTokenHash: text("verification_token_hash"),
    verificationTokenExpiresAt: timestamp("verification_token_expires_at", { withTimezone: true }),
    resetTokenHash: text("reset_token_hash"),
    resetTokenExpiresAt: timestamp("reset_token_expires_at", { withTimezone: true }),
    failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    lastLoginIp: varchar("last_login_ip", { length: 64 }),
    totpSecret: text("totp_secret"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("users_email_unique").on(t.email),
    index("users_status_index").on(t.status),
    index("users_created_at_index").on(t.createdAt),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    platform: varchar("platform", { length: 24 }).notNull().default("web"), // web | android | ios | api
    userAgent: text("user_agent"),
    ip: varchar("ip", { length: 64 }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("sessions_token_hash_unique").on(t.tokenHash), index("sessions_user_index").on(t.userId)],
);

export const roles = pgTable(
  "roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: varchar("key", { length: 48 }).notNull(), // super_admin | admin | moderator | tournament_manager | player
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description"),
    level: integer("level").notNull().default(1),
    isStaff: boolean("is_staff").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("roles_key_unique").on(t.key)],
);

export const permissions = pgTable(
  "permissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: varchar("key", { length: 96 }).notNull(), // e.g. tournament.create
    name: varchar("name", { length: 160 }).notNull(),
    group: varchar("group", { length: 64 }).notNull().default("general"),
    description: text("description"),
  },
  (t) => [uniqueIndex("permissions_key_unique").on(t.key), index("permissions_group_index").on(t.group)],
);

export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionId: uuid("permission_id")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionId] })],
);

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    grantedBy: uuid("granted_by"),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] }), index("user_roles_role_index").on(t.roleId)],
);

/* ------------------------------------------------------------------ *
 * Games, profiles, teams
 * ------------------------------------------------------------------ */

export const games = pgTable(
  "games",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 80 }).notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    shortName: varchar("short_name", { length: 32 }),
    iconUrl: text("icon_url"),
    bannerUrl: text("banner_url"),
    accentColor: varchar("accent_color", { length: 16 }).default("#9b55ff"),
    defaultModes: jsonb("default_modes").$type<string[]>().default([]),
    defaultMaps: jsonb("default_maps").$type<string[]>().default([]),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("games_slug_unique").on(t.slug)],
);

export const teams = pgTable(
  "teams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamCode: varchar("team_code", { length: 32 }).notNull(), // RJNX-TEAM-0001
    name: varchar("name", { length: 80 }).notNull(),
    tag: varchar("tag", { length: 8 }),
    logoUrl: text("logo_url"),
    bannerUrl: text("banner_url"),
    description: text("description"),
    captainId: uuid("captain_id").references(() => users.id, { onDelete: "set null" }),
    gameId: uuid("game_id").references(() => games.id, { onDelete: "set null" }),
    country: varchar("country", { length: 64 }),
    region: varchar("region", { length: 64 }),
    isPublic: boolean("is_public").notNull().default(true),
    isVerified: boolean("is_verified").notNull().default(false),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    verifiedBy: uuid("verified_by"),
    status: varchar("status", { length: 24 }).notNull().default("active"), // active | suspended | disbanded
    matchesPlayed: integer("matches_played").notNull().default(0),
    wins: integer("wins").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    points: integer("points").notNull().default(0),
    rating: integer("rating").notNull().default(1000),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("teams_code_unique").on(t.teamCode),
    uniqueIndex("teams_name_unique").on(t.name),
    index("teams_captain_index").on(t.captainId),
    index("teams_status_index").on(t.status),
  ],
);

export const profiles = pgTable(
  "profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    playerId: varchar("player_id", { length: 32 }).notNull(), // RJNX-000001
    username: varchar("username", { length: 32 }).notNull(),
    displayName: varchar("display_name", { length: 80 }),
    avatarUrl: text("avatar_url"),
    inGameName: varchar("in_game_name", { length: 48 }),
    gameUid: varchar("game_uid", { length: 64 }),
    favoriteGameId: uuid("favorite_game_id").references(() => games.id, { onDelete: "set null" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    country: varchar("country", { length: 64 }),
    region: varchar("region", { length: 64 }),
    bio: text("bio"),
    socialLinks: jsonb("social_links").$type<Record<string, string>>().default({}),
    isPublic: boolean("is_public").notNull().default(true),
    matchesPlayed: integer("matches_played").notNull().default(0),
    wins: integer("wins").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    kills: integer("kills").notNull().default(0),
    points: integer("points").notNull().default(0),
    rating: integer("rating").notNull().default(1000),
    currentStreak: integer("current_streak").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    tournamentsPlayed: integer("tournaments_played").notNull().default(0),
    tournamentsWon: integer("tournaments_won").notNull().default(0),
    rankTier: varchar("rank_tier", { length: 32 }).notNull().default("Unranked"),
    isVerified: boolean("is_verified").notNull().default(false),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    verifiedBy: uuid("verified_by"),
    verificationNote: varchar("verification_note", { length: 240 }),
    globalRank: integer("global_rank"),
    achievementPoints: integer("achievement_points").notNull().default(0),
    referralCode: varchar("referral_code", { length: 24 }),
    referredBy: uuid("referred_by"),
    rewardPoints: integer("reward_points").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("profiles_player_id_unique").on(t.playerId),
    uniqueIndex("profiles_username_unique").on(t.username),
    index("profiles_team_index").on(t.teamId),
    index("profiles_rating_index").on(t.rating),
    index("profiles_points_index").on(t.points),
  ],
);

export const teamMembers = pgTable(
  "team_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 24 }).notNull().default("member"), // captain | member | substitute
    status: varchar("status", { length: 24 }).notNull().default("active"), // active | left | removed
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("team_members_unique").on(t.teamId, t.userId), index("team_members_user_index").on(t.userId)],
);

export const teamInvitations = pgTable(
  "team_invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    invitedUserId: uuid("invited_user_id").references(() => users.id, { onDelete: "cascade" }),
    invitedEmail: varchar("invited_email", { length: 320 }),
    invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
    message: text("message"),
    role: varchar("role", { length: 24 }).notNull().default("member"),
    status: varchar("status", { length: 24 }).notNull().default("pending"), // pending | accepted | rejected | expired | cancelled
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("team_invitations_team_index").on(t.teamId),
    index("team_invitations_user_index").on(t.invitedUserId),
    index("team_invitations_status_index").on(t.status),
  ],
);

/* ------------------------------------------------------------------ *
 * Tournaments & registrations
 * ------------------------------------------------------------------ */

export const tournaments = pgTable(
  "tournaments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tournamentCode: varchar("tournament_code", { length: 32 }).notNull(), // RJNX-T-0001
    slug: varchar("slug", { length: 160 }).notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    mode: varchar("mode", { length: 24 }).notNull().default("solo"), // solo | duo | squad | custom
    teamSize: integer("team_size").notNull().default(1),
    mapName: varchar("map_name", { length: 80 }),
    bannerUrl: text("banner_url"),
    summary: text("summary"),
    description: text("description"),
    rules: text("rules"),
    entryRequirements: text("entry_requirements"),
    entryFee: integer("entry_fee").notNull().default(0), // 0 = free entry
    prizePool: integer("prize_pool").notNull().default(0),
    prizeBreakdown: jsonb("prize_breakdown").$type<Array<{ place: number; amount: number; note?: string | null }>>().default([]),
    region: varchar("region", { length: 64 }),
    format: varchar("format", { length: 48 }).notNull().default("single_elimination"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    registrationOpensAt: timestamp("registration_opens_at", { withTimezone: true }).notNull(),
    registrationClosesAt: timestamp("registration_closes_at", { withTimezone: true }).notNull(),
    maxParticipants: integer("max_participants").notNull().default(64),
    minParticipants: integer("min_participants").notNull().default(2),
    serverRegion: varchar("server_region", { length: 64 }),
    scoringConfig: jsonb("scoring_config")
      .$type<{ placementPoints?: Record<string, number>; killPoint?: number; winBonus?: number; tieBreaker?: string[] }>()
      .default({}),
    stagePlan: jsonb("stage_plan").$type<Array<{ stage: string; rounds: number; label: string }>>().default([]),
    currentStage: varchar("current_stage", { length: 32 }),
    winnerUserId: uuid("winner_user_id").references(() => users.id, { onDelete: "set null" }),
    winnerTeamId: uuid("winner_team_id").references(() => teams.id, { onDelete: "set null" }),
    standingsPublishedAt: timestamp("standings_published_at", { withTimezone: true }),
    status: varchar("status", { length: 32 }).notNull().default("draft"),
    // draft | published | registration_open | registration_closed | live | completed | cancelled | archived
    isFeatured: boolean("is_featured").notNull().default(false),
    requiresApproval: boolean("requires_approval").notNull().default(false),
    allowWaitlist: boolean("allow_waitlist").notNull().default(true),
    views: integer("views").notNull().default(0),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("tournaments_code_unique").on(t.tournamentCode),
    uniqueIndex("tournaments_slug_unique").on(t.slug),
    index("tournaments_status_index").on(t.status),
    index("tournaments_game_index").on(t.gameId),
    index("tournaments_starts_at_index").on(t.startsAt),
    index("tournaments_featured_index").on(t.isFeatured),
  ],
);

export const tournamentRegistrations = pgTable(
  "tournament_registrations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tournamentId: uuid("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    status: varchar("status", { length: 24 }).notNull().default("pending"), // pending | approved | rejected | waitlisted | cancelled
    waitlistPosition: integer("waitlist_position"),
    ign: varchar("ign", { length: 48 }),
    gameUid: varchar("game_uid", { length: 64 }),
    notes: text("notes"),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNotes: text("review_notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("registrations_unique").on(t.tournamentId, t.userId),
    index("registrations_user_index").on(t.userId),
    index("registrations_status_index").on(t.status),
  ],
);

/* ------------------------------------------------------------------ *
 * Matches, results, evidence, disputes
 * ------------------------------------------------------------------ */

export const matches = pgTable(
  "matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchCode: varchar("match_code", { length: 32 }).notNull(), // RJNX-M-0001
    tournamentId: uuid("tournament_id").references(() => tournaments.id, { onDelete: "cascade" }),
    gameId: uuid("game_id").references(() => games.id, { onDelete: "set null" }),
    name: varchar("name", { length: 160 }).notNull(),
    stage: varchar("stage", { length: 32 }).notNull().default("group"), // group | qualifier | quarterfinal | semifinal | final | friendly
    round: integer("round").notNull().default(1),
    mode: varchar("mode", { length: 24 }).notNull().default("solo"),
    mapName: varchar("map_name", { length: 80 }),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    roomName: varchar("room_name", { length: 80 }),
    roomId: varchar("room_id", { length: 120 }), // PRIVATE
    roomPassword: varchar("room_password", { length: 120 }), // PRIVATE
    roomReleasedAt: timestamp("room_released_at", { withTimezone: true }),
    roomReleasedBy: uuid("room_released_by").references(() => users.id, { onDelete: "set null" }),
    status: varchar("status", { length: 32 }).notNull().default("scheduled"),
    // scheduled | live | awaiting_results | completed | disputed | cancelled
    resultStatus: varchar("result_status", { length: 32 }).notNull().default("none"), // none | submitted | verified | published | rejected
    maxParticipants: integer("max_participants").notNull().default(16),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("matches_code_unique").on(t.matchCode),
    index("matches_tournament_index").on(t.tournamentId),
    index("matches_status_index").on(t.status),
    index("matches_scheduled_index").on(t.scheduledAt),
    index("matches_result_status_index").on(t.resultStatus),
  ],
);

export const matchParticipants = pgTable(
  "match_participants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    slot: integer("slot").notNull().default(1),
    seed: integer("seed"),
    ign: varchar("ign", { length: 48 }),
    status: varchar("status", { length: 24 }).notNull().default("confirmed"), // confirmed | pending | withdrawn | disqualified
    score: integer("score").notNull().default(0),
    kills: integer("kills").notNull().default(0),
    placement: integer("placement"),
    checkInAt: timestamp("check_in_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("match_participants_slot_unique").on(t.matchId, t.slot),
    index("match_participants_user_index").on(t.userId),
    index("match_participants_team_index").on(t.teamId),
  ],
);

export const matchResults = pgTable(
  "match_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    submittedBy: uuid("submitted_by").references(() => users.id, { onDelete: "set null" }),
    submittedAs: varchar("submitted_as", { length: 24 }).notNull().default("player"), // player | manager | staff
    winnerUserId: uuid("winner_user_id").references(() => users.id, { onDelete: "set null" }),
    winnerTeamId: uuid("winner_team_id").references(() => teams.id, { onDelete: "set null" }),
    scores: jsonb("scores").$type<Array<{ slot: number; userId?: string | null; teamId?: string | null; score: number; kills?: number; placement?: number | null }>>().default([]),
    summary: text("summary"),
    status: varchar("status", { length: 24 }).notNull().default("submitted"), // submitted | verified | published | rejected
    isCurrent: boolean("is_current").notNull().default(true),
    evidenceCount: integer("evidence_count").notNull().default(0),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNotes: text("review_notes"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("results_match_index").on(t.matchId),
    index("results_status_index").on(t.status),
    index("results_current_index").on(t.isCurrent),
  ],
);

export const resultRevisions = pgTable(
  "result_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    resultId: uuid("result_id")
      .notNull()
      .references(() => matchResults.id, { onDelete: "cascade" }),
    revisionNumber: integer("revision_number").notNull().default(1),
    action: varchar("action", { length: 32 }).notNull(), // submitted | edited | verified | rejected | published
    payload: jsonb("payload").$type<Record<string, unknown>>().default({}),
    notes: text("notes"),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("revisions_result_index").on(t.resultId)],
);

export const resultEvidence = pgTable(
  "result_evidence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    resultId: uuid("result_id").references(() => matchResults.id, { onDelete: "cascade" }),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    fileName: varchar("file_name", { length: 200 }).notNull(),
    mimeType: varchar("mime_type", { length: 96 }).notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    checksum: varchar("checksum", { length: 128 }),
    note: text("note"),
    // Private storage: binary is kept server side and only streamed to authorized roles.
    dataBase64: text("data_base64").notNull(),
    storageBackend: varchar("storage_backend", { length: 32 }).notNull().default("database"), // database | s3 | supabase
    storageKey: text("storage_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("evidence_match_index").on(t.matchId), index("evidence_result_index").on(t.resultId)],
);

export const disputes = pgTable(
  "disputes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    resultId: uuid("result_id").references(() => matchResults.id, { onDelete: "set null" }),
    raisedBy: uuid("raised_by").references(() => users.id, { onDelete: "set null" }),
    reason: varchar("reason", { length: 64 }).notNull(),
    details: text("details").notNull(),
    status: varchar("status", { length: 24 }).notNull().default("open"), // open | investigating | upheld | overturned | closed
    handledBy: uuid("handled_by").references(() => users.id, { onDelete: "set null" }),
    handledAt: timestamp("handled_at", { withTimezone: true }),
    resolution: text("resolution"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("disputes_match_index").on(t.matchId), index("disputes_status_index").on(t.status)],
);

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: uuid("reporter_id").references(() => users.id, { onDelete: "set null" }),
    targetType: varchar("target_type", { length: 24 }).notNull(), // player | team | match
    targetId: uuid("target_id"),
    targetUserId: uuid("target_user_id").references(() => users.id, { onDelete: "cascade" }),
    category: varchar("category", { length: 48 }).notNull(), // cheating | toxicity | impersonation | smurfing | other
    reason: varchar("reason", { length: 160 }).notNull(),
    details: text("details"),
    status: varchar("status", { length: 24 }).notNull().default("open"), // open | under_review | resolved | dismissed
    handledBy: uuid("handled_by").references(() => users.id, { onDelete: "set null" }),
    handledAt: timestamp("handled_at", { withTimezone: true }),
    resolution: text("resolution"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("reports_status_index").on(t.status), index("reports_target_index").on(t.targetUserId)],
);

/* ------------------------------------------------------------------ *
 * Gamification: achievements, notifications
 * ------------------------------------------------------------------ */

export const achievements = pgTable(
  "achievements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: varchar("key", { length: 64 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description").notNull(),
    icon: varchar("icon", { length: 48 }).notNull().default("trophy"),
    tier: varchar("tier", { length: 24 }).notNull().default("bronze"), // bronze | silver | gold | platinum
    points: integer("points").notNull().default(10),
    criteria: jsonb("criteria").$type<{ type: string; threshold?: number; note?: string }>().notNull(),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [uniqueIndex("achievements_key_unique").on(t.key)],
);

export const playerAchievements = pgTable(
  "player_achievements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    achievementId: uuid("achievement_id")
      .notNull()
      .references(() => achievements.id, { onDelete: "cascade" }),
    progress: integer("progress").notNull().default(0),
    awardedAt: timestamp("awarded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("player_achievements_unique").on(t.userId, t.achievementId),
    index("player_achievements_user_index").on(t.userId),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 48 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    body: text("body").notNull(),
    link: text("link"),
    data: jsonb("data").$type<Record<string, unknown>>().default({}),
    channel: varchar("channel", { length: 24 }).notNull().default("in_app"),
    pushStatus: varchar("push_status", { length: 32 }).notNull().default("queued"), // queued | sent | failed | skipped
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("notifications_user_index").on(t.userId),
    index("notifications_unread_index").on(t.userId, t.readAt),
    index("notifications_created_index").on(t.createdAt),
  ],
);

export const notificationDevices = pgTable(
  "notification_devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    platform: varchar("platform", { length: 24 }).notNull().default("android"),
    pushToken: text("push_token").notNull(),
    deviceName: varchar("device_name", { length: 120 }),
    isActive: boolean("is_active").notNull().default(true),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("devices_token_unique").on(t.pushToken), index("devices_user_index").on(t.userId)],
);

/* ------------------------------------------------------------------ *
 * Content: announcements, news, banners, faqs, pages, settings
 * ------------------------------------------------------------------ */

export const announcements = pgTable(
  "announcements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: varchar("title", { length: 200 }).notNull(),
    body: text("body").notNull(),
    category: varchar("category", { length: 48 }).notNull().default("general"),
    priority: varchar("priority", { length: 24 }).notNull().default("normal"), // low | normal | high | critical
    audience: varchar("audience", { length: 32 }).notNull().default("all"), // all | players | staff | tournament:<id>
    isPinned: boolean("is_pinned").notNull().default(false),
    status: varchar("status", { length: 24 }).notNull().default("published"), // draft | published | archived
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    notifyUsers: boolean("notify_users").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("announcements_status_index").on(t.status), index("announcements_published_index").on(t.publishedAt)],
);

export const news = pgTable(
  "news",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 200 }).notNull(),
    title: varchar("title", { length: 220 }).notNull(),
    excerpt: text("excerpt"),
    body: text("body").notNull(),
    coverImage: text("cover_image"),
    authorName: varchar("author_name", { length: 120 }).notNull().default("RJNX Media"),
    tags: jsonb("tags").$type<string[]>().default([]),
    gameId: uuid("game_id").references(() => games.id, { onDelete: "set null" }),
    status: varchar("status", { length: 24 }).notNull().default("published"), // draft | published | archived
    views: integer("views").notNull().default(0),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("news_slug_unique").on(t.slug), index("news_status_index").on(t.status)],
);

export const banners = pgTable(
  "banners",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: varchar("title", { length: 200 }).notNull(),
    subtitle: text("subtitle"),
    imageUrl: text("image_url"),
    linkUrl: text("link_url"),
    ctaLabel: varchar("cta_label", { length: 64 }),
    position: integer("position").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("banners_active_index").on(t.isActive)],
);

export const faqs = pgTable(
  "faqs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    question: varchar("question", { length: 260 }).notNull(),
    answer: text("answer").notNull(),
    category: varchar("category", { length: 64 }).notNull().default("general"),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [index("faqs_active_index").on(t.isActive)],
);

export const pages = pgTable(
  "pages",
  {
    slug: varchar("slug", { length: 80 }).primaryKey(), // about | rules | privacy | terms | contact
    title: varchar("title", { length: 200 }).notNull(),
    body: text("body").notNull(),
    metaDescription: text("meta_description"),
    status: varchar("status", { length: 24 }).notNull().default("published"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  },
);

export const appSettings = pgTable(
  "app_settings",
  {
    key: varchar("key", { length: 96 }).primaryKey(),
    value: jsonb("value").notNull(),
    isPublic: boolean("is_public").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  },
);

/* ------------------------------------------------------------------ *
 * Platform operations: audit, rate limiting, email outbox
 * ------------------------------------------------------------------ */

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorEmail: varchar("actor_email", { length: 320 }),
    action: varchar("action", { length: 96 }).notNull(),
    entity: varchar("entity", { length: 64 }),
    entityId: varchar("entity_id", { length: 64 }),
    severity: varchar("severity", { length: 24 }).notNull().default("info"), // info | warning | critical
    meta: jsonb("meta").$type<Record<string, unknown>>().default({}),
    ip: varchar("ip", { length: 64 }),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_actor_index").on(t.actorId),
    index("audit_action_index").on(t.action),
    index("audit_entity_index").on(t.entity, t.entityId),
    index("audit_created_index").on(t.createdAt),
  ],
);

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: varchar("key", { length: 200 }).primaryKey(),
    count: integer("count").notNull().default(0),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
    blockedUntil: timestamp("blocked_until", { withTimezone: true }),
  },
);

export const emailOutbox = pgTable(
  "email_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    toEmail: varchar("to_email", { length: 320 }).notNull(),
    subject: varchar("subject", { length: 240 }).notNull(),
    body: text("body").notNull(),
    template: varchar("template", { length: 64 }).notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    status: varchar("status", { length: 24 }).notNull().default("queued"), // queued | sent | failed | simulated
    provider: varchar("provider", { length: 32 }).notNull().default("outbox"),
    error: text("error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("outbox_status_index").on(t.status), index("outbox_created_index").on(t.createdAt)],
);

/* ------------------------------------------------------------------ *
 * Match timeline
 * ------------------------------------------------------------------ */

export const matchEvents = pgTable(
  "match_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    sequence: integer("sequence").notNull().default(1),
    type: varchar("type", { length: 48 }).notNull(), // scheduled | room_released | checkin | started | result_submitted | verified | published | disputed | cancelled
    title: varchar("title", { length: 200 }).notNull(),
    description: text("description"),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("match_events_match_index").on(t.matchId, t.sequence)],
);

/* ------------------------------------------------------------------ *
 * Support tickets
 * ------------------------------------------------------------------ */

export const supportTickets = pgTable(
  "support_tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketCode: varchar("ticket_code", { length: 32 }).notNull(), // RJNX-S-0001
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subject: varchar("subject", { length: 200 }).notNull(),
    category: varchar("category", { length: 48 }).notNull(), // account | tournament | payment | technical | report | other
    priority: varchar("priority", { length: 24 }).notNull().default("normal"), // low | normal | high | urgent
    status: varchar("status", { length: 24 }).notNull().default("open"), // open | pending_player | pending_staff | resolved | closed
    assignedTo: uuid("assigned_to").references(() => users.id, { onDelete: "set null" }),
    relatedTournamentId: uuid("related_tournament_id").references(() => tournaments.id, { onDelete: "set null" }),
    relatedMatchId: uuid("related_match_id").references(() => matches.id, { onDelete: "set null" }),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    satisfaction: integer("satisfaction"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("tickets_code_unique").on(t.ticketCode),
    index("tickets_user_index").on(t.userId),
    index("tickets_status_index").on(t.status),
    index("tickets_assigned_index").on(t.assignedTo),
  ],
);

export const ticketMessages = pgTable(
  "ticket_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => supportTickets.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    isStaff: boolean("is_staff").notNull().default(false),
    body: text("body").notNull(),
    internal: boolean("internal").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ticket_messages_ticket_index").on(t.ticketId)],
);

export const ticketAttachments = pgTable(
  "ticket_attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => supportTickets.id, { onDelete: "cascade" }),
    messageId: uuid("message_id").references(() => ticketMessages.id, { onDelete: "cascade" }),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    fileName: varchar("file_name", { length: 200 }).notNull(),
    mimeType: varchar("mime_type", { length: 96 }).notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    checksum: varchar("checksum", { length: 128 }),
    dataBase64: text("data_base64").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ticket_attachments_ticket_index").on(t.ticketId)],
);

/* ------------------------------------------------------------------ *
 * Financial operations (records only — no live payment processing)
 * ------------------------------------------------------------------ */

export const financialTransactions = pgTable(
  "financial_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reference: varchar("reference", { length: 48 }).notNull(), // RJNX-FIN-0001
    type: varchar("type", { length: 32 }).notNull(), // entry_fee | prize | refund | adjustment | sponsorship
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    tournamentId: uuid("tournament_id").references(() => tournaments.id, { onDelete: "set null" }),
    amount: integer("amount").notNull().default(0), // stored in cents
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    status: varchar("status", { length: 24 }).notNull().default("pending"), // pending | completed | failed | refunded | voided
    method: varchar("method", { length: 48 }), // manual | bank_transfer | wallet | provider:<name>
    description: text("description"),
    recordedBy: uuid("recorded_by").references(() => users.id, { onDelete: "set null" }),
    reconciledAt: timestamp("reconciled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("transactions_reference_unique").on(t.reference),
    index("transactions_type_index").on(t.type),
    index("transactions_status_index").on(t.status),
    index("transactions_user_index").on(t.userId),
    index("transactions_tournament_index").on(t.tournamentId),
  ],
);

export const prizeDistributions = pgTable(
  "prize_distributions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tournamentId: uuid("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    place: integer("place").notNull().default(1),
    amount: integer("amount").notNull().default(0), // cents
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    status: varchar("status", { length: 24 }).notNull().default("scheduled"), // scheduled | approved | paid | failed | cancelled
    method: varchar("method", { length: 48 }),
    reference: varchar("reference", { length: 64 }),
    approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("prize_tournament_index").on(t.tournamentId),
    index("prize_status_index").on(t.status),
    uniqueIndex("prize_place_unique").on(t.tournamentId, t.place),
  ],
);

export type User = typeof users.$inferSelect;
export type Profile = typeof profiles.$inferSelect;
export type Tournament = typeof tournaments.$inferSelect;
export type Match = typeof matches.$inferSelect;
export type Team = typeof teams.$inferSelect;
