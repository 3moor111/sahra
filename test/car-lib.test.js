// Android Auto, the page's side (CarLib in renderer/player.js): searches that finish out of order, and searches
// that find nothing. CarLib is cut out of player.js and run with stand-ins for the music player and YouTube.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'player.js'), 'utf8').replace(/\r\n/g, '\n');
const start = source.indexOf('const CarLib = {');
const code = source.slice(start, source.indexOf('\n};', start) + 3);

function setup() {
  const calls = { played: [], results: [], failed: 0 };
  const waiting = new Map(); // query -> resolve
  const YTM = { search: (q) => new Promise((ok, no) => waiting.set(q, { ok, no })) };
  const Music = { play: (songs) => calls.played.push(songs[0].videoId), history: () => [] };
  const window = { sahra: { car: { searchResult: (q, songs) => calls.results.push([q, songs.map((s) => s.videoId)]), searchFailed: () => calls.failed++ } } };
  const CarLib = new Function('YTM', 'Music', 'MusicUI', 'MusicLib', 'window', 't', code + '\nreturn CarLib;')(
    YTM, Music, { isDisliked: () => false }, { songOf: (s) => s }, window, (k) => k);
  const answer = (q, ...ids) => { waiting.get(q).ok({ songs: ids.map((videoId) => ({ videoId })) }); };
  return { CarLib, calls, answer, waiting };
}

test('voice: the last request wins, even when an earlier search answers after it', async () => {
  const { CarLib, calls, answer } = setup();
  const first = CarLib.act('carSearchPlay', 'first');
  const second = CarLib.act('carSearchPlay', 'second');
  answer('second', 'b');
  answer('first', 'a');
  await Promise.all([first, second]);
  assert.deepStrictEqual(calls.played, ['b']);
});

test('voice: a song tapped while searching is not replaced by the search', async () => {
  const { CarLib, calls, answer } = setup();
  const search = CarLib.act('carSearchPlay', 'slow');
  await CarLib.act('carPlay', 'not json');
  answer('slow', 'a');
  await search;
  assert.deepStrictEqual(calls.played, []);
});

test('voice: nothing found, or no internet, is told to the car', async () => {
  const { CarLib, calls, answer, waiting } = setup();
  const none = CarLib.act('carSearchPlay', 'none');
  answer('none');
  await none;
  const offline = CarLib.act('carSearchPlay', 'offline');
  waiting.get('offline').no(new Error('no internet'));
  await offline;
  assert.strictEqual(calls.failed, 2);
  assert.deepStrictEqual(calls.played, []);
});

test('search box: the results go with the words they answer, older ones are dropped', async () => {
  const { CarLib, calls, answer } = setup();
  const a = CarLib.act('carSearch', 'am');
  const b = CarLib.act('carSearch', 'amr');
  answer('amr', 'x');
  answer('am', 'y');
  await Promise.all([a, b]);
  assert.deepStrictEqual(calls.results, [['amr', ['x']]]);
});
