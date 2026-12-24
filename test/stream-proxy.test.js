// renderer/stream-proxy-core.js: what the local streaming server and the player agree on.
// The server itself is main.js; this is the part that can be wrong without a socket, so it is tested here.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('../renderer/stream-proxy-core.js');

test('headers: the addon’s own are kept, the ones that would break the request are not', () => {
  const h = P.requestHeaders({ request: {
    Referer: 'https://v.example/', Cookie: 'a=1', Authorization: 'Bearer x',
    Host: 'evil.example', 'Content-Length': '999', Connection: 'close', 'Accept-Encoding': 'gzip',
    'X-Bad': 'line\nbreak', 'X-Also-Bad': 'line\rbreak', 'X-Ok': '  value  ', '': 'empty name',
  } });
  assert.deepEqual(h, { Referer: 'https://v.example/', Cookie: 'a=1', Authorization: 'Bearer x', 'X-Ok': 'value' });
  assert.deepEqual(P.requestHeaders(null), {});
  assert.deepEqual(P.requestHeaders({ response: { 'X-Only': '1' } }), {}, 'response headers are not request headers');
  assert.deepEqual(P.responseHeaders({ response: { 'Access-Control-Allow-Origin': '*', 'Set-Cookie': 'a=1' } }),
    { 'Access-Control-Allow-Origin': '*', 'Set-Cookie': 'a=1' });
});

test('address: the player asks /proxy with the target and the addon’s headers, and nothing else', () => {
  const plain = P.proxyUrl('http://127.0.0.1:5555', 'tok', 'https://v.example/a.mp4');
  assert.equal(plain, 'http://127.0.0.1:5555/proxy?t=tok&url=https%3A%2F%2Fv.example%2Fa.mp4');
  const q = new URL(P.proxyUrl('http://127.0.0.1:5555/', 'tok', 'https://v.example/a.mp4', { request: { Referer: 'https://v.example/' } }));
  assert.equal(q.pathname, '/proxy');
  assert.equal(q.searchParams.get('url'), 'https://v.example/a.mp4');
  assert.deepEqual(JSON.parse(q.searchParams.get('h')), { request: { Referer: 'https://v.example/' }, response: {} });
  assert.equal(P.proxyUrl('http://127.0.0.1:5555', 'tok', 'magnet:?xt=1'), '', 'nothing to proxy');
  assert.equal(P.proxyUrl('', 'tok', 'https://v.example/a.mp4'), '', 'no server yet');
});

test('ranges: what the player asked for, in bytes', () => {
  assert.deepEqual(P.parseRange('bytes=0-99'), { start: 0, end: 99 });
  assert.deepEqual(P.parseRange('bytes=100-'), { start: 100, end: null });
  assert.deepEqual(P.parseRange('bytes=-500'), { suffix: 500 });
  assert.deepEqual(P.parseRange('bytes=-'), { invalid: true });
  assert.equal(P.parseRange(''), null);
  assert.equal(P.parseRange('items=0-1'), null);
});

test('ranges: resolved against the real size, or refused', () => {
  assert.deepEqual(P.resolveRange(P.parseRange('bytes=0-99'), 1000), { start: 0, end: 99 });
  assert.deepEqual(P.resolveRange(P.parseRange('bytes=900-'), 1000), { start: 900, end: 999 }, 'open-ended runs to the end');
  assert.deepEqual(P.resolveRange(P.parseRange('bytes=900-5000'), 1000), { start: 900, end: 999 }, 'a too-long end is clipped');
  assert.deepEqual(P.resolveRange(P.parseRange('bytes=-100'), 1000), { start: 900, end: 999 }, 'the last hundred');
  assert.deepEqual(P.resolveRange(P.parseRange('bytes=1000-'), 1000), { unsatisfiable: true });
  assert.deepEqual(P.resolveRange(P.parseRange('bytes=5-2'), 1000), { unsatisfiable: true });
  assert.equal(P.resolveRange(null, 1000), null, 'no range: the whole file');
  assert.equal(P.resolveRange(P.parseRange('bytes=0-9'), undefined), null, 'size unknown: the whole file');
  assert.equal(P.contentRange({ start: 900, end: 999 }, 1000), 'bytes 900-999/1000');
});

test('a status becomes one thing the person can act on', () => {
  assert.equal(P.failure(200), 'failed');
  assert.equal(P.failure(401), 'refused');
  assert.equal(P.failure(403), 'refused');
  assert.equal(P.failure(404), 'gone');
  assert.equal(P.failure(410), 'gone');
  assert.equal(P.failure(429), 'busy');
  assert.equal(P.failure(500), 'upstream');
  assert.equal(P.failure(503), 'upstream');
  assert.equal(P.failure(504), 'timeout');
  assert.equal(P.failure(0), 'unreachable');
});
