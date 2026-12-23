import { jsPDF } from "jspdf";
import { formatDate, formatMoney } from "./format";
import type { InvoiceDocument } from "./invoice-document";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 44;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

/**
 * Server-side A4 invoice PDF (jsPDF). Mirrors the printable HTML layout so
 * merchants get the same document whether they print or download.
 */
export function renderInvoicePdf(document: InvoiceDocument): Uint8Array {
  const { workspace, invoice, items } = document;
  const currency = invoice.currency || workspace.currency || "USD";
  const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true });

  let y = MARGIN + 12;

  // ---- letterhead -------------------------------------------------
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(19);
  pdf.setTextColor(20, 26, 25);
  pdf.text(String(workspace.name ?? "Business"), MARGIN, y);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.setTextColor(107, 116, 114);
  const bizLines = [
    workspace.addressLine,
    [workspace.city, workspace.country].filter(Boolean).join(", "),
    workspace.phone,
    workspace.email,
    workspace.taxId ? `Tax ID ${workspace.taxId}` : null,
  ].filter(Boolean) as string[];
  y += 15;
  for (const line of bizLines) {
    pdf.text(line, MARGIN, y);
    y += 11;
  }

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(24);
  pdf.setTextColor(20, 26, 25);
  pdf.text("INVOICE", PAGE_WIDTH - MARGIN, MARGIN + 12, { align: "right" });
  pdf.setFont("courier", "normal");
  pdf.setFontSize(10);
  pdf.text(String(invoice.number), PAGE_WIDTH - MARGIN, MARGIN + 28, { align: "right" });

  const statusColors: Record<string, [number, number, number]> = {
    paid: [15, 122, 77],
    sent: [47, 111, 159],
    overdue: [163, 58, 48],
    draft: [122, 116, 106],
    cancelled: [138, 138, 138],
  };
  const stampColor = statusColors[invoice.status] ?? [122, 116, 106];
  const label = invoice.status.toUpperCase();
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  const labelWidth = pdf.getTextWidth(label) + 16;
  pdf.setDrawColor(...stampColor);
  pdf.setTextColor(...stampColor);
  pdf.roundedRect(PAGE_WIDTH - MARGIN - labelWidth, MARGIN + 36, labelWidth, 16, 8, 8);
  pdf.text(label, PAGE_WIDTH - MARGIN - labelWidth / 2, MARGIN + 47, { align: "center" });

  y = Math.max(y, MARGIN + 70);
  pdf.setDrawColor(20, 26, 25);
  pdf.setLineWidth(1.4);
  pdf.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);
  pdf.setLineWidth(0.6);

  // ---- parties ----------------------------------------------------
  y += 26;
  const columnWidth = CONTENT_WIDTH / 3;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.5);
  pdf.setTextColor(107, 116, 114);
  pdf.text("BILLED TO", MARGIN, y);
  pdf.text("ISSUED / DUE", MARGIN + columnWidth, y);
  pdf.text("AMOUNT DUE", MARGIN + columnWidth * 2, y);

  y += 14;
  pdf.setFontSize(9.5);
  pdf.setTextColor(20, 26, 25);
  pdf.setFont("helvetica", "bold");
  pdf.text(String(invoice.customerName), MARGIN, y);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.setTextColor(70, 78, 76);
  const customerLines = pdf.splitTextToSize(
    [invoice.customerAddress, invoice.customerEmail, invoice.customerPhone]
      .filter(Boolean)
      .join("\n"),
    columnWidth - 16,
  ) as string[];
  let cy = y + 12;
  for (const line of customerLines) {
    pdf.text(line, MARGIN, cy);
    cy += 11;
  }

  pdf.setTextColor(20, 26, 25);
  pdf.setFontSize(9);
  pdf.text(`${formatDate(invoice.issueDate)}  →  ${formatDate(invoice.dueDate)}`, MARGIN + columnWidth, y);

  pdf.setFont("courier", "bold");
  pdf.setFontSize(15);
  pdf.text(
    formatMoney(Number(invoice.total) - Number(invoice.amountPaid), currency),
    MARGIN + columnWidth * 2,
    y + 4,
  );

  // ---- line items -------------------------------------------------
  y = Math.max(cy, y + 30) + 26;

  const columns = [
    { label: "DESCRIPTION", x: MARGIN, align: "left" as const, width: CONTENT_WIDTH * 0.44 },
    { label: "QTY", x: MARGIN + CONTENT_WIDTH * 0.52, align: "right" as const },
    { label: "UNIT PRICE", x: MARGIN + CONTENT_WIDTH * 0.68, align: "right" as const },
    { label: "DISCOUNT", x: MARGIN + CONTENT_WIDTH * 0.84, align: "right" as const },
    { label: "AMOUNT", x: PAGE_WIDTH - MARGIN, align: "right" as const },
  ];

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.5);
  pdf.setTextColor(107, 116, 114);
  for (const column of columns) {
    pdf.text(column.label, column.x, y, { align: column.align });
  }
  y += 8;
  pdf.setDrawColor(226, 222, 212);
  pdf.line(MARGIN, y, PAGE_WIDTH - MARGIN, y);
  y += 16;

  for (const item of items) {
    if (y > PAGE_HEIGHT - 150) {
      pdf.addPage();
      y = MARGIN + 20;
    }
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9.5);
    pdf.setTextColor(20, 26, 25);
    const descriptionLines = pdf.splitTextToSize(
      String(item.description),
      CONTENT_WIDTH * 0.42,
    ) as string[];
    pdf.text(descriptionLines, MARGIN, y);

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(107, 116, 114);
    if (item.sku) pdf.text(`SKU ${item.sku}`, MARGIN, y + descriptionLines.length * 11 + 2);

    pdf.setFont("courier", "normal");
    pdf.setFontSize(9);
    pdf.setTextColor(20, 26, 25);
    pdf.text(String(Number(item.quantity)), columns[1].x, y, { align: "right" });
    pdf.text(formatMoney(Number(item.unitPrice), currency), columns[2].x, y, { align: "right" });
    pdf.text(
      Number(item.lineDiscount) > 0 ? `-${formatMoney(Number(item.lineDiscount), currency)}` : "—",
      columns[3].x,
      y,
      { align: "right" },
    );
    pdf.setFont("courier", "bold");
    pdf.text(formatMoney(Number(item.lineTotal), currency), columns[4].x, y, { align: "right" });

    y += descriptionLines.length * 11 + (item.sku ? 12 : 0) + 8;
    pdf.setDrawColor(236, 233, 226);
    pdf.line(MARGIN, y - 8, PAGE_WIDTH - MARGIN, y - 8);
  }

  // ---- totals -----------------------------------------------------
  if (y > PAGE_HEIGHT - 200) {
    pdf.addPage();
    y = MARGIN + 20;
  }
  y += 10;
  const totalX = PAGE_WIDTH - MARGIN;
  const labelX = totalX - 190;
  const totalRows: [string, string, boolean][] = [
    ["Subtotal", formatMoney(Number(invoice.subtotal), currency), false],
  ];
  if (Number(invoice.discountAmount) > 0) {
    totalRows.push([
      "Discount",
      `-${formatMoney(Number(invoice.discountAmount), currency)}`,
      false,
    ]);
  }
  totalRows.push([`Tax (${Number(invoice.taxRate)}%)`, formatMoney(Number(invoice.taxAmount), currency), false]);
  totalRows.push(["Total", formatMoney(Number(invoice.total), currency), true]);
  if (Number(invoice.amountPaid) > 0) {
    totalRows.push(["Paid", `-${formatMoney(Number(invoice.amountPaid), currency)}`, false]);
    totalRows.push([
      "Balance due",
      formatMoney(Number(invoice.total) - Number(invoice.amountPaid), currency),
      false,
    ]);
  }

  for (const [label, value, isGrand] of totalRows) {
    if (isGrand) {
      pdf.setDrawColor(20, 26, 25);
      pdf.setLineWidth(1.2);
      pdf.line(labelX, y - 9, totalX, y - 9);
      pdf.setLineWidth(0.6);
      y += 6;
    }
    pdf.setFont(isGrand ? "helvetica" : "helvetica", isGrand ? "bold" : "normal");
    pdf.setFontSize(isGrand ? 12 : 9);
    pdf.setTextColor(isGrand ? 20 : 90, isGrand ? 26 : 98, isGrand ? 25 : 96);
    pdf.text(label, labelX, y);
    pdf.setFont("courier", isGrand ? "bold" : "normal");
    pdf.setFontSize(isGrand ? 12 : 9);
    pdf.setTextColor(20, 26, 25);
    pdf.text(value, totalX, y, { align: "right" });
    y += isGrand ? 22 : 15;
  }

  // ---- notes / footer ---------------------------------------------
  const notes = [invoice.notes ? `Notes: ${invoice.notes}` : null, invoice.terms ? `Terms: ${invoice.terms}` : null]
    .filter(Boolean) as string[];
  if (notes.length) {
    y = Math.max(y + 12, PAGE_HEIGHT - 140);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.5);
    pdf.setTextColor(90, 98, 96);
    const wrapped = pdf.splitTextToSize(notes.join("\n"), CONTENT_WIDTH) as string[];
    pdf.text(wrapped, MARGIN, y);
    y += wrapped.length * 11;
  }

  if (workspace.invoiceFooter) {
    pdf.setFont("helvetica", "italic");
    pdf.setFontSize(8);
    pdf.setTextColor(140, 146, 144);
    const footerLines = pdf.splitTextToSize(workspace.invoiceFooter, CONTENT_WIDTH) as string[];
    const footerY = Math.min(Math.max(y + 16, PAGE_HEIGHT - 60), PAGE_HEIGHT - 30);
    pdf.text(footerLines, PAGE_WIDTH / 2, footerY, { align: "center" });
  }

  return new Uint8Array(pdf.output("arraybuffer"));
}
