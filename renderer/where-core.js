/* "Where to watch": which of the app's platforms carry a title, from TMDB's watch providers
 * (data by JustWatch). Pure helpers, so they run in node tests; the App does the fetching and drawing
 * (renderer/app.js search).
 */
const WhereCore = (() => {
  // TMDB provider name -> the platform id in PLATFORMS (renderer/app.js).
  const RULES = [
    ['netflix', /^netflix/i],
    ['shahid', /shahid/i],
    ['osn', /\bosn/i],
    ['disney', /disney/i],
    ['prime', /amazon prime|prime video/i],
    ['watchit', /watch\s?it/i],
    ['yango', /yango/i],
    ['apple', /^apple tv/i],
  ];
  const KINDS = ['flatrate', 'free', 'ads']; // included with a subscription, or free; not rent/buy
  const REGIONS = ['EG', 'AE', 'SA']; // Egypt first; the Gulf lists cover most Arabic platforms

  function platformId(name) {
    const hit = RULES.find(([, re]) => re.test(String(name || '')));
    return hit ? hit[0] : null;
  }

  /** TMDB /watch/providers answer -> platform ids for the first region that lists any, in RULES order. */
  function platformsFrom(json, regions = REGIONS) {
    const res = (json && json.results) || {};
    for (const r of regions) {
      const entry = res[r];
      if (!entry) continue;
      const ids = new Set();
      for (const k of KINDS) for (const p of entry[k] || []) { const id = platformId(p.provider_name); if (id) ids.add(id); }
      if (ids.size) return { region: r, ids: RULES.map(([id]) => id).filter((id) => ids.has(id)) };
    }
    return { region: null, ids: [] };
  }

  /** TMDB search/multi answer -> up to n films and series, most popular first, people dropped. */
  function pickResults(json, n = 6) {
    const list = ((json && json.results) || []).filter((r) => r && (r.media_type === 'movie' || r.media_type === 'tv') && (r.title || r.name));
    return list.slice(0, n).map((r) => ({ ...r, kind: r.media_type === 'tv' ? 'series' : 'movies' }));
  }

  const api = { RULES, KINDS, REGIONS, platformId, platformsFrom, pickResults };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
