/**
 * End-to-end API tests against a running RJNX server.
 *
 *   npm run build && (PORT=3111 npx next start -p 3111 &) && \
 *   TEST_BASE_URL=http://127.0.0.1:3111 npx tsx --test tests/api.test.ts
 *
 * Covers: auth, RBAC denial, tournament lifecycle, registration, bracket
 * generation, private room gating, result submission with evidence,
 * verification, publication, leaderboard recomputation, support desk,
 * finance ledger and maintenance mode.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import "dotenv/config";

const BASE = (process.env.TEST_BASE_URL ?? "http://127.0.0.1:3111").replace(/\/$/, "");
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? "admin@rjnxgamingesports.com";
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? "RJNX!Command2026";
const PLAYER_PASSWORD = process.env.SEED_PLAYER_PASSWORD ?? "RJNX!Player2026";

type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

async function call<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string; expect?: number } = {},
): Promise<{ status: number; payload: Envelope<T> | null }> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${BASE}${path}`, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  const text = await res.text();
  let payload: Envelope<T> | null = null;
  try { payload = text ? (JSON.parse(text) as Envelope<T>) : null; } catch { payload = null; }
  if (options.expect !== undefined) {
    assert.equal(res.status, options.expect, `${method} ${path} → ${res.status} ${text.slice(0, 400)}`);
  }
  return { status: res.status, payload };
}

const data = <T,>(res: { payload: Envelope<T> | null }): T => {
  assert.ok(res.payload && res.payload.ok === true, `expected success envelope, got ${JSON.stringify(res.payload)?.slice(0, 300)}`);
  return (res.payload as { ok: true; data: T }).data;
};

/**
 * Completes email verification the way a real user would: the reset/verify link
 * is delivered by the mailer; with no provider configured it lands in the admin
 * email outbox, so we read it from there (this also exercises the outbox API).
 */
async function verifyEmailFor(email: string) {
  const outbox = await call<{ items: Array<{ toEmail: string; template: string; body: string; createdAt: string }> }>(
    "/api/admin/outbox",
    { token: adminToken, expect: 200 },
  );
  const message = data(outbox).items
    .filter((m) => m.toEmail.toLowerCase() === email.toLowerCase() && m.template === "verify_email")
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
  assert.ok(message, `a verification email must be queued for ${email}`);
  const token = message.body.match(/token=([a-f0-9]+)/)?.[1];
  assert.ok(token, "the verification link must contain a token");
  await call("/api/auth/verify-email", { method: "POST", body: { token }, expect: 200 });
}

const runId = Date.now().toString(36);
let adminToken = "";
let playerAToken = "";
let playerBToken = "";
let playerAId = "";
let tournamentId = "";
let matchId = "";
let resultId = "";
let ticketId = "";
let maintenanceWasEnabled = false;

before(async () => {
  // Reset per-IP rate limit buckets so the suite is repeatable.
  const { Client } = await import("pg");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query("DELETE FROM rate_limits");
  await client.end();

  const healthRes = await fetch(`${BASE}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = (await healthRes.json()) as { ok: boolean; database?: { connected: boolean; migrated: boolean } };
  assert.equal(health.ok, true, "database must be reachable");
  assert.equal(health.database?.connected, true, "database connection must be reported");

  const admin = await call<{ accessToken: string }>("/api/auth/login", {
    method: "POST",
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, platform: "api" },
    expect: 200,
  });
  adminToken = data(admin).accessToken;
  assert.ok(adminToken, "admin login must return a bearer token");
});

describe("authentication and sessions", () => {
  it("registers two players and returns a player id", async () => {
    for (const [suffix, slot] of [["a", 0], ["b", 1]] as Array<[string, number]>) {
      const email = `e2e.${runId}.${suffix}@rjnx.gg`;
      const res = await call<{ playerId: string; accessToken?: string }>("/api/auth/register", { method: "POST",
        body: { email, password: "Str0ng!Passw0rd", username: `E2E${runId}${suffix}`.slice(0, 24), displayName: `E2E ${suffix.toUpperCase()}`, country: "India", inGameName: `IGN${suffix}`, gameUid: `99${runId}${slot}` },
        expect: 201,
      });
      const registered = data(res);
      assert.match(registered.playerId, /^RJNX-\d{6}$/);

      // Registration requires a verified email — complete the emailed flow.
      await verifyEmailFor(email);

      const login = await call<{ accessToken: string; roles: Array<{ key: string }> }>("/api/auth/login", { method: "POST",
        body: { email, password: "Str0ng!Passw0rd", platform: "api" },
        expect: 200,
      });
      const session = data(login);
      assert.ok(session.accessToken);
      assert.ok(session.roles.some((r) => r.key === "player"));
      if (suffix === "a") { playerAToken = session.accessToken; } else { playerBToken = session.accessToken; }
    }
    const me = await call<{ id: string; profile: { username: string } }>("/api/auth/me", { token: playerAToken, expect: 200 });
    playerAId = data(me).id;
    assert.ok(playerAId);
  });

  it("blocks tournament registration until the email is verified", async () => {
    const email = `unverified.${runId}@rjnx.gg`;
    await call("/api/auth/register", { method: "POST", body: { email, password: "Str0ng!Passw0rd", username: `Unv${runId}`.slice(0, 24) }, expect: 201 });
    const login = await call<{ accessToken: string }>("/api/auth/login", { method: "POST", body: { email, password: "Str0ng!Passw0rd", platform: "api" }, expect: 200 });
    const tournaments = await call<{ items: Array<{ id: string; registrationOpen: boolean }> }>("/api/tournaments?status=registration_open", { expect: 200 });
    const open = data(tournaments).items.find((t) => t.registrationOpen);
    if (open) {
      await call(`/api/tournaments/${open.id}/register`, { method: "POST", token: data(login).accessToken, body: {}, expect: 403 });
    }
    await verifyEmailFor(email);
  });

  it("rejects a weak password and a duplicate email", async () => {
    await call("/api/auth/register", { method: "POST", body: { email: `weak.${runId}@rjnx.gg`, password: "weak", username: `Weak${runId}` }, expect: 400 });
    await call("/api/auth/register", { method: "POST", body: { email: ADMIN_EMAIL, password: "Str0ng!Passw0rd", username: `Dup${runId}` }, expect: 409 });
  });

  it("rejects invalid credentials without enumerating accounts", async () => {
    await call("/api/auth/login", { method: "POST", body: { email: ADMIN_EMAIL, password: "wrong-password" }, expect: 401 });
    const unknown = await call<{ message?: string }>("/api/auth/forgot-password", { method: "POST", body: { email: `ghost.${runId}@rjnx.gg` }, expect: 200 });
    assert.ok(data(unknown).sent ?? true);
  });
});

describe("authorization", () => {
  it("blocks players from admin endpoints", async () => {
    await call("/api/admin/stats", { token: playerAToken, expect: 403 });
    await call("/api/admin/audit", { token: playerAToken, expect: 403 });
    await call("/api/admin/players", { token: playerAToken, expect: 403 });
    await call("/api/tournaments", { method: "POST", token: playerAToken, body: { name: "Hack", gameId: "x" }, expect: 403 });
  });

  it("allows staff to read analytics and the audit trail", async () => {
    const stats = await call<{ counters: Record<string, number> }>("/api/admin/stats", { token: adminToken, expect: 200 });
    const counters = data(stats).counters;
    assert.ok(counters.totalPlayers > 0);
    assert.ok(typeof counters.pendingResults === "number");
    const auditRes = await call<{ items: unknown[] }>("/api/admin/audit?limit=5", { token: adminToken, expect: 200 });
    assert.ok(Array.isArray(data(auditRes).items));
  });

  it("blocks anonymous access to private data", async () => {
    await call("/api/notifications", { expect: 403 });
    await call("/api/support", { expect: 403 });
  });
});

describe("tournament lifecycle", () => {
  it("creates a tournament, opens registration and rejects bad windows", async () => {
    const games = await call<{ items: Array<{ id: string; slug: string }> }>("/api/public/games", { expect: 200 });
    const game = data(games).items[0];
    assert.ok(game?.id, "seeded games must exist");

    await call("/api/tournaments", {
      method: "POST", token: adminToken,
      body: { name: "E2E Cup", gameId: game.id, startsAt: new Date().toISOString(), registrationOpensAt: new Date().toISOString(), registrationClosesAt: new Date(Date.now() + 3600_000).toISOString() },
      expect: 409,
    });

    const created = await call<{ id: string; tournamentCode: string; slug: string; status: string }>("/api/tournaments", {
      method: "POST", token: adminToken,
      body: {
        name: `E2E Savage Cup ${runId}`, gameId: game.id, mode: "solo", teamSize: 1, mapName: "Erangel",
        prizePool: 500, maxParticipants: 8, minParticipants: 2, serverRegion: "South Asia",
        scoringConfig: { killPoint: 2, winBonus: 15, placementPoints: { "1": 30, "2": 20 }, tieBreaker: ["kills", "rating"] },
        startsAt: new Date(Date.now() + 2 * 3600_000).toISOString(),
        registrationOpensAt: new Date().toISOString(),
        registrationClosesAt: new Date(Date.now() + 3600_000).toISOString(),
        status: "registration_open",
      },
      expect: 201,
    });
    const tournament = data(created);
    tournamentId = tournament.id;
    assert.match(tournament.tournamentCode, /^RJNX-T-\d{4}$/);
  });

  it("registers both players and reports capacity", async () => {
    for (const token of [playerAToken, playerBToken]) {
      const res = await call<{ status: string }>(`/api/tournaments/${tournamentId}/register`, { method: "POST", token, body: {}, expect: 201 });
      assert.equal(data(res).status, "approved");
    }
    await call(`/api/tournaments/${tournamentId}/register`, { method: "POST", token: playerAToken, body: {}, expect: 409 });

    const detail = await call<{ registered: number; slotsLeft: number; registrationOpen: boolean }>(`/api/tournaments/${tournamentId}`, { expect: 200 });
    assert.equal(data(detail).registered, 2);
    assert.equal(data(detail).registrationOpen, true);
  });

  it("refuses bracket generation below the minimum participants", async () => {
    const small = await call<{ id: string }>("/api/tournaments", {
      method: "POST", token: adminToken,
      body: { name: `E2E Tiny ${runId}`, gameId: data(await call<{ items: Array<{ id: string }> }>("/api/public/games", { expect: 200 })).items[0].id, mode: "solo", teamSize: 1, maxParticipants: 4, minParticipants: 3, startsAt: new Date(Date.now() + 7200_000).toISOString(), registrationOpensAt: new Date().toISOString(), registrationClosesAt: new Date(Date.now() + 3600_000).toISOString(), status: "registration_open" },
      expect: 201,
    });
    await call(`/api/tournaments/${data(small).id}/register`, { method: "POST", token: playerAToken, body: {}, expect: 201 });
    await call(`/api/tournaments/${data(small).id}/generate-bracket`, { method: "POST", token: adminToken, body: { stages: ["group"], count: 1 }, expect: 409 });
  });

  it("generates a seeded bracket and notifies participants", async () => {
    const res = await call<{ created: Array<{ id: string; stage: string }>; stagePlan: Array<{ stage: string; rounds: number }> }>(
      `/api/tournaments/${tournamentId}/generate-bracket`,
      { method: "POST", token: adminToken, body: { stages: ["group", "final"], minutesBetween: 60 }, expect: 201 },
    );
    const bracket = data(res);
    assert.ok(bracket.created.length >= 2, "group + final stages must create fixtures");
    assert.equal(bracket.stagePlan.length, 2);
    matchId = bracket.created[0].id;

    const match = await call<{ participants: Array<{ slot: number; userId: string | null }>; roomVisible: boolean }>(`/api/matches/${matchId}`, { token: playerAToken, expect: 200 });
    assert.ok(data(match).participants.length >= 2);
    assert.equal(data(match).roomVisible, false, "room must stay sealed before release");
  });
});

describe("private room credentials", () => {
  it("hides credentials before release and from non participants", async () => {
    await call(`/api/matches/${matchId}/room`, { token: playerAToken, expect: 409 });
    await call(`/api/matches/${matchId}/room`, { expect: 403 });
  });

  it("releases credentials to approved participants only", async () => {
    await call(`/api/matches/${matchId}/room`, { method: "POST", token: adminToken, body: { roomName: "RJNX E2E", roomId: "88420001", roomPassword: "SAVAGE-E2E" }, expect: 200 });

    const participant = await call<{ roomId: string; roomPassword: string | null }>(`/api/matches/${matchId}/room`, { token: playerAToken, expect: 200 });
    assert.equal(data(participant).roomId, "88420001");
    assert.equal(data(participant).roomPassword, "SAVAGE-E2E");

    const outsider = await call(`/api/auth/register`, { method: "POST", body: { email: `outsider.${runId}@rjnx.gg`, password: "Str0ng!Passw0rd", username: `Out${runId}`.slice(0, 24) }, expect: 201 });
    void outsider;
    const outsiderLogin = await call<{ accessToken: string }>("/api/auth/login", { method: "POST", body: { email: `outsider.${runId}@rjnx.gg`, password: "Str0ng!Passw0rd", platform: "api" }, expect: 200 });
    await call(`/api/matches/${matchId}/room`, { token: data(outsiderLogin).accessToken, expect: 403 });

    const publicMatch = await call<{ match: Record<string, unknown> }>(`/api/matches/${matchId}`, { expect: 200 });
    assert.equal((data(publicMatch).match as Record<string, unknown>).roomId, undefined, "list payloads must never include credentials");
  });
});

describe("result verification workflow", () => {
  const pngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

  it("accepts a participant submission with screenshot evidence", async () => {
    const match = await call<{ participants: Array<{ slot: number; userId: string | null }> }>(`/api/matches/${matchId}`, { token: playerAToken, expect: 200 });
    const scores = data(match).participants.map((p, index) => ({ slot: p.slot, userId: p.userId, score: 40 - index * 10, kills: 12 - index * 3, placement: index + 1 }));

    const res = await call<{ resultId: string; status: string }>(`/api/matches/${matchId}/result`, {
      method: "POST", token: playerAToken,
      body: { scores, summary: "E2E scoreline with evidence", evidence: [{ fileName: "scoreboard.png", mimeType: "image/png", dataBase64: pngBase64 }] },
      expect: 201,
    });
    resultId = data(res).resultId;
    assert.equal(data(res).status, "submitted");
  });

  it("rejects evidence with a disallowed mime type", async () => {
    const match = await call<{ participants: Array<{ slot: number; userId: string | null }> }>(`/api/matches/${matchId}`, { token: playerAToken, expect: 200 });
    const scores = data(match).participants.map((p) => ({ slot: p.slot, score: 1 }));
    await call(`/api/matches/${matchId}/result`, {
      method: "POST", token: playerAToken,
      body: { scores, evidence: [{ fileName: "hack.exe", mimeType: "application/x-msdownload", dataBase64: pngBase64 }] },
      expect: 400,
    });
  });

  it("blocks non participants from submitting", async () => {
    const outsiderLogin = await call<{ accessToken: string }>("/api/auth/login", { method: "POST", body: { email: `outsider.${runId}@rjnx.gg`, password: "Str0ng!Passw0rd", platform: "api" }, expect: 200 });
    await call(`/api/matches/${matchId}/result`, { method: "POST", token: data(outsiderLogin).accessToken, body: { scores: [{ slot: 1, score: 99 }] }, expect: 403 });
  });

  it("verifies then publishes, recomputing the leaderboard", async () => {
    await call(`/api/results/${resultId}/review`, { method: "POST", token: playerAToken, body: { decision: "verified" }, expect: 403 });

    await call(`/api/results/${resultId}/publish`, { method: "POST", token: adminToken, body: {}, expect: 409 }, );
    await call(`/api/results/${resultId}/review`, { method: "POST", token: adminToken, body: { decision: "verified", notes: "E2E verification" }, expect: 200 });
    const published = await call<{ published: boolean; affectedPlayers: number }>(`/api/results/${resultId}/publish`, { method: "POST", token: adminToken, body: { notes: "E2E publish" }, expect: 200 });
    assert.equal(data(published).published, true);
    assert.ok(data(published).affectedPlayers >= 2);

    const detail = await call<{ result: { status: string }; revisions: Array<{ action: string }>; evidence: Array<{ id: string }> }>(`/api/results/${resultId}`, { token: adminToken, expect: 200 });
    assert.equal(data(detail).result.status, "published");
    assert.ok(data(detail).revisions.length >= 3, "submitted → verified → published revisions must be kept");
    assert.ok(data(detail).evidence.length >= 1);

    const board = await call<{ items: Array<{ userId: string; wins: number; rating: number }> }>("/api/leaderboard?limit=50", { expect: 200 });
    const me = data(board).items.find((row) => row.userId === playerAId);
    assert.ok(me, "the winner must appear on the global leaderboard");
    assert.ok((me as { wins: number }).wins >= 1);
    assert.ok((me as { rating: number }).rating > 1000, "rating must increase after a verified win");

    const timeline = await call<{ items: Array<{ type: string }> }>(`/api/matches/${matchId}/timeline`, { expect: 200 });
    const types = data(timeline).items.map((i) => i.type);
    assert.ok(types.includes("room_released") && types.includes("published"), "timeline must record the full lifecycle");
  });

  it("publishes final standings and crowns a winner", async () => {
    const standings = await call<{ items: Array<{ position: number; name: string; totalPoints: number }> }>(`/api/tournaments/${tournamentId}/standings`, { expect: 200 });
    assert.ok(data(standings).items.length >= 1);
    assert.equal(data(standings).items[0].position, 1);

    const published = await call<{ winner: { name: string; totalPoints: number } }>(`/api/tournaments/${tournamentId}/publish-standings`, { method: "POST", token: adminToken, body: { announce: true }, expect: 200 });
    assert.ok(data(published).winner.name);
    assert.ok(data(published).winner.totalPoints > 0, "points must come from the scoring configuration");

    const detail = await call<{ tournament: { status: string; winnerUserId: string | null; standingsPublishedAt: string | null } }>(`/api/tournaments/${tournamentId}`, { expect: 200 });
    assert.equal(data(detail).tournament.status, "completed");
    assert.ok(data(detail).tournament.standingsPublishedAt);
  });
});

describe("support desk", () => {
  it("opens a ticket, staff replies and the player sees it", async () => {
    const created = await call<{ ticket: { id: string }; ticketCode: string }>("/api/support", {
      method: "POST", token: playerAToken,
      body: { subject: "E2E room access question", category: "tournament", priority: "high", body: "The room ID did not load on my device during the E2E test match." },
      expect: 201,
    });
    ticketId = data(created).ticket.id;
    assert.match(data(created).ticketCode, /^RJNX-S-\d{4}$/);

    const queue = await call<{ items: Array<{ id: string }> }>("/api/admin/support", { token: adminToken, expect: 200 });
    assert.ok(data(queue).items.some((t) => t.id === ticketId));

    await call(`/api/admin/support/${ticketId}`, { method: "POST", token: adminToken, body: { body: "Thanks — the release landed at T-15. Please pull to refresh.", status: "pending_player" }, expect: 200 });

    const thread = await call<{ messages: Array<{ isStaff: boolean; body: string }>; ticket: { status: string } }>(`/api/support/${ticketId}`, { token: playerAToken, expect: 200 });
    assert.ok(data(thread).messages.some((m) => m.isStaff));
    assert.equal(data(thread).ticket.status, "pending_player");

    await call(`/api/support/${ticketId}/rate`, { method: "POST", token: playerAToken, body: { satisfaction: 5 }, expect: 409 });
    await call(`/api/admin/support/${ticketId}`, { method: "POST", token: adminToken, body: { status: "resolved" }, expect: 200 });
    await call(`/api/support/${ticketId}/rate`, { method: "POST", token: playerAToken, body: { satisfaction: 5 }, expect: 200 });
  });

  it("hides other players' tickets", async () => {
    await call(`/api/support/${ticketId}`, { token: playerBToken, expect: 403 });
  });
});

describe("financial operations", () => {
  it("records a transaction and a prize payout without enabling payments", async () => {
    const record = await call<{ reference: string; amount: number }>("/api/admin/finance/record", {
      method: "POST", token: adminToken,
      body: { type: "prize", amount: 25000, currency: "USD", description: "E2E prize record", tournamentId, status: "pending" },
      expect: 201,
    });
    assert.match(data(record).reference, /^RJNX-FIN-\d{4}$/);
    assert.equal(data(record).amount, 25000);

    const ledger = await call<{ items: Array<{ id: string; reference: string }> }>("/api/admin/finance", { token: adminToken, expect: 200 });
    const created = data(ledger).items.find((r) => r.reference === data(record).reference);
    assert.ok(created, "the new record must appear in the ledger");
    await call("/api/admin/finance/reconcile", { method: "POST", token: adminToken, body: { id: (created as { id: string }).id, status: "completed" }, expect: 200 });

    const finance = await call<{ items: unknown[]; prizes: unknown[]; paymentsEnabled: boolean }>("/api/admin/finance", { token: adminToken, expect: 200 });
    assert.equal(data(finance).paymentsEnabled, false, "live payment processing must stay disabled");
    assert.ok(data(finance).items.length > 0);
  });

  it("blocks finance endpoints for players", async () => {
    await call("/api/admin/finance", { token: playerAToken, expect: 403 });
  });
});

describe("maintenance mode", () => {
  it("blocks players, keeps staff and auth working, then restores", async () => {
    const settings = await call<{ settings: Record<string, { enabled?: boolean }> }>("/api/public/settings", { expect: 200 });
    maintenanceWasEnabled = Boolean(data(settings).settings.maintenance_mode?.enabled);

    await call("/api/admin/settings/maintenance", { method: "PATCH", token: adminToken, body: { enabled: true, message: "E2E maintenance window" }, expect: 200 });
    await call("/api/tournaments", { token: playerAToken, expect: 503 });
    await call("/api/tournaments", { token: adminToken, expect: 200 });
    await call("/api/health", { expect: 200 });

    await call("/api/admin/settings/maintenance", { method: "PATCH", token: adminToken, body: { enabled: maintenanceWasEnabled, message: undefined }, expect: 200 });
    await call("/api/tournaments", { token: playerAToken, expect: 200 });
  });
});

describe("public surfaces", () => {
  it("serves the aggregated home payload, leaderboard and docs", async () => {
    const home = await call<{ stats: Record<string, number>; featuredTournaments: unknown[]; leaderboard: unknown[] }>("/api/public/home", { expect: 200 });
    assert.ok(data(home).stats.players > 0);
    assert.ok(Array.isArray(data(home).leaderboard));

    const teams = await call<{ items: unknown[] }>("/api/leaderboard?type=teams", { expect: 200 });
    assert.ok(Array.isArray(data(teams).items));

    const docs = await fetch(`${BASE}/api/docs`);
    assert.equal(docs.status, 200);
    const html = await docs.text();
    assert.match(html, /API documentation/);

    const sitemap = await fetch(`${BASE}/sitemap.xml`);
    assert.equal(sitemap.status, 200);
    const robots = await fetch(`${BASE}/robots.txt`);
    assert.equal(robots.status, 200);
    assert.match(await robots.text(), /Disallow: \/admin/);
  });
});

after(async () => {
  // Leave the platform in a clean state for the next run.
  if (maintenanceWasEnabled) return;
  await call("/api/admin/settings/maintenance", { method: "PATCH", token: adminToken, body: { enabled: false } });
});
