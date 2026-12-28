const test = require('node:test');
const assert = require('node:assert/strict');
const store = {};
global.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const UserDocs = global.UserDocs = require('../renderer/user-docs.js');
global.YTParse = require('../renderer/yt-parse.js');
global.YtSync = require('../renderer/yt-sync.js');
const H = require('../renderer/music-history.js');

const song = (videoId, at, more = {}) => ({ videoId, title: 'Song ' + videoId, artist: 'A', at, ...more });
const row = (videoId, at) => H.rowOf(song(videoId, at));
let online = true, saves = true;
Object.defineProperty(global, 'navigator', { value: { get onLine() { return online; } }, configurable: true });
const setup = (rows = []) => {
  for (const k of Object.keys(store)) delete store[k];
  UserDocs.list('music_history').clear();
  online = saves = true;
  H.reset();
  global.Account = { user: null, history: rows,
    async restoreHistory(r) { if (!saves) return false; const k = new Set(r.map((x) => x.key)); this.history = [...r, ...this.history.filter((h) => !k.has(h.key))]; return true; },
    async removeHistory(keys) { const d = new Set(keys), gone = this.history.filter((h) => d.has(h.key)); this.history = this.history.filter((h) => !d.has(h.key)); H.dropped(gone.map((h) => h.key)); return gone; } };
};
const soon = () => new Promise((r) => setTimeout(r, 5));
const ids = (l) => l.map((s) => s.videoId).join();

test('the account rows and the short list are one history, each song once at its last play', () => {
  const rows = [row('a', 5000), { kind: 'web', key: 'x', title: 'film', source: {}, updated_at: new Date(9000).toISOString() }, row('b', 3000)];
  const l = H.join(rows, [song('b', 8000, { duration: '3:10' }), song('c', 1000)]);
  assert.equal(ids(l), 'b,a,c');
  assert.equal(l[0].duration, '3:10');
  assert.equal(ids(H.join(null, null)), '');
});

test('no limit: hundreds of songs, passed over at once, all stay', async () => {
  setup();
  for (let i = 0; i < 300; i++) { H.record(song('s' + i)); if (i % 10 === 0) await soon(); }
  await soon();
  assert.equal(UserDocs.list('music_history').items().length, 50); // what older versions on other devices can hold
  assert.equal(H.songs().length, 300);
});

test('another device with an old version cuts the short list: nothing is lost', () => {
  setup(Array.from({ length: 200 }, (_, i) => row('r' + i, 1000 + i)));
  UserDocs.list('music_history').save({ items: [song('new', 9e6)] });
  assert.equal(H.songs().length, 201);
  assert.equal(H.songs()[0].videoId, 'new');
});

test('played offline: kept on the device and saved when the internet is back', async () => {
  setup();
  online = false;
  for (let i = 0; i < 90; i++) H.record(song('o' + i));
  await soon();
  assert.equal(Account.history.length, 0);
  online = true; saves = false;
  await H.settle();
  assert.ok(store['sahra.musicHistory.wait.local']); // the account could not be reached: still waiting
  saves = true;
  await H.settle();
  assert.equal(H.songs().length, 90);
  assert.equal(store['sahra.musicHistory.wait.local'], undefined);
});

test('a song taken off is gone from both places, and Undo brings it back', async () => {
  setup([row('a', 3000), row('b', 2000)]);
  const doc = UserDocs.list('music_history');
  doc.add(song('a'), 3000); doc.add(song('c'), 1000);
  const undo = await H.remove(['a', 'c']);
  assert.equal(ids(H.songs()), 'b');
  assert.equal(doc.items().length, 0);
  await undo();
  assert.equal(ids(H.songs()), 'a,b,c');
  await Account.removeHistory(['music:a']); // from Continue watching
  assert.equal(ids(H.songs()), 'b,c');
});

const songFrom = (v) => ({ videoId: v.videoId, title: v.title });
test('Sahra and YouTube together: each song once, where it was played last; without a date apart', () => {
  const r = H.merge([song('a', 5e6), song('b', 1e6)], [{ videoId: 'b' }, { videoId: 'x' }, { videoId: 'y' }, { videoId: 'a' }], { b: 9e6, x: 3e6 }, songFrom);
  assert.deepEqual(r.dated.map((d) => [d.song.videoId, d.yt, d.at]), [['b', true, 9e6], ['a', false, 5e6], ['x', true, 3e6]]);
  assert.deepEqual(r.undated.map((d) => d.song.videoId), ['y']);
  assert.ok(r.dated[1].v); // it can be taken off YouTube too
});

test('YouTube is read a part at a time; what comes in later the same day gets its date', async () => {
  setup();
  const parts = { first: ['a', 'b'], p2: ['c'], p3: ['d', 'a'], p4: ['e'] }, asks = [];
  const real = YTParse.history;
  YTParse.history = (j) => ({ sections: [{ items: parts[j.at].map((videoId) => ({ kind: 'video', videoId })) }], more: { first: 'p2', p2: 'p3', p3: 'p4', p4: '' }[j.at] });
  global.YouTube = { status: { signedIn: true }, web: async (_e, b) => { asks.push(b.continuation || b.params); return { sahraTv: true, at: b.continuation || 'first' }; }, songFrom };
  assert.equal(await H.refresh(), true);
  assert.equal(ids(H.yt.list), 'a,b,c,d');
  assert.equal(asks[0], 'oggECgIIAQ%3D%3D');
  assert.equal(await H.next(), false);
  assert.equal(ids(H.yt.list), 'a,b,c,d,e');
  assert.equal(H.all().dated.length, 0);
  parts.first = ['z', 'a', 'b'];
  H.yt.readAt = 1;
  await H.refresh();
  assert.deepEqual(H.all().dated.map((d) => d.song.videoId), ['z']);
  H.reset();
  assert.equal(H.yt.list.length, 0);
  assert.equal(store['sahra.ytMusic.days'], undefined);
  YouTube.web = async () => ({ at: 'first' }); // not YouTube's TV answer: it would hold every video, not only music
  assert.equal(await H.refresh(), false);
  YTParse.history = real;
});
