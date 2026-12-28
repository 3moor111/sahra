// renderer/yt-lists.js: the person's playlists read and changed the way YouTube's TV app does it, with the official
// way behind it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const YTLists = require('../renderer/yt-lists.js');
const P = require('../renderer/yt-parse.js');

const tile = (v, set) => ({ tileRenderer: {
  header: { tileHeaderRenderer: { thumbnail: { thumbnails: [{ url: 'https://i/' + v, width: 480 }] }, thumbnailOverlays: [{ thumbnailOverlayTimeStatusRenderer: { text: { simpleText: '3:21' }, style: 'DEFAULT' } }] } },
  metadata: { tileMetadataRenderer: { title: { simpleText: 'Song ' + v }, lines: [{ lineRenderer: { items: [{ lineItemRenderer: { text: { runs: [{ text: 'Singer' }] } } }] } }] } },
  onSelectCommand: v ? { watchEndpoint: { videoId: v } } : {},
  onLongPressCommand: { showMenuCommand: { menu: { menuRenderer: { items: [{ menuServiceItemRenderer: { serviceEndpoint: { playlistEditEndpoint: { actions: [{ setVideoId: set }] } } } }] } } } },
} });

/** YouTube with one playlist, 3 rows a page. bad: videos it cannot add. down: the answer to everything. */
function world(ids = []) {
  let n = 0;
  const w = { list: ids.map((v) => ({ v, set: 'S' + ++n })), bad: new Set(), hidden: new Set(), down: 0, asks: [], old: [], t: 0 };
  const put = (v, at) => { if (!w.list.some((x) => x.v === v)) w.list.splice(at ?? w.list.length, 0, { v, set: 'S' + ++n }); };
  const at = (set) => { const i = w.list.findIndex((x) => x.set === set); if (i < 0) throw new Error('YouTube answered 400'); return i; };
  const ask = async (endpoint, body) => {
    w.asks.push([endpoint, body]);
    if (w.down) throw new Error('YouTube answered ' + w.down);
    if (w.net) throw new Error('fetch failed');
    if (endpoint === 'browse') {
      const from = body.continuation ? +body.continuation.slice(1) : 0, more = from + 3 < w.list.length;
      const list = { contents: w.list.slice(from, from + 3).map((x) => tile(w.hidden.has(x.v) ? '' : x.v, x.set)), ...(more ? { continuations: [{ nextContinuationData: { continuation: 'c' + (from + 3) } }] } : {}) };
      return body.continuation ? { continuationContents: { playlistVideoListContinuation: list } } : { contents: { tvBrowseRenderer: { content: { tvSurfaceContentRenderer: { content: { twoColumnRenderer: { rightColumn: { playlistVideoListRenderer: list } } } } } } } };
    }
    const was = [...w.list];
    try {
      const first = w.top ? 0 : body.actions[0].addedVideoPositionIfManualSort; // w.top: sorted by "newest first", no places
      body.actions.forEach((a, i) => {
        if (a.action === 'ACTION_ADD_VIDEO') { if (w.bad.has(a.addedVideoId)) throw new Error('YouTube answered 400'); put(a.addedVideoId, first == null ? undefined : first + i); }
        if (a.action === 'ACTION_REMOVE_VIDEO') w.list.splice(at(a.setVideoId), 1);
        if (a.action === 'ACTION_MOVE_VIDEO_BEFORE') { const [x] = w.list.splice(at(a.setVideoId), 1); w.list.splice(a.movedSetVideoIdSuccessor ? at(a.movedSetVideoIdSuccessor) : w.list.length, 0, x); }
      });
    } catch (e) { w.list = was; throw e; }
    return { status: 'STATUS_SUCCEEDED', responseContext: { consistencyTokenJar: { encryptedTokenJarContents: 'J' + w.asks.length, expirationSeconds: '600' } } };
  };
  const note = (name, out) => async (...a) => { w.old.push([name, ...a]); return out?.(...a); };
  const old = {
    items: note('items', () => ({ items: [], complete: true })), liked: note('liked', () => ({ songs: [], complete: true })),
    insert: note('insert', (id, v, p) => { if (w.bad.has(v)) throw new Error('[gone] Video not found.'); put(v, p); return 'x'; }),
    insertMany: note('insertMany', () => ['x']), deleteItem: note('deleteItem'), moveItem: note('moveItem'), renamePlaylist: note('renamePlaylist'),
  };
  const read = (j) => { const r = P.tvList(j); return { ...r, rows: r.rows.map((x) => ({ set: x.set, song: x.v && { videoId: x.v.videoId, title: x.v.title } })) }; };
  w.api = YTLists.create({ ask, read, old, now: () => w.t, wait: async () => {} });
  w.ids = () => w.list.map((x) => x.v).join('');
  w.id = (v) => YTLists.itemId('PLa', w.list.find((x) => x.v === v).set);
  return w;
}

test('a playlist is read whole, page after page, with the official ids of its songs', async () => {
  const w = world([...'abcdefgh']);
  const r = await w.api.items('PLa', 8);
  assert.deepEqual(r.items.map((x) => x.song.videoId).join(''), 'abcdefgh');
  assert.equal(r.items[0].item, Buffer.from('PLa.S1').toString('base64'));
  assert.equal(r.complete, true);
  assert.equal(w.old.length, 0);
});

test('fewer rows than YouTube counts is not the whole list; a hidden video is held, not gone', async () => {
  const w = world([...'abcd']);
  assert.equal((await w.api.items('PLa', 9)).complete, false);
  w.hidden.add('b');
  const r = await w.api.items('PLa', 4);
  assert.deepEqual([r.complete, r.items.length, r.held], [true, 3, [YTLists.itemId('PLa', 'S2')]]);
});

test('an empty or refused answer is read officially; no internet is passed on', async () => {
  const w = world([]);
  await w.api.items('PLa', 0);
  assert.deepEqual(w.old.map((x) => x[0]), ['items']);
  const d = world(['a']); d.down = 403;
  await d.api.items('PLa', 1); assert.equal((await d.api.liked()).complete, false);
  assert.deepEqual(d.old.map((x) => x[0]), ['items', 'liked']);
  assert.equal(d.asks.length, 1); // rests for an hour
  d.t = 3601e3; d.down = 0;
  assert.equal((await d.api.items('PLa', 1)).items.length, 1);
  const n = world(['a']); n.net = true;
  await assert.rejects(n.api.items('PLa', 1), /fetch failed/);
  assert.equal(n.old.length, 0);
});

test('many songs go in one ask at their place, and the next read carries YouTube\'s token for that change', async () => {
  const w = world([...'abc']);
  const got = await w.api.insertMany('PLa', [...'xyz'], 1);
  assert.equal(w.ids(), 'axyzbc');
  assert.deepEqual(got, [...'xyz'].map(w.id));
  assert.equal(w.asks.filter((a) => a[0] !== 'browse').length, 1);
  assert.equal(w.asks[1][1].jar.encryptedTokenJarContents, 'J1');
  // Sent again after a lost answer: no second copies.
  await w.api.insertMany('PLa', [...'xyz'], 1);
  assert.equal(w.ids(), 'axyzbc');
});

test('one song YouTube no longer has does not keep the others out', async () => {
  const w = world([...'abc']);
  w.bad.add('q');
  const got = await w.api.insertMany('PLa', [...'xyqzw'], 0);
  assert.equal(w.ids(), 'xyzwabc');
  assert.deepEqual(got.map((x) => x === '' ? 'gone' : !!x), [true, true, 'gone', true, true]);
  assert.deepEqual(w.old, [['insert', 'PLa', 'q', 0]]);
});

test('a list that puts new songs on top still ends in order when a bad song splits the ask', async () => {
  const w = world([...'abc']);
  w.bad.add('q'); w.top = true;
  await w.api.insertMany('PLa', [...'xyqzw'], 3);
  assert.equal(w.ids(), 'xyzwabc');
});

test('remove and move; a song already gone counts as removed; a refused change is made officially', async () => {
  const w = world([...'abcd']);
  const b = w.id('b');
  await w.api.deleteItem(b);
  assert.equal(w.ids(), 'acd');
  await assert.rejects(w.api.deleteItem(b), /\[gone\]/);
  await w.api.moveItem(w.id('d'), 'PLa', 'd', 0, w.id('a'));
  assert.equal(w.ids(), 'dac');
  await w.api.moveItem(w.id('d'), 'PLa', 'd', 2, '');
  assert.equal(w.ids(), 'acd');
  assert.equal(w.old.length, 0);
  w.down = 400;
  await w.api.moveItem(w.id('d'), 'PLa', 'd', 0, w.id('a'));
  assert.equal(w.old[0][0], 'moveItem');
});
