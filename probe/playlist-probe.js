// A check of playlist import inside the real Sahra window, for the "Playlist check" workflow. It runs only when
// Sahra is started with SAHRA_PROBE=playlist, and is not part of the installed app. For each link in
// SAHRA_PROBE_LINKS (separated by spaces) it does what a person does: Music > Library > Import playlist, paste
// the link, Import, waits for the songs to be read and found on YouTube Music, then Save. It writes what it sees
// to SAHRA_PROBE_OUT: log.txt, screens, and report-N.json (every song read, the YouTube Music song picked for it
// and how sure Sahra was).
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const OUT = process.env.SAHRA_PROBE_OUT || path.join(process.cwd(), 'probe-out');
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
function log(...a) {
  const line = `[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s] ${a.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(' ')}`;
  fs.appendFileSync(path.join(OUT, 'log.txt'), line + '\n');
  console.log(line);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let win, shot = 0;
const js = (code) => win.webContents.executeJavaScript(code, true).catch((e) => { log('js failed', e.message); return null; });
async function snap(name) {
  const n = String(++shot).padStart(2, '0');
  try { const im = await win.webContents.capturePage(); fs.writeFileSync(path.join(OUT, `${n}-${name}.jpg`), im.toJPEG(70)); } catch (e) { log('snap failed', e.message); }
}
async function click(x, y, what) {
  x = Math.round(x); y = Math.round(y);
  log('CLICK', what);
  const wc = win.webContents;
  wc.sendInputEvent({ type: 'mouseMove', x, y }); await wait(120);
  wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 }); await wait(80);
  wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 }); await wait(500);
}
async function tap(sel, what) {
  const r = await js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!r) { log('NOT FOUND', what); return false; }
  await wait(300);
  await click(r.x, r.y, what);
  return true;
}
async function until(code, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await js(code); if (v) return v; await wait(1000); }
  log('TIMED OUT waiting for', what);
  return null;
}

async function importOne(link, n) {
  log('=== LINK', n);
  await js(`App.go('music'); true`);
  await wait(2500);
  await js(`Music.renderView('library'); true`);
  await until(`!!document.querySelector('.music-lib-view')`, 20000, 'library');
  await tap('.music-chips [data-k="playlists"]', 'Playlists chip');
  await wait(800);
  if (!(await tap('.pli-open', 'Import playlist button'))) return;
  await until(`!!document.querySelector('.pli-input')`, 5000, 'import sheet');
  await snap(`${n}-sheet`);
  await js(`(() => { const i = document.querySelector('.pli-input'); i.value = ${JSON.stringify(link)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await tap('.pli button[type="submit"]', 'Import');
  const started = Date.now();
  let shotReading = false, shotMatching = false;
  let lastStatus = '';
  for (;;) {
    const s = await js(`(() => ({ status: document.querySelector('.pli-status')?.textContent || '', web: !!document.querySelector('.pli-web'), review: !!document.querySelector('.pli-name'), failed: document.querySelector('.pli-body .pli-msg')?.textContent || '' }))()`);
    if (!s) break;
    if (s.status !== lastStatus) { lastStatus = s.status; log('STATUS', s.status.replace(/\d+ \/ \d+|\d+ من \d+|\d+ of \d+/, (m) => m)); }
    if (s.web && !shotReading) { shotReading = true; await wait(3000); await snap(`${n}-reading`); }
    if (/YouTube|يوتيوب/.test(s.status) && !shotMatching) { shotMatching = true; await wait(4000); await snap(`${n}-matching`); }
    if (s.review || s.failed) { if (s.failed) log('FAILED', s.failed); break; }
    if (Date.now() - started > 25 * 60000) { log('TOO LONG'); break; }
    await wait(1500);
  }
  log('READ+MATCH took', Math.round((Date.now() - started) / 1000) + 's');
  const rep = await js(`(() => { const L = PlaylistImport.last; if (!L) return null; return {
    service: L.link.service, title: L.got.title, partial: !!L.got.partial, read: L.got.tracks.length,
    results: L.results.map((r) => ({ title: r.track.title, artists: r.track.artists, ms: r.track.durationMs || 0, tier: r.tier, score: r.score,
      pick: r.song ? { id: r.song.videoId, title: r.song.title, artist: r.song.artist, album: r.song.album, duration: r.song.duration, kind: r.song.kind } : null,
      alts: (r.alts || []).slice(0, 3).map((a) => ({ id: a.videoId, title: a.title, artist: a.artist, s: a.score })) })) }; })()`);
  if (!rep) { log('NO RESULT'); await snap(`${n}-noresult`); return; }
  // The other searches for the songs it wasn't sure of, so every way of searching is on record.
  await js(`(async () => { for (const r of PlaylistImport.last.results) { if (r.tier === 'sure') continue; for (const [q, k] of PlaylistImportCore.queriesFor(r.track)) { if (!window.__rec[k + '|' + q]) { try { await PlaylistImport.search(q, k); } catch {} } } if (!window.__rec['videos|' + r.track.title]) { try { await PlaylistImport.search(r.track.title, 'videos'); } catch {} } } return true; })()`);
  rep.tracks = await js(`PlaylistImport.last.got.tracks`);
  rep.rec = await js(`window.__rec`);
  fs.writeFileSync(path.join(OUT, `report-${n}.json`), JSON.stringify(rep));
  const tiers = {};
  for (const r of rep.results) tiers[r.tier] = (tiers[r.tier] || 0) + 1;
  log('RESULT', { service: rep.service, read: rep.read, partial: rep.partial, tiers });
  await snap(`${n}-review`);
  // Save, then check the playlist in Sahra's library.
  const before = await js(`MusicUI.lib.load().playlists.length`);
  await tap('.pli-body .msheet-btns .btn-primary', 'Save playlist');
  await wait(2500);
  const saved = await js(`(() => { const p = MusicUI.lib.load().playlists[0]; return p ? { name: p.name, songs: p.songs.length, ids: p.songs.filter((s) => s.videoId).length } : null; })()`);
  log('SAVED', { before, after: await js(`MusicUI.lib.load().playlists.length`), saved, screen: await js(`Music.view`) });
  await snap(`${n}-playlist`);
  // Play the first song of it (YouTube may refuse playback on this test machine).
  await tap('.music-detail-actions .btn-primary', 'Play all');
  await wait(15000);
  log('PLAYER', await js(`({ kind: Player.kind, title: Player.source?.title, artist: Player.source?.artist, toast: document.querySelector('#toast')?.textContent || '' })`));
  await snap(`${n}-playing`);
  await js(`try { Player.close?.(); } catch {} true`);
  await wait(1500);
}

async function run() {
  log('probe start', process.platform, process.versions.electron);
  for (let i = 0; i < 120 && !win; i++) { win = BrowserWindow.getAllWindows().find((w) => /renderer[\\/]index\.html/.test(w.webContents.getURL())); if (!win) await wait(500); }
  if (!win) { log('no Sahra window'); return; }
  try { win.setSize(1366, 860); win.center(); } catch {}
  win.webContents.on('console-message', (d) => { const m = d.message || ''; if (/playlist|import|error/i.test(m)) log('console', m.slice(0, 240)); });
  await wait(9000);
  await js(`setInterval(() => document.querySelector('#whatsNew')?.remove(), 400)`);
  if (await js(`App.screen === 'auth'`)) { await tap('#authOffline', 'Continue without an account'); await wait(2500); }
  await js(`settings.set({ lang: 'ar' }); applyI18n(); App.readyKey = null; true`);
  await wait(800);
  // Every YouTube Music search the import makes, kept so the matching can be tuned against the same answers.
  await js(`(() => { const orig = PlaylistImport.search.bind(PlaylistImport); window.__rec = {};
    PlaylistImport.search = async (q, k) => { const r = await orig(q, k); window.__rec[k + '|' + q] = r.slice(0, 10).map(({ videoId, title, artist, album, duration, kind }) => ({ videoId, title, artist, album, duration, kind })); return r; }; return true; })()`);
  const links = String(process.env.SAHRA_PROBE_LINKS || '').split(/\s+/).filter(Boolean);
  for (let i = 0; i < links.length; i++) {
    try { await importOne(links[i], i + 1); } catch (e) { log('link error', e.stack || e.message); }
  }
  // A playlist link pasted in the music search: Sahra offers to import it.
  try {
    await js(`App.go('music'); true`);
    await wait(1500);
    await js(`(() => { const i = document.querySelector('#musicSearch'); i.value = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await wait(1200);
    log('PASTE OFFER', await js(`document.querySelector('.msheet-titles small')?.textContent || 'none'`));
    await snap('paste-offer');
    await js(`Sheet.close(); document.querySelector('#musicSearch').value = ''; true`);
  } catch (e) { log('paste error', e.message); }
  // The import button and sheet on a phone-sized window, in Arabic.
  try {
    try { win.unmaximize(); win.setFullScreen(false); } catch {}
    win.setMinimumSize(360, 600); win.setSize(412, 860);
    await wait(800);
    log('WINDOW', win.getSize());
    await wait(1500);
    await js(`App.go('music'); Music.renderView('library'); true`);
    await wait(2500);
    await snap('phone-library');
    await tap('.pli-open', 'Import playlist button (phone)');
    await wait(1200);
    await snap('phone-sheet');
    await js(`(() => { const i = document.querySelector('.pli-input'); i.value = 'https://open.anghami.com/vqwpBjtjZ8b'; return true; })()`);
    await tap('.pli button[type="submit"]', 'Import (phone)');
    await wait(9000);
    await snap('phone-reading');
    await until(`!!document.querySelector('.pli-name')`, 8 * 60000, 'phone review');
    await snap('phone-review');
    await tap('.pli-item', 'first song to look over (phone)');
    await wait(1200);
    await snap('phone-fix');
  } catch (e) { log('phone error', e.message); }
  log('probe done');
  dumpToLog();
}

// The reports and a few screens, printed into the job's log (gzip + base64 between ==FILE name== and ==END==),
// because the log is where the results can be read back from.
function dumpToLog() {
  const zlib = require('zlib');
  for (const f of fs.readdirSync(OUT).sort()) {
    if (f === 'log.txt' || !/\.(json|jpg)$/.test(f)) continue;
    let buf = fs.readFileSync(path.join(OUT, f));
    if (f.endsWith('.jpg')) { try { const { nativeImage } = require('electron'); const im = nativeImage.createFromBuffer(buf); buf = im.resize({ width: Math.min(900, im.getSize().width) }).toJPEG(55); } catch {} }
    const b = zlib.gzipSync(buf).toString('base64');
    console.log(`==FILE ${f}==`);
    for (let i = 0; i < b.length; i += 3000) console.log('~' + b.slice(i, i + 3000));
    console.log('==END==');
  }
}

module.exports = () => {
  app.whenReady().then(() => run().catch((e) => log('probe error', e.stack || e.message)).finally(() => setTimeout(() => app.exit(0), 1500)));
  setTimeout(() => { log('probe timeout'); try { dumpToLog(); } catch {} app.exit(0); }, 55 * 60 * 1000);
};
