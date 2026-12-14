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
