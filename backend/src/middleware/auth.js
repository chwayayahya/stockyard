"use strict";

const jwt = require("jsonwebtoken");
const { query } = require("../db");

const JWT_SECRET =
  process.env.JWT_SECRET || "inventory-invoice-dev-secret-change-me-in-production";

/** Same duration grammar as the Next.js app: "604800", "7d", "12h", "30m", "45s". */
function parseDurationSeconds(value, fallback = 60 * 60 * 24 * 7) {
  if (!value) return fallback;
  const trimmed = String(value).trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const match = /^(\d+)\s*([smhd])$/i.exec(trimmed);
  if (!match) return fallback;
  const multiplier = { s: 1, m: 60, h: 3600, d: 86400 }[match[2].toLowerCase()];
  return Number(match[1]) * multiplier;
}

const TOKEN_TTL_SECONDS = parseDurationSeconds(process.env.JWT_EXPIRES_IN);
const AUTH_COOKIE = "iim_token";

function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: TOKEN_TTL_SECONDS });
}

/** Returns { payload } or { code, message } with an AUTH_* code. */
function verifyTokenDetailed(token) {
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (!decoded.sub || !decoded.ws) {
      return { code: "AUTH_INVALID_TOKEN", message: "Malformed session token." };
    }
    return { payload: decoded };
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return { code: "AUTH_EXPIRED", message: "Your session expired — please sign in again." };
    }
    return { code: "AUTH_INVALID_TOKEN", message: "Invalid session token." };
  }
}

/** Token order matches the Next.js app: Bearer → X-Auth-Token → cookie → ?token= */
function extractToken(req) {
  const header = req.get("authorization");
  if (header) {
    const [scheme, value] = header.split(" ");
    if (scheme && scheme.toLowerCase() === "bearer" && value) return value.trim();
  }
  const custom = req.get("x-auth-token");
  if (custom) return custom.trim();
  if (req.cookies && req.cookies[AUTH_COOKIE]) return req.cookies[AUTH_COOKIE];
  if (req.query && req.query.token) return String(req.query.token);
  return null;
}

function authError(res, code, message) {
  return res.status(401).json({ ok: false, error: message, code, details: null });
}

async function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) return authError(res, "AUTH_REQUIRED", "Sign in to continue.");

  const verified = verifyTokenDetailed(token);
  if (verified.code) return authError(res, verified.code, verified.message);

  try {
    const { rows } = await query(
      `SELECT u.id, u.name, u.email, u.role, u.workspace_id, u.is_active,
              w.name AS workspace_name, w.currency, w.default_tax_rate, w.invoice_prefix,
              w.invoice_footer, w.tax_id, w.address_line, w.city, w.country, w.phone,
              w.email AS workspace_email
         FROM users u
         JOIN workspaces w ON w.id = u.workspace_id
        WHERE u.id = $1`,
      [verified.payload.sub],
    );

    const row = rows[0];
    if (!row) return authError(res, "AUTH_INVALID_TOKEN", "Account no longer exists.");
    if (!row.is_active) {
      return authError(res, "AUTH_ACCOUNT_DISABLED", "This account has been deactivated.");
    }

    req.user = {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      workspaceId: row.workspace_id,
    };
    req.workspace = {
      id: row.workspace_id,
      name: row.workspace_name,
      currency: row.currency,
      defaultTaxRate: Number(row.default_tax_rate),
      invoicePrefix: row.invoice_prefix,
      invoiceFooter: row.invoice_footer,
      taxId: row.tax_id,
      addressLine: row.address_line,
      city: row.city,
      country: row.country,
      phone: row.phone,
      email: row.workspace_email,
    };
    return next();
  } catch (error) {
    return next(error);
  }
}

function requireOwner(req, res, next) {
  if (req.user && req.user.role === "owner") return next();
  return res.status(403).json({
    ok: false,
    error: "Only workspace owners can perform this action.",
    code: "AUTH_FORBIDDEN",
    details: null,
  });
}

module.exports = {
  AUTH_COOKIE,
  JWT_SECRET,
  TOKEN_TTL_SECONDS,
  extractToken,
  parseDurationSeconds,
  requireAuth,
  requireOwner,
  signToken,
  verifyTokenDetailed,
};
