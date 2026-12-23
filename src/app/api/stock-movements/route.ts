import { db } from "@/db";
import { products, stockMovements } from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { jsonRoute } from "@/lib/http";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  productId: z.string().uuid().optional(),
  type: z
    .enum(["initial", "restock", "damage", "correction", "sale", "sale_reversal", "all"])
    .optional()
    .default("all"),
  limit: z.coerce.number().int().min(1).max(200).optional().default(40),
});

/** Stock audit ledger for the whole workspace or a single product. */
export async function GET(request: Request) {
  return jsonRoute(async () => {
    const { user } = await requireSession(request);
    const query = querySchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );

    const filters = [eq(stockMovements.workspaceId, user.workspaceId)];
    if (query.productId) filters.push(eq(stockMovements.productId, query.productId));
    if (query.type && query.type !== "all") filters.push(eq(stockMovements.type, query.type));

    const rows = await db
      .select({
        movement: stockMovements,
        product: {
          id: products.id,
          sku: products.sku,
          name: products.name,
          unit: products.unit,
          stockQty: products.stockQty,
          reorderThreshold: products.reorderThreshold,
        },
      })
      .from(stockMovements)
      .innerJoin(products, eq(products.id, stockMovements.productId))
      .where(and(...filters))
      .orderBy(desc(stockMovements.createdAt))
      .limit(query.limit);

    return {
      items: rows.map((row) => ({
        ...row.movement,
        quantityChange: Number(row.movement.quantityChange),
        quantityAfter: Number(row.movement.quantityAfter),
        unitCostSnapshot:
          row.movement.unitCostSnapshot === null
            ? null
            : Number(row.movement.unitCostSnapshot),
        product: {
          id: row.product.id,
          sku: row.product.sku,
          name: row.product.name,
          unit: row.product.unit,
          stockQty: Number(row.product.stockQty),
          reorderThreshold: Number(row.product.reorderThreshold),
        },
      })),
      productIds: rows.length > 0 ? rows.map((row) => row.product.id) : [],
    };
  });
}
