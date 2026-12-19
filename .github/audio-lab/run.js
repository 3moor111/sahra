// Temporary (audio lab): plays test songs in the Sahra test app on an Android emulator and checks the five
// music problems Omar reported: a far skip, a song change (screen on and off), a phone call, sound, and
// that Android's audio focus stays with Sahra. The page is driven through Chrome's debugging port.
// Writes out/report.md (readable) and out/results.json, plus the raw Android dumps for each step.
const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const OUT = path.resolve(process.argv[2] || 'out');
const SONGS = path.resolve(process.argv[3] || 'songs');
const PKG = 'app.sahra.watchtogether.test';
const PORT = 8099;
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c, quiet) => { try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', quiet ? 'ignore' : 'pipe'], timeout: 60000 }).trim(); } catch (e) { return String(e.stdout || '') + String(e.stderr || ''); } };
const report = [];
const results = {};
const save = (name, text) => fs.writeFileSync(path.join(OUT, name), text);
const say = (s) => { console.log(s); report.push(s); save('report.md', report.join('\n') + '\n'); };

// ---------- Chrome DevTools Protocol, to run code in Sahra's page ----------
let ws, seq = 0;
const waiting = new Map();
async function connect() {
  for (let i = 0; i < 60; i++) {
    const socks = sh('adb shell cat /proc/net/unix', true).split('\n').map((l) => /@(webview_devtools_remote_\d+)/.exec(l)?.[1]).filter(Boolean);
    if (socks.length) {
      sh(`adb forward tcp:9222 localabstract:${socks[socks.length - 1]}`);
      try {
        const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
        const page = list.find((p) => /^http:\/\/localhost/.test(p.url) && p.type === 'page');
        if (page) {
          ws = new WebSocket(page.webSocketDebuggerUrl);
          await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
          ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); } };
          return page.url;
        }
      } catch {}
    }
    await sleep(2000);
  }
  throw new Error('No Sahra page to debug');
}
function cdp(method, params = {}) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((r) => { waiting.set(id, r); setTimeout(() => { if (waiting.has(id)) { waiting.delete(id); r({ error: 'timeout' }); } }, 8000); });
}
async function js(expr) {
  const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.error || r.result?.exceptionDetails) return { error: JSON.stringify(r.error || r.result.exceptionDetails).slice(0, 400) };
  return r.result?.result?.value;
}

// ---------- What the page and Android say ----------
const PROBE = `(() => {
  const a = Player.adapter instanceof MusicAdapter ? Player.adapter : null; const e = a?.engine;
  const o = { at: Date.now(), id: a?.src?.videoId || null, time: +(a?.last?.time || 0).toFixed(2), paused: a?.last?.paused, dur: a?.last?.duration, engine: e?.constructor?.name || null, wantPlay: a?.wantPlay };
  if (e?.ctx) {
    o.ctx = e.ctx.state; o.ctxTime = +e.ctx.currentTime.toFixed(2);
    const el = e.activeEl?.(); if (el) { o.elTime = +el.currentTime.toFixed(2); o.elPaused = el.paused; o.elReady = el.readyState; o.elErr = el.error?.code || 0; }
    if (!e.__an && e.duckGain) { e.__an = e.ctx.createAnalyser(); e.__an.fftSize = 2048; e.duckGain.connect(e.__an); }
    if (e.__an) { const b = new Float32Array(2048); e.__an.getFloatTimeDomainData(b); let s = 0; for (const x of b) s += x * x; o.rms = +Math.sqrt(s / b.length).toFixed(4); }
  }
  if (e?.native) o.nat = e.lastNative || null;
  return o; })()`;
const probe = () => js(PROBE);
async function watch(sec, step = 1000) { const out = []; for (let i = 0; i <= sec * 1000 / step; i++) { out.push(await probe()); await sleep(step); } return out; }
const advancing = (s) => { const a = s[0], b = s[s.length - 1]; const secs = (b.at - a.at) / 1000; return a.id === b.id && !b.paused && b.time - a.time > secs * 0.6; };
const silentWeb = (s) => s.some((p) => p.rms !== undefined) && s.every((p) => p.rms === undefined || p.rms < 0.005);
let uid = '';
function focus(tag) {
  const d = sh('adb shell dumpsys audio');
  save(`dumpsys-audio-${tag}.txt`, d);
  const lines = d.split('\n');
  const st = lines.findIndex((l) => /Audio Focus stack entries/.test(l));
  const stack = st >= 0 ? lines.slice(st + 1, st + 8).filter((l) => /pack:|source:/.test(l)).map((l) => l.trim()) : [];
  const ours = stack.filter((l) => l.includes(PKG));
  const cmds = lines.filter((l) => /(requestAudioFocus|abandonAudioFocus|dispatching|focus loss|AUDIOFOCUS)/i.test(l) && (l.includes(PKG) || (uid && l.includes(uid)))).slice(-30);
  const players = lines.filter((l) => /AudioPlaybackConfiguration|piid:/.test(l) && uid && l.includes(uid)).slice(-12).map((l) => l.trim());
  return { stack, holds: ours.length > 0, top: stack.length ? stack[stack.length - 1].includes(PKG) : false, cmds, players };
}
const events = () => js('JSON.stringify((window.__lab && __lab.events) || [])').then((s) => { try { return JSON.parse(s); } catch { return []; } });

/** Crashes and fatal errors in Android's log (the app, its web view, the player), for the report. */
function crashes() {
  try {
    const t = fs.readFileSync(path.join(OUT, 'logcat.txt'), 'utf8').split('\n');
    const out = [];
    t.forEach((l, i) => { if (/FATAL EXCEPTION|AndroidRuntime: |Renderer process (crashed|was killed)|ANR in|Process .* has died|Fatal signal/.test(l)) out.push(t.slice(i, i + 6).join(' / ').slice(0, 600)); });
    const player = t.filter((l) => / I\/Sahra|ExoPlayerImplInternal|Uncaught|AudioTrack.*(error|dead)/.test(l)).slice(-30).map((l) => l.slice(0, 260));
    return { crash: out.slice(0, 6), player };
  } catch { return { crash: [], player: [] }; }
}
// The whole lab must finish: after 14 minutes it writes what it has and stops.
setTimeout(() => { say('\nLAB STOPPED after 14 minutes (something hung).'); const c = crashes(); say('Crashes: ' + (c.crash.join(' || ') || 'none')); say('Player log: ' + c.player.join(' || ')); process.exit(0); }, 14 * 60000).unref();

async function main() {
  // The test songs, served to the emulator (10.0.2.2 is this machine as the emulator sees it).
  const srvLog = path.join(OUT, 'server-requests.jsonl');
  const srv = spawn(process.execPath, [path.join(__dirname, 'server.js'), SONGS, String(PORT), srvLog], { stdio: 'inherit' });
  await sleep(800);
  const logcat = spawn('adb', ['logcat', '-v', 'time'], { stdio: ['ignore', fs.openSync(path.join(OUT, 'logcat.txt'), 'w'), 'ignore'] });

  const apk = fs.readdirSync('android/app/build/outputs/apk/debug').find((f) => f.endsWith('.apk'));
  say('# Sahra audio lab (Android emulator)');
  say('');
  say('Install: ' + sh(`adb install -r -g android/app/build/outputs/apk/debug/${apk}`).split('\n').pop());
  uid = (/uid:(\d+)/.exec(sh(`adb shell cmd package list packages -U ${PKG}`)) || [])[1] || '';
  sh(`adb shell pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, true);
  sh('adb shell settings put global stay_on_while_plugged_in 7', true);
  sh('adb shell input keyevent 224', true);
  sh(`adb shell monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`, true);
  await sleep(8000);
  const url = await connect();
  say(`Page: ${url}, app uid ${uid}, Android ${sh('adb shell getprop ro.build.version.release')}, WebView ${sh("adb shell dumpsys webviewupdate | grep -m1 'Current WebView package'")}`);
  for (let i = 0; i < 30 && (await js('typeof Music !== "undefined" && typeof Player !== "undefined" && !!document.body')) !== true; i++) await sleep(1000);
  await sleep(4000);

  // The songs come from the test server instead of YouTube; every 'video' event of the player is recorded.
  const setup = await js(`(() => {
    window.__lab = { events: [], n: 0 };
    const wire = MusicAdapter.prototype.wireEngine;
    MusicAdapter.prototype.wireEngine = function (engine) {
      engine.on('video', (d) => __lab.events.push({ t: Date.now(), id: this.src?.videoId, ev: d.event, time: +(d.time || 0).toFixed(2), paused: d.paused, reason: d.reason }));
      return wire.call(this, engine);
    };
    const sizes = ${JSON.stringify(Object.fromEntries(fs.readdirSync(SONGS).map((f) => [f, fs.statSync(path.join(SONGS, f)).size])))};
    const file = { labA: 'a.webm', labB: 'b.webm', labC: 'c.webm', labX: 'a.webm', m4aD: 'd.m4a' };
    window.sahra.audio = async (id) => {
      const n = ++__lab.n, m4a = id.startsWith('m4a');
      // chunked=1 + clen: read in pieces like YouTube's files (the Android player does; the web view ignores them).
      return { url: 'http://10.0.2.2:${PORT}/s/' + id + (m4a ? '.m4a' : '.webm') + '?n=' + n + '&chunked=1&clen=' + sizes[file[id.slice(0, 4)]], itag: m4a ? 140 : 251, mimeType: m4a ? 'audio/mp4' : 'audio/webm; codecs="opus"', bitrate: 128000, duration: 200, size: 0, loudnessDb: -1, opus: !m4a, hlsUrl: null, client: 'lab' };
    };
    AudioStreams.map.clear();
    YTM.lyrics = async () => null; // no network for lyrics in the lab
    settings.set({ musicVideo: false, audioXfade: 0 });
    return 'ok';
  })()`);
  say('Setup: ' + JSON.stringify(setup));
  const song = (id, title) => ({ videoId: id, title, artist: 'Lab', duration: '3:20', art: '' });
  const list = JSON.stringify([song('labA0001', 'Song A'), song('labB0001', 'Song B'), song('labC0001', 'Song C'), song('m4aD0001', 'Song D (AAC)')]);

  // 1. Plays, with sound, and Sahra holds Android's audio focus.
  say('\n## 1. Song plays with sound, audio focus');
  await js(`Music.play(${list}, 0, { keep: true })`);
  await sleep(6000);
  let s = await watch(5);
  const f1 = focus('1-playing');
  results.play = { samples: s, focus: f1 };
  say(`Engine ${s[0].engine}; time ${s[0].time} -> ${s[s.length - 1].time}; playing: ${advancing(s)}; signal (web only): ${s.map((p) => p.rms).filter((x) => x !== undefined).join(', ') || 'n/a'}`);
  say(`Audio focus held by Sahra: ${f1.holds} (top of stack: ${f1.top})`);
  say('Focus stack: ' + (f1.stack.join(' | ') || '(empty)'));

  // 2. A far skip (to 200 of 200+ s): it must go on playing.
  say('\n## 2. Far skip');
  const dur = s[s.length - 1].dur || 200;
  await js(`Player.adapter.seekTo(${Math.round(dur * 0.85)})`);
  await sleep(4000);
  s = await watch(6);
  results.seekFar = { target: Math.round(dur * 0.85), samples: s };
  say(`Skip to ${Math.round(dur * 0.85)} s of ${Math.round(dur)}: now ${s[s.length - 1].time} s, playing: ${advancing(s)}`);
  const reqs = fs.readFileSync(srvLog, 'utf8').trim().split('\n').slice(-5).map((l) => { try { const o = JSON.parse(l); return `${o.id} n=${o.n} ${o.range || '(whole)'} -> ${o.status}`; } catch { return ''; } });
  say('Last requests to the song server: ' + reqs.join(' | '));
  await js('Player.adapter.seekTo(20)');
  await sleep(4000);
  s = await watch(4);
  say(`Back to 20 s: now ${s[s.length - 1].time} s, playing: ${advancing(s)}`);
  results.seekBack = { samples: s };

  // 2b. A far skip right after the song starts (nothing of the far part is loaded yet).
  await js(`Music.play(${JSON.stringify([song('labC0001', 'Song C'), song('labB0001', 'Song B')])}, 0, { keep: true })`);
  await sleep(2500);
  await js(`Player.adapter.seekTo(160)`);
  await sleep(5000);
  s = await watch(5);
  results.seekEarly = { samples: s };
  say(`Skip to 160 s 2.5 s after the start: now ${s[s.length - 1].time} s, playing: ${advancing(s) && s[s.length - 1].time > 160}`);

  // 3. A far skip on an address that ran out (the server answers 403 past 1 MB, like YouTube can).
  say('\n## 3. Far skip on an address that ran out');
  await js(`Music.play(${JSON.stringify([song('labX0001', 'Song X (address runs out)'), song('labB0001', 'Song B')])}, 0, { keep: true })`);
  await sleep(2500);
  await js('Player.adapter.seekTo(150)');
  await sleep(12000);
  s = await watch(5);
  results.seekExpired = { samples: s };
  say(`After skip to 150 s: now ${s[s.length - 1].time} s on ${s[s.length - 1].id}, playing: ${advancing(s) && s[s.length - 1].time > 150}`);

  // 4. The song ends and the next one starts by itself (screen on), with no pause in between.
  say('\n## 4. Next song by itself (screen on)');
  await js(`Music.play(${list}, 0, { keep: true })`);
  await sleep(6000);
  let ev0 = (await events()).length;
  let d = (await probe()).dur || 200;
  await js(`Player.adapter.seekTo(${Math.max(1, d - 5)})`);
  const fBefore = focus('4-before');
  await sleep(12000);
  s = await watch(5);
  let ev = (await events()).slice(ev0);
  const f4 = focus('4-after');
  results.next = { samples: s, events: ev, focusBefore: fBefore, focusAfter: f4 };
  say(`Now on ${s[s.length - 1].id} at ${s[s.length - 1].time} s, playing: ${advancing(s)}`);
  say('Player events: ' + (ev.map((e) => `${e.id}:${e.ev}@${e.time}${e.reason ? '(' + e.reason + ')' : ''}`).join(', ') || 'none'));
  say('Focus commands (last): ' + (f4.cmds.slice(-8).join(' || ') || 'none seen'));

  // 5. A phone call in the middle of a song: the song pauses, and after the call the sound comes back.
  say('\n## 5. Phone call');
  s = await watch(2);
  say(`Before the call: ${s[s.length - 1].id} at ${s[s.length - 1].time} s, playing: ${advancing(s)}`);
  ev0 = (await events()).length;
  sh('adb emu gsm call 5551234');
  await sleep(4000);
  const ring = await watch(2);
  sh('adb emu gsm accept 5551234');
  await sleep(5000);
  const inCall = await watch(2);
  const fCall = focus('5-in-call');
  sh('adb emu gsm cancel 5551234');
  await sleep(4000);
  const after = await watch(8);
  ev = (await events()).slice(ev0);
  const fAfter = focus('5-after-call');
  results.call = { ring, inCall, after, events: ev, focusInCall: fCall, focusAfter: fAfter };
  const lastOf = (x) => x[x.length - 1];
  say(`Ringing: time ${ring[0].time} -> ${lastOf(ring).time}, paused ${lastOf(ring).paused}${lastOf(ring).nat ? ', native ' + JSON.stringify(lastOf(ring).nat) : ''}`);
  say(`In the call: time ${inCall[0].time} -> ${lastOf(inCall).time}, paused ${lastOf(inCall).paused}`);
  say(`After the call: time ${after[0].time} -> ${lastOf(after).time}, playing: ${advancing(after)}; audio clock (web) ${after[0].ctxTime ?? 'n/a'} -> ${lastOf(after).ctxTime ?? 'n/a'} (${lastOf(after).ctx ?? ''}); signal ${after.map((p) => p.rms).filter((x) => x !== undefined).join(', ') || 'n/a'}`);
  say('Player events: ' + (ev.map((e) => `${e.ev}@${e.time}${e.reason ? '(' + e.reason + ')' : ''}`).join(', ') || 'none'));
  say('Focus stack in the call: ' + (fCall.stack.join(' | ') || '(empty)'));

  // 7. An AAC song (the other kind YouTube sends) plays too.
  say('\n## 7. AAC song');
  await js(`Music.jump(3)`);
  await sleep(6000);
  s = await watch(4);
  results.aac = { samples: s };
  say(`${s[s.length - 1].id} at ${s[s.length - 1].time} s, playing: ${advancing(s)}; last state ${JSON.stringify(s[s.length - 1])}`);

  // 6. The next song with the screen off (like the phone locked in the car).
  say('\n## 6. Next song by itself (screen off)');
  await js('Music.jump(1)');
  await sleep(6000);
  ev0 = (await events()).length;
  d = (await probe()).dur || 200;
  await js(`Player.adapter.seekTo(${Math.max(1, d - 5)})`);
  await sleep(500);
  sh('adb shell input keyevent 223');
  await sleep(14000);
  s = await watch(5);
  ev = (await events()).slice(ev0);
  results.nextScreenOff = { samples: s, events: ev };
  say(`Screen off: now on ${s[s.length - 1].id} at ${s[s.length - 1].time} s, playing: ${advancing(s)}`);
  say('Player events: ' + (ev.map((e) => `${e.id}:${e.ev}@${e.time}${e.reason ? '(' + e.reason + ')' : ''}`).join(', ') || 'none'));
  sh('adb shell input keyevent 224');
  await sleep(1500);

  // 9. Pause, play and repeat one (the app's own buttons).
  say('\n## 9. Pause, play, repeat one');
  await js(`Music.play(${list}, 0, { keep: true })`);
  await sleep(5000);
  await js('Player.adapter.toggle()');
  await sleep(1500);
  let ps = await watch(3);
  const pausedOk = ps[ps.length - 1].paused === true && Math.abs(ps[ps.length - 1].time - ps[0].time) < 0.3;
  await js('Player.adapter.toggle()');
  await sleep(1500);
  ps = await watch(3);
  say(`Pause holds: ${pausedOk}; play again: ${advancing(ps)}`);
  await js(`(() => { Music.repeat = 'one'; Player.adapter.engine.refreshNext?.(); return 1; })()`);
  await sleep(1500);
  d = (await probe()).dur || 200;
  await js(`Player.adapter.seekTo(${Math.max(1, d - 3)})`);
  await sleep(9000);
  ps = await watch(3);
  say(`Repeat one: now ${ps[ps.length - 1].id} at ${ps[ps.length - 1].time} s, playing: ${advancing(ps)} (same song from the start: ${ps[ps.length - 1].id === 'labA0001' && ps[ps.length - 1].time < 15})`);
  await js(`(() => { Music.repeat = 'off'; Player.adapter.engine.refreshNext?.(); return 1; })()`);

  // 8. Drag to reorder in Up next: a song from far down dragged to the very top (and one to the very bottom),
  // with real touches; the list has to scroll by itself while the finger waits at the edge.
  say('\n## 8. Drag to reorder (touch)');
  const many = JSON.stringify(Array.from({ length: 30 }, (_, i) => song('labA' + String(i).padStart(4, '0'), 'Song ' + (i + 1))));
  await js(`Music.play(${many}, 0, { keep: true })`);
  await sleep(3000);
  // The "What's new" window of a new version covers the screen on first start: closed first, as a person would.
  await js(`(() => { document.querySelectorAll('.wn-back, .modal-back').forEach((x) => { x.querySelector('button')?.click(); x.remove(); }); return 1; })()`);
  await js(`(() => { App.go('player'); const a = Player.adapter; a.setPanelOpen(true); a.showTab('next'); return 1; })()`);
  await sleep(2000);
  const touch = (type, x, y) => cdp('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  async function drag(rowIdx, toEdge) {
    const g = await js(`(() => { const p = Player.adapter.panel; const h = p.querySelectorAll('.np-queue li .drag-handle')[${rowIdx}]; if (!h) return null;
      h.scrollIntoView({ block: 'center' }); const r = h.getBoundingClientRect(), pr = p.getBoundingClientRect();
      const li = h.closest('li'); return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: pr.top, bottom: pr.bottom, li: [...li.parentElement.children].indexOf(li) }; })()`);
    if (!g || g.error) return { error: 'no handle', g };
    await sleep(400);
    const g2 = await js(`(() => { const h = Player.adapter.panel.querySelectorAll('.np-queue li .drag-handle')[${rowIdx}]; const r = h.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const target = toEdge === 'top' ? g.top + 12 : g.bottom - 12;
    await js(`(() => { window.__drag = []; const at = document.elementFromPoint(${g2.x}, ${g2.y}); __drag.push('hit ' + (at ? at.tagName + '.' + at.className : 'none'));
      for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture', 'touchstart', 'touchend', 'touchcancel'])
        if (!window['__dl_' + t]) { window['__dl_' + t] = 1; document.addEventListener(t, (e) => { if (__drag.length < 60) __drag.push(t + ' ' + Math.round(e.clientY ?? e.touches?.[0]?.clientY ?? -1) + ' ' + (e.target.className?.baseVal ?? e.target.className ?? '')); }, true); }
      return 1; })()`);
    await touch('touchStart', g2.x, g2.y);
    for (let i = 1; i <= 12; i++) { await touch('touchMove', g2.x, g2.y + (target - g2.y) * i / 12); await sleep(30); }
    await sleep(3500); // the finger waits at the edge
    await touch('touchEnd', g2.x, target);
    await sleep(800);
    const log = await js('JSON.stringify(window.__drag || [])');
    say('  drag events: ' + String(log).slice(0, 900));
    return { from: rowIdx, li: g.li };
  }
  const order = () => js('Music.queue.map((x) => x.title)');
  const before = await order();
  const up = await drag(25, 'top');
  const afterUp = await order();
  const movedTitle = before[up.li ?? 26];
  const upPos = afterUp.indexOf(movedTitle);
  say(`Dragged "${movedTitle}" (place ${(up.li ?? 26) + 1}) up to the top edge and held: now at place ${upPos + 1} of ${afterUp.length} ${upPos <= 1 ? '(top)' : ''} ${up.error ? up.error : ''}`);
  await js(`Player.adapter.showTab('next')`);
  await sleep(800);
  const beforeDown = await order();
  const down = await drag(2, 'bottom');
  const afterDown = await order();
  const downTitle = beforeDown[down.li ?? 3];
  const downPos = afterDown.indexOf(downTitle);
  say(`Dragged "${downTitle}" (place ${(down.li ?? 3) + 1}) down to the bottom edge and held: now at place ${downPos + 1} of ${afterDown.length} ${downPos >= afterDown.length - 2 ? '(bottom)' : ''} ${down.error ? down.error : ''}`);
  results.drag = { upPos, downPos, n: afterDown.length };
  sh(`adb exec-out screencap -p > ${path.join(OUT, 'drag.png')}`);

  const c = crashes();
  say('\nCrashes in Android\'s log: ' + (c.crash.join(' || ') || 'none'));
  say('Player and page log: ' + c.player.join(' || ').slice(0, 3000));
  const diag = await js('window.sahra.diagText ? window.sahra.diagText() : ""');
  say('Sahra problem log (last lines): ' + String(diag || '').trim().split('\n').slice(-25).join(' | ').slice(0, 2500));
  save('sahra-diag.txt', String(diag || ''));
  sh(`adb exec-out screencap -p > ${path.join(OUT, 'screen.png')}`);
  save('report.md', report.join('\n') + '\n');
  save('results.json', JSON.stringify(results, null, 1));
  logcat.kill(); srv.kill();
  process.exit(0);
}
main().catch((e) => { say('LAB ERROR ' + (e.stack || e)); save('report.md', report.join('\n') + '\n'); process.exit(0); });
