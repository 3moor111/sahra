// renderer/music-yt.js: Sahra's likes and playlists kept on the person's YouTube account.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const MusicLib = require('../renderer/music-lib.js');
const MusicYT = require('../renderer/music-yt.js');

function fakeStorage() {
  const data = {};
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
}
const song = (id) => ({ videoId: id, title: 'Song ' + id, artist: 'Artist', album: '', duration: '3:00', art: '' });

/** A YouTube account in memory, with the same calls Sahra makes. */
function fakeYouTube(channel = 'UC1') {
  let n = 0;
  const yt = {
    channel, calls: [], fail: null, staleLiked: null,
    ratings: new Map(), // videoId → like | dislike
    lists: new Map(), // id → { title, items: [{ item, videoId }] }
  };
  const call = (name, ...a) => {
    yt.calls.push([name, ...a]);
    if (yt.fail && yt.fail(name, ...a)) { const e = new Error(`[${yt.fail.kind}] nope`); throw e; }
  };
  const liked = () => [...yt.ratings].filter(([, r]) => r === 'like').map(([id]) => id).reverse();
  yt.api = {
    account: async () => yt.channel,
    rate: async (id, rating) => { call('rate', id, rating); if (rating === 'none') yt.ratings.delete(id); else yt.ratings.set(id, rating); },
    ratings: async (ids) => { call('ratings', ids); return Object.fromEntries(ids.map((id) => [id, yt.ratings.get(id) || 'none'])); },
    liked: async () => { call('liked'); return { songs: (yt.staleLiked || liked()).map(song), complete: true }; },
    playlists: async () => { call('playlists'); return { lists: [...yt.lists].map(([id, p]) => ({ id, title: p.title })), complete: true }; },
    items: async (id) => { call('items', id); return { items: yt.lists.get(id).items.map((x) => ({ item: x.item, song: song(x.videoId) })), complete: true }; },
    createPlaylist: async (title) => { call('createPlaylist', title); const id = 'PL' + ++n; yt.lists.set(id, { title, items: [] }); return id; },
    renamePlaylist: async (id, title) => { call('renamePlaylist', id, title); yt.lists.get(id).title = title; },
    deletePlaylist: async (id) => { call('deletePlaylist', id); if (!yt.lists.delete(id)) throw new Error('[gone] no'); },
    insert: async (id, videoId, position) => { call('insert', id, videoId); const item = 'IT' + ++n; const items = yt.lists.get(id).items; if (Number.isInteger(position)) items.splice(position, 0, { item, videoId }); else items.push({ item, videoId }); return item; },
    insertMany: async (id, ids, position) => {
      const out = [];
      for (const v of ids) { try { out.push(await yt.api.insert(id, v, Number.isInteger(position) ? position + out.length : undefined)); } catch (e) { if (out.length) return out; throw e; } }
      return out;
    },
    deleteItem: async (item) => { call('deleteItem', item); for (const p of yt.lists.values()) p.items = p.items.filter((x) => x.item !== item); },
    moveItem: async (item, id, videoId, pos) => { call('moveItem', item, id, videoId, pos); const p = yt.lists.get(id); const i = p.items.findIndex((x) => x.item === item); const [x] = p.items.splice(i, 1); p.items.splice(pos, 0, x); },
  };
  return yt;
}
function setup(yt, lib) {
  let t = 1_000_000;
  const clock = { now: () => t, add: (ms) => { t += ms; } };
  const store = MusicLib.createStore(fakeStorage());
  if (lib) store.save(lib);
  let changed = 0, stops = [];
  const sync = MusicYT.create({ store, api: yt.api, storage: fakeStorage(), now: clock.now, onChanged: () => changed++, onStop: (k) => stops.push(k) });
  return { store, sync, clock, stops, changed: () => changed };
}
const names = (calls, name) => calls.filter((c) => c[0] === name);

test('first time: Sahra\'s likes and playlists go to YouTube, and YouTube\'s come into Sahra', async () => {
  const yt = fakeYouTube();
  yt.ratings.set('b', 'like');
  yt.lists.set('PLgym', { title: 'Gym', items: [{ item: 'g1', videoId: 'x' }] });
  const { store, sync } = setup(yt, { liked: [{ ...song('a'), at: 5 }], playlists: [{ id: 'road', name: 'Road', songs: [song('s1'), song('s2')] }] });
  assert.equal(await sync.sync(), 'ok');
  const lib = store.load();
  assert.equal(lib.yt, 'UC1');
  assert.equal(lib.ytMove, undefined);
  assert.deepEqual(lib.liked.map((x) => x.videoId).sort(), ['a', 'b']);
  assert.ok(lib.liked.every((x) => x.yt === 'UC1'));
  assert.equal(yt.ratings.get('a'), 'like');
  const road = lib.playlists.find((p) => p.id === 'road');
  assert.ok(road.yt);
  assert.deepEqual(yt.lists.get(road.yt).items.map((x) => x.videoId), ['s1', 's2']);
  assert.ok(road.songs.every((x) => x.item));
  const gym = lib.playlists.find((p) => p.yt === 'PLgym');
  assert.equal(gym.name, 'Gym');
  assert.deepEqual(gym.songs.map((x) => [x.videoId, x.item]), [['x', 'g1']]);
  assert.equal(sync.waiting(), 0);
});

test('a like or an unlike in Sahra is made on YouTube, and a lagging list does not bring it back', async () => {
  const yt = fakeYouTube();
  const { store, sync, clock } = setup(yt);
  await sync.sync();
  store.setLiked(song('c'), true); sync.liked(song('c'), true);
  await sync.flush();
  assert.equal(yt.ratings.get('c'), 'like');
  assert.equal(store.load().liked[0].yt, 'UC1');
  store.setLiked(song('c'), false); sync.liked(song('c'), false);
  await sync.flush();
  assert.equal(yt.ratings.has('c'), false);
  yt.staleLiked = ['c']; // YouTube's list still shows it for a moment
  await sync.sync({ force: true });
  assert.equal(store.isLiked('c'), false);
  yt.staleLiked = null;
  clock.add(20 * 60000);
  store.setDisliked(song('d'), true); sync.disliked(song('d'), true);
  await sync.flush();
  assert.equal(yt.ratings.get('d'), 'dislike');
});

test('a song unliked or disliked on YouTube goes from Sahra\'s likes', async () => {
  const yt = fakeYouTube();
  yt.ratings.set('a', 'like'); yt.ratings.set('b', 'like');
  const { store, sync, clock } = setup(yt);
  await sync.sync();
  assert.equal(store.load().liked.length, 2);
  yt.ratings.delete('a'); yt.ratings.set('b', 'dislike');
  clock.add(20 * 60000);
  await sync.sync();
  assert.equal(store.load().liked.length, 0);
  assert.ok(store.isDisliked('b'));
});

test('playlist changes in Sahra are made on YouTube: add, remove, move, rename, delete', async () => {
  const yt = fakeYouTube();
  const { store, sync } = setup(yt);
  await sync.sync();
  const p = store.createPlaylist('Night', [song('a'), song('b'), song('c')]); sync.pushPlaylist(p.id);
  await sync.flush();
  const id = store.playlist(p.id).yt;
  assert.deepEqual(yt.lists.get(id).items.map((x) => x.videoId), ['a', 'b', 'c']);
  store.addToPlaylist(p.id, [song('d')]); sync.pushPlaylist(p.id);
  await sync.flush();
  assert.deepEqual(yt.lists.get(id).items.map((x) => x.videoId), ['d', 'a', 'b', 'c']);
  const gone = store.removeFromPlaylist(p.id, 1); sync.removedSong(gone);
  await sync.flush();
  assert.deepEqual(yt.lists.get(id).items.map((x) => x.videoId), ['d', 'b', 'c']);
  store.moveInPlaylist(p.id, 2, 0); sync.moved(p.id, 'c');
  await sync.flush();
  assert.deepEqual(yt.lists.get(id).items.map((x) => x.videoId), ['c', 'd', 'b']);
  store.renamePlaylist(p.id, 'Late night'); sync.renamed(p.id);
  await sync.flush();
  assert.equal(yt.lists.get(id).title, 'Late night');
  const del = store.deletePlaylist(p.id); sync.deletedPlaylist(del);
  await sync.flush();
  assert.equal(yt.lists.has(id), false);
  assert.equal(sync.waiting(), 0);
});

test('changes made on YouTube show in Sahra: songs, names, new and deleted playlists', async () => {
  const yt = fakeYouTube();
  yt.lists.set('PL1', { title: 'One', items: [{ item: 'i1', videoId: 'a' }, { item: 'i2', videoId: 'b' }] });
  yt.lists.set('PL2', { title: 'Two', items: [{ item: 'i3', videoId: 'c' }] });
  const { store, sync, clock } = setup(yt);
  await sync.sync();
  const one = store.load().playlists.find((p) => p.yt === 'PL1');
  yt.lists.get('PL1').items = [{ item: 'i2', videoId: 'b' }, { item: 'i9', videoId: 'z' }];
  yt.lists.get('PL1').title = 'Uno';
  yt.lists.delete('PL2');
  yt.lists.set('PL3', { title: 'Three', items: [] });
  clock.add(20 * 60000);
  await sync.sync();
  const lib = store.load();
  const again = lib.playlists.find((p) => p.yt === 'PL1');
  assert.equal(again.id, one.id); // the same Sahra playlist: downloads keep working
  assert.equal(again.name, 'Uno');
  assert.deepEqual(again.songs.map((x) => x.videoId), ['b', 'z']);
  assert.equal(lib.playlists.some((p) => p.yt === 'PL2'), false);
  assert.ok(lib.playlists.some((p) => p.yt === 'PL3'));
});

test('a Sahra playlist with the name of a YouTube one becomes that one, not a second copy', async () => {
  const yt = fakeYouTube();
  yt.lists.set('PLr', { title: 'Road', items: [{ item: 'r1', videoId: 's1' }] });
  const { store, sync } = setup(yt, { playlists: [{ id: 'road', name: 'road', songs: [song('s1'), song('s9')] }] });
  await sync.sync();
  const lib = store.load();
  assert.equal(lib.playlists.length, 1);
  assert.equal(lib.playlists[0].yt, 'PLr');
  assert.equal(names(yt.calls, 'createPlaylist').length, 0);
  assert.deepEqual(yt.lists.get('PLr').items.map((x) => x.videoId), ['s1', 's9']);
});

test('YouTube\'s daily limit: Sahra stops, keeps the changes, and carries on later', async () => {
  const yt = fakeYouTube();
  const { store, sync, clock, stops } = setup(yt);
  await sync.sync();
  yt.fail = Object.assign(() => true, { kind: 'quota' });
  for (const id of ['a', 'b', 'c']) { store.setLiked(song(id), true); sync.liked(song(id), true); }
  assert.equal(await sync.flush(), false);
  assert.deepEqual(stops, ['quota']);
  assert.equal(sync.waiting(), 3);
  assert.equal(await sync.sync({ force: true }), 'paused');
  yt.fail = null;
  clock.add(4 * 3600e3);
  assert.equal(await sync.sync(), 'ok');
  assert.equal(sync.waiting(), 0);
  assert.deepEqual(['a', 'b', 'c'].map((id) => yt.ratings.get(id)), ['like', 'like', 'like']);
});

test('a sign-in that can only read: Sahra says so and keeps the change', async () => {
  const yt = fakeYouTube();
  const { store, sync, stops } = setup(yt);
  await sync.sync();
  yt.fail = Object.assign((name) => name === 'rate', { kind: 'scope' });
  store.setLiked(song('a'), true); sync.liked(song('a'), true);
  await sync.flush();
  assert.deepEqual(stops, ['scope']);
  assert.equal(sync.waiting(), 1);
});

test('another YouTube account: links to the old one are dropped and nothing is copied or removed', async () => {
  const yt = fakeYouTube('UC1');
  yt.ratings.set('a', 'like');
  yt.lists.set('PL1', { title: 'Mine', items: [{ item: 'i1', videoId: 'a' }] });
  const { store, sync } = setup(yt);
  await sync.sync();
  const before = store.load();
  const other = fakeYouTube('UC2');
  other.ratings.set('z', 'like');
  const s2 = MusicYT.create({ store, api: other.api, storage: fakeStorage(), now: () => 9e9 });
  await s2.sync();
  const lib = store.load();
  assert.equal(lib.yt, 'UC2');
  assert.ok(lib.liked.some((x) => x.videoId === 'a' && !x.yt)); // kept in Sahra, not on the new account
  assert.ok(lib.liked.some((x) => x.videoId === 'z' && x.yt === 'UC2'));
  assert.equal(names(other.calls, 'rate').length, 0);
  assert.equal(names(other.calls, 'createPlaylist').length, 0);
  assert.equal(lib.playlists.find((p) => p.name === 'Mine').yt, undefined);
  assert.equal(before.playlists.length, lib.playlists.length);
});

test('nothing is queued for a library not tied to a YouTube account yet', () => {
  const yt = fakeYouTube();
  const { store, sync } = setup(yt);
  store.setLiked(song('a'), true); sync.liked(song('a'), true);
  assert.equal(sync.waiting(), 0);
});

test('the library keeps its YouTube links through normalize and the account sync merge', () => {
  const lib = MusicLib.normalize({ yt: 'UC1', liked: [{ ...song('a'), yt: 'UC1', item: 'x' }], playlists: [{ id: 'p', name: 'P', yt: 'PL1', songs: [{ ...song('a'), item: 'i1' }] }] });
  assert.equal(lib.yt, 'UC1');
  assert.equal(lib.liked[0].yt, 'UC1');
  assert.equal(lib.liked[0].item, undefined);
  assert.equal(lib.playlists[0].yt, 'PL1');
  assert.equal(lib.playlists[0].songs[0].item, 'i1');
  const m = MusicLib.merge({ playlists: [{ id: 'q', name: 'P', songs: [] }] }, lib);
  assert.equal(m.playlists.length, 1);
  assert.equal(m.playlists[0].yt, 'PL1');
  assert.equal(m.yt, 'UC1');
  // A song added to a playlist from another one is not on YouTube in its new playlist yet.
  const store = MusicLib.createStore(fakeStorage());
  store.save(lib);
  const p = store.createPlaylist('New', [{ ...song('a'), item: 'i1' }]);
  assert.equal(p.songs[0].item, undefined);
});

const inList = (yt, id) => yt.lists.get(id).items.map((x) => x.videoId);
/** A linked playlist of a, b, c, d on both sides. */
async function linked() {
  const yt = fakeYouTube();
  yt.lists.set('PL1', { title: 'Mine', items: ['a', 'b', 'c', 'd'].map((v) => ({ item: 'i' + v, videoId: v })) });
  const w = setup(yt);
  await w.sync.sync();
  const pid = w.store.load().playlists[0].id;
  return { yt, pid, ids: () => w.store.playlist(pid).songs.map((x) => x.videoId), ...w };
}

test('a song just added stays, at the top, while YouTube\'s list still lags behind', async () => {
  const { yt, pid, ids, store, sync, clock } = await linked();
  const items = yt.api.items, old = await items('PL1');
  store.addToPlaylist(pid, [song('new')]); sync.pushPlaylist(pid);
  await sync.flush();
  yt.api.items = async () => old;
  await sync.sync({ force: true });
  assert.deepEqual(ids(), ['new', 'a', 'b', 'c', 'd']);
  yt.api.items = items;
  await sync.sync({ force: true });
  assert.deepEqual(ids(), ['new', 'a', 'b', 'c', 'd']);
  // Taken out on YouTube later: it goes from Sahra.
  yt.lists.get('PL1').items.shift();
  clock.add(20 * 60000);
  await sync.sync({ force: true });
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd']);
});

test('songs added while YouTube is being read keep their place, here and on YouTube', async () => {
  const { yt, pid, ids, store, sync } = await linked();
  const items = yt.api.items;
  let once = false;
  yt.api.items = async (id) => {
    const r = await items(id);
    if (!once) { once = true; store.addToPlaylist(pid, [song('n1'), song('n2')]); store.moveInPlaylist(pid, 1, 3); sync.queue({ op: 'push', pid }, false); }
    return r;
  };
  await sync.sync({ force: true });
  assert.deepEqual(ids(), ['n1', 'a', 'b', 'n2', 'c', 'd']);
  assert.deepEqual(inList(yt, 'PL1'), ['n1', 'a', 'b', 'n2', 'c', 'd']);
});

test('a song just taken out does not come back from a lagging list', async () => {
  const { yt, pid, ids, store, sync } = await linked();
  const old = await yt.api.items('PL1');
  sync.removedSong(store.removeFromPlaylist(pid, 1));
  await sync.flush();
  yt.api.items = async () => old;
  await sync.sync({ force: true });
  assert.deepEqual(ids(), ['a', 'c', 'd']);
});

test('a song taken out while it is on its way to YouTube goes from there too', async () => {
  const { yt, pid, ids, store, sync } = await linked();
  const insert = yt.api.insert;
  yt.api.insert = async (...a) => { const item = await insert(...a); store.removeFromPlaylist(pid, 0); return item; };
  store.addToPlaylist(pid, [song('new')]); sync.pushPlaylist(pid);
  await sync.flush();
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd']);
  assert.deepEqual(inList(yt, 'PL1'), ['a', 'b', 'c', 'd']);
});

test('a playlist YouTube sorts by itself still takes new songs', async () => {
  const { yt, pid, store, sync } = await linked();
  const insert = yt.api.insert;
  yt.api.insert = async (id, v, place) => { if (place !== undefined) throw new Error('[sort] no places'); return insert(id, v); };
  store.addToPlaylist(pid, [song('new')]); sync.pushPlaylist(pid);
  assert.equal(await sync.flush(), true);
  assert.ok(inList(yt, 'PL1').includes('new'));
  assert.equal(sync.missing(), 0);
});

test('many songs, more than one ask: in order where places count and where new songs go on top', async () => {
  for (const top of [false, true]) {
    const { yt, pid, store, sync } = await linked();
    const many = yt.api.insertMany, lots = Array.from({ length: 108 }, (_, i) => song('n' + i));
    let asks = 0;
    yt.api.insertMany = (id, ids, place) => { asks++; return many(id, ids, top ? 0 : place); };
    const had = inList(yt, 'PL1');
    store.addToPlaylist(pid, lots); sync.pushPlaylist(pid);
    assert.equal(await sync.flush(), true);
    const want = store.load().playlists[0].songs.map((x) => x.videoId).filter((v) => !had.includes(v));
    assert.equal(asks, 3);
    assert.deepEqual(inList(yt, 'PL1').filter((v) => !had.includes(v)), want);
    assert.equal(sync.missing(), 0);
  }
});

test('an answer for only the last few songs: the rest are asked for again, in order', async () => {
  const { yt, pid, store, sync } = await linked();
  const insert = yt.api.insert;
  yt.api.insertMany = async (id, ids, place) => [await insert(id, ids[ids.length - 1], place)];
  store.addToPlaylist(pid, ['x', 'y', 'z'].map(song)); sync.pushPlaylist(pid);
  assert.equal(await sync.flush(), true);
  assert.deepEqual(inList(yt, 'PL1'), store.load().playlists[0].songs.map((x) => x.videoId));
});

test('a change YouTube refuses does not hold back the ones after it, and its song counts as missing there', async () => {
  const { yt, pid, store, sync } = await linked();
  yt.fail = Object.assign((name) => name === 'insert', { kind: 'refused' });
  store.addToPlaylist(pid, [song('new')]); sync.pushPlaylist(pid);
  store.setLiked(song('q'), true); sync.liked(song('q'), true);
  assert.equal(await sync.flush(), true);
  assert.equal(yt.ratings.get('q'), 'like');
  assert.equal(sync.waiting(), 0);
  assert.equal(sync.missing(), 1);
});

test('undoing a removal puts the song back in its own place, here and on YouTube', async () => {
  const { yt, pid, ids, store, sync } = await linked();
  const removed = store.removeFromPlaylist(pid, 2);
  sync.removedSong(removed);
  await sync.flush();
  // The same steps as the Undo button in music-ui.js.
  store.addToPlaylist(pid, [{ ...removed, item: '' }]);
  store.moveInPlaylist(pid, 0, 2);
  sync.pushPlaylist(pid);
  await sync.flush();
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd']);
  assert.deepEqual(inList(yt, 'PL1'), ['a', 'b', 'c', 'd']);
  await sync.sync({ force: true });
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd']);
});

test('songs that never reached YouTube: the person sends the old ones, later ones go by themselves', async () => {
  const { yt, pid, store, sync, clock } = await linked();
  // Many from before: two in a linked playlist (not beside each other), one in a playlist YouTube never had.
  const lib = JSON.parse(JSON.stringify(store.load()));
  lib.playlists[0].songs.splice(1, 0, song('x')); lib.playlists[0].songs.push(song('y'));
  lib.playlists.push({ id: 'own', name: 'Own', songs: [song('z')], createdAt: 1 });
  store.save(lib);
  const again = MusicYT.create({ store, api: yt.api, storage: fakeStorage(), now: clock.now });
  await again.sync({ force: true });
  assert.equal(again.missing(), 3);
  assert.equal(names(yt.calls, 'insert').length, 0);
  assert.equal(await again.sendMissing(), 'ok');
  assert.equal(again.missing(), 0);
  assert.deepEqual(inList(yt, 'PL1'), ['a', 'x', 'b', 'c', 'd', 'y']);
  assert.deepEqual(inList(yt, store.playlist('own').yt), ['z']);
  // Added on a device whose change was lost: it goes at the next whole read, with nothing asked.
  store.addToPlaylist(pid, [song('lost')]);
  await again.sync({ force: true });
  assert.equal(again.missing(), 0);
  assert.equal(inList(yt, 'PL1')[0], 'lost');
});

test('a song YouTube keeps refusing is tried again by itself once a day, not at every read', async () => {
  const { yt, pid, store, sync, clock } = await linked();
  yt.fail = Object.assign((name) => name === 'insert', { kind: 'refused' });
  store.addToPlaylist(pid, [song('bad')]);
  for (let i = 0; i < 4; i++) await sync.sync({ force: true });
  assert.equal(names(yt.calls, 'insert').length, 1);
  clock.add(25 * 3600e3);
  await sync.sync({ force: true });
  assert.equal(names(yt.calls, 'insert').length, 2);
});

test('a song YouTube does not show for now stays in Sahra', async () => {
  const { yt, ids, sync } = await linked();
  const items = yt.api.items;
  yt.api.items = async (id) => { const r = await items(id); return { ...r, items: r.items.filter((x) => x.item !== 'ib'), held: ['ib'] }; };
  await sync.sync({ force: true });
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd']);
});

test('songs liked in YouTube Music before take their place among the likes, and a like it does not list is asked about once a day', async () => {
  const yt = fakeYouTube();
  for (const v of ['c', 'b', 'a']) yt.ratings.set(v, 'like');
  const { store, sync } = setup(yt);
  await sync.sync();
  assert.deepEqual(store.load().liked.map((x) => x.videoId), ['a', 'b', 'c']);
  yt.staleLiked = ['a', 'old', 'b']; // "old" is new to Sahra; "c" is not on the list, though still liked
  yt.ratings.set('old', 'like');
  await sync.sync({ force: true });
  assert.deepEqual(store.load().liked.map((x) => x.videoId), ['a', 'old', 'b', 'c']);
  await sync.sync({ force: true });
  assert.equal(names(yt.calls, 'ratings').length, 1);
});

test('a forced sync asked for during an ordinary one still reads YouTube', async () => {
  const { yt, ids, sync } = await linked();
  yt.lists.get('PL1').items.push({ item: 'ie', videoId: 'e' });
  sync.sync();
  await sync.sync({ force: true });
  assert.deepEqual(ids(), ['a', 'b', 'c', 'd', 'e']);
});

test('two minutes after a change in Sahra, what is changed on YouTube in the same playlist shows', async () => {
  const { yt, pid, ids, store, sync, clock } = await linked();
  store.addToPlaylist(pid, [song('new')]); sync.pushPlaylist(pid);
  store.moveInPlaylist(pid, 1, 3); sync.moved(pid, 'a');
  await sync.flush();
  assert.deepEqual(inList(yt, 'PL1'), ['new', 'b', 'c', 'a', 'd']);
  clock.add(2 * 60000);
  const p = yt.lists.get('PL1');
  p.items = [{ item: 'iz', videoId: 'z' }, p.items[4], ...p.items.slice(1, 4)]; // z added at the top, d moved up, "new" taken out
  await sync.sync({ force: true });
  assert.deepEqual(ids(), ['z', 'd', 'b', 'c', 'a']);
});

test('a list of likes that was not read whole takes no like out of Sahra', async () => {
  const yt = fakeYouTube();
  yt.ratings.set('a', 'like'); yt.ratings.set('b', 'like');
  const { store, sync } = setup(yt);
  await sync.sync();
  yt.ratings.delete('b');
  const liked = yt.api.liked;
  yt.api.liked = async () => ({ ...(await liked()), complete: false });
  await sync.sync({ force: true });
  assert.equal(store.isLiked('b'), true);
  yt.api.liked = liked;
  await sync.sync({ force: true });
  assert.equal(store.isLiked('b'), false);
});
