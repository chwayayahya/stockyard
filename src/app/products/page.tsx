"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  Boxes,
  Download,
  History,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProductFormModal } from "@/components/products/ProductFormModal";
import { StockAdjustModal } from "@/components/products/StockAdjustModal";
import {
  Button,
  Chip,
  ConfirmDialog,
  EmptyState,
  ErrorNote,
  IconButton,
  Modal,
  Panel,
  Segmented,
  Select,
  Spinner,
  TextInput,
} from "@/components/ui";
import { useToast, useAuth } from "@/components/providers";
import { api, downloadAuthenticated, ApiClientError } from "@/lib/client/api";
import { useDebounced, useResource } from "@/lib/client/hooks";
import type { Product, ProductListResponse, StockMovement } from "@/lib/client/types";
import { formatDate, formatMoney, MOVEMENT_META } from "@/lib/format";

type StockFilter = "all" | "low" | "out" | "healthy";

function InventoryTable() {
  const searchParams = useSearchParams();
  const toast = useToast();
  const { workspace } = useAuth();
  const currency = workspace?.currency ?? "USD";

  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const debouncedSearch = useDebounced(search, 280);
  const [category, setCategory] = useState("all");
  const [stockFilter, setStockFilter] = useState<StockFilter>(
    (searchParams.get("stock") as StockFilter) ?? "all",
  );
  const [sort, setSort] = useState("updated");

  const [editing, setEditing] = useState<Product | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [historyFor, setHistoryFor] = useState<Product | null>(null);
  const [history, setHistory] = useState<StockMovement[]>([]);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const query = useMemo(
    () => ({
      q: debouncedSearch || undefined,
      category: category === "all" ? undefined : category,
      stock: stockFilter,
      sort,
      dir: sort === "name" || sort === "sku" ? ("asc" as const) : ("desc" as const),
      limit: 200,
    }),
    [debouncedSearch, category, stockFilter, sort],
  );

  const resource = useResource<ProductListResponse>("/api/products", { query });
  const products = resource.data?.items ?? [];
  const summary = resource.data?.summary;

  useEffect(() => {
    if (searchParams.get("stock") === "low") setStockFilter("low");
    if (searchParams.get("q")) setSearch(searchParams.get("q") ?? "");
  }, [searchParams]);

  const openHistory = useCallback(async (product: Product) => {
    setHistoryFor(product);
    setHistoryBusy(true);
    try {
      const payload = await api<{ items: StockMovement[] }>(
        `/api/stock-movements?productId=${product.id}&limit=30`,
      );
      setHistory(payload.items);
    } catch (cause) {
      toast.error("Could not load the ledger", cause instanceof Error ? cause.message : undefined);
      setHistory([]);
    } finally {
      setHistoryBusy(false);
    }
  }, [toast]);

  const removeProduct = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      const result = await api<{ deleted: boolean; archived: boolean; message: string }>(
        `/api/products/${deleting.id}`,
        { method: "DELETE" },
      );
      toast.info(result.archived ? "Product archived" : "Product deleted", result.message);
      setDeleting(null);
      resource.reload();
    } catch (cause) {
      toast.error(
        "Delete failed",
        cause instanceof ApiClientError ? cause.message : "Please retry.",
      );
    } finally {
      setDeleteBusy(false);
    }
  };

  const exportCsv = async () => {
    try {
      await downloadAuthenticated("/api/export/products", "inventory.csv");
      toast.success("Inventory CSV downloaded");
    } catch (cause) {
      toast.error("Export failed", cause instanceof Error ? cause.message : undefined);
    }
  };

  const filtersActive = Boolean(debouncedSearch) || category !== "all" || stockFilter !== "all";

  return (
    <>
      <div className="animate-rise space-y-5">
        {/* summary strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { label: "Active SKUs", value: summary ? String(summary.skus) : "—", tone: "text-ink" },
            {
              label: "Units on hand",
              value: summary ? String(Math.round(summary.units)) : "—",
              tone: "text-ink",
            },
            {
              label: "Stock at cost",
              value: summary ? formatMoney(summary.stockValue, currency) : "—",
              tone: "text-ink",
            },
            {
              label: "Retail value",
              value: summary ? formatMoney(summary.retailValue, currency) : "—",
              tone: "text-brand-dark",
            },
            {
              label: "Needs attention",
              value: summary ? `${summary.lowStock + summary.outOfStock}` : "—",
              tone: summary && summary.lowStock + summary.outOfStock > 0 ? "text-clay" : "text-ink",
            },
          ].map((cell) => (
            <div key={cell.label} className="panel px-4 py-3">
              <p className="label-caps">{cell.label}</p>
              <p className={`tnum mt-1.5 font-display text-[19px] font-semibold ${cell.tone}`}>
                {cell.value}
              </p>
            </div>
          ))}
        </div>

        {/* toolbar */}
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
                placeholder="Search SKU, name, supplier or barcode…"
                className="!pl-9"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-2 hover:text-ink"
                >
                  <X size={14} />
                </button>
              ) : null}
            </div>

            <Select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="!w-auto min-w-[150px]"
              aria-label="Filter by category"
            >
              <option value="all">All categories</option>
              {(resource.data?.categories ?? []).map((row) => (
                <option key={row.category} value={row.category}>
                  {row.category} ({row.count})
                </option>
              ))}
            </Select>

            <Segmented
              value={stockFilter}
              onChange={setStockFilter}
              options={[
                { value: "all", label: "All" },
                { value: "low", label: "Low", count: summary?.lowStock },
                { value: "out", label: "Out", count: summary?.outOfStock },
                { value: "healthy", label: "Healthy" },
              ]}
            />

            <Select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="!w-auto min-w-[140px]"
              aria-label="Sort products"
            >
              <option value="updated">Recently updated</option>
              <option value="name">Name A–Z</option>
              <option value="sku">SKU</option>
              <option value="stock">Stock level</option>
              <option value="value">Retail value</option>
            </Select>

            <div className="ml-auto flex items-center gap-2">
              {filtersActive ? (
                <Button
                  variant="quiet"
                  size="sm"
                  icon={X}
                  onClick={() => {
                    setSearch("");
                    setCategory("all");
                    setStockFilter("all");
                  }}
                >
                  Clear
                </Button>
              ) : null}
              <Button variant="ghost" icon={Download} onClick={() => void exportCsv()}>
                CSV
              </Button>
              <Button
                icon={Plus}
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                Add product
              </Button>
            </div>
          </div>
        </Panel>

        {resource.error ? <ErrorNote message={resource.error} onRetry={resource.reload} /> : null}

        {/* table */}
        <Panel bodyClassName="p-0">
          {resource.loading && !resource.data ? (
            <Spinner label="Loading inventory…" />
          ) : products.length === 0 ? (
            <EmptyState
              icon={Boxes}
              title={filtersActive ? "No products match those filters" : "Your shelves are empty"}
              description={
                filtersActive
                  ? "Try a different search term, category or stock filter."
                  : "Add your first SKU — or adjust the starter catalog that was created with your account."
              }
              action={
                filtersActive ? (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setSearch("");
                      setCategory("all");
                      setStockFilter("all");
                    }}
                  >
                    Clear filters
                  </Button>
                ) : (
                  <Button
                    icon={Plus}
                    onClick={() => {
                      setEditing(null);
                      setFormOpen(true);
                    }}
                  >
                    Add product
                  </Button>
                )
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line bg-[#fbfaf6]">
                    {[
                      "Product",
                      "Category",
                      "Cost",
                      "Price",
                      "Margin",
                      "Stock",
                      "Reorder",
                      "Value",
                      "",
                    ].map((head) => (
                      <th key={head} className="label-caps px-3 py-2.5 font-bold first:pl-5">
                        {head}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-soft">
                  {products.map((product) => {
                    const out = product.stockQty <= 0;
                    const low = !out && product.stockQty <= product.reorderThreshold;
                    const ratio =
                      product.reorderThreshold > 0
                        ? Math.min(1.6, product.stockQty / product.reorderThreshold)
                        : 1;
                    return (
                      <tr key={product.id} className="group transition hover:bg-[#fbfaf6]">
                        <td className="px-3 py-3 pl-5">
                          <div className="flex items-start gap-3">
                            <span
                              className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[10px] font-bold ring-1 ring-inset ${
                                out
                                  ? "bg-clay/10 text-clay ring-clay/25"
                                  : low
                                    ? "bg-brass/12 text-brass ring-brass/25"
                                    : "bg-brand/8 text-brand-dark ring-brand/20"
                              }`}
                            >
                              {product.unit.slice(0, 3).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-semibold text-ink">
                                {product.name}
                              </p>
                              <p className="tnum mt-0.5 text-[11px] text-muted">
                                {product.sku}
                                {product.supplier ? ` · ${product.supplier}` : ""}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <span className="chip !py-1 !text-[11px]">{product.category}</span>
                        </td>
                        <td className="tnum px-3 py-3 text-[12.5px] text-muted">
                          {formatMoney(product.unitCost, currency)}
                        </td>
                        <td className="tnum px-3 py-3 text-[12.5px] font-semibold text-ink">
                          {formatMoney(product.sellingPrice, currency)}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`tnum text-[12px] font-semibold ${
                              (product.marginPct ?? 0) >= 40
                                ? "text-brand"
                                : (product.marginPct ?? 0) >= 15
                                  ? "text-brass"
                                  : "text-clay"
                            }`}
                          >
                            {product.marginPct ?? 0}%
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={`tnum text-[13px] font-semibold ${
                                out ? "text-clay" : low ? "text-brass" : "text-ink"
                              }`}
                            >
                              {product.stockQty}
                            </span>
                            <span className="h-1.5 w-14 overflow-hidden rounded-full bg-paper-2">
                              <span
                                className={`block h-full rounded-full ${
                                  out ? "bg-clay" : low ? "bg-brass" : "bg-brand"
                                }`}
                                style={{ width: `${Math.min(100, (ratio / 1.6) * 100)}%` }}
                              />
                            </span>
                          </div>
                          {out ? (
                            <span className="mt-1 block text-[10.5px] font-semibold text-clay">
                              Out of stock
                            </span>
                          ) : low ? (
                            <span className="mt-1 block text-[10.5px] font-semibold text-brass">
                              At reorder point
                            </span>
                          ) : null}
                        </td>
                        <td className="tnum px-3 py-3 text-[12px] text-muted">
                          {product.reorderThreshold}
                        </td>
                        <td className="tnum px-3 py-3 text-[12.5px] font-semibold text-ink">
                          {formatMoney(product.stockValue ?? 0, currency)}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center justify-end gap-0.5 opacity-70 transition group-hover:opacity-100">
                            <IconButton
                              label="Stock ledger"
                              icon={History}
                              onClick={() => void openHistory(product)}
                            />
                            <IconButton
                              label="Adjust stock"
                              icon={SlidersHorizontal}
                              onClick={() => setAdjusting(product)}
                            />
                            <IconButton
                              label="Edit product"
                              icon={Pencil}
                              onClick={() => {
                                setEditing(product);
                                setFormOpen(true);
                              }}
                            />
                            <IconButton
                              label="Delete product"
                              icon={Trash2}
                              onClick={() => setDeleting(product)}
                              className="hover:!text-clay"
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

          {resource.data && resource.data.total > products.length ? (
            <p className="border-t border-line-soft px-5 py-3 text-[11.5px] text-muted">
              Showing {products.length} of {resource.data.total} products — refine the filters to
              see the rest.
            </p>
          ) : null}
        </Panel>

        <p className="flex items-center gap-2 px-1 text-[11.5px] text-muted-2">
          <TriangleAlert size={12} />
          SKUs are enforced unique per workspace by a database index; deleting a product that
          appears on invoices archives it instead, so history is never rewritten.
        </p>
      </div>

      <ProductFormModal
        open={formOpen}
        product={editing}
        currency={currency}
        categories={(resource.data?.categories ?? []).map((row) => row.category)}
        onClose={() => setFormOpen(false)}
        onSaved={(saved, created) => {
          setFormOpen(false);
          toast.success(
            created ? "Product created" : "Product updated",
            `${saved.sku} · ${saved.name}`,
          );
          resource.reload();
        }}
      />

      <StockAdjustModal
        open={Boolean(adjusting)}
        product={adjusting}
        currency={currency}
        onClose={() => setAdjusting(null)}
        onAdjusted={(message) => {
          setAdjusting(null);
          toast.success("Stock adjusted", message);
          resource.reload();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete ${deleting?.sku ?? "product"}?`}
        description={
          <>
            <strong>{deleting?.name}</strong> will be removed from your catalog. If it appears on
            any invoice it is archived instead, keeping past billing intact.
          </>
        }
        confirmLabel="Delete product"
        busy={deleteBusy}
        onClose={() => setDeleting(null)}
        onConfirm={() => void removeProduct()}
      />

      <Modal
        open={Boolean(historyFor)}
        onClose={() => setHistoryFor(null)}
        title="Stock ledger"
        description={
          historyFor
            ? `${historyFor.name} · SKU ${historyFor.sku} · ${historyFor.stockQty} ${historyFor.unit} on hand`
            : undefined
        }
        width="max-w-2xl"
        footer={
          <>
            {historyFor ? (
              <Link href="/activity" className="mr-auto text-[12px] font-semibold text-brand hover:underline">
                Open the full ledger
              </Link>
            ) : null}
            <Button variant="ghost" onClick={() => setHistoryFor(null)}>
              Close
            </Button>
            <Button
              icon={SlidersHorizontal}
              onClick={() => {
                const product = historyFor;
                setHistoryFor(null);
                if (product) setAdjusting(product);
              }}
            >
              Adjust stock
            </Button>
          </>
        }
      >
        {historyBusy ? (
          <Spinner label="Loading movements…" />
        ) : history.length === 0 ? (
          <EmptyState icon={History} title="No movements recorded yet" />
        ) : (
          <ol className="space-y-2">
            {history.map((movement) => {
              const meta = MOVEMENT_META[movement.type] ?? {
                label: movement.type,
                chip: "border-line bg-[#fbfaf6] text-ink-700",
                sign: "out" as const,
              };
              return (
                <li
                  key={movement.id}
                  className="flex items-start gap-3 rounded-xl border border-line bg-card px-3.5 py-3"
                >
                  <span
                    className={`tnum mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold ring-1 ring-inset ${meta.chip}`}
                  >
                    {meta.sign === "in" ? "+" : ""}
                    {movement.quantityChange}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-semibold text-ink">{meta.label}</p>
                    {movement.note ? (
                      <p className="mt-0.5 text-[12px] leading-snug text-muted">{movement.note}</p>
                    ) : null}
                    <p className="tnum mt-1 text-[11px] text-muted-2">
                      {formatDate(movement.createdAt)} · balance {movement.quantityAfter}
                      {movement.referenceLabel ? ` · ${movement.referenceLabel}` : ""}
                      {movement.createdByEmail ? ` · ${movement.createdByEmail}` : ""}
                    </p>
                  </div>
                  <Chip tone="neutral">
                    <span className="tnum">{movement.quantityAfter}</span>
                  </Chip>
                </li>
              );
            })}
          </ol>
        )}
      </Modal>
    </>
  );
}

export default function ProductsPage() {
  return (
    <AppShell
      title="Inventory"
      subtitle="Every SKU, its cost, price, margin and live stock position."
      wide
    >
      <Suspense fallback={<Spinner label="Loading inventory…" />}>
        <InventoryTable />
      </Suspense>
    </AppShell>
  );
}
