"use client";

import { useEffect, useMemo, useState } from "react";
import { FileText, Package, Plus, Save, Send, Trash2, TriangleAlert } from "lucide-react";
import { Button, Chip, Field, Panel, Select, TextArea, TextInput } from "@/components/ui";
import { api, ApiClientError } from "@/lib/client/api";
import { useResource } from "@/lib/client/hooks";
import type { InvoiceLine, InvoiceRow, Product, ProductListResponse } from "@/lib/client/types";
import { computeInvoiceTotals } from "@/lib/money";
import { formatMoney, toInputDate } from "@/lib/format";

type DraftLine = {
  key: string;
  productId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  lineDiscount: string;
};

const newLine = (key: string): DraftLine => ({
  key,
  productId: "",
  description: "",
  quantity: "1",
  unitPrice: "0",
  lineDiscount: "0",
});

export function InvoiceComposer({
  mode,
  invoice,
  initialItems,
  customers,
  currency,
  defaultTaxRate,
  invoicePrefix,
  onSaved,
  onCancel,
}: {
  mode: "create" | "edit";
  invoice?: InvoiceRow | null;
  initialItems?: InvoiceLine[];
  customers: { name: string; email: string | null }[];
  currency: string;
  defaultTaxRate: number;
  invoicePrefix: string;
  onSaved: (invoice: InvoiceRow, warnings: string[]) => void;
  onCancel?: () => void;
}) {
  const catalog = useResource<ProductListResponse>("/api/products", { query: { limit: 500 } });
  const products = catalog.data?.items ?? [];

  const [customer, setCustomer] = useState({
    name: invoice?.customerName ?? "",
    email: invoice?.customerEmail ?? "",
    phone: invoice?.customerPhone ?? "",
    address: invoice?.customerAddress ?? "",
  });
  const [issueDate, setIssueDate] = useState(
    invoice ? toInputDate(invoice.issueDate) : toInputDate(new Date()),
  );
  const [dueDate, setDueDate] = useState(
    invoice
      ? toInputDate(invoice.dueDate)
      : toInputDate(new Date(Date.now() + 14 * 86_400_000)),
  );
  const [taxRate, setTaxRate] = useState(String(invoice?.taxRate ?? defaultTaxRate ?? 0));
  const [discount, setDiscount] = useState(String(invoice?.discountAmount ?? 0));
  const [notes, setNotes] = useState(invoice?.notes ?? "");
  const [terms, setTerms] = useState(
    invoice?.terms ?? "Net 14 days. Late payments accrue 1.5% monthly.",
  );
  const [lines, setLines] = useState<DraftLine[]>(() =>
    initialItems && initialItems.length > 0
      ? initialItems.map((item, index) => ({
          key: `line-${index}`,
          productId: item.productId ?? "",
          description: item.description,
          quantity: String(item.quantity),
          unitPrice: String(item.unitPrice),
          lineDiscount: String(item.lineDiscount ?? 0),
        }))
      : [newLine("line-0")],
  );
  const [counter, setCounter] = useState(lines.length);
  const [busy, setBusy] = useState<null | "draft" | "sent" | "paid">(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});


  const [dueDateTouched, setDueDateTouched] = useState(Boolean(invoice));

  useEffect(() => {
    if (!dueDateTouched && issueDate) {
      const base = new Date(issueDate);
      if (!Number.isNaN(base.getTime())) {
        const next = new Date(base.getTime() + 14 * 86_400_000);
        setDueDate(toInputDate(next));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issueDate]);

  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );

  const totals = useMemo(
    () =>
      computeInvoiceTotals(
        lines.map((line) => {
          const product = line.productId ? productById.get(line.productId) : undefined;
          return {
            productId: line.productId || null,
            sku: product?.sku ?? null,
            description: line.description || product?.name || "Line item",
            quantity: Number(line.quantity) || 0,
            unitPrice: Number(line.unitPrice) || 0,
            lineDiscount: Number(line.lineDiscount) || 0,
          };
        }),
        Number(taxRate) || 0,
        Number(discount) || 0,
      ),
    [lines, productById, taxRate, discount],
  );

  const stockIssues = useMemo(
    () =>
      lines
        .map((line) => {
          const product = line.productId ? productById.get(line.productId) : null;
          if (!product) return null;
          const requested = Number(line.quantity) || 0;
          if (requested > product.stockQty) {
            return `${product.sku}: invoicing ${requested} but only ${product.stockQty} ${product.unit} on hand.`;
          }
          return null;
        })
        .filter((issue): issue is string => Boolean(issue)),
    [lines, productById],
  );

  const updateLine = (key: string, patch: Partial<DraftLine>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  const pickProduct = (key: string, productId: string) => {
    const product = productById.get(productId);
    updateLine(key, {
      productId,
      description: product?.name ?? "",
      unitPrice: product ? String(product.sellingPrice) : "0",
    });
  };

  const addLine = () => {
    setCounter((value) => value + 1);
    setLines((current) => [...current, newLine(`line-${counter}`)]);
  };

  const submit = async (intent: "draft" | "sent" | "paid") => {
    setBusy(intent);
    setError(null);
    setFields({});

    const payload = {
      customerName: customer.name.trim(),
      customerEmail: customer.email.trim(),
      customerPhone: customer.phone.trim(),
      customerAddress: customer.address.trim(),
      issueDate: new Date(issueDate).toISOString(),
      dueDate: new Date(dueDate).toISOString(),
      taxRate: Number(taxRate) || 0,
      discountAmount: Number(discount) || 0,
      notes: notes.trim(),
      terms: terms.trim(),
      items: lines
        .filter((line) => line.description.trim() || line.productId)
        .map((line) => ({
          productId: line.productId || null,
          description: line.description.trim() || productById.get(line.productId)?.name || "Item",
          quantity: Number(line.quantity) || 0,
          unitPrice: Number(line.unitPrice) || 0,
          lineDiscount: Number(line.lineDiscount) || 0,
        })),
    };

    try {
      const result =
        mode === "edit" && invoice
          ? await api<{ invoice: InvoiceRow; warnings: string[] }>(`/api/invoices/${invoice.id}`, {
              method: "PATCH",
              body: payload,
            })
          : await api<{ invoice: InvoiceRow; warnings: string[] }>("/api/invoices", {
              method: "POST",
              body: { ...payload, status: intent === "draft" ? "draft" : intent },
            });
      onSaved(result.invoice, result.warnings ?? []);
    } catch (cause) {
      if (cause instanceof ApiClientError) {
        setError(cause.message);
        setFields(cause.fields);
      } else {
        setError("Could not save the invoice.");
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <div className="space-y-5">
        <Panel title="Customer" subtitle="Who is being billed">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Customer name" error={fields.customerName} required className="sm:col-span-2">
              <TextInput
                value={customer.name}
                list="known-customers"
                placeholder="Café Lumen"
                invalid={Boolean(fields.customerName)}
                onChange={(event) => {
                  const name = event.target.value;
                  const match = customers.find((entry) => entry.name === name);
                  setCustomer((current) => ({
                    ...current,
                    name,
                    email: match?.email ?? current.email,
                  }));
                }}
              />
              <datalist id="known-customers">
                {customers.map((entry) => (
                  <option key={entry.name} value={entry.name} />
                ))}
              </datalist>
            </Field>
            <Field label="Email" error={fields.customerEmail}>
              <TextInput
                type="email"
                value={customer.email}
                placeholder="orders@customer.com"
                onChange={(event) => setCustomer((c) => ({ ...c, email: event.target.value }))}
              />
            </Field>
            <Field label="Phone" error={fields.customerPhone}>
              <TextInput
                value={customer.phone}
                placeholder="+1 415 555 0132"
                className="tnum"
                onChange={(event) => setCustomer((c) => ({ ...c, phone: event.target.value }))}
              />
            </Field>
            <Field label="Billing address" className="sm:col-span-2" error={fields.customerAddress}>
              <TextArea
                rows={2}
                value={customer.address}
                placeholder="Street, city, postcode"
                onChange={(event) => setCustomer((c) => ({ ...c, address: event.target.value }))}
              />
            </Field>
            <Field label="Issue date">
              <TextInput
                type="date"
                value={issueDate}
                className="tnum"
                onChange={(event) => setIssueDate(event.target.value)}
              />
            </Field>
            <Field label="Due date" hint="Net 14 by default">
              <TextInput
                type="date"
                value={dueDate}
                className="tnum"
                onChange={(event) => {
                  setDueDateTouched(true);
                  setDueDate(event.target.value);
                }}
              />
            </Field>
          </div>
        </Panel>

        <Panel
          title="Line items"
          subtitle="Pick from the catalog or write a custom line"
          action={
            <Button variant="ghost" size="sm" icon={Plus} onClick={addLine}>
              Add line
            </Button>
          }
          bodyClassName="p-0"
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-[#fbfaf6]">
                  <th className="label-caps px-3 py-2.5 pl-5 font-bold">Product</th>
                  <th className="label-caps px-3 py-2.5 font-bold">Qty</th>
                  <th className="label-caps px-3 py-2.5 font-bold">Unit price</th>
                  <th className="label-caps px-3 py-2.5 font-bold">Discount</th>
                  <th className="label-caps px-3 py-2.5 text-right font-bold">Amount</th>
                  <th className="w-10 px-3 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {lines.map((line, index) => {
                  const product = line.productId ? productById.get(line.productId) : null;
                  const computed = totals.items[index];
                  const oversold =
                    product && (Number(line.quantity) || 0) > product.stockQty;
                  return (
                    <tr key={line.key} className="align-top">
                      <td className="px-3 py-2.5 pl-5">
                        <Select
                          value={line.productId}
                          onChange={(event) => pickProduct(line.key, event.target.value)}
                          className="!py-1.5 !text-[12.5px]"
                          aria-label={`Line ${index + 1} product`}
                        >
                          <option value="">Custom line item…</option>
                          {products.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.sku} · {option.name} ({option.stockQty} {option.unit})
                            </option>
                          ))}
                        </Select>
                        <TextInput
                          value={line.description}
                          placeholder="Description printed on the invoice"
                          className="mt-1.5 !py-1.5 !text-[12.5px]"
                          invalid={Boolean(fields[`items.${index}.description`])}
                          onChange={(event) => updateLine(line.key, { description: event.target.value })}
                        />
                        {product ? (
                          <p
                            className={`tnum mt-1 text-[10.5px] ${oversold ? "font-semibold text-clay" : "text-muted-2"}`}
                          >
                            {product.stockQty} {product.unit} on hand · cost{" "}
                            {formatMoney(product.unitCost, currency)}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5">
                        <TextInput
                          type="number"
                          min="0"
                          step="0.001"
                          value={line.quantity}
                          className="tnum w-[86px] !py-1.5 !text-[12.5px]"
                          onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <TextInput
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.unitPrice}
                          className="tnum w-[104px] !py-1.5 !text-[12.5px]"
                          onChange={(event) => updateLine(line.key, { unitPrice: event.target.value })}
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <TextInput
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.lineDiscount}
                          className="tnum w-[92px] !py-1.5 !text-[12.5px]"
                          onChange={(event) =>
                            updateLine(line.key, { lineDiscount: event.target.value })
                          }
                        />
                      </td>
                      <td className="tnum px-3 py-3 text-right text-[13px] font-semibold text-ink">
                        {formatMoney(computed?.lineTotal ?? 0, currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          aria-label={`Remove line ${index + 1}`}
                          onClick={() =>
                            setLines((current) =>
                              current.length > 1
                                ? current.filter((entry) => entry.key !== line.key)
                                : current,
                            )
                          }
                          className="rounded-lg p-2 text-muted-2 transition hover:bg-clay-soft hover:text-clay disabled:opacity-30"
                          disabled={lines.length === 1}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line-soft px-4 py-3">
            <Button variant="ghost" size="sm" icon={Plus} onClick={addLine}>
              Add line item
            </Button>
            <span className="text-[11.5px] text-muted-2">
              {totals.items.length} line{totals.items.length === 1 ? "" : "s"} ·{" "}
              {totals.items.reduce((sum, item) => sum + item.quantity, 0)} units
            </span>
          </div>
        </Panel>

        {stockIssues.length > 0 ? (
          <div className="rounded-xl border border-brass/30 bg-brass-soft px-4 py-3">
            <p className="flex items-center gap-2 text-[12.5px] font-semibold text-brass">
              <TriangleAlert size={14} />
              Stock will go negative on {stockIssues.length} line
              {stockIssues.length === 1 ? "" : "s"}
            </p>
            <ul className="mt-1.5 space-y-0.5 pl-6 text-[11.5px] text-brass list-disc">
              {stockIssues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {/* totals rail */}
      <div className="space-y-5">
        <Panel title="Totals" className="xl:sticky xl:top-24">
          <dl className="space-y-2.5 text-[13px]">
            <div className="flex items-baseline justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd className="tnum font-semibold text-ink">
                {formatMoney(totals.subtotal, currency)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">Discount</dt>
              <dd className="w-[116px]">
                <TextInput
                  type="number"
                  min="0"
                  step="0.01"
                  value={discount}
                  onChange={(event) => setDiscount(event.target.value)}
                  className="tnum !py-1.5 text-right"
                />
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">Tax rate %</dt>
              <dd className="w-[116px]">
                <TextInput
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={taxRate}
                  onChange={(event) => setTaxRate(event.target.value)}
                  className="tnum !py-1.5 text-right"
                />
              </dd>
            </div>
            <div className="flex items-baseline justify-between">
              <dt className="text-muted">Tax amount</dt>
              <dd className="tnum font-semibold text-ink">{formatMoney(totals.taxAmount, currency)}</dd>
            </div>
            <div className="mt-1 flex items-baseline justify-between border-t-2 border-ink pt-3">
              <dt className="font-display text-[15px] font-semibold text-ink">Total</dt>
              <dd className="tnum font-display text-[22px] font-semibold text-ink">
                {formatMoney(totals.total, currency)}
              </dd>
            </div>
          </dl>

          <div className="mt-4 space-y-3 border-t border-line-soft pt-4">
            <Field label="Notes" hint="printed on the invoice">
              <TextArea
                rows={2}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Delivery instructions, PO reference…"
              />
            </Field>
            <Field label="Terms">
              <TextArea rows={2} value={terms} onChange={(event) => setTerms(event.target.value)} />
            </Field>
          </div>
        </Panel>

        <Panel bodyClassName="p-4">
          {error ? (
            <p className="mb-3 rounded-xl border border-clay/30 bg-clay-soft px-3.5 py-2.5 text-[12.5px] font-medium text-clay">
              {error}
            </p>
          ) : null}

          {mode === "edit" ? (
            <div className="space-y-2">
              <Button className="w-full" icon={Save} loading={busy === "draft"} onClick={() => void submit("draft")}>
                Save changes
              </Button>
              {onCancel ? (
                <Button variant="ghost" className="w-full" onClick={onCancel} disabled={busy !== null}>
                  Cancel editing
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2">
              <Button
                className="w-full"
                icon={Send}
                loading={busy === "sent"}
                disabled={busy !== null}
                onClick={() => void submit("sent")}
              >
                Create &amp; issue (reserve stock)
              </Button>
              <Button
                variant="dark"
                className="w-full"
                icon={Save}
                loading={busy === "paid"}
                disabled={busy !== null}
                onClick={() => void submit("paid")}
              >
                Create &amp; mark paid
              </Button>
              <Button
                variant="ghost"
                className="w-full"
                icon={FileText}
                loading={busy === "draft"}
                disabled={busy !== null}
                onClick={() => void submit("draft")}
              >
                Save as draft
              </Button>
            </div>
          )}

          <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-line-soft pt-3.5">
            <Chip tone="info">
              <Package size={11} />
              {invoicePrefix}-series
            </Chip>
            <span className="text-[11px] leading-snug text-muted-2">
              Issuing reserves stock in a single transaction; cancelling releases it.
            </span>
          </div>
        </Panel>
      </div>
    </div>
  );
}
