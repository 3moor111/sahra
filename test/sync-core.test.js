// renderer/sync-core.js + the music library, saved links and user-docs lists on two devices sharing
// one account copy: changes from both are kept, deletes stay deleted, a write in between is retried.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const SyncCore = require('../renderer/sync-core.js');
const MusicLib = require('../renderer/music-lib.js');
const SavedLinks = require('../renderer/savedlinks.js');
const UserDocs = require('../renderer/user-docs.js');

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
/** The account copy, with versions like the real table (a write with an old version is refused). */
function account() {
  const a = { row: null, n: 0, writes: 0, before: null };
  a.remote = () => ({
    pull: async () => (a.row ? { state: JSON.parse(JSON.stringify(a.row.state)), ver: a.row.ver } : null),
    peek: async () => (a.row ? a.row.ver : null),
    push: async (state, ver) => {
      if (a.before) { const f = a.before; a.before = null; await f(); } // another device writes first
      if ((a.row ? a.row.ver : null) !== (ver || null)) throw Object.assign(new Error('conflict'), { conflict: true });
      a.writes++;
      a.row = { state: JSON.parse(JSON.stringify(state)), ver: 'v' + ++a.n };
      return a.row.ver;
    },
  });
  return a;
}
const song = (id) => ({ videoId: id, title: 'T' + id, artist: 'A' });
function musicDevice(acc) {
  const storage = fakeStorage();
  const store = MusicLib.createStore(storage);
  const sync = MusicLib.createSync({ store, storage, userId: () => 'u1', remote: acc.remote(), delayMs: 0 });
  return { store, sync, liked: () => store.load().liked.map((s) => s.videoId).sort() };
}

test('mergeList: both sides add, either side removes, first meeting joins', () => {
  const k = (x) => x;
  assert.deepEqual(SyncCore.mergeList(['a', 'b'], ['a', 'b', 'c'], ['a', 'b', 'd'], k).sort(), ['a', 'b', 'c', 'd']);
  assert.deepEqual(SyncCore.mergeList(['a', 'b'], ['a'], ['a', 'b', 'd'], k), ['a', 'd']);
  assert.deepEqual(SyncCore.mergeList(null, ['a'], ['b'], k).sort(), ['a', 'b']);
  // This device moved b to the top: its order is kept, and the other side's addition stays next to its neighbour.
  assert.deepEqual(SyncCore.mergeList(['a', 'b', 'c'], ['b', 'a', 'c'], ['a', 'x', 'b', 'c'], k), ['b', 'a', 'x', 'c']);
});

test('music: a like on each of two devices, made between syncs, is kept on both', async () => {
  const acc = account();
  const phone = musicDevice(acc), pc = musicDevice(acc);
  phone.store.setLiked(song('a'), true);
  await phone.sync.pull();
  await pc.sync.pull();
  assert.deepEqual(pc.liked(), ['a']);
  // Both like something before hearing from the other (this used to wipe the phone's like).
  phone.store.setLiked(song('p'), true);
  pc.store.setLiked(song('c'), true);
  await phone.sync.flush();
  await pc.sync.flush();
  await phone.sync.poll();
  assert.deepEqual(acc.row.state.liked.map((s) => s.videoId).sort(), ['a', 'c', 'p']);
  assert.deepEqual(pc.liked(), ['a', 'c', 'p']);
  assert.deepEqual(phone.liked(), ['a', 'c', 'p']);
});

test('music: an unlike on one device is gone on the other, even if that device liked something meanwhile', async () => {
  const acc = account();
  const phone = musicDevice(acc), pc = musicDevice(acc);
  phone.store.setLiked(song('a'), true);
  phone.store.setLiked(song('b'), true);
  await phone.sync.pull();
  await pc.sync.pull();
  phone.store.setLiked(song('a'), false);
  await phone.sync.flush();
  pc.store.setLiked(song('c'), true);
  await pc.sync.flush();
  await phone.sync.poll();
  assert.deepEqual(pc.liked(), ['b', 'c']);
  assert.deepEqual(phone.liked(), ['b', 'c']);
});

test('music: a write by another device in between is read again, not overwritten', async () => {
  const acc = account();
  const phone = musicDevice(acc), pc = musicDevice(acc);
  await phone.sync.pull();
  await pc.sync.pull();
  pc.store.setLiked(song('c'), true);
  acc.before = async () => { phone.store.setLiked(song('p'), true); await phone.sync.flush(); };
  await pc.sync.flush();
  assert.deepEqual(acc.row.state.liked.map((s) => s.videoId).sort(), ['c', 'p']);
});

test('music: playlists, a song added on each device and a rename on one', async () => {
  const acc = account();
  const phone = musicDevice(acc), pc = musicDevice(acc);
  const p = phone.store.createPlaylist('Road', [song('1')]);
  await phone.sync.pull();
  await pc.sync.pull();
  phone.store.addToPlaylist(p.id, [song('2')]);
  pc.store.addToPlaylist(p.id, [song('3')]);
  pc.store.renamePlaylist(p.id, 'Road trip');
  await phone.sync.flush();
  await pc.sync.flush();
  await phone.sync.poll();
  for (const d of [phone, pc]) {
    const pl = d.store.playlist(p.id);
    assert.equal(pl.name, 'Road trip');
    assert.deepEqual(pl.songs.map((s) => s.videoId).sort(), ['1', '2', '3']);
  }
});

test('poll: nothing is read again when nothing changed anywhere', async () => {
  const acc = account();
  const phone = musicDevice(acc);
  phone.store.setLiked(song('a'), true);
  await phone.sync.pull();
  const writes = acc.writes;
  assert.equal(await phone.sync.poll(), false);
  assert.equal(acc.writes, writes);
});

test('a device synced by an older Sahra (no base kept) takes the account copy as it is', async () => {
  const acc = account();
  acc.row = { state: { liked: [{ ...song('r'), at: 1 }] }, ver: 'v0' };
  const storage = fakeStorage();
  storage.setItem('sahra.musicLib.synced.u1', '1');
  const store = MusicLib.createStore(storage);
  store.setLiked(song('old'), true); // removed elsewhere since, as far as this device can tell
  const sync = MusicLib.createSync({ store, storage, userId: () => 'u1', remote: acc.remote() });
  await sync.pull();
  assert.deepEqual(store.load().liked.map((s) => s.videoId), ['r']);
});

test('signing out forgets the base, so signing in again joins instead of deleting', async () => {
  const acc = account();
  const phone = musicDevice(acc);
  phone.store.setLiked(song('a'), true);
  await phone.sync.pull();
  phone.sync.signedOut('u1');
  assert.deepEqual(phone.liked(), []);
  await phone.sync.pull();
  assert.deepEqual(phone.liked(), ['a']);
  assert.deepEqual(acc.row.state.liked.map((s) => s.videoId), ['a']);
});

test('saved links: one link saved on each device, both kept', async () => {
  const acc = account();
  const dev = () => { const storage = fakeStorage(); const store = SavedLinks.createStore(storage); return { store, sync: SavedLinks.createSync({ store, storage, userId: () => 'u1', remote: acc.remote(), delayMs: 0 }) }; };
  const a = dev(), b = dev();
  await a.sync.pull(); await b.sync.pull();
  a.store.saveLink('https://a.example/', 'A');
  b.store.saveLink('https://b.example/', 'B');
  await a.sync.flush(); await b.sync.flush(); await a.sync.poll();
  for (const d of [a, b]) assert.deepEqual(d.store.load().links.map((l) => l.url).sort(), ['https://a.example/', 'https://b.example/']);
});

test('user docs: music history from two devices, newest first, one entry per song', async () => {
  const acc = account();
  const dev = () => {
    const storage = fakeStorage();
    const list = UserDocs.createList(UserDocs.SPECS.music_history, storage);
    return { list, sync: SyncCore.createSync({ name: 'doc.music_history', store: list, normalize: list.normalize, merge3: list.merge3, remote: acc.remote(), userId: () => 'u1', storage, delayMs: 0 }) };
  };
  const a = dev(), b = dev();
  a.list.add(song('x'), 1); await a.sync.pull();
  b.list.add(song('y'), 2); await b.sync.pull();
  a.list.add(song('x'), 3); await a.sync.flush(); await b.sync.poll();
  assert.deepEqual(b.list.items().map((s) => s.videoId), ['x', 'y']);
  b.list.empty(); await b.sync.flush(); await a.sync.poll();
  assert.deepEqual(a.list.items(), []);
});

test('user docs: the old history and searches are brought in once', () => {
  const storage = fakeStorage();
  storage.setItem('sahra.musicHistory', JSON.stringify([song('new'), song('old')]));
  storage.setItem('sahra.musicRecent.v1', JSON.stringify(['amr diab', 'wegz']));
  assert.deepEqual(UserDocs.createList(UserDocs.SPECS.music_history, storage).items().map((s) => s.videoId), ['new', 'old']);
  assert.deepEqual(UserDocs.createList(UserDocs.SPECS.music_searches, storage).items().map((s) => s.q), ['amr diab', 'wegz']);
});

test('my list: the same IPTV provider and user give the same key on any device, without the password', () => {
  const k1 = UserDocs.providerKey({ id: 'local1', type: 'xtream', server: 'http://Example.com:8080/', username: 'omar', password: 'secret' });
  const k2 = UserDocs.providerKey({ id: 'other', type: 'xtream', server: 'example.com:8080', username: 'omar', password: 'changed' });
  assert.equal(k1, k2);
  assert.notEqual(k1, UserDocs.providerKey({ type: 'xtream', server: 'example.com:8080', username: 'ali' }));
  assert.ok(!k1.includes('omar') && !k1.includes('example'));
  assert.equal(UserDocs.providerKey({ type: 'm3u', m3u: 'http://x.tv/get.php?username=a&password=b' }), UserDocs.providerKey({ type: 'm3u', m3u: 'http://x.tv/get.php?username=c&password=d' }));
  const list = UserDocs.createList(UserDocs.SPECS.mylist, fakeStorage());
  list.add({ p: k1, kind: 'movies', id: 7, name: 'Film', url: 'http://x.tv/movie/u/p/7.mp4' });
  assert.equal(list.items()[0].url, undefined); // addresses (which can hold the login) stay off the account
  assert.equal(list.has({ p: k1, kind: 'movies', id: '7' }), true);
});

test('a banner closed with its X stays closed (same list on every device), and can be opened again', () => {
  const list = UserDocs.createList(UserDocs.SPECS.dismissed, fakeStorage());
  assert.equal(list.has({ id: 'wrap-banner-2026' }), false);
  list.add({ id: 'wrap-banner-2026' });
  assert.equal(list.has({ id: 'wrap-banner-2026' }), true);
  assert.equal(list.has({ id: 'wrap-banner-2027' }), false); // next year's recap gets its own banner
  list.add({ id: 'bad id <script>' });
  assert.equal(list.items().length, 1);
  list.remove({ id: 'wrap-banner-2026' });
  assert.equal(list.has({ id: 'wrap-banner-2026' }), false);
});
