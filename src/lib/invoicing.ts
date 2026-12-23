import { db } from "@/db";
import {
  invoiceItems,
  invoices,
  products,
  stockMovements,
  workspaces,
  type InvoiceItem,
  type StockMovementType,
} from "@/db/schema";
import { and, eq, lt } from "drizzle-orm";
import { computeInvoiceTotals, round3, type LineInput } from "./money";

// Re-exported so server modules keep a single import path.
export { computeInvoiceTotals, round3 };
export type { LineInput };

type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Anything that can run queries — the pooled `db` handle or a `tx` inside a
 * transaction. Lets the stock helpers be reused by the seeder.
 */
export type Queryable = Pick<Tx, "insert" | "update" | "select">;

export type Actor = { id: string; email: string };

/** Reserves the next sequential invoice number with a row lock (race-safe). */
export async function nextInvoiceNumber(
  tx: Tx,
  workspaceId: string,
  prefix: string,
): Promise<string> {
  const rows = await tx
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .for("update");
  const counter = (rows[0]?.invoiceCounter ?? 0) + 1;
  await tx
    .update(workspaces)
    .set({ invoiceCounter: counter, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
  const year = new Date().getFullYear();
  return `${prefix || "INV"}-${year}-${String(counter).padStart(4, "0")}`;
}

export async function recordMovement(
  tx: Queryable,
  input: {
    workspaceId: string;
    productId: string;
    type: StockMovementType;
    quantityChange: number;
    quantityAfter: number;
    note?: string | null;
    unitCostSnapshot?: number | null;
    referenceType?: string | null;
    referenceId?: string | null;
    referenceLabel?: string | null;
    actor?: Actor | null;
  },
) {
  await tx.insert(stockMovements).values({
    workspaceId: input.workspaceId,
    productId: input.productId,
    type: input.type,
    quantityChange: round3(input.quantityChange),
    quantityAfter: round3(input.quantityAfter),
    note: input.note ?? null,
    unitCostSnapshot: input.unitCostSnapshot ?? null,
    referenceType: input.referenceType ?? null,
    referenceId: input.referenceId ?? null,
    referenceLabel: input.referenceLabel ?? null,
    createdById: input.actor?.id ?? null,
    createdByEmail: input.actor?.email ?? null,
  });
}

type StockLine = Pick<InvoiceItem, "productId" | "quantity" | "description">;

/**
 * Atomically moves stock for an invoice. `direction: -1` decrements when an
 * invoice is issued (Sent/Paid); `+1` restores it on cancel/delete/rollback.
 * Each product row is locked with SELECT ... FOR UPDATE before the write.
 */
export async function moveInvoiceStock(
  tx: Queryable,
  input: {
    workspaceId: string;
    invoiceId: string;
    invoiceNumber: string;
    lines: StockLine[];
    direction: -1 | 1;
    actor?: Actor | null;
    note?: string;
  },
) {
  const { workspaceId, invoiceId, invoiceNumber, lines, direction, actor } = input;

  for (const line of lines) {
    if (!line.productId) continue;
    const rows = await tx
      .select()
      .from(products)
      .where(and(eq(products.id, line.productId), eq(products.workspaceId, workspaceId)))
      .for("update");
    const product = rows[0];
    if (!product) continue;

    const change = round3(line.quantity * direction);
    if (change === 0) continue;
    const after = round3(product.stockQty + change);

    await tx
      .update(products)
      .set({ stockQty: after, updatedAt: new Date() })
      .where(eq(products.id, product.id));

    await recordMovement(tx, {
      workspaceId,
      productId: product.id,
      type: direction === -1 ? "sale" : "sale_reversal",
      quantityChange: change,
      quantityAfter: after,
      note: input.note ?? (direction === -1 ? "Invoice issued" : "Invoice reversed"),
      unitCostSnapshot: product.unitCost,
      referenceType: "invoice",
      referenceId: invoiceId,
      referenceLabel: invoiceNumber,
      actor,
    });
  }
}

/** Flips `sent` invoices past their due date to `overdue`. */
export async function refreshOverdueInvoices(workspaceId: string) {
  await db
    .update(invoices)
    .set({ status: "overdue", updatedAt: new Date() })
    .where(
      and(
        eq(invoices.workspaceId, workspaceId),
        eq(invoices.status, "sent"),
        lt(invoices.dueDate, new Date()),
      ),
    );
}

export async function loadInvoiceItems(invoiceId: string): Promise<InvoiceItem[]> {
  return db
    .select()
    .from(invoiceItems)
    .where(eq(invoiceItems.invoiceId, invoiceId))
    .orderBy(invoiceItems.position);
}

/** `true` when the invoice currently holds stock (sent, paid or overdue). */
export function stockIsCommitted(status: string, stockAppliedAt: Date | null) {
  return Boolean(stockAppliedAt) && ["sent", "paid", "overdue"].includes(status);
}
