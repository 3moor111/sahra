// Temporary (removed before merge): YouTube in the real Sahra app on GitHub's machines.
// 1. Plays a video for about two minutes and notes where it is every 10 seconds (the "stops after a minute" bug).
// 2. The comments card and drawer, beside the video and as a bottom sheet on a phone-sized window.
// Run: xvfb-run electron .github/ui-check/yt-ui.js
const fs = require('fs');
const { app, BrowserWindow } = require('electron');
const out = (line) => { try { fs.appendFileSync('yt-out.txt', line + '\n'); } catch {} };
const log = (...a) => out(['YT', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))].join(' '));
process.on('uncaughtException', (e) => log('crash', String(e.stack || e)));
app.on('web-contents-created', (_e, wc) => wc.on('console-message', (...args) => {
  const d = args[0] && args[0].message !== undefined ? args[0] : { message: args[2], level: args[1] };
  if (/error|uncaught/i.test(String(d.message)) || String(d.level) === '3' || d.level === 'error') log('console', String(d.message).slice(0, 200));
}));
require('../../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let W;
const shot = async (name) => {
  try {
    const cap = await W.webContents.capturePage();
    const img = cap.resize({ width: Math.min(900, cap.getSize().width) }).toJPEG(55).toString('base64');
    for (let i = 0; i < img.length; i += 3000) out(`IMG yt-${name} ${String(i / 3000).padStart(4, '0')} ${img.slice(i, i + 3000)}`);
  } catch (e) { log('shot failed', name, String(e)); }
};
const js = (code) => W.webContents.executeJavaScript(code).catch((e) => 'ERR ' + String(e && e.message || e));
const step = async (name, code, wait = 0) => { const r = await js(code); log(name, r); if (wait) await sleep(wait); return r; };
const VID = process.env.YT_VIDEO || 'mSTM7V5xUVE';
const STATE = `(async () => { const w = document.querySelector('#s-player webview'); if (!w) return 'no webview'; try { return JSON.stringify(await w.executeJavaScript("(() => { const p = document.getElementById('movie_player'); const v = document.querySelector('video'); const e = document.querySelector('.ytp-error, .ytp-error-content-wrap'); return { url: location.href.slice(0, 60), t: v ? Math.round(v.currentTime) : null, dur: v ? Math.round(v.duration) : null, paused: v ? v.paused : null, rs: v ? v.readyState : null, ad: !!(p && p.classList.contains('ad-showing')), state: p && p.getPlayerState ? p.getPlayerState() : null, err: e ? e.innerText.replace(/\\\\s+/g, ' ').slice(0, 160) : '' }; })()")); } catch (e) { return 'ERR ' + e.message; } })()`;

app.whenReady().then(async () => {
  for (let i = 0; i < 60 && !(W = BrowserWindow.getAllWindows()[0]); i++) await sleep(500);
  if (!W) { log('no window'); return app.exit(1); }
  W.setMinimumSize(320, 480); W.setSize(1400, 900);
  if (W.webContents.isLoading()) await new Promise((r) => W.webContents.once('did-finish-load', r));
  await sleep(6000);
  await step('setup', `(() => { settings.set({ lang: 'ar', name: 'Omar' }); applyI18n(); return typeof YTWatch + ' ' + typeof YouTube; })()`, 1000);
  // YouTube's home: the suggestions grid (signed out here, so the mix and YouTube's home for everyone).
  await step('home', `(async () => { App.go('youtube'); YouTube.show({ view: 'home' }, { root: true }); for (let k = 0; k < 60 && !document.querySelector('#ytBody .yt-grid:not(.yt-skel) .yt-card'); k++) await new Promise((r) => setTimeout(r, 500)); const fy = await YouTube.forYou().catch((e) => ({ err: e.message })); return JSON.stringify({ personal: fy.personal, n: fy.list && fy.list.length, first: fy.list && fy.list.slice(0, 3).map((v) => v.title), heads: [...document.querySelectorAll('#ytBody .row-head h3')].map((h) => h.textContent).slice(0, 8) }); })()`, 1500);
  await shot('home');
  await step('home scroll', `(async () => { const b = document.querySelector('#ytBody'); b.scrollTop = 900; await new Promise((r) => setTimeout(r, 1500)); return b.querySelectorAll('.yt-card').length; })()`);
  await shot('home-2');
  // Someone who watched a few videos in Sahra: the suggestions grid made from them.
  await step('home with history', `(async () => { Account.history = ['mSTM7V5xUVE', 'j02OZRjf2d8', 'QOCaacO8wus'].map((id, i) => ({ title: 'v' + i, source: { yt: id, kind: 'web' }, position: 30, duration: 600, at: Date.now() - i * 1000 })); YouTube.cache.delete('w:home'); YouTube.show({ view: 'home' }, { root: true }); for (let k = 0; k < 60 && !document.querySelector('#ytBody .row-head h3'); k++) await new Promise((r) => setTimeout(r, 500)); await new Promise((r) => setTimeout(r, 1500)); document.querySelector('#ytBody').scrollTop = 0; const fy = await YouTube.forYou(); return JSON.stringify({ personal: fy.personal, n: fy.list.length, first: fy.list.slice(0, 4).map((v) => v.title), heads: [...document.querySelectorAll('#ytBody .row-head h3')].map((h) => h.textContent).slice(0, 6) }); })()`, 1500);
  await shot('home-mix');
  await step('mix scroll', `(async () => { const b = document.querySelector('#ytBody'); b.scrollTop = 1400; await new Promise((r) => setTimeout(r, 1200)); return b.querySelectorAll('.yt-card').length; })()`);
  await shot('home-mix-2');
  await step('subs (signed out here)', `(async () => { YouTube.show({ view: 'subs' }, { root: true }); await new Promise((r) => setTimeout(r, 1500)); return document.querySelector('#ytBody').innerText.replace(/\\s+/g, ' ').slice(0, 160); })()`);
  await step('play', `(() => { YouTube.play({ videoId: '${VID}', title: 'test', thumb: '' }); return Player.kind; })()`, 4000);
  // Muted so nothing needs a sound card; autoplay then always starts.
  await step('mute', `(async () => { const w = document.querySelector('#s-player webview'); for (let k = 0; k < 40 && !w.getWebContentsId; k++) await new Promise((r) => setTimeout(r, 250)); try { w.setAudioMuted(true); } catch (e) {} return 'ok'; })()`);
  await sleep(4000);
  await step('h264', `(async () => { const w = document.querySelector('#s-player webview'); return JSON.stringify(await w.executeJavaScript("({ on: !!window.__sahraH264, vp9: MediaSource.isTypeSupported('video/webm; codecs=\\"vp9\\"'), av1: MediaSource.isTypeSupported('video/mp4; codecs=\\"av01.0.08M.08\\"'), avc: MediaSource.isTypeSupported('video/mp4; codecs=\\"avc1.640028\\"'), aac: MediaSource.isTypeSupported('audio/mp4; codecs=\\"mp4a.40.2\\"'), opus: MediaSource.isTypeSupported('audio/webm; codecs=\\"opus\\"'), cpt: document.createElement('video').canPlayType('video/webm; codecs=\\"vp9\\"'), ua: navigator.userAgent.slice(60) })")); })()`);
  await step('restart', `(async () => { const a = Player.adapter; a.recover({ why: 'test', time: 42 }); await new Promise((r) => setTimeout(r, 400)); const toast = [...document.querySelectorAll('.toast, #toast, [class*=toast]')].map((n) => n.innerText).join(' | ').slice(0, 120); await new Promise((r) => setTimeout(r, 4000)); return JSON.stringify({ ready: a.ready, resume: a.resume && a.resume.at, toast, n: a.recovered.length }); })()`);
  if (process.env.YT_MINI) {
    await sleep(6000);
    const MINI = `JSON.stringify({ screen: App.screen, mini: document.getElementById('app').classList.contains('yt-mini'), kind: Player.kind, box: (() => { const r = document.getElementById('s-player').getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); })(), stage: (() => { const r = document.getElementById('stage').getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); })(), bar: document.getElementById('ytMiniBar') ? document.getElementById('ytMiniBar').innerText.replace(/\\s+/g, ' ') : null })`;
    await step('open channel', `(async () => { for (let k = 0; k < 30 && !document.querySelector('.ytw-ch'); k++) await new Promise((r) => setTimeout(r, 500)); document.querySelector('.ytw-ch').click(); await new Promise((r) => setTimeout(r, 3500)); return ${MINI}; })()`);
    await shot('mini');
    await step('pause in mini', `(async () => { document.querySelector('.ytw-mini-play').click(); await new Promise((r) => setTimeout(r, 600)); return document.querySelector('.ytw-mini-play use').getAttribute('href'); })()`);
    await step('back to video', `(async () => { document.querySelector('.ytw-mini-txt').click(); await new Promise((r) => setTimeout(r, 1500)); return ${MINI}; })()`);
    await shot('back');
    await step('other screen', `(async () => { App.go('menu'); await new Promise((r) => setTimeout(r, 1500)); return ${MINI}; })()`);
    await shot('mini-menu');
    W.setSize(420, 860); await sleep(1200);
    await shot('mini-phone');
    W.setSize(1400, 900); await sleep(800);
    await step('close', `(async () => { document.querySelectorAll('#ytMiniBar .ytw-mini-btn')[2].click(); await new Promise((r) => setTimeout(r, 1000)); return ${MINI}; })()`);
    await shot('closed');
    await step('banner video', `(async () => { App.go('menu'); for (let k = 0; k < 40 && !(App.picks || []).some((x) => x.id === 'video'); k++) await new Promise((r) => setTimeout(r, 500)); const sl = (App.picks || []).find((x) => x.id === 'video'); if (!sl) return 'no video slide: ' + (App.picks || []).map((x) => x.id).join(','); const a = sl.title; sl.changedAt = 0; sl.rotate && sl.rotate(); const b = sl.title; sl.changedAt = 0; sl.rotate && sl.rotate(); return JSON.stringify({ a, b, c: sl.title, turn: localStorage.getItem('sahra.trendTurn.video') }); })()`);
    log('done');
    return app.exit(0);
  }
  for (let s = 0; s <= (process.env.YT_LONG ? 130 : 20); s += 10) {
    log('at', s, await js(STATE));
    if (s === 20) await shot('watch-20s');
    if (s === 80) await shot('watch-80s');
    if (s === 20) await js(`(async () => { const w = document.querySelector('#s-player webview'); try { await w.executeJavaScript("(() => { const v = document.querySelector('video'); if (v && v.paused) v.play(); })()"); } catch (e) {} })()`);
    await sleep(10000);
  }
  await shot('watch-130s');
  try { log('diag', fs.readFileSync(require('path').join(app.getPath('userData'), 'diagnostics.log'), 'utf8').split('\n').filter((l) => / (app|gpu|process gone|webview)/.test(l)).slice(-25).join(' || ').slice(0, 3000)); } catch (e) { log('diag none', String(e)); }
  if (process.env.YT_PLAY_ONLY) { log('done'); return app.exit(0); }

  // Comments: card, drawer, replies, then a phone-sized window.
  await step('card', `(async () => { for (let k = 0; k < 40 && !YTWatch.cm; k++) await new Promise((r) => setTimeout(r, 500)); const c = document.querySelector('#ytWatch .ytw-c-card'); if (c) c.scrollIntoView({ block: 'center' }); return JSON.stringify({ items: YTWatch.cm && YTWatch.cm.items.length, count: YTWatch.cm && YTWatch.cm.count, card: c ? c.innerText.replace(/\\s+/g, ' ').slice(0, 160) : null }); })()`, 800);
  await shot('card');
  await step('drawer', `(async () => { YTWatch.openDrawer(); await new Promise((r) => setTimeout(r, 1200)); const d = document.querySelector('.ytw-drawer'); return JSON.stringify({ side: d && d.classList.contains('side'), rect: d && d.getBoundingClientRect().toJSON(), n: document.querySelectorAll('.ytw-drawer .ytw-cm').length, folded: document.querySelectorAll('.ytw-drawer .fold').length }); })()`);
  await shot('drawer');
  await step('scroll more', `(async () => { const s = document.querySelector('.ytw-dr-scroll'); s.scrollTop = s.scrollHeight; await new Promise((r) => setTimeout(r, 3000)); return document.querySelectorAll('.ytw-drawer .ytw-cm').length; })()`);
  await step('replies', `(async () => { const b = document.querySelector('.ytw-drawer .ytw-rep-btn'); if (!b) return 'no replies button'; b.click(); await new Promise((r) => setTimeout(r, 2500)); return document.querySelectorAll('.ytw-dr-replies .ytw-cm').length; })()`);
  await shot('replies');
  await step('back', `(async () => { document.querySelector('.ytw-dr-back').click(); await new Promise((r) => setTimeout(r, 600)); return document.querySelectorAll('.ytw-drawer .ytw-cm').length; })()`);
  await step('read more', `(async () => { const b = document.querySelector('.ytw-drawer .ytw-cm-more'); if (!b) return 'none long'; b.click(); await new Promise((r) => setTimeout(r, 300)); return b.textContent; })()`);
  await step('close', `(async () => { document.querySelector('.ytw-dr-x:not(.ytw-dr-back)').click(); await new Promise((r) => setTimeout(r, 500)); return !!document.querySelector('.ytw-drawer'); })()`);
  W.setSize(420, 860); await sleep(1200);
  await step('phone drawer', `(async () => { YTWatch.openDrawer(); await new Promise((r) => setTimeout(r, 1200)); const d = document.querySelector('.ytw-drawer'); return JSON.stringify({ side: d && d.classList.contains('side'), rect: d && d.getBoundingClientRect().toJSON() }); })()`);
  await shot('phone-drawer');
  await js(`YTWatch.closeDrawer(true)`);
  await step('english', `(async () => { settings.set({ lang: 'en' }); applyI18n(); return 'ok'; })()`);
  W.setSize(1400, 900); await sleep(1000);
  await step('en drawer', `(async () => { YTWatch.render && YTWatch.render(); await new Promise((r) => setTimeout(r, 800)); YTWatch.openDrawer(); await new Promise((r) => setTimeout(r, 1500)); return document.querySelectorAll('.ytw-drawer .ytw-cm').length; })()`);
  await shot('en-drawer');
  log('done');
  app.exit(0);
});
