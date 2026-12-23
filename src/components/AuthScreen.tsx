"use client";

import Link from "next/link";
import { ArrowLeft, CircleCheck } from "lucide-react";
import type { ReactNode } from "react";

const PROMISES = [
  "Stock reserves itself the moment an invoice is issued",
  "Cancelling an invoice returns every unit to the shelf",
  "Every restock, write-off and count lands in the ledger",
];

export function AuthScreen({
  eyebrow,
  title,
  subtitle,
  children,
  aside,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.02fr_1fr]">
      {/* brand side */}
      <div className="relative hidden overflow-hidden bg-ink px-10 py-10 text-paper lg:flex lg:flex-col">
        <div className="grid-paper pointer-events-none absolute inset-0 opacity-50" aria-hidden />
        <div
          className="pointer-events-none absolute -bottom-40 -left-24 h-[460px] w-[460px] rounded-full opacity-30 blur-3xl"
          style={{ background: "radial-gradient(circle, #0f6f5c 0%, transparent 70%)" }}
          aria-hidden
        />
        <Link href="/" className="relative flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-[11px] bg-brand text-paper">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden>
              <path
                d="M4 8.4 12 4l8 4.4v7.2L12 20l-8-4.4V8.4Z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <path d="M4 8.4 12 13l8-4.6M12 13v7" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </span>
          <span className="font-display text-[17px] font-semibold tracking-tight">Stockyard</span>
        </Link>

        <div className="relative mt-auto max-w-md">
          <p className="label-caps !text-[#7f8c88]">{eyebrow}</p>
          <h2 className="mt-3 font-display text-[clamp(2rem,3.4vw,2.9rem)] leading-[1.02] font-semibold">
            The back office for shops that count every unit.
          </h2>
          <ul className="mt-7 space-y-3">
            {PROMISES.map((promise) => (
              <li key={promise} className="flex items-start gap-2.5 text-[13px] text-[#b6c0bc]">
                <CircleCheck size={15} className="mt-0.5 shrink-0 text-brand-ring" />
                {promise}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative mt-10 border-t border-white/8 pt-5">
          <p className="tnum text-[11px] text-[#7f8c88]">
            JWT · bcrypt · Zod · Drizzle ORM · PostgreSQL · Tailwind v4
          </p>
        </div>
      </div>

      {/* form side */}
      <div className="flex flex-col bg-paper px-5 py-8 sm:px-10">
        <Link
          href="/"
          className="mb-8 inline-flex w-fit items-center gap-1.5 text-[12.5px] font-semibold text-muted transition hover:text-ink"
        >
          <ArrowLeft size={14} />
          Back to overview
        </Link>

        <div className="animate-rise mx-auto w-full max-w-[420px] flex-1">
          <h1 className="font-display text-[30px] leading-tight font-semibold text-ink">{title}</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{subtitle}</p>

          <div className="mt-7">{children}</div>

          {aside ? <div className="mt-6">{aside}</div> : null}
        </div>

        <p className="mx-auto mt-8 w-full max-w-[420px] text-[11.5px] text-muted-2">
          Your data stays in your PostgreSQL instance. Passwords are hashed with bcrypt; sessions
          are signed JWTs.
        </p>
      </div>
    </div>
  );
}
