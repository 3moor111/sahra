// YouTube videos in the watch history: one row per video, its length kept, and the place it carries on from.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../renderer/history-core.js');
const Account = require('../renderer/account.js');

const src = (id, start) => ({ kind: 'web', yt: id, title: 'V ' + id, url: `https://www.youtube.com/embed/${id}?autoplay=1${start ? '&start=' + start : ''}` });
const row = (id, position, duration, extra = {}) => ({ key: 'web:' + src(id, extra.start).url, kind: 'web', title: 'V ' + id, source: src(id, extra.start), position, duration, updated_at: extra.at || '2026-12-20T00:00:00.000Z' });

async function withLocal(history, fn) {
  const data = {};
  global.localStorage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
  global.HistoryCore = H;
  Account.user = null; Account.sb = null; Account.history = history;
  try { await fn(data); } finally { delete global.localStorage; delete global.HistoryCore; Account.history = []; }
}

test('a video keeps one row, wherever it was started from, and older rows of it go', () => withLocal([row('abc', 120, null, { start: 60 }), row('abc', 60, null), row('other', 30, null)], async (data) => {
  await Account.saveProgress(src('abc', 120), 300, 1517.7);
  await Account.saveProgress(src('abc', 300), 400, 1517.7);
  assert.deepEqual(Account.history.map((h) => [h.key, h.position, h.duration]), [['yt:abc', 400, 1517], [row('other').key, 30, null]]);
  assert.equal(JSON.parse(data['sahra.history']).length, 2);
}));

test('a known length stays while the player does not say it yet', () => withLocal([row('abc', 60, 1517)], async () => {
  await Account.saveProgress(src('abc'), 80, NaN);
  assert.deepEqual([Account.history[0].position, Account.history[0].duration], [80, 1517]);
}));

test('songs and other web rows keep their own keys', () => withLocal([], async () => {
  assert.equal(Account.keyFor({ kind: 'music', videoId: 'abc', yt: 'abc' }), 'music:abc');
  assert.equal(Account.keyFor({ kind: 'web', url: 'https://x.example/' }), 'web:https://x.example/');
}));

test('lengths found later fill only the rows without one and keep their time', () => withLocal([row('a', 60, null), row('b', 60, 500), row('c', 60, null)], async () => {
  await Account.setYtDurations(new Map([['a', 61.9], ['b', 9], ['c', 0]]));
  assert.deepEqual(Account.history.map((h) => h.duration), [61, 500, null]);
  assert.equal(Account.history[0].updated_at, '2026-12-20T00:00:00.000Z');
}));

test('finished: a short video is not finished half way, a film still is in its credits', () => {
  assert.equal(H.isFinished(row('a', 90, 180)), false);
  assert.equal(H.isFinished(row('a', 172, 180)), true);
  assert.equal(H.isFinished(row('a', 172, null)), false);
  assert.equal(H.isFinished({ kind: 'media', source: { kind: 'media' }, position: 6700, duration: 7000 }), true);
});

test('where a video carries on, and how much of it was watched', () => {
  assert.equal(H.resumeAt(row('a', 120, 1517)), 120);
  assert.equal(H.resumeAt(row('a', 120, null)), 120);
  assert.equal(H.resumeAt(row('a', 4, 1517)), 0);
  assert.equal(H.resumeAt(row('a', 1500, 1517)), 0);
  assert.equal(H.resumeAt(undefined), 0);
  assert.equal(H.progress(row('a', 50, 200)), 0.25);
  assert.equal(H.progress(row('a', 199, 200)), 1);
  assert.equal(H.progress(row('a', 50, null)), 0);
  assert.equal(H.progress(undefined), 0);
});

test('Continue watching: one card per video, and none for a video finished now with an older half-watched row', () => {
  const rows = [row('done', 1500, 1517), row('a', 200, 900, { start: 60 }), row('done', 60, null, { start: 60 }), row('a', 60, null)];
  assert.deepEqual(H.visible(rows).map((h) => [h.source.yt, h.position]), [['a', 200]]);
  // Opened again by an earlier version, which saved 0 seconds: the real place before it counts.
  const opened = [row('b', 0, null), row('b', 82, null, { start: 60 })];
  assert.deepEqual(H.visible(opened).map((h) => h.position), [82]);
  assert.equal(H.resumeAt(H.ytPlaces(opened).get('b')), 82);
});
