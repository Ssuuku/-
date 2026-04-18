-- Run this in Supabase Dashboard → SQL Editor → New query → Run
-- 名簿と当番ローテの基準を1行で保持します（id = default）

create table if not exists public.roster_state (
  id text primary key default 'default',
  roster jsonb not null default '[]'::jsonb,
  rotation_anchor_week jsonb,
  rotation_anchor_index integer,
  updated_at timestamptz not null default now()
);

comment on table public.roster_state is '体育当番アプリの名簿とローテ基準（共有1件想定）';

alter table public.roster_state enable row level security;

-- 匿名キーで読み書き可能（anon キーはクライアントに埋め込まれるため、事実上パブリック）
-- 本番で名簿を守りたい場合は Auth や Edge Functions + service_role に移行してください

create policy "roster_state_select"
  on public.roster_state for select
  to anon, authenticated
  using (true);

create policy "roster_state_insert"
  on public.roster_state for insert
  to anon, authenticated
  with check (true);

create policy "roster_state_update"
  on public.roster_state for update
  to anon, authenticated
  using (true)
  with check (true);

grant select, insert, update, delete on public.roster_state to anon, authenticated;
