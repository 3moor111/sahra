// renderer/whatsnew.js: shown once after an update, never on a fresh install, in the app's language.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const W = require('../renderer/whatsnew.js');

function storage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); },
    key: (i) => Object.keys(data)[i] ?? null, get length() { return Object.keys(data).length; }, _data: data,
  };
}
const current = Object.keys(W.NOTES)[0];

test('compare reads versions as numbers', () => {
  assert.equal(W.compare('0.10.0', '0.9.9'), 1);
  assert.equal(W.compare('0.6.0', '0.6'), 0);
  assert.equal(W.compare('0.5.4', '0.6.0'), -1);
});

test('every card has an animation and a title and text in both languages', () => {
  for (const [v, n] of Object.entries(W.NOTES)) {
    assert.ok(n.items.length, v);
    for (const it of n.items) {
      assert.match(it.a, /^[a-z]+$/, v);
      if (it.s) assert.match(it.s, /^[a-z]+$/, v); // a picture of that very change (wnScene in app.js)
      for (const l of ['ar', 'en']) { assert.equal(it[l].length, 2, `${v} ${it.a} ${l}`); assert.ok(it[l][0] && it[l][1], `${v} ${it.a} ${l}`); }
    }
  }
  const ar = W.notesFor(current, 'ar');
  assert.equal(ar.length, W.NOTES[current].items.length);
  assert.deepEqual(ar[0], { a: W.NOTES[current].items[0].a, s: W.NOTES[current].items[0].s, title: W.NOTES[current].items[0].ar[0], text: W.NOTES[current].items[0].ar[1] });
  assert.equal(W.notesFor(current, 'fr')[0].title, W.NOTES[current].items[0].en[0]);
  assert.equal(W.notesFor('9.9.9', 'en'), null);
});

test('fresh install: nothing shown, version remembered', () => {
  const s = storage();
  assert.equal(W.check(current, s), false);
  assert.equal(s._data[W.SEEN_KEY], current);
});

test('upgrade from a version before this screen (data, no seen version): shown until closed, then not', () => {
  const s = storage({ 'sahra.settings': '{}' });
  assert.equal(W.check(current, s), true);
  assert.equal(W.check(current, s), true); // never closed (the app quit before it showed): shown again
  W.markSeen(current, s);
  assert.equal(W.check(current, s), false);
});

test('upgrade from an older seen version: shown; same or older: not; no notes: not', () => {
  assert.equal(W.check(current, storage({ [W.SEEN_KEY]: '0.0.1' })), true);
  assert.equal(W.check(current, storage({ [W.SEEN_KEY]: current })), false);
  assert.equal(W.check(current, storage({ [W.SEEN_KEY]: '99.0.0' })), false);
  assert.equal(W.shouldShow({ seen: '0.0.1', current: '9.9.9', hasData: true }), false);
});

test('the current app version has notes', () => {
  const pkg = require('../package.json');
  assert.ok(W.NOTES[pkg.version], `add What's new notes for ${pkg.version}`);
});

test('a test build (0.6.0-test.3) shows the notes of 0.6.0, once', () => {
  assert.equal(W.base('0.6.0-test.3'), '0.6.0');
  assert.deepEqual(W.notesFor(current + '-test.3', 'en'), W.notesFor(current, 'en'));
  const s = storage({ [W.SEEN_KEY]: '0.5.4' });
  assert.equal(W.check(current + '-test.3', s), true);
  assert.equal(s._data[W.SEEN_KEY], '0.5.4'); // not seen until the person closes it
  W.markSeen(current + '-test.3', s);
  assert.equal(s._data[W.SEEN_KEY], current + '-test.3');
  assert.equal(W.check(current + '-test.3', s), false); // same build opened again
  assert.equal(W.check(current, s), false); // the real release after the test build: already seen
});

test('every new test build shows the cards once, even a fresh install', () => {
  const s = storage({ [W.SEEN_KEY]: current + '-test.3' });
  assert.equal(W.check(current + '-test.4', s), true);
  W.markSeen(current + '-test.4', s);
  assert.equal(W.check(current + '-test.4', s), false);
  assert.equal(W.check(current + '-test.5', s), true);
  assert.equal(W.check(current + '-test.5', storage({})), true);
});

test('the newest version\'s cards each show a picture of the real change (s), not the generic animation', () => {
  for (const it of W.NOTES[current].items) assert.ok(it.s, current + ' ' + it.a + ' has no scene');
});
