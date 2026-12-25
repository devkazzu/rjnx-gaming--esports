/**
 * Central runtime configuration. Every secret is read from `process.env`;
 * nothing is hardcoded and nothing is exposed to the browser unless it is
 * prefixed with NEXT_PUBLIC_.
 */

function bool(value: string | undefined, fallback = false): boolean {
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

function num(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const isProductionBuild = process.env.NODE_ENV === "production";

/**
 * Development-only seed credentials. They are public (committed to the repo),
 * so they are never used when NODE_ENV=production and are rejected there even
 * if someone copies them into SEED_* variables.
 */
const DEV_SEED_PASSWORDS = {
  admin: "RJNX!Command2026",
  manager: "RJNX!Manager2026",
  player: "RJNX!Player2026",
} as const;

export const MIN_SEED_PASSWORD_LENGTH = 12;

function seedPassword(value: string | undefined, devFallback: string): string {
  if (value) return value;
  return isProductionBuild ? "" : devFallback;
}

/** Returns a reason the password is unsafe for seeding, or null when it is acceptable. */
export function seedPasswordProblem(password: string): string | null {
  if (!password) return "is not set";
  if (!isProductionBuild) return null;
  if (password.length < MIN_SEED_PASSWORD_LENGTH) return `must be at least ${MIN_SEED_PASSWORD_LENGTH} characters`;
  if ((Object.values(DEV_SEED_PASSWORDS) as string[]).includes(password)) return "matches a public development default";
  return null;
}

/**
 * Demo data (sample players, teams, tournaments, tickets, ledger) and the
 * sandbox credential panel on /login. Always off for production deployments;
 * a Vercel Preview build may opt in with SEED_DEMO_MODE=true. Local dev defaults on.
 */
function resolveDemoMode(): boolean {
  if (!isProductionBuild) return bool(process.env.SEED_DEMO_MODE, true);
  return process.env.VERCEL_ENV === "preview" && bool(process.env.SEED_DEMO_MODE, false);
}

export const config = {
  env: process.env.NODE_ENV ?? "development",
  isProduction: isProductionBuild,
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  apiBaseUrl: process.env.API_BASE_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000",
  brand: {
    name: "RJNX GAMING ESPORTS",
    shortName: "RJNX",
    tagline: "PLAY. COMPETE. CONQUER.",
    secondaryTagline: "BE SAVAGE. NOT AVERAGE.",
    supportEmail: process.env.SUPPORT_EMAIL ?? "support@rjnxgamingesports.com",
  },
  session: {
    cookieName: process.env.SESSION_COOKIE_NAME ?? "rjnx_session",
    csrfCookieName: process.env.CSRF_COOKIE_NAME ?? "rjnx_csrf",
    ttlDays: num(process.env.SESSION_TTL_DAYS, 7),
    secret: process.env.SESSION_SECRET ?? "",
  },
  security: {
    maxEvidenceBytes: num(process.env.MAX_EVIDENCE_BYTES, 2 * 1024 * 1024),
    allowedEvidenceMimeTypes: ["image/png", "image/jpeg", "image/webp"],
    loginRateLimit: num(process.env.LOGIN_RATE_LIMIT, 10),
    apiRateLimit: num(process.env.API_RATE_LIMIT, 240),
    lockoutMinutes: num(process.env.LOCKOUT_MINUTES, 15),
  },
  email: {
    provider: (process.env.EMAIL_PROVIDER ?? "outbox") as "outbox" | "resend" | "smtp",
    from: process.env.EMAIL_FROM ?? "RJNX GAMING ESPORTS <no-reply@rjnxgamingesports.com>",
    resendApiKey: process.env.RESEND_API_KEY ?? "",
    smtp: {
      host: process.env.SMTP_HOST ?? "",
      port: num(process.env.SMTP_PORT, 587),
      user: process.env.SMTP_USER ?? "",
      pass: process.env.SMTP_PASSWORD ?? "",
    },
  },
  push: {
    expoEnabled: bool(process.env.EXPO_PUSH_ENABLED, true),
    expoAccessToken: process.env.EXPO_PUSH_ACCESS_TOKEN ?? "",
    androidSenderId: process.env.EXPO_ANDROID_SENDER_ID ?? "",
    fcmServerKey: process.env.FCM_SERVER_KEY ?? "",
  },
  storage: {
    // Evidence can be mirrored to Supabase Storage / S3 when configured.
    backend: (process.env.EVIDENCE_STORAGE_BACKEND ?? "database") as "database" | "s3" | "supabase",
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    s3Bucket: process.env.S3_BUCKET ?? "",
  },
  seed: {
    adminEmail: process.env.SEED_ADMIN_EMAIL ?? "admin@rjnxgamingesports.com",
    adminPassword: seedPassword(process.env.SEED_ADMIN_PASSWORD, DEV_SEED_PASSWORDS.admin),
    managerEmail: process.env.SEED_MANAGER_EMAIL ?? "manager@rjnxgamingesports.com",
    managerPassword: seedPassword(process.env.SEED_MANAGER_PASSWORD, DEV_SEED_PASSWORDS.manager),
    demoPlayerEmail: process.env.SEED_PLAYER_EMAIL ?? "player@rjnxgamingesports.com",
    demoPlayerPassword: seedPassword(process.env.SEED_PLAYER_PASSWORD, DEV_SEED_PASSWORDS.player),
    demoMode: resolveDemoMode(),
  },
  mobile: {
    packageName: "com.rjnxgamingesports.app",
    scheme: "rjnxesports",
  },
} as const;

export type AppConfig = typeof config;
