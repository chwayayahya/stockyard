"use strict";

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const round3 = (value) => Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;

const STOCK_COMMITTED = ["sent", "paid", "overdue"];

const ALLOWED_TRANSITIONS = {
  draft: ["sent", "paid", "cancelled"],
  sent: ["paid", "overdue", "draft", "cancelled"],
  overdue: ["paid", "sent", "draft", "cancelled"],
  paid: ["sent", "cancelled"],
  cancelled: ["draft", "sent"],
};

function computeTotals(lines, taxRate = 0, discountAmount = 0) {
  const items = lines.map((line, index) => {
    const quantity = round3(line.quantity);
    const unitPrice = round2(line.unitPrice);
    const gross = round2(quantity * unitPrice);
    const lineDiscount = round2(Math.min(Math.max(Number(line.lineDiscount) || 0, 0), gross));
    return {
      position: index,
      productId: line.productId || null,
      sku: line.sku || null,
      description: line.description,
      quantity,
      unitPrice,
      lineDiscount,
      lineTotal: round2(gross - lineDiscount),
    };
  });

  const subtotal = round2(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const discount = round2(Math.min(Math.max(Number(discountAmount) || 0, 0), subtotal));
  const taxable = round2(subtotal - discount);
  const rate = Math.min(Math.max(Number(taxRate) || 0, 0), 100);
  const taxAmount = round2((taxable * rate) / 100);

  return { items, subtotal, discountAmount: discount, taxRate: rate, taxAmount, total: round2(taxable + taxAmount) };
}

/** Reserves the next invoice number with SELECT … FOR UPDATE (race-safe). */
async function nextInvoiceNumber(client, workspaceId, prefix = "INV") {
  const { rows } = await client.query(
    "SELECT invoice_counter FROM workspaces WHERE id = $1 FOR UPDATE",
    [workspaceId],
  );
  const counter = (rows[0]?.invoice_counter ?? 0) + 1;
  await client.query(
    "UPDATE workspaces SET invoice_counter = $1, updated_at = now() WHERE id = $2",
    [counter, workspaceId],
  );
  return `${prefix}-${new Date().getFullYear()}-${String(counter).padStart(4, "0")}`;
}

async function recordMovement(client, movement) {
  await client.query(
    `INSERT INTO stock_movements (
       workspace_id, product_id, type, quantity_change, quantity_after,
       unit_cost_snapshot, note, reference_type, reference_id, reference_label,
       created_by_id, created_by_email
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      movement.workspaceId,
      movement.productId,
      movement.type,
      round3(movement.quantityChange),
      round3(movement.quantityAfter),
      movement.unitCostSnapshot ?? null,
      movement.note ?? null,
      movement.referenceType ?? null,
      movement.referenceId ?? null,
      movement.referenceLabel ?? null,
      movement.actor?.id ?? null,
      movement.actor?.email ?? null,
    ],
  );
}

/**
 * direction -1 reserves stock when an invoice is issued, +1 restores it when
 * the invoice is cancelled, reopened or deleted. Product rows are locked first.
 */
async function moveInvoiceStock(client, { workspaceId, invoiceId, invoiceNumber, lines, direction, actor, note }) {
  for (const line of lines) {
    if (!line.productId) continue;
    const { rows } = await client.query(
      "SELECT id, stock_qty, unit_cost FROM products WHERE id = $1 AND workspace_id = $2 FOR UPDATE",
      [line.productId, workspaceId],
    );
    const product = rows[0];
    if (!product) continue;

    const change = round3(Number(line.quantity) * direction);
    if (change === 0) continue;
    const after = round3(Number(product.stock_qty) + change);

    await client.query("UPDATE products SET stock_qty = $1, updated_at = now() WHERE id = $2", [
      after,
      product.id,
    ]);

    await recordMovement(client, {
      workspaceId,
      productId: product.id,
      type: direction === -1 ? "sale" : "sale_reversal",
      quantityChange: change,
      quantityAfter: after,
      note: note || (direction === -1 ? "Invoice issued" : "Invoice reversed"),
      unitCostSnapshot: Number(product.unit_cost),
      referenceType: "invoice",
      referenceId: invoiceId,
      referenceLabel: invoiceNumber,
      actor,
    });
  }
}

module.exports = {
  ALLOWED_TRANSITIONS,
  STOCK_COMMITTED,
  computeTotals,
  moveInvoiceStock,
  nextInvoiceNumber,
  recordMovement,
  round2,
  round3,
};
