// Temporary (removed before merge): drives the real Sahra through the new YouTube screens, reading real
// YouTube without an account (V=anon), or with a pretend account answered inside the page (V=signed, nothing
// reaches any real account). Never touches a robot check. Run: xvfb-run electron .github/ui-check/yt-ui.js
const fs = require('fs');
const { app, BrowserWindow } = require('electron');
const V = process.env.V || 'anon';
const out = (line) => { try { fs.appendFileSync('yt-out.txt', line + '\n'); } catch {} };
const log = (...a) => out(['YT ' + V, ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))].join(' '));
process.on('uncaughtException', (e) => log('crash', String(e.stack || e)));
app.on('web-contents-created', (_e, wc) => {
  wc.on('console-message', (...args) => {
    const d = args[0] && args[0].message !== undefined ? args[0] : { message: args[2], level: args[1], lineNumber: args[3], sourceId: args[4] };
    const m = String(d.message || '');
    if (/error|uncaught|TypeError|ReferenceError/i.test(m) || String(d.level) === '3' || d.level === 'error') log('console', String(d.level), wc.getType(), String(d.sourceId || '').slice(0, 120) + ':' + d.lineNumber, m.slice(0, 300));
  });
});
require('../../main.js');

const FAKE = `(() => {
  const yt = { ratings: {}, subs: { UCa: 'sub-a', UCb: 'sub-b' }, lists: { PL1: { title: 'Watch later (mine)', items: [] } }, calls: [], n: 0 };
  window.__yt = yt;
  const vid = (id, t) => ({ id, kind: 'youtube#video', snippet: { title: t || 'Video ' + id, channelTitle: 'Chan', publishedAt: '2026-12-1' + (id.length % 9) + 'T10:00:00Z', thumbnails: { high: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' } } }, contentDetails: { duration: 'PT4M2S' } });
  YouTube.status = { signedIn: true, canEdit: true, profile: { name: 'Test', avatar: '', channelId: 'UCtest' } };
  YouTube.client = () => ({ clientId: 'test' });
  YouTube.loadStatus = async function () { this.renderAccount(); return this.status; };
  YouTube.api = async (resource, p) => {
    yt.calls.push(['GET', resource, p.forChannelId || p.id || p.playlistId || p.myRating || p.mine || '']);
    if (resource === 'subscriptions' && p.forChannelId) return { items: yt.subs[p.forChannelId] ? [{ id: yt.subs[p.forChannelId] }] : [] };
    if (resource === 'subscriptions') return { items: Object.entries(yt.subs).map(([ch, id]) => ({ id, snippet: { title: 'Channel ' + ch, resourceId: { channelId: ch }, thumbnails: { high: { url: 'https://yt3.ggpht.com/ytc/x' } } } })) };
    if (resource === 'channels') return { items: String(p.id || '').split(',').filter(Boolean).map((id) => ({ id, contentDetails: { relatedPlaylists: { uploads: 'UU' + id } } })) };
    if (resource === 'playlistItems' && /^UU/.test(p.playlistId)) return { items: [1, 2, 3].map((i) => ({ id: 'i' + i, snippet: { title: 'New from ' + p.playlistId + ' ' + i, videoOwnerChannelTitle: 'Chan', resourceId: { videoId: 'dQw4w9WgXc' + i }, publishedAt: '2026-12-1' + i + 'T10:00:00Z', thumbnails: {} }, contentDetails: { videoId: 'dQw4w9WgXc' + i } })) };
    if (resource === 'playlistItems') return { items: (yt.lists[p.playlistId]?.items || []).map((v, i) => ({ id: 'pi' + i, snippet: { title: 'Saved ' + v, resourceId: { videoId: v }, thumbnails: {} }, contentDetails: { videoId: v } })) };
    if (resource === 'videos' && p.myRating === 'like') return { items: Object.keys(yt.ratings).filter((k) => yt.ratings[k] === 'like').map((k) => vid(k)) };
    if (resource === 'videos/getRating') return { items: String(p.id).split(',').map((id) => ({ videoId: id, rating: yt.ratings[id] || 'none' })) };
    if (resource === 'videos') return { items: String(p.id || '').split(',').filter(Boolean).map((id) => vid(id)) };
    if (resource === 'playlists') return { items: Object.entries(yt.lists).map(([id, l]) => ({ id, snippet: { title: l.title }, contentDetails: { itemCount: l.items.length || 1 } })) };
    return { items: [] };
  };
  YouTube.edit = async (method, resource, p, body) => {
    yt.calls.push([method, resource, p.id || p.rating || '', body ? JSON.stringify(body).slice(0, 140) : '']);
    if (resource === 'videos/rate') { yt.ratings[p.id] = p.rating; return {}; }
    if (resource === 'subscriptions' && method === 'POST') { const id = 'sub' + ++yt.n; yt.subs[body.snippet.resourceId.channelId] = id; return { id }; }
    if (resource === 'subscriptions' && method === 'DELETE') { for (const k in yt.subs) if (yt.subs[k] === p.id) delete yt.subs[k]; return {}; }
    if (resource === 'playlists' && method === 'POST') { const id = 'PLnew' + ++yt.n; yt.lists[id] = { title: body.snippet.title, items: [] }; return { id }; }
    if (resource === 'playlistItems' && method === 'POST') { yt.lists[body.snippet.playlistId].items.push(body.snippet.resourceId.videoId); return { id: 'it' + ++yt.n }; }
    return {};
  };
  YouTube.cache.clear();
  return 'fake ready';
})()`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let W;
const shot = async (name) => {
  try {
    const cap = await W.webContents.capturePage();
    const img = cap.resize({ width: Math.min(1000, cap.getSize().width) }).toJPEG(55).toString('base64');
    for (let i = 0; i < img.length; i += 3000) out(`IMG ${V}-${name} ${String(i / 3000).padStart(4, '0')} ${img.slice(i, i + 3000)}`);
  } catch (e) { log('shot failed', name, String(e)); }
};
const js = (code) => W.webContents.executeJavaScript(code).catch((e) => 'ERR ' + String(e && e.message || e));
const step = async (name, code, wait = 0) => { const r = await js(code); log(name, r); if (wait) await sleep(wait); return r; };
const SUMMARY = `JSON.stringify({ page: YouTube.page && YouTube.page.view, tabs: [...document.querySelectorAll('#ytBody .yt-tab')].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '')),
  rows: [...document.querySelectorAll('#ytBody .row')].map((r) => (r.querySelector('h3') || {}).textContent + ':' + r.querySelectorAll('.yt-card, .yt-short-card, .yt-sub').length).slice(0, 14),
  grid: document.querySelectorAll('#ytBody .yt-grid > *, #ytBody .yt-shorts-grid > *').length, res: document.querySelectorAll('#ytBody .yt-res').length,
  empty: [...document.querySelectorAll('#ytBody .empty')].map((e) => e.textContent).slice(0, 3) })`;

app.whenReady().then(async () => {
  for (let i = 0; i < 60 && !(W = BrowserWindow.getAllWindows()[0]); i++) await sleep(500);
  if (!W) { log('no window'); return app.exit(1); }
  W.setSize(1400, 900);
  if (W.webContents.isLoading()) await new Promise((r) => W.webContents.once('did-finish-load', r));
  await sleep(7000);
  await step('lang', `(() => { settings.set({ lang: 'ar' }); applyI18n(); return settings.get().lang; })()`);
  if (V === 'signed') log(await js(FAKE));
  await step('go', `(async () => { App.go('youtube'); return App.screen; })()`, 12000);
  log('home', await js(SUMMARY));
  await shot('home');

  if (V === 'anon') {
    for (const chip of ['music', 'gaming', 'news', 'live']) {
      await step('chip ' + chip, `(() => { YouTube.chip = '${chip}'; YouTube.show({ view: 'home' }, { root: true }); return 1; })()`, 7000);
      log('chip ' + chip, await js(SUMMARY));
      if (chip === 'music') await shot('chip-music');
    }
    await step('chip all', `(() => { YouTube.chip = 'all'; return 1; })()`);
    // Suggestions as you type
    await step('suggest', `(async () => { const b = document.querySelector('#ytSearch'); b.focus(); b.value = 'عمرو دياب'; b.dispatchEvent(new Event('input')); await new Promise((r) => setTimeout(r, 2500)); return [...document.querySelectorAll('#ytSuggest button')].map((x) => x.textContent); })()`);
    await shot('suggest');
    await step('search', `(() => { YouTube.searchFor('عمرو دياب'); return 1; })()`, 7000);
    log('search', await js(`JSON.stringify({ kinds: [...document.querySelectorAll('#ytBody .yt-res')].slice(0, 12).map((r) => r.className + ' | ' + (r.querySelector('.yt-res-t') || {}).textContent), shelves: document.querySelectorAll('#ytBody .yt-results .row').length, filters: [...document.querySelectorAll('.yt-filters .ytw-chip')].map((c) => c.textContent) })`));
    await shot('search');
    await step('scroll more', `(async () => { const n = document.querySelectorAll('#ytBody .yt-res').length; const b = document.querySelector('#ytBody'); for (let i = 0; i < 4; i++) { b.scrollTop = b.scrollHeight; await new Promise((r) => setTimeout(r, 2500)); } return [n, document.querySelectorAll('#ytBody .yt-res').length]; })()`);
    for (const f of [{ type: 2 }, { type: 3 }, { live: true, type: 1 }, { type: 1, date: 3, sort: 3 }, { type: 1, duration: 2 }]) {
      await step('filter ' + JSON.stringify(f), `(() => { YouTube.show({ view: 'search', q: 'عمرو دياب', f: ${JSON.stringify(f)} }, { back: true }); return 1; })()`, 6000);
      log('filter', JSON.stringify(f), await js(SUMMARY));
    }
    await shot('filter');
    // A channel and its tabs
    const ch = await step('channel', `(async () => { YouTube.show({ view: 'search', q: 'عمرو دياب', f: { type: 2 } }, { back: true }); await new Promise((r) => setTimeout(r, 5000)); const b = document.querySelector('#ytBody .yt-res-channel .yt-res-t'); if (!b) return 'no channel row'; b.click(); return b.textContent; })()`, 8000);
    log('channel page', await js(`JSON.stringify({ title: (document.querySelector('.yt-ch-txt h1') || {}).textContent, meta: (document.querySelector('.yt-ch-txt .muted') || {}).textContent, tabs: [...document.querySelectorAll('.yt-ch-tab')].map((t) => t.textContent + (t.classList.contains('on') ? '*' : '')), sum: ${SUMMARY} })`));
    await shot('channel');
    for (const tab of ['videos', 'shorts', 'streams', 'playlists']) {
      await step('ch tab ' + tab, `(() => { const tb = [...document.querySelectorAll('.yt-ch-tab')]; const all = tb.map((x) => x.textContent); const want = { videos: /فيديو|Videos/, shorts: /Shorts|شورت|قصيرة/, streams: /مباشر|Live/, playlists: /قوائم|Playlists/ }['${tab}']; const hit = tb.find((x) => want.test(x.textContent)); if (!hit) return 'no tab: ' + all.join(','); hit.click(); return hit.textContent; })()`, 6000);
      log('ch tab ' + tab, await js(SUMMARY));
      if (tab === 'videos') {
        await step('ch more', `(async () => { const n = document.querySelectorAll('#ytBody .yt-grid > *').length; const b = document.querySelector('#ytBody'); b.scrollTop = b.scrollHeight; await new Promise((r) => setTimeout(r, 3500)); return [n, document.querySelectorAll('#ytBody .yt-grid > *').length]; })()`);
        await shot('channel-videos');
      }
      if (tab === 'shorts') await shot('channel-shorts');
    }
    // A playlist from YouTube
    await step('playlist', `(async () => { YouTube.show({ view: 'search', q: 'عمرو دياب', f: { type: 3 } }, { back: true }); await new Promise((r) => setTimeout(r, 5000)); const b = document.querySelector('#ytBody .yt-res .yt-res-t'); if (!b) return 'none'; b.click(); await new Promise((r) => setTimeout(r, 5000)); return JSON.stringify({ title: (document.querySelector('.yt-pl-txt h1') || {}).textContent, rows: document.querySelectorAll('.yt-pl-list .yt-res').length }); })()`);
    await shot('playlist');
    // Back goes back through the pages
    await step('back x3', `(() => { const a = []; for (let i = 0; i < 3; i++) { YouTube.back(); a.push(YouTube.page.view); } return a; })()`, 3000);
  }

  // The video page
  await step('play', `(async () => { YouTube.play({ videoId: 'kJQP7kiw5Fk', title: 'Despacito' }); return App.screen; })()`, 14000);
  const WATCH = `JSON.stringify({ screen: App.screen, cls: document.querySelector('#s-player').className, title: (document.querySelector('.ytw-title') || {}).textContent, sub: (document.querySelector('.ytw-sub') || {}).textContent, ch: (document.querySelector('.ytw-ch-txt') || {}).textContent, acts: [...document.querySelectorAll('.ytw-act, .ytw-subscribe')].map((a) => a.textContent + (a.getAttribute('aria-pressed') === 'true' ? '*' : '')), related: document.querySelectorAll('.ytw-rel:not(.skel)').length, comments: document.querySelectorAll('.ytw-cm').length, sort: [...document.querySelectorAll('.ytw-sort .ytw-chip')].map((x) => x.textContent), stage: (() => { const r = document.querySelector('#stage').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); })(), main: (() => { const r = (document.querySelector('.ytw-main') || document.body).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); })(), side: (() => { const r = (document.querySelector('.ytw-side') || document.body).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); })() })`;
  log('watch', await js(WATCH));
  await shot('watch');
  await step('embed text', `(async () => { const v = document.querySelector('#stage webview'); if (!v) return 'no webview'; try { return await v.executeJavaScript("(document.title + ' | ' + (document.body.innerText || '').slice(0, 300)).replace(/\\\\s+/g, ' ')"); } catch (e) { return 'ERR ' + e.message; } })()`);
  await step('info', `(async () => JSON.stringify(await YTWatch.ask('info')))()`);
  await step('speed 1.5', `(async () => { YTWatch.toPage('rate', 1.5); await new Promise((r) => setTimeout(r, 1500)); return JSON.stringify(await YTWatch.ask('info')); })()`);
  await step('speed menu', `(async () => { document.querySelector('.ytw-speed').click(); await new Promise((r) => setTimeout(r, 700)); return [...document.querySelectorAll('.ytw-menu .vp-item')].map((x) => x.textContent).join(','); })()`);
  await shot('speed-menu');
  await step('quality menu', `(async () => { document.body.click(); document.querySelector('.ytw-quality').click(); await new Promise((r) => setTimeout(r, 3000)); return [...document.querySelectorAll('.ytw-menu .vp-item')].map((x) => x.textContent).join(','); })()`);
  await step('cc menu', `(async () => { document.body.click(); document.querySelector('.ytw-cc').click(); await new Promise((r) => setTimeout(r, 4000)); return [...document.querySelectorAll('.ytw-menu .vp-item')].map((x) => x.textContent).join(','); })()`);
  await shot('cc-menu');
  await step('desc more', `(async () => { document.body.click(); const b = document.querySelector('.ytw-desc-more'); b && b.click(); await new Promise((r) => setTimeout(r, 500)); return (document.querySelector('.ytw-desc-txt') || {}).textContent?.slice(0, 120); })()`);
  await step('scroll comments', `(async () => { const m = document.querySelector('.ytw-main'); const n = document.querySelectorAll('.ytw-cm').length; m.scrollTop = m.scrollHeight; await new Promise((r) => setTimeout(r, 1000)); const b = [...document.querySelectorAll('.ytw-comments .ytw-more')].pop(); b && b.click(); await new Promise((r) => setTimeout(r, 4000)); return [n, document.querySelectorAll('.ytw-cm').length]; })()`);
  await step('replies', `(async () => { const b = document.querySelector('.ytw-rep-btn'); if (!b) return 'no replies button'; b.click(); await new Promise((r) => setTimeout(r, 4000)); return document.querySelectorAll('.ytw-replies .ytw-cm').length; })()`);
  await step('newest', `(async () => { const b = [...document.querySelectorAll('.ytw-sort .ytw-chip')][1]; if (!b) return 'no sort'; b.click(); await new Promise((r) => setTimeout(r, 4000)); return document.querySelectorAll('.ytw-cm').length; })()`);
  await shot('comments');
  await step('theater', `(async () => { document.querySelector('.ytw-ctl .ytw-chip').click(); await new Promise((r) => setTimeout(r, 1200)); return 1; })()`);
  log('theater', await js(WATCH));
  await shot('theater');
  await step('theater off', `(() => { document.querySelector('.ytw-ctl .ytw-chip').click(); return 1; })()`, 800);

  if (V === 'signed') {
    await step('like', `(async () => { document.querySelector('.ytw-like').click(); await new Promise((r) => setTimeout(r, 1200)); return JSON.stringify(window.__yt.ratings); })()`);
    await step('subscribe', `(async () => { document.querySelector('.ytw-subscribe').click(); await new Promise((r) => setTimeout(r, 1200)); return document.querySelector('.ytw-subscribe').textContent + ' ' + JSON.stringify(window.__yt.subs); })()`);
    await step('save menu', `(async () => { const b = [...document.querySelectorAll('.ytw-act')].find((x) => /حفظ|Save/.test(x.textContent)); b.click(); await new Promise((r) => setTimeout(r, 1500)); const items = [...document.querySelectorAll('.yt-save-pop .vp-item')]; const t = items.map((x) => x.textContent); items[0] && items[0].click(); await new Promise((r) => setTimeout(r, 1200)); return t.join(',') + ' => ' + JSON.stringify(window.__yt.lists); })()`);
    await shot('watch-signed');
  }
  // Autoplay's countdown when the video ends
  await step('ended', `(async () => { YTWatch.endedFor = ''; YTWatch.onVideo('ended'); await new Promise((r) => setTimeout(r, 1500)); const c = document.querySelector('.ytw-countdown'); const t = c && c.textContent; YTWatch.cancelCountdown(); return t || 'no countdown'; })()`);
  // A related video opens its page
  await step('related click', `(async () => { const r = document.querySelector('.ytw-rel:not(.skel)'); if (!r) return 'none'; r.click(); await new Promise((res) => setTimeout(res, 9000)); return (document.querySelector('.ytw-title') || {}).textContent; })()`);

  // Phone-sized window
  W.setMinimumSize(300, 400);
  W.setSize(430, 900);
  await sleep(2500);
  log('narrow size', W.getSize());
  log('watch narrow', await js(WATCH));
  await shot('watch-narrow');
  await step('back to youtube', `(() => { App.go('youtube'); return App.screen; })()`, 4000);

  if (V === 'signed') {
    W.setSize(1400, 900);
    await step('subs tab', `(() => { YouTube.show({ view: 'subs' }, { root: true }); return 1; })()`, 4000);
    log('subs', await js(SUMMARY));
    await shot('subs');
    await step('unsubscribe', `(async () => { const b = document.querySelector('.yt-unsub'); b.click(); await new Promise((r) => setTimeout(r, 1500)); return JSON.stringify(window.__yt.subs) + ' left ' + document.querySelectorAll('.yt-sub').length; })()`);
    await step('library tab', `(() => { YouTube.show({ view: 'library' }, { root: true }); return 1; })()`, 4000);
    log('library', await js(SUMMARY));
    await shot('library');
    await step('new playlist', `(async () => { document.querySelector('.yt-new-pl').click(); await new Promise((r) => setTimeout(r, 600)); const i = document.querySelector('.yt-modal input'); i.value = 'رحلة'; document.querySelector('.yt-modal form').requestSubmit(); await new Promise((r) => setTimeout(r, 2500)); return JSON.stringify(window.__yt.lists); })()`);
    await step('channel subscribe', `(async () => { YouTube.openChannel('UCYfdidRxbB8Qhf0Nx7ioOYw', ''); await new Promise((r) => setTimeout(r, 6000)); const b = document.querySelector('.yt-ch-head .ytw-subscribe'); const before = b && b.textContent; b && b.click(); await new Promise((r) => setTimeout(r, 1500)); return before + ' -> ' + (b && b.textContent) + ' ' + JSON.stringify(window.__yt.subs); })()`);
    log('calls', await js(`JSON.stringify(window.__yt.calls.filter((c) => c[0] !== 'GET'))`));
  }

  // Shorts, one at a time: first what YouTube's Shorts search sends back
  W.setSize(1400, 900);
  log('shorts raw', await js(`(async () => { const out = {}; for (const q of ['مصر', 'shorts']) { try { const j = await window.sahra.ytWeb('search', { query: q, params: 'EgIQCQ==' }, 'ar', 'US'); const s = JSON.stringify(j || {}); const kinds = {}; YTParse.items(j).forEach((x) => { kinds[x.kind] = (kinds[x.kind] || 0) + 1; }); out[q] = { len: s.length, kinds, keys: Object.keys(j || {}), renderers: [...new Set(s.match(/"[a-zA-Z]+(Renderer|ViewModel)"/g) || [])].slice(0, 25), err: j && j.error }; } catch (e) { out[q] = 'ERR ' + e.message; } } return JSON.stringify(out); })()`));
  await step('shorts', `(() => { YouTube.show({ view: 'shorts' }, { root: true }); return 1; })()`, 10000);
  const SH = `JSON.stringify({ n: YouTube.shorts && YouTube.shorts.list.length, at: YouTube.shorts && YouTube.shorts.at, src: (document.querySelector('.yt-short-stage webview') || {}).src, info: (document.querySelector('.yt-short-info') || {}).textContent, like: (document.querySelector('.yt-short-side .like span') || {}).textContent })`;
  log('shorts', await js(SH));
  await shot('shorts');
  await step('next short', `(async () => { YouTube.stepShort(1); await new Promise((r) => setTimeout(r, 5000)); YouTube.stepShort(1); await new Promise((r) => setTimeout(r, 5000)); return 1; })()`);
  log('shorts after 2', await js(SH));
  await step('swipe from page', `(async () => { const w = document.querySelector('.yt-short-stage webview'); w.dispatchEvent(Object.assign(new Event('ipc-message'), { channel: 'wt-swipe', args: [{ dir: 1 }] })); await new Promise((r) => setTimeout(r, 4000)); return YouTube.shorts.at; })()`);
  await step('many shorts', `(async () => { for (let i = 0; i < 14; i++) { YouTube.stepShort(1); await new Promise((r) => setTimeout(r, 700)); } await new Promise((r) => setTimeout(r, 4000)); return [YouTube.shorts.at, YouTube.shorts.list.length]; })()`);
  await step('short comments', `(async () => { YouTube.openShortComments(); await new Promise((r) => setTimeout(r, 5000)); return document.querySelectorAll('.yt-short-comments .ytw-cm').length; })()`);
  await shot('shorts-comments');
  await step('short embed text', `(async () => { const v = document.querySelector('.yt-short-stage webview'); try { return await v.executeJavaScript("(document.title + ' | ' + (document.body.innerText || '').slice(0, 200)).replace(/\\\\s+/g, ' ')"); } catch (e) { return 'ERR ' + e.message; } })()`);
  W.setSize(430, 900);
  await sleep(2000);
  await shot('shorts-narrow');
  await step('leave', `(async () => { App.go('menu'); await new Promise((r) => setTimeout(r, 2500)); return [App.screen, !!document.querySelector('.yt-short-stage webview')]; })()`);
  app.exit(0);
});
