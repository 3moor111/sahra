const test = require('node:test');
const assert = require('node:assert');
const F = require('../renderer/found-media.js');

const MASTER = `#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Arabic",DEFAULT=YES,URI="audio/ar/index.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720,AUDIO="aud"
video/720/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,AUDIO="aud"
video/360/index.m3u8
`;
const VIDEO = `#EXTM3U
#EXT-X-TARGETDURATION:6
#EXTINF:6,
seg-1-v1.ts
#EXTINF:6,
seg-2-v1.ts
#EXT-X-ENDLIST
`;
const AUDIO = `#EXTM3U
#EXT-X-TARGETDURATION:6
#EXT-X-MAP:URI="init-a1.mp4"
#EXTINF:6,
seg-1-a1.aac
#EXTINF:6,
seg-2-a1.aac
#EXT-X-ENDLIST
`;
const base = 'https://cdn.example.com/show/ep1/';

test('a picture list the page loaded plays through the master that names it (picture and sound)', () => {
  const lists = [{ url: base + 'master.m3u8?t=1', text: MASTER }, { url: base + 'video/720/index.m3u8?t=1', text: VIDEO }];
  assert.deepStrictEqual(F.pickHls({ url: base + 'video/720/index.m3u8?t=1' }, lists), { url: base + 'master.m3u8?t=1' });
});

test('a master is played as it is', () => {
  const lists = [{ url: base + 'master.m3u8', text: MASTER }];
  assert.deepStrictEqual(F.pickHls({ url: base + 'master.m3u8' }, lists), { url: base + 'master.m3u8' });
});

test('no master: the picture list is joined with the sound list the page loaded', () => {
  const v = base + 'video/720/index.m3u8', a = base + 'audio/ar/index.m3u8';
  const r = F.pickHls({ url: v }, [{ url: v, text: VIDEO }, { url: a, text: AUDIO }]);
  assert.strictEqual(r.video, v);
  assert.strictEqual(r.audio, a);
  assert.match(r.master, /#EXT-X-MEDIA:TYPE=AUDIO,.*URI="https:\/\/cdn\.example\.com\/show\/ep1\/audio\/ar\/index\.m3u8"/);
  assert.match(r.master, /AUDIO="sahra-audio"\nhttps:\/\/cdn\.example\.com\/show\/ep1\/video\/720\/index\.m3u8/);
});

test('nothing to join, a list that could not be read, or the sound list itself: played as it is', () => {
  const v = base + 'video/720/index.m3u8', a = base + 'audio/ar/index.m3u8';
  assert.deepStrictEqual(F.pickHls({ url: v }, [{ url: v, text: VIDEO }]), { url: v });
  assert.deepStrictEqual(F.pickHls({ url: v }, [{ url: v, text: '' }]), { url: v });
  assert.deepStrictEqual(F.pickHls({ url: a }, [{ url: v, text: VIDEO }, { url: a, text: AUDIO }]), { url: a });
});

test('sound lists and sound files are told apart from pictures', () => {
  assert.strictEqual(F.isAudioList(AUDIO, base + 'x/index.m3u8'), true);
  assert.strictEqual(F.isAudioList(VIDEO, base + 'video/720/index.m3u8'), false);
  assert.strictEqual(F.isAudioList(MASTER, base + 'master.m3u8'), false);
  assert.strictEqual(F.isAudioFile('https://x.com/a/track.m4a?sig=1'), true);
  assert.strictEqual(F.isAudioFile('https://x.com/ep1/audio_ar.mp4'), true);
  assert.strictEqual(F.isAudioFile('https://x.com/ep1/video_720.mp4'), false);
  assert.strictEqual(F.isAudioFile('https://x.com/ep1/audio-video.mp4'), false);
  assert.strictEqual(F.isAudioFile('https://x.com/file', 'audio/mp4'), true);
  assert.strictEqual(F.isAudioFile('https://x.com/film.mp4', 'video/mp4'), false);
});

test('the sound file comes from the same page, newest first', () => {
  const list = [{ url: 'a1', wcId: 3 }, { url: 'a2', wcId: 4 }, { url: 'a3', wcId: 3 }];
  assert.strictEqual(F.soundFor({ url: 'v', wcId: 3 }, list).url, 'a3');
  assert.strictEqual(F.soundFor({ url: 'v', wcId: 9 }, list), null);
  assert.strictEqual(F.soundFor({ url: 'v', wcId: 3 }, []), null);
});
