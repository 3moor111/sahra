// The desktop's offline song files: download in pieces, carry on after a stop, a refused address, serving with Range.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStore, CHUNK } = require('../offline-store.js');

const SIZE = CHUNK * 2 + 12345;
const DATA = Buffer.alloc(SIZE, 0);
for (let i = 0; i < SIZE; i++) DATA[i] = (i * 7) & 255;

// A fake googlevideo: answers ?range=a-b like YouTube does, counts requests, can refuse.
function fakeHttp({ refuseAfter = Infinity, dropAt = -1 } = {}) {
  let n = 0;
  const http = async (url, opts = {}) => {
    n++;
    if (n > refuseAfter) return new Response('', { status: 403 });
    const u = new URL(url);
    const m = /^(\d+)-(\d+)$/.exec(u.searchParams.get('range') || '');
    if (!m) return new Response(DATA, { status: 200, headers: { 'content-length': String(SIZE) } });
    const a = Number(m[1]), b = Math.min(Number(m[2]), SIZE - 1);
    if (n === dropAt) throw new Error('socket hang up');
    return new Response(DATA.subarray(a, b + 1), { status: 200 });
  };
  http.count = () => n;
  return http;
}

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sahra-off-'));

test('downloads in 1 MiB pieces and the file is whole', async () => {
  const dir = tmp();
  const seen = [];
  const store = createStore(dir, { http: fakeHttp(), onProgress: (p) => seen.push(p.bytes) });
  const r = await store.download({ name: 'abcdefghijk.m4a', url: 'https://rr1.googlevideo.com/videoplayback?x=1', size: SIZE });
  assert.strictEqual(r.bytes, SIZE);
  assert.ok(fs.readFileSync(path.join(dir, 'abcdefghijk.m4a')).equals(DATA));
  assert.ok(seen.length >= 3);
  assert.deepStrictEqual((await store.list()).map((f) => f.name), ['abcdefghijk.m4a']);
});

test('a refused address stops with "expired", and the next try carries on from the saved bytes', async () => {
  const dir = tmp();
  const first = createStore(dir, { http: fakeHttp({ refuseAfter: 1 }) });
  await assert.rejects(first.download({ name: 'abcdefghijk.webm', url: 'https://x.googlevideo.com/v?a', size: SIZE }), /expired/);
  assert.strictEqual(fs.statSync(path.join(dir, 'abcdefghijk.webm.part')).size, CHUNK);
  const http = fakeHttp();
  const second = createStore(dir, { http });
  await second.download({ name: 'abcdefghijk.webm', url: 'https://x.googlevideo.com/v?b', size: SIZE });
  assert.strictEqual(http.count(), 2); // only the two pieces left
  assert.ok(fs.readFileSync(path.join(dir, 'abcdefghijk.webm')).equals(DATA));
});

test('a dropped connection is tried again', async () => {
  const dir = tmp();
  const store = createStore(dir, { http: fakeHttp({ dropAt: 2 }) });
  await store.download({ name: 'abcdefghijk.m4a', url: 'https://x.googlevideo.com/v?a', size: SIZE });
  assert.ok(fs.readFileSync(path.join(dir, 'abcdefghijk.m4a')).equals(DATA));
});

test('serves the file with Range so a song can be sought, and refuses bad names', async () => {
  const dir = tmp();
  const store = createStore(dir, { http: fakeHttp() });
  await store.download({ name: 'abcdefghijk.m4a', url: 'https://x.googlevideo.com/v', size: SIZE });
  const whole = await store.serve(new Request('sahra-song://file/abcdefghijk.m4a'));
  assert.strictEqual(whole.status, 200);
  assert.strictEqual(whole.headers.get('content-type'), 'audio/mp4');
  assert.strictEqual(whole.headers.get('access-control-allow-origin'), '*');
  const part = await store.serve(new Request('sahra-song://file/abcdefghijk.m4a', { headers: { Range: 'bytes=100-199' } }));
  assert.strictEqual(part.status, 206);
  assert.strictEqual(part.headers.get('content-range'), `bytes 100-199/${SIZE}`);
  assert.ok(Buffer.from(await part.arrayBuffer()).equals(DATA.subarray(100, 200)));
  const bad = await store.serve(new Request('sahra-song://file/..%2Fmain.js'));
  assert.ok(bad.status >= 400);
  await assert.rejects(store.download({ name: '../x.m4a', url: 'https://x.googlevideo.com/v' }), /Bad file name/);
  await assert.rejects(store.download({ name: 'abcdefghijk.m4a', url: 'http://plain/v' }), /Bad address/);
});

test('a server that ignores range= but knows Range headers still gives a whole file', async () => {
  const dir = tmp();
  let n = 0;
  const http = async (url, opts = {}) => {
    n++;
    const m = /^bytes=(\d+)-(\d+)$/.exec(opts.headers?.Range || '');
    if (!m) return new Response(DATA, { status: 200 });
    const a = Number(m[1]), b = Math.min(Number(m[2]), SIZE - 1);
    return new Response(DATA.subarray(a, b + 1), { status: 206, headers: { 'content-range': `bytes ${a}-${b}/${SIZE}` } });
  };
  const store = createStore(dir, { http });
  // A stopped download left the first piece: the next piece comes back whole, so it asks again with a header.
  fs.writeFileSync(path.join(dir, 'abcdefghijk.ogg.part'), DATA.subarray(0, CHUNK));
  await store.download({ name: 'abcdefghijk.ogg', url: 'https://upload.example.org/a.ogg', size: SIZE });
  assert.ok(fs.readFileSync(path.join(dir, 'abcdefghijk.ogg')).equals(DATA));
  assert.strictEqual(n, 3);
});

test('index, remove and space', async () => {
  const dir = tmp();
  const store = createStore(dir, { http: fakeHttp() });
  await store.write('index.json', '{"v":1}');
  assert.strictEqual(await store.read('index.json'), '{"v":1}');
  assert.strictEqual(await store.read('nothing.json'), null);
  await store.remove(['index.json', 'missing.m4a']);
  assert.deepStrictEqual(await store.list(), []);
  const sp = await store.space();
  assert.ok(sp.free > 0 && sp.total >= sp.free);
});
