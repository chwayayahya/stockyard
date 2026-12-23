import { round2 } from "./format";

/** Isomorphic money maths — safe to import from client components. */

export function round3(value: number) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export type LineInput = {
  productId?: string | null;
  sku?: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  lineDiscount?: number | null;
};

export type ComputedLine = {
  position: number;
  productId: string | null;
  sku: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  lineDiscount: number;
  lineTotal: number;
};

export type InvoiceTotals = {
  items: ComputedLine[];
  subtotal: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
};

export function computeInvoiceTotals(
  lines: LineInput[],
  taxRate: number,
  discountAmount: number,
): InvoiceTotals {
  const items = lines.map((line, index) => {
    const quantity = round3(Number(line.quantity) || 0);
    const unitPrice = round2(Number(line.unitPrice) || 0);
    const gross = round2(quantity * unitPrice);
    const lineDiscount = round2(Math.min(Math.max(Number(line.lineDiscount) || 0, 0), gross));
    return {
      position: index,
      productId: line.productId ?? null,
      sku: line.sku ?? null,
      description: line.description,
      quantity,
      unitPrice,
      lineDiscount,
      lineTotal: round2(gross - lineDiscount),
    };
  });

  const subtotal = round2(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const discount = round2(Math.min(Math.max(Number(discountAmount) || 0, 0), subtotal));
  const taxable = round2(subtotal - discount);
  const rate = Math.min(Math.max(Number(taxRate) || 0, 0), 100);
  const taxAmount = round2((taxable * rate) / 100);
  const total = round2(taxable + taxAmount);

  return { items, subtotal, discountAmount: discount, taxRate: rate, taxAmount, total };
}
