// Temporary (removed before merge): runs the real Sahra (main.js), opens a link with App.openLink and
// watches the website view. Run: xvfb-run electron .github/ui-check/real-app.js  (env V=variant, URL, SECS)
const path = require('path');
const V = process.env.V || 'app', URL_ = process.env.URL, SECS = +(process.env.SECS || 30);
const { app, session, BrowserWindow, webContents } = require('electron');
const within = (p, ms, d) => Promise.race([p, new Promise((r) => setTimeout(() => r(d), ms))]);
const fs = require('fs');
const out = (line) => { try { fs.appendFileSync('ra-out.txt', line + '\n'); } catch {} };
const log = (...a) => out([`RA ${V}`, ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))].join(' '));
app.on('will-quit', () => log('will-quit'));
app.on('before-quit', () => log('before-quit'));
process.on('uncaughtException', (e) => log('crash', String(e.stack || e)));
const major = process.versions.chrome.split('.')[0];
const LINUX_UA = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
app.on('browser-window-created', (_e, w) => {
  w.webContents.on('will-attach-webview', (_e2, prefs) => {
    if (/nopreload/.test(V)) delete prefs.preload;
    if (/nosub/.test(V)) prefs.nodeIntegrationInSubFrames = false;
    if (/nosandbox/.test(V)) prefs.sandbox = false;
  });
});
app.on('web-contents-created', (_e, wc) => {
  wc.on('console-message', (...args) => {
    const d = args[0] && args[0].message !== undefined ? args[0] : { message: args[2], level: args[1] };
    const m = String(d.message || '');
    if (wc.getType() !== 'window' || /error|turnstile|cloudflare/i.test(m)) log('console', wc.getType(), String(d.level), m.slice(0, 300));
  });
  wc.on('did-frame-navigate', (_e, url, code, _s, isMain) => log('nav', wc.getType(), isMain ? 'main' : 'sub', code, url.slice(0, 140)));
  wc.on('render-process-gone', (_e, d) => log('gone', d.reason));
});
require('../../main.js');
app.whenReady().then(async () => {
  const ses = session.fromPartition('persist:web');
  ses.webRequest.onCompleted((d) => { if (/cloudflare|challenge|turnstile|moshahda/.test(d.url) || d.statusCode >= 400) log('req', d.statusCode, d.resourceType, d.url.slice(0, 140)); });
  ses.webRequest.onErrorOccurred((d) => { if (!/ERR_ABORTED/.test(d.error) || /cloudflare|challenge/.test(d.url)) log('reqerr', d.error, d.url.slice(0, 140)); });
  if (/noadblock/.test(V)) setTimeout(() => { ses.webRequest.onBeforeRequest(null); ses.webRequest.onHeadersReceived(null); log('adblock off'); }, 8000);
  let w; for (let i = 0; i < 60 && !(w = BrowserWindow.getAllWindows()[0]); i++) await new Promise((r) => setTimeout(r, 500));
  if (!w) { log('no window'); return app.exit(1); }
  if (w.webContents.isLoading()) await new Promise((r) => w.webContents.once('did-finish-load', r));
  await new Promise((r) => setTimeout(r, 12000));
  if (/linuxua/.test(V)) ses.setUserAgent(LINUX_UA);
  if (/electronua/.test(V)) ses.setUserAgent(app.userAgentFallback);
  log('ua', ses.getUserAgent());
  if (/plainwin/.test(V)) {
    const pw = new BrowserWindow({ width: 1200, height: 800, show: true, webPreferences: { partition: 'persist:web', sandbox: true, contextIsolation: true } });
    pw.loadURL(URL_);
  }
  if (!/plainwin/.test(V)) await w.webContents.executeJavaScript(`App.openLink(${JSON.stringify(URL_)}); 'ok'`).then((r) => log('opened', r)).catch((e) => log('open failed', String(e)));
  const t0 = Date.now(); let shot = 0; let fpDone = false;
  while (Date.now() - t0 < SECS * 1000) {
    await new Promise((r) => setTimeout(r, 5000));
    log('tick', Math.round((Date.now() - t0) / 1000), webContents.getAllWebContents().map((x) => x.getType() + ':' + x.getURL().slice(0, 60)));
    const wv = webContents.getAllWebContents().filter((x) => (x.getType() === 'webview' || (/plainwin/.test(V) && x.getType() === 'window' && !/^file:/.test(x.getURL()))) && !x.isDestroyed());
    for (const wc of wv) {
      const info = await within(wc.executeJavaScript(`({ url: location.href, title: document.title, text: (document.body ? document.body.innerText : '').replace(/\\s+/g, ' ').slice(0, 220),
        token: ((document.querySelector('[name="cf-turnstile-response"]') || {}).value || '').length,
        chrome: typeof window.chrome, navUA: navigator.userAgent.slice(-60), frames: [...document.querySelectorAll('iframe')].map((f) => f.src.slice(0, 70) + ' ' + f.offsetWidth + 'x' + f.offsetHeight) })`).catch((e) => ({ err: String(e) })), 4000, { err: 'timeout' });
      const cf = [];
      for (const f of wc.mainFrame.framesInSubtree) {
        if (!/challenges\.cloudflare\.com/.test(f.url)) continue;
        cf.push(await within(f.executeJavaScript('(document.body ? document.body.innerText : "").replace(/\\s+/g," ").slice(0,120)').catch((e) => 'x ' + String(e).slice(0, 60)), 3000, 'timeout'));
      }
      info.wcUA = wc.getUserAgent().slice(-60);
      log('t' + Math.round((Date.now() - t0) / 1000), info, cf.length ? { cf } : '');
      if (!fpDone && Date.now() - t0 > 25000) { fpDone = true; const fp = await within(wc.executeJavaScript(require('./fp.js')), 15000, { err: 'timeout' }).catch((e) => ({ err: String(e) })); for (const [k, v] of Object.entries(fp)) log('FP', k, String(v)); }
      if (shot++ % 3 === 2 || Date.now() - t0 >= SECS * 1000 - 5000) {
        const cap = await within(wc.capturePage(), 5000, null);
        if (!cap) { log('no capture'); continue; }
        const img = cap.resize({ width: 640 }).toJPEG(50).toString('base64');
        const name = `ra-${V}-${String(shot).padStart(2, '0')}`;
        for (let i = 0; i < img.length; i += 3000) out(`IMG ${name} ${String(i / 3000).padStart(4, '0')} ${img.slice(i, i + 3000)}`);
      }
    }
    if (!wv.length) log('no webview yet');
  }
  app.exit(0);
});
