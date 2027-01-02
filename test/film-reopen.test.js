// A film whose connection is lost (MediaAdapter in renderer/player.js) is opened again at the same second, also when
// the first try fails: it used to start from the beginning then.
const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const file = process.env.PLAYER_JS || path.join(__dirname, '..', 'renderer', 'player.js');
const SRC = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const classSrc = (() => { const a = SRC.indexOf('class MediaAdapter {'); return SRC.slice(a, SRC.indexOf('\nclass ', a + 10)); })();

class FakeVideo {
  constructor() { this.l = {}; this.reset(); this.paused = false; this.isConnected = true; this.style = {}; this.loads = 0; this.duration = 6000; }
  reset() { this.currentTime = 0; this.readyState = 0; this.error = null; }
  addEventListener(e, f, o) { (this.l[e] = this.l[e] || []).push({ f, once: o && o.once }); }
  removeEventListener(e, f) { this.l[e] = (this.l[e] || []).filter((x) => x.f !== f); }
  fire(e) { const list = this.l[e] || []; this.l[e] = list.filter((x) => !x.once); list.forEach((x) => x.f()); }
  load() { this.loads++; this.reset(); }
  play() { this.paused = false; return Promise.resolve(); }
  fail() { this.error = { code: 2, message: 'network' }; this.fire('error'); }
}

function film() {
  const v = new FakeVideo();
  const MediaAdapter = new Function('el', 'duckable', 'VideoControls', 'toast', 'window', classSrc + '\nreturn MediaAdapter;')(
    () => v, () => ({ to() {}, stop() {} }), class { destroy() {} }, () => {}, {});
  const a = new MediaAdapter({ append() {} }, { url: 'http://tv.test/movie/1.mp4', live: false });
  v.readyState = 4; v.currentTime = 400; v.fire('timeupdate');
  return { v, a };
}

test('a film that fails again while it is being reopened still carries on from its place', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const { v, a } = film();
    v.fail();
    assert.equal(v.loads, 1);
    assert.equal(Math.round(a.state().time), 398, 'what is saved and told to the room is the place, not 0');
    v.fail(); // the provider is still away: nothing loaded yet, the element says 0
    mock.timers.tick(2000);
    v.fail();
    mock.timers.tick(4000);
    assert.equal(v.loads, 3);
    v.readyState = 4; v.fire('loadedmetadata');
    assert.ok(v.currentTime > 385 && v.currentTime < 401, 'at ' + v.currentTime);
  } finally { mock.timers.reset(); }
});

test('a film moved by the viewer just before the failure opens at the new place', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const { v } = film();
    v.currentTime = 1200; v.fail(); v.fail();
    mock.timers.tick(2000);
    v.fire('loadedmetadata');
    assert.equal(v.currentTime, 1200);
  } finally { mock.timers.reset(); }
});
