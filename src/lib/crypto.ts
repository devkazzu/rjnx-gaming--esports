/**
 * Cryptographic primitives. Passwords are hashed with scrypt (memory-hard),
 * tokens are stored only as SHA-256 digests, and comparisons are constant time.
 */
import {
  createHash,
  randomBytes,
  scrypt as scryptAsync,
  timingSafeEqual,
} from "node:crypto";

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, keylen: 64 };

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("hex");
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = randomBytes(16).toString("hex");
    scryptAsync(password.normalize("NFKC"), salt, SCRYPT_PARAMS.keylen, {
      N: SCRYPT_PARAMS.N,
      r: SCRYPT_PARAMS.r,
      p: SCRYPT_PARAMS.p,
      maxmem: 128 * SCRYPT_PARAMS.N * SCRYPT_PARAMS.r * 2,
    }, (error, derived) => {
      if (error) return reject(error);
      resolve(
        `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt}$${derived.toString("hex")}`,
      );
    });
  });
}

export function verifyPassword(password: string, stored: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = stored.split("$");
    if (parts.length !== 6 || parts[0] !== "scrypt") return resolve(false);
    const [, N, r, p, salt, hash] = parts;
    scryptAsync(password.normalize("NFKC"), salt, Buffer.from(hash, "hex").length, {
      N: Number(N),
      r: Number(r),
      p: Number(p),
      maxmem: 128 * Number(N) * Number(r) * 2,
    }, (error, derived) => {
      if (error) return resolve(false);
      resolve(safeEqual(derived.toString("hex"), hash));
    });
  });
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/** Password policy: >= 10 chars, upper, lower, digit, symbol. */
export function passwordIssues(password: string): string[] {
  const issues: string[] = [];
  if (password.length < 10) issues.push("at least 10 characters");
  if (!/[A-Z]/.test(password)) issues.push("one uppercase letter");
  if (!/[a-z]/.test(password)) issues.push("one lowercase letter");
  if (!/[0-9]/.test(password)) issues.push("one number");
  if (!/[^A-Za-z0-9]/.test(password)) issues.push("one symbol");
  return issues;
}

export function passwordStrength(password: string): number {
  let score = 0;
  if (password.length >= 10) score += 25;
  if (password.length >= 16) score += 15;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 20;
  if (/[0-9]/.test(password)) score += 20;
  if (/[^A-Za-z0-9]/.test(password)) score += 20;
  return Math.min(100, score);
}

let counter = Math.floor(Math.random() * 1000);
/** Human readable entity codes, e.g. RJNX-T-0007 (uniqueness enforced by caller). */
export function nextCode(prefix: string, seq: number): string {
  counter = (counter + 1) % 1000;
  const value = seq > 0 ? seq : counter;
  return `${prefix}-${String(value).padStart(4, "0")}`;
}

export function checksum(value: string): string {
  return sha256Hex(value).slice(0, 32);
}
