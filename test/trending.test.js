// renderer/ratings.js trending: TMDB trending/discover URLs, 24h cache,
// language toggle state, playlist matching, genre names.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../renderer/ratings.js');

/** Run fn with global.fetch / global.settings stubbed; restore after. */
async function withStubs({ fetchImpl, settingsObj }, fn) {
  const prevFetch = global.fetch;
  const prevSettings = global.settings;
  if (fetchImpl !== undefined) global.fetch = fetchImpl;
  if (settingsObj !== undefined) global.settings = settingsObj;
  try { return await fn(); } finally {
    if (fetchImpl !== undefined) global.fetch = prevFetch;
    if (settingsObj !== undefined) {
      if (prevSettings === undefined) delete global.settings;
      else global.settings = prevSettings;
    }
  }
}

/** settings double with working get/set. */
function settingsDouble(initial = {}) {
  const store = { lang: 'en', tmdbApiKey: '', ...initial };
  return { get: () => ({ ...store }), set: (patch) => Object.assign(store, patch), _store: store };
}

/** A fetch stub that never touches the network: unmatched URLs answer "not ok". */
const deadFetch = async () => ({ ok: false, json: async () => ({}) });

const tmdbPage = {
  results: [
    { id: 27205, title: 'Inception', original_title: 'Inception', release_date: '2010-07-16', overview: 'A thief who steals corporate secrets.', poster_path: '/p.jpg', backdrop_path: '/b.jpg', vote_average: 8.4, genre_ids: [28, 878] },
    { id: 1396, name: 'Breaking Bad', original_name: 'Breaking Bad', first_air_date: '2008-01-20', overview: 'A chemistry teacher turns to crime.', poster_path: '/bb.jpg', backdrop_path: null, vote_average: 9.5, genre_ids: [18] },
  ],
};

test('trendingUrl: English uses trending/day, Arabic uses discover with original-language filter', async () => {
  const s = settingsDouble({ tmdbApiKey: 'K1' });
  await withStubs({ settingsObj: s }, async () => {
    assert.equal(R.trendingUrl('movies', 'en'), 'https://api.themoviedb.org/3/trending/movie/day?api_key=K1&language=en-US');
    assert.equal(R.trendingUrl('series', 'en'), 'https://api.themoviedb.org/3/trending/tv/day?api_key=K1&language=en-US');
    assert.equal(R.trendingUrl('movies', 'ar'), 'https://api.themoviedb.org/3/discover/movie?api_key=K1&language=ar&sort_by=popularity.desc&with_original_language=ar');
    assert.equal(R.trendingUrl('series', 'ar'), 'https://api.themoviedb.org/3/discover/tv?api_key=K1&language=ar&sort_by=popularity.desc&with_original_language=ar');
  });
});

test('normalizeTrending maps TMDB fields to tile-ready items', () => {
  const m = R.normalizeTrending('movies', tmdbPage.results[0]);
  assert.deepEqual(m, {
    tmdbId: 27205, kind: 'movies',
    title: 'Inception', originalTitle: 'Inception', year: '2010',
    overview: 'A thief who steals corporate secrets.',
    poster: 'https://image.tmdb.org/t/p/w500/p.jpg',
    backdrop: 'https://image.tmdb.org/t/p/w500/b.jpg',
    tmdbRating: 8.4, voteCount: 0, genreIds: [28, 878], lang: null,
  });
  const s = R.normalizeTrending('series', tmdbPage.results[1]);
  assert.equal(s.title, 'Breaking Bad');
  assert.equal(s.year, '2008');
  assert.equal(s.backdrop, '');
  assert.equal(s.tmdbRating, 9.5);
  assert.equal(R.normalizeTrending('movies', { id: 9, title: '', original_title: '', vote_average: 0 }).tmdbRating, null);
});

test('fetchTrending returns null without a key and never fetches', async () => {
  let calls = 0;
  const s = settingsDouble({ tmdbApiKey: '' });
  await withStubs({ settingsObj: s, fetchImpl: async () => { calls++; return { ok: true, json: async () => tmdbPage }; } }, async () => {
    assert.equal(await R.fetchTrending('movies', 'en'), null);
    assert.equal(calls, 0);
  });
});

test('fetchTrending caches 24h: second call does not fetch', async () => {
  let calls = 0;
  const s = settingsDouble({ tmdbApiKey: 'K1' });
  const fetchImpl = async () => { calls++; return { ok: true, json: async () => tmdbPage }; };
  await withStubs({ settingsObj: s, fetchImpl }, async () => {
    const first = await R.fetchTrending('series', 'en');
    assert.equal(first.length, 2);
    assert.equal(first[0].title, 'Inception');
    const second = await R.fetchTrending('series', 'en');
    assert.deepEqual(second, first);
    assert.equal(calls, 1);
  });
});

test('fetchTrending refetches after 24h and returns null on failure', async () => {
  const s = settingsDouble({ tmdbApiKey: 'K1' });
  // Stale entry (25h old) must be ignored and refetched.
  R.trendCacheSet('series', 'ar', [{ tmdbId: 1, kind: 'series', title: 'Stale' }], Date.now() - 25 * 3600 * 1000);
  let calls = 0;
  await withStubs({ settingsObj: s, fetchImpl: async () => { calls++; return { ok: true, json: async () => tmdbPage }; } }, async () => {
    const items = await R.fetchTrending('series', 'ar');
    assert.equal(items[0].title, 'Inception');
    assert.equal(calls, 1);
  });
  // A failed fetch returns null (fresh cache entry was just written, so clear it first via a stale write).
  R.trendCacheSet('movies', 'ar', [{ tmdbId: 1, kind: 'movies', title: 'Stale' }], Date.now() - 25 * 3600 * 1000);
  await withStubs({ settingsObj: s, fetchImpl: deadFetch }, async () => {
    assert.equal(await R.fetchTrending('movies', 'ar'), null);
  });
  assert.equal(R.TREND_TTL_MS, 24 * 3600 * 1000);
});

test('trendingLang defaults to the app language; stored choice wins; set normalizes', async () => {
  await withStubs({ settingsObj: settingsDouble({ lang: 'ar' }) }, async () => {
    assert.equal(R.trendingLang(), 'ar');
  });
  await withStubs({ settingsObj: settingsDouble({ lang: 'en' }) }, async () => {
    assert.equal(R.trendingLang(), 'en');
  });
  await withStubs({ settingsObj: settingsDouble({ lang: 'ar', trendingLang: 'en' }) }, async () => {
    assert.equal(R.trendingLang(), 'en');
  });
  const s = settingsDouble({ lang: 'en' });
  await withStubs({ settingsObj: s }, async () => {
    assert.equal(R.setTrendingLang('ar'), 'ar');
    assert.equal(s._store.trendingLang, 'ar');
    assert.equal(R.trendingLang(), 'ar');
    assert.equal(R.setTrendingLang('xx'), 'en');
    assert.equal(s._store.trendingLang, 'en');
  });
  await withStubs({ settingsObj: undefined }, async () => {
    // No settings global at all: plain 'en'.
    delete global.settings;
    assert.equal(R.trendingLang(), 'en');
  });
});

test('matchPlaylistItem matches exact titles and cross-language originals, rejects year mismatches', () => {
  const playlist = [
    { name: 'The Dark Knight (2008) 1080p BluRay', id: '1' },
    { name: 'The Dark Knight Rises (2012)', id: '2' },
    { name: 'The Blue Elephant (2014)', id: '3' },
  ];
  assert.equal(R.matchPlaylistItem({ title: 'The Dark Knight', originalTitle: 'The Dark Knight', year: '2008' }, playlist).id, '1');
  // Arabic TMDB title, English playlist name — matched via the original title.
  assert.equal(R.matchPlaylistItem({ title: 'الفيل الأزرق', originalTitle: 'The Blue Elephant', year: '2014' }, playlist).id, '3');
  // Arabic TMDB title, Arabic playlist name — matched via the title itself.
  assert.equal(R.matchPlaylistItem({ title: 'الفيل الأزرق', originalTitle: 'The Blue Elephant', year: '2014' }, [{ name: 'الفيل الأزرق', id: '9' }]).id, '9');
  // Same title, wrong year: Dune 2021 must NOT match Dune (1984).
  assert.equal(R.matchPlaylistItem({ title: 'Dune', originalTitle: 'Dune', year: '2021' }, [{ name: 'Dune (1984)', id: '4' }]), null);
  // Nothing close: no match, never a guess.
  assert.equal(R.matchPlaylistItem({ title: 'Some Unknown Film', originalTitle: 'Some Unknown Film', year: '2020' }, playlist), null);
  assert.equal(R.matchPlaylistItem({ title: 'Inception', year: '2010' }, []), null);
  assert.equal(R.matchPlaylistItem(null, playlist), null);
});

test('genreNames maps known TMDB ids, drops unknown ones, caps at 3', () => {
  assert.deepEqual(R.genreNames('movies', [28, 878, 999, 35, 18]), ['Action', 'Science Fiction', 'Comedy']);
  assert.deepEqual(R.genreNames('series', [10759, 18]), ['Action & Adventure', 'Drama']);
  assert.deepEqual(R.genreNames('movies', []), []);
  assert.deepEqual(R.genreNames('movies', [999]), []);
});

test('matchPlaylistItem: series ignore a newer season year, films allow one year off, other-language names match', () => {
  assert.equal(R.matchPlaylistItem({ kind: 'series', title: 'Squid Game', year: '2021' }, [{ name: 'Squid Game (2025)', id: 's' }]).id, 's');
  assert.equal(R.matchPlaylistItem({ kind: 'movies', title: 'Anora', year: '2024' }, [{ name: 'Anora (2025)', id: 'a' }]).id, 'a');
  assert.equal(R.matchPlaylistItem({ kind: 'movies', title: 'Dune', year: '2021' }, [{ name: 'Dune (1984)', id: '4' }]), null);
  assert.equal(R.matchPlaylistItem({ kind: 'series', title: 'لعبة نيوتن', originalTitle: 'لعبة نيوتن', year: '2021', altTitles: ['Newton\'s Cradle'] }, [{ name: "AR - Newton's Cradle", id: 'n' }]).id, 'n');
});
