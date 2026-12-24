"use client";

/**
 * Browser/mobile API client. Reads the CSRF cookie (set at login) and attaches it
 * to every mutating request — the double submit half of the CSRF protection.
 */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string; details?: unknown } };

export class ApiClientError extends Error {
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

function readCsrf(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)rjnx_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET" && method !== "HEAD") {
    const csrf = readCsrf();
    if (csrf) headers["x-rjnx-csrf"] = csrf;
  }

  const res = await fetch(path.startsWith("/api") ? path : `/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
    signal,
  });

  const text = await res.text();
  let payload: ApiResult<T> | null = null;
  try {
    payload = text ? (JSON.parse(text) as ApiResult<T>) : null;
  } catch {
    payload = null;
  }

  if (!res.ok || !payload || payload.ok === false) {
    const message = payload && payload.ok === false ? payload.error.message : `Request failed (${res.status})`;
    const code = payload && payload.ok === false ? payload.error.code : "request_failed";
    throw new ApiClientError(res.status, code, message, payload && payload.ok === false ? payload.error.details : undefined);
  }
  return payload.data;
}

export const api = {
  get: <T,>(path: string, signal?: AbortSignal) => request<T>("GET", path, undefined, signal),
  post: <T,>(path: string, body?: unknown) => request<T>("POST", path, body),
  patch: <T,>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  del: <T,>(path: string, body?: unknown) => request<T>("DELETE", path, body),
};

export function query(params: Record<string, string | number | boolean | undefined | null>) {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    search.set(k, String(v));
  }
  const str = search.toString();
  return str ? `?${str}` : "";
}

/** Files are read as data URLs for evidence upload (size checked server side too). */
export function fileToDataUrl(file: File): Promise<{ fileName: string; mimeType: string; dataBase64: string; sizeBytes: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the file"));
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const base64 = result.split(",")[1] ?? "";
      resolve({ fileName: file.name, mimeType: file.type, dataBase64: base64, sizeBytes: file.size });
    };
    reader.readAsDataURL(file);
  });
}
