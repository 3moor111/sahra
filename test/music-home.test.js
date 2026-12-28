const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../renderer/yt-parse.js');
const H = require('../renderer/music-home.js');

const tx = (s) => ({ simpleText: s });
const tile = (type, title, by, go) => ({ tileRenderer: { contentType: 'TILE_CONTENT_TYPE_' + type, header: { tileHeaderRenderer: { thumbnail: { thumbnails: [{ url: 'https://i/' + title, width: 320, height: 180 }] }, thumbnailOverlays: [{ thumbnailOverlayTimeStatusRenderer: { text: tx('3:10'), style: 'DEFAULT' } }] } },
  metadata: { tileMetadataRenderer: { title: tx(title), lines: [{ lineRenderer: { items: [{ lineItemRenderer: { text: tx(by) } }] } }] } }, onSelectCommand: go } });
const video = (id, by = 'Artist') => tile('VIDEO', 'Song ' + id, by, { watchEndpoint: { videoId: id, playlistId: 'RD' + id } });
const list = (id, title = id, videoId) => tile('PLAYLIST', title, 'A, B and others', videoId ? { watchEndpoint: { videoId, playlistId: id } } : { browseEndpoint: { browseId: 'VL' + id } });
const artist = (id) => tile('CHANNEL', 'Artist ' + id, '@a', { browseEndpoint: { browseId: 'UC' + id } });
const shelf = (title, items, more) => ({ shelfRenderer: { headerRenderer: { shelfHeaderRenderer: { avatarLockup: { avatarLockupRenderer: { title: { runs: [{ text: title }] } } } } }, content: { horizontalListRenderer: { items, ...(more ? { continuations: [{ nextContinuationData: { continuation: more } }] } : {}) } } } });
const page = (shelves, more) => ({ contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: { content: { sectionListRenderer: { contents: shelves, ...(more ? { continuations: [{ nextContinuationData: { continuation: more } }] } : {}) } } } } } } });
const next = (shelves, more) => ({ continuationContents: { sectionListContinuation: { contents: shelves, ...(more ? { continuations: [{ nextContinuationData: { continuation: more } }] } : {}) } } });

test('the shelves of the music page: songs, mixes, playlists and artists, each with what opens it', () => {
  const [s] = P.musicShelves(page([shelf('Mix of all', [video('v1', 'Wegz - Topic'), list('PLx', 'A list'), list('RDEMa', 'Sherine', 'v9'), artist('1')], 'm1')]));
  assert.equal(s.title, 'Mix of all');
  assert.equal(s.more, 'm1');
  assert.deepEqual(s.items.map((x) => [x.kind, x.videoId || '', x.playlistId || x.channelId || '']), [['video', 'v1', ''], ['playlist', '', 'PLx'], ['playlist', 'v9', 'RDEMa'], ['channel', '', 'UC1']]);
  assert.deepEqual(P.musicShelves({}), []);
  assert.deepEqual(P.musicMore(null), []);
});

test('shelves are known by what is in them, or by their name in Arabic and English', () => {
  const kind = (title, items) => H.kindOf(P.musicShelves(page([shelf(title, items)]))[0]);
  assert.equal(kind('أي اسم', [list('RDTMAK1'), list('RDTMAK2')]), 'mixed');
  assert.equal(kind('?', [list('RDEM1', 'x', 'v')]), 'artistMix');
  assert.equal(kind('?', [list('RDGMEM1', 'x', 'v')]), 'moodMix');
  assert.equal(kind('?', [artist('1'), artist('2')]), 'artists');
  for (const [a, b, k] of [['Listen again', 'الاستماع مجددًا', 'again'], ['Recently played', 'محتوى تمت مشاهدته مؤخرًا', 'recent'], ['Forgotten favorites', 'أغانٍ تُعجبك لم يتم الاستماع إليها مؤخرًا', 'forgotten'],
    ['Recommended music videos', 'فيديوهات موسيقية مُقترَحة', 'videos'], ['New releases', 'إصدارات جديدة', 'fresh'], ['Top charts', 'أهمّ التصنيفات', 'charts'], ['From the community', 'من المنتدى', 'community'], ['Similar to X', 'محتوى مشابه', '']]) {
    assert.equal(kind(a, [video('v')]), k, a);
    assert.equal(kind(b, [video('v')]), k, b);
  }
});

test('the whole page is gathered, more of the main shelves too, and a page that fails keeps what came', async () => {
  const asks = [];
  const answers = {
    first: page([shelf('Listen again', [video('a1')], 'side'), shelf('From the community', [list('PLz')])], 'p2'),
    side: { continuationContents: { horizontalListContinuation: { items: [video('a2'), video('a1')] } } },
    p2: next([shelf('Your mixes', [list('RDTMAK1', 'My Mix 1'), list('RDTMAK2', 'My Supermix')]), shelf('Similar to X', [list('OLAK1')])], 'p3'),
  };
  const ask = async (q, more) => { asks.push([q.browseId || q.continuation, more]); const r = answers[q.continuation || 'first']; if (!r) throw new Error('YouTube answered 500'); return r; };
  const r = await H.load(ask, P);
  assert.deepEqual(asks, [['FEtopics_music', false], ['side', true], ['p2', true], ['p3', true]]);
  assert.deepEqual(r.again.map((x) => x.videoId), ['a1', 'a2']);
  assert.equal(H.lead(r.mixed).title, 'My Supermix');
  assert.deepEqual(r.more.map((s) => s.title), ['Similar to X']);
  assert.equal(r.community, undefined);
  await assert.rejects(H.load(async () => { throw new Error('no'); }, P));
});

test('the lead mix: Supermix by name in either language, else the first', () => {
  assert.equal(H.lead([{ title: 'تشكيلتي الأولى' }, { title: 'تشكيلتي المفضّلة' }]).title, 'تشكيلتي المفضّلة');
  assert.equal(H.lead([{ title: 'My Mix 1' }]).title, 'My Mix 1');
  assert.equal(H.lead(undefined), null);
});

test('Listen again takes turns between Sahra and YouTube, each song once', () => {
  const s = (id) => ({ videoId: id, title: id }), y = (id) => ({ kind: 'song', videoId: id });
  assert.deepEqual(H.again([s('1'), s('2'), s('3')], [y('a'), y('1')], undefined, [y('b')]).map((x) => x.videoId), ['1', 'a', '2', '3', 'b']);
  assert.deepEqual(H.again([], [{ kind: 'card', playlistId: 'PL1', videoId: 'x' }, { kind: 'card', playlistId: 'PL2', videoId: 'x' }]).length, 2);
});

test('Quick picks: from every list in turn, without what was just played, disliked, or an hour long', () => {
  const s = (id, duration = '3:00') => ({ kind: 'song', videoId: id, duration });
  const out = H.picks([[s('a'), s('b'), s('long', '1:10:44')], [s('a'), s('c'), s('d')], []], { played: [{ videoId: 'c' }], disliked: (x) => x.videoId === 'd' });
  assert.deepEqual(out.map((x) => x.videoId), ['a', 'b']);
  assert.equal(H.picks([Array.from({ length: 60 }, (_, i) => s('x' + i))]).length, 24);
});

test('forgotten likes: old ones not played lately, others the next day, none from a short list', () => {
  const liked = Array.from({ length: 60 }, (_, i) => ({ videoId: 'v' + i }));
  const a = H.forgotten(liked, [{ videoId: 'v25' }], 0), b = H.forgotten(liked, [], 1);
  assert.equal(a.length, 12);
  assert.ok(!a.some((x) => x.videoId === 'v25' || Number(x.videoId.slice(1)) < 20));
  assert.notDeepEqual(a, b);
  assert.deepEqual(H.forgotten(liked.slice(0, 22), []), []);
});

test('the kept home is only for the same account and language, and says when it is old', () => {
  const d = {}, st = { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v; } };
  H.save(st, 'UC1:ar', { picks: [1] }, 1000);
  assert.deepEqual(H.saved(st, 'UC1:ar', 2000), { picks: [1], fresh: true });
  assert.equal(H.saved(st, 'UC1:ar', 1000 + 30 * 60000).fresh, false);
  assert.equal(H.saved(st, 'UC2:ar', 2000), null);
  assert.equal(H.saved(st, 'out:ar', 2000), null);
  assert.equal(H.saved(st, 'UC1:ar', 1000 + 8 * 86400000), null);
  d[H.KEY] = '{broken';
  assert.equal(H.saved(st, 'UC1:ar', 2000), null);
});
