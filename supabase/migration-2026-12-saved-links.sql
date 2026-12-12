-- Sahra: saved links follow the account (December 2026).
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run more than once.
--
-- Until this runs, the app keeps saved links on each device as before (it can't read the table and
-- carries on). Once it runs, the first sign-in on each device merges that device's links into the
-- account copy once, so nothing saved before is lost.
--
-- One row per person: the whole list (folders + links) as JSON. Each person reads and changes only
-- their own row. The row goes away with the account (on delete cascade), so delete_my_account()
-- needs no change.

create table if not exists public.saved_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{"folders": [], "links": []}'::jsonb
    check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 512 * 1024),
  updated_at timestamptz not null default now()
);
alter table public.saved_links enable row level security;

drop policy if exists "own saved links: read" on public.saved_links;
create policy "own saved links: read" on public.saved_links
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "own saved links: add" on public.saved_links;
create policy "own saved links: add" on public.saved_links
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "own saved links: change" on public.saved_links;
create policy "own saved links: change" on public.saved_links
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own saved links: remove" on public.saved_links;
create policy "own saved links: remove" on public.saved_links
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.saved_links to authenticated;
