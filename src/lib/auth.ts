import { db } from "@/db";
import { users, workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";
import { compare, hash } from "bcryptjs";
import jwt from "jsonwebtoken";
import { ApiError, forbidden, unauthorized, type ErrorCode } from "./http";

export const AUTH_COOKIE = "iim_token";

/**
 * JWT lifetime. Accepts seconds ("604800") or a duration string ("7d", "12h",
 * "30m", "45s") — the same format as JWT_EXPIRES_IN in .env.example.
 */
export function parseDurationSeconds(value: string | undefined, fallback = 60 * 60 * 24 * 7) {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const match = /^(\d+)\s*([smhd])$/i.exec(trimmed);
  if (!match) return fallback;
  const multiplier = { s: 1, m: 60, h: 3600, d: 86400 }[match[2].toLowerCase() as "s" | "m" | "h" | "d"];
  return Number(match[1]) * multiplier;
}

export const TOKEN_TTL_SECONDS = parseDurationSeconds(process.env.JWT_EXPIRES_IN);

const JWT_SECRET =
  process.env.JWT_SECRET ?? "inventory-invoice-dev-secret-change-me-in-production";

if (!process.env.JWT_SECRET && process.env.NODE_ENV === "production") {
  console.warn(
    "[auth] JWT_SECRET is not set — falling back to a development secret. " +
      "Set JWT_SECRET in your environment before deploying publicly.",
  );
}

export type TokenPayload = {
  sub: string;
  ws: string;
  role: "owner" | "staff";
  email: string;
};

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "staff";
  workspaceId: string;
  createdAt: Date;
};

export type Session = {
  user: SessionUser;
  workspace: typeof workspaces.$inferSelect;
};

export async function hashPassword(plain: string) {
  return hash(plain, 10);
}

export async function verifyPassword(plain: string, hashed: string) {
  return compare(plain, hashed);
}

export function signToken(payload: TokenPayload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: TOKEN_TTL_SECONDS });
}

/** Returns the payload, or the precise reason the token was rejected. */
export function verifyTokenDetailed(
  token: string,
): { ok: true; payload: TokenPayload } | { ok: false; code: ErrorCode; message: string } {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as jwt.JwtPayload & Partial<TokenPayload>;
    if (!decoded.sub || !decoded.ws) {
      return { ok: false, code: "AUTH_INVALID_TOKEN", message: "Malformed session token." };
    }
    return {
      ok: true,
      payload: {
        sub: String(decoded.sub),
        ws: String(decoded.ws),
        role: decoded.role === "owner" ? "owner" : "staff",
        email: String(decoded.email ?? ""),
      },
    };
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return { ok: false, code: "AUTH_EXPIRED", message: "Your session expired — please sign in again." };
    }
    return { ok: false, code: "AUTH_INVALID_TOKEN", message: "Invalid session token." };
  }
}

export function verifyToken(token: string): TokenPayload | null {
  const result = verifyTokenDetailed(token);
  return result.ok ? result.payload : null;
}

function readCookieHeader(request: Request): string | null {
  const raw = request.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === AUTH_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/**
 * Token resolution order: `Authorization: Bearer`, `X-Auth-Token`, the
 * `iim_token` cookie, then `?token=` (new-tab downloads and print views only).
 */
export function extractToken(request: Request): string | null {
  const authorization = request.headers.get("authorization");
  if (authorization) {
    const [scheme, value] = authorization.split(" ");
    if (scheme?.toLowerCase() === "bearer" && value) return value.trim();
  }

  const custom = request.headers.get("x-auth-token");
  if (custom) return custom.trim();

  const cookie = readCookieHeader(request);
  if (cookie) return cookie;

  const queryToken = new URL(request.url).searchParams.get("token");
  if (queryToken) return queryToken.trim();

  return null;
}

export function withAuthCookie(response: Response, token: string): Response {
  response.headers.append(
    "set-cookie",
    `${AUTH_COOKIE}=${token}; Path=/; Max-Age=${TOKEN_TTL_SECONDS}; HttpOnly; SameSite=Lax${
      process.env.AUTH_COOKIE_SECURE === "true" ? "; Secure" : ""
    }`,
  );
  return response;
}

export function withClearedAuthCookie(response: Response): Response {
  response.headers.append(
    "set-cookie",
    `${AUTH_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`,
  );
  return response;
}

/** Resolves the session or throws an ApiError carrying an AUTH_* code. */
export async function requireSession(request: Request): Promise<Session> {
  const token = extractToken(request);
  if (!token) throw unauthorized("Sign in to continue.", "AUTH_REQUIRED");

  const verified = verifyTokenDetailed(token);
  if (!verified.ok) throw unauthorized(verified.message, verified.code);

  const rows = await db
    .select({ user: users, workspace: workspaces })
    .from(users)
    .innerJoin(workspaces, eq(workspaces.id, users.workspaceId))
    .where(eq(users.id, verified.payload.sub))
    .limit(1);

  const row = rows[0];
  if (!row) throw unauthorized("Account no longer exists.", "AUTH_INVALID_TOKEN");
  if (!row.user.isActive) {
    throw unauthorized("This account has been deactivated.", "AUTH_ACCOUNT_DISABLED");
  }

  return {
    user: {
      id: row.user.id,
      name: row.user.name,
      email: row.user.email,
      role: row.user.role,
      workspaceId: row.user.workspaceId,
      createdAt: row.user.createdAt,
    },
    workspace: row.workspace,
  };
}

/** Like requireSession but returns null instead of throwing (no-throw callers). */
export async function getSession(request: Request): Promise<Session | null> {
  try {
    return await requireSession(request);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function requireOwner(request: Request): Promise<Session> {
  const session = await requireSession(request);
  if (session.user.role !== "owner") {
    throw forbidden("Only workspace owners can perform this action.");
  }
  return session;
}

export function publicUser(session: Session) {
  return {
    user: session.user,
    workspace: {
      id: session.workspace.id,
      name: session.workspace.name,
      email: session.workspace.email,
      phone: session.workspace.phone,
      addressLine: session.workspace.addressLine,
      city: session.workspace.city,
      country: session.workspace.country,
      taxId: session.workspace.taxId,
      currency: session.workspace.currency,
      defaultTaxRate: Number(session.workspace.defaultTaxRate),
      invoicePrefix: session.workspace.invoicePrefix,
      lowStockThreshold: session.workspace.lowStockThreshold,
      invoiceFooter: session.workspace.invoiceFooter,
    },
  };
}

/** Signs a token and shapes the payload returned to the client. */
export function sessionPayload(session: Session) {
  const token = signToken({
    sub: session.user.id,
    ws: session.user.workspaceId,
    role: session.user.role,
    email: session.user.email,
  });
  return { token, expiresIn: TOKEN_TTL_SECONDS, ...publicUser(session) };
}
