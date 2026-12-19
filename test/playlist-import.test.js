const test = require('node:test');
const assert = require('node:assert');
const C = require('../renderer/playlist-import-core.js');

test('links: which service and which playlist', () => {
  assert.deepStrictEqual(C.parseLink('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc'), { service: 'spotify', kind: 'playlist', id: '37i9dQZF1DXcBWIGoYBM5M', url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M' });
  assert.strictEqual(C.parseLink('شوف دي https://open.spotify.com/intl-ar/album/4aawyAB9vmqN3uQ7FjRGTy').kind, 'album');
  assert.strictEqual(C.parseLink('spotify:playlist:37i9dQZF1DXcBWIGoYBM5M').id, '37i9dQZF1DXcBWIGoYBM5M');
  assert.deepStrictEqual(C.parseLink('https://open.anghami.com/vqwpBjtjZ8b'), { service: 'anghami', short: true, url: 'https://open.anghami.com/vqwpBjtjZ8b' });
  assert.strictEqual(C.parseLink('https://play.anghami.com/playlist/229491939?x=1').id, '229491939');
  assert.strictEqual(C.parseLink('https://www.deezer.com/fr/playlist/908622995').id, '908622995');
  assert.strictEqual(C.parseLink('https://music.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG').service, 'youtube');
  assert.strictEqual(C.parseLink('https://music.apple.com/eg/playlist/x/pl.123').unsupported, true);
  assert.strictEqual(C.parseLink('عمرو دياب'), null);
  assert.strictEqual(C.linkIn('https://play.anghami.com/playlist/229491939?amplitude=1', 'anghami').id, '229491939');
});

test('spotify embed page: name and songs', () => {
  const entity = { name: 'My mix', subtitle: 'Omar', coverArt: { sources: [{ url: 'a' }, { url: 'b' }] }, trackList: [
    { uri: 'spotify:track:aaaaaaaaaaaaaaaaaaaaaa', title: 'Tamally Maak', subtitle: 'Amr Diab', duration: 263000 },
    { uri: 'spotify:track:bbbbbbbbbbbbbbbbbbbbbb', title: 'Ya Lili', subtitle: 'Balti, Hamouda', duration: 200000 },
  ] };
  const html = `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: { entity } } } } })}</script></html>`;
  const pl = C.parseSpotifyEmbed(html);
  assert.strictEqual(pl.title, 'My mix');
  assert.strictEqual(pl.art, 'b');
  assert.strictEqual(pl.tracks.length, 2);
  assert.deepStrictEqual(pl.tracks[1].artists, ['Balti', 'Hamouda']);
  assert.strictEqual(pl.maybeMore, false);
  assert.strictEqual(C.parseSpotifyEmbed('<html></html>'), null);
});

test('deezer: a page of songs', () => {
  const pl = C.parseDeezer({ title: 'Hits', nb_tracks: 2, tracks: { data: [{ id: 1, title: 'A', duration: 200, artist: { name: 'X' } }] } });
  assert.strictEqual(pl.title, 'Hits');
  assert.deepStrictEqual(pl.tracks[0], { title: 'A', artists: ['X'], durationMs: 200000, id: '1' });
});

test('arabic spellings fold the same', () => {
  assert.strictEqual(C.fold('أنا و أنت'), C.fold('انا و انت'));
  assert.strictEqual(C.fold('حبيبتي ملاك'), C.fold('حبیبتي ملاك'));
  assert.strictEqual(C.fold('يامَا'), 'ياما');
  assert.strictEqual(C.coreTitle('الراب غيرنى (feat. Abyusif & Abo El Anwar)'), C.fold('الراب غيرني'));
  assert.strictEqual(C.coreTitle('ليلى - كايروكي من الاستوديو'), 'ليلي');
  assert.strictEqual(C.coreTitle('Amr Diab - Tamally Maak (Official Music Video)'), 'amr diab');
});

test('singers agree across Arabic and Latin letters', () => {
  for (const [ar, en] of [['عمرو دياب', 'Amr Diab'], ['تامر حسني', 'Tamer Hosny'], ['ويجز', 'Wegz'], ['مروان موسى', 'Marwan Moussa'], ['ليجي-سي', 'Lege-Cy'], ['أنغام', 'Angham'], ['رامي صبري', 'Ramy Sabry']]) {
    assert.ok(C.artistScore([ar], en) >= 0.7, ar + ' / ' + en);
  }
  assert.ok(C.artistScore(['عمرو دياب'], 'Tamer Hosny') < 0.7);
  assert.strictEqual(C.artistScore([], 'Amr Diab'), null);
});

test('matching picks the right song and says how sure it is', async () => {
  const results = {
    'songs:ايوة انا عارف عمرو دياب': [
      { videoId: 'v1', title: 'Hayati', artist: 'Amr Diab', duration: '4:00' },
      { videoId: 'v2', title: 'ايوة انا عارف', artist: 'Amr Diab', duration: '4:10' },
    ],
  };
  const search = async (q, kind) => results[kind + ':' + q] || [];
  const r = await C.matchTrack({ title: 'ايوة انا عارف', artists: ['عمرو دياب'] }, search);
  assert.strictEqual(r.song.videoId, 'v2');
  assert.strictEqual(r.tier, 'sure');
  const none = await C.matchTrack({ title: 'Nothing like it', artists: ['Nobody'] }, async () => [{ videoId: 'x', title: 'Totally different', artist: 'Else' }]);
  assert.strictEqual(none.song, null);
  assert.strictEqual(none.tier, 'none');
});

test('songs to save: in order, each once, unsure ones optional', () => {
  const s = (id) => ({ videoId: id, title: id });
  const res = [{ song: s('a'), tier: 'sure' }, { song: s('b'), tier: 'unsure' }, { song: s('a'), tier: 'sure' }, { song: null, tier: 'none' }];
  assert.deepStrictEqual(C.songsToSave(res).map((x) => x.videoId), ['a', 'b']);
  assert.deepStrictEqual(C.songsToSave(res, { withUnsure: false }).map((x) => x.videoId), ['a']);
});
