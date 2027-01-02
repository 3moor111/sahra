// The Android code on older phones, and the answers it hands to the web view. Run: node --test test/android-old-versions.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const DIR = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'java', 'app', 'sahra', 'watchtogether');

test('no Java call that older Android lacks (it closed the app at launch on Android 12 and older)', () => {
  // Not in Android 7 (the oldest Sahra installs on), and the build does not say so.
  const NEWER = /\.(readAllBytes|readNBytes|transferTo|isBlank|strip|repeat|lines)\(|\b(List|Map|Set)\.of\(|\bString\.join\(|\bjava\.(time|nio\.file)\.|\bjava\.util\.Base64\b/;
  const bad = [];
  for (const f of fs.readdirSync(DIR).filter((n) => n.endsWith('.java'))) {
    fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, '')).split('\n')
      .forEach((l, i) => { if (NEWER.test(l.replace(/\/\/.*$/, ''))) bad.push(`${f}:${i + 1} ${l.trim()}`); });
  }
  assert.deepEqual(bad, []);
});

test('every 206 answer goes through RangeBody (without it a film or saved song stood still after a jump)', () => {
  assert.match(fs.readFileSync(path.join(DIR, 'MediaProxy.java'), 'utf8'), /if \(code == 206[^)]*\) \{[\s\S]{0,250}new RangeBody\(/);
  assert.match(fs.readFileSync(path.join(DIR, 'OfflineStore.java'), 'utf8'), /206, "Partial Content", h, new RangeBody\(/);
});
