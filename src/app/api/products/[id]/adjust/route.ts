import { db } from "@/db";
import { products } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { requireSession } from "@/lib/auth";
import { badRequest, jsonRoute, notFound } from "@/lib/http";
import { recordMovement, round3 } from "@/lib/invoicing";
import { stockAdjustSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Stock adjustment with an audit trail:
 *  - restock    → +quantity (purchase, return from supplier)
 *  - damage     → -quantity (spoilage, breakage, theft)
 *  - correction → sets an absolute counted quantity, delta is logged
 */
export async function POST(request: Request, context: RouteContext) {
  return jsonRoute(async () => {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const body = stockAdjustSchema.parse(await request.json());

    const rows = await db
      .select()
      .from(products)
      .where(and(eq(products.id, id), eq(products.workspaceId, user.workspaceId)))
      .limit(1);
    const product = rows[0];
    if (!product) throw notFound("Product not found in this workspace.");

    const currentQty = Number(product.stockQty);
    let delta = 0;

    if (body.type === "restock") delta = body.quantity;
    else if (body.type === "damage") delta = -body.quantity;
    else delta = round3(body.quantity - currentQty);

    if (body.type === "damage" && body.quantity > currentQty) {
      throw badRequest(
        `Only ${currentQty} ${product.unit} in stock — cannot write off ${body.quantity}.`,
      );
    }

    const nextQty = round3(currentQty + delta);

    return db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(products)
        .where(eq(products.id, product.id))
        .for("update");

      const base = Number(locked?.stockQty ?? currentQty);
      const appliedDelta =
        body.type === "correction" ? round3(body.quantity - base) : delta;
      const after = round3(base + appliedDelta);

      await tx
        .update(products)
        .set({
          stockQty: after,
          ...(body.unitCost !== undefined && body.type === "restock"
            ? { unitCost: body.unitCost }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(products.id, product.id));

      await recordMovement(tx, {
        workspaceId: user.workspaceId,
        productId: product.id,
        type: body.type,
        quantityChange: appliedDelta,
        quantityAfter: after,
        note: body.note || null,
        unitCostSnapshot: body.unitCost ?? Number(product.unitCost),
        referenceType: "manual_adjustment",
        actor: { id: user.id, email: user.email },
      });

      return {
        product: {
          id: product.id,
          sku: product.sku,
          name: product.name,
          stockQty: after,
          previousQty: base,
          delta: appliedDelta,
          reorderThreshold: Number(product.reorderThreshold),
          isLow: after <= Number(product.reorderThreshold),
        },
      };
    });
  });
}
