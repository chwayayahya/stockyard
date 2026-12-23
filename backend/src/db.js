"use strict";

const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
require("dotenv").config();

const { Pool } = require("pg");

const DATABASE_URL =
  process.env.DATABASE_URL ||
  "postgresql://postgres:postgres@127.0.0.1:5432/app_db";

const pool = new Pool({ connectionString: DATABASE_URL, max: 10 });

pool.on("error", (error) => {
  console.error("[db] idle client error", error.message);
});

const query = (text, params) => pool.query(text, params);

/**
 * Runs `fn(client)` inside a BEGIN/COMMIT block and rolls back on any throw.
 * Invoice stock reservation depends on this being atomic.
 */
async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, transaction, DATABASE_URL };
