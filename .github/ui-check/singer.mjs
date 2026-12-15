// Temporary (removed before merge): the trending-singer banner slide with real YouTube Music data,
// drawn with the Android styles at phone and tablet sizes, and on a desktop window for comparison.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
const page0 = 'file://' + path.resolve('preview/sahra-preview.html');
const androidCss = fs.readFileSync('mobile/android.css', 'utf8');
const note = (...a) => console.log(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
const show = async (page, name) => {
  const b = (await page.screenshot({ type: 'jpeg', quality: 45, scale: 'css' })).toString('base64');
  for (let i = 0; i < b.length; i += 2000) console.log(`IMG ${name} ${String(i / 2000).padStart(4, '0')} ${b.slice(i, i + 2000)}`);
};
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const sizes = [['phone', 412, 915, true], ['phone-land', 915, 412, true], ['tablet', 800, 1280, true], ['tablet-land', 1280, 800, true], ['desktop', 1534, 862, false]];
for (const [tag, width, height, android] of sizes) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: android });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => note('PAGEERROR', tag, String(e.stack || e).slice(0, 400)));
  page.on('requestfailed', (r) => { if (/googleusercontent|ggpht|ytimg/.test(r.url())) note('IMGFAIL', tag, r.url().slice(0, 140), r.failure()?.errorText); });
  await page.exposeFunction('__ytm', async (endpoint, body, hl, gl) => {
    const res = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
      body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20251110.01.00', hl: hl || 'en', gl: gl || 'US' } }, ...body }) });
    if (!res.ok) throw new Error('YTM ' + res.status);
    return res.json();
  });
  await page.addInitScript(({ css, android }) => {
    window.SAHRA_PREVIEW = true;
    if (android) addEventListener('DOMContentLoaded', () => { document.documentElement.classList.add('android', 'touch'); const s = document.createElement('style'); s.textContent = css; document.head.append(s); });
  }, { css: androidCss, android });
  await page.goto(page0); await page.waitForTimeout(3500);
  await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.click(); });
  await page.waitForTimeout(800);
  const r = await page.evaluate(async () => {
    window.sahra.ytm = (e, b, hl, gl) => window.__ytm(e, b, hl, gl);
    App.go?.('menu');
    App.picks = null; App.picksBusy = false; App.picksAt = 0;
    await App.loadPicks('ar');
    const s = (App.picks || []).find((p) => p.id === 'singer');
    if (!s) return { picks: (App.picks || []).map((p) => p.id) };
    const turns = [];
    for (let k = 0; k < 6; k++) { const p = await s.pic().catch((e) => 'ERR ' + e); turns.push({ title: s.title, size: p && p.url ? await Home.size(p.url) : null, pic: p && typeof p === 'object' ? { mode: p.mode, ar: p.ar, url: (p.url || '').slice(0, 110), tiles: p.tiles?.length } : p }); s.rotate?.(); }
    return { picks: (App.picks || []).map((p) => p.id), turns };
  });
  note('SINGER', tag, r);
  // Show the singer slide twice (first singer, then the next one after it comes round again).
  for (let k = 0; k < 2; k++) {
    await page.evaluate(() => { const L = App.slideList(); const n = L.findIndex((p) => p.id === 'singer'); App.showSlide((n + L.length - 1) % L.length); });
    await page.waitForTimeout(400);
    await page.evaluate(() => { const L = App.slideList(); App.showSlide(L.findIndex((p) => p.id === 'singer')); });
    await page.waitForTimeout(3500);
    const st = await page.evaluate(() => {
      const r = (s) => { const n = document.querySelector(s); if (!n) return null; const b = n.getBoundingClientRect(); const c = getComputedStyle(n); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height), c.display, c.opacity, c.visibility]; };
      const wallTiles = [...document.querySelectorAll('#homeWall .home-wall-tile')].slice(0, 3).map((t) => getComputedStyle(t).backgroundImage.slice(0, 90));
      return { title: document.querySelector('#homeFeature .home-title')?.textContent, hero: r('#homeHero'), feature: r('#homeFeature'), art: r('#homeArt'), artCls: document.getElementById('homeArt')?.className,
        wall: r('#homeWall'), wallOn: document.getElementById('homeWall')?.classList.contains('on'), cover: r('#homeCover'), coverOn: document.getElementById('homeCover')?.classList.contains('on'),
        coverImg: getComputedStyle(document.getElementById('homeCover') || document.body).backgroundImage.slice(0, 110), wallTiles, startBg: r('#s-menu .start-bg') };
    });
    note('SLIDE', tag, k, st);
    await show(page, `singer-${tag}-${k}`);
  }
  await ctx.close();
}
await browser.close();
