// A live check of Stardima inside the real Sahra window, for the "Live check" workflow
// (.github/workflows/live-check.yml). It runs only when Sahra is started with SAHRA_PROBE set, and is not
// part of the installed app. It opens Any link > Ready sites > Stardima and uses Sahra's own Stardima screens
// like a viewer, with real mouse clicks: home and its rows, Films, Series, search, a film played to the
// end of its first minute, a series' episode, the server switch. It writes what it sees to
// SAHRA_PROBE_OUT (log.txt and screens), and notes every web page view or window that opens (there should
// be none) and every request to an ad host.
const { app, BrowserWindow, session } = require('electron');
const fs = require('fs');
const path = require('path');

const OUT = process.env.SAHRA_PROBE_OUT || path.join(process.cwd(), 'probe-out');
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
let win;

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
async function snap(name) {
  const n = String(++shot).padStart(2, '0');
  try { const im = await win.webContents.capturePage(); fs.writeFileSync(path.join(OUT, `${n}-${name}.png`), im.toPNG()); fs.writeFileSync(path.join(OUT, `${n}-${name}.jpg`), im.resize({ width: 1000 }).toJPEG(60)); } catch (e) { log('snap failed', e.message); }
  log('SNAP', `${n}-${name}`);
}
// Waits for the pictures on screen, then notes any that are still loading or broken, with their address.
async function pics(where) {
  for (let i = 0; i < 20; i++) {
    const n = await js(`[...document.querySelectorAll('#sdBody img')].filter((im) => !im.complete).length`);
    if (!n) break;
    await wait(500);
  }
  const bad = await js(`[...document.querySelectorAll('#sdBody img')].filter((im) => { const r = im.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 && r.left < innerWidth && r.right > 0 && (!im.complete || !im.naturalWidth); }).map((im) => (im.complete ? 'broken ' : 'loading ') + im.src).slice(0, 8)`);
  const blank = await js(`document.querySelectorAll('#sdBody .sd-noimg').length`);
  log('PICTURES', where, 'not shown:', bad, 'name-only cards:', blank);
}
const js = (code) => win.webContents.executeJavaScript(code, true).catch((e) => { log('js failed', e.message); return null; });

// A real (trusted) mouse click at x, y of the window.
async function click(x, y, what) {
  x = Math.round(x); y = Math.round(y);
  log('CLICK', what, x, y);
  const wc = win.webContents;
  wc.sendInputEvent({ type: 'mouseMove', x, y });
  await wait(150);
  wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
  await wait(80);
  wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
  await wait(500);
}
// Clicks the first element a test finds (scrolled into view first). Returns its text, or null.
async function tap(fnBody, what) {
  const r = await js(`(() => { const el = (${fnBody})(); if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 80) }; })()`);
  if (!r) { log('NOT FOUND', what); return null; }
  await wait(400);
  await click(r.x, r.y, `${what} «${r.text}»`);
  return r.text || true;
}
async function until(code, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await js(code); if (v) return v; await wait(700); }
  log('TIMED OUT waiting for', what);
  return null;
}
const toasts = () => js(`document.querySelector('#toast')?.textContent || ''`);

// A saved video file looked over: an mp4's top boxes (it needs its index, moov), or a .ts's packets
// (188 bytes each, every one starting with 0x47) at 40 places through the file.
function checkVideo(f, size) {
  const fd = fs.openSync(f, 'r');
  try {
    if (/\.mp4$/i.test(f)) {
      const boxes = []; let at = 0; const h = Buffer.alloc(16);
      while (at < size && boxes.length < 50) {
        fs.readSync(fd, h, 0, 16, at);
        let len = h.readUInt32BE(0); const type = h.toString('latin1', 4, 8);
        if (len === 1) len = Number(h.readBigUInt64BE(8)); else if (len === 0) len = size - at;
        if (len < 8) return 'broken box at ' + at;
        boxes.push(type); at += len;
      }
      return (boxes.includes('moov') ? 'ok ' : 'NO INDEX ') + boxes.join(',') + (at === size ? '' : ' (ends off by ' + (at - size) + ')');
    }
    if (size % 188) return 'size not whole packets';
    const b = Buffer.alloc(188 * 4); let bad = 0;
    for (let k = 0; k < 40; k++) { const pos = Math.floor((size / 188 - 4) * k / 40) * 188; fs.readSync(fd, b, 0, b.length, pos); for (let i = 0; i < 4; i++) if (b[i * 188] !== 0x47) bad++; }
    return bad ? bad + ' bad packets of 160' : 'ok 160 packets';
  } finally { fs.closeSync(fd); }
}

// Waits for the player to play: the video's time moving on. Logs what played and from where.
async function watchPlayback(label) {
  const start = Date.now();
  let last = -1, moved = 0, info = null;
  while (Date.now() - start < 75000) {
    info = await js(`(() => { const v = Player.adapter?.video; const p = Stardima.playing;
      return { screen: App.screen, kind: Player.kind, title: Player.source?.title, host: (() => { try { return new URL(Player.source?.url).hostname; } catch { return ''; } })(),
        time: v ? +v.currentTime.toFixed(1) : null, dur: v && Number.isFinite(v.duration) ? Math.round(v.duration) : null, w: v?.videoWidth || 0, h: v?.videoHeight || 0, paused: v?.paused, err: v?.error?.code || null,
        server: p && p.servers[p.i] ? p.servers[p.i].name : '', servers: p ? p.servers.map((s) => s.name) : [], buttons: [...document.querySelectorAll('#stage .vp-btn, #stage button')].map((b) => b.getAttribute('aria-label') || b.title || '').filter(Boolean).slice(0, 20) }; })()`);
    if (info && info.time != null && info.time > last + 0.5 && last >= 0) moved++;
    if (info && info.time != null) last = info.time;
    if (moved >= 4 && info.time > 8) break;
    await wait(2000);
  }
  log(`PLAYBACK ${label}`, info, 'moved', moved, 'toast', await toasts());
  log(moved >= 4 ? `OK ${label} plays` : `!! ${label} did not play`);
  // The picture itself (a window capture shows a playing video as black on the test machine).
  const frame = await js(`(() => { const v = Player.adapter?.video; if (!v || !v.videoWidth) return null; const c = document.createElement('canvas'); c.width = 960; c.height = Math.round(960 * v.videoHeight / v.videoWidth);
    try { c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.6); } catch (e) { return 'err ' + e.message; } })()`);
  if (frame && frame.startsWith('data:')) { fs.writeFileSync(path.join(OUT, `${String(++shot).padStart(2, '0')}-frame-${label.replace(/\W+/g, '-')}.jpg`), Buffer.from(frame.split(',')[1], 'base64')); log('FRAME saved', label); }
  else log('FRAME', label, frame);
  return moved >= 4;
}

async function run() {
  log('probe start', process.platform, process.versions.electron);
  // Every web page view or window that opens during the check (Stardima should open none), and every
  // request to an ad host the site uses.
  const ADS = /(^|\.)(a\.stardima\.com|stake\.com|bauval\.org|abscloud\.org|gaffprismed\.com|fubbedcubes\.com|4xfreedom\.com|dcengg\.org|doubleclick\.net|googlesyndication\.com|popads\.net|adsterra|propellerads)/i;
  app.on('web-contents-created', (_e, wc) => { log('!! NEW VIEW/WINDOW', wc.getType()); wc.once('did-start-navigation', (d) => log('!! it goes to', String(d.url).slice(0, 160))); });
  const hosts = {};
  for (const ses of [session.defaultSession, session.fromPartition('persist:web')]) {
    ses.webRequest.onCompleted({ urls: ['http://*/*', 'https://*/*'] }, (d) => {
      let h = ''; try { h = new URL(d.url).hostname; } catch {}
      hosts[h] = (hosts[h] || 0) + 1;
      if (ADS.test(h)) log('!! AD REQUEST', d.url.slice(0, 160));
      if (d.statusCode >= 400 && !/supabase|github|googleapis|gstatic|tmdb/.test(h)) log('http', d.statusCode, d.url.slice(0, 160));
    });
  }

  for (let i = 0; i < 120 && !win; i++) { win = BrowserWindow.getAllWindows().find((w) => /renderer[\\/]index\.html/.test(w.webContents.getURL())); if (!win) await wait(500); }
  if (!win) { log('no Sahra window'); return; }
  win.webContents.setAudioMuted(true);
  try { win.setSize(1366, 820); win.center(); } catch {}
  win.webContents.on('console-message', (d) => { const m = d.message || ''; if (/stardima|error|failed/i.test(m)) log('console', m.slice(0, 240)); });
  await wait(9000);
  await js(`setInterval(() => document.querySelector('#whatsNew')?.remove(), 400)`);
  await snap('start');
  if (await js(`App.screen === 'auth'`)) { await tap(`() => document.querySelector('#authOffline')`, 'Continue without an account'); await wait(2500); }
  await js(`setInterval(() => document.querySelector('#whatsNew')?.remove(), 400)`);
  log('screen', await js('App.screen'));
  // Sahra in Arabic, as Omar uses it.
  await js(`settings.set({ lang: 'ar' }); applyI18n(); App.readyKey = null; true`);
  await wait(800);

  // Any link > Ready sites > Stardima.
  await tap(`() => document.querySelector('[data-pick="link"]')`, 'Any link card');
  await wait(1500);
  await tap(`() => document.querySelector('[data-link-tab="ready"]')`, 'Ready sites tab');
  await wait(1500);
  await snap('ready-sites');
  await tap(`() => document.querySelector('[data-site="stardima"]')`, 'Stardima tile');
  const home = await until(`App.screen === 'stardima' && document.querySelectorAll('#sdBody .poster-card').length`, 40000, 'Stardima home');
  log('HOME', { screen: await js('App.screen'), cards: home, rows: await js(`[...document.querySelectorAll('#sdBody .row h3')].map((h) => h.firstChild?.textContent + ' (' + h.closest('.row').querySelectorAll('.poster-card').length + ')')`),
    hero: await js(`document.querySelector('.sd-hero .hero-title')?.textContent`), arrows: await js(`document.querySelectorAll('#sdBody .row-arrow').length`) });
  await wait(2500);
  await pics('home');
  await snap('home');

  // A home page that comes back without its rows (as on one viewer's PC): Sahra runs the page once in a
  // hidden window, then asks again.
  log('EMPTY HOME test', await js(`(async () => { const k = 'h:' + StardimaCore.BASE + '/';
    Stardima.cache.set(k, { at: Date.now(), res: { status: 200, url: StardimaCore.BASE + '/', text: '<html><head><title>test</title></head><body></body></html>' } });
    for (const w of ['series', 'movies', 'new']) Stardima.cache.set('j:' + StardimaCore.listAddress(w, 1), { at: Date.now(), res: { status: 200, url: '', text: 'not a list' } });
    const t0 = Date.now(); try { const n = await Stardima.homeView(); return { ok: true, from: Stardima.homeFrom, nodes: n.length, rows: n[n.length - 1]?.querySelectorAll?.('.row').length, cards: n[n.length - 1]?.querySelectorAll?.('.poster-card').length, pics: n[n.length - 1]?.querySelectorAll?.('.poster-card img').length, ms: Date.now() - t0 }; } catch (e) { return { ok: false, err: e.message, ms: Date.now() - t0 }; } })()`));

  await js(`(() => { for (const w of ['series', 'movies', 'new']) Stardima.cache.delete('j:' + StardimaCore.listAddress(w, 1)); Stardima.cache.delete('h:' + StardimaCore.BASE + '/'); return true; })()`);
  log('DRAWN LINKS', await js(`(() => { const d = Stardima.cache.get('r:' + StardimaCore.BASE + '/')?.res; if (!d) return 'none'; const r = StardimaCore.fromLinks(d.rows); return { why: d.why, ms: d.ms, links: d.links, rawRows: d.rows.length, rows: r.length, cards: r.reduce((a, x) => a + x.items.length, 0), withPic: r.reduce((a, x) => a + x.items.filter((i) => i.poster).length, 0), first: r[0] && (r[0].title + ' / ' + r[0].items.slice(0, 3).map((i) => i.title).join(' | ')), drawnScan: StardimaCore.scan(d.html) }; })()`));
  for (const [name, url, json] of [['home.html', '/', false], ['aflam-json.txt', '/aflam', true], ['aflam-page.html', '/aflam', false], ['mosalsalat-json.txt', '/mosalsalat', true], ['newrelases-json.txt', '/newrelases', true]]) {
    const r = await js(`window.sahra.stardimaGet(StardimaCore.BASE + ${JSON.stringify(url)}, { json: ${json} }).then((r) => ({ status: r.status, url: r.url, text: r.text })).catch((e) => ({ status: 0, text: String(e) }))`);
    if (r) { fs.writeFileSync(path.join(OUT, name), `${r.status} ${r.url}\n` + r.text); log('SAVED', name, r.status, Math.round(String(r.text).length / 1024) + ' KB', String(r.text).slice(0, 120).replace(/\s+/g, ' ')); }
  }
  {
    // A film's and a series' pages and their player pages, as the site answers them now.
    const home = await js(`window.sahra.stardimaGet(StardimaCore.BASE + '/', {}).then((r) => r.text)`);
    const pick = (re) => (String(home || '').match(re) || [])[1];
    const movie = pick(/href="((?:https:\/\/www\.stardima\.com)?\/movie\/[^"#?]+)"/);
    const show = pick(/href="((?:https:\/\/www\.stardima\.com)?\/tvshow\/[^"#?\/]+)"/);
    for (const [name, u] of [['movie.html', movie], ['show.html', show]]) {
      if (!u) { log('SAVED', name, 'no link'); continue; }
      const full = u.startsWith('http') ? u : 'https://www.stardima.com' + u;
      const r = await js(`window.sahra.stardimaGet(${JSON.stringify(full)}, {}).then((r) => ({ status: r.status, url: r.url, text: r.text })).catch((e) => ({ status: 0, text: String(e) }))`);
      fs.writeFileSync(path.join(OUT, name), `${r.status} ${r.url}\n` + r.text);
      const d = await js(`StardimaCore.details(${JSON.stringify(r.text)}, ${JSON.stringify(full)})`);
      log('SAVED', name, r.status, Math.round(String(r.text).length / 1024) + ' KB', JSON.stringify(d).slice(0, 300));
      if (d?.play) {
        const pr = await js(`window.sahra.stardimaGet(${JSON.stringify(d.play)}, { referer: ${JSON.stringify(full)} }).then((r) => ({ status: r.status, url: r.url, text: r.text })).catch((e) => ({ status: 0, text: String(e) }))`);
        fs.writeFileSync(path.join(OUT, name.replace('.html', '-play.html')), `${pr.status} ${pr.url}\n` + pr.text);
        log('SAVED', name.replace('.html', '-play.html'), pr.status, JSON.stringify(await js(`StardimaCore.playPage(${JSON.stringify(pr.text)})`)).slice(0, 300));
      }
    }
  }
  // A home page whose links are on another of Stardima's addresses (as one viewer in Egypt gets it).
  log('OTHER ADDRESS HOME', await js(`(async () => { const k = 'h:' + StardimaCore.BASE + '/';
    const r = await window.sahra.stardimaGet(StardimaCore.BASE + '/', {});
    Stardima.cache.set(k, { at: Date.now(), res: { ...r, text: r.text.split('https://www.stardima.com').join('https://watch-vc.stardima.com.im') } });
    Stardima.cache.delete('r:' + StardimaCore.BASE + '/');
    try { const n = await Stardima.homeView(); const box = n[n.length - 1]; const first = box.querySelector('.poster-card'); return { from: Stardima.homeFrom, cards: box.querySelectorAll('.poster-card').length, hero: n.length > 1 }; } catch (e) { return { error: e.message }; } finally { Stardima.cache.delete(k); } })()`));
  // That other address itself, asked from here (it may answer only some places).
  for (const [name, u] of [['mirror-home.html', 'https://watch-vc.stardima.com.im/'], ['mirror-movie.html', 'https://watch-vc.stardima.com.im/movie/6b2041591bd58'], ['mirror-play.html', 'https://watch-vc.stardima.com.im/play/6b2041591bd58']]) {
    try {
      const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 20000);
      const r = await fetch(u, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' } });
      clearTimeout(tm);
      const t = await r.text();
      fs.writeFileSync(path.join(OUT, name), `${r.status} ${r.url}\n` + t);
      const hosts = [...new Set([...t.matchAll(/https?:\/\/([a-z0-9.-]+)\//gi)].map((m) => m[1]))].slice(0, 40);
      log('MIRROR', name, r.status, r.url, Math.round(t.length / 1024) + ' KB', hosts.join(' '));
    } catch (e) { log('MIRROR', name, 'failed', String(e.message || e)); }
  }
  log('PAGE SCAN', await js(`window.sahra.stardimaGet(StardimaCore.BASE + '/', {}).then((r) => r.status + ' ' + StardimaCore.scan(r.text))`));

  // The first row's arrow, as a viewer does with the mouse.
  await js(`document.querySelector('#sdBody .rows')?.scrollIntoView({ block: 'start', behavior: 'instant' })`);
  await wait(800);
  const firstRow = `document.querySelector('#sdBody .row .strip')`;
  await js(`(() => { const s = ${firstRow}; const r = s.getBoundingClientRect(); window.__sdRow = s; return true; })()`);
  const rr = await js(`(() => { const s = ${firstRow}; const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (rr) {
    win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(rr.x), y: Math.round(rr.y) });
    await wait(600);
    const before = await js(`Math.abs(${firstRow}.scrollLeft)`);
    await tap(`() => document.querySelector('#sdBody .row .row-arrow.next')`, 'row arrow next');
    await wait(1200);
    log('ROW ARROW moved the row', before, '->', await js(`Math.abs(${firstRow}.scrollLeft)`));
    await snap('home-row-arrow');
  }
  win.webContents.sendInputEvent({ type: 'mouseMove', x: 5, y: 5 });
  await wait(600);
  log('ROW ARROWS showing with no mouse over them', await js(`[...document.querySelectorAll('#sdBody .row-arrow.on')].filter((b) => +getComputedStyle(b).opacity > .5).length + ' of ' + document.querySelectorAll('#sdBody .row-arrow.on').length`));
  await js(`document.querySelector('#sdBody')?.scrollTo({ top: 0, behavior: 'instant' })`);
  await wait(500);
  const heroAt = `[...document.querySelectorAll('#sdBody .sd-dots button')].findIndex((b) => b.classList.contains('on'))`;
  const h0 = await js(heroAt);
  if (await tap(`() => document.querySelector('#sdBody .sd-hero-arrow.next')`, 'hero arrow next')) {
    await wait(900);
    const h1 = await js(heroAt);
    await tap(`() => document.querySelector('#sdBody .sd-hero-arrow.prev')`, 'hero arrow prev');
    await wait(900);
    log('HERO ARROWS', h0, '-> next', h1, '-> prev', await js(heroAt), 'of', await js(`document.querySelectorAll('#sdBody .sd-dots button').length`));
    await snap('home-hero-arrow');
  } else log('HERO ARROWS', 'none');

  // Films, and "Show more".
  await tap(`() => document.querySelector('#sdTabs [data-sd="movies"]')`, 'Films tab');
  const films = await until(`document.querySelectorAll('#sdBody .sd-grid .poster-card').length`, 30000, 'films');
  log('FILMS cards', films);
  await pics('films');
  await wait(4000);
  log('FILMS name-only cards after a look at their pages', await js(`document.querySelectorAll('#sdBody .sd-noimg').length`));
  await snap('films');
  if (await tap(`() => document.querySelector('#sdBody .sd-more')`, 'Show more')) {
    await until(`document.querySelectorAll('#sdBody .sd-grid .poster-card').length > ${films || 0}`, 20000, 'more films');
    log('FILMS after more', await js(`document.querySelectorAll('#sdBody .sd-grid .poster-card').length`));
  }

  // The site's filters: language, free or members, categories.
  log('FILTERS', await js(`[...document.querySelectorAll('#sdBody .sd-filters [role=group]')].map((g) => g.getAttribute('aria-label') + ': ' + g.querySelectorAll('.chip').length)`));
  await snap('films-filters');
  const firstFilm = () => js(`document.querySelector('#sdBody .sd-grid .poster-name')?.textContent || document.querySelector('#sdBody .empty b')?.textContent || ''`);
  const f0 = await firstFilm();
  for (const [what, pickChip] of [
    ['dubbed', `[...document.querySelectorAll('#sdBody .sd-filter-group .chip')].find((c) => /مدبلج/.test(c.textContent))`],
    ['free', `[...document.querySelectorAll('#sdBody .sd-filter-group .chip')].find((c) => /مجاني/.test(c.textContent))`],
    ['a category', `document.querySelectorAll('#sdBody .sd-cat-strip .chip')[3]`],
  ]) {
    const name = await js(`(${pickChip})?.textContent || ''`);
    if (!await tap(`() => ${pickChip}`, 'filter ' + what)) continue;
    await until(`!document.querySelector('#sdBody .loading-block') && (document.querySelectorAll('#sdBody .sd-grid .poster-card').length || document.querySelector('#sdBody .empty'))`, 30000, 'filtered films');
    log('FILTER', what, name, '->', await js(`document.querySelectorAll('#sdBody .sd-grid .poster-card').length`), 'cards, first:', await firstFilm(), '(before:', f0 + ')', 'filter:', JSON.stringify(await js(`Stardima.page?.filter`)));
  }
  await snap('films-filtered');
  if (await tap(`() => document.querySelector('#sdBody .sd-clear')`, 'clear filters')) {
    await until(`!document.querySelector('#sdBody .loading-block') && document.querySelectorAll('#sdBody .sd-grid .poster-card').length`, 30000, 'films again');
    log('FILTERS cleared ->', await js(`document.querySelectorAll('#sdBody .sd-grid .poster-card').length`), 'first:', await firstFilm());
  }

  // Suggestions while typing, before Enter.
  const sq = await js(`(() => { const n = [...document.querySelectorAll('#sdBody .poster-name')].map((x) => x.textContent.trim()).find((x) => x.split(' ')[0].length > 2); return n ? n.split(' ')[0] : 'كونان'; })()`);
  await tap(`() => document.querySelector('#sdSearch')`, 'search box');
  for (const ch of [...sq]) { win.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await wait(120); }
  const sugs = await until(`document.querySelectorAll('#sdSuggest:not(.hidden) .sd-sug:not(.sd-sug-all)').length`, 15000, 'suggestions');
  log('SUGGESTIONS', sq, '->', sugs, await js(`[...document.querySelectorAll('#sdSuggest .sd-sug b')].slice(0, 4).map((b) => b.textContent)`));
  await snap('search-suggestions');
  if (sugs) {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Down' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Down' });
    await wait(300);
    const want = await js(`document.querySelector('#sdSuggest .sd-sug.on b')?.textContent`);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
    await until(`document.querySelector('#sdBody .sd-title .hero-title')?.textContent`, 30000, 'title from a suggestion');
    log('SUGGESTION opened', want, '->', await js(`document.querySelector('#sdBody .sd-title .hero-title')?.textContent`));
  }
  await js(`(() => { const b = document.querySelector('#sdSearch'); b.value = ''; b.blur(); return true; })()`);
  await tap(`() => document.querySelector('#sdTabs [data-sd="movies"]')`, 'Films tab');
  await until(`document.querySelectorAll('#sdBody .sd-grid .poster-card').length`, 30000, 'films');

  // Titles that aren't out yet: look through the films for one with no video, and open it.
  const notOut = await js(`(async () => { const items = StardimaCore.list((await Stardima.get(StardimaCore.listAddress('movies', 1), { json: true })).text).items.concat(StardimaCore.list((await Stardima.get(StardimaCore.listAddress('movies', 2), { json: true })).text).items);
    for (const it of items) { try { const d = StardimaCore.details(await Stardima.text(it.url)); const pp = StardimaCore.playPage(await Stardima.text(d.play || StardimaCore.BASE + '/play/' + it.id));
      let none = !pp.video; if (!none) { const h = StardimaCore.hashOf(pp.video); const vp = h ? StardimaCore.videoPage(await Stardima.text(StardimaCore.VIDEO_HOST + '/watch/' + h, { referer: StardimaCore.BASE + '/' })) : { servers: [] }; none = !vp.servers.length; }
      if (none) return it; } catch (e) {} } return null; })()`);
  log('NOT OUT film found', notOut && notOut.title);
  if (notOut) {
    await js(`Stardima.openTitle(${JSON.stringify(notOut)})`);
    const shown = await until(`document.querySelector('#sdBody .sd-notout b')?.textContent`, 40000, 'not out note');
    log('NOT OUT note', shown, '| buttons left:', await js(`[...document.querySelectorAll('.sd-actions button')].map((b) => b.textContent)`));
    await snap('not-out');
    await js(`Stardima.back()`);
    await wait(1500);
  }

  // Search.
  const q = await js(`(() => { const n = [...document.querySelectorAll('#sdBody .poster-name')].map((x) => x.textContent.trim()).find((x) => x.split(' ')[0].length > 2); return n ? n.split(' ')[0] : 'كونان'; })()`);
  await tap(`() => document.querySelector('#sdSearch')`, 'search box');
  await js(`(() => { const b = document.querySelector('#sdSearch'); b.value = ${JSON.stringify(q)}; return true; })()`);
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' });
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
  const found = await until(`document.querySelectorAll('#sdBody .sd-grid .poster-card').length || (document.querySelector('#sdBody .empty') && -1)`, 30000, 'search');
  log('SEARCH', q, '->', found, await js(`document.querySelector('#sdBody .browse-head h2')?.textContent`));
  await snap('search');

  // A film: its page, then Watch.
  await tap(`() => document.querySelector('#sdTabs [data-sd="movies"]')`, 'Films tab');
  await until(`document.querySelectorAll('#sdBody .sd-grid .poster-card').length`, 30000, 'films');
  await tap(`() => [...document.querySelectorAll('#sdBody .sd-grid .poster-card')].find((c) => !c.classList.contains('sd-members'))`, 'a film');
  await until(`document.querySelector('#sdBody .sd-title .hero-title')?.textContent`, 30000, 'film page');
  log('FILM PAGE', await js(`({ title: document.querySelector('.sd-title .hero-title')?.textContent, meta: document.querySelector('.sd-title .meta')?.textContent, story: (document.querySelector('.sd-title .hero-plot')?.textContent || '').slice(0, 80), buttons: [...document.querySelectorAll('.sd-actions button')].map((b) => b.textContent) })`));
  await snap('film-page');
  const filmPage = await js(`Stardima.page?.url`);
  await tap(`() => document.querySelector('.sd-actions .btn-white')`, 'Watch');
  await until(`App.screen === 'player'`, 60000, 'player');
  await wait(3000);
  await snap('film-starting');
  await watchPlayback('film');
  await snap('film-playing');
  // Each server of this film: does Sahra find its video file?
  log('SERVERS', await js(`(async () => { const p = Stardima.playing; if (!p) return null; const out = {};
    for (const s of p.servers) { try { const m = await Stardima.resolve(p.hash, s); out[s.name] = m ? m.kind + ' ' + new URL(m.url).hostname : 'no video'; } catch (e) { out[s.name] = 'error ' + e.message; } } return out; })()`));
  // The server switch button.
  if (await tap(`() => [...document.querySelectorAll('#stage button')].find((b) => /السيرفر|Server/.test(b.getAttribute('aria-label') || b.title || ''))`, 'server switch')) {
    await wait(8000);
    await watchPlayback('film after server switch');
    await snap('film-other-server');
  }
  await js(`App.back()`);
  await wait(2500);
  log('after back', await js('App.screen'));
  if (await js(`App.screen !== 'stardima'`)) { await js(`App.go('stardima')`); await wait(1500); }

  // A series: its page with seasons and episodes, then an episode.
  await tap(`() => document.querySelector('#sdTabs [data-sd="series"]')`, 'Series tab');
  await until(`document.querySelectorAll('#sdBody .sd-grid .poster-card').length`, 30000, 'series');
  log('SERIES FILTERS', await js(`[...document.querySelectorAll('#sdBody .sd-filters [role=group]')].map((g) => g.getAttribute('aria-label') + ': ' + [...g.querySelectorAll('.chip')].map((c) => c.textContent).slice(0, 6).join('/'))`));
  await snap('series');
  await tap(`() => [...document.querySelectorAll('#sdBody .sd-grid .poster-card')].find((c) => !c.classList.contains('sd-members'))`, 'a series');
  const eps = await until(`document.querySelectorAll('#sdBody .sd-ep').length`, 40000, 'episodes');
  log('SERIES PAGE', await js(`({ title: document.querySelector('.sd-title .hero-title')?.textContent, seasons: [...document.querySelectorAll('.sd-seasons .chip')].map((c) => c.textContent), episodes: document.querySelectorAll('.sd-ep').length, members: document.querySelectorAll('.sd-ep.sd-members').length, buttons: [...document.querySelectorAll('.sd-actions button')].map((b) => b.textContent) })`));
  await snap('series-page');
  if (await js(`document.querySelectorAll('.sd-seasons .chip').length > 1`)) {
    await tap(`() => document.querySelectorAll('.sd-seasons .chip')[1]`, 'second season');
    await until(`document.querySelector('.sd-seasons .chip.active') === document.querySelectorAll('.sd-seasons .chip')[1] && document.querySelectorAll('#sdBody .sd-ep').length`, 20000, 'second season episodes');
    log('SEASON 2 episodes', await js(`document.querySelectorAll('#sdBody .sd-ep').length`));
    await snap('series-season-2');
    await tap(`() => document.querySelectorAll('.sd-seasons .chip')[0]`, 'first season');
    await until(`document.querySelectorAll('#sdBody .sd-ep').length`, 20000, 'first season episodes');
  }
  if (eps) {
    await tap(`() => [...document.querySelectorAll('#sdBody .sd-ep')].filter((e) => !e.classList.contains('sd-members'))[1] || document.querySelector('#sdBody .sd-ep:not(.sd-members)')`, 'an episode');
    await until(`App.screen === 'player'`, 60000, 'player');
    await wait(3000);
    await watchPlayback('episode');
    await snap('episode-playing');
    log('NEXT EPISODE button', await js(`[...document.querySelectorAll('#stage button')].map((b) => b.getAttribute('aria-label') || b.title || '').find((x) => /التالية|Next episode/.test(x)) || null`));
  }
  // Continue watching keeps the episode (saved every 15 s once it has played).
  await wait(16000);
  log('HISTORY', await js(`(Account.history || []).filter((h) => h.source?.platform === 'stardima').map((h) => ({ key: h.key, title: h.title, url: h.source.url, pos: h.position }))`));
  await js(`App.back()`);
  await wait(2000);

  // Downloads: an episode (the button beside it) and the film (its Download button), followed in the
  // Downloads tab. Whatever finishes is checked (its size) and then deleted; what doesn't is stopped.
  if (await js(`App.screen !== 'stardima'`)) { await js(`App.go('stardima')`); await wait(1500); }
  log('DOWNLOAD buttons', await js(`({ episodes: document.querySelectorAll('#sdBody .sd-ep-save').length, tab: !!document.querySelector('#sdTabs [data-sd="downloads"]') })`));
  await tap(`() => [...document.querySelectorAll('#sdBody .sd-ep-save')][0]`, 'download an episode');
  await wait(1500);
  log('TOAST', await toasts());
  if (filmPage) {
    await js(`Stardima.show({ view: 'title', url: ${JSON.stringify(filmPage)} })`);
    await until(`document.querySelector('#sdBody .sd-save')`, 30000, 'film download button');
    await js(`Stardima.savePrefer = 'mixdrop'`); // the film from the one-file server, the episode from the first server
    await tap(`() => document.querySelector('#sdBody .sd-save')`, 'download the film');
    await wait(1500);
    log('TOAST', await toasts());
  }
  await tap(`() => document.querySelector('#sdTabs [data-sd="downloads"]')`, 'Downloads tab');
  await until(`document.querySelectorAll('#sdBody .sd-dl').length`, 60000, 'downloads');
  const dls = () => js(`window.sahra.stardimaDownloads.list().then((l) => l.map((j) => ({ name: j.name, state: j.state, got: j.got, total: j.total, unit: j.unit, error: j.error || '', file: j.file ? j.file.split(/[\\\\/]/).pop() : '' })))`);
  let shotDl = false;
  for (let k = 0; k < 24; k++) { // up to 4 minutes
    const l = await dls();
    log('DOWNLOADS', l);
    if (!shotDl && l && l.some((j) => j.state === 'run' && j.got > 0)) { shotDl = true; await snap('downloads-running'); }
    if (l && l.length && l.every((j) => j.state !== 'run')) break;
    await wait(10000);
  }
  await snap('downloads');
  const sizes = await js(`window.sahra.stardimaDownloads.list().then((l) => l.filter((j) => j.state === 'done' && j.file).map((j) => j.file))`);
  for (const f of sizes || []) { try { const st = fs.statSync(f); const head = Buffer.alloc(12); const fd = fs.openSync(f, 'r'); fs.readSync(fd, head, 0, 12, 0); fs.closeSync(fd); log('SAVED FILE', path.basename(f), Math.round(st.size / 1e6) + ' MB', 'starts', head.toString('hex'), 'check', checkVideo(f, st.size)); } catch (e) { log('SAVED FILE unreadable', e.message); } }
  log('STOP + DELETE', await js(`(async () => { const D = window.sahra.stardimaDownloads; const l = await D.list(); for (const j of l) { if (j.state === 'run') await D.stop(j.id); if (j.file) await D.remove(j.file); } await new Promise((r) => setTimeout(r, 2500)); return (await D.list()).map((j) => j.state + ' ' + (j.file || '')); })()`));
  await snap('end');
  // Cartoon songs: the tab, its rows and lists, a search as you type, a song played with the site's karaoke words.
  try {
    if (await js(`App.screen !== 'stardima'`)) { await js(`App.go('stardima')`); await wait(1500); }
    await tap(`() => document.querySelector('#sdTabs [data-sd="songs"]')`, 'songs tab');
    const songRows = await until(`!document.querySelector('#sdBody .loading-block') && document.querySelectorAll('#sdBody .sd-song-list .song-li').length`, 45000, 'songs');
    log('SONGS', songRows, 'songs', await js(`({ rows: [...document.querySelectorAll('#sdBody .sd-song-rows .row h3')].map((h) => h.textContent + ' ' + h.closest('.row').querySelectorAll('.sd-song-card').length), lists: [...document.querySelectorAll('#sdBody .sd-song-lists .chip')].map((c) => c.textContent), sorts: [...document.querySelectorAll('#sdBody .sd-song-sorts .chip')].map((c) => c.textContent), placeholder: document.querySelector('#sdSearch').placeholder, problem: document.querySelector('#sdBody .empty')?.textContent || '' })`));
    await snap('songs');
    if (await tap(`() => document.querySelectorAll('#sdBody .sd-song-lists .chip')[2]`, 'a song list')) {
      await wait(600);
      log('SONGS list', await js(`document.querySelector('#sdBody .sd-song-listhead h3')?.textContent + ' | rows hidden: ' + document.querySelector('#sdBody .sd-song-rows').classList.contains('hidden') + ' | about: ' + document.querySelector('#sdBody .sd-song-about').textContent`));
      await tap(`() => document.querySelectorAll('#sdBody .sd-song-sorts .chip')[2]`, 'most played');
      await wait(400);
      log('SONGS most played first', await js(`[...document.querySelectorAll('#sdBody .sd-song-list .song-text b')].slice(0, 3).map((b) => b.textContent)`));
      await tap(`() => document.querySelectorAll('#sdBody .sd-song-lists .chip')[0]`, 'all songs');
      await wait(400);
    }
    await tap(`() => document.querySelector('#sdSearch')`, 'search box');
    for (const ch of [...'ماوكلي']) { win.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await wait(120); }
    await wait(900);
    log('SONGS search', await js(`({ shown: document.querySelectorAll('#sdBody .sd-song-list .song-li').length, first: document.querySelector('#sdBody .sd-song-list .song-text b')?.textContent, dropdown: !document.querySelector('#sdSuggest').classList.contains('hidden') })`));
    await snap('songs-search');
    await tap(`() => document.querySelectorAll('#sdBody .sd-song-sorts .chip')[0]`, 'newest');
    await wait(400);
    await tap(`() => [...document.querySelectorAll('#sdBody .sd-song-list .song-row')].find((b) => /بحلة/.test(b.textContent)) || document.querySelector('#sdBody .sd-song-list .song-row')`, 'play the song');
    await wait(4000);
    log('SONG lyrics hook', await js(`(async () => { const v = Music.current?.videoId, id = Stardima.songIds.get(v); let raw = ''; try { raw = id ? (await window.sahra.stardimaGet(StardimaCore.songLyricsAddress(id), { json: true })).text.slice(0, 160) : ''; } catch (e) { raw = String(e); } return { hooked: !!Stardima.lyricsHooked, ids: Stardima.songIds.size, v, id, raw }; })()`));
    await tap(`() => [...document.querySelectorAll('#stage button, .np button, [role=tab]')].find((b) => /^(Lyrics|الكلمات)$/.test(b.textContent.trim()))`, 'lyrics tab');
    await wait(6000);
    log('SONG playing', await js(`({ video: Player.source?.videoId, kind: Player.source?.kind, title: Player.source?.title, queue: Music.queue.length, from: Music.from, time: Math.round(Player.adapter?.state?.()?.time || document.querySelector('video, audio')?.currentTime || 0) })`));
    log('SONG lyrics', await js(`(async () => { const ly = await YTM.lyrics(Music.current); return ly ? { source: ly.source, lines: ly.lines.length, first: ly.lines.find((l) => l.line)?.line, at: ly.lines.find((l) => l.line)?.t } : null; })()`));
    await snap('song-playing');
    log('SONG lyrics on screen', await js(`[...document.querySelectorAll('.lyrics .lyric')].slice(0, 4).map((x) => x.textContent.trim()).filter(Boolean)`));
    await js(`(() => { try { Player.stop?.(); } catch {} })()`);
    await js(`document.querySelector('#sdSearch').value = ''`);
    await wait(1000);
  } catch (e) { log('SONGS failed', String(e.stack || e)); }

  log('HOSTS', Object.entries(hosts).sort((a, b) => b[1] - a[1]).slice(0, 50).map(([k, n]) => `${n} ${k}`));
  try { fs.copyFileSync(path.join(app.getPath('userData'), 'diagnostics.log'), path.join(OUT, 'diagnostics.log')); } catch {}
  dumpToLog();
  log('probe done');
}

module.exports = () => {
  app.whenReady().then(() => run().catch((e) => log('probe error', e.stack || e.message)).finally(() => setTimeout(() => app.exit(0), 1500)));
  setTimeout(() => { log('probe timeout'); try { dumpToLog(); } catch {} app.exit(0); }, 16 * 60 * 1000);
};
