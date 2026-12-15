// Temporary: the same link in real Google Chrome (headful under xvfb), as the baseline.
import { chromium } from 'playwright-core';
const url = process.env.URL, secs = +(process.env.SECS || 60);
const log = (...a) => console.log('CH', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: false, args: ['--no-first-run'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
const p = await ctx.newPage();
p.on('console', (m) => { if (/turnstile|cloudflare|error/i.test(m.text())) log('console', m.text().slice(0, 300)); });
p.on('requestfailed', (r) => log('reqerr', r.failure()?.errorText, r.url().slice(0, 140)));
p.on('response', (r) => { if (/challenges\.cloudflare/.test(r.url()) && !/\.(js|css|png|svg)/.test(r.url())) log('req', r.status(), r.url().slice(0, 140)); });
ctx.on('page', (np) => log('popup', np.url()));
p.on('framenavigated', (f) => log('nav', f === p.mainFrame() ? 'main' : 'sub', f.url().slice(0, 140)));
await p.goto(url, { waitUntil: 'domcontentloaded' }).catch((e) => log('goto', String(e)));
await p.waitForTimeout(6000);
{ const { createRequire } = await import('module'); const fp = createRequire(import.meta.url)('./fp.js'); const r = await p.evaluate(fp).catch((e) => ({ err: String(e) })); for (const [k, v] of Object.entries(r)) log('FP', k, String(v)); }
const t0 = Date.now(); let shot = 0;
while (Date.now() - t0 < secs * 1000) {
  await p.waitForTimeout(5000);
  const info = await p.evaluate(() => ({ url: location.href, text: (document.body ? document.body.innerText : '').replace(/\s+/g, ' ').slice(0, 220), token: ((document.querySelector('[name="cf-turnstile-response"]') || {}).value || '').length, chrome: typeof window.chrome })).catch((e) => ({ err: String(e) }));
  const cf = []; for (const f of p.frames()) if (/challenges\.cloudflare\.com/.test(f.url())) cf.push(await f.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 120)).catch((e) => 'x'));
  log('t' + Math.round((Date.now() - t0) / 1000), info, cf.length ? { cf } : '');
  if (shot++ % 3 === 2) { const img = (await p.screenshot({ type: 'jpeg', quality: 50, scale: 'css' })).toString('base64'); for (let i = 0; i < img.length; i += 3000) console.log(`IMG ch-${String(shot).padStart(2, '0')} ${String(i / 3000).padStart(4, '0')} ${img.slice(i, i + 3000)}`); }
}
await b.close();
