-- =============================================================================
--  Stockyard — Inventory & Invoice Management
--  PostgreSQL schema (identical to src/db/schema.ts / Drizzle definitions)
--
--  Apply with:  psql "$DATABASE_URL" -f backend/database/schema.sql
--  Every statement is idempotent, so re-running is safe.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('owner', 'staff');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE invoice_status AS ENUM ('draft', 'sent', 'paid', 'overdue', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE stock_movement_type AS ENUM
    ('initial', 'restock', 'damage', 'correction', 'sale', 'sale_reversal');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------- workspaces
CREATE TABLE IF NOT EXISTS workspaces (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                varchar(160) NOT NULL,
  email               varchar(200),
  phone               varchar(60),
  address_line        varchar(240),
  city                varchar(120),
  country             varchar(120),
  tax_id              varchar(80),
  currency            varchar(8)   NOT NULL DEFAULT 'USD',
  default_tax_rate    numeric(6,3) NOT NULL DEFAULT 0,
  invoice_prefix      varchar(12)  NOT NULL DEFAULT 'INV',
  invoice_counter     integer      NOT NULL DEFAULT 0,
  low_stock_threshold integer      NOT NULL DEFAULT 5,
  invoice_footer      text,
  created_at          timestamptz  NOT NULL DEFAULT now(),
  updated_at          timestamptz  NOT NULL DEFAULT now()
);

-- --------------------------------------------------------------------- users
CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id  uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name          varchar(160) NOT NULL,
  email         varchar(200) NOT NULL,
  password_hash varchar(200) NOT NULL,
  role          user_role NOT NULL DEFAULT 'staff',
  is_active     boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (email);
CREATE INDEX IF NOT EXISTS users_workspace_idx ON users (workspace_id);

-- ------------------------------------------------------------------ products
CREATE TABLE IF NOT EXISTS products (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id      uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  sku               varchar(64) NOT NULL,
  name              varchar(200) NOT NULL,
  category          varchar(120) NOT NULL DEFAULT 'General',
  description       text,
  unit              varchar(24) NOT NULL DEFAULT 'pcs',
  unit_cost         numeric(14,2) NOT NULL DEFAULT 0,
  selling_price     numeric(14,2) NOT NULL DEFAULT 0,
  stock_qty         numeric(14,3) NOT NULL DEFAULT 0,
  reorder_threshold numeric(14,3) NOT NULL DEFAULT 5,
  supplier          varchar(160),
  barcode           varchar(64),
  is_active         boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
-- A SKU is unique per merchant workspace.
CREATE UNIQUE INDEX IF NOT EXISTS products_workspace_sku_key ON products (workspace_id, sku);
CREATE INDEX IF NOT EXISTS products_workspace_name_idx ON products (workspace_id, name);
CREATE INDEX IF NOT EXISTS products_category_idx ON products (workspace_id, category);

-- ----------------------------------------------------------- stock movements
CREATE TABLE IF NOT EXISTS stock_movements (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id       uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  product_id         uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  type               stock_movement_type NOT NULL,
  quantity_change    numeric(14,3) NOT NULL,
  quantity_after     numeric(14,3) NOT NULL,
  unit_cost_snapshot numeric(14,2),
  note               varchar(400),
  reference_type     varchar(40),
  reference_id       uuid,
  reference_label    varchar(60),
  created_by_id      uuid REFERENCES users(id) ON DELETE SET NULL,
  created_by_email   varchar(200),
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_movements_product_idx ON stock_movements (product_id, created_at);
CREATE INDEX IF NOT EXISTS stock_movements_workspace_idx ON stock_movements (workspace_id, created_at);

-- ------------------------------------------------------------------- invoices
CREATE TABLE IF NOT EXISTS invoices (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id     uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  number           varchar(40) NOT NULL,
  status           invoice_status NOT NULL DEFAULT 'draft',
  customer_name    varchar(200) NOT NULL,
  customer_email   varchar(200),
  customer_phone   varchar(60),
  customer_address text,
  issue_date       timestamptz NOT NULL DEFAULT now(),
  due_date         timestamptz NOT NULL DEFAULT now(),
  currency         varchar(8) NOT NULL DEFAULT 'USD',
  subtotal         numeric(14,2) NOT NULL DEFAULT 0,
  discount_amount  numeric(14,2) NOT NULL DEFAULT 0,
  tax_rate         numeric(6,3) NOT NULL DEFAULT 0,
  tax_amount       numeric(14,2) NOT NULL DEFAULT 0,
  total            numeric(14,2) NOT NULL DEFAULT 0,
  amount_paid      numeric(14,2) NOT NULL DEFAULT 0,
  notes            text,
  terms            text,
  stock_applied_at timestamptz,
  created_by_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  created_by_email varchar(200),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS invoices_workspace_number_key ON invoices (workspace_id, number);
CREATE INDEX IF NOT EXISTS invoices_workspace_status_idx ON invoices (workspace_id, status);
CREATE INDEX IF NOT EXISTS invoices_issue_date_idx ON invoices (workspace_id, issue_date);

-- -------------------------------------------------------------- invoice items
CREATE TABLE IF NOT EXISTS invoice_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id    uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  product_id    uuid REFERENCES products(id) ON DELETE SET NULL,
  sku           varchar(64),
  description   varchar(300) NOT NULL,
  quantity      numeric(12,2) NOT NULL DEFAULT 1,
  unit_price    numeric(14,2) NOT NULL DEFAULT 0,
  line_discount numeric(14,2) NOT NULL DEFAULT 0,
  line_total    numeric(14,2) NOT NULL DEFAULT 0,
  position      integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS invoice_items_invoice_idx ON invoice_items (invoice_id);

-- --------------------------------------------------------------- helper view
CREATE OR REPLACE VIEW inventory_summary AS
SELECT
  p.workspace_id,
  count(*)::int                                                        AS skus,
  coalesce(sum(p.stock_qty), 0)                                        AS units_on_hand,
  coalesce(sum(p.stock_qty * p.unit_cost), 0)                          AS stock_value_at_cost,
  coalesce(sum(p.stock_qty * p.selling_price), 0)                      AS retail_value,
  count(*) FILTER (WHERE p.stock_qty <= p.reorder_threshold
                     AND p.stock_qty > 0)::int                         AS low_stock,
  count(*) FILTER (WHERE p.stock_qty <= 0)::int                        AS out_of_stock
FROM products p
WHERE p.is_active
GROUP BY p.workspace_id;
