const test = require('node:test');
const assert = require('node:assert');
const W = require('../renderer/wrapped-core.js');

function memStore() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; }

test('kindOf: every kind of thing Sahra plays', () => {
  assert.deepStrictEqual(W.kindOf({ kind: 'music', videoId: 'abc', title: 'Song', artist: 'Amr Diab', art: 'https://x/a.jpg' }), { cat: 'music', item: 'abc', title: 'Song', meta: { a: 'Amr Diab', art: 'https://x/a.jpg' } });
  assert.strictEqual(W.kindOf({ kind: 'iptv', title: 'beIN Sports 1', live: true }).cat, 'live');
  const ep = W.kindOf({ kind: 'iptv', streamType: 'episode', seriesId: '9', seriesName: 'El Kebeer', title: 'El Kebeer S02E05' });
  assert.deepStrictEqual([ep.cat, ep.item, ep.title], ['series', 'el kebeer', 'El Kebeer']);
  assert.strictEqual(W.kindOf({ kind: 'iptv', streamType: 'movie', title: 'Inception (2010)' }).cat, 'movie');
  assert.strictEqual(W.kindOf({ kind: 'iptv', streamType: 'movie', title: 'Dark S01E02' }).cat, 'series');
  const yt = W.kindOf({ kind: 'web', yt: 'dQw4', title: 'Video' }, { channel: 'Rick' });
  assert.deepStrictEqual([yt.cat, yt.item, yt.meta.ch], ['youtube', 'dQw4', 'Rick']);
  const pf = W.kindOf({ kind: 'web', platform: 'netflix', title: 'Netflix', page: { title: 'Glass Onion', url: 'u' } });
  assert.deepStrictEqual([pf.cat, pf.title, pf.meta.pf], ['platform', 'Glass Onion', 'netflix']);
  assert.strictEqual(W.kindOf({ kind: 'web', platform: 'shahid', title: 'Al Hashashin S01E03' }).cat, 'series');
  assert.strictEqual(W.kindOf({ kind: 'media', url: 'x', title: 'Home video' }).cat, 'video');
  assert.strictEqual(W.kindOf({ kind: 'iptv', live: true, title: '' }), null);
  assert.strictEqual(W.kindOf(null), null);
});

test('ledger: queue for the account, sent rows come off, signed-out record moves in once', () => {
  const store = memStore();
  const L = W.createLedger(store);
  L.add([{ d: '2026-12-16', c: 'music', i: 'a', t: 'Song', m: { a: 'X' }, s: 20.4, p: 0 }], true);
  L.add([{ d: '2026-12-16', c: 'music', i: 'a', t: 'Song', m: {}, s: 15, p: 1 }], true);
  let b = L.batch();
  assert.deepStrictEqual(b, [{ d: '2026-12-16', c: 'music', i: 'a', t: 'Song', m: { a: 'X' }, s: 35, p: 1 }]);
  L.sent(b);
  b = L.batch();
  assert.strictEqual(b.length, 0, 'the 0.4 s left is too small to send');
  assert.ok(L.load().pending['2026-12-16|music|a'].s < 1);
  // signed out: kept on the device, then joins the account on first sign-in, once
  L.add([{ d: '2026-11-02', c: 'movie', i: 'inception', t: 'Inception', m: {}, s: 5400, p: 1 }], false);
  assert.strictEqual(L.rows(2026, false).length, 1);
  assert.strictEqual(L.mergeLocalInto('u1'), 1);
  assert.strictEqual(L.mergeLocalInto('u1'), 0);
  assert.ok(L.batch().some((r) => r.i === 'inception' && r.s === 5400));
  L.clear();
  assert.strictEqual(L.batch().length, 0);
});

test('ledger: music stats from before the record come in once, as estimates', () => {
  const L = W.createLedger(memStore());
  const months = { '2026-10': { sec: 600, plays: 3, songs: { v1: { n: 3, sec: 600, title: 'T', artist: 'A' } }, artists: {} } };
  assert.strictEqual(L.seedMusic('u1', months, true), 1);
  assert.strictEqual(L.seedMusic('u1', months, true), 0);
  const r = L.batch()[0];
  assert.deepStrictEqual([r.d, r.c, r.i, r.s, r.p, r.m.est], ['2026-10-01', 'music', 'v1', 600, 3, 1]);
});

test('summarize: totals, tops, streak, rhythm, rooms and persona', () => {
  const rows = [
    { d: '2026-03-01', c: 'series', i: 'dark', t: 'Dark', m: {}, s: 7200, p: 2 },
    { d: '2026-03-02', c: 'series', i: 'dark', t: 'Dark', m: {}, s: 3600, p: 1 },
    { d: '2026-03-03', c: 'series', i: 'el kebeer', t: 'El Kebeer', m: {}, s: 1800, p: 1 },
    { d: '2026-03-03', c: 'movie', i: 'inception', t: 'Inception', m: {}, s: 5000, p: 1 },
    { d: '2026-05-10', c: 'music', i: 'v1', t: 'Tamally Maak', m: { a: 'Amr Diab', art: 'u' }, s: 900, p: 4 },
    { d: '2026-05-10', c: 'music', i: 'v2', t: 'Other', m: { a: 'Amr Diab' }, s: 300, p: 1 },
    { d: '2026-10-01', c: 'music', i: 'v1', t: 'Tamally Maak', m: { a: 'Amr Diab', est: 1 }, s: 600, p: 2 },
    { d: '2026-05-11', c: 'youtube', i: 'y1', t: 'Vid', m: { ch: 'Da7ee7' }, s: 1200, p: 1 },
    { d: '2026-03-01', c: 'hour', i: '1', s: 7200, p: 0 },
    { d: '2026-03-02', c: 'hour', i: '22', s: 3600, p: 0 },
    { d: '2026-03-01', c: 'room', i: 'ABCD', s: 9000, p: 1 },
    { d: '2026-03-01', c: 'people', i: 'mona', t: 'Mona', s: 7200, p: 0 },
    { d: '2025-12-31', c: 'movie', i: 'old', t: 'Old', m: {}, s: 9999, p: 1 },
  ];
  const s = W.summarize(rows, 2026);
  assert.strictEqual(s.total, 7200 + 3600 + 1800 + 5000 + 900 + 300 + 600 + 1200);
  assert.strictEqual(s.series[0].title, 'Dark');
  assert.strictEqual(s.series[0].days, 2);
  assert.strictEqual(s.movies[0].title, 'Inception');
  assert.strictEqual(s.songs[0].title, 'Tamally Maak');
  assert.strictEqual(s.songs[0].sec, 1500);
  assert.strictEqual(s.artists[0].title, 'Amr Diab');
  assert.strictEqual(s.ytChannels[0].title, 'Da7ee7');
  assert.strictEqual(s.streak, 3, 'March 1, 2 and 3');
  assert.strictEqual(s.activeDays, 5, 'estimates are not days');
  assert.strictEqual(s.busiestMonth, 2);
  assert.strictEqual(s.peakHour, 1);
  assert.strictEqual(s.rooms, 1);
  assert.strictEqual(s.people[0].title, 'Mona');
  assert.strictEqual(s.counts.series, 2);
  assert.strictEqual(s.persona, 'social');
  assert.strictEqual(W.summarize([], 2026).persona, 'starter');
});

test('persona from the biggest share; seasonYear on the home screen', () => {
  const base = { total: 10000, roomSec: 0, people: [], nightShare: 0, byCat: { movie: 0, series: 0, live: 0, platform: 0, youtube: 0, music: 0, video: 0 } };
  assert.strictEqual(W.persona({ ...base, byCat: { ...base.byCat, series: 6000, music: 4000 } }), 'binger');
  assert.strictEqual(W.persona({ ...base, byCat: { ...base.byCat, music: 5000, youtube: 5000 } }), 'dj');
  assert.strictEqual(W.persona({ ...base, byCat: { ...base.byCat, movie: 2000, platform: 2500, music: 3000, youtube: 2500 } }), 'cinephile');
  assert.strictEqual(W.persona({ ...base, byCat: { ...base.byCat, music: 3000, youtube: 3000, series: 2000, live: 2000 } }), 'explorer');
  assert.strictEqual(W.persona({ ...base, nightShare: 0.6, byCat: { ...base.byCat, series: 10000 } }), 'owl');
  assert.strictEqual(W.seasonYear(new Date(2026, 11, 16)), 2026);
  assert.strictEqual(W.seasonYear(new Date(2027, 0, 20)), 2026);
  assert.strictEqual(W.seasonYear(new Date(2026, 5, 1)), null);
});

test('mergeRows adds the account and the device queue together', () => {
  const m = W.mergeRows([{ d: '2026-01-01', c: 'music', i: 'a', t: 'A', m: {}, s: 10, p: 1 }], [{ d: '2026-01-01', c: 'music', i: 'a', t: '', m: { x: 1 }, s: 5, p: 0 }]);
  assert.deepStrictEqual(m, [{ d: '2026-01-01', c: 'music', i: 'a', t: 'A', m: { x: 1 }, s: 15, p: 1 }]);
  assert.deepStrictEqual(W.fromDb({ day: '2026-02-03', cat: 'movie', item: 'x', title: 'X', meta: null, sec: 9, plays: 1 }), { d: '2026-02-03', c: 'movie', i: 'x', t: 'X', m: {}, s: 9, p: 1 });
});

test('summarize: detail per kind (top song per artist, videos per channel, repeats, discoveries, hours per kind)', () => {
  const rows = [
    { d: '2026-02-01', c: 'music', i: 's1', t: 'Song 1', m: { a: 'Amr', art: 'https://x/1.jpg' }, s: 600, p: 4 },
    { d: '2026-02-02', c: 'music', i: 's1', t: 'Song 1', m: { a: 'Amr' }, s: 300, p: 2 },
    { d: '2026-05-03', c: 'music', i: 's2', t: 'Song 2', m: { a: 'Amr' }, s: 200, p: 1 },
    { d: '2026-05-03', c: 'music', i: 's3', t: 'Song 3', m: { a: 'Mona' }, s: 100, p: 1 },
    { d: '2026-03-01', c: 'youtube', i: 'v1', t: 'V1', m: { ch: 'Chan' }, s: 500, p: 1 },
    { d: '2026-03-02', c: 'youtube', i: 'v2', t: 'V2', m: { ch: 'Chan' }, s: 900, p: 1 },
    { d: '2026-03-02', c: 'movie', i: 'm1', t: 'Film', m: {}, s: 5000, p: 2 },
    { d: '2026-02-01', c: 'hour', i: '23|music', s: 600, p: 0 },
    { d: '2026-02-01', c: 'hour', i: '9', s: 100, p: 0 },
  ];
  const s = W.summarize(rows, 2026);
  assert.equal(s.artists[0].title, 'Amr');
  assert.equal(s.artists[0].n, 2);
  assert.equal(s.artists[0].top.key, 's1');
  assert.equal(s.artistsN, 2);
  assert.equal(s.songs[0].repeat.n, 4);
  assert.equal(s.songs[0].repeat.day, '2026-02-01');
  assert.equal(s.songs[0].best.sec, 600);
  assert.equal(s.songs[0].first, '2026-02-01');
  assert.deepEqual([s.found[1], s.found[4]], [1, 2]);
  assert.equal(s.ytChannels[0].n, 2);
  assert.equal(s.ytChannels[0].top.key, 'v2');
  assert.equal(s.ytChannelsN, 1);
  assert.equal(s.by.music.hours[23], 600);
  assert.equal(s.by.music.parts.night, 600);
  assert.equal(s.hours[23], 600);
  assert.equal(s.hours[9], 100);
  assert.equal(s.by.music.months[1], 900);
  assert.equal(s.by.music.days, 3);
  assert.equal(s.rewatched, 1);
});
