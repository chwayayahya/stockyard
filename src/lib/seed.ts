import { hash } from "bcryptjs";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  invoiceItems,
  invoices,
  products,
  stockMovements,
  users,
  workspaces,
} from "@/db/schema";
import { addDays } from "./format";
import {
  computeInvoiceTotals,
  moveInvoiceStock,
  recordMovement,
  round3,
} from "./invoicing";

export const DEMO_EMAIL = "demo@stockyard.io";
export const DEMO_PASSWORD = "demo1234";
export const STAFF_EMAIL = "staff@stockyard.io";

/** Staggered timestamps so top-ups read like real deliveries. */
function issueDateOf(index: number) {
  return new Date(Date.now() - (index + 1) * 36 * 3_600_000);
}

/** Deterministic PRNG so every seeded demo workspace looks identical. */
function makeRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

type CatalogItem = {
  sku: string;
  name: string;
  category: string;
  unit: string;
  unitCost: number;
  sellingPrice: number;
  stock: number;
  reorder: number;
  supplier: string;
  description: string;
};

const DEMO_CATALOG: CatalogItem[] = [
  { sku: "GR-1001", name: "Single-Origin Coffee Beans 1kg", category: "Beverages", unit: "bag", unitCost: 12.4, sellingPrice: 21.5, stock: 64, reorder: 20, supplier: "Andes Roasters", description: "Medium roast, whole bean" },
  { sku: "GR-1002", name: "Ceremonial Matcha 100g", category: "Beverages", unit: "tin", unitCost: 14.1, sellingPrice: 26.0, stock: 18, reorder: 15, supplier: "Uji Direct", description: "Stone-ground, first harvest" },
  { sku: "GR-1003", name: "Cold Brew Concentrate 1L", category: "Beverages", unit: "btl", unitCost: 4.8, sellingPrice: 9.25, stock: 7, reorder: 24, supplier: "Andes Roasters", description: "Ready to dilute 1:1" },
  { sku: "BK-2001", name: "Sourdough Country Loaf", category: "Bakery", unit: "loaf", unitCost: 2.1, sellingPrice: 5.75, stock: 42, reorder: 18, supplier: "Mill Street Bakehouse", description: "24h ferment, 900g" },
  { sku: "BK-2002", name: "Butter Croissant", category: "Bakery", unit: "pcs", unitCost: 0.85, sellingPrice: 2.4, stock: 96, reorder: 48, supplier: "Mill Street Bakehouse", description: "Laminated, 80g" },
  { sku: "BK-2003", name: "Sea Salt Caramel Tart", category: "Bakery", unit: "pcs", unitCost: 2.35, sellingPrice: 6.5, stock: 4, reorder: 12, supplier: "Mill Street Bakehouse", description: "Blind-baked shell" },
  { sku: "PN-3001", name: "Raw Wildflower Honey 500g", category: "Pantry", unit: "jar", unitCost: 6.2, sellingPrice: 12.9, stock: 33, reorder: 12, supplier: "North Field Apiary", description: "Unfiltered, local" },
  { sku: "PN-3002", name: "Cold-Pressed Olive Oil 750ml", category: "Pantry", unit: "btl", unitCost: 8.9, sellingPrice: 17.4, stock: 25, reorder: 10, supplier: "Sierra Grove", description: "Picual, 0.2° acidity" },
  { sku: "PN-3003", name: "Stone-Ground Pasta 500g", category: "Pantry", unit: "pk", unitCost: 2.05, sellingPrice: 4.6, stock: 120, reorder: 40, supplier: "Grano Antico", description: "Bronze-cut rigatoni" },
  { sku: "PN-3004", name: "Flaky Sea Salt 250g", category: "Pantry", unit: "box", unitCost: 3.4, sellingPrice: 7.9, stock: 0, reorder: 8, supplier: "Costa Brava Salt", description: "Hand-harvested flakes" },
  { sku: "PR-4001", name: "Heirloom Tomatoes", category: "Produce", unit: "kg", unitCost: 3.1, sellingPrice: 6.8, stock: 58, reorder: 25, supplier: "Valley Cooperative", description: "Mixed varieties, seasonal" },
  { sku: "PR-4002", name: "Organic Baby Spinach 200g", category: "Produce", unit: "pk", unitCost: 1.45, sellingPrice: 3.5, stock: 9, reorder: 20, supplier: "Valley Cooperative", description: "Washed, ready to eat" },
  { sku: "PR-4003", name: "Hass Avocado", category: "Produce", unit: "pcs", unitCost: 0.95, sellingPrice: 2.1, stock: 210, reorder: 80, supplier: "Michoacán Fresh", description: "Grade A, 180-200g" },
  { sku: "HM-5001", name: "Beeswax Pillar Candle", category: "Home", unit: "pcs", unitCost: 5.6, sellingPrice: 14.0, stock: 22, reorder: 10, supplier: "North Field Apiary", description: "Hand-poured, 40h burn" },
  { sku: "HM-5002", name: "Linen Tea Towel", category: "Home", unit: "pcs", unitCost: 4.2, sellingPrice: 11.5, stock: 37, reorder: 12, supplier: "Flax & Co", description: "Stonewashed, 50x70cm" },
];

const STARTER_CATALOG: CatalogItem[] = [
  { sku: "SAMPLE-001", name: "Signature Blend Coffee 500g", category: "Beverages", unit: "bag", unitCost: 6.5, sellingPrice: 13.0, stock: 40, reorder: 12, supplier: "Local Roaster", description: "House blend" },
  { sku: "SAMPLE-002", name: "Fresh Croissant", category: "Bakery", unit: "pcs", unitCost: 0.8, sellingPrice: 2.2, stock: 60, reorder: 24, supplier: "In-house", description: "Butter, 80g" },
  { sku: "SAMPLE-003", name: "Organic Honey Jar", category: "Pantry", unit: "jar", unitCost: 5.0, sellingPrice: 11.0, stock: 18, reorder: 8, supplier: "Apiary Co.", description: "500g raw" },
  { sku: "SAMPLE-004", name: "Seasonal Fruit Box", category: "Produce", unit: "box", unitCost: 9.0, sellingPrice: 19.5, stock: 6, reorder: 10, supplier: "Valley Farm", description: "Mixed, 4kg" },
];

const DEMO_CUSTOMERS = [
  { name: "Café Lumen", email: "orders@cafelumen.co", phone: "+1 415 555 0132", address: "488 Hayes Street, San Francisco, CA" },
  { name: "The Corner Bistro", email: "buy@cornerbistro.com", phone: "+1 415 555 0177", address: "1201 Valencia Street, San Francisco, CA" },
  { name: "Amara Osei", email: "amara.osei@mail.com", phone: "+1 628 555 0110", address: "55 Mint Plaza, San Francisco, CA" },
  { name: "Northline Hotels", email: "procurement@northline.io", phone: "+1 415 555 0198", address: "9 Embarcadero Center, San Francisco, CA" },
  { name: "Jonah Reyes", email: "jonah.reyes@mail.com", phone: "+1 510 555 0143", address: "32 Grand Avenue, Oakland, CA" },
  { name: "Beacon & Bloom Florists", email: "hello@beaconbloom.co", phone: "+1 415 555 0164", address: "744 Irving Street, San Francisco, CA" },
];

async function insertCatalog(
  workspaceId: string,
  catalog: CatalogItem[],
  actor: { id: string; email: string },
  scale = 1,
) {
  const created: (typeof products.$inferSelect)[] = [];
  for (const item of catalog) {
    const [row] = await db
      .insert(products)
      .values({
        workspaceId,
        sku: item.sku,
        name: item.name,
        category: item.category,
        unit: item.unit,
        unitCost: item.unitCost,
        sellingPrice: item.sellingPrice,
        stockQty: round3(item.stock * scale),
        reorderThreshold: item.reorder,
        supplier: item.supplier,
        description: item.description,
        barcode: `${item.sku.replace(/[^0-9]/g, "").padStart(8, "0")}`,
      })
      .returning();
    created.push(row);
    await recordMovement(db, {
      workspaceId,
      productId: row.id,
      type: "initial",
      quantityChange: row.stockQty,
      quantityAfter: row.stockQty,
      note: "Opening balance",
      unitCostSnapshot: row.unitCost,
      actor,
    });
  }
  return created;
}

/** Adds a small starter catalog to a brand-new merchant workspace. */
export async function seedStarterCatalog(workspaceId: string, actor: { id: string; email: string }) {
  const existing = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.workspaceId, workspaceId))
    .limit(1);
  if (existing.length > 0) return [];
  return insertCatalog(workspaceId, STARTER_CATALOG, actor);
}

/**
 * Creates (once) the demo merchant: workspace, owner + staff users, catalog,
 * six months of invoices and the matching stock ledger.
 */
export async function ensureDemoWorkspace() {
  const existing = await db
    .select({ id: users.id, workspaceId: users.workspaceId })
    .from(users)
    .where(eq(users.email, DEMO_EMAIL))
    .limit(1);

  if (existing[0]) {
    return { created: false as const, workspaceId: existing[0].workspaceId };
  }

  const random = makeRandom(20260214);
  const passwordHash = await hash(DEMO_PASSWORD, 10);

  const [workspace] = await db
    .insert(workspaces)
    .values({
      name: "Stockyard Provisions",
      email: "hello@stockyard.io",
      phone: "+1 415 555 0100",
      addressLine: "218 Mission Rock Street",
      city: "San Francisco, CA 94158",
      country: "United States",
      taxId: "US-94-3312087",
      currency: "USD",
      defaultTaxRate: 8.5,
      invoicePrefix: "INV",
      lowStockThreshold: 15,
      invoiceFooter:
        "Thank you for supporting an independent grocer. Payment due within 14 days — bank transfer or card at the counter.",
    })
    .returning();

  const [owner] = await db
    .insert(users)
    .values({
      workspaceId: workspace.id,
      name: "Mara Ellison",
      email: DEMO_EMAIL,
      passwordHash,
      role: "owner",
    })
    .returning();

  await db.insert(users).values({
    workspaceId: workspace.id,
    name: "Theo Bright",
    email: STAFF_EMAIL,
    passwordHash,
    role: "staff",
  });

  const actor = { id: owner.id, email: owner.email };
  const catalog = await insertCatalog(workspace.id, DEMO_CATALOG, actor, 3);

  // Six months of trading history.
  const today = new Date();
  let counter = 0;
  const plan: { status: "paid" | "sent" | "draft" | "overdue" | "cancelled"; daysAgo: number }[] = [];
  for (let month = 5; month >= 0; month -= 1) {
    const volume = 4;
    for (let i = 0; i < volume; i += 1) {
      const daysAgo = month * 30 + Math.floor(random() * 26) + 1;
      const roll = random();
      let status: (typeof plan)[number]["status"] = "paid";
      if (daysAgo < 20) status = roll > 0.78 ? "draft" : roll > 0.34 ? "sent" : "paid";
      else if (roll > 0.92) status = "cancelled";
      else if (roll > 0.82) status = "overdue";
      plan.push({ status, daysAgo });
    }
  }
  plan.sort((a, b) => b.daysAgo - a.daysAgo);

  for (const entry of plan) {
    counter += 1;
    const issueDate = addDays(today, -entry.daysAgo);
    const dueDate = addDays(issueDate, 14);
    const customer = DEMO_CUSTOMERS[Math.floor(random() * DEMO_CUSTOMERS.length)];
    const lineCount = 2 + Math.floor(random() * 3);

    // Recent months trade heavier so the six-month chart shows a real trend.
    const monthsBack = Math.min(5, Math.floor(entry.daysAgo / 30));
    const boost = 1 + (5 - monthsBack) * 0.22;
    const lines = Array.from({ length: lineCount }, () => {
      const product = catalog[Math.floor(random() * catalog.length)];
      const quantity = Math.max(1, Math.round((1 + random() * 12) * boost));
      return {
        productId: product.id,
        sku: product.sku,
        description: product.name,
        quantity,
        unitPrice: product.sellingPrice,
        lineDiscount: random() > 0.85 ? round3(product.sellingPrice * 0.1) : 0,
      };
    });

    const totals = computeInvoiceTotals(lines, workspace.defaultTaxRate, random() > 0.8 ? 5 : 0);
    const number = `${workspace.invoicePrefix}-${issueDate.getFullYear()}-${String(counter).padStart(4, "0")}`;

    const committed = ["sent", "paid", "overdue"].includes(entry.status);

    const [invoice] = await db
      .insert(invoices)
      .values({
        workspaceId: workspace.id,
        number,
        status: entry.status,
        customerName: customer.name,
        customerEmail: customer.email,
        customerPhone: customer.phone,
        customerAddress: customer.address,
        issueDate,
        dueDate,
        currency: workspace.currency,
        subtotal: totals.subtotal,
        discountAmount: totals.discountAmount,
        taxRate: totals.taxRate,
        taxAmount: totals.taxAmount,
        total: totals.total,
        amountPaid: entry.status === "paid" ? totals.total : 0,
        notes:
          entry.status === "draft"
            ? "Awaiting customer confirmation on quantities."
            : "Delivered to the loading bay between 07:00 and 09:00.",
        terms: "Net 14 days. Late payments accrue 1.5% monthly.",
        stockAppliedAt: committed ? issueDate : null,
        createdById: owner.id,
        createdByEmail: owner.email,
        createdAt: issueDate,
        updatedAt: issueDate,
      })
      .returning();

    await db.insert(invoiceItems).values(
      totals.items.map((item) => ({
        invoiceId: invoice.id,
        productId: item.productId,
        sku: item.sku,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        lineDiscount: item.lineDiscount,
        lineTotal: item.lineTotal,
        position: item.position,
      })),
    );

    if (committed) {
      await moveInvoiceStock(db, {
        workspaceId: workspace.id,
        invoiceId: invoice.id,
        invoiceNumber: number,
        lines: totals.items,
        direction: -1,
        actor,
        note: "Invoice issued (seeded history)",
      });
    }
  }

  await db.update(workspaces).set({ invoiceCounter: counter }).where(eq(workspaces.id, workspace.id));

  // Rebalance after six months of trading so the demo shows a realistic mix of
  // healthy, low and out-of-stock lines — and a lived-in audit ledger.
  const current = await db
    .select()
    .from(products)
    .where(eq(products.workspaceId, workspace.id));

  for (let index = 0; index < current.length; index += 1) {
    const product = current[index];
    const onHand = Number(product.stockQty);
    const threshold = Number(product.reorderThreshold);
    const target =
      index === 5
        ? 0
        : index % 5 === 0
          ? Math.max(1, Math.round(threshold * 0.6))
          : Math.round(threshold * (2.2 + random() * 2.6));

    if (onHand >= target) continue;

    const delta = round3(target - onHand);
    await db
      .update(products)
      .set({ stockQty: target, updatedAt: issueDateOf(index) })
      .where(eq(products.id, product.id));
    await recordMovement(db, {
      workspaceId: workspace.id,
      productId: product.id,
      type: "restock",
      quantityChange: delta,
      quantityAfter: target,
      note:
        index === 0
          ? `Delivery note #DR-${4400 + index} from ${product.supplier ?? "supplier"}`
          : `Purchase order top-up · ${product.supplier ?? "supplier"}`,
      unitCostSnapshot: Number(product.unitCost),
      actor,
    });
  }

  // One write-off keeps the damage path visible in the ledger.
  const written = current[8];
  if (written && Number(written.stockQty) > 3) {
    const after = round3(Number(written.stockQty) - 3);
    await db
      .update(products)
      .set({ stockQty: after })
      .where(eq(products.id, written.id));
    await recordMovement(db, {
      workspaceId: workspace.id,
      productId: written.id,
      type: "damage",
      quantityChange: -3,
      quantityAfter: after,
      note: "Three units damaged in the back-of-house chiller",
      unitCostSnapshot: Number(written.unitCost),
      actor,
    });
  }

  return { created: true as const, workspaceId: workspace.id };
}

/** Removes every trading row for a workspace — used by "reset demo data". */
export async function resetDemoData(workspaceId: string) {
  const invoiceRows = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(eq(invoices.workspaceId, workspaceId));
  const invoiceIds = invoiceRows.map((row) => row.id);

  if (invoiceIds.length > 0) {
    await db.delete(invoiceItems).where(inArray(invoiceItems.invoiceId, invoiceIds));
  }
  await db.delete(invoices).where(eq(invoices.workspaceId, workspaceId));
  await db.delete(stockMovements).where(eq(stockMovements.workspaceId, workspaceId));
  await db.delete(products).where(eq(products.workspaceId, workspaceId));
  await db
    .update(workspaces)
    .set({ invoiceCounter: 0, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
}

/** Restores the demo product catalog after a reset. */
export async function restoreDemoCatalog(workspaceId: string, actor: { id: string; email: string }) {
  await resetDemoData(workspaceId);
  const catalog = await insertCatalog(workspaceId, DEMO_CATALOG, actor);
  return { products: catalog.length };
}
