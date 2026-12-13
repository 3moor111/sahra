// renderer/prayer.js: prayer times for the host's city and when a break is due.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('../renderer/prayer.js');

const hm = (d, tz) => d.toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' });

test('Cairo times on 2026-12-05 (Egyptian method) match the published timetable', () => {
  const t = P.timesFor('cairo', new Date('2026-12-05T10:00:00Z'), 'Egyptian');
  assert.equal(hm(t.fajr, 'Africa/Cairo'), '05:04');
  assert.equal(hm(t.dhuhr, 'Africa/Cairo'), '11:47');
  assert.equal(hm(t.maghrib, 'Africa/Cairo'), '16:55');
  assert.equal(hm(t.isha, 'Africa/Cairo'), '18:17');
});

test("the day is the city's day, not the computer's", () => {
  // 23:30 UTC on 5 Dec is already 6 Dec in Riyadh (UTC+3).
  const t = P.timesFor('riyadh', new Date('2026-12-05T23:30:00Z'), 'UmmAlQura');
  assert.equal(t.fajr.toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' }), '2026-12-06');
});

test('city guessed from the time zone; method from the country', () => {
  assert.equal(P.cityFromTz('Asia/Riyadh'), 'riyadh');
  assert.equal(P.cityFromTz('Africa/Cairo'), 'cairo');
  assert.equal(P.cityFromTz('Mars/Olympus'), 'mecca');
  assert.equal(P.methodFor('SA'), 'UmmAlQura');
  assert.equal(P.methodFor('EG'), 'Egyptian');
  assert.equal(P.methodFor('ZZ'), 'MuslimWorldLeague');
  for (const c of P.CITIES) assert.ok(P.METHODS.includes(P.methodFor(c.cc)), c.id);
});

test('dueEvent: heads-up 2 min before, break within 5 min after, each once', () => {
  const T = new Date('2026-12-05T14:55:00Z');
  const times = { fajr: new Date('2026-12-05T03:04:00Z'), dhuhr: new Date('2026-12-05T09:47:00Z'), asr: new Date('2026-12-05T12:36:00Z'), maghrib: T, isha: new Date('2026-12-05T16:17:00Z') };
  const fired = new Set();
  const soon = P.dueEvent([times], T.getTime() - 60e3, fired);
  assert.deepEqual({ phase: soon.phase, name: soon.name, at: soon.at }, { phase: 'soon', name: 'maghrib', at: T.getTime() });
  fired.add(soon.key);
  assert.equal(P.dueEvent([times], T.getTime() - 30e3, fired), null);
  const brk = P.dueEvent([times], T.getTime() + 10e3, fired);
  assert.equal(brk.phase, 'break'); assert.equal(brk.name, 'maghrib');
  fired.add(brk.key);
  assert.equal(P.dueEvent([times], T.getTime() + 20e3, fired), null);
  assert.equal(P.dueEvent([times], T.getTime() + 6 * 60e3, new Set()), null, 'too late: no break');
  assert.equal(P.dueEvent([times], T.getTime() - 3 * 60e3, new Set()), null, 'too early: nothing');
  // A break that is due wins over its own missed heads-up.
  assert.equal(P.dueEvent([times], T.getTime() + 5e3, new Set()).phase, 'break');
});

test('names in both languages', () => {
  assert.equal(P.prayerName('maghrib', 'ar'), 'المغرب');
  assert.equal(P.prayerName('fajr', 'en'), 'Fajr');
  assert.equal(P.cityName('cairo', 'ar'), 'القاهرة');
});

test('cities: every Egyptian governorate first, then the world a country at a time', () => {
  const firstAbroad = P.CITIES.findIndex((c) => c.cc !== 'EG');
  assert.ok(P.CITIES.slice(firstAbroad).every((c) => c.cc !== 'EG'), 'no Egyptian city after the first foreign one');
  const govs = new Set(P.CITIES.filter((c) => c.cc === 'EG').map((c) => c.govEn));
  assert.ok(govs.size >= 27, `27 governorates, got ${govs.size}`);
  assert.equal(new Set(P.CITIES.map((c) => c.id)).size, P.CITIES.length, 'ids are unique');
  // Saved settings from earlier versions still find their city.
  for (const id of ['cairo', 'alexandria', 'giza', 'mansoura', 'asyut', 'aswan', 'riyadh', 'london']) assert.equal(P.city(id).id, id);
  for (const c of P.CITIES) assert.ok(P.COUNTRIES[c.cc], `country name for ${c.cc}`);
});

test('city search: Arabic and English, governorates, spelling forms', () => {
  const first = (q) => P.searchCities(q)[0]?.id;
  assert.equal(first('القاهره'), 'cairo');
  assert.equal(first('قاهرة'), 'cairo');
  assert.equal(first('الاسكندريه'), 'alexandria');
  assert.equal(first('Alexandria'), 'alexandria');
  assert.equal(first('المحله'), 'mahalla');
  assert.equal(first('شرم'), 'sharm');
  assert.equal(first('6 october'), 'october');
  assert.ok(P.searchCities('القليوبية').every((c) => c.govAr === 'القليوبية'));
  assert.ok(P.searchCities('السعودية').length >= 5);
  assert.equal(P.searchCities('').length, P.CITIES.length);
  assert.deepEqual(P.searchCities('zzqq'), []);
});
