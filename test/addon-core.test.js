const test = require('node:test');
const assert = require('node:assert');
const A = require('../renderer/addon-core.js');

const manifest = { id: 'x.test', name: 'Test', types: ['movie', 'series'], idPrefixes: ['tt'],
  resources: ['catalog', 'meta', { name: 'stream', types: ['movie'] }],
  catalogs: [{ type: 'movie', id: 'top', extra: [{ name: 'search' }] }, { type: 'movie', id: 'year', extra: [{ name: 'genre', isRequired: true }] }] };
const addon = A.parseManifest(manifest, 'https://addon.example/manifest.json');
const reply = (body) => async () => ({ ok: true, json: async () => body });

test('addon address: https and stremio links only', () => {
  assert.equal(A.manifestUrl(' stremio://addon.example/manifest.json '), 'https://addon.example/manifest.json');
  assert.equal(A.manifestUrl('http://127.0.0.1:7000/manifest.json'), 'http://127.0.0.1:7000/manifest.json');
  for (const bad of ['http://addon.example/manifest.json', 'https://addon.example/', 'file:///manifest.json', 'nonsense']) assert.equal(A.manifestUrl(bad), '', bad);
});

test('manifest: lists that open alone or search, and what it serves', () => {
  assert.equal(A.parseManifest({ name: 'no id' }, 'u'), null);
  // A required genre is a default to fill in, not a reason to hide the list: Cinemeta's "New" was invisible.
  assert.deepEqual(addon.catalogs.map((c) => [c.id, c.search, c.browse, !!c.needsGenre]), [['top', true, true, false], ['year', false, true, true]]);
  assert.ok(A.serves(addon, 'stream', 'movie', 'tt1'));
  assert.ok(!A.serves(addon, 'stream', 'series', 'tt1:1:1'));
  assert.ok(!A.serves(addon, 'stream', 'movie', 'kitsu:1'));
});

test('resource addresses keep the addon path and encode what is typed', () => {
  const a = { url: 'https://addon.example/cfg/manifest.json' };
  assert.equal(A.resourceUrl(a, 'stream', 'series', 'tt1:1:2'), 'https://addon.example/cfg/stream/series/tt1%3A1%3A2.json');
  assert.equal(A.resourceUrl(a, 'catalog', 'movie', 'top', { search: 'blue elephant' }), 'https://addon.example/cfg/catalog/movie/top/search=blue%20elephant.json');
});

test('streams: direct links play, including ones that ask for their own headers; torrents and outside links do not', () => {
  const r = A.parseStreams({ streams: [
    { url: 'https://v.example/a.m3u8', name: 'HD' },
    { ytId: 'dQw4w9WgXcQ' },
    { infoHash: '08ADA5A7A6183AAE1E09D831DF6748D566095A10', fileIdx: 2, sources: ['dht:abc'] },
    { externalUrl: 'https://x.example' }, { url: 'magnet:?xt=1' },
    { url: 'https://v.example/b.mp4', behaviorHints: { proxyHeaders: { request: { Referer: 'https://v.example/' } } } },
  ] });
  assert.deepEqual(r.streams.map((s) => [s.kind, s.hls]), [['url', true], ['youtube', undefined], ['torrent', undefined], ['url', false]]);
  assert.deepEqual(r.streams[2], { kind: 'torrent', infoHash: '08ada5a7a6183aae1e09d831df6748d566095a10', fileIdx: 2, sources: ['dht:abc'], label: '', detail: '' });
  assert.deepEqual(r.streams[3].proxyHeaders, { request: { Referer: 'https://v.example/' } }, 'the headers are kept for the local server');
  assert.equal(r.streams[0].proxyHeaders, undefined, 'a plain link carries none');
  assert.equal(r.skipped, 2);
});

test('search: one card per title, a failing addon does not break it', async () => {
  const metas = { metas: [{ id: 'tt1', type: 'movie', name: 'One' }, { id: 'tt1', type: 'movie', name: 'One again' }, { id: 'tt2' }] };
  assert.deepEqual((await A.search(reply(metas), [addon], 'one')).map((m) => m.name), ['One']);
  assert.deepEqual(await A.search(async () => ({ ok: false, status: 500 }), [addon], 'one'), []);
});

test('episodes come in order; streams answer per addon, errors included', async () => {
  const meta = A.parseMeta({ meta: { id: 'tt9', type: 'series', name: 'S', videos: [{ id: 'tt9:2:1', season: 2, episode: 1 }, { id: 'tt9:1:2', season: 1, episode: 2 }] } });
  assert.deepEqual(meta.episodes.map((e) => e.id), ['tt9:1:2', 'tt9:2:1']);
  const r = await A.streams(async () => { throw new Error('offline'); }, [addon], 'movie', 'tt1');
  assert.deepEqual(r, [{ addon: 'Test', streams: [], skipped: 0, error: 'offline' }]);
});

test('meta: an episode keeps its own text', () => {
  const meta = A.parseMeta({ meta: { id: 'tt9', type: 'series', name: 'S', videos: [
    { id: 'tt9:1:1', season: 1, episode: 1, name: 'Pilot', overview: 'A teacher gets bad news.' },
    { id: 'tt9:1:2', season: 1, episode: 2, name: 'Cat in the Bag', description: 'He decides to cook.' },
    { id: 'tt9:1:3', season: 1, episode: 3, name: 'No text' },
    { id: 'tt9:1:4', season: 1, episode: 4, name: 'Long', overview: 'x'.repeat(2000) },
  ] } });
  assert.deepEqual(meta.episodes.map((e) => e.overview.slice(0, 24)), ['A teacher gets bad news.', 'He decides to cook.', '', 'xxxxxxxxxxxxxxxxxxxxxxxx']);
  assert.equal(meta.episodes[3].overview.length, 800, 'an episode text is capped');
  assert.equal(meta.episodes[2].overview, '', 'no text is an empty string, not undefined');
});

test('directory: every addon in the collection is listed, and stream addons are marked', () => {
  const entry = (name, extra) => ({ transportUrl: `https://${name}.example/manifest.json`, manifest: { id: name, name, types: ['movie'], resources: ['catalog'], ...extra } });
  const all = A.parseDirectory([entry('lists'), entry('play', { resources: ['stream'] }), entry('adult', { behaviorHints: { adult: true } }),
    entry('subs', { resources: [{ name: 'subtitles' }] }), { transportUrl: 'https://broken.example/manifest.json', manifest: { name: 'no id' } }]);
  assert.deepEqual(all.map((a) => a.name), ['lists', 'play', 'adult', 'subs'], 'nothing is hidden; an address that is not a manifest is not an addon');
  assert.deepEqual(all.map(A.givesStreams), [false, true, false, false]);
});

test('subtitles: Arabic first, SRT turned into VTT, old Arabic encoding read', () => {
  const subs = A.parseSubtitles({ subtitles: [{ url: 'https://s.example/e', lang: 'eng' }, { url: 'https://s.example/f', lang: 'fre' }, { url: 'https://s.example/a', lang: 'ar' }] });
  assert.deepEqual(subs.map((s) => s.lang), ['ara', 'eng']);
  assert.equal(A.toVtt('1\r\n00:00:01,500 --> 00:00:02,000\r\nhi'), 'WEBVTT\n\n1\n00:00:01.500 --> 00:00:02.000\nhi');
  assert.equal(A.decodeSubtitle(new Uint8Array([0xe3, 0xd1])), 'مر');
});
