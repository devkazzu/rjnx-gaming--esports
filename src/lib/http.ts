/**
 * HTTP helpers for every API route: consistent JSON envelope, zod validation,
 * CSRF (double submit + origin check), client IP and error mapping.
 */
import { NextResponse } from "next/server";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { cookies, headers } from "next/headers";
import { config } from "./config";
import { checkRateLimit } from "./ratelimit";

export type ApiEnvelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string; details?: unknown } };

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new ApiError(400, "bad_request", message, details);
export const unauthorized = (message = "Authentication required") =>
  new ApiError(401, "unauthorized", message);
export const forbidden = (message = "You do not have permission to perform this action") =>
  new ApiError(403, "forbidden", message);
export const notFound = (message = "Resource not found") => new ApiError(404, "not_found", message);
export const conflict = (message: string) => new ApiError(409, "conflict", message);
export const tooMany = (message = "Too many requests, slow down") =>
  new ApiError(429, "rate_limited", message);

export function ok<T>(data: T, init?: ResponseInit): NextResponse<ApiEnvelope<T>> {
  return NextResponse.json({ ok: true, data } as ApiEnvelope<T>, init);
}

export function fail(status: number, code: string, message: string, details?: unknown) {
  return NextResponse.json(
    { ok: false, error: { code, message, details } } as ApiEnvelope<never>,
    { status },
  );
}

export function handleError(error: unknown) {
  if (error instanceof ApiError) {
    return fail(error.status, error.code, error.message, error.details);
  }
  if (error instanceof ZodError) {
    return fail(400, "validation_error", "Request validation failed", error.issues.map((i) => ({
      path: i.path.join("."),
      message: i.message,
    })));
  }
  console.error("[rjnx:api]", error);
  return fail(500, "internal_error", "Something went wrong on the server");
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return h.get("x-real-ip") ?? "127.0.0.1";
}

/** Parse + validate a JSON body. Throws ApiError(400) on invalid payloads. */
export async function readBody<S extends ZodTypeAny>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw badRequest("Request body must be valid JSON");
  }
  try {
    return schema.parse(raw);
  } catch (error) {
    if (error instanceof ZodError) {
      throw badRequest(
        error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "),
        error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      );
    }
    throw error;
  }
}

export function readQuery<S extends ZodTypeAny>(url: URL, schema: S): z.infer<S> {
  const params = Object.fromEntries(url.searchParams.entries());
  try {
    return schema.parse(params);
  } catch (error) {
    if (error instanceof ZodError) {
      throw badRequest(error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    }
    throw error;
  }
}

export async function isBearerRequest(): Promise<boolean> {
  const h = await headers();
  const auth = h.get("authorization");
  return Boolean(auth && auth.toLowerCase().startsWith("bearer "));
}

/**
 * CSRF protection for cookie authenticated, state changing requests.
 * Native apps authenticate with a bearer token and are exempt (no ambient cookie).
 */
export async function enforceCsrf(req: Request): Promise<void> {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return;
  if (await isBearerRequest()) return;

  const h = await headers();
  const origin = h.get("origin");
  const host = h.get("host");
  if (origin && host) {
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = null;
    }
    if (originHost && originHost !== host) {
      throw forbidden(`Cross origin request blocked (${originHost} -> ${host})`);
    }
  }

  const jar = await cookies();
  const csrfCookie = jar.get(config.session.csrfCookieName)?.value;
  const sessionCookie = jar.get(config.session.cookieName)?.value;
  if (sessionCookie) {
    const headerToken = h.get("x-rjnx-csrf");
    if (!csrfCookie || !headerToken || headerToken !== csrfCookie) {
      throw forbidden("Missing or invalid CSRF token");
    }
  }
}

/** Applies DB backed rate limiting. Throws ApiError(429) when exceeded. */
export async function enforceRateLimit(bucket: string, limit?: number, windowSeconds?: number) {
  const ip = await clientIp();
  const allowed = await checkRateLimit(`${bucket}:${ip}`, limit ?? config.security.apiRateLimit, windowSeconds ?? 60);
  if (!allowed.ok) throw tooMany(allowed.message);
  return allowed;
}

export function noStore<T>(res: NextResponse<T>) {
  res.headers.set("Cache-Control", "no-store, max-age=0");
  return res;
}
