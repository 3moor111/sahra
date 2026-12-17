# tv-login

Sign in on a TV by scanning a QR code with a phone that is already signed in to Sahra
(renderer/qr-login.js). The TV shows a short code; the phone approves it; the TV gets a one-time
sign-in token for that account (no email is sent) and has a session of its own.

Setup, once:

1. Run `supabase/migration-2026-12-tv-login.sql` (the `tv_logins` table; only this helper can read it).
2. Deploy this function with JWT verification off (`supabase functions deploy tv-login --no-verify-jwt`).
   The TV is signed out and the app's publishable key isn't a JWT; the function checks the phone's
   sign-in itself for `approve`, and the TV's secret for `poll`.

No secrets to add. Until both steps are done, the app says that QR sign-in isn't set up yet.
