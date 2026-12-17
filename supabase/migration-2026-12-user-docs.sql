-- Sahra: small lists that follow the account to every device (December 2026).
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run more than once.
--
-- Songs played lately, recent music searches and the IPTV "My list" (renderer/user-docs.js).
-- Until this runs, the app keeps them on each device (it can't read the table and carries on).
-- My list items carry no stream addresses and the IPTV provider only as a short hash, so no IPTV
-- login is ever stored here.
--
-- One row per person and kind: the list as JSON. Each person reads and changes only their own rows.
-- The rows go away with the account (on delete cascade), so delete_my_account() needs no change.

create table if not exists public.user_docs (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind ~ '^[a-z_]{1,40}$'),
  data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 2 * 1024 * 1024),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);
alter table public.user_docs enable row level security;

drop policy if exists "own docs: read" on public.user_docs;
create policy "own docs: read" on public.user_docs
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "own docs: add" on public.user_docs;
create policy "own docs: add" on public.user_docs
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "own docs: change" on public.user_docs;
create policy "own docs: change" on public.user_docs
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own docs: remove" on public.user_docs;
create policy "own docs: remove" on public.user_docs
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.user_docs to authenticated;
