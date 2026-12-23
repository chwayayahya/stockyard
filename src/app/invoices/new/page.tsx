"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { InvoiceComposer } from "@/components/invoices/InvoiceComposer";
import { Spinner } from "@/components/ui";
import { useAuth, useToast } from "@/components/providers";
import { useResource } from "@/lib/client/hooks";
import type { InvoiceListResponse, InvoiceRow } from "@/lib/client/types";

export default function NewInvoicePage() {
  const router = useRouter();
  const toast = useToast();
  const { workspace } = useAuth();

  const existing = useResource<InvoiceListResponse>("/api/invoices", { query: { limit: 1 } });

  return (
    <AppShell
      title="New invoice"
      subtitle="Numbers are issued sequentially from your workspace series."
      actions={
        <Link href="/invoices">
          <span className="btn btn-ghost">
            <ArrowLeft size={14} />
            Back to invoices
          </span>
        </Link>
      }
      wide
    >
      {existing.loading && !existing.data ? (
        <Spinner label="Preparing the composer…" />
      ) : (
        <div className="animate-rise">
          <InvoiceComposer
            mode="create"
            customers={existing.data?.customers ?? []}
            currency={workspace?.currency ?? "USD"}
            defaultTaxRate={workspace?.defaultTaxRate ?? 0}
            invoicePrefix={workspace?.invoicePrefix ?? "INV"}
            onSaved={(invoice: InvoiceRow, warnings: string[]) => {
              if (warnings.length > 0) {
                toast.info("Invoice saved with stock warnings", warnings[0]);
              } else {
                toast.success(
                  invoice.status === "draft"
                    ? `Draft ${invoice.number} saved`
                    : `${invoice.number} issued`,
                  invoice.status === "draft"
                    ? "Nothing was deducted from stock yet."
                    : "Stock reserved for every catalog line.",
                );
              }
              router.push(`/invoices/${invoice.id}`);
            }}
          />
        </div>
      )}
    </AppShell>
  );
}
