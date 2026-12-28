const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const F = require('../renderer/song-find.js');

const each = (want, rows) => { for (const [q, name] of rows) assert.equal(F.matches(q, name), want, `${q} ~ ${name}`); };

test('the same letters, however they are typed', () => {
  each(true, [['عين سحريه', 'عَيْنٌ سحرية'], ['انا انسان', 'أنا إنسان'], ['علي بالي', 'على بالي'], ['HELLO adele', 'Hello Adele'], ['deja vu', 'DÉJÀ VU'], ['٢٠٢٦', 'رمضان 2026'], ['', 'anything']]);
});

test('a name typed in Latin letters finds the Arabic one, and the other way', () => {
  each(true, [['wegz', 'ويجز'], ['ويجز', 'Wegz'], ['msh da elle ekhtarto', 'مش ده اللي اختارته'], ['mesh da ely e5tarto', 'مش ده اللي اختارته'], ['مش ده اللي اختارته', 'Msh Da Elle Ekhtarto Lege-Cy'],
    ['ein sehreya', 'عين سحرية'], ['عين سحرية', '3ein Se7reya'], ['tamally ma3ak', 'تملي معاك عمرو دياب'], ['عمرو دياب', 'Amr Diab'], ['tamer hosny', 'تامر حسني'], ['sherine', 'شيرين عبد الوهاب'],
    ['بيليفر', 'Believer Imagine Dragons'], ['اديل', 'Adele'], ['كايروكي', 'Cairokee'], ['thawra', 'ثورة']]);
});

test('Franco-Arabic digits, el and ال, and ق said as a hamza', () => {
  each(true, [['3ein se7reya', 'عين سحرية'], ['7abiby', 'حبيبي'], ['8aba', 'غابة'], ['2alby', 'قلبي'], ['alby', 'قلبي'], ['qalby', 'قلبي'], ['النور', 'El Noor'], ['noor', 'النور'], ['elnoor', 'نور عيني']]);
});

test('a wrong letter, or words joined or split another way', () => {
  each(true, [['belever', 'Believer'], ['imagen dragon', 'Imagine Dragons'], ['amr diyab', 'عمرو دياب'], ['ma7sbnesh', 'متحاسبنيش'], ['ma basalemsh', 'مبسلمش'], ['legecy', 'ليجي-سي'], ['ليجسي', 'Lege-Cy'], ['mahrgan', 'مهرجان']]);
});

test('another name is not found', () => {
  each(false, [['wegz', 'عمرو دياب'], ['sherine', 'شارع الهرم'], ['adele', 'عادل امام'], ['مش هنساك', 'مش ده اللي اختارته'], ['tamer', 'مطر'], ['ana ensan', 'انا نسيت'], ['wegz', 'وجع'], ['habibi', 'هبة'], ['amr diab', 'احمد سعد'], ['2026', '٣ دقات'], ['qzxwvjk', 'Hello Adele']]);
});

test('in a list: the closest first, each with its own place, the far ones left out', () => {
  const list = [{ title: 'Narein', artist: 'TUL8TE' }, { title: 'النور مكانه', artist: 'خالد' }, { title: 'Hello', artist: 'Adele' }, { title: 'El Noor', artist: 'Wegz' }, { title: 'عمدان', artist: 'x', album: 'Noor' }];
  assert.deepEqual(F.filter(list, 'noor').slice(0, 3).map(([x, i]) => [x.title, i]), [['El Noor', 3], ['عمدان', 4], ['النور مكانه', 1]]);
  assert.ok(!F.filter(list, 'noor').some(([, i]) => i === 2));
  assert.deepEqual(F.filter(list, '').map((r) => r[1]), [0, 1, 2, 3, 4]);
  assert.deepEqual(F.filter([], 'x'), []);
});

test('thousands of songs are read at once', () => {
  const list = Array.from({ length: 3000 }, (_, i) => ({ title: `مش ده اللي اختارته ${i} (Official Video)`, artist: 'Lege-Cy' }));
  F.filter(list, 'a'); // their sounds are kept
  const t = performance.now();
  assert.equal(F.filter(list, 'msh da elle').length, 3000);
  assert.ok(performance.now() - t < 1500);
});

const YTM = (() => {
  const ctx = { SongFind: F, settings: { get: () => ({}) }, window: {}, console, localStorage: { getItem: () => null, setItem() {} } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../renderer/music.js'), 'utf8') + '\n;globalThis.__YTM = YTM;', ctx);
  return ctx.__YTM;
})();
const s = (videoId, title, artist = '') => ({ videoId, title, artist });
const run = async (q, songs, unfiltered = { songs: [], cards: [] }) => {
  YTM.call = async (_e, body) => ({ all: !body.params });
  YTM.searchSections = (d) => (d.all ? unfiltered : { songs, cards: [] });
  const r = await YTM.search(q);
  return [r.songs.map((x) => x.videoId).join(), r.near];
};

test('what YouTube found is shown, even when the name is written another way', async () => {
  assert.deepEqual(await run('amr diyab tamally ma3ak', [s('a', 'Tamally Maak', 'Amr Diab'), s('b', 'Wayah', 'Amr Diab')]), ['a,b', true]);
  assert.deepEqual(await run('kol 7aga bet2ol', [s('a', 'Kol 7aga Bteb2a Gham2a', 'Abyusif')]), ['a', true]);
  assert.deepEqual(await run('hello from the other side', [s('a', 'Hello', 'Adele'), s('b', 'Hello From The Other Side', 'EVOL')]), ['a,b', true]);
});

test('a song that fits comes before popular ones that do not', async () => {
  const pop = ['1', '2', '3'].map((i) => s(i, 'Popular ' + i));
  assert.deepEqual(await run('wegz el ard', [...pop, s('w', 'الأرض', 'ويجز')], { songs: [s('v', 'WEGZ - EL ARD')], cards: [] }), ['w,v,1,2,3', true]);
  assert.deepEqual(await run('qzxwvjk plmokn', pop), ['1,2,3', false]);
  assert.deepEqual(await run('qzxwvjk plmokn', []), ['', false]);
});
