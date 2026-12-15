// Temporary (removed before merge): the real Android test app in an emulator. Its page is reached over
// the WebView's debugging socket (plain DevTools protocol), so the home banner can be driven and measured.
import { execSync } from 'node:child_process';
const sh = (c) => execSync(c, { encoding: 'utf8' }).trim();
const note = (...a) => console.log(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (name) => {
  sh('adb shell screencap -p /sdcard/s.png'); sh('adb pull /sdcard/s.png /tmp/s.png');
  sh('python3 -c "from PIL import Image; im=Image.open(\'/tmp/s.png\').convert(\'RGB\'); im=im.resize((im.size[0]//3, im.size[1]//3)); im.save(\'/tmp/s.jpg\', quality=55)"');
  const b = execSync('base64 -w0 /tmp/s.jpg').toString();
  for (let i = 0; i < b.length; i += 2000) console.log(`IMG ${name} ${String(i / 2000).padStart(4, '0')} ${b.slice(i, i + 2000)}`);
};
const PKG = 'app.sahra.watchtogether.test';
sh(`adb shell monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
await wait(15000);
let sock = '';
for (let k = 0; k < 20 && !sock; k++) { const m = sh('adb shell cat /proc/net/unix').match(/@(webview_devtools_remote_\d+)/); if (m) sock = m[1]; else await wait(2000); }
sh(`adb forward tcp:9222 localabstract:${sock}`);
const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
const target = targets.find((t) => t.type === 'page' && /localhost/.test(t.url)) || targets[0];
note('target', target.url);
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pend = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') note('PAGEERROR', JSON.stringify(d.params.exceptionDetails).slice(0, 400)); else if (d.method === 'Runtime.consoleAPICalled' && /error|warn/.test(d.params.type)) note('CONSOLE', d.params.type, JSON.stringify(d.params.args.map((a) => a.value ?? a.description)).slice(0, 300)); });
const cmd = (method, params = {}) => new Promise((r) => { const id = ++seq; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
await cmd('Runtime.enable');
await cmd('Network.enable');
const reqs = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.method === 'Network.requestWillBeSent') reqs.set(d.params.requestId, d.params.request.url); if (d.method === 'Network.loadingFailed' && /googleusercontent|ggpht/.test(reqs.get(d.params.requestId) || '')) note('IMGFAIL', (reqs.get(d.params.requestId) || '').slice(0, 120), d.params.errorText, d.params.blockedReason || ''); if (d.method === 'Network.responseReceived' && /googleusercontent|ggpht/.test(d.params.response.url) && d.params.response.status >= 400) note('IMGSTATUS', d.params.response.status, d.params.response.url.slice(0, 120)); });
const ev = async (fn, arg) => { const d = await cmd('Runtime.evaluate', { expression: `(${fn})(${JSON.stringify(arg ?? null)})`, awaitPromise: true, returnByValue: true }); if (d.result?.exceptionDetails) return { EXC: JSON.stringify(d.result.exceptionDetails).slice(0, 400) }; return d.result?.result?.value; };
note('screen', await ev(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, cls: document.documentElement.className, theme: document.documentElement.dataset.theme, ua: navigator.userAgent })));
// Past What's new and the sign-in screen (no account).
await ev(() => { [...document.querySelectorAll('button')].filter((b) => /^(Skip|تخطي)$/.test(b.textContent.trim()) && b.offsetWidth).forEach((b) => b.click()); });
await wait(1500);
await ev(() => document.getElementById('authOffline')?.click());
await wait(4000);
shot('a-home');
for (let k = 0; k < 40; k++) { const ok = await ev(() => (window.App?.picks || []).some((p) => p.id === 'singer')); if (ok) break; await wait(3000); }
note('SINGER', await ev(async () => {
  const s = (App.picks || []).find((p) => p.id === 'singer');
  const out = { picks: (App.picks || []).map((p) => `${p.id}: ${p.title}`), slides: App.slideList().map((p) => p.id), screen: App.screen };
  if (!s) return out;
  out.turns = [];
  for (let k = 0; k < 6; k++) { let p; try { p = await s.pic(); } catch (e) { p = 'ERR ' + e; } out.turns.push({ title: s.title, size: p && p.url ? await Home.size(p.url) : null, pic: p && typeof p === 'object' ? { mode: p.mode, url: (p.url || '').slice(0, 90), tiles: p.tiles?.length } : p }); s.rotate?.(); }
  return out;
}));
for (const theme of ['light', 'dark']) {
  await ev((t) => window.SahraTheme?.set(t), theme);
  await ev(() => { App.go?.('menu'); scrollTo(0, 0); document.scrollingElement && (document.scrollingElement.scrollTop = 0); });
  for (let k = 0; k < 3; k++) {
    await ev(() => { const L = App.slideList(); const n = L.findIndex((p) => p.id === 'singer'); App.showSlide((n + L.length - 1) % L.length); });
    await wait(600);
    await ev(() => { const L = App.slideList(); App.showSlide(L.findIndex((p) => p.id === 'singer')); });
    await wait(5000);
    note('SLIDE', theme, k, await ev(() => {
      const r = (s) => { const n = document.querySelector(s); if (!n) return null; const b = n.getBoundingClientRect(); const c = getComputedStyle(n); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height), c.display, c.opacity]; };
      const art = document.getElementById('homeArt');
      return { title: document.querySelector('#homeFeature .home-title')?.textContent, feature: r('#homeFeature'), heroCls: document.getElementById('homeHero')?.className, startBg: r('#s-menu .start-bg'), art: r('#homeArt'), artCls: art?.className,
        artImg: art && art.style.getPropertyValue('--feat-img').slice(0, 100), wallOn: document.getElementById('homeWall')?.classList.contains('on'), cover: r('#homeCover'), coverOn: document.getElementById('homeCover')?.classList.contains('on') };
    }));
    shot(`a-singer-${theme}-${k}`);
  }
  for (let k = 0; k < 5; k++) {
    await ev((k) => App.showSlide(k), k);
    await wait(4000);
    note('OTHER', theme, k, await ev(() => ({ id: App.slideList()[App.slideAt]?.id, artCls: document.getElementById('homeArt')?.className, wallOn: document.getElementById('homeWall')?.classList.contains('on') })));
    shot(`a-slide-${theme}-${k}`);
  }
}
ws.close();
