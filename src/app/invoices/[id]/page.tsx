"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Download,
  FileText,
  History,
  Pencil,
  Printer,
  Send,
  Trash2,
  Undo2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { InvoiceComposer } from "@/components/invoices/InvoiceComposer";
import {
  Button,
  Chip,
  ConfirmDialog,
  ErrorNote,
  IconButton,
  Panel,
  Spinner,
  StatusBadge,
} from "@/components/ui";
import { useAuth, useToast } from "@/components/providers";
import { api, authenticatedUrl, downloadAuthenticated, ApiClientError } from "@/lib/client/api";
import { useResource } from "@/lib/client/hooks";
import type { InvoiceDetail, InvoiceStatus } from "@/lib/client/types";
import { formatDate, formatDateTime, formatMoney, MOVEMENT_META } from "@/lib/format";

export default function InvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { workspace } = useAuth();
  const id = params.id;

  const resource = useResource<InvoiceDetail>(id ? `/api/invoices/${id}` : null);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<null | "cancel" | "delete">(null);
  const [busy, setBusy] = useState<string | null>(null);

  const detail = resource.data;
  const invoice = detail?.invoice;
  const currency = invoice?.currency ?? workspace?.currency ?? "USD";
  const balance = invoice ? invoice.total - invoice.amountPaid : 0;

  const transition = async (status: InvoiceStatus, label: string) => {
    if (!invoice) return;
    setBusy(label);
    try {
      const result = await api<{ stockEffect: string }>(`/api/invoices/${invoice.id}/status`, {
        method: "POST",
        body: { status },
      });
      toast.success(
        `${invoice.number} → ${status}`,
        result.stockEffect === "reserved"
          ? "Stock reserved for every catalog line."
          : result.stockEffect === "restored"
            ? "Stock returned to the shelf."
            : undefined,
      );
      setConfirm(null);
      setEditing(false);
      resource.reload();
    } catch (cause) {
      toast.error(
        "Transition rejected",
        cause instanceof ApiClientError ? cause.message : "Please retry.",
      );
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!invoice) return;
    setBusy("delete");
    try {
      await api(`/api/invoices/${invoice.id}`, { method: "DELETE" });
      toast.success(`${invoice.number} deleted`, "Any reserved stock was returned.");
      router.push("/invoices");
    } catch (cause) {
      toast.error(
        "Delete failed",
        cause instanceof ApiClientError ? cause.message : "Please retry.",
      );
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  };

  if (resource.loading && !detail) {
    return (
      <AppShell title="Invoice" subtitle="Loading document…">
        <Spinner label="Fetching invoice…" />
      </AppShell>
    );
  }

  if (resource.error || !detail || !invoice) {
    return (
      <AppShell title="Invoice" subtitle="Unavailable">
        <ErrorNote message={resource.error ?? "Invoice not found."} onRetry={resource.reload} />
      </AppShell>
    );
  }

  const ws = detail.workspace;
  const statusActions: { label: string; status: InvoiceStatus; icon: typeof Send; variant: "primary" | "dark" | "ghost" | "danger" }[] =
    invoice.status === "draft"
      ? [
          { label: "Issue invoice", status: "sent", icon: Send, variant: "primary" },
          { label: "Mark paid", status: "paid", icon: CheckCircle2, variant: "dark" },
          { label: "Cancel", status: "cancelled", icon: Ban, variant: "ghost" },
        ]
      : invoice.status === "sent" || invoice.status === "overdue"
        ? [
            { label: "Mark paid", status: "paid", icon: CheckCircle2, variant: "primary" },
            { label: "Reopen as draft", status: "draft", icon: Undo2, variant: "ghost" },
            { label: "Cancel", status: "cancelled", icon: Ban, variant: "ghost" },
          ]
        : invoice.status === "paid"
          ? [
              { label: "Undo payment", status: "sent", icon: Undo2, variant: "ghost" },
              { label: "Cancel & refund", status: "cancelled", icon: Ban, variant: "ghost" },
            ]
          : [
              { label: "Reopen as draft", status: "draft", icon: Undo2, variant: "primary" },
              { label: "Re-issue", status: "sent", icon: Send, variant: "ghost" },
            ];

  return (
    <AppShell
      title={invoice.number}
      subtitle={`${invoice.customerName} · issued ${formatDate(invoice.issueDate)} · due ${formatDate(invoice.dueDate)}`}
      wide
      actions={
        <>
          <Link href="/invoices" className="hidden sm:block">
            <span className="btn btn-quiet">
              <ArrowLeft size={14} />
              Invoices
            </span>
          </Link>
          <IconButton
            label="Edit invoice"
            icon={Pencil}
            className="btn-ghost !border-line"
            onClick={() => setEditing((value) => !value)}
          />
          <Button
            variant="ghost"
            icon={Printer}
            onClick={() =>
              window.open(authenticatedUrl(`/api/invoices/${invoice.id}/print`), "_blank", "noopener")
            }
          >
            Print
          </Button>
          <Button
            icon={Download}
            onClick={async () => {
              try {
                await downloadAuthenticated(
                  `/api/invoices/${invoice.id}/pdf?download=1`,
                  `${invoice.number}.pdf`,
                );
                toast.success("PDF downloaded", `${invoice.number}.pdf`);
              } catch (cause) {
                toast.error(
                  "PDF unavailable",
                  cause instanceof ApiClientError
                    ? cause.message
                    : "Use Print → Save as PDF instead.",
                );
              }
            }}
          >
            PDF
          </Button>
        </>
      }
    >
      {editing ? (
        <div className="animate-rise">
          <InvoiceComposer
            mode="edit"
            invoice={invoice}
            initialItems={detail.items}
            customers={[{ name: invoice.customerName, email: invoice.customerEmail }]}
            currency={currency}
            defaultTaxRate={invoice.taxRate}
            invoicePrefix={workspace?.invoicePrefix ?? "INV"}
            onCancel={() => setEditing(false)}
            onSaved={(saved, warnings) => {
              setEditing(false);
              if (warnings.length > 0) toast.info("Saved with stock warnings", warnings[0]);
              else toast.success(`${saved.number} updated`);
              resource.reload();
            }}
          />
        </div>
      ) : (
        <div className="animate-rise grid gap-5 xl:grid-cols-[1.65fr_1fr]">
          {/* ------------------------------------------------ document */}
          <div className="print-sheet panel overflow-hidden !rounded-2xl !border-line">
            <div className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-ink px-6 py-6 sm:px-9">
              <div>
                <p className="font-display text-[24px] leading-tight font-semibold text-ink">
                  {ws.name}
                </p>
                <div className="mt-1.5 space-y-0.5 text-[12px] leading-relaxed text-muted">
                  {ws.addressLine ? <p>{ws.addressLine}</p> : null}
                  {ws.city || ws.country ? (
                    <p>
                      {[ws.city, ws.country].filter(Boolean).join(", ")}
                    </p>
                  ) : null}
                  {ws.phone ? <p className="tnum">{ws.phone}</p> : null}
                  {ws.email ? <p>{ws.email}</p> : null}
                  {ws.taxId ? <p className="tnum">Tax ID {ws.taxId}</p> : null}
                </div>
              </div>
              <div className="text-right">
                <p className="font-display text-[30px] leading-none font-semibold tracking-[0.1em] text-ink">
                  INVOICE
                </p>
                <p className="tnum mt-2 text-[12px] text-muted">{invoice.number}</p>
                <div className="mt-2.5 flex justify-end">
                  <StatusBadge status={invoice.status} />
                </div>
              </div>
            </div>

            <div className="grid gap-6 px-6 py-6 sm:grid-cols-3 sm:px-9">
              <div>
                <p className="label-caps">Billed to</p>
                <p className="mt-1.5 text-[13.5px] font-semibold text-ink">{invoice.customerName}</p>
                <div className="mt-1 space-y-0.5 text-[12px] leading-relaxed whitespace-pre-line text-muted">
                  {invoice.customerAddress ? <p>{invoice.customerAddress}</p> : null}
                  {invoice.customerEmail ? <p>{invoice.customerEmail}</p> : null}
                  {invoice.customerPhone ? <p className="tnum">{invoice.customerPhone}</p> : null}
                </div>
              </div>
              <div>
                <p className="label-caps">Issued</p>
                <p className="tnum mt-1.5 text-[13.5px] text-ink">{formatDate(invoice.issueDate)}</p>
                <p className="label-caps mt-3">Due</p>
                <p
                  className={`tnum mt-1.5 text-[13.5px] ${
                    invoice.status === "overdue" ? "font-semibold text-clay" : "text-ink"
                  }`}
                >
                  {formatDate(invoice.dueDate)}
                </p>
              </div>
              <div>
                <p className="label-caps">Amount due</p>
                <p className="tnum mt-1 font-display text-[26px] leading-none font-semibold text-ink">
                  {formatMoney(Math.max(balance, 0), currency)}
                </p>
                {invoice.amountPaid > 0 ? (
                  <p className="tnum mt-1.5 text-[11.5px] text-brand">
                    {formatMoney(invoice.amountPaid, currency)} received
                  </p>
                ) : null}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-left">
                <thead>
                  <tr className="border-y border-line bg-[#fbfaf6]">
                    <th className="label-caps px-6 py-2.5 pl-9 font-bold">Description</th>
                    <th className="label-caps px-3 py-2.5 text-right font-bold">Qty</th>
                    <th className="label-caps px-3 py-2.5 text-right font-bold">Unit price</th>
                    <th className="label-caps px-3 py-2.5 text-right font-bold">Discount</th>
                    <th className="label-caps px-6 py-2.5 text-right font-bold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-soft">
                  {detail.items.map((item) => (
                    <tr key={item.id ?? item.position}>
                      <td className="px-6 py-3 pl-9">
                        <p className="text-[13px] font-semibold text-ink">{item.description}</p>
                        {item.sku ? <p className="tnum mt-0.5 text-[11px] text-muted">SKU {item.sku}</p> : null}
                      </td>
                      <td className="tnum px-3 py-3 text-right text-[12.5px] text-ink-700">
                        {item.quantity}
                      </td>
                      <td className="tnum px-3 py-3 text-right text-[12.5px] text-ink-700">
                        {formatMoney(item.unitPrice, currency)}
                      </td>
                      <td className="tnum px-3 py-3 text-right text-[12.5px] text-muted">
                        {item.lineDiscount > 0 ? `−${formatMoney(item.lineDiscount, currency)}` : "—"}
                      </td>
                      <td className="tnum px-6 py-3 text-right text-[13px] font-semibold text-ink">
                        {formatMoney(item.lineTotal, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end px-6 py-5 sm:px-9">
              <dl className="w-full max-w-[300px] space-y-1.5 text-[12.5px]">
                <div className="flex items-baseline justify-between">
                  <dt className="text-muted">Subtotal</dt>
                  <dd className="tnum text-ink">{formatMoney(invoice.subtotal, currency)}</dd>
                </div>
                {invoice.discountAmount > 0 ? (
                  <div className="flex items-baseline justify-between">
                    <dt className="text-muted">Discount</dt>
                    <dd className="tnum text-clay">
                      −{formatMoney(invoice.discountAmount, currency)}
                    </dd>
                  </div>
                ) : null}
                <div className="flex items-baseline justify-between">
                  <dt className="text-muted">Tax ({invoice.taxRate}%)</dt>
                  <dd className="tnum text-ink">{formatMoney(invoice.taxAmount, currency)}</dd>
                </div>
                <div className="rule-dotted" />
                <div className="flex items-baseline justify-between border-t-2 border-ink pt-2">
                  <dt className="font-display text-[15px] font-semibold text-ink">Total</dt>
                  <dd className="tnum font-display text-[19px] font-semibold text-ink">
                    {formatMoney(invoice.total, currency)}
                  </dd>
                </div>
                {invoice.amountPaid > 0 ? (
                  <>
                    <div className="flex items-baseline justify-between">
                      <dt className="text-muted">Paid</dt>
                      <dd className="tnum text-brand">
                        −{formatMoney(invoice.amountPaid, currency)}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <dt className="font-semibold text-ink">Balance</dt>
                      <dd className="tnum font-semibold text-clay">
                        {formatMoney(balance, currency)}
                      </dd>
                    </div>
                  </>
                ) : null}
              </dl>
            </div>

            {invoice.notes || invoice.terms ? (
              <div className="grid gap-5 border-t border-line-soft px-6 py-5 text-[12px] leading-relaxed text-muted sm:grid-cols-2 sm:px-9">
                {invoice.notes ? (
                  <div>
                    <p className="label-caps mb-1">Notes</p>
                    <p className="whitespace-pre-line">{invoice.notes}</p>
                  </div>
                ) : null}
                {invoice.terms ? (
                  <div>
                    <p className="label-caps mb-1">Terms</p>
                    <p className="whitespace-pre-line">{invoice.terms}</p>
                  </div>
                ) : null}
              </div>
            ) : null}

            {ws.invoiceFooter ? (
              <p className="border-t border-line-soft px-6 py-4 text-center text-[11.5px] leading-relaxed text-muted-2 italic sm:px-9">
                {ws.invoiceFooter}
              </p>
            ) : null}
          </div>

          {/* --------------------------------------------------- rail */}
          <div className="space-y-5">
            <Panel title="Move this invoice" subtitle="Stock follows the status">
              <div className="grid gap-2">
                {statusActions.map((action) => (
                  <Button
                    key={action.label}
                    variant={action.variant}
                    icon={action.icon}
                    loading={busy === action.label}
                    disabled={busy !== null}
                    onClick={() => {
                      if (action.status === "cancelled") setConfirm("cancel");
                      else void transition(action.status, action.label);
                    }}
                    className="w-full"
                  >
                    {action.label}
                  </Button>
                ))}
              </div>

              <div className="mt-4 rounded-xl border border-line bg-[#fbfaf6] p-3.5">
                <p className="label-caps">Stock effect</p>
                <p className="mt-1.5 flex items-start gap-2 text-[12px] leading-relaxed text-ink-700">
                  <Chip tone={invoice.stockAppliedAt ? "brand" : "neutral"}>
                    {invoice.stockAppliedAt ? "reserved" : "not reserved"}
                  </Chip>
                  {invoice.stockAppliedAt
                    ? `Deducted on ${formatDateTime(invoice.stockAppliedAt)}. Cancelling or reopening returns every unit.`
                    : "Drafts never touch stock. Issue the invoice to reserve the units."}
                </p>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={FileText}
                  onClick={() =>
                    window.open(
                      authenticatedUrl(`/api/invoices/${invoice.id}/print`, { autoprint: "1" }),
                      "_blank",
                      "noopener",
                    )
                  }
                >
                  Auto-print
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Trash2}
                  className="hover:!text-clay"
                  onClick={() => setConfirm("delete")}
                >
                  Delete invoice
                </Button>
              </div>
            </Panel>

            <Panel
              title="Stock ledger entries"
              subtitle="Movements written by this invoice"
              bodyClassName="p-0"
            >
              {detail.activity.length === 0 ? (
                <div className="px-5 py-6 text-[12.5px] text-muted">
                  No stock movements yet — this invoice is still a draft.
                </div>
              ) : (
                <ol className="divide-y divide-line-soft">
                  {detail.activity.map((movement) => {
                    const meta = MOVEMENT_META[movement.type];
                    return (
                      <li key={movement.id} className="flex items-start gap-3 px-4 py-3">
                        <span className="mt-0.5 text-muted-2">
                          <History size={14} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[12.5px] font-semibold text-ink">
                            {meta?.label ?? movement.type}
                          </p>
                          {movement.note ? (
                            <p className="mt-0.5 text-[11.5px] leading-snug text-muted">
                              {movement.note}
                            </p>
                          ) : null}
                          <p className="tnum mt-1 text-[10.5px] text-muted-2">
                            {formatDateTime(movement.createdAt)} · balance {movement.quantityAfter}
                          </p>
                        </div>
                        <span
                          className={`tnum shrink-0 text-[12.5px] font-semibold ${
                            movement.quantityChange >= 0 ? "text-brand" : "text-clay"
                          }`}
                        >
                          {movement.quantityChange >= 0 ? "+" : ""}
                          {movement.quantityChange}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Panel>

            <Panel title="Document trail">
              <dl className="space-y-2 text-[12px]">
                {[
                  ["Created", formatDateTime(invoice.createdAt)],
                  ["Last updated", formatDateTime(invoice.updatedAt)],
                  ["Created by", invoice.createdByEmail ?? "—"],
                  ["Currency", invoice.currency],
                  ["Tax rate", `${invoice.taxRate}%`],
                  ["Line items", String(detail.items.length)],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="flex items-baseline justify-between gap-3 border-b border-dotted border-line pb-1.5 last:border-0"
                  >
                    <dt className="text-muted">{label}</dt>
                    <dd className="tnum text-right font-medium text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirm === "cancel"}
        title={`Cancel ${invoice.number}?`}
        description={
          <>
            Cancelling releases every reserved unit back to stock and marks the document as void.
            You can reopen it as a draft later.
          </>
        }
        confirmLabel="Cancel invoice"
        busy={busy !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => void transition("cancelled", "cancel")}
      />

      <ConfirmDialog
        open={confirm === "delete"}
        title={`Delete ${invoice.number}?`}
        description={
          <>
            The invoice and its line items are removed permanently. Any reserved stock is returned
            first, so your inventory stays accurate.
          </>
        }
        confirmLabel="Delete permanently"
        busy={busy !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => void remove()}
      />
    </AppShell>
  );
}
