// What's new on a real start: boots the app's own screens (renderer/index.html with every script) in jsdom
// from a fresh profile, with a stand-in for the desktop bridge, and checks that the cards open by
// themselves on a new build, after the opening animation, and stay away once closed.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

let jsdom = null;
try { jsdom = require('jsdom'); } catch { try { if (process.env.SAHRA_JSDOM) jsdom = require(process.env.SAHRA_JSDOM); } catch {} }
const W = require('../renderer/whatsnew.js');
const pkg = require('../package.json');
const root = path.join(__dirname, '..');
const open = []; // every started window, closed at the end even when a check fails (its timers would keep the run alive)
after(() => { for (const d of open) try { d.window.close(); } catch {} });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Starts the app with this version and these saved values; resolves to its window. */
function boot(version, saved = {}) {
  const { JSDOM, VirtualConsole, ResourceLoader } = jsdom;
  class Local extends ResourceLoader {
    fetch(url) {
      const u = new URL(url);
      if (u.host !== 'sahra.test') return null;
      const file = path.join(root, decodeURIComponent(u.pathname));
      return fs.existsSync(file) ? Promise.resolve(fs.readFileSync(file)) : Promise.reject(new Error('missing ' + u.pathname));
    }
  }
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/missing \/|Could not load script/.test(e.message)) errors.push(e.message); });
  const html = fs.readFileSync(path.join(root, 'renderer/index.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: 'http://sahra.test/renderer/index.html', runScripts: 'dangerously', resources: new Local(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      for (const [k, v] of Object.entries(saved)) w.localStorage.setItem(k, v);
      w.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      w.ResizeObserver = w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      w.fetch = () => Promise.reject(new Error('offline'));
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
      w.HTMLMediaElement.prototype.pause = () => {};
      w.Element.prototype.scrollIntoView = () => {};
      const ok = (v) => () => Promise.resolve(v);
      const any = () => new Proxy(function () { return Promise.resolve(null); }, { get: (_t, k) => (k === 'then' ? undefined : any()) });
      const bridge = {
        platform: 'win32', loadAccounts: ok([]), saveAccounts: ok(true), recovered: ok(false),
        updates: { get: ok({ state: 'idle', version }), check: ok({ state: 'latest', version }), install: ok(), on() {} },
        authStore: { get: ok(null), set: ok(true), remove: ok(true) },
        streamLogins: { get: ok({}), forget: ok(true), on() {} },
        onFullscreen() {}, onMediaFound() {}, onOpenTab() {},
      };
      w.sahra = new Proxy(bridge, { get: (t, k) => (k in t ? t[k] : any()) });
    },
  });
  dom.errors = errors;
  open.push(dom);
  return dom;
}

/** Waits up to `ms` for the cards; returns them or null. */
async function cardsWithin(dom, ms) {
  for (let t = 0; t < ms; t += 100) {
    const d = dom.window.document.getElementById('whatsNew');
    if (d) return d;
    await sleep(100);
  }
  return null;
}

const skip = jsdom ? false : 'jsdom is not installed (npm ci installs it)';

test('a new build opens What\'s new by itself, one update at a time, each with its animation', { skip, timeout: 60000 }, async () => {
  const v = pkg.version + '-test.901';
  const dom = boot(v); // a fresh profile: nothing saved
  const d = await cardsWithin(dom, 12000);
  assert.ok(d, 'the What\'s new cards did not open');
  const doc = dom.window.document;
  const n = W.NOTES[pkg.version].items.length;
  assert.equal(doc.getElementById('intro'), null, 'it opened while the opening animation was still up');
  assert.match(d.querySelector('#wnTitle').textContent, /^(What's new\?|إيه الجديد؟)$/);
  assert.match(d.querySelector('.wn-badge').textContent, /\d+\.\d+\.\d+-test\.901/);
  assert.equal(d.querySelectorAll('.wn-dot').length, n);
  assert.equal(dom.window.localStorage.getItem(W.SEEN_KEY), null, 'counted as seen before it was closed');

  // A stray tap beside the cards leaves them open.
  d.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  await sleep(300);
  assert.ok(doc.getElementById('whatsNew'), 'a tap beside the cards closed them');

  // Flip through every update: one card each time, with its picture, title and sentence.
  const titles = [];
  for (let i = 0; i < n; i++) {
    const slide = d.querySelectorAll('.wn-slide');
    assert.equal(slide.length, 1, 'more than one update showing');
    const art = slide[0].querySelector('.wn-art');
    assert.ok(art && (art.children.length || art.querySelector('svg')), `update ${i + 1} has no animation`);
    assert.ok(slide[0].querySelector('b').textContent && slide[0].querySelector('p').textContent);
    titles.push(slide[0].querySelector('b').textContent);
    assert.equal(d.querySelectorAll('.wn-dot.on').length, 1);
    if (i === 1) { // the arrow keys move too
      doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: doc.documentElement.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft', bubbles: true }));
      assert.equal(d.querySelector('.wn-slide b').textContent, titles[0]);
      doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: doc.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight', bubbles: true }));
      assert.equal(d.querySelector('.wn-slide b').textContent, titles[1]);
    }
    if (i < n - 1) d.querySelector('.wn-foot .btn-primary').click(); // Next
  }
  assert.equal(new Set(titles).size, n, 'every update shown once');

  // "All at once" shows every card together, and is kept for next time.
  d.querySelector('.wn-view-btn[data-view="all"]').click();
  assert.equal(d.querySelectorAll('.wn-item').length, n);
  assert.equal(dom.window.localStorage.getItem('sahra.wnView'), 'all');
  d.querySelector('.wn-view-btn[data-view="one"]').click();
  assert.equal(d.querySelectorAll('.wn-slide').length, 1);

  // On the last update the button closes it; only then is this build counted as seen.
  for (let i = 0; i < n + 1 && doc.getElementById('whatsNew'); i++) d.querySelector('.wn-foot .btn-primary').click();
  await sleep(400);
  assert.equal(doc.getElementById('whatsNew'), null);
  assert.equal(dom.window.localStorage.getItem(W.SEEN_KEY), v);
  assert.deepEqual(dom.errors, []);
  dom.window.close();
});

test('the same build opened again stays quiet; the next build opens it again', { skip, timeout: 60000 }, async () => {
  const v = pkg.version + '-test.901';
  const again = boot(v, { [W.SEEN_KEY]: v });
  assert.equal(await cardsWithin(again, 6000), null, 'shown again for a build already seen');
  again.window.close();

  const next = boot(pkg.version + '-test.902', { [W.SEEN_KEY]: v, 'sahra.settings': '{}' });
  assert.ok(await cardsWithin(next, 12000), 'the next build did not open the cards');
  next.window.close();
});

test('closed before it showed (app quit early): it opens on the next start', { skip, timeout: 60000 }, async () => {
  const v = pkg.version + '-test.903';
  const first = boot(v);
  await sleep(800); // quit during the opening animation
  const seen = first.window.localStorage.getItem(W.SEEN_KEY);
  first.window.close();
  assert.equal(seen, null);
  const second = boot(v);
  assert.ok(await cardsWithin(second, 12000));
  second.window.close();
});
