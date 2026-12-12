# password-reset

"Forgot password?" for Sahra's username accounts. People add a recovery email in
Settings > Account; this function emails them a 6-digit code and sets the new password.

Setup, once, by the project owner:

1. Run `supabase/migration-2026-12-recovery-email.sql` in the SQL Editor.
2. Deploy this function with JWT verification off (`supabase functions deploy password-reset --no-verify-jwt`,
   or untick "Verify JWT" in the dashboard). People use it while signed out, and the app's publishable key
   isn't a JWT; the function checks everything itself (one code a minute, 5 tries, 15 minutes).
3. Add the mail secrets (Edge Functions > Secrets). Any mail service works. With Gmail:
   turn on 2-step verification, make an app password, then
   - `SMTP_HOST` = `smtp.gmail.com`
   - `SMTP_PORT` = `465`
   - `SMTP_USER` = the Gmail address
   - `SMTP_PASS` = the app password
   - `SMTP_FROM` = `Sahra <the Gmail address>`

Never put these values in the code or in a commit.

Until all three steps are done, the app's "Forgot password?" says that recovery isn't set up yet.
