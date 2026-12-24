/**
 * Unit tests: security primitives, validation, ranking maths and audit redaction.
 * Run with:  npx tsx --test tests/unit.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import "dotenv/config";

import { hashPassword, nextCode, passwordIssues, passwordStrength, randomToken, safeEqual, sha256Hex, verifyPassword } from "../src/lib/crypto";
import { redact } from "../src/lib/audit";
import { rate, ratingFor } from "../src/lib/stats";
import { rankTierFor, can, PERMISSIONS, ROLE_KEYS, type SessionUser } from "../src/lib/rbac";
import { loginSchema, registerSchema, roomReleaseSchema, submitResultSchema, tournamentSchema } from "../src/lib/validation";
import { slugify, statusTone, winRate } from "../src/lib/format";

const user = (roles: string[], permissions: string[] = []): SessionUser => ({
  id: "u1", email: "a@b.c", status: "active", emailVerifiedAt: new Date(), sessionId: "s1",
  profile: null, roles, permissions, isStaff: roles.some((r) => r !== ROLE_KEYS.PLAYER),
});

describe("password security", () => {
  it("hashes with scrypt and verifies correct passwords", async () => {
    const hash = await hashPassword("RJNX!Savage2026");
    assert.match(hash, /^scrypt\$16384\$8\$1\$/);
    assert.equal(await verifyPassword("RJNX!Savage2026", hash), true);
  });

  it("rejects wrong passwords and malformed hashes", async () => {
    const hash = await hashPassword("RJNX!Savage2026");
    assert.equal(await verifyPassword("wrong-password", hash), false);
    assert.equal(await verifyPassword("RJNX!Savage2026", "not-a-hash"), false);
  });

  it("produces a different salt for the same password", async () => {
    const a = await hashPassword("same-password!");
    const b = await hashPassword("same-password!");
    assert.notEqual(a, b);
  });

  it("enforces the password policy", () => {
    assert.deepEqual(passwordIssues("short1!A"), ["at least 10 characters"]);
    assert.deepEqual(passwordIssues("alllowercase1!"), ["one uppercase letter"]);
    assert.deepEqual(passwordIssues("StrongPass1234"), ["one symbol"]);
    assert.deepEqual(passwordIssues("Str0ng!Passw0rd"), []);
    assert.ok(passwordStrength("Str0ng!Passw0rd") >= 80);
    assert.ok(passwordStrength("abc") < 40);
  });

  it("compares secrets in constant time", () => {
    assert.equal(safeEqual("abc", "abc"), true);
    assert.equal(safeEqual("abc", "abd"), false);
    assert.equal(safeEqual("abc", "abcd"), false);
  });
});

describe("tokens and codes", () => {
  it("generates unique high entropy tokens", () => {
    const tokens = new Set(Array.from({ length: 200 }, () => randomToken(32)));
    assert.equal(tokens.size, 200);
    assert.equal(randomToken(32).length, 64);
  });

  it("digests deterministically with sha256", () => {
    assert.equal(sha256Hex("rjnx"), sha256Hex("rjnx"));
    assert.notEqual(sha256Hex("rjnx"), sha256Hex("rjnx2"));
  });

  it("formats entity codes", () => {
    assert.equal(nextCode("RJNX-T", 7), "RJNX-T-0007");
    assert.equal(nextCode("RJNX-TEAM", 42), "RJNX-TEAM-0042");
  });
});

describe("audit redaction", () => {
  it("never persists secrets or room credentials", () => {
    const redacted = redact({
      email: "player@rjnx.gg",
      password: "hunter2",
      newPassword: "hunter3",
      token: "abc",
      pushToken: "ExponentPushToken[xyz]",
      roomId: "88421234",
      roomPassword: "RJNX-SAVAGE",
      sessionToken: "deadbeef",
      nested: { secret: "x", action: "result.published" },
      note: "y".repeat(600),
    });
    assert.equal(redacted.password, "[redacted]");
    assert.equal(redacted.newPassword, "[redacted]");
    assert.equal(redacted.token, "[redacted]");
    assert.equal(redacted.pushToken, "[redacted]");
    assert.equal(redacted.roomId, "[redacted]");
    assert.equal(redacted.roomPassword, "[redacted]");
    assert.equal(redacted.sessionToken, "[redacted]");
    assert.equal(redacted.email, "player@rjnx.gg");
    assert.equal((redacted.nested as Record<string, unknown>).secret, "[redacted]");
    assert.equal((redacted.nested as Record<string, unknown>).action, "result.published");
    assert.ok(String(redacted.note).length < 500);
  });
});

describe("ranking maths", () => {
  it("computes rating from verified results only", () => {
    assert.equal(ratingFor(0, 0), 1000);
    assert.equal(ratingFor(4, 1), 1080);
    assert.equal(ratingFor(0, 60), 100); // floor prevents runaway negatives
  });

  it("computes win rate safely", () => {
    assert.equal(rate(0, 0), 0);
    assert.equal(rate(3, 4), 75);
    assert.equal(winRate(1, 3), 33.3);
  });

  it("maps ratings to tiers", () => {
    assert.equal(rankTierFor(2300), "Conqueror");
    assert.equal(rankTierFor(1950), "Savage");
    assert.equal(rankTierFor(1000), "Silver");
    assert.equal(rankTierFor(500), "Bronze");
  });
});

describe("authorization", () => {
  it("grants super admin everything", () => {
    assert.equal(can(user([ROLE_KEYS.SUPER_ADMIN]), PERMISSIONS.PERMISSION_MANAGE), true);
  });

  it("enforces granular permissions for other staff", () => {
    const manager = user([ROLE_KEYS.TOURNAMENT_MANAGER], [PERMISSIONS.TOURNAMENT_CREATE, PERMISSIONS.MATCH_CREATE]);
    assert.equal(can(manager, PERMISSIONS.TOURNAMENT_CREATE), true);
    assert.equal(can(manager, PERMISSIONS.RESULT_PUBLISH), false);
    assert.equal(can(manager, PERMISSIONS.STAFF_MANAGE), false);
  });

  it("denies players staff permissions and anonymous users everything", () => {
    const player = user([ROLE_KEYS.PLAYER], [PERMISSIONS.RESULT_SUBMIT]);
    assert.equal(can(player, PERMISSIONS.RESULT_SUBMIT), true);
    assert.equal(can(player, PERMISSIONS.AUDIT_VIEW), false);
    assert.equal(can(null, PERMISSIONS.RESULT_SUBMIT), false);
  });
});

describe("request validation", () => {
  it("accepts a valid registration", () => {
    const parsed = registerSchema.parse({ email: "player@rjnx.gg", password: "Str0ng!Pass", username: "SavageKing" });
    assert.equal(parsed.username, "SavageKing");
  });

  it("rejects weak passwords, bad emails and invalid usernames", () => {
    assert.throws(() => registerSchema.parse({ email: "player@rjnx.gg", password: "weak", username: "SavageKing" }));
    assert.throws(() => registerSchema.parse({ email: "not-an-email", password: "Str0ng!Pass", username: "SavageKing" }));
    assert.throws(() => registerSchema.parse({ email: "player@rjnx.gg", password: "Str0ng!Pass", username: "a" }));
    assert.throws(() => registerSchema.parse({ email: "player@rjnx.gg", password: "Str0ng!Pass", username: "bad name!" }));
  });

  it("rejects login without credentials", () => {
    assert.throws(() => loginSchema.parse({ email: "player@rjnx.gg" }));
    assert.equal(loginSchema.parse({ email: "player@rjnx.gg", password: "x" }).platform, "web");
  });

  it("validates room release payloads", () => {
    assert.throws(() => roomReleaseSchema.parse({ roomId: "" }));
    const parsed = roomReleaseSchema.parse({ roomId: "88421234", roomPassword: "RJNX" });
    assert.equal(parsed.roomId, "88421234");
  });

  it("validates result submissions and evidence types", () => {
    assert.throws(() => submitResultSchema.parse({ matchId: "not-a-uuid", scores: [] }));
    assert.throws(() =>
      submitResultSchema.parse({
        matchId: "00000000-0000-4000-8000-000000000000",
        scores: [{ slot: 1, score: 10 }],
        evidence: [{ fileName: "x.exe", mimeType: "application/x-msdownload", dataBase64: "a".repeat(80) }],
      }),
    );
    const ok = submitResultSchema.parse({
      matchId: "00000000-0000-4000-8000-000000000000",
      scores: [{ slot: 1, score: 42, kills: 11, placement: 1 }],
      evidence: [{ fileName: "score.png", mimeType: "image/png", dataBase64: "a".repeat(80) }],
    });
    assert.equal(ok.scores[0].score, 42);
  });

  it("validates tournament payloads including ordering rules upstream", () => {
    assert.throws(() => tournamentSchema.parse({ name: "x", gameId: "abc", startsAt: "nope" }));
    const parsed = tournamentSchema.parse({
      name: "RJNX Savage Cup", gameId: "00000000-0000-4000-8000-000000000000",
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      registrationOpensAt: new Date().toISOString(),
      registrationClosesAt: new Date(Date.now() + 3600000).toISOString(),
    });
    assert.equal(parsed.mode, "squad");
    assert.equal(parsed.entryFee, 0);
  });
});

describe("presentation helpers", () => {
  it("slugifies titles", () => {
    assert.equal(slugify("RJNX Savage Cup — Season 7!"), "rjnx-savage-cup-season-7");
  });
  it("maps statuses to visual tones", () => {
    assert.ok(statusTone("live").includes("red"));
    assert.ok(statusTone("verified").includes("emerald"));
    assert.ok(statusTone("unknown-status").includes("slate"));
  });
});
