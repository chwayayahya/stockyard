import type { Invoice, InvoiceItem, Workspace } from "@/db/schema";
import { formatDate, formatMoney } from "./format";

export type InvoiceDocument = {
  workspace: Pick<
    Workspace,
    | "name"
    | "email"
    | "phone"
    | "addressLine"
    | "city"
    | "country"
    | "taxId"
    | "currency"
    | "invoiceFooter"
  >;
  invoice: Invoice;
  items: InvoiceItem[];
};

const escapeHtml = (value: unknown) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** Standalone, print-ready HTML invoice (also the source for "Save as PDF"). */
export function renderInvoiceHtml(document: InvoiceDocument, options?: { autoPrint?: boolean }) {
  const { workspace, invoice, items } = document;
  const currency = invoice.currency || workspace.currency;
  const shipping = 0;

  const rows = items
    .map(
      (item) => `
      <tr>
        <td class="desc">
          <strong>${escapeHtml(item.description)}</strong>
          ${item.sku ? `<span class="muted">SKU ${escapeHtml(item.sku)}</span>` : ""}
        </td>
        <td class="num">${Number(item.quantity)}</td>
        <td class="num">${formatMoney(Number(item.unitPrice), currency)}</td>
        <td class="num">${
          Number(item.lineDiscount) > 0
            ? `−${formatMoney(Number(item.lineDiscount), currency)}`
            : "—"
        }</td>
        <td class="num strong">${formatMoney(Number(item.lineTotal), currency)}</td>
      </tr>`,
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Invoice ${escapeHtml(invoice.number)} · ${escapeHtml(workspace.name)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet" />
<style>
  :root { --ink:#141a19; --muted:#6b7472; --line:#e2ded4; --accent:#0f6f5c; --paper:#ffffff; }
  * { box-sizing: border-box; }
  body { margin:0; background:#eceae3; color:var(--ink);
    font-family:"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif; font-size:12px; }
  .sheet { width:210mm; min-height:297mm; margin:24px auto; background:var(--paper);
    padding:18mm 16mm; box-shadow:0 24px 60px rgba(20,26,25,.18); }
  .toolbar { width:210mm; margin:24px auto -8px; display:flex; gap:8px; justify-content:flex-end; }
  .toolbar button { font:600 12px "Plus Jakarta Sans", sans-serif; padding:9px 14px; border-radius:999px;
    border:1px solid var(--line); background:#fff; color:var(--ink); cursor:pointer; }
  .toolbar button.primary { background:var(--accent); border-color:var(--accent); color:#fff; }
  header { display:flex; justify-content:space-between; gap:24px; align-items:flex-start;
    border-bottom:2px solid var(--ink); padding-bottom:16px; }
  .brand { font-family:"Fraunces", Georgia, serif; font-size:26px; font-weight:700; letter-spacing:-.02em; }
  .bizline { color:var(--muted); margin-top:6px; line-height:1.6; max-width:280px; }
  .doc-title { text-align:right; }
  .doc-title h1 { font-family:"Fraunces", Georgia, serif; font-size:34px; margin:0; letter-spacing:.08em; }
  .meta { margin-top:8px; color:var(--muted); font-family:"JetBrains Mono", monospace; font-size:11px; }
  .stamp { display:inline-block; margin-top:10px; padding:4px 10px; border-radius:999px;
    text-transform:uppercase; letter-spacing:.12em; font-size:10px; font-weight:700;
    border:1px solid currentColor; }
  .stamp.paid { color:#0f7a4d; } .stamp.overdue { color:#a33a30; }
  .stamp.sent { color:#2f6f9f; } .stamp.draft { color:#7a746a; } .stamp.cancelled { color:#8a8a8a; }
  .parties { display:flex; gap:32px; margin:26px 0 22px; }
  .party { flex:1; }
  .party h3 { font-size:10px; text-transform:uppercase; letter-spacing:.14em; color:var(--muted); margin:0 0 8px; }
  .party p { margin:0; line-height:1.65; }
  table { width:100%; border-collapse:collapse; margin-top:6px; }
  thead th { font-size:10px; text-transform:uppercase; letter-spacing:.1em; color:var(--muted);
    text-align:left; padding:8px 6px; border-bottom:1px solid var(--line); }
  tbody td { padding:11px 6px; border-bottom:1px solid var(--line); vertical-align:top; }
  td.num, th.num { text-align:right; font-family:"JetBrains Mono", monospace; }
  td.strong { font-weight:700; }
  td.desc strong { display:block; font-size:12.5px; }
  .muted { color:var(--muted); font-size:10.5px; display:block; margin-top:2px; }
  .totals { margin-top:18px; display:flex; justify-content:flex-end; }
  .totals table { width:300px; }
  .totals td { border:0; padding:6px; }
  .totals tr.grand td { border-top:2px solid var(--ink); font-size:15px; font-weight:700; padding-top:10px; }
  footer { margin-top:34px; border-top:1px solid var(--line); padding-top:14px; color:var(--muted); line-height:1.7; }
  .sign { display:flex; justify-content:space-between; margin-top:26px; gap:24px; }
  .sign div { flex:1; border-top:1px solid var(--ink); padding-top:6px; font-size:10px;
    text-transform:uppercase; letter-spacing:.12em; color:var(--muted); }
  @media print {
    body { background:#fff; }
    .sheet { margin:0; box-shadow:none; width:auto; min-height:auto; padding:12mm; }
    .toolbar { display:none; }
    @page { size:A4; margin:10mm; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <button onclick="window.history.length > 1 ? window.history.back() : window.close()">Close</button>
    <button class="primary" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="sheet">
    <header>
      <div>
        <div class="brand">${escapeHtml(workspace.name)}</div>
        <div class="bizline">
          ${escapeHtml(workspace.addressLine ?? "")}${workspace.addressLine ? "<br/>" : ""}
          ${escapeHtml(workspace.city ?? "")} ${escapeHtml(workspace.country ?? "")}
          ${workspace.phone ? `<br/>${escapeHtml(workspace.phone)}` : ""}
          ${workspace.email ? `<br/>${escapeHtml(workspace.email)}` : ""}
          ${workspace.taxId ? `<br/>Tax ID ${escapeHtml(workspace.taxId)}` : ""}
        </div>
      </div>
      <div class="doc-title">
        <h1>INVOICE</h1>
        <div class="meta">${escapeHtml(invoice.number)}</div>
        <span class="stamp ${escapeHtml(invoice.status)}">${escapeHtml(invoice.status)}</span>
      </div>
    </header>

    <section class="parties">
      <div class="party">
        <h3>Billed to</h3>
        <p>
          <strong>${escapeHtml(invoice.customerName)}</strong><br/>
          ${invoice.customerAddress ? `${escapeHtml(invoice.customerAddress).replaceAll("\n", "<br/>")}<br/>` : ""}
          ${invoice.customerEmail ? `${escapeHtml(invoice.customerEmail)}<br/>` : ""}
          ${invoice.customerPhone ? escapeHtml(invoice.customerPhone) : ""}
        </p>
      </div>
      <div class="party">
        <h3>Issued</h3><p>${formatDate(invoice.issueDate)}</p>
        <h3 style="margin-top:14px">Due</h3><p>${formatDate(invoice.dueDate)}</p>
      </div>
      <div class="party">
        <h3>Amount due</h3>
        <p style="font-family:'JetBrains Mono',monospace;font-size:20px;font-weight:600">
          ${formatMoney(Number(invoice.total) - Number(invoice.amountPaid), currency)}
        </p>
        <h3 style="margin-top:14px">Currency</h3><p>${escapeHtml(currency)}</p>
      </div>
    </section>

    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th class="num">Qty</th>
          <th class="num">Unit price</th>
          <th class="num">Discount</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <section class="totals">
      <table>
        <tr><td>Subtotal</td><td class="num">${formatMoney(Number(invoice.subtotal), currency)}</td></tr>
        ${
          Number(invoice.discountAmount) > 0
            ? `<tr><td>Discount</td><td class="num">−${formatMoney(
                Number(invoice.discountAmount),
                currency,
              )}</td></tr>`
            : ""
        }
        <tr><td>Tax (${Number(invoice.taxRate)}%)</td><td class="num">${formatMoney(
          Number(invoice.taxAmount),
          currency,
        )}</td></tr>
        ${
          shipping > 0
            ? `<tr><td>Shipping</td><td class="num">${formatMoney(shipping, currency)}</td></tr>`
            : ""
        }
        <tr class="grand"><td>Total</td><td class="num">${formatMoney(
          Number(invoice.total),
          currency,
        )}</td></tr>
        ${
          Number(invoice.amountPaid) > 0
            ? `<tr><td>Paid</td><td class="num">−${formatMoney(
                Number(invoice.amountPaid),
                currency,
              )}</td></tr>
              <tr><td>Balance</td><td class="num">${formatMoney(
                Number(invoice.total) - Number(invoice.amountPaid),
                currency,
              )}</td></tr>`
            : ""
        }
      </table>
    </section>

    ${
      invoice.notes || invoice.terms
        ? `<footer>
      ${invoice.notes ? `<strong style="color:var(--ink)">Notes</strong><br/>${escapeHtml(
        invoice.notes,
      ).replaceAll("\n", "<br/>")}<br/>` : ""}
      ${invoice.terms ? `<strong style="color:var(--ink)">Terms</strong><br/>${escapeHtml(
        invoice.terms,
      ).replaceAll("\n", "<br/>")}` : ""}
    </footer>`
        : ""
    }

    <div class="sign">
      <div>Authorised signature</div>
      <div>Received in good order</div>
    </div>

    ${
      workspace.invoiceFooter
        ? `<footer style="text-align:center;margin-top:28px">${escapeHtml(
            workspace.invoiceFooter,
          ).replaceAll("\n", "<br/>")}</footer>`
        : ""
    }
  </div>
  ${options?.autoPrint ? "<script>window.addEventListener('load',()=>setTimeout(()=>window.print(),400));</script>" : ""}
</body>
</html>`;
}
