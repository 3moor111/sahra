// renderer/voice.js: voice-link diagnostics — parseVoiceStats, Voice.diag(), and the
// room-drawer readout (#voiceDiag). Stats are read-only; the audio path is untouched.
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
global.t = (k) => k; // i18n keys pass through; render tests assert on structure

const box = {
  hidden: true,
  children: [],
  classList: { toggle(cls, force) { if (cls === 'hidden') box.hidden = force; } },
  replaceChildren(...kids) { box.children = kids; },
};
global.$ = (sel) => (sel === '#voiceDiag' ? box : null);
global.el = (tag, attrs = {}, ...kids) => ({ tag, attrs, kids });

const { Voice, parseVoiceStats } = require('../renderer/voice.js');

function pairReport(over = {}) {
  return {
    type: 'candidate-pair', id: 'pair1', state: 'succeeded', nominated: true,
    currentRoundTripTime: 0.042, localCandidateId: 'lc1', remoteCandidateId: 'rc1', ...over,
  };
}
function cand(id, type) { return { type: 'candidate', id, candidateType: type }; }
function inbound(over = {}) {
  return {
    type: 'inbound-rtp', kind: 'audio',
    jitterBufferDelay: 0.36, jitterBufferEmittedCount: 20,
    packetsReceived: 980, packetsLost: 20, ...over,
  };
}
function directReports() {
  return [pairReport(), cand('lc1', 'host'), cand('rc1', 'srflx'), inbound()];
}

test('direct pair: rtt, jitter buffer and loss', () => {
  assert.deepEqual(parseVoiceStats(directReports()), { via: 'direct', rttMs: 42, bufMs: 18, lossPct: 2 });
});

test('relay pair: local relay candidate', () => {
  const out = parseVoiceStats([pairReport(), cand('lc1', 'relay'), cand('rc1', 'host'), inbound()]);
  assert.equal(out.via, 'relay');
  assert.equal(out.rttMs, 42);
});

test('relay pair: remote relay candidate', () => {
  const out = parseVoiceStats([pairReport(), cand('lc1', 'host'), cand('rc1', 'relay'), inbound()]);
  assert.equal(out.via, 'relay');
});

test('missing candidate-pair: rtt null, buffer and loss still computed', () => {
  assert.deepEqual(parseVoiceStats([inbound()]), { via: 'direct', rttMs: null, bufMs: 18, lossPct: 2 });
});

test('zero emittedCount: buffer null, loss still computed', () => {
  const out = parseVoiceStats([pairReport(), cand('lc1', 'host'), cand('rc1', 'host'), inbound({ jitterBufferEmittedCount: 0 })]);
  assert.equal(out.bufMs, null);
  assert.equal(out.lossPct, 2);
});

test('no packets at all: loss null', () => {
  const out = parseVoiceStats([inbound({ packetsReceived: 0, packetsLost: 0 })]);
  assert.equal(out.lossPct, null);
});

test('Map input and transport selectedCandidatePairId win over the nominated pair', () => {
  const other = pairReport({ id: 'pair2', nominated: false, currentRoundTripTime: 0.2, localCandidateId: 'lc2', remoteCandidateId: 'rc2' });
  const reports = new Map([
    ['pair1', pairReport()],
    ['pair2', other],
    ['lc2', cand('lc2', 'relay')],
    ['rc2', cand('rc2', 'relay')],
    ['t1', { type: 'transport', id: 't1', selectedCandidatePairId: 'pair2' }],
    ['in1', inbound()],
  ]);
  assert.deepEqual(parseVoiceStats(reports), { via: 'relay', rttMs: 200, bufMs: 18, lossPct: 2 });
});

test('tolerates null, undefined and garbage without throwing', () => {
  for (const bad of [null, undefined, {}, [], 'x', 42]) {
    assert.deepEqual(parseVoiceStats(bad), { via: 'direct', rttMs: null, bufMs: null, lossPct: null });
  }
});

test('Voice.diag: one row per peer, names resolved, failed getStats gives nulls', async () => {
  Voice.peers.clear();
  Voice.peers.set('a', { pc: { getStats: async () => directReports() } });
  Voice.peers.set('b', { pc: { getStats: async () => { throw new Error('gone'); } } });
  try {
    const rows = await Voice.diag();
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0], { id: 'a', name: 'Sara', via: 'direct', rttMs: 42, bufMs: 18, lossPct: 2 });
    assert.deepEqual(rows[1], { id: 'b', name: 'Omar', via: 'direct', rttMs: null, bufMs: null, lossPct: null });
  } finally {
    Voice.peers.clear();
  }
});

test('renderDiag: shows rows while in voice, hides when empty or inactive', () => {
  Voice.active = true;
  try {
    Voice.renderDiag([{ id: 'a', name: 'Sara', via: 'relay', rttMs: 120, bufMs: 150, lossPct: 3.5 }]);
    assert.equal(box.hidden, false);
    assert.equal(box.children.length, 2); // title + one peer row
    assert.equal(box.children[0].kids[0], 'voice.diag');
    assert.equal(box.children[1].kids[0].kids[0], 'Sara');
    Voice.renderDiag([]);
    assert.equal(box.hidden, true);
    assert.deepEqual(box.children, []);
    Voice.active = false;
    Voice.renderDiag([{ id: 'a', name: 'Sara', via: 'direct', rttMs: 40, bufMs: 10, lossPct: 0 }]);
    assert.equal(box.hidden, true); // not in voice: stays hidden
  } finally {
    Voice.active = false;
    box.hidden = true;
    box.children = [];
  }
});

test('startDiag/stopDiag manage the timer', () => {
  Voice.startDiag();
  assert.ok(Voice.diagTimer);
  Voice.stopDiag();
  assert.equal(Voice.diagTimer, null);
  Voice.stopDiag(); // stopping twice is fine
  assert.equal(Voice.diagTimer, null);
});

test('voiceQuality: one word from the numbers', () => {
  const { voiceQuality } = require('../renderer/voice.js');
  assert.equal(voiceQuality({ rttMs: null, bufMs: null, lossPct: null }), 'wait');
  assert.equal(voiceQuality({ rttMs: 40, bufMs: 20, lossPct: 0 }), 'good');
  assert.equal(voiceQuality({ rttMs: 250, bufMs: 20, lossPct: 0 }), 'fair');
  assert.equal(voiceQuality({ rttMs: 40, bufMs: 20, lossPct: 6 }), 'poor');
});

test('renderDiag: numbers show only after the title is tapped', () => {
  Voice.active = true;
  try {
    const row = { id: 'a', name: 'Sara', via: 'direct', rttMs: 40, bufMs: 10, lossPct: 0 };
    Voice.diagOpen = false;
    Voice.renderDiag([row]);
    assert.equal(box.children[1].kids.length, 3); // name, quality, route
    box.children[0].attrs.onclick();
    assert.equal(box.children[1].kids.length, 6); // + RTT, buffer, loss
  } finally {
    Voice.active = false; Voice.diagOpen = false;
    box.hidden = true; box.children = [];
  }
});
