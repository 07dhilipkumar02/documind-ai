"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Minimal data-fetching hook: re-runs when deps change, ignores stale responses. */
export function useAsync<T>(fn: () => Promise<T>, deps: React.DependencyList) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const callId = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);

  /** silent: refresh in the background without flipping `loading` (used for polling). */
  const reload = useCallback(async (silent = false) => {
    const id = ++callId.current;
    if (!silent) setLoading(true);
    try {
      const result = await run();
      if (id === callId.current) {
        setData(result);
        setError(null);
      }
    } catch (err) {
      if (id === callId.current) setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      if (id === callId.current) setLoading(false);
    }
  }, [run]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, loading, reload };
}

export function useDebounced<T>(value: T, ms = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/** Calls `fn` every `ms` while `active` is true (e.g. while documents are still processing). */
export function usePolling(active: boolean, fn: () => void, ms = 2500) {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => fnRef.current(), ms);
    return () => clearInterval(t);
  }, [active, ms]);
}
