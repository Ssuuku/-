"use client";

import { useEffect, useMemo, useState } from "react";

export function useLocalStorageState<T>(
  key: string,
  initialValue: T,
): [T, (next: T | ((prev: T) => T)) => void, { ready: boolean }] {
  const [ready, setReady] = useState(false);
  const [value, setValue] = useState<T>(initialValue);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw != null) setValue(JSON.parse(raw) as T);
    } catch {
      // ignore (bad JSON / blocked storage)
    } finally {
      setReady(true);
    }
  }, [key]);

  const setAndPersist = useMemo(() => {
    return (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        try {
          localStorage.setItem(key, JSON.stringify(resolved));
        } catch {
          // ignore
        }
        return resolved;
      });
    };
  }, [key]);

  return [value, setAndPersist, { ready }];
}

