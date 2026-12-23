"use strict";

const fs = require("node:fs");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const express = require("express");
const { z } = require("zod");

const { query, transaction } = require("../db");
const { AUTH_COOKIE, TOKEN_TTL_SECONDS, requireAuth, signToken } = require("../middleware/auth");

const router = express.Router();

const DEMO_EMAIL = "demo@stockyard.io";
const DEMO_PASSWORD = "demo1234";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(72),
  businessName: z.string().trim().min(2).max(140),
  currency: z.string().trim().length(3).toUpperCase().optional(),
});

function attachCookie(res, token) {
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: TOKEN_TTL_SECONDS * 1000,
    secure: process.env.AUTH_COOKIE_SECURE === "true",
  });
}

async function sessionPayload(row) {
  const token = signToken({
    sub: row.id,
    ws: row.workspace_id,
    role: row.role,
    email: row.email,
  });
  return {
    token,
    expiresIn: TOKEN_TTL_SECONDS,
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      workspaceId: row.workspace_id,
    },
    workspace: {
      id: row.workspace_id,
      name: row.workspace_name,
      currency: row.currency,
      defaultTaxRate: Number(row.default_tax_rate),
      invoicePrefix: row.invoice_prefix,
      lowStockThreshold: Number(row.low_stock_threshold),
    },
  };
}

const SESSION_SQL = `
  SELECT u.id, u.name, u.email, u.role, u.workspace_id,
         w.name AS workspace_name, w.currency, w.default_tax_rate,
         w.invoice_prefix, w.low_stock_threshold
    FROM users u JOIN workspaces w ON w.id = u.workspace_id
   WHERE u.email = $1`;

router.post("/register", async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body);
    const existing = await query("SELECT id FROM users WHERE email = $1", [body.email]);
    if (existing.rows[0]) {
      return res.status(409).json({ ok: false, error: "Email already registered" });
    }

    const passwordHash = await bcrypt.hash(body.password, 10);
    const created = await transaction(async (client) => {
      const ws = await client.query(
        `INSERT INTO workspaces (name, email, currency)
         VALUES ($1, $2, $3) RETURNING id`,
        [body.businessName, body.email, body.currency || "USD"],
      );
      const user = await client.query(
        `INSERT INTO users (workspace_id, name, email, password_hash, role, last_login_at)
         VALUES ($1, $2, $3, $4, 'owner', now()) RETURNING id`,
        [ws.rows[0].id, body.name, body.email, passwordHash],
      );
      return user.rows[0].id;
    });

    const { rows } = await query(SESSION_SQL, [body.email]);
    const payload = await sessionPayload({ ...rows[0], id: created });
    attachCookie(res, payload.token);
    res.json({ ok: true, data: payload });
  } catch (error) {
    next(error);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);

    if (body.email === DEMO_EMAIL) {
      const { rows } = await query("SELECT id FROM users WHERE email = $1", [DEMO_EMAIL]);
      if (!rows[0]) {
        const seedFile = path.resolve(__dirname, "../../database/seed.sql");
        await query(fs.readFileSync(seedFile, "utf8").replace(/\\set[^\n]*\n/, ""));
      }
    }

    const { rows } = await query(
      `SELECT u.id, u.password_hash, u.is_active FROM users u WHERE u.email = $1`,
      [body.email],
    );
    const user = rows[0];
    if (user && !user.is_active) {
      return res.status(401).json({ ok: false, error: "This account has been deactivated.", code: "AUTH_ACCOUNT_DISABLED", details: null });
    }
    if (!user) {
      return res.status(401).json({ ok: false, error: "No account found for that email", code: "AUTH_INVALID_CREDENTIALS", details: null });
    }
    const valid = await bcrypt.compare(body.password, user.password_hash);
    if (!valid) return res.status(401).json({ ok: false, error: "Incorrect password", code: "AUTH_INVALID_CREDENTIALS", details: null });

    await query("UPDATE users SET last_login_at = now() WHERE id = $1", [user.id]);
    const session = await query(SESSION_SQL, [body.email]);
    const payload = await sessionPayload({ ...session.rows[0], id: user.id });
    attachCookie(res, payload.token);
    res.json({ ok: true, data: payload });
  } catch (error) {
    next(error);
  }
});

/** One-click demo merchant: applies database/seed.sql when it is missing. */
router.post("/demo", async (_req, res, next) => {
  try {
    const { rows } = await query(SESSION_SQL, [DEMO_EMAIL]);
    if (!rows[0]) {
      const seedFile = path.resolve(__dirname, "../../database/seed.sql");
      await query(fs.readFileSync(seedFile, "utf8").replace(/\\set[^\n]*\n/, ""));
    }
    const session = await query(SESSION_SQL, [DEMO_EMAIL]);
    if (!session.rows[0]) {
      return res.status(500).json({ ok: false, error: "Demo workspace could not be provisioned" });
    }
    const payload = await sessionPayload(session.rows[0]);
    attachCookie(res, payload.token);
    res.json({ ok: true, data: { ...payload, demoPassword: DEMO_PASSWORD } });
  } catch (error) {
    next(error);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ ok: true, data: { user: req.user, workspace: req.workspace } });
});

router.post("/logout", (_req, res) => {
  res.clearCookie(AUTH_COOKIE, { path: "/" });
  res.json({ ok: true, data: { signedOut: true } });
});

module.exports = router;
