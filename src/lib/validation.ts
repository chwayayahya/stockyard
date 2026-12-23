import { z } from "zod";

/* ----------------------------- auth ----------------------------- */

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Tell us your name").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z
    .string()
    .min(8, "Use at least 8 characters")
    .max(72, "Password is too long"),
  businessName: z.string().trim().min(2, "Business name is required").max(140),
  currency: z.string().trim().length(3).toUpperCase().optional(),
  role: z.enum(["owner", "staff"]).optional(),
});

/* --------------------------- workspace --------------------------- */

export const workspaceUpdateSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  email: z.string().trim().email().max(200).optional().or(z.literal("")),
  phone: z.string().trim().max(60).optional().or(z.literal("")),
  addressLine: z.string().trim().max(240).optional().or(z.literal("")),
  city: z.string().trim().max(120).optional().or(z.literal("")),
  country: z.string().trim().max(120).optional().or(z.literal("")),
  taxId: z.string().trim().max(80).optional().or(z.literal("")),
  currency: z.string().trim().length(3).toUpperCase().optional(),
  defaultTaxRate: z.coerce.number().min(0).max(100).optional(),
  invoicePrefix: z
    .string()
    .trim()
    .min(1)
    .max(10)
    .regex(/^[A-Za-z0-9-]+$/, "Letters, numbers and dashes only")
    .optional(),
  lowStockThreshold: z.coerce.number().int().min(0).max(100000).optional(),
  invoiceFooter: z.string().trim().max(500).optional().or(z.literal("")),
});

/* ---------------------------- products ---------------------------- */

const money = z.coerce.number().min(0, "Must be zero or more").max(99_999_999);
const qty = z.coerce
  .number()
  .min(0, "Cannot be negative")
  .max(9_999_999)
  .refine((value) => Math.round(value * 1000) === value * 1000, "Max 3 decimals");

export const productSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2, "SKU needs at least 2 characters")
    .max(48)
    .regex(/^[A-Za-z0-9._-]+$/, "Use letters, numbers, dot, dash or underscore"),
  name: z.string().trim().min(2, "Product name is required").max(180),
  category: z.string().trim().min(1).max(80).default("General"),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
  unit: z.string().trim().min(1).max(16).default("pcs"),
  unitCost: money.default(0),
  sellingPrice: money.default(0),
  stockQty: qty.default(0),
  reorderThreshold: qty.default(5),
  supplier: z.string().trim().max(140).optional().or(z.literal("")),
  barcode: z.string().trim().max(48).optional().or(z.literal("")),
  isActive: z.coerce.boolean().default(true),
});

export const productUpdateSchema = productSchema.partial();

export const stockAdjustSchema = z
  .object({
    type: z.enum(["restock", "damage", "correction"]),
    quantity: z.coerce.number().min(0).max(9_999_999),
    note: z.string().trim().max(300).optional().or(z.literal("")),
    unitCost: money.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.type !== "correction" && value.quantity <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quantity"],
        message: "Enter a quantity greater than zero",
      });
    }
  });

/* ---------------------------- invoices ---------------------------- */

export const invoiceItemSchema = z.object({
  productId: z.string().uuid().optional().nullable(),
  sku: z.string().trim().max(48).optional().or(z.literal("")),
  description: z.string().trim().min(1, "Description is required").max(240),
  quantity: z.coerce.number().positive("Quantity must be positive").max(999_999),
  unitPrice: z.coerce.number().min(0).max(9_999_999),
  lineDiscount: z.coerce.number().min(0).max(9_999_999).optional(),
});

export const invoiceCreateSchema = z.object({
  customerName: z.string().trim().min(2, "Customer name is required").max(160),
  customerEmail: z.string().trim().email().max(180).optional().or(z.literal("")),
  customerPhone: z.string().trim().max(48).optional().or(z.literal("")),
  customerAddress: z.string().trim().max(500).optional().or(z.literal("")),
  issueDate: z.string().min(1).optional(),
  dueDate: z.string().min(1).optional(),
  taxRate: z.coerce.number().min(0).max(100).optional(),
  discountAmount: z.coerce.number().min(0).max(9_999_999).optional(),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  terms: z.string().trim().max(1000).optional().or(z.literal("")),
  status: z.enum(["draft", "sent", "paid"]).optional(),
  items: z.array(invoiceItemSchema).min(1, "Add at least one line item"),
});

export const invoiceUpdateSchema = invoiceCreateSchema
  .omit({ status: true })
  .partial()
  .extend({ items: z.array(invoiceItemSchema).min(1).optional() });

export const invoiceStatusSchema = z.object({
  status: z.enum(["draft", "sent", "paid", "overdue", "cancelled"]),
  amountPaid: z.coerce.number().min(0).max(9_999_999).optional(),
});

export const invoiceListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z
    .enum(["draft", "sent", "paid", "overdue", "cancelled", "all"])
    .optional()
    .default("all"),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(60),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

export const productListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  stock: z.enum(["all", "low", "out", "healthy"]).optional().default("all"),
  sort: z
    .enum(["name", "stock", "value", "updated", "sku"])
    .optional()
    .default("updated"),
  dir: z.enum(["asc", "desc"]).optional().default("desc"),
  limit: z.coerce.number().int().min(1).max(500).optional().default(200),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

export type ProductInput = z.infer<typeof productSchema>;
export type InvoiceInput = z.infer<typeof invoiceCreateSchema>;
export type InvoiceItemInput = z.infer<typeof invoiceItemSchema>;
export type StockAdjustInput = z.infer<typeof stockAdjustSchema>;

export function flattenZodError(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return fieldErrors;
}
