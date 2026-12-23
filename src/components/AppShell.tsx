"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Boxes,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "./providers";
import { initials } from "@/lib/format";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Operate" },
  { href: "/invoices", label: "Invoices", icon: ReceiptText, group: "Operate" },
  { href: "/products", label: "Inventory", icon: Boxes, group: "Operate" },
  { href: "/activity", label: "Stock ledger", icon: History, group: "Operate" },
  { href: "/settings", label: "Business settings", icon: Settings2, group: "Configure" },
] as const;

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="relative grid h-9 w-9 place-items-center rounded-[11px] bg-brand text-paper shadow-[0_10px_20px_-12px_rgba(15,111,92,0.95)]">
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden>
          <path
            d="M4 8.4 12 4l8 4.4v7.2L12 20l-8-4.4V8.4Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M4 8.4 12 13l8-4.6M12 13v7" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      </span>
      {!compact ? (
        <span className="leading-tight">
          <span className="block font-display text-[16px] font-semibold tracking-tight text-paper">
            Stockyard
          </span>
          <span className="block text-[10px] font-semibold tracking-[0.16em] text-[#7f8c88] uppercase">
            Stock · Billing
          </span>
        </span>
      ) : null}
    </div>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { user, workspace, signOut, isOwner } = useAuth();
  const router = useRouter();
  const groups = Array.from(new Set(NAV.map((item) => item.group)));

  return (
    <div className="flex h-full flex-col bg-ink">
      <div className="px-4 pt-5 pb-4">
        <Link href="/dashboard" onClick={onNavigate}>
          <BrandMark />
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((group) => (
          <div key={group} className="mb-5">
            <p className="px-3 pb-2 text-[10px] font-bold tracking-[0.18em] text-[#6d7a76] uppercase">
              {group}
            </p>
            <div className="space-y-0.5">
              {NAV.filter((item) => item.group === group).map((item) => {
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    data-active={active}
                    onClick={onNavigate}
                    className="nav-link"
                  >
                    <item.icon size={16} strokeWidth={active ? 2.2 : 1.8} />
                    {item.label}
                    {active ? (
                      <span className="ml-auto h-1.5 w-1.5 rounded-full bg-brand-ring" />
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}

        {workspace ? (
          <div className="mx-1 mt-2 rounded-xl border border-white/8 bg-white/4 p-3">
            <div className="flex items-center gap-2">
              <Sparkles size={13} className="text-brand-ring" />
              <p className="text-[10px] font-bold tracking-[0.16em] text-[#8b9894] uppercase">
                Workspace
              </p>
            </div>
            <p className="mt-1.5 truncate font-display text-[14px] font-semibold text-paper">
              {workspace.name}
            </p>
            <p className="tnum mt-0.5 text-[11px] text-[#8b9894]">
              {workspace.currency} · {workspace.invoicePrefix}-series
              {isOwner ? " · owner" : " · staff"}
            </p>
          </div>
        ) : null}
      </nav>

      <div className="border-t border-white/8 p-3">
        <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand/20 text-[12px] font-bold text-brand-ring ring-1 ring-brand/40">
            {initials(user?.name ?? "?")}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-paper">{user?.name}</p>
            <p className="truncate text-[11px] text-[#8b9894]">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              router.replace("/login");
            }}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-2 text-[#8b9894] transition hover:bg-white/8 hover:text-paper"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function AppShell({
  title,
  subtitle,
  actions,
  children,
  wide = false,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const { status } = useAuth();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    if (status === "anonymous") router.replace("/login");
  }, [status, router]);

  useEffect(() => {
    setDrawer(false);
  }, []);

  if (status === "loading") {
    return (
      <div className="flex min-h-screen">
        <div className="hidden w-[248px] shrink-0 bg-ink lg:block" />
        <div className="flex-1 p-6">
          <div className="skeleton h-8 w-56" />
          <div className="skeleton mt-6 h-40 w-full" />
          <div className="skeleton mt-4 h-64 w-full" />
        </div>
      </div>
    );
  }

  if (status === "anonymous") return null;

  return (
    <div className="flex min-h-screen bg-paper">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 lg:block">
        <SidebarContent />
      </aside>

      {drawer ? (
        <div className="fixed inset-0 z-[80] lg:hidden">
          <div
            className="animate-fade absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
            onClick={() => setDrawer(false)}
            aria-hidden
          />
          <div className="animate-pop absolute inset-y-0 left-0 w-[264px] shadow-[var(--shadow-float)]">
            <button
              type="button"
              onClick={() => setDrawer(false)}
              aria-label="Close navigation"
              className="absolute top-4 right-3 z-10 rounded-lg p-1.5 text-[#8b9894] hover:bg-white/10 hover:text-paper"
            >
              <X size={16} />
            </button>
            <SidebarContent onNavigate={() => setDrawer(false)} />
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-40 border-b border-line bg-paper/88 backdrop-blur-md">
          <div
            className={`mx-auto flex w-full flex-wrap items-center gap-3 px-4 py-3.5 sm:px-6 ${
              wide ? "max-w-[1500px]" : "max-w-[1240px]"
            }`}
          >
            <button
              type="button"
              onClick={() => setDrawer(true)}
              aria-label="Open navigation"
              className="btn btn-ghost !px-2 !py-2 lg:hidden"
            >
              <Menu size={16} />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-display text-[21px] leading-tight font-semibold text-ink">
                {title}
              </h1>
              {subtitle ? (
                <p className="mt-0.5 truncate text-[12.5px] text-muted">{subtitle}</p>
              ) : null}
            </div>
            {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
          </div>
        </header>

        <main
          className={`mx-auto w-full flex-1 px-4 py-6 sm:px-6 ${wide ? "max-w-[1500px]" : "max-w-[1240px]"}`}
        >
          {children}
        </main>

        <footer className="no-print border-t border-line-soft px-6 py-4 text-[11.5px] text-muted-2">
          <div className={`mx-auto flex w-full flex-wrap items-center justify-between gap-2 ${wide ? "max-w-[1500px]" : "max-w-[1240px]"}`}>
            <span>
              Stockyard — inventory &amp; invoicing. Next.js · Drizzle ORM · PostgreSQL.
            </span>
            <span className="tnum">Stock moves atomically with every invoice.</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
