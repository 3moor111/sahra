-- Sahra: recovery email for forgotten passwords (December 2026).
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run more than once.
-- Then deploy the edge function in supabase/functions/password-reset (see its README).
--
-- Sahra accounts sign in with a username (the sign-in email is made up from it), so a reset email
-- has nowhere to go. People can add a real email in Settings > Account; "Forgot password?" sends a
-- 6-digit code to it, and the code sets a new password.
--
-- recovery_emails: each person reads and changes only their own row.
-- password_resets: the codes (hashed). No policies: only the edge function (service role) reads it.
-- Both rows go away with the account (on delete cascade), so delete_my_account() needs no change.

create table if not exists public.recovery_emails (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null check (email ~* '^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,24}$'),
  updated_at timestamptz not null default now()
);
alter table public.recovery_emails enable row level security;

drop policy if exists "own recovery email: read" on public.recovery_emails;
create policy "own recovery email: read" on public.recovery_emails
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "own recovery email: add" on public.recovery_emails;
create policy "own recovery email: add" on public.recovery_emails
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "own recovery email: change" on public.recovery_emails;
create policy "own recovery email: change" on public.recovery_emails
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own recovery email: remove" on public.recovery_emails;
create policy "own recovery email: remove" on public.recovery_emails
  for delete to authenticated using (user_id = auth.uid());

create table if not exists public.password_resets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  tries int not null default 0,
  sent_at timestamptz not null default now()
);
alter table public.password_resets enable row level security;
-- (no policies on purpose)

-- Check: both tables should be listed with row level security on.
select relname, relrowsecurity from pg_class where relname in ('recovery_emails', 'password_resets');
