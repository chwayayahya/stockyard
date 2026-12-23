"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  Eye,
  Plus,
  ReceiptText,
  Search,
  Wallet,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  Button,
  EmptyState,
  ErrorNote,
  IconButton,
  Panel,
  Segmented,
  Spinner,
  StatusBadge,
  TextInput,
} from "@/components/ui";
import { useAuth, useToast } from "@/components/providers";
import { api, authenticatedUrl, downloadAuthenticated } from "@/lib/client/api";
import { useDebounced, useResource } from "@/lib/client/hooks";
import type { InvoiceListResponse, InvoiceRow, InvoiceStatus } from "@/lib/client/types";
import { formatDate, formatMoney } from "@/lib/format";

type Filter = InvoiceStatus | "all";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "draft", label: "Drafts" },
  { value: "sent", label: "Sent" },
  { value: "overdue", label: "Overdue" },
  { value: "paid", label: "Paid" },
  { value: "cancelled", label: "Cancelled" },
];

export default function InvoicesPage() {
  const router = useRouter();
  const toast = useToast();
  const { workspace } = useAuth();
  const currency = workspace?.currency ?? "USD";

  const [search, setSearch] = useState("");
  const debounced = useDebounced(search, 280);
  const [filter, setFilter] = useState<Filter>("all");

  const query = useMemo(
    () => ({ q: debounced || undefined, status: filter, limit: 100 }),
    [debounced, filter],
  );
  const resource = useResource<InvoiceListResponse>("/api/invoices", { query });
  const invoices = resource.data?.items ?? [];
  const counts = resource.data?.statusCounts ?? {};
  const summary = resource.data?.summary;

  const markPaid = async (invoice: InvoiceRow) => {
    try {
      await api(`/api/invoices/${invoice.id}/status`, {
        method: "POST",
        body: { status: "paid" },
      });
      toast.success(`${invoice.number} marked paid`, formatMoney(invoice.total, currency));
      resource.reload();
    } catch (cause) {
      toast.error("Could not update status", cause instanceof Error ? cause.message : undefined);
    }
  };

  const exportCsv = async () => {
    try {
      await downloadAuthenticated(
        `/api/export/invoices?status=${filter === "all" ? "" : filter}`,
        "invoices.csv",
      );
      toast.success("Invoice CSV downloaded");
    } catch (cause) {
      toast.error("Export failed", cause instanceof Error ? cause.message : undefined);
    }
  };

  return (
    <AppShell
      title="Invoices"
      subtitle="Draft, issue, collect — stock moves with every status change."
      wide
      actions={
        <>
          <Button variant="ghost" icon={Download} onClick={() => void exportCsv()}>
            Export CSV
          </Button>
          <Link href="/invoices/new">
            <Button icon={Plus}>New invoice</Button>
          </Link>
        </>
      }
    >
      <div className="animate-rise space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            {
              label: "Outstanding",
              value: summary ? formatMoney(summary.outstanding, currency) : "—",
              meta: "sent + overdue balances",
              tone: "text-clay",
              icon: Wallet,
            },
            {
              label: "Collected",
              value: summary ? formatMoney(summary.collected, currency) : "—",
              meta: `${counts.paid ?? 0} paid invoices`,
              tone: "text-brand-dark",
              icon: CheckCircle2,
            },
            {
              label: "In draft",
              value: summary ? formatMoney(summary.drafts, currency) : "—",
              meta: `${counts.draft ?? 0} awaiting issue`,
              tone: "text-ink",
              icon: ReceiptText,
            },
          ].map((card) => (
            <div key={card.label} className="panel flex items-center gap-3.5 px-4 py-3.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-ink/5 text-ink-600 ring-1 ring-ink/8 ring-inset">
                <card.icon size={16} />
              </span>
              <div className="min-w-0">
                <p className="label-caps">{card.label}</p>
                <p className={`tnum mt-1 font-display text-[20px] leading-none font-semibold ${card.tone}`}>
                  {card.value}
                </p>
                <p className="mt-1 truncate text-[11px] text-muted">{card.meta}</p>
              </div>
            </div>
          ))}
        </div>

        <Panel bodyClassName="p-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search
                size={15}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-2"
              />
              <TextInput
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search invoice number or customer…"
                className="!pl-9"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearch("")}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-2 hover:text-ink"
                >
                  <X size={14} />
                </button>
              ) : null}
            </div>
            <Segmented
              value={filter}
              onChange={setFilter}
              options={FILTERS.map((option) => ({
                value: option.value,
                label: option.label,
                count: option.value === "all" ? resource.data?.total : (counts[option.value] ?? 0),
              }))}
            />
          </div>
        </Panel>

        {resource.error ? <ErrorNote message={resource.error} onRetry={resource.reload} /> : null}

        <Panel bodyClassName="p-0">
          {resource.loading && !resource.data ? (
            <Spinner label="Loading invoices…" />
          ) : invoices.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title={debounced || filter !== "all" ? "Nothing matches those filters" : "No invoices yet"}
              description={
                debounced || filter !== "all"
                  ? "Clear the search or switch back to All to see the full ledger."
                  : "Create an invoice from the catalog — issuing it reserves stock automatically."
              }
              action={
                <Link href="/invoices/new">
                  <Button icon={Plus}>New invoice</Button>
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line bg-[#fbfaf6]">
                    {["Invoice", "Customer", "Issued", "Due", "Lines", "Total", "Balance", "Status", ""].map(
                      (head, index) => (
                        <th
                          key={`${head}-${index}`}
                          className="label-caps px-3 py-2.5 font-bold first:pl-5 last:pr-4"
                        >
                          {head}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-soft">
                  {invoices.map((invoice) => {
                    const balance = invoice.total - invoice.amountPaid;
                    const overdue = invoice.status === "overdue";
                    return (
                      <tr key={invoice.id} className="group transition hover:bg-[#fbfaf6]">
                        <td className="px-3 py-3 pl-5">
                          <Link
                            href={`/invoices/${invoice.id}`}
                            className="tnum text-[12.5px] font-semibold text-ink hover:text-brand"
                          >
                            {invoice.number}
                          </Link>
                          <p className="mt-0.5 text-[10.5px] text-muted-2">
                            {invoice.createdByEmail ?? "—"}
                          </p>
                        </td>
                        <td className="max-w-[210px] px-3 py-3">
                          <p className="truncate text-[12.5px] font-medium text-ink-700">
                            {invoice.customerName}
                          </p>
                          {invoice.customerEmail ? (
                            <p className="truncate text-[10.5px] text-muted-2">
                              {invoice.customerEmail}
                            </p>
                          ) : null}
                        </td>
                        <td className="tnum px-3 py-3 text-[12px] text-muted">
                          {formatDate(invoice.issueDate)}
                        </td>
                        <td
                          className={`tnum px-3 py-3 text-[12px] ${overdue ? "font-semibold text-clay" : "text-muted"}`}
                        >
                          {formatDate(invoice.dueDate)}
                        </td>
                        <td className="tnum px-3 py-3 text-[12px] text-muted">
                          {invoice.itemCount ?? 0}
                        </td>
                        <td className="tnum px-3 py-3 text-[12.5px] font-semibold text-ink">
                          {formatMoney(invoice.total, invoice.currency || currency)}
                        </td>
                        <td
                          className={`tnum px-3 py-3 text-[12.5px] ${
                            balance > 0 && invoice.status !== "cancelled"
                              ? "font-semibold text-clay"
                              : "text-muted"
                          }`}
                        >
                          {invoice.status === "cancelled" ? "—" : formatMoney(balance, currency)}
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge status={invoice.status} size="sm" />
                        </td>
                        <td className="px-3 py-3 pr-4">
                          <div className="flex items-center justify-end gap-0.5 opacity-70 transition group-hover:opacity-100">
                            {invoice.status === "sent" || invoice.status === "overdue" ? (
                              <IconButton
                                label="Mark as paid"
                                icon={CheckCircle2}
                                onClick={() => void markPaid(invoice)}
                                className="hover:!text-brand"
                              />
                            ) : null}
                            <IconButton
                              label="Open print view"
                              icon={Eye}
                              onClick={() =>
                                window.open(
                                  authenticatedUrl(`/api/invoices/${invoice.id}/print`),
                                  "_blank",
                                  "noopener",
                                )
                              }
                            />
                            <IconButton
                              label="Open invoice"
                              icon={ReceiptText}
                              onClick={() => router.push(`/invoices/${invoice.id}`)}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
