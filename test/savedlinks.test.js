// renderer/savedlinks.js: saved-links store — folders/links CRUD,
// delete-moves-to-unsorted, shape normalization.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const SavedLinks = require('../renderer/savedlinks.js');

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    _data: data,
  };
}

test('normalize: null and garbage become empty state', () => {
  assert.deepEqual(SavedLinks.normalize(null), { folders: [], links: [] });
  assert.deepEqual(SavedLinks.normalize('junk'), { folders: [], links: [] });
  assert.deepEqual(SavedLinks.normalize({ folders: 'no', links: 42 }), { folders: [], links: [] });
});

test('normalize: an old array shape loads as Unsorted links; bad entries are dropped', () => {
  const s = SavedLinks.normalize([
    { url: 'https://a.example/', title: 'A' },
    { url: '   ' },
    { title: 'no url' },
    null,
  ]);
  assert.equal(s.folders.length, 0);
  assert.equal(s.links.length, 1);
  assert.equal(s.links[0].url, 'https://a.example/');
  assert.equal(s.links[0].folderId, null);
});

test('normalize: unknown folderId falls back to Unsorted', () => {
  const s = SavedLinks.normalize({
    folders: [{ id: 'f1', name: 'Films' }],
    links: [{ id: 'l1', url: 'https://a.example/', folderId: 'missing' }],
  });
  assert.equal(s.links[0].folderId, null);
});

test('folders: add / rename / delete moves links to Unsorted, never deletes them', () => {
  const store = SavedLinks.createStore(fakeStorage());
  const f = store.addFolder('  Films  ');
  assert.ok(f && f.name === 'Films');
  assert.equal(store.addFolder('   '), null);
  store.saveLink('https://a.example/', 'A', f.id);
  store.saveLink('https://b.example/', 'B', f.id);
  assert.equal(store.linksIn(f.id).length, 2);

  const renamed = store.renameFolder(f.id, 'Movies');
  assert.equal(renamed.name, 'Movies');
  assert.equal(store.renameFolder(f.id, '   '), null);
  assert.equal(store.load().folders[0].name, 'Movies');

  store.deleteFolder(f.id);
  const s = store.load();
  assert.equal(s.folders.length, 0);
  assert.equal(s.links.length, 2);
  assert.ok(s.links.every((l) => l.folderId === null));
});

test('saveLink: new link lands first; saving again moves it (upsert by URL)', () => {
  const store = SavedLinks.createStore(fakeStorage());
  const f1 = store.addFolder('Films');
  const f2 = store.addFolder('Stories');
  const l = store.saveLink('https://a.example/', 'A', f1.id);
  assert.equal(l.folderId, f1.id);
  store.saveLink('https://b.example/', 'B', null);
  assert.equal(store.load().links[0].url, 'https://b.example/');

  const moved = store.saveLink('https://a.example/', 'A', f2.id);
  assert.equal(moved.id, l.id);
  assert.equal(moved.folderId, f2.id);
  assert.equal(store.load().links.length, 2);
  assert.equal(store.saveLink('   ', 'X', null), null);
});

test('moveLink / removeLink round-trip through storage', () => {
  const storage = fakeStorage();
  const store = SavedLinks.createStore(storage);
  const f = store.addFolder('Films');
  const l = store.saveLink('https://a.example/', 'A', null);
  assert.equal(store.moveLink(l.id, f.id).folderId, f.id);
  assert.equal(store.moveLink(l.id, 'nope').folderId, null); // unknown folder -> Unsorted
  assert.equal(store.moveLink('nope', f.id), null);

  const removed = store.removeLink(l.id);
  assert.equal(removed.id, l.id);
  assert.equal(store.load().links.length, 0);
  assert.equal(store.removeLink(l.id), null);
  // persisted as JSON under the versioned key
  const saved = JSON.parse(storage._data[SavedLinks.KEY]);
  assert.deepEqual(Object.keys(saved).sort(), ['folders', 'links']);
});

// ---------- account sync ----------

test('merge: folders by id (same name made on two devices becomes one), links by URL, nothing lost', () => {
  const a = { folders: [{ id: 'f1', name: 'Films' }], links: [{ id: 'l1', url: 'https://a.example/', title: 'A', folderId: 'f1', addedAt: 2 }] };
  const b = { folders: [{ id: 'f9', name: 'films' }, { id: 'f2', name: 'Live' }], links: [
    { id: 'x', url: 'https://a.example/', title: 'A again', folderId: null, addedAt: 5 },
    { id: 'l2', url: 'https://b.example/', title: 'B', folderId: 'f9', addedAt: 3 },
    { id: 'l3', url: 'https://c.example/', title: 'C', folderId: 'f2', addedAt: 1 },
  ] };
  const m = SavedLinks.merge(a, b);
  assert.deepEqual(m.folders.map((f) => f.id), ['f1', 'f2']);
  assert.deepEqual(m.links.map((l) => l.url), ['https://b.example/', 'https://a.example/', 'https://c.example/']);
  assert.equal(m.links.find((l) => l.url === 'https://a.example/').folderId, 'f1'); // a wins
  assert.equal(m.links.find((l) => l.url === 'https://b.example/').folderId, 'f1'); // remapped to the same-name folder
  assert.equal(m.links.find((l) => l.url === 'https://c.example/').folderId, 'f2');
});

function fakeRemote(initial) {
  const r = { copy: initial, pushes: 0, fail: false };
  r.pull = async () => (r.fail ? undefined : r.copy === undefined ? null : JSON.parse(JSON.stringify(r.copy)));
  r.push = async (st) => { if (r.fail) throw new Error('offline'); r.pushes++; r.copy = JSON.parse(JSON.stringify(st)); };
  return r;
}
function setup(remoteCopy, user = 'u1') {
  const storage = fakeStorage();
  const sync = { schedule() {} };
  const store = SavedLinks.createStore(storage, () => sync.schedule());
  const remote = fakeRemote(remoteCopy);
  let who = user;
  Object.assign(sync, SavedLinks.createSync({ store, remote, userId: () => who, storage, delayMs: 0 }));
  return { storage, store, remote, sync, setUser: (u) => (who = u) };
}

test('sync: first sign-in on a device merges its links into the account copy once', async () => {
  const { store, remote, sync } = setup({ folders: [], links: [{ id: 'r', url: 'https://remote.example/', title: 'R', addedAt: 9 }] });
  store.saveLink('https://local.example/', 'L');
  assert.equal(await sync.pull(), true);
  const urls = store.load().links.map((l) => l.url).sort();
  assert.deepEqual(urls, ['https://local.example/', 'https://remote.example/']);
  assert.deepEqual(remote.copy.links.map((l) => l.url).sort(), urls);
  assert.equal(sync.synced(), true);
});

test('sync: no account copy yet and nothing local still marks the device synced', async () => {
  const { remote, sync } = setup(undefined);
  await sync.pull();
  assert.equal(sync.synced(), true);
  assert.deepEqual(remote.copy, { folders: [], links: [] });
});

test('sync: after the first merge the account copy wins, so a delete elsewhere stays deleted', async () => {
  const { store, remote, sync } = setup(undefined);
  store.saveLink('https://a.example/', 'A');
  store.saveLink('https://b.example/', 'B');
  await sync.pull();
  remote.copy.links = remote.copy.links.filter((l) => l.url !== 'https://a.example/'); // deleted on the phone
  assert.equal(await sync.pull(), true);
  assert.deepEqual(store.load().links.map((l) => l.url), ['https://b.example/']);
  assert.equal(await sync.pull(), false); // nothing new
});

test('sync: local changes push only after the first merge', async () => {
  const { store, remote, sync } = setup(undefined);
  store.saveLink('https://a.example/', 'A');
  await sync.flush();
  assert.equal(remote.pushes, 0); // not merged yet: pushing now could wipe the account copy
  await sync.pull();
  const n = remote.pushes;
  store.saveLink('https://c.example/', 'C');
  await sync.flush();
  assert.equal(remote.pushes, n + 1);
  assert.ok(remote.copy.links.some((l) => l.url === 'https://c.example/'));
});

test('sync: offline or no table yet changes nothing and keeps local links', async () => {
  const { store, remote, sync } = setup(undefined);
  remote.fail = true;
  store.saveLink('https://a.example/', 'A');
  assert.equal(await sync.pull(), false);
  assert.equal(sync.synced(), false);
  assert.equal(store.load().links.length, 1);
});

test('sync: signing out clears links that belong to the account; never-synced links stay', async () => {
  const one = setup(undefined);
  one.store.saveLink('https://a.example/', 'A');
  await one.sync.pull();
  one.sync.signedOut('u1');
  assert.equal(one.store.load().links.length, 0);

  const two = setup(undefined);
  two.remote.fail = true;
  two.store.saveLink('https://a.example/', 'A');
  await two.sync.pull();
  two.sync.signedOut('u1');
  assert.equal(two.store.load().links.length, 1);
});

test('sync: signed out, nothing is read or pushed', async () => {
  const { store, remote, sync, setUser } = setup(undefined);
  setUser(null);
  store.saveLink('https://a.example/', 'A');
  assert.equal(await sync.pull(), false);
  await sync.flush();
  assert.equal(remote.pushes, 0);
});
