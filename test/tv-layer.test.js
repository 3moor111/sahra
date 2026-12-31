// Sahra TV's remote layer (mobile/tv/tv.js): it must switch on only in the separate TV app, never in the phone
// app or the desktop app, and the phone app must never load it. Run: node --test test/tv-layer.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, ResourceLoader } = require('jsdom');

const TV_JS = fs.readFileSync(path.join(__dirname, '..', 'mobile', 'tv', 'tv.js'), 'utf8');
const ANDROID_JS = fs.readFileSync(path.join(__dirname, '..', 'mobile', 'android.js'), 'utf8');

function page(ua, before) {
  const dom = new JSDOM('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="app" data-screen="menu"><main id="screens"><section class="screen active" id="s-menu"><button class="card">IPTV</button></section></main></div></body></html>',
    { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true, resources: new ResourceLoader({ userAgent: ua }) });
  if (before) before(dom.window);
  dom.window.eval(TV_JS);
  return dom;
}

test('tv.js does nothing in the phone app', () => {
  const dom = page('Mozilla/5.0 (Linux; Android 14; wv) Chrome/140 Mobile SahraAndroid');
  assert.equal(dom.window.SahraTV, undefined);
  assert.equal(dom.window.document.documentElement.classList.contains('tvapp'), false);
  assert.match(dom.window.document.querySelector('meta[name=viewport]').content, /device-width/);
  dom.window.close();
});

test('tv.js does nothing in the phone app on a TV device (old TV mode)', () => {
  const dom = page('Mozilla/5.0 (Linux; Android 14; wv) Chrome/113 SahraAndroid SahraTV');
  assert.equal(dom.window.SahraTV, undefined);
  dom.window.close();
});

test('tv.js turns on in Sahra TV: 1280 wide canvas, the TV class, a test hook', () => {
  const dom = page('Mozilla/5.0 (Linux; Android 14; wv) Chrome/113 SahraAndroid SahraTV SahraTVApp');
  const w = dom.window;
  try {
  assert.ok(w.SahraTV && typeof w.SahraTV.back === 'function' && typeof w.SahraTV.state === 'function');
  assert.ok(w.document.documentElement.classList.contains('tvapp'));
  assert.equal(w.document.querySelector('meta[name=viewport]').content, 'width=1280, user-scalable=no');
  // The TV player always fills the screen.
  assert.equal(JSON.parse(w.localStorage.getItem('sahra.vp')).full, true);
  // Back with nothing open is left to the app (android.js goes on to the screen's own Back).
  assert.equal(w.SahraTV.back(), false);
  } finally { w.close(); }
});

test('only the TV app loads the TV layer, and its remote replaces the old TV mode only there', () => {
  assert.match(ANDROID_JS, /const TVAPP = \/SahraTVApp\/\.test\(navigator\.userAgent\)/);
  assert.match(ANDROID_JS, /if \(TVAPP && document\.readyState === 'loading'\) document\.write\('<link rel="stylesheet" href="tv\/tv\.css" \/><script src="tv\/tv\.js"><\/script>'\)/);
  assert.match(ANDROID_JS, /if \(TV && !TVAPP\) \{/);
  // Websites never see the TV app's mark in the user agent.
  assert.equal((ANDROID_JS.match(/ Sahra\(Android\|TVApp\|TV\)\\b\/g/g) || []).length, 4);
});

test('the phone app never takes a Sahra TV APK as its update, and Sahra TV never takes the phone APK', () => {
  const m = ANDROID_JS.match(/updAsset = \(rel\.assets \|\| \[\]\)\.find\(\(a\) => (.+)\);/);
  assert.ok(m, 'updater asset choice not found');
  const pick = (TVAPP, names) => names.find((name) => new Function('a', 'TVAPP', 'return ' + m[1])({ name }, TVAPP)) || null;
  const assets = ['Sahra-1.5.0-android.apk', 'Sahra-1.5.0-tv.apk', 'Sahra-Setup-1.5.0.exe'];
  assert.equal(pick(false, assets), 'Sahra-1.5.0-android.apk');
  assert.equal(pick(false, ['Sahra-1.5.0-tv.apk', 'Sahra-1.5.0-android.apk']), 'Sahra-1.5.0-android.apk');
  assert.equal(pick(true, assets), 'Sahra-1.5.0-tv.apk');
  assert.equal(pick(true, ['Sahra-1.5.0-android.apk']), null);
});

test('Sahra TV takes the app\'s calmer "less motion" path; the phone app does not', () => {
  // A stand-in for the browser's matchMedia that knows only two queries.
  const fake = (w) => { w.matchMedia = (q) => ({ media: q, matches: q === '(min-width: 0px)' }); };
  const tv = page('Mozilla/5.0 (Linux; Android 14; wv) Chrome/113 SahraAndroid SahraTV SahraTVApp', fake);
  const phone = page('Mozilla/5.0 (Linux; Android 14; wv) Chrome/140 Mobile SahraAndroid', fake);
  try {
    assert.equal(tv.window.matchMedia('(prefers-reduced-motion: reduce)').matches, true);
    assert.equal(tv.window.matchMedia('(max-width: 640px)').matches, false); // other questions are left alone
    assert.equal(phone.window.matchMedia('(prefers-reduced-motion: reduce)').matches, false);
  } finally { tv.window.close(); phone.window.close(); }
});

test('the Android code uses no Java call that older Android lacks (it closed the app at launch on Android 12 and older)', () => {
  const fs = require('node:fs'), path = require('node:path');
  const dir = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'java', 'app', 'sahra', 'watchtogether');
  // Not in Android 7 (the oldest Sahra installs on), and the build does not say so.
  const NEWER = /\.(readAllBytes|readNBytes|transferTo|isBlank|strip|repeat|lines)\(|\b(List|Map|Set)\.of\(|\bString\.join\(|\bjava\.(time|nio\.file)\.|\bjava\.util\.Base64\b/;
  const bad = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.java'))) {
    fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, '')).split('\n').forEach((l, i) => { if (NEWER.test(l.replace(/\/\/.*$/, ''))) bad.push(`${f}:${i + 1} ${l.trim()}`); });
  }
  assert.deepEqual(bad, []);
});

test('sizes old web views do not know are rewritten for them', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'mobile', 'tv', 'tv.js'), 'utf8');
  const line = src.match(/window\.SahraOldStyles = (.*);\n/)[1];
  const f = new Function(`return ${line}`)();
  assert.equal(f('a{height:calc(100dvh - 48px);width:75cqw;inset:-18cqw 2.5cqh}'), 'a{height:calc(100vh - 48px);width:calc(75 * var(--cqw, 1px));inset:calc(-18 * var(--cqw, 1px)) calc(2.5 * var(--cqh, 1px))}');
});
