// The sound at the start of a YouTube embed waits until it is known that no ad plays first (sahraAdHold in
// webview-preload.js and mobile/webview-inject.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

function load(file) {
  const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n'); // Windows checkouts
  const a = src.indexOf('function sahraAdHold(');
  const b = src.indexOf('\n}\n', a) + 2;
  return new Function(src.slice(a, b) + '\nreturn sahraAdHold;')();
}
const flush = () => new Promise((r) => setImmediate(r));
const video = (t = 0) => ({ currentTime: t, muted: false, readyState: 4 });

for (const file of ['webview-preload.js', 'mobile/webview-inject.js']) {
  test(`${file}: no ad first: the sound comes back and the quiet moment plays again`, async () => {
    const hold = load(file)(() => false, () => (quiet = true));
    let quiet = false;
    const v = video(0);
    hold.tick(v);
    assert.equal(v.muted, true);
    v.currentTime = 0.9;
    await flush();
    assert.equal(hold.on, false);
    assert.equal(v.muted, false);
    assert.equal(v.currentTime, 0);
    assert.equal(quiet, true);
  });

  test(`${file}: an ad first: quiet until the ad ends, no seek of its own`, async () => {
    const hold = load(file)(() => true);
    const v = video(0);
    hold.tick(v); await flush();
    v.currentTime = 1; hold.tick(v); await flush();
    assert.equal(hold.on, true);
    assert.equal(v.muted, true);
    v.currentTime = 0; // the ad played; YouTube starts the video again
    hold.done();
    assert.equal(hold.on, false);
    assert.equal(v.muted, false);
    assert.equal(v.currentTime, 0);
  });

  test(`${file}: a video moved on by the app (Continue watching) is not sent back`, async () => {
    const hold = load(file)(() => null);
    const v = video(0);
    hold.tick(v);
    v.currentTime = 120; // the app seeks to where the person stopped
    await flush();
    assert.equal(hold.on, true);
    // No answer from YouTube: the sound comes back after a few seconds anyway.
    const realNow = Date.now; Date.now = () => realNow() + 5000;
    try { hold.tick(v); } finally { Date.now = realNow; }
    assert.equal(hold.on, false);
    assert.equal(v.muted, false);
    assert.equal(v.currentTime, 120);
  });
}
