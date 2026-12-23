"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CheckCircle2, Info, TriangleAlert, X, XCircle } from "lucide-react";
import { api, clearToken, isAuthFailure, setToken } from "@/lib/client/api";
import type { SessionPayload, WorkspaceInfo } from "@/lib/client/types";

/* ------------------------------------------------------------------ *
 * Toasts
 * ------------------------------------------------------------------ */

type Tone = "success" | "error" | "info" | "warning";
type Toast = { id: number; title: string; description?: string; tone: Tone };

type ToastContextValue = {
  push: (toast: Omit<Toast, "id">) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside <Providers>");
  return context;
}

const TONE_STYLES: Record<Tone, { ring: string; icon: ReactNode }> = {
  success: { ring: "border-brand/35 bg-brand-soft text-brand-dark", icon: <CheckCircle2 size={16} /> },
  error: { ring: "border-clay/35 bg-clay-soft text-clay", icon: <XCircle size={16} /> },
  warning: { ring: "border-brass/35 bg-brass-soft text-brass", icon: <TriangleAlert size={16} /> },
  info: { ring: "border-slate-blue/30 bg-slate-blue-soft text-slate-blue", icon: <Info size={16} /> },
};

function ToastViewport({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: number) => void }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 sm:items-end sm:p-6">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={`animate-pop pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border px-3.5 py-3 shadow-[var(--shadow-float)] ${TONE_STYLES[toast.tone].ring}`}
        >
          <span className="mt-0.5 shrink-0">{TONE_STYLES[toast.tone].icon}</span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold leading-tight">{toast.title}</p>
            {toast.description ? (
              <p className="mt-1 text-[12px] leading-snug opacity-80">{toast.description}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => dismiss(toast.id)}
            className="shrink-0 rounded-md p-0.5 opacity-60 transition hover:opacity-100"
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Auth
 * ------------------------------------------------------------------ */

export type AuthStatus = "loading" | "authenticated" | "anonymous";

type Session = { user: SessionPayload["user"]; workspace: WorkspaceInfo };

type AuthContextValue = {
  status: AuthStatus;
  session: Session | null;
  workspace: WorkspaceInfo | null;
  user: Session["user"] | null;
  isOwner: boolean;
  signIn: (email: string, password: string) => Promise<Session>;
  signUp: (input: {
    name: string;
    email: string;
    password: string;
    businessName: string;
    currency?: string;
  }) => Promise<Session>;
  signInDemo: () => Promise<Session>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  setWorkspace: (workspace: WorkspaceInfo) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <Providers>");
  return context;
}

export function Providers({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  // Set once a sign-in succeeds, so a slower startup /me check cannot undo it.
  const adoptedRef = useRef(false);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (toast: Omit<Toast, "id">) => {
      toastId.current += 1;
      const id = toastId.current;
      setToasts((current) => [...current.slice(-3), { ...toast, id }]);
      window.setTimeout(() => dismiss(id), 5200);
    },
    [dismiss],
  );

  const toast = useMemo<ToastContextValue>(
    () => ({
      push,
      success: (title, description) => push({ title, description, tone: "success" }),
      error: (title, description) => push({ title, description, tone: "error" }),
      info: (title, description) => push({ title, description, tone: "info" }),
    }),
    [push],
  );

  const adopt = useCallback((payload: SessionPayload) => {
    adoptedRef.current = true;
    setToken(payload.token);
    const next: Session = { user: payload.user, workspace: payload.workspace };
    setSession(next);
    setStatus("authenticated");
    return next;
  }, []);

  const refresh = useCallback(async () => {
    try {
      const me = await api<{ user: Session["user"]; workspace: WorkspaceInfo }>("/api/auth/me");
      setSession({ user: me.user, workspace: me.workspace });
      setStatus("authenticated");
    } catch (error) {
      // Only an explicit AUTH_* verdict ends the session; other errors keep it.
      if (isAuthFailure(error)) {
        clearToken();
        setSession(null);
        setStatus("anonymous");
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await api<{ user: Session["user"]; workspace: WorkspaceInfo }>(
          "/api/auth/me",
        );
        if (!active || adoptedRef.current) return;
        setSession({ user: me.user, workspace: me.workspace });
        setStatus("authenticated");
      } catch {
        if (!active || adoptedRef.current) return;
        clearToken();
        setSession(null);
        setStatus("anonymous");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      clearToken();
      setSession(null);
      setStatus("anonymous");
    };
    window.addEventListener("stockyard:unauthorized", onUnauthorized);
    return () => window.removeEventListener("stockyard:unauthorized", onUnauthorized);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      workspace: session?.workspace ?? null,
      user: session?.user ?? null,
      isOwner: session?.user.role === "owner",
      signIn: async (email, password) =>
        adopt(await api<SessionPayload>("/api/auth/login", { method: "POST", body: { email, password } })),
      signUp: async (input) =>
        adopt(await api<SessionPayload>("/api/auth/register", { method: "POST", body: input })),
      signInDemo: async () =>
        adopt(await api<SessionPayload>("/api/auth/demo", { method: "POST" })),
      signOut: async () => {
        await api("/api/auth/logout", { method: "POST" }).catch(() => null);
        clearToken();
        setSession(null);
        setStatus("anonymous");
      },
      refresh,
      setWorkspace: (workspace) =>
        setSession((current) => (current ? { ...current, workspace } : current)),
    }),
    [adopt, refresh, session, status],
  );

  return (
    <AuthContext.Provider value={value}>
      <ToastContext.Provider value={toast}>
        {children}
        <ToastViewport toasts={toasts} dismiss={dismiss} />
      </ToastContext.Provider>
    </AuthContext.Provider>
  );
}
