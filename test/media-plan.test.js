// renderer/media-plan-core.js: play it, remux it, or say it cannot be played. The probe and the ffmpeg
// process are in main.js; what is decided here is the part that can be wrong quietly.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../renderer/media-plan-core.js');

test('plan: an MP4 with H.264 and AAC is left alone', () => {
  assert.deepEqual(M.plan({ container: 'mov,mp4,m4a,3gp,3g2,mj2', video: 'h264', audio: 'aac' }), { action: 'direct', copyAudio: true, why: '' });
  assert.equal(M.plan({ container: 'matroska,webm', video: 'vp9', audio: 'opus' }).action, 'remux', 'webm is fine in a browser, but this name says matroska');
  assert.equal(M.plan({ container: 'webm', video: 'vp9', audio: 'opus' }).action, 'direct');
});

test('plan: an MKV with H.264 is remuxed, and only the audio is re-encoded when the audio is the blocker', () => {
  const ac3 = M.plan({ container: 'matroska,webm', video: 'h264', audio: 'ac3' });
  assert.deepEqual(ac3, { action: 'remux', copyAudio: false, why: '' }, 'AC-3 cannot be decoded, so the audio becomes AAC');
  const dts = M.plan({ container: 'matroska,webm', video: 'h264', audio: 'dts' });
  assert.equal(dts.copyAudio, false);
  const eac3 = M.plan({ container: 'matroska,webm', video: 'h264', audio: 'eac3' });
  assert.equal(eac3.copyAudio, false);
  const aac = M.plan({ container: 'matroska,webm', video: 'h264', audio: 'aac' });
  assert.deepEqual(aac, { action: 'remux', copyAudio: true, why: '' }, 'the box is the only problem: nothing is re-encoded');
});

test('plan: HEVC is said plainly rather than played black', () => {
  assert.deepEqual(M.plan({ container: 'matroska,webm', video: 'hevc', audio: 'ac3' }), { action: 'unsupported', copyAudio: true, why: 'video', video: 'hevc' });
  assert.equal(M.plan({ container: 'mp4', video: 'hevc', audio: 'aac' }).action, 'unsupported', 'even in an MP4');
  assert.equal(M.plan({ container: 'mov,mp4', video: 'av1', audio: 'opus' }).action, 'direct', 'AV1 is decoded in software');
  assert.equal(M.plan({ container: 'mp4', video: 'h264', audio: '' }).action, 'direct', 'no audio track is not a problem');
});

test('plan: a name that says MKV skips the direct try', () => {
  assert.equal(M.byName('https://v.example/film.mkv?token=1'), true);
  assert.equal(M.byName('https://v.example/film.AVI'), true);
  assert.equal(M.byName('https://v.example/film.mp4'), false);
  assert.equal(M.byName('https://v.example/film.m3u8'), false);
  assert.equal(M.byName(''), false);
});

test('args: the picture is always copied; the audio is copied or made AAC', () => {
  const copy = M.ffmpegArgs({ input: 'https://v.example/a.mkv', action: 'remux', copyAudio: true });
  assert.deepEqual(copy.slice(0, 4), ['-hide_banner', '-loglevel', 'error', '-nostdin']);
  assert.equal(copy[copy.indexOf('-i') + 1], 'https://v.example/a.mkv');
  assert.equal(copy[copy.indexOf('-c:v') + 1], 'copy');
  assert.equal(copy[copy.indexOf('-c:a') + 1], 'copy');
  assert.ok(!copy.includes('-b:a'), 'no audio encoding when it is copied');
  assert.ok(copy.includes('+frag_keyframe+empty_moov+default_base_moof'), 'fragmented, so playback starts on the first bytes');
  assert.equal(copy[copy.length - 3], '-f');
  assert.equal(copy[copy.length - 1], 'pipe:1');

  const encode = M.ffmpegArgs({ input: 'https://v.example/a.mkv', action: 'remux', copyAudio: false });
  assert.equal(encode[encode.indexOf('-c:a') + 1], 'aac');
  assert.ok(encode.includes('-b:a') && encode.includes('192k'));
  assert.ok(encode.includes('-ac') && encode[encode.indexOf('-ac') + 1] === '2');

  const seek = M.ffmpegArgs({ input: 'x.mkv', action: 'remux', copyAudio: true, start: 61.5 });
  assert.equal(seek[seek.indexOf('-ss') + 1], '61.5', 'a seek starts ffmpeg where the person asked');
  assert.ok(seek.indexOf('-ss') < seek.indexOf('-i'), 'and before the input, so it is fast');
});

test('args: the addon’s own headers reach ffmpeg as it wants them', () => {
  assert.equal(M.headerArg({}), '');
  assert.equal(M.headerArg({ Referer: 'https://v.example/', 'X-Token': 'a' }), 'Referer: https://v.example/\r\nX-Token: a\r\n');
  assert.equal(M.headerArg({ Bad: 'line\r\nInjected: 1' }), '', 'a line break is never passed on');
  const args = M.ffmpegArgs({ input: 'x.mkv', action: 'remux', copyAudio: true, headers: { Referer: 'https://v.example/' } });
  assert.equal(args[args.indexOf('-headers') + 1], 'Referer: https://v.example/\r\n');
});

test('probe: ffprobe’s answer becomes container, video, audio, and the numbers a growing remux needs', () => {
  const probe = M.readProbe({ format: { format_name: 'matroska,webm', duration: '612.4', size: '734003200', bit_rate: '9600000' }, streams: [
    { codec_type: 'video', codec_name: 'h264', bit_rate: '9000000', disposition: { attached_pic: 0 } },
    { codec_type: 'audio', codec_name: 'ac3', bit_rate: '448000' },
  ] });
  assert.deepEqual(probe, { container: 'matroska,webm', video: 'h264', audio: 'ac3',
    duration: 612.4, size: 734003200, bitRate: 9600000, videoBitRate: 9000000, audioBitRate: 448000 });
  const cover = M.readProbe({ format: { format_name: 'mp4' }, streams: [
    { codec_type: 'video', codec_name: 'mjpeg', disposition: { attached_pic: 1 } },
    { codec_type: 'video', codec_name: 'h264' },
  ] });
  assert.equal(cover.video, 'h264', 'the cover picture is not the film');
  assert.deepEqual(M.readProbe(null), { container: '', video: '', audio: '', duration: 0, size: 0, bitRate: 0, videoBitRate: 0, audioBitRate: 0 });
});

test('length: the probe’s own length is what the player is told, and nothing when it did not say', () => {
  assert.equal(M.lengthOf({ duration: 612.4 }), 612.4);
  assert.equal(M.lengthOf({ duration: 0 }), 0);
  assert.equal(M.lengthOf(null), 0);
  assert.equal(M.lengthOf({ duration: 'N/A' }), 0);
});

test('estimate: the size a growing remux will reach, from the bit rates the probe reported', () => {
  const probe = { duration: 600, bitRate: 9600000, videoBitRate: 9000000, audioBitRate: 448000 };
  const copied = M.estimateSize(probe, true);
  // 600 s at 9.448 Mbit/s, plus the half percent of muxing boxes.
  assert.equal(copied, Math.round((9448000 * 600) / 8 * 1.008));
  const reencoded = M.estimateSize(probe, false);
  assert.ok(reencoded < copied, 'AAC 192k takes less room than AC-3 at 448k');
  assert.equal(reencoded, Math.round(((9000000 + 192000) * 600) / 8 * 1.008));
  // Only the file's total was reported: the audio's share is swapped out of it.
  assert.equal(M.estimateSize({ duration: 600, bitRate: 9448000, audioBitRate: 448000 }, false), reencoded);
  assert.equal(M.estimateSize({ duration: 0, bitRate: 9448000 }, true), 0, 'no length, no estimate');
  assert.equal(M.estimateSize(null, true), 0);
});

test('args: the MP4 can be written to a file that grows instead of straight to the player', () => {
  const out = M.ffmpegArgs({ input: 'x.mkv', action: 'remux', copyAudio: true, out: '/tmp/a.mp4' });
  assert.equal(out[out.length - 1], '/tmp/a.mp4');
  assert.ok(out.includes('-y'), 'a leftover file from an earlier try is overwritten');
  assert.ok(out.includes('+frag_keyframe+empty_moov+default_base_moof'), 'still fragmented, so it plays while it is written');
  assert.equal(M.ffmpegArgs({ input: 'x.mkv', action: 'remux', copyAudio: true })[out.length - 1], 'pipe:1', 'stdout stays the default');
});
