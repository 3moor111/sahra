// Temporary (removed before merge): records a video of the yearly recap, as someone would see it.
// MODE=desktop or phone. Run under Xvfb with ffmpeg recording the screen.
const fs = require('fs');
const { app, BrowserWindow } = require('electron');
const MODE = process.env.MODE || 'desktop';
const log = (...a) => { try { fs.appendFileSync('video-out.txt', ['VID', MODE, ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))].join(' ') + '\n'); } catch {} };
process.on('uncaughtException', (e) => log('crash', String(e.stack || e)));
require('../../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let W;
const js = (code) => W.webContents.executeJavaScript(code).catch((e) => 'ERR ' + String(e && e.message || e));
// A made-up year: series, films, live channels, a platform, YouTube, songs, rooms with friends, late nights.
const SEED = `(() => {
  const y = new Date().getFullYear(); const rows = [];
  const day = (m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  const add = (d, c, i, t, m, s, p) => rows.push({ d, c, i, t, m: m || {}, s, p });
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= (m === 12 ? 15 : 26); d += (m % 3) + 1) {
    const dd = day(m, d);
    add(dd, 'series', 'breaking bad', 'Breaking Bad', {}, 2400 + m * 60, 1);
    if (d % 2) add(dd, 'series', 'the office', 'The Office', {}, 1300, 1);
    if (d % 5 === 0) add(dd, 'movie', 'inception', 'Inception', {}, 5400, 1);
    if (d % 7 === 0) add(dd, 'movie', 'el feel el azraq', 'الفيل الأزرق', {}, 6000, 1);
    if (d % 4 === 0) add(dd, 'live', 'bein sports 1', 'beIN Sports 1', {}, 3600, 1);
    if (d % 6 === 0) add(dd, 'platform', 'shahid|el hashashin', 'الحشاشين', { pf: 'Shahid' }, 2700, 1);
    add(dd, 'youtube', 'dQw4w9WgXcQ', 'Never Gonna Give You Up', { ch: 'Rick Astley' }, 400, 1);
    if (d % 3 === 0) add(dd, 'youtube', 'abc123def45', 'الدحيح | الذكاء الاصطناعي', { ch: 'الدحيح' }, 900, 1);
    add(dd, 'music', 'song1aaaaaa', 'ظلمنا الحب', { a: 'عمرو دياب', art: '' }, 700, 3);
    add(dd, 'music', 'song2bbbbbb', 'Blinding Lights', { a: 'The Weeknd', art: '' }, 500, 2);
    if (d % 2) add(dd, 'music', 'song3cccccc', 'تملي معاك', { a: 'عمرو دياب', art: '' }, 400, 2);
    add(dd, 'hour', '23', '', {}, 3000, 0); add(dd, 'hour', '1', '', {}, 2600, 0); add(dd, 'hour', '20', '', {}, 2200, 0);
    if (d % 4 === 1) { add(dd, 'room', 'AB12CD', '', {}, 3200, 1); add(dd, 'people', 'mona', 'Mona', {}, 3200, 0); if (m > 6) add(dd, 'people', 'karim', 'Karim', {}, 1800, 0); }
  }
  Activity.ledger.clear();
  Activity.ledger.add(rows, false);
  return rows.length;
})()`;


app.whenReady().then(async () => {
  for (let i = 0; i < 60 && !(W = BrowserWindow.getAllWindows()[0]); i++) await sleep(500);
  if (!W) { log('no window'); return app.exit(1); }
  const b = MODE === 'phone' ? { x: 0, y: 0, width: 430, height: 860 } : { x: 0, y: 0, width: 1280, height: 800 };
  W.setBounds(b);
  if (W.webContents.isLoading()) await new Promise((r) => W.webContents.once('did-finish-load', r));
  await sleep(5000);
  log('setup', await js(`(() => { settings.set({ lang: 'ar', name: 'Omar' }); applyI18n(); App.go('menu', { instant: true }); return 1; })()`));
  log('seed', await js(SEED));
  await js(`Wrapped.homeBanner()`);
  await sleep(1500);
  fs.writeFileSync('rec-start', '1'); // ffmpeg starts now
  await sleep(1500);
  // home with the banner; on a phone, scroll it into view first
  await js(`(() => { const b = document.querySelector('#wrapBanner'); b.scrollIntoView({ behavior: 'smooth', block: 'center' }); return !b.classList.contains('hidden'); })()`);
  await sleep(3500);
  await js(`document.querySelector('#wrapBanner').click()`);
  // the story plays by itself, page after page
  for (let k = 0; k < 400; k++) { await sleep(500); if (await js('Wrapped.last && Wrapped.ov ? 1 : 0') === 1) break; }
  log('pages', await js('Wrapped.slides.length'));
  await sleep(5000);
  // the picture it saves
  await js(`(async () => { const d = await Wrapped.picture(Wrapped.stats); const im = document.createElement('img'); im.src = d; im.id = 'pic'; im.style = 'position:fixed;inset:0;margin:auto;height:94vh;max-width:96vw;object-fit:contain;z-index:99999;border-radius:18px;box-shadow:0 0 0 9999px rgba(0,0,0,.85)'; document.body.append(im); return 1; })()`);
  await sleep(4500);
  await js(`(() => { document.querySelector('#pic').remove(); Wrapped.close(); App.go('settings'); return 1; })()`);
  await sleep(1200);
  await js(`document.querySelector('#wrapPanel').scrollIntoView({ behavior: 'smooth', block: 'center' })`);
  await sleep(4000);
  fs.writeFileSync('rec-stop', '1');
  await sleep(1500);
  log('done');
  app.exit(0);
});
