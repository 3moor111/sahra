-- Sahra: delete your account from inside the app (Google Play requires it). December 2026.
-- Run once in Supabase (project erqqgeuiyqtvuynozrvn): SQL Editor > New query > paste > Run.
-- Safe to run more than once. Run it BEFORE releasing the app version with "Delete account".
--
-- public.delete_my_account() erases the signed-in person only: their watch history, every friendship
-- they are part of (both directions), their profile and their sign-in (auth.users, which also removes
-- their sessions and Google identity). The foreign keys cascade anyway; the explicit deletes make the
-- order clear and keep working if a cascade is ever changed.
-- It runs as the function owner (security definer) because people cannot delete from auth.users
-- themselves. It takes no arguments: it can only ever delete the caller (auth.uid()).

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  delete from public.watch_history where user_id = uid;
  delete from public.friendships where user_id = uid or friend_id = uid;
  delete from public.profiles where id = uid;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Check (optional, as a signed-in user it would delete them, so don't run it here):
--   select public.delete_my_account();
-- The function should be listed:
select proname, prosecdef from pg_proc where proname = 'delete_my_account';
