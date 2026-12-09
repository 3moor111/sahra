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
