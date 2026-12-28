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
  assert.deepEqual(v.map((r) => r.key), ['iptv:h:series:77']);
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
  assert.deepEqual(H.suggestSeeds(rows).map(({ kind, title }) => ({ kind, title })), [{ kind: 'series', title: 'عنبر الموت' }, { kind: 'movies', title: 'Some Film (2024)' }]);
  assert.equal(H.suggestSeeds(rows, 1).length, 1);
  assert.deepEqual(H.suggestSeeds([]), []);
});

test('suggestSeeds: newer, watched through and several episodes count more; a film left early counts little', () => {
  const film = (key, title, position, duration) => ({ key, kind: 'iptv', title, position, duration, source: { kind: 'iptv', host: 'h', streamType: 'movies', streamId: key, title } });
  const rows = [
    { key: 's', kind: 'iptv', title: 'Show S01E03', source: { kind: 'iptv', host: 'h', streamType: 'episode', seriesId: '1', seriesName: 'Show', eps: [['1', 2000, 2000], ['2', 2000, 2000], ['3', 100, 2000]] } },
    film('a', 'Left Early', 120, 6000),
    film('b', 'Watched Through', 5800, 6000),
  ];
  const [show, left, through] = H.suggestSeeds(rows);
  assert.ok(show.weight > 1, 'three episodes count more than one title');
  assert.ok(left.weight < 0.4, 'a film left after two minutes counts little');
  assert.ok(through.weight > left.weight, 'watching it through counts more, even though it is older');
});

test('watchedTo: the end credits need not be watched', () => {
  assert.equal(H.watchedTo(2600, 2700), true, '45 minutes, 100 seconds left');
  assert.equal(H.watchedTo(2400, 2700), false, '5 minutes left of 45');
  assert.equal(H.watchedTo(6800, 7200), true, '2 hours, under 7 minutes left');
  assert.equal(H.watchedTo(6500, 7200), false, '2 hours, 12 minutes left');
  assert.equal(H.watchedTo(0, 2700), false);
  assert.equal(H.watchedTo(100, 0), false);
});

test('episodeMarks: each episode its own place, old one-per-episode rows count, and older history is filled in', () => {
  const src = (id, eps) => ({ kind: 'iptv', host: 'h', streamType: 'episode', seriesId: '9', seriesName: 'Anbar', streamId: id, ...(eps ? { eps } : {}) });
  const order = ['1', '2', '3', '4', '5', '6'].map((id) => ({ season: '1', ep: { id } }));
  // Only the current episode is known (history from before each episode's place was saved): 1-4 count as watched.
  const row = { key: 's', kind: 'iptv', title: 'Anbar S01E05', position: 1200, duration: 2700, source: src('5', [['5', 1200, 2700]]) };
  let m = H.episodeMarks([row], row, order);
  assert.deepEqual(['1', '2', '3', '4'].map((id) => m.get(id).watched), [true, true, true, true]);
  assert.equal(m.get('1').guessed, true);
  assert.ok(Math.abs(m.get('5').pct - 44.4) < 0.1);
  assert.equal(m.has('6'), false);
  // Places saved for earlier episodes: those are used, nothing is guessed.
  const row2 = { ...row, source: src('5', [['1', 2650, 2700], ['3', 600, 2700], ['5', 1200, 2700]]) };
  m = H.episodeMarks([row2], row2, order);
  assert.equal(m.get('1').watched, true);
  assert.equal(m.get('1').guessed, false);
  assert.equal(m.get('3').watched, false);
  assert.ok(Math.abs(m.get('3').pct - 22.2) < 0.1);
  assert.equal(m.has('2'), false);
  // An old row saved for episode 2 alone still shows.
  const old = { key: 'o', kind: 'iptv', title: 'Anbar S01E02', position: 2690, duration: 2700, source: src('2') };
  m = H.episodeMarks([row2, old], row2, order);
  assert.equal(m.get('2').watched, true);
  assert.deepEqual([...H.episodeMarks([], null, order)], []);
});

test('dedupe follows sameTitle exactly, and stays quick on a long history', () => {
  const H = require('../renderer/history-core.js');
  const rows = [];
  for (let i = 0; i < 400; i++) {
    const n = i % 23, host = `h${i % 3}`;
    rows.push([
      { key: `a${i}`, kind: 'iptv', title: `Show ${n} S01E0${i % 9}`, source: { kind: 'iptv', streamType: 'episode', host } },
      { key: `b${i}`, kind: 'iptv', title: `x${i}`, source: { kind: 'iptv', streamType: 'episode', host, seriesId: n, seriesName: `Show ${n}` } },
      { key: `c${n}`, kind: 'music', title: `Song ${n}`, source: { kind: 'music' } },
      { key: `d${i}`, kind: 'media', title: `Show ${n} S01E01`, source: { kind: 'media' } },
    ][i % 4]);
  }
  const slow = [];
  for (const r of rows) if (!slow.some((o) => H.sameTitle(o, r))) slow.push(r);
  assert.deepEqual(H.dedupe(rows).map((r) => r.key), slow.map((r) => r.key));
  const many = Array.from({ length: 20000 }, (_, i) => ({ key: `m${i}`, title: `M${i}`, source: { kind: 'media' } }));
  const t0 = Date.now();
  assert.equal(H.dedupe(many).length, 20000);
  assert.ok(Date.now() - t0 < 1000);
});
