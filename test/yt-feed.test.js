const test = require('node:test');
const assert = require('node:assert');
const YTFeed = require('../renderer/yt-feed.js');

test('paged: a list that comes in order, each video once, until its end', async () => {
  const asked = [], pages = { t1: { items: ['c', 'd'], more: 't2' }, t2: { items: ['e'], more: '' } };
  const p = YTFeed.paged({ items: ['a', 'b', 'c'].map((videoId) => ({ videoId })), more: 't1' }, async (t) => { asked.push(t); return { ...pages[t], items: pages[t].items.map((videoId) => ({ videoId })) }; });
  const ids = (l) => l.map((v) => v.videoId).join('');
  assert.equal(ids(await p.next(3)), 'abc');
  assert.deepEqual([asked.length, p.done], [0, false]);
  assert.equal(ids(await p.next(1)), 'd');
  assert.equal(ids(await p.next(5)), 'e');
  assert.deepEqual([p.done, ids(p.got), asked], [true, 'abcde', ['t1', 't2']]);
});

// Three channels: a busy one (a video a day), a quiet one (one a month) and one that fails.
const day = (d) => new Date(Date.UTC(2026, 11, 17) - d * 86400000).toISOString();
const channel = (name, every, count) => Array.from({ length: count }, (_, i) => ({ videoId: `${name}${i}`, published: day(i * every) }));
const data = { busy: channel('b', 1, 200), quiet: channel('q', 30, 10) };

function fakeFetch(calls) {
  return async (id, token) => {
    calls.push(id);
    if (!data[id]) throw new Error('404');
    const at = Number(token || 0), page = data[id].slice(at, at + 20);
    return { items: page, next: at + 20 < data[id].length ? String(at + 20) : '' };
  };
}

test('merges every channel by date, page after page, to the end', async () => {
  const calls = [];
  const p = YTFeed.merger(['busy', 'quiet', 'gone'], fakeFetch(calls));
  const first = await p.next(40);
  assert.equal(first.length, 40);
  for (let i = 1; i < first.length; i++) assert.ok(first[i - 1].published >= first[i].published);
  assert.ok(first.some((v) => v.videoId === 'q0') && first.some((v) => v.videoId === 'q1'), 'a quiet channel lands in its place');
  const all = [...first];
  while (!p.done) { const more = await p.next(40); if (!more.length) break; all.push(...more); }
  assert.equal(all.length, 210, 'nothing stops at a certain day');
  assert.equal(new Set(all.map((v) => v.videoId)).size, 210);
  for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].published >= all[i].published);
  assert.equal(p.got.length, 210);
  assert.equal(calls.filter((c) => c === 'gone').length, 1, 'a failing list is asked once');
});

test('two scrolls at once read each page once', async () => {
  const calls = [];
  const p = YTFeed.merger(['busy', 'quiet'], fakeFetch(calls));
  const [a, b] = await Promise.all([p.next(30), p.next(30)]);
  assert.equal(a.length + b.length, 60);
  assert.equal(new Set([...a, ...b].map((v) => v.videoId)).size, 60);
  assert.ok(a[a.length - 1].published >= b[0].published);
});
