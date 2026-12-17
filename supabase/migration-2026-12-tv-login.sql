-- Sahra: sign in on a TV with a QR code (supabase/functions/tv-login, renderer/qr-login.js).
-- One row per code shown on a TV, for 5 minutes. Only the tv-login helper (service role) reads or
-- writes it: row security is on and there are no policies, so people's own sign-ins see nothing.

create table if not exists public.tv_logins (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[2-9A-HJ-NP-Z]{8}$'),
  secret_hash text not null,
  device text not null default 'TV',
  user_id uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  expires_at timestamptz not null
);
create index if not exists tv_logins_expires on public.tv_logins (expires_at);

alter table public.tv_logins enable row level security;
revoke all on public.tv_logins from anon, authenticated;
-- This project gives new tables no access by default, so the helper's own role is let in by name.
grant select, insert, update, delete on public.tv_logins to service_role;
