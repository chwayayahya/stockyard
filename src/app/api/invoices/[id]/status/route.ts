import { requireSession } from "@/lib/auth";
import { jsonRoute } from "@/lib/http";
import { setInvoiceStatus } from "@/lib/invoice-service";
import { invoiceStatusSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Status transitions. Moving to `sent`/`paid`/`overdue` reserves stock inside a
 * DB transaction; moving back to `draft` or `cancelled` restores it.
 */
export async function POST(request: Request, context: RouteContext) {
  return jsonRoute(async () => {
    const { user } = await requireSession(request);
    const { id } = await context.params;
    const body = invoiceStatusSchema.parse(await request.json());

    const invoice = await setInvoiceStatus({
      workspaceId: user.workspaceId,
      invoiceId: id,
      status: body.status,
      amountPaid: body.amountPaid,
      actor: { id: user.id, email: user.email },
    });

    return {
      invoice,
      stockEffect: ["sent", "paid", "overdue"].includes(body.status)
        ? "reserved"
        : body.status === "cancelled" || body.status === "draft"
          ? "restored"
          : "none",
    };
  });
}
