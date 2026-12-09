// renderer/account.js: the Continue-watching gate (Any-link/platform pages
// never save) and the one-time cleanup of already-polluted history.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Account = require('../renderer/account.js');

function fakeLocalStorage() {
  const data = {};
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    _data: data,
  };
}

test('isLinkOnlySource: only plain web pages are link-only', () => {
  // Streaming-platform episode pages still save (App.saveProgress keeps the episode page).
  assert.equal(Account.isLinkOnlySource({ kind: 'web', url: 'https://netflix.com/x', platform: 'netflix' }), false);
  // Video played from a page (playFound sets source.page): resumes through that page.
  assert.equal(Account.isLinkOnlySource({ kind: 'media', url: 'https://cdn.example/v.mp4', page: { url: 'https://netflix.com/x', platform: 'netflix' } }), false);
  // Plain pasted web page (a story site, a random page).
  assert.equal(Account.isLinkOnlySource({ kind: 'web', url: 'https://story.example/ch1' }), true);
  assert.equal(Account.isLinkOnlySource(null), true);
});

test('isLinkOnlySource: YouTube, media files and IPTV still save and resume', () => {
  // YouTube embed carries yt (youtube.js) — resume() dispatches on s.yt.
  assert.equal(Account.isLinkOnlySource({ kind: 'web', url: 'https://www.youtube.com/embed/abc', yt: 'abc' }), false);
  // Direct media file opened from a link.
  assert.equal(Account.isLinkOnlySource({ kind: 'media', url: 'https://cdn.example/film.mp4' }), false);
  // Video played from a plain (non-platform) page has no platform on its page.
  assert.equal(Account.isLinkOnlySource({ kind: 'media', url: 'https://cdn.example/v.mp4', page: undefined }), false);
  // IPTV.
  assert.equal(Account.isLinkOnlySource({ kind: 'iptv', host: 'x', streamType: 'movies', streamId: '1' }), false);
  // Music.
  assert.equal(Account.isLinkOnlySource({ kind: 'music', videoId: 'abc' }), false);
});

test('isLinkOnlyRow: only plain web rows are stale', () => {
  assert.equal(Account.isLinkOnlyRow({ kind: 'web', key: 'web:a', source: { url: 'https://netflix.com/x', platform: 'netflix' } }), false);
  assert.equal(Account.isLinkOnlyRow({ kind: 'web', key: 'web:b', source: { url: 'https://story.example/' } }), true);
  assert.equal(Account.isLinkOnlyRow({ kind: 'web', key: 'web:c', source: { yt: 'abc' } }), false);
  assert.equal(Account.isLinkOnlyRow({ kind: 'iptv', key: 'iptv:x', source: {} }), false);
  assert.equal(Account.isLinkOnlyRow({ kind: 'media', key: 'media:x', source: {} }), false);
});

test('cleanWebHistory: drops plain web rows once, keeps platform/YouTube/IPTV/media', async () => {
  const storage = fakeLocalStorage();
  global.localStorage = storage;
  try {
    Account.user = null; Account.sb = null; // local history path
    Account.history = [
      { key: 'web:n', kind: 'web', title: 'Netflix', source: { kind: 'web', url: 'https://netflix.com/x', platform: 'netflix' }, position: 100, duration: 3600, updated_at: '2026-12-09T00:00:00.000Z' },
      { key: 'web:s', kind: 'web', title: 'Story', source: { kind: 'web', url: 'https://story.example/' }, position: 10, duration: null, updated_at: '2026-12-09T00:00:00.000Z' },
      { key: 'web:yt', kind: 'web', title: 'YT video', source: { kind: 'web', yt: 'abc', url: 'https://www.youtube.com/embed/abc' }, position: 50, duration: null, updated_at: '2026-12-09T00:00:00.000Z' },
      { key: 'iptv:1', kind: 'iptv', title: 'Film', source: { kind: 'iptv' }, position: 5, duration: 100, updated_at: '2026-12-09T00:00:00.000Z' },
    ];
    await Account.cleanWebHistory();
    assert.deepEqual(Account.history.map((h) => h.key), ['web:n', 'web:yt', 'iptv:1']);
    assert.equal(storage._data['sahra.webCleanup.v1'], '1');
    const saved = JSON.parse(storage._data['sahra.history']);
    assert.deepEqual(saved.map((h) => h.key), ['web:n', 'web:yt', 'iptv:1']);

    // Second run is a no-op: nothing is dropped, history is untouched.
    Account.history.push({ key: 'web:late', kind: 'web', title: 'Late', source: { kind: 'web', url: 'https://late.example/' }, position: 0, duration: null, updated_at: '2026-12-09T00:00:00.000Z' });
    await Account.cleanWebHistory();
    assert.ok(Account.history.some((h) => h.key === 'web:late'));
  } finally {
    delete global.localStorage;
    Account.history = [];
  }
});
