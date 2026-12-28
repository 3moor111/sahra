// renderer/media-core.js (lyrics + audio-only music, shared by desktop and Android) with a fake network.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../renderer/media-core.js');

/** Answer requests from a table of [url regex, status, body]; remember what was asked. */
function fakeHttp(routes) {
  const asked = [];
  core.setHttp(async (req) => {
    asked.push(req);
    const r = routes.find(([re]) => re.test(req.url));
    if (!r) return { status: 404, text: '' };
    return { status: r[1], text: typeof r[2] === 'string' ? r[2] : JSON.stringify(r[2]) };
  });
  return asked;
}

test('search titles are cleaned the way the lyrics services know them', () => {
  assert.equal(core.bareTitle('Adele - Hello (Official Video)', 'Adele'), 'Hello');
  assert.equal(core.bareTitle('Song (Slowed + Reverb)', ''), 'Song');
  assert.equal(core.bareTitle('Song (2022 Remaster)', ''), 'Song (2022 Remaster)');
  assert.equal(core.firstArtist('A feat. B'), 'A');
  assert.equal(core.firstArtist('A, B & C'), 'A');
});

test('lyrics: LRCLIB synced wins over plain; asked with Sahra\'s User-Agent', async () => {
  const asked = fakeHttp([
    [/lrclib\.net\/api\/get/, 200, { syncedLyrics: '[00:01.00]Hi\n[00:02.00]There', plainLyrics: 'Hi\nThere' }],
    [/unison/, 200, { plain: 'just text' }],
  ]);
  const r = await core.lyrics({ title: 'X - Song (Official Audio)', artist: 'X', duration: 120.4, videoId: 'abcdefghijk' });
  assert.equal(r.source, 'lrclib');
  assert.match(r.synced, /\[00:01\.00\]Hi/);
  const lr = asked.find((a) => /lrclib/.test(a.url));
  assert.equal(lr.headers['User-Agent'], core.LYRICS_UA);
  assert.match(lr.url, /track_name=Song/);
  assert.match(lr.url, /duration=120/);
});

test('lyrics: every source failing gives null, never an error', async () => {
  fakeHttp([]);
  assert.equal(await core.lyrics({ title: 'Nothing', artist: 'Nobody' }), null);
  core.setHttp(async () => { throw new Error('offline'); });
  assert.equal(await core.lyrics({ title: 'Nothing', artist: 'Nobody' }), null);
});

test('lyrics: extra sources (desktop Better Lyrics) take part and rank by timing', async () => {
  fakeHttp([[/lrclib\.net\/api\/get/, 200, { syncedLyrics: '[00:01.00]Hi', plainLyrics: 'Hi' }]]);
  const word = { synced: '[00:01.00]<00:01.00>Hi', plain: 'Hi', wordSynced: true, source: 'betterlyrics' };
  const r = await core.lyrics({ title: 'Song', artist: 'X' }, [async () => [word]]);
  assert.equal(r.source, 'betterlyrics');
});

const playerResponse = (status, formats, extra = {}) => ({
  playabilityStatus: { status, reason: status === 'OK' ? '' : 'Sign in to confirm' },
  streamingData: { adaptiveFormats: formats },
  playerConfig: { audioConfig: { loudnessDb: 3 } },
  videoDetails: { lengthSeconds: '200' },
  ...extra,
});

test('audio: Opus first from visionOS; falls back to iOS Producer AAC when refused', async () => {
  const opus = { itag: 251, url: 'https://rr1.googlevideo.com/a?c=VISIONOS', mimeType: 'audio/webm; codecs="opus"', bitrate: 130000 };
  const aac = { itag: 140, url: 'https://rr1.googlevideo.com/b?c=VISIONOS', mimeType: 'audio/mp4', bitrate: 128000 };
  let asked = fakeHttp([[/youtubei\/v1\/player/, 200, playerResponse('OK', [aac, opus])]]);
  let s = await core.ytmAudio('abcdefghijk', 'play');
  assert.equal(s.itag, 251); assert.equal(s.opus, true); assert.equal(s.client, 'visionos');
  const body = JSON.parse(asked[0].body);
  assert.equal(body.videoId, 'abcdefghijk');
  assert.equal(body.context.client.clientName, 'VISIONOS');
  assert.equal(asked[0].headers['X-YouTube-Client-Name'], '101');
  s = await core.ytmAudio('abcdefghijk', 'aac');
  assert.equal(s.itag, 140);

  // visionOS refused (bot check): the iOS Producer client answers with AAC.
  let n = 0;
  core.setHttp(async (req) => {
    const client = JSON.parse(req.body).context.client.clientName;
    n++;
    return client === 'VISIONOS'
      ? { status: 200, text: JSON.stringify(playerResponse('LOGIN_REQUIRED', [])) }
      : { status: 200, text: JSON.stringify(playerResponse('OK', [{ ...aac, url: 'https://x.googlevideo.com/c?c=IOS_PRODUCER' }])) };
  });
  const logs = [];
  s = await core.ytmAudio('abcdefghijk', 'play', (...a) => logs.push(a.join(' ')));
  assert.equal(s.client, 'iosProducer'); assert.equal(s.itag, 140); assert.equal(n, 2);
  assert.match(logs[0], /visionos failed LOGIN_REQUIRED/);

  core.setHttp(async () => ({ status: 200, text: JSON.stringify(playerResponse('UNPLAYABLE', [])) }));
  await assert.rejects(core.ytmAudio('abcdefghijk'), /UNPLAYABLE/);
});

test('audio: the original-language track is chosen over a dub', () => {
  const tag = (s) => Buffer.from(s, 'latin1').toString('base64url');
  assert.equal(core.ytmAudioIsOriginal(tag('\x05acont\x12\x08original')), true);
  assert.equal(core.ytmAudioIsOriginal(tag('\x05acont\x12\x06dubbed')), false);
  assert.equal(core.ytmAudioIsOriginal('***'), false);
  const resp = { streamingData: { adaptiveFormats: [
    { itag: 251, url: 'dub', xtags: tag('\x05acont\x12\x06dubbed') },
    { itag: 251, url: 'orig', xtags: tag('\x05acont\x12\x08original') },
  ] } };
  assert.equal(core.ytmAudioPick(resp, 'play').url, 'orig');
});

test('audio: HLS fallback playlist taken from the master manifest', () => {
  const master = '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="234",YT-EXT-AUDIO-CONTENT-ID="en.4",URI="https://m.example/en.m3u8"\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="234",YT-EXT-AUDIO-CONTENT-ID="ar.3",URI="https://m.example/ar.m3u8"';
  assert.equal(core.ytmAudioHlsUrl(master, 'ar.3'), 'https://m.example/ar.m3u8');
  assert.equal(core.ytmAudioHlsUrl(master, null), 'https://m.example/en.m3u8');
  assert.equal(core.ytmAudioHlsUrl('nothing', null), null);
});

test('audio: after YouTube\'s bot check the next songs ask iOS Producer first; the HLS copy is read only when asked for', async () => {
  const core2 = (() => { const p = require.resolve('../renderer/media-core.js'); const old = require.cache[p]; delete require.cache[p]; const m = require(p); require.cache[p] = old; return m; })();
  const aac = { itag: 140, url: 'https://x.googlevideo.com/c?c=IOS_PRODUCER', mimeType: 'audio/mp4', bitrate: 128000 };
  const asked = [];
  core2.setHttp(async (req) => {
    if (/manifest/.test(req.url)) { asked.push('hls'); return { status: 200, text: '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="234",URI="https://m.googlevideo.com/a.m3u8"\n' }; }
    const c = JSON.parse(req.body).context.client.clientName;
    asked.push(c);
    return { status: 200, text: JSON.stringify(c === 'VISIONOS' ? { playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you’re not a bot' } }
      : { ...playerResponse('OK', [aac]), streamingData: { adaptiveFormats: [aac], hlsManifestUrl: 'https://manifest.googlevideo.com/m' } }) };
  });
  let s = await core2.ytmAudio('abcdefghijk', 'high');
  assert.equal(s.client, 'iosProducer'); assert.equal(s.hls, true);
  s = await core2.ytmAudio('abcdefghijl', 'high');
  assert.deepEqual(asked, ['VISIONOS', 'IOS_PRODUCER', 'IOS_PRODUCER']);
  assert.deepEqual(await core2.ytmAudio('abcdefghijk', 'hls'), { hlsUrl: 'https://m.googlevideo.com/a.m3u8' });
  assert.deepEqual(await core2.ytmAudio('unknownsong', 'hls'), { hlsUrl: null });
  assert.equal(asked.length, 4);
});
