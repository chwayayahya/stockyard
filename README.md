# Stockyard — Inventory & Invoice Management

A production-ready, full-stack **inventory and invoicing console** for retail merchants and small
businesses. Track SKUs and stock levels, issue invoices that reserve stock **atomically inside a
database transaction**, keep an immutable stock audit ledger, and print or download typographic
A4 invoices.

Built with **Next.js (App Router) + TypeScript (strict) + Tailwind CSS v4** on the front end and
**Node.js + PostgreSQL + Drizzle ORM + Zod + JWT** on the back end — with an optional standalone
**Express API** in [`backend/`](backend) that speaks to the exact same schema.

---

## Table of contents

1. [Features](#features)
2. [Tech stack](#tech-stack)
3. [Repository layout](#repository-layout)
4. [Quick start](#quick-start)
5. [Environment variables](#environment-variables)
6. [Demo accounts](#demo-accounts)
7. [API reference](#api-reference)
8. [Data model](#data-model)
9. [How stock stays correct](#how-stock-stays-correct)
10. [Standalone Express API](#standalone-express-api)
11. [Scripts](#scripts)
12. [Troubleshooting](#troubleshooting)

---

## Features

### Authentication & demo access
- JWT sign-up / sign-in (`owner` and `staff` roles), bcrypt-hashed passwords (cost 10).
- Token accepted through **four** channels so sessions survive proxies and embeds:
  `Authorization: Bearer <token>`, `X-Auth-Token: <token>`, the `iim_token` cookie, and
  `?token=<token>` for links opened in a new tab (PDF/CSV/print).
- **One-click demo merchant** (`POST /api/auth/demo`) that seeds a full trading history on demand.

### Dashboard (`/dashboard`)
- KPI cards: **Total SKUs**, **Low-stock alerts**, **Monthly revenue** (with month-over-month
  growth), **Unpaid invoices** (count + amount).
- Hand-rolled SVG revenue chart (six-month series, hover tooltip, no chart dependency).
- Reorder watchlist, best sellers (last 90 days), recent invoices and inventory valuation.

### Inventory (`/products`)
- SKU, name, category, unit, unit cost, selling price, stock on hand, reorder threshold, supplier,
  barcode, margin %, stock value and retail value.
- Debounced search, category filter, stock filters (all / low / out / healthy), sorting.
- **Stock adjustment modal** — restock, damage/write-off, or absolute count correction — every
  change writes a ledger row with the acting user, timestamp, delta and resulting balance.
- Per-product ledger drawer plus a workspace-wide **Stock ledger** page (`/activity`) with CSV export.
- SKU uniqueness enforced by a database index on `(workspace_id, sku)`; deleting a product that is
  referenced by invoices **archives** it instead, so billing history is never rewritten.

### Invoices (`/invoices`)
- Multi-line invoices linked to catalog products (or free-form custom lines), automatic
  subtotal → discount → tax → total maths computed identically on client and server.
- Statuses: **Draft · Sent · Paid · Overdue · Cancelled** with a validated transition map.
- Issuing an invoice (`Sent` / `Paid` / `Overdue`) **decrements stock atomically**; cancelling,
  reopening as a draft or deleting **restores every unit**. Editing an issued invoice releases the
  old lines and reserves the new ones in the same transaction.
- Sequential, race-safe invoice numbers per workspace (`INV-2026-0001`) using `SELECT … FOR UPDATE`.
- Invoice detail page with an on-screen document replica, print view (`/api/invoices/:id/print`),
  server-generated **PDF** (`/api/invoices/:id/pdf`, jsPDF) and per-invoice ledger entries.
- **CSV exports** for the invoice register and the full inventory valuation.

### Business settings (`/settings`)
- Legal identity printed on invoices (address, tax ID, contact details), currency, default tax rate,
  invoice prefix/series, low-stock threshold, invoice footer.
- Team roster, an in-app REST API reference, and an owner-only workspace reset.

---

## Tech stack

| Layer       | Choice                                                                     |
| ----------- | -------------------------------------------------------------------------- |
| Frontend    | Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS v4      |
| Icons/UI    | lucide-react, hand-built primitives (no component library)                   |
| Charts      | Custom SVG (zero dependencies)                                               |
| API         | Next.js Route Handlers (REST) + optional Express 4 service                   |
| Validation  | Zod                                                                          |
| Database    | PostgreSQL 15+, `pg`, Drizzle ORM (`drizzle-kit push`)                       |
| Auth        | `jsonwebtoken` (HS256, 7-day TTL) + `bcryptjs`                               |
| Documents   | jsPDF (server-side A4 PDF) + print-ready HTML endpoint                       |

---

## Repository layout

```
.
├── src/
│   ├── app/
│   │   ├── api/                     # REST API (Route Handlers)
│   │   │   ├── auth/                # register · login · demo · me · logout
│   │   │   ├── dashboard/stats/     # KPIs, six-month series, watchlists
│   │   │   ├── products/            # CRUD + /:id/adjust
│   │   │   ├── stock-movements/     # audit ledger
│   │   │   ├── invoices/            # CRUD + /:id/status · /print · /pdf
│   │   │   ├── export/              # products.csv · invoices.csv
│   │   │   └── workspace/           # settings, team, reset
│   │   ├── dashboard/  products/  invoices/  activity/  settings/
│   │   ├── login/  register/        # auth screens
│   │   ├── layout.tsx  page.tsx  globals.css
│   ├── components/                  # AppShell, ui primitives, feature panels
│   ├── db/
│   │   ├── schema.ts                # Drizzle schema (source of truth)
│   │   ├── bootstrap.ts             # idempotent DDL self-heal on first request
│   │   └── index.ts                 # pool + db + dbReady()
│   └── lib/                         # auth, invoicing domain, money, csv, seed, documents
├── backend/                         # optional standalone Express API
│   ├── database/schema.sql          # raw DDL (matches src/db/schema.ts)
│   ├── database/seed.sql            # idempotent demo seed (SQL only)
│   ├── src/{server,db}.js  routes/  middleware/  lib/
│   └── package.json                 # own dependency tree
├── scripts/smoke.sh                 # end-to-end API smoke test
├── .env.example
└── README.md
```

---

## Screenshots

Screenshots live in [`docs/screenshots/`](docs/screenshots/README.md). Capture them from a running
demo (`npm run build && npm start`, then sign in with the demo account) and commit the PNGs there
so the repository page shows the product. Until they are added, that folder holds the capture list.

## Quick start

Requires **Node.js 20+** and a reachable **PostgreSQL 14+** instance.

```bash
# 1. Install
npm install

# 2. Configure
cp .env.example .env          # then edit DATABASE_URL and JWT_SECRET

# 3. Create the schema (idempotent; the API also self-heals on first request)
npx drizzle-kit push          # reads drizzle.config.json → src/db/schema.ts
#   or, pure SQL:  psql "$DATABASE_URL" -f backend/database/schema.sql

# 4. Run
npm run dev                   # http://localhost:3000
```

Open the app and press **“Enter the demo merchant”** (or sign in with the demo credentials below).
The first demo sign-in seeds 15 SKUs, six months of invoices and the matching stock ledger.

> **No `drizzle-kit`?** The API also self-heals: every request awaits `dbReady()`, which applies
> the idempotent DDL in [`src/db/bootstrap.ts`](src/db/bootstrap.ts) once per process. For a purely
> SQL workflow use `psql "$DATABASE_URL" -f backend/database/schema.sql` followed by
> `psql "$DATABASE_URL" -f backend/database/seed.sql`.

Production:

```bash
npm run build
npm start                     # serves the app + API on PORT (default 3000)
```

---

## Environment variables

| Variable              | Required | Default                                              | Purpose                                        |
| --------------------- | -------- | ---------------------------------------------------- | ---------------------------------------------- |
| `DATABASE_URL`        | yes      | `postgresql://postgres:postgres@127.0.0.1:5432/app_db` | PostgreSQL connection string                   |
| `JWT_SECRET`          | yes\*    | dev fallback (warns in production)                    | HS256 signing secret — use 32+ random chars     |
| `JWT_EXPIRES_IN`      | no       | `7d`                                                  | Token lifetime: seconds or `7d` / `12h` / `30m` |
| `PORT`                | no       | `3000`                                                | HTTP port for `next start` / Express API        |
| `AUTH_COOKIE_SECURE`  | no       | `false`                                               | Set `true` when serving over HTTPS only         |
| `CORS_ORIGIN`         | no       | reflect origin                                        | Comma-separated allow-list for the Express API  |

\* The app boots without `JWT_SECRET` for local development but logs a warning — **always set it
before deploying publicly**, otherwise tokens signed elsewhere are accepted.

---

## Session & auth error contract

Tokens are read in this order on every request: `Authorization: Bearer <token>`,
`X-Auth-Token`, the `iim_token` httpOnly cookie, then `?token=` (only for new-tab downloads and
print views). The browser client sends the token in all three places it can, and keeps it in
memory plus `localStorage`, so a blocked storage or stripped cookie does not sign you out.

Every error uses one envelope, identical in the Next.js routes and the `backend/` service:

```json
{ "ok": false, "error": "Human message", "code": "AUTH_EXPIRED", "details": null }
```

| `code`                       | HTTP | Meaning                                     | Client behaviour              |
| ---------------------------- | ---- | ------------------------------------------- | ----------------------------- |
| `AUTH_REQUIRED`              | 401  | No token supplied                           | Sign out, go to `/login`      |
| `AUTH_EXPIRED`               | 401  | Token past `JWT_EXPIRES_IN`                 | Sign out, go to `/login`      |
| `AUTH_INVALID_TOKEN`         | 401  | Bad signature or unknown user               | Sign out, go to `/login`      |
| `AUTH_ACCOUNT_DISABLED`      | 401  | Account deactivated                         | Sign out, go to `/login`      |
| `AUTH_INVALID_CREDENTIALS`   | 401  | Wrong email/password (login only)           | Show the form error           |
| `AUTH_FORBIDDEN`             | 403  | Staff calling an owner-only route           | Show a message, stay signed in |
| `VALIDATION_FAILED`          | 422  | Zod field errors in `details`               | Highlight fields              |
| `CONFLICT`                   | 409  | Duplicate SKU/number/email, illegal status  | Show message                  |
| `NOT_FOUND`                  | 404  | Record missing in this workspace            | Show message                  |
| `INTERNAL`                   | 500  | Unexpected failure (logged server-side)     | Show retry                    |

The UI only ends a session for an explicit `AUTH_*` 401. Network errors, 5xx responses and
validation errors never clear the token, and a successful sign-in (demo or password) lands
directly on `/dashboard`.

## Demo accounts

| Role  | Email                 | Password   | Notes                                            |
| ----- | --------------------- | ---------- | ------------------------------------------------ |
| Owner | `demo@stockyard.io`   | `demo1234` | Full access, seeded trading history               |
| Staff | `staff@stockyard.io`  | `demo1234` | Inventory + invoicing, cannot change settings     |

`POST /api/auth/demo` provisions and signs in the demo merchant in one call.
`POST /api/workspace` (owner) resets all invoices/ledger rows and restores the demo catalog.

---

## API reference

All endpoints return `{ "ok": true, "data": … }` on success and
`{ "ok": false, "error": "message", "details": … }` on failure. Zod field errors arrive as
`details: { "customerName": "Customer name is required" }` with HTTP 422.

### Auth

| Method | Path                 | Auth | Description                                             |
| ------ | -------------------- | ---- | ------------------------------------------------------- |
| POST   | `/api/auth/register` | –    | Create a workspace + owner account, returns a JWT        |
| POST   | `/api/auth/login`    | –    | Exchange email/password for a JWT (sets `iim_token`)     |
| POST   | `/api/auth/demo`     | –    | Seed (if needed) and sign in as the demo merchant        |
| GET    | `/api/auth/me`       | ✔    | Current user + workspace                                 |
| POST   | `/api/auth/logout`   | –    | Clears the session cookie                                |

### Dashboard & settings

| Method | Path                    | Auth  | Description                                          |
| ------ | ----------------------- | ----- | ---------------------------------------------------- |
| GET    | `/api/dashboard/stats`  | ✔     | KPIs, six-month revenue series, watchlists, top sellers |
| GET    | `/api/workspace`        | ✔     | Business profile + team roster                        |
| PATCH  | `/api/workspace`        | owner | Update identity, currency, tax rate, prefix, footer    |
| POST   | `/api/workspace`        | owner | Reset invoices/ledger and restore the demo catalog     |
| GET    | `/api/health`           | –     | Database connectivity probe                           |

### Products & stock

| Method            | Path                        | Auth | Description                                            |
| ----------------- | --------------------------- | ---- | ------------------------------------------------------ |
| GET               | `/api/products`             | ✔    | List. Query: `q`, `category`, `stock=all|low|out|healthy`, `sort`, `dir`, `limit`, `offset` |
| POST              | `/api/products`             | ✔    | Create a SKU (409 on duplicate SKU in the workspace)    |
| GET               | `/api/products/:id`         | ✔    | Product + 25 most recent ledger entries + invoice usage |
| PATCH             | `/api/products/:id`         | ✔    | Update fields; a direct stock edit logs a `correction`  |
| DELETE            | `/api/products/:id`         | ✔    | Delete, or archive when referenced by invoices          |
| POST              | `/api/products/:id/adjust`  | ✔    | `{ type: restock|damage|correction, quantity, note?, unitCost? }` |
| GET               | `/api/stock-movements`      | ✔    | Ledger. Query: `productId`, `type`, `limit`             |
| GET               | `/api/export/products`      | ✔    | Inventory valuation CSV                                 |

### Invoices

| Method              | Path                          | Auth | Description                                              |
| ------------------- | ----------------------------- | ---- | -------------------------------------------------------- |
| GET                 | `/api/invoices`               | ✔    | List + status counts + summary + known customers. Query: `q`, `status`, `from`, `to`, `limit`, `offset` |
| POST                | `/api/invoices`               | ✔    | Create; `status: "sent" | "paid"` reserves stock immediately |
| GET                 | `/api/invoices/:id`           | ✔    | Document, line items, workspace branding, ledger entries  |
| PATCH               | `/api/invoices/:id`           | ✔    | Edit (blocked for `paid`/`cancelled`); re-reserves stock   |
| DELETE              | `/api/invoices/:id`           | ✔    | Delete and restore any reserved stock                     |
| POST                | `/api/invoices/:id/status`    | ✔    | `{ status, amountPaid? }` — validated transition + stock effect |
| GET                 | `/api/invoices/:id/print`     | ✔    | Print-ready standalone HTML (`?autoprint=1`)              |
| GET                 | `/api/invoices/:id/pdf`       | ✔    | Generated A4 PDF (`?download=1` for attachment)           |
| GET                 | `/api/export/invoices`        | ✔    | Invoice register CSV (`?status=` filter)                  |

**Status transition map**

```
draft     → sent | paid | cancelled
sent      → paid | overdue | draft | cancelled
overdue   → paid | sent | draft | cancelled
paid      → sent | cancelled
cancelled → draft | sent
```

Example:

```bash
TOKEN=$(curl -s -X POST localhost:3000/api/auth/demo | jq -r .data.token)

curl -s localhost:3000/api/products -H "Authorization: Bearer $TOKEN" | jq '.data.summary'

curl -s -X POST localhost:3000/api/invoices \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"customerName":"Café Lumen","status":"sent","taxRate":8.5,
       "items":[{"productId":"<uuid>","description":"Cold Brew 1L","quantity":6,"unitPrice":9.25}]}'

curl -s -X POST localhost:3000/api/invoices/<id>/status \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"status":"paid"}'
```

---

## Data model

```
workspaces 1─┬─N users            (role: owner | staff)
             ├─N products          UNIQUE (workspace_id, sku)
             ├─N stock_movements   (initial|restock|damage|correction|sale|sale_reversal)
             └─N invoices 1─N invoice_items ──> products (ON DELETE SET NULL)
```

| Table             | Purpose                                                                     |
| ----------------- | --------------------------------------------------------------------------- |
| `workspaces`      | Merchant/business: identity, currency, tax default, invoice series + counter |
| `users`           | Accounts with bcrypt hashes and `owner`/`staff` roles                        |
| `products`        | Catalog: cost, price, stock (`numeric(14,3)`), reorder threshold, supplier   |
| `stock_movements` | Append-only audit ledger — delta, resulting balance, actor, reference        |
| `invoices`        | Header: customer, dates, totals, status, `stock_applied_at` marker           |
| `invoice_items`   | Lines: product link, qty, unit price, discount, line total, position         |

Money is `numeric(14,2)`; quantities are `numeric(14,3)` so weighed goods work too.
`numeric` columns are read as JavaScript numbers via Drizzle's `mode: "number"`.

---

## How stock stays correct

Every stock change happens **inside a single transaction**, and product rows are locked with
`SELECT … FOR UPDATE` before being written:

1. **Issue** (`draft → sent | paid`): each catalog line decrements `stock_qty` and writes a `sale`
   movement; the invoice gets `stock_applied_at = now()` so the effect can never be applied twice.
2. **Cancel / reopen / delete**: if `stock_applied_at` is set, every line is added back with a
   `sale_reversal` movement and the marker is cleared.
3. **Edit an issued invoice**: old lines are released, new lines reserved — in the same transaction,
   so a crash can never leave stock half-applied.
4. **Manual adjustments**: restock (+), damage (−), correction (sets an absolute counted value and
   logs the delta). Damage larger than the on-hand quantity is rejected.
5. **Overselling** is allowed (retail reality) but reported: the composer highlights the lines and
   the API returns `warnings[]`, while stock simply goes negative and shows as *Out of stock*.
6. **Overdue** is derived: before listing, `sent` invoices past `due_date` are flipped to `overdue`.

Verified end-to-end by [`scripts/smoke.sh`](scripts/smoke.sh) (create → issue → paid → cancel →
assert stock restored, plus print/PDF/CSV/auth checks).

---

## Standalone Express API

The Next.js app already serves the REST API. If you prefer a separate service (for a mobile client,
a kiosk, or deploying the UI to a static host):

```bash
cd backend
npm install
cp ../.env.example .env       # or export DATABASE_URL / JWT_SECRET
npm run db:push               # psql -f database/schema.sql
npm run db:seed               # psql -f database/seed.sql  (demo merchant)
npm run dev                   # http://localhost:4000
```

Endpoints mirror the Next.js API (`/health`, `/api/auth/*`, `/api/products/*`,
`/api/invoices/*`, `/api/stock-movements`) with the same JSON envelope, the same token extraction
rules and the same transactional stock semantics. Because both services share `JWT_SECRET`, a token
issued by one is valid on the other.

---

## Scripts

| Command                       | Description                                        |
| ----------------------------- | -------------------------------------------------- |
| `npm run dev`                 | Next.js dev server (app + API)                      |
| `npm run build` / `npm start` | Production build / server                           |
| `npm run lint`                | ESLint (flat config)                                |
| `npm run typecheck`           | `tsc --noEmit`                                      |
| `npx drizzle-kit push`        | Apply `src/db/schema.ts` to the database            |
| `npx drizzle-kit generate`    | Emit SQL migration files                            |
| `bash scripts/smoke.sh`       | End-to-end API smoke test against `:3111`           |

---

## Troubleshooting

**`DATABASE_URL is required`** — `.env` is missing or not read. Copy `.env.example`, and make sure
the file sits in the project root next to `package.json`.

**`relation "products" does not exist`** — the schema was never applied. Run `npx drizzle-kit push`
(or `psql "$DATABASE_URL" -f backend/database/schema.sql`). The API also applies the DDL lazily on
the first request; a 500 here usually means the database user lacks DDL rights.

**`ECONNREFUSED 127.0.0.1:5432`** — PostgreSQL is not running or the host/port in `DATABASE_URL`
is wrong. Test with `psql "$DATABASE_URL" -c 'select 1'`.

**401 right after signing in** — the token could not be read back. The client stores it in
`localStorage` **and** relies on the `iim_token` cookie; if a proxy strips cookies, the
`Authorization`/`X-Auth-Token` headers still work. For links opened in a new tab (print, PDF, CSV)
the token is appended as `?token=`. Also confirm `JWT_SECRET` did not change between requests —
restarting with a different secret invalidates every issued token.

**`409 SKU "X" is already used…`** — SKUs are unique per workspace by database index. Edit the
existing product or choose another SKU.

**PDF button returns 501** — jsPDF could not run in that environment. Use **Print** and choose
*Save as PDF* in the browser dialog; the HTML endpoint is dependency-free.

**Dashboard shows zeros** — invoices only count towards revenue when they are `sent`, `paid` or
`overdue`. Drafts never move stock and never count as revenue.

**Preview environment lost its data** — sign in with the one-click demo button again; the demo
workspace is re-seeded automatically when it is missing.

---

## License

MIT — use it, fork it, ship it.
