// renderer/where-core.js: TMDB watch providers -> the app's platforms; search hits.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const W = require('../renderer/where-core.js');

test('platformId maps TMDB provider names to Sahra platforms', () => {
  assert.equal(W.platformId('Netflix'), 'netflix');
  assert.equal(W.platformId('Netflix basic with Ads'), 'netflix');
  assert.equal(W.platformId('Shahid VIP'), 'shahid');
  assert.equal(W.platformId('OSN+'), 'osn');
  assert.equal(W.platformId('Disney Plus'), 'disney');
  assert.equal(W.platformId('Amazon Prime Video'), 'prime');
  assert.equal(W.platformId('Watch It'), 'watchit');
  assert.equal(W.platformId('WATCH IT'), 'watchit');
  assert.equal(W.platformId('Yango Play'), 'yango');
  assert.equal(W.platformId('Apple TV Plus'), 'apple');
  assert.equal(W.platformId('Mubi'), null);
});

test('platformsFrom: Egypt first, subscription or free only, no rent/buy, in platform order', () => {
  const json = { results: {
    EG: { flatrate: [{ provider_name: 'Shahid VIP' }, { provider_name: 'Netflix' }], buy: [{ provider_name: 'Apple TV' }] },
    AE: { flatrate: [{ provider_name: 'OSN+' }] },
  } };
  assert.deepEqual(W.platformsFrom(json), { region: 'EG', ids: ['netflix', 'shahid'] });
});

test('platformsFrom: falls back to the Gulf when Egypt lists nothing of ours', () => {
  const json = { results: { EG: { flatrate: [{ provider_name: 'Mubi' }] }, AE: { ads: [{ provider_name: 'Yango Play' }] } } };
  assert.deepEqual(W.platformsFrom(json), { region: 'AE', ids: ['yango'] });
  assert.deepEqual(W.platformsFrom(null), { region: null, ids: [] });
  assert.deepEqual(W.platformsFrom({ results: { US: { flatrate: [{ provider_name: 'Netflix' }] } } }), { region: null, ids: [] });
});

test('pickResults keeps films and series, drops people, caps the list', () => {
  const json = { results: [
    { media_type: 'person', name: 'Someone' },
    { media_type: 'movie', id: 1, title: 'A' },
    { media_type: 'tv', id: 2, name: 'B' },
    { media_type: 'movie', id: 3 },
  ] };
  const r = W.pickResults(json, 5);
  assert.deepEqual(r.map((x) => [x.id, x.kind]), [[1, 'movies'], [2, 'series']]);
  assert.deepEqual(W.pickResults({}), []);
});
