// Temporary (removed before merge): the room link and room password in the real Sahra app and the browser page,
// against a room server started here. Run: xvfb-run electron .github/ui-check/room-ui.js
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { app, BrowserWindow } = require('electron');
const out = (line) => { try { fs.appendFileSync('room-out.txt', line + '\n'); } catch {} };
const log = (...a) => out(['ROOM', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))].join(' '));
process.on('uncaughtException', (e) => log('crash', String(e.stack || e)));
app.on('web-contents-created', (_e, wc) => wc.on('console-message', (...args) => {
  const d = args[0] && args[0].message !== undefined ? args[0] : { message: args[2], level: args[1] };
  if (/error|uncaught/i.test(String(d.message)) || String(d.level) === '3' || d.level === 'error') log('console', String(d.message).slice(0, 300));
}));

const PORT = 8790;
const srv = spawn(process.execPath, [path.join(__dirname, '..', '..', 'server', 'server.js')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PORT: String(PORT) }, stdio: 'ignore' });
app.on('quit', () => srv.kill());
require('../../main.js');

const WS = require('ws');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** A pretend second person, straight to the room server. */
function person() {
  const ws = new WS('ws://127.0.0.1:' + PORT); const q = [];
  ws.on('message', (m) => q.push(JSON.parse(m)));
  const next = async (types, ms = 5000) => { for (let i = 0; i < ms / 50; i++) { const k = q.findIndex((x) => types.includes(x.type)); if (k >= 0) return q.splice(k, 1)[0]; await sleep(50); } return null; };
  return { ws, q, next, send: (o) => ws.send(JSON.stringify(o)), open: new Promise((r) => ws.on('open', r)) };
}
let W;
const shot = async (win, name) => {
  try {
    const cap = await win.webContents.capturePage();
    const img = cap.resize({ width: Math.min(1000, cap.getSize().width) }).toJPEG(55).toString('base64');
    for (let i = 0; i < img.length; i += 3000) out(`IMG room-${name} ${String(i / 3000).padStart(4, '0')} ${img.slice(i, i + 3000)}`);
  } catch (e) { log('shot failed', name, String(e)); }
};
const js = (code, win = W) => win.webContents.executeJavaScript(code).catch((e) => 'ERR ' + String(e && e.message || e));
const step = async (name, code, wait = 0) => { const r = await js(code); log(name, r); if (wait) await sleep(wait); return r; };
const STATE = `JSON.stringify({ screen: App.screen, inRoom: Room.inRoom, code: Room.code, password: Room.password, link: Room.inviteLink, modal: !!document.querySelector('.room-pw-modal'), err: (document.querySelector('#roomError') || {}).textContent })`;

app.whenReady().then(async () => {
  for (let i = 0; i < 60 && !(W = BrowserWindow.getAllWindows()[0]); i++) await sleep(500);
  if (!W) { log('no window'); return app.exit(1); }
  W.setSize(1400, 900);
  if (W.webContents.isLoading()) await new Promise((r) => W.webContents.once('did-finish-load', r));
  await sleep(5000);
  await step('setup', `(() => { settings.set({ lang: 'ar', server: 'ws://127.0.0.1:${PORT}', name: 'Omar' }); applyI18n(); App.go('menu'); return App.screen; })()`, 1500);

  // 1. Omar makes a room and gives it a password from the room panel
  await step('create', `(async () => { await App.ensureRoom(); App.toggleDrawer(true); return Room.code; })()`, 1500);
  await step('set password', `(async () => { document.querySelector('#roomPw').value = 'سهرة 1'; document.querySelector('#pwRow').requestSubmit(); await new Promise((r) => setTimeout(r, 1500)); return ${STATE}; })()`);
  await shot(W, 'host-panel');
  const code = await js('Room.code'); const link = await js('Room.inviteLink');
  // a friend with only the code, then with a wrong and the right password
  for (const pw of [undefined, 'x', 'سهرة 1']) {
    const p = person(); await p.open; await p.next(['hello']);
    p.send({ type: 'join', code, name: 'Friend', ...(pw ? { password: pw } : {}) });
    const r = await p.next(['joined', 'error']);
    log('friend joins with', pw || '(none)', r && (r.type === 'joined' ? 'joined' : r.code));
    p.ws.close();
  }
  await step('leave', `(() => { Room.leave(); return Room.inRoom; })()`, 1000);

  // 2. A friend's room with a password, opened from a link in the app
  const host = person(); await host.open; await host.next(['hello']);
  host.send({ type: 'create', name: 'Mona', password: 'abc' });
  const room = await host.next(['joined']); const C = room.code;
  log('friend room', C);
  W.webContents.send('room:link', `sahra://room/${C}`);
  await sleep(3500);
  log('link without password', await js(STATE));
  await shot(W, 'ask-password');
  await step('wrong password', `(async () => { const m = document.querySelector('.room-pw-modal'); m.querySelector('input').value = 'nope'; m.querySelector('form').requestSubmit(); await new Promise((r) => setTimeout(r, 3000)); return ${STATE}; })()`);
  await step('right password', `(async () => { const m = document.querySelector('.room-pw-modal'); m.querySelector('input').value = 'abc'; m.querySelector('form').requestSubmit(); await new Promise((r) => setTimeout(r, 3000)); return ${STATE}; })()`);
  await shot(W, 'joined-by-link');
  await step('leave 2', `(() => { Room.leave(); return Room.inRoom; })()`, 1000);
  W.webContents.send('room:link', `sahra://room/${C}?p=abc`);
  await sleep(3500);
  log('link with password', await js(STATE));
  await step('same link again (already in)', `(() => { App.openRoomLink('sahra://room/${C}?p=abc'); return Room.code; })()`, 1500);
  await step('leave 3', `(() => { Room.leave(); return Room.inRoom; })()`, 1000);
  // the https invite link pasted in the join box
  await step('paste link', `(async () => { App.go('together'); await new Promise((r) => setTimeout(r, 800)); document.querySelector('#joinCode').value = 'http://127.0.0.1:${PORT}/r/${C}#p=abc'; document.querySelector('#joinForm').requestSubmit(); await new Promise((r) => setTimeout(r, 3500)); return ${STATE}; })()`);
  await step('paste junk', `(async () => { Room.leave(); document.querySelector('#joinCode').value = 'hello there'; document.querySelector('#joinForm').requestSubmit(); await new Promise((r) => setTimeout(r, 800)); return ${STATE}; })()`);
  await shot(W, 'together-junk');

  // 3. The browser page for the invite link
  for (const [name, url] of [['page-with-pw', `http://127.0.0.1:${PORT}/r/${C}#p=abc`], ['page-no-pw', `http://127.0.0.1:${PORT}/r/${C}`]]) {
    const B = new BrowserWindow({ width: 420, height: 860, show: true, webPreferences: { partition: 'guest-' + name } });
    await B.loadURL(url); await sleep(2500);
    log(name, 'before', await js(`JSON.stringify({ pw: document.querySelector('#pwInput').value, pwShown: !document.querySelector('#pwField').classList.contains('hidden'), openApp: !document.querySelector('#openApp').classList.contains('hidden') })`, B));
    await js(`document.querySelector('#nameInput').value = 'Sara'; document.querySelector('#joinForm').requestSubmit(); 1`, B);
    await sleep(4000);
    log(name, 'after', await js(`JSON.stringify({ inRoom: !document.querySelector('#roomView').classList.contains('hidden'), err: document.querySelector('#joinErr').textContent, pwShown: !document.querySelector('#pwField').classList.contains('hidden') })`, B));
    await shot(B, name);
    if (name === 'page-no-pw') {
      await js(`document.querySelector('#pwInput').value = 'abc'; document.querySelector('#joinForm').requestSubmit(); 1`, B); await sleep(4000);
      log(name, 'with pw', await js(`JSON.stringify({ inRoom: !document.querySelector('#roomView').classList.contains('hidden'), err: document.querySelector('#joinErr').textContent })`, B));
    }
    // what "Open in the Sahra app" would open (caught here instead of leaving the page)
    B.webContents.on('will-navigate', (e, u) => { e.preventDefault(); log(name, 'open app goes to', u); });
    await js(`(async () => { location.hash = ''; })()`, B);
    B.close();
  }
  const pg = new BrowserWindow({ width: 420, height: 860, show: true });
  pg.webContents.on('will-navigate', (e, u) => { e.preventDefault(); log('open app goes to', u); });
  pg.webContents.setUserAgent('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36');
  await pg.loadURL(`http://127.0.0.1:${PORT}/r/${C}#p=abc`); await sleep(2000);
  await js(`document.querySelector('#openApp').click(); 1`, pg); await sleep(1500);
  pg.webContents.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131 Safari/537.36');
  await pg.loadURL(`http://127.0.0.1:${PORT}/r/${C}`); await sleep(2000);
  await js(`document.querySelector('#openApp').click(); 1`, pg); await sleep(1500);
  log('assetlinks', await (await fetch(`http://127.0.0.1:${PORT}/.well-known/assetlinks.json`)).text());
  log('done');
  app.exit(0);
});
