// Draws Sahra's Android launcher icons, the Android TV banner and the splash screens from the logo
// in renderer/index.html.  Run with:  npx electron mobile/make-icons.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const res = path.join(root, 'android/app/src/main/res');
const html = fs.readFileSync(path.join(root, 'renderer/index.html'), 'utf8');
const a = html.indexOf('<svg'), b = html.indexOf('</svg>', a) + 6;
const sprite = html.slice(a, b);
const defs = sprite.slice(sprite.indexOf('>') + 1, sprite.lastIndexOf('</svg>'));
const font = 'file:///' + path.join(root, 'node_modules/@fontsource/readex-pro').replace(/\\/g, '/');
const BG = '#121216';

const page = (w, h, body, bg = 'transparent') => `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${font}/latin-700.css"><link rel="stylesheet" href="${font}/arabic-700.css">
<style>html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:${bg}}body{display:grid;place-items:center;font-family:'Readex Pro',sans-serif}</style></head>
<body>${sprite}${body}</body></html>`;
const logo = (size) => `<svg width="${size}" height="${size}"><use href="#logo"/></svg>`;

const jobs = [];
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(dens)) {
  const fg = Math.round(108 * k), ic = Math.round(48 * k);
  // Adaptive icon foreground: the moon inside the 66dp safe circle of a 108dp square (transparent around it).
  const L = Math.round(fg * 0.5), o = (fg - L) / 2;
  jobs.push({ file: `mipmap-${d}/ic_launcher_foreground.png`, w: fg, h: fg, svg: `<use href="#logo" x="${o}" y="${o}" width="${L}" height="${L}"/>` });
  // Older Android: a rounded square and a circle.
  const s = ic * 0.92, m = (ic - s) / 2, l1 = ic * 0.62, l2 = ic * 0.58;
  jobs.push({ file: `mipmap-${d}/ic_launcher.png`, w: ic, h: ic, svg: `<rect x="${m}" y="${m}" width="${s}" height="${s}" rx="${ic * 0.2}" fill="${BG}"/><use href="#logo" x="${(ic - l1) / 2}" y="${(ic - l1) / 2}" width="${l1}" height="${l1}"/>` });
  jobs.push({ file: `mipmap-${d}/ic_launcher_round.png`, w: ic, h: ic, svg: `<circle cx="${ic / 2}" cy="${ic / 2}" r="${s / 2}" fill="${BG}"/><use href="#logo" x="${(ic - l2) / 2}" y="${(ic - l2) / 2}" width="${l2}" height="${l2}"/>` });
}
// Android TV home screen banner (320x180 dp, drawn at xhdpi).
const banner = (w, h) => `<div style="display:flex;align-items:center;gap:${w * 0.04}px;color:#f4ece4">${logo(Math.round(h * 0.5))}<div style="display:flex;flex-direction:column;line-height:1"><span style="font-size:${h * 0.27}px;font-weight:700;letter-spacing:-.02em">Sahra</span><span lang="ar" style="font-size:${h * 0.2}px;font-weight:700;color:#e8b931;margin-top:${h * 0.03}px">سهرة</span></div></div>`;
jobs.push({ file: 'drawable-xhdpi/banner.png', w: 640, h: 360, body: banner(640, 360), bg: `radial-gradient(120% 120% at 20% 0%, #3a1416, ${BG} 60%)` });
jobs.push({ file: 'drawable/banner.png', w: 320, h: 180, body: banner(320, 180), bg: `radial-gradient(120% 120% at 20% 0%, #3a1416, ${BG} 60%)` });
// Splash screens: the moon on Sahra's dark background, at the sizes the template uses.
for (const f of fs.readdirSync(res).filter((f) => /^drawable(-(land|port)-\w+)?$/.test(f))) {
  const p = path.join(res, f, 'splash.png');
  if (!fs.existsSync(p)) continue;
  const buf = fs.readFileSync(p);
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  jobs.push({ file: `${f}/splash.png`, w, h, body: logo(Math.round(Math.min(w, h) * 0.28)), bg: BG });
}


app.on('window-all-closed', () => {}); // keep going between images
app.whenReady().then(async () => {
  for (const j of jobs) {
    const win = new BrowserWindow({ width: Math.max(j.w, 200), height: Math.max(j.h, 200), show: false });
    const out = path.join(res, j.file);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    if (j.svg) {
      // Icons with see-through corners: drawn on a canvas, which keeps transparency.
      const svgText = `<svg xmlns="http://www.w3.org/2000/svg" width="${j.w}" height="${j.h}" viewBox="0 0 ${j.w} ${j.h}">${defs}${j.svg}</svg>`;
      await win.loadURL('data:text/html,<p>');
      const data = await win.webContents.executeJavaScript(`(async () => { const img = new Image(); img.src = ${JSON.stringify('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText))}; await img.decode();
        const c = document.createElement('canvas'); c.width = ${j.w}; c.height = ${j.h}; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0); return c.toDataURL('image/png'); })()`);
      fs.writeFileSync(out, Buffer.from(data.split(',')[1], 'base64'));
      win.destroy();
      continue;
    }
    const tmp = path.join(require('os').tmpdir(), 'sahra-icon.html');
    fs.writeFileSync(tmp, page(j.w, j.h, j.body, j.bg));
    await win.loadFile(tmp);
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise(r => setTimeout(r, 120)))');
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: j.w, height: j.h });
    fs.writeFileSync(out, img.resize({ width: j.w, height: j.h }).toPNG());
    win.destroy();
  }
  // The adaptive icon's background colour.
  fs.writeFileSync(path.join(res, 'values/ic_launcher_background.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BG}</color>\n</resources>\n`);
  console.log('drew', jobs.length, 'images');
  app.exit(0);
});
