// TMDB through the room server, so the app's trending rows, Arabic titles and "where to watch"
// work for everyone without each person entering a TMDB key.
//
// The key lives only in the server's environment (Render > Environment > TMDB_API_KEY). It is never
// sent to the app and never echoed back. A v3 "API key" or a v4 "read access token" both work.
//
// GET /tmdb/3/<path>?<params>  ->  https://api.themoviedb.org/3/<path>?<params>&api_key=...
// Only the read-only paths the app uses are allowed, with a short list of query parameters.
// Answers are cached in memory, and each address gets a fair share of requests.
const UPSTREAM = 'https://api.themoviedb.org/3';

const PATHS = [
  /^search\/(movie|tv|multi|person)$/,
  /^person\/\d{1,9}\/combined_credits$/,
  /^trending\/(movie|tv|all)\/(day|week)$/,
  /^discover\/(movie|tv)$/,
  /^(movie|tv)\/\d{1,9}$/,
  /^(movie|tv)\/\d{1,9}\/(external_ids|watch\/providers|videos|credits|recommendations)$/,
  /^tv\/\d{1,9}\/season\/\d{1,3}$/,
  /^genre\/(movie|tv)\/list$/,
  /^watch\/providers\/(movie|tv)$/,
  /^find\/tt\d{1,10}$/,
];
const PARAMS = new Set(['query', 'language', 'year', 'first_air_date_year', 'primary_release_year', 'page', 'sort_by',
  'with_original_language', 'with_genres', 'region', 'watch_region', 'with_watch_providers', 'append_to_response', 'external_source']);

const CACHE_TTL_MS = 6 * 3600 * 1000;
const CACHE_MAX = 800;
const BURST = 90, WINDOW_MS = 60000; // requests per address per minute (a home screen asks for a handful)
const TIMEOUT_MS = 8000;

function create({ key = process.env.TMDB_API_KEY || '', fetchImpl = globalThis.fetch, now = Date.now } = {}) {
  key = String(key).trim();
  const cache = new Map(); // upstream path+query -> { at, status, body }
  const hits = new Map(); // address -> [times]

  /** '/tmdb/3/search/movie?query=x&api_key=y' -> 'search/movie?language=…&query=x' or null when not allowed. */
  function clean(url) {
    const [rawPath, rawQuery = ''] = String(url || '').split('?');
    const m = rawPath.match(/^\/tmdb\/3\/(.+)$/);
    if (!m || !PATHS.some((re) => re.test(m[1]))) return null;
    const q = new URLSearchParams(rawQuery);
    const out = new URLSearchParams();
    for (const name of [...new Set(q.keys())].sort()) {
      if (!PARAMS.has(name)) continue; // api_key and anything unknown are dropped
      const v = q.get(name);
      if (v && v.length <= 200) out.set(name, v);
    }
    if (/^(search|discover)\//.test(m[1])) out.set('include_adult', 'false');
    const qs = out.toString();
    return qs ? `${m[1]}?${qs}` : m[1];
  }

  function limited(ip) {
    const t = now();
    const list = (hits.get(ip) || []).filter((x) => t - x < WINDOW_MS);
    list.push(t);
    hits.set(ip, list);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || t - v[v.length - 1] > WINDOW_MS) hits.delete(k);
    return list.length > BURST;
  }

  async function fetchUpstream(target) {
    const v4 = key.length > 60; // a read access token (JWT) rather than a 32-character key
    const sep = target.includes('?') ? '&' : '?';
    const url = `${UPSTREAM}/${target}${v4 ? '' : `${sep}api_key=${encodeURIComponent(key)}`}`;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetchImpl(url, { signal: ctl.signal, headers: { accept: 'application/json', ...(v4 ? { authorization: `Bearer ${key}` } : {}) } });
      const body = await res.text();
      return { status: res.status, body };
    } finally { clearTimeout(timer); }
  }

  const reply = (res, status, body, extra = {}) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*',
      'x-content-type-options': 'nosniff', 'cache-control': status === 200 ? 'public, max-age=3600' : 'no-store', ...extra });
    res.end(body);
  };

  /** Handles a request whose path starts with /tmdb/. */
  async function handle(req, res, ip) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET', 'access-control-max-age': '86400' });
      return res.end();
    }
    if (req.method !== 'GET') return reply(res, 405, '{"error":"method"}');
    if (!key) return reply(res, 503, '{"error":"no-key"}');
    const target = clean(req.url);
    if (!target) return reply(res, 404, '{"error":"not-allowed"}');
    const c = cache.get(target);
    if (c && now() - c.at < CACHE_TTL_MS) return reply(res, c.status, c.body, { 'x-cache': 'hit' });
    if (limited(ip || '')) return reply(res, 429, '{"error":"rate"}', { 'retry-after': '30' });
    let up;
    try { up = await fetchUpstream(target); } catch { return reply(res, 502, '{"error":"upstream"}'); }
    // TMDB says 401 when the key is wrong: tell the app "no key" rather than pass the detail on.
    if (up.status === 401) return reply(res, 503, '{"error":"no-key"}');
    if (up.status === 200 || up.status === 404) {
      cache.set(target, { at: now(), status: up.status, body: up.body });
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    }
    return reply(res, up.status === 200 || up.status === 404 ? up.status : 502, up.status === 200 || up.status === 404 ? up.body : '{"error":"upstream"}');
  }

  return { handle, clean, enabled: () => !!key };
}

module.exports = { create, PATHS, PARAMS };
