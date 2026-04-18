"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { IsoWeek } from "@/lib/isoWeek";
import type { Member, RosterStore } from "@/types/roster";

const ROW_ID = "default";
const LOCAL_STORAGE_KEY = "taiiku-toban:v1";
const PERSIST_DEBOUNCE_MS = 450;

type DbRow = {
  roster: unknown;
  rotation_anchor_week: unknown;
  rotation_anchor_index: number | null;
};

function parseStore(row: DbRow | null): RosterStore {
  const rosterRaw = row?.roster;
  const roster = Array.isArray(rosterRaw) ? (rosterRaw as Member[]) : [];

  const w = row?.rotation_anchor_week;
  const rotationAnchorWeek =
    w &&
    typeof w === "object" &&
    "isoWeekYear" in w &&
    "isoWeekNumber" in w &&
    typeof (w as IsoWeek).isoWeekYear === "number" &&
    typeof (w as IsoWeek).isoWeekNumber === "number"
      ? (w as IsoWeek)
      : undefined;

  const idx = row?.rotation_anchor_index;
  const rotationAnchorIndex =
    typeof idx === "number" && Number.isFinite(idx) ? idx : undefined;

  return { roster, rotationAnchorWeek, rotationAnchorIndex };
}

function readLocalFallback(): RosterStore | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RosterStore>;
    if (!Array.isArray(parsed.roster)) return null;
    return {
      roster: parsed.roster as Member[],
      rotationAnchorWeek: parsed.rotationAnchorWeek,
      rotationAnchorIndex: parsed.rotationAnchorIndex,
    };
  } catch {
    return null;
  }
}

async function upsertStore(client: SupabaseClient, store: RosterStore) {
  return client.from("roster_state").upsert(
    {
      id: ROW_ID,
      roster: store.roster,
      rotation_anchor_week: store.rotationAnchorWeek ?? null,
      rotation_anchor_index: store.rotationAnchorIndex ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );
}

export function useSupabaseRosterState(): [
  RosterStore,
  (next: RosterStore | ((prev: RosterStore) => RosterStore)) => void,
  { ready: boolean; saving: boolean; error: string | null },
] {
  const [value, setValue] = useState<RosterStore>({ roster: [] });
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clientRef = useRef<SupabaseClient | null>(null);
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<RosterStore | null>(null);
  const migrationAttemptedRef = useRef(false);
  const allowPersistRef = useRef(false);

  const flushPersist = useCallback(async (store: RosterStore) => {
    const client = clientRef.current;
    if (!client) return;

    setSaving(true);
    setError(null);
    const { error: upErr } = await upsertStore(client, store);
    setSaving(false);
    if (upErr) setError(upErr.message);
  }, []);

  const schedulePersist = useCallback(
    (store: RosterStore) => {
      pendingRef.current = store;
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
      persistTimerRef.current = setTimeout(() => {
        persistTimerRef.current = null;
        const next = pendingRef.current;
        pendingRef.current = null;
        if (next) void flushPersist(next);
      }, PERSIST_DEBOUNCE_MS);
    },
    [flushPersist],
  );

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    clientRef.current = client;

    if (!client) {
      setError("Supabase の環境変数（NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY）が未設定です。");
      setReady(true);
      return;
    }

    let cancelled = false;

    (async () => {
      const { data, error: loadErr } = await client
        .from("roster_state")
        .select("roster, rotation_anchor_week, rotation_anchor_index")
        .eq("id", ROW_ID)
        .maybeSingle();

      if (cancelled) return;

      if (loadErr) {
        setError(loadErr.message);
        allowPersistRef.current = true;
        setReady(true);
        return;
      }

      let next = parseStore(data as DbRow | null);

      if (next.roster.length === 0 && !migrationAttemptedRef.current) {
        migrationAttemptedRef.current = true;
        const local = readLocalFallback();
        if (local && local.roster.length > 0) {
          const { error: migErr } = await upsertStore(client, local);
          if (cancelled) return;
          if (migErr) {
            setError(`ローカル名簿の移行に失敗しました: ${migErr.message}`);
            allowPersistRef.current = true;
            setReady(true);
            return;
          }
          next = local;
        }
      }

      setValue(next);
      allowPersistRef.current = true;
      setReady(true);
    })();

    return () => {
      cancelled = true;
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      const pending = pendingRef.current;
      pendingRef.current = null;
      const c = clientRef.current;
      if (pending && c) void upsertStore(c, pending);
    };
  }, []);

  const setStore = useMemo(() => {
    return (next: RosterStore | ((prev: RosterStore) => RosterStore)) => {
      setValue((prev) => {
        const resolved = typeof next === "function" ? (next as (p: RosterStore) => RosterStore)(prev) : next;
        if (clientRef.current && allowPersistRef.current) schedulePersist(resolved);
        return resolved;
      });
    };
  }, [schedulePersist]);

  return [value, setStore, { ready, saving, error }];
}
