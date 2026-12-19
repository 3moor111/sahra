// TEMPORARY (remove before merge): playlist import in the real Android test app, in an emulator. Its page is
// reached over the WebView's debugging socket (plain DevTools protocol) and driven with taps: Music > Library >
// Import playlist > Paste (a link copied first) > Continue in the background > Home button > notification shade >
// back to Sahra > the result. Results are printed into the log (gzip + base64), screens too.
import { execSync } from 'node:child_process';
import zlib from 'node:zlib';
import fs from 'node:fs';
const sh = (c) => execSync(c, { encoding: 'utf8' }).trim();
const t0 = Date.now();
const note = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s]`, a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const dump = (name, buf) => { const b = zlib.gzipSync(buf).toString('base64'); console.log(`==FILE ${name}==`); for (let i = 0; i < b.length; i += 3000) console.log('~' + b.slice(i, i + 3000)); console.log('==END=='); };
let shots = 0;
const shot = (name) => {
  try {
    sh('adb shell screencap -p /sdcard/s.png'); sh('adb pull /sdcard/s.png /tmp/s.png');
    sh('python3 -c "from PIL import Image; im=Image.open(\'/tmp/s.png\').convert(\'RGB\'); im=im.resize((im.size[0]*2//5, im.size[1]*2//5)); im.save(\'/tmp/s.jpg\', quality=60)"');
    dump(`${String(++shots).padStart(2, '0')}-${name}.jpg`, fs.readFileSync('/tmp/s.jpg'));
  } catch (e) { note('shot failed', e.message); }
};
const LINK = process.env.PL_LINK;
const PKG = 'app.sahra.watchtogether.test';
sh(`adb shell monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
await wait(15000);
let ws, seq = 0;
const pend = new Map();
async function connect() {
  let sock = '';
  for (let k = 0; k < 30 && !sock; k++) { const m = sh('adb shell cat /proc/net/unix').match(/@(webview_devtools_remote_\d+)/); if (m) sock = m[1]; else await wait(2000); }
  try { sh('adb forward --remove tcp:9222'); } catch {}
  sh(`adb forward tcp:9222 localabstract:${sock}`);
  const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
  note('targets', targets.map((x) => x.url.slice(0, 60)));
  const target = targets.find((x) => x.type === 'page' && /localhost/.test(x.url)) || targets[0];
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') note('PAGEERROR', JSON.stringify(d.params.exceptionDetails).slice(0, 300)); else if (d.method === 'Runtime.consoleAPICalled' && /error|warn/.test(d.params.type)) note('CONSOLE', d.params.type, JSON.stringify(d.params.args.map((a) => a.value ?? a.description)).slice(0, 300)); });
  await cmd('Runtime.enable');
}
const cmd = (method, params = {}) => new Promise((r) => { const id = ++seq; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => { if (pend.has(id)) { pend.delete(id); r({ timeout: true }); } }, 30000); });
const ev = async (fn, arg) => { const d = await cmd('Runtime.evaluate', { expression: `(${fn})(${JSON.stringify(arg ?? null)})`, awaitPromise: true, returnByValue: true }); if (d.result?.exceptionDetails) return { EXC: JSON.stringify(d.result.exceptionDetails).slice(0, 300) }; return d.result?.result?.value; };
// A real tap (with the user activation it brings) at the middle of the first element a selector finds.
async function tap(sel, what) {
  const r = await ev((s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, sel);
  if (!r) { note('NOT FOUND', what); return false; }
  await wait(300);
  for (const type of ['mousePressed', 'mouseReleased']) await cmd('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
  note('TAP', what);
  await wait(600);
  return true;
}
await connect();
note('screen', await ev(() => ({ w: innerWidth, h: innerHeight, ua: navigator.userAgent.slice(0, 120) })));
await ev(() => { setInterval(() => document.querySelector('#whatsNew')?.remove(), 400); [...document.querySelectorAll('button')].filter((b) => /^(Skip|تخطي)$/.test(b.textContent.trim()) && b.offsetWidth).forEach((b) => b.click()); });
await wait(1500);
await ev(() => document.getElementById('authOffline')?.click());
await wait(3000);
await ev(() => { settings.set({ lang: 'ar' }); applyI18n(); return true; });
await wait(800);
// Copy the link to Android's clipboard the way a person does (a tap on a copy button).
await ev((link) => { const ta = document.createElement('textarea'); ta.id = 'cpText'; ta.value = link; ta.style.cssText = 'position:fixed;top:0;left:0;width:10px;height:10px;opacity:.01'; const b = document.createElement('button'); b.id = 'cpBtn'; b.textContent = 'copy'; b.style.cssText = 'position:fixed;top:120px;left:40px;z-index:99999;width:120px;height:60px'; b.onclick = () => { ta.select(); window.__copied = document.execCommand('copy'); }; document.body.append(ta, b); return true; }, LINK);
await tap('#cpBtn', 'copy the link');
note('copied', await ev(() => window.__copied), 'native clipboard:', await ev(async () => (await window.sahra.clipboardText()).slice(0, 40)));
await ev(() => { document.getElementById('cpBtn')?.remove(); document.getElementById('cpText')?.remove(); return true; });
await ev(() => { App.go('music'); return true; });
await wait(2500);
await ev(() => { Music.renderView('library'); return true; });
await wait(3000);
await tap('.music-chips [data-k="playlists"]', 'Playlists chip');
await wait(1000);
shot('library');
await tap('.pli-open', 'Import playlist');
await wait(1200);
shot('link-box');
await tap('.pli-paste', 'Paste');
await wait(1500);
note('after paste', await ev(() => ({ input: document.querySelector('.pli-input')?.value?.slice(0, 50) || null, job: PlaylistImport.job && { phase: PlaylistImport.job.phase, n: PlaylistImport.job.n, total: PlaylistImport.job.total } })));
const started = Date.now();
await wait(6000);
shot('reading');
note('job', await ev(() => ({ phase: PlaylistImport.job?.phase, n: PlaylistImport.job?.n, total: PlaylistImport.job?.total, title: PlaylistImport.job?.title, ua: document.querySelector('#pliHost webview, #pliHost sahra-webview')?.tagName || 'none' })));
for (let k = 0; k < 40; k++) { const p = await ev(() => PlaylistImport.job?.phase); if (p !== 'reading') break; await wait(1500); }
note('READ', await ev(() => ({ phase: PlaylistImport.job?.phase, total: PlaylistImport.job?.total, title: PlaylistImport.job?.title, err: PlaylistImport.job?.error })), 'after', Math.round((Date.now() - started) / 1000) + 's');
await wait(2500);
shot('matching');
await tap('.pli-btns .btn-glass', 'Continue in the background');
await wait(1500);
shot('chip');
// Leave Sahra (Home button), look at the notification shade, come back.
sh('adb shell input keyevent KEYCODE_HOME');
await wait(4000);
sh('adb shell cmd statusbar expand-notifications');
await wait(2500);
shot('shade');
const nBefore = await ev(() => PlaylistImport.job?.n);
await wait(15000);
note('IN BACKGROUND n went', nBefore, '->', await ev(() => PlaylistImport.job?.n), 'phase', await ev(() => PlaylistImport.job?.phase));
shot('shade-later');
sh('adb shell cmd statusbar collapse');
for (let k = 0; k < 120; k++) { const p = await ev(() => PlaylistImport.job?.phase); if (p !== 'matching' && p !== 'reading') break; await wait(2000); }
note('DONE', await ev(() => ({ phase: PlaylistImport.job?.phase, saved: PlaylistImport.job?.savedCount, id: !!PlaylistImport.job?.savedId })), 'total', Math.round((Date.now() - started) / 1000) + 's');
sh('adb shell cmd statusbar expand-notifications');
await wait(2500);
shot('shade-done');
sh('adb shell cmd statusbar collapse');
sh(`adb shell monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
await wait(5000);
shot('back-in-sahra');
const rep = await ev(() => { const j = PlaylistImport.job; return j && { title: j.title, read: j.got?.tracks?.length, saved: j.savedCount, ms: { read: j.read - j.started, all: j.ended - j.started }, results: (j.results || []).map((r) => ({ title: r.track.title, artists: r.track.artists, tier: r.tier, pick: r.song ? { id: r.song.videoId, title: r.song.title, artist: r.song.artist, kind: r.song.kind } : null })) }; });
if (rep) { const tiers = {}; for (const r of rep.results) tiers[r.tier] = (tiers[r.tier] || 0) + 1; note('RESULT', { read: rep.read, saved: rep.saved, ms: rep.ms, tiers }); dump('report-android.json', Buffer.from(JSON.stringify(rep))); }
note('playlist in library', await ev(() => { const p = MusicUI.lib.load().playlists[0]; return p && { name: p.name, songs: p.songs.length }; }));
await tap('.pli-toggle', 'songs to look over');
await wait(800);
shot('review');
// Play the first song of the playlist.
await ev(() => { Sheet.close(); return true; });
await ev(() => { const p = MusicUI.lib.load().playlists[0]; Music.openSahraPlaylist(p.id); return true; });
await wait(2500);
await tap('.music-detail-actions .btn-primary', 'Play all');
await wait(15000);
note('PLAYER', await ev(() => ({ kind: Player.kind, title: Player.source?.title, toast: document.querySelector('#toast')?.textContent || '' })));
shot('playing');
// A Spotify list longer than the 100 its embed gives (read from Spotify's own page off the screen).
await ev(() => { try { Player.close?.(); } catch {} Sheet.close(); PlaylistImport.start(PlaylistImportCore.parseLink('https://open.spotify.com/playlist/37i9dQZF1DX4UtSsGT1Sbe')); return true; });
const t2 = Date.now();
for (let k = 0; k < 150; k++) { const p = await ev(() => PlaylistImport.job?.phase); if (p !== 'matching' && p !== 'reading') break; await wait(2000); }
note('SPOTIFY', await ev(() => { const j = PlaylistImport.job; const tiers = {}; for (const r of j?.results || []) tiers[r.tier] = (tiers[r.tier] || 0) + 1; return j && { phase: j.phase, read: j.got?.tracks?.length, partial: !!j.got?.partial, tiers }; }), Math.round((Date.now() - t2) / 1000) + 's');
shot('spotify-review');
ws.close();
