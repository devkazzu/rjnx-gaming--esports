/**
 * Route wrapper: enforces CSRF for cookie based mutations, normalises errors
 * into the API envelope and guarantees no stack traces leak to clients.
 */
import type { NextResponse } from "next/server";
import { ApiError, enforceCsrf, handleError, ok } from "./http";
import { audit } from "./audit";
import { getMaintenanceMode, MAINTENANCE_EXEMPT_PREFIXES } from "./maintenance";
import { getSessionUser } from "./rbac";

type Ctx<P> = { params: Promise<P> };

/** Blocks non-staff traffic while maintenance mode is enabled (staff can always recover). */
async function enforceMaintenance(req: Request): Promise<void> {
  const path = new URL(req.url).pathname;
  if (MAINTENANCE_EXEMPT_PREFIXES.some((prefix) => path.startsWith(prefix))) return;
  const mode = await getMaintenanceMode();
  if (!mode.enabled) return;
  const user = await getSessionUser();
  if (user?.isStaff) return;
  throw new ApiError(503, "maintenance_mode", mode.message);
}

export function safe<P extends Record<string, unknown> = Record<string, string[]>>(
  fn: (req: Request, ctx: Ctx<P>) => Promise<NextResponse | Response>,
) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      await enforceMaintenance(req);
      await enforceCsrf(req);
      return await fn(req, ctx);
    } catch (error) {
      return handleError(error);
    }
  };
}

export function safePlain(
  fn: (req: Request) => Promise<NextResponse | Response>,
) {
  return async (req: Request) => {
    try {
      await enforceMaintenance(req);
      await enforceCsrf(req);
      return await fn(req);
    } catch (error) {
      return handleError(error);
    }
  };
}

export async function logUnauthorized(action: string, meta?: Record<string, unknown>) {
  await audit({ action, severity: "warning", meta });
}

export { ok };
