// renderer/vote-core.js: title matching for the vote's "where is it?" search, and source labels.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../renderer/vote-core.js');
const S = require('../server/vote.js');

test('normTitle drops accents, Arabic marks, years and tags', () => {
  assert.equal(C.normTitle('Al-Ḥubb (2019) [4K]'), 'al hubb');
  assert.equal(C.normTitle('الحُبّ'), C.normTitle('الحب'));
  assert.equal(C.normTitle('أحمد'), C.normTitle('احمد'));
  assert.equal(C.normTitle('مدرسة'), C.normTitle('مدرسه'));
  assert.equal(C.normTitle('مستشفى'), C.normTitle('مستشفي'));
  assert.equal(C.normTitle('رمـــضان'), C.normTitle('رمضان'));
});

test('matchTitles: all words, best match first', () => {
  const items = [{ name: 'The Matrix Reloaded' }, { name: 'The Matrix' }, { name: 'Matrixx' }, { name: 'Other' }];
  const r = C.matchTitles(items, 'matrix');
  assert.equal(r[0].name, 'The Matrix');
  assert.ok(!r.some((x) => x.name === 'Other'));
  assert.deepEqual(C.matchTitles(items, 'reloaded matrix').map((x) => x.name), ['The Matrix Reloaded']);
  assert.equal(C.matchTitles(items, 'matrix', 1).length, 1);
  assert.deepEqual(C.matchTitles(items, '  '), []);
  assert.equal(C.matchTitles([{ name: 'Matrix' }, { name: 'The Matrix' }], 'matrix')[0].name, 'Matrix', 'exact first');
});

test('badge and Netflix search link', () => {
  assert.equal(C.badge({ kind: 'web', url: 'https://www.netflix.com/title/1' }), 'netflix');
  assert.equal(C.badge({ kind: 'web', url: 'https://youtu.be/x', yt: 'x' }), 'youtube');
  assert.equal(C.badge({ kind: 'web', url: 'https://example.com' }), 'link');
  assert.equal(C.badge({ kind: 'iptv', title: 'x' }), 'iptv');
  assert.ok(C.netflixSearchUrl('a b').startsWith('https://www.netflix.com/search?q='));
  assert.ok(C.netflixSearchUrl('a b').endsWith('a%20b'));
});

test('sourceKey matches the server', () => {
  for (const s of [
    { kind: 'web', url: 'https://www.youtube.com/watch?v=abc', yt: 'abc' },
    { kind: 'web', url: 'https://x.com/a' },
    { kind: 'web', url: 'https://www.netflix.com/eg-en/title/80100172?trkid=1' },
    { kind: 'web', url: 'https://youtu.be/abcdEFG1234?t=3' },
    { kind: 'web', url: 'https://m.youtube.com/shorts/abcdEFG1234' },
    { kind: 'web', url: 'https://www.example.com/p/?b=2&a=1&utm_medium=x#h' },
    { kind: 'web', url: 'not a url' },
    { kind: 'iptv', host: 'tv.example.com', streamType: 'movies', streamId: '9' },
    { kind: 'iptv', title: 'Film', relayOnly: true, ownerId: 'c' },
  ]) assert.equal(C.sourceKey(s), S.sourceKey(s));
});

test('ytId reads watch, youtu.be, Shorts, live and embed links', () => {
  for (const u of ['https://www.youtube.com/watch?v=abcdEFG1234', 'https://youtu.be/abcdEFG1234', 'https://m.youtube.com/shorts/abcdEFG1234', 'https://youtube.com/live/abcdEFG1234?si=1', 'https://www.youtube.com/embed/abcdEFG1234']) assert.equal(C.ytId(u), 'abcdEFG1234', u);
  assert.equal(C.ytId('https://example.com/watch?v=abcdEFG1234'), '');
});
