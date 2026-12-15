/* The pure part of offline music (renderer/offline.js): what is saved, which lists keep each song,
 * what a list sync adds and drops, and which songs smart downloads picks. No DOM, no files: it runs in
 * node tests (test/offline-core.test.js).
 *
 * Index shape (saved as index.json in Sahra's own offline folder):
 *   { v: 1,
 *     songs: { <videoId>: { s: song, refs: ['one' | <set key>], done, file, art, lyrics, bytes, q, ldb, dur, at } },
 *     sets:  { <key>: { kind, title, art, src, ids: [videoId], skip: [videoId], at, checkedAt } } }
 * A song stays on the device while any ref holds it: 'one' (saved by itself) or a saved list's key
 * ('liked', 'smart', 'pl:<Sahra playlist id>', 'yt:<YouTube playlist id>', 'al:<album browseId>'). */
const OfflineCore = (() => {
  const str = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : '');
  const ID = /^[\w-]{6,20}$/;

  function emptyIndex() { return { v: 1, songs: {}, sets: {} }; }

  /** A stored index, checked: anything that is not the right shape is left out. */
  function normalize(raw) {
    const idx = emptyIndex();
    if (!raw || typeof raw !== 'object') return idx;
    for (const [id, e] of Object.entries(raw.songs || {})) {
      if (!ID.test(id) || !e || typeof e !== 'object') continue;
      const s = songOf({ ...(e.s || {}), videoId: id });
      if (!s) continue;
      idx.songs[id] = {
        s, refs: Array.isArray(e.refs) ? [...new Set(e.refs.filter((r) => typeof r === 'string'))] : [],
        done: e.done === true, file: str(e.file, 90), art: str(e.art, 90), lyrics: e.lyrics === true,
        bytes: Number(e.bytes) || 0, q: str(e.q, 10), ldb: Number.isFinite(e.ldb) ? e.ldb : null, dur: Number(e.dur) || 0, at: Number(e.at) || 0,
      };
    }
    for (const [key, set] of Object.entries(raw.sets || {})) {
      if (!set || typeof set !== 'object' || !/^(liked|smart|pl:|yt:|al:)/.test(key)) continue;
      idx.sets[key] = {
        kind: str(set.kind, 10), title: str(set.title), art: str(set.art, 600), src: set.src && typeof set.src === 'object' ? set.src : null,
        ids: Array.isArray(set.ids) ? set.ids.filter((x) => ID.test(x)) : [], skip: Array.isArray(set.skip) ? set.skip.filter((x) => ID.test(x)) : [],
        at: Number(set.at) || 0, checkedAt: Number(set.checkedAt) || 0,
      };
    }
    return idx;
  }

  /** Only the fields a saved song needs. */
  function songOf(s) {
    if (!s || typeof s.videoId !== 'string' || !ID.test(s.videoId)) return null;
    const o = { videoId: s.videoId, title: str(s.title), artist: str(s.artist), album: str(s.album), duration: str(String(s.duration || ''), 12), art: str(s.art, 600) };
    if (s.artistId) o.artistId = str(s.artistId, 60);
    if (s.albumId) o.albumId = str(s.albumId, 60);
    return o;
  }

  /** Hold these songs with ref. Returns the ids that are new to the device (to download). */
  function addRefs(idx, songs, ref, now = Date.now()) {
    const fresh = [];
    for (const raw of songs) {
      const s = songOf(raw);
      if (!s) continue;
      let e = idx.songs[s.videoId];
      if (!e) {
        e = idx.songs[s.videoId] = { s, refs: [], done: false, file: '', art: '', lyrics: false, bytes: 0, q: '', ldb: null, dur: 0, at: now };
        fresh.push(s.videoId);
      } else if (!e.s.title && s.title) e.s = s;
      if (!e.refs.includes(ref)) e.refs.push(ref);
    }
    return fresh;
  }

  /** Let go of ref on these ids (all ids when none given). Returns the ids no ref holds any more (to delete). */
  function dropRef(idx, ref, ids) {
    const gone = [];
    for (const id of ids || Object.keys(idx.songs)) {
      const e = idx.songs[id];
      if (!e) continue;
      e.refs = e.refs.filter((r) => r !== ref);
      if (!e.refs.length) { delete idx.songs[id]; gone.push(id); }
    }
    return gone;
  }

  /** Remove one song from the device whatever holds it; a saved list keeps it out from then on. */
  function removeSong(idx, id) {
    const e = idx.songs[id];
    if (!e) return false;
    for (const r of e.refs) if (idx.sets[r] && !idx.sets[r].skip.includes(id)) idx.sets[r].skip.push(id);
    delete idx.songs[id];
    return true;
  }

  /** A saved list now holds `songs`: hold the new ones, let go of the ones that left it.
   * Returns { added, gone }: ids to download and ids to delete. */
  function syncSet(idx, key, meta, songs, now = Date.now()) {
    const set = idx.sets[key] ||= { kind: meta.kind || '', title: '', art: '', src: null, ids: [], skip: [], at: now, checkedAt: 0 };
    if (meta.title) set.title = str(meta.title);
    if (meta.art) set.art = str(meta.art, 600);
    if (meta.src) set.src = meta.src;
    const list = [];
    const seen = new Set();
    for (const raw of songs) { const s = songOf(raw); if (s && !seen.has(s.videoId)) { seen.add(s.videoId); list.push(s); } }
    const keep = list.filter((s) => !set.skip.includes(s.videoId));
    const now2 = new Set(keep.map((s) => s.videoId));
    const left = set.ids.filter((id) => !now2.has(id));
    set.ids = keep.map((s) => s.videoId);
    set.checkedAt = now;
    const added = addRefs(idx, keep, key, now);
    const gone = dropRef(idx, key, left);
    return { added, gone };
  }

  /** Let go of a whole saved list. Returns the ids to delete. */
  function dropSet(idx, key) {
    const set = idx.sets[key];
    if (!set) return [];
    delete idx.sets[key];
    return dropRef(idx, key);
  }

  /** Smart downloads: up to n songs from what you listen to, the way YouTube Music fills it: the songs you
   * play most, then the ones you played lately, then songs you liked, then songs like your favourites. */
  function smartPick({ top = [], history = [], liked = [], radio = [], disliked = [], n = 50 } = {}) {
    const out = [], seen = new Set(disliked);
    const take = (list) => { for (const s of list) { if (out.length >= n) return; const x = songOf(s); if (x && !seen.has(x.videoId)) { seen.add(x.videoId); out.push(x); } } };
    take(top.slice(0, Math.ceil(n * 0.5)));
    take(history.slice(0, Math.ceil(n * 0.3)));
    take(liked.slice(0, Math.ceil(n * 0.2)));
    take(radio);
    take(top); take(history); take(liked);
    return out;
  }

  /** What is saved and what is still on the way. */
  function counts(idx) {
    let done = 0, waiting = 0, bytes = 0;
    for (const e of Object.values(idx.songs)) { if (e.done) { done++; bytes += e.bytes; } else waiting++; }
    return { done, waiting, bytes };
  }

  /** How far a saved list is: songs saved out of its songs. */
  function setProgress(idx, key) {
    const set = idx.sets[key];
    if (!set) return null;
    const done = set.ids.filter((id) => idx.songs[id]?.done).length;
    return { done, total: set.ids.length };
  }

  /** The file extension for a stream's MIME type. */
  function extOf(mimeType) { const m = String(mimeType || ''); return /webm/i.test(m) ? 'webm' : /mpeg|mp3/i.test(m) ? 'mp3' : /ogg/i.test(m) ? 'ogg' : 'm4a'; }

  /** A bigger picture for a saved song (YouTube Music gives small ones in lists). */
  function bigArt(url) {
    if (typeof url !== 'string' || !/^https:\/\//.test(url)) return '';
    return url.replace(/=w\d+-h\d+(-[^/?#]*)?$/, '=w544-h544-l90-rj').replace(/\/(default|mqdefault|sddefault)\.jpg/, '/hqdefault.jpg');
  }

  function fmtBytes(n) {
    if (!(n > 0)) return '0 MB';
    if (n < 1024 ** 3) return (n / 1024 ** 2).toFixed(n < 10 * 1024 ** 2 ? 1 : 0) + ' MB';
    return (n / 1024 ** 3).toFixed(n < 10 * 1024 ** 3 ? 2 : 1) + ' GB';
  }

  const api = { emptyIndex, normalize, songOf, addRefs, dropRef, removeSong, syncSet, dropSet, smartPick, counts, setProgress, extOf, bigArt, fmtBytes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
