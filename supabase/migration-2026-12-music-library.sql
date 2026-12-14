-- Sahra: the music library follows the account (December 2026).
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run more than once.
--
-- Liked songs, playlists, saved albums and followed artists made inside Sahra's music player.
-- Until this runs, the app keeps them on each device (it can't read the table and carries on).
-- Once it runs, the first sign-in on each device merges that device's library into the account
-- copy once, so nothing saved before is lost.
--
-- One row per person: the whole library as JSON. Each person reads and changes only their own row.
-- The row goes away with the account (on delete cascade), so delete_my_account() needs no change.

create table if not exists public.music_library (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 4 * 1024 * 1024),
  updated_at timestamptz not null default now()
);
alter table public.music_library enable row level security;

drop policy if exists "own music library: read" on public.music_library;
create policy "own music library: read" on public.music_library
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "own music library: add" on public.music_library;
create policy "own music library: add" on public.music_library
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "own music library: change" on public.music_library;
create policy "own music library: change" on public.music_library
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own music library: remove" on public.music_library;
create policy "own music library: remove" on public.music_library
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.music_library to authenticated;
