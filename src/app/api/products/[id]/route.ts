import { db } from "@/db";
import { invoiceItems, products, stockMovements } from "@/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { requireSession } from "@/lib/auth";
import { conflict, jsonRoute, notFound } from "@/lib/http";
import { recordMovement } from "@/lib/invoicing";
import { productUpdateSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

async function loadProduct(workspaceId: string, id: string) {
  const rows = await db
    .select()
    .from(products)
    .where(and(eq(products.id, id), eq(products.workspaceId, workspaceId)))
    .limit(1);
  if (!rows[0]) throw notFound("Product not found in this workspace.");
  return rows[0];
}

export async function GET(request: Request, context: RouteContext) {
  return jsonRoute(async () => {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const product = await loadProduct(user.workspaceId, id);

    const [movements, usage] = await Promise.all([
      db
        .select()
        .from(stockMovements)
        .where(eq(stockMovements.productId, product.id))
        .orderBy(desc(stockMovements.createdAt))
        .limit(25),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(invoiceItems)
        .where(eq(invoiceItems.productId, product.id)),
    ]);

    return {
      product: {
        ...product,
        unitCost: Number(product.unitCost),
        sellingPrice: Number(product.sellingPrice),
        stockQty: Number(product.stockQty),
        reorderThreshold: Number(product.reorderThreshold),
      },
      movements: movements.map((movement) => ({
        ...movement,
        quantityChange: Number(movement.quantityChange),
        quantityAfter: Number(movement.quantityAfter),
        unitCostSnapshot:
          movement.unitCostSnapshot === null ? null : Number(movement.unitCostSnapshot),
      })),
      invoiceUsage: usage[0]?.count ?? 0,
    };
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  return jsonRoute(async () => {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const body = productUpdateSchema.parse(await request.json());
    const current = await loadProduct(user.workspaceId, id);

    if (body.sku) {
      const nextSku = body.sku.toUpperCase();
      const duplicate = await db
        .select({ id: products.id })
        .from(products)
        .where(
          and(
            eq(products.workspaceId, user.workspaceId),
            eq(products.sku, nextSku),
            sql`${products.id} <> ${current.id}`,
          ),
        )
        .limit(1);
      if (duplicate[0]) {
        throw conflict(`SKU "${nextSku}" is already assigned to another product.`);
      }
      body.sku = nextSku;
    }

    const patch: Partial<typeof products.$inferInsert> = {
      ...(body.sku !== undefined ? { sku: body.sku } : {}),
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.category !== undefined ? { category: body.category } : {}),
      ...(body.description !== undefined ? { description: body.description || null } : {}),
      ...(body.unit !== undefined ? { unit: body.unit } : {}),
      ...(body.unitCost !== undefined ? { unitCost: body.unitCost } : {}),
      ...(body.sellingPrice !== undefined ? { sellingPrice: body.sellingPrice } : {}),
      ...(body.reorderThreshold !== undefined
        ? { reorderThreshold: body.reorderThreshold }
        : {}),
      ...(body.supplier !== undefined ? { supplier: body.supplier || null } : {}),
      ...(body.barcode !== undefined ? { barcode: body.barcode || null } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      updatedAt: new Date(),
    };

    return db.transaction(async (tx) => {
      // A direct stock edit is still audited as a correction movement.
      if (body.stockQty !== undefined && body.stockQty !== Number(current.stockQty)) {
        const delta = body.stockQty - Number(current.stockQty);
        patch.stockQty = body.stockQty;
        await tx
          .update(products)
          .set(patch)
          .where(eq(products.id, current.id));
        await recordMovement(tx, {
          workspaceId: user.workspaceId,
          productId: current.id,
          type: "correction",
          quantityChange: delta,
          quantityAfter: body.stockQty,
          note: "Stock edited from the product form",
          unitCostSnapshot: body.unitCost ?? Number(current.unitCost),
          actor: { id: user.id, email: user.email },
        });
      } else {
        await tx.update(products).set(patch).where(eq(products.id, current.id));
      }

      const [updated] = await tx
        .select()
        .from(products)
        .where(eq(products.id, current.id))
        .limit(1);
      return updated;
    });
  });
}

export async function DELETE(request: Request, context: RouteContext) {
  return jsonRoute(async () => {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const current = await loadProduct(user.workspaceId, id);

    const usage = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(invoiceItems)
      .where(eq(invoiceItems.productId, current.id));

    if ((usage[0]?.count ?? 0) > 0) {
      // Never destroy history — archive instead so past invoices stay intact.
      await db
        .update(products)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(products.id, current.id));
      return {
        archived: true,
        deleted: false,
        message: `${usage[0]?.count} invoice line(s) reference this product, so it was archived instead of deleted.`,
      };
    }

    await db.delete(products).where(eq(products.id, current.id));
    return { archived: false, deleted: true, message: "Product deleted." };
  });
}
