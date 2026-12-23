"use strict";

const express = require("express");
const { z } = require("zod");

const { query, transaction } = require("../db");
const { requireAuth } = require("../middleware/auth");
const {
  ALLOWED_TRANSITIONS,
  STOCK_COMMITTED,
  computeTotals,
  moveInvoiceStock,
  nextInvoiceNumber,
} = require("../lib/invoicing");

const router = express.Router();
router.use(requireAuth);

const itemSchema = z.object({
  productId: z.string().uuid().nullable().optional(),
  description: z.string().trim().min(1).max(240),
  quantity: z.coerce.number().positive(),
  unitPrice: z.coerce.number().min(0),
  lineDiscount: z.coerce.number().min(0).optional(),
});

const invoiceSchema = z.object({
  customerName: z.string().trim().min(2).max(160),
  customerEmail: z.string().trim().email().optional().or(z.literal("")),
  customerPhone: z.string().trim().max(48).optional().or(z.literal("")),
  customerAddress: z.string().trim().max(500).optional().or(z.literal("")),
  issueDate: z.string().optional(),
  dueDate: z.string().optional(),
  taxRate: z.coerce.number().min(0).max(100).optional(),
  discountAmount: z.coerce.number().min(0).optional(),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  terms: z.string().trim().max(1000).optional().or(z.literal("")),
  status: z.enum(["draft", "sent", "paid"]).optional(),
  items: z.array(itemSchema).min(1),
});

const shape = (row) => ({
  id: row.id,
  number: row.number,
  status: row.status,
  customerName: row.customer_name,
  customerEmail: row.customer_email,
  customerPhone: row.customer_phone,
  customerAddress: row.customer_address,
  issueDate: row.issue_date,
  dueDate: row.due_date,
  currency: row.currency,
  subtotal: Number(row.subtotal),
  discountAmount: Number(row.discount_amount),
  taxRate: Number(row.tax_rate),
  taxAmount: Number(row.tax_amount),
  total: Number(row.total),
  amountPaid: Number(row.amount_paid),
  notes: row.notes,
  terms: row.terms,
  stockAppliedAt: row.stock_applied_at,
  createdByEmail: row.created_by_email,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** Rolls `sent` invoices past their due date to `overdue`. */
async function refreshOverdue(workspaceId) {
  await query(
    `UPDATE invoices SET status = 'overdue', updated_at = now()
      WHERE workspace_id = $1 AND status = 'sent' AND due_date < now()`,
    [workspaceId],
  );
}

router.get("/", async (req, res, next) => {
  try {
    await refreshOverdue(req.user.workspaceId);
    const clauses = ["i.workspace_id = $1"];
    const params = [req.user.workspaceId];

    if (req.query.status && req.query.status !== "all") {
      params.push(req.query.status);
      clauses.push(`i.status = $${params.length}`);
    }
    if (req.query.q) {
      params.push(`%${req.query.q}%`);
      clauses.push(`(i.number ILIKE $${params.length} OR i.customer_name ILIKE $${params.length})`);
    }

    const { rows } = await query(
      `SELECT i.*, count(it.id)::int AS item_count
         FROM invoices i LEFT JOIN invoice_items it ON it.invoice_id = i.id
        WHERE ${clauses.join(" AND ")}
        GROUP BY i.id
        ORDER BY i.issue_date DESC
        LIMIT ${Math.min(Number(req.query.limit) || 100, 500)}`,
      params,
    );

    const counts = await query(
      `SELECT status, count(*)::int AS count FROM invoices WHERE workspace_id = $1 GROUP BY status`,
      [req.user.workspaceId],
    );
    const summary = await query(
      `SELECT coalesce(sum(total - amount_paid) FILTER (WHERE status IN ('sent','overdue')),0)::numeric AS outstanding,
              coalesce(sum(amount_paid) FILTER (WHERE status = 'paid'),0)::numeric AS collected,
              coalesce(sum(total) FILTER (WHERE status = 'draft'),0)::numeric AS drafts
         FROM invoices WHERE workspace_id = $1`,
      [req.user.workspaceId],
    );

    res.json({
      ok: true,
      data: {
        items: rows.map((row) => ({ ...shape(row), itemCount: row.item_count })),
        total: rows.length,
        statusCounts: Object.fromEntries(counts.rows.map((row) => [row.status, row.count])),
        summary: {
          outstanding: Number(summary.rows[0].outstanding),
          collected: Number(summary.rows[0].collected),
          drafts: Number(summary.rows[0].drafts),
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const body = invoiceSchema.parse(req.body);
    const status = body.status || "draft";
    const totals = computeTotals(body.items, body.taxRate ?? req.workspace.defaultTaxRate, body.discountAmount ?? 0);
    const issueDate = body.issueDate ? new Date(body.issueDate) : new Date();
    const dueDate = body.dueDate ? new Date(body.dueDate) : new Date(issueDate.getTime() + 14 * 864e5);

    const created = await transaction(async (client) => {
      const number = await nextInvoiceNumber(client, req.user.workspaceId, req.workspace.invoicePrefix);
      const { rows } = await client.query(
        `INSERT INTO invoices (workspace_id, number, status, customer_name, customer_email,
             customer_phone, customer_address, issue_date, due_date, currency, subtotal,
             discount_amount, tax_rate, tax_amount, total, amount_paid, notes, terms,
             stock_applied_at, created_by_id, created_by_email)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
         RETURNING *`,
        [
          req.user.workspaceId, number, status, body.customerName, body.customerEmail || null,
          body.customerPhone || null, body.customerAddress || null, issueDate, dueDate,
          req.workspace.currency, totals.subtotal, totals.discountAmount, totals.taxRate,
          totals.taxAmount, totals.total, status === "paid" ? totals.total : 0,
          body.notes || null, body.terms || null,
          STOCK_COMMITTED.includes(status) ? new Date() : null, req.user.id, req.user.email,
        ],
      );
      const invoice = rows[0];

      for (const item of totals.items) {
        await client.query(
          `INSERT INTO invoice_items (invoice_id, product_id, sku, description, quantity,
               unit_price, line_discount, line_total, position)
           VALUES ($1,$2,(SELECT sku FROM products WHERE id = $2),$3,$4,$5,$6,$7,$8)`,
          [invoice.id, item.productId, item.description, item.quantity, item.unitPrice,
           item.lineDiscount, item.lineTotal, item.position],
        );
      }

      if (STOCK_COMMITTED.includes(status)) {
        await moveInvoiceStock(client, {
          workspaceId: req.user.workspaceId,
          invoiceId: invoice.id,
          invoiceNumber: number,
          lines: totals.items,
          direction: -1,
          actor: req.user,
        });
      }
      return invoice;
    });

    res.status(201).json({ ok: true, data: { invoice: shape(created), items: totals.items, warnings: [] } });
  } catch (error) {
    next(error);
  }
});

async function loadInvoice(req, res) {
  const invoice = await query(
    "SELECT * FROM invoices WHERE id = $1 AND workspace_id = $2",
    [req.params.id, req.user.workspaceId],
  );
  if (!invoice.rows[0]) {
    res.status(404).json({ ok: false, error: "Invoice not found" });
    return null;
  }
  const items = await query(
    "SELECT * FROM invoice_items WHERE invoice_id = $1 ORDER BY position",
    [invoice.rows[0].id],
  );
  return { invoice: invoice.rows[0], items: items.rows };
}

router.get("/:id", async (req, res, next) => {
  try {
    const loaded = await loadInvoice(req, res);
    if (!loaded) return;
    res.json({
      ok: true,
      data: {
        invoice: shape(loaded.invoice),
        items: loaded.items.map((item) => ({
          id: item.id,
          productId: item.product_id,
          sku: item.sku,
          description: item.description,
          quantity: Number(item.quantity),
          unitPrice: Number(item.unit_price),
          lineDiscount: Number(item.line_discount),
          lineTotal: Number(item.line_total),
          position: item.position,
        })),
        workspace: req.workspace,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/status", async (req, res, next) => {
  try {
    const { status, amountPaid } = z
      .object({ status: z.enum(["draft", "sent", "paid", "overdue", "cancelled"]), amountPaid: z.coerce.number().min(0).optional() })
      .parse(req.body);

    const updated = await transaction(async (client) => {
      const { rows } = await client.query(
        "SELECT * FROM invoices WHERE id = $1 AND workspace_id = $2 FOR UPDATE",
        [req.params.id, req.user.workspaceId],
      );
      const invoice = rows[0];
      if (!invoice) {
        const error = new Error("Invoice not found");
        error.status = 404;
        throw error;
      }
      if (invoice.status === status) return invoice;

      const allowed = ALLOWED_TRANSITIONS[invoice.status] || [];
      if (!allowed.includes(status)) {
        const error = new Error(
          `Cannot move an invoice from "${invoice.status}" to "${status}". Allowed: ${allowed.join(", ")}.`,
        );
        error.status = 409;
        throw error;
      }

      const { rows: items } = await client.query(
        "SELECT product_id, quantity FROM invoice_items WHERE invoice_id = $1 ORDER BY position",
        [invoice.id],
      );
      const lines = items.map((item) => ({ productId: item.product_id, quantity: Number(item.quantity) }));
      const wasCommitted = Boolean(invoice.stock_applied_at);
      const willCommit = STOCK_COMMITTED.includes(status);

      if (wasCommitted && !willCommit) {
        await moveInvoiceStock(client, {
          workspaceId: req.user.workspaceId, invoiceId: invoice.id, invoiceNumber: invoice.number,
          lines, direction: 1, actor: req.user, note: `Invoice ${invoice.number} ${status} — stock restored`,
        });
      } else if (!wasCommitted && willCommit) {
        await moveInvoiceStock(client, {
          workspaceId: req.user.workspaceId, invoiceId: invoice.id, invoiceNumber: invoice.number,
          lines, direction: -1, actor: req.user, note: `Invoice ${invoice.number} issued`,
        });
      }

      const paid =
        status === "paid"
          ? (amountPaid ?? Number(invoice.total))
          : status === "cancelled" || status === "draft"
            ? 0
            : Number(invoice.amount_paid);

      const { rows: saved } = await client.query(
        `UPDATE invoices SET status = $1, amount_paid = $2, stock_applied_at = $3, updated_at = now()
          WHERE id = $4 RETURNING *`,
        [status, paid, willCommit ? (invoice.stock_applied_at || new Date()) : null, invoice.id],
      );
      return saved[0];
    });

    res.json({
      ok: true,
      data: {
        invoice: shape(updated),
        stockEffect: STOCK_COMMITTED.includes(status) ? "reserved" : ["draft", "cancelled"].includes(status) ? "restored" : "none",
      },
    });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const result = await transaction(async (client) => {
      const { rows } = await client.query(
        "SELECT * FROM invoices WHERE id = $1 AND workspace_id = $2 FOR UPDATE",
        [req.params.id, req.user.workspaceId],
      );
      const invoice = rows[0];
      if (!invoice) {
        const error = new Error("Invoice not found");
        error.status = 404;
        throw error;
      }
      if (invoice.stock_applied_at) {
        const { rows: items } = await client.query(
          "SELECT product_id, quantity FROM invoice_items WHERE invoice_id = $1",
          [invoice.id],
        );
        await moveInvoiceStock(client, {
          workspaceId: req.user.workspaceId, invoiceId: invoice.id, invoiceNumber: invoice.number,
          lines: items.map((item) => ({ productId: item.product_id, quantity: Number(item.quantity) })),
          direction: 1, actor: req.user, note: `Invoice ${invoice.number} deleted — stock restored`,
        });
      }
      await client.query("DELETE FROM invoice_items WHERE invoice_id = $1", [invoice.id]);
      await client.query("DELETE FROM invoices WHERE id = $1", [invoice.id]);
      return invoice.number;
    });
    res.json({ ok: true, data: { deleted: true, number: result } });
  } catch (error) {
    next(error);
  }
});

/** Minimal print-ready HTML invoice (the Next.js app ships the full design). */
router.get("/:id/print", async (req, res, next) => {
  try {
    const loaded = await loadInvoice(req, res);
    if (!loaded) return;
    const { invoice, items } = loaded;
    const money = (value) =>
      `${req.workspace.currency} ${Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const rows = items
      .map(
        (item) =>
          `<tr><td>${item.description}${item.sku ? ` <small>(${item.sku})</small>` : ""}</td>
           <td style="text-align:right">${Number(item.quantity)}</td>
           <td style="text-align:right">${money(item.unit_price)}</td>
           <td style="text-align:right">${money(item.line_total)}</td></tr>`,
      )
      .join("");

    res.setHeader("content-type", "text/html; charset=utf-8");
    res.send(`<!doctype html><html><head><meta charset="utf-8"><title>${invoice.number}</title>
<style>body{font:14px/1.5 -apple-system,Segoe UI,sans-serif;color:#141a19;margin:40px}
h1{font-size:26px;letter-spacing:.08em}table{width:100%;border-collapse:collapse;margin-top:20px}
th,td{border-bottom:1px solid #e2ddd1;padding:8px;text-align:left}th{font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#6e7774}
.totals{margin-top:20px;text-align:right}.grand{font-size:20px;font-weight:700}</style></head>
<body><header><h1>INVOICE</h1><p>${invoice.number} · ${invoice.status.toUpperCase()}</p>
<p><strong>${req.workspace.name}</strong><br>${req.workspace.addressLine || ""} ${req.workspace.city || ""}</p></header>
<section><h3>Billed to</h3><p><strong>${invoice.customer_name}</strong><br>${invoice.customer_address || ""}<br>${invoice.customer_email || ""}</p>
<p>Issued ${new Date(invoice.issue_date).toDateString()} · Due ${new Date(invoice.due_date).toDateString()}</p></section>
<table><thead><tr><th>Description</th><th style="text-align:right">Qty</th><th style="text-align:right">Unit</th><th style="text-align:right">Amount</th></tr></thead><tbody>${rows}</tbody></table>
<div class="totals"><p>Subtotal ${money(invoice.subtotal)}</p><p>Tax (${Number(invoice.tax_rate)}%) ${money(invoice.tax_amount)}</p>
<p class="grand">Total ${money(invoice.total)}</p><p>Amount due ${money(Number(invoice.total) - Number(invoice.amount_paid))}</p></div>
<script>window.addEventListener('load',()=>setTimeout(()=>window.print(),350))</script></body></html>`);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
