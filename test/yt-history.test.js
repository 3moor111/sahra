// Plays reaching the person's own YouTube / YouTube Music history: media-core.js ytPlayed (with a fake
// network) and yt-history.js's counting.
const test = require('node:test');
const assert = require('node:assert');
const core = require('../renderer/media-core.js');
const YtHistory = require('../renderer/yt-history.js');

const AUTH = { Cookie: 'SAPISID=x; SID=y', Authorization: 'SAPISIDHASH 1_abc', 'X-Origin': 'https://music.youtube.com', 'X-Goog-AuthUser': '0' };
const TRACK = 'https://s.youtube.com/api/stats/playback?cl=1&docid=dQw4w9WgXcQ&ei=e&fexp=1';

function fakeNet(answers) {
  const calls = [];
  core.setHttp(async (req) => { calls.push(req); return answers.shift()(req); });
  return calls;
}

test('ytPlayed: a song asks the signed-in YouTube Music player, then calls its playback address once', async () => {
  const calls = fakeNet([
    () => ({ status: 200, text: JSON.stringify({ playbackTracking: { videostatsPlaybackUrl: { baseUrl: TRACK } } }) }),
    () => ({ status: 204, text: '' }),
  ]);
  const r = await core.ytPlayed({ videoId: 'dQw4w9WgXcQ', where: 'music', auth: AUTH, ua: 'UA', hl: 'ar', gl: 'EG' });
  assert.deepStrictEqual(r, { ok: true });
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(calls[0].url, 'https://music.youtube.com/youtubei/v1/player?prettyPrint=false');
  assert.strictEqual(calls[0].method, 'POST');
  assert.strictEqual(calls[0].headers.Authorization, AUTH.Authorization);
  assert.strictEqual(calls[0].headers.Origin, 'https://music.youtube.com');
  const body = JSON.parse(calls[0].body);
  assert.strictEqual(body.videoId, 'dQw4w9WgXcQ');
  assert.strictEqual(body.context.client.clientName, 'WEB_REMIX');
  assert.strictEqual(body.context.client.hl, 'ar');
  const ping = new URL(calls[1].url);
  assert.strictEqual(ping.hostname, 's.youtube.com');
  assert.strictEqual(ping.searchParams.get('docid'), 'dQw4w9WgXcQ');
  assert.strictEqual(ping.searchParams.get('ver'), '2');
  assert.strictEqual(ping.searchParams.get('c'), 'WEB_REMIX');
  assert.match(ping.searchParams.get('cpn'), /^[\w-]{16}$/);
  assert.strictEqual(calls[1].method, 'GET');
  assert.strictEqual(calls[1].headers.Cookie, AUTH.Cookie);
  assert.strictEqual(calls[1].headers.Authorization, undefined);
});

test('ytPlayed: a video asks YouTube (WEB)', async () => {
  const calls = fakeNet([
    () => ({ status: 200, text: JSON.stringify({ playbackTracking: { videostatsPlaybackUrl: { baseUrl: TRACK } } }) }),
    () => ({ status: 200, text: '' }),
  ]);
  const r = await core.ytPlayed({ videoId: 'dQw4w9WgXcQ', where: 'video', auth: AUTH });
  assert.ok(r.ok);
  assert.strictEqual(calls[0].url, 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false');
  assert.strictEqual(JSON.parse(calls[0].body).context.client.clientName, 'WEB');
  assert.strictEqual(new URL(calls[1].url).searchParams.get('c'), 'WEB');
});

test('ytPlayed: signed out, a bad id, no tracking or a foreign address send nothing more', async () => {
  let calls = fakeNet([]);
  assert.deepStrictEqual(await core.ytPlayed({ videoId: 'dQw4w9WgXcQ', where: 'music', auth: null }), { ok: false, why: 'signed-out' });
  assert.deepStrictEqual(await core.ytPlayed({ videoId: 'bad id', where: 'music', auth: AUTH }), { ok: false, why: 'id' });
  assert.strictEqual(calls.length, 0);

  calls = fakeNet([() => ({ status: 200, text: JSON.stringify({ responseContext: { mainAppWebResponseContext: { loggedOut: true } } }) })]);
  assert.strictEqual((await core.ytPlayed({ videoId: 'dQw4w9WgXcQ', where: 'video', auth: AUTH })).why, 'signed-out');
  assert.strictEqual(calls.length, 1);

  calls = fakeNet([() => ({ status: 200, text: JSON.stringify({ playabilityStatus: {} }) })]);
  assert.strictEqual((await core.ytPlayed({ videoId: 'dQw4w9WgXcQ', where: 'music', auth: AUTH })).why, 'no tracking');
  assert.strictEqual(calls.length, 1);

  calls = fakeNet([() => ({ status: 200, text: JSON.stringify({ playbackTracking: { videostatsPlaybackUrl: { baseUrl: 'https://evil.example/api?x=1' } } }) })]);
  assert.strictEqual((await core.ytPlayed({ videoId: 'dQw4w9WgXcQ', where: 'music', auth: AUTH })).why, 'no tracking');
  assert.strictEqual(calls.length, 1);

  calls = fakeNet([() => ({ status: 403, text: '' })]);
  assert.strictEqual((await core.ytPlayed({ videoId: 'dQw4w9WgXcQ', where: 'music', auth: AUTH })).why, 'player 403');
});

test('playCpn: 16 characters from YouTube\'s alphabet', () => {
  for (let i = 0; i < 50; i++) assert.match(core.playCpn(), /^[A-Za-z0-9_-]{16}$/);
  assert.strictEqual(core.playCpn(() => 0.9999999), '________________');
});

test('counter: a play is sent once, after 30 seconds, and again only for a new play', () => {
  const sent = [];
  const c = YtHistory.createCounter((id, where) => sent.push(`${where}:${id}`));
  for (let i = 0; i < 14; i++) c.heard('aaaaaaaaaaa', 'music', 2);
  assert.deepStrictEqual(sent, []); // 28 seconds
  c.heard('aaaaaaaaaaa', 'music', 2);
  assert.deepStrictEqual(sent, ['music:aaaaaaaaaaa']);
  for (let i = 0; i < 100; i++) c.heard('aaaaaaaaaaa', 'music', 2);
  assert.strictEqual(sent.length, 1); // the rest of the same play
  c.again('aaaaaaaaaaa'); // repeat one
  for (let i = 0; i < 15; i++) c.heard('aaaaaaaaaaa', 'music', 2);
  assert.strictEqual(sent.length, 2);
  // Skipped after 10 seconds: not a play.
  for (let i = 0; i < 5; i++) c.heard('bbbbbbbbbbb', 'music', 2);
  for (let i = 0; i < 40; i++) c.heard('ccccccccccc', 'video', 5);
  assert.deepStrictEqual(sent, ['music:aaaaaaaaaaa', 'music:aaaaaaaaaaa', 'video:ccccccccccc']);
  // A long gap (the app asleep) counts as at most 15 seconds.
  c.heard('ddddddddddd', 'video', 600);
  assert.strictEqual(sent.length, 3);
});
