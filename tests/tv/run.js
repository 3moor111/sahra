#!/usr/bin/env node
// Sahra TV remote tests: `npm run test:tv` (docs/tv/TESTING.md).
// Drives Sahra TV on an Android TV emulator (or a TV on ADB) with remote key presses only, checks where focus
// goes and what plays, and takes screenshots. Writes tests/tv/out/report.json and report.md.
//
// Needs: adb on PATH with one Android TV device or emulator, Sahra TV installed (tvDebug build:
// app.sahra.watchtogether.tv.test, or set SAHRA_TV_PKG), the fixture server running
// (node tests/tv/fixtures/server.js), and for Watch together the room server (node server/server.js).
const fs = require('node:fs');
const path = require('node:path');
const { Device, wait } = require('./lib/device');
const { GuestBot } = require('./lib/guest');

const OUT = path.resolve(process.env.TV_OUT || path.join(__dirname, 'out'));
const PKG = process.env.SAHRA_TV_PKG || 'app.sahra.watchtogether.tv.test';
const FIX = process.env.TV_FIXTURE_URL || 'http://10.0.2.2:8099'; // as the emulator sees the computer
const ROOM_WS = process.env.TV_ROOM_WS || 'ws://10.0.2.2:8787';
const ROOM_LOCAL = process.env.TV_ROOM_LOCAL || 'ws://127.0.0.1:8787';
// A manual run can carry "|off=parts" after the scenario list (comparison runs that turn Sahra TV parts off).
if ((process.env.TV_ONLY || '').includes('|off=')) { const [o, off] = process.env.TV_ONLY.split('|off='); process.env.TV_ONLY = o; process.env.TV_OFF = off; }
const ONLY = (process.env.TV_ONLY || '').split(',').filter(Boolean);
const LABEL = process.env.TV_LABEL || 'tv1080';

const d = new Device({ pkg: PKG, outDir: path.join(OUT, 'shots') });
const results = [];
let current = null;

// ---------- Small helpers used by the scenarios ----------
const shot = async (name) => { const f = await d.screenshot(`${LABEL}-${name}`); current?.shots.push(path.basename(f)); return f; };
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const note = (msg) => current?.notes.push(msg);
const screen = async () => (await d.state())?.screen;
const focus = async () => (await d.state())?.focus;
const videoTime = () => d.eval("(() => { const v = document.querySelector('#s-player video'); return v ? { t: v.currentTime, paused: v.paused, d: v.duration, w: v.videoWidth, ready: v.readyState } : null; })()");
async function waitScreen(name, timeout = 15000) { return d.waitFor(`document.getElementById('app')?.dataset.screen === ${JSON.stringify(name)}`, { timeout, what: `the ${name} screen` }); }
// Video errors seen by the page (a media element's error event), recorded so a passing step still shows them.
const WATCH_ERRORS = "(() => { if (!window.__tvVErr) { window.__tvVErr = []; document.addEventListener('error', (e) => { const v = e.target; if (v && v.tagName === 'VIDEO') window.__tvVErr.push({ code: v.error && v.error.code, msg: v.error && v.error.message, src: String(v.currentSrc || v.src || '').slice(-60), at: +v.currentTime.toFixed(1) }); }, true); } return true; })()";
async function videoErrors() { await d.eval(WATCH_ERRORS); return d.eval('(() => { const a = window.__tvVErr.splice(0); return a; })()'); }
async function waitPlaying(timeout = 30000) {
  await d.eval(WATCH_ERRORS).catch(() => {});
  const end = Date.now() + timeout;
  let first = null;
  while (Date.now() < end) {
    const v = await videoTime();
    if (v && !v.paused && v.ready >= 2) { if (!first) first = v.t; else if (v.t > first + 0.8) { await wait(1500); const errs = await videoErrors().catch(() => []); if (errs.length) note('video error events while starting: ' + JSON.stringify(errs)); return v; } }
    await wait(500);
  }
  throw new Error('The video did not play (its time did not move): ' + JSON.stringify(await videoTime()));
}
/** The loading ring over a playing film: looked at for 3 s. It may show for a moment, not stay while the picture moves. */
async function ringGone(where) {
  const seen = [];
  for (let i = 0; i < 8; i++) {
    seen.push(await d.eval("(() => { const v = document.querySelector('#s-player video'), r = document.querySelector('#s-player .vp-spinner'); return { t: v ? +v.currentTime.toFixed(1) : null, ready: v && v.readyState, loading: !!r?.closest('.buffering'), shown: !!r && r.getClientRects().length > 0 && getComputedStyle(r).opacity !== '0' }; })()"));
    await wait(350);
  }
  const moved = seen[seen.length - 1].t - seen[0].t, shown = seen.filter((x) => x.shown).length;
  note(`loading ring ${where}: shown in ${shown} of ${seen.length} looks while the film moved ${moved.toFixed(1)} s`);
  expect(moved > 1, 'The film stands still: ' + JSON.stringify(seen));
  expect(shown <= 4, 'The loading ring stays over the playing film: ' + JSON.stringify(seen));
}
/** Jumps about in the open film and checks that each time the picture moves again soon and nothing has to be opened again. */
async function jumpAbout(where) {
  const took = [];
  await d.eval("(() => { window.__opened = 0; const v = document.querySelector('#s-player video'); v.addEventListener('loadstart', () => window.__opened++); return true; })()");
  for (const to of [38, 9, 30, 15]) {
    const r = await d.eval(`(async () => { const v = document.querySelector('#s-player video'), t0 = performance.now(); v.currentTime = ${to}; if (v.paused) v.play().catch(() => {});
      while (performance.now() - t0 < 12000) { await new Promise((r) => setTimeout(r, 60)); if (v.error) return { error: v.error.message }; if (!v.seeking && v.currentTime > ${to} + 0.7 && v.currentTime < ${to} + 14) return { ms: Math.round(performance.now() - t0 - 700) }; }
      return { stuck: v.currentTime, ready: v.readyState }; })()`);
    took.push(r.ms ?? JSON.stringify(r));
    expect(r.ms !== undefined, `The film did not go on after a jump to ${to} s (${where}): ${JSON.stringify(r)}`);
  }
  const opened = await d.eval('window.__opened');
  note(`${where}: moving again after a jump in ${took.join(', ')} ms`);
  expect(!opened, `The film had to be opened again ${opened} times while jumping about`);
}
/** Closes What's new or any other card that opens over the screen by itself, with the remote. */
async function dismissOverlays(max = 6) {
  for (let i = 0; i < max; i++) {
    const layer = (await d.state())?.layer;
    if (!layer || layer === 'app') return;
    note(`closed "${layer}" with Back`);
    await d.key('BACK', { gap: 700 });
  }
}
async function pressOn(sel, opts) { const n = await d.reach(sel, opts); await d.key('OK', { gap: 800 }); return n; }
async function home() {
  await foreground();
  for (let i = 0; i < 8; i++) {
    const before = await screen();
    if (before === 'menu' && (await d.state())?.layer === 'app') break;
    await d.key('BACK', { gap: 300 });
    // Wait for Back to take effect before looking again (a second Back on the start screen leaves the app).
    await d.waitFor(`document.getElementById('app')?.dataset.screen !== ${JSON.stringify(before)} || (SahraTV.state().layer === 'app' && ${JSON.stringify(before)} === 'menu')`, { timeout: 3000 }).catch(() => {});
    await wait(400);
  }
  expect((await screen()) === 'menu', 'Back did not lead to the start screen');
}
/** On the IPTV screen with no details page open, whatever the last scenario left. */
async function toIptv() {
  if ((await screen()) !== 'iptv') { await home(); await pressOn('.card[data-pick="iptv"]'); await waitScreen('iptv'); await wait(1000); }
  if (await d.eval("!document.getElementById('detail').classList.contains('hidden')")) { await d.key('BACK', { gap: 900 }); }
}
/** Closes a menu, dialog or room panel left open by the last scenario (Back, as a person would). */
async function closeLayers() {
  for (let i = 0; i < 3; i++) {
    const st = await d.state().catch(() => null);
    if (!st || st.layer === 'app') return;
    note(`"${st.layer}" was still open: closed it with Back`);
    await d.key('BACK', { gap: 800 });
  }
}
/** Out of any Watch together room, with Watch together off, by remote (used as clean-up). */
let hostBot = null;
async function leaveRoom() {
  await foreground();
  await closeLayers();
  if (!(await d.eval("!!(window.Room && Room.inRoom) || !!document.getElementById('togetherToggle')?.checked"))) return;
  await home();
  await dismissOverlays();
  if (await d.eval("document.getElementById('togetherToggle').checked")) { await pressOn('#togetherBar label.tick', { max: 30 }); await wait(1200); }
  if (await d.eval("!!(window.Room && Room.inRoom)")) note('still in a room after Watch together was switched off');
}
/** Types into the focused box one character at a time and checks what arrived; a dropped letter is typed again. */
async function typeChecked(sel, text, { upper = false } = {}) {
  const val = async () => { const v = String(await d.eval(`document.querySelector(${JSON.stringify(sel)})?.value || ''`)); return upper ? v.toUpperCase() : v; };
  await d.type(text, { slow: true });
  await wait(600);
  for (let i = 0; i < 3; i++) {
    const v = await val();
    if (v === text) return v;
    if (text.startsWith(v)) { note(`the box held "${v}" after typing: typed the rest again`); await d.type(text.slice(v.length), { slow: true }); }
    else { note(`the box held "${v}": cleared it and typed again`); for (let k = 0; k < v.length + 2; k++) await d.key('DEL', { gap: 120 }); await d.type(text, { slow: true }); }
    await wait(600);
  }
  return val();
}

// Text that leaves the screen or is cut inside its box, on the screen showing now (a layout check, not a key
// test: the screens are opened directly). Returns up to 12 findings: tag.class, text, rect, what is wrong.
const LAYOUT_PROBLEMS = `(() => {
  const W = innerWidth, H = innerHeight, out = [];
  const shown = (n) => { const r = n.getBoundingClientRect(); if (!r.width || !r.height) return null; const cs = getComputedStyle(n); if (cs.visibility === 'hidden' || +cs.opacity === 0) return null; return r; };
  const scope = document.querySelector('.screen.active') || document.body;
  for (const n of scope.querySelectorAll('*')) {
    if (out.length >= 12) break;
    const own = [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    if (!own) continue;
    const r = shown(n); if (!r) continue;
    if (n.closest('.strip, .cw-row, .row, [class*="scroller"], .tv-tabs, .chips')) continue; // rows that scroll sideways
    const cs = getComputedStyle(n);
    const text = n.textContent.trim().slice(0, 40);
    if (r.left < -2 || r.right > W + 2) out.push({ el: n.tagName.toLowerCase() + '.' + String(n.className).split(' ')[0], text, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width)], why: 'outside the screen sideways' });
    else if (n.scrollWidth > n.clientWidth + 2 && cs.overflowX !== 'visible' && cs.textOverflow !== 'ellipsis' && cs.whiteSpace !== 'normal') out.push({ el: n.tagName.toLowerCase() + '.' + String(n.className).split(' ')[0], text, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width)], why: 'cut off inside its box' });
    else if (n.scrollWidth > n.clientWidth + 2 && cs.overflowX === 'visible' && n.clientWidth > 0 && !/inline/.test(cs.display)) out.push({ el: n.tagName.toLowerCase() + '.' + String(n.className).split(' ')[0], text, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width)], why: 'spills out of its box' });
  }
  return out;
})()`;
async function layoutSweep(lang) {
  const screens = [['auth-qr', "(() => { App.go('auth', { replace: true }); App.showAuthQr && App.showAuthQr(true); return true; })()"],
    ['auth-username', "(() => { App.showAuthQr && App.showAuthQr(false); return true; })()"],
    ['menu', "(() => { App.go('menu', { replace: true }); return true; })()"],
    ['iptv', "(() => { App.go('iptv'); return true; })()"], ['playlists', "(() => { App.go('playlists'); return true; })()"],
    ['settings', "(() => { App.go('settings'); return true; })()"], ['music', "(() => { App.go('music'); return true; })()"],
    ['youtube', "(() => { App.go('youtube'); return true; })()"], ['streaming', "(() => { App.go('streaming'); return true; })()"],
    ['link', "(() => { App.go('link'); return true; })()"], ['file', "(() => { App.go('file'); return true; })()"]];
  const found = {};
  for (const [name, open] of screens) {
    try { await d.eval(open); } catch (e) { note(`${name}: could not open (${e.message})`); continue; }
    await wait(name === 'auth-qr' ? 2500 : 1500);
    const probs = await d.eval(LAYOUT_PROBLEMS).catch(() => []);
    if (probs.length) found[name] = probs;
    if (name.startsWith('auth') || probs.length) await shot(`layout-${lang}-${name}`);
    if (name === 'menu') {
      // Continue watching on the start screen: where it sits, and a look at it.
      const cw = await d.eval("(() => { const b = document.getElementById('sideRecent'); if (!b) return null; const r = b.getBoundingClientRect(); return { cards: b.querySelectorAll('.cw-card').length, top: Math.round(r.top), height: Math.round(r.height), screenH: innerHeight }; })()").catch(() => null);
      note(`start screen Continue watching (${lang}): ${JSON.stringify(cw)}`);
      if (cw && cw.cards) { await d.eval("(() => { document.getElementById('sideRecent').scrollIntoView({ block: 'center' }); return true; })()"); await wait(800); await shot(`layout-${lang}-menu-continue`); await d.eval("(() => { document.querySelector('#s-menu').scrollTop = 0; return true; })()"); }
    }
  }
  await d.eval("(() => { App.showAuthQr && App.showAuthQr(false); App.go('menu', { replace: true }); return true; })()").catch(() => {});
  await wait(800);
  note(`layout problems (${lang}): ` + (Object.keys(found).length ? JSON.stringify(found) : 'none'));
  return found;
}
/** Sahra TV in front (a failed step may have left the TV's home screen showing). */
async function foreground() {
  const top = d.sh('dumpsys activity activities | grep -m1 -E "topResumedActivity|mResumedActivity"');
  if (!top.includes(PKG)) { note('Sahra TV was not in front: opened it again'); await d.resume(); await wait(1500); }
}
/** Everything the remote should reach on this screen: walks to each with the D-pad from the current focus. */
async function reachAll(label, { limit = 30 } = {}) {
  const items = await d.eval(`SahraTV.map().filter((n) => n.rect[2] > 0).slice(0, ${limit})`);
  const failed = [];
  let i = 0;
  for (const it of items) {
    i++;
    const sel = it.id && /^[A-Za-z][\w-]*$/.test(it.id) ? `#${it.id}` : null;
    if (!sel) continue; // only items with stable ids are walked one by one; the rest are covered by the paths
    try { await d.reach(sel, { max: 20 }); } catch (e) { failed.push(`${sel}: ${e.message}`); }
  }
  note(`${label}: walked to ${i} items with ids, ${failed.length} not reachable`);
  expect(!failed.length, `Not reachable with the remote on ${label}: ${failed.join('; ')}`);
}

/** Points the app at the room server running on the computer (a test setting, like Settings > Advanced > Room server). */
async function useLocalRoomServer() {
  const cur = await d.eval("JSON.parse(localStorage.getItem('sahra.settings') || '{}').server || ''");
  if (cur === ROOM_WS) return;
  // Settings > Room & voice > Advanced > Room server, typed with the remote, then Save.
  await home();
  await pressOn('#profileBtn', { max: 30 });
  await waitScreen('settings');
  await pressOn('#setNav [data-sect="room"]', { max: 20 });
  await wait(600);
  if (!(await d.eval("document.querySelector('details.advanced').open"))) await pressOn('details.advanced > summary', { max: 40 });
  await d.reach('#setServer', { max: 20 });
  await d.key('OK', { gap: 900 });
  await d.type(ROOM_WS);
  await d.closeKeyboard();
  await d.key('BACK', { gap: 700 });
  await pressOn('#saveSettings', { max: 40 });
  await wait(1200);
  const now = await d.eval("JSON.parse(localStorage.getItem('sahra.settings') || '{}').server || ''");
  expect(now === ROOM_WS, `The room server setting holds "${now}" after Save`);
  note('room server set in Settings with the remote');
  await home();
}

class Skip extends Error {}
/** Times Android said the app stopped answering (ANR), since the log was last cleared. */
const anrs = () => (d.adb(['logcat', '-d', '-b', 'events'], { timeout: 20000 }).match(new RegExp(`am_anr.*${PKG.replace(/\./g, '\\.')}\\b.*`, 'g')) || []);
let anrSeen = 0;

// `restarts`: the scenario stops and starts the app itself; otherwise its process must be the same one at the end.
async function scenario(name, fn, { needs = [], after = null, restarts = false, minutes = 3 } = {}) {
  if (ONLY.length && !ONLY.includes(name)) return;
  const missing = needs.filter((n) => !results.find((r) => r.name === n && r.status === 'pass'));
  current = { name, status: 'pass', error: null, shots: [], notes: [], ms: 0, keys: [] };
  results.push(current);
  if (missing.length) { current.status = 'skip'; current.error = `Skipped: needs ${missing.join(', ')}`; console.log(`- SKIP ${name} (${current.error})`); return; }
  const t0 = Date.now();
  const k0 = d.keyLog.length;
  const pid0 = d.pid();
  try { const m = d.sh(`dumpsys meminfo ${PKG} | grep -m1 -E "TOTAL PSS|TOTAL:"`, { timeout: 15000 }).trim().replace(/\s+/g, ' '); console.log(`  [${name}] app memory: ${m || '?'}`); } catch {}
  try {
    // No scenario may hang the run: three minutes each at most (unless it says otherwise).
    let timer;
    await Promise.race([
      (async () => { if (name !== 'launch' && name !== 'old-web-view') { await foreground(); await closeLayers(); } await fn(); })(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`The scenario took more than ${minutes} minutes (stopped)`)), minutes * 60000); }),
    ]).finally(() => clearTimeout(timer));
    // The app must not have closed (and been opened again) or stopped answering while the scenario passed.
    const pid1 = d.pid();
    if (!restarts && pid0 && pid1 !== pid0) throw new Error(`The app closed by itself during this scenario (process ${pid0}, now ${pid1 || 'none'})`);
    const a = anrs();
    if (a.length > anrSeen) { const fresh = a.slice(anrSeen); anrSeen = a.length; throw new Error('Android reported that the app stopped answering: ' + fresh.join(' / ').slice(0, 400)); }
  } catch (e) {
    if (e instanceof Skip) { current.status = 'skip'; current.error = e.message; } else {
    current.status = 'fail';
    current.error = String(e && e.message || e);
    try {
      const st = await d.state();
      current.notes.unshift('at failure: screen ' + st.screen + ', layer ' + st.layer + ', focus ' + JSON.stringify(st.focus));
      console.log(`  trace of ${name}:\n    ` + st.trace.join('\n    '));
    } catch {}
    try { await shot(`${name}-FAILED`); } catch {}
    let crash = '';
    try { crash = d.crashed(); } catch (err) { crash = 'could not read (adb: ' + err.code + ')'; }
    if (crash) { current.error += ' | app crash: ' + crash.slice(-600); }
    }
  }
  if (after) {
    // Clean-up runs even when the scenario failed, so one failure does not spill into the next screens.
    let timer;
    try {
      await Promise.race([after(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('clean-up took over a minute')), 60000); })]).finally(() => clearTimeout(timer));
    } catch (e) { current.notes.push('clean-up after the scenario failed: ' + (e && e.message || e)); }
  }
  current.ms = Date.now() - t0;
  current.keys = d.keyLog.slice(k0);
  console.log(`${current.status === 'pass' ? '✓' : '✗'} ${name} (${(current.ms / 1000).toFixed(1)} s, ${current.keys.length} key presses)${current.error ? ' — ' + current.error : ''}`);
}

// =====================================================================
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const env = {
    model: d.sh('getprop ro.product.model').trim(), android: d.sh('getprop ro.build.version.release').trim(), sdk: d.sh('getprop ro.build.version.sdk').trim(),
    characteristics: d.sh('getprop ro.build.characteristics').trim(), size: d.sh('wm size').trim(), density: d.sh('wm density').trim(),
    leanback: d.sh('pm has-feature android.software.leanback').trim(), touchscreen: d.sh('pm has-feature android.hardware.touchscreen').trim(),
    webview: (d.sh('dumpsys webviewupdate').match(/Current WebView package \(name, version\): \(([^)]*)\)/) || [])[1] || 'unknown',
    app: (d.sh(`dumpsys package ${PKG}`).match(/versionName=(\S+)/) || [])[1] || 'not installed',
  };
  console.log('Device:', JSON.stringify(env));

  // A TV whose web view is older than Sahra's screens can run on: it must say so, not show an empty screen.
  if (parseInt(env.webview.split(', ')[1], 10) < 88) {
    await scenario('old-web-view', async () => {
      d.sh(`am force-stop ${PKG}`);
      d.sh(`am start -W -n ${PKG}/app.sahra.watchtogether.MainActivity`);
      await wait(8000);
      expect(!d.crashed(), 'The app crashed on an old web view');
      expect(d.inFront(), 'The app closed on an old web view');
      const xml = d.sh('uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; cat /sdcard/ui.xml');
      await shot('01-old-web-view');
      expect(/needs a newer Android System WebView/.test(xml), 'The app did not say that the web view is too old: ' + xml.slice(0, 300));
      expect(/focused="true"[^>]*/.test(xml) && /class="android.widget.Button"[^>]*focused="true"/.test(xml), 'The update button does not have the focus');
      await d.key('OK', { gap: 3000 });
      expect(!d.crashed(), 'The app crashed when the update button was pressed');
      await shot('02-old-web-view-update');
    }, { restarts: true });
    writeReport(env);
    process.exit(results.some((r) => r.status === 'fail') ? 1 : 0);
  }

  await scenario('launch', async () => {
    expect(env.leanback.includes('true'), 'This device is not an Android TV (no leanback feature): refusing to test on it');
    expect(d.installed(), `${PKG} is not installed`);
    // It is on the TV home screen (the Android TV launcher lists it).
    const leanback = d.sh('cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LEANBACK_LAUNCHER');
    expect(leanback.includes(PKG), 'Sahra TV is not listed in the TV launcher (LEANBACK_LAUNCHER)');
    d.adb(['logcat', '-c']);
    await d.launch({ clear: true });
    if (process.env.TV_LIGHT === 'off' || process.env.TV_FIX === 'off' || process.env.TV_OFF) {
      // For comparison runs: Sahra TV without its light-graphics mode.
      await d.waitFor('!!document.body', { timeout: 20000, what: 'the page' }).catch(() => {});
      await d.eval(`(() => { ${process.env.TV_LIGHT === 'off' ? "localStorage.setItem('sahra.tvLight', 'off');" : ''} ${process.env.TV_FIX === 'off' ? "localStorage.setItem('sahra.tvFix', 'off');" : ''} ${process.env.TV_OFF ? `localStorage.setItem('sahra.tvOff', ${JSON.stringify(process.env.TV_OFF)});` : ''} return true; })()`);
      await d.launch({ clear: false });
      note(`comparison run: light mode ${process.env.TV_LIGHT || 'on'}, new screen fixes ${process.env.TV_FIX || 'on'}, parts off: ${process.env.TV_OFF || 'none'}`);
    }
    await d.waitFor("['auth','menu'].includes(document.getElementById('app')?.dataset.screen) && !document.querySelector('#intro:not(.gone)')", { timeout: 30000, what: 'the first screen' }).catch(() => {});
    note('first screen ready (opening over) ' + Math.round(await d.eval('performance.now()')) + ' ms after the page started loading');
    await wait(2500);
    const st = await d.state();
    note('state: ' + JSON.stringify(st));
    expect(st.canvas[0] === 1280, `The page is not laid out on the 1280 wide TV canvas (it is ${st.canvas[0]} wide)`);
    expect(Math.abs(st.canvas[1] - 720) <= 4, `The canvas is not 720 high (it is ${st.canvas[1]})`);
    expect(await d.eval("document.documentElement.classList.contains('tvapp') && document.documentElement.classList.contains('tv')"), 'The TV layout is not on');
    expect(!d.crashed(), 'The app crashed while starting');
    await shot('01-start');
  }, { restarts: true });

  await scenario('qr-sign-in', async () => {
    await dismissOverlays();
    const s = await screen();
    if (s !== 'auth') { note('Opened straight on the start screen (already signed in or accounts unavailable): QR screen not shown'); return; }
    // The TV opens on the QR code; it needs the Supabase helper to answer from the emulator.
    await d.waitFor("!document.getElementById('authQrBox').classList.contains('hidden') && !!document.querySelector('#authQrInner canvas, #authQrInner img, #authQrInner svg')", { timeout: 20000, what: 'the sign-in QR code' });
    const f = await focus();
    note('focus on the QR screen: ' + JSON.stringify(f));
    expect(f, 'Nothing has focus on the QR sign-in screen');
    await shot('02-qr-sign-in');
  }, { needs: ['launch'] });

  await scenario('continue-without-account', async () => {
    await dismissOverlays();
    if ((await screen()) === 'auth') {
      // "Sign in with a username instead", then "Continue without an account", by remote only.
      if (await d.eval("!document.getElementById('authQrBox').classList.contains('hidden')")) await pressOn('#authQrBack');
      await shot('03-username-sign-in');
      await pressOn('#authOffline', { max: 30 });
    }
    await waitScreen('menu', 20000);
    await wait(1500);
    await dismissOverlays();
    const f = await focus();
    note('first focus on the start screen: ' + JSON.stringify(f));
    expect(f && /card|btn|home-resume|tick/.test(f.cls + ' ' + f.tag), 'The start screen did not give focus to a card or button');
    await shot('04-home');
  }, { needs: ['launch'] });

  await scenario('home-navigation', async () => {
    // Right along the cards, the Share screen card is hidden on TV, then back; Down/Up between rows.
    await d.reach('.card[data-pick="iptv"]');
    const order = [];
    for (let i = 0; i < 6; i++) { await d.key('RIGHT'); const f = await focus(); order.push(f?.text?.slice(0, 14)); }
    note('cards to the right: ' + order.join(' | '));
    expect(!order.some((t) => /Share screen|مشاركة الشاشة/.test(t || '')), 'The Share screen card can be focused on a TV');
    const atEnd = await focus();
    await d.key('RIGHT');
    expect((await focus())?.text === atEnd?.text, 'Right at the end of the cards row jumped somewhere else');
    await d.key('UP');
    const up = await focus();
    note('Up from the cards: ' + JSON.stringify(up));
    await d.key('DOWN');
    await shot('05-home-focus');
    await reachAll('the start screen');
  }, { needs: ['continue-without-account'] });

  await scenario('settings', async () => {
    await home();
    await pressOn('#profileBtn', { max: 30 });
    await waitScreen('settings');
    await wait(800);
    await shot('06-settings');
    expect(await focus(), 'Nothing focused in Settings');
    // Every control in Settings can be reached by walking down the page.
    let last = '', same = 0, steps = 0;
    for (; steps < 60 && same < 3; steps++) { await d.key('DOWN', { gap: 260 }); const f = JSON.stringify(await focus()); same = f === last ? same + 1 : 0; last = f; }
    note(`walked down Settings in ${steps} presses`);
    await shot('07-settings-bottom');
    await d.key('BACK', { gap: 900 });
    await waitScreen('menu');
  }, { needs: ['continue-without-account'] });

  await scenario('iptv-add-xtream', async () => {
    await home();
    await pressOn('.card[data-pick="iptv"]');
    await waitScreen('iptv');
    await wait(1200);
    await shot('08-iptv-empty');
    // No playlist yet: the empty page's button opens Playlists.
    if ((await screen()) === 'iptv') await pressOn('#tvBody .empty .btn-primary');
    await waitScreen('playlists');
    await wait(600);
    const fill = async (name, text) => {
      await d.reach(`#accountForm input[name="${name}"]`);
      await d.key('OK', { gap: 900 }); // opens the TV keyboard
      expect(await d.eval(`document.activeElement?.name === ${JSON.stringify(name)} && !document.activeElement.readOnly`), `OK did not open typing in the ${name} box`);
      if (d.imeShown()) note('the TV keyboard showed for ' + name);
      await d.type(text);
      const got = await d.eval(`document.querySelector('#accountForm input[name="${name}"]').value`);
      expect(got === text, `The ${name} box holds "${got}" instead of "${text}"`);
      // Back closes the TV keyboard (when one shows), the next Back leaves the box.
      if (await d.closeKeyboard()) expect(await d.eval(`document.activeElement?.name === ${JSON.stringify(name)}`), `Closing the keyboard moved focus away from the ${name} box`);
      await d.key('BACK', { gap: 700 });
      expect(await d.eval('!document.activeElement || document.activeElement.readOnly || !/INPUT|TEXTAREA/.test(document.activeElement.tagName)'), `Back did not leave the ${name} box`);
    };
    await fill('name', 'Test IPTV');
    await fill('server', FIX);
    await fill('username', 'tvtest');
    await fill('password', 'tvtest');
    await shot('09-playlist-form');
    await pressOn('#accountForm button[type="submit"]');
    await d.waitFor("document.querySelectorAll('#accountList .account, #accountList li, #accountList > div').length > 0 || document.getElementById('app').dataset.screen === 'iptv'", { timeout: 20000, what: 'the new playlist' }).catch(async (e) => {
      throw new Error(e.message + ' | form message: ' + (await d.eval("document.getElementById('accountMsg')?.textContent")));
    });
    await shot('10-playlist-added');
  }, { needs: ['continue-without-account'] });

  await scenario('iptv-browse', async () => {
    if ((await screen()) !== 'iptv') { await home(); await pressOn('.card[data-pick="iptv"]'); await waitScreen('iptv'); }
    await d.waitFor("document.querySelectorAll('#tvBody .channel-card, #tvBody .poster-card').length > 0", { timeout: 25000, what: 'channels and films from the test playlist' });
    await wait(1500);
    await shot('11-iptv-home');
    await reachAll('the IPTV home');
  }, { needs: ['iptv-add-xtream'] });

  let liveFrom = null;
  await scenario('live-tv-hls', async () => {
    await toIptv();
    await pressOn('#tvTabs [data-tab="live"]');
    await d.waitFor("document.querySelectorAll('#tvBody .channel-card').length > 1", { timeout: 20000, what: 'live channels' });
    await wait(800);
    await shot('12-live-tv');
    await d.reach('#tvBody .channel-card[title="Sahra Test HLS"]', { max: 30 });
    liveFrom = await focus();
    await d.key('OK', { gap: 1500 });
    await waitScreen('player');
    const v = await waitPlaying(40000);
    note(`live HLS playing: ${JSON.stringify(v)}`);
    expect(await d.eval("!!document.querySelector('.vp.is-live')"), 'The live channel is not marked live in the player');
    expect(await d.eval("!document.querySelector('.vp.is-live .vp-bar') || !document.querySelector('.vp.is-live .vp-bar').checkVisibility()"), 'Live TV shows a seek bar');
    // Left/right do not skip on live TV.
    const t1 = (await videoTime()).t;
    await d.key('LEFT'); await d.key('LEFT');
    const t2 = (await videoTime()).t;
    expect(t2 >= t1 - 1, `Left skipped back on live TV (${t1.toFixed(1)} -> ${t2.toFixed(1)})`);
    await d.key('UP', { gap: 400 });
    await d.waitFor("!!document.activeElement && document.activeElement.matches('.vp-bottom .vp-btn')", { timeout: 2500, what: 'focus on the player controls after Up' });
    // Back right away (the controls also hide by themselves after 3 s without a key).
    await d.key('BACK', { gap: 500 });
    // (On a stalled emulator the key can arrive after the controls hid by themselves; that Back leaves the player: open the channel again.)
    await d.waitFor("document.getElementById('app').dataset.screen !== 'player' || document.querySelector('#s-player .player')?.classList.contains('idle')", { timeout: 6000, what: 'Back hiding the controls first' });
    if ((await screen()) !== 'player') {
      const t = (await d.state()).trace.join(' ');
      expect(/leave the player \(controls hidden\)/.test(t), 'Back left the player while its controls were showing');
      note('Back arrived after the controls had hidden by themselves (slow emulator): opened the channel again');
      await d.key('OK', { gap: 1500 }); await waitScreen('player'); await waitPlaying(40000);
    }
    await shot('14-live-player');
    await d.key('UP', { gap: 600 });
    await d.waitFor("!!document.activeElement && document.activeElement.matches('.vp-bottom .vp-btn')", { timeout: 6000, what: 'focus on the player controls after Up' });
    await shot('13-live-player-controls');
    await ringGone('on live TV');
    await d.key('UP', { gap: 600 }); // the controls may have hidden meanwhile
    await d.key('BACK', { gap: 500 });
    // On a slow emulator the page can get the key seconds late, after the controls already hid themselves
    // (3 s without a key): then this Back rightly leaves the player at once.
    await d.waitFor("document.querySelector('#s-player .player')?.classList.contains('idle') || document.getElementById('app').dataset.screen !== 'player'", { timeout: 6000, what: 'Back hiding the controls again' });
    if ((await screen()) === 'player') await d.key('BACK', { gap: 1200 });
    else note('the controls had hidden by themselves before Back reached the page (slow emulator), so that Back left the player');
    await waitScreen('iptv');
    await wait(600);
    const back = await focus();
    note('focus after leaving the channel: ' + JSON.stringify(back));
    expect(back && liveFrom && back.text === liveFrom.text, `Focus did not come back to the channel (${back?.text} instead of ${liveFrom?.text})`);
  }, { needs: ['iptv-browse'] });

  let movieFrom = null;
  await scenario('movie-details-and-player', async () => {
    await toIptv();
    await d.reach('#tvTabs [data-tab="movies"]', { max: 30 });
    await d.key('OK', { gap: 1500 });
    await d.waitFor("document.querySelectorAll('#tvBody .poster-card').length > 1", { timeout: 20000, what: 'films' });
    await shot('15-movies');
    await d.reach('#tvBody .poster-card[title="The Test Film (MP4)"]', { max: 30 });
    movieFrom = await focus();
    await d.key('OK', { gap: 1500 });
    await d.waitFor("!document.getElementById('detail').classList.contains('hidden') && !!document.querySelector('#detail .detail-actions .btn')", { what: 'the film\'s details' });
    await wait(800);
    const f = await focus();
    note('focus on details: ' + JSON.stringify(f));
    expect(f && (await d.eval("document.getElementById('detail').contains(document.activeElement)")), 'Focus is not inside the details page');
    await shot('16-movie-details');
    await pressOn('#detail .detail-actions .btn-white');
    await waitScreen('player');
    await waitPlaying(30000);
    await shot('17-movie-playing');
    // OK pauses, OK plays.
    await d.key('OK', { gap: 800 });
    expect((await videoTime()).paused, 'OK did not pause');
    await d.key('OK', { gap: 800 });
    expect(!(await videoTime()).paused, 'OK did not play again');
    // Right skips forward 10 s, left back.
    let a = (await videoTime()).t; await d.key('RIGHT', { gap: 900 }); let b = (await videoTime()).t;
    expect(b - a > 7, `Right did not skip forward (${a.toFixed(1)} -> ${b.toFixed(1)})`);
    a = b; await d.key('LEFT', { gap: 900 }); b = (await videoTime()).t;
    expect(a - b > 7, `Left did not skip back (${a.toFixed(1)} -> ${b.toFixed(1)})`);
    // Media keys, with focus nowhere in particular.
    await d.key('PAUSE', { gap: 700 }); expect((await videoTime()).paused, 'The Pause key did not pause');
    await d.key('PLAY', { gap: 700 }); expect(!(await videoTime()).paused, 'The Play key did not play');
    await d.key('PLAY_PAUSE', { gap: 700 }); expect((await videoTime()).paused, 'Play/Pause did not pause');
    await d.key('PLAY_PAUSE', { gap: 700 });
    a = (await videoTime()).t; await d.key('FF', { gap: 900 }); b = (await videoTime()).t;
    expect(b - a > 20, `Fast forward did not skip ahead (${a.toFixed(1)} -> ${b.toFixed(1)})`);
    a = b; await d.key('RW', { gap: 900 }); b = (await videoTime()).t;
    expect(a - b > 20, `Rewind did not skip back (${a.toFixed(1)} -> ${b.toFixed(1)})`);
    // Controls: Up shows them; walk to Settings (gear), open its menu, Back closes it with focus back on the gear.
    await d.key('UP', { gap: 700 });
    await d.reach('.vp-row .vp-btn[aria-label]:nth-last-child(3)', { max: 12 }).catch(() => d.reach('.vp-row .vp-btn:nth-last-of-type(3)', { max: 12 }));
    const gear = await focus();
    await d.key('OK', { gap: 800 });
    expect(await d.eval("!!document.querySelector('.vp-menu:not(.hidden)') && document.querySelector('.vp-menu').contains(document.activeElement)"), 'The player menu did not open with focus inside it');
    await shot('18-player-menu');
    await ringGone('with the menu open');
    await jumpAbout('film');
    await d.key('DOWN'); await d.key('UP');
    await d.key('BACK', { gap: 700 });
    expect(await d.eval("!document.querySelector('.vp-menu:not(.hidden)')"), 'Back did not close the player menu');
    expect((await focus())?.text === gear?.text, 'Focus did not return to the button that opened the menu');
    expect((await screen()) === 'player', 'Back with the menu open left the player');
    // The seek bar: with focus on it, left/right move it.
    await d.reach('.vp-bar', { max: 6 });
    a = (await videoTime()).t; await d.key('RIGHT', { gap: 800 }); b = (await videoTime()).t;
    expect(b > a + 3, 'Right on the seek bar did not move it');
    await shot('19-player-seekbar');
    await d.key('BACK', { gap: 700 }); // hide controls
    await d.key('BACK', { gap: 1200 }); // leave
    await d.waitFor("document.getElementById('app').dataset.screen === 'iptv'", { what: 'back on IPTV' });
    await wait(700);
    expect(await d.eval("!document.getElementById('detail').classList.contains('hidden')"), 'Leaving the film did not return to its details');
    await d.key('BACK', { gap: 900 });
    await wait(500);
    const back = await focus();
    expect(back && movieFrom && back.text === movieFrom.text, `Focus did not return to the film's poster (${back?.text})`);
  }, { needs: ['iptv-browse'] });

  await scenario('hls-audio-and-subtitles', async () => {
    await toIptv();
    await d.reach('#tvBody .poster-card[title="Two Languages (HLS)"]', { max: 30 });
    await d.key('OK', { gap: 1500 });
    await d.waitFor("!!document.querySelector('#detail .detail-actions .btn-white')", { what: 'details' });
    await pressOn('#detail .detail-actions .btn-white');
    await waitScreen('player');
    await waitPlaying(30000);
    const tracks = await d.eval("(() => { const c = Player.adapter?.controls; return c ? { subs: c.subTracks().map((t) => t.label), audio: c.audioTracks().map((t) => t.label) } : null; })()");
    note('tracks: ' + JSON.stringify(tracks));
    expect(tracks && tracks.audio.length >= 2, 'The film\'s two audio languages are not offered');
    expect(tracks.subs.length >= 1, 'The film\'s subtitles are not offered');
    // Subtitles menu by remote: Up, walk to CC, OK, pick English.
    await d.key('UP', { gap: 700 });
    await d.reach('.vp-row .vp-btn:nth-last-of-type(4)', { max: 12 });
    await d.key('OK', { gap: 800 });
    await d.reach('.vp-menu .vp-item:not(.on)', { max: 6 });
    await d.key('OK', { gap: 900 });
    const on = await d.eval('Player.adapter.controls.subTracks().some((t) => t.on)');
    expect(on, 'Choosing subtitles with the remote did not turn them on');
    await shot('20-subtitles-on');
    await d.key('BACK', { gap: 600 }); await d.key('BACK', { gap: 600 }); await d.key('BACK', { gap: 1200 });
    await d.key('BACK', { gap: 900 });
  }, { needs: ['iptv-browse'] });

  await scenario('series-episodes', async () => {
    await toIptv();
    await d.reach('#tvTabs [data-tab="series"]', { max: 30 });
    await d.key('OK', { gap: 1500 });
    await d.waitFor("document.querySelectorAll('#tvBody .poster-card').length > 0", { timeout: 20000, what: 'series' });
    await d.reach('#tvBody .poster-card', { max: 20 });
    await d.key('OK', { gap: 1500 });
    await d.waitFor("!!document.querySelector('#detail .episodes button, #detail .episodes [tabindex]')", { timeout: 20000, what: 'the episode list' });
    await shot('21-series-details');
    await d.reach('#detail .episodes > *:nth-child(2) button, #detail .episodes > button:nth-child(2), #detail .episodes > *:nth-child(2)', { max: 20 });
    await d.key('OK', { gap: 1500 });
    await waitScreen('player');
    await waitPlaying(30000);
    await shot('22-episode-playing');
    await d.key('BACK', { gap: 1200 });
    await d.waitFor("document.getElementById('app').dataset.screen === 'iptv'", { what: 'back on IPTV' });
    await d.key('BACK', { gap: 900 });
  }, { needs: ['iptv-browse'] });

  await scenario('watch-together', async () => {
    await home();
    // The room server for this test runs on the computer: point the app to it (Settings > Advanced).
    await useLocalRoomServer();
    await dismissOverlays();
    // "Watch together" switch, by remote.
    await pressOn('#togetherBar label.tick', { max: 30 });
    await wait(800);
    expect(await d.eval("document.getElementById('togetherToggle').checked"), 'OK did not turn on Watch together');
    await shot('25-watch-together-on');
    // Play the test film: the room is created first.
    await pressOn('.card[data-pick="iptv"]');
    await d.waitFor('Room.inRoom', { timeout: 20000, what: 'a room' });
    const code = await d.eval('Room.code');
    note('room code: ' + code);
    // The room panel may open by itself with the new room: Back closes it.
    if (await d.eval("!document.getElementById('roomDrawer').classList.contains('hidden')")) { await shot('25a-room-made'); await d.key('BACK', { gap: 900 }); }
    const bot = new GuestBot(ROOM_LOCAL);
    await bot.join(code, 'Test guest');
    await d.waitFor("Room.members.length >= 2", { timeout: 15000, what: 'the guest in the room' }).catch((e) => note('member list: ' + e.message));
    await waitScreen('iptv');
    await d.reach('#tvTabs [data-tab="movies"]', { max: 30 }); await d.key('OK', { gap: 1500 });
    await d.reach('#tvBody .poster-card[title="The Test Film (MP4)"]', { max: 30 }); await d.key('OK', { gap: 1500 });
    await pressOn('#detail .detail-actions .btn-white');
    await waitScreen('player');
    await waitPlaying(30000);
    const src = await bot.next('source', 10000);
    expect(src && src.source, 'The guest was not told what plays');
    note('guest got source: ' + JSON.stringify(src.source).slice(0, 160));
    // The host pauses with the remote: the guest is told.
    await d.key('OK', { gap: 900 });
    const s1 = await bot.next('sync', 8000, (m) => m.paused === true);
    expect(s1, 'Pausing on the TV did not reach the guest');
    // Chat from the guest shows in the room panel.
    bot.send({ type: 'chat', text: 'Hello from the test guest' });
    await d.key('OK', { gap: 900 });
    await wait(1500);
    // Open the room panel with the remote (controls' room button), check the chat and members.
    await d.key('UP', { gap: 700 });
    await d.reach('#playerRoomBtn, #fsPartyBtn', { max: 15 }).catch(async (e) => { note('room button: ' + e.message + ' | on screen: ' + JSON.stringify((await d.eval('SahraTV.map()')).map((n) => n.id || n.cls).slice(0, 20))); });
    await d.key('OK', { gap: 1200 });
    const drawer = await d.eval("!document.getElementById('roomDrawer').classList.contains('hidden')");
    expect(drawer, 'The room panel did not open from the player');
    expect(await d.eval("document.getElementById('roomDrawer').textContent.includes('Hello from the test guest')"), 'The guest\'s chat message is not in the room panel');
    expect(await d.eval("document.getElementById('roomDrawer').contains(document.activeElement)"), 'Focus is not inside the room panel');
    await shot('26-room-panel');
    await d.key('BACK', { gap: 900 });
    expect(await d.eval("document.getElementById('roomDrawer').classList.contains('hidden')"), 'Back did not close the room panel');
    bot.close();
    await home();
    if (await d.eval("document.getElementById('togetherToggle').checked")) { await pressOn('#togetherBar label.tick', { max: 30 }); await wait(1000); }
  }, { needs: ['iptv-browse'], after: leaveRoom });

  await scenario('watch-together-guest', async () => {
    // Someone else hosts; the TV joins with the room code typed with the remote and follows what they play.
    const host = (hostBot = new GuestBot(ROOM_LOCAL));
    const code = await host.create('Test host');
    note('host room code: ' + code);
    await home();
    await useLocalRoomServer();
    await dismissOverlays();
    if (await d.eval('Room.inRoom')) { await pressOn('#togetherBar label.tick', { max: 30 }); await wait(1200); } // leave the earlier room
    if (!(await d.eval("document.getElementById('togetherToggle').checked"))) { await pressOn('#togetherBar label.tick', { max: 30 }); await wait(800); }
    await d.reach('#quickJoinCode', { max: 20 });
    await d.key('OK', { gap: 900 });
    await typeChecked('#quickJoinCode', code, { upper: true });
    await d.closeKeyboard();
    const typed = await d.eval("document.getElementById('quickJoinCode').value");
    expect(typed.toUpperCase() === code, `The room code box holds "${typed}" instead of "${code}"`);
    await d.reach('#quickJoin button[type="submit"]', { max: 10 });
    await d.key('OK', { gap: 1500 });
    await d.waitFor(`Room.code === ${JSON.stringify(code)}`, { timeout: 15000, what: 'the TV in the host\'s room' });
    expect(await host.next('members', 8000), 'The host was not told the TV joined');
    await closeLayers(); // the room panel opens on joining
    // The host plays a film: the TV opens it and follows.
    host.send({ type: 'source', source: { kind: 'media', url: `${FIX}/movie/tvtest/tvtest/101.mp4`, title: 'Film from the host' } });
    host.sync('play', 5, false);
    await waitScreen('player', 20000);
    await waitPlaying(30000);
    await shot('25b-tv-as-guest');
    host.sync('pause', 20, true);
    await d.waitFor("(() => { const v = document.querySelector('#s-player video'); return v && v.paused && Math.abs(v.currentTime - 20) < 2.5; })()", { timeout: 8000, what: 'the TV pausing at 0:20 with the host' });
    await wait(1000);
    host.sync('play', 30, false);
    const vstate = "(() => { const v = document.querySelector('#s-player video'); return v ? 'paused ' + v.paused + ', at ' + v.currentTime.toFixed(1) + ' s, ready ' + v.readyState : 'no video'; })()";
    try {
      await d.waitFor("(() => { const v = document.querySelector('#s-player video'); return v && !v.paused && v.currentTime >= 29 && v.currentTime < 45; })()", { timeout: 12000, what: 'the TV playing from 0:30 with the host' });
    } catch (e) { throw new Error(e.message + ' — video: ' + (await d.eval(vstate))); }
    note('the TV followed the host: play, pause at 0:20, play from 0:30');
    host.close();
    await d.key('BACK', { gap: 1200 });
  }, { needs: ['continue-without-account'], after: async () => { try { hostBot?.close(); } catch {} await leaveRoom(); } });

  await scenario('iptv-big-playlist', async () => {
    // A playlist the size of a real provider's (3,000 channels, 12,000 films): the IPTV screens must stay quick.
    await home();
    await pressOn('#profileBtn', { max: 30 });
    await waitScreen('settings');
    await pressOn('#setNav [data-sect="play"]', { max: 20 });
    await wait(600);
    await pressOn('[data-go="playlists"]', { max: 40 });
    await waitScreen('playlists');
    await pressOn('#s-playlists .seg [data-tab="xtream"]');
    const fill = async (name, text) => { const sel = `#accountForm input[name="${name}"]`; await d.reach(sel); await d.key('OK', { gap: 900 }); await typeChecked(sel, text); await d.closeKeyboard(); await d.key('BACK', { gap: 700 }); };
    await fill('name', 'Big');
    await fill('server', FIX);
    await fill('username', 'big');
    await fill('password', 'big');
    await pressOn('#accountForm button[type="submit"]');
    await d.waitFor("/added|أُضيفت|err/.test(document.getElementById('accountMsg').className + ' ' + document.getElementById('accountMsg').textContent)", { timeout: 30000, what: 'the playlist form to answer' }).catch(() => {});
    const msg = await d.eval("document.getElementById('accountMsg').textContent");
    expect(/added|أُضيفت/i.test(msg), 'The big playlist was not added: ' + msg);
    // Key timing: from each key reaching the page to focus landing on something new, and long blocked moments.
    await d.eval(`(() => { const w = window; w.__tvLat = []; w.__tvLong = 0; let t0 = 0;
      addEventListener('focusin', () => { const k = w.SahraTV?.lastKeyAt?.() || 0; if (k && k !== t0) { w.__tvLat.push(Date.now() - k); t0 = k; } }, true);
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__tvLong += e.duration; }).observe({ entryTypes: ['longtask'] }); } catch {}
      return true; })()`);
    await home();
    let t = Date.now();
    await pressOn('.card[data-pick="iptv"]');
    await waitScreen('iptv');
    // IPTV opens on the tab it was left on (here Movies from the earlier tests): time to the first cards of any kind.
    await d.waitFor("document.querySelectorAll('#tvBody .poster-card, #tvBody .channel-card').length > 0", { timeout: 60000, what: 'the first cards of the big playlist' });
    note(`IPTV of the big playlist showed its first cards ${Date.now() - t} ms after OK (tab ${await d.eval("document.querySelector('#tvTabs .active, #tvTabs [aria-selected=\"true\"]')?.dataset.tab || '?'")})`);
    await pressOn('#tvTabs [data-tab="home"]', { max: 30 });
    t = Date.now();
    await d.waitFor("document.querySelectorAll('#tvBody .row .poster-card, #tvBody .row .channel-card').length > 0", { timeout: 60000, what: 'the IPTV home rows of the big playlist' });
    note(`IPTV home of the big playlist showed rows ${Date.now() - t} ms after its tab was pressed`);
    await pressOn('#tvTabs [data-tab="movies"]', { max: 30 });
    await d.waitFor("!!document.querySelector('#tvBody .cat-chips .chip[data-id=\"2000\"]')", { timeout: 60000, what: 'the film categories of the big playlist' });
    // A category of 300 films (the list may open on Continue watching first).
    await pressOn('#tvBody .cat-chips .chip[data-id="2000"]', { max: 30 });
    t = Date.now();
    await d.waitFor("document.querySelectorAll('#tvBody .grid .poster-card').length > 5", { timeout: 60000, what: 'the films of the big playlist' });
    note(`Films list showed ${Date.now() - t} ms after the tab was pressed`);
    await wait(1500);
    const first = await d.eval("document.querySelectorAll('#tvBody .grid .poster-card').length");
    const withArt = await d.eval("[...document.querySelectorAll('#tvBody .grid .poster-img')].filter((n) => n.style.backgroundImage).length");
    note(`films drawn at first: ${first}, with their poster loaded: ${withArt}`);
    await shot('23b-big-playlist-films');
    // Down the list and across: focus moves, and more of the list is drawn as focus nears its end.
    await d.reach('#tvBody .grid .poster-card', { max: 20 });
    await d.eval('(() => { window.__tvLat = []; window.__tvLong = 0; return true; })()');
    for (let i = 0; i < 10; i++) await d.key('DOWN', { gap: 450 });
    for (let i = 0; i < 4; i++) await d.key('RIGHT', { gap: 450 });
    await wait(800);
    const after = await d.eval("document.querySelectorAll('#tvBody .grid .poster-card').length");
    const lat = await d.eval('window.__tvLat');
    const long = Math.round(await d.eval('window.__tvLong'));
    const mem = await d.eval('performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null');
    const avg = lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null;
    note(`after 10 Down and 4 Right: films drawn ${after}; key to focus: average ${avg} ms, slowest ${lat.length ? Math.max(...lat) : '-'} ms over ${lat.length} moves; page blocked ${long} ms in total; script memory ${mem} MB`);
    await shot('23c-big-playlist-down');
    expect(lat.length >= 10, `Focus moved only ${lat.length} times for 14 presses in the big films list`);
    expect(after > first, 'Going down the big films list did not draw more of it');
  }, { needs: ['iptv-browse'] });

  await scenario('music', async () => {
    await home();
    await pressOn('.card[data-pick="music"]');
    await waitScreen('music');
    await wait(4000);
    await shot('27-music');
    note('covers: ' + JSON.stringify(await d.eval("(() => { const a = document.querySelector('#s-music .music-card .music-art'); if (!a) return null; const cs = getComputedStyle(a), r = a.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), bg: cs.backgroundImage.slice(0, 60), ar: cs.aspectRatio, card: Math.round(a.parentElement.getBoundingClientRect().height) }; })()")));
    const f = await focus();
    expect(f, 'Nothing focused in Music');
    // Search by remote, then the first song.
    const search = await d.eval("!!document.querySelector('#s-music input[type=search], #s-music .tv-search input')");
    if (search) {
      await d.reach('#s-music input[type=search], #s-music .tv-search input', { max: 20 });
      await d.key('OK', { gap: 900 }); await d.type('Fairuz'); await d.key('ENTER', { gap: 4000 });
      await d.closeKeyboard();
      await shot('28-music-search');
      note('after search, focus: ' + JSON.stringify(await focus()) + ', layer: ' + (await d.state()).layer);
      const songs = await d.eval("document.querySelectorAll('#s-music .song-row, #s-music .ms-card, #s-music .music-card').length");
      note('music results: ' + songs);
      if (songs) {
        await d.key('DOWN', { gap: 600 });
        note('Down from the search box went to: ' + JSON.stringify(await focus()));
        await d.reach('#s-music .song-row, #s-music .music-card, #s-music .ms-card', { max: 20 });
        await d.key('OK', { gap: 6000 });
        note('after OK on the first result, focus: ' + JSON.stringify(await focus()));
        const playing = await d.eval("Player.kind === 'music'");
        note('music playing: ' + playing);
        await shot('29-now-playing');
        if (playing) { await d.key('PLAY_PAUSE', { gap: 900 }); note('paused with Play/Pause: ' + (await d.eval('Player.adapter?.last?.paused'))); }
      }
    }
  }, { needs: ['continue-without-account'] });

  await scenario('youtube', async () => {
    await home();
    await pressOn('.card[data-pick="youtube"]');
    await waitScreen('youtube');
    await wait(5000);
    await shot('30-youtube');
    expect(await focus(), 'Nothing focused in YouTube');
    await reachAll('YouTube', { limit: 20 });
  }, { needs: ['continue-without-account'] });

  // Music and YouTube as they are since 1.6.0: their inner pages, menus and song and video screens, with the remote.
  const at = (sel) => d.eval(`!!document.activeElement && !!document.activeElement.closest(${JSON.stringify(sel)})`);
  const settledOn = (sel, what, timeout = 12000) => d.waitFor(`!!document.activeElement && !!document.activeElement.closest(${JSON.stringify(sel)})`, { timeout, what });
  await scenario('music-pages', async () => {
    await home();
    await pressOn('.card[data-pick="music"]');
    await waitScreen('music');
    try { await d.waitFor("document.querySelectorAll('#s-music .music-card, #s-music .song-row').length > 3", { timeout: 20000 }); } catch { throw new Skip('YouTube Music did not answer from here: not tested'); }
    await settledOn('.music-card, .song-row', 'the first focus on a cover or a song');
    // Down goes from row to row, never to a row's arrows.
    for (let i = 0; i < 4; i++) { await d.key('DOWN', { gap: 450 }); expect(!(await at('.row-nav')), 'Down stopped on a row\'s arrows'); }
    // An artist, album or playlist opens at its top; Back returns to its cover.
    if (await d.eval("!!document.querySelector('#s-music .music-card')")) {
      await d.reach('#s-music .music-card', { max: 25 });
      const card = await focus();
      await d.key('OK', { gap: 4500 });
      if ((await screen()) === 'music') {
        await shot('29a-music-page');
        const f = await focus();
        expect(f && f.rect[1] < 560, 'The page opened scrolled down, on: ' + JSON.stringify(f));
        await d.key('BACK', { gap: 2500 });
        note('back on: ' + (await focus())?.text?.slice(0, 40) + ' (left ' + card.text.slice(0, 40) + ')');
        expect((await focus())?.text === card.text, 'Back did not return to the cover');
      } else { note('the first cover plays a song'); await d.key('BACK', { gap: 1500 }); }
    }
    // The song screen: Play first, its last buttons on the screen, its tabs reachable.
    if (await d.eval("!!document.querySelector('#s-music .song-row')")) {
      await d.reach('#s-music .song-row', { max: 30 });
      await d.key('OK', { gap: 3500 });
      await waitScreen('player');
      await settledOn('.np-play', 'the focus on Play');
      await shot('29b-song');
      const low = await d.eval("Math.max(...[...document.querySelectorAll('.np-act, .np-big .btn')].filter((n) => n.getClientRects().length).map((n) => n.getBoundingClientRect().bottom))");
      expect(low <= 720, `The song screen's last buttons are under the edge (${low})`);
      await d.reach('.np-tabs button:nth-child(3)', { max: 20 });
      await d.key('OK', { gap: 3500 });
      await shot('29c-song-similar');
      await d.key('BACK', { gap: 1500 });
      await waitScreen('music');
      expect(await focus(), 'No focus after the song screen');
    }
  }, { needs: ['continue-without-account'] });

  await scenario('youtube-pages', async () => {
    await home();
    await pressOn('.card[data-pick="youtube"]');
    await waitScreen('youtube');
    try { await d.waitFor("document.querySelectorAll('#ytBody .yt-card-hit').length > 3", { timeout: 20000 }); } catch { throw new Skip('YouTube did not answer from here: not tested'); }
    await settledOn('.yt-card-hit', 'the first focus on a video');
    // The three dots: a menu that stays, holds the remote, and closes with Back.
    await d.reach('#ytBody .yt-more', { max: 12 });
    await d.key('OK', { gap: 1200 });
    expect(await d.eval("!!document.querySelector('.yt-video-menu')"), 'The three dots opened nothing');
    expect(await at('.yt-video-menu'), 'The menu does not hold the remote');
    await shot('30a-youtube-menu');
    await d.key('DOWN', { gap: 400 }); expect(await at('.yt-video-menu'), 'Down left the menu');
    await d.key('BACK', { gap: 900 });
    expect(!(await d.eval("!!document.querySelector('.yt-video-menu')")) && (await screen()) === 'youtube', 'Back did not close only the menu');
    // A video's page: starts on Full screen, Back returns to the video.
    await d.reach('#ytBody .yt-card-hit', { max: 12 });
    const video = await focus();
    await d.key('OK', { gap: 6000 });
    await waitScreen('player');
    await shot('30b-youtube-video');
    // The remote is on the page's buttons, not lost inside the video.
    await settledOn('.tv-full', 'the focus on Full screen');
    await d.key('RIGHT', { gap: 500 }); expect(await at('.ytw-speed'), 'Right did not go to the next button of the video');
    await d.key('LEFT', { gap: 500 });
    await d.waitFor("!document.querySelector('#s-player .yt-load')", { timeout: 25000 }).catch(() => note('YouTube\'s page was slow to come'));
    expect(await at('.tv-full'), 'The video took the remote when it came: ' + JSON.stringify(await focus()));
    for (let i = 0; i < 4 && (await screen()) === 'player'; i++) await d.key('BACK', { gap: 1800 });
    expect((await screen()) === 'youtube', 'Back did not return to YouTube');
    await wait(1200);
    note('back on: ' + (await focus())?.text?.slice(0, 40) + ' (left ' + video.text.slice(0, 40) + ')');
    expect((await focus())?.text === video.text, 'Back did not return to the video, but to: ' + (await focus())?.text);
    // Its places at the side, and Shorts.
    await d.eval("(document.querySelectorAll('#ytRail button')[1].focus(), true)");
    await d.key('OK', { gap: 5000 });
    if (await d.eval("!!document.querySelector('.yt-short-btn.down')")) {
      const no = () => d.eval('YouTube.shorts.at'); const a = await no();
      if (!(await at('.yt-short-side'))) await d.key('RIGHT', { gap: 700 });
      note('in Shorts, focus: ' + JSON.stringify(await focus()));
      await d.eval("(document.querySelector('.yt-short-btn.down').focus(), true)");
      await d.key('OK', { gap: 2500 }); const b = await no();
      expect(b === a + 1, `OK on the arrow did not go to the next short (${a} to ${b})`);
      await d.key('DOWN', { gap: 2500 }); expect((await no()) === b + 1, 'Down did not go to the next short');
      await shot('30c-youtube-shorts');
    } else note('no shorts from here');
    for (const [i, n] of [[2, 'subscriptions'], [3, 'history'], [4, 'library']]) { await d.eval(`(document.querySelectorAll('#ytRail button')[${i}].focus(), true)`); await d.key('OK', { gap: 2500 }); expect(await focus(), 'Nothing focused in ' + n); await shot('30d-youtube-' + n); }
  }, { needs: ['continue-without-account'] });

  await scenario('streaming-platforms', async () => {
    for (let i = 0; i < 3 && (await d.eval("document.getElementById('s-player').classList.contains('site-full')")); i++) await d.key('BACK', { gap: 1500 });
    await home();
    await pressOn('.card[data-pick="streaming"]');
    await waitScreen('streaming');
    await wait(1500);
    await shot('31-streaming');
    const tiles = await d.eval("[...document.querySelectorAll('#s-streaming .stream-tile, #s-streaming [data-platform]')].map((n) => n.dataset.platform || n.textContent.trim()).slice(0, 12)");
    note('platform tiles: ' + JSON.stringify(tiles));
    expect(tiles.length >= 4, 'The streaming platforms are not listed');
    // Open the first platform: its page opens in the TV app's web view; Back returns.
    await d.reach('#s-streaming .stream-tile, #s-streaming [data-platform]', { max: 10 });
    await d.key('OK', { gap: 8000 });
    await shot('32-platform-page');
    note('screen after opening a platform: ' + (await screen()));
    await d.key('BACK', { gap: 1500 });
    for (let i = 0; i < 4 && (await screen()) === 'player'; i++) await d.key('BACK', { gap: 1500 });
    expect((await screen()) === 'streaming', 'Back did not return to the platforms');
  }, { needs: ['continue-without-account'] });

  await scenario('any-link-and-files', async () => {
    await home();
    await pressOn('.card[data-pick="link"]');
    await waitScreen('link');
    await wait(1500);
    await shot('33-any-link');
    expect(await focus(), 'Nothing focused on Any link');
    await home();
    await pressOn('.card[data-pick="file"]');
    await waitScreen('file');
    await wait(800);
    await shot('34-video-file');
    expect(await focus(), 'Nothing focused on Video file (the drop zone must take focus)');
  }, { needs: ['continue-without-account'] });

  await scenario('layout-english', async () => {
    const found = await layoutSweep('en');
    expect(!found['auth-qr'] && !found['auth-username'], 'Text leaves its place on the sign-in screens: ' + JSON.stringify({ qr: found['auth-qr'], user: found['auth-username'] }));
  }, { needs: ['continue-without-account'] });

  await scenario('arabic-rtl', async () => {
    await home();
    // Settings > Look & language > Language: Android's list picker, then Save, all by remote.
    await pressOn('#profileBtn', { max: 30 });
    await waitScreen('settings');
    await pressOn('#setNav [data-sect="look"]', { max: 20 });
    await wait(600);
    await d.reach('#setLang', { max: 40 });
    await d.key('OK', { gap: 1200 });
    await shot('35a-language-picker');
    await d.key('DOWN', { gap: 500 }); await d.key('OK', { gap: 1000 });
    let lang = await d.eval("document.getElementById('setLang').value");
    note('language picked with the remote: ' + lang);
    if (lang !== 'ar') {
      note('the list picker did not change the language: setting it directly and reloading');
      await d.eval("(() => { const s = JSON.parse(localStorage.getItem('sahra.settings') || '{}'); s.lang = 'ar'; localStorage.setItem('sahra.settings', JSON.stringify(s)); return true; })()");
      await d.reload();
    } else {
      await pressOn('#saveSettings', { max: 40 });
      await wait(1500);
    }
    await home();
    await dismissOverlays();
    await wait(1200);
    const st = await d.state();
    expect(st.dir === 'rtl', 'Arabic did not switch the page to right-to-left');
    await d.reach('.card[data-pick="iptv"]');
    const a = (await focus()).rect;
    await d.key('LEFT');
    const b = (await focus()).rect;
    expect(b[0] < a[0], 'In Arabic, Left did not move focus to the card on the left');
    await shot('35-home-arabic');
    await pressOn('#profileBtn', { max: 30 });
    await waitScreen('settings');
    await shot('36-settings-arabic');

  }, { needs: ['continue-without-account'] });

  await scenario('layout-arabic', async () => {
    const found = await layoutSweep('ar');
    expect(!found['auth-qr'] && !found['auth-username'], 'Text leaves its place on the Arabic sign-in screens: ' + JSON.stringify({ qr: found['auth-qr'], user: found['auth-username'] }));
  }, { needs: ['arabic-rtl'] });

  await scenario('lifecycle', async () => {
    await d.launch();
    await waitScreen('menu', 30000);
    await dismissOverlays();
    await d.key('HOME', { gap: 2500 });
    await d.resume();
    await wait(1500);
    expect(!d.crashed(), 'The app crashed after Home and back');
    expect(await focus(), 'No focus after coming back from the TV home screen');
    // Back on the start screen leaves the app (to the TV home screen) without a loop.
    await d.key('BACK', { gap: 2000 });
    const top = d.sh('dumpsys activity activities | grep -m1 -E "topResumedActivity|mResumedActivity"');
    note('after Back on the start screen: ' + top.trim());
    expect(!top.includes(PKG), 'Back on the start screen did not leave the app');
    await d.resume();
  }, { needs: ['launch'], restarts: true });

  await scenario('start-times', async () => {
    const ms = (out) => Number((out.match(/TotalTime: (\d+)/) || [])[1] || 0);
    const cold = [], ready = [];
    for (let i = 0; i < 3; i++) {
      d.closeCdp();
      d.sh(`am force-stop ${PKG}`); await wait(1500);
      const t = Date.now();
      cold.push(ms(d.sh(`am start -W -n ${PKG}/app.sahra.watchtogether.MainActivity`)));
      await d.connect();
      await d.waitFor("document.getElementById('app')?.dataset.screen === 'menu' && !document.querySelector('#intro:not(.gone)') && !!SahraTV.state().focus", { timeout: 40000, every: 100, what: 'a start screen that answers the remote' });
      ready.push(Date.now() - t);
    }
    await dismissOverlays();
    await d.key('HOME', { gap: 2000 });
    const warm = ms(d.sh(`am start -W -n ${PKG}/app.sahra.watchtogether.MainActivity`));
    note(`cold start, first picture: ${cold.join(', ')} ms; cold start until the remote works (opening included): ${ready.join(', ')} ms; warm start: ${warm} ms`);
    await d.resume();
  }, { needs: ['launch'], restarts: true });

  await scenario('page-process-killed', async () => {
    // Android closes the process that draws web pages when a TV runs out of memory. The app must come back by itself.
    await home();
    await pressOn('#profileBtn', { max: 30 });
    await waitScreen('settings');
    const pid = d.pid();
    d.send('Page.crash').catch(() => {});
    await wait(3000);
    d.closeCdp();
    await wait(5000);
    expect(d.pid() === pid, `The app closed when its page's process ended (process ${pid}, now ${d.pid() || 'none'})`);
    expect(d.inFront(), 'The app is not in front after its page came back');
    await d.connect();
    // The start screen, or the film of the room the TV was in: the room is joined again by itself.
    await d.waitFor("['menu', 'player'].includes(document.getElementById('app')?.dataset.screen)", { timeout: 30000, what: 'a screen of the app' });
    if ((await screen()) !== 'menu') { note('back in its room, on: ' + (await screen())); await home(); }
    await d.waitFor('!!SahraTV.state().focus', { timeout: 20000, what: 'something to have the focus' });
    await shot('37-after-page-killed');
    await dismissOverlays();
    const a = JSON.stringify(await focus());
    const next = (await d.eval('document.dir')) === 'rtl' ? 'LEFT' : 'RIGHT';
    await d.key(next); await d.key(next);
    expect(JSON.stringify(await focus()) !== a, 'The remote does nothing after the page came back');
  }, { needs: ['continue-without-account'] });

  await scenario('sleep-and-wake', async () => {
    await home();
    for (let i = 0; i < 3; i++) {
      await d.key('KEYCODE_SLEEP', { gap: 3000 });
      await d.key('KEYCODE_WAKEUP', { gap: 2500 });
      if (!d.inFront()) { note('the TV woke on its own home screen'); await d.resume(); }
    }
    const a = JSON.stringify(await focus());
    expect(a !== 'null', 'Nothing has focus after the TV slept');
    await d.key('RIGHT', { gap: 600 });
    const b = JSON.stringify(await focus());
    await d.key('LEFT', { gap: 600 });
    expect(b !== a || JSON.stringify(await focus()) !== a, 'The first presses after the TV slept did nothing');
  }, { needs: ['continue-without-account'] });

  await scenario('no-network', async () => {
    const reachable = () => /1 (packets )?received/.test(d.sh('ping -c 1 -W 2 10.0.2.2'));
    const net = (on) => { d.sh(`cmd connectivity airplane-mode ${on ? 'disable' : 'enable'}; svc wifi ${on ? 'enable' : 'disable'}; svc data ${on ? 'enable' : 'disable'}; ip link set eth0 ${on ? 'up' : 'down'}`); };
    await home();
    await d.eval('(App.iptv && App.iptv.cache.clear(), App.goodCats = {}, App.tvRendered = false, true)');
    net(false);
    try {
      await wait(4000);
      if (reachable()) throw new Skip('This emulator\'s network could not be switched off: not tested here');
      await pressOn('.card[data-pick="iptv"]');
      await waitScreen('iptv');
      await d.waitFor("!!document.querySelector('.tv-failed button')", { timeout: 60000, what: 'the message that the playlist did not answer' });
      await shot('38-no-network');
      expect(await d.focusIs('.tv-failed button'), 'Try again does not have the focus: ' + JSON.stringify(await focus()));
    } finally { net(true); }
    for (let i = 0; i < 20 && !reachable(); i++) await wait(1500);
    expect(reachable(), 'The emulator\'s network did not come back');
    await d.key('OK', { gap: 1000 });
    await d.waitFor("document.querySelectorAll('#tvBody .poster-card, #tvBody .channel-card').length > 0", { timeout: 40000, what: 'the playlist after Try again' });
  }, { needs: ['iptv-browse'] });

  await scenario('long-walk', async () => {
    // Hundreds of presses all over the app: no crash, no ANR, focus never lost, memory does not keep growing.
    const pss = () => Number((d.sh(`dumpsys meminfo ${PKG}`, { timeout: 20000 }).match(/TOTAL(?: PSS)?:?\s+(\d+)/) || [])[1] || 0) / 1024;
    let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const keys = ['UP', 'DOWN', 'DOWN', 'LEFT', 'RIGHT', 'RIGHT', 'OK', 'BACK'].map((k) => ({ UP: 19, DOWN: 20, LEFT: 21, RIGHT: 22, OK: 23, BACK: 4 }[k]));
    const screens = ['iptv', 'settings', 'music', 'streaming', 'youtube', 'link', 'playlists', 'together'];
    await home();
    d.sh(`dumpsys gfxinfo ${PKG} reset`);
    const m0 = pss(), end = Date.now() + Number(process.env.TV_LONG || 150) * 1000;
    let n = 0, round = 0; const mem = [];
    // A question like "Remove this playlist?" is Android's own box, which stops the page and so the test's view of it: answered No here.
    await d.eval('(window.confirm = () => false, window.alert = () => {}, true)');
    while (Date.now() < end) {
      if (!d.inFront()) { await d.resume(); await wait(800); } // Back on the start screen leaves the app, as it should
      await d.eval(`(App.go('${screens[round % screens.length]}'), true)`);
      await wait(900);
      // Several keys in one command: as quick as a person holding the remote impatiently.
      const some = Array.from({ length: 14 }, () => keys[Math.floor(rnd() * keys.length)]);
      d.sh(`input keyevent ${some.join(' ')}`); n += some.length;
      await wait(1900);
      if (d.inFront()) {
        let s = await d.state();
        if (!s.focus && !s.videoMode) { await wait(2500); s = await d.state(); } // its content may still be loading
        if (!(await d.eval('document.hasFocus()'))) continue; // a website (Netflix) has the remote, not Sahra's page
        expect(s.focus || s.videoMode || !s.candidates, `Focus was lost on ${s.screen} (${s.layer}) after keys ${some.join(' ')}`);
      }
      if (++round % screens.length === 0) mem.push(Math.round(pss()));
    }
    const gfx = d.sh(`dumpsys gfxinfo ${PKG}`);
    const frames = (gfx.match(/Total frames rendered: (\d+)/) || [])[1], janky = (gfx.match(/Janky frames: ([^\n]+)/) || [])[1];
    note(`${n} presses; app memory ${Math.round(m0)} MB before, then after each round ${mem.join(', ')} MB; frames ${frames}, janky ${janky}`);
    expect(!d.crashed(), 'The app crashed');
    await home();
  }, { needs: ['continue-without-account'], minutes: 6 });

  // Last: on the Android TV emulator, leaving the MPEG-TS channel sometimes brings the whole emulator down (its
  // video decoder; the same steps pass on other runs), so nothing else waits behind it.
  await scenario('mpegts-m3u', async () => {
    await home();
    await pressOn('#profileBtn', { max: 30 });
    await waitScreen('settings');
    await pressOn('#setNav [data-sect="play"]', { max: 20 });
    await wait(600);
    await pressOn('[data-go="playlists"]', { max: 40 });
    await waitScreen('playlists');
    await pressOn('#s-playlists .seg [data-tab="m3u"]');
    const fill = async (name, text) => { const sel = `#accountForm input[name="${name}"]`; await d.reach(sel); await d.key('OK', { gap: 900 }); await typeChecked(sel, text); await d.closeKeyboard(); await d.key('BACK', { gap: 700 }); };
    await fill('name', 'Test M3'); // no u, y or z: the emulator's typing drops them
    await fill('m3u', `${FIX}/get.php`); // the same M3U playlist at an address without u, y or z
    note('form before adding: ' + JSON.stringify(await d.eval("(() => { const f = document.getElementById('accountForm'); return { name: f.name.value, m3u: f.m3u.value, m3uShown: !f.querySelector('.m3u-only').classList.contains('hidden') }; })()")));
    await pressOn('#accountForm button[type="submit"]');
    await d.waitFor("/added|أُضيفت|err/.test(document.getElementById('accountMsg').className + ' ' + document.getElementById('accountMsg').textContent)", { timeout: 25000, what: 'the playlist form to answer' }).catch(() => {});
    const msg = await d.eval("document.getElementById('accountMsg').textContent");
    note('playlist form says: ' + msg);
    await shot('23a-m3u-added');
    expect(/added|أُضيفت/i.test(msg), 'The M3U playlist was not added: ' + msg);
    await home();
    await pressOn('.card[data-pick="iptv"]');
    await waitScreen('iptv');
    // Pick the M3U playlist in the playlist picker, then its MPEG-TS channel.
    await d.eval("(() => { const s = document.getElementById('accountSelect'); return s && [...s.options].map((o) => o.textContent).join('|'); })()").then((o) => note('playlists: ' + o));
    await d.reach('#accountSelect', { max: 30 });
    await d.key('OK', { gap: 1200 });
    await shot('23-playlist-picker');
    // Android's own list: Down to the second playlist and OK.
    await d.key('DOWN', { gap: 500 }); await d.key('OK', { gap: 2000 });
    await pressOn('#tvTabs [data-tab="live"]', { max: 30 });
    await d.waitFor("!!document.querySelector('#tvBody .channel-card[title=\"Sahra Test MPEG-TS\"]')", { timeout: 20000, what: 'the MPEG-TS channel' });
    await d.reach('#tvBody .channel-card[title="Sahra Test MPEG-TS"]', { max: 30 });
    await d.key('OK', { gap: 1500 });
    await waitScreen('player');
    await waitPlaying(40000);
    await shot('24-mpegts-playing');
    await d.key('BACK', { gap: 1200 });
  }, { needs: ['iptv-browse'] });

  // The very last: the moving picture made for it brings the Android 14 emulator itself down some time later.
  await scenario('website-full-screen', async () => {
    await home();
    await pressOn('.card[data-pick="youtube"]');
    await waitScreen('youtube');
    try { await d.waitFor("document.querySelectorAll('#ytBody .yt-card-hit').length > 3", { timeout: 20000 }); } catch { throw new Skip('YouTube did not answer from here: not tested'); }
    await d.reach('#ytBody .yt-card-hit', { max: 12 });
    await d.key('OK', { gap: 6000 });
    await waitScreen('player');
    await settledOn('.tv-full', 'the focus on Full screen');
    await d.waitFor("!document.querySelector('#s-player .yt-load')", { timeout: 25000 }).catch(() => {});
    // YouTube asks test computers to sign in ("not a bot"), so its video never plays here. A moving picture of our own takes
    // its place in the same view: what is tried is Sahra's part, full screen, OK and Back.
    const put = await d.site(/youtube|chrome-error/, `(() => { const E = (t, o, ...k) => { const n = Object.assign(document.createElement(t), o); n.append(...k); return n; };
      const v = E('video', { muted: true, playsInline: true }), b = E('button', { className: 'ytp-fullscreen-button', textContent: 'F' }); v.style.cssText = 'width:100%;height:100%'; b.style.cssText = 'position:absolute;right:0;bottom:0';
      const p = E('div', { id: 'movie_player', tabIndex: -1 }, v, b); p.style.cssText = 'position:fixed;inset:0;background:#000;z-index:2147483647'; document.getElementById('movie_player')?.removeAttribute('id'); document.querySelectorAll('video, .ytp-fullscreen-button').forEach((n) => n.remove()); document.body.append(p);
      const c = E('canvas', { width: 640, height: 360 }), x = c.getContext('2d'); let n = 0; setInterval(() => { n++; x.fillStyle = 'hsl(' + (n * 4 % 360) + ',80%,45%)'; x.fillRect(0, 0, 640, 360); x.fillStyle = '#fff'; x.font = '90px sans-serif'; x.fillText('PLAY ' + n, 90, 210); }, 60);
      v.srcObject = c.captureStream(15); v.play(); b.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : p.requestFullscreen()); return location.protocol; })()`).catch((e) => { note('no stand-in picture: ' + e.message.slice(0, 160)); return null; });
    if (put) {
      const look = async () => JSON.parse(await d.site(/youtube|chrome-error/, "JSON.stringify((() => { const v = document.querySelector('video'); return { paused: v.paused, t: v.currentTime, full: !!document.fullscreenElement }; })())"));
      await wait(1500);
      await d.key('OK', { gap: 3500 });
      const a = await look(); await shot('30b-youtube-full');
      expect(a.full && !a.paused, 'Full screen did not open with the picture playing: ' + JSON.stringify(a));
      await d.key('OK', { gap: 1500 }); const b = await look(); expect(b.full && b.paused, 'OK in full screen did not pause: ' + JSON.stringify(b));
      await d.key('OK', { gap: 1500 }); const c = await look(); expect(c.full && !c.paused, 'OK again did not play: ' + JSON.stringify(c));
      // Whether other keys reach the site itself in full screen (websites with controls of their own need them).
      await d.site(/youtube|chrome-error/, "(window.__keys = [], addEventListener('keydown', (e) => __keys.push(e.key), true), 1)"); await d.key('UP', { gap: 500 }); await d.key('DOWN', { gap: 700 });
      const got = await d.site(/youtube|chrome-error/, 'JSON.stringify(window.__keys)');
      note('keys the site got in full screen: ' + got);
      expect(/ArrowUp/.test(got) && /ArrowDown/.test(got), 'A website in full screen does not get the remote\'s keys: ' + got);
      await d.key('BACK', { gap: 2500 });
      expect((await screen()) === 'player', 'Back from full screen left the video');
      expect(await at('.tv-full'), 'After full screen the focus is not on its button: ' + JSON.stringify(await focus()));
      await d.key('PLAY_PAUSE', { gap: 1500 }); expect((await look()).paused, 'The Play/Pause key did not pause the video beside its page');
      note('full screen, OK, Back and Play/Pause tried with a picture of our own');
    }
    else throw new Skip('The website\'s view could not be prepared: not tested');
    for (let i = 0; i < 4 && (await screen()) === 'player'; i++) await d.key('BACK', { gap: 1800 });
  }, { needs: ['continue-without-account'] });

  writeReport(env);
  process.exit(results.some((r) => r.status === 'fail') ? 1 : 0);
})().catch((e) => { console.error(e); try { writeReport({}); } catch {} process.exit(2); });

// The whole run stops after 40 minutes, with the report of what ran.
setTimeout(() => { console.log('The TV tests took more than 40 minutes: stopping with the results so far'); try { writeReport({}); } catch {} process.exit(3); }, 40 * 60000).unref();

function writeReport(env) {
  if (writeReport.done) return;
  writeReport.done = true;
  const pass = results.filter((r) => r.status === 'pass').length;
  const fail = results.filter((r) => r.status === 'fail').length;
  const skip = results.filter((r) => r.status === 'skip').length;
  const report = { label: LABEL, when: new Date().toISOString(), device: env, pkg: PKG, total: results.length, pass, fail, skip, results };
  fs.writeFileSync(path.join(OUT, `report-${LABEL}.json`), JSON.stringify(report, null, 2));
  const md = [`# Sahra TV remote tests (${LABEL})`, '', `Device: ${env.model || '?'}, Android ${env.android} (API ${env.sdk}), ${env.size}, ${env.density}, WebView ${env.webview}, app ${env.app}`, '',
    `**${results.length} scenarios: ${pass} passed, ${fail} failed, ${skip} skipped.**`, '', '| Scenario | Result | Time | Keys | Notes |', '|---|---|---|---|---|',
    ...results.map((r) => `| ${r.name} | ${r.status.toUpperCase()}${r.error ? ': ' + r.error.replace(/\|/g, '/').slice(0, 300) : ''} | ${(r.ms / 1000).toFixed(1)} s | ${r.keys.length} | ${r.notes.join('; ').replace(/\|/g, '/').slice(0, 400)} |`)].join('\n');
  fs.writeFileSync(path.join(OUT, `report-${LABEL}.md`), md + '\n');
  console.log('\n' + md);
}
