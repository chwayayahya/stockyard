import { db } from "@/db";
import { invoiceItems, invoices } from "@/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import { requireSession } from "@/lib/auth";
import { csvResponse, toCsv } from "@/lib/csv";
import { rawRoute } from "@/lib/http";

export const dynamic = "force-dynamic";

/** CSV export of invoices with line counts and balances. */
export async function GET(request: Request) {
  return rawRoute(async () => {
    const { user, workspace } = await requireSession(request);
    const url = new URL(request.url);
    const status = url.searchParams.get("status");

    const rows = await db
      .select({
        invoice: invoices,
        itemCount: sql<number>`count(${invoiceItems.id})::int`,
        units: sql<number>`coalesce(sum(${invoiceItems.quantity}), 0)::numeric`,
      })
      .from(invoices)
      .leftJoin(invoiceItems, eq(invoiceItems.invoiceId, invoices.id))
      .where(
        status && status !== "all"
          ? sql`${invoices.workspaceId} = ${user.workspaceId} and ${invoices.status} = ${status}`
          : eq(invoices.workspaceId, user.workspaceId),
      )
      .groupBy(invoices.id)
      .orderBy(desc(invoices.issueDate))
      .limit(5000);

    const csv = toCsv(rows, [
      { header: "Invoice number", value: (row) => row.invoice.number },
      { header: "Status", value: (row) => row.invoice.status },
      { header: "Customer", value: (row) => row.invoice.customerName },
      { header: "Customer email", value: (row) => row.invoice.customerEmail ?? "" },
      { header: "Customer phone", value: (row) => row.invoice.customerPhone ?? "" },
      { header: "Issue date", value: (row) => row.invoice.issueDate.toISOString().slice(0, 10) },
      { header: "Due date", value: (row) => row.invoice.dueDate.toISOString().slice(0, 10) },
      { header: "Line items", value: (row) => row.itemCount },
      { header: "Units", value: (row) => Number(row.units) },
      { header: "Subtotal", value: (row) => Number(row.invoice.subtotal).toFixed(2) },
      { header: "Discount", value: (row) => Number(row.invoice.discountAmount).toFixed(2) },
      { header: "Tax rate %", value: (row) => Number(row.invoice.taxRate) },
      { header: "Tax amount", value: (row) => Number(row.invoice.taxAmount).toFixed(2) },
      { header: "Total", value: (row) => Number(row.invoice.total).toFixed(2) },
      { header: "Paid", value: (row) => Number(row.invoice.amountPaid).toFixed(2) },
      {
        header: "Balance due",
        value: (row) =>
          (Number(row.invoice.total) - Number(row.invoice.amountPaid)).toFixed(2),
      },
      { header: "Currency", value: () => workspace.currency },
      { header: "Created by", value: (row) => row.invoice.createdByEmail ?? "" },
      { header: "Created at", value: (row) => row.invoice.createdAt.toISOString() },
    ]);

    return csvResponse(csv, `invoices-${new Date().toISOString().slice(0, 10)}.csv`);
  });
}
