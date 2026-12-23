"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { KeyRound, LogIn, Sparkles } from "lucide-react";
import { AuthScreen } from "@/components/AuthScreen";
import { Button, Field, TextInput } from "@/components/ui";
import { useAuth, useToast } from "@/components/providers";
import { ApiClientError } from "@/lib/client/api";
import { DEMO_EMAIL, DEMO_PASSWORD } from "@/lib/demo-credentials";

function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const { signIn, signInDemo, status } = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"form" | "demo" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  useEffect(() => {
    if (status === "authenticated") router.replace("/dashboard");
  }, [status, router]);

  const enterDemo = async (auto = false) => {
    setBusy("demo");
    setError(null);
    try {
      await signInDemo();
      toast.success("Signed in as the demo merchant", "Six months of history is waiting.");
      router.replace("/dashboard");
    } catch (cause) {
      const message =
        cause instanceof ApiClientError ? cause.message : "Demo sign-in failed. Try again.";
      setError(message);
      if (!auto) toast.error("Could not open the demo", message);
    } finally {
      setBusy(null);
    }
  };

  // `?demo=1` signs in exactly once, even if the startup session check re-renders.
  const autoDemoRan = useRef(false);
  useEffect(() => {
    if (search.get("demo") !== "1" || autoDemoRan.current) return;
    if (status === "loading" || status === "authenticated") return;
    autoDemoRan.current = true;
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASSWORD);
    void enterDemo(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, status]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy("form");
    setError(null);
    setFields({});
    try {
      await signIn(email.trim(), password);
      toast.success("Welcome back", "Session token stored.");
      router.replace("/dashboard");
    } catch (cause) {
      if (cause instanceof ApiClientError) {
        setError(cause.message);
        setFields(cause.fields);
      } else {
        setError("Unexpected error while signing in.");
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <AuthScreen
      eyebrow="Merchant sign in"
      title="Sign in to your counter."
      subtitle="Use your merchant account, or jump straight into the seeded demo business — no password required."
      aside={
        <div className="rounded-xl border border-line bg-card p-4">
          <div className="flex items-center gap-2">
            <Sparkles size={14} className="text-brand" />
            <p className="label-caps">Demo merchant</p>
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            <span className="tnum text-ink">{DEMO_EMAIL}</span> · password{" "}
            <span className="tnum text-ink">{DEMO_PASSWORD}</span>. The first demo sign-in seeds
            15 SKUs and six months of invoices.
          </p>
          <Button
            className="mt-3 w-full"
            variant="dark"
            icon={Sparkles}
            loading={busy === "demo"}
            onClick={() => void enterDemo()}
            type="button"
          >
            One-click demo login
          </Button>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error ? (
          <p className="rounded-xl border border-clay/30 bg-clay-soft px-3.5 py-2.5 text-[12.5px] font-medium text-clay">
            {error}
          </p>
        ) : null}

        <Field label="Email" error={fields.email} required>
          <TextInput
            type="email"
            autoComplete="email"
            placeholder="you@yourshop.com"
            value={email}
            invalid={Boolean(fields.email)}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </Field>

        <Field label="Password" error={fields.password} required>
          <TextInput
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            invalid={Boolean(fields.password)}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </Field>

        <Button type="submit" className="w-full !py-2.5" icon={LogIn} loading={busy === "form"}>
          Sign in
        </Button>

        <p className="pt-1 text-center text-[12.5px] text-muted">
          No account yet?{" "}
          <Link href="/register" className="font-semibold text-brand underline-offset-4 hover:underline">
            Register your business
          </Link>
        </p>

        <p className="flex items-center justify-center gap-1.5 pt-2 text-[11px] text-muted-2">
          <KeyRound size={12} />
          Tokens are accepted via Authorization, X-Auth-Token or cookie.
        </p>
      </form>
    </AuthScreen>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-paper" />}>
      <LoginForm />
    </Suspense>
  );
}
