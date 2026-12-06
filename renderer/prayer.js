/* Sahra prayer times: the five daily prayers for the host's city, and when a prayer break is due.
 * Only the host's app (or someone watching alone) uses this; guests are told by the room.
 * Times come from the adhan library (MIT), computed on the device: no network.
 * Loads as a <script> after node_modules/adhan/lib/bundles/adhan.umd.min.js (window.SahraPrayer),
 * or with require() in tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('adhan'));
  else root.SahraPrayer = factory(root.adhan);
})(typeof self !== 'undefined' ? self : this, function (adhan) {
  'use strict';

  const NAMES = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const LABELS = {
    en: { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' },
    ar: { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' },
  };
  const SOON_MS = 2 * 60e3; // heads-up this long before the adhan
  const LATE_MS = 5 * 60e3; // a break still starts this long after it (app opened or woke a little late)

  // [id, English, Arabic, country, time zone, latitude, longitude]
  const CITIES = [
    ['cairo', 'Cairo', 'القاهرة', 'EG', 'Africa/Cairo', 30.0444, 31.2357],
    ['alexandria', 'Alexandria', 'الإسكندرية', 'EG', 'Africa/Cairo', 31.2001, 29.9187],
    ['giza', 'Giza', 'الجيزة', 'EG', 'Africa/Cairo', 30.0131, 31.2089],
    ['mansoura', 'Mansoura', 'المنصورة', 'EG', 'Africa/Cairo', 31.0409, 31.3785],
    ['asyut', 'Asyut', 'أسيوط', 'EG', 'Africa/Cairo', 27.1783, 31.1859],
    ['aswan', 'Aswan', 'أسوان', 'EG', 'Africa/Cairo', 24.0889, 32.8998],
    ['riyadh', 'Riyadh', 'الرياض', 'SA', 'Asia/Riyadh', 24.7136, 46.6753],
    ['mecca', 'Mecca', 'مكة المكرمة', 'SA', 'Asia/Riyadh', 21.3891, 39.8579],
    ['medina', 'Medina', 'المدينة المنورة', 'SA', 'Asia/Riyadh', 24.5247, 39.5692],
    ['jeddah', 'Jeddah', 'جدة', 'SA', 'Asia/Riyadh', 21.4858, 39.1925],
    ['dammam', 'Dammam', 'الدمام', 'SA', 'Asia/Riyadh', 26.4207, 50.0888],
    ['dubai', 'Dubai', 'دبي', 'AE', 'Asia/Dubai', 25.2048, 55.2708],
    ['abudhabi', 'Abu Dhabi', 'أبوظبي', 'AE', 'Asia/Dubai', 24.4539, 54.3773],
    ['sharjah', 'Sharjah', 'الشارقة', 'AE', 'Asia/Dubai', 25.3463, 55.4209],
    ['kuwait', 'Kuwait City', 'الكويت', 'KW', 'Asia/Kuwait', 29.3759, 47.9774],
    ['doha', 'Doha', 'الدوحة', 'QA', 'Asia/Qatar', 25.2854, 51.531],
    ['manama', 'Manama', 'المنامة', 'BH', 'Asia/Bahrain', 26.2285, 50.586],
    ['muscat', 'Muscat', 'مسقط', 'OM', 'Asia/Muscat', 23.588, 58.3829],
    ['sanaa', "Sana'a", 'صنعاء', 'YE', 'Asia/Aden', 15.3694, 44.191],
    ['aden', 'Aden', 'عدن', 'YE', 'Asia/Aden', 12.7855, 45.0187],
    ['amman', 'Amman', 'عمّان', 'JO', 'Asia/Amman', 31.9454, 35.9284],
    ['jerusalem', 'Jerusalem', 'القدس', 'PS', 'Asia/Hebron', 31.7683, 35.2137],
    ['gaza', 'Gaza', 'غزة', 'PS', 'Asia/Gaza', 31.5017, 34.4668],
    ['beirut', 'Beirut', 'بيروت', 'LB', 'Asia/Beirut', 33.8938, 35.5018],
    ['damascus', 'Damascus', 'دمشق', 'SY', 'Asia/Damascus', 33.5138, 36.2765],
    ['aleppo', 'Aleppo', 'حلب', 'SY', 'Asia/Damascus', 36.2021, 37.1343],
    ['baghdad', 'Baghdad', 'بغداد', 'IQ', 'Asia/Baghdad', 33.3152, 44.3661],
    ['basra', 'Basra', 'البصرة', 'IQ', 'Asia/Baghdad', 30.5085, 47.7804],
    ['erbil', 'Erbil', 'أربيل', 'IQ', 'Asia/Baghdad', 36.1911, 44.0092],
    ['khartoum', 'Khartoum', 'الخرطوم', 'SD', 'Africa/Khartoum', 15.5007, 32.5599],
    ['tripoli', 'Tripoli', 'طرابلس', 'LY', 'Africa/Tripoli', 32.8872, 13.1913],
    ['benghazi', 'Benghazi', 'بنغازي', 'LY', 'Africa/Tripoli', 32.1167, 20.0667],
    ['tunis', 'Tunis', 'تونس', 'TN', 'Africa/Tunis', 36.8065, 10.1815],
    ['algiers', 'Algiers', 'الجزائر', 'DZ', 'Africa/Algiers', 36.7538, 3.0588],
    ['oran', 'Oran', 'وهران', 'DZ', 'Africa/Algiers', 35.6969, -0.6331],
    ['casablanca', 'Casablanca', 'الدار البيضاء', 'MA', 'Africa/Casablanca', 33.5731, -7.5898],
    ['rabat', 'Rabat', 'الرباط', 'MA', 'Africa/Casablanca', 34.0209, -6.8416],
    ['marrakesh', 'Marrakesh', 'مراكش', 'MA', 'Africa/Casablanca', 31.6295, -7.9811],
    ['nouakchott', 'Nouakchott', 'نواكشوط', 'MR', 'Africa/Nouakchott', 18.0735, -15.9582],
    ['mogadishu', 'Mogadishu', 'مقديشو', 'SO', 'Africa/Mogadishu', 2.0469, 45.3182],
    ['djibouti', 'Djibouti', 'جيبوتي', 'DJ', 'Africa/Djibouti', 11.5721, 43.1456],
    ['istanbul', 'Istanbul', 'إسطنبول', 'TR', 'Europe/Istanbul', 41.0082, 28.9784],
    ['ankara', 'Ankara', 'أنقرة', 'TR', 'Europe/Istanbul', 39.9334, 32.8597],
    ['tehran', 'Tehran', 'طهران', 'IR', 'Asia/Tehran', 35.6892, 51.389],
    ['karachi', 'Karachi', 'كراتشي', 'PK', 'Asia/Karachi', 24.8607, 67.0011],
    ['kualalumpur', 'Kuala Lumpur', 'كوالالمبور', 'MY', 'Asia/Kuala_Lumpur', 3.139, 101.6869],
    ['singapore', 'Singapore', 'سنغافورة', 'SG', 'Asia/Singapore', 1.3521, 103.8198],
    ['jakarta', 'Jakarta', 'جاكرتا', 'ID', 'Asia/Jakarta', -6.2088, 106.8456],
    ['london', 'London', 'لندن', 'GB', 'Europe/London', 51.5074, -0.1278],
    ['manchester', 'Manchester', 'مانشستر', 'GB', 'Europe/London', 53.4808, -2.2426],
    ['paris', 'Paris', 'باريس', 'FR', 'Europe/Paris', 48.8566, 2.3522],
    ['berlin', 'Berlin', 'برلين', 'DE', 'Europe/Berlin', 52.52, 13.405],
    ['amsterdam', 'Amsterdam', 'أمستردام', 'NL', 'Europe/Amsterdam', 52.3676, 4.9041],
    ['brussels', 'Brussels', 'بروكسل', 'BE', 'Europe/Brussels', 50.8503, 4.3517],
    ['stockholm', 'Stockholm', 'ستوكهولم', 'SE', 'Europe/Stockholm', 59.3293, 18.0686],
    ['rome', 'Rome', 'روما', 'IT', 'Europe/Rome', 41.9028, 12.4964],
    ['madrid', 'Madrid', 'مدريد', 'ES', 'Europe/Madrid', 40.4168, -3.7038],
    ['newyork', 'New York', 'نيويورك', 'US', 'America/New_York', 40.7128, -74.006],
    ['dearborn', 'Dearborn', 'ديربورن', 'US', 'America/Detroit', 42.3223, -83.1763],
    ['chicago', 'Chicago', 'شيكاغو', 'US', 'America/Chicago', 41.8781, -87.6298],
    ['houston', 'Houston', 'هيوستن', 'US', 'America/Chicago', 29.7604, -95.3698],
    ['losangeles', 'Los Angeles', 'لوس أنجلوس', 'US', 'America/Los_Angeles', 34.0522, -118.2437],
    ['toronto', 'Toronto', 'تورنتو', 'CA', 'America/Toronto', 43.6532, -79.3832],
    ['montreal', 'Montreal', 'مونتريال', 'CA', 'America/Toronto', 45.5017, -73.5673],
    ['sydney', 'Sydney', 'سيدني', 'AU', 'Australia/Sydney', -33.8688, 151.2093],
  ].map(([id, en, ar, cc, tz, lat, lng]) => ({ id, en, ar, cc, tz, lat, lng }));
  const BY_ID = new Map(CITIES.map((c) => [c.id, c]));

  // Methods the host can choose; 'Morocco' is the Ministry's 19° / 17° (no preset in adhan).
  const METHODS = ['MuslimWorldLeague', 'Egyptian', 'UmmAlQura', 'Dubai', 'Kuwait', 'Qatar', 'Karachi', 'Turkey', 'Tehran', 'Singapore', 'NorthAmerica', 'MoonsightingCommittee', 'Morocco'];
  const BY_COUNTRY = {
    EG: 'Egyptian', SD: 'Egyptian', LY: 'Egyptian', SO: 'Egyptian', DJ: 'Egyptian',
    SA: 'UmmAlQura', YE: 'UmmAlQura', BH: 'UmmAlQura', OM: 'UmmAlQura',
    AE: 'Dubai', KW: 'Kuwait', QA: 'Qatar', TR: 'Turkey', IR: 'Tehran', PK: 'Karachi',
    MY: 'Singapore', SG: 'Singapore', ID: 'Singapore', US: 'NorthAmerica', CA: 'NorthAmerica',
    GB: 'MoonsightingCommittee', MA: 'Morocco',
  };

  /** Best guess at the person's city from the computer's time zone (first city in that zone: the capital). */
  function cityFromTz(tz) {
    return (CITIES.find((c) => c.tz === tz) || BY_ID.get('mecca')).id;
  }
  function methodFor(cc) { return BY_COUNTRY[cc] || 'MuslimWorldLeague'; }
  function city(id) { return BY_ID.get(id) || BY_ID.get('mecca'); }

  function params(method) {
    if (method === 'Morocco') { const p = adhan.CalculationMethod.Other(); p.fajrAngle = 19; p.ishaAngle = 17; return p; }
    return (adhan.CalculationMethod[METHODS.includes(method) ? method : 'MuslimWorldLeague'])();
  }

  /** The calendar day `when` falls on in the city's time zone. */
  function cityDay(tz, when) {
    const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(when).split('-').map(Number);
    return { y, m, d };
  }

  /** The five prayer times (Date) of the city's day that `when` falls on, shifted by `dayOffset` days. */
  function timesFor(cityId, when = new Date(), method, dayOffset = 0) {
    const c = city(cityId);
    const { y, m, d } = cityDay(c.tz, when);
    // adhan reads the date's local year/month/day: give it a local date with the city's numbers.
    const pt = new adhan.PrayerTimes(new adhan.Coordinates(c.lat, c.lng), new Date(y, m - 1, d + dayOffset), params(method || methodFor(c.cc)));
    const out = {};
    for (const n of NAMES) out[n] = pt[n];
    return out;
  }

  /** Yesterday, today and tomorrow in the city: covers a break right after midnight. */
  function around(cityId, when, method) {
    return [-1, 0, 1].map((o) => timesFor(cityId, when, method, o));
  }

  /** The heads-up or break due at `now` that has not fired yet (key in `fired`), or null. A due break wins. */
  function dueEvent(days, now, fired) {
    let soon = null;
    for (const times of days) {
      for (const name of NAMES) {
        const at = times[name].getTime();
        const day = new Date(at).toISOString().slice(0, 10);
        const bk = `${name}:break:${day}`;
        if (now >= at && now < at + LATE_MS && !fired.has(bk)) return { phase: 'break', name, at, key: bk };
        const sk = `${name}:soon:${day}`;
        if (!soon && now >= at - SOON_MS && now < at && !fired.has(sk)) soon = { phase: 'soon', name, at, key: sk };
      }
    }
    return soon;
  }

  function prayerName(name, lang) { return (LABELS[lang] || LABELS.en)[name] || LABELS.en[name] || name; }
  function cityName(id, lang) { const c = city(id); return lang === 'ar' ? c.ar : c.en; }

  return { NAMES, CITIES, METHODS, SOON_MS, LATE_MS, cityFromTz, methodFor, city, timesFor, around, dueEvent, prayerName, cityName };
});
