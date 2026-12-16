-- Sahra: the yearly recap ("سهرتك") follows the account (December 2026).
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run more than once.
--
-- One row per person, per day, per thing watched or heard: how many seconds and how many plays.
-- cat is what it was: movie, series, live, platform, youtube, music, video; plus three helper kinds
-- that the recap reads for its own pages: hour (item '0'..'23', time of day), room (item = room code)
-- and people (item = a friend's name in a room).
-- Until this runs, the app keeps the record on each device and shows the recap from there.
-- Each person reads, adds to and deletes only their own rows. The rows go with the account (on delete cascade).

create table if not exists public.activity_daily (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  cat text not null check (cat in ('movie', 'series', 'live', 'platform', 'youtube', 'music', 'video', 'hour', 'room', 'people')),
  item text not null check (char_length(item) between 1 and 200),
  title text not null default '' check (char_length(title) <= 200),
  meta jsonb not null default '{}'::jsonb check (jsonb_typeof(meta) = 'object' and pg_column_size(meta) < 2048),
  sec integer not null default 0 check (sec >= 0),
  plays integer not null default 0 check (plays >= 0),
  primary key (user_id, day, cat, item)
);
alter table public.activity_daily enable row level security;

drop policy if exists "own activity: read" on public.activity_daily;
create policy "own activity: read" on public.activity_daily
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "own activity: remove" on public.activity_daily;
create policy "own activity: remove" on public.activity_daily
  for delete to authenticated using (user_id = (select auth.uid()));
-- Rows are only added through sahra_add_activity below (no insert or update grant), which adds to the
-- day's totals and always writes the caller's own user id.

grant select, delete on public.activity_daily to authenticated;
create index if not exists activity_daily_user_day on public.activity_daily (user_id, day);

-- Adds a batch of { d, c, i, t, m, s, p } (day, cat, item, title, meta, seconds, plays) to the caller's rows.
-- Seconds and plays are added to what the day already has; title and meta take the newest.
-- A batch is at most 500 rows, a row adds at most one day of seconds and 500 plays, and only days from
-- 400 days ago to tomorrow are taken, so a broken or tampered app can't fill the table.
create or replace function public.sahra_add_activity(rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  n integer;
begin
  if me is null then raise exception 'not signed in'; end if;
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 500 then raise exception 'bad batch'; end if;
  insert into public.activity_daily as a (user_id, day, cat, item, title, meta, sec, plays)
  select me, (r->>'d')::date, r->>'c', left(r->>'i', 200), left(coalesce(r->>'t', ''), 200),
         case when jsonb_typeof(r->'m') = 'object' and pg_column_size(r->'m') < 2048 then r->'m' else '{}'::jsonb end,
         least(greatest(coalesce((r->>'s')::integer, 0), 0), 86400),
         least(greatest(coalesce((r->>'p')::integer, 0), 0), 500)
  from jsonb_array_elements(rows) r
  where (r->>'d')::date between current_date - 400 and current_date + 1
    and r->>'c' in ('movie', 'series', 'live', 'platform', 'youtube', 'music', 'video', 'hour', 'room', 'people')
    and char_length(coalesce(r->>'i', '')) between 1 and 200
  on conflict (user_id, day, cat, item) do update set
    sec = least(a.sec + excluded.sec, 2000000000),
    plays = least(a.plays + excluded.plays, 1000000),
    title = case when excluded.title <> '' then excluded.title else a.title end,
    meta = case when pg_column_size(a.meta || excluded.meta) < 2048 then a.meta || excluded.meta else excluded.meta end;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.sahra_add_activity(jsonb) from public, anon;
grant execute on function public.sahra_add_activity(jsonb) to authenticated;
