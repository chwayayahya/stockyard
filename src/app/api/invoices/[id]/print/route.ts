import { requireSession } from "@/lib/auth";
import { toErrorResponse } from "@/lib/http";
import { loadInvoice } from "@/lib/invoice-service";
import { renderInvoiceHtml } from "@/lib/invoice-document";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/** Print-ready standalone HTML invoice (`?autoprint=1` opens the dialog). */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { user, workspace } = await requireSession(request);
    const { id } = await context.params;
    const { invoice, items } = await loadInvoice(user.workspaceId, id);
    const autoPrint = new URL(request.url).searchParams.get("autoprint") === "1";

    return new Response(renderInvoiceHtml({ workspace, invoice, items }, { autoPrint }), {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
