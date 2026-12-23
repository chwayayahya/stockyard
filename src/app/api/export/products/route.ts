import { db } from "@/db";
import { products } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { requireSession } from "@/lib/auth";
import { toCsv, csvResponse } from "@/lib/csv";
import { rawRoute } from "@/lib/http";
import { round3 } from "@/lib/invoicing";

export const dynamic = "force-dynamic";

/** CSV export of the full inventory ledger for a workspace. */
export async function GET(request: Request) {
  return rawRoute(async () => {
    const { user, workspace } = await requireSession(request);
    const rows = await db
      .select()
      .from(products)
      .where(eq(products.workspaceId, user.workspaceId))
      .orderBy(asc(products.category), asc(products.sku));

    const csv = toCsv(rows, [
      { header: "SKU", value: (row) => row.sku },
      { header: "Product", value: (row) => row.name },
      { header: "Category", value: (row) => row.category },
      { header: "Unit", value: (row) => row.unit },
      { header: "Unit cost", value: (row) => Number(row.unitCost).toFixed(2) },
      { header: "Selling price", value: (row) => Number(row.sellingPrice).toFixed(2) },
      {
        header: "Margin %",
        value: (row) =>
          Number(row.sellingPrice) > 0
            ? (
                ((Number(row.sellingPrice) - Number(row.unitCost)) / Number(row.sellingPrice)) *
                100
              ).toFixed(1)
            : "0.0",
      },
      { header: "Stock qty", value: (row) => Number(row.stockQty) },
      { header: "Reorder at", value: (row) => Number(row.reorderThreshold) },
      {
        header: "Stock status",
        value: (row) =>
          Number(row.stockQty) <= 0
            ? "Out of stock"
            : Number(row.stockQty) <= Number(row.reorderThreshold)
              ? "Low stock"
              : "Healthy",
      },
      {
        header: "Stock value (cost)",
        value: (row) => round3(Number(row.stockQty) * Number(row.unitCost)).toFixed(2),
      },
      {
        header: "Retail value",
        value: (row) => round3(Number(row.stockQty) * Number(row.sellingPrice)).toFixed(2),
      },
      { header: "Supplier", value: (row) => row.supplier ?? "" },
      { header: "Barcode", value: (row) => row.barcode ?? "" },
      { header: "Status", value: (row) => (row.isActive ? "Active" : "Archived") },
      { header: "Currency", value: () => workspace.currency },
      { header: "Updated", value: (row) => row.updatedAt.toISOString() },
    ]);

    return csvResponse(csv, `inventory-${new Date().toISOString().slice(0, 10)}.csv`);
  });
}
