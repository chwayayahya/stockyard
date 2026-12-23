"use client";

import { useEffect, useState } from "react";
import {
  Building2,
  Copy,
  KeyRound,
  Percent,
  RefreshCcw,
  Save,
  ShieldCheck,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Button, Chip, ConfirmDialog, Field, Panel, Select, TextArea, TextInput } from "@/components/ui";
import { useAuth, useToast } from "@/components/providers";
import { api, ApiClientError } from "@/lib/client/api";
import { useResource } from "@/lib/client/hooks";
import type { TeamMember, WorkspaceInfo } from "@/lib/client/types";
import { formatDate } from "@/lib/format";

const CURRENCIES = ["USD", "EUR", "GBP", "INR", "CAD", "AUD", "NGN", "KES", "ZAR", "AED", "SGD"];

const API_REFERENCE: { method: string; path: string; note: string }[] = [
  { method: "POST", path: "/api/auth/register", note: "Create an owner account + workspace" },
  { method: "POST", path: "/api/auth/login", note: "Exchange credentials for a JWT" },
  { method: "POST", path: "/api/auth/demo", note: "One-click seeded demo merchant" },
  { method: "GET", path: "/api/auth/me", note: "Current session (bearer / header / cookie)" },
  { method: "GET", path: "/api/dashboard/stats", note: "KPIs, six-month series, watchlists" },
  { method: "GET · POST", path: "/api/products", note: "List with filters · create SKU" },
  { method: "PATCH · DELETE", path: "/api/products/:id", note: "Update · delete or archive" },
  { method: "POST", path: "/api/products/:id/adjust", note: "Restock / damage / correction" },
  { method: "GET", path: "/api/stock-movements", note: "Audit ledger for the workspace" },
  { method: "GET · POST", path: "/api/invoices", note: "List · create (optionally issued)" },
  { method: "GET · PATCH · DELETE", path: "/api/invoices/:id", note: "Document, edit, delete" },
  { method: "POST", path: "/api/invoices/:id/status", note: "Transition + atomic stock effect" },
  { method: "GET", path: "/api/invoices/:id/print", note: "Print-ready HTML invoice" },
  { method: "GET", path: "/api/invoices/:id/pdf", note: "Generated A4 PDF" },
  { method: "GET", path: "/api/export/products", note: "Inventory valuation CSV" },
  { method: "GET", path: "/api/export/invoices", note: "Invoice register CSV" },
];

export default function SettingsPage() {
  const { workspace, user, isOwner, setWorkspace, refresh } = useAuth();
  const toast = useToast();
  const team = useResource<{ team: TeamMember[] }>("/api/workspace");

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    addressLine: "",
    city: "",
    country: "",
    taxId: "",
    currency: "USD",
    defaultTaxRate: "0",
    invoicePrefix: "INV",
    lowStockThreshold: "5",
    invoiceFooter: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  useEffect(() => {
    if (!workspace) return;
    setForm({
      name: workspace.name,
      email: workspace.email ?? "",
      phone: workspace.phone ?? "",
      addressLine: workspace.addressLine ?? "",
      city: workspace.city ?? "",
      country: workspace.country ?? "",
      taxId: workspace.taxId ?? "",
      currency: workspace.currency,
      defaultTaxRate: String(workspace.defaultTaxRate),
      invoicePrefix: workspace.invoicePrefix,
      lowStockThreshold: String(workspace.lowStockThreshold),
      invoiceFooter: workspace.invoiceFooter ?? "",
    });
  }, [workspace]);

  const update =
    (key: keyof typeof form) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm((current) => ({ ...current, [key]: event.target.value }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const result = await api<{ workspace: WorkspaceInfo }>("/api/workspace", {
        method: "PATCH",
        body: {
          ...form,
          defaultTaxRate: Number(form.defaultTaxRate) || 0,
          lowStockThreshold: Number(form.lowStockThreshold) || 0,
        },
      });
      setWorkspace(result.workspace);
      await refresh();
      toast.success("Business settings saved", "New invoices pick up these defaults.");
    } catch (cause) {
      if (cause instanceof ApiClientError) {
        setError(cause.message);
        setFields(cause.fields);
      } else {
        setError("Could not save settings.");
      }
    } finally {
      setBusy(false);
    }
  };

  const resetData = async () => {
    setResetBusy(true);
    try {
      const result = await api<{ productCount: number }>("/api/workspace", { method: "POST" });
      toast.success(
        "Workspace reset",
        `Invoices and ledger cleared · ${result.productCount} demo products restored.`,
      );
      setConfirmReset(false);
      window.setTimeout(() => window.location.assign("/dashboard"), 600);
    } catch (cause) {
      toast.error(
        "Reset failed",
        cause instanceof ApiClientError ? cause.message : "Please retry.",
      );
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <AppShell title="Business settings" subtitle="Identity, billing defaults and access.">
      <div className="animate-rise grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          <Panel
            title="Business identity"
            subtitle="Printed on every invoice header"
            action={
              isOwner ? (
                <Button icon={Save} loading={busy} onClick={save} form="settings-form">
                  Save changes
                </Button>
              ) : (
                <Chip tone="warn">
                  <ShieldCheck size={11} />
                  Owner only
                </Chip>
              )
            }
          >
            {error ? (
              <p className="mb-4 rounded-xl border border-clay/30 bg-clay-soft px-3.5 py-2.5 text-[12.5px] font-medium text-clay">
                {error}
              </p>
            ) : null}

            <form id="settings-form" onSubmit={save} className="space-y-4" noValidate>
              <fieldset disabled={!isOwner} className="space-y-4">
                <Field label="Business name" error={fields.name} required>
                  <TextInput value={form.name} onChange={update("name")} invalid={Boolean(fields.name)} />
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Contact email" error={fields.email}>
                    <TextInput type="email" value={form.email} onChange={update("email")} placeholder="hello@shop.com" />
                  </Field>
                  <Field label="Phone" error={fields.phone}>
                    <TextInput value={form.phone} onChange={update("phone")} className="tnum" placeholder="+1 415 555 0100" />
                  </Field>
                  <Field label="Address line" error={fields.addressLine} className="sm:col-span-2">
                    <TextInput value={form.addressLine} onChange={update("addressLine")} placeholder="218 Mission Rock Street" />
                  </Field>
                  <Field label="City / postcode" error={fields.city}>
                    <TextInput value={form.city} onChange={update("city")} placeholder="San Francisco, CA 94158" />
                  </Field>
                  <Field label="Country" error={fields.country}>
                    <TextInput value={form.country} onChange={update("country")} placeholder="United States" />
                  </Field>
                  <Field label="Tax / VAT ID" error={fields.taxId}>
                    <TextInput value={form.taxId} onChange={update("taxId")} className="tnum" placeholder="US-94-3312087" />
                  </Field>
                </div>
              </fieldset>
            </form>
          </Panel>

          <Panel title="Billing & stock defaults" subtitle="Applied to every new invoice">
            <form onSubmit={save} className="space-y-4">
              <fieldset disabled={!isOwner} className="grid gap-4 sm:grid-cols-2">
                <Field label="Currency">
                  <Select value={form.currency} onChange={update("currency")}>
                    {CURRENCIES.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Default tax rate %" hint="0–100">
                  <TextInput
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={form.defaultTaxRate}
                    onChange={update("defaultTaxRate")}
                    className="tnum"
                  />
                </Field>
                <Field label="Invoice prefix" hint="series name">
                  <TextInput
                    value={form.invoicePrefix}
                    onChange={update("invoicePrefix")}
                    className="tnum uppercase"
                    maxLength={10}
                  />
                </Field>
                <Field label="Global low-stock threshold" hint="fallback for new SKUs">
                  <TextInput
                    type="number"
                    min="0"
                    step="1"
                    value={form.lowStockThreshold}
                    onChange={update("lowStockThreshold")}
                    className="tnum"
                  />
                </Field>
                <Field label="Invoice footer" hint="thank-you note, payment details" className="sm:col-span-2">
                  <TextArea rows={3} value={form.invoiceFooter} onChange={update("invoiceFooter")} />
                </Field>
              </fieldset>

              {isOwner ? (
                <div className="flex justify-end border-t border-line-soft pt-4">
                  <Button icon={Save} loading={busy} type="submit">
                    Save defaults
                  </Button>
                </div>
              ) : null}
            </form>
          </Panel>

          <Panel title="REST API" subtitle="Every endpoint this app exposes" bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left">
                <tbody className="divide-y divide-line-soft">
                  {API_REFERENCE.map((row) => (
                    <tr key={`${row.method}-${row.path}`} className="transition hover:bg-[#fbfaf6]">
                      <td className="px-4 py-2.5">
                        <span className="tnum rounded-md bg-ink/6 px-2 py-1 text-[10.5px] font-bold tracking-wide text-ink-700">
                          {row.method}
                        </span>
                      </td>
                      <td className="tnum px-3 py-2.5 text-[12px] font-semibold text-brand-dark">
                        {row.path}
                      </td>
                      <td className="px-3 py-2.5 text-[11.5px] text-muted">{row.note}</td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          aria-label={`Copy ${row.path}`}
                          onClick={() => {
                            void navigator.clipboard
                              ?.writeText(row.path)
                              .then(() => toast.info("Endpoint copied", row.path))
                              .catch(() => toast.error("Clipboard blocked by the browser"));
                          }}
                          className="rounded-lg p-1.5 text-muted-2 transition hover:bg-paper-2 hover:text-ink"
                        >
                          <Copy size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-line-soft px-4 py-3 text-[11.5px] leading-relaxed text-muted">
              Authenticate with <code className="tnum">Authorization: Bearer &lt;token&gt;</code>,{" "}
              <code className="tnum">X-Auth-Token</code>, the <code className="tnum">iim_token</code>{" "}
              cookie, or <code className="tnum">?token=</code> for download links opened in a new tab.
            </p>
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Signed in as" bodyClassName="p-4">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand/10 text-[14px] font-bold text-brand-dark ring-1 ring-brand/25 ring-inset">
                {(user?.name ?? "?")
                  .split(" ")
                  .slice(0, 2)
                  .map((part) => part[0]?.toUpperCase())
                  .join("")}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[14px] font-semibold text-ink">{user?.name}</p>
                <p className="truncate text-[12px] text-muted">{user?.email}</p>
              </div>
            </div>
            <div className="mt-3.5 flex flex-wrap gap-2">
              <Chip tone={isOwner ? "brand" : "neutral"}>
                <KeyRound size={11} />
                {isOwner ? "Owner" : "Staff"}
              </Chip>
              <Chip tone="neutral">
                <Building2 size={11} />
                {workspace?.name}
              </Chip>
              <Chip tone="info">
                <Percent size={11} />
                {workspace?.currency}
              </Chip>
            </div>
            <p className="mt-3.5 text-[11.5px] leading-relaxed text-muted-2">
              Owners manage settings and can reset workspace data. Staff can manage inventory and
              invoices but cannot change the business identity.
            </p>
          </Panel>

          <Panel title="Team" subtitle="Accounts in this workspace" bodyClassName="p-0">
            {team.loading && !team.data ? (
              <p className="px-4 py-6 text-[12.5px] text-muted">Loading team…</p>
            ) : (team.data?.team ?? []).length === 0 ? (
              <p className="px-4 py-6 text-[12.5px] text-muted">No other accounts yet.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {(team.data?.team ?? []).map((member) => (
                  <li key={member.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-paper-2 text-[11px] font-bold text-ink-600">
                      {member.name
                        .split(" ")
                        .slice(0, 2)
                        .map((part) => part[0]?.toUpperCase())
                        .join("")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-semibold text-ink">{member.name}</p>
                      <p className="truncate text-[11px] text-muted">{member.email}</p>
                    </div>
                    <div className="text-right">
                      <Chip tone={member.role === "owner" ? "brand" : "neutral"}>{member.role}</Chip>
                      <p className="tnum mt-1 text-[10px] text-muted-2">
                        {member.lastLoginAt ? `seen ${formatDate(member.lastLoginAt)}` : "never signed in"}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="flex items-center gap-2 border-t border-line-soft px-4 py-3 text-[11.5px] text-muted">
              <Users size={12} />
              Invite teammates by creating a staff row directly in the database — the demo ships with{" "}
              <span className="tnum">staff@stockyard.io</span>.
            </p>
          </Panel>

          <Panel title="Danger zone">
            <p className="text-[12.5px] leading-relaxed text-muted">
              Resetting clears every invoice, line item and ledger entry in this workspace, then
              restores the demo catalog with opening balances. Products and accounts are kept.
            </p>
            <Button
              variant="danger"
              className="mt-3.5"
              icon={RefreshCcw}
              disabled={!isOwner}
              onClick={() => setConfirmReset(true)}
            >
              Reset invoices &amp; ledger
            </Button>
          </Panel>
        </div>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title="Reset this workspace?"
        description={
          <>
            All invoices, line items and stock movements will be deleted and the demo catalog
            restored. This cannot be undone.
          </>
        }
        confirmLabel="Reset workspace data"
        busy={resetBusy}
        onClose={() => setConfirmReset(false)}
        onConfirm={() => void resetData()}
      />
    </AppShell>
  );
}
