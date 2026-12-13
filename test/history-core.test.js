// renderer/history-core.js: one Continue-watching place per title, clean episode names, filter kinds.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../renderer/history-core.js');
const HistoryCore = H;

const ep = (host, seriesId, streamId, extra = {}) => ({ kind: 'iptv', host, streamType: 'episode', streamId, seriesId, ...extra });

test('parseEpisodeTitle reads old saved titles', () => {
  assert.deepEqual(H.parseEpisodeTitle('عنبر الموت S1E2 · Anbar.Al.Mout.S01E02.ar.WEB'), { name: 'عنبر الموت', season: 1, episode: 2 });
  assert.deepEqual(H.parseEpisodeTitle('عنبر الموت ...ar.Al.Mout.S01E02'), { name: 'عنبر الموت', season: 1, episode: 2 });
  assert.deepEqual(H.parseEpisodeTitle('Breaking.Bad.S02E05.720p'), { name: 'Breaking Bad', season: 2, episode: 5 });
  assert.equal(H.parseEpisodeTitle('The Dark Knight'), null);
});

test('displayTitle: series name and episode number only', () => {
  assert.equal(H.displayTitle({ title: 'x', source: { seriesName: 'عنبر الموت', season: 1, episode: 2 } }, 'en'), 'عنبر الموت · ح2');
  assert.equal(H.displayTitle({ title: 'x', source: { seriesName: 'Dark', season: 2, episode: 3 } }, 'en'), 'Dark · S2 E3');
  assert.equal(H.displayTitle({ title: 'Dark S1E4 · Dark.S01E04.mkv', source: {} }, 'en'), 'Dark · E4');
  assert.equal(H.displayTitle({ title: 'Dark S1E4', source: {} }, 'ar'), 'Dark · ح4');
  assert.equal(H.displayTitle({ title: 'A film', source: {} }, 'en'), 'A film');
});

test('every episode of a series shares one key', () => {
  assert.equal(H.seriesKey(ep('h', '77', '1')), 'iptv:h:series:77');
  assert.equal(H.seriesKey(ep('h', '77', '2')), 'iptv:h:series:77');
  assert.equal(H.seriesKey({ kind: 'iptv', host: 'h', streamType: 'movies', streamId: '5' }), null);
});

test('visible: one card per series, newest first, finished hidden', () => {
  const rows = [
    { key: 'iptv:h:series:77', kind: 'iptv', title: 'عنبر الموت · ح3', source: ep('h', '77', '3', { seriesName: 'عنبر الموت', season: 1, episode: 3 }), position: 100, duration: 2000 },
    { key: 'iptv:h:episode:2', kind: 'iptv', title: 'عنبر الموت S1E2 · Anbar.Al.Mout.S01E02', source: { kind: 'iptv', host: 'h', streamType: 'episode', streamId: '2' }, position: 900, duration: 2000 },
    { key: 'iptv:h:episode:1', kind: 'iptv', title: 'عنبر الموت S1E1 · Anbar.Al.Mout.S01E01', source: { kind: 'iptv', host: 'h', streamType: 'episode', streamId: '1' }, position: 10, duration: 2000 },
    { key: 'music:a', kind: 'music', title: 'Song', source: { kind: 'music', videoId: 'a' }, position: 1, duration: 200 },
    { key: 'iptv:h:movies:9', kind: 'iptv', title: 'Done film', source: { kind: 'iptv', host: 'h', streamType: 'movies', streamId: '9' }, position: 1990, duration: 2000 },
  ];
  const v = H.visible(rows);
  assert.deepEqual(v.map((r) => r.key), ['iptv:h:series:77', 'music:a']);
  assert.deepEqual(H.visible(rows, 'music').map((r) => r.key), ['music:a']);
  assert.deepEqual(H.visible(rows, 'youtube'), []);
});

test('category: filter chips', () => {
  assert.equal(H.category({ kind: 'iptv', source: {} }), 'iptv');
  assert.equal(H.category({ kind: 'web', source: { yt: 'x' } }), 'youtube');
  assert.equal(H.category({ kind: 'music', source: {} }), 'music');
  assert.equal(H.category({ kind: 'web', source: { platform: 'netflix' } }), 'platforms');
  assert.equal(H.category({ kind: 'media', source: { page: { platform: 'shahid' } } }), 'platforms');
  assert.equal(H.category({ kind: 'media', source: { url: 'https://x/v.mp4' } }), 'links');
});

test('episodeOrder: seasons then episode numbers', () => {
  const o = H.episodeOrder({ 2: [{ id: 'b1', episode_num: 1 }], 1: [{ id: 'a2', episode_num: '2' }, { id: 'a1', episode_num: '1' }] });
  assert.deepEqual(o.map((x) => x.ep.id), ['a1', 'a2', 'b1']);
});

test('each episode of a series keeps its own place', () => {
  let eps = HistoryCore.mergeEps(undefined, 11, 600, 2400);
  eps = HistoryCore.mergeEps(eps, 12, 30, 2400);
  assert.deepStrictEqual(eps, [['11', 600, 2400], ['12', 30, 2400]]);
  // Opening episode 11 again at 0 keeps how far it was watched.
  assert.deepStrictEqual(HistoryCore.mergeEps(eps, 11, 0, NaN), eps);
  // Watching episode 11 again moves it to the end.
  assert.deepStrictEqual(HistoryCore.mergeEps(eps, 11, 700, 2400).map((e) => e[0]), ['12', '11']);
  const row = { position: 30, duration: 2400, source: { streamId: 12, eps } };
  assert.strictEqual(HistoryCore.epPct(row, 11), 25);
  assert.strictEqual(HistoryCore.epPct(row, 99), 0);
  // An older row with no list still shows its current episode.
  assert.strictEqual(HistoryCore.epPct({ position: 1200, duration: 2400, source: { streamId: 5 } }, 5), 50);
});

test('the episode list stays short', () => {
  let eps;
  for (let i = 0; i < HistoryCore.EPS_MAX + 20; i++) eps = HistoryCore.mergeEps(eps, i, 10, 100);
  assert.strictEqual(eps.length, HistoryCore.EPS_MAX);
  assert.strictEqual(eps[0][0], '20');
  assert.strictEqual(eps[eps.length - 1][0], String(HistoryCore.EPS_MAX + 19));
});

test('suggestSeeds: IPTV films and series, newest first, one each, no live channels', () => {
  const rows = [
    { key: 'a', kind: 'iptv', title: 'Anbar El Mout S01E05', source: { kind: 'iptv', host: 'h', streamType: 'episode', seriesId: '9', seriesName: 'عنبر الموت', season: 1, episode: 5 } },
    { key: 'b', kind: 'iptv', title: 'MBC Drama', source: { kind: 'iptv', host: 'h', streamType: 'live', live: true } },
    { key: 'c', kind: 'iptv', title: 'Some Film (2024)', source: { kind: 'iptv', host: 'h', streamType: 'movies', streamId: 3, title: 'Some Film (2024)' } },
    { key: 'd', kind: 'web', title: 'youtube.com', source: { kind: 'web', url: 'https://www.youtube.com' } },
    { key: 'e', kind: 'iptv', title: 'Anbar El Mout S01E04', source: { kind: 'iptv', host: 'h', streamType: 'episode', seriesId: '9', seriesName: 'عنبر الموت', season: 1, episode: 4 } },
  ];
  assert.deepEqual(H.suggestSeeds(rows), [{ kind: 'series', title: 'عنبر الموت' }, { kind: 'movies', title: 'Some Film (2024)' }]);
  assert.equal(H.suggestSeeds(rows, 1).length, 1);
  assert.deepEqual(H.suggestSeeds([]), []);
});
