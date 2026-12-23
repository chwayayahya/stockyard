"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Boxes, Download, History, Search, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Button, EmptyState, ErrorNote, Panel, Segmented, Spinner, TextInput } from "@/components/ui";
import { useAuth, useToast } from "@/components/providers";
import { downloadCsvClientSide } from "@/lib/csv";
import { useDebounced, useResource } from "@/lib/client/hooks";
import type { StockMovement, StockMovementType } from "@/lib/client/types";
import { formatDateTime, formatMoney, MOVEMENT_META } from "@/lib/format";

type TypeFilter = StockMovementType | "all";

const FILTERS: { value: TypeFilter; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "restock", label: "Restocks" },
  { value: "sale", label: "Sales" },
  { value: "sale_reversal", label: "Reversals" },
  { value: "damage", label: "Damage" },
  { value: "correction", label: "Corrections" },
  { value: "initial", label: "Opening" },
];

export default function ActivityPage() {
  const toast = useToast();
  const { workspace } = useAuth();
  const currency = workspace?.currency ?? "USD";
  const [type, setType] = useState<TypeFilter>("all");
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search, 220);

  const query = useMemo(
    () => ({ type: type === "all" ? undefined : type, limit: 150 }),
    [type],
  );
  const resource = useResource<{ items: StockMovement[] }>("/api/stock-movements", { query });
  const movements = resource.data?.items ?? [];

  const filtered = debounced
    ? movements.filter((movement) => {
        const haystack = `${movement.product?.name ?? ""} ${movement.product?.sku ?? ""} ${
          movement.note ?? ""
        } ${movement.referenceLabel ?? ""}`.toLowerCase();
        return haystack.includes(debounced.toLowerCase());
      })
    : movements;

  const totals = useMemo(() => {
    const inbound = filtered
      .filter((movement) => movement.quantityChange > 0)
      .reduce((sum, movement) => sum + movement.quantityChange, 0);
    const outbound = filtered
      .filter((movement) => movement.quantityChange < 0)
      .reduce((sum, movement) => sum + Math.abs(movement.quantityChange), 0);
    return { inbound, outbound };
  }, [filtered]);

  return (
    <AppShell
      title="Stock ledger"
      subtitle="An immutable trail of every unit that moved, and who moved it."
      wide
      actions={
        <Button
          variant="ghost"
          icon={Download}
          onClick={() => {
            downloadCsvClientSide(
              filtered,
              [
                { header: "Timestamp", value: (row) => row.createdAt },
                { header: "SKU", value: (row) => row.product?.sku ?? "" },
                { header: "Product", value: (row) => row.product?.name ?? "" },
                { header: "Type", value: (row) => row.type },
                { header: "Change", value: (row) => row.quantityChange },
                { header: "Balance after", value: (row) => row.quantityAfter },
                { header: "Unit cost", value: (row) => row.unitCostSnapshot ?? "" },
                { header: "Reference", value: (row) => row.referenceLabel ?? "" },
                { header: "Note", value: (row) => row.note ?? "" },
                { header: "User", value: (row) => row.createdByEmail ?? "" },
              ],
              `stock-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
            );
            toast.success("Ledger CSV downloaded");
          }}
        >
          Export ledger
        </Button>
      }
    >
      <div className="animate-rise space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { label: "Entries shown", value: String(filtered.length) },
            { label: "Units in", value: `+${Math.round(totals.inbound)}` },
            { label: "Units out", value: `−${Math.round(totals.outbound)}` },
          ].map((cell) => (
            <div key={cell.label} className="panel px-4 py-3">
              <p className="label-caps">{cell.label}</p>
              <p className="tnum mt-1 font-display text-[20px] font-semibold text-ink">
                {cell.value}
              </p>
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
                placeholder="Filter by product, SKU, note or invoice…"
                className="!pl-9"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="Clear filter"
                  onClick={() => setSearch("")}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-2 hover:text-ink"
                >
                  <X size={14} />
                </button>
              ) : null}
            </div>
            <Segmented value={type} onChange={setType} options={FILTERS} />
          </div>
        </Panel>

        {resource.error ? <ErrorNote message={resource.error} onRetry={resource.reload} /> : null}

        <Panel bodyClassName="p-0">
          {resource.loading && !resource.data ? (
            <Spinner label="Loading the ledger…" />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={History}
              title="No movements recorded"
              description="Restock a product, adjust a count or issue an invoice — every change lands here."
              action={
                <Link href="/products">
                  <Button icon={Boxes}>Open inventory</Button>
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line bg-[#fbfaf6]">
                    {["When", "Product", "Movement", "Change", "Balance", "Value", "Note", "By"].map(
                      (head) => (
                        <th key={head} className="label-caps px-3 py-2.5 font-bold first:pl-5">
                          {head}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-soft">
                  {filtered.map((movement) => {
                    const meta = MOVEMENT_META[movement.type];
                    const inbound = movement.quantityChange >= 0;
                    return (
                      <tr key={movement.id} className="transition hover:bg-[#fbfaf6]">
                        <td className="tnum px-3 py-3 pl-5 text-[11.5px] whitespace-nowrap text-muted">
                          {formatDateTime(movement.createdAt)}
                        </td>
                        <td className="px-3 py-3">
                          <Link
                            href={`/products?q=${encodeURIComponent(movement.product?.sku ?? "")}`}
                            className="text-[12.5px] font-semibold text-ink hover:text-brand"
                          >
                            {movement.product?.name ?? "Unknown product"}
                          </Link>
                          <p className="tnum mt-0.5 text-[10.5px] text-muted-2">
                            {movement.product?.sku}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`chip !py-1 !text-[11px] ring-1 ring-inset ${meta?.chip ?? ""}`}
                          >
                            {meta?.label ?? movement.type}
                          </span>
                          {movement.referenceLabel ? (
                            <p className="tnum mt-1 text-[10.5px] text-muted-2">
                              {movement.referenceLabel}
                            </p>
                          ) : null}
                        </td>
                        <td
                          className={`tnum px-3 py-3 text-[12.5px] font-semibold ${
                            inbound ? "text-brand" : "text-clay"
                          }`}
                        >
                          {inbound ? "+" : ""}
                          {movement.quantityChange}
                        </td>
                        <td className="tnum px-3 py-3 text-[12.5px] text-ink">
                          {movement.quantityAfter}
                        </td>
                        <td className="tnum px-3 py-3 text-[11.5px] text-muted">
                          {movement.unitCostSnapshot !== null
                            ? formatMoney(
                                Math.abs(movement.quantityChange) * movement.unitCostSnapshot,
                                currency,
                              )
                            : "—"}
                        </td>
                        <td className="max-w-[260px] px-3 py-3 text-[11.5px] text-muted">
                          <span className="line-clamp-2">{movement.note ?? "—"}</span>
                        </td>
                        <td className="px-3 py-3 text-[11px] text-muted-2">
                          {movement.createdByEmail?.split("@")[0] ?? "system"}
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
