import Link from "next/link";
import { sql } from "drizzle-orm";
import {
  ArrowRight,
  Boxes,
  CircleCheck,
  FileSpreadsheet,
  History,
  Printer,
  ReceiptText,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { db } from "@/db";
import { DEMO_EMAIL, DEMO_PASSWORD } from "@/lib/seed";

export const dynamic = "force-dynamic";

const FEATURES = [
  {
    icon: Boxes,
    title: "Inventory that tells the truth",
    body: "SKU, unit cost, selling price, stock on hand and reorder points — with margin and stock value computed per line.",
  },
  {
    icon: ReceiptText,
    title: "Invoices that move stock",
    body: "Issuing an invoice reserves stock inside a database transaction. Cancel it and every unit is returned to the shelf.",
  },
  {
    icon: History,
    title: "A ledger for every unit",
    body: "Restocks, damage write-offs, count corrections and sales all land in an immutable stock audit trail.",
  },
  {
    icon: Printer,
    title: "Print-ready documents",
    body: "A typographic A4 invoice served as HTML or generated as PDF server-side — no watermarks, no third party.",
  },
  {
    icon: FileSpreadsheet,
    title: "CSV in, CSV out",
    body: "Export the full inventory valuation or every invoice with balances for your accountant in one click.",
  },
  {
    icon: ShieldCheck,
    title: "Owner and staff roles",
    body: "JWT sessions with bearer, header and cookie fallbacks. Staff sell; owners change the business settings.",
  },
];

const STACK = [
  "Next.js App Router + TypeScript (strict)",
  "Drizzle ORM on PostgreSQL 15",
  "Zod request validation",
  "JWT auth · bcryptjs password hashing",
  "jsPDF server-side invoice PDFs",
  "Tailwind CSS v4 + lucide-react icons",
  "Optional standalone Express API in /backend",
];

async function databaseStatus() {
  try {
    await db.execute(sql`select 1`);
    return { ok: true, label: "PostgreSQL connected" };
  } catch {
    return { ok: false, label: "Database offline" };
  }
}

export default async function LandingPage() {
  const status = await databaseStatus();

  return (
    <div className="min-h-screen bg-ink text-paper">
      {/* ---------------------------------------------------------- nav */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-ink/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1180px] items-center gap-4 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-brand text-paper">
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden>
                <path
                  d="M4 8.4 12 4l8 4.4v7.2L12 20l-8-4.4V8.4Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path
                  d="M4 8.4 12 13l8-4.6M12 13v7"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="font-display text-[16px] font-semibold tracking-tight">Stockyard</span>
          </div>
          <span className="ml-2 hidden items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-[10.5px] font-semibold tracking-[0.12em] text-[#96a29e] uppercase sm:inline-flex">
            <span
              className={`h-1.5 w-1.5 rounded-full ${status.ok ? "bg-emerald-400" : "bg-rose-400"}`}
            />
            {status.label}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/login" className="btn btn-ghost !border-white/12 !text-paper hover:!bg-white/8">
              Sign in
            </Link>
            <Link href="/register" className="btn btn-primary">
              Create account
            </Link>
          </div>
        </div>
      </header>

      {/* --------------------------------------------------------- hero */}
      <section className="relative overflow-hidden">
        <div className="grid-paper pointer-events-none absolute inset-0 opacity-[0.55]" aria-hidden />
        <div
          className="pointer-events-none absolute -top-40 -right-32 h-[520px] w-[520px] rounded-full opacity-25 blur-3xl"
          style={{ background: "radial-gradient(circle, #0f6f5c 0%, transparent 68%)" }}
          aria-hidden
        />
        <div className="relative mx-auto grid w-full max-w-[1180px] gap-12 px-5 pt-16 pb-20 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
          <div className="animate-rise">
            <p className="label-caps !text-[#7f8c88]">
              Inventory &amp; invoice management for retail merchants
            </p>
            <h1 className="mt-4 font-display text-[clamp(2.5rem,5.6vw,4.1rem)] leading-[0.98] font-semibold tracking-[-0.03em]">
              Count the shelf.
              <br />
              <span className="text-brand-ring italic">Bill the customer.</span>
              <br />
              Never lose a unit.
            </h1>
            <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-[#a9b4b0]">
              Stockyard is a full-stack operations console for small shops and distributors:
              a live inventory ledger, invoices that reserve stock atomically inside a
              transaction, low-stock alerts before you run dry, and print-ready PDF bills
              your accountant will actually thank you for.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/login?demo=1" className="btn btn-primary !px-5 !py-3 !text-[14px]">
                Enter the demo merchant
                <ArrowRight size={15} />
              </Link>
              <Link
                href="/register"
                className="btn !border-white/14 !px-5 !py-3 !text-[14px] !text-paper hover:!bg-white/8"
              >
                Set up my business
              </Link>
            </div>

            <dl className="mt-10 grid max-w-lg grid-cols-3 gap-5 border-t border-white/8 pt-6">
              {[
                ["6 mo", "of seeded trading history"],
                ["15 SKUs", "live demo catalog"],
                ["1 tx", "atomic stock commit"],
              ].map(([value, label]) => (
                <div key={label}>
                  <dt className="tnum font-display text-[22px] font-semibold text-paper">{value}</dt>
                  <dd className="mt-1 text-[11.5px] leading-snug text-[#8b9894]">{label}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* console mock */}
          <div className="animate-rise relative [animation-delay:120ms]">
            <div className="rounded-2xl border border-white/10 bg-[#182120] p-4 shadow-[0_40px_90px_-40px_rgba(0,0,0,0.9)]">
              <div className="flex items-center gap-1.5 px-1 pb-3">
                <span className="h-2.5 w-2.5 rounded-full bg-[#3c4846]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#3c4846]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#3c4846]" />
                <span className="tnum ml-3 text-[10.5px] text-[#7f8c88]">
                  /dashboard · stockyard
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  ["Monthly revenue", "$18,240", "+12.4%"],
                  ["Total SKUs", "15", "4 categories"],
                  ["Low stock", "6", "reorder now"],
                  ["Unpaid invoices", "$4,180", "9 open"],
                ].map(([label, value, meta], index) => (
                  <div
                    key={label}
                    className="rounded-xl border border-white/8 bg-[#1e2827] p-3.5"
                    style={{ animationDelay: `${index * 60}ms` }}
                  >
                    <p className="text-[10px] font-bold tracking-[0.14em] text-[#7f8c88] uppercase">
                      {label}
                    </p>
                    <p className="tnum mt-1.5 font-display text-[21px] font-semibold text-paper">
                      {value}
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-brand-ring">{meta}</p>
                  </div>
                ))}
              </div>

              <div className="mt-3 rounded-xl border border-white/8 bg-[#1e2827] p-3.5">
                <div className="flex items-baseline justify-between">
                  <p className="text-[10px] font-bold tracking-[0.14em] text-[#7f8c88] uppercase">
                    Sales · last 6 months
                  </p>
                  <p className="tnum text-[11px] text-[#a9b4b0]">$86.4k total</p>
                </div>
                <svg viewBox="0 0 320 96" className="mt-2 w-full" role="img" aria-label="Sales trend">
                  <defs>
                    <linearGradient id="heroFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2f9e83" stopOpacity="0.42" />
                      <stop offset="100%" stopColor="#2f9e83" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {[0, 24, 48, 72].map((y) => (
                    <line key={y} x1="0" x2="320" y1={y + 8} y2={y + 8} stroke="#2b3634" strokeWidth="1" />
                  ))}
                  <path
                    d="M0,74 L64,62 L128,68 L192,40 L256,46 L320,20 L320,96 L0,96 Z"
                    fill="url(#heroFill)"
                  />
                  <path
                    className="chart-line"
                    d="M0,74 L64,62 L128,68 L192,40 L256,46 L320,20"
                    fill="none"
                    stroke="#5cc3a8"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {[
                    [0, 74],
                    [64, 62],
                    [128, 68],
                    [192, 40],
                    [256, 46],
                    [320, 20],
                  ].map(([cx, cy]) => (
                    <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2.8" fill="#182120" stroke="#5cc3a8" strokeWidth="1.8" />
                  ))}
                </svg>
              </div>

              <div className="mt-3 space-y-1.5">
                {[
                  ["INV-2026-0021", "Northline Hotels", "Paid", "$2,418.00", "text-brand-ring"],
                  ["INV-2026-0020", "Café Lumen", "Overdue", "$612.40", "text-rose-300"],
                  ["INV-2026-0019", "The Corner Bistro", "Sent", "$1,152.75", "text-sky-300"],
                ].map(([number, customer, statusText, amount, tone]) => (
                  <div
                    key={number}
                    className="flex items-center gap-3 rounded-lg border border-white/6 bg-[#1a2322] px-3 py-2"
                  >
                    <span className="tnum text-[11px] text-[#7f8c88]">{number}</span>
                    <span className="truncate text-[12px] text-paper">{customer}</span>
                    <span className={`ml-auto text-[10px] font-bold tracking-[0.12em] uppercase ${tone}`}>
                      {statusText}
                    </span>
                    <span className="tnum text-[12px] text-paper">{amount}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/8 bg-[#182120] px-3.5 py-2.5">
              <Terminal size={14} className="text-brand-ring" />
              <p className="tnum truncate text-[11.5px] text-[#a9b4b0]">
                demo@stockyard.io · {DEMO_PASSWORD}
              </p>
              <span className="ml-auto rounded-md bg-brand/18 px-2 py-0.5 text-[10px] font-bold tracking-[0.12em] text-brand-ring uppercase">
                one click
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------- features */}
      <section className="border-t border-white/8 bg-[#121a19]">
        <div className="mx-auto w-full max-w-[1180px] px-5 py-16">
          <div className="max-w-2xl">
            <p className="label-caps !text-[#7f8c88]">What is inside</p>
            <h2 className="mt-3 font-display text-[clamp(1.8rem,3.4vw,2.6rem)] leading-tight font-semibold">
              Built like a real operations tool, not a tutorial demo.
            </h2>
          </div>

          <div className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-white/8 bg-white/8 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <article key={feature.title} className="bg-[#151d1c] p-5 transition hover:bg-[#192221]">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand/15 text-brand-ring ring-1 ring-brand/25">
                  <feature.icon size={16} />
                </span>
                <h3 className="mt-3.5 font-display text-[15.5px] font-semibold text-paper">
                  {feature.title}
                </h3>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#95a19d]">{feature.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------- stack */}
      <section className="border-t border-white/8">
        <div className="mx-auto grid w-full max-w-[1180px] gap-10 px-5 py-16 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <p className="label-caps !text-[#7f8c88]">Engineering</p>
            <h2 className="mt-3 font-display text-[clamp(1.7rem,3vw,2.3rem)] leading-tight font-semibold">
              A monorepo you can push to GitHub today.
            </h2>
            <p className="mt-4 text-[13.5px] leading-relaxed text-[#95a19d]">
              The Next.js App Router ships the REST API under <code className="tnum text-brand-ring">/api</code>.
              A standalone Express service in <code className="tnum text-brand-ring">/backend</code> speaks to the
              same PostgreSQL schema, with <code className="tnum text-brand-ring">schema.sql</code> and{" "}
              <code className="tnum text-brand-ring">seed.sql</code> included for a from-scratch database.
            </p>
            <div className="mt-6 rounded-xl border border-white/10 bg-[#101817] p-4">
              <p className="text-[10px] font-bold tracking-[0.16em] text-[#7f8c88] uppercase">
                Quick start
              </p>
              <pre className="tnum mt-2 overflow-x-auto text-[11.5px] leading-relaxed text-[#c3cdc9]">
{`cp .env.example .env
npm install
npx drizzle-kit push
npm run dev          # Next.js app + REST API
cd backend && npm i && npm run dev   # optional Express API`}
              </pre>
            </div>
          </div>

          <ul className="grid gap-2.5 sm:grid-cols-2">
            {STACK.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2.5 rounded-xl border border-white/8 bg-[#151d1c] px-4 py-3 text-[12.5px] text-[#c3cdc9]"
              >
                <CircleCheck size={15} className="mt-0.5 shrink-0 text-brand-ring" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---------------------------------------------------------- cta */}
      <section className="border-t border-white/8 bg-brand-dark">
        <div className="mx-auto flex w-full max-w-[1180px] flex-wrap items-center gap-6 px-5 py-12">
          <div className="min-w-[260px] flex-1">
            <h2 className="font-display text-[clamp(1.6rem,3vw,2.2rem)] leading-tight font-semibold text-paper">
              Sign in as {DEMO_EMAIL}
            </h2>
            <p className="mt-2 max-w-xl text-[13px] text-[#c9ded7]">
              The demo merchant arrives pre-stocked with 15 SKUs, six months of invoices and a
              complete stock ledger. No card, no setup, no data leaving your browser.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/login?demo=1" className="btn !bg-paper !text-ink !px-5 !py-3 !text-[14px] hover:!bg-white">
              Open the demo
              <ArrowRight size={15} />
            </Link>
            <Link
              href="/register"
              className="btn !border-paper/40 !text-paper !px-5 !py-3 !text-[14px] hover:!bg-white/10"
            >
              Register my business
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/8 px-5 py-8">
        <div className="mx-auto flex w-full max-w-[1180px] flex-wrap items-center justify-between gap-3 text-[11.5px] text-[#7f8c88]">
          <span>© {new Date().getFullYear()} Stockyard. MIT licensed — take it, ship it.</span>
          <span className="tnum">
            Demo credentials · {DEMO_EMAIL} / {DEMO_PASSWORD}
          </span>
        </div>
      </footer>
    </div>
  );
}
