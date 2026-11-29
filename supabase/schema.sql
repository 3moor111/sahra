-- Sahra accounts: profiles, friends and watch history.
-- Row-level security: everyone signed in can see public profile info (username, name, colour);
-- only you can change your profile, your friend requests and your history.

-- ---------- Profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_.]{3,20}$'),
  display_name text check (char_length(display_name) <= 32),
  color text not null default '#E0322A' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

drop policy if exists "profiles are readable" on public.profiles;
create policy "profiles are readable" on public.profiles
  for select to anon, authenticated using (true);

drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

grant select on public.profiles to anon, authenticated;
grant update (display_name, color) on public.profiles to authenticated;

-- Create the profile when someone signs up (username/name/colour come from sign-up metadata).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username, display_name, color)
  values (
    new.id,
    lower(new.raw_user_meta_data ->> 'username'),
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), new.raw_user_meta_data ->> 'username'),
    coalesce(nullif(new.raw_user_meta_data ->> 'color', ''), '#E0322A')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Friends ----------
create table if not exists public.friendships (
  user_id uuid not null references public.profiles (id) on delete cascade,   -- who asked
  friend_id uuid not null references public.profiles (id) on delete cascade, -- who was asked
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);
alter table public.friendships enable row level security;

drop policy if exists "see own friendships" on public.friendships;
create policy "see own friendships" on public.friendships
  for select to authenticated using ((select auth.uid()) in (user_id, friend_id));

drop policy if exists "send friend request" on public.friendships;
create policy "send friend request" on public.friendships
  for insert to authenticated with check ((select auth.uid()) = user_id and status = 'pending');

drop policy if exists "accept friend request" on public.friendships;
create policy "accept friend request" on public.friendships
  for update to authenticated using ((select auth.uid()) = friend_id) with check ((select auth.uid()) = friend_id and status = 'accepted');

drop policy if exists "remove friendship" on public.friendships;
create policy "remove friendship" on public.friendships
  for delete to authenticated using ((select auth.uid()) in (user_id, friend_id));

grant select, insert, delete on public.friendships to authenticated;
grant update (status) on public.friendships to authenticated;

-- ---------- Watch history ("continue watching") ----------
create table if not exists public.watch_history (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null check (char_length(key) <= 500),
  kind text not null,
  title text not null check (char_length(title) <= 300),
  source jsonb not null default '{}'::jsonb,
  position integer not null default 0,
  duration integer,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.watch_history enable row level security;

drop policy if exists "own history" on public.watch_history;
create policy "own history" on public.watch_history
  for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.watch_history to authenticated;
create index if not exists watch_history_recent on public.watch_history (user_id, updated_at desc);
