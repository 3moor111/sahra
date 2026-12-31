/* Real IMDb ratings for IPTV movies + series (Phase 2).
 *
 * Sources (all lookups send title + year only — never IPTV credentials):
 *   Cinemeta (v3-cinemeta.strem.io) — free, no key. Default path:
 *     catalog search by cleaned title -> meta by tt… id -> imdbRating.
 *   TMDB (api.themoviedb.org/3) — optional, the user's own free key in
 *     Settings. When a key is set: search/movie|tv (language ar, then en)
 *     -> external_ids -> imdb_id -> Cinemeta meta for the rating. This is
 *     what makes Arabic titles match: TMDB knows the Arabic title AND the
 *     English original title. Without a key the Cinemeta-only path is used.
 *   OMDb (omdbapi.com) — optional, the user's own free key in Settings.
 *     When set, adds the IMDb vote count for the resolved title (detail
 *     page only). Without a key, votes are simply absent.
 *
 * Matching: IPTV names are messy ("The Dark Knight (2008) 1080p BluRay"),
 * so cleanTitle() strips years/tags/season markers, then pickBest() /
 * TMDB scoring rank candidates by normalized-title similarity + year.
 * A wrong rating is worse than none, so below-threshold matches return null.
 *
 * Cache: localStorage 'sahra.ratings.v1'. Positive results 30-day TTL;
 * failed/no-match results 7-day TTL (they may match later, e.g. after the
 * user adds a TMDB key). Network errors are never cached.
 * Lookups never block rendering: badges enrich lazily via
 * IntersectionObserver as tiles scroll into view.
 *
 * Letterboxd: no public API, so the "Rate on Letterboxd" button opens the
 * exact film page only when its slug can be VERIFIED (fetch the page through
 * the main-process fetcher and check og:title + year — this also defeats
 * slug collisions like Dune 1984 vs Dune 2021). Otherwise it falls back to
 * the Letterboxd film search. A slug is never opened unverified.
 */
const Ratings = (() => {
  const API = 'https://v3-cinemeta.strem.io';
  const TMDB = 'https://api.themoviedb.org/3';
  const OMDB = 'https://www.omdbapi.com';
  const CACHE_KEY = 'sahra.ratings.v1';
  const TTL_MS = 30 * 24 * 3600 * 1000; // 30 days — ratings move slowly
  const NEG_TTL_MS = 7 * 24 * 3600 * 1000; // failed lookups retry sooner
  const MAX_ENTRIES = 2000;
  const MAX_IN_FLIGHT = 4;

  /* ---------- title cleaning ---------- */

  const QUALITY_TAGS = /^(?:\d{3,4}p|4k|8k|uhd|hdr|dolby|bluray|blu-ray|brrip|web-dl|webdl|webrip|web|hdtv|hdrip|dvdrip|dvdscr|hdts|hdcam|cam|ts|proper|repack|extended|unrated|remastered|uncut|complete|multi|dual|audio|subbed|dubbed|x264|x265|h264|h265|hevc|xvid|avc|aac|ac3|dts|ddp|truehd|atmos|10bit|8bit|720|1080|2160)$/i;

  function normalizeTitle(s) {
    return (s || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // Latin diacritics
      .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/[\u064b-\u0672\u0670\u0640]/g, '') // Arabic diacritics + tatweel
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  /** 'The Dark Knight (2008) 1080p BluRay x264' -> { title: 'The Dark Knight', year: '2008' } */
  function cleanTitle(name) {
    let s = (name || '').trim();
    const yearMatch = s.match(/\b(19|20)\d{2}\b/);
    const year = yearMatch ? yearMatch[0] : null;
    s = s.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' '); // (…), […] groups
    s = s.replace(/\bS\d{1,2}(?:E\d{1,2})?\b/gi, ' ') // S01, S01E02
      .replace(/\bseason\s*\d+\b/gi, ' ')
      .replace(/\b\d{1,2}x\d{1,2}\b/gi, ' ') // 1x02
      .replace(/\bepisode\s*\d+\b/gi, ' ')
      .replace(/\bE\d{1,2}\b/gi, ' ');
    s = s.replace(/\b(19|20)\d{2}\b/g, ' '); // the year token itself
    s = s.split(/\s+/).filter((w) => w && !QUALITY_TAGS.test(w) && !/^\d\.\d$/.test(w)).join(' ');
    s = s.replace(/^(?:en|ar|fr|es|de|it|tr|hi|fa|ur|kur|eng|ara)\s*[-–:]\s*/i, ''); // 'AR - Title'
    s = s.replace(/^[-–—|:·.,\s]+|[-–—|:·.,\s]+$/g, '').replace(/\s+/g, ' ').trim();
    if (!s) return { title: (name || '').trim(), year };
    return { title: s, year };
  }

  /* ---------- matching ---------- */

  function scoreMatch(qNorm, cNorm, qYear, cYear) {
    if (!qNorm || !cNorm) return 0;
    let s;
    if (qNorm === cNorm) s = 100;
    else {
      const qw = qNorm.split(' ');
      const cw = new Set(cNorm.split(' '));
      const hit = qw.filter((w) => cw.has(w)).length;
      const containment = hit / qw.length;
      if (containment === 1) s = 90; // every query word inside a longer title
      else if (cNorm.startsWith(qNorm) || qNorm.startsWith(cNorm)) s = 85;
      else s = Math.round(containment * 70);
    }
    if (qYear && cYear) s += qYear === cYear ? 15 : -50;
    return Math.max(0, Math.min(100, s));
  }

  /** Best candidate from a Cinemeta catalog search, or null when unsure. */
  function pickBest(title, year, metas, threshold = 70) {
    const q = normalizeTitle(title);
    let best = null, bestScore = -1;
    for (const m of metas || []) {
      const cYear = (m.releaseInfo || '').toString().slice(0, 4) || null;
      const s = scoreMatch(q, normalizeTitle(m.name), year, cYear);
      if (s > bestScore) { bestScore = s; best = m; }
    }
    return bestScore >= threshold ? best : null;
  }

  /* ---------- persistent cache ---------- */

  let memCache = null; // fallback when localStorage is unavailable (tests, odd embeds)
  function ls() {
    try { if (typeof localStorage !== 'undefined') return localStorage; } catch { /* ignore */ }
    return null;
  }
  function loadCache() {
    const store = ls();
    if (store) { try { return JSON.parse(store.getItem(CACHE_KEY) || '{}'); } catch { return {}; } }
    return memCache || (memCache = {});
  }
  function saveCache(obj) {
    const store = ls();
    if (store) { try { store.setItem(CACHE_KEY, JSON.stringify(obj)); } catch { /* storage full/blocked: in-memory only */ } }
    else memCache = obj;
  }
  function cacheKey(kind, title, year) {
    return `${kind}|${normalizeTitle(title)}|${year || ''}`;
  }
  /**
   * Fresh entry object or undefined on miss/stale. Positive entries live
   * 30 days; negative entries (no imdb rating AND no Letterboxd URL) 7 days.
   */
  function cacheGet(key) {
    const e = loadCache()[key];
    if (!e || typeof e.at !== 'number') return undefined;
    const negative = e.imdb == null && e.url == null;
    const ttl = negative ? NEG_TTL_MS : TTL_MS;
    if (Date.now() - e.at > ttl) return undefined;
    return e;
  }
  function cacheSet(key, value, at = Date.now()) {
    const c = loadCache();
    c[key] = { ...(value || { imdb: null }), at };
    const keys = Object.keys(c);
    if (keys.length > MAX_ENTRIES) {
      keys.sort((a, b) => (c[a].at || 0) - (c[b].at || 0));
      for (const k of keys.slice(0, keys.length - MAX_ENTRIES)) delete c[k];
    }
    saveCache(c);
  }

  /* ---------- settings keys (optional, user-supplied, free) ---------- */

  function settingsVal(key) {
    try { if (typeof settings !== 'undefined' && settings.get) return (settings.get()[key] || '').trim(); } catch { /* ignore */ }
    return '';
  }
  function tmdbKey() { return settingsVal('tmdbApiKey'); }

  /* ---------- TMDB: the person's own key, or the room server's (server/tmdb-proxy.js) ---------- */

  let proxyOffUntil = 0; // the server has no TMDB key (503): don't ask again for a while
  const PROXY_OFF_MS = 10 * 60 * 1000;
  /** 'wss://sahra-rooms.onrender.com' -> 'https://sahra-rooms.onrender.com', or '' when unset. */
  function proxyBase() {
    const srv = settingsVal('server') || (typeof DEFAULT_SERVER !== 'undefined' ? DEFAULT_SERVER : '');
    const m = srv.match(/^(wss?|https?):\/\/([^/?#\s]+)/i);
    if (!m) return '';
    const secure = /^(wss|https)$/i.test(m[1]);
    return `${secure ? 'https' : 'http'}://${m[2]}`;
  }
  /** TMDB features can run: the person's own key, or the room server's while it hasn't said no. */
  function tmdbReady() { return !!tmdbKey() || (!!proxyBase() && Date.now() >= proxyOffUntil); }
  /** URL for a TMDB path + query string. With a personal key, TMDB directly; otherwise the room server. */
  function tmdbUrl(path, query = '') {
    const key = tmdbKey();
    if (key) return `${TMDB}/${path}?api_key=${encodeURIComponent(key)}${query ? `&${query}` : ''}`;
    const base = proxyBase();
    return base ? `${base}/tmdb/3/${path}${query ? `?${query}` : ''}` : '';
  }
  /** JSON from TMDB (either route). A 503 from the room server means it has no key: stop asking for a while. */
  async function tmdbJson(path, query) {
    const url = tmdbUrl(path, query);
    if (!url) return null;
    // The room server sleeps when no one uses it and takes up to a minute to wake: give it longer than TMDB.
    try { return await httpJson(url, tmdbKey() ? 12000 : 30000); } catch (e) {
      if (!tmdbKey() && /HTTP 503/.test(String(e && e.message))) proxyOffUntil = Date.now() + PROXY_OFF_MS;
      throw e;
    }
  }
  function omdbKey() { return settingsVal('omdbApiKey'); }

  /* ---------- HTTP helper ---------- */

  /** Parsed JSON, or null on non-2xx / bad JSON. Network errors throw. */
  /** JSON from url; null for "not found". Throws on a network error, a timeout or a busy server, so the
   *  caller does not cache those as "no rating". The time limit matters on weak Wi-Fi: a request that
   *  never answers would keep one of the MAX_IN_FLIGHT lookup slots forever, and with all of them stuck
   *  no other poster would get its rating. */
  async function httpJson(url, timeoutMs = 12000) {
    if (typeof fetch === 'undefined') return null;
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, ctl ? { signal: ctl.signal } : undefined);
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) return null;
      try { return await res.json(); } catch { return null; }
    } finally { if (timer) clearTimeout(timer); }
  }

  /* ---------- Cinemeta lookup (keyless default) ---------- */

  /** IMDb rating for an IMDb id, or null. */
  async function cinemetaRating(kind, imdbId) {
    const type = kind === 'series' ? 'series' : 'movie';
    const json = await httpJson(`${API}/meta/${type}/${encodeURIComponent(imdbId)}.json`);
    const rating = parseFloat(json && json.meta && json.meta.imdbRating);
    return Number.isFinite(rating) && rating > 0 ? rating : null;
  }

  /** { imdb, votes: null, source, imdbId, name } or null. */
  async function cinemetaLookup(kind, title, year) {
    const type = kind === 'series' ? 'series' : 'movie';
    const { title: clean, year: y } = cleanTitle(title);
    const qYear = year || y;
    if (!clean) return null;
    const json = await httpJson(`${API}/catalog/${type}/top/search=${encodeURIComponent(clean)}.json`);
    const best = pickBest(clean, qYear, json && json.metas);
    if (!best) return null;
    const rating = await ratingFor(kind, best.id);
    if (rating == null) return null;
    return { imdb: rating, votes: null, source: 'cinemeta', imdbId: best.id, name: best.name || null };
  }

  /** The wide scene of a title (Metahub's, no key), or ''. Cinemeta names titles in English, so the hit of an
   *  Arabic search can't be compared by name: it counts when the year agrees, or when it is the only one. */
  async function wideArt(kind, name, year) {
    const type = kind === 'series' ? 'series' : 'movie';
    const cleaned = cleanTitle(name);
    const qYear = year || cleaned.year;
    let title = cleaned.title;
    // A name written in both scripts ('7 Dogs - الكلاب السبعة مترجم'): the Latin one is the one to search.
    if (/[a-z]{2}/i.test(title)) title = title.replace(/[\u0600-\u06ff]+/g, ' ').replace(/^[\s\-–—|:·]+|[\s\-–—|:·]+$/g, '').replace(/\s+/g, ' ');
    if (!title) return '';
    const json = await httpJson(`${API}/catalog/${type}/top/search=${encodeURIComponent(title)}.json`);
    const metas = (json && json.metas) || [];
    let best = pickBest(title, qYear, metas);
    if (!best && /[\u0600-\u06ff]/.test(title)) {
      best = qYear ? metas.find((m) => String(m.releaseInfo || '').startsWith(qYear)) : metas.length === 1 ? metas[0] : null;
    }
    return best && /^tt\d+$/.test(best.id) ? `https://images.metahub.space/background/medium/${best.id}/img` : '';
  }

  /* ---------- TMDB lookup (optional key; what makes Arabic titles match) ---------- */

  /** { title, latin, year, tmdbId } — latin prefers the original title when it is Latin-script. */
  function tmdbTitleOf(r) {
    const t = (r.title || r.name || '').trim();
    const o = (r.original_title || r.original_name || '').trim();
    const latin = /[A-Za-zÀ-ɏ]/.test(o) ? o : t;
    return { title: t, latin, year: ((r.release_date || r.first_air_date || '').slice(0, 4)) || null };
  }

  /** Best TMDB search hit, or null. Tries language ar, then en-US when the first returns nothing. */
  async function tmdbSearch(kind, title, year) {
    if (!tmdbReady()) return null;
    const type = kind === 'series' ? 'tv' : 'movie';
    const yearParam = type === 'tv' ? 'first_air_date_year' : 'year';
    const q = encodeURIComponent(title);
    for (const lang of ['ar', 'en-US']) {
      const json = await tmdbJson(`search/${type}`, `query=${q}&language=${lang}${year ? `&${yearParam}=${year}` : ''}`);
      const results = (json && json.results) || [];
      if (!results.length) continue; // nothing at all in this language — try the next
      let best = null, bestScore = -1;
      for (const r of results) {
        const info = tmdbTitleOf(r);
        const s = Math.max(
          scoreMatch(normalizeTitle(title), normalizeTitle(info.title), year, info.year),
          scoreMatch(normalizeTitle(title), normalizeTitle(info.latin), year, info.year),
        );
        if (s > bestScore) { bestScore = s; best = { ...info, tmdbId: r.id, backdropPath: r.backdrop_path || null, posterPath: r.poster_path || null, genreIds: Array.isArray(r.genre_ids) ? r.genre_ids : [], lang: r.original_language || null }; }
      }
      // Results exist but none scored high enough: another language won't fix a bad title match.
      return bestScore >= 70 ? best : null;
    }
    return null;
  }

  async function tmdbImdbId(kind, tmdbId) {
    if (!tmdbReady() || !tmdbId) return null;
    const type = kind === 'series' ? 'tv' : 'movie';
    const json = await tmdbJson(`${type}/${tmdbId}/external_ids`);
    return (json && json.imdb_id) || null;
  }

  /** { imdb, votes: null, source, imdbId, name } or null. Name is the Latin-script title (for Letterboxd slugs). */
  async function tmdbLookup(kind, title, year) {
    const { title: clean, year: y } = cleanTitle(title);
    const qYear = year || y;
    if (!clean) return null;
    const hit = await tmdbSearch(kind, clean, qYear);
    if (!hit) return null;
    const imdbId = await tmdbImdbId(kind, hit.tmdbId);
    if (!imdbId) return null;
    const rating = await ratingFor(kind, imdbId);
    if (rating == null) return null;
    return { imdb: rating, votes: null, source: 'tmdb', imdbId, name: hit.latin || hit.title };
  }

  /** A playlist title's TMDB entry for the start screen: { tmdbId, title, year, backdrop, poster } or null.
   *  Asked once per title per session; only the cleaned title and year are sent. */
  const titleSeen = new Map();
  function findTitle(kind, name, year) {
    const key = `${kind}|${name}|${year || ''}`;
    if (!titleSeen.has(key)) {
      const p = (async () => {
        const { title: clean, year: y } = cleanTitle(name);
        if (!clean || !tmdbReady()) return null;
        const hit = await tmdbSearch(kind, clean, year || y);
        return hit ? { ...hit, kind, backdrop: tmdbImage(hit.backdropPath, 'w1280'), poster: tmdbImage(hit.posterPath) } : null;
      })();
      p.catch(() => titleSeen.delete(key)); // a network error may work next time
      titleSeen.set(key, p);
    }
    return titleSeen.get(key);
  }

  /** TMDB's "if you liked this" list for a title, as trending-style items. [] on any failure. */
  async function recommendations(kind, tmdbId, lang) {
    if (!tmdbId || !tmdbReady()) return [];
    const type = kind === 'series' ? 'tv' : 'movie';
    let json = null;
    try { json = await tmdbJson(`${type}/${tmdbId}/recommendations`, `language=${lang === 'ar' ? 'ar' : 'en-US'}`); } catch { json = null; }
    return ((json && json.results) || []).map((r) => normalizeTrending(kind, r)).filter((i) => i.title && i.poster);
  }

  /** Well-rated titles in the genres (and language) someone watches most: TMDB's discover list. [] on failure. */
  async function discover(kind, { genres = [], lang = null, uiLang = 'en' } = {}) {
    if (!tmdbReady() || (!genres.length && !lang)) return [];
    const type = kind === 'series' ? 'tv' : 'movie';
    const q = [`language=${uiLang === 'ar' ? 'ar' : 'en-US'}`, 'sort_by=popularity.desc', 'vote_average.gte=6.5', `vote_count.gte=${lang && lang !== 'en' ? 40 : 300}`];
    if (genres.length) q.push(`with_genres=${genres.slice(0, 3).join('|')}`);
    if (lang) q.push(`with_original_language=${encodeURIComponent(lang)}`);
    let json = null;
    try { json = await tmdbJson(`discover/${type}`, q.join('&')); } catch { json = null; }
    return ((json && json.results) || []).map((r) => normalizeTrending(kind, r)).filter((i) => i.title && i.poster);
  }

  /** The IMDb rating the app shows for a TMDB title (asked once per title per session), or null. */
  const imdbSeen = new Map();
  function imdbFor(kind, tmdbId) {
    const key = `${kind}|${tmdbId}`;
    if (!imdbSeen.has(key)) {
      const p = (async () => {
        const id = await tmdbImdbId(kind, tmdbId);
        return id ? ratingFor(kind, id) : null;
      })();
      p.catch(() => imdbSeen.delete(key));
      imdbSeen.set(key, p);
    }
    return imdbSeen.get(key);
  }

  /** Suggestions in order, best first. Pure: no network.
   *  lists: [{ weight, seed, items }]: what each watched title brought in (weight = how much it counts:
   *    recent and watched through count more), plus extra lists (genre picks, popular) with lower weights.
   *  taste: { genres: { id: weight }, langs: { code: weight } } from the watched titles.
   *  imdb: Map 'kind:tmdbId' → IMDb rating. A title rated under floor is left out; one with no rating at all
   *    stays in, ranked lower. TMDB's own score counts only when enough people voted.
   *  Score = how strongly the watched titles point to it + genre and language match + its rating.
   *  No one watched title fills the row: each brings in at most its share. → items with seed (why). */
  function rankSuggestions(lists, { taste = {}, imdb = new Map(), skip = [], floor = 6.5, max = 30 } = {}) {
    const names = new Set((skip || []).map((n) => normalizeTitle(n)).filter(Boolean));
    const genres = taste.genres || {}, langs = taste.langs || {};
    const gTop = Object.values(genres).sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0) || 1;
    const lTop = Math.max(0, ...Object.values(langs)) || 1;
    const cands = new Map();
    for (const l of lists || []) {
      const items = (l && Array.isArray(l.items)) ? l.items : [];
      items.forEach((it, i) => {
        if (!it || !it.title) return;
        if (names.has(normalizeTitle(it.title)) || (it.originalTitle && names.has(normalizeTitle(it.originalTitle)))) return;
        const id = `${it.kind}:${it.tmdbId || normalizeTitle(it.title)}`;
        const c = cands.get(id) || { it, aff: 0, by: new Map() };
        const pull = (Number(l.weight) || 0) * (1 - i / (items.length + 6));
        c.aff += pull;
        if (l.seed) c.by.set(l.seed, (c.by.get(l.seed) || 0) + pull);
        cands.set(id, c);
      });
    }
    const maxAff = Math.max(0, ...[...cands.values()].map((c) => c.aff)) || 1;
    const scored = [];
    for (const [id, c] of cands) {
      const it = c.it;
      const r = imdb.has(id) && Number.isFinite(imdb.get(id)) ? imdb.get(id) : (it.voteCount >= 100 && Number.isFinite(it.tmdbRating) ? it.tmdbRating : null);
      if (r != null && r < floor) continue;
      const g = Math.min(1, (it.genreIds || []).reduce((a, x) => a + (genres[x] || 0), 0) / gTop);
      const lg = it.lang && langs[it.lang] ? langs[it.lang] / lTop : 0;
      const q = r == null ? 0.3 : Math.max(0, Math.min(1, (r - 5.5) / 3.5));
      const score = 0.4 * (c.aff / maxAff) + 0.2 * g + 0.1 * lg + 0.3 * q;
      const seed = [...c.by.entries()].sort((a, b) => b[1] - a[1])[0];
      scored.push({ ...it, rating: r, score, seed: seed ? seed[0] : null });
    }
    scored.sort((a, b) => b.score - a.score);
    const seeds = new Set(scored.map((x) => x.seed).filter(Boolean));
    const cap = seeds.size > 1 ? Math.ceil(max / seeds.size) + 2 : Infinity;
    const per = new Map(), out = [], later = [];
    for (const x of scored) {
      const n = x.seed ? per.get(x.seed) || 0 : 0;
      if (x.seed && n >= cap) { later.push(x); continue; }
      if (x.seed) per.set(x.seed, n + 1);
      out.push(x);
    }
    return [...out, ...later].slice(0, max);
  }

  /** Several suggestion lists → one, taking from each in turn (so one title can't fill the row), with no
   *  title twice and none whose name is in skip (titles already watched). */
  function interleave(lists, skip = [], max = 30) {
    const seen = new Set(), names = new Set((skip || []).map((n) => normalizeTitle(n)).filter(Boolean));
    const out = [], ls = (lists || []).map((l) => (Array.isArray(l) ? l : []));
    for (let i = 0; out.length < max && ls.some((l) => i < l.length); i++) {
      for (const l of ls) {
        const it = l[i];
        if (!it || out.length >= max) continue;
        const id = `${it.kind}:${it.tmdbId || normalizeTitle(it.title)}`;
        if (seen.has(id) || names.has(normalizeTitle(it.title)) || (it.originalTitle && names.has(normalizeTitle(it.originalTitle)))) continue;
        seen.add(id);
        out.push(it);
      }
    }
    return out;
  }

  /* ---------- OMDb vote counts (optional key) ---------- */

  /** OMDb's answer for an IMDb id (fetched once per id per session), or null without a key. */
  const omdbSeen = new Map();
  function omdbInfo(imdbId) {
    const key = omdbKey();
    if (!key || !imdbId) return Promise.resolve(null);
    if (!omdbSeen.has(imdbId)) {
      const p = httpJson(`${OMDB}/?apikey=${encodeURIComponent(key)}&i=${encodeURIComponent(imdbId)}`)
        .then((json) => (json && json.Response === 'True' ? json : null));
      p.catch(() => omdbSeen.delete(imdbId)); // a network error may work next time
      omdbSeen.set(imdbId, p);
    }
    return omdbSeen.get(imdbId);
  }

  async function omdbVotes(imdbId) {
    const json = await omdbInfo(imdbId);
    const n = parseInt(String((json && json.imdbVotes) || '').replace(/[^0-9]/g, ''), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  /** The IMDb rating: Cinemeta first (no key); for titles it has not rated yet (new releases), OMDb when
   *  the person added a key. */
  async function ratingFor(kind, imdbId) {
    const r = await cinemetaRating(kind, imdbId);
    if (r != null) return r;
    const json = await omdbInfo(imdbId);
    const o = parseFloat(json && json.imdbRating);
    return Number.isFinite(o) && o > 0 ? o : null;
  }

  /** 3012456 -> '3M'; 812000 -> '812K'; 42 -> '42'. */
  function formatVotes(n) {
    if (!Number.isFinite(n) || n <= 0) return '';
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1000) return Math.round(n / 1000) + 'K';
    return String(n);
  }

  /* ---------- Trending (TMDB) ----------
   * English/global side: /trending/movie|tv/day (what the world watches).
   * Arabic side: /discover/movie|tv sorted by popularity, original language
   * Arabic — TMDB's global trending list is dominated by English titles, so
   * a plain trending call would almost never surface Arabic works.
   * Results are cached per kind + language + day, TTL 24h (trending moves
   * daily). Lookups send the key + query params only — never IPTV data.
   * Trending items are TMDB entries, not playlist entries: the UI resolves
   * a tap against the playlist with matchPlaylistItem() below.
   */
  const TREND_CACHE_KEY = 'sahra.trending.v1';
  const TREND_TTL_MS = 24 * 3600 * 1000; // 24h
  const TMDB_IMG = 'https://image.tmdb.org/t/p/w500';
  let trendMemCache = null; // fallback when localStorage is unavailable

  function tmdbImage(path, size) { return path ? (size ? `https://image.tmdb.org/t/p/${size}${path}` : `${TMDB_IMG}${path}`) : ''; }

  /** 'ar' | 'en' — the stored row choice, else the app language, else 'en'. */
  function trendingLang() {
    try {
      if (typeof settings !== 'undefined' && settings.get) {
        const s = settings.get();
        if (s.trendingLang === 'ar' || s.trendingLang === 'en') return s.trendingLang;
        if (s.lang === 'ar') return 'ar';
      }
    } catch { /* ignore */ }
    return 'en';
  }
  function setTrendingLang(lang) {
    const l = lang === 'ar' ? 'ar' : 'en';
    try { if (typeof settings !== 'undefined' && settings.set) settings.set({ trendingLang: l }); } catch { /* ignore */ }
    return l;
  }

  /** Trending/discover path + query for kind + language. */
  function trendingPath(kind, lang) {
    const type = kind === 'series' ? 'tv' : 'movie';
    if (lang === 'ar') return [`discover/${type}`, 'language=ar&sort_by=popularity.desc&with_original_language=ar'];
    return [`trending/${type}/day`, 'language=en-US'];
  }
  /** Trending/discover URL (the person's key, or the room server's). */
  function trendingUrl(kind, lang) { return tmdbUrl(...trendingPath(kind, lang)); }

  /** One TMDB result -> a trending item the UI can render. */
  function normalizeTrending(kind, r) {
    const title = (r.title || r.name || '').trim();
    const original = (r.original_title || r.original_name || '').trim();
    const year = ((r.release_date || r.first_air_date || '') + '').slice(0, 4) || null;
    const v = Number(r.vote_average);
    return {
      tmdbId: r.id, kind,
      title: title || original,
      originalTitle: original || null,
      year,
      overview: (r.overview || '').trim(),
      poster: tmdbImage(r.poster_path),
      backdrop: tmdbImage(r.backdrop_path),
      tmdbRating: Number.isFinite(v) && v > 0 ? v : null,
      voteCount: Number(r.vote_count) || 0,
      genreIds: Array.isArray(r.genre_ids) ? r.genre_ids : [],
      lang: r.original_language || null,
    };
  }

  function trendCacheKey(kind, lang) {
    const day = new Date().toISOString().slice(0, 10);
    return `${kind}|${lang}|${day}`;
  }
  function trendLoad() {
    const store = ls();
    if (store) { try { return JSON.parse(store.getItem(TREND_CACHE_KEY) || '{}'); } catch { return {}; } }
    return trendMemCache || (trendMemCache = {});
  }
  function trendSave(obj) {
    const store = ls();
    if (store) { try { store.setItem(TREND_CACHE_KEY, JSON.stringify(obj)); } catch { /* storage full/blocked */ } }
    else trendMemCache = obj;
  }
  function trendCacheGet(kind, lang) {
    const e = trendLoad()[trendCacheKey(kind, lang)];
    if (!e || typeof e.at !== 'number' || !Array.isArray(e.items)) return undefined;
    if (Date.now() - e.at > TREND_TTL_MS) return undefined;
    return e.items;
  }
  function trendCacheSet(kind, lang, items, at = Date.now()) {
    const c = trendLoad();
    c[trendCacheKey(kind, lang)] = { items, at };
    const keys = Object.keys(c);
    if (keys.length > 40) {
      keys.sort((a, b) => (c[a].at || 0) - (c[b].at || 0));
      for (const k of keys.slice(0, keys.length - 40)) delete c[k];
    }
    trendSave(c);
  }

  /** Trending items for kind + language, cached 24h. null when no key or on failure. Never throws. */
  async function fetchTrending(kind, lang) {
    const cached = trendCacheGet(kind, lang);
    if (cached) return cached;
    if (!tmdbReady()) return null;
    let json = null;
    try { json = await tmdbJson(...trendingPath(kind, lang)); } catch { json = null; }
    if (!json || !Array.isArray(json.results)) return null;
    const items = json.results.slice(0, 20).map((r) => normalizeTrending(kind, r)).filter((i) => i.title);
    if (!items.length) return null;
    trendCacheSet(kind, lang, items);
    return items;
  }

  /**
   * Best playlist item for a TMDB trending title, or null.
   * Scores the playlist name against BOTH the TMDB title and the original
   * title (an Arabic TMDB title may match an English playlist name and
   * vice versa). Same 70-point bar as rating matching — a wrong match is
   * worse than none.
   */
  function matchPlaylistItem(tm, playlistItems, threshold = 70) {
    if (!tm || !playlistItems || !playlistItems.length) return null;
    const qYear = tm.year || null;
    // Every name the title goes by: TMDB's, the original, and its other-language names when looked up.
    const names = [...new Set([tm.title, tm.originalTitle, ...(tm.altTitles || [])].map(normalizeTitle).filter(Boolean))];
    if (!names.length) return null;
    let best = null, bestScore = -1;
    for (const it of playlistItems) {
      const { title, year } = cleanTitle(it.name || '');
      if (!title) continue;
      const c = normalizeTitle(title);
      let s = Math.max(...names.map((q) => scoreMatch(q, c, null, null)));
      if (s && qYear && year) s = Math.max(0, Math.min(100, s + yearShift(tm.kind, qYear, year)));
      if (s > bestScore) { bestScore = s; best = it; }
    }
    return bestScore >= threshold ? best : null;
  }

  /** How a playlist name's year moves a match. Films: the same year helps, one year off is common (festival
   *  vs release) and stays neutral, more is another film. Series: the playlist often carries the newest
   *  season's year, not the first air year, so a different year counts for nothing either way. */
  function yearShift(kind, qYear, cYear) {
    const d = Math.abs(Number(qYear) - Number(cYear));
    if (!Number.isFinite(d)) return 0;
    if (d === 0) return 15;
    if (kind === 'series') return Number(cYear) > Number(qYear) ? 0 : -50;
    return d === 1 ? 0 : -50;
  }

  /** A title's names in English and Arabic (and its original), from TMDB, so a trending title shown in one
   *  language still finds a playlist that names it in the other. [] when TMDB can't be reached. */
  const altCache = new Map();
  async function altTitles(tm) {
    if (!tm || !tm.tmdbId) return [];
    const key = (tm.kind === 'series' ? 'tv' : 'movie') + '/' + tm.tmdbId;
    if (altCache.has(key)) return altCache.get(key);
    const p = (async () => {
      const j = await tmdbJson(key, 'append_to_response=translations,alternative_titles');
      const out = [j?.title, j?.name, j?.original_title, j?.original_name];
      for (const tr of j?.translations?.translations || []) if (['en', 'ar'].includes(tr.iso_639_1)) out.push(tr.data?.title, tr.data?.name);
      for (const a of j?.alternative_titles?.titles || j?.alternative_titles?.results || []) if (['US', 'GB', 'EG', 'SA', 'AE'].includes(a.iso_3166_1)) out.push(a.title);
      return [...new Set(out.map((x) => (x || '').trim()).filter(Boolean))];
    })().catch(() => { altCache.delete(key); return []; });
    altCache.set(key, p);
    return p;
  }

  /* TMDB genre ids are stable. Static map so the info view can name genres
   * without an extra API call. Unknown ids are dropped. */
  const TMDB_GENRES = {
    movie: { 28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Science Fiction', 10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western' },
    series: { 10759: 'Action & Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family', 10762: 'Kids', 9648: 'Mystery', 10763: 'News', 10764: 'Reality', 10765: 'Sci-Fi & Fantasy', 10766: 'Soap', 10767: 'Talk', 10768: 'War & Politics', 37: 'Western' },
  };
  function genreNames(kind, ids) {
    const map = TMDB_GENRES[kind === 'series' ? 'series' : 'movie'] || {};
    return (ids || []).map((id) => map[id]).filter(Boolean).slice(0, 3);
  }

  /* ---------- combined lookup ---------- */

  const pending = new Map();

  /** { imdb, votes, source, imdbId, name } or null. Never throws. */
  async function lookup(kind, title, year) {
    const key = cacheKey(kind, title, year);
    const hit = cacheGet(key);
    if (hit) return hit.imdb == null ? null : { imdb: hit.imdb, votes: hit.votes == null ? null : hit.votes, source: hit.source || 'cinemeta', imdbId: hit.imdbId || null, name: hit.name || null };
    if (pending.has(key)) return pending.get(key);
    const p = (async () => {
      let failed = false; // a network error anywhere: do NOT cache the miss
      let out = null;
      try {
        if (tmdbReady()) { try { out = await tmdbLookup(kind, title, year); } catch { failed = true; } }
        if (!out) { try { out = await cinemetaLookup(kind, title, year); } catch { failed = true; } }
      } catch { failed = true; }
      if (!out) {
        if (!failed) cacheSet(key, null); // genuine no-match — cached 7 days
        return null;
      }
      try {
        const votes = await omdbVotes(out.imdbId);
        if (votes != null) out.votes = votes;
      } catch { /* votes are a bonus — a failed OMDb call must not lose the rating */ }
      cacheSet(key, out);
      return out;
    })();
    pending.set(key, p);
    try { return await p; } finally { pending.delete(key); }
  }

  /* ---------- lazy enrichment ---------- */

  let inFlight = 0;
  const queue = [];
  function pump() {
    while (inFlight < MAX_IN_FLIGHT && queue.length) {
      const job = queue.shift();
      inFlight++;
      job().finally(() => { inFlight--; pump(); });
    }
  }
  function enqueue(job) { queue.push(job); pump(); }

  function enabled() {
    try { if (typeof settings !== 'undefined' && settings.get) return settings.get().ratingsEnabled !== false; } catch { /* ignore */ }
    return true;
  }
  function cardSource() {
    try { if (typeof settings !== 'undefined' && settings.get) return settings.get().ratingsCard || 'imdb'; } catch { /* ignore */ }
    return 'imdb';
  }

  function paintBadge(badge, result) {
    if (!badge || !result || !Number.isFinite(result.imdb)) return;
    const isDetail = !!badge.dataset.ratingDetail;
    const votes = isDetail && result.votes ? ` · ${formatVotes(result.votes)}` : '';
    const label = isDetail ? `IMDb ${result.imdb.toFixed(1)}${votes}` : result.imdb.toFixed(1);
    const textNode = [...badge.childNodes].find((n) => n.nodeType === 3); // detail badges keep their star icon
    if (textNode) textNode.textContent = label;
    else badge.textContent = label;
    badge.dataset.ratingSource = 'imdb';
    badge.title = `IMDb ${result.imdb.toFixed(1)}${result.votes ? ` (${Number(result.votes).toLocaleString('en-US')} votes)` : ''}`;
    badge.style.display = '';
    badge.dataset.ratingDone = '1';
  }

  async function resolveBadge(badge) {
    if (!badge.isConnected) return; // grid was replaced while waiting
    const res = await lookup(badge.dataset.ratingKind || 'movies', badge.dataset.ratingTitle || '', badge.dataset.ratingYear || null);
    if (res) paintBadge(badge, res);
  }

  let observer = null;
  const watched = new Map(); // observed element -> the badges inside it
  /** Observe every not-yet-seen [data-rating-badge] under root; resolve as it scrolls into view. */
  function scan(root) {
    if (!enabled()) return;
    if (typeof document === 'undefined') return;
    const scope = root || document;
    const badges = [...scope.querySelectorAll('[data-rating-badge]')].filter((b) => !b.dataset.ratingObserved);
    if (!badges.length) return;
    for (const b of badges) b.dataset.ratingObserved = '1';
    if (typeof IntersectionObserver === 'undefined') {
      for (const b of badges) enqueue(() => resolveBadge(b));
      return;
    }
    if (!observer) {
      observer = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          observer.unobserve(e.target);
          const list = watched.get(e.target) || [];
          watched.delete(e.target);
          for (const b of list) enqueue(() => resolveBadge(b));
        }
      }, { rootMargin: '300px' });
    }
    // Watch the poster (or the detail line) the badge sits in: a badge with no rating yet is display:none,
    // has no box, and so would never count as on screen.
    for (const b of badges) {
      const target = (b.closest && b.closest('.poster-card, .meta')) || b.parentElement || b;
      if (!watched.has(target)) { watched.set(target, []); observer.observe(target); }
      watched.get(target).push(b);
    }
  }

  /* ---------- Letterboxd (Phase 2: verified direct film page, search fallback) ---------- */

  const AR_TR = { 'ا': 'a', 'أ': 'a', 'إ': 'a', 'آ': 'a', 'ٱ': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a', 'ة': 'a', 'ء': "'", 'ؤ': 'w', 'ئ': 'y', 'ـ': '' };

  function transliterate(s) {
    return (s || '').split('').map((ch) => (ch in AR_TR ? AR_TR[ch] : ch)).join('');
  }

  /** 'The Dark Knight' -> 'the-dark-knight'; 'الفيل الأزرق' -> 'alfyl-alazrq' (best effort, mechanical transliteration). */
  function letterboxdSlug(title) {
    const { title: clean } = cleanTitle(title || '');
    let s = transliterate(clean);
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    s = s.toLowerCase().replace(/[''']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
    return s;
  }

  /** [slug, slug-year?] — Letterboxd appends the year when slugs collide (Dune 1984 vs Dune 2021). */
  function letterboxdCandidates(title, year) {
    const slug = letterboxdSlug(title);
    if (!slug) return [];
    const out = [`https://letterboxd.com/film/${slug}/`];
    const y = (year || '').toString().slice(0, 4);
    if (/^(19|20)\d{2}$/.test(y)) out.push(`https://letterboxd.com/film/${slug}-${y}/`);
    return out;
  }

  /** Letterboxd film search — the fallback when no slug verifies. */
  function letterboxdUrl(title, year) {
    const { title: clean, year: y } = cleanTitle(title || '');
    const q = clean + (year || y ? ` ${year || y}` : '');
    return `https://letterboxd.com/search/films/${encodeURIComponent(q)}/`;
  }

  /** Fetch a page for verification: main-process fetchText first (no CORS), plain fetch as fallback. */
  async function fetchPageText(url) {
    try {
      if (typeof window !== 'undefined' && window.sahra && typeof window.sahra.fetchText === 'function') {
        return await window.sahra.fetchText(url);
      }
    } catch { /* fall through to fetch */ }
    try {
      if (typeof fetch === 'undefined') return null;
      const res = await fetch(url);
      if (!res.ok) return null;
      return await res.text();
    } catch { return null; }
  }

  /**
   * True when the URL is a real film page whose year matches (when known).
   * The year check matters: /film/dune/ is Dune (1984) while Dune (2021)
   * lives at /film/dune-2021/ — existence alone would open the wrong film.
   */
  async function verifyLetterboxd(url, year) {
    const html = await fetchPageText(url);
    if (!html || html.includes('<title>Letterboxd - Not Found</title>')) return false;
    const m = html.match(/<meta property="og:title" content="([^"]*)"/);
    if (!m) return false;
    const pageYear = (m[1].match(/\(((?:19|20)\d{2})\)/) || [])[1] || null;
    const want = (year || '').toString().slice(0, 4);
    if (want && pageYear && want !== pageYear) return false;
    return true;
  }

  function lbCacheKey(title, year) {
    return `lb|${normalizeTitle(title)}|${year || ''}`;
  }

  /**
   * Direct Letterboxd film URL when it can be verified, else null (the
   * caller falls back to search). Verified URLs are cached 30 days,
   * failed resolutions 7 days. Never opens an unverified slug.
   */
  async function resolveLetterboxd(title, year) {
    const key = lbCacheKey(title, year);
    const hit = cacheGet(key);
    if (hit) return hit.url || null;
    const { title: clean, year: y } = cleanTitle(title || '');
    const qYear = year || y;
    const trySlugs = async (name) => {
      for (const url of letterboxdCandidates(name, qYear)) {
        if (await verifyLetterboxd(url, qYear)) return url;
      }
      return null;
    };
    let direct = await trySlugs(clean || title);
    if (!direct) {
      // Arabic (or otherwise non-Latin) titles: resolve the English title
      // first (TMDB/Cinemeta lookup is cached), then slug that.
      try {
        const res = await lookup('movies', title, year);
        if (res && res.name && normalizeTitle(res.name) !== normalizeTitle(clean)) {
          direct = await trySlugs(res.name);
        }
      } catch { /* ignore — search fallback below */ }
    }
    cacheSet(key, { url: direct || null });
    return direct;
  }

  /** Open the exact film page when verified, else the Letterboxd film search. */
  async function openLetterboxd(title, year) {
    let direct = null;
    try { direct = await resolveLetterboxd(title, year); } catch { direct = null; }
    openExternalUrl(direct || letterboxdUrl(title, year));
  }

  /** Open in the system browser (Electron/Android bridge); window.open elsewhere. */
  function openExternalUrl(url) {
    try {
      if (typeof window !== 'undefined' && window.sahra && typeof window.sahra.openExternal === 'function') {
        window.sahra.openExternal(url);
        return;
      }
    } catch { /* fall through */ }
    if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
  }

  const api = {
    lookup, scan, enabled, cardSource, paintBadge,
    letterboxdUrl, openExternalUrl, resolveLetterboxd, openLetterboxd,
    letterboxdSlug, letterboxdCandidates, verifyLetterboxd,
    formatVotes, tmdbKey, omdbKey, tmdbReady, tmdbUrl, tmdbJson, proxyBase,
    fetchTrending, trendingUrl, trendingLang, setTrendingLang, tmdbImage,
    normalizeTrending, matchPlaylistItem, altTitles, genreNames, findTitle, wideArt, recommendations, interleave,
    discover, imdbFor, rankSuggestions,
    trendCacheKey, trendCacheGet, trendCacheSet, TREND_TTL_MS,
    cleanTitle, normalizeTitle, scoreMatch, pickBest,
    cacheKey, cacheGet, cacheSet,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
