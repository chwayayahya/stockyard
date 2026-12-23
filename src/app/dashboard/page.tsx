"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  Download,
  Plus,
  ReceiptText,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RevenueChart } from "@/components/dashboard/RevenueChart";
import { Button, Chip, EmptyState, ErrorNote, Panel, Spinner, StatusBadge } from "@/components/ui";
import { useToast } from "@/components/providers";
import { downloadAuthenticated } from "@/lib/client/api";
import { useResource } from "@/lib/client/hooks";
import type { DashboardStats } from "@/lib/client/types";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";

function Kpi({
  label,
  value,
  meta,
  tone = "neutral",
  icon: Icon,
  trend,
}: {
  label: string;
  value: string;
  meta: string;
  tone?: "neutral" | "brand" | "warn" | "danger" | "info";
  icon: typeof Boxes;
  trend?: number;
}) {
  const tones: Record<string, string> = {
    neutral: "bg-ink/6 text-ink-700 ring-ink/10",
    brand: "bg-brand/10 text-brand-dark ring-brand/22",
    warn: "bg-brass/12 text-brass ring-brass/25",
    danger: "bg-clay/10 text-clay ring-clay/22",
    info: "bg-slate-blue/10 text-slate-blue ring-slate-blue/22",
  };
  const positive = (trend ?? 0) >= 0;

  return (
    <div className="panel relative overflow-hidden p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="label-caps">{label}</p>
        <span className={`grid h-8 w-8 place-items-center rounded-lg ring-1 ring-inset ${tones[tone]}`}>
          <Icon size={15} />
        </span>
      </div>
      <p className="tnum mt-3 font-display text-[27px] leading-none font-semibold text-ink">
        {value}
      </p>
      <div className="mt-2 flex items-center gap-2">
        {typeof trend === "number" ? (
          <span
            className={`inline-flex items-center gap-0.5 text-[11.5px] font-semibold ${
              positive ? "text-brand" : "text-clay"
            }`}
          >
            {positive ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
            {Math.abs(trend)}%
          </span>
        ) : null}
        <p className="truncate text-[11.5px] text-muted">{meta}</p>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const stats = useResource<DashboardStats>("/api/dashboard/stats");
  const toast = useToast();

  const exportInvoices = async () => {
    try {
      await downloadAuthenticated("/api/export/invoices", "invoices.csv");
      toast.success("Invoice CSV downloaded");
    } catch (cause) {
      toast.error("Export failed", cause instanceof Error ? cause.message : undefined);
    }
  };

  const kpis = stats.data?.kpis;
  const currency = stats.data?.currency ?? "USD";

  return (
    <AppShell
      title="Dashboard"
      subtitle={
        stats.data
          ? `${stats.data.workspaceName} · ${kpis?.invoiceCount ?? 0} invoices on file`
          : "Loading your trading position…"
      }
      actions={
        <>
          <Button variant="ghost" icon={Download} onClick={() => void exportInvoices()}>
            Export invoices
          </Button>
          <Link href="/invoices/new">
            <Button icon={Plus}>New invoice</Button>
          </Link>
        </>
      }
    >
      {stats.error ? <ErrorNote message={stats.error} onRetry={stats.reload} /> : null}
      {stats.loading && !stats.data ? <Spinner label="Crunching the numbers…" /> : null}

      {stats.data && kpis ? (
        <div className="animate-rise space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi
              label="Total SKUs"
              value={formatNumber(kpis.totalSkus)}
              meta={`${formatNumber(Math.round(kpis.unitsOnHand))} units · ${formatMoney(
                kpis.stockValue,
                currency,
              )} at cost`}
              icon={Boxes}
              tone="info"
            />
            <Kpi
              label="Low-stock alerts"
              value={formatNumber(kpis.lowStock + kpis.outOfStock)}
              meta={
                kpis.outOfStock > 0
                  ? `${kpis.outOfStock} out of stock · ${kpis.lowStock} at reorder point`
                  : `${kpis.lowStock} at or below reorder point`
              }
              icon={AlertTriangle}
              tone={kpis.outOfStock > 0 ? "danger" : kpis.lowStock > 0 ? "warn" : "brand"}
            />
            <Kpi
              label="Monthly revenue"
              value={formatMoney(kpis.monthlyRevenue, currency)}
              meta={`vs ${formatMoney(kpis.previousMonthRevenue, currency)} last month`}
              icon={TrendingUp}
              tone="brand"
              trend={kpis.growth}
            />
            <Kpi
              label="Unpaid invoices"
              value={formatMoney(kpis.unpaidAmount, currency)}
              meta={`${kpis.unpaidCount} open · ${kpis.overdueCount} overdue`}
              icon={Wallet}
              tone={kpis.overdueCount > 0 ? "danger" : "neutral"}
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
            <Panel
              title="Invoiced revenue"
              subtitle="Rolling six-month view"
              action={
                <Chip tone="brand">
                  <ReceiptText size={12} />
                  {kpis.paidCount} paid this month
                </Chip>
              }
            >
              {stats.data.monthlySeries.every((point) => point.revenue === 0) ? (
                <EmptyState
                  icon={TrendingUp}
                  title="No issued invoices yet"
                  description="Create an invoice and mark it Sent — revenue and stock movement appear here immediately."
                  action={
                    <Link href="/invoices/new">
                      <Button icon={Plus}>Create your first invoice</Button>
                    </Link>
                  }
                />
              ) : (
                <RevenueChart series={stats.data.monthlySeries} currency={currency} />
              )}
            </Panel>

            <Panel
              title="Reorder watchlist"
              subtitle="Sorted by how far below the reorder point"
              action={
                <Link href="/products?stock=low" className="text-[12px] font-semibold text-brand hover:underline">
                  Open inventory
                </Link>
              }
              bodyClassName="p-0"
            >
              {stats.data.lowStockProducts.length === 0 ? (
                <EmptyState
                  icon={Boxes}
                  title="Shelves are healthy"
                  description="Nothing is at or below its reorder threshold right now."
                />
              ) : (
                <ul className="divide-y divide-line-soft">
                  {stats.data.lowStockProducts.map((product) => {
                    const ratio =
                      product.reorderThreshold > 0
                        ? Math.min(1, product.stockQty / product.reorderThreshold)
                        : product.stockQty > 0
                          ? 1
                          : 0;
                    const out = product.stockQty <= 0;
                    return (
                      <li key={product.id} className="px-4 py-3">
                        <div className="flex items-baseline justify-between gap-3">
                          <Link
                            href={`/products?q=${encodeURIComponent(product.sku)}`}
                            className="truncate text-[13px] font-semibold text-ink hover:text-brand"
                          >
                            {product.name}
                          </Link>
                          <span className={`tnum shrink-0 text-[12.5px] font-semibold ${out ? "text-clay" : "text-brass"}`}>
                            {product.stockQty} {product.unit}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-2">
                            <div
                              className={`h-full rounded-full ${out ? "bg-clay" : "bg-brass"}`}
                              style={{ width: `${Math.max(ratio * 100, 3)}%` }}
                            />
                          </div>
                          <span className="tnum shrink-0 text-[10.5px] text-muted">
                            reorder at {product.reorderThreshold}
                          </span>
                        </div>
                        {product.supplier ? (
                          <p className="mt-1.5 truncate text-[11px] text-muted-2">
                            Supplier · {product.supplier}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          </div>

          <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
            <Panel
              title="Recent invoices"
              subtitle="Newest first"
              action={
                <Link href="/invoices" className="text-[12px] font-semibold text-brand hover:underline">
                  View all
                </Link>
              }
              bodyClassName="p-0"
            >
              {stats.data.recentInvoices.length === 0 ? (
                <EmptyState
                  icon={ReceiptText}
                  title="No invoices yet"
                  description="Issue your first invoice to see billing history here."
                  action={
                    <Link href="/invoices/new">
                      <Button icon={Plus}>New invoice</Button>
                    </Link>
                  }
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-line-soft">
                        {["Invoice", "Customer", "Issued", "Lines", "Total", "Status"].map((head) => (
                          <th
                            key={head}
                            className="label-caps px-4 py-2.5 font-bold first:pl-5 last:pr-5"
                          >
                            {head}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-soft">
                      {stats.data.recentInvoices.map((invoice) => (
                        <tr key={invoice.id} className="transition hover:bg-[#fbfaf6]">
                          <td className="px-4 py-2.5 pl-5">
                            <Link
                              href={`/invoices/${invoice.id}`}
                              className="tnum text-[12.5px] font-semibold text-ink hover:text-brand"
                            >
                              {invoice.number}
                            </Link>
                          </td>
                          <td className="max-w-[190px] truncate px-4 py-2.5 text-[12.5px] text-ink-700">
                            {invoice.customerName}
                          </td>
                          <td className="tnum px-4 py-2.5 text-[12px] text-muted">
                            {formatDate(invoice.issueDate)}
                          </td>
                          <td className="tnum px-4 py-2.5 text-[12px] text-muted">
                            {invoice.itemCount}
                          </td>
                          <td className="tnum px-4 py-2.5 text-[12.5px] font-semibold text-ink">
                            {formatMoney(invoice.total, currency)}
                          </td>
                          <td className="px-4 py-2.5 pr-5">
                            <StatusBadge status={invoice.status} size="sm" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <div className="space-y-5">
              <Panel title="Best sellers" subtitle="Last 90 days by revenue" bodyClassName="p-0">
                {stats.data.topProducts.length === 0 ? (
                  <EmptyState icon={TrendingUp} title="No sales recorded yet" />
                ) : (
                  <ul className="divide-y divide-line-soft">
                    {stats.data.topProducts.map((product, index) => {
                      const peak = Math.max(...stats.data!.topProducts.map((p) => p.revenue), 1);
                      return (
                        <li key={`${product.name}-${index}`} className="px-4 py-3">
                          <div className="flex items-baseline justify-between gap-3">
                            <p className="truncate text-[12.5px] font-semibold text-ink">
                              {product.name}
                            </p>
                            <span className="tnum shrink-0 text-[12.5px] font-semibold text-brand-dark">
                              {formatMoney(product.revenue, currency)}
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-2">
                            <div
                              className="h-full rounded-full bg-brand/70"
                              style={{ width: `${Math.max((product.revenue / peak) * 100, 4)}%` }}
                            />
                          </div>
                          <p className="tnum mt-1.5 text-[10.5px] text-muted-2">
                            {product.units} units sold{product.sku ? ` · ${product.sku}` : ""}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Panel>

              <Panel title="Inventory valuation">
                <dl className="space-y-2.5">
                  {[
                    ["Stock at cost", formatMoney(kpis.stockValue, currency)],
                    ["Retail value", formatMoney(kpis.retailValue, currency)],
                    [
                      "Potential gross margin",
                      formatMoney(kpis.retailValue - kpis.stockValue, currency),
                    ],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="flex items-baseline justify-between gap-3 border-b border-dotted border-line pb-2 last:border-0"
                    >
                      <dt className="text-[12.5px] text-muted">{label}</dt>
                      <dd className="tnum text-[13.5px] font-semibold text-ink">{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-[11.5px] leading-relaxed text-muted-2">
                  Retail value assumes every unit on hand sells at list price. Margin excludes tax
                  and invoice-level discounts.
                </p>
              </Panel>
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
