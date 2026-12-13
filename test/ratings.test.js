// renderer/ratings.js: title cleaning, Cinemeta/TMDB matching, cache TTLs,
// Letterboxd slug verification, OMDb votes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../renderer/ratings.js');

/** Run fn with global.fetch / global.settings / window.sahra.fetchText stubbed; restore after. */
async function withStubs({ fetchImpl, settingsObj, fetchTextImpl }, fn) {
  const prevFetch = global.fetch;
  const prevSettings = global.settings;
  const prevWindow = global.window;
  if (fetchImpl !== undefined) global.fetch = fetchImpl;
  if (settingsObj !== undefined) global.settings = { get: () => settingsObj };
  if (fetchTextImpl !== undefined) global.window = { sahra: { fetchText: fetchTextImpl } };
  try { return await fn(); } finally {
    if (fetchImpl !== undefined) global.fetch = prevFetch;
    if (settingsObj !== undefined) {
      if (prevSettings === undefined) delete global.settings;
      else global.settings = prevSettings;
    }
    if (fetchTextImpl !== undefined) {
      if (prevWindow === undefined) delete global.window;
      else global.window = prevWindow;
    }
  }
}

/** A fetch stub that never touches the network: unmatched URLs answer "not ok". */
const deadFetch = async () => ({ ok: false, json: async () => ({}) });

test('cleanTitle strips year, quality tags and season markers', () => {
  assert.deepEqual(R.cleanTitle('The Dark Knight (2008) 1080p BluRay x264'), { title: 'The Dark Knight', year: '2008' });
  assert.deepEqual(R.cleanTitle('Inception 2010 WEB-DL'), { title: 'Inception', year: '2010' });
  assert.deepEqual(R.cleanTitle('Breaking Bad S01 COMPLETE'), { title: 'Breaking Bad', year: null });
  assert.deepEqual(R.cleanTitle('Dune: Part Two (2024) [2160p]'), { title: 'Dune: Part Two', year: '2024' });
  assert.deepEqual(R.cleanTitle('The Matrix Reloaded (2003) 720p HDTV'), { title: 'The Matrix Reloaded', year: '2003' });
  assert.deepEqual(R.cleanTitle('AR - Titanic 1997 BluRay'), { title: 'Titanic', year: '1997' });
  assert.deepEqual(R.cleanTitle('Game of Thrones S03E04 1080p'), { title: 'Game of Thrones', year: null });
  assert.deepEqual(R.cleanTitle('الحب (2019)'), { title: 'الحب', year: '2019' });
});

test('pickBest prefers exact title + matching year over sequels', () => {
  const metas = [
    { id: 'tt1345836', name: 'The Dark Knight Rises', releaseInfo: '2012' },
    { id: 'tt0468569', name: 'The Dark Knight', releaseInfo: '2008' },
  ];
  assert.equal(R.pickBest('The Dark Knight', '2008', metas).id, 'tt0468569');
  assert.equal(R.pickBest('The Dark Knight', '2012', metas).id, 'tt1345836');
  assert.equal(R.pickBest('The Dark Knight', null, metas).id, 'tt0468569');
  assert.equal(R.pickBest('Some Unknown Film', '2020', metas), null);
  assert.equal(R.pickBest('The Dark Knight', '2008', []), null);
});

test('cache honours 30-day TTL for hits and 7-day TTL for misses', () => {
  const k = R.cacheKey('movies', 'Inception', '2010');
  R.cacheSet(k, { imdb: 8.8, imdbId: 'tt1375666' });
  assert.equal(R.cacheGet(k).imdb, 8.8);
  // A 31-day-old hit is a miss.
  R.cacheSet(k, { imdb: 8.8, imdbId: 'tt1375666' }, Date.now() - 31 * 24 * 3600 * 1000);
  assert.equal(R.cacheGet(k), undefined);
  // A 29-day-old hit is still fresh.
  R.cacheSet(k, { imdb: 8.8, imdbId: 'tt1375666' }, Date.now() - 29 * 24 * 3600 * 1000);
  assert.equal(R.cacheGet(k).imdb, 8.8);
  // A cached "no match" is a hit for 7 days, then expires.
  R.cacheSet(k, null);
  assert.ok(R.cacheGet(k) && R.cacheGet(k).imdb === null);
  R.cacheSet(k, null, Date.now() - 6 * 24 * 3600 * 1000);
  assert.ok(R.cacheGet(k) && R.cacheGet(k).imdb === null);
  R.cacheSet(k, null, Date.now() - 8 * 24 * 3600 * 1000);
  assert.equal(R.cacheGet(k), undefined);
  // Same title, different year, is a different entry.
  assert.notEqual(R.cacheKey('movies', 'Inception', '2010'), R.cacheKey('movies', 'Inception', '2000'));
});

test('letterboxdUrl uses film search, never a guessed slug', () => {
  assert.equal(R.letterboxdUrl('Inception', '2010'), 'https://letterboxd.com/search/films/Inception%202010/');
  assert.equal(R.letterboxdUrl('The Dark Knight (2008) 1080p BluRay', null), 'https://letterboxd.com/search/films/The%20Dark%20Knight%202008/');
  assert.equal(R.letterboxdUrl('Dune: Part Two', '2024'), 'https://letterboxd.com/search/films/Dune%3A%20Part%20Two%202024/');
});

test('letterboxdSlug slugifies English and transliterates Arabic', () => {
  assert.equal(R.letterboxdSlug('The Dark Knight'), 'the-dark-knight');
  assert.equal(R.letterboxdSlug('Dune: Part Two (2024)'), 'dune-part-two');
  assert.equal(R.letterboxdSlug('Léon: The Professional (1994)'), 'leon-the-professional');
  assert.equal(R.letterboxdSlug('The Dark Knight (2008) 1080p BluRay'), 'the-dark-knight');
  assert.equal(R.letterboxdSlug('الفيل الأزرق'), 'alfyl-alazrq');
  assert.equal(R.letterboxdSlug(''), '');
});

test('letterboxdCandidates tries the plain slug, then the year-suffixed one', () => {
  assert.deepEqual(R.letterboxdCandidates('Dune', '2021'), [
    'https://letterboxd.com/film/dune/',
    'https://letterboxd.com/film/dune-2021/',
  ]);
  assert.deepEqual(R.letterboxdCandidates('Inception', null), ['https://letterboxd.com/film/inception/']);
  assert.deepEqual(R.letterboxdCandidates('', null), []);
});

test('verifyLetterboxd checks og:title year, not just existence', async () => {
  const pages = {
    'https://letterboxd.com/film/dune/': '<html><head><meta property="og:title" content="Dune (1984)"></head></html>',
    'https://letterboxd.com/film/dune-2021/': '<html><head><meta property="og:title" content="Dune (2021)"></head></html>',
    'https://letterboxd.com/film/no-title/': '<html><head><title>Something</title></head></html>',
  };
  const fetchText = async (url) => {
    if (pages[url]) return pages[url];
    throw new Error('HTTP 404');
  };
  await withStubs({ fetchImpl: deadFetch, fetchTextImpl: fetchText }, async () => {
    assert.equal(await R.verifyLetterboxd('https://letterboxd.com/film/dune-2021/', '2021'), true);
    // Same slug exists but is the wrong film (1984, not 2021) — must reject.
    assert.equal(await R.verifyLetterboxd('https://letterboxd.com/film/dune/', '2021'), false);
    // No year given: existence + og:title is enough.
    assert.equal(await R.verifyLetterboxd('https://letterboxd.com/film/dune/', null), true);
    // No og:title at all: not a film page.
    assert.equal(await R.verifyLetterboxd('https://letterboxd.com/film/no-title/', null), false);
    // 404 (fetchText throws): not a film page.
    assert.equal(await R.verifyLetterboxd('https://letterboxd.com/film/does-not-exist/', null), false);
  });
});

test('resolveLetterboxd returns the verified direct page and caches it', async () => {
  const pages = {
    'https://letterboxd.com/film/the-dark-knight/': '<html><head><meta property="og:title" content="The Dark Knight (2008)"></head></html>',
    'https://letterboxd.com/film/dune/': '<html><head><meta property="og:title" content="Dune (1984)"></head></html>',
    'https://letterboxd.com/film/dune-2021/': '<html><head><meta property="og:title" content="Dune (2021)"></head></html>',
  };
  let calls = 0;
  const fetchText = async (url) => {
    calls++;
    if (pages[url]) return pages[url];
    throw new Error('HTTP 404');
  };
  await withStubs({ fetchImpl: deadFetch, fetchTextImpl: fetchText }, async () => {
    assert.equal(await R.resolveLetterboxd('The Dark Knight', '2008'), 'https://letterboxd.com/film/the-dark-knight/');
    // Dune 2021 must skip the 1984 page and land on the year-suffixed one.
    assert.equal(await R.resolveLetterboxd('Dune', '2021'), 'https://letterboxd.com/film/dune-2021/');
    const afterFirst = calls;
    // Second call is served from cache — no more verification fetches.
    assert.equal(await R.resolveLetterboxd('The Dark Knight', '2008'), 'https://letterboxd.com/film/the-dark-knight/');
    assert.equal(calls, afterFirst);
  });
});

test('resolveLetterboxd returns null (search fallback) when nothing verifies', async () => {
  let calls = 0;
  const fetchText = async () => { calls++; throw new Error('HTTP 404'); };
  await withStubs({ fetchImpl: deadFetch, fetchTextImpl: fetchText }, async () => {
    assert.equal(await R.resolveLetterboxd('Some Film That Does Not Exist Xyz', '2030'), null);
    const afterFirst = calls;
    // Negative result is cached: no re-verification on the next tap.
    assert.equal(await R.resolveLetterboxd('Some Film That Does Not Exist Xyz', '2030'), null);
    assert.equal(calls, afterFirst);
  });
});

test('TMDB path matches an Arabic title and returns the English name (mocked)', async () => {
  const fetchImpl = async (url) => {
    const u = new URL(url);
    const ok = (obj) => ({ ok: true, json: async () => obj });
    if (u.hostname === 'api.themoviedb.org' && u.pathname === '/3/search/movie') {
      return ok({ results: [{ id: 123, title: 'الفيل الأزرق', original_title: 'The Blue Elephant', release_date: '2014-07-30' }] });
    }
    if (u.hostname === 'api.themoviedb.org' && u.pathname === '/3/movie/123/external_ids') {
      return ok({ id: 123, imdb_id: 'tt1234567' });
    }
    if (u.hostname === 'v3-cinemeta.strem.io' && u.pathname === '/meta/movie/tt1234567.json') {
      return ok({ meta: { imdbRating: '7.5' } });
    }
    return { ok: false, json: async () => ({}) };
  };
  await withStubs({ fetchImpl, settingsObj: { tmdbApiKey: 'TESTKEY' } }, async () => {
    const res = await R.lookup('movies', 'الفيل الأزرق', '2014');
    assert.equal(res.imdb, 7.5);
    assert.equal(res.imdbId, 'tt1234567');
    assert.equal(res.source, 'tmdb');
    assert.equal(res.name, 'The Blue Elephant');
  });
});

test('TMDB search with no results falls back to Cinemeta (mocked)', async () => {
  const fetchImpl = async (url) => {
    const u = new URL(url);
    const ok = (obj) => ({ ok: true, json: async () => obj });
    if (u.hostname === 'api.themoviedb.org') return ok({ results: [] });
    if (u.hostname === 'v3-cinemeta.strem.io' && u.pathname.startsWith('/catalog/movie/top/search=')) {
      return ok({ metas: [{ id: 'tt0816692', name: 'Interstellar', releaseInfo: '2014' }] });
    }
    if (u.hostname === 'v3-cinemeta.strem.io' && u.pathname === '/meta/movie/tt0816692.json') {
      return ok({ meta: { imdbRating: '8.7' } });
    }
    return { ok: false, json: async () => ({}) };
  };
  await withStubs({ fetchImpl, settingsObj: { tmdbApiKey: 'TESTKEY' } }, async () => {
    const res = await R.lookup('movies', 'Interstellar', '2014');
    assert.equal(res.imdb, 8.7);
    assert.equal(res.source, 'cinemeta');
  });
});

test('OMDb key adds vote counts; formatVotes shortens them', async () => {
  const fetchImpl = async (url) => {
    const u = new URL(url);
    const ok = (obj) => ({ ok: true, json: async () => obj });
    if (u.hostname === 'v3-cinemeta.strem.io' && u.pathname.startsWith('/catalog/movie/top/search=')) {
      return ok({ metas: [{ id: 'tt0468569', name: 'The Dark Knight', releaseInfo: '2008' }] });
    }
    if (u.hostname === 'v3-cinemeta.strem.io' && u.pathname === '/meta/movie/tt0468569.json') {
      return ok({ meta: { imdbRating: '9.1' } });
    }
    if (u.hostname === 'www.omdbapi.com') {
      return ok({ Response: 'True', imdbRating: '9.1', imdbVotes: '3,012,456' });
    }
    return { ok: false, json: async () => ({}) };
  };
  await withStubs({ fetchImpl, settingsObj: { omdbApiKey: 'OMDBTEST' } }, async () => {
    // A fresh title (not the one used in the slug tests) so the cache is cold.
    const res = await R.lookup('movies', 'The Dark Knight', '2008');
    assert.equal(res.imdb, 9.1);
    assert.equal(res.votes, 3012456);
  });
  assert.equal(R.formatVotes(3012456), '3M');
  assert.equal(R.formatVotes(1000000), '1M');
  assert.equal(R.formatVotes(812000), '812K');
  assert.equal(R.formatVotes(42), '42');
  assert.equal(R.formatVotes(null), '');
});

test('Arabic title resolves to the direct Letterboxd page via its English title (mocked)', async () => {
  const pages = {
    'https://letterboxd.com/film/the-blue-elephant/': '<html><head><meta property="og:title" content="The Blue Elephant (2006)"></head></html>',
    'https://letterboxd.com/film/the-blue-elephant-2014/': '<html><head><meta property="og:title" content="The Blue Elephant (2014)"></head></html>',
  };
  const fetchText = async (url) => {
    if (pages[url]) return pages[url];
    throw new Error('HTTP 404');
  };
  const fetchImpl = async (url) => {
    const u = new URL(url);
    const ok = (obj) => ({ ok: true, json: async () => obj });
    if (u.hostname === 'api.themoviedb.org' && u.pathname === '/3/search/movie') {
      return ok({ results: [{ id: 123, title: 'الفيل الأزرق', original_title: 'The Blue Elephant', release_date: '2014-07-30' }] });
    }
    if (u.hostname === 'api.themoviedb.org' && u.pathname === '/3/movie/123/external_ids') {
      return ok({ id: 123, imdb_id: 'tt1234567' });
    }
    if (u.hostname === 'v3-cinemeta.strem.io' && u.pathname === '/meta/movie/tt1234567.json') {
      return ok({ meta: { imdbRating: '7.5' } });
    }
    return { ok: false, json: async () => ({}) };
  };
  await withStubs({ fetchImpl, settingsObj: { tmdbApiKey: 'TESTKEY' }, fetchTextImpl: fetchText }, async () => {
    // Transliterated slug 404s; the TMDB-resolved English title slug verifies (2014, not 2006).
    assert.equal(await R.resolveLetterboxd('الفيل الأزرق', '2014'), 'https://letterboxd.com/film/the-blue-elephant-2014/');
  });
});

test('interleave takes from each list in turn, drops repeats and watched titles', () => {
  const a = [{ kind: 'series', tmdbId: 1, title: 'One' }, { kind: 'series', tmdbId: 2, title: 'Two' }];
  const b = [{ kind: 'series', tmdbId: 1, title: 'One' }, { kind: 'movies', tmdbId: 3, title: 'Three' }, { kind: 'movies', tmdbId: 4, title: 'Anbar El Mout' }];
  const out = R.interleave([a, b], ['anbar el mout'], 10);
  assert.deepEqual(out.map((x) => x.tmdbId), [1, 2, 3]);
  assert.equal(R.interleave([a, b], [], 2).length, 2);
  assert.deepEqual(R.interleave([], [], 5), []);
});

test('tmdbImage takes an optional size', () => {
  assert.equal(R.tmdbImage('/x.jpg'), 'https://image.tmdb.org/t/p/w500/x.jpg');
  assert.equal(R.tmdbImage('/x.jpg', 'w1280'), 'https://image.tmdb.org/t/p/w1280/x.jpg');
  assert.equal(R.tmdbImage(null, 'w1280'), '');
});

test('rankSuggestions: taste and rating decide the order, weak titles are left out', () => {
  const it = (tmdbId, title, extra = {}) => ({ tmdbId, kind: 'series', title, genreIds: [18], lang: 'ar', voteCount: 500, tmdbRating: 7, ...extra });
  const lists = [
    { weight: 1, seed: 'Anbar', items: [it(1, 'Weak One', { tmdbRating: 5.2 }), it(2, 'Great One', { tmdbRating: 8.4 }), it(3, 'Fine One')] },
    { weight: 0.4, seed: 'Other', items: [it(4, 'Comedy', { genreIds: [35], lang: 'en' })] },
  ];
  const taste = { genres: { 18: 1.4 }, langs: { ar: 1.4 } };
  const out = R.rankSuggestions(lists, { taste });
  assert.deepEqual(out.map((x) => x.title), ['Great One', 'Fine One', 'Comedy']);
  assert.equal(out[0].seed, 'Anbar');
  // The IMDb rating wins over TMDB's: rated 5.9 on IMDb, it goes.
  const imdb = new Map([['series:2', 5.9]]);
  assert.ok(!R.rankSuggestions(lists, { taste, imdb }).some((x) => x.title === 'Great One'));
  // No rating at all (too few TMDB votes, no IMDb): kept, but after the rated ones.
  const unrated = R.rankSuggestions([{ weight: 1, seed: 'A', items: [it(9, 'Unknown', { voteCount: 3, tmdbRating: 9 }), it(10, 'Rated', { tmdbRating: 8 })] }], { taste });
  assert.deepEqual(unrated.map((x) => x.title), ['Rated', 'Unknown']);
  assert.equal(unrated[1].rating, null);
});

test('rankSuggestions: skips watched titles and keeps one title from filling the row', () => {
  const mk = (seed, n) => Array.from({ length: n }, (_, i) => ({ tmdbId: `${seed}${i}`, kind: 'movies', title: `${seed} ${i}`, voteCount: 500, tmdbRating: 8 }));
  const lists = [{ weight: 1, seed: 'A', items: mk('A', 10) }, { weight: 0.3, seed: 'B', items: mk('B', 10) }];
  const out = R.rankSuggestions(lists, { max: 6, skip: ['A 0'] });
  assert.equal(out.length, 6);
  assert.ok(!out.some((x) => x.title === 'A 0'));
  assert.ok(out.filter((x) => x.seed === 'A').length <= 5);
  assert.ok(out.some((x) => x.seed === 'B'));
});
