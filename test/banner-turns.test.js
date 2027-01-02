// renderer/banner-turns.js: the trending film and series on the home banner take turns.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const B = require('../renderer/banner-turns.js');

const mem = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m }; };

test('start: each opening starts one further on and wraps', () => {
  const s = mem();
  assert.deepEqual([0, 1, 2, 3, 4].map(() => B.start(s, 'k', 3)), [0, 1, 2, 0, 1]);
});

test('start: separate keys keep separate turns, bad values start at 0', () => {
  const s = mem();
  B.start(s, 'a', 4); B.start(s, 'a', 4);
  assert.equal(B.start(s, 'b', 4), 0);
  s.setItem('c', 'junk');
  assert.equal(B.start(s, 'c', 4), 0);
  s.setItem('d', '9');
  assert.equal(B.start(s, 'd', 4), 1);
});

test('start: storage that throws or an empty list never breaks', () => {
  const bad = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
  assert.equal(B.start(bad, 'k', 5), 0);
  assert.equal(B.start(mem(), 'k', 0), 0);
});

test('choose: two or more in the playlist take turns among themselves', () => {
  const items = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(B.choose(items, [false, true, false, true, true]), ['b', 'd', 'e']);
});

test('choose: one in the playlist goes first, then the top ones; none means the top six', () => {
  const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  assert.deepEqual(B.choose(items, [false, false, true]), ['c', 'a', 'b', 'd', 'e', 'f']);
  assert.deepEqual(B.choose(items, []), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.deepEqual(B.choose(items), ['a', 'b', 'c', 'd', 'e', 'f']);
});

test('due: moves on only after the gap', () => {
  const t0 = 1_000_000;
  assert.equal(B.due(t0, t0 + 60 * 1000), false);
  assert.equal(B.due(t0, t0 + B.GAP - 1), false);
  assert.equal(B.due(t0, t0 + B.GAP), true);
  assert.equal(B.due(0, t0), true);
});

test('favorites: channels watched twice or more, most watched first, one video each', () => {
  const watched = ['Ko', 'ko', 'Ko', 'Sky', 'Sky', 'Once', ''];
  const videos = [{ channel: 'Sky', id: 1 }, { channel: 'Once', id: 2 }, { channel: 'Ko', id: 3 }, { channel: 'Ko', id: 4 }, { id: 5 }];
  assert.deepEqual(B.favorites(watched, videos).map((v) => v.id), [3, 1]);
  assert.deepEqual(B.favorites([], videos), []);
});
