"use client";

import { useMemo, useState } from "react";
import { useSupabaseRosterState } from "@/hooks/useSupabaseRosterState";
import { getIsoWeek, isoWeekKey, weeksBetween } from "@/lib/isoWeek";
import type { Member } from "@/types/roster";

function stableSortRoster(roster: Member[]): Member[] {
  return [...roster].sort((a, b) => a.no - b.no || a.name.localeCompare(b.name, "ja"));
}

function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function Home() {
  const [store, setStore, { ready, saving, error: storeError }] = useSupabaseRosterState();

  const [no, setNo] = useState("");
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pickFirstId, setPickFirstId] = useState<string>("");
  const [pickSecondId, setPickSecondId] = useState<string>("");
  const [pickError, setPickError] = useState<string>("");

  const nowWeek = useMemo(() => getIsoWeek(new Date()), []);
  const roster = useMemo(() => stableSortRoster(store.roster ?? []), [store.roster]);

  const anchorWeek = store.rotationAnchorWeek ?? nowWeek;
  const weekOffset = weeksBetween(anchorWeek, nowWeek);
  const anchorIndex = Number.isFinite(store.rotationAnchorIndex)
    ? ((store.rotationAnchorIndex as number) % Math.max(roster.length, 1) + Math.max(roster.length, 1)) %
      Math.max(roster.length, 1)
    : 0;

  const dutyPair = useMemo(() => {
    if (roster.length < 2) return null;
    // Advance by 2 each week to reduce back-to-back duty.
    // (With very small rosters, perfect avoidance may be impossible.)
    const idx =
      ((anchorIndex + weekOffset * 2) % roster.length + roster.length) % roster.length;
    return [roster[idx], roster[(idx + 1) % roster.length]] as const;
  }, [roster, weekOffset, anchorIndex]);

  const canSubmit = (() => {
    const n = Number(no);
    return Number.isFinite(n) && n >= 1 && name.trim().length >= 1;
  })();

  function upsertMember() {
    const n = Number(no);
    const nm = name.trim();
    if (!Number.isFinite(n) || n < 1 || nm.length === 0) return;

    setStore((prev) => {
      const nextRoster = [...(prev.roster ?? [])];
      if (editingId) {
        const i = nextRoster.findIndex((m) => m.id === editingId);
        if (i >= 0) nextRoster[i] = { ...nextRoster[i], no: n, name: nm };
      } else {
        nextRoster.push({ id: makeId(), no: n, name: nm });
      }

      const rotationAnchorWeek =
        prev.rotationAnchorWeek ?? (nextRoster.length >= 2 ? nowWeek : prev.rotationAnchorWeek);
      const rotationAnchorIndex =
        prev.rotationAnchorIndex ?? (nextRoster.length >= 2 ? 0 : prev.rotationAnchorIndex);

      return { ...prev, roster: nextRoster, rotationAnchorWeek, rotationAnchorIndex };
    });

    setNo("");
    setName("");
    setEditingId(null);
  }

  function startEdit(m: Member) {
    setEditingId(m.id);
    setNo(String(m.no));
    setName(m.name);
  }

  function removeMember(id: string) {
    setStore((prev) => {
      const nextRoster = (prev.roster ?? []).filter((m) => m.id !== id);
      return {
        ...prev,
        roster: nextRoster,
        rotationAnchorWeek: nextRoster.length >= 2 ? prev.rotationAnchorWeek : undefined,
        rotationAnchorIndex: nextRoster.length >= 2 ? prev.rotationAnchorIndex : undefined,
      };
    });
    if (editingId === id) {
      setEditingId(null);
      setNo("");
      setName("");
    }
  }

  function resetAnchorToThisWeek() {
    setStore((prev) => ({ ...prev, rotationAnchorWeek: nowWeek }));
  }

  function resetDuty() {
    setStore((prev) => ({
      ...prev,
      rotationAnchorWeek: nowWeek,
      rotationAnchorIndex: 0,
    }));
    setPickFirstId("");
    setPickSecondId("");
    setPickError("");
  }

  const canPick = roster.length >= 2;
  const pickedFirst = roster.find((m) => m.id === pickFirstId) ?? null;
  const pickedSecond = roster.find((m) => m.id === pickSecondId) ?? null;

  function applyPickedDutyPair() {
    setPickError("");
    if (!canPick) return;
    if (!pickFirstId || !pickSecondId) {
      setPickError("2人とも選んでください。");
      return;
    }
    if (pickFirstId === pickSecondId) {
      setPickError("同じ人は選べません。");
      return;
    }

    const i1 = roster.findIndex((m) => m.id === pickFirstId);
    const i2 = roster.findIndex((m) => m.id === pickSecondId);
    if (i1 < 0 || i2 < 0) {
      setPickError("選択が名簿に見つかりません。");
      return;
    }
    const expectedSecond = (i1 + 1) % roster.length;
    if (i2 !== expectedSecond) {
      setPickError("ローテの都合で「2人目」は「1人目の次の人」を選んでください。");
      return;
    }

    setStore((prev) => ({
      ...prev,
      rotationAnchorWeek: nowWeek,
      rotationAnchorIndex: i1,
    }));
  }

  return (
    <div className="min-h-dvh bg-gradient-to-b from-sky-50 via-white to-emerald-50 text-zinc-950">
      <div className="mx-auto w-full max-w-md px-4 pb-10 pt-6">
        <header className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wide text-sky-700">SPORTY UTILITY</p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight">体育当番メーカー</h1>
            {saving ? (
              <p className="mt-1 text-[11px] font-semibold text-zinc-400">保存中…</p>
            ) : null}
          </div>
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-white/70 ring-1 ring-sky-100 shadow-sm">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              className="text-sky-700"
              aria-hidden="true"
            >
              <path
                d="M5 12c0-4.2 3.4-7 7-7s7 2.8 7 7-3.4 7-7 7-7-2.8-7-7Z"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="M12 5v14M5 12h14"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.3"
              />
            </svg>
          </div>
        </header>

        {storeError ? (
          <div
            className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800 ring-1 ring-rose-100"
            role="alert"
          >
            {storeError}
          </div>
        ) : null}

        <section className="mt-5 rounded-3xl bg-white/80 p-4 ring-1 ring-zinc-100 shadow-sm backdrop-blur">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-zinc-500">今週（{isoWeekKey(nowWeek)}）</p>
              <h2 className="mt-1 text-lg font-bold tracking-tight">当番 2人</h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetDuty}
                className="h-9 shrink-0 rounded-full border border-zinc-200 bg-white px-3 text-sm font-semibold text-zinc-700 shadow-sm transition hover:bg-zinc-50 active:bg-zinc-100 disabled:opacity-50"
                disabled={roster.length < 2}
                title="当番の基準を初期化"
              >
                当番リセット
              </button>
              <button
                type="button"
                onClick={resetAnchorToThisWeek}
                className="h-9 shrink-0 rounded-full bg-sky-600 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 active:bg-sky-800 disabled:opacity-50"
                disabled={roster.length < 2}
                title="この週をローテ開始にする"
              >
                開始週にする
              </button>
            </div>
          </div>

          <div className="mt-4 grid gap-3">
            {dutyPair ? (
              dutyPair.map((m, i) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-sky-600 to-emerald-500 px-4 py-3 text-white shadow-sm"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold opacity-90">{i === 0 ? "1人目" : "2人目"}</p>
                    <p className="mt-1 truncate text-lg font-extrabold tracking-tight">{m.name}</p>
                  </div>
                  <div className="rounded-full bg-white/15 px-3 py-1 text-sm font-bold">
                    No.{m.no}
                  </div>
                </div>
              ))
            ) : (
              <div className="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 px-4 py-4">
                <p className="text-sm font-semibold">名簿を2人以上登録すると表示されます。</p>
                <p className="mt-1 text-xs text-zinc-600">まずは下で「出席番号・名前」を追加してください。</p>
              </div>
            )}
          </div>

          <p className="mt-3 text-xs text-zinc-500">
            ローテ基準: {store.rotationAnchorWeek ? isoWeekKey(store.rotationAnchorWeek) : "未設定"}
            {" / "}オフセット: {roster.length >= 2 ? weekOffset : 0}週{" / "}進み: 2人/週
          </p>

          <div className="mt-4 rounded-2xl border border-zinc-200 bg-white px-3 py-3">
            <p className="text-xs font-extrabold tracking-tight text-zinc-700">当番を再設定（バグった時用）</p>
            <p className="mt-1 text-xs text-zinc-500">
              「今週の当番2人」を名簿から選び直します（2人目は1人目の次の人）。
            </p>

            <div className="mt-3 grid grid-cols-12 gap-2">
              <label className="col-span-6">
                <span className="text-xs font-semibold text-zinc-600">1人目</span>
                <select
                  value={pickFirstId}
                  onChange={(e) => {
                    setPickFirstId(e.target.value);
                    setPickError("");
                  }}
                  disabled={!canPick}
                  className="mt-1 h-11 w-full rounded-2xl border border-zinc-200 bg-white px-3 text-sm font-semibold outline-none ring-sky-200 focus:ring-4 disabled:opacity-50"
                >
                  <option value="">選択…</option>
                  {roster.map((m) => (
                    <option key={m.id} value={m.id}>
                      No.{m.no} {m.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="col-span-6">
                <span className="text-xs font-semibold text-zinc-600">2人目</span>
                <select
                  value={pickSecondId}
                  onChange={(e) => {
                    setPickSecondId(e.target.value);
                    setPickError("");
                  }}
                  disabled={!canPick}
                  className="mt-1 h-11 w-full rounded-2xl border border-zinc-200 bg-white px-3 text-sm font-semibold outline-none ring-emerald-200 focus:ring-4 disabled:opacity-50"
                >
                  <option value="">選択…</option>
                  {roster.map((m) => (
                    <option key={m.id} value={m.id}>
                      No.{m.no} {m.name}
                    </option>
                  ))}
                </select>
              </label>

              <div className="col-span-12 flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={applyPickedDutyPair}
                  disabled={!canPick}
                  className="h-11 flex-1 rounded-2xl bg-emerald-600 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-50"
                >
                  今週の当番に設定
                </button>
                <div className="text-right text-[11px] font-semibold text-zinc-500">
                  {pickedFirst && pickedSecond ? (
                    <span>
                      {pickedFirst.name} → {pickedSecond.name}
                    </span>
                  ) : (
                    <span>プレビュー</span>
                  )}
                </div>
              </div>

              {pickError ? (
                <div className="col-span-12 rounded-2xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-100">
                  {pickError}
                </div>
              ) : null}

              {roster.length > 0 && roster.length < 4 ? (
                <div className="col-span-12 rounded-2xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 ring-1 ring-amber-100">
                  名簿が少人数（{roster.length}人）だと、2人/週で進めても「連続で当番」を完全には避けられない場合があります。
                </div>
              ) : null}
            </div>
          </div>
        </section>

        <section className="mt-5 rounded-3xl bg-white/80 p-4 ring-1 ring-zinc-100 shadow-sm backdrop-blur">
          <h2 className="text-lg font-bold tracking-tight">名簿</h2>
          <p className="mt-1 text-xs text-zinc-600">
            Supabase に保存されます。端末をまたいでも同じ名簿を共有できます。
          </p>

          <div className="mt-4 grid grid-cols-12 gap-2">
            <label className="col-span-4">
              <span className="text-xs font-semibold text-zinc-600">出席番号</span>
              <input
                inputMode="numeric"
                value={no}
                onChange={(e) => setNo(e.target.value)}
                placeholder="例: 12"
                className="mt-1 h-11 w-full rounded-2xl border border-zinc-200 bg-white px-3 text-sm font-semibold outline-none ring-sky-200 focus:ring-4"
              />
            </label>
            <label className="col-span-8">
              <span className="text-xs font-semibold text-zinc-600">名前</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例: 山田 太郎"
                className="mt-1 h-11 w-full rounded-2xl border border-zinc-200 bg-white px-3 text-sm font-semibold outline-none ring-emerald-200 focus:ring-4"
              />
            </label>

            <div className="col-span-12 flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={upsertMember}
                disabled={!canSubmit}
                className="h-11 flex-1 rounded-2xl bg-zinc-950 text-sm font-bold text-white shadow-sm transition hover:bg-zinc-900 active:bg-black disabled:opacity-40"
              >
                {editingId ? "更新" : "追加"}
              </button>
              {editingId ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setNo("");
                    setName("");
                  }}
                  className="h-11 rounded-2xl border border-zinc-200 bg-white px-4 text-sm font-bold text-zinc-700 hover:bg-zinc-50"
                >
                  取消
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-4">
            {!ready ? (
              <p className="text-sm text-zinc-500">読み込み中…</p>
            ) : roster.length === 0 ? (
              <p className="text-sm text-zinc-500">まだ誰も登録されていません。</p>
            ) : (
              <ul className="grid gap-2">
                {roster.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold tracking-tight">{m.name}</p>
                      <p className="text-xs font-semibold text-zinc-500">No.{m.no}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEdit(m)}
                        className="h-9 rounded-full bg-sky-50 px-3 text-xs font-extrabold text-sky-700 ring-1 ring-sky-100 hover:bg-sky-100"
                      >
                        編集
                      </button>
                      <button
                        type="button"
                        onClick={() => removeMember(m.id)}
                        className="h-9 rounded-full bg-rose-50 px-3 text-xs font-extrabold text-rose-700 ring-1 ring-rose-100 hover:bg-rose-100"
                        aria-label={`${m.name}を削除`}
                      >
                        削除
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <footer className="mt-6 text-center text-xs text-zinc-500">
          <p>Tips: 「開始週にする」で当番の並びを調整できます。</p>
        </footer>
      </div>
    </div>
  );
}
