"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, SlidersHorizontal } from "lucide-react";
import { Button, Field, Modal, TextArea, TextInput } from "@/components/ui";
import { api, ApiClientError } from "@/lib/client/api";
import type { Product } from "@/lib/client/types";
import { formatMoney } from "@/lib/format";

type AdjustType = "restock" | "damage" | "correction";

const TYPES: { value: AdjustType; label: string; blurb: string }[] = [
  { value: "restock", label: "Restock", blurb: "Purchase order, supplier delivery or customer return." },
  { value: "damage", label: "Damage / loss", blurb: "Spoilage, breakage, theft or internal use." },
  { value: "correction", label: "Count correction", blurb: "Set the shelf count you just measured by hand." },
];

export function StockAdjustModal({
  open,
  product,
  currency,
  onClose,
  onAdjusted,
}: {
  open: boolean;
  product: Product | null;
  currency: string;
  onClose: () => void;
  onAdjusted: (message: string) => void;
}) {
  const [type, setType] = useState<AdjustType>("restock");
  const [quantity, setQuantity] = useState("0");
  const [note, setNote] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open && product) {
      setType("restock");
      setQuantity("0");
      setNote("");
      setUnitCost(String(product.unitCost ?? ""));
      setError(null);
      setFields({});
    }
  }, [open, product]);

  const projection = useMemo(() => {
    if (!product) return null;
    const amount = Number(quantity) || 0;
    const current = product.stockQty;
    const delta = type === "restock" ? amount : type === "damage" ? -amount : amount - current;
    const next = Math.round((current + delta) * 1000) / 1000;
    return {
      amount,
      delta,
      next,
      belowReorder: next <= product.reorderThreshold,
      negative: next < 0,
      tooMuchDamage: type === "damage" && amount > current,
      restockValue: type === "restock" ? amount * (Number(unitCost) || product.unitCost) : 0,
    };
  }, [product, quantity, type, unitCost]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!product || !projection) return;
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await api(`/api/products/${product.id}/adjust`, {
        method: "POST",
        body: {
          type,
          quantity: projection.amount,
          note: note.trim(),
          ...(type === "restock" && unitCost !== "" ? { unitCost: Number(unitCost) } : {}),
        },
      });
      onAdjusted(
        `${type === "restock" ? "Added" : type === "damage" ? "Wrote off" : "Corrected"} ${Math.abs(
          projection.delta,
        )} ${product.unit} — ${product.sku} now at ${projection.next}.`,
      );
    } catch (cause) {
      if (cause instanceof ApiClientError) {
        setError(cause.message);
        setFields(cause.fields);
      } else {
        setError("Adjustment failed.");
      }
    } finally {
      setBusy(false);
    }
  };

  if (!product || !projection) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Adjust stock"
      description={`${product.name} · SKU ${product.sku} · ${product.stockQty} ${product.unit} on hand`}
      width="max-w-xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="adjust-form"
            loading={busy}
            icon={SlidersHorizontal}
            disabled={projection.tooMuchDamage}
          >
            Record adjustment
          </Button>
        </>
      }
    >
      <form id="adjust-form" onSubmit={submit} className="space-y-4" noValidate>
        {error ? (
          <p className="rounded-xl border border-clay/30 bg-clay-soft px-3.5 py-2.5 text-[12.5px] font-medium text-clay">
            {error}
          </p>
        ) : null}

        <div className="grid gap-2 sm:grid-cols-3">
          {TYPES.map((option) => {
            const active = option.value === type;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setType(option.value)}
                className={`rounded-xl border px-3 py-2.5 text-left transition ${
                  active
                    ? "border-brand bg-brand-soft shadow-[inset_0_0_0_1px_rgba(15,111,92,0.25)]"
                    : "border-line bg-card hover:border-[#cfc9bb]"
                }`}
              >
                <span
                  className={`text-[12.5px] font-semibold ${active ? "text-brand-dark" : "text-ink"}`}
                >
                  {option.label}
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                  {option.blurb}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={type === "correction" ? `Counted quantity (${product.unit})` : `Quantity (${product.unit})`}
            error={fields.quantity}
            required
          >
            <TextInput
              type="number"
              step="0.001"
              min="0"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              className="tnum"
              autoFocus
            />
          </Field>
          {type === "restock" ? (
            <Field label={`Landed unit cost (${currency})`} hint="updates cost price">
              <TextInput
                type="number"
                step="0.01"
                min="0"
                value={unitCost}
                onChange={(event) => setUnitCost(event.target.value)}
                className="tnum"
              />
            </Field>
          ) : (
            <Field label="Currently on hand" hint="reorder point shown below">
              <TextInput
                className="tnum"
                value={`${product.stockQty} ${product.unit} · reorder at ${product.reorderThreshold}`}
                readOnly
              />
            </Field>
          )}
        </div>

        <Field label="Reason / note" hint="stored in the audit ledger">
          <TextArea
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="e.g. Delivery note #DR-4471 from Andes Roasters"
          />
        </Field>

        <div className="rounded-xl border border-line bg-[#fbfaf6] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="label-caps">Projected stock</p>
              <p className="tnum mt-1 font-display text-[22px] font-semibold text-ink">
                {projection.next} <span className="text-[13px] text-muted">{product.unit}</span>
              </p>
            </div>
            <span
              className={`tnum inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold ${
                projection.delta >= 0 ? "bg-brand/10 text-brand-dark" : "bg-clay/10 text-clay"
              }`}
            >
              {projection.delta >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
              {projection.delta >= 0 ? "+" : ""}
              {projection.delta}
            </span>
          </div>

          {type === "restock" && projection.restockValue > 0 ? (
            <p className="tnum mt-2 text-[11.5px] text-muted">
              Adds {formatMoney(projection.restockValue, currency)} of inventory at cost.
            </p>
          ) : null}

          {projection.tooMuchDamage ? (
            <p className="mt-2.5 rounded-lg border border-clay/30 bg-clay-soft px-3 py-2 text-[11.5px] font-medium text-clay">
              Only {product.stockQty} {product.unit} on hand — you cannot write off{" "}
              {projection.amount}.
            </p>
          ) : projection.negative ? (
            <p className="mt-2.5 rounded-lg border border-clay/30 bg-clay-soft px-3 py-2 text-[11.5px] font-medium text-clay">
              This pushes stock negative. Allowed for corrections, but check the count first.
            </p>
          ) : projection.belowReorder ? (
            <p className="mt-2.5 rounded-lg border border-brass/30 bg-brass-soft px-3 py-2 text-[11.5px] font-medium text-brass">
              Lands at or below the reorder point ({product.reorderThreshold} {product.unit}).
            </p>
          ) : (
            <p className="mt-2.5 text-[11.5px] text-muted">
              Every adjustment is written to the stock ledger with your user and timestamp.
            </p>
          )}
        </div>
      </form>
    </Modal>
  );
}
