// Sahra TV's screens under a remote, in a desktop Chrome or Edge (tests/tv/lib/page.js): fast checks of what the
// emulator tests are too slow or too lucky to catch. A slow provider, a provider that does not answer, late
// answers, lists drawn again under the focus, a slow TV box, an old web view, every screen's layout in both
// languages. Nothing outside this computer is reached.
//
//   node mobile/build-web.js && node tests/tv/page-tests.js [name ...] [--jobs 2] [--long 600]
//
// TV_MEDIA: the folder made by tests/tv/fixtures/make-media.sh (the player cases need it, and are skipped without it).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { build, Page, fixtures, wait } = require('./lib/page.js');

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const JOBS = +opt('jobs', Math.max(1, Math.min(4, Math.floor(os.cpus().length / 4))));
const LONG = +opt('long', 0);
const PORT = +opt('port', 8199);
const OUT = path.join(__dirname, 'out', 'page');
const MEDIA = process.env.TV_MEDIA || path.join(os.tmpdir(), 'sahra-tvmedia');
const HAS_MEDIA = fs.existsSync(MEDIA) && fs.readdirSync(MEDIA).length > 0;

const account = (user = 'tvtest') => [{ id: 'fx-' + user, type: 'xtream', name: 'Test provider', server: `http://127.0.0.1:${PORT}`, username: user, password: user }];
const open = (o = {}) => Page.open({ outDir: OUT, ...o, storage: { accounts: account(o.user), guest: true, ...(o.storage || {}) } });
const cases = [];
const add = (name, fn, o = {}) => cases.push({ name, fn, ...o });
const settled = (p) => p.waitFor('(() => { const s = SahraTV.state(); return s.focus && s.focus.id !== "profileBtn" ? s : null; })()', { timeout: 8000, what: 'focus on the screen' });
// Makes the provider slow or silent for some requests: window.__http runs before the real one (lib/page.js).
const SLOW = (test, ms) => `(window.__http = async (o) => { if (${test}) await new Promise((r) => setTimeout(r, ${ms})); return null; }, true)`;
const inContent = (f) => !!f && !/^(btnBack|profileBtn|btnSignOut)$/.test(f.id || '') && !/(^|\.)back(\.|$)/.test(f.cls || '');

// ---------- Where focus starts ----------
for (const lang of ['en', 'ar']) {
  add(`start-focus-${lang}`, async (p) => {
    const s = await settled(p);
    assert.match(s.focus.cls, /card/, 'the start screen starts on a card, not on the profile button');
    const x = s.focus.rect[0];
    await p.key(lang === 'ar' ? 'LEFT' : 'RIGHT', { gap: 250 });
    const f = await p.focus();
    assert.match(f.cls, /card/);
    assert.ok(lang === 'ar' ? f.rect[0] < x : f.rect[0] > x, 'the arrow moves to the next card on that side');
  }, { open: { lang } });
}
add('settings-start-and-sections', async (p) => {
  await settled(p);
  await p.eval("(App.go('settings'), true)"); await wait(700);
  const f = await p.focus();
  assert.match(f.cls, /set-tab/, 'Settings starts on its sections, not on Sign out');
  for (const s of await p.eval("[...document.querySelectorAll('#setNav [data-sect], #setNav .set-tab')].map((n) => n.dataset.sect).filter(Boolean)")) {
    await p.eval(`(App.setSect('${s}'), true)`); await wait(250);
    assert.deepEqual(await p.unreachable(), [], `everything in Settings > ${s} can be reached`);
  }
});

// ---------- A slow or silent provider ----------
add('iptv-slow-second-ok', async (p) => {
  await settled(p);
  await p.eval(SLOW("/player_api/.test(o.url)", 1300));
  await p.press('.card[data-pick="iptv"]');
  await wait(500);
  await p.key('OK', { gap: 300 }); // the impatient second OK
  await wait(300);
  await p.key('OK', { gap: 300 });
  assert.equal((await p.state()).screen, 'iptv', 'pressing OK again while IPTV loads must not leave it');
  await p.waitFor("document.querySelector('#s-iptv .poster-card, #s-iptv .hero button')", { timeout: 20000 });
  await wait(900);
  const s = await p.state();
  assert.ok(inContent(s.focus), 'focus is on the content once it is there, not on Back: ' + JSON.stringify(s.focus));
});
add('iptv-no-answer-then-retry', async (p) => {
  await settled(p);
  await p.eval("(window.__offline = true, App.iptv.cache.clear(), App.goodCats = {}, true)");
  await p.press('.card[data-pick="iptv"]');
  await p.waitFor("document.querySelector('.tv-failed button')", { timeout: 15000, what: 'the message with Try again' });
  await p.waitFor("document.activeElement.matches('.tv-failed button')", { timeout: 3000, every: 30, what: 'the focus on Try again' });
  await p.eval("(window.__offline = false, true)"); // and OK at once: the press counts
  await p.key('OK', { gap: 300 });
  await p.waitFor("document.querySelector('#s-iptv .poster-card')", { timeout: 15000, what: 'the films after Try again' });
  await wait(700);
  assert.ok(inContent(await p.focus()));
});
add('iptv-late-answers', async (p) => {
  await settled(p);
  await p.eval("(App.go('iptv'), true)");
  await p.waitFor("document.querySelector('#s-iptv .poster-card')");
  // Movies answers late; the person has gone on to Live TV.
  await p.eval(SLOW("/get_vod/.test(o.url)", 1500));
  await p.eval("(App.iptv.cache.clear(), App.setTab('movies'), true)"); await wait(200);
  await p.eval("(App.setTab('live'), true)");
  await p.waitFor("document.querySelector('#s-iptv .channel-card')");
  await wait(2200);
  const r = await p.eval("({ tab: document.querySelector('#tvTabs .active').dataset.tab, ch: document.querySelectorAll('#s-iptv .channel-card').length, po: document.querySelectorAll('#s-iptv .grid .poster-card').length, heads: document.querySelectorAll('#s-iptv .browse-head').length })");
  assert.equal(r.tab, 'live'); assert.ok(r.ch > 0); assert.equal(r.po, 0, 'late films are not drawn into Live TV'); assert.equal(r.heads, 1);
  // A film's page: closed while it loads, then another film opened. The first one's answer must not replace it.
  await p.eval("(window.__http = null, App.setTab('movies'), true)");
  await p.waitFor("document.querySelectorAll('#s-iptv .grid .poster-card').length > 3");
  await p.eval(`(window.__http = async (o) => { if (/get_vod_info/.test(o.url) && !window.__first) { window.__first = 1; await new Promise((r) => setTimeout(r, 1500)); } return null; }, App.iptv.cache.clear(), true)`);
  await p.eval("(document.querySelectorAll('#s-iptv .grid .poster-card')[2].click(), true)"); await wait(150);
  await p.back(); await wait(400);
  await p.eval("(document.querySelectorAll('#s-iptv .grid .poster-card')[3].click(), true)");
  await p.waitFor("document.querySelector('#detail .detail-title')", { timeout: 5000 });
  const title = await p.eval("document.querySelector('#detail .detail-title')?.textContent");
  await wait(1500);
  assert.ok(title); assert.equal(await p.eval("document.querySelector('#detail .detail-title')?.textContent"), title, 'the page stays on the film that was opened last');
});

// ---------- Focus is never lost ----------
add('detail-and-back', async (p) => {
  await settled(p);
  await p.eval("(App.go('iptv'), true)"); await p.waitFor("document.querySelector('#s-iptv .poster-card')");
  await p.press('#tvTabs [data-tab=movies]');
  await p.waitFor("document.querySelectorAll('#s-iptv .grid .poster-card').length > 3");
  await p.key('DOWN', { times: 3, gap: 200 }); await p.key('RIGHT', { gap: 200 });
  const was = await p.focus();
  assert.match(was.cls, /poster-card/);
  await p.eval(SLOW("/get_vod_info/.test(o.url)", 900)); await p.eval('(App.iptv.cache.clear(), true)');
  await p.key('OK', { gap: 350 });
  let s = await p.state();
  assert.equal(s.layer, 'detail'); assert.ok(!s.focus || !/poster-card/.test(s.focus.cls), 'the poster behind the film\'s page does not keep the focus');
  await p.key('OK', { gap: 100 }); // must not press the poster behind
  await p.waitFor("document.querySelector('#detail .detail-actions .btn')"); await wait(500);
  s = await p.state();
  assert.equal(s.screen, 'iptv', 'an impatient OK while the page loads starts nothing');
  assert.match(s.focus.cls, /btn/);
  assert.deepEqual(await p.unreachable(), []);
  await p.key('BACK', { gap: 700 });
  assert.equal((await p.focus()).text, was.text, 'Back returns to the same film');
});
add('list-drawn-again', async (p) => {
  await settled(p);
  await p.eval("(App.go('iptv'), true)"); await p.waitFor("document.querySelector('#s-iptv .poster-card')");
  await p.eval("(App.setTab('live'), true)"); await p.waitFor("document.querySelectorAll('#s-iptv .channel-card').length > 4"); await wait(400);
  await p.reach('#s-iptv .channel-card:nth-child(3)');
  const was = await p.focus();
  await p.eval("(() => { window.__hits = []; const g = document.querySelector('#s-iptv .grid'); g.replaceChildren(...[...g.children].map((n) => { const c = n.cloneNode(true); c.addEventListener('click', () => __hits.push(c.title)); return c; })); return true; })()");
  await p.key('OK', { gap: 200 });
  assert.deepEqual(await p.eval('__hits'), [was.text.replace(/^LIVE/, '')], 'OK right after a redraw presses the same channel, once');
  // The focused one is removed: the nearest one takes over, and an arrow still moves.
  await p.eval("(document.activeElement.remove(), true)"); await wait(250);
  const f = await p.focus();
  assert.match(f.cls, /channel-card/, 'the nearest channel has the focus');
  assert.ok(Math.abs(f.rect[0] - was.rect[0]) < 300 && Math.abs(f.rect[1] - was.rect[1]) < 200);
});
add('one-press-one-action', async (p) => {
  await settled(p);
  await p.eval(`(() => { window.__n = 0; const box = document.createElement('div'); box.className = 'tv-link'; box.setAttribute('role', 'dialog');
    box.innerHTML = '<div class="tv-link-card"><div id="t1" role="button" tabindex="0">One</div><button id="t2" type="button">Two</button><label class="tick" id="t3"><input type="checkbox" id="t4">Three</label></div>'; document.body.append(box);
    const a = box.querySelector('#t1'); a.addEventListener('click', () => __n++); a.addEventListener('keydown', (e) => { if (e.key === 'Enter') __n++; });
    box.querySelector('#t2').addEventListener('click', () => __n++); box.querySelector('#t4').addEventListener('change', () => __n++); return true; })()`);
  for (const id of ['t1', 't2', 't3']) {
    await p.eval(`(document.getElementById('${id}').focus(), __n = 0, true)`); await p.key('OK', { gap: 150 });
    assert.equal(await p.eval('__n'), 1, `one press on ${id} acts once`);
    await p.eval('(__n = 0, true)'); await p.key('OK', { gap: 150, repeat: 12 });
    assert.equal(await p.eval('__n'), 1, `holding OK on ${id} acts once`);
  }
});
add('held-arrow-stops', async (p) => {
  await settled(p);
  await p.eval("(App.go('iptv'), true)"); await p.waitFor("document.querySelector('#s-iptv .poster-card')");
  await p.eval("(App.setTab('movies'), true)"); await p.waitFor("document.querySelectorAll('#s-iptv .grid .poster-card').length > 30"); await wait(500);
  await p.reach('#s-iptv .grid .poster-card');
  await p.key('DOWN', { repeat: 25, every: 40, gap: 0 });
  await wait(150);
  const a = await p.eval("(() => { const r = document.activeElement; window.__held = r; return r.title || r.textContent; })()");
  await wait(700);
  assert.ok(await p.eval('document.activeElement === __held'), 'focus stops when the button is let go: ' + a);
  assert.match((await p.focus()).cls, /poster-card/);
}, { user: 'big', open: { cpu: 6 } });
add('link-dialog', async (p) => {
  await settled(p);
  const was = await p.focus();
  await p.eval("(window.sahra.openExternal('https://letterboxd.com/film/example/'), true)"); await wait(400);
  const s = await p.state();
  assert.match(s.layer, /tv-link/); assert.equal(s.focus.text, 'Close');
  assert.ok(await p.eval("!!document.querySelector('.tv-link svg')"), 'a code to scan');
  await p.shot('link-dialog');
  await p.key('OK', { gap: 400 });
  assert.equal((await p.focus()).text, was.text, 'closing gives the focus back');
  await p.eval("(window.sahra.openExternal('https://letterboxd.com/film/example/'), true)"); await wait(300);
  await p.key('BACK', { gap: 400 });
  assert.equal(await p.eval("document.querySelectorAll('.tv-link').length"), 0, 'Back closes it');
  assert.equal((await p.state()).screen, 'menu');
});
add('text-box-is-not-a-trap', async (p) => {
  await settled(p);
  await p.eval("(App.go('link'), App.linkTab('link'), true)"); await wait(800);
  let f = await p.focus();
  assert.equal(f.id, 'linkInput', 'the empty box, not a button that does nothing yet');
  assert.equal(await p.eval('document.activeElement.readOnly'), true, 'only highlighted: no keyboard over the screen');
  await p.key('RIGHT', { gap: 200 });
  assert.notEqual((await p.focus()).id, 'linkInput', 'Right leaves the box');
  await p.reach('#linkInput'); await p.key('OK', { gap: 300 });
  assert.equal(await p.eval('document.activeElement.id === "linkInput" && !document.activeElement.readOnly'), true, 'OK opens it for typing');
  await p.type('https://example.com/v.mp4');
  assert.equal(await p.eval("document.getElementById('linkInput').value"), 'https://example.com/v.mp4');
  await p.key('BACK', { gap: 300 });
  assert.equal((await p.state()).screen, 'link', 'the first Back only closes the keyboard');
});

// ---------- The player ----------
add('player-buttons', async (p) => {
  await settled(p);
  await p.eval("(App.go('iptv'), true)"); await p.waitFor("document.querySelector('#s-iptv .poster-card')");
  await p.eval("(App.setTab('live'), true)"); await p.waitFor("document.querySelectorAll('#s-iptv .channel-card').length > 2"); await wait(400);
  await p.press('#s-iptv .channel-card');
  await p.waitFor("document.getElementById('app').dataset.screen === 'player'"); await wait(1200);
  await p.key('UP', { gap: 300 });
  const icons = await p.eval("[...document.querySelectorAll('.vp-row .vp-btn')].filter((n) => n.checkVisibility()).map((n) => n.dataset.icon)");
  assert.ok(!icons.includes('pip') && !icons.includes('full') && !icons.includes('exitFull'), 'no buttons that cannot work on a TV: ' + icons);
  assert.ok(icons.length >= 2);
  // Controls hidden while the focus sits on the title bar's Back button: Up still shows the controls, at the first press.
  await p.eval("(document.getElementById('playerBack').focus(), document.querySelector('#s-player .player').classList.add('idle'), true)");
  await p.key('UP', { gap: 400 });
  assert.ok(await p.eval("document.activeElement.matches('.vp-bottom .vp-btn')"), 'the first Up goes to the controls');
  const first = await p.eval('Player.source.streamId');
  await p.key('CH_UP', { gap: 200 });
  await p.waitFor(`Player.source && Player.source.streamId !== ${JSON.stringify(first)}`, { what: 'the next channel after Channel up' });
  await wait(600);
  await p.key('CH_DOWN', { gap: 200 });
  await p.waitFor(`Player.source && Player.source.streamId === ${JSON.stringify(first)}`, { what: 'the first channel again after Channel down' });
  // (The new channel builds its own controls first.)
  await p.waitFor("document.querySelector('#s-player video')?.readyState >= 2 || !document.querySelector('#s-player video')", { timeout: 6000 }).catch(() => {}); await wait(800);
  // A menu with nothing to choose still holds the remote, and closes with OK or Back.
  await p.key('UP', { gap: 300 });
  await p.eval("(() => { const m = document.querySelector('.vp-menu'); m.replaceChildren(Object.assign(document.createElement('div'), { className: 'vp-empty', textContent: 'None' })); m.classList.remove('hidden'); return true; })()");
  await p.waitFor("document.activeElement.classList.contains('vp-empty')", { timeout: 2000, what: 'the empty menu to hold the focus' });
  await p.key('OK', { gap: 300 });
  assert.equal(await p.eval("document.querySelector('.vp-menu').classList.contains('hidden')"), true);
  for (let i = 0; i < 3 && (await p.state()).screen === 'player'; i++) await p.key('BACK', { gap: 700 });
  const s = await p.state();
  assert.equal(s.screen, 'iptv'); assert.match(s.focus.cls, /channel-card/, 'back on the channel that was playing');
});
add('website-view-lost', async (p) => {
  await settled(p);
  await p.eval("(Player.load ? App.go('link') : 0, true)");
  await p.eval("(() => { const w = document.createElement('webview'); w.setAttribute('src', 'https://example.com/'); w.id = 'wv'; document.body.append(w); return true; })()"); await wait(200);
  const id = await p.eval("document.getElementById('wv').getWebContentsId()");
  await p.eval(`(() => { let n = 0; document.getElementById('wv').addEventListener('render-process-gone', () => { window.__gone = ++n; }); for (const f of __native.listeners['SahraWeb.event']) f({ id: ${JSON.stringify(id)}, type: 'render-process-gone', crashed: false }); return true; })()`);
  assert.equal(await p.eval('window.__gone'), 1, 'the page is told');
  await p.eval("(__native.calls.length = 0, document.getElementById('wv').loadURL('https://example.com/again'), true)"); await wait(200);
  const made = await p.eval("__native.calls.filter((c) => c[0] === 'SahraWeb.create').map((c) => c[1])");
  assert.equal(made.length, 1, 'a new native view is made'); assert.equal(made[0].url, 'https://example.com/again'); assert.notEqual(made[0].id, id);
});

// ---------- An older TV ----------
add('old-web-view', async (p) => {
  await settled(p);
  assert.equal(await p.eval("document.createElement('div').replaceChildren.toString().includes('native code')"), false, 'this run is without the newer functions');
  await p.press('.card[data-pick="iptv"]');
  await p.waitFor("document.querySelector('#s-iptv .poster-card')"); await wait(600);
  assert.ok(inContent(await p.focus()));
  assert.match(await p.eval('crypto.randomUUID()'), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  await p.eval("(App.go('settings'), true)"); await wait(500);
  assert.match((await p.focus()).cls, /set-tab/);
  // Its style sheets are rewritten without the sizes it does not know, and the screens still lie as they should.
  const css = await p.eval("[...document.querySelectorAll('style')].map((n) => n.textContent).join(' ')");
  assert.ok(css.length > 200000, 'the style sheet was put in place again');
  // Its icons are real shapes, in the button's colour.
  const icons = await p.eval("[...document.querySelectorAll('svg.ic')].filter((n) => n.checkVisibility()).map((n) => { const s = n.querySelector('.tv-icon'), b = s && s.getBoundingClientRect(); return !!s && getComputedStyle(s).color === getComputedStyle(n).color && b.width + b.height > 0 || n.outerHTML.slice(0, 160); })");
  assert.ok(icons.length > 5 && icons.every((x) => x === true), 'icons: ' + JSON.stringify(icons));
  assert.doesNotMatch(css, /\ddvh|\dcq[wh]\b/);
  assert.deepEqual(await p.layout(), []);
}, { open: { extra: "{ const s = CSS.supports.bind(CSS); CSS.supports = (...a) => !/dvh|cqw|:has/.test(a.join(' ')) && s(...a); } for (const T of [Element, Document, DocumentFragment]) delete T.prototype.replaceChildren; delete Element.prototype.checkVisibility; delete Crypto.prototype.randomUUID;" } });

// The yearly recap has its own keys: one press one page, OK pauses, its last page's buttons work, Back closes it.
add('yearly-recap', async (p) => {
  await settled(p);
  await p.eval("(App.go('settings'), true)"); await wait(400);
  await p.eval(`(Activity.yearRows = async (y) => ({ from: 'device', rows: Array.from({ length: 60 }, (_, i) => ({ d: y + '-0' + (1 + i % 9) + '-1' + (i % 9), c: ['movie', 'series', 'music', 'youtube', 'live'][i % 5], k: 'k' + (i % 12), t: 'Title ' + (i % 12), s: 3000 + i * 20, n: 1, m: {} })) }), Wrapped.open(), true)`);
  await p.waitFor('Wrapped.slides.length > 2 && Wrapped.i === 0');
  await wait(300);
  const at = () => p.eval('Wrapped.i');
  await p.key('RIGHT', { gap: 300 }); assert.equal(await at(), 1);
  await p.key('RIGHT', { gap: 300 }); assert.equal(await at(), 2);
  await p.key('LEFT', { gap: 300 }); assert.equal(await at(), 1);
  await p.key('OK', { gap: 200 }); assert.equal(await p.eval('Wrapped.paused'), true);
  await p.key('OK', { gap: 200 }); assert.equal(await p.eval('Wrapped.paused'), false);
  for (let i = 0; i < 12; i++) await p.key('RIGHT', { gap: 120 });
  await wait(1200);
  assert.equal(await at(), await p.eval('Wrapped.slides.length - 1'));
  assert.ok(await p.eval("!!document.activeElement.closest('.wrap-actions, .wrap-years')"), 'the last page gives the focus to its buttons');
  await p.shot('recap-last');
  await p.key('BACK', { gap: 400 });
  assert.equal(await p.eval("!!document.querySelector('.wrap-ov')"), false);
  assert.match((await p.focus()).cls, /set-tab/);
});

// A film with a bad spot: opened again at the same second once, then just after it. It does not stop there for good.
if (HAS_MEDIA) add('film-bad-spot', async (p) => {
  await settled(p);
  await p.eval("(App.go('iptv'), App.setTab('movies'), true)"); await p.waitFor("document.querySelectorAll('#s-iptv .grid .poster-card').length > 2");
  await p.press('#s-iptv .grid .poster-card'); await p.waitFor("document.querySelector('#detail .detail-actions .btn')"); await wait(400);
  await p.press('#detail .detail-actions .btn');
  await p.waitFor("document.querySelector('#s-player video')?.currentTime > 3", { timeout: 20000 });
  const fail = () => p.eval(`(async () => { const v = document.querySelector('#s-player video'), at = v.currentTime;
    Object.defineProperty(v, 'error', { configurable: true, get: () => ({ code: 3, message: 'bad spot' }) }); v.dispatchEvent(new Event('error')); delete v.error;
    await new Promise((r) => v.addEventListener('seeked', r, { once: true })); return { at, now: v.currentTime }; })()`);
  const one = await fail(); assert.ok(one.now < one.at, 'the first time, the same second again: ' + JSON.stringify(one));
  await p.waitFor(`document.querySelector('#s-player video').currentTime > ${one.at - 0.5}`, { timeout: 15000 });
  const two = await fail(); assert.ok(two.now > two.at + 1.5, 'the second time, after the spot: ' + JSON.stringify(two));
  await p.waitFor(`document.querySelector('#s-player video').currentTime > ${two.now + 1}`, { timeout: 15000, what: 'the film playing on' });
});

// A TV that has never had Sahra is not told what is new; the window itself lets nothing show through.
add('first-start', async (p) => {
  await p.eval("(localStorage.clear(), localStorage.setItem('rig.seeded', '1'), true)");
  await p.send('Page.reload'); await wait(1500);
  await p.waitFor("window.SahraTV && document.getElementById('app')?.dataset.screen && !document.querySelector('#intro:not(.gone)')", { timeout: 20000 });
  await wait(2500);
  assert.equal(await p.eval("!!document.getElementById('whatsNew')"), false, 'a first start shows no news');
  await p.eval('(App.showWhatsNew(), true)'); await wait(500);
  const bg = await p.eval("getComputedStyle(document.querySelector('.wn-card')).backgroundColor");
  assert.match(bg, /^rgb\(/, 'the window is solid: ' + bg);
});

// A website's video in full screen and back: the focus is on the button it was opened with, not on Back.
add('site-full-and-back', async (p) => {
  await settled(p);
  await p.eval(`(() => { App.show?.('player'); document.getElementById('app').dataset.screen = 'player'; const s = document.getElementById('s-player'); document.querySelectorAll('.screen').forEach((x) => x.classList.toggle('active', x === s)); s.classList.add('web-mode', 'yt-watch');
    const b = Object.assign(document.createElement('button'), { className: 'ytw-chip tv-full', textContent: 'Full screen' }); b.style.cssText = 'position:absolute;left:140px;top:520px;z-index:50;width:120px;height:40px'; b.id = 'full'; s.append(b);
    const st = document.createElement('style'); st.textContent = '#s-player.site-full #full { display: none; }'; document.head.append(st); return true; })()`);
  await wait(400); await p.eval("(document.getElementById('full').focus(), true)"); await wait(200);
  await p.key('RIGHT'); await p.eval("(document.getElementById('full').focus(), true)"); await wait(200);
  await p.eval("(document.getElementById('s-player').classList.add('site-full'), true)"); await wait(1500);
  assert.notEqual((await p.focus())?.id, 'playerBack', 'the focus stays off Back while the video fills the screen');
  // As Android 14 does: the page gets the keys again, on its first button.
  await p.eval("(document.getElementById('s-player').classList.remove('site-full'), setTimeout(() => document.getElementById('playerBack').focus(), 150), true)"); await wait(1500);
  assert.equal((await p.focus())?.id, 'full');
});

// Updates: Sahra TV takes the newest of its own releases, never the phone's app.
add('tv-update', async (p) => {
  await settled(p);
  const rel = (tag, names, x = {}) => ({ tag_name: tag, draft: false, prerelease: false, assets: names.map((n) => ({ name: n, browser_download_url: 'https://example.com/' + n })), ...x });
  const list = [rel('v99.0.0', ['Sahra-99.0.0-android.apk', 'Sahra-Setup-99.0.0.exe']), rel('tv-v98.0.0', ['Sahra-98.0.0-tv.apk']), rel('tv-v98.10.0', ['Sahra-98.10.0-tv.apk']), rel('tv-v98.11.0', ['Sahra-98.11.0-tv.apk'], { draft: true })];
  const ask = (answer) => p.eval(`(async () => { const real = window.fetch, asked = []; window.fetch = async (u, o) => /api\\.github\\.com/.test(String(u)) ? (asked.push(String(u)), new Response(${JSON.stringify(JSON.stringify(answer))})) : real(u, o); __native.calls.length = 0;
    try { const r = await window.sahra.updates.check(); return { state: r.state, next: r.next, asked, got: __native.calls.filter((c) => c[0] === 'SahraNative.downloadUpdate').map((c) => c[1].url) }; } finally { window.fetch = real; } })()`);
  const none = await ask([list[0]]); assert.equal(none.state, 'latest', 'a phone release is nothing for a TV: ' + JSON.stringify(none)); assert.deepEqual(none.got, []);
  const some = await ask(list); assert.deepEqual(some.got, ['https://example.com/Sahra-98.10.0-tv.apk'], JSON.stringify(some));
});

// The words for a TV, not a computer, also after the language is applied again.
add('tv-words', async (p) => {
  await settled(p);
  const words = () => p.eval("['card.file', 'file.drop', 'file.or'].map((k) => document.querySelector(`[data-i18n=\"${k}\"]`).textContent).join(' | ')");
  assert.match(await words(), /From this device \| Choose a video \| Press OK/);
  await p.eval('(applyI18n(), true)');
  assert.match(await words(), /From this device \| Choose a video \| Press OK/);
});

// ---------- Every screen: layout, reach, no errors ----------
const SCREENS = [['menu', "App.go('menu',{replace:true})"], ['iptv', "App.go('iptv')"], ['iptv-live', "App.setTab('live')"], ['iptv-movies', "App.setTab('movies')"], ['detail', "document.querySelector('#s-iptv .grid .poster-card')?.click()"],
  ['iptv-series', "(App.closeDetail(),App.setTab('series'))"], ['detail-series', "document.querySelector('#s-iptv .grid .poster-card')?.click()"], ['playlists', "(App.closeDetail(),App.go('playlists'))"],
  ...['account', 'look', 'play', 'room', 'prayer', 'about'].map((s) => ['settings-' + s, `(App.go('settings'),App.setSect('${s}'))`]),
  ['music', "App.go('music')"], ['youtube', "App.go('youtube')"], ['streaming', "App.go('streaming')"], ['link', "(App.go('link'),App.linkTab('link'))"], ['link-ready', "App.linkTab('ready')"], ['file', "App.go('file')"], ['together', "App.go('together')"], ['stardima', "App.go('stardima')"],
  ['auth', "(App.go('menu',{replace:true}),App.go('auth',{replace:true}))"]];
for (const [lang, w, h, dpr] of [['en', 1280, 720, 1], ['ar', 1280, 720, 1], ['en', 1280, 960, 1], ['ar', 1280, 720, 1.5]]) {
  add(`screens-${lang}-${w * dpr}x${h * dpr}`, async (p) => {
    await settled(p);
    const bad = [];
    for (const [name, js] of SCREENS) {
      await p.eval(`(${js}, true)`); await wait(1000);
      for (const x of await p.layout()) bad.push(`${name}: ${x.why} ${x.el} "${x.text}" ${x.rect}${x.with ? ' with ' + x.with : ''}`);
      for (const x of await p.unreachable()) bad.push(`${name}: the remote cannot reach ${x}`);
      const s = await p.state();
      if (!s.focus) bad.push(`${name}: nothing has the focus`);
      await p.shot(`${lang}-${w * dpr}x${h * dpr}-${name}`);
    }
    assert.deepEqual(bad, []);
  }, { open: { lang, width: w, height: h, dpr } });
}

// ---------- A big provider on a slow TV ----------
add('big-playlist-speed', async (p) => {
  await settled(p);
  const t0 = Date.now();
  await p.press('.card[data-pick="iptv"]');
  await p.waitFor("document.querySelector('#s-iptv .poster-card')", { timeout: 30000 });
  const first = Date.now() - t0;
  await p.eval("(App.setTab('movies'), true)"); await p.waitFor("document.querySelectorAll('#s-iptv .grid .poster-card').length > 20", { timeout: 30000 }); await wait(800);
  await p.press('#s-iptv .chip:not(.chip-mine)'); await wait(2500); // All: 12,000 films
  await p.reach('#s-iptv .grid .poster-card');
  // The browser's own measure: from the key reaching the page to the picture that shows its effect (tells of 16 ms and more).
  await p.eval(`(() => { window.__lat = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'keydown') __lat.push(e.duration); }).observe({ type: 'event', durationThreshold: 16 });
    window.__long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) __long.push(e.duration); }).observe({ entryTypes: ['longtask'] }); return true; })()`);
  const path_ = ['DOWN', 'RIGHT', 'DOWN', 'RIGHT', 'DOWN', 'LEFT', 'DOWN', 'DOWN', 'UP', 'RIGHT', 'DOWN', 'DOWN', 'DOWN', 'LEFT', 'UP', 'DOWN'];
  for (const k of [...path_, ...path_]) await p.key(k, { gap: 160 });
  const r = await p.eval("({ lat: __lat.slice().sort((a, b) => a - b), long: __long.length, longest: Math.max(0, ...__long), cards: document.querySelectorAll('#s-iptv .poster-card').length, nodes: document.querySelectorAll('*').length, heap: performance.memory?.usedJSHeapSize })");
  while (r.lat.length < path_.length * 2) r.lat.unshift(16); // quicker than the browser tells of
  const med = r.lat[Math.floor(r.lat.length / 2)], p95 = r.lat[Math.floor(r.lat.length * 0.95)];
  p.note = `first films ${first} ms; key to picture median ${med.toFixed(0)} ms, 95% ${p95.toFixed(0)} ms; long tasks ${r.long} (longest ${r.longest.toFixed(0)} ms); ${r.cards} posters, ${r.nodes} elements, ${(r.heap / 1e6).toFixed(0)} MB (this computer slowed ${p.cpu} times)`;
  assert.match((await p.focus()).cls, /poster-card/);
  assert.ok(med < 160, 'a press shows quickly: ' + p.note);
}, { user: 'big', open: { cpu: 6 }, alone: true });

// ---------- Wandering about ----------
add('random-walk', async (p) => {
  await settled(p);
  let seed = 20261228; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const keys = ['UP', 'DOWN', 'LEFT', 'RIGHT', 'DOWN', 'RIGHT', 'OK', 'OK', 'BACK', 'PLAY_PAUSE'], trail = [], end = Date.now() + (LONG ? LONG * 1000 : 40000), seen = new Set();
  const heap = async () => { await p.send('HeapProfiler.collectGarbage'); return p.eval('performance.memory.usedJSHeapSize / 1e6'); };
  const h0 = await heap(); let n = 0, lost = 0;
  while (Date.now() < end) {
    if (n % 40 === 0) await p.eval(`(App.go('${['menu', 'iptv', 'settings', 'music', 'youtube', 'streaming', 'link', 'playlists', 'together', 'stardima'][(n / 40) % 10]}'), true)`);
    const k = keys[Math.floor(rnd() * keys.length)]; trail.push(k); if (trail.length > 14) trail.shift();
    await p.key(k, { gap: 40 }); n++;
    if (n % 5) continue;
    let s = await p.state(); seen.add(s.screen);
    if (!s.focus && !s.videoMode) { await wait(1900); s = await p.state(); if (!s.focus && !s.videoMode) { lost++; assert.ok(s.candidates === 0, `focus was lost on ${s.screen} (${s.layer}) after ${trail.join(' ')}; ${JSON.stringify(s.trace)}`); } }
    if (await p.eval("!Account.user && document.getElementById('app').dataset.screen === 'auth'")) await p.eval("(document.getElementById('authOffline').click(), true)");
  }
  const h1 = await heap();
  p.note = `${n} presses, screens: ${[...seen].join(', ')}; page memory ${h0.toFixed(0)} to ${h1.toFixed(0)} MB; questions answered No: ${(p.dialogs || []).length}`;
  assert.equal(lost, 0);
  assert.ok(h1 < h0 + 60, 'memory does not keep growing: ' + p.note);
}, { long: true });

(async () => {
  const pick = args.length ? cases.filter((c) => args.some((a) => c.name.startsWith(a))) : cases;
  if (!pick.length) throw new Error('No case is called ' + args.join(', '));
  fs.mkdirSync(OUT, { recursive: true });
  build(); // the page as the app packs it (mobile/www)
  const fx = await fixtures({ port: PORT, media: MEDIA });
  const report = [];
  const run = async (c) => {
    const t0 = Date.now(); let p, r;
    try {
      p = await open({ user: c.user, ...(c.open || {}) }); p.cpu = c.open?.cpu || 1;
      await c.fn(p);
      assert.deepEqual(await p.errors(), [], 'no errors in the page');
      r = { name: c.name, ok: true, ms: Date.now() - t0, note: p.note };
    } catch (e) {
      try { await p?.shot('FAILED-' + c.name); e.message += '\n' + JSON.stringify((await p.state()).trace); } catch {}
      r = { name: c.name, ok: false, ms: Date.now() - t0, error: e.message.slice(0, 3000), note: p?.note };
    }
    try { await p?.close(); } catch {}
    report.push(r);
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name} (${(r.ms / 1000).toFixed(1)} s)${r.note ? ' - ' + r.note : ''}${r.ok ? '' : '\n     ' + r.error.replace(/\n/g, '\n     ')}`);
  };
  const queue = pick.filter((c) => !c.alone);
  await Promise.all(Array.from({ length: JOBS }, async () => { while (queue.length) await run(queue.shift()); }));
  for (const c of pick.filter((x) => x.alone)) await run(c); // speed: nothing else running
  fx.close();
  const failed = report.filter((r) => !r.ok).length;
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  console.log(`\n${report.length} page checks: ${report.length - failed} passed, ${failed} failed${HAS_MEDIA ? '' : ' (no test films: pictures in the player were not checked)'}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
