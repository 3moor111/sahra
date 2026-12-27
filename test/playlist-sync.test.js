// IPTV playlists on the account (renderer/user-docs.js, kind "playlists"): what is kept, and that the same
// provider added on two devices is one entry. Run: node --test test/playlist-sync.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const UserDocs = require('../renderer/user-docs.js');

function memStore() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
const spec = UserDocs.SPECS.playlists;

test('a playlist keeps its login and gets one key per provider', () => {
  const a = spec.clean({ id: 'x1', type: 'xtream', name: 'Home', server: 'http://Example.com:8080/', username: 'omar', password: 'secret', m3u: '', synced: true, at: 5 });
  assert.equal(a.password, 'secret');
  assert.equal(a.server, 'http://Example.com:8080/');
  assert.equal(a.id, undefined); // the device's own id stays on the device
  const b = spec.clean({ type: 'xtream', name: 'Other name', server: 'example.com:8080', username: 'omar', password: 'secret' });
  assert.equal(a.k, b.k); // the same provider and user, typed a little differently
  assert.notEqual(a.k, spec.clean({ type: 'xtream', server: 'example.com:8080', username: 'someone', password: 'x' }).k);
});

test('broken entries are dropped', () => {
  assert.equal(spec.clean(null), null);
  assert.equal(spec.clean({ type: 'xtream', server: '', username: 'a' }), null);
  assert.equal(spec.clean({ type: 'm3u', m3u: '' }), null);
  assert.equal(spec.clean({ type: 'other', m3u: 'http://x' }), null);
  assert.ok(spec.clean({ type: 'm3u', name: '', m3u: 'http://host/get.php?u=1' }).name);
});

test('two devices with different playlists end up with both, and a removal carries over', () => {
  const list = UserDocs.createList(spec, memStore());
  const home = { type: 'xtream', name: 'Home', server: 'a.com', username: 'u', password: 'p', at: 2 };
  const tv = { type: 'm3u', name: 'TV', m3u: 'http://b.com/list.m3u', at: 1 };
  const mine = list.normalize({ items: [home] });
  const theirs = list.normalize({ items: [tv] });
  const merged = list.merge3(null, mine, theirs);
  assert.deepEqual(merged.items.map((x) => x.name).sort(), ['Home', 'TV']);
  // Later: this device removed TV, the other device still has the earlier copy.
  const after = list.merge3(merged, list.normalize({ items: [home] }), merged);
  assert.deepEqual(after.items.map((x) => x.name), ['Home']);
});
