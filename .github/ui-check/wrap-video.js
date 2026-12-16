// Temporary (removed before merge): records a video of the yearly recap, as someone would see it.
// MODE=desktop or phone. Run under Xvfb with ffmpeg recording the screen.
const fs = require('fs');
const { app, BrowserWindow } = require('electron');
const MODE = process.env.MODE || 'desktop';
const log = (...a) => { try { fs.appendFileSync('video-out.txt', ['VID', MODE, ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))].join(' ') + '\n'); } catch {} };
process.on('uncaughtException', (e) => log('crash', String(e.stack || e)));
require('../../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let W;
const js = (code) => W.webContents.executeJavaScript(code).catch((e) => 'ERR ' + String(e && e.message || e));
// A made-up year: series, films, live channels, a platform, YouTube, songs, rooms with friends, late nights.
const SEED = `(() => {
  const y = new Date().getFullYear(); const rows = [];
  const day = (m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  const add = (d, c, i, t, m, s, p) => rows.push({ d, c, i, t, m: m || {}, s, p });
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= (m === 12 ? 15 : 26); d += (m % 3) + 1) {
    const dd = day(m, d);
    add(dd, 'series', 'breaking bad', 'Breaking Bad', {}, 2400 + m * 60, 1);
    if (d % 2) add(dd, 'series', 'the office', 'The Office', {}, 1300, 1);
    if (d % 5 === 0) add(dd, 'movie', 'inception', 'Inception', {}, 5400, 1);
    if (d % 7 === 0) add(dd, 'movie', 'el feel el azraq', 'الفيل الأزرق', {}, 6000, 1);
    if (d % 4 === 0) add(dd, 'live', 'bein sports 1', 'beIN Sports 1', {}, 3600, 1);
    if (d % 6 === 0) add(dd, 'platform', 'shahid|el hashashin', 'الحشاشين', { pf: 'Shahid' }, 2700, 1);
    add(dd, 'youtube', 'dQw4w9WgXcQ', 'Never Gonna Give You Up', { ch: 'Rick Astley' }, 400, 1);
    if (d % 3 === 0) add(dd, 'youtube', 'abc123def45', 'الدحيح | الذكاء الاصطناعي', { ch: 'الدحيح' }, 900, 1);
    add(dd, 'music', 'song1aaaaaa', 'ظلمنا الحب', { a: 'أم كلثوم', art: '' }, 700, 3);
    add(dd, 'music', 'song2bbbbbb', 'Blinding Lights', { a: 'The Weeknd', art: '' }, 500, 2);
    if (d % 2) add(dd, 'music', 'song3cccccc', 'تملي معاك', { a: 'عمرو دياب', art: '' }, 400, 2);
    add(dd, 'hour', '23', '', {}, 3000, 0); add(dd, 'hour', '1', '', {}, 2600, 0); add(dd, 'hour', '20', '', {}, 2200, 0);
    if (d % 4 === 1) { add(dd, 'room', 'AB12CD', '', {}, 3200, 1); add(dd, 'people', 'mona', 'Mona', {}, 3200, 0); if (m > 6) add(dd, 'people', 'karim', 'Karim', {}, 1800, 0); }
  }
  Activity.ledger.clear();
  Activity.ledger.add(rows, false);
  return rows.length;
})()`;




// Real YouTube ids for the made-up songs and videos, so covers and thumbnails show (YouTube is reachable on GitHub's machines).
async function ytId(q, fallback) {
  try {
    const r = await fetch('https://www.youtube.com/results?search_query=' + encodeURIComponent(q), { headers: { 'accept-language': 'en' } });
    const m = /"videoId":"([\w-]{11})"/.exec(await r.text());
    return m ? m[1] : fallback;
  } catch { return fallback; }
}
async function realSeed(seed) {
  const ids = {
    song1aaaaaa: await ytId('عمرو دياب ظلمنا الحب', 'song1aaaaaa'),
    song2bbbbbb: await ytId('The Weeknd Blinding Lights official video', 'song2bbbbbb'),
    song3cccccc: await ytId('عمرو دياب تملي معاك', 'song3cccccc'),
    abc123def45: await ytId('الدحيح الذكاء الاصطناعي', 'abc123def45'),
  };
  let s = seed;
  for (const [k, v] of Object.entries(ids)) s = s.split(k).join(v);
  return s.replace("'beIN Sports 1', {}", "'beIN Sports 1', { img: 'https://www.google.com/s2/favicons?domain=beinsports.com&sz=256' }");
}

// Captions (desktop only) and a dot where a finger would tap.
const HELP = `(() => {
  if (window.__demo) return 1;
  const phone = innerWidth < 600;
  const css = document.createElement('style');
  css.textContent = '#demoCap{position:fixed;z-index:100000;right:26px;top:50%;transform:translateY(-50%);width:360px;direction:rtl;font-family:"Readex Pro",sans-serif;color:#fff;background:rgba(20,10,40,.78);border:1px solid rgba(255,255,255,.18);border-radius:18px;padding:18px 20px;box-shadow:0 10px 40px rgba(0,0,0,.5)}#demoCap small{display:block;opacity:.65;font-size:14px;margin-bottom:6px}#demoCap b{display:block;font-size:22px;line-height:1.4}#demoCap p{margin:12px 0 0;font-size:17px;line-height:1.5;color:#ffd166;min-height:1em}#demoCap.off{display:none}.demoTap{position:fixed;z-index:100001;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(255,255,255,.55);border:3px solid #fff;pointer-events:none;animation:demoTap 1s ease-out forwards}.demoTap.hold{animation:demoHold 3s ease-out forwards}@keyframes demoTap{0%{transform:scale(.4);opacity:1}100%{transform:scale(1.6);opacity:0}}@keyframes demoHold{0%{transform:scale(.5);opacity:1}85%{transform:scale(1.1);opacity:.9}100%{transform:scale(1.4);opacity:0}}';
  document.head.append(css);
  const cap = document.createElement('div'); cap.id = 'demoCap'; cap.innerHTML = '<small></small><b></b><p></p>';
  if (phone) cap.classList.add('off');
  document.body.append(cap);
  const NAMES = { intro: 'البداية: سنتك في سهرة', total: 'وقتك كله، والأرقام بتعد قدامك', mix: 'وقتك راح فين: نصيب كل نوع', series: 'أكتر مسلسلات، بالبوسترات', movies: 'أكتر أفلام', live: 'أكتر قنوات مباشرة', platform: 'منصتك الأولى وأكتر حاجة اتفرجت عليها فيها', youtube: 'يوتيوب: أكتر قناة وأكتر فيديوهات', music: 'دقايق الأغاني، أغنيتك رقم 1، وفنانينك', genres: 'الأنواع اللي بتحبها (من TMDB)', together: 'سهراتك مع صحابك في الغرف', rhythm: 'إيقاع سنتك: الشهور، أطول سلسلة، ساعتك، أكبر يوم', persona: 'شخصيتك في سهرة', summary: 'الملخص في صفحة واحدة' };
  window.__demo = {
    title(small, big) { cap.querySelector('small').textContent = small; cap.querySelector('b').textContent = big; },
    hint(t) { cap.querySelector('p').textContent = t || ''; },
    dot(el, hold) { const r = el.getBoundingClientRect(); const d = document.createElement('i'); d.className = 'demoTap' + (hold ? ' hold' : ''); d.style.left = (r.left + r.width / 2) + 'px'; d.style.top = (r.top + r.height / 2) + 'px'; document.body.append(d); setTimeout(() => d.remove(), hold ? 3100 : 1100); },
    tap(sel) { const el = document.querySelector(sel); if (!el) return 0; this.dot(el); setTimeout(() => el.click(), 250); return 1; },
    async hold(ms) { const st = document.querySelector('.wrap-stage .wrap-body'); this.dot(st, true); const o = { bubbles: true, pointerId: 1, isPrimary: true }; st.dispatchEvent(new PointerEvent('pointerdown', o)); await new Promise((r) => setTimeout(r, ms)); st.dispatchEvent(new PointerEvent('pointerup', o)); return Wrapped.paused; },
  };
  const go = Wrapped.go.bind(Wrapped);
  Wrapped.go = (n) => { go(n); const sl = Wrapped.slides[Wrapped.i]; if (sl) __demo.title('صفحة ' + (Wrapped.i + 1) + ' من ' + Wrapped.slides.length, NAMES[sl.theme] || sl.theme); };
  return 1;
})()`;

const until = async (code, ms = 30000) => { for (let k = 0; k < ms / 250; k++) { if (await js(code) === true) return true; await sleep(250); } return false; };
const hint = (t) => js(`__demo.hint(${JSON.stringify(t)})`);

app.whenReady().then(async () => {
  for (let i = 0; i < 60 && !(W = BrowserWindow.getAllWindows()[0]); i++) await sleep(500);
  if (!W) { log('no window'); return app.exit(1); }
  const b = MODE === 'phone' ? { x: 0, y: 0, width: 430, height: 860 } : { x: 0, y: 0, width: 1280, height: 800 };
  W.setMinimumSize(320, 480); W.setBounds(b); await sleep(300); log('bounds', W.getBounds(), await js('innerWidth + "x" + innerHeight'));
  if (W.webContents.isLoading()) await new Promise((r) => W.webContents.once('did-finish-load', r));
  await sleep(5000);
  log('setup', await js(`(() => { settings.set({ lang: 'ar', name: 'Omar' }); applyI18n(); App.go('menu', { instant: true }); return 1; })()`));
  log('seed', await js(await realSeed(SEED)));
  await js(`Wrapped.homeBanner()`);
  log('help', await js(HELP));
  await js(`(() => { const b = document.querySelector('#wrapBanner'); b.scrollIntoView({ block: 'center' }); __demo.title('الدخول', 'بانر في الرئيسية'); __demo.hint('بيظهر من 1 ديسمبر لآخر يناير، لو عندك ساعة فرجة أو أكتر. ومن الإعدادات في أي وقت.'); return 1; })()`);
  await sleep(1500);
  fs.writeFileSync('rec-start', '1'); // ffmpeg starts now
  await sleep(4500);
  await js(`__demo.tap('#wrapBanner')`);
  await until('!!(Wrapped.ov && Wrapped.i === 0)');
  // 1-2: pages turn by themselves
  await hint('الصفحات بتقلب لوحدها كل 7 ثواني، والشريط فوق بيوريك فاضل قد إيه');
  await until('Wrapped.i === 2', 20000);
  await hint('');
  await sleep(2500);
  // 3: taps
  await hint('دوسة على الجنب الشمال: الصفحة اللي بعدها');
  await sleep(1500); await js(`__demo.tap('.wrap-tap.far')`); await sleep(2500);
  await hint('دوسة على الجنب اليمين: ترجع للي قبلها');
  await sleep(1200); await js(`__demo.tap('.wrap-tap.near')`); await sleep(2500);
  await js(`__demo.tap('.wrap-tap.far')`); await sleep(1500);
  // 4: hold and the pause button
  await hint('اضغط مطوّل على الصفحة: تقف لحد ما تشيل صباعك');
  await sleep(800); log('held paused', await js(`__demo.hold(3200)`)); await sleep(800);
  await hint('أو زرار الإيقاف فوق، ودوسة تانية تكمّل');
  await sleep(1000); await js(`__demo.tap('.wrap-top .wrap-ic')`); await sleep(3000);
  await js(`__demo.tap('.wrap-top .wrap-ic')`); await sleep(1500);
  await hint('أسهم الكيبورد وريموت التلفزيون شغالين كمان');
  await sleep(1500); await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))`);
  await sleep(3000); await hint('');
  // 5-13 play by themselves
  await until('!!Wrapped.last', 120000);
  await sleep(3500);
  // 14: summary actions
  await hint('احفظ الصورة: صورة طويلة جاهزة للستوري والواتساب');
  await sleep(1200);
  await js(`(async () => { __demo.dot(document.querySelector('.wrap-actions button')); const d = await Wrapped.picture(Wrapped.stats); const im = document.createElement('img'); im.src = d; im.id = 'pic'; im.style = 'position:fixed;inset:0;margin:auto;height:94vh;max-width:96vw;object-fit:contain;z-index:99999;border-radius:18px;box-shadow:0 0 0 9999px rgba(0,0,0,.85)'; document.body.append(im); return 1; })()`);
  await sleep(5500);
  await js(`document.querySelector('#pic').remove()`);
  await hint('من الأول: تتفرج عليه تاني');
  await sleep(1200); await js(`__demo.tap('.wrap-actions button:nth-child(2)')`); await sleep(3000);
  await hint('علامة X فوق (أو Esc، أو زرار الرجوع في الموبايل) بتقفله');
  await sleep(1500); await js(`__demo.tap('.wrap-top .wrap-ic:last-of-type')`); await sleep(1500);
  // settings
  await js(`(() => { App.go('settings'); return 1; })()`); await sleep(1200);
  await js(`(() => { document.querySelector('#wrapPanel').scrollIntoView({ block: 'center' }); __demo.title('الإعدادات', 'ملخص السنة'); __demo.hint('تفتحه في أي وقت، توقف التسجيل بالمفتاح، أو تمسح سجلك كله'); return 1; })()`);
  await sleep(2500);
  await js(`__demo.tap('#setWrapRecord')`); await sleep(2000);
  log('record after tap', await js('Activity.on'));
  await js(`__demo.tap('#setWrapRecord')`); await sleep(2500);
  log('record after 2nd tap', await js('Activity.on'));
  fs.writeFileSync('rec-stop', '1');
  await sleep(1500);
  log('done');
  app.exit(0);
});
