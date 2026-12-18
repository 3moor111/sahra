// A live check of a ready site inside the real Sahra window, for the "Live check" workflow
// (.github/workflows/live-check.yml). It runs only when Sahra is started with SAHRA_PROBE set, and is not
// part of the installed app. It opens Any link > Ready sites > the site, then acts like a viewer with real
// mouse clicks: the home page, a show, its play page, clicks on the player (where ads hide their links), a
// server, the episode list. Every page the view goes to, every tab or window something tries to open, every
// request stopped and every screen is written to SAHRA_PROBE_OUT (log.txt, NN-name.png, page HTML).
const { app, BrowserWindow, webContents, session } = require('electron');
const fs = require('fs');
const path = require('path');

const OUT = process.env.SAHRA_PROBE_OUT || path.join(process.cwd(), 'probe-out');
const SITE = process.env.SAHRA_PROBE_SITE || 'stardima';
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
const logFile = path.join(OUT, 'log.txt');
function log(...a) {
  const line = `[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s] ${a.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(' ')}`;
  fs.appendFileSync(logFile, line + '\n');
  console.log(line);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let shot = 0;

// The run's files, printed into the job's log in pieces (gzip + base64 between ==FILE name== and ==END==),
// because the log is where the results can be read back from.
function dumpToLog() {
  const zlib = require('zlib');
  for (const f of fs.readdirSync(OUT).sort()) {
    if (f.endsWith('.png') || f === 'log.txt') continue;
    const b = zlib.gzipSync(fs.readFileSync(path.join(OUT, f))).toString('base64');
    console.log(`==FILE ${f}==`);
    for (let i = 0; i < b.length; i += 3000) console.log('~' + b.slice(i, i + 3000));
    console.log('==END==');
  }
}
async function snap(win, guest, name) {
  const n = String(++shot).padStart(2, '0');
  try { fs.writeFileSync(path.join(OUT, `${n}-${name}.png`), (await win.webContents.capturePage()).toPNG()); } catch (e) { log('snap window failed', e.message); }
  try { const im = await win.webContents.capturePage(); fs.writeFileSync(path.join(OUT, `${n}-${name}.jpg`), im.resize({ width: 900 }).toJPEG(55)); } catch {}
  log('SNAP', `${n}-${name}`, guest && !guest.isDestroyed() ? guest.getURL() : '');
}

const js = (wc, code) => wc.executeJavaScript(code, true).catch((e) => { log('js failed', e.message); return null; });

// A real (trusted) mouse click at x, y of a view.
async function click(wc, x, y, what) {
  x = Math.round(x); y = Math.round(y);
  log('CLICK', what, x, y);
  wc.sendInputEvent({ type: 'mouseMove', x, y });
  await wait(120);
  wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
  await wait(80);
  wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
  await wait(400);
}
async function wheel(wc, x, y, dy) { wc.sendInputEvent({ type: 'mouseWheel', x, y, deltaX: 0, deltaY: -dy, canScroll: true }); await wait(600); }

// The rectangle of the first element matching a test, in the view's coordinates (scrolled into view first).
async function rectOf(wc, fnBody) {
  return js(wc, `(() => { const el = (${fnBody})(); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, text: (el.textContent || el.href || '').trim().slice(0, 60), href: el.href || '' }; })()`);
}

async function savePage(guest, name) {
  const html = await js(guest, 'document.documentElement.outerHTML');
  if (html) fs.writeFileSync(path.join(OUT, `page-${name}.html`), html);
}

function watchGuest(guest) {
  log('VIEW attached', guest.id, guest.getURL());
  guest.on('did-start-navigation', (d) => { if (!d.isSameDocument) log(d.isMainFrame ? 'NAV start (page)' : 'nav start (frame)', d.url.slice(0, 160)); });
  guest.on('will-navigate', (d) => log('NAV asked by page', (d.url || '').slice(0, 160)));
  guest.on('will-redirect', (d) => { if (d.isMainFrame) log('NAV redirect', (d.url || '').slice(0, 160)); });
  guest.on('did-navigate', (_e, url) => log('PAGE now', url.slice(0, 160)));
  guest.on('did-fail-load', (_e, code, desc, url, main) => { if (main) log('page load failed', code, desc, url.slice(0, 120)); });
  guest.on('did-create-window', (w) => log('WINDOW opened', w.webContents.getURL()));
  guest.on('console-message', (d) => { const m = d.message || ''; if (/sahra|ready|refused|blocked/i.test(m)) log('console', m.slice(0, 200)); });
}


// The raw pages the site sends (before any script runs), saved for the Sahra screens' parsers and tests.
// Each is asked twice: by plain Node fetch with a browser's User-Agent (as the Android app would ask) and
// through the web session's Chromium network stack, to see which one the site answers.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
async function grab(name, url, headers = {}) {
  const out = {};
  for (const [how, f] of [['node', () => fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ar,en;q=0.8', ...headers } })],
    ['net', () => session.fromPartition('persist:web').fetch(url, { headers: { 'Accept-Language': 'ar,en;q=0.8', ...headers } })]]) {
    try {
      const r = await f();
      const text = await r.text();
      out[how] = { status: r.status, len: text.length, url: r.url };
      if (how === 'node' || !out.node || out.node.status !== 200) fs.writeFileSync(path.join(OUT, `raw-${name}.${/json/.test(r.headers.get('content-type') || '') ? 'json' : 'html'}`), text);
    } catch (e) { out[how] = { error: e.message }; }
  }
  log('RAW', name, url, out);
  try { return fs.readFileSync(path.join(OUT, `raw-${name}.html`), 'utf8'); } catch { try { return fs.readFileSync(path.join(OUT, `raw-${name}.json`), 'utf8'); } catch { return ''; } }
}
async function fetchStage() {
  const B = 'https://www.stardima.com';
  const XR = { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' };
  await grab('aflam-p2-json', B + '/aflam?page=2', XR);
  await grab('mosalsalat-json', B + '/mosalsalat?page=1', XR);
  await grab('newrelases-json', B + '/newrelases?page=2', XR);
  await grab('season-json', B + '/series/season/4472?X-Requested-With=XMLHttpRequest', XR);
  await grab('episode-json', B + '/series/episode/107993', XR);
  // A series with more than one season: look through the series list for one.
  const ms = await grab('mosalsalat-p2-json', B + '/mosalsalat?page=2', XR);
  try {
    const multi = JSON.parse(ms).videos.find((v) => /^[2-9]/.test(String(v.seasons_count)));
    log('multi-season series', multi && multi.url, multi && multi.seasons_count);
    if (multi) {
      const sh = await grab('show-multi', multi.url);
      const play = (sh.match(/href="(https:\/\/www\.stardima\.com\/tvshow\/[^"]+\/play\/\d+)"/) || [])[1];
      if (play) await grab('show-multi-play', play);
    }
  } catch (e) { log('multi failed', e.message); }
  // The video page's servers, and where each one points.
  const H = 'https://v2.hyperwatching.com';
  const hash = '1edh4gWyVAY5';
  const page = await grab('hw-watch', `${H}/watch/${hash}`, { Referer: B + '/' });
  let servers = [];
  const dp = (page.match(/data-page="([^"]+)"/) || [])[1];
  if (dp) {
    const un = dp.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#039;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    try { servers = JSON.parse(un).props.video.servers || []; } catch (e) { log('data-page parse failed', e.message); }
  }
  log('servers', servers.map((s) => s.name + ':' + s.id));
  const ref = { Referer: `${H}/watch/${hash}`, 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json, text/plain, */*' };
  for (const sv of servers) {
    const t = await grab(`hw-url-${sv.name}`, `${H}/embed/${hash}/server/${sv.id}/url`, ref);
    let u = ''; try { const j = JSON.parse(t); u = j.url || j.embed_url || j.link || (j.data && j.data.url) || ''; } catch { u = (t.match(/https?:\/\/[^"'\s<]+/) || [])[0] || ''; }
    log('server url', sv.name, u);
    if (u) await grab(`srv-${sv.name}`, u, { Referer: H + '/' });
  }
  await grab('hw-download', `${H}/download/${hash}`, { Referer: `${H}/watch/${hash}` });
  await grab('hw-proxy', `${H}/stream/proxy/${hash}`, { Referer: `${H}/watch/${hash}` });
}

async function run() {
  log('probe start', SITE, process.platform, process.versions.electron);
  try { await fetchStage(); } catch (e) { log('fetch stage failed', e.stack || e.message); }
  if (!process.env.SAHRA_PROBE_WALK) { dumpToLog(); log('probe done'); return; }
  const allReq = fs.createWriteStream(path.join(OUT, 'requests.tsv'));
  const ses = session.fromPartition('persist:web');
  ses.webRequest.onCompleted({ urls: ['http://*/*', 'https://*/*'] }, (d) => allReq.write(`ok\t${d.statusCode}\t${d.resourceType}\t${d.url.slice(0, 300)}\n`));
  ses.webRequest.onErrorOccurred({ urls: ['http://*/*', 'https://*/*'] }, (d) => allReq.write(`err\t${d.error}\t${d.resourceType}\t${d.url.slice(0, 300)}\n`));

  let win;
  for (let i = 0; i < 120 && !win; i++) { win = BrowserWindow.getAllWindows().find((w) => /renderer[\\/]index\.html/.test(w.webContents.getURL())); if (!win) await wait(500); }
  if (!win) { log('no Sahra window'); return; }
  log('window', win.webContents.getURL());
  await wait(9000);
  await js(win.webContents, `setInterval(() => document.querySelector('#whatsNew')?.remove(), 400)`);
  await snap(win, null, 'start');

  // Any link > Ready sites > the site.
  await js(win.webContents, `document.querySelector('[data-pick="link"]')?.click()`);
  await wait(1500);
  await js(win.webContents, `document.querySelector('[data-link-tab="ready"]')?.click()`);
  await wait(1500);
  await snap(win, null, 'ready-sites');
  const before = new Set(webContents.getAllWebContents().map((w) => w.id));
  const opened = await js(win.webContents, `(() => { const b = document.querySelector('[data-site="${SITE}"]'); if (b) b.click(); return !!b; })()`);
  log('ready tile clicked', opened);

  let guest;
  for (let i = 0; i < 60 && !guest; i++) {
    guest = webContents.getAllWebContents().find((w) => !before.has(w.id) && w.getType() === 'webview');
    if (!guest) await wait(500);
  }
  if (!guest) { log('no site view appeared'); await snap(win, null, 'no-view'); return; }
  watchGuest(guest);
  // New tabs Sahra opens for the site (web:open-tab) become new views: watch those too.
  app.on('web-contents-created', (_e, wc) => { if (wc.getType() === 'webview') { log('NEW VIEW (tab) created'); wc.once('did-start-navigation', (d) => log('NEW VIEW goes to', d.url.slice(0, 160))); } });

  await wait(14000);
  await snap(win, guest, 'home');
  await savePage(guest, 'home');

  // Scroll the home page and look at the rows.
  for (let i = 0; i < 3; i++) await wheel(guest, 600, 400, 500);
  await wait(1500);
  await snap(win, guest, 'home-scrolled');
  const arrows = await js(guest, `document.querySelectorAll('.sahra-arw').length + ' arrows, ' + document.querySelectorAll('.sahra-arw:not([hidden])').length + ' shown'`);
  log('ROW ARROWS', arrows);
  const rows = await js(guest, `[...document.querySelectorAll('body *')].filter((e) => e.scrollWidth > e.clientWidth + 24 && e.clientWidth > 160 && e.clientHeight > 40).slice(0, 15).map((e) => e.tagName + '.' + String(e.className).slice(0, 60) + ' ox=' + getComputedStyle(e).overflowX + ' sw=' + e.scrollWidth + ' cw=' + e.clientWidth)`);
  log('WIDE BOXES', rows);
  const sliders = await js(guest, `[...document.querySelectorAll('[class*="swiper"], [class*="slick"], [class*="carousel"], [class*="splide"], [class*="owl"]')].slice(0, 10).map((e) => e.tagName + '.' + String(e.className).slice(0, 80))`);
  log('SLIDERS', sliders);

  // Click on the page's empty spots, as a viewer does: ad scripts catch the first click anywhere.
  await click(guest, 300, 300, 'empty spot on home');
  await wait(3000);
  await snap(win, guest, 'after-home-click');

  // A show.
  if (!/stardima\.com/.test(guest.getURL())) { log('view left the site, going back'); guest.goBack(); await wait(6000); }
  let r = await rectOf(guest, `() => [...document.querySelectorAll('a[href*="/tvshow/"]')].find((a) => a.offsetWidth > 60 && a.offsetHeight > 60)`);
  log('show link', r);
  if (r) { await click(guest, r.x, r.y, 'a show'); await wait(10000); }
  await snap(win, guest, 'show');
  await savePage(guest, 'show');

  // Play.
  r = await rectOf(guest, `() => [...document.querySelectorAll('a[href*="/play"]')].find((a) => a.offsetWidth > 40)`);
  log('play link', r);
  if (r) { await click(guest, r.x, r.y, 'play button'); await wait(12000); }
  await snap(win, guest, 'play');
  await savePage(guest, 'play');
  await wait(10000);
  await snap(win, guest, 'play-later');
  log('frames', guest.mainFrame.framesInSubtree.map((f) => f.url.slice(0, 120)));

  // Clicks on the player, where ad layers catch clicks.
  const pr = await rectOf(guest, `() => [...document.querySelectorAll('iframe')].sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0]`);
  log('player frame', pr);
  if (pr) {
    for (let i = 0; i < 4; i++) {
      await click(guest, pr.x - pr.w * 0.2 + i * 40, pr.y - pr.h * 0.2 + i * 30, `player click ${i + 1}`);
      await wait(4000);
      await snap(win, guest, `player-click-${i + 1}`);
      if (!/stardima\.com/.test(guest.getURL())) { log('!! VIEW LEFT THE SITE', guest.getURL()); guest.goBack(); await wait(6000); }
    }
    // A server button inside the player frame.
    const pf = guest.mainFrame.framesInSubtree.find((f) => /hyperwatching/.test(f.url));
    if (pf) {
      const inner = await pf.executeJavaScript(`(() => { const b = [...document.querySelectorAll('a, button, div, li')].find((e) => /lulustream/i.test(e.textContent || '') && e.offsetWidth > 60 && e.offsetHeight < 140);
        if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: b.textContent.trim().slice(0, 40) }; })()`).catch((e) => { log('frame js failed', e.message); return null; });
      log('server button', inner);
      if (inner) {
        const fr = await rectOf(guest, `() => [...document.querySelectorAll('iframe')].find((f) => /hyperwatching/.test(f.src))`);
        if (fr) { await click(guest, fr.x - fr.w / 2 + inner.x, fr.y - fr.h / 2 + inner.y, 'server Lulustream'); await wait(15000); await snap(win, guest, 'server'); }
        // Press play in the middle of the player.
        if (fr) { await click(guest, fr.x, fr.y, 'play in player'); await wait(15000); await snap(win, guest, 'playing'); }
      }
    }
  }
  if (!/stardima\.com/.test(guest.getURL())) log('!! VIEW LEFT THE SITE', guest.getURL());
  log('views open', webContents.getAllWebContents().filter((w) => w.getType() === 'webview').map((w) => w.getURL().slice(0, 100)));
  await snap(win, guest, 'end');
  try { fs.copyFileSync(path.join(app.getPath('userData'), 'diagnostics.log'), path.join(OUT, 'diagnostics.log')); } catch {}
  allReq.end();
  await wait(500);
  // Which hosts the pages asked for, most first (to see the site's own data service and its ad networks).
  try {
    const hosts = {};
    for (const l of fs.readFileSync(path.join(OUT, 'requests.tsv'), 'utf8').split('\n')) {
      const f = l.split('\t'); if (f.length < 4) continue;
      let h = ''; try { h = new URL(f[3]).hostname; } catch {}
      const k = `${h} ${f[2]} ${f[0] === 'ok' ? '' : f[1]}`; hosts[k] = (hosts[k] || 0) + 1;
    }
    log('HOSTS', Object.entries(hosts).sort((a, b) => b[1] - a[1]).slice(0, 80).map(([k, n]) => `${n} ${k}`));
  } catch (e) { log('hosts failed', e.message); }
  dumpToLog();
  log('probe done');
}

module.exports = () => {
  app.whenReady().then(() => run().catch((e) => log('probe error', e.stack || e.message)).finally(() => setTimeout(() => app.exit(0), 1500)));
  setTimeout(() => { log('probe timeout'); app.exit(0); }, 8 * 60 * 1000);
};
