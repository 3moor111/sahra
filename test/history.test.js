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

/** A stand-in for the Supabase client: one watch_history table, at most 1000 rows per answer. */
function fakeSb(table) {
  const calls = { full: 0, deletes: [] };
  const from = () => {
    const q = { op: 'select', a: 0, b: 999 };
    const run = () => {
      if (q.op === 'delete') {
        calls.deletes.push(q.keys.length);
        for (const k of q.keys) table.delete(k);
        return { error: null };
      }
      if (q.op === 'upsert') { for (const r of [].concat(q.rows)) table.set(r.key, r); return { error: null }; }
      const all = [...table.values()].sort((x, y) => y.updated_at.localeCompare(x.updated_at) || x.key.localeCompare(y.key));
      if (!q.count) calls.full++;
      return { data: all.slice(q.a, Math.min(q.b + 1, q.a + 1000)), count: all.length, error: calls.fail ? { message: 'offline' } : null };
    };
    Object.assign(q, {
      select: (_c, o) => { q.count = o?.count; return q; }, eq: () => q, order: () => q,
      limit: (n) => { q.b = n - 1; return q; }, range: (a, b) => { q.a = a; q.b = b; return q; },
      delete: () => { q.op = 'delete'; return q; }, in: (_k, keys) => { q.keys = keys; return q; },
      upsert: (rows) => { q.op = 'upsert'; q.rows = rows; return q; },
      then: (ok, no) => Promise.resolve().then(run).then(ok, no),
    });
    return q;
  };
  return { from, calls };
}
const oldRow = (i, kind = 'music') => ({ key: `${kind}:${i}`, kind, title: `T${i}`, source: { kind }, position: 50, duration: 1000, updated_at: new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString() });

test('watch history is kept for good: thousands of rows are read, saved over and cleared whole', async () => {
  global.localStorage = fakeLocalStorage();
  localStorage.setItem('sahra.webCleanup.v1', '1');
  const table = new Map();
  table.set('media:film', { ...oldRow(0, 'media'), key: 'media:film', title: 'Old film' }); // the oldest, under 2500 songs
  for (let i = 1; i <= 2500; i++) table.set(`music:${i}`, oldRow(i));
  const sb = fakeSb(table);
  try {
    Account.user = { id: 'u' }; Account.sb = sb; Account.history = [];
    await Account.loadHistory();
    assert.equal(Account.history.length, 2501);
    assert.equal(Account.history.at(-1).title, 'Old film');

    await Account.saveProgress({ kind: 'music', videoId: 'new', title: 'New' }, 5, 100);
    assert.equal(Account.history.length, 2502);
    assert.ok(Account.history.some((h) => h.key === 'media:film'));

    // Nothing changed: the minute's look does not read everything again.
    sb.calls.full = 0;
    await Account.refreshHistory();
    assert.equal(sb.calls.full, 0);
    // Another device added a title.
    table.set('media:other', { ...oldRow(1, 'media'), key: 'media:other', updated_at: '2099-01-01T00:00:00.000Z' });
    await Account.refreshHistory();
    assert.equal(Account.history.length, 2503);

    // A failed read never empties what is shown.
    sb.calls.fail = true;
    await Account.loadHistory(); await Account.refreshHistory();
    assert.equal(Account.history.length, 2503);
    sb.calls.fail = false;

    const removed = await Account.removeHistory(Account.history.map((h) => h.key));
    assert.equal(table.size, 0);
    assert.ok(Math.max(...sb.calls.deletes) <= 40);
    await Account.restoreHistory(removed);
    assert.equal(table.size, 2503);
  } finally { delete global.localStorage; Account.user = null; Account.sb = null; Account.history = []; }
});

test('watch history without an account is not cut either', async () => {
  global.localStorage = fakeLocalStorage();
  try {
    Account.user = null; Account.sb = null; Account.history = [];
    for (let i = 0; i < 120; i++) await Account.saveProgress({ kind: 'media', url: `https://x.example/${i}.mp4`, title: `F${i}` }, 60, 600);
    assert.equal(JSON.parse(localStorage.getItem('sahra.history')).length, 120);
  } finally { delete global.localStorage; Account.history = []; }
});
