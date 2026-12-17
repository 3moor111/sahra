// Temporary (removed before merge): QR sign-in in the real Sahra app on GitHub's machines.
// The tv-login helper is not on the server yet, so its answers are played by a stand-in here.
// The phone's camera is Chromium's pretend camera, showing a QR code made with the same library.
// Run: xvfb-run electron .github/ui-check/qr-ui.js
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const out = (line) => { try { fs.appendFileSync('qr-out.txt', line + '\n'); } catch {} };
const log = (...a) => out(['QR', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))].join(' '));
process.on('uncaughtException', (e) => log('crash', String(e.stack || e)));
app.on('web-contents-created', (_e, wc) => wc.on('console-message', (...args) => {
  const d = args[0] && args[0].message !== undefined ? args[0] : { message: args[2], level: args[1] };
  if (/error|uncaught/i.test(String(d.message)) || String(d.level) === '3' || d.level === 'error') log('console', String(d.message).slice(0, 200));
}));

// A pretend camera picture: the QR code of sahra://tv/K7PM3QXZ on a grey wall (one Y4M frame, played on a loop).
const CODE = 'K7PM3QXZ';
{
  const qrcode = require('qrcode-generator');
  const q = qrcode(0, 'M'); q.addData('sahra://tv/' + CODE); q.make();
  const n = q.getModuleCount(), W = 640, H = 480, s = 9, pad = 4, side = (n + pad * 2) * s;
  const x0 = Math.round((W - side) / 2), y0 = Math.round((H - side) / 2);
  const Y = Buffer.alloc(W * H, 120);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const r = Math.floor(y / s) - pad, c = Math.floor(x / s) - pad;
    const dark = r >= 0 && c >= 0 && r < n && c < n && q.isDark(r, c);
    Y[(y0 + y) * W + x0 + x] = dark ? 16 : 235;
  }
  const UV = Buffer.alloc((W / 2) * (H / 2), 128);
  const file = path.join(process.cwd(), 'qr-cam.y4m');
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F15:1 Ip A1:1 C420jpeg\nFRAME\n`), Y, UV, UV]));
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
  app.commandLine.appendSwitch('use-file-for-fake-video-capture', file);
}
require('../../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let W;
const shot = async (name) => {
  try {
    const cap = await W.webContents.capturePage();
    const img = cap.resize({ width: Math.min(900, cap.getSize().width) }).toJPEG(60).toString('base64');
    for (let i = 0; i < img.length; i += 3000) out(`IMG qr-${name} ${String(i / 3000).padStart(4, '0')} ${img.slice(i, i + 3000)}`);
  } catch (e) { log('shot failed', name, String(e)); }
};
const js = (code) => W.webContents.executeJavaScript(code).catch((e) => 'ERR ' + String(e && e.message || e));
const step = async (name, code, wait = 0) => { const r = await js(code); log(name, r); if (wait) await sleep(wait); return r; };

// The stand-in helper: start, poll (scanned, then the token once the phone approves), approve, cancel.
const STANDIN = `(() => {
  window.__qr = { calls: [], approved: false, gone: false, signedInWith: null };
  Object.defineProperty(Account, 'configured', { get: () => true, configurable: true });
  Account.sb = { functions: { invoke: async (name, { body }) => {
    __qr.calls.push(body.action);
    await new Promise((r) => setTimeout(r, 150));
    if (name !== 'tv-login') return { error: { name: 'FunctionsHttpError', message: 'not found' } };
    if (body.action === 'start') return { data: { id: 't1', secret: 'sec', code: '${CODE}', expires_at: new Date(Date.now() + 300000).toISOString() } };
    if (body.action === 'approve') { if (body.code !== '${CODE}' || __qr.approved) return { data: { error: 'code' } }; __qr.approved = true; return { data: { ok: true, device: 'Android TV' } }; }
    if (body.action === 'poll') { if (__qr.gone) return { data: { error: 'expired' } }; if (__qr.approved) { __qr.gone = true; return { data: { token_hash: 'th-123' } }; } return { data: { approved: false, scanned: false } }; }
    return { data: { ok: true } };
  } } };
  Account.signInWithToken = async (h) => { __qr.signedInWith = h; Account.user = { id: 'u1' }; };
  return [typeof QrLogin, typeof window.qrcode, typeof window.jsQR, typeof BarcodeDetector].join(' ');
})()`;

app.whenReady().then(async () => {
  for (let i = 0; i < 60 && !(W = BrowserWindow.getAllWindows()[0]); i++) await sleep(500);
  if (!W) { log('no window'); return app.exit(1); }
  W.setMinimumSize(320, 480); W.setSize(1400, 860);
  if (W.webContents.isLoading()) await new Promise((r) => W.webContents.once('did-finish-load', r));
  await sleep(6000);
  await step('setup', `(() => { settings.set({ lang: 'ar', name: 'Omar' }); applyI18n(); return App.screen; })()`, 800);
  await step('stand-in (QrLogin qrcode jsQR BarcodeDetector)', STANDIN);

  // 1. The TV: signed out, the sign-in page opens straight on the QR code.
  await step('tv auth', `(async () => { document.documentElement.classList.add('tv'); Account.user = null; App.go('menu', { replace: true }); await new Promise((r) => setTimeout(r, 600)); App.go('auth', { replace: true }); await new Promise((r) => setTimeout(r, 1500));
    const box = document.querySelector('#authQrBox'); const svg = box.querySelector('.qr-code svg');
    return JSON.stringify({ screen: App.screen, open: !box.classList.contains('hidden'), formHidden: document.querySelector('#authForm').classList.contains('hidden'), svg: !!svg, code: box.querySelector('.qr-text')?.textContent, msg: box.querySelector('.form-msg')?.textContent, calls: __qr.calls }); })()`);
  await shot('tv-ar');
  // The QR code on the screen reads back with jsQR (the same reader the phone uses without BarcodeDetector).
  await step('tv qr reads back', `(async () => { const svg = document.querySelector('#authQrBox .qr-code svg'); const img = new Image(); img.src = 'data:image/svg+xml;base64,' + btoa(svg.outerHTML); await img.decode(); const c = document.createElement('canvas'); c.width = c.height = 400; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 400, 400); const r = jsQR(x.getImageData(0, 0, 400, 400).data, 400, 400); return r ? r.data : 'not read'; })()`);

  // 2. The phone: Settings > Your account > Sign in a TV; the camera sees the TV's code.
  await step('scan', `(async () => { Account.user = { id: 'phone' }; QrLogin.scan(); for (let k = 0; k < 40 && !document.querySelector('.qr-modal .qr-text'); k++) await new Promise((r) => setTimeout(r, 250));
    const m = document.querySelector('.qr-modal'); return JSON.stringify({ open: !!m, confirm: m?.querySelector('.qr-text')?.textContent, text: m?.innerText.replace(/\\s+/g, ' ').slice(0, 200) }); })()`);
  await shot('phone-confirm');
  await step('approve', `(async () => { const b = [...document.querySelectorAll('.qr-modal button')].find((x) => x.classList.contains('btn-primary')); b.click(); await new Promise((r) => setTimeout(r, 1200)); return JSON.stringify({ approved: __qr.approved, text: document.querySelector('.qr-modal')?.innerText.replace(/\\s+/g, ' ').slice(0, 200) }); })()`);
  await shot('phone-done');
  await step('close scanner', `(() => { QrLogin.closeScanner(); Account.user = null; return !!document.querySelector('.qr-modal'); })()`);
  // 3. The TV's next ask brings the sign-in token; Sahra moves on to the home screen.
  await step('tv signed in', `(async () => { for (let k = 0; k < 30 && App.screen === 'auth'; k++) await new Promise((r) => setTimeout(r, 300)); return JSON.stringify({ screen: App.screen, token: __qr.signedInWith, calls: __qr.calls }); })()`);

  // The scanner on a phone-sized window, with the camera picture (reading held back for the picture).
  W.setSize(420, 860); await sleep(800);
  await step('camera view', `(async () => { Account.user = { id: 'phone' }; const keep = window.jsQR; window.jsQR = null; QrLogin.scan(); await new Promise((r) => setTimeout(r, 2500)); const v = document.querySelector('.qr-modal .qr-video'); const r = JSON.stringify({ w: v?.videoWidth, h: v?.videoHeight, playing: v && !v.paused }); window.__keepJsQR = keep; return r; })()`);
  await shot('phone-camera-ar');
  await step('camera reads', `(async () => { window.jsQR = window.__keepJsQR; for (let k = 0; k < 20 && !document.querySelector('.qr-modal .qr-text'); k++) await new Promise((r) => setTimeout(r, 250)); const t = document.querySelector('.qr-modal .qr-text')?.textContent; QrLogin.closeScanner(); Account.user = null; return t; })()`);
  // 4. Typing the code when the camera can't be used (blocked), on a phone-sized window, in English.
  W.setSize(420, 860); await sleep(800);
  await step('typed', `(async () => { settings.set({ lang: 'en' }); applyI18n(); Account.user = { id: 'phone' }; __qr.approved = false; __qr.gone = false;
    const real = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }); };
    QrLogin.scan(); await new Promise((r) => setTimeout(r, 800)); navigator.mediaDevices.getUserMedia = real;
    const note = document.querySelector('.qr-modal .qr-note')?.textContent; const camHidden = document.querySelector('.qr-modal .qr-cam')?.classList.contains('hidden');
    const i = document.querySelector('.qr-modal .qr-input'); i.value = 'k7pm-3qxz'; i.form.requestSubmit(); await new Promise((r) => setTimeout(r, 400));
    return JSON.stringify({ note, camHidden, confirm: document.querySelector('.qr-modal .qr-text')?.textContent }); })()`);
  await shot('phone-typed-en');
  await step('bad code', `(async () => { const real = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = async () => { throw Object.assign(new Error('no'), { name: 'NotFoundError' }); }; QrLogin.scan(); navigator.mediaDevices.getUserMedia = real; await new Promise((r) => setTimeout(r, 300)); const i = document.querySelector('.qr-modal .qr-input'); i.value = 'hello'; i.form.requestSubmit(); await new Promise((r) => setTimeout(r, 200)); const t = document.querySelector('.qr-modal .form-msg')?.textContent; const note = document.querySelector('.qr-modal .qr-note')?.textContent; return JSON.stringify({ t, note }); })()`);
  await shot('phone-badcode-en');
  await js('QrLogin.closeScanner()');

  // 5. A computer (not a TV): the sign-in page shows the QR button; pressing it shows the code; Back returns.
  W.setSize(1200, 860); await sleep(600);
  await step('desktop auth', `(async () => { document.documentElement.classList.remove('tv'); Account.user = null; __qr.gone = false; __qr.approved = false; App.go('menu', { replace: true }); await new Promise((r) => setTimeout(r, 600)); App.go('auth', { replace: true }); await new Promise((r) => setTimeout(r, 900));
    return JSON.stringify({ qrOpen: !document.querySelector('#authQrBox').classList.contains('hidden'), btn: document.querySelector('#authQr').innerText.trim() }); })()`);
  await shot('desktop-auth-en');
  await step('desktop qr', `(async () => { document.querySelector('#authQr').click(); await new Promise((r) => setTimeout(r, 900)); return JSON.stringify({ open: !document.querySelector('#authQrBox').classList.contains('hidden'), code: document.querySelector('#authQrBox .qr-text')?.textContent }); })()`);
  await shot('desktop-qr-en');
  await step('desktop back', `(async () => { const before = __qr.calls.length; document.querySelector('#authQrBack').click(); await new Promise((r) => setTimeout(r, 600)); return JSON.stringify({ formShown: !document.querySelector('#authForm').classList.contains('hidden'), cancelSent: __qr.calls.slice(before) }); })()`);

  // 6. The row in Settings > Your account.
  await step('settings row', `(() => { const b = document.querySelector('#accQrBtn'); return b ? b.innerText.replace(/\\s+/g, ' ').trim() : 'missing'; })()`);
  // 7. Not set up on the server: the TV says so instead of spinning.
  await step('not ready', `(async () => { Account.sb = { functions: { invoke: async () => ({ error: Object.assign(new Error('Function not found'), { name: 'FunctionsHttpError', context: { json: async () => ({}) } }) }) } }; document.documentElement.classList.add('tv'); App.go('menu', { replace: true }); await new Promise((r) => setTimeout(r, 500)); settings.set({ lang: 'ar' }); applyI18n(); App.go('auth', { replace: true }); await new Promise((r) => setTimeout(r, 1200)); return document.querySelector('#authQrBox .form-msg')?.textContent; })()`);
  await shot('tv-not-ready');
  log('done');
  app.exit(0);
});
