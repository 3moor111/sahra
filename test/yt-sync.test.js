// The person's own YouTube history in both directions: reading it (yt-parse.js history, yt-sync.js) and
// sending where a video stopped (yt-history.js createPlaces, media-core.js ytPlayed with a place).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = global.HistoryCore = require('../renderer/history-core.js');
const P = global.YTParse = require('../renderer/yt-parse.js');
const Account = global.Account = require('../renderer/account.js');
const S = require('../renderer/yt-sync.js');
const Y = require('../renderer/yt-history.js');
const core = require('../renderer/media-core.js');

const lockup = (id, pct, dur = '10:00', start) => ({ lockupViewModel: { contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
  contentImage: { thumbnailViewModel: { image: { sources: [{ url: 'https://i/' + id }] }, overlays: [{ thumbnailBottomOverlayViewModel: { badges: [{ thumbnailBadgeViewModel: { text: dur } }], ...(pct ? { progressBar: { thumbnailOverlayProgressBarViewModel: { startPercent: pct } } } : {}) } }] } },
  metadata: { lockupMetadataViewModel: { title: { content: 'T ' + id } } },
  rendererContext: { commandContext: { onTap: { innertubeCommand: { watchEndpoint: { videoId: id, ...(start ? { startTimeSeconds: start } : {}) } } } } } } });
const old = (id, pct) => ({ videoRenderer: { videoId: id, title: { simpleText: 'T ' + id }, lengthText: { simpleText: '10:00' }, thumbnailOverlays: [{ thumbnailOverlayResumePlaybackRenderer: { percentDurationWatched: pct } }] } });
const day = (title, contents) => ({ itemSectionRenderer: { header: { itemSectionHeaderRenderer: { title: { runs: [{ text: title }] } } }, contents } });
const page = { contents: [day('Today', [lockup('aaaaaaaaaaa', 25), lockup('bbbbbbbbbbb', 40, '10:00', 247)]), day('Yesterday', [old('ccccccccccc', 100), lockup('ddddddddddd', 0)]), { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: 'MORE' } } } }] };
const row = (id, position, duration, at) => ({ key: 'yt:' + id, kind: 'web', title: 'T ' + id, source: { kind: 'web', yt: id, url: 'u' }, position, duration, updated_at: at || '2026-12-20T00:00:00.000Z' });

test('history: days, how far each video was watched in the new and the old shape, and more', () => {
  const h = P.history(page);
  assert.deepEqual(h.sections.map((s) => [s.title, s.items.map((v) => [v.videoId[0], v.watched, v.startAt])]), [['Today', [['a', 25, undefined], ['b', 40, 247]]], ['Yesterday', [['c', 100, undefined], ['d', undefined, undefined]]]]);
  assert.equal(h.more, 'MORE');
  const v = h.sections.flatMap((s) => s.items);
  assert.deepEqual(v.map((x) => S.placeOf(x)), [{ position: 150, duration: 600 }, { position: 247, duration: 600 }, { position: 600, duration: 600 }, null]);
});

test('decide: a place that changed on YouTube wins, the rounding of a percent does not', () => {
  const at = (position) => ({ position, duration: 600 });
  assert.equal(S.decide(row('x', 100, 600), at(130), 21, 10), null); // within the rounding
  assert.deepEqual(S.decide(row('x', 100, 600), at(130), 21, 10, true), at(130)); // the second itself is known
  assert.deepEqual(S.decide(row('x', 100, 600), at(400), 66, 16), at(400)); // watched on YouTube since
  assert.deepEqual(S.decide(row('x', 400, 600), at(60), 10, 66), at(60)); // started over there
  assert.equal(S.decide(row('x', 400, 600), at(60), 10, 10), null); // unchanged there: Sahra's is newer
  assert.deepEqual(S.decide(row('x', 100, 600), at(400), 66, undefined), at(400)); // first read: the further one
  assert.equal(S.decide(row('x', 400, 600), at(60), 10, undefined), null);
  assert.equal(S.decide(row('x', 600, 600), at(400), 66, undefined), null); // finished here stays finished
});

test('reconcile: Sahra\'s rows follow YouTube; the first read keeps their order, a later one moves them up', async () => {
  const data = {};
  global.localStorage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); } };
  try {
    Account.user = null; Account.sb = null;
    Account.history = [row('zzzzzzzzzzz', 50, 600, '2026-12-25T00:00:00.000Z'), row('aaaaaaaaaaa', 20, null), row('bbbbbbbbbbb', 500, 600)];
    S.sections = P.history(page).sections;
    assert.equal(await S.reconcile(), 1);
    assert.deepEqual(Account.history.map((h) => [h.source.yt[0], h.position, h.duration]), [['z', 50, 600], ['a', 150, 600], ['b', 500, 600]]);
    assert.equal(await S.reconcile(), 0);
    S.sections = P.history({ contents: [day('Today', [lockup('bbbbbbbbbbb', 10)])] }).sections;
    assert.equal(await S.reconcile(), 1);
    assert.deepEqual(Account.history.map((h) => [h.source.yt[0], h.position]), [['b', 60], ['z', 50], ['a', 150]]);
  } finally { delete global.localStorage; Account.history = []; S.sections = []; }
});

test('continuing: videos left part way in either place, once each, newest first', () => {
  S.sections = P.history(page).sections; S.readAt = Date.parse('2026-12-26T00:00:00Z');
  const mine = [row('nnnnnnnnnnn', 60, 600, '2026-12-26T01:00:00Z'), row('bbbbbbbbbbb', 247, 600), row('ooooooooooo', 60, 600), row('fffffffffff', 599, 600)];
  assert.deepEqual(S.continuing(mine).map((x) => [x.id[0], x.row ? 'sahra' : 'yt']), [['n', 'sahra'], ['a', 'yt'], ['b', 'sahra'], ['o', 'sahra']]);
  S.sections = []; S.readAt = 0;
});

test('places: nothing before the play counts, then every 40 seconds, on pause and on leaving', () => {
  const sent = [], p = Y.createPlaces((id, x) => sent.push([id, x.start, x.from, x.at, x.len]));
  for (let t = 100; t <= 130; t += 5) p.moved('a', t, 600, t === 100 ? 0 : 5);
  assert.equal(sent.length, 0);
  p.counted('a');
  for (let t = 135; t <= 170; t += 5) p.moved('a', t, 600, 5);
  p.moved('a', 175, 600, 5); p.moved('a', 175, 600, 0, true); // paused right after a place went
  assert.deepEqual(sent, [['a', true, 100, 130, 600], ['a', false, 130, 170, 600], ['a', false, 170, 175, 600]]);
  p.moved('a', 180, 600, 5); p.left(); p.left();
  assert.deepEqual(sent[3], ['a', false, 175, 180, 600]);
  p.moved('b', 10, 600, 0); p.left(); // left before it counted
  assert.equal(sent.length, 4);
});

const tile = (id, pct, start, dur = '10:00') => ({ tileRenderer: { contentId: id, contentType: 'TILE_CONTENT_TYPE_VIDEO',
  header: { tileHeaderRenderer: { thumbnail: { thumbnails: [{ url: 'https://i/' + id, width: 480 }] }, thumbnailOverlays: [...(pct ? [{ thumbnailOverlayResumePlaybackRenderer: { percentDurationWatched: pct } }] : []), { thumbnailOverlayTimeStatusRenderer: { text: { simpleText: dur }, style: 'DEFAULT' } }] } },
  metadata: { tileMetadataRenderer: { title: { simpleText: 'T ' + id }, lines: [{ lineRenderer: { items: [{ lineItemRenderer: { text: { runs: [{ text: 'Chan' }] } } }] } }, { lineRenderer: { items: [{ lineItemRenderer: { badge: { metadataBadgeRenderer: { label: '4K' } } } }, { lineItemRenderer: { text: { simpleText: '1.4M views' } } }, { lineItemRenderer: { text: { simpleText: '•' } } }, { lineItemRenderer: { text: { simpleText: '2 days ago' } } }] } }] } },
  onSelectCommand: { watchEndpoint: { videoId: id, ...(start ? { startTimeSeconds: start } : {}) } } } });
const next = (t) => [{ nextContinuationData: { continuation: t } }];

test('TV answers (the Google sign-in): videos, the exact place, and the list\'s own more', () => {
  const grid = { items: [tile('aaaaaaaaaaa', 10, 30), tile('bbbbbbbbbbb', 10), tile('ccccccccccc', 100), tile('ddddddddddd', 62, 372)], continuations: next('G1') };
  const h = P.history({ contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: { content: { gridRenderer: grid } } } } } });
  assert.equal(h.more, 'G1');
  const v = h.sections[0].items;
  assert.deepEqual([v[0].title, v[0].channel, v[0].views, v[0].when, v[0].duration], ['T aaaaaaaaaaa', 'Chan', '1.4M views', '2 days ago', '10:00']);
  // 10 is the least the TV says: the second is the truth, and without one the place is not known.
  assert.deepEqual(v.map((x) => S.placeOf(x)?.position ?? null), [30, null, 600, 372]);
  assert.equal(P.history({ continuationContents: { gridContinuation: { items: [tile('eeeeeeeeeee')], continuations: next('G2') } } }).more, 'G2');
  const row = { shelfRenderer: { content: { horizontalListRenderer: { items: [tile('fffffffffff')], continuations: next('ROW') } } } };
  assert.equal(P.more({ contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: { content: { sectionListRenderer: { contents: [row], continuations: next('S1') } } } } } } }), 'S1');
  assert.equal(P.more({ continuationContents: { sectionListContinuation: { contents: [row] } } }), ''); // the end: not a row's own
});

test('subscriptions: the open tab only, in order, without the row of picks', () => {
  const shelf = (tiles, title) => ({ shelfRenderer: { ...(title ? { headerRenderer: { shelfHeaderRenderer: { title } } } : {}), content: { horizontalListRenderer: { items: tiles } } } });
  const short = { tileRenderer: { contentId: 'sssssssssss', onSelectCommand: { reelWatchEndpoint: { videoId: 'sssssssssss' } } } };
  const content = (contents, c) => ({ tvSurfaceContentRenderer: { content: { sectionListRenderer: { contents, continuations: next(c) } } } });
  const j = { contents: { tvBrowseRenderer: { content: { tvSecondaryNavRenderer: { sections: [{ tvSecondaryNavSectionRenderer: { tabs: [
    { tabRenderer: { selected: true, content: content([shelf([tile('picpicpicpi')], 'Most relevant'), shelf([tile('aaaaaaaaaaa'), tile('bbbbbbbbbbb')]), shelf([tile('ccccccccccc')]), shelf([short], 'Shorts')], 'ALL') } },
    { tabRenderer: { selected: false, content: content([shelf([tile('xxxxxxxxxxx')])], 'CH') } }] } }] } } } } };
  const s = P.subscriptions(j);
  assert.deepEqual([s.items.map((v) => v.videoId[0]), s.shorts.length, s.more], [['a', 'b', 'c'], 1, 'ALL']);
  const m = P.subscriptions({ continuationContents: { sectionListContinuation: { contents: [shelf([tile('ddddddddddd')])], continuations: next('A2') } } });
  assert.deepEqual([m.items.length, m.more], [1, 'A2']);
});

test('tvWants: only the person\'s own pages, and more of them', () => {
  assert.equal(core.tvWants('browse', { browseId: 'FEhistory' }), true);
  assert.equal(core.tvWants('browse', { browseId: 'UCx' }), false);
  assert.equal(core.tvWants('browse', { continuation: 'x' }), false);
  assert.equal(core.tvWants('browse', { continuation: 'x' }, true), true);
  assert.equal(core.tvWants('next', { continuation: 'x' }, true), false);
  // Their playlists and Liked music only when asked for this way: YouTube's own screens keep theirs.
  assert.equal(core.tvWants('browse', { browseId: 'VLPLmine' }), false);
  assert.equal(core.tvWants('browse', { browseId: 'VLPLmine' }, true), true);
  assert.equal(core.tvWants('browse', { browseId: 'VLLM' }, true), true);
  assert.equal(core.tvWants('browse', { browseId: 'VLRDx' }, true), false);
  assert.equal(core.tvWants('browse', { browseId: 'FEtopics_music' }), true);
  assert.equal(core.tvWants('browse', { browseId: 'VLRDTMAK5uy_a' }, true), true); // a mix made for the person
  assert.deepEqual(core.tvBody({ browseId: 'VLLM', jar: { a: 1 } }).context.request, { consistencyTokenJars: [{ a: 1 }] });
  assert.equal(core.tvBody({ browseId: 'VLLM', jar: { a: 1 } }).jar, undefined);
  assert.equal(core.tvBody({ browseId: 'VLLM' }).context.request, undefined);
});

test('refresh: reads on until there is enough; reset leaves nothing of the last account', async () => {
  const asked = [];
  global.localStorage = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = String(v); }, removeItem(k) { delete this.d[k]; } };
  const ids = (p) => Array.from({ length: 15 }, (_, i) => tile((p + String(i).padStart(2, '0')).padEnd(11, 'x'), 10, 60));
  global.YouTube = { web: async (_e, body, o) => { asked.push([body.browseId || body.continuation, o?.tv]); const k = asked.length;
    return body.browseId ? { sahraSignedIn: true, sahraTv: true, contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: { content: { gridRenderer: { items: ids('p' + k), continuations: next('c' + k) } } } } } } } : { continuationContents: { gridContinuation: { items: ids('p' + k), continuations: next('c' + k) } } }; } };
  try {
    Account.history = [];
    assert.equal(await S.refresh({ force: true }), true);
    assert.deepEqual(asked, [['FEhistory', undefined], ['c1', true], ['c2', true], ['c3', true]]);
    assert.equal(S.list.length, 60); assert.equal(S.sections.length, 1); assert.equal(S.more, 'c4'); assert.equal(S.on, true);
    S.reset();
    assert.deepEqual([S.live, S.list.length, S.seen.size, S.on], [false, 0, 0, false]);
  } finally { delete global.localStorage; delete global.YouTube; }
});

const AUTH = { Cookie: 'SAPISID=x', Authorization: 'SAPISIDHASH 1_a' };
const track = (n) => `https://s.youtube.com/api/stats/${n}?docid=dQw4w9WgXcQ&ei=e`;
test('ytPlayed with a place: one play, then its later places without asking the player again', async () => {
  const calls = [];
  core.setHttp(async (r) => { calls.push(r); return /player/.test(r.url) ? { status: 200, text: JSON.stringify({ playbackTracking: { videostatsPlaybackUrl: { baseUrl: track('playback') }, videostatsWatchtimeUrl: { baseUrl: track('watchtime') } } }) } : { status: 204, text: '' }; });
  const say = (place) => core.ytPlayed({ videoId: 'dQw4w9WgXcQ', where: 'video', auth: AUTH, place });
  assert.deepEqual(await say({ start: true, from: 0, at: 30, len: 212 }), { ok: true });
  assert.deepEqual(await say({ start: false, from: 30, at: 70.5, len: 212 }), { ok: true });
  assert.deepEqual(calls.map((c) => new URL(c.url).pathname), ['/youtubei/v1/player', '/api/stats/playback', '/api/stats/watchtime', '/api/stats/watchtime']);
  const q = calls.slice(1).map((c) => new URL(c.url).searchParams);
  assert.equal(new Set(q.map((x) => x.get('cpn'))).size, 1);
  assert.deepEqual(['cmt', 'st', 'et', 'len'].map((k) => q[2].get(k)), ['70.500', '30.000', '70.500', '212.000']);
  calls.length = 0;
  await say({ start: true, from: 0, at: 5, len: 212 }); // played again: a new play
  assert.equal(calls.length, 3);
  assert.notEqual(new URL(calls[1].url).searchParams.get('cpn'), q[0].get('cpn'));
});

test('stamp: what came in above the last list was watched since, and has a date only when that was today', () => {
  const now = new Date(2026, 11, 28, 20).getTime(), before = new Date(2026, 11, 28, 9).getTime(), yesterday = before - 86400000;
  assert.deepEqual(S.stamp(['a', 'b', 'c'], undefined, now).days, {}); // the first read: nothing is known
  const first = S.stamp(['a', 'b', 'c'], undefined, before);
  assert.deepEqual(S.stamp(['n', 'a', 'b', 'c'], first, now).days, { n: now });
  assert.deepEqual(S.stamp(['n', 'a', 'b', 'c'], { ...first, at: yesterday }, now).days, {});
  assert.deepEqual(S.stamp(['c', 'a', 'b'], first, now).days, { c: now }); // watched again
  assert.deepEqual(S.stamp(['a', 'b'], { at: before, top: ['a', 'b'], days: { b: 5, gone: 6 } }, now).days, { b: 5 });
});

test('merge: a video in both histories stands once, and what has no date stays apart', () => {
  const at = Date.parse('2026-12-20T00:00:00.000Z'), v = (id) => ({ videoId: id, kind: 'video' });
  const m = S.merge([row('a', 60, 600), row('b', 60, 600, '2026-12-19T00:00:00.000Z')], [v('b'), v('x'), v('y'), v('a')], { b: at + 5e6, x: at + 9e6 });
  assert.deepEqual(m.dated.map((d) => [d.row?.source.yt || d.v.videoId, !!d.yt]), [['x', true], ['b', true], ['a', false]]);
  assert.deepEqual(m.undated.map((d) => d.videoId), ['y']);
  assert.deepEqual(S.merge([], []), { dated: [], undated: [] });
});

test('a video YouTube lists under two days is one video in Sahra', () => {
  const was = S.sections;
  S.sections = P.history({ contents: [day('Today', [lockup('aaaaaaaaaaa', 25)]), day('Yesterday', [lockup('aaaaaaaaaaa', 10), lockup('bbbbbbbbbbb', 40)])] }).sections;
  assert.deepEqual(S.list.map((v) => [v.videoId[0], v.watched]), [['a', 25], ['b', 40]]);
  S.drop('aaaaaaaaaaa');
  assert.deepEqual(S.list.map((v) => v.videoId[0]), ['b']);
  S.sections = was;
});

test('tvOnly: the menu changes one video at a time; a playlist of their own takes many changes', () => {
  assert.equal(core.tvOnly('get_panel', { panelId: 'x', params: 'p' }), true);
  assert.equal(core.tvOnly('feedback', { feedbackTokens: ['a'] }), true);
  assert.equal(core.tvOnly('feedback', { feedbackTokens: ['a', 'b'] }), false);
  const edit = (playlistId, ...action) => core.tvOnly('browse/edit_playlist', { playlistId, actions: action.map((a) => ({ action: a })) });
  assert.equal(edit('WL', 'ACTION_ADD_VIDEO'), true);
  assert.equal(edit('WL', 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID'), true);
  assert.equal(edit('PLmine', 'ACTION_ADD_VIDEO', 'ACTION_MOVE_VIDEO_BEFORE', 'ACTION_REMOVE_VIDEO'), true);
  assert.equal(edit('PLmine', 'ACTION_SET_PLAYLIST_NAME'), true);
  assert.equal(edit('PLmine'), false);
  assert.equal(edit('PLmine', 'ACTION_ADD_VIDEO', 'ACTION_SET_PLAYLIST_PRIVACY'), false);
  assert.equal(edit('PLmine', ...Array(51).fill('ACTION_ADD_VIDEO')), false);
  assert.equal(edit('LL', 'ACTION_ADD_VIDEO'), false);
  assert.equal(edit('WL', 'ACTION_ADD_VIDEO', 'ACTION_ADD_VIDEO'), false);
  assert.equal(edit('WL', 'ACTION_SET_PLAYLIST_NAME'), false);
});
