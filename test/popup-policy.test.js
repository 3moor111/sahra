const test = require('node:test');
const assert = require('node:assert');
const { decide, siteOf } = require('../popup-policy.js');

const now = 1_000_000;
const click = (href) => ({ at: now - 200, href });

test('siteOf keeps the registrable part', () => {
  assert.strictEqual(siteOf('www.netflix.com'), 'netflix.com');
  assert.strictEqual(siteOf('a.b.example.co.uk'), 'example.co.uk');
});

test('same-site links stay in the view; a sized same-site window after a click is a pop-up', () => {
  assert.strictEqual(decide({ url: 'https://www.site.com/b', from: 'https://site.com/a', disposition: 'foreground-tab', now }), 'same');
  assert.strictEqual(decide({ url: 'https://pay.site.com/', from: 'https://site.com/a', features: 'width=500,height=600', gesture: click(), now }), 'window');
});

test('sign-in windows open as real pop-ups', () => {
  assert.strictEqual(decide({ url: 'https://accounts.google.com/o/oauth2', from: 'https://shahid.mbc.net/', features: 'width=500,height=600', now }), 'window');
});

test('ads and pages opening windows on their own are dropped', () => {
  assert.strictEqual(decide({ url: 'https://go.popads.net/x', from: 'https://film.site/', gesture: click(), now }), 'deny');
  assert.strictEqual(decide({ url: 'https://other.com/', from: 'https://film.site/', now }), 'deny');
  assert.strictEqual(decide({ url: 'about:blank', from: 'https://film.site/', gesture: click(), now }), 'deny');
  assert.strictEqual(decide({ url: 'https://other.com/', from: 'https://film.site/', gesture: { at: now - 5000 }, now }), 'deny');
});

test('a link the person clicked opens, a click-anywhere tab does not', () => {
  assert.strictEqual(decide({ url: 'https://other.com/page', from: 'https://film.site/', disposition: 'foreground-tab', gesture: click('https://other.com/page'), now }), 'tab');
  assert.strictEqual(decide({ url: 'https://shady.net/', from: 'https://film.site/', disposition: 'foreground-tab', gesture: click(), now }), 'deny');
  assert.strictEqual(decide({ url: 'https://login.other.com/', from: 'https://film.site/', features: 'width=480,height=640', gesture: click(), now }), 'window');
});

test('a same-site link the person clicked with target=_blank opens a new tab', () => {
  assert.strictEqual(decide({ url: 'https://site.com/b', from: 'https://site.com/a', disposition: 'foreground-tab', gesture: click('https://site.com/b'), now }), 'tab');
});

test('adult sites and adult ad networks never open from another site, even after a click', () => {
  assert.strictEqual(decide({ url: 'https://www.hotpornclips.com/', from: 'https://film.site/', gesture: click('https://www.hotpornclips.com/'), now }), 'deny');
  assert.strictEqual(decide({ url: 'https://s.magsrv.com/x', from: 'https://film.site/', gesture: click('https://s.magsrv.com/x'), now }), 'deny');
  assert.strictEqual(decide({ url: 'https://meet-milfs-now.com/', from: 'https://film.site/', features: 'width=600,height=600', gesture: click(), now }), 'deny');
});

test('a sized window to an unrelated page after a click anywhere is dropped', () => {
  assert.strictEqual(decide({ url: 'https://win-prize.example/landing', from: 'https://film.site/', features: 'width=600,height=600', gesture: click(), now }), 'deny');
  assert.strictEqual(decide({ url: 'https://shop.example/checkout', from: 'https://film.site/', features: 'width=600,height=600', gesture: click(), now }), 'window');
});

test('in-page ad boxes: the networks behind them, their labels, and services that are left alone', () => {
  const P = require('../popup-policy.js');
  for (const h of ['cdn.kadam.net', 'ads.adnow.com', 'syndication.exdynsrv.com', 'a.magsrv.com', 'go.clickadilla.com', 'an.yandex.ru']) assert.ok(P.AD_HOSTS.test(h), h);
  for (const h of ['yandex.ru', 'mail.ru', 'example.com', 'netflix.com']) assert.ok(!P.AD_HOSTS.test(h), h);
  for (const l of ['Advertisement', 'ADVERTISEMENT', 'Реклама', 'إعلان', 'Sponsored', 'Ads by Kadam', 'Ad']) assert.ok(P.AD_LABEL.test(l), l);
  for (const l of ['Add to list', 'Admin', 'Read more about advertising rules here']) assert.ok(!P.AD_LABEL.test(l), l);
  for (const h of ['www.google.com', 'challenges.cloudflare.com', 'widget.jivosite.com', 'js.stripe.com']) assert.ok(P.KEEP_HOSTS.test(h), h);
  assert.ok(!P.KEEP_HOSTS.test('ads.kadam.net'));
});

test('the Android build can copy the in-page ad sweep (markers in webview-preload.js)', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'webview-preload.js'), 'utf8');
  const a = src.indexOf('// ---- ad sweep start'), b = src.indexOf('// ---- ad sweep end ----');
  assert.ok(a > 0 && b > a, 'markers present and in order');
  assert.ok(src.slice(a, b).includes("ipcRenderer.invoke('adblock:rules')"));
});

test('isCaptcha: robot-check frames and scripts are recognised, ordinary pages are not', () => {
  const { isCaptcha } = require('../popup-policy.js');
  for (const u of ['https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/g/turnstile/if/ov2/av0', 'https://www.google.com/recaptcha/api2/anchor?k=x',
    'https://www.gstatic.com/recaptcha/releases/abc/recaptcha__en.js', 'https://www.recaptcha.net/recaptcha/api.js', 'https://newassets.hcaptcha.com/captcha/v1/abc/static/hcaptcha.html',
    'https://somesite.tv/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1', 'https://client-api.arkoselabs.com/fc/gt2/'])
    assert.equal(isCaptcha(u), true, u);
  for (const u of ['https://www.google.com/search?q=sahra', 'https://www.youtube.com/', 'https://somesite.tv/movie/1', 'not a url'])
    assert.equal(isCaptcha(u), false, u);
});

test('webview-preload leaves robot-check frames and the browser\'s attachShadow alone', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'webview-preload.js'), 'utf8');
  assert.ok(!/attachShadow\s*=|'attachShadow'/.test(src), 'attachShadow must not be patched');
  assert.match(src, /if \(!SAHRA_CAPTCHA_FRAME\) \{/);
});

// ---------- Ready sites (Any link > Ready sites) ----------
const fs = require('node:fs');
const path = require('node:path');
const { readyNav, readyRedirect, READY_SITES } = require('../popup-policy.js');
const SD = 'https://www.stardima.com/play/6b20410a788bb';
const topClick = (href) => ({ at: now - 200, href, top: true });
const frameClick = (href) => ({ at: now - 200, href, top: false });

test('a ready site never opens ads, even when the ad is a link clicked inside its player', () => {
  for (const ad of ['https://win-a-prize.xyz/claim', 'https://verify-human.click/?id=1', 'https://bet365-scratch.top/']) {
    assert.strictEqual(decide({ url: ad, from: SD, disposition: 'foreground-tab', gesture: frameClick(ad), now }), 'deny');
    assert.strictEqual(decide({ url: ad, from: SD, disposition: 'foreground-tab', gesture: topClick(ad), now }), 'deny');
    assert.strictEqual(decide({ url: ad, from: SD, now }), 'deny');
  }
});

test('a ready site still opens its own pages, its player and its download page', () => {
  assert.strictEqual(decide({ url: 'https://www.stardima.com/tvshow/x', from: SD, disposition: 'foreground-tab', gesture: topClick('https://www.stardima.com/tvshow/x'), now }), 'tab');
  const dl = 'https://v2.hyperwatching.com/download/abc';
  assert.strictEqual(decide({ url: dl, from: SD, disposition: 'foreground-tab', gesture: frameClick(dl), now }), 'tab');
  assert.strictEqual(decide({ url: 'https://lulustream.com/d/abc', from: 'https://v2.hyperwatching.com/download/abc', disposition: 'foreground-tab', gesture: topClick('https://lulustream.com/d/abc'), now }), 'tab');
});

test('a file host page opens only the outside link clicked in the page itself', () => {
  const from = 'https://ddownload.com/abc';
  assert.strictEqual(decide({ url: 'https://cdn77.example.net/f.mp4', from, disposition: 'foreground-tab', gesture: topClick('https://cdn77.example.net/f.mp4'), now }), 'tab');
  assert.strictEqual(decide({ url: 'https://cdn77.example.net/f.mp4', from, disposition: 'foreground-tab', gesture: frameClick('https://cdn77.example.net/f.mp4'), now }), 'deny');
  assert.strictEqual(decide({ url: 'https://shady.net/', from, disposition: 'foreground-tab', gesture: topClick(), now }), 'deny');
});

test('a ready site page itself never moves to another site', () => {
  assert.strictEqual(readyNav({ from: SD, to: 'https://www.stardima.com/movies', now }), true);
  assert.strictEqual(readyNav({ from: SD, to: 'https://stardima.com/play/2', now }), true);
  assert.strictEqual(readyNav({ from: SD, to: 'https://v2.hyperwatching.com/download/abc', now }), true);
  assert.strictEqual(readyNav({ from: SD, to: 'https://antivirus-alert.com/scan', now }), false);
  assert.strictEqual(readyNav({ from: SD, to: 'https://antivirus-alert.com/scan', gesture: topClick('https://antivirus-alert.com/scan'), now }), false);
  assert.strictEqual(readyNav({ from: SD, to: 'intent://x#Intent;end', now }), false);
  assert.strictEqual(readyNav({ from: 'https://v2.hyperwatching.com/download/a', to: 'https://go.popads.net/x', gesture: topClick('https://go.popads.net/x'), now }), false);
  assert.strictEqual(readyNav({ from: 'https://ddownload.com/a', to: 'https://srv1.dd-cdn.net/f.mp4', gesture: topClick('https://srv1.dd-cdn.net/f.mp4'), now }), true);
  assert.strictEqual(readyNav({ from: 'https://ddownload.com/a', to: 'https://srv1.dd-cdn.net/f.mp4', now }), false);
  // Other sites are not affected.
  assert.strictEqual(readyNav({ from: 'https://www.youtube.com/', to: 'https://anything.com/', now }), true);
});

test('server redirects from a ready site page stay on the site; a file host may send to its storage server', () => {
  assert.strictEqual(readyRedirect({ from: SD, to: 'https://www.stardima.com/x' }), true);
  assert.strictEqual(readyRedirect({ from: SD, to: 'https://ad-redirect.top/' }), false);
  assert.strictEqual(readyRedirect({ from: 'https://ddownload.com/a', to: 'https://srv1.dd-cdn.net/f.mp4' }), true);
  assert.strictEqual(readyRedirect({ from: 'https://ddownload.com/a', to: 'https://go.popads.net/' }), false);
  assert.strictEqual(readyRedirect({ from: 'https://example.com/', to: 'https://other.com/' }), true);
});

test('every ready site is known to the app, the page script and the Android build', () => {
  const root = path.join(__dirname, '..');
  const util = fs.readFileSync(path.join(root, 'renderer/util.js'), 'utf8');
  const pre = fs.readFileSync(path.join(root, 'webview-preload.js'), 'utf8');
  const page = new RegExp(/const READY_SITE_PAGE = (\/.*\/i);/.exec(pre)[1].slice(1, -2), 'i');
  for (const r of READY_SITES) {
    assert.ok(util.includes(`id: '${r.id}'`), `renderer/util.js READY_SITES has ${r.id}`);
    const host = r.site.source.replace(/^\(\^\|\\\.\)/, '').replace(/\$$/, '').replace(/\\\./g, '.');
    assert.ok(page.test(host) && page.test('www.' + host), `webview-preload.js READY_SITE_PAGE covers ${host}`);
    assert.ok(r.site.test(host) && !r.extra.test(host));
  }
});
