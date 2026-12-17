/* Sahra's own music library: liked and disliked songs, playlists, saved albums and followed
 * artists. Liking a song or making a playlist on YouTube itself would need a wider Google sign-in,
 * so these live in Sahra: on this device, and on the Sahra account when signed in (table
 * music_library, supabase/migration-2026-12-music-library.sql), so they show on every device.
 * When that table is not there yet, everything still works on the device.
 *
 * Store shape (localStorage 'sahra.musicLib.v1'):
 *   { liked: [song + at], disliked: [videoId], playlists: [{ id, name, songs: [song], createdAt }],
 *     albums: [{ browseId, title, subtitle, art, at }], artists: [{ browseId, title, art, at }] }
 * A song is { videoId, title, artist, album, duration, art, artistId?, albumId? }.
 *
 * Also here, kept on this device only: listening stats (MusicStats) and recent searches.
 * The pure parts (store, merge, sync, stats) run in node tests with a fake storage. */
const MusicLib = (() => {
  const SC = () => (typeof SyncCore !== 'undefined' ? SyncCore : require('./sync-core.js'));
  const KEY = 'sahra.musicLib.v1';
  const MAX_SONGS = 5000;
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  const str = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : '');

  /** Only the fields a song needs, so a list never carries YouTube's whole answer. */
  function songOf(s) {
    if (!s || typeof s.videoId !== 'string' || !s.videoId) return null;
    const o = { videoId: s.videoId.slice(0, 40), title: str(s.title), artist: str(s.artist), album: str(s.album), duration: str(s.duration, 12), art: str(s.art, 600) };
    if (s.artistId) o.artistId = str(s.artistId, 60);
    if (s.albumId) o.albumId = str(s.albumId, 60);
    if (s.item) o.item = str(s.item, 120); // its entry in a playlist kept on YouTube (music-yt.js)
    return o;
  }
  /** A song added to a playlist here: not on YouTube in that playlist yet, whichever list it came from. */
  function fresh(s) { const o = songOf(s); if (o) delete o.item; return o; }
  function itemOf(it) {
    if (!it || typeof it.browseId !== 'string' || !it.browseId) return null;
    return { browseId: it.browseId.slice(0, 80), title: str(it.title), subtitle: str(it.subtitle), art: str(it.art, 600), at: Number(it.at) || Date.now() };
  }

  function normalize(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const seen = new Set();
    const liked = [];
    for (const s of Array.isArray(src.liked) ? src.liked : []) {
      const o = songOf(s);
      if (!o || seen.has(o.videoId)) continue;
      seen.add(o.videoId);
      const l = { ...o, at: Number(s.at) || Date.now() };
      delete l.item;
      if (s.yt) l.yt = str(s.yt, 60); // liked on this YouTube account too (music-yt.js)
      liked.push(l);
    }
    const disliked = [...new Set((Array.isArray(src.disliked) ? src.disliked : []).filter((v) => typeof v === 'string' && v && !seen.has(v)))].slice(0, MAX_SONGS);
    const playlists = [];
    const pids = new Set();
    for (const p of Array.isArray(src.playlists) ? src.playlists : []) {
      if (!p || typeof p.name !== 'string' || !p.name.trim()) continue;
      const id = str(p.id, 40) || uid();
      if (pids.has(id)) continue;
      pids.add(id);
      const songs = (Array.isArray(p.songs) ? p.songs : []).map(songOf).filter(Boolean).slice(0, MAX_SONGS);
      const o = { id, name: p.name.trim().slice(0, 80), songs, createdAt: Number(p.createdAt) || Date.now() };
      if (p.yt) o.yt = str(p.yt, 60); // the same playlist on YouTube (music-yt.js)
      playlists.push(o);
    }
    const uniq = (list) => { const ids = new Set(); return (Array.isArray(list) ? list : []).map(itemOf).filter((x) => x && !ids.has(x.browseId) && ids.add(x.browseId)); };
    const out = { liked: liked.slice(0, MAX_SONGS), disliked, playlists, albums: uniq(src.albums), artists: uniq(src.artists) };
    // The YouTube account this library is kept in step with, and whether Sahra's older likes and playlists
    // are still being copied there (music-yt.js).
    if (src.yt) out.yt = str(src.yt, 60);
    if (src.ytMove) out.ytMove = 1;
    return out;
  }

  /** Union of two libraries (the first time a device meets the account). `a` wins where both have it. */
  function merge(a, b) {
    const A = normalize(a), B = normalize(b);
    const liked = [...A.liked];
    const have = new Set(liked.map((s) => s.videoId));
    for (const s of B.liked) if (!have.has(s.videoId)) { have.add(s.videoId); liked.push(s); }
    liked.sort((x, y) => y.at - x.at);
    const playlists = A.playlists.map((p) => ({ ...p, songs: [...p.songs] }));
    for (const p of B.playlists) {
      const same = playlists.find((q) => q.id === p.id || (q.yt && q.yt === p.yt) || (!(q.yt && p.yt) && q.name.toLowerCase() === p.name.toLowerCase()));
      if (!same) { playlists.push(p); continue; }
      if (!same.yt && p.yt) same.yt = p.yt;
      const ids = new Set(same.songs.map((s) => s.videoId));
      for (const s of p.songs) if (!ids.has(s.videoId)) { ids.add(s.videoId); same.songs.push(s); }
    }
    return normalize({ liked, disliked: [...A.disliked, ...B.disliked], playlists, albums: [...A.albums, ...B.albums], artists: [...A.artists, ...B.artists], yt: A.yt || B.yt, ytMove: A.ytMove || B.ytMove });
  }

  const same = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

  function createStore(storage, onChange) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    let cache = null;
    function load() {
      if (cache) return cache;
      try { cache = normalize(JSON.parse(store.getItem(KEY) || 'null')); } catch { cache = normalize(null); }
      return cache;
    }
    function save(state, { quiet } = {}) {
      cache = normalize(state);
      try { store.setItem(KEY, JSON.stringify(cache)); } catch {}
      if (!quiet && onChange) { try { onChange(cache); } catch {} }
      return cache;
    }
    const edit = (fn) => { const s = JSON.parse(JSON.stringify(load())); const out = fn(s); save(s); return out; };
    const pl = (s, id) => s.playlists.find((p) => p.id === id);
    return {
      KEY, load, save,
      clear() { cache = null; try { store.removeItem(KEY); } catch {} },
      isLiked: (id) => load().liked.some((s) => s.videoId === id),
      isDisliked: (id) => load().disliked.includes(id),
      /** Like or unlike. Returns true when the song is liked now. */
      setLiked(song, on) {
        const o = songOf(song);
        if (!o) return false;
        return edit((s) => {
          s.liked = s.liked.filter((x) => x.videoId !== o.videoId);
          if (on) { s.liked.unshift({ ...o, at: Date.now() }); s.disliked = s.disliked.filter((v) => v !== o.videoId); }
          return !!on;
        });
      },
      setDisliked(song, on) {
        const id = song?.videoId;
        if (!id) return false;
        return edit((s) => {
          s.disliked = s.disliked.filter((v) => v !== id);
          if (on) { s.disliked.unshift(id); s.liked = s.liked.filter((x) => x.videoId !== id); }
          return !!on;
        });
      },
      playlist: (id) => pl(load(), id) || null,
      createPlaylist(name, songs = []) {
        const n = String(name || '').trim().slice(0, 80);
        if (!n) return null;
        return edit((s) => {
          const ids = new Set();
          const p = { id: uid(), name: n, songs: songs.map(fresh).filter((x) => x && !ids.has(x.videoId) && ids.add(x.videoId)), createdAt: Date.now() };
          s.playlists.unshift(p);
          return p;
        });
      },
      renamePlaylist(id, name) {
        const n = String(name || '').trim().slice(0, 80);
        if (!n) return null;
        return edit((s) => { const p = pl(s, id); if (p) p.name = n; return p || null; });
      },
      deletePlaylist(id) { return edit((s) => { const p = pl(s, id); s.playlists = s.playlists.filter((x) => x.id !== id); return p || null; }); },
      /** Add songs at the top, newest first, in the order given (a song already there is skipped). Returns how many were added. */
      addToPlaylist(id, songs) {
        return edit((s) => {
          const p = pl(s, id);
          if (!p) return 0;
          const ids = new Set(p.songs.map((x) => x.videoId));
          const added = [];
          for (const song of songs) { const o = fresh(song); if (o && !ids.has(o.videoId)) { ids.add(o.videoId); added.push(o); } }
          p.songs.unshift(...added);
          return added.length;
        });
      },
      removeFromPlaylist(id, index) {
        return edit((s) => { const p = pl(s, id); return p ? p.songs.splice(index, 1)[0] || null : null; });
      },
      moveInPlaylist(id, from, to) {
        return edit((s) => {
          const p = pl(s, id);
          if (!p || from === to || from < 0 || from >= p.songs.length) return false;
          const [x] = p.songs.splice(from, 1);
          p.songs.splice(Math.max(0, Math.min(p.songs.length, to)), 0, x);
          return true;
        });
      },
      isSaved: (kind, browseId) => load()[kind].some((x) => x.browseId === browseId),
      /** kind: 'albums' or 'artists'. Returns true when it is saved now. */
      setSaved(kind, item, on) {
        const o = itemOf({ ...item, at: Date.now() });
        if (!o || !['albums', 'artists'].includes(kind)) return false;
        return edit((s) => { s[kind] = s[kind].filter((x) => x.browseId !== o.browseId); if (on) s[kind].unshift(o); return !!on; });
      },
    };
  }

  /** Three-way merge (sync-core.js): what this device changed since the account copy it last saw, and
   * what the other devices changed, both kept. With no base (the first meeting) the two are joined. */
  function merge3(base, mine, theirs) {
    if (!base) return merge(theirs || null, mine);
    const B = normalize(base), M = normalize(mine), T = normalize(theirs);
    const { mergeList, mergeValue } = SC();
    const songPick = (m, t, b) => {
      const o = { ...(b && !sameJson(m, b) && sameJson(t, b) ? m : t) };
      for (const f of ['yt', 'item']) { const v = mergeValue(b ? b[f] : undefined, m[f], t[f]) || m[f] || t[f]; if (v) o[f] = v; else delete o[f]; }
      return o;
    };
    const liked = mergeList(B.liked, M.liked, T.liked, (s) => s.videoId, { pick: songPick, sort: (x, y) => (y.at || 0) - (x.at || 0) });
    const disliked = mergeList(B.disliked, M.disliked, T.disliked, (v) => v);
    const bp = new Map(B.playlists.map((p) => [p.id, p]));
    const playlists = mergeList(B.playlists, M.playlists, T.playlists, (p) => p.id, {
      pick: (m, t) => {
        const b = bp.get(m.id);
        const o = { id: m.id, name: mergeValue(b ? b.name : undefined, m.name, t.name), createdAt: Math.min(m.createdAt || Infinity, t.createdAt || Infinity) || Date.now(),
          songs: mergeList(b ? b.songs : [], m.songs, t.songs, (x) => x.videoId, { pick: songPick }) };
        const yt = mergeValue(b ? b.yt : undefined, m.yt, t.yt) || m.yt || t.yt;
        if (yt) o.yt = yt;
        return o;
      },
    });
    const items = (k) => mergeList(B[k], M[k], T[k], (x) => x.browseId);
    const out = { liked, disliked: disliked.filter((v) => !liked.some((s) => s.videoId === v)), playlists, albums: items('albums'), artists: items('artists') };
    const yt = mergeValue(B.yt, M.yt, T.yt);
    if (yt) out.yt = yt;
    if (mergeValue(B.ytMove, M.ytMove, T.ytMove)) out.ytMove = 1;
    return normalize(out);
  }
  const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /** The library on every device of the account (sync-core.js). */
  function createSync({ store, remote, userId, storage, delayMs = 1200 }) {
    return SC().createSync({ name: 'musicLib', store, normalize, merge3, remote, userId, storage, delayMs });
  }

  /* ---------- Listening stats (this device) ----------
   * { months: { 'YYYY-MM': { sec, plays, songs: { videoId: { n, sec, title, artist, art } }, artists: { name: { n, sec } } } } } */
  const STATS_KEY = 'sahra.musicStats.v1';
  function monthOf(ms) { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  function createStats(storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const load = () => { try { const s = JSON.parse(store.getItem(STATS_KEY) || 'null'); return s && typeof s.months === 'object' ? s : { months: {} }; } catch { return { months: {} }; } };
    const save = (s) => {
      const keys = Object.keys(s.months).sort();
      while (keys.length > 13) delete s.months[keys.shift()]; // a year and a month is enough
      try { store.setItem(STATS_KEY, JSON.stringify(s)); } catch {}
    };
    const month = (s, now) => (s.months[monthOf(now)] ||= { sec: 0, plays: 0, songs: {}, artists: {} });
    return {
      load,
      /** A song started playing. */
      play(song, now = Date.now()) {
        if (!song?.videoId) return;
        const s = load(), m = month(s, now);
        m.plays++;
        const e = (m.songs[song.videoId] ||= { n: 0, sec: 0, title: str(song.title), artist: str(song.artist), art: str(song.art, 600) });
        e.n++;
        if (song.artist) (m.artists[str(song.artist)] ||= { n: 0, sec: 0 }).n++;
        const ids = Object.keys(m.songs);
        if (ids.length > 400) { ids.sort((a, b) => m.songs[a].sec - m.songs[b].sec); for (const k of ids.slice(0, ids.length - 400)) delete m.songs[k]; }
        save(s);
      },
      /** Seconds listened to a song (added in small steps while it plays). */
      listen(song, sec, now = Date.now()) {
        if (!song?.videoId || !(sec > 0)) return;
        const s = load(), m = month(s, now);
        m.sec += sec;
        const e = (m.songs[song.videoId] ||= { n: 0, sec: 0, title: str(song.title), artist: str(song.artist), art: str(song.art, 600) });
        e.sec += sec;
        if (song.artist) (m.artists[str(song.artist)] ||= { n: 0, sec: 0 }).sec += sec;
        save(s);
      },
      /** Totals for the months given ('YYYY-MM'), or every month kept. */
      summary(months) {
        const s = load();
        const keys = months || Object.keys(s.months);
        const out = { sec: 0, plays: 0, songs: {}, artists: {} };
        for (const k of keys) {
          const m = s.months[k];
          if (!m) continue;
          out.sec += m.sec; out.plays += m.plays;
          for (const [id, e] of Object.entries(m.songs)) { const o = (out.songs[id] ||= { ...e, n: 0, sec: 0, videoId: id }); o.n += e.n; o.sec += e.sec; }
          for (const [name, e] of Object.entries(m.artists)) { const o = (out.artists[name] ||= { name, n: 0, sec: 0 }); o.n += e.n; o.sec += e.sec; }
        }
        const rank = (a, b) => (b.sec - a.sec) || (b.n - a.n);
        return { sec: out.sec, plays: out.plays, songs: Object.values(out.songs).sort(rank), artists: Object.values(out.artists).sort(rank) };
      },
      monthOf,
    };
  }

  /* ---------- Recent searches (this device) ---------- */
  const RECENT_KEY = 'sahra.musicRecent.v1';
  function createRecent(storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const load = () => { try { const l = JSON.parse(store.getItem(RECENT_KEY) || '[]'); return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : []; } catch { return []; } };
    const save = (l) => { try { store.setItem(RECENT_KEY, JSON.stringify(l)); } catch {} };
    return {
      load,
      add(q) { q = String(q || '').trim(); if (q.length < 2) return; save([q, ...load().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 12)); },
      remove(q) { save(load().filter((x) => x !== q)); },
      clear() { save([]); },
    };
  }

  /** Fisher-Yates, on a copy. */
  function shuffled(list, rnd = Math.random) {
    const s = list.slice();
    for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; }
    return s;
  }

  /** What a spoken sentence asks for: { action } for the player's buttons, or { query } to find and play.
   * English and Arabic (Egyptian and standard). */
  function voiceCommand(text) {
    const s = String(text || '').trim().toLowerCase().replace(/[.!؟?,،]+$/g, '').trim();
    const is = (...words) => words.some((w) => s === w);
    if (is('next', 'next song', 'skip', 'التالي', 'اللي بعده', 'اللي بعدها', 'الاغنيه اللي بعدها', 'الأغنية اللي بعدها', 'بعده', 'بعدها', 'غير', 'غيرها')) return { action: 'next' };
    if (is('previous', 'previous song', 'back', 'go back', 'السابق', 'اللي قبله', 'اللي قبلها', 'ارجع', 'رجع', 'الاغنيه اللي قبلها', 'الأغنية اللي قبلها')) return { action: 'prev' };
    if (is('pause', 'stop', 'stop music', 'وقف', 'وقفها', 'استوب', 'اقف', 'إيقاف', 'ايقاف', 'وقف الاغنيه', 'وقف الأغنية')) return { action: 'pause' };
    if (is('play', 'resume', 'continue', 'كمل', 'كملها', 'شغل', 'شغلها', 'تشغيل', 'كمل الاغنيه', 'كمل الأغنية')) return { action: 'resume' };
    if (is('like', 'like this', 'like this song', 'عجبتني', 'لايك', 'حبيتها')) return { action: 'like' };
    if (is('shuffle', 'shuffle on', 'عشوائي', 'شفل')) return { action: 'shuffle' };
    const m = s.match(/^(?:play|put on|listen to|شغلي|شغل لي|شغللي|شغل|شغّل|سمعني|اسمع|عايز اسمع|عاوز اسمع|حط)\s+(.+)$/);
    return { query: (m ? m[1] : s).trim() };
  }

  /** Several radios mixed into one list: one song from each in turn, each song once. */
  function interleave(lists) {
    const out = [], seen = new Set();
    const ls = (lists || []).map((l) => (Array.isArray(l) ? l : []));
    const longest = Math.max(0, ...ls.map((l) => l.length));
    for (let i = 0; i < longest; i++) {
      for (const l of ls) {
        const x = l[i];
        if (x?.videoId && !seen.has(x.videoId)) { seen.add(x.videoId); out.push(x); }
      }
    }
    return out;
  }

  const api = { KEY, uid, songOf, normalize, merge, merge3, createStore, createSync, createStats, createRecent, shuffled, monthOf, interleave, voiceCommand };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
