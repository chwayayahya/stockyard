import { db } from "@/db";
import { stockMovements } from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { requireSession } from "@/lib/auth";
import { jsonRoute } from "@/lib/http";
import { deleteInvoice, loadInvoice, updateInvoice } from "@/lib/invoice-service";
import { invoiceUpdateSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  return jsonRoute(async () => {
    const { user, workspace } = await requireSession(request);
    const { id } = await context.params;
    const { invoice, items } = await loadInvoice(user.workspaceId, id);

    const activity = await db
      .select()
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.workspaceId, user.workspaceId),
          eq(stockMovements.referenceId, invoice.id),
        ),
      )
      .orderBy(desc(stockMovements.createdAt))
      .limit(30);

    return {
      invoice,
      items,
      workspace: {
        name: workspace.name,
        email: workspace.email,
        phone: workspace.phone,
        addressLine: workspace.addressLine,
        city: workspace.city,
        country: workspace.country,
        taxId: workspace.taxId,
        currency: workspace.currency,
        invoiceFooter: workspace.invoiceFooter,
      },
      activity: activity.map((row) => ({
        ...row,
        quantityChange: Number(row.quantityChange),
        quantityAfter: Number(row.quantityAfter),
      })),
    };
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  return jsonRoute(async () => {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const parsed = invoiceUpdateSchema.parse(await request.json());

    return updateInvoice({
      workspaceId: user.workspaceId,
      invoiceId: id,
      actor: { id: user.id, email: user.email },
      body: {
        ...(parsed.customerName !== undefined ? { customerName: parsed.customerName } : {}),
        ...(parsed.customerEmail !== undefined
          ? { customerEmail: parsed.customerEmail || null }
          : {}),
        ...(parsed.customerPhone !== undefined
          ? { customerPhone: parsed.customerPhone || null }
          : {}),
        ...(parsed.customerAddress !== undefined
          ? { customerAddress: parsed.customerAddress || null }
          : {}),
        ...(parsed.issueDate !== undefined ? { issueDate: parsed.issueDate } : {}),
        ...(parsed.dueDate !== undefined ? { dueDate: parsed.dueDate } : {}),
        ...(parsed.taxRate !== undefined ? { taxRate: parsed.taxRate } : {}),
        ...(parsed.discountAmount !== undefined
          ? { discountAmount: parsed.discountAmount }
          : {}),
        ...(parsed.notes !== undefined ? { notes: parsed.notes || null } : {}),
        ...(parsed.terms !== undefined ? { terms: parsed.terms || null } : {}),
        ...(parsed.items
          ? {
              items: parsed.items.map((item) => ({
                productId: item.productId ?? null,
                sku: item.sku || null,
                description: item.description,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                lineDiscount: item.lineDiscount ?? 0,
              })),
            }
          : {}),
      },
    });
  });
}

export async function DELETE(request: Request, context: RouteContext) {
  return jsonRoute(async () => {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    return deleteInvoice(user.workspaceId, id, { id: user.id, email: user.email });
  });
}
