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

  /** The saved key of a YouTube video, whatever its player address says (a start second, player options);
   *  null for anything else. */
  ytKey(source) { return source && source.kind !== 'music' && source.yt && typeof source.yt === 'string' ? `yt:${source.yt}` : null; },

  /** Rows that stand for the same title share this: the YouTube video, the series key, or (older rows saved per episode)
   *  the series name read from the title on the same server. */
  groupKey(row) {
    const src = (row && row.source) || {};
    const sk = HistoryCore.ytKey(src) || HistoryCore.seriesKey(src);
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
    // The same rule as sameTitle, looked up instead of compared pair by pair: the history has no size limit.
    const out = [], groups = new Set(), names = new Set();
    for (const r of rows || []) {
      const src = (r && r.source) || {}, group = HistoryCore.groupKey(r);
      const name = src.kind === 'iptv' ? (src.seriesName || (HistoryCore.parseEpisodeTitle(r.title) || {}).name || '').toLowerCase() : '';
      const named = name && JSON.stringify([src.host, name]);
      if (groups.has(group) || (named && names.has(named))) continue;
      groups.add(group);
      if (named) names.add(named);
      out.push(r);
    }
    return out;
  },

  /** Watched to the end? The last minutes are usually credits, so it counts once what is left is no more
   *  than 6% of the length (at least 2 minutes, at most 7), or 95% is passed. */
  watchedTo(position, duration) {
    const pos = Number(position) || 0, dur = Number(duration) || 0;
    if (dur <= 0 || pos <= 0) return false;
    return pos / dur >= HistoryCore.FINISHED || dur - pos <= Math.min(420, Math.max(120, dur * 0.06));
  },

  isFinished(row) {
    if (!row) return false;
    // YouTube videos have no long credits and many are a few minutes long, where "the last 2 minutes" is half the video.
    if (HistoryCore.ytKey(row.source)) return row.duration > 0 && row.position / row.duration >= HistoryCore.FINISHED;
    return HistoryCore.watchedTo(row.position, row.duration);
  },

  /** The second a row carries on from: 0 when it was barely started or watched to its end. */
  resumeAt(row) { return row && row.position > 5 && !HistoryCore.isFinished(row) ? row.position : 0; },

  /** How much of a row's title was watched, 0 to 1 (0: its length is not known). */
  progress(row) {
    if (!row || !(row.duration > 0)) return 0;
    return HistoryCore.isFinished(row) ? 1 : Math.min(1, Math.max(0, row.position / row.duration));
  },

  /** The newest row of each YouTube video, by video id (rows are newest first). Earlier versions also saved a
   *  row at 0 seconds just for opening the video again: a row with a real place wins over it. */
  ytPlaces(rows) {
    const out = new Map();
    for (const r of rows || []) {
      if (!r || !HistoryCore.ytKey(r.source)) continue;
      const had = out.get(r.source.yt);
      if (!had || (!(had.position > 5) && r.position > 5)) out.set(r.source.yt, r);
    }
    return out;
  },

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
    // 'lib' rows were saved by the Streaming section of 1.3.0 to 1.4.0, which is gone: nothing can open them.
    // A video finished now may have an older, half-watched row from an earlier version: only its newest row counts.
    const yt = HistoryCore.ytPlaces(rows);
    return HistoryCore.dedupe((rows || []).filter((h) => h && h.title && h.source?.platform !== 'lib' && !HistoryCore.isFinished(h) && (!HistoryCore.ytKey(h.source) || yt.get(h.source.yt) === h)))
      // Songs have their own chip: "All" is for films, series and videos, so songs don't crowd them out.
      .filter((h) => cat === 'all' ? HistoryCore.category(h) !== 'music' : HistoryCore.category(h) === cat);
  },

  /** Titles to base suggestions on: IPTV films and series watched lately (finished ones count too),
   *  newest first, one per title, live channels left out. → [{ kind: 'movies' | 'series', title, weight }]
   *  weight says how much each counts: newer counts more, and so does watching it through or several
   *  episodes; a film left after a few minutes counts little (it probably wasn't liked). */
  suggestSeeds(rows, max = 4) {
    const out = [];
    for (const r of HistoryCore.dedupe((rows || []).filter((h) => h && h.title))) {
      const src = r.source || {};
      if (r.kind !== 'iptv' || src.live || src.streamType === 'live') continue;
      const series = src.streamType === 'episode' || src.streamType === 'series';
      const name = series ? (src.seriesName || (HistoryCore.parseEpisodeTitle(r.title) || {}).name || src.title || r.title) : (src.title || r.title);
      const title = HistoryCore.cleanName(name);
      if (!title || out.some((o) => o.title.toLowerCase() === title.toLowerCase())) continue;
      const pos = Number(r.position) || 0, dur = Number(r.duration) || 0;
      const eps = Array.isArray(src.eps) ? src.eps.length : 0;
      let weight = Math.pow(0.8, out.length);
      if (series && eps > 1) weight *= 1 + Math.min(eps, 10) / 10;
      else if (dur && pos / dur >= 0.5) weight *= 1.2;
      else if (!series && dur && pos / dur < 0.1 && pos < 600) weight *= 0.35;
      out.push({ kind: series ? 'series' : 'movies', title, weight: Math.round(weight * 1000) / 1000 });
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

  /** Every episode place known for a series: its row's own list, its row's current episode, and rows saved
   *  one per episode by older versions (still in history). → Map id → [position, duration] */
  seriesPlaces(rows, row) {
    const out = new Map(), src = (row && row.source) || {};
    if (!row) return out;
    const add = (id, pos, dur) => { const k = String(id); if (id == null || id === '' || out.has(k)) return; out.set(k, [Number(pos) || 0, Number(dur) || 0]); };
    if (Array.isArray(src.eps)) for (const e of [...src.eps].reverse()) if (Array.isArray(e)) add(e[0], e[1], e[2]);
    if (src.streamId != null) add(src.streamId, row.position, row.duration);
    for (const r of rows || []) {
      if (!r || r === row || !r.source || r.source.streamId == null || !HistoryCore.sameTitle(r, row)) continue;
      add(r.source.streamId, r.position, r.duration);
      if (Array.isArray(r.source.eps)) for (const e of r.source.eps) if (Array.isArray(e)) add(e[0], e[1], e[2]);
    }
    return out;
  },

  /** What each episode of a series shows: Map id → { pct: 0..100, watched, guessed }.
   *  order: the episodes in watching order ([{ ep }] from episodeOrder). Episodes before the current one
   *  that have no place saved count as watched when no earlier episode has a place at all: that history is
   *  from before each episode's place was saved (someone on episode 5 watched 1 to 4). */
  episodeMarks(rows, row, order) {
    const places = HistoryCore.seriesPlaces(rows, row), out = new Map();
    for (const [k, [pos, dur]] of places) {
      const watched = HistoryCore.watchedTo(pos, dur);
      out.set(k, { pct: watched ? 100 : dur > 0 ? Math.min(100, (pos / dur) * 100) : 0, watched, guessed: false });
    }
    const ids = (order || []).map((o) => String((o.ep || o).id));
    const cur = ids.indexOf(String(((row && row.source) || {}).streamId));
    if (cur > 0 && !ids.slice(0, cur).some((id) => places.has(id))) {
      for (const id of ids.slice(0, cur)) out.set(id, { pct: 100, watched: true, guessed: true });
    }
    return out;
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
