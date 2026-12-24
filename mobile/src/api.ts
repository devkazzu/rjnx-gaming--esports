/**
 * API client shared with the website. The bearer token is stored in Expo
 * SecureStore (Android Keystore backed) and attached to every request.
 */
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "rjnx.session.token";

function resolveBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  const fromExtra = (Constants.expoConfig?.extra?.apiUrl as string | undefined) ?? "";
  const value = fromEnv || fromExtra;
  if (!value) {
    throw new Error(
      "EXPO_PUBLIC_API_URL is not configured. Set it in mobile/.env or eas.json build profile env.",
    );
  }
  return value.replace(/\/$/, "");
}

export const API_URL = resolveBaseUrl();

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

type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string; details?: unknown } };

export async function getToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function setToken(token: string | null): Promise<void> {
  try {
    if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    /* SecureStore unavailable on web preview — session stays in memory */
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path.startsWith("/") ? path : `/${path}`}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "network_error", "No connection to the RJNX API. Check your network and try again.");
  }

  const text = await res.text();
  let payload: Envelope<T> | null = null;
  try {
    payload = text ? (JSON.parse(text) as Envelope<T>) : null;
  } catch {
    payload = null;
  }

  if (!res.ok || !payload || payload.ok === false) {
    const message = payload && payload.ok === false ? payload.error.message : `Request failed (${res.status})`;
    const code = payload && payload.ok === false ? payload.error.code : "request_failed";
    throw new ApiError(res.status, code, message, payload && payload.ok === false ? payload.error.details : undefined);
  }
  return payload.data;
}

export const api = {
  get: <T,>(path: string) => request<T>("GET", path),
  post: <T,>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  patch: <T,>(path: string, body?: unknown) => request<T>("PATCH", path, body ?? {}),
  del: <T,>(path: string, body?: unknown) => request<T>("DELETE", path, body ?? {}),
};

export const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const search = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
  return search ? `?${search}` : "";
};
