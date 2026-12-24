/**
 * Maintenance mode. Stored in app_settings so staff can toggle it from the
 * Admin Command Center without a redeploy. Cached briefly to keep the hot path
 * cheap, and always bypassed for auth/health so staff can recover the platform.
 */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";

export type MaintenanceMode = { enabled: boolean; message: string };

const DEFAULT_MESSAGE =
  "RJNX GAMING ESPORTS is undergoing scheduled maintenance. Live lobbies are unaffected.";

let cache: { value: MaintenanceMode; at: number } | null = null;
const TTL_MS = 30_000;

export async function getMaintenanceMode(): Promise<MaintenanceMode> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  try {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "maintenance_mode")).limit(1);
    const raw = (row?.value ?? {}) as { enabled?: boolean; message?: string };
    const value: MaintenanceMode = { enabled: Boolean(raw.enabled), message: raw.message ?? DEFAULT_MESSAGE };
    cache = { value, at: Date.now() };
    return value;
  } catch {
    return { enabled: false, message: DEFAULT_MESSAGE };
  }
}

export function invalidateMaintenanceCache() {
  cache = null;
}

export const MAINTENANCE_EXEMPT_PREFIXES = ["/api/auth", "/api/health", "/api/public/settings"];
