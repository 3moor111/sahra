// renderer/voice.js: per-person volume — live call audio, voice-note playback gain,
// and survival across reconnects (name-keyed, module-level).
const { test } = require('node:test');
const assert = require('node:assert/strict');

function makeLocalStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _map: m,
  };
}

const NAMES = { a: 'Sara', b: 'Omar' };
global.localStorage = makeLocalStorage();
global.Room = { nameOf: (id) => NAMES[id] || 'Someone' };
global.settings = { get: () => ({}) };
global.requestAnimationFrame = () => {};

const { Voice, NotePlayer } = require('../renderer/voice.js');

function reset() {
  Voice.volumes = {};
  Voice.peers.clear();
  Voice.ctx = null;
  NotePlayer.cur = null;
  global.localStorage = makeLocalStorage();
}

function fakeCtx() {
  const gains = [];
  return {
    gains,
    state: 'running',
    currentTime: 0,
    destination: {},
    createGain() { const g = { gain: { value: 1 }, connect() { return this; }, disconnect() {} }; gains.push(g); return g; },
    createBufferSource() { return { buffer: null, connect() {}, start() {}, stop() {}, onended: null }; },
  };
}

test('volume defaults to 1 and setVolume persists by name', () => {
  reset();
  assert.equal(Voice.volumeOf('a'), 1);
  Voice.setVolume('a', 0.3);
  assert.equal(Voice.volumeOf('a'), 0.3);
  assert.equal(JSON.parse(global.localStorage.getItem('sahra.voiceVolumes')).Sara, 0.3);
  // A stranger with no setting still hears full.
  assert.equal(Voice.volumeOf('b'), 1);
});

test('setVolume applies to the live peer audio at once', () => {
  reset();
  const audio = { volume: 1 };
  Voice.peers.set('a', { audio });
  Voice.setVolume('a', 0.25);
  assert.equal(audio.volume, 0.25);
});

test('the level survives a peer reconnect (name-keyed, not peer-keyed)', () => {
  reset();
  Voice.setVolume('a', 0.4);
  Voice.peers.clear(); // the old peer connection is gone (reconnect drops it)
  assert.equal(Voice.volumeOf('a'), 0.4); // a fresh peer re-applies this in newPeer
});

test('voice notes use the sender level, my own notes play full', () => {
  reset();
  Voice.setVolume('a', 0.3);
  assert.equal(Voice.noteGainFor({ name: 'Sara', mine: false }), 0.3);
  assert.equal(Voice.noteGainFor({ name: 'Sara', mine: true }), 1);
  assert.equal(Voice.noteGainFor({ name: 'Nobody', mine: false }), 1);
});

test('note playback routes through a gain at the sender level', () => {
  reset();
  Voice.setVolume('a', 0.3);
  const ctx = fakeCtx();
  Voice.ctx = ctx;
  const note = { name: 'Sara', mine: false, buffer: { duration: 10 }, offset: 0, render() {} };
  NotePlayer.start(note, 0);
  assert.equal(ctx.gains.length, 1);
  assert.equal(ctx.gains[0].gain.value, 0.3);
  assert.equal(NotePlayer.cur.gain, ctx.gains[0]);
  NotePlayer.pause();
  assert.equal(NotePlayer.cur, null);
});

test('changing the level mid-note updates the playing gain', () => {
  reset();
  Voice.setVolume('a', 0.3);
  const ctx = fakeCtx();
  Voice.ctx = ctx;
  const note = { name: 'Sara', mine: false, buffer: { duration: 10 }, offset: 0, render() {} };
  NotePlayer.start(note, 0);
  Voice.setVolume('a', 0.6);
  assert.equal(ctx.gains[0].gain.value, 0.6);
  NotePlayer.pause();
});
