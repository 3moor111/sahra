const test = require('node:test');
const assert = require('node:assert');
const Q = require('../renderer/qr-login.js');

// The two libraries come from node_modules (npm ci); a test machine without them skips the round trip.
const load = (name, alt) => { for (const p of [name, alt]) { try { return require(p); } catch {} } return null; };
const qrcode = load('qrcode-generator', '/tmp/qrlibs/qrcode-generator-2.0.4/package');
const jsQR = load('jsqr', '/tmp/qrlibs/jsqr-1.4.0/package');

test('codeFrom reads the code from a scan or from typing', () => {
  assert.strictEqual(Q.codeFrom('sahra://tv/ABCD2345'), 'ABCD2345');
  assert.strictEqual(Q.codeFrom('SAHRA://TV/abcd2345'), 'ABCD2345');
  assert.strictEqual(Q.codeFrom('abcd-2345'), 'ABCD2345');
  assert.strictEqual(Q.codeFrom('  ABCD 2345 '), 'ABCD2345');
  assert.strictEqual(Q.codeFrom('https://example.com/tv/WXYZ6789'), 'WXYZ6789');
});

test('codeFrom refuses anything that is not a Sahra TV code', () => {
  assert.strictEqual(Q.codeFrom(''), null);
  assert.strictEqual(Q.codeFrom('ABCD234'), null); // too short
  assert.strictEqual(Q.codeFrom('ABCD23456'), null); // too long
  assert.strictEqual(Q.codeFrom('ABCD0O1I'), null); // letters left out of the alphabet
  assert.strictEqual(Q.codeFrom('https://wifi.example/join'), null);
  assert.strictEqual(Q.codeFrom('sahra://room/ABCDEF'), null);
  assert.strictEqual(Q.codeFrom('WIFI:S:home;P:secret;;'), null);
});

test('payload and pretty', () => {
  assert.strictEqual(Q.payload('ABCD2345'), 'https://sahra-rooms.omarworks83.workers.dev/tv/ABCD2345');
  assert.strictEqual(Q.codeFrom(Q.payload('ABCD2345')), 'ABCD2345');
  assert.strictEqual(Q.pretty('ABCD2345'), 'ABCD-2345');
  assert.strictEqual(Q.pretty(''), '');
  assert.strictEqual(Q.codeFrom(Q.pretty('ABCD2345')), 'ABCD2345');
});

test('without the QR library there is no picture, and no crash', () => {
  assert.strictEqual(Q.matrix('x', null), null);
  assert.strictEqual(Q.svg('x', null), '');
});

test('the QR code shown on the TV scans back to the same code', { skip: !qrcode || !jsQR ? 'QR libraries not installed' : false }, () => {
  const code = 'K7PM3QXZ';
  const m = Q.matrix(Q.payload(code), qrcode);
  assert.ok(m.length >= 21 && m.every((r) => r.length === m.length));
  const svg = Q.svg(Q.payload(code), qrcode);
  assert.match(svg, /^<svg [^>]*viewBox="0 0 \d+ \d+"/);
  assert.match(svg, /fill="#fff"/);
  // Draw it the way the screen does (white border, 8 px a square) and read it like the phone camera.
  const scale = 8, pad = 4, size = (m.length + pad * 2) * scale;
  const px = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let r = 0; r < m.length; r++) for (let c = 0; c < m.length; c++) {
    if (!m[r][c]) continue;
    for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
      const i = (((r + pad) * scale + y) * size + (c + pad) * scale + x) * 4;
      px[i] = px[i + 1] = px[i + 2] = 0;
    }
  }
  const read = jsQR(px, size, size);
  assert.ok(read, 'the camera reader found a QR code');
  assert.strictEqual(read.data, 'https://sahra-rooms.omarworks83.workers.dev/tv/' + code);
  assert.strictEqual(Q.codeFrom(read.data), code);
});

test('every code the helper can make is accepted by the phone', () => {
  // Same rules as supabase/functions/tv-login: 8 characters from the alphabet.
  for (let n = 0; n < 200; n++) {
    let c = '';
    for (let i = 0; i < Q.LEN; i++) c += Q.ALPHABET[Math.floor(Math.random() * Q.ALPHABET.length)];
    assert.strictEqual(Q.codeFrom(Q.payload(c)), c);
    assert.match(c, /^[2-9A-HJ-NP-Z]{8}$/); // the database check
  }
});
