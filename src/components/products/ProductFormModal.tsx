"use client";

import { useEffect, useMemo, useState } from "react";
import { Package } from "lucide-react";
import { Button, Field, Modal, Select, TextArea, TextInput } from "@/components/ui";
import { api, ApiClientError } from "@/lib/client/api";
import type { Product } from "@/lib/client/types";
import { formatMoney, round2 } from "@/lib/format";

const UNITS = ["pcs", "kg", "g", "l", "ml", "box", "bag", "btl", "pk", "loaf", "tin", "pair"];

type FormState = {
  sku: string;
  name: string;
  category: string;
  unit: string;
  unitCost: string;
  sellingPrice: string;
  stockQty: string;
  reorderThreshold: string;
  supplier: string;
  barcode: string;
  description: string;
  isActive: boolean;
};

const EMPTY: FormState = {
  sku: "",
  name: "",
  category: "General",
  unit: "pcs",
  unitCost: "0",
  sellingPrice: "0",
  stockQty: "0",
  reorderThreshold: "5",
  supplier: "",
  barcode: "",
  description: "",
  isActive: true,
};

function fromProduct(product: Product | null): FormState {
  if (!product) return EMPTY;
  return {
    sku: product.sku,
    name: product.name,
    category: product.category,
    unit: product.unit,
    unitCost: String(product.unitCost),
    sellingPrice: String(product.sellingPrice),
    stockQty: String(product.stockQty),
    reorderThreshold: String(product.reorderThreshold),
    supplier: product.supplier ?? "",
    barcode: product.barcode ?? "",
    description: product.description ?? "",
    isActive: product.isActive,
  };
}

export function ProductFormModal({
  open,
  product,
  categories,
  currency,
  onClose,
  onSaved,
}: {
  open: boolean;
  product: Product | null;
  categories: string[];
  currency: string;
  onClose: () => void;
  onSaved: (product: Product, created: boolean) => void;
}) {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      setForm(fromProduct(product));
      setError(null);
      setFields({});
    }
  }, [open, product]);

  const update =
    (key: keyof FormState) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const target = event.target as HTMLInputElement;
      setForm((current) => ({
        ...current,
        [key]: key === "isActive" ? target.checked : target.value,
      }));
    };

  const numbers = useMemo(() => {
    const cost = Number(form.unitCost) || 0;
    const price = Number(form.sellingPrice) || 0;
    const stock = Number(form.stockQty) || 0;
    const profit = round2(price - cost);
    const margin = price > 0 ? Math.round((profit / price) * 1000) / 10 : 0;
    return { cost, price, stock, profit, margin, value: round2(stock * price) };
  }, [form]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    const body = {
      sku: form.sku.trim().toUpperCase(),
      name: form.name.trim(),
      category: form.category.trim() || "General",
      unit: form.unit,
      unitCost: Number(form.unitCost) || 0,
      sellingPrice: Number(form.sellingPrice) || 0,
      stockQty: Number(form.stockQty) || 0,
      reorderThreshold: Number(form.reorderThreshold) || 0,
      supplier: form.supplier.trim(),
      barcode: form.barcode.trim(),
      description: form.description.trim(),
      isActive: form.isActive,
    };

    try {
      const saved = product
        ? await api<Product>(`/api/products/${product.id}`, { method: "PATCH", body })
        : await api<Product>("/api/products", { method: "POST", body });
      onSaved(saved, !product);
    } catch (cause) {
      if (cause instanceof ApiClientError) {
        setError(cause.message);
        setFields(cause.fields);
      } else {
        setError("Could not save the product.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={product ? `Edit ${product.sku}` : "Add a product"}
      description={
        product
          ? "Changing stock on hand here writes a correction entry to the ledger."
          : "SKUs are unique inside your workspace — the database enforces it."
      }
      width="max-w-2xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="product-form" loading={busy} icon={Package}>
            {product ? "Save changes" : "Create product"}
          </Button>
        </>
      }
    >
      <form id="product-form" onSubmit={submit} className="space-y-4" noValidate>
        {error ? (
          <p className="rounded-xl border border-clay/30 bg-clay-soft px-3.5 py-2.5 text-[12.5px] font-medium text-clay">
            {error}
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-[150px_1fr]">
          <Field label="SKU" error={fields.sku} required>
            <TextInput
              value={form.sku}
              onChange={update("sku")}
              placeholder="GR-1001"
              className="tnum uppercase"
              invalid={Boolean(fields.sku)}
            />
          </Field>
          <Field label="Product name" error={fields.name} required>
            <TextInput
              value={form.name}
              onChange={update("name")}
              placeholder="Single-Origin Coffee Beans 1kg"
              invalid={Boolean(fields.name)}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Category" error={fields.category}>
            <TextInput
              value={form.category}
              onChange={update("category")}
              list="product-categories"
              placeholder="Beverages"
            />
            <datalist id="product-categories">
              {categories.map((category) => (
                <option key={category} value={category} />
              ))}
            </datalist>
          </Field>
          <Field label="Unit" error={fields.unit}>
            <Select value={form.unit} onChange={update("unit")}>
              {UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Barcode" hint="optional" error={fields.barcode}>
            <TextInput
              value={form.barcode}
              onChange={update("barcode")}
              placeholder="00012345678"
              className="tnum"
            />
          </Field>
        </div>

        <div className="rounded-xl border border-line bg-[#fbfaf6] p-3.5">
          <p className="label-caps mb-3">Pricing &amp; stock</p>
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label={`Unit cost (${currency})`} error={fields.unitCost}>
              <TextInput
                type="number"
                step="0.01"
                min="0"
                value={form.unitCost}
                onChange={update("unitCost")}
                className="tnum"
              />
            </Field>
            <Field label={`Selling price (${currency})`} error={fields.sellingPrice}>
              <TextInput
                type="number"
                step="0.01"
                min="0"
                value={form.sellingPrice}
                onChange={update("sellingPrice")}
                className="tnum"
              />
            </Field>
            <Field label="Stock on hand" error={fields.stockQty}>
              <TextInput
                type="number"
                step="0.001"
                min="0"
                value={form.stockQty}
                onChange={update("stockQty")}
                className="tnum"
              />
            </Field>
            <Field label="Reorder at" error={fields.reorderThreshold}>
              <TextInput
                type="number"
                step="0.001"
                min="0"
                value={form.reorderThreshold}
                onChange={update("reorderThreshold")}
                className="tnum"
              />
            </Field>
          </div>

          <div className="mt-3.5 grid gap-2 border-t border-line pt-3 text-[12px] sm:grid-cols-3">
            <p className="text-muted">
              Margin ·{" "}
              <span
                className={`tnum font-semibold ${
                  numbers.margin >= 40 ? "text-brand" : numbers.margin >= 15 ? "text-brass" : "text-clay"
                }`}
              >
                {numbers.margin}%
              </span>{" "}
              <span className="tnum">({formatMoney(numbers.profit, currency)})</span>
            </p>
            <p className="text-muted">
              Stock value ·{" "}
              <span className="tnum font-semibold text-ink">
                {formatMoney(round2(numbers.stock * numbers.cost), currency)}
              </span>
            </p>
            <p className="text-muted">
              Retail value ·{" "}
              <span className="tnum font-semibold text-ink">
                {formatMoney(numbers.value, currency)}
              </span>
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Supplier" hint="optional" error={fields.supplier}>
            <TextInput
              value={form.supplier}
              onChange={update("supplier")}
              placeholder="Andes Roasters"
            />
          </Field>
          <Field label="Internal notes" hint="optional" error={fields.description}>
            <TextArea
              rows={2}
              value={form.description}
              onChange={update("description")}
              placeholder="Storage, pack size, lead time…"
            />
          </Field>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-card px-3.5 py-3">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={update("isActive")}
            className="h-4 w-4 accent-[#0f6f5c]"
          />
          <span className="text-[12.5px] text-ink-700">
            Active — visible to the invoice composer and reports
          </span>
        </label>
      </form>
    </Modal>
  );
}
