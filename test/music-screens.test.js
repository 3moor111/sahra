const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../renderer/music-screens.js');
const MusicLib = require('../renderer/music-lib.js');
const MusicYT = require('../renderer/music-yt.js');
const Core = require('../renderer/media-core.js');
const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('a playlist keeps its colour, and says its length only when it is known', () => {
  assert.equal(S.colour('abc'), S.colour('abc'));
  assert.match(S.colour(''), /^#[0-9a-f]{6}$/);
  assert.equal(S.minutes([{ duration: '3:00' }, { duration: '1:02:00' }]), 65);
  assert.equal(S.minutes([{ duration: '3:00' }, {}, {}]), 0);
  assert.equal(S.minutes([]), 0);
});

test('how much of the playlists YouTube has; a song it no longer offers is not missing', () => {
  assert.deepEqual(S.share([{ songs: [{ item: 'x' }, { item: 'none' }, {}, {}] }]), { all: 4, there: 2, part: 0.5 });
  assert.equal(S.share([]).part, 1);
});

test('each playlist says how it stands with YouTube', () => {
  const storage = mem(), store = MusicLib.createStore(storage);
  store.save({ yt: 'me', playlists: [{ id: 'a', name: 'A', songs: [{ videoId: '1' }] }, { id: 'b', name: 'B', yt: 'PLb', songs: [{ videoId: '1', item: 'i1' }] }, { id: 'c', name: 'C', yt: 'PLc', songs: [{ videoId: '1', item: 'i' }, { videoId: '2' }] }] });
  const yt = MusicYT.create({ store, storage, api: { account: async () => '' } });
  assert.deepEqual(['a', 'b', 'c', 'gone'].map((id) => yt.standing(id)), [{ state: 'here', n: 1 }, { state: 'same', n: 0 }, { state: 'missing', n: 1 }, null]);
  yt.queue({ op: 'push', pid: 'c' }, false);
  assert.equal(yt.standing('c').state, 'sending');
});

test('words: the first good answer comes at once, the slower and better one after', async () => {
  const asked = [];
  Core.setHttp(async ({ url }) => { asked.push(url); if (/lrclib\.net\/api\/get/.test(url)) return { status: 200, text: JSON.stringify({ syncedLyrics: '[00:01.00]Hi', plainLyrics: 'Hi', trackName: 'Song', artistName: 'X', duration: 100 }) }; return { status: 404, text: '' }; });
  const word = { synced: '[00:01.00]<00:01.00>Hi', plain: 'Hi', wordSynced: true, source: 'betterlyrics' };
  const slow = [async () => { await wait(1500); return [word]; }], track = { title: 'Song', artist: 'X', duration: 100, videoId: 'abcdefghijk' };
  const t0 = Date.now(), first = await Core.lyrics({ ...track, quick: true }, slow);
  assert.ok(Date.now() - t0 < 1300);
  assert.equal(first.source, 'lrclib');
  assert.equal(first.more, true);
  const n = asked.length, full = await Core.lyrics(track, slow);
  assert.equal(full.source, 'betterlyrics');
  assert.equal(asked.length, n); // the same search, not a second one
});

test('words: with nothing found anywhere the quick answer is null, not a wait for ever', async () => {
  Core.setHttp(async () => ({ status: 404, text: '' }));
  assert.equal(await Core.lyrics({ title: 'None', artist: 'Y', videoId: 'zzzzzzzzzzz', quick: true }), null);
});
