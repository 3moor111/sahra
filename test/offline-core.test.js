// Offline music: which songs each saved list holds, what a sync adds and removes, smart picks.
const test = require('node:test');
const assert = require('node:assert');
const C = require('../renderer/offline-core.js');

const song = (id, extra = {}) => ({ videoId: id, title: 'T ' + id, artist: 'A', duration: '3:10', art: 'https://lh3.googleusercontent.com/x=w120-h120-l90-rj', ...extra });

test('a song saved by two lists stays until both let go', () => {
  const idx = C.emptyIndex();
  assert.deepStrictEqual(C.addRefs(idx, [song('aaaaaaaaaa1'), song('aaaaaaaaaa2')], 'one'), ['aaaaaaaaaa1', 'aaaaaaaaaa2']);
  const r = C.syncSet(idx, 'al:MPRE1', { kind: 'al', title: 'Album' }, [song('aaaaaaaaaa2'), song('aaaaaaaaaa3')]);
  assert.deepStrictEqual(r.added, ['aaaaaaaaaa3']);
  assert.deepStrictEqual(C.dropRef(idx, 'one'), ['aaaaaaaaaa1']);
  assert.ok(idx.songs.aaaaaaaaaa2 && idx.songs.aaaaaaaaaa3);
  assert.deepStrictEqual(C.dropSet(idx, 'al:MPRE1').sort(), ['aaaaaaaaaa2', 'aaaaaaaaaa3']);
  assert.deepStrictEqual(Object.keys(idx.songs), []);
});

test('a list sync adds new songs and removes the ones that left (liked songs kept in step)', () => {
  const idx = C.emptyIndex();
  C.syncSet(idx, 'liked', { kind: 'liked' }, [song('bbbbbbbbbb1'), song('bbbbbbbbbb2')]);
  C.addRefs(idx, [song('bbbbbbbbbb2')], 'one');
  const r = C.syncSet(idx, 'liked', {}, [song('bbbbbbbbbb2'), song('bbbbbbbbbb3'), song('bbbbbbbbbb3')]);
  assert.deepStrictEqual(r.added, ['bbbbbbbbbb3']);
  assert.deepStrictEqual(r.gone, ['bbbbbbbbbb1']);
  assert.deepStrictEqual(idx.sets.liked.ids, ['bbbbbbbbbb2', 'bbbbbbbbbb3']);
  assert.deepStrictEqual(idx.songs.bbbbbbbbbb2.refs.sort(), ['liked', 'one']);
});

test('a song removed by hand stays out of the list it came from', () => {
  const idx = C.emptyIndex();
  C.syncSet(idx, 'yt:PL1', { kind: 'yt', title: 'Mix' }, [song('cccccccccc1'), song('cccccccccc2')]);
  assert.ok(C.removeSong(idx, 'cccccccccc1'));
  const r = C.syncSet(idx, 'yt:PL1', {}, [song('cccccccccc1'), song('cccccccccc2')]);
  assert.deepStrictEqual(r.added, []);
  assert.deepStrictEqual(idx.sets['yt:PL1'].ids, ['cccccccccc2']);
  assert.deepStrictEqual(C.setProgress(idx, 'yt:PL1'), { done: 0, total: 1 });
});

test('there is no cap: thousands of songs', () => {
  const idx = C.emptyIndex();
  const many = Array.from({ length: 6000 }, (_, i) => song('d' + String(i).padStart(10, '0')));
  assert.strictEqual(C.syncSet(idx, 'liked', { kind: 'liked' }, many).added.length, 6000);
  for (const e of Object.values(idx.songs)) { e.done = true; e.bytes = 4e6; }
  assert.deepStrictEqual(C.counts(idx), { done: 6000, waiting: 0, bytes: 24e9 });
  assert.strictEqual(C.fmtBytes(24e9), '22.4 GB');
});

test('smart downloads mix top songs, recent, liked and radio, skip disliked, and stop at n', () => {
  const top = ['eeeeeeeee01', 'eeeeeeeee02', 'eeeeeeeee03'].map((id) => song(id));
  const history = [song('eeeeeeeee02'), song('eeeeeeeee04')];
  const liked = [song('eeeeeeeee05')];
  const radio = Array.from({ length: 20 }, (_, i) => song('r' + String(i).padStart(10, '0')));
  const out = C.smartPick({ top, history, liked, radio, disliked: ['eeeeeeeee03'], n: 6 });
  assert.strictEqual(out.length, 6);
  const ids = out.map((s) => s.videoId);
  assert.ok(!ids.includes('eeeeeeeee03'));
  assert.strictEqual(new Set(ids).size, 6);
  assert.deepStrictEqual(ids.slice(0, 2), ['eeeeeeeee01', 'eeeeeeeee02']);
});

test('a stored index is checked, and bad entries are left out', () => {
  const idx = C.normalize({ songs: { 'bad id!': {}, ffffffffff1: { s: { title: 'x' }, refs: ['one', 'one', 3], done: true, file: 'ffffffffff1.m4a', bytes: '9' } }, sets: { nope: {}, liked: { ids: ['ffffffffff1', '<x>'] } } });
  assert.deepStrictEqual(Object.keys(idx.songs), ['ffffffffff1']);
  assert.deepStrictEqual(idx.songs.ffffffffff1.refs, ['one']);
  assert.strictEqual(idx.songs.ffffffffff1.bytes, 9);
  assert.deepStrictEqual(Object.keys(idx.sets), ['liked']);
  assert.deepStrictEqual(idx.sets.liked.ids, ['ffffffffff1']);
});

test('file type and a bigger picture', () => {
  assert.strictEqual(C.extOf('audio/webm; codecs="opus"'), 'webm');
  assert.strictEqual(C.extOf('audio/mp4; codecs="mp4a.40.2"'), 'm4a');
  assert.strictEqual(C.bigArt('https://lh3.googleusercontent.com/abc=w120-h120-l90-rj'), 'https://lh3.googleusercontent.com/abc=w544-h544-l90-rj');
  assert.strictEqual(C.bigArt('https://i.ytimg.com/vi/x/mqdefault.jpg'), 'https://i.ytimg.com/vi/x/hqdefault.jpg');
  assert.strictEqual(C.bigArt('http://insecure/x.jpg'), '');
});
