import {
  boolean,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ *
 * Enums
 * ------------------------------------------------------------------ */

export const userRoleEnum = pgEnum("user_role", ["owner", "staff"]);

export const invoiceStatusEnum = pgEnum("invoice_status", [
  "draft",
  "sent",
  "paid",
  "overdue",
  "cancelled",
]);

export const stockMovementTypeEnum = pgEnum("stock_movement_type", [
  "initial",
  "restock",
  "damage",
  "correction",
  "sale",
  "sale_reversal",
]);

/* ------------------------------------------------------------------ *
 * Workspaces (one per merchant / retail business)
 * ------------------------------------------------------------------ */

export const workspaces = pgTable("workspaces", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 160 }).notNull(),
  email: varchar("email", { length: 200 }),
  phone: varchar("phone", { length: 60 }),
  addressLine: varchar("address_line", { length: 240 }),
  city: varchar("city", { length: 120 }),
  country: varchar("country", { length: 120 }),
  taxId: varchar("tax_id", { length: 80 }),
  currency: varchar("currency", { length: 8 }).notNull().default("USD"),
  defaultTaxRate: numeric("default_tax_rate", {
    precision: 6,
    scale: 3,
    mode: "number",
  })
    .notNull()
    .default(0),
  invoicePrefix: varchar("invoice_prefix", { length: 12 }).notNull().default("INV"),
  invoiceCounter: integer("invoice_counter").notNull().default(0),
  lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
  invoiceFooter: text("invoice_footer"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ------------------------------------------------------------------ *
 * Users
 * ------------------------------------------------------------------ */

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 160 }).notNull(),
    email: varchar("email", { length: 200 }).notNull(),
    passwordHash: varchar("password_hash", { length: 200 }).notNull(),
    role: userRoleEnum("role").notNull().default("staff"),
    isActive: boolean("is_active").notNull().default(true),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("users_email_key").on(table.email),
    index("users_workspace_idx").on(table.workspaceId),
  ],
);

/* ------------------------------------------------------------------ *
 * Products / inventory
 * ------------------------------------------------------------------ */

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    sku: varchar("sku", { length: 64 }).notNull(),
    name: varchar("name", { length: 200 }).notNull(),
    category: varchar("category", { length: 120 }).notNull().default("General"),
    description: text("description"),
    unit: varchar("unit", { length: 24 }).notNull().default("pcs"),
    unitCost: numeric("unit_cost", { precision: 14, scale: 2, mode: "number" })
      .notNull()
      .default(0),
    sellingPrice: numeric("selling_price", { precision: 14, scale: 2, mode: "number" })
      .notNull()
      .default(0),
    stockQty: numeric("stock_qty", { precision: 14, scale: 3, mode: "number" })
      .notNull()
      .default(0),
    reorderThreshold: numeric("reorder_threshold", {
      precision: 14,
      scale: 3,
      mode: "number",
    })
      .notNull()
      .default(5),
    supplier: varchar("supplier", { length: 160 }),
    barcode: varchar("barcode", { length: 64 }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // A SKU may only be used once inside a merchant workspace.
    uniqueIndex("products_workspace_sku_key").on(table.workspaceId, table.sku),
    index("products_workspace_name_idx").on(table.workspaceId, table.name),
    index("products_category_idx").on(table.workspaceId, table.category),
  ],
);

/* ------------------------------------------------------------------ *
 * Stock movements (audit log)
 * ------------------------------------------------------------------ */

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    type: stockMovementTypeEnum("type").notNull(),
    quantityChange: numeric("quantity_change", {
      precision: 14,
      scale: 3,
      mode: "number",
    }).notNull(),
    quantityAfter: numeric("quantity_after", {
      precision: 14,
      scale: 3,
      mode: "number",
    }).notNull(),
    unitCostSnapshot: numeric("unit_cost_snapshot", {
      precision: 14,
      scale: 2,
      mode: "number",
    }),
    note: varchar("note", { length: 400 }),
    referenceType: varchar("reference_type", { length: 40 }),
    referenceId: uuid("reference_id"),
    referenceLabel: varchar("reference_label", { length: 60 }),
    createdById: uuid("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdByEmail: varchar("created_by_email", { length: 200 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("stock_movements_product_idx").on(table.productId, table.createdAt),
    index("stock_movements_workspace_idx").on(table.workspaceId, table.createdAt),
  ],
);

/* ------------------------------------------------------------------ *
 * Invoices + line items
 * ------------------------------------------------------------------ */

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    number: varchar("number", { length: 40 }).notNull(),
    status: invoiceStatusEnum("status").notNull().default("draft"),
    customerName: varchar("customer_name", { length: 200 }).notNull(),
    customerEmail: varchar("customer_email", { length: 200 }),
    customerPhone: varchar("customer_phone", { length: 60 }),
    customerAddress: text("customer_address"),
    issueDate: timestamp("issue_date", { withTimezone: true }).notNull().defaultNow(),
    dueDate: timestamp("due_date", { withTimezone: true }).notNull().defaultNow(),
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    subtotal: numeric("subtotal", { precision: 14, scale: 2, mode: "number" })
      .notNull()
      .default(0),
    discountAmount: numeric("discount_amount", {
      precision: 14,
      scale: 2,
      mode: "number",
    })
      .notNull()
      .default(0),
    taxRate: numeric("tax_rate", { precision: 6, scale: 3, mode: "number" })
      .notNull()
      .default(0),
    taxAmount: numeric("tax_amount", { precision: 14, scale: 2, mode: "number" })
      .notNull()
      .default(0),
    total: numeric("total", { precision: 14, scale: 2, mode: "number" })
      .notNull()
      .default(0),
    amountPaid: numeric("amount_paid", { precision: 14, scale: 2, mode: "number" })
      .notNull()
      .default(0),
    notes: text("notes"),
    terms: text("terms"),
    stockAppliedAt: timestamp("stock_applied_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdByEmail: varchar("created_by_email", { length: 200 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("invoices_workspace_number_key").on(table.workspaceId, table.number),
    index("invoices_workspace_status_idx").on(table.workspaceId, table.status),
    index("invoices_issue_date_idx").on(table.workspaceId, table.issueDate),
  ],
);

export const invoiceItems = pgTable(
  "invoice_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    sku: varchar("sku", { length: 64 }),
    description: varchar("description", { length: 300 }).notNull(),
    quantity: numeric("quantity", { precision: 12, scale: 2, mode: "number" })
      .notNull()
      .default(1),
    unitPrice: numeric("unit_price", { precision: 14, scale: 2, mode: "number" })
      .notNull()
      .default(0),
    lineDiscount: numeric("line_discount", { precision: 14, scale: 2, mode: "number" })
      .notNull()
      .default(0),
    lineTotal: numeric("line_total", { precision: 14, scale: 2, mode: "number" })
      .notNull()
      .default(0),
    position: integer("position").notNull().default(0),
  },
  (table) => [index("invoice_items_invoice_idx").on(table.invoiceId)],
);

/* ------------------------------------------------------------------ *
 * Types
 * ------------------------------------------------------------------ */

export type Workspace = typeof workspaces.$inferSelect;
export type User = typeof users.$inferSelect;
export type Product = typeof products.$inferSelect;
export type StockMovement = typeof stockMovements.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type InvoiceItem = typeof invoiceItems.$inferSelect;
export type UserRole = "owner" | "staff";
export type InvoiceStatus = "draft" | "sent" | "paid" | "overdue" | "cancelled";
export type StockMovementType =
  | "initial"
  | "restock"
  | "damage"
  | "correction"
  | "sale"
  | "sale_reversal";
