/* Continue watching: pure helpers (no DOM), shared by account.js and app.js and tested in node.
 * - One entry per title: every episode of a series shares the series' entry, so the row never
 *   shows the same series twice and always resumes at the last episode and second watched.
 * - Clean names: "Series · E2" instead of provider file names like "Name ...ar.Al.Mout.S01E02".
 * - Kinds for the filter chips (All, IPTV, YouTube, Music, Platforms, Links). */
const HistoryCore = {
  FINISHED: 0.95,

  /** "S01E02", "s1 e2", "S1.E2", "1x02" inside a title → { name, season, episode } (name is what comes before). */
  parseEpisodeTitle(title) {
    const s = String(title || '');
    const m = s.match(/^(.*?)[\s._\-|·:]*\bS(\d{1,3})[\s._-]*E(\d{1,4})\b/i) || s.match(/^(.*?)[\s._\-|·:]*\b(\d{1,2})x(\d{1,3})\b/i);
    if (!m) return null;
    return { name: HistoryCore.cleanName(m[1]), season: Number(m[2]), episode: Number(m[3]) };
  },

  /** A provider's series name without dots for spaces, a trailing separator or a file-style tail. */
  cleanName(name) {
    let s = String(name || '').trim();
    // "Anbar El Mout ...ar.Al.Mout" → keep the readable part before a run of dots.
    s = s.replace(/\s*\.{2,}.*$/, '');
    if (!/\s/.test(s) && /\./.test(s)) s = s.replace(/\./g, ' '); // Dotted.File.Name
    return s.replace(/[\s\-|·:_]+$/, '').trim();
  },

  /** "E2" / "S2 E3" (English) or "ح2" / "م2 ح3" (Arabic). Season 1 is left out when it is the only one. */
  episodeLabel(season, episode, lang, { showSeason } = {}) {
    const s = Number(season), e = Number(episode);
    if (!Number.isFinite(e)) return '';
    const withSeason = showSeason || (Number.isFinite(s) && s > 1);
    if (lang === 'ar') return withSeason ? `م${s} ح${e}` : `ح${e}`;
    return withSeason ? `S${s} E${e}` : `E${e}`;
  },

  /** An Arabic series name reads its episode number in Arabic ("ح2"), whatever the app's language. */
  labelLang(name, lang) { return lang === 'ar' || /[\u0600-\u06FF]/.test(String(name || '')) ? 'ar' : 'en'; },

  /** "Series · E2" for an episode, the series name alone otherwise. */
  episodeName(name, season, episode, lang, opts) {
    return `${name} · ${HistoryCore.episodeLabel(season, episode, HistoryCore.labelLang(name, lang), opts)}`;
  },

  /** What a history row is called on screen. */
  displayTitle(row, lang) {
    const src = (row && row.source) || {};
    if (src.seriesName && Number.isFinite(Number(src.episode))) return HistoryCore.episodeName(src.seriesName, src.season, src.episode, lang);
    const p = HistoryCore.parseEpisodeTitle(row && row.title);
    if (p && p.name) return HistoryCore.episodeName(p.name, p.season, p.episode, lang);
    return (row && row.title) || '';
  },

  /** The saved key that every episode of one IPTV series shares; null for anything else. */
  seriesKey(source) {
    if (!source || source.kind !== 'iptv' || source.streamType !== 'episode' || !source.seriesId) return null;
    return `iptv:${source.host || ''}:series:${source.seriesId}`;
  },

  /** Rows that stand for the same title share this: the series key, or (older rows saved per episode)
   *  the series name read from the title on the same server. */
  groupKey(row) {
    const src = (row && row.source) || {};
    const sk = HistoryCore.seriesKey(src);
    if (sk) return sk;
    if (src.kind === 'iptv' && src.streamType === 'episode') {
      const p = HistoryCore.parseEpisodeTitle(row.title);
      if (p && p.name) return `iptv:${src.host || ''}:series-name:${p.name.toLowerCase()}`;
    }
    return row && row.key;
  },

  /** Same series by name: lets an older per-episode row and a new series row be told apart from others. */
  sameTitle(a, b) {
    const ga = HistoryCore.groupKey(a), gb = HistoryCore.groupKey(b);
    if (ga === gb) return true;
    const sa = (a && a.source) || {}, sb = (b && b.source) || {};
    if (sa.kind !== 'iptv' || sb.kind !== 'iptv' || sa.host !== sb.host) return false;
    const na = (sa.seriesName || (HistoryCore.parseEpisodeTitle(a.title) || {}).name || '').toLowerCase();
    const nb = (sb.seriesName || (HistoryCore.parseEpisodeTitle(b.title) || {}).name || '').toLowerCase();
    return !!na && na === nb;
  },

  /** Newest first, one row per title (history is already newest first). */
  dedupe(rows) {
    const out = [];
    for (const r of rows || []) if (!out.some((o) => HistoryCore.sameTitle(o, r))) out.push(r);
    return out;
  },

  isFinished(row) { return !!(row && row.duration && row.position / row.duration > HistoryCore.FINISHED); },

  /** Filter chip a row belongs to. */
  category(row) {
    const src = (row && row.source) || {};
    if (row && row.kind === 'iptv') return 'iptv';
    if (src.yt || (row && row.kind === 'youtube')) return 'youtube';
    if (row && row.kind === 'music') return 'music';
    if (src.platform || (src.page && src.page.platform)) return 'platforms';
    return 'links';
  },
  CATEGORIES: ['all', 'iptv', 'youtube', 'music', 'platforms', 'links'],

  /** What Continue watching shows: unfinished, one per title, optionally one kind only. */
  visible(rows, cat = 'all') {
    return HistoryCore.dedupe((rows || []).filter((h) => h && h.title && !HistoryCore.isFinished(h)))
      .filter((h) => cat === 'all' || HistoryCore.category(h) === cat);
  },

  /** Titles to base suggestions on: IPTV films and series watched lately (finished ones count too),
   *  newest first, one per title, live channels left out. → [{ kind: 'movies' | 'series', title }] */
  suggestSeeds(rows, max = 4) {
    const out = [];
    for (const r of HistoryCore.dedupe((rows || []).filter((h) => h && h.title))) {
      const src = r.source || {};
      if (r.kind !== 'iptv' || src.live || src.streamType === 'live') continue;
      const series = src.streamType === 'episode' || src.streamType === 'series';
      const name = series ? (src.seriesName || (HistoryCore.parseEpisodeTitle(r.title) || {}).name || src.title || r.title) : (src.title || r.title);
      const title = HistoryCore.cleanName(name);
      if (!title || out.some((o) => o.title.toLowerCase() === title.toLowerCase())) continue;
      out.push({ kind: series ? 'series' : 'movies', title });
      if (out.length >= max) break;
    }
    return out;
  },

  /** Episodes of a series in watching order: [{ season, ep }] from Xtream's { '1': [...], '2': [...] }. */
  EPS_MAX: 200,

  /** Each episode's own place, kept in the series' one row as a list of [streamId, position, duration],
   *  newest last (a list, since object keys that are numbers lose their order). Returns a new list with
   *  this episode's place updated; 0 seconds keeps a place already saved (opening an episode again does
   *  not wipe how far it was watched). The oldest are dropped past EPS_MAX. */
  mergeEps(eps, id, position, duration) {
    const list = Array.isArray(eps) ? eps.filter((e) => Array.isArray(e) && e.length >= 3) : [];
    if (id === undefined || id === null || id === '') return list;
    const k = String(id), pos = Math.floor(Number(position) || 0), dur = Number.isFinite(Number(duration)) ? Math.floor(Number(duration)) : 0;
    const had = list.find((e) => String(e[0]) === k);
    if (pos <= 0 && had) return list;
    const out = list.filter((e) => String(e[0]) !== k);
    out.push([k, pos, dur]);
    return out.slice(-HistoryCore.EPS_MAX);
  },

  /** How far one episode of a series was watched, 0 to 100 (0: not started or not known). */
  epPct(row, id) {
    const src = (row && row.source) || {}, k = String(id);
    const e = Array.isArray(src.eps) && src.eps.find((x) => Array.isArray(x) && String(x[0]) === k);
    if (e && e[2] > 0) return Math.min(100, (e[1] / e[2]) * 100);
    if (String(src.streamId) === k && row.duration > 0) return Math.min(100, (row.position / row.duration) * 100);
    return 0;
  },

  episodeOrder(seasons) {
    const out = [];
    for (const s of Object.keys(seasons || {}).sort((a, b) => Number(a) - Number(b))) {
      const list = [...(seasons[s] || [])].sort((a, b) => Number(a.episode_num) - Number(b.episode_num));
      for (const ep of list) out.push({ season: s, ep });
    }
    return out;
  },
};

if (typeof module !== 'undefined' && module.exports) module.exports = HistoryCore;
