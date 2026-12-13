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
