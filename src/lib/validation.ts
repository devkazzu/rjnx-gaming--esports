/**
 * Request validation. Every API route parses its payload through these zod
 * schemas before touching the database — no client input is trusted.
 */
import { z } from "zod";

const emailSchema = z
  .string()
  .trim()
  .min(5, "Email is required")
  .max(320)
  .regex(/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/, "Enter a valid email address");

const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .max(200)
  .regex(/[A-Z]/, "Password needs an uppercase letter")
  .regex(/[a-z]/, "Password needs a lowercase letter")
  .regex(/[0-9]/, "Password needs a number")
  .regex(/[^A-Za-z0-9]/, "Password needs a symbol");

const usernameSchema = z
  .string()
  .trim()
  .min(3, "Username must be at least 3 characters")
  .max(32)
  .regex(/^[A-Za-z0-9_.-]+$/, "Username can only contain letters, numbers, dot, dash and underscore");

const optionalText = (max: number) => z.string().trim().max(max).optional().nullable();
const optionalInt = (min: number, max: number) => z.coerce.number().int().min(min).max(max).optional().nullable();
const isoDate = z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), "Invalid date");

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  username: usernameSchema,
  displayName: optionalText(80),
  country: optionalText(64),
  region: optionalText(64),
  inGameName: optionalText(48),
  gameUid: optionalText(64),
  favoriteGameSlug: optionalText(80),
  referralCode: optionalText(24),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
  platform: z.enum(["web", "android", "ios", "api"]).optional().default("web"),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z.object({ token: z.string().min(16).max(200), password: passwordSchema });
export const verifyEmailSchema = z.object({ token: z.string().min(16).max(200) });
export const resendVerificationSchema = z.object({ email: emailSchema });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: passwordSchema,
});

export const updateProfileSchema = z.object({
  displayName: optionalText(80),
  username: usernameSchema.optional(),
  inGameName: optionalText(48),
  gameUid: optionalText(64),
  favoriteGameId: z.string().uuid().optional().nullable(),
  country: optionalText(64),
  region: optionalText(64),
  bio: optionalText(1000),
  avatarUrl: optionalText(600),
  isPublic: z.boolean().optional(),
  socialLinks: z.record(z.string(), z.string().max(300)).optional(),
});

export const deviceSchema = z.object({
  platform: z.enum(["android", "ios", "web"]).default("android"),
  pushToken: z.string().min(8).max(400),
  deviceName: optionalText(120),
});

export const tournamentSchema = z.object({
  name: z.string().trim().min(4).max(160),
  gameId: z.string().uuid(),
  mode: z.enum(["solo", "duo", "squad", "custom"]).default("squad"),
  teamSize: z.coerce.number().int().min(1).max(100).default(1),
  mapName: optionalText(80),
  bannerUrl: optionalText(600),
  summary: optionalText(500),
  description: optionalText(8000),
  rules: optionalText(8000),
  entryRequirements: optionalText(2000),
  entryFee: z.coerce.number().int().min(0).max(100000).default(0),
  prizePool: z.coerce.number().int().min(0).max(10_000_000).default(0),
  prizeBreakdown: z
    .array(z.object({ place: z.coerce.number().int().min(1).max(100), amount: z.coerce.number().int().min(0), note: optionalText(120) }))
    .max(20)
    .optional(),
  region: optionalText(64),
  format: z.enum(["single_elimination", "double_elimination", "round_robin", "points_league"]).default("points_league"),
  startsAt: isoDate,
  endsAt: isoDate.optional().nullable(),
  registrationOpensAt: isoDate,
  registrationClosesAt: isoDate,
  maxParticipants: z.coerce.number().int().min(2).max(1000).default(64),
  minParticipants: z.coerce.number().int().min(2).max(1000).optional(),
  serverRegion: optionalText(64),
  scoringConfig: z
    .object({
      placementPoints: z.record(z.string(), z.coerce.number().int().min(0).max(1000)).optional(),
      killPoint: z.coerce.number().int().min(0).max(100).optional(),
      winBonus: z.coerce.number().int().min(0).max(500).optional(),
      tieBreaker: z.array(z.enum(["kills", "wins", "best_placement", "rating"])).max(6).optional(),
    })
    .optional(),
  stagePlan: z.array(z.object({ stage: z.string().max(32), rounds: z.coerce.number().int().min(1).max(12), label: z.string().max(64) })).max(8).optional(),
  status: z
    .enum(["draft", "published", "registration_open", "registration_closed", "live", "completed", "cancelled", "archived"])
    .optional(),
  isFeatured: z.boolean().optional(),
  requiresApproval: z.boolean().optional(),
  allowWaitlist: z.boolean().optional(),
});

export const tournamentPatchSchema = tournamentSchema.partial();

export const registrationSchema = z.object({
  ign: optionalText(48),
  gameUid: optionalText(64),
  teamId: z.string().uuid().optional().nullable(),
  notes: optionalText(500),
});

export const registrationReviewSchema = z.object({
  status: z.enum(["approved", "rejected", "waitlisted"]),
  notes: optionalText(500),
});

export const matchSchema = z.object({
  name: z.string().trim().min(3).max(160),
  tournamentId: z.string().uuid().optional().nullable(),
  gameId: z.string().uuid().optional().nullable(),
  stage: z.enum(["group", "qualifier", "quarterfinal", "semifinal", "final", "friendly"]).default("group"),
  round: z.coerce.number().int().min(1).max(50).default(1),
  mode: z.enum(["solo", "duo", "squad", "custom"]).default("solo"),
  mapName: optionalText(80),
  scheduledAt: isoDate,
  maxParticipants: z.coerce.number().int().min(2).max(200).default(16),
  notes: optionalText(1000),
});

export const matchPatchSchema = matchSchema.partial().extend({
  status: z.enum(["scheduled", "live", "awaiting_results", "completed", "disputed", "cancelled"]).optional(),
});

export const assignParticipantsSchema = z.object({
  participants: z
    .array(
      z.object({
        slot: z.coerce.number().int().min(1).max(200),
        userId: z.string().uuid().optional().nullable(),
        teamId: z.string().uuid().optional().nullable(),
        ign: optionalText(48),
        seed: optionalInt(1, 1000),
      }),
    )
    .min(1)
    .max(200),
});

export const roomReleaseSchema = z.object({
  roomName: optionalText(80),
  roomId: z.string().trim().min(1).max(120),
  roomPassword: z.string().trim().min(1).max(120),
});

export const scoreEntrySchema = z.object({
  slot: z.coerce.number().int().min(1).max(200),
  userId: z.string().uuid().optional().nullable(),
  teamId: z.string().uuid().optional().nullable(),
  score: z.coerce.number().int().min(0).max(100000),
  kills: z.coerce.number().int().min(0).max(10000).optional(),
  placement: z.coerce.number().int().min(1).max(200).optional().nullable(),
});

export const evidenceSchema = z.object({
  fileName: z.string().min(1).max(200),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
  dataBase64: z.string().min(64),
  note: optionalText(300),
});

export const submitResultSchema = z.object({
  matchId: z.string().uuid(),
  scores: z.array(scoreEntrySchema).min(1).max(200),
  summary: optionalText(2000),
  evidence: z.array(evidenceSchema).max(6).optional(),
});

export const reviewResultSchema = z.object({
  resultId: z.string().uuid(),
  decision: z.enum(["verified", "rejected", "published"]),
  notes: optionalText(1000),
});

export const disputeSchema = z.object({
  matchId: z.string().uuid(),
  resultId: z.string().uuid().optional().nullable(),
  reason: z.enum(["wrong_score", "cheating", "no_show", "rules_violation", "other"]),
  details: z.string().trim().min(10).max(4000),
});

export const reportSchema = z.object({
  targetType: z.enum(["player", "team", "match"]),
  targetId: z.string().uuid().optional().nullable(),
  targetUserId: z.string().uuid().optional().nullable(),
  category: z.enum(["cheating", "toxicity", "impersonation", "smurfing", "other"]),
  reason: z.string().trim().min(3).max(160),
  details: optionalText(4000),
});

export const teamCreateSchema = z.object({
  name: z.string().trim().min(3).max(80),
  tag: z.string().trim().min(2).max(8).toUpperCase().optional(),
  description: optionalText(2000),
  logoUrl: optionalText(600),
  bannerUrl: optionalText(600),
  gameId: z.string().uuid().optional().nullable(),
  country: optionalText(64),
  region: optionalText(64),
  isPublic: z.boolean().optional(),
});

export const teamUpdateSchema = teamCreateSchema.partial().extend({
  status: z.enum(["active", "suspended", "disbanded"]).optional(),
  captainId: z.string().uuid().optional().nullable(),
});

export const inviteSchema = z.object({
  usernameOrEmail: z.string().trim().min(3).max(320),
  role: z.enum(["member", "substitute"]).default("member"),
  message: optionalText(500),
});

export const invitationResponseSchema = z.object({
  invitationId: z.string().uuid(),
  decision: z.enum(["accepted", "rejected"]),
});

export const memberActionSchema = z.object({
  userId: z.string().uuid(),
  action: z.enum(["remove", "promote", "demote"]),
});

const ROLE_ENUM = z.enum([
  "super_admin", "admin", "moderator", "tournament_manager",
  "finance_manager", "content_manager", "support_staff", "player",
]);

export const playerAdminSchema = z.object({
  status: z.enum(["active", "suspended", "banned"]).optional(),
  suspensionReason: optionalText(500),
  roleKeys: z.array(ROLE_ENUM).optional(),
  profile: updateProfileSchema.optional(),
});

export const announcementSchema = z.object({
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(3).max(8000),
  category: optionalText(48),
  priority: z.enum(["low", "normal", "high", "critical"]).default("normal"),
  audience: z.enum(["all", "players", "staff"]).default("all"),
  isPinned: z.boolean().optional(),
  status: z.enum(["draft", "published", "archived"]).default("published"),
  notifyUsers: z.boolean().optional(),
  expiresAt: isoDate.optional().nullable(),
});

export const newsSchema = z.object({
  title: z.string().trim().min(3).max(220),
  slug: z.string().trim().min(3).max(200).optional(),
  excerpt: optionalText(500),
  body: z.string().trim().min(3).max(40000),
  coverImage: optionalText(600),
  authorName: optionalText(120),
  tags: z.array(z.string().max(40)).max(10).optional(),
  status: z.enum(["draft", "published", "archived"]).default("published"),
  gameId: z.string().uuid().optional().nullable(),
});

export const bannerSchema = z.object({
  title: z.string().trim().min(3).max(200),
  subtitle: optionalText(400),
  imageUrl: optionalText(600),
  linkUrl: optionalText(600),
  ctaLabel: optionalText(64),
  position: z.coerce.number().int().min(0).max(100).default(0),
  isActive: z.boolean().default(true),
});

export const faqSchema = z.object({
  question: z.string().trim().min(3).max(260),
  answer: z.string().trim().min(3).max(4000),
  category: optionalText(64),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
});

export const pageSchema = z.object({
  slug: z.string().trim().min(2).max(80),
  title: z.string().trim().min(2).max(200),
  body: z.string().trim().min(2).max(60000),
  metaDescription: optionalText(300),
  status: z.enum(["draft", "published"]).default("published"),
});

export const settingSchema = z.object({
  key: z.string().trim().min(2).max(96),
  value: z.unknown(),
  isPublic: z.boolean().optional(),
});

export const staffCreateSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  username: usernameSchema,
  roleKeys: z.array(ROLE_ENUM).min(1),
});

export const bracketSchema = z.object({
  count: z.coerce.number().int().min(1).max(12).default(1),
  stage: z.enum(["group", "qualifier", "quarterfinal", "semifinal", "final"]).default("group"),
  stages: z.array(z.enum(["group", "qualifier", "quarterfinal", "semifinal", "final"])).max(6).optional(),
  firstStart: z.string().optional(),
  minutesBetween: z.coerce.number().int().min(15).max(1440).default(90),
});

export const standingsSchema = z.object({
  winnerKey: z.string().max(120).optional(),
  announce: z.boolean().default(true),
  note: z.string().max(1000).optional(),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(120).optional(),
  status: z.string().trim().max(40).optional(),
  game: z.string().trim().max(80).optional(),
  scope: z.enum(["global", "weekly", "monthly"]).optional(),
  sort: z.string().trim().max(40).optional(),
});

export const notificationActionSchema = z.object({
  action: z.enum(["read", "unread", "read_all", "delete"]),
  notificationId: z.string().uuid().optional(),
});
