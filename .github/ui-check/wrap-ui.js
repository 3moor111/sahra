// Temporary (removed before merge): the yearly recap in the real Sahra app, with a made-up year of watching.
// Run: xvfb-run electron .github/ui-check/wrap-ui.js
const fs = require('fs');
const { app, BrowserWindow } = require('electron');
const out = (line) => { try { fs.appendFileSync('wrap-out.txt', line + '\n'); } catch {} };
const log = (...a) => out(['WRAP', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))].join(' '));
process.on('uncaughtException', (e) => log('crash', String(e.stack || e)));
app.on('web-contents-created', (_e, wc) => wc.on('console-message', (...args) => {
  const d = args[0] && args[0].message !== undefined ? args[0] : { message: args[2], level: args[1] };
  if (/error|uncaught/i.test(String(d.message)) || String(d.level) === '3' || d.level === 'error') log('console', String(d.message).slice(0, 300));
}));
require('../../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let W;
const shot = async (name) => {
  try {
    const cap = await W.webContents.capturePage();
    const img = cap.resize({ width: Math.min(900, cap.getSize().width) }).toJPEG(55).toString('base64');
    for (let i = 0; i < img.length; i += 3000) out(`IMG wrap-${name} ${String(i / 3000).padStart(4, '0')} ${img.slice(i, i + 3000)}`);
  } catch (e) { log('shot failed', name, String(e)); }
};
const js = (code) => W.webContents.executeJavaScript(code).catch((e) => 'ERR ' + String(e && e.message || e));
const step = async (name, code, wait = 0) => { const r = await js(code); log(name, r); if (wait) await sleep(wait); return r; };
const PAGE = `JSON.stringify({ i: Wrapped.i, n: Wrapped.slides.length, theme: (document.querySelector('.wrap-stage') || {}).dataset?.theme, paused: Wrapped.paused, open: !!document.querySelector('.wrap-ov'), text: ((document.querySelector('.wrap-slide') || {}).innerText || '').replace(/\\s+/g, ' ').slice(0, 260) })`;

// A made-up year: series, films, live channels, a platform, YouTube, songs, rooms with friends, late nights.

// Real YouTube ids for the made-up songs and videos, so covers and thumbnails show (YouTube is reachable on GitHub's machines).
async function ytId(q, fallback) {
  try {
    // YouTube stops answering quick searches after about ten, so space them out and try twice.
    for (let k = 0; k < 3; k++) {
      await new Promise((ok) => setTimeout(ok, 900 + k * 2500));
      const r = await fetch('https://www.youtube.com/results?search_query=' + encodeURIComponent(q), { headers: { 'accept-language': 'en', 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36' } });
      const m = /"videoId":"([\w-]{11})"/.exec(await r.text());
      if (m) return m[1];
    }
    return fallback;
  } catch { return fallback; }
}
async function realSeed(seed) {
  const ids = {
    song1aaaaaa: 'pV7FVUUozME', // found by a search on an earlier run
    okomr7aaaaa: '6hmfOaZktVU', // found by a search on an earlier run
    okatl8aaaaa: '2whmXHrAvs0', // found by a search on an earlier run
    okalf9aaaaa: 'mSTM7V5xUVE', // found by a search on an earlier run
    song2bbbbbb: '4NRXx6U8ABQ', // found by a search on an earlier run
    song3cccccc: 'EgmXTmj62ic', // found by a search on an earlier run
    song4dddddd: 'XXYlFuWEuKI', // found by a search on an earlier run
    song5eeeeee: '4GETehyPo2Y', // found by a search on an earlier run
    song6ffffff: 'le0iX0u2484', // found by a search on an earlier run
    abc123def45: 'j02OZRjf2d8', // found by a search on an earlier run
    dahih2bbbbb: 'Gi0D5vHzimE', // found by a search on an earlier run
    kurzgcccccc: 'QOCaacO8wus', // found by a search on an earlier run
    mrbeastdddd: 'N0-9q92udLE', // found by a search on an earlier run
    elzeroeeeee: await ytId('Elzero Web School learn javascript', 'elzeroeeeee'),
    tedfffffffg: await ytId('TED talk', 'tedfffffffg'),
  };
  log('yt ids', ids);
  let s = seed;
  for (const [k, v] of Object.entries(ids)) s = s.split(k).join(v);
  return s.replace("'beIN Sports 1', {}", "'beIN Sports 1', { img: 'https://www.google.com/s2/favicons?domain=beinsports.com&sz=256' }")
    .replace("'ON E', {}", "'ON E', { img: 'https://www.google.com/s2/favicons?domain=one.eg&sz=256' }")
    .replace("'MBC Masr', {}", "'MBC Masr', { img: 'https://www.google.com/s2/favicons?domain=mbc.net&sz=256' }");
}

const SEED = `(() => {
  const y = new Date().getFullYear(); const rows = [];
  const day = (m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  const add = (d, c, i, t, m, s, p) => rows.push({ d, c, i, t, m: m || {}, s, p });
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= (m === 12 ? 15 : 26); d += (m % 3) + 1) {
    const dd = day(m, d);
    const hr = (h, c, s) => add(dd, 'hour', h + '|' + c, '', {}, s, 0);
    add(dd, 'series', 'breaking bad', 'Breaking Bad', {}, 2400 + m * 60, 2); hr(23, 'series', 2400);
    if (d % 2) add(dd, 'series', 'the office', 'The Office', {}, 1300, 2);
    if (d % 3 === 0) add(dd, 'series', 'el kebeer', 'الكبير أوي', {}, 1500, 1);
    if (d % 5 === 0) add(dd, 'series', 'dark', 'Dark', {}, 2800, 1);
    if (d === 7) add(dd, 'series', 'breaking bad', 'Breaking Bad', {}, 14000, 4);
    if (d % 5 === 0) add(dd, 'movie', 'inception', 'Inception', {}, 5400, m % 2 ? 2 : 1);
    if (d % 7 === 0) add(dd, 'movie', 'el feel el azraq', 'الفيل الأزرق', {}, 6000, 1);
    if (d % 9 === 0) add(dd, 'movie', 'interstellar', 'Interstellar', {}, 5000, 1);
    if (m === 8 && d < 5) add(dd, 'movie', 'oppenheimer', 'Oppenheimer', {}, 10800, 1);
    if (d % 4 === 0) { add(dd, 'live', 'bein sports 1', 'beIN Sports 1', {}, 3600, 1); hr(21, 'live', 3600); }
    if (d % 8 === 0) add(dd, 'live', 'on e', 'ON E', {}, 1800, 1);
    if (d % 10 === 0) add(dd, 'live', 'mbc masr', 'MBC Masr', {}, 1500, 1);
    if (d % 6 === 0) add(dd, 'platform', 'shahid|el hashashin', 'الحشاشين', { pf: 'Shahid' }, 2700, 1);
    if (d % 6 === 1) add(dd, 'platform', 'shahid|grand hotel', 'جراند أوتيل', { pf: 'Shahid' }, 1500, 1);
    if (d % 9 === 2) add(dd, 'platform', 'netflix|stranger things', 'Stranger Things', { pf: 'Netflix' }, 2600, 1);
    if (d % 11 === 3) add(dd, 'platform', 'watchit|el ekhtyar', 'الاختيار', { pf: 'WATCH IT' }, 1700, 1);
    add(dd, 'youtube', 'dQw4w9WgXcQ', 'Never Gonna Give You Up', { ch: 'Rick Astley' }, 400, 1); hr(16, 'youtube', 400);
    if (d % 3 === 0) add(dd, 'youtube', 'abc123def45', 'الدحيح | الذكاء الاصطناعي', { ch: 'الدحيح' }, 900, 1);
    if (d % 3 === 1) add(dd, 'youtube', 'dahih2bbbbb', 'الدحيح | الأهرامات', { ch: 'الدحيح' }, 800, 1);
    if (d % 4 === 2) add(dd, 'youtube', 'kurzgcccccc', 'What Is Life?', { ch: 'Kurzgesagt' }, 600, 1);
    if (d % 5 === 1) add(dd, 'youtube', 'mrbeastdddd', 'MrBeast challenge', { ch: 'MrBeast' }, 700, 1);
    if (d % 6 === 2) add(dd, 'youtube', 'elzeroeeeee', 'Learn JavaScript', { ch: 'Elzero Web School' }, 500, 1);
    if (d % 7 === 3) add(dd, 'youtube', 'tedfffffffg', 'TED talk', { ch: 'TED' }, 450, 1);
    add(dd, 'music', 'song1aaaaaa', 'ظلمنا الحب', { a: 'أم كلثوم', art: '' }, 700, m === 9 && d === 10 ? 9 : 3); hr(1, 'music', 700);
    if (d % 3 === 0) add(dd, 'music', 'okomr7aaaaa', 'انت عمري', { a: 'أم كلثوم', art: '' }, 160, 1);
    if (d % 4 === 0) add(dd, 'music', 'okatl8aaaaa', 'الأطلال', { a: 'أم كلثوم', art: '' }, 150, 1);
    if (d % 5 === 0) add(dd, 'music', 'okalf9aaaaa', 'ألف ليلة وليلة', { a: 'أم كلثوم', art: '' }, 140, 1);
    add(dd, 'music', 'song2bbbbbb', 'Blinding Lights', { a: 'The Weeknd', art: '' }, 500, 2); hr(9, 'music', 300); hr(14, 'music', 200);
    if (d % 2) add(dd, 'music', 'song3cccccc', 'تملي معاك', { a: 'عمرو دياب', art: '' }, 400, 2);
    if (m >= 3 && d % 3 === 0) add(dd, 'music', 'song4dddddd', 'Save Your Tears', { a: 'The Weeknd', art: '' }, 380, 2);
    if (m >= 5 && d % 4 === 1) add(dd, 'music', 'song5eeeeee', 'إزاي', { a: 'محمد منير', art: '' }, 300, 1);
    if (m >= 9 && d % 2 === 0) add(dd, 'music', 'song6ffffff', 'Bahebak', { a: 'Wegz', art: '' }, 260, 2);
    hr(20, 'music', 400);
    if (d % 4 === 1) { add(dd, 'room', 'AB12CD', '', {}, 3200, 1); add(dd, 'people', 'mona', 'Mona', {}, 3200, 0); if (m > 6) add(dd, 'people', 'karim', 'Karim', {}, 1800, 0); }
  }
  Activity.ledger.clear();
  Activity.ledger.add(rows, false);
  return rows.length;
})()`;

app.whenReady().then(async () => {
  for (let i = 0; i < 60 && !(W = BrowserWindow.getAllWindows()[0]); i++) await sleep(500);
  if (!W) { log('no window'); return app.exit(1); }
  W.setMinimumSize(320, 480); W.setSize(1400, 900);
  if (W.webContents.isLoading()) await new Promise((r) => W.webContents.once('did-finish-load', r));
  await sleep(6000);
  await step('loaded', `JSON.stringify({ Activity: typeof Activity, Wrapped: typeof Wrapped, core: typeof WrappedCore, on: Activity.on, season: WrappedCore.seasonYear() })`);
  await step('setup', `(() => { settings.set({ lang: 'ar', name: 'Omar' }); applyI18n(); App.go('menu', { instant: true }); return App.screen; })()`, 2000);

  // 1. Counting: a pretend player playing an episode, then a song from the music player.
  await step('tick episode', `(() => {
    const P = Player; const keep = { adapter: P.adapter, source: P.source, kind: P.kind };
    let tt = 10; const fake = { state: () => ({ time: (tt += 5), paused: false }) };
    try { P.adapter = fake; P.source = { kind: 'iptv', title: 'Lost S02E03', seriesId: '7' }; P.kind = 'iptv'; } catch (e) { return 'cannot fake player ' + e.message; }
    Activity.last = null; Activity.tick(); Activity.last.at -= 5000; Activity.tick(); Activity.last.at -= 5000; Activity.tick();
    try { P.adapter = keep.adapter; P.source = keep.source; P.kind = keep.kind; } catch {}
    Activity.music({ videoId: 'zzz111yyy22', title: 'Test song', artist: 'Tester' }, 40);
    const rows = Activity.ledger.rows(new Date().getFullYear(), false);
    return JSON.stringify(rows.filter((r) => /lost|zzz111/i.test(r.i) || r.c === 'hour').slice(0, 5));
  })()`);
  await step('record off', `(() => { Activity.setOn(false); const before = Activity.ledger.rows(null, false).length; Activity.music({ videoId: 'offoffoff00', title: 'x', artist: 'y' }, 90); const after = Activity.ledger.rows(null, false).length; Activity.setOn(true); return JSON.stringify({ before, after, on: Activity.on }); })()`);

  // 2. A full year, the home banner and the settings panel.
  log('seeded rows', await js(await realSeed(SEED)));
  await step('summary', `JSON.stringify((() => { const s = WrappedCore.summarize(Activity.ledger.rows(new Date().getFullYear(), false), new Date().getFullYear()); return { total: Math.round(s.total / 3600) + 'h', days: s.activeDays, streak: s.streak, persona: s.persona, peak: s.peakHour, top: s.series[0] && s.series[0].title, artist: s.artists[0] && s.artists[0].title, people: s.people.map((p) => p.title) }; })())`);
  await step('banner', `(async () => { await Wrapped.homeBanner(); const b = document.querySelector('#wrapBanner'); return JSON.stringify({ hidden: b.classList.contains('hidden'), text: b.innerText.replace(/\\s+/g, ' ') }); })()`, 800);
  await shot('home-banner');
  await step('settings', `(async () => { App.go('settings'); await new Promise((r) => setTimeout(r, 900)); const p = document.querySelector('#wrapPanel'); p.scrollIntoView({ block: 'center' }); return JSON.stringify({ shown: !!p.offsetParent, switchOn: document.querySelector('#setWrapRecord').checked, text: p.innerText.replace(/\\s+/g, ' ').slice(0, 200) }); })()`, 800);
  await shot('settings-panel');

  // 3. The story in Arabic, page by page.
  await step('open from settings', `(async () => { document.querySelector('#wrapOpen').click(); for (let k = 0; k < 40 && !Wrapped.slides.length; k++) await new Promise((r) => setTimeout(r, 250)); Wrapped.setPaused(true); return ${PAGE}; })()`, 2200);
  const n = Number(await js('Wrapped.slides.length')) || 0;
  log('pages', n, await js(`JSON.stringify(Wrapped.slides.map((s) => s.theme))`));
  for (let k = 0; k < n; k++) {
    await js(`(() => { Wrapped.go(${k}); Wrapped.setPaused(true); })()`);
    await sleep(2300); // numbers finish counting up
    log('page', k, await js(PAGE));
    await shot(`ar-${String(k).padStart(2, '0')}`);
  }
  // keys: back (right arrow in Arabic), forward (left), space pauses, Esc closes
  await step('key back', `(() => { Wrapped.go(3); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); return Wrapped.i; })()`);
  await step('key fwd', `(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); return Wrapped.i; })()`);
  await step('key space', `(() => { Wrapped.setPaused(false); document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); return Wrapped.paused; })()`);
  await step('auto advance', `(async () => { Wrapped.setPaused(false); Wrapped.go(1); Wrapped.SLIDE_MS = 1200; await new Promise((r) => setTimeout(r, 2000)); const i = Wrapped.i; Wrapped.SLIDE_MS = 7000; Wrapped.setPaused(true); return i; })()`);
  await step('tap far', `(() => { Wrapped.go(2); document.querySelector('.wrap-tap.far').click(); return Wrapped.i; })()`);
  await step('tap near', `(() => { document.querySelector('.wrap-tap.near').click(); return Wrapped.i; })()`);
  await step('picture', `(async () => { const d = await Wrapped.picture(Wrapped.stats); return d.slice(0, 22) + ' ' + d.length; })()`);
  await step('picture shown', `(async () => { const d = await Wrapped.picture(Wrapped.stats); const im = document.createElement('img'); im.src = d; im.id = 'pic'; im.style = 'position:fixed;inset:0;margin:auto;height:96vh;z-index:99999;box-shadow:0 0 0 9999px #000'; document.body.append(im); await new Promise((r) => setTimeout(r, 800)); return im.naturalWidth + 'x' + im.naturalHeight; })()`);
  await shot('picture-ar');
  await js(`document.querySelector('#pic').remove()`);
  await step('key esc', `(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return !!document.querySelector('.wrap-ov'); })()`);

  // 4. English, and a phone-sized window.
  await step('english', `(() => { settings.set({ lang: 'en' }); applyI18n(); return settings.get().lang; })()`);
  await step('open en', `(async () => { Wrapped.open(); for (let k = 0; k < 40 && !(Wrapped.ov && Wrapped.slides.length && Wrapped.i >= 0); k++) await new Promise((r) => setTimeout(r, 250)); Wrapped.setPaused(true); return ${PAGE}; })()`, 1500);
  for (const k of [0, 1, 2, 3, 6, 9]) {
    await js(`(() => { Wrapped.go(Math.min(${k}, Wrapped.slides.length - 1)); Wrapped.setPaused(true); })()`); await sleep(2300);
    log('en page', k, await js(PAGE));
    await shot(`en-${k}`);
  }
  await js(`(() => { Wrapped.go(Wrapped.slides.length - 1); Wrapped.setPaused(true); })()`); await sleep(2300);
  log('en last', await js(PAGE)); await shot('en-last');
  await js('Wrapped.close()');
  W.setSize(420, 860); await sleep(800);
  await step('phone ar', `(async () => { settings.set({ lang: 'ar' }); applyI18n(); Wrapped.open(); for (let k = 0; k < 40 && !(Wrapped.ov && Wrapped.slides.length && Wrapped.i >= 0); k++) await new Promise((r) => setTimeout(r, 250)); Wrapped.setPaused(true); return ${PAGE}; })()`, 1500);
  for (const k of [1, 4, 7]) { await js(`(() => { Wrapped.go(Math.min(${k}, Wrapped.slides.length - 1)); Wrapped.setPaused(true); })()`); await sleep(2300); await shot(`phone-${k}`); }
  await js(`(() => { Wrapped.go(Wrapped.slides.length - 1); Wrapped.setPaused(true); })()`); await sleep(2300); await shot('phone-last');
  await js('Wrapped.close()');
  W.setSize(1400, 900); await sleep(500);

  // 5. Nothing recorded yet, and delete.
  await step('forget', `(async () => { window.confirm = () => true; App.go('settings'); await new Promise((r) => setTimeout(r, 600)); document.querySelector('#wrapForget').click(); await new Promise((r) => setTimeout(r, 800)); return Activity.ledger.rows(null, false).length; })()`);
  await step('empty', `(async () => { Wrapped.open(); await new Promise((r) => setTimeout(r, 2000)); return ${PAGE}; })()`);
  await shot('empty');
  await step('banner after delete', `(async () => { Wrapped.close(); await Wrapped.homeBanner(); return document.querySelector('#wrapBanner').classList.contains('hidden'); })()`);
  log('done');
  app.exit(0);
});
