// renderer/library-browse-core.js: what to ask a catalog for next, and how to order the streams that come back.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const B = require('../renderer/library-browse-core.js');

test('paging: the request carries the filters that are set and where to start', () => {
  assert.equal(B.extra({}), null);
  assert.equal(B.extra({ genre: '' }), null, 'an empty picker is not a filter');
  assert.deepEqual(B.extra({ genre: 'Action', skip: 100 }), { genre: 'Action', skip: '100' });
  assert.deepEqual(B.extra({ search: 'dune', skip: 0 }), { search: 'dune' }, 'the first page needs no skip');
  assert.deepEqual(B.extra({ skip: 3.6 }), { skip: '4' });
  assert.equal(B.hasMore(new Array(50).fill(1)), true);
  assert.equal(B.hasMore(new Array(49).fill(1)), false, 'a short page is the last one');
  assert.equal(B.hasMore(new Array(50).fill(1), 50), true);
  assert.equal(B.hasMore(new Array(10).fill(1), 10), true, 'an addon that gives 10 at a time');
  assert.equal(B.hasMore(null), false);
});

test('quality is read from what the addon wrote, and a cam is not a 1080p', () => {
  assert.equal(B.quality({ label: '4K', detail: 'BluRay' }), 2160);
  assert.equal(B.quality({ label: '1080p', detail: 'WEB-DL' }), 1080);
  assert.equal(B.quality({ detail: '720p HDTV' }), 720);
  assert.equal(B.quality({ label: 'CAM', detail: '1080p' }), 1, 'a cam says 1080p and still looks like a cam');
  assert.equal(B.quality({ label: 'Needs its headers', detail: '1080p' }), 1080);
  assert.equal(B.quality({}), 0);
});

test('seeders are read from the ways addons write them', () => {
  assert.equal(B.seeders({ detail: '👤 1,234 💾 2.5 GB ⚙️ Torrentio' }), 1234);
  assert.equal(B.seeders({ detail: 'Seeders: 42' }), 42);
  assert.equal(B.seeders({ detail: 'S:7 peers 90' }), 7);
  assert.equal(B.seeders({ label: '12 seeds' }), 12);
  assert.equal(B.seeders({ detail: '1080p' }), 0);
});

test('sorting: best picture first, then the most seeders; addon order is kept when asked', () => {
  const streams = [
    { label: 'A', detail: '720p 👤 900' },
    { label: 'B', detail: '1080p 👤 10' },
    { label: 'C', detail: '1080p 👤 800' },
    { label: 'D', detail: '480p 👤 5000' },
  ];
  assert.deepEqual(B.sortStreams(streams, 'quality').map((s) => s.label), ['C', 'B', 'A', 'D']);
  assert.deepEqual(B.sortStreams(streams, 'seeders').map((s) => s.label), ['D', 'A', 'C', 'B']);
  assert.deepEqual(B.sortStreams(streams, 'addon').map((s) => s.label), ['A', 'B', 'C', 'D']);
  assert.deepEqual(B.sortStreams(streams).map((s) => s.label), ['C', 'B', 'A', 'D'], 'quality is the default');
  assert.deepEqual(streams.map((s) => s.label), ['A', 'B', 'C', 'D'], 'the list given is not reordered in place');
  assert.equal(B.best(streams).label, 'C');
  assert.equal(B.best([]), null);
});

test('the choice is remembered, and a stored value that is not a mode falls back', () => {
  const mem = {};
  const storage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  assert.equal(B.read(storage), 'quality', 'nothing stored yet');
  assert.equal(B.write('seeders', storage), 'seeders');
  assert.equal(B.read(storage), 'seeders');
  assert.equal(B.write('nonsense', storage), 'quality');
  assert.equal(B.read(storage), 'quality');
  assert.equal(B.read({ getItem: () => 'whatever' }), 'quality');
});
