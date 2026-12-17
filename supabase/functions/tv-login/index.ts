// Sahra: sign in on a TV (or any device) by scanning a QR code with a phone that is already signed in
// (renderer/qr-login.js, supabase/migration-2026-12-tv-login.sql).
//
// POST { action: 'start', device }             -> { id, secret, code, expires_at }   (the TV, signed out)
// POST { action: 'poll', id, secret }          -> { approved: false } or { token_hash } once, then the row is gone
// POST { action: 'cancel', id, secret }        -> { ok }
// POST { action: 'approve', code }  + the phone's sign-in (Authorization: Bearer <access token>)
//                                              -> { ok, device }
//
// The TV gets a one-time sign-in token for the account that approved (admin generateLink, no email is sent)
// and signs in with it: a session of its own. A code lasts 5 minutes and can be approved once. Only this
// helper (service role) reads or writes the table; people's own sign-ins can't see it.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase. No other secrets.

import { createClient } from 'npm:@supabase/supabase-js@2';

const MINUTES = 5;
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_OPEN = 2000; // codes waiting at one time, for everyone (stops someone filling the table)

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

async function sha(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function randomCode() {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return [...b].map((x) => ALPHABET[x % 32]).join('');
}
function randomSecret() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const cleanCode = (c: unknown) => String(c || '').toUpperCase().replace(/[\s-]/g, '');

async function start(device: unknown) {
  await db.from('tv_logins').delete().lt('expires_at', new Date().toISOString());
  const { count } = await db.from('tv_logins').select('id', { count: 'exact', head: true });
  if ((count || 0) >= MAX_OPEN) return { error: 'busy' };
  const secret = randomSecret();
  const name = String(device || '').replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 40) || 'TV';
  const expires_at = new Date(Date.now() + MINUTES * 60_000).toISOString();
  for (let i = 0; i < 5; i++) {
    const code = randomCode();
    const { data, error } = await db.from('tv_logins')
      .insert({ code, secret_hash: await sha(secret), device: name, expires_at })
      .select('id').single();
    if (!error && data) return { id: data.id, secret, code, expires_at };
  }
  return { error: 'failed' };
}

async function rowFor(id: unknown, secret: unknown) {
  if (typeof id !== 'string' || typeof secret !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data } = await db.from('tv_logins').select('*').eq('id', id).maybeSingle();
  if (!data || data.secret_hash !== (await sha(secret))) return null;
  return data;
}

async function poll(id: unknown, secret: unknown) {
  const row = await rowFor(id, secret);
  if (!row || new Date(row.expires_at).getTime() < Date.now()) return { error: 'expired' };
  if (!row.user_id) return { approved: false };
  // Approved: one sign-in token for that account, and the code is used up.
  await db.from('tv_logins').delete().eq('id', row.id);
  const { data: u, error: ue } = await db.auth.admin.getUserById(row.user_id);
  if (ue || !u?.user?.email) return { error: 'failed' };
  const { data, error } = await db.auth.admin.generateLink({ type: 'magiclink', email: u.user.email });
  if (error || !data?.properties?.hashed_token) return { error: 'failed' };
  return { token_hash: data.properties.hashed_token };
}

async function cancel(id: unknown, secret: unknown) {
  const row = await rowFor(id, secret);
  if (row) await db.from('tv_logins').delete().eq('id', row.id);
  return { ok: true };
}

async function approve(code: unknown, auth: string | null) {
  const jwt = (auth || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return { error: 'signin' };
  const { data: who, error: we } = await db.auth.getUser(jwt);
  if (we || !who?.user?.id) return { error: 'signin' };
  const c = cleanCode(code);
  if (!/^[2-9A-HJ-NP-Z]{8}$/.test(c)) return { error: 'code' };
  const { data: row } = await db.from('tv_logins').select('id, device, user_id, expires_at').eq('code', c).maybeSingle();
  if (!row || row.user_id || new Date(row.expires_at).getTime() < Date.now()) return { error: 'code' };
  const { data: done } = await db.from('tv_logins')
    .update({ user_id: who.user.id, approved_at: new Date().toISOString() })
    .eq('id', row.id).is('user_id', null).select('id').maybeSingle();
  if (!done) return { error: 'code' };
  return { ok: true, device: row.device };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'method' }, 405);
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return reply({ error: 'body' }, 400); }
  try {
    switch (body.action) {
      case 'start': return reply(await start(body.device));
      case 'poll': return reply(await poll(body.id, body.secret));
      case 'cancel': return reply(await cancel(body.id, body.secret));
      case 'approve': return reply(await approve(body.code, req.headers.get('authorization')));
      default: return reply({ error: 'action' }, 400);
    }
  } catch (e) {
    console.error('tv-login', e);
    return reply({ error: 'failed' }, 500);
  }
});
