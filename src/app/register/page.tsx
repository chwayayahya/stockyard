"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Building2, UserPlus } from "lucide-react";
import { AuthScreen } from "@/components/AuthScreen";
import { Button, Field, Select, TextInput } from "@/components/ui";
import { useAuth, useToast } from "@/components/providers";
import { ApiClientError } from "@/lib/client/api";

const CURRENCIES = ["USD", "EUR", "GBP", "INR", "CAD", "AUD", "NGN", "KES", "ZAR", "AED", "SGD"];

export default function RegisterPage() {
  const router = useRouter();
  const { signUp, status } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    name: "",
    businessName: "",
    email: "",
    password: "",
    currency: "USD",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  useEffect(() => {
    if (status === "authenticated") router.replace("/dashboard");
  }, [status, router]);

  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await signUp(form);
      toast.success("Business created", "A starter catalog is waiting in Inventory.");
      router.replace("/dashboard");
    } catch (cause) {
      if (cause instanceof ApiClientError) {
        setError(cause.message);
        setFields(cause.fields);
      } else {
        setError("Could not create the account. Please retry.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScreen
      eyebrow="New merchant"
      title="Set up your business."
      subtitle="Create an owner account, pick a currency and start with a small sample catalog you can edit or delete."
      aside={
        <div className="rounded-xl border border-line bg-card p-4">
          <div className="flex items-center gap-2">
            <Building2 size={14} className="text-brand" />
            <p className="label-caps">Already trading?</p>
          </div>
          <p className="mt-2 text-[12.5px] text-muted">
            Prefer to look around first?{" "}
            <Link href="/login?demo=1" className="font-semibold text-brand hover:underline">
              Open the demo merchant
            </Link>{" "}
            — it comes pre-loaded with stock, invoices and history.
          </p>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error ? (
          <p className="rounded-xl border border-clay/30 bg-clay-soft px-3.5 py-2.5 text-[12.5px] font-medium text-clay">
            {error}
          </p>
        ) : null}

        <Field label="Business name" error={fields.businessName} required>
          <TextInput
            placeholder="Stockyard Provisions"
            value={form.businessName}
            invalid={Boolean(fields.businessName)}
            onChange={update("businessName")}
            required
          />
        </Field>

        <Field label="Your name" error={fields.name} required>
          <TextInput
            placeholder="Mara Ellison"
            value={form.name}
            invalid={Boolean(fields.name)}
            onChange={update("name")}
            required
          />
        </Field>

        <Field label="Work email" error={fields.email} required>
          <TextInput
            type="email"
            autoComplete="email"
            placeholder="you@yourshop.com"
            value={form.email}
            invalid={Boolean(fields.email)}
            onChange={update("email")}
            required
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
          <Field
            label="Password"
            hint="min 8 characters"
            error={fields.password}
            required
          >
            <TextInput
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={form.password}
              invalid={Boolean(fields.password)}
              onChange={update("password")}
              required
            />
          </Field>
          <Field label="Currency">
            <Select value={form.currency} onChange={update("currency")}>
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Button type="submit" className="w-full !py-2.5" icon={UserPlus} loading={busy}>
          Create account
        </Button>

        <p className="pt-1 text-center text-[12.5px] text-muted">
          Have an account?{" "}
          <Link href="/login" className="font-semibold text-brand underline-offset-4 hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </AuthScreen>
  );
}
