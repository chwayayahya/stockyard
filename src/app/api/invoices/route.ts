import { db } from "@/db";
import { invoiceItems, invoices } from "@/db/schema";
import { and, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import { requireSession } from "@/lib/auth";
import { jsonRoute } from "@/lib/http";
import { refreshOverdueInvoices } from "@/lib/invoicing";
import { createInvoice } from "@/lib/invoice-service";
import { invoiceCreateSchema, invoiceListQuerySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return jsonRoute(async () => {
    const { user, workspace } = await requireSession(request);
    const url = new URL(request.url);
    const query = invoiceListQuerySchema.parse(Object.fromEntries(url.searchParams));

    await refreshOverdueInvoices(user.workspaceId);

    const filters = [eq(invoices.workspaceId, user.workspaceId)];
    if (query.status && query.status !== "all") filters.push(eq(invoices.status, query.status));
    if (query.q) {
      const needle = `%${query.q}%`;
      filters.push(
        or(
          ilike(invoices.number, needle),
          ilike(invoices.customerName, needle),
          ilike(invoices.customerEmail, needle),
        )!,
      );
    }
    if (query.from) filters.push(gte(invoices.issueDate, new Date(query.from)));
    if (query.to) filters.push(lte(invoices.issueDate, new Date(`${query.to}T23:59:59.999Z`)));

    const where = and(...filters)!;

    const [rows, totalRows, statusRows, summaryRows, customerRows] = await Promise.all([
      db
        .select({
          invoice: invoices,
          itemCount: sql<number>`count(${invoiceItems.id})::int`,
          units: sql<number>`coalesce(sum(${invoiceItems.quantity}), 0)::numeric`,
        })
        .from(invoices)
        .leftJoin(invoiceItems, eq(invoiceItems.invoiceId, invoices.id))
        .where(where)
        .groupBy(invoices.id)
        .orderBy(desc(invoices.issueDate), desc(invoices.createdAt))
        .limit(query.limit)
        .offset(query.offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(invoices)
        .where(eq(invoices.workspaceId, user.workspaceId)),
      db
        .select({ status: invoices.status, count: sql<number>`count(*)::int` })
        .from(invoices)
        .where(eq(invoices.workspaceId, user.workspaceId))
        .groupBy(invoices.status),
      db
        .select({
          outstanding: sql<number>`coalesce(sum(invoices.total - invoices.amount_paid) filter (where invoices.status in ('sent','overdue')), 0)::numeric`,
          collected: sql<number>`coalesce(sum(invoices.amount_paid) filter (where invoices.status = 'paid'), 0)::numeric`,
          drafts: sql<number>`coalesce(sum(invoices.total) filter (where invoices.status = 'draft'), 0)::numeric`,
        })
        .from(invoices)
        .where(eq(invoices.workspaceId, user.workspaceId)),
      db
        .selectDistinct({ name: invoices.customerName, email: invoices.customerEmail })
        .from(invoices)
        .where(eq(invoices.workspaceId, user.workspaceId))
        .limit(80),
    ]);

    const summary = summaryRows[0];

    return {
      items: rows.map((row) => ({
        ...row.invoice,
        subtotal: Number(row.invoice.subtotal),
        discountAmount: Number(row.invoice.discountAmount),
        taxRate: Number(row.invoice.taxRate),
        taxAmount: Number(row.invoice.taxAmount),
        total: Number(row.invoice.total),
        amountPaid: Number(row.invoice.amountPaid),
        itemCount: row.itemCount,
        units: Number(row.units),
        balanceDue: Number(row.invoice.total) - Number(row.invoice.amountPaid),
      })),
      total: totalRows[0]?.count ?? 0,
      statusCounts: statusRows.reduce<Record<string, number>>((acc, row) => {
        acc[row.status] = row.count;
        return acc;
      }, {}),
      summary: {
        outstanding: Number(summary?.outstanding ?? 0),
        collected: Number(summary?.collected ?? 0),
        drafts: Number(summary?.drafts ?? 0),
      },
      customers: customerRows
        .filter((row) => Boolean(row.name))
        .map((row) => ({ name: row.name, email: row.email })),
      currency: workspace.currency,
    };
  });
}

export async function POST(request: Request) {
  return jsonRoute(async () => {
    const { user, workspace } = await requireSession(request);
    const body = invoiceCreateSchema.parse(await request.json());

    return createInvoice({
      workspaceId: user.workspaceId,
      workspaceName: workspace.name,
      currency: workspace.currency,
      defaultTaxRate: Number(workspace.defaultTaxRate),
      invoicePrefix: workspace.invoicePrefix,
      actor: { id: user.id, email: user.email },
      body: {
        ...body,
        customerEmail: body.customerEmail || null,
        customerPhone: body.customerPhone || null,
        customerAddress: body.customerAddress || null,
        notes: body.notes || null,
        terms: body.terms || null,
        items: body.items.map((item) => ({
          productId: item.productId ?? null,
          sku: item.sku || null,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineDiscount: item.lineDiscount ?? 0,
        })),
      },
    });
  });
}
