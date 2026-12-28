// YouTube Music's Song / Video pair for the comments tab: a song and its official video are found as one pair.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function load(call) {
  const src = fs.readFileSync(path.join(__dirname, '../renderer/music.js'), 'utf8') + '\n;globalThis.__YTM = YTM;';
  const ctx = { SongFind: require('../renderer/song-find.js'), settings: { get: () => ({}) }, window: {}, console, localStorage: { getItem: () => null, setItem() {} } };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  ctx.__YTM.call = call;
  return ctx.__YTM;
}
const row = (videoId, type, title, by) => ({ musicResponsiveListItemRenderer: {
  playlistItemData: { videoId },
  overlay: { musicItemThumbnailOverlayRenderer: { content: { musicPlayButtonRenderer: { playNavigationEndpoint: { watchEndpoint: { videoId, watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: type } } } } } } } },
  flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: title }] } } }, { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: by }] } } }],
} });
const next = (videoId, type) => ({ contents: { playlistPanelVideoRenderer: { videoId, navigationEndpoint: { watchEndpoint: { watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: type } } } } } } });

test('a song finds its official music video, not a fan lyrics video', async () => {
  const YTM = load(async (endpoint) => endpoint === 'next' ? next('Kx7B-XvmFtE', 'MUSIC_VIDEO_TYPE_ATV') : { rows: [
    row('MBPLY91i1QY', 'MUSIC_VIDEO_TYPE_UGC', 'Imagine Dragons – Believer (Lyrics)', 'Lyrics • 1M views'),
    row('fKopy74weus', 'MUSIC_VIDEO_TYPE_OMV', 'Thunder', 'Imagine Dragons • 2.4B views • 3:25'),
    row('7wtfhZwyrcc', 'MUSIC_VIDEO_TYPE_OMV', 'Believer', 'Imagine Dragons • 3B views • 3:37'),
  ] });
  const p = await YTM.pair({ videoId: 'Kx7B-XvmFtE', title: 'Believer', artist: 'Imagine Dragons' });
  assert.strictEqual(p.type, 'song');
  assert.deepStrictEqual({ ...p.other }, { videoId: '7wtfhZwyrcc', type: 'video' });
});

test('a music video finds its song; a fan upload has no pair', async () => {
  const YTM = load(async (endpoint) => endpoint === 'next' ? next('r9N-Oz-0xGk', 'MUSIC_VIDEO_TYPE_OMV') : { rows: [row('abcdefghijk', 'MUSIC_VIDEO_TYPE_ATV', 'Kan Nefsy', 'Wegz • Kan Nefsy • 4:10')] });
  const p = await YTM.pair({ videoId: 'r9N-Oz-0xGk', title: 'Wegz - Kan Nefsy | ويجز - كان نفسي prod. DJ Totti', artist: 'Wegz' });
  assert.strictEqual(p.type, 'video');
  assert.deepStrictEqual({ ...p.other }, { videoId: 'abcdefghijk', type: 'song' });
  const YTM2 = load(async (endpoint) => endpoint === 'next' ? next('o0LydWpBQts', 'MUSIC_VIDEO_TYPE_UGC') : assert.fail('no search for a fan upload'));
  const q = await YTM2.pair({ videoId: 'o0LydWpBQts', title: 'Believer (Lyrics)', artist: '7clouds' });
  assert.deepStrictEqual({ ...q }, { type: 'video', other: null });
});

test('the same song by name and singer', () => {
  const YTM = load(async () => ({}));
  assert.ok(YTM.sameSong({ title: 'Imagine Dragons - Believer (Official Music Video)', artist: 'Imagine Dragons' }, { title: 'Believer', artist: 'Imagine Dragons' }));
  assert.ok(!YTM.sameSong({ title: 'Make Me A Believer', artist: 'Yelawolf' }, { title: 'Believer', artist: 'Imagine Dragons' }));
});
