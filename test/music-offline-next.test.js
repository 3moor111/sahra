// Next with no internet (common in a car): with nothing downloaded ahead, the song playing must go on.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'music.js'), 'utf8').replace(/\r\n/g, '\n');
const cut = (name) => {
  const a = source.indexOf(`\n  ${name}(`);
  return source.slice(a, source.indexOf('\n  },', a) + 5);
};
const code = ['nextIndex', 'next', 'offlineNext', 'ended'].map(cut).join('');

function setup({ online, downloaded = [], index = 0, repeat = 'off' }) {
  const started = [];
  const toasts = [];
  const Music = new Function('Offline', 'navigator', 'MusicUI', 'Player', 'toast', 't', `return {${code}
    guest() { return false; }, get current() { return this.queue[this.index]; }, start() { started.push(this.current.videoId); },
    play() { started.push('reloaded'); return Promise.resolve(); }, reshuffleList() {} };`.replace(/started\.push/g, 'this.log.push'))(
    { has: (id) => downloaded.includes(id) }, { onLine: online }, { isDisliked: () => false }, {}, (m) => toasts.push(m), (k) => k);
  Object.assign(Music, { queue: ['a', 'b', 'c'].map((videoId) => ({ videoId })), index, repeat, log: started });
  return { Music, started, toasts };
}

test('offline: Next leaves the song playing and says why', () => {
  const { Music, started, toasts } = setup({ online: false });
  Music.next();
  assert.deepStrictEqual(started, []);
  assert.strictEqual(Music.index, 0);
  assert.deepStrictEqual(toasts, ['ml.offlineNext']);
});

test('offline: Next goes to a downloaded song ahead', () => {
  const { Music, started } = setup({ online: false, downloaded: ['c'] });
  Music.next();
  assert.deepStrictEqual(started, ['c']);
});

test('offline: a song that ended goes on to the next one, to wait for the internet', () => {
  const { Music, started } = setup({ online: false });
  Music.ended();
  assert.deepStrictEqual(started, ['b']);
});

test('online: Next is as before', () => {
  const { Music, started } = setup({ online: true });
  Music.next();
  assert.deepStrictEqual(started, ['b']);
});
