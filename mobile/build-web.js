// Gathers Sahra's screens (renderer/) and the libraries they load into mobile/www for the Android app.
// The desktop page loads libraries from ../node_modules; here they sit next to the page.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = path.join(__dirname, 'www');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.cpSync(path.join(root, 'renderer'), out, { recursive: true });

const libs = [
  'hls.js/dist/hls.min.js',
  'mpegts.js/dist/mpegts.js',
  'qrcode-generator/dist/qrcode.js',
  'jsqr/dist/jsQR.js',
  '@supabase/supabase-js/dist/umd/supabase.js',
  'adhan/lib/bundles/adhan.umd.min.js',
];
for (const f of libs) {
  fs.mkdirSync(path.dirname(path.join(out, 'node_modules', f)), { recursive: true });
  fs.copyFileSync(path.join(root, 'node_modules', f), path.join(out, 'node_modules', f));
}
const fontDir = path.join(root, 'node_modules/@fontsource/readex-pro');
fs.mkdirSync(path.join(out, 'node_modules/@fontsource/readex-pro/files'), { recursive: true });
for (const f of fs.readdirSync(fontDir).filter((f) => f.endsWith('.css'))) fs.copyFileSync(path.join(fontDir, f), path.join(out, 'node_modules/@fontsource/readex-pro', f));
for (const f of fs.readdirSync(path.join(fontDir, 'files')).filter((f) => /-normal\.woff2$/.test(f))) fs.copyFileSync(path.join(fontDir, 'files', f), path.join(out, 'node_modules/@fontsource/readex-pro/files', f));

// Android-only pieces: the bridge (instead of Electron's preload), its styles, and the script that
// runs inside website views.
for (const f of ['android.js', 'android.css', 'webview-inject.js']) fs.copyFileSync(path.join(__dirname, f), path.join(out, f));
// The same ad rules and in-page ad sweep as the desktop app (popup-policy.js, webview-preload.js):
// the rules go to the native view as a file, and the sweep is added to the script that runs in every page.
const PopupPolicy = require(path.join(root, 'popup-policy.js'));
const rules = { ad: PopupPolicy.AD_HOSTS.source, adult: PopupPolicy.ADULT_WORDS, label: PopupPolicy.AD_LABEL.source, keep: PopupPolicy.KEEP_HOSTS.source,
  // Ready sites (SahraWeb.java readyMove): their views stay on the site, its players and file hosts.
  ready: PopupPolicy.READY_SITES.map((r) => ({ id: r.id, site: r.site.source, extra: r.extra.source })) };
fs.writeFileSync(path.join(out, 'sahra-adrules.json'), JSON.stringify(rules));
const pre = fs.readFileSync(path.join(root, 'webview-preload.js'), 'utf8');
const A = '// ---- ad sweep start', B = '// ---- ad sweep end ----';
if (!pre.includes(A) || !pre.includes(B)) throw new Error('webview-preload.js changed: cannot find the ad sweep');
const sweep = pre.slice(pre.indexOf('\n', pre.indexOf(A)) + 1, pre.indexOf(B));
fs.appendFileSync(path.join(out, 'webview-inject.js'), `
// In-page ad boxes (copied from webview-preload.js by mobile/build-web.js). Runs in every frame.
(() => {
  // Never inside an "I'm not a robot" check's own frame (same list as popup-policy.js isCaptcha).
  const CAPTCHA_HOSTS = ${PopupPolicy.CAPTCHA_HOSTS.toString()};
  if (window.__sahraSweep || (${PopupPolicy.isCaptcha.toString()})(location.href)) return;
  window.__sahraSweep = true;
  const ipcRenderer = { invoke: async () => (${JSON.stringify(rules)}) };
  const webFrame = { executeJavaScript: (code) => (0, eval)(code) };
${sweep}
})();
`);
// Arrows on rows that scroll sideways, on the ready sites' own pages (copied from webview-preload.js).
const RA = '// ---- row arrows start ----', RB = '// ---- row arrows end ----';
if (!pre.includes(RA) || !pre.includes(RB)) throw new Error('webview-preload.js changed: cannot find the row arrows');
const rowArrows = pre.slice(pre.indexOf('\n', pre.indexOf(RA)) + 1, pre.indexOf(RB));
fs.appendFileSync(path.join(out, 'webview-inject.js'), `
// Ready sites: arrows on rows that scroll sideways (copied from webview-preload.js by mobile/build-web.js).
(() => {
${rowArrows}
  const READY = ${JSON.stringify(PopupPolicy.READY_SITES.map((r) => r.site.source))};
  if (window.top === window && READY.some((s) => new RegExp(s, 'i').test(location.hostname))) sahraRowArrows();
})();
`);
// WATCH IT's Continue watching opens the show's page, as on the desktop (webview-preload.js).
const WA = '// ---- watchit details start ----', WB = '// ---- watchit details end ----';
if (!pre.includes(WA) || !pre.includes(WB)) throw new Error('webview-preload.js changed: cannot find the WATCH IT part');
const watchit = pre.slice(pre.indexOf('\n', pre.indexOf(WA)) + 1, pre.indexOf(WB));
fs.appendFileSync(path.join(out, 'webview-inject.js'), `
// WATCH IT: Continue watching opens the show's page (copied from webview-preload.js by mobile/build-web.js).
(() => {
${watchit}
  sahraWatchitDetails();
})();
`);
fs.writeFileSync(path.join(out, 'version.js'), `window.SAHRA_VERSION = ${JSON.stringify(process.env.SAHRA_VERSION || require(path.join(root, 'package.json')).version)};\n`);

// The page: libraries from ./node_modules, and the Android pieces load before the app's own scripts.
let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8').replace(/\.\.\/node_modules\//g, 'node_modules/');
const first = '<script src="theme.js"></script>';
if (!html.includes(first)) throw new Error('index.html changed: cannot find theme.js');
html = html.replace(first, '<script src="version.js"></script>\n  <script src="media-core.js"></script>\n  <script src="android.js"></script>\n  ' + first)
  .replace('<link rel="stylesheet" href="styles.css" />', '<link rel="stylesheet" href="styles.css" />\n  <link rel="stylesheet" href="android.css" />')
  .replace(/<meta name="viewport"[^>]*>/, '')
  .replace('<meta charset="utf-8" />', '<meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />');
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('mobile/www ready');
