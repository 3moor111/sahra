// The shared "My list" and "Continue watching" of every ready site (renderer/ready-site.js).
const test = require('node:test');
const assert = require('node:assert');
const store = new Map();
global.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
const RS = require('../renderer/ready-site.js');
const UD = require('../renderer/user-docs.js');

test('my list: add, has, remove, newest first, per site', () => {
  const a = { kind: 'show', id: 'a', url: 'u1', title: 'A' }, b = { kind: 'movie', id: 'b', url: 'u2', title: 'B' };
  assert.equal(RS.toggle('x', a), true);
  assert.equal(RS.toggle('x', b), true);
  assert.deepEqual(RS.mylist('x').map((i) => i.title), ['B', 'A']);
  assert.equal(RS.has('x', a), true);
  assert.equal(RS.has('y', a), false);
  assert.equal(RS.toggle('x', a), false);
  assert.deepEqual(RS.mylist('x').map((i) => i.title), ['B']);
});

test('my list is a UserDocs list that syncs (kind rs_<site>) and keeps the old local list', () => {
  store.set('sahra.mylist.old', JSON.stringify([{ kind: 'movie', id: '7', url: 'u', title: 'Old', at: 5 }]));
  assert.deepEqual(RS.mylist('old').map((i) => i.title), ['Old']);
  assert.ok(UD.SPECS.rs_old);
  assert.equal(RS.docs('old').kind, 'rs_old');
});

test('continue rows: only the site\'s own, started past 5 s', () => {
  global.Account = { history: [
    { key: '1', position: 100, source: { platform: 'x', url: 'ok' } },
    { key: '2', position: 3, source: { platform: 'x', url: 'ok' } },
    { key: '3', position: 100, source: { platform: 'z', url: 'ok' } },
    { key: '4', position: 100, source: { platform: 'x', url: 'no' } },
  ] };
  assert.deepEqual(RS.continueRows('x', (h) => h.source.url === 'ok').map((h) => h.key), ['1']);
});
