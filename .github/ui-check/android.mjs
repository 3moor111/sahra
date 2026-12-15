// Temporary (removed before merge): the real Android test app in an emulator. Its page is reached over
// the WebView's debugging socket, so the home banner can be driven and measured like in Chrome.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
const sh = (c) => execSync(c, { encoding: 'utf8' }).trim();
const note = (...a) => console.log(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (name) => {
  const b = execSync('adb exec-out screencap -p').toString('base64');
  for (let i = 0; i < b.length; i += 2000) console.log(`IMG ${name} ${String(i / 2000).padStart(4, '0')} ${b.slice(i, i + 2000)}`);
};
const PKG = 'app.sahra.watchtogether.test';
sh(`adb shell monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
await wait(15000);
note('webview', sh('adb shell dumpsys package com.google.android.webview | grep versionName | head -1'));
shot('android-start');
let sock = '';
for (let k = 0; k < 20 && !sock; k++) { const m = sh('adb shell cat /proc/net/unix').match(/@(webview_devtools_remote_\d+)/); if (m) sock = m[1]; else await wait(2000); }
note('socket', sock);
sh(`adb forward tcp:9222 localabstract:${sock}`);
const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts()[0].pages().find((p) => /localhost/.test(p.url())) || browser.contexts()[0].pages()[0];
note('page', page.url());
page.on('pageerror', (e) => note('PAGEERROR', String(e.stack || e).slice(0, 400)));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') note('CONSOLE', m.type(), m.text().slice(0, 300)); });
note('screen', await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, cls: document.documentElement.className, screen: window.App?.screen, ua: navigator.userAgent })));
await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.click(); });
await wait(3000);
shot('android-after-intro');
// Wait for the banner's picks (the room server may be asleep).
for (let k = 0; k < 30; k++) { const ok = await page.evaluate(() => (App.picks || []).some((p) => p.id === 'singer')); if (ok) break; await wait(3000); }
const r = await page.evaluate(async () => {
  const s = (App.picks || []).find((p) => p.id === 'singer');
  const out = { picks: (App.picks || []).map((p) => `${p.id}: ${p.title}`), slides: App.slideList().map((p) => p.id) };
  if (!s) return out;
  out.turns = [];
  for (let k = 0; k < 6; k++) { let p; try { p = await s.pic(); } catch (e) { p = 'ERR ' + e; } out.turns.push({ title: s.title, size: p && p.url ? await Home.size(p.url) : null, pic: p && typeof p === 'object' ? { mode: p.mode, url: (p.url || '').slice(0, 100), tiles: p.tiles?.length } : p }); s.rotate?.(); }
  return out;
});
note('SINGER', r);
for (let k = 0; k < 3; k++) {
  await page.evaluate(() => { const L = App.slideList(); const n = L.findIndex((p) => p.id === 'singer'); App.showSlide((n + L.length - 1) % L.length); });
  await wait(500);
  await page.evaluate(() => { const L = App.slideList(); App.showSlide(L.findIndex((p) => p.id === 'singer')); });
  await wait(5000);
  const st = await page.evaluate(() => {
    const r = (s) => { const n = document.querySelector(s); if (!n) return null; const b = n.getBoundingClientRect(); const c = getComputedStyle(n); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height), c.display, c.opacity]; };
    const art = document.getElementById('homeArt');
    return { title: document.querySelector('#homeFeature .home-title')?.textContent, feature: r('#homeFeature'), heroCls: document.getElementById('homeHero')?.className, art: r('#homeArt'), artCls: art?.className,
      artImg: art && getComputedStyle(art).getPropertyValue('--feat-img').slice(0, 120), artBg: art && getComputedStyle(art, '::before').backgroundImage.slice(0, 120),
      wallOn: document.getElementById('homeWall')?.classList.contains('on'), cover: r('#homeCover'), coverOn: document.getElementById('homeCover')?.classList.contains('on') };
  });
  note('SLIDE', k, st);
  shot(`android-singer-${k}`);
}
// The other slides, for comparison.
for (let k = 0; k < 5; k++) {
  await page.evaluate((k) => App.showSlide(k), k);
  await wait(4000);
  note('OTHER', k, await page.evaluate(() => ({ id: App.slideList()[App.slideAt]?.id, artCls: document.getElementById('homeArt')?.className, wallOn: document.getElementById('homeWall')?.classList.contains('on') })));
  shot(`android-slide-${k}`);
}
await browser.close().catch(() => {});
