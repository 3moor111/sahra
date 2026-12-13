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

  // Egypt first: every governorate's capital and the main cities, in the order people look for them.
  // [id, English, Arabic, latitude, longitude, governorate (English), governorate (Arabic), other spellings]
  const EGYPT = [
    ['cairo', 'Cairo', 'القاهرة', 30.0444, 31.2357, 'Cairo', 'القاهرة', 'masr misr مصر'],
    ['giza', 'Giza', 'الجيزة', 30.0131, 31.2089, 'Giza', 'الجيزة', 'gizeh'],
    ['alexandria', 'Alexandria', 'الإسكندرية', 31.2001, 29.9187, 'Alexandria', 'الإسكندرية', 'alex اسكندريه'],
    ['newcairo', 'New Cairo', 'القاهرة الجديدة', 30.0074, 31.4913, 'Cairo', 'القاهرة', 'tagamoa التجمع'],
    ['helwan', 'Helwan', 'حلوان', 29.8414, 31.3008, 'Cairo', 'القاهرة', ''],
    ['october', '6th of October', 'السادس من أكتوبر', 29.9285, 30.9188, 'Giza', 'الجيزة', 'october 6 6 اكتوبر'],
    ['sheikhzayed', 'Sheikh Zayed', 'الشيخ زايد', 30.0444, 30.9760, 'Giza', 'الجيزة', 'zayed'],
    ['newcapital', 'New Administrative Capital', 'العاصمة الإدارية الجديدة', 30.0200, 31.7600, 'Cairo', 'القاهرة', 'capital العاصمه'],
    ['shubra', 'Shubra El Kheima', 'شبرا الخيمة', 30.1286, 31.2422, 'Qalyubia', 'القليوبية', 'shobra'],
    ['banha', 'Banha', 'بنها', 30.4660, 31.1858, 'Qalyubia', 'القليوبية', 'benha'],
    ['obour', 'El Obour', 'العبور', 30.2283, 31.4761, 'Qalyubia', 'القليوبية', 'obour'],
    ['portsaid', 'Port Said', 'بورسعيد', 31.2653, 32.3019, 'Port Said', 'بورسعيد', 'bur said'],
    ['suez', 'Suez', 'السويس', 29.9668, 32.5498, 'Suez', 'السويس', ''],
    ['ismailia', 'Ismailia', 'الإسماعيلية', 30.5965, 32.2715, 'Ismailia', 'الإسماعيلية', ''],
    ['damietta', 'Damietta', 'دمياط', 31.4165, 31.8133, 'Damietta', 'دمياط', 'dumyat'],
    ['mansoura', 'Mansoura', 'المنصورة', 31.0409, 31.3785, 'Dakahlia', 'الدقهلية', ''],
    ['mitghamr', 'Mit Ghamr', 'ميت غمر', 30.7167, 31.2588, 'Dakahlia', 'الدقهلية', ''],
    ['zagazig', 'Zagazig', 'الزقازيق', 30.5877, 31.5020, 'Sharqia', 'الشرقية', 'sharkia'],
    ['tenthramadan', '10th of Ramadan', 'العاشر من رمضان', 30.2961, 31.7432, 'Sharqia', 'الشرقية', '10 رمضان'],
    ['bilbeis', 'Bilbeis', 'بلبيس', 30.4196, 31.5629, 'Sharqia', 'الشرقية', 'belbeis'],
    ['tanta', 'Tanta', 'طنطا', 30.7865, 31.0004, 'Gharbia', 'الغربية', ''],
    ['mahalla', 'El Mahalla El Kubra', 'المحلة الكبرى', 30.9697, 31.1669, 'Gharbia', 'الغربية', 'mahalla المحله'],
    ['shibinelkom', 'Shibin El Kom', 'شبين الكوم', 30.5594, 31.0124, 'Monufia', 'المنوفية', 'shebin menoufia'],
    ['kafrelsheikh', 'Kafr El Sheikh', 'كفر الشيخ', 31.1107, 30.9388, 'Kafr El Sheikh', 'كفر الشيخ', ''],
    ['desouk', 'Desouk', 'دسوق', 31.1325, 30.6447, 'Kafr El Sheikh', 'كفر الشيخ', 'disuq'],
    ['damanhur', 'Damanhur', 'دمنهور', 31.0341, 30.4682, 'Beheira', 'البحيرة', 'damanhour'],
    ['kafreldawwar', 'Kafr El Dawwar', 'كفر الدوار', 31.1339, 30.1297, 'Beheira', 'البحيرة', ''],
    ['faiyum', 'Faiyum', 'الفيوم', 29.3084, 30.8428, 'Faiyum', 'الفيوم', 'fayoum fayum'],
    ['benisuef', 'Beni Suef', 'بني سويف', 29.0661, 31.0994, 'Beni Suef', 'بني سويف', 'bani sweif'],
    ['minya', 'Minya', 'المنيا', 28.1099, 30.7503, 'Minya', 'المنيا', 'menia'],
    ['mallawi', 'Mallawi', 'ملوي', 27.7314, 30.8417, 'Minya', 'المنيا', ''],
    ['asyut', 'Asyut', 'أسيوط', 27.1783, 31.1859, 'Asyut', 'أسيوط', 'assiut'],
    ['sohag', 'Sohag', 'سوهاج', 26.5591, 31.6957, 'Sohag', 'سوهاج', ''],
    ['qena', 'Qena', 'قنا', 26.1551, 32.7160, 'Qena', 'قنا', 'kena'],
    ['luxor', 'Luxor', 'الأقصر', 25.6872, 32.6396, 'Luxor', 'الأقصر', 'louxor'],
    ['esna', 'Esna', 'إسنا', 25.2934, 32.5540, 'Luxor', 'الأقصر', ''],
    ['aswan', 'Aswan', 'أسوان', 24.0889, 32.8998, 'Aswan', 'أسوان', ''],
    ['komombo', 'Kom Ombo', 'كوم أمبو', 24.4527, 32.9286, 'Aswan', 'أسوان', ''],
    ['edfu', 'Edfu', 'إدفو', 24.9781, 32.8732, 'Aswan', 'أسوان', 'idfu'],
    ['hurghada', 'Hurghada', 'الغردقة', 27.2579, 33.8116, 'Red Sea', 'البحر الأحمر', 'ghardaqa'],
    ['safaga', 'Safaga', 'سفاجا', 26.7292, 33.9365, 'Red Sea', 'البحر الأحمر', ''],
    ['marsaalam', 'Marsa Alam', 'مرسى علم', 25.0676, 34.8790, 'Red Sea', 'البحر الأحمر', ''],
    ['kharga', 'Kharga', 'الخارجة', 25.4390, 30.5586, 'New Valley', 'الوادي الجديد', 'wadi gedid'],
    ['matrouh', 'Marsa Matrouh', 'مرسى مطروح', 31.3543, 27.2373, 'Matrouh', 'مطروح', 'matruh'],
    ['alamein', 'El Alamein', 'العلمين', 30.8306, 28.9550, 'Matrouh', 'مطروح', 'new alamein'],
    ['siwa', 'Siwa', 'سيوة', 29.2032, 25.5195, 'Matrouh', 'مطروح', ''],
    ['arish', 'Arish', 'العريش', 31.1316, 33.7984, 'North Sinai', 'شمال سيناء', 'el arish'],
    ['eltor', 'El Tor', 'الطور', 28.2366, 33.6224, 'South Sinai', 'جنوب سيناء', 'tur'],
    ['sharm', 'Sharm El Sheikh', 'شرم الشيخ', 27.9158, 34.3300, 'South Sinai', 'جنوب سيناء', 'sharm'],
    ['dahab', 'Dahab', 'دهب', 28.5000, 34.5130, 'South Sinai', 'جنوب سيناء', ''],
  ].map(([id, en, ar, lat, lng, govEn, govAr, alt]) => ({ id, en, ar, cc: 'EG', tz: 'Africa/Cairo', lat, lng, govEn, govAr, alt }));

  // Then the rest of the world, a country at a time. [id, English, Arabic, country, time zone, latitude, longitude]
  const WORLD = [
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
  ].map(([id, en, ar, cc, tz, lat, lng]) => ({ id, en, ar, cc, tz, lat, lng, govEn: '', govAr: '', alt: '' }));
  const CITIES = EGYPT.concat(WORLD);
  const COUNTRIES = {
    EG: ['Egypt', 'مصر'], SA: ['Saudi Arabia', 'السعودية'], AE: ['United Arab Emirates', 'الإمارات'], KW: ['Kuwait', 'الكويت'], QA: ['Qatar', 'قطر'],
    BH: ['Bahrain', 'البحرين'], OM: ['Oman', 'عُمان'], YE: ['Yemen', 'اليمن'], JO: ['Jordan', 'الأردن'], PS: ['Palestine', 'فلسطين'], LB: ['Lebanon', 'لبنان'],
    SY: ['Syria', 'سوريا'], IQ: ['Iraq', 'العراق'], SD: ['Sudan', 'السودان'], LY: ['Libya', 'ليبيا'], TN: ['Tunisia', 'تونس'], DZ: ['Algeria', 'الجزائر'],
    MA: ['Morocco', 'المغرب'], MR: ['Mauritania', 'موريتانيا'], SO: ['Somalia', 'الصومال'], DJ: ['Djibouti', 'جيبوتي'], TR: ['Turkey', 'تركيا'], IR: ['Iran', 'إيران'],
    PK: ['Pakistan', 'باكستان'], MY: ['Malaysia', 'ماليزيا'], SG: ['Singapore', 'سنغافورة'], ID: ['Indonesia', 'إندونيسيا'], GB: ['United Kingdom', 'بريطانيا'],
    FR: ['France', 'فرنسا'], DE: ['Germany', 'ألمانيا'], NL: ['Netherlands', 'هولندا'], BE: ['Belgium', 'بلجيكا'], SE: ['Sweden', 'السويد'], IT: ['Italy', 'إيطاليا'],
    ES: ['Spain', 'إسبانيا'], US: ['United States', 'أمريكا'], CA: ['Canada', 'كندا'], AU: ['Australia', 'أستراليا'],
  };
  function countryName(cc, lang) { const n = COUNTRIES[cc]; return n ? (lang === 'ar' ? n[1] : n[0]) : cc; }

  /** For matching what someone types: Arabic hamza forms, taa marbuta, alef maqsura and diacritics folded;
   *  Latin accents and case dropped; punctuation becomes a space so words don't run together. */
  function norm(text) {
    return String(text || '').toLowerCase().normalize('NFKD')
      .replace(/[\u064B-\u065F\u0670\u0640\u0300-\u036f]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }
  const HAY = new Map(CITIES.map((c) => [c.id, [c.en, c.ar, c.govEn, c.govAr, c.alt, ...(COUNTRIES[c.cc] || [])].map(norm).join('|')]));
  /** The cities that match what was typed (city, governorate, country or another spelling), Egypt first.
   *  An empty search gives every city. Arabic "القاهره" and "قاهرة" both find Cairo. */
  function searchCities(query) {
    const words = String(query || '').split(/\s+/).map((w) => norm(w.replace(/^(ال|el-?|al-?)/i, ''))).filter(Boolean);
    if (!words.length) return CITIES.slice();
    const hits = CITIES.filter((c) => words.every((w) => HAY.get(c.id).includes(w)));
    // Names that start with what was typed come first, keeping Egypt-first order otherwise.
    const starts = (c) => [c.en, c.ar].some((n) => norm(n).startsWith(words[0]) || norm(n.replace(/^(ال|el |al )/i, '')).startsWith(words[0]));
    return hits.filter(starts).concat(hits.filter((c) => !starts(c)));
  }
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

  return { NAMES, CITIES, COUNTRIES, METHODS, SOON_MS, LATE_MS, cityFromTz, methodFor, city, timesFor, around, dueEvent, prayerName, cityName, countryName, norm, searchCities };
});
