export type Role = "owner" | "staff";
export type InvoiceStatus = "draft" | "sent" | "paid" | "overdue" | "cancelled";
export type StockMovementType =
  | "initial"
  | "restock"
  | "damage"
  | "correction"
  | "sale"
  | "sale_reversal";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  workspaceId: string;
  createdAt: string;
};

export type WorkspaceInfo = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  addressLine: string | null;
  city: string | null;
  country: string | null;
  taxId: string | null;
  currency: string;
  defaultTaxRate: number;
  invoicePrefix: string;
  lowStockThreshold: number;
  invoiceFooter: string | null;
};

export type SessionPayload = {
  token: string;
  expiresIn: number;
  user: SessionUser;
  workspace: WorkspaceInfo;
  demoPassword?: string;
};

export type Product = {
  id: string;
  sku: string;
  name: string;
  category: string;
  description: string | null;
  unit: string;
  unitCost: number;
  sellingPrice: number;
  stockQty: number;
  reorderThreshold: number;
  supplier: string | null;
  barcode: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  marginPct?: number;
  stockValue?: number;
  isLow?: boolean;
  isOut?: boolean;
};

export type ProductListResponse = {
  items: Product[];
  total: number;
  categories: { category: string; count: number }[];
  summary: {
    skus: number;
    stockValue: number;
    retailValue: number;
    lowStock: number;
    outOfStock: number;
    units: number;
  };
};

export type StockMovement = {
  id: string;
  productId: string;
  type: StockMovementType;
  quantityChange: number;
  quantityAfter: number;
  unitCostSnapshot: number | null;
  note: string | null;
  referenceType: string | null;
  referenceId: string | null;
  referenceLabel: string | null;
  createdByEmail: string | null;
  createdAt: string;
  product?: {
    id: string;
    sku: string;
    name: string;
    unit: string;
    stockQty: number;
    reorderThreshold: number;
  };
};

export type InvoiceRow = {
  id: string;
  number: string;
  status: InvoiceStatus;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  customerAddress: string | null;
  issueDate: string;
  dueDate: string;
  currency: string;
  subtotal: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  amountPaid: number;
  notes: string | null;
  terms: string | null;
  stockAppliedAt: string | null;
  createdByEmail: string | null;
  createdAt: string;
  updatedAt: string;
  itemCount?: number;
  units?: number;
  balanceDue?: number;
};

export type InvoiceLine = {
  id?: string;
  productId: string | null;
  sku: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  lineDiscount: number;
  lineTotal: number;
  position?: number;
};

export type InvoiceListResponse = {
  items: InvoiceRow[];
  total: number;
  statusCounts: Record<string, number>;
  summary: { outstanding: number; collected: number; drafts: number };
  customers: { name: string; email: string | null }[];
  currency: string;
};

export type InvoiceDetail = {
  invoice: InvoiceRow;
  items: InvoiceLine[];
  workspace: Pick<
    WorkspaceInfo,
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
  activity: StockMovement[];
};

export type DashboardStats = {
  currency: string;
  workspaceName: string;
  kpis: {
    totalSkus: number;
    unitsOnHand: number;
    lowStock: number;
    outOfStock: number;
    stockValue: number;
    retailValue: number;
    monthlyRevenue: number;
    previousMonthRevenue: number;
    growth: number;
    unpaidCount: number;
    unpaidAmount: number;
    overdueCount: number;
    draftCount: number;
    paidCount: number;
    invoiceCount: number;
  };
  monthlySeries: { key: string; label: string; revenue: number; orders: number }[];
  recentInvoices: {
    id: string;
    number: string;
    status: InvoiceStatus;
    customerName: string;
    issueDate: string;
    dueDate: string;
    total: number;
    amountPaid: number;
    itemCount: number;
  }[];
  lowStockProducts: {
    id: string;
    sku: string;
    name: string;
    unit: string;
    stockQty: number;
    reorderThreshold: number;
    supplier: string | null;
  }[];
  topProducts: { name: string; sku: string | null; units: number; revenue: number }[];
};

export type TeamMember = {
  id: string;
  name: string;
  email: string;
  role: Role;
  lastLoginAt: string | null;
  createdAt: string;
};
