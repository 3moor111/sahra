// renderer/addon-store.js: the Streaming addons on the device and on the account.
// The list used to be a plain array at 'sahra.addons' on one device only; it now follows the account
// (user_docs, kind 'addons') like My list does, and the old array is moved over on the first read.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const AddonStore = require('../renderer/addon-store.js');

function fakeStorage(seed = {}) {
  const data = { ...seed };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    _data: data,
  };
}

const addon = (n) => ({ url: `https://${n}.example/manifest.json`, id: n, name: n.toUpperCase(), description: 'd', logo: '',
  resources: [{ name: 'catalog', types: ['movie'], idPrefixes: undefined }],
  catalogs: [{ type: 'movie', id: 'top', name: 'Top', search: true, genres: ['Drama'], browse: true }], configurable: false });
const names = (state) => (state.addons || state).map((a) => a.name);

test('addons: junk dropped, one per address, in the order they were added', () => {
  const list = AddonStore.normalize([addon('a'), { name: 'no address' }, null, addon('b'), addon('a'), { url: 'https://c.example/manifest.json' }]);
  assert.deepEqual(names(list), ['A', 'B']);
  assert.deepEqual(Object.keys(list.addons[0]).sort(), ['catalogs', 'configurable', 'description', 'id', 'logo', 'name', 'resources', 'url']);
  assert.deepEqual(list.addons[0].resources, [{ name: 'catalog', types: ['movie'] }], 'an empty idPrefixes list is left out');
});

test('addons: the old array on this device is moved over once, then forgotten', () => {
  const storage = fakeStorage({ 'sahra.addons': JSON.stringify([addon('a'), addon('b')]) });
  const store = AddonStore.createStore(storage);
  assert.deepEqual(names(store.addons()), ['A', 'B'], 'nothing lost');
  assert.ok(storage.getItem('sahra.addons.v2'), 'the new key holds them');
  assert.equal(storage.getItem('sahra.addons'), null, 'the old key is gone');

  // Signing out clears this device's copy; the old array must not come back.
  store.clear();
  assert.deepEqual(store.addons(), []);
});

test('addons: a merge keeps both sides, keeps the order, and keeps a delete deleted', () => {
  const state = (...l) => ({ addons: l.map(addon) });
  const base = state('a', 'b', 'c');
  const mine = state('a', 'c'); // B removed here
  const theirs = state('a', 'b', 'c', 'd'); // D added there
  assert.deepEqual(names(AddonStore.merge3(base, mine, theirs)), ['A', 'C', 'D']);
  // First meeting: nothing is lost, this device's order first.
  assert.deepEqual(names(AddonStore.merge3(null, state('a'), state('b'))), ['A', 'B']);
  assert.deepEqual(names(AddonStore.merge3(null, state('b'), state('a'))), ['B', 'A']);
});

test('addons: a change here goes to the account, a change there comes back', async () => {
  const storage = fakeStorage();
  const remote = { state: null, ver: 0 };
  const store = AddonStore.createStore(storage, () => {});
  const sync = AddonStore.createSync({
    store,
    remote: {
      pull: async () => (remote.state ? { state: remote.state, ver: remote.ver } : null),
      push: async (state) => { remote.state = state; remote.ver += 1; return remote.ver; },
      peek: async () => (remote.state ? remote.ver : null),
    },
    userId: () => 'u1',
    storage,
  });

  store.set([addon('a'), addon('b')]);
  await sync.pull(); // the first meeting is a pull, as it is when the account is read
  assert.deepEqual(names(remote.state), ['A', 'B'], 'the account has them');

  // Another device adds one.
  remote.state = { addons: [...remote.state.addons, AddonStore.clean(addon('c'))] };
  remote.ver += 1;
  assert.equal(await sync.poll(), true, 'the change was brought over');
  assert.deepEqual(names(store.addons()), ['A', 'B', 'C']);
  assert.equal(remote.ver, 2, 'and was not pushed straight back');
});

// An addon switched off keeps its place and its streams; only its lists go.
test('an addon switched off survives saving and the merge, and keeps its order', () => {
  const a = { ...addon('a'), off: true };
  const kept = AddonStore.normalize([a, addon('b')]);
  assert.equal(kept.addons[0].off, true, 'off is kept');
  assert.equal(kept.addons[0].name, 'A');
  const merged = AddonStore.merge([a], [addon('b')]);
  assert.deepEqual(merged.addons.map((x) => [x.name, !!x.off]), [['A', true], ['B', false]], 'off survives a merge, order too');
  const three = AddonStore.merge3([a], [a], [a]);
  assert.equal(three.addons[0].off, true, 'off survives a three-way merge');
  assert.equal(AddonStore.clean(addon('c')).off, undefined, 'an addon that is on carries no flag');
});

// Cinemeta's "New" catalog needs a genre; the flag has to come back after the list is saved and read.
test('a catalog that needs a genre keeps that after saving', () => {
  const c = { ...addon('a'), catalogs: [{ type: 'movie', id: 'year', name: 'New', search: false, genres: ['2024'], browse: true, needsGenre: true }] };
  const kept = AddonStore.normalize([c]);
  assert.equal(kept.addons[0].catalogs[0].needsGenre, true);
  assert.equal(kept.addons[0].catalogs[0].browse, true);
  assert.deepEqual(kept.addons[0].catalogs[0].genres, ['2024']);
});
