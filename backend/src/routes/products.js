"use strict";

const express = require("express");
const { z } = require("zod");

const { query, transaction } = require("../db");
const { requireAuth } = require("../middleware/auth");
const { recordMovement, round3 } = require("../lib/invoicing");

const router = express.Router();
router.use(requireAuth);

const productSchema = z.object({
  sku: z.string().trim().min(2).max(48).regex(/^[A-Za-z0-9._-]+$/),
  name: z.string().trim().min(2).max(180),
  category: z.string().trim().min(1).max(80).default("General"),
  unit: z.string().trim().min(1).max(16).default("pcs"),
  unitCost: z.coerce.number().min(0).default(0),
  sellingPrice: z.coerce.number().min(0).default(0),
  stockQty: z.coerce.number().min(0).default(0),
  reorderThreshold: z.coerce.number().min(0).default(5),
  supplier: z.string().trim().max(140).optional(),
  description: z.string().trim().max(1000).optional(),
  barcode: z.string().trim().max(48).optional(),
  isActive: z.coerce.boolean().default(true),
});

const adjustSchema = z.object({
  type: z.enum(["restock", "damage", "correction"]),
  quantity: z.coerce.number().min(0),
  note: z.string().trim().max(300).optional(),
  unitCost: z.coerce.number().min(0).optional(),
});

const shape = (row) => ({
  id: row.id,
  sku: row.sku,
  name: row.name,
  category: row.category,
  unit: row.unit,
  description: row.description,
  supplier: row.supplier,
  barcode: row.barcode,
  unitCost: Number(row.unit_cost),
  sellingPrice: Number(row.selling_price),
  stockQty: Number(row.stock_qty),
  reorderThreshold: Number(row.reorder_threshold),
  isActive: row.is_active,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  isLow: Number(row.stock_qty) <= Number(row.reorder_threshold),
  isOut: Number(row.stock_qty) <= 0,
});

router.get("/", async (req, res, next) => {
  try {
    const clauses = ["workspace_id = $1"];
    const params = [req.user.workspaceId];
    if (req.query.q) {
      params.push(`%${req.query.q}%`);
      clauses.push(`(name ILIKE $${params.length} OR sku ILIKE $${params.length} OR category ILIKE $${params.length} OR coalesce(supplier,'') ILIKE $${params.length})`);
    }
    if (req.query.category && req.query.category !== "all") {
      params.push(req.query.category);
      clauses.push(`category = $${params.length}`);
    }
    if (req.query.stock === "low") clauses.push("stock_qty <= reorder_threshold AND stock_qty > 0");
    if (req.query.stock === "out") clauses.push("stock_qty <= 0");
    if (req.query.stock === "healthy") clauses.push("stock_qty > reorder_threshold");

    const sort = { name: "name ASC", sku: "sku ASC", stock: "stock_qty DESC", value: "(stock_qty * selling_price) DESC" }[req.query.sort] || "updated_at DESC";

    const { rows } = await query(
      `SELECT * FROM products WHERE ${clauses.join(" AND ")} ORDER BY ${sort} LIMIT 500`,
      params,
    );
    const summary = await query(
      `SELECT count(*)::int AS skus,
              coalesce(sum(stock_qty),0)::numeric AS units,
              coalesce(sum(stock_qty * unit_cost),0)::numeric AS stock_value,
              coalesce(sum(stock_qty * selling_price),0)::numeric AS retail_value,
              count(*) FILTER (WHERE stock_qty <= reorder_threshold AND stock_qty > 0)::int AS low_stock,
              count(*) FILTER (WHERE stock_qty <= 0)::int AS out_of_stock
         FROM products WHERE workspace_id = $1 AND is_active`,
      [req.user.workspaceId],
    );
    const categories = await query(
      `SELECT category, count(*)::int AS count FROM products
        WHERE workspace_id = $1 GROUP BY category ORDER BY count DESC`,
      [req.user.workspaceId],
    );

    res.json({
      ok: true,
      data: {
        items: rows.map(shape),
        total: rows.length,
        categories: categories.rows,
        summary: {
          skus: summary.rows[0].skus,
          units: Number(summary.rows[0].units),
          stockValue: Number(summary.rows[0].stock_value),
          retailValue: Number(summary.rows[0].retail_value),
          lowStock: summary.rows[0].low_stock,
          outOfStock: summary.rows[0].out_of_stock,
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

/** CSV export of the inventory valuation. */
router.get("/export/csv", async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT * FROM products WHERE workspace_id = $1 ORDER BY category, sku`,
      [req.user.workspaceId],
    );
    const header = "SKU,Product,Category,Unit,Unit cost,Selling price,Stock qty,Reorder at,Status";
    const body = rows.map((row) =>
      [
        row.sku,
        `"${row.name.replace(/"/g, '""')}"`,
        row.category,
        row.unit,
        Number(row.unit_cost).toFixed(2),
        Number(row.selling_price).toFixed(2),
        Number(row.stock_qty),
        Number(row.reorder_threshold),
        row.is_active ? "Active" : "Archived",
      ].join(","),
    );
    res.setHeader("content-type", "text/csv; charset=utf-8");
    res.setHeader("content-disposition", 'attachment; filename="inventory.csv"');
    res.send(`\uFEFF${[header, ...body].join("\r\n")}\r\n`);
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const body = productSchema.parse(req.body);
    const duplicate = await query(
      "SELECT name FROM products WHERE workspace_id = $1 AND sku = $2",
      [req.user.workspaceId, body.sku.toUpperCase()],
    );
    if (duplicate.rows[0]) {
      return res.status(409).json({
        ok: false,
        error: `SKU "${body.sku}" is already used by "${duplicate.rows[0].name}".`,
      });
    }

    const created = await transaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO products (workspace_id, sku, name, category, unit, unit_cost, selling_price,
             stock_qty, reorder_threshold, supplier, description, barcode, is_active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [
          req.user.workspaceId, body.sku.toUpperCase(), body.name, body.category, body.unit,
          body.unitCost, body.sellingPrice, body.stockQty, body.reorderThreshold,
          body.supplier || null, body.description || null, body.barcode || null, body.isActive,
        ],
      );
      if (Number(rows[0].stock_qty) > 0) {
        await recordMovement(client, {
          workspaceId: req.user.workspaceId,
          productId: rows[0].id,
          type: "initial",
          quantityChange: Number(rows[0].stock_qty),
          quantityAfter: Number(rows[0].stock_qty),
          note: "Opening balance set on product creation",
          unitCostSnapshot: Number(rows[0].unit_cost),
          actor: req.user,
        });
      }
      return rows[0];
    });

    res.status(201).json({ ok: true, data: shape(created) });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const { rows } = await query(
      "SELECT * FROM products WHERE id = $1 AND workspace_id = $2",
      [req.params.id, req.user.workspaceId],
    );
    if (!rows[0]) return res.status(404).json({ ok: false, error: "Product not found" });

    const movements = await query(
      `SELECT * FROM stock_movements WHERE product_id = $1 ORDER BY created_at DESC LIMIT 25`,
      [rows[0].id],
    );
    res.json({
      ok: true,
      data: { product: shape(rows[0]), movements: movements.rows },
    });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const { rows } = await query(
      "SELECT * FROM products WHERE id = $1 AND workspace_id = $2",
      [req.params.id, req.user.workspaceId],
    );
    const current = rows[0];
    if (!current) return res.status(404).json({ ok: false, error: "Product not found" });

    const body = productSchema.partial().parse(req.body);
    const next = { ...shape(current), ...body, sku: body.sku ? body.sku.toUpperCase() : current.sku };

    const updated = await transaction(async (client) => {
      const { rows: saved } = await client.query(
        `UPDATE products SET sku=$1, name=$2, category=$3, unit=$4, unit_cost=$5, selling_price=$6,
            stock_qty=$7, reorder_threshold=$8, supplier=$9, description=$10, barcode=$11,
            is_active=$12, updated_at=now()
          WHERE id=$13 RETURNING *`,
        [
          next.sku, next.name, next.category, next.unit, next.unitCost, next.sellingPrice,
          next.stockQty, next.reorderThreshold, next.supplier || null, next.description || null,
          next.barcode || null, next.isActive, current.id,
        ],
      );
      const delta = round3(Number(next.stockQty) - Number(current.stock_qty));
      if (delta !== 0) {
        await recordMovement(client, {
          workspaceId: req.user.workspaceId,
          productId: current.id,
          type: "correction",
          quantityChange: delta,
          quantityAfter: Number(next.stockQty),
          note: "Stock edited from the product form",
          unitCostSnapshot: Number(next.unitCost),
          actor: req.user,
        });
      }
      return saved[0];
    });

    res.json({ ok: true, data: shape(updated) });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const usage = await query(
      "SELECT count(*)::int AS count FROM invoice_items WHERE product_id = $1",
      [req.params.id],
    );
    if (usage.rows[0].count > 0) {
      await query(
        "UPDATE products SET is_active = false, updated_at = now() WHERE id = $1 AND workspace_id = $2",
        [req.params.id, req.user.workspaceId],
      );
      return res.json({
        ok: true,
        data: { archived: true, deleted: false, message: "Archived — referenced by invoices." },
      });
    }
    await query("DELETE FROM products WHERE id = $1 AND workspace_id = $2", [
      req.params.id,
      req.user.workspaceId,
    ]);
    res.json({ ok: true, data: { archived: false, deleted: true } });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/adjust", async (req, res, next) => {
  try {
    const body = adjustSchema.parse(req.body);
    const result = await transaction(async (client) => {
      const { rows } = await client.query(
        "SELECT * FROM products WHERE id = $1 AND workspace_id = $2 FOR UPDATE",
        [req.params.id, req.user.workspaceId],
      );
      const product = rows[0];
      if (!product) {
        const error = new Error("Product not found");
        error.status = 404;
        throw error;
      }
      const current = Number(product.stock_qty);
      const delta =
        body.type === "restock"
          ? body.quantity
          : body.type === "damage"
            ? -body.quantity
            : round3(body.quantity - current);
      const after = round3(current + delta);

      await client.query(
        `UPDATE products SET stock_qty = $1, unit_cost = $2, updated_at = now() WHERE id = $3`,
        [after, body.unitCost ?? Number(product.unit_cost), product.id],
      );
      await recordMovement(client, {
        workspaceId: req.user.workspaceId,
        productId: product.id,
        type: body.type,
        quantityChange: delta,
        quantityAfter: after,
        note: body.note || null,
        unitCostSnapshot: body.unitCost ?? Number(product.unit_cost),
        referenceType: "manual_adjustment",
        actor: req.user,
      });
      return { previousQty: current, delta, stockQty: after };
    });

    res.json({ ok: true, data: result });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
