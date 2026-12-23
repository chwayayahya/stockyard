"use strict";

const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const { ZodError } = require("zod");

const { pool, query } = require("./db");
const { AUTH_COOKIE, TOKEN_TTL_SECONDS } = require("./middleware/auth");

const PORT = Number(process.env.PORT || 4000);

const app = express();
app.disable("x-powered-by");
app.use(
  cors({
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",") : true,
    credentials: true,
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.get("/health", async (_req, res) => {
  try {
    await query("select 1");
    res.json({ ok: true, service: "stockyard-api", time: new Date().toISOString() });
  } catch (error) {
    res.status(500).json({ ok: false, error: "Database unavailable", code: "INTERNAL", details: null });
  }
});

app.use("/api/auth", require("./routes/auth"));
app.use("/api/products", require("./routes/products"));
app.use("/api/invoices", require("./routes/invoices"));
app.use("/api/stock-movements", require("./routes/movements"));

app.use((_req, res) => res.status(404).json({ ok: false, error: "Route not found", code: "NOT_FOUND", details: null }));

// Consistent error envelope: identical shape to the Next.js route handlers.
app.use((error, _req, res, _next) => {
  if (error instanceof ZodError) {
    const fields = {};
    for (const issue of error.issues) fields[issue.path.join(".") || "_form"] = issue.message;
    return res.status(422).json({ ok: false, error: "Validation failed", code: "VALIDATION_FAILED", details: fields });
  }
  if (error.status) {
    return res.status(error.status).json({
      ok: false,
      error: error.message,
      code: error.status === 404 ? "NOT_FOUND" : error.status === 409 ? "CONFLICT" : "INTERNAL",
      details: null,
    });
  }
  if (error.code === "23505") {
    return res.status(409).json({
      ok: false,
      error: "That value already exists — SKUs, invoice numbers and emails must be unique.",
      code: "CONFLICT",
      details: error.detail || null,
    });
  }
  if (error.code === "23503" || error.code === "23514") {
    return res.status(422).json({ ok: false, error: "A referenced or ranged value is invalid.", code: "VALIDATION_FAILED", details: error.detail || null });
  }
  console.error("[api] unhandled error", error);
  return res.status(500).json({ ok: false, error: "Something went wrong on our side.", code: "INTERNAL", details: null });
});

/** Applies backend/database/schema.sql (idempotent DDL) before serving. */
async function bootstrapSchema() {
  const file = path.resolve(__dirname, "../database/schema.sql");
  if (!fs.existsSync(file)) return false;
  await query(fs.readFileSync(file, "utf8"));
  return true;
}

async function start() {
  try {
    const applied = await bootstrapSchema();
    console.log(applied ? "[db] schema verified" : "[db] schema.sql missing, skipping bootstrap");
  } catch (error) {
    console.warn("[db] schema bootstrap failed:", error.message);
  }

  app.listen(PORT, () => {
    console.log(`Stockyard API listening on http://localhost:${PORT}`);
    console.log(`Session cookie "${AUTH_COOKIE}" · token TTL ${TOKEN_TTL_SECONDS}s`);
  });
}

const shutdown = async () => {
  await pool.end().catch(() => undefined);
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

start().catch((error) => {
  console.error("Failed to start:", error);
  process.exit(1);
});

module.exports = app;
