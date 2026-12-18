// TEMPORARY check (remove before merge): the music song screen on a phone, old layout vs new.
// Measures whether the song column is wider than the screen and where the cover sits.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const OLD = `@media (max-width:900px){.np-main{grid-template-columns:1fr !important;overflow:auto !important;touch-action:auto !important;overscroll-behavior-x:auto !important}.np-left,.np-right{min-width:auto !important;max-width:none !important}}`;
const LYR = ['قولي إزاي الدنيا بتلف بينا وإحنا واقفين مكاننا مستنيين النور', 'خلف جنوني في الليل الطويل وأنا ماشي لوحدي في شوارع مافيهاش حد غيري أنا والنور', 'https://music.youtube.com/watch?v=abcdefghijklmnopqrstuvwxyz0123456789abcdefghij', 'ElNoorElNoorElNoorElNoorElNoorElNoorElNoorElNoorElNoorElNoorElNoor'];

(async () => {
  const out = path.resolve('np-out');
  fs.mkdirSync(out, { recursive: true });
  // The phone app's own viewport line (mobile/build-web.js), so the page is a phone's width.
  const src = fs.readFileSync('preview/sahra-preview.html', 'utf8');
  fs.writeFileSync('preview/phone.html', '<!doctype html>\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' + src);
  const file = 'file://' + path.resolve('preview/phone.html');
  const css = fs.readFileSync('mobile/android.css', 'utf8');
  const browser = await chromium.launch();
  const results = [];
  for (const dir of ['ltr', 'rtl']) for (const mode of ['old', 'new']) for (const panel of [false, true]) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 160)));
    await page.addInitScript((lang) => { window.SAHRA_PREVIEW = true; try { localStorage.setItem('sahra.settings', JSON.stringify({ lang })); } catch {} }, dir === 'rtl' ? 'ar' : 'en');
    await page.goto(file);
    await page.waitForTimeout(1500);
    await page.addStyleTag({ content: css });
    if (mode === 'old') await page.addStyleTag({ content: OLD });
    await page.evaluate((dir) => {
      try { Object.assign(I18N.en, { 'ytw.comments': 'Comments' }); Object.assign(I18N.ar, { 'ytw.comments': 'التعليقات' }); } catch {} // the preview leaves out YouTube's words
      document.documentElement.classList.add('android', 'touch');
      document.documentElement.setAttribute('dir', dir);
      Music.play([{ videoId: 'aaaaaaaaaaa', title: 'El Noor', artist: 'Wegz', album: 'El Noor', art: '', duration: '3:20' }, { videoId: 'bbbbbbbbbbb', title: 'Next one', artist: 'Someone', art: '', duration: '3:00' }], 0, { keep: true });
    }, dir);
    await page.waitForTimeout(2500);
    const r = await page.evaluate(({ panel, LYR }) => {
      const a = Player.adapter;
      if (!a) return { error: 'no adapter', screen: document.querySelector('.app')?.dataset.screen };
      if (panel) a.setPanelOpen(true);
      a.panel.innerHTML = '';
      const box = document.createElement('div'); box.className = 'lyrics';
      for (const l of LYR) { const p = document.createElement('p'); p.className = 'lyric'; p.textContent = l; box.append(p); }
      a.panel.append(box);
      const main = document.querySelector('.np-main');
      if (!main) return { error: 'no np-main', screen: document.querySelector('.app')?.dataset.screen };
      const W = innerWidth;
      const cov = document.querySelector('.np-cover').getBoundingClientRect();
      const wide = [];
      for (const e of document.querySelectorAll('.np-music *')) {
        const b = e.getBoundingClientRect();
        if (b.width > 0 && !e.classList.contains('np-bg') && (b.right > W + 1 || b.left < -1)) wide.push({ cls: (e.className?.baseVal ?? e.className) + '', tag: e.tagName, left: Math.round(b.left), right: Math.round(b.right), w: Math.round(b.width) });
      }
      wide.sort((x, y) => y.w - x.w);
      // A sideways drag on the song screen: does it move?
      main.scrollLeft = 300;
      const slid = main.scrollLeft;
      main.scrollLeft = 0;
      const doc = document.scrollingElement || document.documentElement; const pl = document.querySelector('#s-player .player').getBoundingClientRect();
      const head = document.querySelector('.np-right-head').getBoundingClientRect();
      const tabs = [...document.querySelectorAll('.np-tabs .tab')].map((b) => { const r = b.getBoundingClientRect(); const l = b.querySelector('.np-tab-label'); return { t: l?.textContent, w: Math.round(r.width), h: Math.round(r.height), cut: l ? l.scrollWidth > l.clientWidth + 1 : null, lines: l ? Math.round(l.getBoundingClientRect().height / 14) : null, out: r.right > head.right + 1 || r.left < head.left - 1 }; });
      const fold = document.querySelector('.np-fold').getBoundingClientRect();
      return { tabs, headW: Math.round(head.width), fold: [Math.round(fold.left), Math.round(fold.right), Math.round(fold.height)], docScroll: doc.scrollWidth, plL: Math.round(pl.left), plW: Math.round(pl.width), W, mainScroll: main.scrollWidth, mainClient: main.clientWidth, slid, coverCenter: Math.round(cov.left + cov.width / 2), coverW: Math.round(cov.width), wide: wide.slice(0, 8) };
    }, { panel, LYR });
    await page.waitForTimeout(400);
    const name = `${dir}-${mode}-${panel ? 'open' : 'closed'}`;
    await page.screenshot({ path: path.join(out, name + '.png') });
    await page.evaluate(() => { const m = document.querySelector('.np-main'); if (m) m.scrollTop = m.scrollHeight; });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, name + '-bottom.png') });
    if (mode === 'new') {
      await page.addStyleTag({ content: '#intro{display:none!important}' });
      await page.evaluate(() => document.querySelector('.np-right')?.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(300);
      const headEl = await page.$('.np-right');
      if (headEl) { const buf = await headEl.screenshot({ type: 'jpeg', quality: 70 }); const full = await page.screenshot({ type: 'jpeg', quality: 55 }); console.log('NPIMG ' + name + '-page ' + full.toString('base64')); console.log('NPIMG ' + name + ' ' + buf.toString('base64')); }
    }
    results.push({ name, ...r, errs: errs.slice(0, 4) });
    await ctx.close();
  }
  await browser.close();
  console.log('NPRESULT ' + JSON.stringify(results, null, 1));
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
