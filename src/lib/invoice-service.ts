import { db } from "@/db";
import {
  invoiceItems,
  invoices,
  products,
  type Invoice,
  type InvoiceItem,
  type InvoiceStatus,
} from "@/db/schema";
import { and, asc, eq, inArray } from "drizzle-orm";
import {
  computeInvoiceTotals,
  moveInvoiceStock,
  nextInvoiceNumber,
  round3,
  type Actor,
  type LineInput,
} from "./invoicing";
import { badRequest, conflict, notFound } from "./http";
import { addDays } from "./format";

export const STOCK_COMMITTED_STATUSES: InvoiceStatus[] = ["sent", "paid", "overdue"];

const ALLOWED_TRANSITIONS: Record<InvoiceStatus, InvoiceStatus[]> = {
  draft: ["sent", "paid", "cancelled"],
  sent: ["paid", "overdue", "draft", "cancelled"],
  overdue: ["paid", "sent", "draft", "cancelled"],
  paid: ["sent", "cancelled"],
  cancelled: ["draft", "sent"],
};

export type InvoiceWithItems = {
  invoice: Invoice & Record<string, unknown>;
  items: InvoiceItem[];
};

function numericInvoice(row: Invoice) {
  return {
    ...row,
    subtotal: Number(row.subtotal),
    discountAmount: Number(row.discountAmount),
    taxRate: Number(row.taxRate),
    taxAmount: Number(row.taxAmount),
    total: Number(row.total),
    amountPaid: Number(row.amountPaid),
  };
}

function numericItem(row: InvoiceItem) {
  return {
    ...row,
    quantity: Number(row.quantity),
    unitPrice: Number(row.unitPrice),
    lineDiscount: Number(row.lineDiscount),
    lineTotal: Number(row.lineTotal),
  };
}

export async function loadInvoice(workspaceId: string, invoiceId: string) {
  const rows = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, invoiceId), eq(invoices.workspaceId, workspaceId)))
    .limit(1);
  if (!rows[0]) throw notFound("Invoice not found in this workspace.");

  const items = await db
    .select()
    .from(invoiceItems)
    .where(eq(invoiceItems.invoiceId, rows[0].id))
    .orderBy(asc(invoiceItems.position));

  return { invoice: numericInvoice(rows[0]), items: items.map(numericItem) };
}

/** Resolves every product-backed line and returns oversell warnings. */
async function resolveLines(workspaceId: string, lines: LineInput[]) {
  const productIds = lines
    .map((line) => line.productId)
    .filter((id): id is string => Boolean(id));

  const catalog = productIds.length
    ? await db
        .select()
        .from(products)
        .where(and(inArray(products.id, productIds), eq(products.workspaceId, workspaceId)))
    : [];

  const byId = new Map(catalog.map((product) => [product.id, product]));
  const warnings: string[] = [];

  const resolved = lines.map((line) => {
    if (!line.productId) return { ...line, sku: line.sku ?? null };
    const product = byId.get(line.productId);
    if (!product) {
      throw badRequest(`Product ${line.productId} is not part of this workspace catalog.`);
    }
    const available = Number(product.stockQty);
    if (line.quantity > available) {
      warnings.push(
        `${product.sku} · ${product.name}: invoicing ${round3(line.quantity)} but only ${round3(
          available,
        )} on hand — stock will go negative.`,
      );
    }
    return {
      ...line,
      sku: product.sku,
      description: line.description || product.name,
      unitPrice: line.unitPrice ?? Number(product.sellingPrice),
    };
  });

  return { resolved, warnings };
}

export async function createInvoice(input: {
  workspaceId: string;
  workspaceName: string;
  currency: string;
  defaultTaxRate: number;
  invoicePrefix: string;
  actor: Actor;
  body: {
    customerName: string;
    customerEmail?: string | null;
    customerPhone?: string | null;
    customerAddress?: string | null;
    issueDate?: string;
    dueDate?: string;
    taxRate?: number;
    discountAmount?: number;
    notes?: string | null;
    terms?: string | null;
    status?: InvoiceStatus;
    items: LineInput[];
  };
}) {
  const { workspaceId, actor, body } = input;
  const status: InvoiceStatus = body.status ?? "draft";
  const { resolved, warnings } = await resolveLines(workspaceId, body.items);

  const totals = computeInvoiceTotals(
    resolved,
    body.taxRate ?? input.defaultTaxRate,
    body.discountAmount ?? 0,
  );

  const issueDate = body.issueDate ? new Date(body.issueDate) : new Date();
  const dueDate = body.dueDate ? new Date(body.dueDate) : addDays(issueDate, 14);

  const invoice = await db.transaction(async (tx) => {
    const number = await nextInvoiceNumber(tx, workspaceId, input.invoicePrefix);

    const [created] = await tx
      .insert(invoices)
      .values({
        workspaceId,
        number,
        status,
        customerName: body.customerName,
        customerEmail: body.customerEmail || null,
        customerPhone: body.customerPhone || null,
        customerAddress: body.customerAddress || null,
        issueDate,
        dueDate,
        currency: input.currency,
        subtotal: totals.subtotal,
        discountAmount: totals.discountAmount,
        taxRate: totals.taxRate,
        taxAmount: totals.taxAmount,
        total: totals.total,
        amountPaid: status === "paid" ? totals.total : 0,
        notes: body.notes || null,
        terms: body.terms || null,
        stockAppliedAt: STOCK_COMMITTED_STATUSES.includes(status) ? new Date() : null,
        createdById: actor.id,
        createdByEmail: actor.email,
      })
      .returning();

    await tx.insert(invoiceItems).values(
      totals.items.map((item) => ({
        invoiceId: created.id,
        productId: item.productId,
        sku: item.sku,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineDiscount: item.lineDiscount,
        lineTotal: item.lineTotal,
        position: item.position,
      })),
    );

    if (STOCK_COMMITTED_STATUSES.includes(status)) {
      await moveInvoiceStock(tx, {
        workspaceId,
        invoiceId: created.id,
        invoiceNumber: created.number,
        lines: totals.items,
        direction: -1,
        actor,
        note: `Invoice ${created.number} issued`,
      });
    }

    return created;
  });

  return { invoice: numericInvoice(invoice), items: totals.items, warnings };
}

export async function updateInvoice(input: {
  workspaceId: string;
  invoiceId: string;
  actor: Actor;
  body: Partial<{
    customerName: string;
    customerEmail: string | null;
    customerPhone: string | null;
    customerAddress: string | null;
    issueDate: string;
    dueDate: string;
    taxRate: number;
    discountAmount: number;
    notes: string | null;
    terms: string | null;
    items: LineInput[];
  }>;
}) {
  const { workspaceId, invoiceId, actor, body } = input;
  const existing = await loadInvoice(workspaceId, invoiceId);

  if (existing.invoice.status === "paid") {
    throw conflict("Paid invoices are locked. Cancel or reopen the invoice before editing.");
  }
  if (existing.invoice.status === "cancelled") {
    throw conflict("Cancelled invoices are locked. Reopen as a draft before editing.");
  }

  const resolution = body.items ? await resolveLines(workspaceId, body.items) : null;

  const lines = resolution
    ? resolution.resolved
    : existing.items.map((item) => ({
        productId: item.productId,
        sku: item.sku,
        description: item.description,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        lineDiscount: Number(item.lineDiscount),
      }));

  const warnings = resolution?.warnings ?? [];

  const totals = computeInvoiceTotals(
    lines,
    body.taxRate ?? Number(existing.invoice.taxRate),
    body.discountAmount ?? Number(existing.invoice.discountAmount),
  );

  const committed = Boolean(existing.invoice.stockAppliedAt);

  const updated = await db.transaction(async (tx) => {
    if (committed) {
      // Put the previously reserved stock back before applying the new lines.
      await moveInvoiceStock(tx, {
        workspaceId,
        invoiceId,
        invoiceNumber: existing.invoice.number,
        lines: existing.items,
        direction: 1,
        actor,
        note: `Invoice ${existing.invoice.number} edited — previous lines released`,
      });
    }

    await tx
      .update(invoices)
      .set({
        ...(body.customerName !== undefined ? { customerName: body.customerName } : {}),
        ...(body.customerEmail !== undefined
          ? { customerEmail: body.customerEmail || null }
          : {}),
        ...(body.customerPhone !== undefined
          ? { customerPhone: body.customerPhone || null }
          : {}),
        ...(body.customerAddress !== undefined
          ? { customerAddress: body.customerAddress || null }
          : {}),
        ...(body.issueDate !== undefined ? { issueDate: new Date(body.issueDate) } : {}),
        ...(body.dueDate !== undefined ? { dueDate: new Date(body.dueDate) } : {}),
        ...(body.notes !== undefined ? { notes: body.notes || null } : {}),
        ...(body.terms !== undefined ? { terms: body.terms || null } : {}),
        subtotal: totals.subtotal,
        discountAmount: totals.discountAmount,
        taxRate: totals.taxRate,
        taxAmount: totals.taxAmount,
        total: totals.total,
        updatedAt: new Date(),
      })
      .where(eq(invoices.id, invoiceId));

    if (body.items) {
      await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, invoiceId));
      await tx.insert(invoiceItems).values(
        totals.items.map((item) => ({
          invoiceId,
          productId: item.productId,
          sku: item.sku,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineDiscount: item.lineDiscount,
          lineTotal: item.lineTotal,
          position: item.position,
        })),
      );

      if (committed) {
        await moveInvoiceStock(tx, {
          workspaceId,
          invoiceId,
          invoiceNumber: existing.invoice.number,
          lines: totals.items,
          direction: -1,
          actor,
          note: `Invoice ${existing.invoice.number} edited — new lines reserved`,
        });
      }
    }

    const [row] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
    return row;
  });

  return { invoice: numericInvoice(updated), items: totals.items, warnings };
}

export async function setInvoiceStatus(input: {
  workspaceId: string;
  invoiceId: string;
  status: InvoiceStatus;
  amountPaid?: number;
  actor: Actor;
}) {
  const { workspaceId, invoiceId, status, actor } = input;

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, invoiceId), eq(invoices.workspaceId, workspaceId)))
      .for("update");
    const invoice = rows[0];
    if (!invoice) throw notFound("Invoice not found in this workspace.");

    if (invoice.status === status) return invoice;

    const allowed = ALLOWED_TRANSITIONS[invoice.status as InvoiceStatus] ?? [];
    if (!allowed.includes(status)) {
      throw conflict(
        `Cannot move an invoice from "${invoice.status}" to "${status}". Allowed: ${allowed.join(
          ", ",
        ) || "none"}.`,
      );
    }

    const items = await tx
      .select()
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, invoiceId))
      .orderBy(asc(invoiceItems.position));

    const wasCommitted = Boolean(invoice.stockAppliedAt);
    const willCommit = STOCK_COMMITTED_STATUSES.includes(status);

    if (wasCommitted && !willCommit) {
      await moveInvoiceStock(tx, {
        workspaceId,
        invoiceId,
        invoiceNumber: invoice.number,
        lines: items,
        direction: 1,
        actor,
        note: `Invoice ${invoice.number} ${status} — stock restored`,
      });
    } else if (!wasCommitted && willCommit) {
      await moveInvoiceStock(tx, {
        workspaceId,
        invoiceId,
        invoiceNumber: invoice.number,
        lines: items,
        direction: -1,
        actor,
        note: `Invoice ${invoice.number} issued`,
      });
    }

    const total = Number(invoice.total);
    const amountPaid =
      status === "paid"
        ? (input.amountPaid ?? total)
        : status === "cancelled" || status === "draft"
          ? 0
          : (input.amountPaid ?? Number(invoice.amountPaid));

    const [row] = await tx
      .update(invoices)
      .set({
        status,
        amountPaid,
        stockAppliedAt: willCommit ? (invoice.stockAppliedAt ?? new Date()) : null,
        updatedAt: new Date(),
      })
      .where(eq(invoices.id, invoiceId))
      .returning();

    return row;
  });

  return numericInvoice(updated);
}

export async function deleteInvoice(workspaceId: string, invoiceId: string, actor: Actor) {
  const existing = await loadInvoice(workspaceId, invoiceId);

  await db.transaction(async (tx) => {
    if (existing.invoice.stockAppliedAt) {
      await moveInvoiceStock(tx, {
        workspaceId,
        invoiceId,
        invoiceNumber: existing.invoice.number,
        lines: existing.items,
        direction: 1,
        actor,
        note: `Invoice ${existing.invoice.number} deleted — stock restored`,
      });
    }
    await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, invoiceId));
    await tx.delete(invoices).where(eq(invoices.id, invoiceId));
  });

  return { deleted: true, number: existing.invoice.number };
}
