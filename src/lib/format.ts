export type InvoiceStatus = "draft" | "sent" | "paid" | "overdue" | "cancelled";

export const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  INR: "₹",
  CAD: "C$",
  AUD: "A$",
  NGN: "₦",
  KES: "KSh",
  ZAR: "R",
  AED: "AED ",
  SGD: "S$",
};

export function formatMoney(value: number | string | null | undefined, currency = "USD") {
  const amount = typeof value === "string" ? Number.parseFloat(value) : (value ?? 0);
  const safe = Number.isFinite(amount) ? amount : 0;
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  return `${symbol}${safe.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCompactMoney(value: number, currency = "USD") {
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  if (Math.abs(value) >= 1000) {
    return `${symbol}${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  }
  return `${symbol}${value.toFixed(0)}`;
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatDate(value: string | Date | null | undefined) {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
}

export function formatDateTime(value: string | Date | null | undefined) {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function toInputDate(value: string | Date | null | undefined) {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

const TIME_STEPS: { label: string; ms: number }[] = [
  { label: "second", ms: 1_000 },
  { label: "minute", ms: 60_000 },
  { label: "hour", ms: 3_600_000 },
  { label: "day", ms: 86_400_000 },
  { label: "week", ms: 604_800_000 },
  { label: "month", ms: 2_592_000_000 },
  { label: "year", ms: 31_536_000_000 },
];

export function relativeTime(value: string | Date | null | undefined) {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  const delta = date.getTime() - Date.now();
  const abs = Math.abs(delta);
  if (abs < 45_000) return "just now";
  let amount = 1;
  let unit = "minute";
  for (const step of TIME_STEPS) {
    const candidate = Math.floor(abs / step.ms);
    if (candidate >= 1) {
      amount = candidate;
      unit = step.label;
    }
  }
  const suffix = amount === 1 ? "" : "s";
  return delta >= 0 ? `in ${amount} ${unit}${suffix}` : `${amount} ${unit}${suffix} ago`;
}

export const STATUS_META: Record<
  InvoiceStatus,
  { label: string; dot: string; chip: string; text: string }
> = {
  draft: {
    label: "Draft",
    dot: "bg-stone-400",
    chip: "bg-stone-500/8 ring-stone-400/35",
    text: "text-stone-600",
  },
  sent: {
    label: "Sent",
    dot: "bg-slate-blue",
    chip: "bg-slate-blue/10 ring-slate-blue/30",
    text: "text-slate-blue",
  },
  paid: {
    label: "Paid",
    dot: "bg-brand",
    chip: "bg-brand/10 ring-brand/30",
    text: "text-brand-dark",
  },
  overdue: {
    label: "Overdue",
    dot: "bg-clay",
    chip: "bg-clay/10 ring-clay/30",
    text: "text-clay",
  },
  cancelled: {
    label: "Cancelled",
    dot: "bg-stone-400",
    chip: "bg-stone-500/8 ring-stone-400/30",
    text: "text-stone-500",
  },
};

export const MOVEMENT_META: Record<
  string,
  { label: string; chip: string; sign: "in" | "out" }
> = {
  initial: { label: "Opening stock", chip: "bg-brand/8 ring-brand/25 text-brand-dark", sign: "in" },
  restock: { label: "Restock", chip: "bg-brand/8 ring-brand/25 text-brand-dark", sign: "in" },
  damage: { label: "Damage / loss", chip: "bg-clay/8 ring-clay/25 text-clay", sign: "out" },
  correction: { label: "Correction", chip: "bg-brass/10 ring-brass/25 text-brass", sign: "out" },
  sale: { label: "Invoice sale", chip: "bg-slate-blue/8 ring-slate-blue/25 text-slate-blue", sign: "out" },
  sale_reversal: { label: "Stock restored", chip: "bg-stone-500/8 ring-stone-400/25 text-stone-600", sign: "in" },
};

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
