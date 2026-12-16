// renderer/music-lib.js: Sahra's music library (likes, playlists, saved albums/artists),
// its account sync, listening stats and recent searches.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const MusicLib = require('../renderer/music-lib.js');

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; }, _data: data };
}
const song = (id, extra = {}) => ({ videoId: id, title: 'Song ' + id, artist: 'Artist', album: '', duration: '3:00', art: '', ...extra });

test('normalize: garbage becomes an empty library', () => {
  assert.deepEqual(MusicLib.normalize(null), { liked: [], disliked: [], playlists: [], albums: [], artists: [] });
  assert.deepEqual(MusicLib.normalize({ liked: 'x', playlists: [{ name: '' }, null] }), { liked: [], disliked: [], playlists: [], albums: [], artists: [] });
});

test('like and dislike exclude each other; a liked song is liked once', () => {
  const store = MusicLib.createStore(fakeStorage());
  assert.equal(store.setLiked(song('a'), true), true);
  store.setLiked(song('a'), true);
  assert.equal(store.load().liked.length, 1);
  assert.equal(store.isLiked('a'), true);
  store.setDisliked(song('a'), true);
  assert.equal(store.isLiked('a'), false);
  assert.equal(store.isDisliked('a'), true);
  store.setLiked(song('a'), true);
  assert.equal(store.isDisliked('a'), false);
});

test('playlists: create, add (no doubles), move, remove, rename, delete', () => {
  const changes = [];
  const store = MusicLib.createStore(fakeStorage(), () => changes.push(1));
  const p = store.createPlaylist('  Gym  ', [song('a')]);
  assert.equal(p.name, 'Gym');
  assert.equal(store.addToPlaylist(p.id, [song('a'), song('b'), song('c')]), 2);
  // New songs go on top, newest first, in the order they were added together.
  assert.deepEqual(store.playlist(p.id).songs.map((s) => s.videoId), ['b', 'c', 'a']);
  store.addToPlaylist(p.id, [song('d')]);
  assert.deepEqual(store.playlist(p.id).songs.map((s) => s.videoId), ['d', 'b', 'c', 'a']);
  store.moveInPlaylist(p.id, 3, 0);
  assert.deepEqual(store.playlist(p.id).songs.map((s) => s.videoId), ['a', 'd', 'b', 'c']);
  assert.equal(store.removeFromPlaylist(p.id, 1).videoId, 'd');
  store.renamePlaylist(p.id, 'Run');
  assert.equal(store.playlist(p.id).name, 'Run');
  assert.equal(store.createPlaylist('   '), null);
  store.deletePlaylist(p.id);
  assert.equal(store.playlist(p.id), null);
  assert.ok(changes.length >= 6);
});

test('songs keep only the fields a song needs', () => {
  const store = MusicLib.createStore(fakeStorage());
  store.setLiked({ ...song('a', { artistId: 'UC1' }), huge: { x: 1 } }, true);
  const s = store.load().liked[0];
  assert.equal(s.huge, undefined);
  assert.equal(s.artistId, 'UC1');
});

test('saved albums and followed artists', () => {
  const store = MusicLib.createStore(fakeStorage());
  assert.equal(store.setSaved('albums', { browseId: 'MPRE1', title: 'Album' }, true), true);
  assert.equal(store.isSaved('albums', 'MPRE1'), true);
  store.setSaved('artists', { browseId: 'UC1', title: 'A' }, true);
  store.setSaved('artists', { browseId: 'UC1', title: 'A' }, false);
  assert.equal(store.isSaved('artists', 'UC1'), false);
  assert.equal(store.setSaved('nope', { browseId: 'x' }, true), false);
});

test('merge: the first sign-in on a device keeps both sides', () => {
  const a = { liked: [{ ...song('a'), at: 2 }], playlists: [{ id: 'p1', name: 'Mix', songs: [song('a')] }] };
  const b = { liked: [{ ...song('b'), at: 1 }, { ...song('a'), at: 1 }], playlists: [{ id: 'p9', name: 'mix', songs: [song('b')] }, { id: 'p2', name: 'Other', songs: [] }] };
  const m = MusicLib.merge(a, b);
  assert.deepEqual(m.liked.map((s) => s.videoId), ['a', 'b']);
  assert.equal(m.playlists.length, 2);
  assert.deepEqual(m.playlists[0].songs.map((s) => s.videoId), ['a', 'b']);
});

test('sync: merges once, then the account copy wins; signing out clears the device', async () => {
  const storage = fakeStorage();
  let remote = { liked: [{ ...song('r'), at: 5 }] };
  const pushed = [];
  const store = MusicLib.createStore(storage);
  store.setLiked(song('l'), true);
  const sync = MusicLib.createSync({ store, storage, userId: () => 'u1', remote: { pull: async () => remote, push: async (s) => { pushed.push(s); remote = s; } } });
  assert.equal(await sync.pull(), true);
  assert.deepEqual(store.load().liked.map((s) => s.videoId).sort(), ['l', 'r']);
  remote = { liked: [] };
  assert.equal(await sync.pull(), true);
  assert.equal(store.load().liked.length, 0);
  store.setLiked(song('z'), true);
  await sync.flush();
  assert.equal(remote.liked[0].videoId, 'z');
  sync.signedOut('u1');
  assert.equal(store.load().liked.length, 0);
});

test('sync: a missing table (undefined) leaves the device alone', async () => {
  const storage = fakeStorage();
  const store = MusicLib.createStore(storage);
  store.setLiked(song('l'), true);
  const sync = MusicLib.createSync({ store, storage, userId: () => 'u1', remote: { pull: async () => undefined, push: async () => { throw new Error('no table'); } } });
  assert.equal(await sync.pull(), false);
  assert.equal(store.isLiked('l'), true);
});

test('stats: plays and listening time by month, top songs and artists', () => {
  const stats = MusicLib.createStats(fakeStorage());
  const t = new Date(2026, 11, 5).getTime();
  stats.play(song('a'), t); stats.play(song('a'), t); stats.play(song('b', { artist: 'B' }), t);
  stats.listen(song('a'), 120, t); stats.listen(song('b', { artist: 'B' }), 300, t);
  const sum = stats.summary(['2026-12']);
  assert.equal(sum.plays, 3);
  assert.equal(sum.sec, 420);
  assert.equal(sum.songs[0].videoId, 'b');
  assert.equal(sum.artists[0].name, 'B');
  assert.equal(stats.summary(['2025-01']).plays, 0);
});

test('recent searches: newest first, no doubles, at most 12', () => {
  const r = MusicLib.createRecent(fakeStorage());
  for (let i = 0; i < 15; i++) r.add('q' + i);
  r.add('Q14');
  const l = r.load();
  assert.equal(l.length, 12);
  assert.equal(l[0], 'Q14');
  assert.equal(l.filter((x) => x.toLowerCase() === 'q14').length, 1);
  r.add('a');
  assert.equal(r.load()[0], 'Q14');
});

test('shuffled keeps every song', () => {
  const list = [1, 2, 3, 4, 5, 6];
  const s = MusicLib.shuffled(list);
  assert.deepEqual([...s].sort(), list);
  assert.deepEqual(list, [1, 2, 3, 4, 5, 6]);
});

test('interleave mixes radios one by one, each song once', () => {
  const a = [{ videoId: 'a1' }, { videoId: 's' }, { videoId: 'a3' }];
  const b = [{ videoId: 'b1' }, { videoId: 's' }];
  const out = MusicLib.interleave([a, b, null]).map((x) => x.videoId);
  assert.deepStrictEqual(out, ['a1', 'b1', 's', 'a3']);
});

test('voiceCommand: buttons and songs, English and Arabic', () => {
  assert.deepStrictEqual(MusicLib.voiceCommand('Next'), { action: 'next' });
  assert.deepStrictEqual(MusicLib.voiceCommand('اللي بعده'), { action: 'next' });
  assert.deepStrictEqual(MusicLib.voiceCommand('وقف'), { action: 'pause' });
  assert.deepStrictEqual(MusicLib.voiceCommand('play hello adele'), { query: 'hello adele' });
  assert.deepStrictEqual(MusicLib.voiceCommand('شغل عمرو دياب'), { query: 'عمرو دياب' });
  assert.deepStrictEqual(MusicLib.voiceCommand('ويجز'), { query: 'ويجز' });
});
