-- =============================================================================
--  Stockyard demo seed
--  Apply after schema.sql:  psql "$DATABASE_URL" -f backend/database/seed.sql
--
--  Owner account : demo@stockyard.io  / demo1234
--  Staff account : staff@stockyard.io / demo1234
--  The script is idempotent — re-running will not duplicate rows.
-- =============================================================================

\set ON_ERROR_STOP on

BEGIN;

INSERT INTO workspaces (
  id, name, email, phone, address_line, city, country, tax_id,
  currency, default_tax_rate, invoice_prefix, invoice_counter,
  low_stock_threshold, invoice_footer
) VALUES (
  'a0000000-0000-4000-8000-000000000001',
  'Stockyard Provisions',
  'hello@stockyard.io',
  '+1 415 555 0100',
  '218 Mission Rock Street',
  'San Francisco, CA 94158',
  'United States',
  'US-94-3312087',
  'USD', 8.5, 'INV', 0, 15,
  'Thank you for supporting an independent grocer. Payment due within 14 days.'
) ON CONFLICT (id) DO NOTHING;

-- bcrypt hash of "demo1234" (cost 10)
INSERT INTO users (id, workspace_id, name, email, password_hash, role) VALUES
  ('b0000000-0000-4000-8000-000000000001',
   'a0000000-0000-4000-8000-000000000001',
   'Mara Ellison', 'demo@stockyard.io',
   '$2b$10$bXj3U7/x8K/0B.PqAPf0juTUDTVzPwPcBO6uddd09g02dw4wqfsem', 'owner'),
  ('b0000000-0000-4000-8000-000000000002',
   'a0000000-0000-4000-8000-000000000001',
   'Theo Bright', 'staff@stockyard.io',
   '$2b$10$bXj3U7/x8K/0B.PqAPf0juTUDTVzPwPcBO6uddd09g02dw4wqfsem', 'staff')
ON CONFLICT (email) DO NOTHING;

INSERT INTO products (
  workspace_id, sku, name, category, unit, unit_cost, selling_price,
  stock_qty, reorder_threshold, supplier, description
) VALUES
  ('a0000000-0000-4000-8000-000000000001','GR-1001','Single-Origin Coffee Beans 1kg','Beverages','bag',12.40,21.50,180,20,'Andes Roasters','Medium roast, whole bean'),
  ('a0000000-0000-4000-8000-000000000001','GR-1002','Ceremonial Matcha 100g','Beverages','tin',14.10,26.00,54,15,'Uji Direct','Stone-ground, first harvest'),
  ('a0000000-0000-4000-8000-000000000001','GR-1003','Cold Brew Concentrate 1L','Beverages','btl',4.80,9.25,60,24,'Andes Roasters','Ready to dilute 1:1'),
  ('a0000000-0000-4000-8000-000000000001','BK-2001','Sourdough Country Loaf','Bakery','loaf',2.10,5.75,120,18,'Mill Street Bakehouse','24h ferment, 900g'),
  ('a0000000-0000-4000-8000-000000000001','BK-2002','Butter Croissant','Bakery','pcs',0.85,2.40,280,48,'Mill Street Bakehouse','Laminated, 80g'),
  ('a0000000-0000-4000-8000-000000000001','BK-2003','Sea Salt Caramel Tart','Bakery','pcs',2.35,6.50,36,12,'Mill Street Bakehouse','Blind-baked shell'),
  ('a0000000-0000-4000-8000-000000000001','PN-3001','Raw Wildflower Honey 500g','Pantry','jar',6.20,12.90,96,12,'North Field Apiary','Unfiltered, local'),
  ('a0000000-0000-4000-8000-000000000001','PN-3002','Cold-Pressed Olive Oil 750ml','Pantry','btl',8.90,17.40,72,10,'Sierra Grove','Picual, 0.2° acidity'),
  ('a0000000-0000-4000-8000-000000000001','PN-3003','Stone-Ground Pasta 500g','Pantry','pk',2.05,4.60,320,40,'Grano Antico','Bronze-cut rigatoni'),
  ('a0000000-0000-4000-8000-000000000001','PN-3004','Flaky Sea Salt 250g','Pantry','box',3.40,7.90,0,8,'Costa Brava Salt','Hand-harvested flakes'),
  ('a0000000-0000-4000-8000-000000000001','PR-4001','Heirloom Tomatoes','Produce','kg',3.10,6.80,150,25,'Valley Cooperative','Mixed varieties, seasonal'),
  ('a0000000-0000-4000-8000-000000000001','PR-4002','Organic Baby Spinach 200g','Produce','pk',1.45,3.50,27,20,'Valley Cooperative','Washed, ready to eat'),
  ('a0000000-0000-4000-8000-000000000001','PR-4003','Hass Avocado','Produce','pcs',0.95,2.10,600,80,'Michoacán Fresh','Grade A, 180-200g'),
  ('a0000000-0000-4000-8000-000000000001','HM-5001','Beeswax Pillar Candle','Home','pcs',5.60,14.00,60,10,'North Field Apiary','Hand-poured, 40h burn'),
  ('a0000000-0000-4000-8000-000000000001','HM-5002','Linen Tea Towel','Home','pcs',4.20,11.50,100,12,'Flax & Co','Stonewashed, 50x70cm')
ON CONFLICT (workspace_id, sku) DO NOTHING;

-- Opening balances for the stock ledger (only for products without movements).
INSERT INTO stock_movements (
  workspace_id, product_id, type, quantity_change, quantity_after,
  unit_cost_snapshot, note, reference_type, created_by_id, created_by_email
)
SELECT
  p.workspace_id, p.id, 'initial', p.stock_qty, p.stock_qty,
  p.unit_cost, 'Opening balance (seed.sql)', 'seed',
  'b0000000-0000-4000-8000-000000000001', 'demo@stockyard.io'
FROM products p
WHERE p.workspace_id = 'a0000000-0000-4000-8000-000000000001'
  AND NOT EXISTS (
    SELECT 1 FROM stock_movements m WHERE m.product_id = p.id
  );

-- ---------------------------------------------------------------------------
-- Eight invoices across the last ~100 days with real line items. Issued
-- invoices (sent/paid/overdue) decrement stock and write ledger entries.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  ws        uuid := 'a0000000-0000-4000-8000-000000000001';
  owner     uuid := 'b0000000-0000-4000-8000-000000000001';
  statuses  text[] := ARRAY['paid','sent','paid','overdue','draft','paid','sent','paid'];
  customers text[] := ARRAY[
    'Café Lumen|orders@cafelumen.co|+1 415 555 0132|488 Hayes Street, San Francisco, CA',
    'The Corner Bistro|buy@cornerbistro.com|+1 415 555 0177|1201 Valencia Street, San Francisco, CA',
    'Amara Osei|amara.osei@mail.com|+1 628 555 0110|55 Mint Plaza, San Francisco, CA',
    'Northline Hotels|procurement@northline.io|+1 415 555 0198|9 Embarcadero Center, San Francisco, CA'
  ];
  inv       uuid;
  cust      text[];
  prod      record;
  n         int;
  line_no   int;
  qty       numeric;
  v_subtotal  numeric;
  v_tax       numeric;
  v_total     numeric;
  committed boolean;
  issue_on  timestamptz;
BEGIN
  FOR n IN 1 .. 8 LOOP
    issue_on := now() - ((n * 12) || ' days')::interval;
    cust     := string_to_array(customers[((n - 1) % 4) + 1], '|');
    committed := statuses[n] IN ('sent', 'paid', 'overdue');
    v_subtotal := 0;
    line_no  := 0;

    INSERT INTO invoices (
      workspace_id, number, status, customer_name, customer_email, customer_phone,
      customer_address, issue_date, due_date, currency, tax_rate, notes, terms,
      stock_applied_at, created_by_id, created_by_email, created_at, updated_at
    ) VALUES (
      ws, 'INV-' || to_char(issue_on, 'YYYY') || '-' || lpad(n::text, 4, '0'),
      statuses[n]::invoice_status, cust[1], cust[2], cust[3], cust[4],
      issue_on, issue_on + interval '14 days', 'USD', 8.5,
      'Delivered to the loading bay between 07:00 and 09:00.',
      'Net 14 days. Late payments accrue 1.5% monthly.',
      CASE WHEN committed THEN issue_on ELSE NULL END,
      owner, 'demo@stockyard.io', issue_on, issue_on
    ) ON CONFLICT (workspace_id, number) DO NOTHING
    RETURNING id INTO inv;

    IF inv IS NULL THEN
      CONTINUE;
    END IF;

    FOR prod IN
      SELECT * FROM products
      WHERE workspace_id = ws AND is_active
      ORDER BY (sku || n) -- deterministic pseudo-shuffle
      LIMIT 3
    LOOP
      line_no := line_no + 1;
      qty     := 2 + ((n * line_no) % 9);
      INSERT INTO invoice_items (
        invoice_id, product_id, sku, description, quantity, unit_price,
        line_discount, line_total, position
      ) VALUES (
        inv, prod.id, prod.sku, prod.name, qty, prod.selling_price,
        0, round(qty * prod.selling_price, 2), line_no - 1
      );
      v_subtotal := v_subtotal + round(qty * prod.selling_price, 2);

      IF committed THEN
        UPDATE products
           SET stock_qty = stock_qty - qty, updated_at = issue_on
         WHERE id = prod.id;

        INSERT INTO stock_movements (
          workspace_id, product_id, type, quantity_change, quantity_after,
          unit_cost_snapshot, note, reference_type, reference_id, reference_label,
          created_by_id, created_by_email, created_at
        )
        SELECT ws, prod.id, 'sale', -qty, p.stock_qty, prod.unit_cost,
               'Invoice issued (seed.sql)', 'invoice', inv,
               'INV-' || to_char(issue_on, 'YYYY') || '-' || lpad(n::text, 4, '0'),
               owner, 'demo@stockyard.io', issue_on
        FROM products p WHERE p.id = prod.id;
      END IF;
    END LOOP;

    v_tax   := round(v_subtotal * 0.085, 2);
    v_total := round(v_subtotal + v_tax, 2);

    UPDATE invoices
       SET subtotal = v_subtotal, tax_amount = v_tax, total = v_total,
           amount_paid = CASE WHEN statuses[n] = 'paid' THEN v_total ELSE 0 END
     WHERE id = inv;

    inv := NULL;
  END LOOP;

  UPDATE workspaces
     SET invoice_counter = (SELECT count(*) FROM invoices WHERE workspace_id = ws)
   WHERE id = ws;
END $$;

COMMIT;

SELECT
  (SELECT count(*) FROM products  WHERE workspace_id = 'a0000000-0000-4000-8000-000000000001') AS products,
  (SELECT count(*) FROM invoices  WHERE workspace_id = 'a0000000-0000-4000-8000-000000000001') AS invoices,
  (SELECT count(*) FROM stock_movements WHERE workspace_id = 'a0000000-0000-4000-8000-000000000001') AS ledger_entries;
