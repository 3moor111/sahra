// A song that goes quiet in sound-only mode (AudioEngine in renderer/player.js): in a car the signal drops all
// the time. A stuck or cut song is loaded again from the same second, a few times, before the embed player
// takes over.
const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'player.js'), 'utf8').replace(/\r\n/g, '\n');
const classSrc = (() => { const a = SRC.indexOf('class AudioEngine {'); return SRC.slice(a, SRC.indexOf('\nclass ', a + 10)); })();

class FakeAudio {
  constructor() { this.l = {}; this.currentTime = 0; this.paused = true; this.ended = false; this.readyState = 0; this.duration = NaN; this.isConnected = true; this.style = {}; this.src = ''; this.error = null; }
  addEventListener(e, f, o) { (this.l[e] = this.l[e] || []).push({ f, once: o && o.once }); }
  fire(e) { const list = this.l[e] || []; this.l[e] = list.filter((x) => !x.once); list.forEach((x) => x.f()); }
  load() {}
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
  getAttribute(k) { return this[k] || null; }
  removeAttribute(k) { this[k] = ''; }
}

function setup({ online = true } = {}) {
  const log = [], drops = [], gets = [], winL = {};
  let n = 0;
  const win = {
    sahra: { diag: (...p) => log.push(p.join(' ')) },
    addEventListener: (e, f) => { (winL[e] = winL[e] || []).push(f); },
    removeEventListener: (e, f) => { winL[e] = (winL[e] || []).filter((x) => x !== f); },
  };
  const nav = { onLine: online };
  const AudioStreams = { get: async (id) => { gets.push(id); return { url: `https://x.googlevideo.com/${id}/${++n}` }; }, drop: (id) => drops.push(id) };
  const el = () => new FakeAudio();
  const AudioEngine = new Function('el', 'AudioStreams', 'window', 'navigator', 'AUDIO_EQ_PRESETS', 'AUDIO_EQ_FREQS', 't', 'toast', 'Sheet', 'settings', 'Music',
    classSrc + '\nreturn AudioEngine;')(el, AudioStreams, win, nav, { Flat: [] }, [], (k) => k, () => {}, {}, {}, {});
  const events = [];
  return { AudioEngine, log, drops, gets, nav, events, online: () => (winL.online || []).slice().forEach((f) => f()), listen: (eng) => eng.on('video', (d) => events.push(d.event)) };
}

const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };

/** The current element got its stream: metadata in, playing from the second it was asked for. */
function started(eng) {
  const a = eng.cur;
  a.duration = 240; a.readyState = 4;
  a.fire('loadedmetadata');
  a.paused = false;
  return a;
}

/** The song stops to wait for data and never goes on. */
function stuck(a) { a.readyState = 2; a.fire('waiting'); }

test('a stuck song is loaded again from the same second, keeping its address the first time', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const s = setup();
  const eng = new s.AudioEngine({ append() {} }, 'song1');
  s.listen(eng);
  await flush();
  let a = started(eng);
  a.currentTime = 95;
  stuck(a);
  mock.timers.tick(9000);
  assert.equal(s.gets.length, 1, 'waits a while first: most waits end by themselves');
  mock.timers.tick(1500);
  await flush();
  assert.equal(s.gets.length, 2, 'loaded again');
  assert.deepEqual(s.drops, [], 'the first stall keeps the address');
  a = started(eng);
  assert.equal(a.currentTime, 95, 'goes on from the same second, not from the start');
  assert.equal(a.paused, false);
  assert.ok(!s.events.includes('audio-failed'));
  assert.match(s.log.join('\n'), /music retry 1 stall song1 at 95/);
});

test('a song that keeps dropping gets five tries, waiting longer each time, then the embed takes over', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const s = setup();
  const eng = new s.AudioEngine({ append() {} }, 'song2');
  s.listen(eng);
  await flush();
  let a = started(eng);
  a.currentTime = 60;
  for (const wait of [0, 1500, 4000, 8000, 15000]) {
    a.error = { code: 2 };
    a.fire('error');
    if (wait) { mock.timers.tick(wait - 1); await flush(); assert.ok(eng.cur.src === a.src, `waits ${wait} ms`); }
    mock.timers.tick(1);
    await flush();
    a = started(eng);
    assert.equal(a.currentTime, 60);
  }
  assert.ok(!s.events.includes('audio-failed'));
  a.error = { code: 2 };
  a.fire('error');
  await flush();
  assert.deepEqual(s.events.filter((e) => e === 'audio-failed'), ['audio-failed'], 'after five tries');
  assert.equal(s.drops.length, 5, 'an error asks YouTube for a fresh address');
});

test('playing well for a while after a cut gives the next cut its tries afresh', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const s = setup();
  const eng = new s.AudioEngine({ append() {} }, 'song3');
  s.listen(eng);
  await flush();
  let a = started(eng);
  for (let round = 0; round < 8; round++) {
    a.currentTime = 10 + round * 40;
    a.fire('timeupdate');
    a.error = { code: 2 };
    a.fire('error');
    mock.timers.tick(20000);
    await flush();
    a = started(eng);
  }
  assert.ok(!s.events.includes('audio-failed'), 'eight cuts far apart, still playing');
});

test('a song that never started gets one more try, as before, then the embed', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const s = setup();
  const eng = new s.AudioEngine({ append() {} }, 'song4');
  s.listen(eng);
  await flush();
  eng.cur.error = { code: 4 };
  eng.cur.fire('error');
  await flush();
  assert.equal(s.gets.length, 2);
  eng.cur.error = { code: 4 };
  eng.cur.fire('error');
  await flush();
  assert.deepEqual(s.events, ['audio-failed']);
});

test('with no network the next try waits for it to come back', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const s = setup();
  const eng = new s.AudioEngine({ append() {} }, 'song5');
  await flush();
  const a = started(eng);
  a.currentTime = 120;
  s.nav.onLine = false;
  stuck(a);
  mock.timers.tick(10000);
  await flush();
  assert.equal(s.gets.length, 1, 'not while offline');
  s.nav.onLine = true;
  s.online();
  await flush();
  assert.equal(s.gets.length, 2, 'as soon as the network is back');
  assert.equal(started(eng).currentTime, 120);
});

test('a short wait that ends by itself changes nothing', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const s = setup();
  const eng = new s.AudioEngine({ append() {} }, 'song6');
  await flush();
  const a = started(eng);
  a.currentTime = 30;
  stuck(a);
  mock.timers.tick(2000);
  a.currentTime = 33; a.readyState = 4;
  mock.timers.tick(10000);
  await flush();
  assert.equal(s.gets.length, 1);
  assert.equal(s.log.length, 0);
});

test('a paused song is never reloaded', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const s = setup();
  const eng = new s.AudioEngine({ append() {} }, 'song7');
  await flush();
  const a = started(eng);
  a.currentTime = 30;
  stuck(a);
  a.paused = true;
  mock.timers.tick(20000);
  await flush();
  assert.equal(s.gets.length, 1);
});
