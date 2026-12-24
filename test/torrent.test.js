// renderer/torrent-core.js: the magnet, which file to play, what to show while it fills, and what to say
// when nothing comes. The torrent itself (WebTorrent) is in main.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const T = require('../renderer/torrent-core.js');

const HASH = '08ada5a7a6183aae1e09d831df6748d566095a10';

test('torrent: a hash is hex or base32, and a magnet is built from it', () => {
  assert.equal(T.infoHash(HASH.toUpperCase()), HASH);
  assert.equal(T.infoHash('ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'), 'abcdefghijklmnopqrstuvwxyz234567', 'base32 is kept as it came');
  assert.equal(T.infoHash('not-a-hash'), '');
  assert.equal(T.infoHash(''), '');
  assert.equal(T.magnet(HASH), `magnet:?xt=urn:btih:${HASH}`);
  const m = new URL(T.magnet(HASH, { name: 'Sintel', sources: ['udp://tracker.example:6969', 'nonsense', 'wss://t.example'] }));
  assert.equal(m.searchParams.get('xt'), `urn:btih:${HASH}`);
  assert.equal(m.searchParams.get('dn'), 'Sintel');
  assert.deepEqual(m.searchParams.getAll('tr'), ['udp://tracker.example:6969', 'wss://t.example'], 'only real trackers');
  assert.equal(T.magnet('nope'), '', 'no magnet without a hash');
});

test('torrent: the file to play is the largest video, not the biggest file', () => {
  const files = [
    { name: 'Sintel.de.srt', length: 1652 },
    { name: 'Making of.mov', length: 900 },
    { name: 'Sintel.mp4', length: 129241752 },
    { name: 'extras/commentary.mkv', length: 5000 },
  ];
  assert.deepEqual(T.pickFile(files), { index: 2, name: 'Sintel.mp4', length: 129241752 });
  // No video at all: the largest file, so something plays if it can.
  assert.deepEqual(T.pickFile([{ name: 'a.bin', length: 10 }, { name: 'b.bin', length: 99 }]), { index: 1, name: 'b.bin', length: 99 });
  assert.equal(T.pickFile([]), null);
  assert.equal(T.pickFile(null), null);
  assert.equal(T.videoType('Sintel.MKV'), 'video/x-matroska');
  assert.equal(T.videoType('x.unknown'), 'application/octet-stream');
});

test('torrent: the address names the hash and, when it is known, the file', () => {
  assert.deepEqual(T.parsePath(`/torrent/${HASH}`), { hash: HASH, index: null });
  assert.deepEqual(T.parsePath(`/torrent/${HASH}/2`), { hash: HASH, index: 2 });
  assert.equal(T.parsePath('/torrent/nope/2'), null);
  assert.equal(T.parsePath('/proxy'), null);
  assert.equal(T.path(HASH, 3), `/torrent/${HASH}/3`);
  assert.equal(T.path(HASH, null), `/torrent/${HASH}`);
});

test('torrent: what the screen shows, and what it says when nothing comes', () => {
  assert.deepEqual(T.state({ numPeers: 12, progress: 0.3456, downloadSpeed: 2048, downloaded: 4096, length: 10000, ready: true }),
    { peers: 12, progress: 0.3456, percent: 35, speed: 2048, downloaded: 4096, length: 10000, ready: true, metadata: false });
  const filling = { numPeers: 8, progress: 0.2, downloaded: 2000, length: 10000, ready: true, metadata: true };
  assert.equal(T.phase(filling, 3), 'buffering');
  assert.equal(T.phase({ ...filling, progress: 1 }, 30), 'downloaded');
  assert.equal(T.phase({ numPeers: 0, downloaded: 0, ready: true, metadata: true }, 20), 'noPeers', 'nothing connected after a while');
  assert.equal(T.phase({ numPeers: 0, downloaded: 0, ready: true, metadata: true }, 5), 'buffering', 'still trying, so say nothing yet');
  assert.equal(T.phase({ numPeers: 0, metadata: false }, 30), 'dead', 'even the description never arrived');
});
