/**
 * Baseline seed. Idempotent: runs only when the `users` table is empty, so a
 * fresh environment (local, staging, Vercel cold start) becomes fully usable
 * while production data is never touched.
 *
 * Everything the leaderboards show is produced by publishing real match results
 * and recomputing aggregates — the seed creates the matches, not the numbers.
 */
import { sql } from "drizzle-orm";
import { db } from "@/db";
import * as t from "./schema";
import { hashPassword } from "@/lib/crypto";
import { config, seedPasswordProblem } from "@/lib/config";
import { PERMISSION_SEEDS, ROLE_SEEDS } from "@/lib/rbac";
import { ACHIEVEMENT_SEEDS, evaluateAchievements, recalcAll } from "@/lib/stats";
import { hashPassword as hashPwd } from "@/lib/crypto";
void hashPwd;

const now = Date.now();
const hours = (n: number) => new Date(now + n * 3600_000);
const days = (n: number) => new Date(now + n * 86400_000);

async function isEmpty(): Promise<boolean> {
  const rows = await db.execute<{ n: string }>(sql`SELECT COUNT(*)::text AS n FROM users`);
  return Number((rows.rows?.[0] as { n: string } | undefined)?.n ?? "0") === 0;
}

export async function ensureSeed(): Promise<{ seeded: boolean }> {
  try {
    // Roles, permissions and platform settings are always kept in sync so an
    // existing database picks up new staff roles without a destructive reseed.
    await ensureRolesAndPermissions();
    const fresh = await isEmpty();
    let seeded = false;
    if (fresh) {
      seeded = config.seed.demoMode ? await seedDemoIfConfigured() : await seedInitialAdminIfConfigured();
    }
    await ensureBaselineSettings();
    if (config.seed.demoMode) await ensureOperationalDemoData();
    return { seeded };
  } catch (error) {
    console.error("[rjnx:seed] failed", error);
    return { seeded: false };
  }
}

function credentialProblems(entries: Array<[name: string, password: string]>): string[] {
  return entries.flatMap(([name, password]) => {
    const problem = seedPasswordProblem(password);
    return problem ? [`${name} ${problem}`] : [];
  });
}

/** Full demo dataset; requires every demo credential to pass validation. */
async function seedDemoIfConfigured(): Promise<boolean> {
  const problems = credentialProblems([
    ["SEED_ADMIN_PASSWORD", config.seed.adminPassword],
    ["SEED_MANAGER_PASSWORD", config.seed.managerPassword],
    ["SEED_PLAYER_PASSWORD", config.seed.demoPlayerPassword],
  ]);
  if (problems.length) {
    console.warn(`[rjnx:seed] demo seed skipped: ${problems.join("; ")}`);
    return false;
  }
  await seed();
  return true;
}

/**
 * Production bootstrap for an empty database: creates only the super admin
 * account from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD. No sample data.
 */
async function seedInitialAdminIfConfigured(): Promise<boolean> {
  const problems = credentialProblems([["SEED_ADMIN_PASSWORD", config.seed.adminPassword]]);
  if (!process.env.SEED_ADMIN_EMAIL && config.isProduction) problems.push("SEED_ADMIN_EMAIL is not set");
  if (problems.length) {
    console.warn(`[rjnx:seed] initial admin not created: ${problems.join("; ")}`);
    return false;
  }

  const [role] = await db.select({ id: t.roles.id }).from(t.roles).where(sql`${t.roles.key} = 'super_admin'`).limit(1);
  if (!role) {
    console.warn("[rjnx:seed] initial admin not created: super_admin role missing");
    return false;
  }

  const [user] = await db
    .insert(t.users)
    .values({
      email: config.seed.adminEmail.toLowerCase(),
      passwordHash: await hashPassword(config.seed.adminPassword),
      status: "active",
      emailVerifiedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning({ id: t.users.id });
  if (!user) return false;

  await db.insert(t.profiles).values({
    userId: user.id,
    playerId: "RJNX-100001",
    username: "RJNX_Command",
    displayName: "RJNX Command",
    isPublic: true,
    bio: "RJNX GAMING ESPORTS staff account.",
    referralCode: "RJNXRJNX_C",
  });
  await db.insert(t.userRoles).values({ userId: user.id, roleId: role.id, grantedBy: null }).onConflictDoNothing();
  console.log("[rjnx:seed] initial super admin account created");
  return true;
}

/**
 * Idempotent upsert of the role/permission matrix. Safe on every boot: existing
 * grants are preserved and new permissions are attached to their roles.
 */
export async function ensureRolesAndPermissions() {
  for (const permission of PERMISSION_SEEDS) {
    await db
      .insert(t.permissions)
      .values({ key: permission.key, name: permission.name, group: permission.group, description: permission.name })
      .onConflictDoUpdate({ target: t.permissions.key, set: { name: permission.name, group: permission.group } });
  }
  for (const role of ROLE_SEEDS) {
    const [row] = await db
      .insert(t.roles)
      .values({ key: role.key, name: role.name, level: role.level, isStaff: role.isStaff, description: role.description })
      .onConflictDoUpdate({ target: t.roles.key, set: { name: role.name, level: role.level, isStaff: role.isStaff, description: role.description } })
      .returning({ id: t.roles.id });
    for (const key of role.permissions) {
      const [permission] = await db.select({ id: t.permissions.id }).from(t.permissions).where(sql`${t.permissions.key} = ${key}`).limit(1);
      if (!permission) continue;
      await db.insert(t.rolePermissions).values({ roleId: row.id, permissionId: permission.id }).onConflictDoNothing();
    }
  }
}

/** Platform settings that must always exist (insert only when missing). */
export async function ensureBaselineSettings() {
  const defaults: Array<{ key: string; value: unknown; isPublic: boolean }> = [
    { key: "brand", value: { name: config.brand.name, tagline: config.brand.tagline, secondaryTagline: config.brand.secondaryTagline, supportEmail: config.brand.supportEmail, theme: "midnight-violet" }, isPublic: true },
    { key: "demo_mode", value: { enabled: config.seed.demoMode }, isPublic: true },
    { key: "socials", value: { discord: "https://discord.gg/rjnx", telegram: "https://t.me/rjnxesports", instagram: "https://instagram.com/rjnxgamingesports", youtube: "https://youtube.com/@rjnxgamingesports", x: "https://x.com/rjnxesports" }, isPublic: true },
    { key: "support_info", value: { email: config.brand.supportEmail, hours: "24/7 for live events, 09:00-21:00 IST otherwise", responseTargetHours: 24, ticketCategories: ["account", "tournament", "payment", "technical", "report", "other"] }, isPublic: true },
    { key: "maintenance_mode", value: { enabled: false, message: "RJNX GAMING ESPORTS is undergoing scheduled maintenance. Live lobbies are unaffected." }, isPublic: true },
    { key: "registration_defaults", value: { requiresEmailVerification: true, allowWaitlist: true, roomReleaseMinutesBefore: 15, minParticipants: 2, autoApproveUnderPrizePool: 2000 }, isPublic: false },
    { key: "scoring_defaults", value: { placementPoints: { "1": 25, "2": 18, "3": 14, "4": 11, "5": 9, "6": 7, "7": 5, "8": 4 }, killPoint: 1, winBonus: 10, tieBreaker: ["kills", "best_placement", "rating"] }, isPublic: true },
    { key: "payments", value: { enabled: false, note: "Payment module intentionally disabled. Financial records are manual/off-platform until a compliant provider is approved." }, isPublic: true },
    { key: "connected_services", value: { email: config.email.provider, push: config.push.expoEnabled ? "expo" : "disabled", storage: config.storage.backend, supabase: Boolean(config.storage.supabaseUrl), payments: "disabled" }, isPublic: false },
    { key: "android", value: { packageName: config.mobile.packageName, scheme: config.mobile.scheme, minVersion: "1.0.0", latestVersion: "1.1.0", playStoreUrl: null }, isPublic: true },
  ];
  for (const setting of defaults) {
    await db.insert(t.appSettings).values({ key: setting.key, value: setting.value as never, isPublic: setting.isPublic }).onConflictDoNothing();
  }
}

/**
 * Operational demo records (support tickets, financial ledger, prize payouts,
 * match timeline) created once so every admin module shows real, queryable data.
 */
export async function ensureOperationalDemoData() {
  const ticketCount = await db.execute<{ n: string }>(sql`SELECT COUNT(*)::text AS n FROM support_tickets`);
  const userCount = await db.execute<{ n: string }>(sql`SELECT COUNT(*)::text AS n FROM users`);
  if (Number(ticketCount.rows?.[0]?.n ?? 0) > 0 || Number(userCount.rows?.[0]?.n ?? 0) === 0) return;

  const players = await db.select({ id: t.users.id, email: t.users.email, username: t.profiles.username })
    .from(t.users).innerJoin(t.profiles, sql`${t.profiles.userId} = ${t.users.id}`).limit(12);
  if (players.length < 3) return;
  const staff = players.find((p) => p.email === config.seed.managerEmail) ?? players[0];
  const admin = players.find((p) => p.email === config.seed.adminEmail) ?? players[0];
  const playerA = players.find((p) => p.username === "GhostMeera") ?? players[4 % players.length];
  const playerB = players.find((p) => p.username === "FrostKabir") ?? players[5 % players.length];

  const tournaments = await db.select({ id: t.tournaments.id, name: t.tournaments.name, code: t.tournaments.tournamentCode }).from(t.tournaments).limit(6);
  const matches = await db.select({ id: t.matches.id, code: t.matches.matchCode, name: t.matches.name, scheduledAt: t.matches.scheduledAt, status: t.matches.status, resultStatus: t.matches.resultStatus }).from(t.matches).limit(6);

  // --- match timeline events for every existing match
  for (const match of matches) {
    const events: Array<{ type: string; title: string; description: string; offsetMinutes: number }> = [
      { type: "scheduled", title: "Fixture created", description: `${match.code} was scheduled by the tournament manager.`, offsetMinutes: -1440 },
      { type: "participants_assigned", title: "Competitors assigned", description: "Slots were seeded from approved registrations.", offsetMinutes: -720 },
    ];
    if (match.status !== "scheduled") {
      events.push({ type: "room_released", title: "Room credentials released", description: "Private room ID and password delivered to approved participants only.", offsetMinutes: -15 });
      events.push({ type: "started", title: "Lobby started", description: "Match went live.", offsetMinutes: 0 });
    }
    if (match.resultStatus === "submitted" || match.resultStatus === "verified" || match.resultStatus === "published") {
      events.push({ type: "result_submitted", title: "Result submitted", description: "A participant submitted the scoreline for verification.", offsetMinutes: 45 });
    }
    if (match.resultStatus === "published") {
      events.push({ type: "verified", title: "Result verified", description: "Referee approved the submission against the evidence.", offsetMinutes: 70 });
      events.push({ type: "published", title: "Result published", description: "Statistics, ranks and achievements recomputed.", offsetMinutes: 75 });
    }
    for (let i = 0; i < events.length; i += 1) {
      await db.insert(t.matchEvents).values({
        matchId: match.id,
        sequence: i + 1,
        type: events[i].type,
        title: events[i].title,
        description: events[i].description,
        actorId: staff.id,
        createdAt: new Date(match.scheduledAt.getTime() + events[i].offsetMinutes * 60_000),
      });
    }
  }

  // --- support tickets
  const ticketDefs: Array<{ code: string; user: { id: string }; subject: string; category: string; priority: string; status: string; messages: Array<[string, boolean]> }> = [
    { code: "RJNX-S-0001", user: playerA, subject: "Room ID never appeared for RJNX-M-0002", category: "tournament", priority: "high", status: "pending_staff", messages: [["I checked in 20 minutes early but the room credentials never loaded on Android.", false], ["Thanks for the report — the organiser released the room at T-15. Please pull to refresh in Match Center; I have re-sent the notification.", true]] },
    { code: "RJNX-S-0002", user: playerB, subject: "Prize payout question for CODM Solo Showdown", category: "payment", priority: "normal", status: "open", messages: [["I placed 1st in the CODM Solo Showdown. When is the prize processed?", false]] },
    { code: "RJNX-S-0003", user: players[6 % players.length], subject: "Cannot verify my email", category: "account", priority: "normal", status: "resolved", messages: [["The verification link says it is invalid.", false], ["A fresh link has been queued to your inbox and the outbox. Please use the newest one.", true], ["Worked, thank you!", false]] },
    { code: "RJNX-S-0004", user: players[7 % players.length], subject: "Suspected emulator in Free Fire lobby", category: "report", priority: "urgent", status: "open", messages: [["Slot 5 was clearly using an emulator in the Bermuda heat, screenshots attached to my result submission.", false]] },
  ];
  for (const def of ticketDefs) {
    const [ticket] = await db.insert(t.supportTickets).values({
      ticketCode: def.code,
      userId: def.user.id,
      subject: def.subject,
      category: def.category,
      priority: def.priority,
      status: def.status,
      assignedTo: def.status === "open" ? null : staff.id,
      relatedTournamentId: tournaments[0]?.id ?? null,
      lastMessageAt: hours(-2),
      closedAt: def.status === "resolved" ? hours(-1) : null,
    }).returning({ id: t.supportTickets.id });

    for (const [body, isStaff] of def.messages) {
      await db.insert(t.ticketMessages).values({ ticketId: ticket.id, authorId: isStaff ? staff.id : def.user.id, isStaff, body });
    }
  }

  // --- financial ledger (manual records, no payment processing)
  const financeDefs = [
    { ref: "RJNX-FIN-0001", type: "prize", user: playerB, amount: 30000, status: "completed", description: "CODM Solo Showdown — 1st place prize", tournament: 3 },
    { ref: "RJNX-FIN-0002", type: "prize", user: players[5 % players.length], amount: 18000, status: "pending", description: "CODM Solo Showdown — 2nd place prize", tournament: 3 },
    { ref: "RJNX-FIN-0003", type: "entry_fee", user: playerA, amount: 0, status: "completed", description: "Savage Cup Season 7 — free entry recorded for reconciliation", tournament: 0 },
    { ref: "RJNX-FIN-0004", type: "refund", user: players[8 % players.length], amount: 5000, status: "completed", description: "Refund — CS2 Night Ops cancelled lobby", tournament: 4 },
    { ref: "RJNX-FIN-0005", type: "adjustment", user: null, amount: 25000, status: "pending", description: "Sponsor top-up for Conquer League prize pool", tournament: 2 },
  ];
  for (const f of financeDefs) {
    await db.insert(t.financialTransactions).values({
      reference: f.ref,
      type: f.type,
      userId: f.user?.id ?? null,
      tournamentId: tournaments[f.tournament]?.id ?? null,
      amount: f.amount,
      currency: "USD",
      status: f.status,
      method: "manual",
      description: f.description,
      recordedBy: admin.id,
      reconciledAt: f.status === "completed" ? hours(-20) : null,
    });
  }

  // --- prize distribution plan for the completed tournament
  const completed = tournaments[3];
  if (completed) {
    const payouts = [
      { place: 1, amount: 30000, userId: playerB.id, status: "paid" },
      { place: 2, amount: 18000, userId: players[5 % players.length].id, status: "approved" },
      { place: 3, amount: 12000, userId: players[6 % players.length].id, status: "scheduled" },
    ];
    for (const payout of payouts) {
      await db.insert(t.prizeDistributions).values({
        tournamentId: completed.id,
        userId: payout.userId,
        place: payout.place,
        amount: payout.amount,
        currency: "USD",
        status: payout.status,
        method: "bank_transfer",
        reference: `RJNX-PRIZE-${completed.code.slice(-4)}-${payout.place}`,
        approvedBy: admin.id,
        paidAt: payout.status === "paid" ? hours(-30) : null,
        notes: "Recorded manually — live payment processing is disabled pending compliance review.",
      });
    }
    await db.update(t.tournaments).set({ winnerUserId: playerB.id, standingsPublishedAt: hours(-30) }).where(sql`${t.tournaments.id} = ${completed.id}`);
  }
}

export async function seed() {
  /* ------------------------- roles & permissions ------------------------- */
  const permissionRows = await db
    .insert(t.permissions)
    .values(PERMISSION_SEEDS.map((p) => ({ key: p.key, name: p.name, group: p.group, description: p.name })))
    .onConflictDoNothing()
    .returning({ id: t.permissions.id, key: t.permissions.key });
  const permissionIdByKey = new Map(permissionRows.map((p) => [p.key, p.id]));

  const roleRows = await db
    .insert(t.roles)
    .values(
      ROLE_SEEDS.map((r) => ({
        key: r.key,
        name: r.name,
        level: r.level,
        isStaff: r.isStaff,
        description: r.description,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: t.roles.id, key: t.roles.key });
  const roleIdByKey = new Map(roleRows.map((r) => [r.key, r.id]));

  const rolePermissionValues: Array<{ roleId: string; permissionId: string }> = [];
  for (const role of ROLE_SEEDS) {
    const roleId = roleIdByKey.get(role.key);
    if (!roleId) continue;
    for (const key of role.permissions) {
      const permissionId = permissionIdByKey.get(key);
      if (permissionId) rolePermissionValues.push({ roleId, permissionId });
    }
  }
  if (rolePermissionValues.length) await db.insert(t.rolePermissions).values(rolePermissionValues).onConflictDoNothing();

  /* -------------------------------- games -------------------------------- */
  const gameDefs = [
    { slug: "bgmi", name: "Battlegrounds Mobile India", shortName: "BGMI", modes: ["solo", "duo", "squad"], maps: ["Erangel", "Miramar", "Sanhok", "Livik"] },
    { slug: "free-fire", name: "Garena Free Fire MAX", shortName: "FF MAX", modes: ["solo", "duo", "squad"], maps: ["Bermuda", "Purgatory", "Kalahari", "Alpine"] },
    { slug: "valorant", name: "Valorant", shortName: "VAL", modes: ["custom", "squad"], maps: ["Ascent", "Bind", "Haven", "Split", "Lotus"] },
    { slug: "cod-mobile", name: "Call of Duty Mobile", shortName: "CODM", modes: ["solo", "duo", "squad"], maps: ["Isolated", "Crash", "Standoff", "Raid"] },
    { slug: "cs2", name: "Counter-Strike 2", shortName: "CS2", modes: ["custom"], maps: ["Mirage", "Inferno", "Nuke", "Anubis"] },
    { slug: "ea-fc", name: "EA Sports FC 26", shortName: "FC26", modes: ["solo"], maps: ["Ultimate Team Arena"] },
  ];
  const gameRows = await db
    .insert(t.games)
    .values(
      gameDefs.map((g, i) => ({
        slug: g.slug,
        name: g.name,
        shortName: g.shortName,
        defaultModes: g.modes,
        defaultMaps: g.maps,
        sortOrder: i,
        accentColor: ["#9b55ff", "#ffb020", "#ff4655", "#22d3ee", "#f59e0b", "#4ade80"][i % 6],
      })),
    )
    .returning({ id: t.games.id, slug: t.games.slug });
  const gameBySlug = new Map(gameRows.map((g) => [g.slug, g.id]));

  /* ------------------------------- accounts ------------------------------ */
  type PersonDef = {
    email: string;
    password: string;
    username: string;
    displayName: string;
    roles: string[];
    ign: string;
    uid: string;
    country: string;
    region: string;
    game: string;
  };

  const people: PersonDef[] = [
    { email: config.seed.adminEmail, password: config.seed.adminPassword, username: "RJNX_Command", displayName: "RJNX Command", roles: ["super_admin"], ign: "RJNX_Admin", uid: "0", country: "India", region: "South Asia", game: "bgmi" },
    { email: "ops@rjnxgamingesports.com", password: config.seed.adminPassword, username: "RJNX_Ops", displayName: "Ops Lead", roles: ["admin"], ign: "RJNX_Ops", uid: "0", country: "India", region: "South Asia", game: "valorant" },
    { email: "mod@rjnxgamingesports.com", password: config.seed.managerPassword, username: "RJNX_Referee", displayName: "Match Referee", roles: ["moderator"], ign: "RJNX_Ref", uid: "0", country: "India", region: "South Asia", game: "free-fire" },
    { email: config.seed.managerEmail, password: config.seed.managerPassword, username: "RJNX_Manager", displayName: "Tournament Manager", roles: ["tournament_manager"], ign: "RJNX_TM", uid: "0", country: "India", region: "South Asia", game: "cod-mobile" },
    { email: config.seed.demoPlayerEmail, password: config.seed.demoPlayerPassword, username: "SavageKing", displayName: "Arjun Verma", roles: ["player"], ign: "SavageKing", uid: "5120098471", country: "India", region: "South Asia", game: "bgmi" },
    { email: "neon.rahul@rjnx.gg", password: config.seed.demoPlayerPassword, username: "NeonRahul", displayName: "Rahul Nair", roles: ["player"], ign: "NeonRahul", uid: "5120114455", country: "India", region: "South Asia", game: "bgmi" },
    { email: "ayaan.storm@rjnx.gg", password: config.seed.demoPlayerPassword, username: "StormAyaan", displayName: "Ayaan Khan", roles: ["player"], ign: "StormAyaan", uid: "5120339912", country: "Pakistan", region: "South Asia", game: "free-fire" },
    { email: "meera.ghost@rjnx.gg", password: config.seed.demoPlayerPassword, username: "GhostMeera", displayName: "Meera Iyer", roles: ["player"], ign: "GhostMeera", uid: "5120778231", country: "India", region: "South Asia", game: "valorant" },
    { email: "kabir.frost@rjnx.gg", password: config.seed.demoPlayerPassword, username: "FrostKabir", displayName: "Kabir Shah", roles: ["player"], ign: "FrostKabir", uid: "5120991102", country: "UAE", region: "MENA", game: "cod-mobile" },
    { email: "sara.viper@rjnx.gg", password: config.seed.demoPlayerPassword, username: "ViperSara", displayName: "Sara D'Souza", roles: ["player"], ign: "ViperSara", uid: "5121004587", country: "India", region: "South Asia", game: "free-fire" },
    { email: "dev.titan@rjnx.gg", password: config.seed.demoPlayerPassword, username: "TitanDev", displayName: "Dev Patel", roles: ["player"], ign: "TitanDev", uid: "5121220044", country: "India", region: "South Asia", game: "bgmi" },
    { email: "riya.blaze@rjnx.gg", password: config.seed.demoPlayerPassword, username: "BlazeRiya", displayName: "Riya Menon", roles: ["player"], ign: "BlazeRiya", uid: "5121338890", country: "India", region: "South Asia", game: "valorant" },
    { email: "arman.havoc@rjnx.gg", password: config.seed.demoPlayerPassword, username: "HavocArman", displayName: "Arman Ali", roles: ["player"], ign: "HavocArman", uid: "5121447712", country: "Bangladesh", region: "South Asia", game: "free-fire" },
    { email: "isha.reaper@rjnx.gg", password: config.seed.demoPlayerPassword, username: "ReaperIsha", displayName: "Isha Kapoor", roles: ["player"], ign: "ReaperIsha", uid: "5121559923", country: "India", region: "South Asia", game: "cod-mobile" },
    { email: "vikram.ace@rjnx.gg", password: config.seed.demoPlayerPassword, username: "AceVikram", displayName: "Vikram Rao", roles: ["player"], ign: "AceVikram", uid: "5121660014", country: "India", region: "South Asia", game: "bgmi" },
    { email: "tara.nova@rjnx.gg", password: config.seed.demoPlayerPassword, username: "NovaTara", displayName: "Tara Bose", roles: ["player"], ign: "NovaTara", uid: "5121771125", country: "India", region: "South Asia", game: "valorant" },
    { email: "imran.wolf@rjnx.gg", password: config.seed.demoPlayerPassword, username: "WolfImran", displayName: "Imran Qureshi", roles: ["player"], ign: "WolfImran", uid: "5121882236", country: "Pakistan", region: "South Asia", game: "free-fire" },
    { email: "nisha.fang@rjnx.gg", password: config.seed.demoPlayerPassword, username: "FangNisha", displayName: "Nisha Rawat", roles: ["player"], ign: "FangNisha", uid: "5121993347", country: "India", region: "South Asia", game: "bgmi" },
  ];

  const userIds = new Map<string, string>();
  const playerIds: string[] = [];
  for (let i = 0; i < people.length; i += 1) {
    const person = people[i];
    const passwordHash = await hashPassword(person.password);
    const [user] = await db
      .insert(t.users)
      .values({
        email: person.email.toLowerCase(),
        passwordHash,
        status: "active",
        emailVerifiedAt: new Date(),
        lastLoginAt: hours(-2),
      })
      .returning({ id: t.users.id });

    const playerId = `RJNX-${String(100001 + i)}`;
    await db.insert(t.profiles).values({
      userId: user.id,
      playerId,
      username: person.username,
      displayName: person.displayName,
      inGameName: person.ign,
      gameUid: person.uid === "0" ? null : person.uid,
      favoriteGameId: gameBySlug.get(person.game) ?? null,
      country: person.country,
      region: person.region,
      bio: person.roles.includes("player") ? "Competitive grinder. BE SAVAGE. NOT AVERAGE." : "RJNX GAMING ESPORTS staff account.",
      isPublic: true,
      referralCode: `RJNX${person.username.slice(0, 6).toUpperCase()}`,
    });

    for (const roleKey of person.roles) {
      const roleId = roleIdByKey.get(roleKey);
      if (roleId) await db.insert(t.userRoles).values({ userId: user.id, roleId, grantedBy: null }).onConflictDoNothing();
    }

    userIds.set(person.username, user.id);
    if (person.roles.includes("player")) playerIds.push(user.id);
  }

  const uid = (username: string) => userIds.get(username) ?? "";

  /* --------------------------------- teams -------------------------------- */
  const teamDefs = [
    { code: "RJNX-TEAM-0001", name: "Savage Legion", tag: "SVGL", captain: "SavageKing", game: "bgmi", country: "India", members: ["SavageKing", "NeonRahul", "TitanDev", "AceVikram"], description: "Four-man Erangel specialists. Aggressive rotations, zero hesitation." },
    { code: "RJNX-TEAM-0002", name: "Neon Reapers", tag: "NRPR", captain: "GhostMeera", game: "valorant", country: "India", members: ["GhostMeera", "BlazeRiya", "NovaTara", "FangNisha"], description: "Tactical shooter squad with a map-pool deeper than the ocean." },
    { code: "RJNX-TEAM-0003", name: "Bermuda Wolves", tag: "WLF", captain: "WolfImran", game: "free-fire", country: "Pakistan", members: ["WolfImran", "StormAyaan", "ViperSara", "HavocArman"], description: "Free Fire MAX rushers from the Bermuda server." },
    { code: "RJNX-TEAM-0004", name: "Frost Syndicate", tag: "FRST", captain: "FrostKabir", game: "cod-mobile", country: "UAE", members: ["FrostKabir", "ReaperIsha"], description: "COD Mobile MP and BR hybrid roster, MENA region." },
  ];

  const teamIds = new Map<string, string>();
  for (const def of teamDefs) {
    const [team] = await db
      .insert(t.teams)
      .values({
        teamCode: def.code,
        name: def.name,
        tag: def.tag,
        description: def.description,
        captainId: uid(def.captain),
        gameId: gameBySlug.get(def.game) ?? null,
        country: def.country,
        region: "South Asia",
      })
      .returning({ id: t.teams.id });
    teamIds.set(def.name, team.id);
    for (const member of def.members) {
      await db.insert(t.teamMembers).values({
        teamId: team.id,
        userId: uid(member),
        role: member === def.captain ? "captain" : "member",
        status: "active",
      });
      await db.update(t.profiles).set({ teamId: team.id }).where(sql`${t.profiles.userId} = ${uid(member)}`);
    }
  }

  /* ------------------------------- tournaments ---------------------------- */
  type TDef = {
    code: string;
    slug: string;
    name: string;
    game: string;
    mode: "solo" | "duo" | "squad" | "custom";
    teamSize: number;
    map: string;
    status: string;
    starts: Date;
    regOpen: Date;
    regClose: Date;
    max: number;
    prize: number;
    featured: boolean;
    summary: string;
  };
  const tournamentDefs: TDef[] = [
    { code: "RJNX-T-0001", slug: "savage-cup-season-7", name: "RJNX Savage Cup — Season 7", game: "bgmi", mode: "squad", teamSize: 4, map: "Erangel", status: "registration_open", starts: days(4), regOpen: hours(-48), regClose: days(3), max: 100, prize: 2500, featured: true, summary: "Flagship squad showdown. 25 four-man squads, three matches, one conqueror." },
    { code: "RJNX-T-0002", slug: "free-fire-blitz-48", name: "Free Fire Blitz 48", game: "free-fire", mode: "duo", teamSize: 2, map: "Bermuda", status: "registration_open", starts: hours(30), regOpen: hours(-72), regClose: hours(20), max: 48, prize: 800, featured: true, summary: "Free-entry duo blitz. Fast rotations, hot drops, instant bragging rights." },
    { code: "RJNX-T-0003", slug: "conquer-league-valorant", name: "Conquer League — Valorant", game: "valorant", mode: "custom", teamSize: 5, map: "Ascent", status: "published", starts: days(12), regOpen: days(2), regClose: days(10), max: 32, prize: 5000, featured: true, summary: "Best-of-three 5v5 league with referees on voice comms." },
    { code: "RJNX-T-0004", slug: "solo-showdown-codm", name: "CODM Solo Showdown", game: "cod-mobile", mode: "solo", teamSize: 1, map: "Isolated", status: "completed", starts: days(-6), regOpen: days(-14), regClose: days(-7), max: 50, prize: 600, featured: false, summary: "BR solo ladder — completed and archived with verified results." },
    { code: "RJNX-T-0005", slug: "cs2-night-ops", name: "CS2 Night Ops", game: "cs2", mode: "custom", teamSize: 5, map: "Mirage", status: "registration_closed", starts: hours(6), regOpen: days(-10), regClose: hours(-6), max: 16, prize: 1200, featured: false, summary: "Registration closed. Bracket released, matches start tonight." },
    { code: "RJNX-T-0006", slug: "fc26-arena-kings", name: "FC26 Arena Kings", game: "ea-fc", mode: "solo", teamSize: 1, map: "Ultimate Team Arena", status: "archived", starts: days(-40), regOpen: days(-50), regClose: days(-42), max: 32, prize: 300, featured: false, summary: "Archived 1v1 football esports ladder." },
  ];

  const tournamentIds = new Map<string, string>();
  const adminId = uid("RJNX_Command");
  const managerId = uid("RJNX_Manager");

  for (const def of tournamentDefs) {
    const [row] = await db
      .insert(t.tournaments)
      .values({
        tournamentCode: def.code,
        slug: def.slug,
        name: def.name,
        gameId: gameBySlug.get(def.game)!,
        mode: def.mode,
        teamSize: def.teamSize,
        mapName: def.map,
        summary: def.summary,
        description: `${def.summary}\n\nRJNX GAMING ESPORTS runs every lobby with referee supervision, anti-cheat review and verified result publishing. Prize payouts are handled off-platform by the operations team within 72 hours of result publication.`,
        rules:
          "1. Room ID and password are released 15 minutes before the scheduled start.\n" +
          "2. Screenshots of the final scoreboard are mandatory for every result submission.\n" +
          "3. Teaming, hacking, emulators on mobile lobbies and smurfing mean permanent bans.\n" +
          "4. Be online 10 minutes early. No-shows forfeit the match.\n" +
          "5. Disputes must be filed within 2 hours of result publication.\n" +
          "6. Referee decisions are final. BE SAVAGE. NOT AVERAGE.",
        entryRequirements: def.mode === "solo" ? "Any verified RJNX account" : `Registered ${def.mode} roster of ${def.teamSize}`,
        entryFee: 0,
        prizePool: def.prize,
        prizeBreakdown: [
          { place: 1, amount: Math.round(def.prize * 0.5), note: "Champion" },
          { place: 2, amount: Math.round(def.prize * 0.3), note: "Runner-up" },
          { place: 3, amount: Math.round(def.prize * 0.2), note: "Third place" },
        ],
        region: "South Asia",
        format: def.mode === "solo" ? "points_league" : "single_elimination",
        startsAt: def.starts,
        endsAt: new Date(def.starts.getTime() + 6 * 3600_000),
        registrationOpensAt: def.regOpen,
        registrationClosesAt: def.regClose,
        maxParticipants: def.max,
        status: def.status,
        isFeatured: def.featured,
        requiresApproval: def.prize > 2000,
        allowWaitlist: true,
        createdBy: managerId,
      })
      .returning({ id: t.tournaments.id });
    tournamentIds.set(def.code, row.id);
  }

  /* ------------------------------ registrations --------------------------- */
  const registrationPlan: Array<[string, string[], string]> = [
    ["RJNX-T-0001", ["SavageKing", "NeonRahul", "TitanDev", "AceVikram", "FangNisha"], "approved"],
    ["RJNX-T-0002", ["StormAyaan", "ViperSara", "WolfImran", "HavocArman"], "approved"],
    ["RJNX-T-0002", ["ReaperIsha"], "pending"],
    ["RJNX-T-0003", ["GhostMeera", "BlazeRiya", "NovaTara"], "pending"],
    ["RJNX-T-0004", ["FrostKabir", "ReaperIsha", "SavageKing", "NeonRahul", "TitanDev", "AceVikram", "Vikram", "HavocArman"], "approved"],
    ["RJNX-T-0005", ["GhostMeera", "BlazeRiya"], "approved"],
  ];
  for (const [code, usernames, status] of registrationPlan) {
    const tournamentId = tournamentIds.get(code);
    if (!tournamentId) continue;
    for (const username of usernames) {
      const userId = userIds.get(username);
      if (!userId) continue;
      await db
        .insert(t.tournamentRegistrations)
        .values({
          tournamentId,
          userId,
          status,
          ign: username,
          reviewedBy: status === "approved" ? adminId : null,
          reviewedAt: status === "approved" ? hours(-20) : null,
        })
        .onConflictDoNothing();
    }
  }

  /* -------------------------------- matches ------------------------------- */
  const matchDefs = [
    { code: "RJNX-M-0001", tournament: "RJNX-T-0004", name: "CODM Solo Showdown — Grand Final", stage: "final", status: "completed", resultStatus: "published", scheduled: days(-6), map: "Isolated", mode: "solo", roomReleased: true },
    { code: "RJNX-M-0002", tournament: "RJNX-T-0005", name: "CS2 Night Ops — Semifinal A", stage: "semifinal", status: "live", resultStatus: "none", scheduled: hours(1), map: "Mirage", mode: "custom", roomReleased: true },
    { code: "RJNX-M-0003", tournament: "RJNX-T-0001", name: "Savage Cup S7 — Match 1", stage: "group", status: "scheduled", resultStatus: "none", scheduled: days(4), map: "Erangel", mode: "squad", roomReleased: false },
    { code: "RJNX-M-0004", tournament: "RJNX-T-0002", name: "Free Fire Blitz 48 — Heat 1", stage: "group", status: "scheduled", resultStatus: "none", scheduled: hours(30), map: "Bermuda", mode: "duo", roomReleased: false },
  ];

  const matchIds = new Map<string, string>();
  for (const def of matchDefs) {
    const tournamentId = tournamentIds.get(def.tournament) ?? null;
    const gameRow = tournamentDefs.find((x) => x.code === def.tournament);
    const [match] = await db
      .insert(t.matches)
      .values({
        matchCode: def.code,
        tournamentId,
        gameId: gameBySlug.get(gameRow?.game ?? "bgmi") ?? null,
        name: def.name,
        stage: def.stage as "final",
        round: 1,
        mode: def.mode as "solo",
        mapName: def.map,
        scheduledAt: def.scheduled,
        startedAt: def.status === "live" || def.status === "completed" ? def.scheduled : null,
        completedAt: def.status === "completed" ? new Date(def.scheduled.getTime() + 3600_000) : null,
        roomName: `RJNX ${def.code}`,
        roomId: def.roomReleased ? `8842${def.code.slice(-4)}` : null,
        roomPassword: def.roomReleased ? "RJNX-SAVAGE" : null,
        roomReleasedAt: def.roomReleased ? new Date(def.scheduled.getTime() - 900_000) : null,
        roomReleasedBy: def.roomReleased ? adminId : null,
        status: def.status as "completed",
        resultStatus: def.resultStatus as "published",
        maxParticipants: def.mode === "solo" ? 16 : 8,
        createdBy: managerId,
      })
      .returning({ id: t.matches.id });
    matchIds.set(def.code, match.id);
  }

  /* ---------------------------- match participants ------------------------ */
  const finalLineup: Array<[string, number, number, number]> = [
    // [username, score, kills, placement]
    ["FrostKabir", 42, 11, 1],
    ["ReaperIsha", 38, 9, 2],
    ["SavageKing", 31, 8, 3],
    ["NeonRahul", 27, 6, 4],
    ["TitanDev", 22, 5, 5],
    ["AceVikram", 18, 4, 6],
    ["HavocArman", 12, 3, 7],
    ["FangNisha", 9, 2, 8],
  ];
  const finalMatchId = matchIds.get("RJNX-M-0001")!;
  for (const [username, score, kills, placement] of finalLineup) {
    await db.insert(t.matchParticipants).values({
      matchId: finalMatchId,
      userId: uid(username),
      slot: placement,
      seed: placement,
      ign: username,
      status: "confirmed",
      score,
      kills,
      placement,
    });
  }

  const semifinalLineup = ["GhostMeera", "BlazeRiya", "NovaTara", "FangNisha", "StormAyaan", "WolfImran"];
  const semifinalMatchId = matchIds.get("RJNX-M-0002")!;
  for (let i = 0; i < semifinalLineup.length; i += 1) {
    await db.insert(t.matchParticipants).values({
      matchId: semifinalMatchId,
      userId: uid(semifinalLineup[i]),
      slot: i + 1,
      seed: i + 1,
      ign: semifinalLineup[i],
      status: "confirmed",
    });
  }

  const squadMatchId = matchIds.get("RJNX-M-0003")!;
  const squadTeams = ["Savage Legion", "Bermuda Wolves", "Frost Syndicate"];
  for (let i = 0; i < squadTeams.length; i += 1) {
    await db.insert(t.matchParticipants).values({
      matchId: squadMatchId,
      teamId: teamIds.get(squadTeams[i]) ?? null,
      slot: i + 1,
      seed: i + 1,
      ign: squadTeams[i],
      status: "confirmed",
    });
  }

  /* --------------------------- published results -------------------------- */
  const [finalResult] = await db
    .insert(t.matchResults)
    .values({
      matchId: finalMatchId,
      submittedBy: uid("RJNX_Manager"),
      submittedAs: "manager",
      winnerUserId: uid("FrostKabir"),
      scores: finalLineup.map(([username, score, kills, placement]) => ({
        slot: placement,
        userId: uid(username),
        score,
        kills,
        placement,
      })),
      summary: "FrostKabir closes the Grand Final with 11 kills and a clutch 1v2 in the final circle.",
      status: "published",
      isCurrent: true,
      evidenceCount: 0,
      reviewedBy: uid("RJNX_Referee"),
      reviewedAt: days(-6),
      reviewNotes: "Scoreboard screenshots matched referee logs. Verified.",
      publishedAt: days(-6),
    })
    .returning({ id: t.matchResults.id });

  await db.insert(t.resultRevisions).values([
    { resultId: finalResult.id, revisionNumber: 1, action: "submitted", actorId: uid("RJNX_Manager"), notes: "Submitted by tournament manager", payload: { source: "seed" } },
    { resultId: finalResult.id, revisionNumber: 2, action: "verified", actorId: uid("RJNX_Referee"), notes: "Evidence reviewed and matched", payload: {} },
    { resultId: finalResult.id, revisionNumber: 3, action: "published", actorId: uid("RJNX_Command"), notes: "Published to leaderboard", payload: {} },
  ]);

  // A submitted-but-unverified result so the admin verification queue is real.
  const pendingResultId = matchIds.get("RJNX-M-0002")!;
  const [pendingResult] = await db
    .insert(t.matchResults)
    .values({
      matchId: pendingResultId,
      submittedBy: uid("GhostMeera"),
      submittedAs: "player",
      winnerUserId: uid("GhostMeera"),
      scores: [
        { slot: 1, userId: uid("GhostMeera"), score: 13, kills: 22, placement: 1 },
        { slot: 2, userId: uid("StormAyaan"), score: 9, kills: 15, placement: 2 },
      ],
      summary: "Semifinal A — Neon Reapers closed 13-9 on Mirage.",
      status: "submitted",
      isCurrent: true,
      evidenceCount: 0,
    })
    .returning({ id: t.matchResults.id });
  await db.insert(t.resultRevisions).values({
    resultId: pendingResult.id,
    revisionNumber: 1,
    action: "submitted",
    actorId: uid("GhostMeera"),
    notes: "Awaiting referee verification",
    payload: {},
  });
  await db.update(t.matches).set({ resultStatus: "submitted" }).where(sql`${t.matches.id} = ${pendingResultId}`);

  /* ------------------------------ achievements ---------------------------- */
  const achievementRows = await db
    .insert(t.achievements)
    .values(
      ACHIEVEMENT_SEEDS.map((a, i) => ({
        key: a.key,
        name: a.name,
        description: a.description,
        icon: a.icon,
        tier: a.tier,
        points: a.points,
        criteria: a.criteria,
        sortOrder: i,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: t.achievements.id });
  if (achievementRows.length === 0) {
    await db.insert(t.achievements).values(
      ACHIEVEMENT_SEEDS.map((a, i) => ({
        key: a.key,
        name: a.name,
        description: a.description,
        icon: a.icon,
        tier: a.tier,
        points: a.points,
        criteria: a.criteria,
        sortOrder: i,
      })),
    ).onConflictDoNothing();
  }

  // Recompute every aggregate from the published result above (real data).
  await recalcAll();
  for (const playerId of playerIds) await evaluateAchievements(playerId);

  /* -------------------------------- content ------------------------------- */
  await db.insert(t.news).values([
    {
      slug: "savage-cup-season-7-opens-registration",
      title: "Savage Cup Season 7 opens registration with a $2,500 prize pool",
      excerpt: "25 squads, three Erangel matches and a referee on every lobby. Registration closes 24 hours before drop.",
      body: "RJNX GAMING ESPORTS opens registration today for Savage Cup Season 7, the flagship BGMI squad event of the season.\n\nThe field is capped at 25 four-man squads. Every lobby is supervised by a referee, results must be submitted with scoreboard screenshots, and the leaderboard only moves once a result is verified and published.\n\nPrize pool: $2,500 split 50/30/20 across the top three squads. Entry is free — BE SAVAGE. NOT AVERAGE.",
      authorName: "RJNX Media",
      tags: ["bgmi", "savage cup", "registration"],
      gameId: gameBySlug.get("bgmi") ?? null,
      status: "published",
      views: 1284,
      publishedAt: hours(-30),
    },
    {
      slug: "result-verification-how-referees-keep-rjnx-clean",
      title: "How RJNX referees keep the leaderboard clean",
      excerpt: "Submission, evidence review, verification, publication — the four-stage pipeline behind every ranked point.",
      body: "Nobody likes a leaderboard full of made-up scores. Here is exactly how a result becomes official on RJNX.\n\nStage 1 — a participant or tournament manager submits the scoreline with screenshot evidence.\nStage 2 — a moderator or referee reviews the evidence against lobby logs.\nStage 3 — the result is verified or rejected with written notes, and every step is stored in an immutable revision history.\nStage 4 — publication recomputes player and team statistics, rebuilds global ranks and evaluates achievements.\n\nPrivate room credentials are never exposed publicly: they are released by staff and visible only to approved participants.",
      authorName: "RJNX Integrity Team",
      tags: ["integrity", "results", "referees"],
      status: "published",
      views: 842,
      publishedAt: hours(-72),
    },
    {
      slug: "conquer-league-valorant-announced",
      title: "Conquer League: a $5,000 Valorant league lands next month",
      excerpt: "Best-of-three, five-map pool, staffed voice comms. Registration opens in 48 hours.",
      body: "The Conquer League brings a structured Valorant circuit to RJNX GAMING ESPORTS with a $5,000 pool, best-of-three series and a five map pool (Ascent, Bind, Haven, Split, Lotus).\n\n32 teams will be seeded from verified RJNX ratings. Registration opens 48 hours from this announcement and requires staff approval.",
      authorName: "RJNX Media",
      tags: ["valorant", "conquer league"],
      gameId: gameBySlug.get("valorant") ?? null,
      status: "published",
      views: 611,
      publishedAt: hours(-8),
    },
    {
      slug: "android-app-launch",
      title: "The RJNX GAMING ESPORTS Android app is live",
      excerpt: "Tournaments, match rooms, team management and push notifications in your pocket.",
      body: "Our native Android application ships with the same hardened backend as the website: session based auth, role checked APIs, private room credential delivery and Expo push notifications for match reminders, room releases and result updates.\n\nPackage name com.rjnxgamingesports.app. Deep links use the rjnxesports:// scheme.",
      authorName: "RJNX Product",
      tags: ["android", "product"],
      status: "published",
      views: 2210,
      publishedAt: hours(-5),
    },
  ]);

  await db.insert(t.announcements).values([
    { title: "Savage Cup Season 7 registration is open", body: "25 squad slots, free entry, $2,500 pool. Registration closes 24h before drop — do not wait for the last lobby.", category: "tournament", priority: "high", audience: "all", isPinned: true, status: "published", authorId: adminId, publishedAt: hours(-30), notifyUsers: true },
    { title: "Scheduled platform maintenance", body: "Match APIs will be briefly unavailable on Sunday 03:00–03:30 IST for database maintenance. Live lobbies are unaffected.", category: "maintenance", priority: "normal", audience: "all", isPinned: false, status: "published", authorId: uid("RJNX_Ops"), publishedAt: hours(-12) },
    { title: "New anti-cheat policy in effect", body: "Emulator detection, smurfing and teaming now carry permanent account bans and forfeiture of prize eligibility.", category: "integrity", priority: "critical", audience: "players", isPinned: true, status: "published", authorId: uid("RJNX_Referee"), publishedAt: hours(-60) },
  ]);

  await db.insert(t.banners).values([
    { title: "SAVAGE CUP — SEASON 7", subtitle: "$2,500 prize pool · 25 squads · Free entry", linkUrl: "/tournaments", ctaLabel: "Register now", position: 0, isActive: true },
    { title: "BE SAVAGE. NOT AVERAGE.", subtitle: "Ranked ladders, verified results and real prizes across six titles.", linkUrl: "/leaderboard", ctaLabel: "View leaderboard", position: 1, isActive: true },
  ]);

  await db.insert(t.faqs).values([
    { question: "Is entry free?", answer: "Every RJNX tournament listed with a $0 entry fee is free. Paid events are clearly marked and, where enabled, handled through a separate compliant payment module.", category: "registration", sortOrder: 0 },
    { question: "When do I get the room ID and password?", answer: "Staff release room credentials 15 minutes before the scheduled start. They appear in Match Center only for approved participants — never on public pages.", category: "matches", sortOrder: 1 },
    { question: "How are results verified?", answer: "Submit your scoreline with a scoreboard screenshot. A referee reviews the evidence, verifies or rejects it, and only published results move the leaderboard.", category: "results", sortOrder: 2 },
    { question: "How is my rating calculated?", answer: "Rating starts at 1000 and moves +25 per verified win and -20 per verified loss across published matches. Global rank is rebuilt from rating after every publication.", category: "ranking", sortOrder: 3 },
    { question: "Can I play for a team and solo?", answer: "Yes. Solo events accept individual registration; squad and duo events require a roster. You can only represent one team at a time.", category: "teams", sortOrder: 4 },
  ]);

  await db.insert(t.pages).values([
    { slug: "about", title: "About RJNX GAMING ESPORTS", body: "RJNX GAMING ESPORTS is a competitive gaming ecosystem built for mobile and PC fighters who want fair lobbies, verified results and real prizes.\n\nWe run tournaments across BGMI, Free Fire MAX, Valorant, Call of Duty Mobile, Counter-Strike 2 and EA Sports FC. Every result passes through a four stage verification pipeline, every staff action is audited, and every leaderboard position is earned.\n\nPLAY. COMPETE. CONQUER.\nBE SAVAGE. NOT AVERAGE.", status: "published" },
    { slug: "rules", title: "Competition Rules", body: "1. Register with your real in-game name and UID. Mismatched IDs are disqualified.\n2. Join the room within 10 minutes of credential release.\n3. No emulators in mobile lobbies, no third party overlays, no teaming.\n4. Submit results with a full scoreboard screenshot within 30 minutes of match end.\n5. Disputes must be filed within 2 hours of publication.\n6. Toxic behaviour in lobby chat or voice comms is a bannable offence.\n7. Prize eligibility requires a verified email and a clean disciplinary record.\n8. Referee decisions are final.", status: "published" },
    { slug: "privacy", title: "Privacy Policy", body: "We store the minimum data required to run competitions: account credentials (hashed with scrypt), profile identifiers, match records and audit logs.\n\nPrivate match room credentials and result evidence are never exposed through public APIs. Evidence is streamed only to authorised participants and staff.\n\nWe never sell personal data. You can request export or deletion by contacting the support address in the footer.", status: "published" },
    { slug: "terms", title: "Terms & Conditions", body: "By creating an account you agree to compete fairly, submit truthful results and respect other competitors.\n\nRJNX GAMING ESPORTS does not operate gambling, wagering or real-money betting features. Prize pools are awarded at the discretion of the operations team to eligible verified winners.\n\nAccounts may be suspended for cheating, smurfing, harassment or result manipulation. Appeals are handled by the integrity team.", status: "published" },
    { slug: "contact", title: "Contact & Support", body: "Support: support@rjnxgamingesports.com\nPress: press@rjnxgamingesports.com\nIntegrity reports: integrity@rjnxgamingesports.com\n\nResponse target: 24 hours on weekdays, 48 hours on weekends.", status: "published" },
  ]);

  const existingSettings = new Set((await db.select({ key: t.appSettings.key }).from(t.appSettings)).map((r) => r.key));
  const settingRows = [
    { key: "brand", value: { name: config.brand.name, tagline: config.brand.tagline, secondaryTagline: config.brand.secondaryTagline, supportEmail: config.brand.supportEmail }, isPublic: true },
    { key: "demo_mode", value: { enabled: config.seed.demoMode }, isPublic: true },
    { key: "socials", value: { instagram: "https://instagram.com/rjnxgamingesports", youtube: "https://youtube.com/@rjnxgamingesports", discord: "https://discord.gg/rjnx", x: "https://x.com/rjnxesports" }, isPublic: true },
    { key: "registration_defaults", value: { requiresEmailVerification: true, allowWaitlist: true, roomReleaseMinutesBefore: 15 }, isPublic: false },
    { key: "payments", value: { enabled: false, note: "Payment module is intentionally disabled pending a compliant, separately approved implementation." }, isPublic: true },
    { key: "android", value: { packageName: config.mobile.packageName, scheme: config.mobile.scheme, minVersion: "1.0.0", latestVersion: "1.0.0", playStoreUrl: null }, isPublic: true },
  ];
  const missing = settingRows.filter((row) => !existingSettings.has(row.key));
  if (missing.length) await db.insert(t.appSettings).values(missing.map((row) => ({ key: row.key, value: row.value as never, isPublic: row.isPublic })));

  for (const playerId of playerIds.slice(0, 6)) {
    await db.insert(t.notifications).values({
      userId: playerId,
      type: "tournament_announcement",
      title: "Savage Cup Season 7 registration is open",
      body: "Free entry, $2,500 pool, 25 squad slots. Secure your place before registration closes.",
      link: "/tournaments",
      channel: "push",
      pushStatus: "skipped",
    });
  }
}
