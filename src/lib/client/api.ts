const TOKEN_KEY = "stockyard.token";

/**
 * The token lives in three places so the session survives blocked storage,
 * preview proxies that strip cookies, and full page reloads:
 *   1. module memory (fastest, always available in the current tab)
 *   2. localStorage  (survives reloads when storage is allowed)
 *   3. the httpOnly `iim_token` cookie set by the server (fallback)
 */
let memoryToken: string | null = null;

export function getToken(): string | null {
  if (memoryToken) return memoryToken;
  if (typeof window === "undefined") return null;
  try {
    memoryToken = window.localStorage.getItem(TOKEN_KEY);
  } catch {
    memoryToken = null;
  }
  return memoryToken;
}

export function setToken(token: string) {
  memoryToken = token;
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* storage blocked — memory + cookie still carry the session */
  }
}

export function clearToken() {
  memoryToken = null;
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* noop */
  }
}

export class ApiClientError extends Error {
  status: number;
  code: string;
  fields: Record<string, string>;

  constructor(status: number, message: string, fields: Record<string, string> = {}, code = "") {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/** True only for an explicit server verdict that the session is no longer valid. */
export function isAuthFailure(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === 401 && error.code.startsWith("AUTH_");
}

export type ApiRequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
};

function buildUrl(path: string, query?: ApiRequestOptions["query"]) {
  const url = new URL(path, window.location.origin);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === "") continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

export function authHeaders(): Headers {
  const headers = new Headers();
  const token = getToken();
  if (token) {
    headers.set("authorization", `Bearer ${token}`);
    headers.set("x-auth-token", token);
  }
  return headers;
}

/**
 * Sends Authorization + X-Auth-Token + the session cookie on every call.
 * A 401 only signs the user out when the server says so with an AUTH_* code;
 * transient failures (network, 5xx, validation) never clear the session.
 */
export async function api<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const headers = authHeaders();
  headers.set("accept", "application/json");
  if (options.body !== undefined) headers.set("content-type", "application/json");

  const response = await fetch(buildUrl(path, options.query), {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    credentials: "include",
    cache: "no-store",
    signal: options.signal,
  });

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    if (!response.ok) throw new ApiClientError(response.status, "Request failed");
    return undefined as T;
  }

  const payload = (await response.json()) as {
    ok: boolean;
    data?: T;
    error?: string;
    code?: string;
    details?: unknown;
  };

  if (!response.ok || payload.ok === false) {
    const error = new ApiClientError(
      response.status,
      payload.error ?? `Request failed (${response.status})`,
      payload.details && typeof payload.details === "object" && !Array.isArray(payload.details)
        ? (payload.details as Record<string, string>)
        : {},
      payload.code ?? "",
    );
    if (isAuthFailure(error)) {
      window.dispatchEvent(new CustomEvent("stockyard:unauthorized", { detail: error.code }));
    }
    throw error;
  }

  return payload.data as T;
}

/** Opens a protected preview URL in a new tab (token appended as ?token=). */
export function authenticatedUrl(path: string, query: Record<string, string> = {}) {
  const url = new URL(path, window.location.origin);
  const token = getToken();
  if (token) url.searchParams.set("token", token);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url.toString();
}

export async function downloadAuthenticated(path: string, fallbackName: string) {
  const response = await fetch(path, {
    headers: authHeaders(),
    credentials: "include",
    cache: "no-store",
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new ApiClientError(response.status, text || "Download failed");
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="?([^";]+)"?/.exec(disposition);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = match?.[1] ?? fallbackName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
