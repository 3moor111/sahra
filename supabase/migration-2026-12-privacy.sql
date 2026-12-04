-- Sahra privacy update (December 2026). Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run more than once. Run it BEFORE releasing the app version that uses private invites.
--
-- 1. Profiles are no longer readable without signing in. Sign-up still checks a username through
--    username_taken(), which answers only yes/no.
-- 2. Invites and friend requests travel on a private channel per person (sahra-inbox-<user id>):
--    only that person can read it, and only people on their friends list (or with a request
--    between them) can write to it. Before, anyone could read or forge them.

-- ---------- 1. Profiles: signed-in people only ----------
drop policy if exists "profiles are readable" on public.profiles;
create policy "profiles are readable" on public.profiles
  for select to authenticated using (true);
revoke select on public.profiles from anon;
grant select on public.profiles to authenticated;

create or replace function public.username_taken(u text)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (select 1 from public.profiles where username = lower(trim(u)));
$$;
revoke all on function public.username_taken(text) from public;
grant execute on function public.username_taken(text) to anon, authenticated;

-- ---------- 2. Private inboxes (Realtime Authorization) ----------
-- Read: only your own inbox.
drop policy if exists "sahra read own inbox" on realtime.messages;
create policy "sahra read own inbox" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and realtime.topic() = 'sahra-inbox-' || (select auth.uid())::text
  );

-- Write: someone's inbox, only if a friendship row (pending or accepted) links you.
drop policy if exists "sahra write to friends inbox" on realtime.messages;
create policy "sahra write to friends inbox" on realtime.messages
  for insert to authenticated
  with check (
    realtime.messages.extension = 'broadcast'
    and realtime.topic() like 'sahra-inbox-%'
    and exists (
      select 1 from public.friendships f
      where (f.user_id = (select auth.uid()) and f.friend_id::text = substring(realtime.topic() from 13))
         or (f.friend_id = (select auth.uid()) and f.user_id::text = substring(realtime.topic() from 13))
    )
  );
