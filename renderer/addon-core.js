/* Stremio-style addons for Sahra's library: the addons the person adds themself (Sahra ships none that
 * gives streams), their lists, title pages and streams over plain HTTPS JSON. Only direct http(s) video
 * links and YouTube videos are played; torrents (infoHash) and outside links are left out.
 * No DOM here, so it runs in node tests; `fetch` is passed in.
 */
const AddonCore = (() => {
  const CINEMETA = 'https://v3-cinemeta.strem.io/manifest.json'; // titles and posters only, no streams
  const str = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : '');
  const webUrl = (v) => (typeof v === 'string' && /^https?:\/\//i.test(v) ? v : '');
  const list = (v) => (Array.isArray(v) ? v : []);

  /** What was pasted -> the addon's manifest address, or ''. Takes stremio:// links too. Only HTTPS
   *  (and http on this computer, for an addon the person runs themself). */
  function manifestUrl(input) {
    const raw = String(input || '').trim().replace(/^stremio:\/\//i, 'https://');
    let u;
    try { u = new URL(raw); } catch { return ''; }
    const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return '';
    if (!u.pathname.endsWith('/manifest.json')) return '';
    u.hash = '';
    return u.toString();
  }

  /** The manifest as Sahra keeps it, or null when it isn't one. */
  function parseManifest(json, url) {
    if (!json || !str(json.id) || !str(json.name)) return null;
    const resources = list(json.resources).map((r) => (typeof r === 'string'
      ? { name: r, types: list(json.types), idPrefixes: json.idPrefixes }
      : { name: str(r?.name), types: list(r?.types || json.types), idPrefixes: r?.idPrefixes || json.idPrefixes }));
    const catalogs = list(json.catalogs).filter((c) => c && str(c.type) && str(c.id)).map((c) => {
      const extra = list(c.extra).length ? list(c.extra) : list(c.extraSupported).map((name) => ({ name, isRequired: list(c.extraRequired).includes(name) }));
      const required = extra.filter((e) => e && e.isRequired).map((e) => str(e.name));
      return { type: c.type, id: c.id, name: str(c.name) || c.id,
        search: extra.some((e) => e?.name === 'search'),
        genres: list(extra.find((e) => e?.name === 'genre')?.options).slice(0, 40).map((g) => str(g, 40)),
        // A list that wants a genre (Cinemeta's "New") can still be opened: one genre is picked for it. A list
        // that wants something Sahra cannot supply - a search - stays out of the browse lists.
        browse: !required.some((n) => n !== 'genre'),
        needsGenre: required.includes('genre') };
    });
    return { url, id: str(json.id), name: str(json.name, 60), description: str(json.description, 200), logo: webUrl(json.logo), resources, catalogs, configurable: !!json.behaviorHints?.configurable };
  }

  /** Does this addon answer `resource` for this type and id? */
  function serves(addon, resource, type, id) {
    return addon.resources.some((r) => r.name === resource && list(r.types).includes(type)
      && (!list(r.idPrefixes).length || r.idPrefixes.some((p) => String(id).startsWith(p))));
  }

  /** <addon>/<resource>/<type>/<id>[/<extra>].json */
  function resourceUrl(addon, resource, type, id, extra) {
    const base = addon.url.replace(/\/manifest\.json(?=$|\?)/, '');
    const [root, query] = base.split('?');
    const tail = extra && Object.keys(extra).length ? '/' + new URLSearchParams(extra).toString().replace(/\+/g, '%20') : '';
    return `${root}/${resource}/${encodeURIComponent(type)}/${encodeURIComponent(id)}${tail}.json${query ? '?' + query : ''}`;
  }

  const card = (m) => (m && str(m.id) && str(m.name)
    ? { id: str(m.id, 120), type: str(m.type, 20), name: str(m.name), poster: webUrl(m.poster), year: str(String(m.releaseInfo || m.year || ''), 12), rating: str(String(m.imdbRating || ''), 4) }
    : null);
  const parseCatalog = (json) => list(json?.metas).map(card).filter(Boolean);

  function parseMeta(json) {
    const m = json?.meta, base = card(m);
    if (!base) return null;
    const episodes = list(m.videos).filter((v) => v && str(v.id))
      .map((v) => ({ id: str(v.id, 160), title: str(v.name || v.title), season: Number(v.season) || 0, episode: Number(v.episode || v.number) || 0, thumb: webUrl(v.thumbnail), released: str(v.released, 30),
        // The episode's own text: Cinemeta gives one for every episode, and other addons call it description.
        overview: str(v.overview || v.description, 800) }))
      .sort((a, b) => a.season - b.season || a.episode - b.episode);
    return { ...base, background: webUrl(m.background), description: str(m.description, 2000), runtime: str(m.runtime, 20),
      genres: list(m.genres || m.genre).slice(0, 5).map((g) => str(g, 30)),
      trailer: [...list(m.trailers).map((x) => x?.source), ...list(m.trailerStreams).map((x) => x?.ytId)].find((x) => /^[\w-]{11}$/.test(x || '')) || '', cast: list(m.cast).slice(0, 8).map((c) => str(c, 60)),
      director: list(m.director).map((c) => str(c, 60)).filter(Boolean).slice(0, 3), episodes };
  }

  /** What Sahra can play from a stream answer, and how many it had to leave out. */
  function parseStreams(json) {
    const out = [];
    let skipped = 0;
    for (const s of list(json?.streams)) {
      const label = str(s?.name, 80), detail = str(s?.title || s?.description, 200);
      // A link that asks for its own request headers still plays: it goes through Sahra's local server,
      // which sends them (stream-proxy-core.js). Torrents and links that lead to another site do not.
      const proxy = s?.behaviorHints?.proxyHeaders;
      // A torrent: the local server runs it and hands the player the file a byte range at a time (torrent-core.js).
      const hash = /^[0-9a-f]{40}$/i.test(s?.infoHash || '') ? String(s.infoHash).toLowerCase() : '';
      if (webUrl(s?.url)) out.push({ kind: 'url', url: s.url, label, detail, hls: /\.m3u8(\?|#|$)/i.test(s.url), ...(proxy && typeof proxy === 'object' ? { proxyHeaders: proxy } : {}) });
      else if (/^[\w-]{11}$/.test(s?.ytId || '')) out.push({ kind: 'youtube', ytId: s.ytId, label, detail });
      else if (hash) out.push({ kind: 'torrent', infoHash: hash, fileIdx: Number.isInteger(s.fileIdx) && s.fileIdx >= 0 ? s.fileIdx : null, sources: list(s.sources).slice(0, 12).map((x) => str(x, 300)), label, detail });
      else skipped++;
    }
    return { streams: out, skipped };
  }

  /** The page where a configurable addon is set up (it hands back a new manifest address to paste). */
  const configureUrl = (addon) => addon.url.replace(/\/manifest\.json.*$/, '/configure');

  /** Stremio's public addon collection -> what Sahra's directory lists: every addon in it. */
  function parseDirectory(json) {
    return list(json).map((x) => {
      const url = manifestUrl(x?.transportUrl);
      return url && parseManifest(x.manifest, url);
    }).filter(Boolean);
  }

  /** Does this addon give streams (so its titles can be played from it)? */
  const givesStreams = (addon) => list(addon?.resources).some((r) => r && r.name === 'stream');

  /** Subtitles an addon gives, Arabic first, then English; at most `per` of each language. */
  function parseSubtitles(json, langs = ['ara', 'eng'], per = 3) {
    const all = list(json?.subtitles).filter((x) => webUrl(x?.url)).map((x) => ({ url: x.url, lang: str(x.lang, 20).toLowerCase() }));
    const code = (l) => ({ ar: 'ara', en: 'eng', arabic: 'ara', english: 'eng' }[l] || l);
    return langs.flatMap((l) => all.filter((s) => code(s.lang) === l).slice(0, per).map((s) => ({ ...s, lang: l })));
  }

  /** SRT or VTT text -> VTT (what <track> reads). */
  function toVtt(text) {
    const s = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (/^WEBVTT/.test(s)) return s;
    return 'WEBVTT\n\n' + s.replace(/(\d\d:\d\d:\d\d),(\d\d\d)/g, '$1.$2');
  }

  /** Subtitle file bytes -> text: UTF-8, else the Windows Arabic code page many old files use. */
  function decodeSubtitle(buffer) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); } catch { return new TextDecoder('windows-1256').decode(buffer); }
  }

  /** fetch + JSON with a time limit. Addons are required to allow cross-origin calls. */
  async function getJson(fetchFn, url, ms = 12000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetchFn(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally { clearTimeout(timer); }
  }

  /** Searches every added addon that can, one card per title (the first addon to name it wins).
   *  skip: where to start, for the next page of the same search. */
  async function search(fetchFn, addons, query, skip) {
    const q = String(query || '').trim();
    if (!q) return [];
    const extra = { search: q };
    if (Number(skip) > 0) extra.skip = String(Math.round(Number(skip)));
    const calls = addons.flatMap((a) => a.catalogs.filter((c) => c.search)
      .map((c) => getJson(fetchFn, resourceUrl(a, 'catalog', c.type, c.id, extra)).then(parseCatalog).catch(() => [])));
    const seen = new Set();
    return (await Promise.all(calls)).flat().filter((m) => !seen.has(`${m.type}:${m.id}`) && seen.add(`${m.type}:${m.id}`));
  }

  /** Every added addon's streams for a film (imdb id) or episode (imdb:season:episode), addon by addon. */
  async function streams(fetchFn, addons, type, id) {
    const able = addons.filter((a) => serves(a, 'stream', type, id));
    return Promise.all(able.map((a) => getJson(fetchFn, resourceUrl(a, 'stream', type, id))
      .then((j) => ({ addon: a.name, ...parseStreams(j) }))
      .catch((e) => ({ addon: a.name, streams: [], skipped: 0, error: e.message }))));
  }

  return { CINEMETA, configureUrl, parseDirectory, givesStreams, parseSubtitles, toVtt, decodeSubtitle, manifestUrl, parseManifest, serves, resourceUrl, parseCatalog, parseMeta, parseStreams, getJson, search, streams };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = AddonCore;
