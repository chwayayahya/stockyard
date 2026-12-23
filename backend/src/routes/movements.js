"use strict";

const express = require("express");
const { query } = require("../db");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth);

/** Stock audit ledger — filter by product or movement type. */
router.get("/", async (req, res, next) => {
  try {
    const clauses = ["m.workspace_id = $1"];
    const params = [req.user.workspaceId];

    if (req.query.productId) {
      params.push(req.query.productId);
      clauses.push(`m.product_id = $${params.length}`);
    }
    if (req.query.type && req.query.type !== "all") {
      params.push(req.query.type);
      clauses.push(`m.type = $${params.length}`);
    }
    params.push(Math.min(Number(req.query.limit) || 100, 500));

    const { rows } = await query(
      `SELECT m.*, p.sku, p.name AS product_name, p.unit, p.stock_qty, p.reorder_threshold
         FROM stock_movements m
         JOIN products p ON p.id = m.product_id
        WHERE ${clauses.join(" AND ")}
        ORDER BY m.created_at DESC
        LIMIT $${params.length}`,
      params,
    );

    res.json({
      ok: true,
      data: {
        items: rows.map((row) => ({
          id: row.id,
          productId: row.product_id,
          type: row.type,
          quantityChange: Number(row.quantity_change),
          quantityAfter: Number(row.quantity_after),
          unitCostSnapshot: row.unit_cost_snapshot === null ? null : Number(row.unit_cost_snapshot),
          note: row.note,
          referenceType: row.reference_type,
          referenceId: row.reference_id,
          referenceLabel: row.reference_label,
          createdByEmail: row.created_by_email,
          createdAt: row.created_at,
          product: {
            id: row.product_id,
            sku: row.sku,
            name: row.product_name,
            unit: row.unit,
            stockQty: Number(row.stock_qty),
            reorderThreshold: Number(row.reorder_threshold),
          },
        })),
      },
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
