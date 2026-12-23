"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClientError, api } from "./api";

export type ResourceState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  fields: Record<string, string>;
  reload: () => void;
  setData: (updater: T | ((current: T | null) => T | null)) => void;
};

/** Minimal fetch-on-mount hook with manual reload + optimistic updates. */
export function useResource<T>(
  path: string | null,
  options: { query?: Record<string, string | number | boolean | undefined | null> } = {},
): ResourceState<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [nonce, setNonce] = useState(0);
  const queryKey = JSON.stringify(options.query ?? {});
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!path) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    api<T>(path, { query: JSON.parse(queryKey), signal: controller.signal })
      .then((payload) => {
        if (!mounted.current) return;
        setDataState(payload);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (!mounted.current) return;
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        if (cause instanceof ApiClientError) {
          setError(cause.message);
          setFields(cause.fields);
        } else {
          setError("Could not reach the API. Check your connection and retry.");
        }
        setLoading(false);
      });

    return () => controller.abort();
  }, [path, queryKey, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  const setData = useCallback<ResourceState<T>["setData"]>((updater) => {
    setDataState((current) =>
      typeof updater === "function" ? (updater as (value: T | null) => T | null)(current) : updater,
    );
  }, []);

  return { data, loading, error, fields, reload, setData };
}

/** Runs an async action with busy state + consistent error surfacing. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  const run = useCallback(async <T,>(action: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const result = await action();
      return result;
    } catch (cause) {
      if (cause instanceof ApiClientError) {
        setError(cause.message);
        setFields(cause.fields);
      } else {
        setError(cause instanceof Error ? cause.message : "Unexpected error");
      }
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  return { busy, error, fields, run, setError, setFields, reset: () => setError(null) };
}

/** Debounces a fast-changing value (search boxes). */
export function useDebounced<T>(value: T, delay = 260) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
