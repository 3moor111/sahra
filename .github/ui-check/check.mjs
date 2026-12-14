// Temporary: draws the real renderer (preview build) in Chrome and saves pictures and measurements,
// so layout fixes can be checked on a real screen before a release. Not part of the app.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve('ui-out');
fs.mkdirSync(out, { recursive: true });
const page0 = 'file://' + path.resolve('preview/sahra-preview.html');
const androidCss = fs.readFileSync('mobile/android.css', 'utf8');
const log = [];
const show = async (page, name) => {
  const b = (await page.screenshot({ type: 'jpeg', quality: 50, scale: 'css' })).toString('base64');
  for (let i = 0; i < b.length; i += 2000) console.log(`IMG ${name} ${String(i / 2000).padStart(4, '0')} ${b.slice(i, i + 2000)}`);
};
const note = (...a) => { const s = a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); log.push(s); console.log(s); };

const svg = (w, h, c1, c2, label) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><rect x="4" y="4" width="${w - 8}" height="${h - 8}" fill="none" stroke="#fff" stroke-width="8"/><text x="50%" y="50%" font-size="${Math.round(h / 8)}" text-anchor="middle" fill="#fff" font-family="sans-serif">${label}</text></svg>`);

async function boot(browser, { mobile, size }) {
  const ctx = await browser.newContext(mobile
    ? { viewport: size || { width: 412, height: 915 }, deviceScaleFactor: 1, hasTouch: true }
    : { viewport: { width: 1534, height: 862 }, deviceScaleFactor: 1.25 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => note('PAGEERROR', mobile ? 'm' : 'd', String(e.stack || e).slice(0, 500)));
  await page.addInitScript(({ css, mobile }) => {
    window.SAHRA_PREVIEW = true;
    if (mobile) {
      // The page has no <html> yet when this runs, so the classes and the Android styles go in once it does.
      addEventListener('DOMContentLoaded', () => { document.documentElement.classList.add('android', 'touch'); const s = document.createElement('style'); s.textContent = css; document.head.append(s); });
    }
  }, { css: androidCss, mobile });
  await page.goto(page0);
  await page.waitForTimeout(3500);
  await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.click(); });
  await page.waitForTimeout(1500);
  return { ctx, page };
}

const picks = (S) => ({
  film: { id: 'film', media: false, title: 'Avengers: Doomsday', by: 'Film · Trending today', label: 'Watch', url: S.film, mode: 'wide' },
  song: { id: 'last', media: true, title: 'عيد الحب', by: 'Sultan Khalifa', label: 'Continue', url: S.song, mode: 'wall' },
  song2: { id: 'singer', media: true, title: 'Amr Diab', by: 'Singer', label: 'Listen', url: S.square, mode: 'wall' },
  tall: { id: 'series', media: false, title: 'A Series With A Long Title', by: 'Series · Trending today', label: 'Watch', url: S.tall, mode: 'tall' },
});

async function setSlides(page, S) {
  await page.evaluate(({ P, tiles }) => {
    const mk = (p) => ({ ...p, button: { label: p.label, run() {} }, pic: async () => ({ url: p.url, mode: p.mode, tiles, ar: p.mode === 'wall' ? (p.id === 'last' ? '16 / 10' : '1 / 1') : undefined }) });
    App.go?.('menu');
    App.lastSlide = mk(P.song);
    App.picks = [mk(P.film), mk(P.tall), mk(P.song2)];
    App.slidesShown = false;
    App.showSlide(0);
  }, { P: picks(S), tiles: Array.from({ length: 12 }, (_, i) => S.tiles[i % S.tiles.length]) });
  await page.waitForTimeout(1500);
}

async function heroState(page) {
  return page.evaluate(() => {
    const r = (s) => { const n = document.querySelector(s); if (!n) return null; const b = n.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
    return { at: App.slideAt, empty: document.getElementById('homeHero')?.classList.contains('empty'), title: document.querySelector('#homeFeature .home-title')?.textContent,
      hero: r('#homeHero'), art: r('#homeArt'), cover: r('#homeCover'), coverOn: document.getElementById('homeCover')?.classList.contains('on'),
      greet: r('#greeting'), feature: r('#homeFeature'), title_r: r('#homeFeature .home-title') };
  });
}

async function musicFrames(page, tag, songs, mobile) {
  const shots = [16, 120, 400, 900, 2000];
  await page.evaluate((songs) => { window.__frames = []; Music.play(songs, 0); }, songs);
  const t0 = Date.now();
  for (const t of shots) {
    const wait = t - (Date.now() - t0); if (wait > 0) await page.waitForTimeout(wait);
    const m = await page.evaluate(() => {
      const r = (s) => { const n = document.querySelector(s); if (!n) return null; const b = n.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
      return { screen: App.screen, cls: document.querySelector('#s-player')?.className, stageKids: [...document.querySelectorAll('#stage > *')].map((n) => n.className),
        stage: r('#stage'), music: r('.np-music'), main: r('.np-main'), left: r('.np-left'), right: r('.np-right'), media: r('.np-media'), cover: r('.np-cover:not(.np-ghost)'), pos: getComputedStyle(document.querySelector('.np-music') || document.body).position };
    });
    note(tag, 'open', t + 'ms', m);
    await page.screenshot({ path: `${out}/${tag}-music-open-${t}ms.png` }); if (t === 120 || t === 2000) await show(page, `${tag}-music-${t}`);
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const S = { film: svg(1280, 720, '#1b4d7a', '#7a1b3c', 'FILM 16:9'), song: svg(640, 400, '#d9a07a', '#f0d8c0', 'SONG 16:10'), square: svg(500, 500, '#2a7a4a', '#0c2a1a', 'SQUARE'),
  tall: svg(600, 900, '#5a2a7a', '#1a0c2a', 'POSTER'), tiles: [svg(300, 300, '#444', '#222', 'a'), svg(300, 300, '#633', '#311', 'b'), svg(300, 300, '#336', '#113', 'c')] };
const songs = [
  { videoId: 'aaaaaaaaaaa', title: 'AL9ERCH', artist: 'Test Singer', art: S.square, duration: '3:17' },
  { videoId: 'bbbbbbbbbbb', title: 'Second Song', artist: 'Other', art: S.song, duration: '4:02' },
];

for (const mobile of [false, true]) {
  const tag = mobile ? 'android' : 'desktop';
  const { ctx, page } = await boot(browser, { mobile });
  await page.screenshot({ path: `${out}/${tag}-0-start.png` });
  await setSlides(page, S);
  for (let k = 0; k < 4; k++) {
    note(tag, 'slide', k, await heroState(page));
    await page.screenshot({ path: `${out}/${tag}-slide-${k}.png` }); await show(page, `${tag}-slide-${k}`);
    await page.evaluate(() => { App.showSlide((App.slideAt || 0) + 1); });
    await page.waitForTimeout(1200);
  }
  // Back from the first slide
  await page.evaluate(() => App.showSlide(0));
  await page.waitForTimeout(1200);
  const prev = await page.$('.home-slide-arrow.prev');
  if (prev && await prev.isVisible()) await prev.click(); else await page.evaluate(() => document.querySelector('.home-slide-arrow.prev')?.click());
  await page.waitForTimeout(1200);
  note(tag, 'after back on first slide', await heroState(page));
  await page.screenshot({ path: `${out}/${tag}-back-from-first.png` });

  await musicFrames(page, tag, songs, mobile);
  // Next song
  await page.evaluate(() => Music.next());
  for (const t of [60, 300, 900]) {
    await page.waitForTimeout(t === 60 ? 60 : t === 300 ? 240 : 600);
    note(tag, 'next', t + 'ms', await page.evaluate(() => { const b = document.querySelector('.np-cover:not(.np-ghost)')?.getBoundingClientRect(); return b && [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }));
    await page.screenshot({ path: `${out}/${tag}-music-next-${t}ms.png` });
  }
  // Pause button: real presses (down, hold, up) while the time keeps ticking
  if (!mobile) {
    let ok = 0;
    for (let k = 0; k < 12; k++) {
      const before = await page.evaluate(() => Player.adapter?.last?.paused);
      const b = await (await page.$('.np-play')).boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down(); await page.waitForTimeout(90 + (k % 4) * 40); await page.mouse.up();
      await page.waitForTimeout(350);
      const after = await page.evaluate(() => Player.adapter?.last?.paused);
      if (after !== before) ok++;
    }
    note(tag, 'pause presses that worked', ok, 'of 12');
  }
  await ctx.close();
}

// Tablets: the seven home tiles, each one's box and whether its chip and its name overlap.
for (const size of [{ width: 1280, height: 800 }, { width: 1024, height: 600 }, { width: 800, height: 1280 }, { width: 915, height: 412 }]) {
  const tag = `tablet-${size.width}x${size.height}`;
  const { ctx, page } = await boot(browser, { mobile: true, size });
  await page.evaluate(() => App.go?.('menu'));
  await page.waitForTimeout(800);
  const tiles = await page.evaluate(() => [...document.querySelectorAll('#s-menu .card')].map((c) => {
    const r = (n) => { const b = n.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
    const a = c.querySelector('.card-art').getBoundingClientRect(), b = c.querySelector('b').getBoundingClientRect();
    const over = !(a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left);
    return { pick: c.dataset.pick, box: r(c), art: r(c.querySelector('.card-art')), name: r(c.querySelector('b')), over, cut: c.querySelector('b').scrollWidth > c.querySelector('b').clientWidth + 1 };
  }));
  note(tag, 'tiles', tiles);
  await page.evaluate(() => document.querySelector('#s-menu .cards')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  await show(page, tag);
  await ctx.close();
}
// Desktop small window: same check
for (const size of [{ width: 1100, height: 700 }, { width: 1534, height: 862 }]) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.addInitScript(() => { window.SAHRA_PREVIEW = true; });
  await page.goto(page0); await page.waitForTimeout(3500);
  await page.evaluate(() => { document.getElementById('intro')?.click(); App.go?.('menu'); }); await page.waitForTimeout(1200);
  note(`desktop-${size.width}x${size.height}`, 'tiles', await page.evaluate(() => [...document.querySelectorAll('#s-menu .card')].map((c) => {
    const a = c.querySelector('.card-art').getBoundingClientRect(), b = c.querySelector('b').getBoundingClientRect(), s = c.querySelector('small').getBoundingClientRect(), k = c.getBoundingClientRect();
    return [c.dataset.pick, Math.round(k.width), Math.round(k.height), a.bottom <= b.top ? 'ok' : 'OVER', s.bottom <= k.bottom - 4 ? 'ok' : 'CUT'];
  })));
  await page.evaluate(() => document.querySelector('#s-menu .cards')?.scrollIntoView({ block: 'center' }));
  await show(page, `desktop-tiles-${size.width}`);
  await ctx.close();
}
// The real banner picks: YouTube Music for real (Egypt), and the room server's TMDB route timed.
{
  const ctx = await browser.newContext({ viewport: { width: 1534, height: 862 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => note('PAGEERROR', 'r', String(e.stack || e).slice(0, 300)));
  await page.exposeFunction('__ytm', async (endpoint, body, hl, gl) => {
    const res = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
      body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20251110.01.00', hl: hl || 'en', gl: gl || 'US' } }, ...body }) });
    if (!res.ok) throw new Error('YTM ' + res.status);
    return res.json();
  });
  await page.addInitScript(() => { window.SAHRA_PREVIEW = true; });
  await page.goto(page0); await page.waitForTimeout(3500);
  const r = await page.evaluate(async () => {
    window.sahra.ytm = (e, b, hl, gl) => window.__ytm(e, b, hl, gl);
    YTM.cache?.clear?.();
    // What the Egypt charts page is made of now: each shelf's title, its kind and its first item's kind and keys.
    const raw = await window.sahra.ytm('browse', { browseId: 'FEmusic_charts', params: 'sgYPRkVtdXNpY19leHBsb3Jl', formData: { selectedValues: ['EG'] } }, 'ar', 'EG').catch((e) => ({ err: String(e) }));
    const shelves = [];
    const walk = (o) => { if (!o || typeof o !== 'object') return; for (const [k, v] of Object.entries(o)) { if (/ShelfRenderer$/.test(k) && v && typeof v === 'object') { const c = v.contents || []; const f = c[0] || {}; const fk = Object.keys(f)[0]; const fr = f[fk] || {};
      shelves.push({ kind: k, title: (v.header && JSON.stringify(v.header).match(/"text":"([^"]{1,60})"/)?.[1]) || '', n: c.length, first: fk, keys: Object.keys(fr).join(','), nav: JSON.stringify(fr.navigationEndpoint || fr.overlay || '').slice(0, 220), sub: JSON.stringify(fr.subtitle || fr.flexColumns?.[1] || '').slice(0, 200) }); } walk(v); } };
    walk(raw);
    window.__shelves = shelves;
    const ch = await YTM.charts('EG').catch((e) => ({ err: String(e) }));
    const res = { shelves: window.__shelves, artists: (ch.artists || []).slice(0, 6).map((a) => a.title), top: (ch.top || []).length, topNoVid: (ch.top || []).filter((x) => !x.videoId).length, err: ch.err,
      topArtists: (ch.top || []).slice(0, 12).map((x) => x.artist) };
    App.picks = null; App.picksBusy = false; App.picksAt = 0;
    const tr = Ratings.tmdbReady();
    await App.loadPicks('ar');
    res.tmdbReady = tr;
    res.picks = (App.picks || []).map((p) => `${p.id}: ${p.title}`);
    const s = (App.picks || []).find((p) => p.id === 'singer');
    if (s?.rotate) { const seen = [s.title]; for (let k = 0; k < 5; k++) { s.rotate(); seen.push(s.title); } res.singerTurns = seen; }
    return res;
  });
  note('real picks', r);
  await ctx.close();
}
await browser.close();
fs.writeFileSync(`${out}/log.txt`, log.join('\n'));
