import { db } from "@/db";
import { products } from "@/db/schema";
import { and, desc, eq, ilike, lte, or, sql } from "drizzle-orm";
import { requireSession } from "@/lib/auth";
import { conflict, jsonRoute } from "@/lib/http";
import { recordMovement, round3 } from "@/lib/invoicing";
import { productListQuerySchema, productSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

const ORDER_COLUMNS = {
  name: products.name,
  sku: products.sku,
  stock: products.stockQty,
  updated: products.updatedAt,
  value: sql<number>`(products.stock_qty * products.selling_price)`,
} as const;

export async function GET(request: Request) {
  return jsonRoute(async () => {
    const { user } = await requireSession(request);
    const url = new URL(request.url);
    const query = productListQuerySchema.parse(Object.fromEntries(url.searchParams));

    const filters = [eq(products.workspaceId, user.workspaceId)];
    if (!url.searchParams.has("includeInactive")) {
      filters.push(eq(products.isActive, true));
    }

    if (query.q) {
      const needle = `%${query.q}%`;
      filters.push(
        or(
          ilike(products.name, needle),
          ilike(products.sku, needle),
          ilike(products.category, needle),
          ilike(products.supplier, needle),
          ilike(products.barcode, needle),
        )!,
      );
    }

    if (query.category && query.category !== "all") {
      filters.push(eq(products.category, query.category));
    }

    if (query.stock === "low") {
      filters.push(sql`${products.stockQty} <= ${products.reorderThreshold}`);
      filters.push(sql`${products.stockQty} > 0`);
    } else if (query.stock === "out") {
      filters.push(lte(products.stockQty, 0));
    } else if (query.stock === "healthy") {
      filters.push(sql`${products.stockQty} > ${products.reorderThreshold}`);
    }

    const where = and(...filters)!;
    const direction = query.dir === "asc" ? sql`asc` : sql`desc`;
    const orderBy = ORDER_COLUMNS[query.sort] ?? products.updatedAt;

    const [items, totalRows, categoryRows, summaryRows] = await Promise.all([
      db
        .select()
        .from(products)
        .where(where)
        .orderBy(sql`${orderBy} ${direction}`)
        .limit(query.limit)
        .offset(query.offset),
      db.select({ count: sql<number>`count(*)::int` }).from(products).where(where),
      db
        .select({ category: products.category, count: sql<number>`count(*)::int` })
        .from(products)
        .where(eq(products.workspaceId, user.workspaceId))
        .groupBy(products.category)
        .orderBy(desc(sql`count(*)`)),
      db
        .select({
          skus: sql<number>`count(*)::int`,
          stockValue: sql<number>`coalesce(sum(products.stock_qty * products.unit_cost), 0)::numeric`,
          retailValue: sql<number>`coalesce(sum(products.stock_qty * products.selling_price), 0)::numeric`,
          lowStock: sql<number>`count(*) filter (where products.stock_qty <= products.reorder_threshold and products.stock_qty > 0)::int`,
          outOfStock: sql<number>`count(*) filter (where products.stock_qty <= 0)::int`,
          units: sql<number>`coalesce(sum(products.stock_qty), 0)::numeric`,
        })
        .from(products)
        .where(eq(products.workspaceId, user.workspaceId)),
    ]);

    const summary = summaryRows[0];

    return {
      items: items.map((item) => ({
        ...item,
        unitCost: Number(item.unitCost),
        sellingPrice: Number(item.sellingPrice),
        stockQty: Number(item.stockQty),
        reorderThreshold: Number(item.reorderThreshold),
        marginPct:
          Number(item.sellingPrice) > 0
            ? Math.round(
                ((Number(item.sellingPrice) - Number(item.unitCost)) /
                  Number(item.sellingPrice)) *
                  1000,
              ) / 10
            : 0,
        stockValue: round3(Number(item.stockQty) * Number(item.sellingPrice)),
        isLow: Number(item.stockQty) <= Number(item.reorderThreshold),
        isOut: Number(item.stockQty) <= 0,
      })),
      total: totalRows[0]?.count ?? 0,
      categories: categoryRows.map((row) => ({ category: row.category, count: row.count })),
      summary: {
        skus: summary?.skus ?? 0,
        stockValue: Number(summary?.stockValue ?? 0),
        retailValue: Number(summary?.retailValue ?? 0),
        lowStock: summary?.lowStock ?? 0,
        outOfStock: summary?.outOfStock ?? 0,
        units: Number(summary?.units ?? 0),
      },
    };
  });
}

export async function POST(request: Request) {
  return jsonRoute(async () => {
    const { user } = await requireSession(request);
    const body = productSchema.parse(await request.json());

    const duplicate = await db
      .select({ id: products.id, name: products.name })
      .from(products)
      .where(
        and(eq(products.workspaceId, user.workspaceId), eq(products.sku, body.sku)),
      )
      .limit(1);

    if (duplicate[0]) {
      throw conflict(
        `SKU "${body.sku}" is already used by "${duplicate[0].name}". SKUs must be unique per workspace.`,
      );
    }

    return db.transaction(async (tx) => {
      const [created] = await tx
        .insert(products)
        .values({
          workspaceId: user.workspaceId,
          sku: body.sku.toUpperCase(),
          name: body.name,
          category: body.category,
          description: body.description || null,
          unit: body.unit,
          unitCost: body.unitCost,
          sellingPrice: body.sellingPrice,
          stockQty: body.stockQty,
          reorderThreshold: body.reorderThreshold,
          supplier: body.supplier || null,
          barcode: body.barcode || null,
          isActive: body.isActive,
        })
        .returning();

      if (created.stockQty > 0) {
        await recordMovement(tx, {
          workspaceId: user.workspaceId,
          productId: created.id,
          type: "initial",
          quantityChange: created.stockQty,
          quantityAfter: created.stockQty,
          note: "Opening balance set on product creation",
          unitCostSnapshot: created.unitCost,
          actor: { id: user.id, email: user.email },
        });
      }

      return created;
    });
  });
}


