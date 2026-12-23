import { requireSession } from "@/lib/auth";
import { rawRoute, toErrorResponse } from "@/lib/http";
import { loadInvoice } from "@/lib/invoice-service";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/** Generated A4 PDF invoice. Falls back with a 501 hint if jsPDF is unavailable. */
export async function GET(request: Request, context: RouteContext) {
  try {
    const { user, workspace } = await requireSession(request);
    const { id } = await context.params;
    const { invoice, items } = await loadInvoice(user.workspaceId, id);

    try {
      const { renderInvoicePdf } = await import("@/lib/invoice-pdf");
      const bytes = renderInvoicePdf({ workspace, invoice, items });
      const download = new URL(request.url).searchParams.get("download") === "1";

      return new Response(Buffer.from(bytes), {
        headers: {
          "content-type": "application/pdf",
          "content-disposition": `${download ? "attachment" : "inline"}; filename="${invoice.number}.pdf"`,
          "cache-control": "no-store",
        },
      });
    } catch (pdfError) {
      console.error("[pdf] generation failed", pdfError);
      return Response.json(
        {
          ok: false,
          error:
            "The PDF engine is unavailable in this runtime. Use the print view and choose “Save as PDF”.",
          details: pdfError instanceof Error ? pdfError.message : null,
        },
        { status: 501 },
      );
    }
  } catch (error) {
    return toErrorResponse(error);
  }
}
