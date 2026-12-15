// Temporary (removed before merge): does Cloudflare's "I'm not a robot" check pass in a Sahra-like <webview>?
// Run: npx electron .github/ui-check/cf-probe.js <variant> <url> <seconds>
const fs = require('fs'), os = require('os'), path = require('path');
const OUT = path.resolve('cf-out.txt');
const _log = console.log; console.log = (...a) => { try { fs.appendFileSync(OUT, a.join(' ') + '\n'); } catch {} _log(...a); };
console.log('CF start', process.argv.join(' '));
process.on('uncaughtException', (e) => { console.log('CF crash', String(e.stack || e)); process.exit(3); });
const { app, BrowserWindow, session } = require('electron');
const [variant = 'session', url = 'https://demo.turnstile.workers.dev/', secs = '25'] = process.argv.slice(1).filter((a) => !/cf-probe\.js$/.test(a) && !/electron(\.exe)?$/i.test(a)).filter((a) => !a.startsWith('--'));
const major = process.versions.chrome.split('.')[0];
const UA = `Mozilla/5.0 (${process.platform === 'linux' ? 'X11; Linux x86_64' : 'Windows NT 10.0; Win64; x64'}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
const log = (...a) => console.log(`CF ${variant} ${new URL(url).hostname}`, ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
if (/fallback/.test(variant)) app.userAgentFallback = UA;
if (/noch/.test(variant)) app.commandLine.appendSwitch('disable-features', 'UserAgentClientHint');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const fail = setTimeout(() => { log('GAVE UP'); app.exit(0); }, (+secs + 60) * 1000);
app.whenReady().then(async () => {
  const part = 'persist:probe-' + variant;
  if (/session/.test(variant)) session.fromPartition(part).setUserAgent(UA);
  let heads = 0;
  session.fromPartition(part).webRequest.onBeforeSendHeaders((d, cb) => {
    if (heads < 3 && /challenges\.cloudflare\.com|cdn-cgi\/challenge-platform/.test(d.url)) { heads++; const h = d.requestHeaders; log('headers', { ua: h['User-Agent'], ch: h['sec-ch-ua'], chp: h['sec-ch-ua-platform'], xrw: h['X-Requested-With'] }); }
    cb({});
  });
  const win = new BrowserWindow({ width: 1280, height: 860, show: true, webPreferences: { webviewTag: true, contextIsolation: true, nodeIntegration: false } });
  win.webContents.on('will-attach-webview', (_e, prefs, params) => {
    prefs.preload = path.resolve('webview-preload.js'); prefs.nodeIntegration = false; prefs.contextIsolation = true;
    prefs.nodeIntegrationInSubFrames = true; prefs.sandbox = true; params.partition = part;
  });
  const host = path.join(os.tmpdir(), `probe-${variant}.html`);
  fs.writeFileSync(host, `<!doctype html><style>html,body{margin:0;height:100%;background:#000}webview{width:100%;height:100%}</style><webview src="${url}" partition="${part}" allowpopups></webview>`);
  const wcP = new Promise((r) => win.webContents.once('did-attach-webview', (_e, wc) => r(wc)));
  await win.loadFile(host);
  const wc = await wcP;
  wc.on('console-message', (_e, _l, m) => { if (/turnstile|challenge|cloudflare/i.test(m)) log('console', String(m).slice(0, 200)); });
  await new Promise((r) => setTimeout(r, +secs * 1000));
  const info = await wc.executeJavaScript(`(async () => {
    const o = { ua: navigator.userAgent, brands: navigator.userAgentData && navigator.userAgentData.brands, platform: navigator.userAgentData && navigator.userAgentData.platform, webdriver: navigator.webdriver,
      token: (document.querySelector('[name="cf-turnstile-response"]') || {}).value ? 'YES ' + document.querySelector('[name="cf-turnstile-response"]').value.length : 'no',
      title: document.title, text: (document.body ? document.body.innerText : '').replace(/\\s+/g, ' ').slice(0, 300) };
    try { o.high = await navigator.userAgentData.getHighEntropyValues(['fullVersionList', 'platformVersion', 'uaFullVersion']); } catch (e) { o.high = String(e); }
    try { o.worker = await new Promise((res) => { const w = new Worker(URL.createObjectURL(new Blob(['postMessage({ua:navigator.userAgent,brands:navigator.userAgentData&&navigator.userAgentData.brands})'], { type: 'text/javascript' }))); w.onmessage = (e) => res(e.data); w.onerror = (e) => res('err ' + e.message); setTimeout(() => res('timeout'), 3000); }); } catch (e) { o.worker = String(e); }
    o.url = location.href; o.frames = [...document.querySelectorAll('iframe')].map((f) => f.src.slice(0, 80));
    return o; })()`).catch((e) => ({ err: String(e) }));
  log('page', info);
  for (const f of wc.mainFrame.framesInSubtree) {
    if (!/challenges\.cloudflare\.com/.test(f.url)) continue;
    const r = await f.executeJavaScript('({ua:navigator.userAgent,brands:navigator.userAgentData&&navigator.userAgentData.brands,text:(document.body?document.body.innerText:"").replace(/\\s+/g," ").slice(0,160)})').catch((e) => String(e));
    log('cf frame', f.url.slice(0, 90), r);
  }
  const img = (await wc.capturePage()).resize({ width: 800 }).toJPEG(55).toString('base64');
  const name = `cf-${variant}-${new URL(url).hostname}`;
  if (process.platform !== 'linux') for (let i = 0; i < img.length; i += 2000) console.log(`IMG ${name} ${String(i / 2000).padStart(4, '0')} ${img.slice(i, i + 2000)}`);
  clearTimeout(fail);
  app.exit(0);
});
