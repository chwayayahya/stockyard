import { db } from "@/db";
import { invoiceItems, invoices, products } from "@/db/schema";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { requireSession } from "@/lib/auth";
import { jsonRoute } from "@/lib/http";
import { refreshOverdueInvoices } from "@/lib/invoicing";

export const dynamic = "force-dynamic";

const COMMITTED = ["sent", "paid", "overdue"] as const;

export async function GET(request: Request) {
  return jsonRoute(async () => {
    const { user, workspace } = await requireSession(request);
    const workspaceId = user.workspaceId;

    await refreshOverdueInvoices(workspaceId);

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 86_400_000);

    const [
      inventoryRows,
      invoiceRows,
      monthlyRows,
      recentRows,
      lowStockRows,
      topProductRows,
      activityRows,
    ] = await Promise.all([
      db
        .select({
          skus: sql<number>`count(*)::int`,
          units: sql<number>`coalesce(sum(products.stock_qty), 0)::numeric`,
          stockValue: sql<number>`coalesce(sum(products.stock_qty * products.unit_cost), 0)::numeric`,
          retailValue: sql<number>`coalesce(sum(products.stock_qty * products.selling_price), 0)::numeric`,
          lowStock: sql<number>`count(*) filter (where products.stock_qty <= products.reorder_threshold and products.stock_qty > 0)::int`,
          outOfStock: sql<number>`count(*) filter (where products.stock_qty <= 0)::int`,
        })
        .from(products)
        .where(and(eq(products.workspaceId, workspaceId), eq(products.isActive, true))),
      db
        .select({
          unpaidCount: sql<number>`count(*) filter (where invoices.status in ('sent','overdue'))::int`,
          unpaidAmount: sql<number>`coalesce(sum(invoices.total - invoices.amount_paid) filter (where invoices.status in ('sent','overdue')), 0)::numeric`,
          overdueCount: sql<number>`count(*) filter (where invoices.status = 'overdue')::int`,
          draftCount: sql<number>`count(*) filter (where invoices.status = 'draft')::int`,
          paidCount: sql<number>`count(*) filter (where invoices.status = 'paid')::int`,
          invoiceCount: sql<number>`count(*)::int`,
          monthRevenue: sql<number>`coalesce(sum(invoices.total) filter (where invoices.status in ('sent','paid','overdue')), 0)::numeric`,
        })
        .from(invoices)
        .where(and(eq(invoices.workspaceId, workspaceId), gte(invoices.issueDate, monthStart))),
      db
        .select({
          bucket: sql<string>`to_char(date_trunc('month', invoices.issue_date), 'YYYY-MM')`,
          revenue: sql<number>`coalesce(sum(invoices.total), 0)::numeric`,
          orders: sql<number>`count(*)::int`,
        })
        .from(invoices)
        .where(
          and(
            eq(invoices.workspaceId, workspaceId),
            inArray(invoices.status, [...COMMITTED]),
            gte(invoices.issueDate, sixMonthsAgo),
          ),
        )
        .groupBy(sql`1`)
        .orderBy(sql`1`),
      db
        .select({
          invoice: invoices,
          itemCount: sql<number>`count(${invoiceItems.id})::int`,
        })
        .from(invoices)
        .leftJoin(invoiceItems, eq(invoiceItems.invoiceId, invoices.id))
        .where(eq(invoices.workspaceId, workspaceId))
        .groupBy(invoices.id)
        .orderBy(desc(invoices.createdAt))
        .limit(7),
      db
        .select()
        .from(products)
        .where(
          and(
            eq(products.workspaceId, workspaceId),
            eq(products.isActive, true),
            sql`${products.stockQty} <= ${products.reorderThreshold}`,
          ),
        )
        .orderBy(sql`(${products.stockQty} - ${products.reorderThreshold}) asc`)
        .limit(6),
      db
        .select({
          name: invoiceItems.description,
          sku: invoiceItems.sku,
          units: sql<number>`coalesce(sum(${invoiceItems.quantity}), 0)::numeric`,
          revenue: sql<number>`coalesce(sum(${invoiceItems.lineTotal}), 0)::numeric`,
        })
        .from(invoiceItems)
        .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
        .where(
          and(
            eq(invoices.workspaceId, workspaceId),
            inArray(invoices.status, [...COMMITTED]),
            gte(invoices.issueDate, ninetyDaysAgo),
          ),
        )
        .groupBy(invoiceItems.description, invoiceItems.sku)
        .orderBy(desc(sql`sum(${invoiceItems.lineTotal})`))
        .limit(5),
      db
        .select({
          total: sql<number>`coalesce(sum(invoices.total) filter (where invoices.issue_date >= ${prevMonthStart} and invoices.issue_date < ${monthStart}), 0)::numeric`,
        })
        .from(invoices)
        .where(and(eq(invoices.workspaceId, workspaceId), inArray(invoices.status, [...COMMITTED]))),
    ]);

    const inventory = inventoryRows[0];
    const invoiceStats = invoiceRows[0];
    const previousMonthRevenue = Number(activityRows[0]?.total ?? 0);
    const monthlyRevenue = Number(invoiceStats?.monthRevenue ?? 0);

    // Build a dense six-month series so the chart has no gaps.
    const series = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      const match = monthlyRows.find((row) => row.bucket === key);
      return {
        key,
        label: date.toLocaleDateString("en-US", { month: "short" }),
        revenue: Number(match?.revenue ?? 0),
        orders: Number(match?.orders ?? 0),
      };
    });

    const growth =
      previousMonthRevenue > 0
        ? Math.round(((monthlyRevenue - previousMonthRevenue) / previousMonthRevenue) * 1000) / 10
        : monthlyRevenue > 0
          ? 100
          : 0;

    return {
      currency: workspace.currency,
      workspaceName: workspace.name,
      kpis: {
        totalSkus: inventory?.skus ?? 0,
        unitsOnHand: Number(inventory?.units ?? 0),
        lowStock: inventory?.lowStock ?? 0,
        outOfStock: inventory?.outOfStock ?? 0,
        stockValue: Number(inventory?.stockValue ?? 0),
        retailValue: Number(inventory?.retailValue ?? 0),
        monthlyRevenue,
        previousMonthRevenue,
        growth,
        unpaidCount: invoiceStats?.unpaidCount ?? 0,
        unpaidAmount: Number(invoiceStats?.unpaidAmount ?? 0),
        overdueCount: invoiceStats?.overdueCount ?? 0,
        draftCount: invoiceStats?.draftCount ?? 0,
        paidCount: invoiceStats?.paidCount ?? 0,
        invoiceCount: invoiceStats?.invoiceCount ?? 0,
      },
      monthlySeries: series,
      recentInvoices: recentRows.map((row) => ({
        id: row.invoice.id,
        number: row.invoice.number,
        status: row.invoice.status,
        customerName: row.invoice.customerName,
        issueDate: row.invoice.issueDate,
        dueDate: row.invoice.dueDate,
        total: Number(row.invoice.total),
        amountPaid: Number(row.invoice.amountPaid),
        itemCount: row.itemCount,
      })),
      lowStockProducts: lowStockRows.map((product) => ({
        id: product.id,
        sku: product.sku,
        name: product.name,
        unit: product.unit,
        stockQty: Number(product.stockQty),
        reorderThreshold: Number(product.reorderThreshold),
        supplier: product.supplier,
      })),
      topProducts: topProductRows.map((row) => ({
        name: row.name,
        sku: row.sku,
        units: Number(row.units),
        revenue: Number(row.revenue),
      })),
    };
  });
}
