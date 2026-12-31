// Sahra TV's page in a desktop Chrome or Edge, without an emulator: the same files the TV app shows
// (mobile/www + mobile/tv), the TV app's user agent, a stand-in for Android's side (Capacitor), and remote keys
// sent as real key events. Starts in seconds, so every screen can be checked at many sizes and in both languages.
// It does not replace the emulator: Android's keys, web view version, players and app life are only tested there.
//
// Nothing outside this computer is reached (every other address is blocked), so no real account, provider or
// service is touched and the runs are repeatable.
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..', '..', '..');
const WWW = path.join(ROOT, 'mobile', 'www');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

/** The app's files. A file edited in renderer/ or mobile/ is served as it is now, without building again. */
function serveApp() {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/+/, '') || 'index.html';
    const tries = [p.startsWith('tv/') && path.join(ROOT, 'mobile', p), /^(android\.js|android\.css|webview-inject\.js)$/.test(p) && path.join(ROOT, 'mobile', p),
      p !== 'index.html' && path.join(ROOT, 'renderer', p), path.join(WWW, p)].filter(Boolean);
    const file = tries.find((f) => path.resolve(f).startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile());
    if (!file) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ port: server.address().port, close: () => server.close() })));
}

function findChrome() {
  const list = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const hit = list.find((f) => f && fs.existsSync(f));
  if (!hit) throw new Error('No Chrome or Edge found: set CHROME_PATH');
  return hit;
}

// Android's side, as the page sees it. Runs before the page's own scripts.
const NATIVE = `(() => {
  const store = (k) => 'native.' + k, listeners = {};
  const calls = (window.__native = { calls: [], listeners, minimized: 0 });
  const plugin = (name, own) => new Proxy(own, { get(o, k) {
    if (k in o) return o[k];
    if (typeof k !== 'string' || k === 'then') return undefined;
    if (k === 'addListener') return async (ev, fn) => { (listeners[name + '.' + ev] ||= []).push(fn); return { remove() {} }; };
    return async (a) => { calls.calls.push([name + '.' + k, a]); if (calls.calls.length > 300) calls.calls.shift(); return {}; };
  } });
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
    Preferences: plugin('Preferences', { get: async ({ key }) => ({ value: localStorage.getItem(store(key)) }), set: async ({ key, value }) => { localStorage.setItem(store(key), value); }, remove: async ({ key }) => { localStorage.removeItem(store(key)); } }),
    CapacitorHttp: plugin('CapacitorHttp', { request: async (o) => { if (window.__http) { const r = await window.__http(o); if (r) return r; }
      if (['127.0.0.1', 'localhost'].includes(new URL(o.url).hostname) && !window.__offline) { const r = await fetch(o.url, { method: o.method || 'GET' }); return { status: r.status, url: r.url, headers: {}, data: await r.text() }; }
      throw new Error('offline'); } }),
    SahraNative: plugin('SahraNative', { minimize: async () => { calls.minimized++; return {}; } }),
    SahraWeb: plugin('SahraWeb', { exitFullscreen: async () => ({ left: false }), executeJavaScript: async () => ({ json: 'null' }), cookieNames: async () => ({ names: [] }) }),
    SahraOffline: plugin('SahraOffline', { list: async () => ({ files: [] }), space: async () => ({ free: 1e9 }), network: async () => ({ online: true, metered: false }) }),
    SahraScreen: plugin('SahraScreen', {}), App: plugin('App', { getLaunchUrl: async () => ({}) }), Browser: plugin('Browser', {}), ScreenOrientation: plugin('ScreenOrientation', {}),
  } };
  // Which elements answer a click, to find the ones the remote cannot reach.
  const clicky = (window.__clicky = new Set()), add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, ...a) { if (type === 'click' && this instanceof Element) clicky.add(this); return add.call(this, type, ...a); };
  try { Object.defineProperty(Document.prototype, 'pictureInPictureEnabled', { get: () => false }); } catch {} // as in Android's web view
  // The page's own requests go through the same switches (window.__offline, window.__http) as Android's.
  const realFetch = window.fetch.bind(window);
  window.fetch = async (u, o) => { const url = String(u && u.url || u); if (!url.startsWith(location.origin) && !url.startsWith('/')) { if (window.__offline) throw new TypeError('Failed to fetch'); if (window.__http) await window.__http({ url }); } return realFetch(u, o); };
  window.__errors = [];
  addEventListener('error', (e) => { if (e.message) __errors.push('error: ' + e.message + ' @' + String(e.filename).split('/').pop() + ':' + e.lineno); });
  addEventListener('unhandledrejection', (e) => { __errors.push('rejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)); });
})();`;

const KEYMAP = { UP: ['ArrowUp', 38], DOWN: ['ArrowDown', 40], LEFT: ['ArrowLeft', 37], RIGHT: ['ArrowRight', 39], OK: ['Enter', 13], PLAY_PAUSE: ['MediaPlayPause', 179], PLAY: ['MediaPlay', 250], PAUSE: ['MediaPause', 19],
  FF: ['MediaFastForward', 228], RW: ['MediaRewind', 227], NEXT: ['MediaTrackNext', 176], PREV: ['MediaTrackPrevious', 177], CH_UP: ['ChannelUp', 0], CH_DOWN: ['ChannelDown', 0], TAB: ['Tab', 9] };

class Page {
  /** width x height: the TV's screen shape on the 1280 canvas (720 high for 16:9). cpu: how many times slower than this computer. */
  static async open({ net = false, width = 1280, height = 720, dpr = 1, lang = 'en', cpu = 1, storage = {}, outDir = path.join(ROOT, 'tests', 'tv', 'out', 'page'), extra = '' } = {}) {
    const p = new Page();
    p.outDir = outDir; fs.mkdirSync(outDir, { recursive: true });
    p.app = await serveApp();
    p.profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sahra-tv-page-'));
    p.proc = spawn(findChrome(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${p.profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking',
      '--disable-web-security', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--hide-scrollbars', '--disk-cache-size=20000000', ...(net ? [] : ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1']),
      ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
    const portFile = path.join(p.profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await wait(100);
    await wait(100);
    const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    p.ws = new WebSocket(list.find((x) => x.type === 'page').webSocketDebuggerUrl, { perMessageDeflate: false });
    p.id = 0; p.pending = new Map(); p.exceptions = [];
    p.ws.on('message', (m) => {
      const d = JSON.parse(m);
      if (d.id && p.pending.has(d.id)) { p.pending.get(d.id)(d); p.pending.delete(d.id); }
      // "Remove this playlist?": the browser's own box stops the page until it is answered. No, and it is written down.
      if (d.method === 'Page.javascriptDialogOpening') { (p.dialogs ||= []).push(d.params.message); p.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {}); }
      if (d.method === 'Runtime.exceptionThrown') { const x = d.params.exceptionDetails; p.exceptions.push((x.exception?.description || x.text).split('\n').slice(0, 3).join(' | ')); }
    });
    await new Promise((r, j) => { p.ws.once('open', r); p.ws.once('error', j); });
    const ver = (await p.send('Browser.getVersion')).result.product.replace(/^\D*/, '');
    await p.send('Runtime.enable'); await p.send('Page.enable'); await p.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await p.send('Emulation.setUserAgentOverride', { userAgent: `Mozilla/5.0 (Linux; Android 11; Test TV) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/${ver} Safari/537.36 SahraAndroid SahraTV SahraTVApp`, platform: 'Linux armv8l', acceptLanguage: 'en-US' });
    await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: false });
    const seed = { 'sahra.settings': JSON.stringify({ lang, ...(storage.settings || {}) }), 'sahra.seenVersion': '99.0.0', ...(storage.accounts ? { 'native.accounts': JSON.stringify(storage.accounts), 'sahra.active': storage.accounts[0].id } : {}), ...(storage.guest ? { 'sahra.local': '1' } : {}), ...(storage.local || {}) };
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.protocol === 'http:') { if (!localStorage.getItem('rig.seeded')) { const s = ${JSON.stringify(seed)}; for (const k in s) localStorage.setItem(k, s[k]); localStorage.setItem('rig.seeded', '1'); }\n${NATIVE}\n${extra}\n}` });
    await p.send('Page.navigate', { url: `http://localhost:${p.app.port}/index.html` });
    if (cpu > 1) await p.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    await p.waitFor('!!window.SahraTV && !!document.getElementById("app")?.dataset.screen && ["auth", "menu"].includes(document.getElementById("app").dataset.screen) && !document.querySelector("#intro:not(.gone)")', { timeout: 40000, what: 'the first screen' });
    return p;
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => { const t = setTimeout(() => { this.pending.delete(id); rej(new Error('DevTools timed out: ' + method)); }, 30000); this.pending.set(id, (d) => { clearTimeout(t); res(d); }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async eval(expr) {
    const d = await this.send('Runtime.evaluate', { expression: `(async () => (${expr}))()`, awaitPromise: true, returnByValue: true });
    if (d.result?.exceptionDetails) throw new Error('In page: ' + (d.result.exceptionDetails.exception?.description || d.result.exceptionDetails.text) + ' — ' + expr.slice(0, 120));
    return d.result?.result?.value;
  }
  async waitFor(expr, { timeout = 15000, every = 100, what = expr } = {}) {
    const end = Date.now() + timeout; let last;
    while (Date.now() < end) { try { last = await this.eval(expr); if (last) return last; } catch (e) { last = e.message; } await wait(every); }
    throw new Error(`Timed out waiting for ${what} (last: ${JSON.stringify(last)})`);
  }
  /** One press of a remote key. down/up only: half a press. repeat: how many repeats Android sends while it is held. */
  async key(name, { gap = 120, repeat = 0, every = 50, times = 1 } = {}) {
    if (name === 'BACK') { for (let i = 0; i < times; i++) { await this.back(); await wait(gap); } return; }
    const [key, code] = KEYMAP[name] || [name, 0];
    for (let t = 0; t < times; t++) {
      const ev = { key, code: key, windowsVirtualKeyCode: code, ...(key === 'Enter' ? { text: '\r' } : {}) };
      await this.send('Input.dispatchKeyEvent', { type: 'keyDown', ...ev });
      for (let i = 0; i < repeat; i++) { await wait(every); await this.send('Input.dispatchKeyEvent', { type: 'keyDown', autoRepeat: true, ...ev }); }
      await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code });
      await wait(gap);
    }
  }
  /** Android's Back, the way Capacitor tells the page. */
  back() { return this.eval(`(async () => { for (const f of window.__native.listeners['App.backButton'] || []) await f({ canGoBack: false }); return true; })()`); }
  async type(text) { await this.send('Input.insertText', { text }); await wait(80); }
  state() { return this.eval('SahraTV.state()'); }
  async focus() { return (await this.state()).focus; }
  async reach(sel, { max = 40, gap = 60 } = {}) {
    let stuck = 0, last = '';
    for (let i = 0; i <= max; i++) {
      const s = await this.eval(`(() => { const t = [...document.querySelectorAll(${JSON.stringify(sel)})].find((n) => n.getClientRects().length && n.checkVisibility()); const f = document.activeElement; if (!t) return { missing: true }; if (f === t) return { done: true };
        const a = f && f !== document.body ? f.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 }, b = t.getBoundingClientRect();
        return { dx: b.left + b.width / 2 - a.left - a.width / 2, dy: b.top + b.height / 2 - a.top - a.height / 2, ov: Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top), at: (f.id || f.className) + '@' + Math.round(a.left) + ',' + Math.round(a.top) }; })()`);
      if (s.missing) throw new Error('Nothing on screen matches ' + sel);
      if (s.done) return i;
      if (s.at === last) { if (++stuck >= 3) throw new Error(`Focus is stuck at ${s.at} on the way to ${sel}`); } else stuck = 0;
      last = s.at;
      await this.key(Math.abs(s.dy) > 6 && s.ov <= 0 ? (s.dy > 0 ? 'DOWN' : 'UP') : (s.dx > 0 ? 'RIGHT' : 'LEFT'), { gap });
    }
    throw new Error(`Could not reach ${sel} in ${max} presses`);
  }
  async press(sel, opts) { await this.reach(sel, opts); await this.key('OK', { gap: 200 }); }
  layout() { return this.eval(LAYOUT); }
  /** Things on the top layer that answer a click but the remote cannot get to. */
  unreachable() {
    return this.eval(`(() => {
      const reach = SahraTV._candidates ? SahraTV._candidates() : null; if (!reach) return ['SahraTV._candidates is missing'];
      const layer = SahraTV._layer(); for (const n of __clicky) if (!n.isConnected) __clicky.delete(n);
      return [...__clicky].concat([...document.querySelectorAll('[onclick]')]).filter((n) => layer.contains(n) && n !== layer && !n.closest('.screen:not(.active), .hidden, [hidden]') && n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && n.getBoundingClientRect().width > 4)
        .filter((n) => !reach.some((c) => c === n || c.contains(n) || n.contains(c) && !n.matches('button, a'))).map((n) => n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + '.' + String(n.className?.baseVal ?? n.className).split(' ').slice(0, 2).join('.') + ' "' + (n.getAttribute('aria-label') || n.textContent).trim().slice(0, 30) + '"'); })()`);
  }
  async shot(name) {
    const d = await this.send('Page.captureScreenshot', { format: 'jpeg', quality: 72 });
    const f = path.join(this.outDir, name + '.jpg'); fs.writeFileSync(f, Buffer.from(d.result.data, 'base64')); return f;
  }
  async errors() { const e = [...(await this.eval('window.__errors.splice(0)').catch(() => [])), ...this.exceptions.splice(0)]; return [...new Set(e)]; }
  async close() {
    try { await Promise.race([this.send('Browser.close'), wait(1500)]); } catch {}
    try { this.ws.close(); } catch {}
    try { this.proc.kill(); } catch {}
    this.app.close();
    await wait(400);
    try { fs.rmSync(this.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
}

// What a person would see as broken on the screen showing now: text over text, buttons over buttons, text cut
// inside its box or past the screen's edge, a focus ring cut off. Runs in the page.
const LAYOUT = `(() => {
  const W = innerWidth, H = innerHeight, out = [];
  const st = document.createElement('style'); st.textContent = '*,*::before,*::after{pointer-events:auto!important}'; document.head.append(st);
  const name = (n) => n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
  const say = (why, n, r, more) => out.push({ why, el: name(n), text: (n.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40), rect: [r.left, r.top, r.width, r.height].map(Math.round), ...(more ? { with: more } : {}) });
  const clip = (n, r) => { // the part of r its scrolling or cutting ancestors leave showing
    let b = { l: Math.max(0, r.left), t: Math.max(0, r.top), r: Math.min(W, r.right), b: Math.min(H, r.bottom) };
    for (let p = n; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (c.overflowX !== 'visible' || c.overflowY !== 'visible') { const q = p.getBoundingClientRect(); b = { l: Math.max(b.l, q.left), t: Math.max(b.t, q.top), r: Math.min(b.r, q.right), b: Math.min(b.b, q.bottom) }; } if (c.position === 'fixed') break; }
    return b.r - b.l > 2 && b.b - b.t > 2 ? b : null;
  };
  const solid = (n) => { const c = getComputedStyle(n), m = c.backgroundColor.match(/[\\d.]+/g) || []; return (m.length === 3 || +m[3] > 0.55) && c.backgroundColor !== 'rgba(0, 0, 0, 0)' || /url|gradient/.test(c.backgroundImage) || /^(IMG|VIDEO|CANVAS)$/.test(n.tagName); };
  const texts = [];
  for (const n of document.body.querySelectorAll('*')) {
    if (/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|OPTION)$/.test(n.tagName) || n.closest('svg, .hidden, [hidden], .intro')) continue;
    if (!n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const own = [...n.childNodes].filter((c) => c.nodeType === 3 && c.textContent.trim());
    if (!own.length) continue;
    const cs = getComputedStyle(n);
    for (const t of own) {
      const g = document.createRange(); g.selectNodeContents(t);
      for (const r of g.getClientRects()) { const b = clip(n, r); if (b && texts.length < 600) texts.push({ n, b }); }
    }
    const g = document.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect();
    const box = n.getBoundingClientRect();
    if (box.bottom < 0 || box.top > H || box.right < 0 || box.left > W) continue;
    const row = n.closest('.strip, .cw-row, .rail, .row-scroll, .channel-row, .tv-tabs, .chips, .yt-chips, .sd-row, .ms-row, .set-nav, [class*=scroll]');
    if (!row && (box.left < -2 || box.right > W + 2)) say('past the edge', n, box);
    const clamp = cs.webkitLineClamp !== 'none' || cs.textOverflow === 'ellipsis';
    if (!clamp && cs.overflowY === 'hidden' && n.scrollHeight > n.clientHeight + 4 && n.clientHeight) say('cut at the bottom', n, box);
    if (!clamp && cs.overflowX === 'hidden' && n.scrollWidth > n.clientWidth + 4 && n.clientWidth) say('cut at the side', n, box);
    if (parseFloat(cs.fontSize) < 12 && n.textContent.trim().length > 1) say('too small to read (' + cs.fontSize + ')', n, box);
  }
  const hit = new Set();
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], b = texts[j];
    if (a.n === b.n || a.n.contains(b.n) || b.n.contains(a.n)) continue;
    const l = Math.max(a.b.l, b.b.l), t = Math.max(a.b.t, b.b.t), r = Math.min(a.b.r, b.b.r), m = Math.min(a.b.b, b.b.b);
    const h = Math.min(a.b.b - a.b.t, b.b.b - b.b.t);
    if (r - l < 4 || m - t < h * 0.3) continue;
    const key = name(a.n) + name(b.n); if (hit.has(key)) continue;
    const stack = document.elementsFromPoint((l + r) / 2, (t + m) / 2);
    const ia = stack.findIndex((x) => x === a.n), ib = stack.findIndex((x) => x === b.n);
    if (ia < 0 || ib < 0) continue;
    const lo = Math.max(ia, ib), up = Math.min(ia, ib);
    if (stack.slice(up, lo).some(solid)) continue; // the lower text is covered, not mixed
    hit.add(key); say('text over text', a.n, { left: l, top: t, width: r - l, height: m - t }, name(b.n) + ' "' + b.n.textContent.trim().slice(0, 30) + '"');
  }
  const act = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, label.tick, label.switch')].filter((n) => n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !n.closest('.hidden, [hidden]'))
    .map((n) => ({ n, b: clip(n, n.getBoundingClientRect()) })).filter((x) => x.b).slice(0, 300);
  for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
    const a = act[i], b = act[j]; if (a.n.contains(b.n) || b.n.contains(a.n) || a.n.closest('label') === b.n.closest('label') && a.n.closest('label')) continue;
    const w = Math.min(a.b.r, b.b.r) - Math.max(a.b.l, b.b.l), h = Math.min(a.b.b, b.b.b) - Math.max(a.b.t, b.b.t);
    if (w < 6 || h < 6) continue;
    const cx = (Math.min(a.b.r, b.b.r) + Math.max(a.b.l, b.b.l)) / 2, cy = (Math.min(a.b.b, b.b.b) + Math.max(a.b.t, b.b.t)) / 2;
    const stack = document.elementsFromPoint(cx, cy); if (!stack.includes(a.n) || !stack.includes(b.n)) continue;
    const la = a.n.closest('#roomDrawer, #detail, [role=dialog], .yt-modal, .vp-menu, .sl-menu, .toast, #inviteToast'), lb = b.n.closest('#roomDrawer, #detail, [role=dialog], .yt-modal, .vp-menu, .sl-menu, .toast, #inviteToast');
    if (la !== lb) continue; // a panel over the page
    say('button over button', a.n, { left: cx - w / 2, top: cy - h / 2, width: w, height: h }, name(b.n));
  }
  st.remove();
  return out.slice(0, 60);
})()`;

/** The pretend IPTV provider of the emulator tests, on this computer. */
async function fixtures({ port = 8099, media = path.join(os.tmpdir(), 'sahra-tvmedia') } = {}) {
  const proc = spawn(process.execPath, [path.join(ROOT, 'tests', 'tv', 'fixtures', 'server.js'), String(port), media], { stdio: 'ignore', env: { ...process.env, TV_FIXTURE_HOST: '127.0.0.1' } });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) break; } catch {} await wait(100); }
  return { url: `http://127.0.0.1:${port}`, close: () => proc.kill() };
}
function build() {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'mobile', 'build-web.js')], { cwd: ROOT, encoding: 'utf8' });
  if (r.status) throw new Error('mobile/build-web.js failed: ' + r.stderr);
}
module.exports = { Page, fixtures, build, wait };
