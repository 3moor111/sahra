/* Sign in a TV from any phone's browser: the TV's QR code opens https://<server>/tv/<CODE> (renderer/qr-login.js).
 * The person signs in here (Google, or a Sahra username, or a new account), then approves the code, and the TV signs
 * in with a session of its own (supabase/functions/tv-login). This page's own session stays in this tab only. */
'use strict';
// The same project as the app (renderer/config.js); the publishable key is browser-safe.
const URL_ = 'https://erqqgeuiyqtvuynozrvn.supabase.co';
const KEY = 'sb_publishable_ZXAR54oZoKVKZFLGVmTDEw_4ISUCQGC';
const DOMAIN = 'users.sahra.app'; // renderer/account.js: a username is kept as an email address
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const $ = (s) => document.querySelector(s);

const STR = {
  ar: { lead: 'ادخل بحسابك عشان تفتح سهرة على التلفزيون', google: 'المتابعة باستخدام Google', or: 'أو باسم مستخدم', signin: 'دخول', signup: 'حساب جديد',
    user: 'اسم المستخدم (إنجليزي من غير مسافات)', name: 'الاسم اللي هيظهر للناس', pass: 'كلمة المرور (6 حروف على الأقل)', create: 'إنشاء الحساب',
    confirmQ: 'تدخّل التلفزيون ده؟', as: 'هيدخل بحساب', approve: 'أيوه، دخّله', other: 'حساب تاني', warn: 'وافق بس لو الكود ده ظاهر على تلفزيونك انت.',
    done: 'التلفزيون دخل', close: 'تقدر تقفل الصفحة دي', codeLead: 'اكتب الكود اللي ظاهر على التلفزيون', code: 'الكود', next: 'التالي', wait: 'لحظة…', lang: 'English',
    badEmail: 'اكتب اسم مستخدم مش إيميل. لو حسابك بجوجل دوس زرار جوجل.', badUser: 'اسم المستخدم من 3 لـ20: حروف إنجليزي وأرقام و _ و . من غير مسافات.', badPass: 'كلمة المرور 6 حروف على الأقل.',
    badCode: 'الكود 8 حروف وأرقام، زي ABCD-2345.', codeGone: 'الكود ده خلص أو اتستخدم. صوّر الكود الجديد اللي على التلفزيون.', taken: 'الاسم ده متاخد. جرّب غيره.', wrong: 'اسم المستخدم أو كلمة المرور غلط.', failed: 'حصلت مشكلة. اتأكد من النت وحاول تاني.' },
  en: { lead: 'Sign in to open Sahra on your TV', google: 'Continue with Google', or: 'or with a username', signin: 'Sign in', signup: 'New account',
    user: 'Username (English, no spaces)', name: 'Name shown to others', pass: 'Password (at least 6 characters)', create: 'Create account',
    confirmQ: 'Sign this TV in?', as: 'It signs in as', approve: 'Yes, sign it in', other: 'Another account', warn: 'Only approve if this code is on your own TV.',
    done: 'The TV is signed in', close: 'You can close this page', codeLead: 'Type the code shown on the TV', code: 'Code', next: 'Next', wait: 'One moment…', lang: 'عربي',
    badEmail: 'Type a username, not an email. For a Google account use the Google button.', badUser: 'A username is 3 to 20 English letters, numbers, _ or . with no spaces.', badPass: 'The password needs at least 6 characters.',
    badCode: 'The code is 8 letters and numbers, like ABCD-2345.', codeGone: 'This code has run out or was used. Scan the new code on the TV.', taken: 'That username is taken. Try another one.', wrong: 'Wrong username or password.', failed: 'Something went wrong. Check the connection and try again.' },
};
let lang = /^ar/i.test(navigator.language) ? 'ar' : 'en', mode = 'signin', msgKey = '';

const store = window.sessionStorage;
const sb = window.supabase.createClient(URL_, KEY, { auth: { storage: store, persistSession: true, flowType: 'pkce', detectSessionInUrl: true } });

const clean = (s) => { const c = String(s || '').toUpperCase().replace(/[\s-]/g, ''); return c.length === 8 && [...c].every((x) => ALPHABET.includes(x)) ? c : ''; };
// The code is in the address; Google sends the person back to /tv, so it is also kept for this tab.
let code = clean(location.pathname.split('/')[2]);
if (code) store.setItem('tvcode', code); else code = clean(store.getItem('tvcode'));

const say = (key, info) => { msgKey = key; $('#msg').className = info ? 'info' : ''; $('#msg').textContent = key ? STR[lang][key] || key : ''; };
const show = (id) => { for (const v of ['vCode', 'vSign', 'vConfirm', 'vDone']) $('#' + v).hidden = v !== id; say(''); };
function words() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  for (const n of document.querySelectorAll('[data-t]')) n.textContent = STR[lang][n.dataset.t];
  $('#lang').textContent = STR[lang].lang;
  $('#submit').textContent = STR[lang][mode === 'signup' ? 'create' : 'signin'];
  say(msgKey, $('#msg').className === 'info');
}

async function next() {
  if (!code) return show('vCode');
  const { data } = await sb.auth.getSession();
  if (!data.session) return show('vSign');
  const u = data.session.user;
  const { data: p } = await sb.from('profiles').select('display_name, username').eq('id', u.id).maybeSingle();
  $('#who').textContent = p?.display_name || p?.username || u.email;
  $('#code').textContent = code.slice(0, 4) + '-' + code.slice(4);
  show('vConfirm');
}

$('#lang').addEventListener('click', () => { lang = lang === 'ar' ? 'en' : 'ar'; words(); });
for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => {
  mode = b.dataset.mode;
  for (const x of document.querySelectorAll('[data-mode]')) x.classList.toggle('on', x === b);
  $('#nameRow').hidden = mode !== 'signup';
  $('#pass').autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
  say(''); words();
});
$('#codeForm').addEventListener('submit', (e) => {
  e.preventDefault();
  code = clean($('#codeInput').value);
  if (!code) return say('badCode');
  store.setItem('tvcode', code);
  next();
});
$('#google').addEventListener('click', async () => {
  say('wait', true);
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/tv', queryParams: { prompt: 'select_account' } } });
  if (error) say('failed');
});
$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('#user').value.trim().toLowerCase(), pass = $('#pass').value;
  if (name.includes('@')) return say('badEmail');
  if (!/^[a-z0-9_.]{3,20}$/.test(name)) return say('badUser');
  if (pass.length < 6) return say('badPass');
  const btn = $('#submit');
  btn.disabled = true; say('wait', true);
  try {
    const email = `${name}@${DOMAIN}`;
    let r;
    if (mode === 'signup') {
      const { data: taken } = await sb.rpc('username_taken', { u: name });
      if (taken) return say('taken');
      r = await sb.auth.signUp({ email, password: pass, options: { data: { username: name, display_name: $('#name').value.trim() || $('#user').value.trim() } } });
    } else r = await sb.auth.signInWithPassword({ email, password: pass });
    if (r.error || !r.data.session) return say(/invalid login/i.test(r.error?.message) ? 'wrong' : /already registered/i.test(r.error?.message) ? 'taken' : 'failed');
    $('#pass').value = '';
    await next();
  } catch { say('failed'); } finally { btn.disabled = false; }
});
$('#approve').addEventListener('click', async () => {
  const btn = $('#approve');
  btn.disabled = true; say('wait', true);
  const { data, error } = await sb.functions.invoke('tv-login', { body: { action: 'approve', code } });
  btn.disabled = false;
  if (error) return say('failed');
  if (data?.error) { if (data.error !== 'code') return say('failed'); store.removeItem('tvcode'); code = ''; show('vCode'); return say('codeGone'); }
  store.removeItem('tvcode');
  show('vDone');
  sb.auth.signOut({ scope: 'local' }); // this phone's browser keeps nothing
});
$('#other').addEventListener('click', async () => { await sb.auth.signOut({ scope: 'local' }); next(); });

words();
next().catch(() => { show('vSign'); say('failed'); });
