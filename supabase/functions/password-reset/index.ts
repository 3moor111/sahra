// Sahra: "Forgot password?" for username accounts (supabase/migration-2026-12-recovery-email.sql).
//
// POST { action: 'send', username }                      -> emails a 6-digit code to the account's
//                                                           recovery email, if it has one
// POST { action: 'reset', username, code, password }     -> sets the new password
//
// The answer to 'send' is the same whether or not the account or its email exists, so nobody can
// use it to find out who has a recovery email. A code lasts 15 minutes and allows 5 tries; a new code
// can be asked for once a minute.
//
// Secrets (Supabase > Edge Functions > Secrets), set by the project owner, never in the code:
//   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM   (any mail service, e.g. Gmail with an app password)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6';

const CODE_MINUTES = 15;
const MAX_TRIES = 5;
const RESEND_SECONDS = 60;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

async function hash(userId: string, code: string) {
  const data = new TextEncoder().encode(`${userId}:${code}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sixDigits() {
  const n = new Uint32Array(1);
  crypto.getRandomValues(n);
  return String(n[0] % 1_000_000).padStart(6, '0');
}

async function userFor(username: unknown) {
  const u = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9_.]{3,20}$/.test(u)) return null;
  const { data } = await db.from('profiles').select('id, display_name').eq('username', u).maybeSingle();
  return data ? { id: data.id as string, name: (data.display_name as string) || u, username: u } : null;
}

async function sendCode(username: unknown, lang: string) {
  const user = await userFor(username);
  if (!user) return;
  const { data: rec } = await db.from('recovery_emails').select('email').eq('user_id', user.id).maybeSingle();
  if (!rec?.email) return;
  const { data: last } = await db.from('password_resets').select('sent_at').eq('user_id', user.id).maybeSingle();
  if (last && Date.now() - new Date(last.sent_at).getTime() < RESEND_SECONDS * 1000) return;
  const code = sixDigits();
  await db.from('password_resets').upsert({
    user_id: user.id, code_hash: await hash(user.id, code), tries: 0,
    expires_at: new Date(Date.now() + CODE_MINUTES * 60_000).toISOString(), sent_at: new Date().toISOString(),
  });
  const ar = lang === 'ar';
  const mail = nodemailer.createTransport({
    host: Deno.env.get('SMTP_HOST'), port: Number(Deno.env.get('SMTP_PORT') || 465),
    secure: Number(Deno.env.get('SMTP_PORT') || 465) === 465,
    auth: { user: Deno.env.get('SMTP_USER'), pass: Deno.env.get('SMTP_PASS') },
  });
  await mail.sendMail({
    from: Deno.env.get('SMTP_FROM') || Deno.env.get('SMTP_USER'),
    to: rec.email,
    subject: ar ? `رمز استعادة كلمة مرور سهرة: ${code}` : `Your Sahra password code: ${code}`,
    text: ar
      ? `مرحباً ${user.name}،\n\nرمز تغيير كلمة مرور حساب ${user.username} في سهرة هو: ${code}\nالرمز صالح لمدة ${CODE_MINUTES} دقيقة.\n\nإذا لم تطلب هذا الرمز فتجاهل الرسالة، وكلمة مرورك كما هي.`
      : `Hi ${user.name},\n\nThe code to change the password of the Sahra account ${user.username} is: ${code}\nIt works for ${CODE_MINUTES} minutes.\n\nIf you didn't ask for it, ignore this email. Your password stays the same.`,
  });
}

async function resetPassword(username: unknown, code: unknown, password: unknown) {
  const pass = String(password || '');
  if (pass.length < 6) return { error: 'short' };
  const user = await userFor(username);
  if (!user) return { error: 'code' };
  const { data: row } = await db.from('password_resets').select('*').eq('user_id', user.id).maybeSingle();
  if (!row || new Date(row.expires_at).getTime() < Date.now() || row.tries >= MAX_TRIES) return { error: 'expired' };
  if ((await hash(user.id, String(code || '').trim())) !== row.code_hash) {
    await db.from('password_resets').update({ tries: row.tries + 1 }).eq('user_id', user.id);
    return { error: 'code' };
  }
  const { error } = await db.auth.admin.updateUserById(user.id, { password: pass });
  if (error) return { error: 'failed' };
  await db.from('password_resets').delete().eq('user_id', user.id);
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'method' }, 405);
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return reply({ error: 'body' }, 400); }
  try {
    if (body.action === 'send') { await sendCode(body.username, String(body.lang || 'en')); return reply({ ok: true }); }
    if (body.action === 'reset') return reply(await resetPassword(body.username, body.code, body.password));
    return reply({ error: 'action' }, 400);
  } catch (e) {
    console.error('password-reset', e);
    return reply({ error: 'failed' }, 500);
  }
});
