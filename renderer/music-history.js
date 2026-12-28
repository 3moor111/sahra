/* One listening history, with no limit: every song played in Sahra, on any device, and every song in the person's
 * own YouTube history, together (Music.libHistory in music.js draws it).
 *
 * In Sahra: a song has one row in the account's watch history (account.js, kept whole), at the last time it was
 * played. The short list music_history (user-docs.js) is the newest 50 only, and has to stay so: older versions of
 * Sahra on the person's other devices cut it to 50, and with a longer one that would read as "the rest was
 * deleted". So the history is both put together, and a song about to fall off the short list with no row of its own
 * (passed over at once, or played offline) is given one first: see settle.
 *
 * From YouTube: its History page, music only, read with the Google sign-in, a part at a time. It gives no dates;
 * YtSync.stamp tells which songs came in since the last read. Sahra's plays do not go there without youtube.com's
 * own sign-in (yt-history.js).
 * The pure parts run in node tests (test/music-history.test.js). */
const MusicHistory = (() => {
  const DAYS = 'sahra.ytMusic.days', WAIT = 'sahra.musicHistory.wait';
  const MUSIC = 'oggECgIIAQ%3D%3D'; // the "Music" choice of YouTube's History page
  const FRESH = 2 * 60000, SAFE = 20; // songs lower than this in the short list get their row
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
  const write = (key, v) => { try { if (v == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch {} };

  /* ---------- Sahra's side ---------- */
  const isSong = (h) => h?.kind === 'music' && !!h.source?.videoId;
  const songOf = (h) => ({ kind: 'song', videoId: h.source.videoId, title: h.source.title || h.title || '', artist: h.source.artist || '', album: h.source.album || '', duration: h.source.duration || '', art: h.source.art || '', at: Date.parse(h.updated_at) || 0 });
  /** The account's rows and the short list as one: each song once, where it was played last, newest first. */
  function join(rows, recent) {
    const out = new Map();
    for (const s of [...(rows || []).filter(isSong).map(songOf), ...(recent || [])]) {
      const had = out.get(s.videoId);
      if (!had) out.set(s.videoId, s);
      // The short list knows a song's length more often than its row does.
      else out.set(s.videoId, { ...had, duration: had.duration || s.duration || '', album: had.album || s.album || '', art: had.art || s.art || '', at: Math.max(had.at || 0, s.at || 0) });
    }
    return [...out.values()].sort((a, b) => (b.at || 0) - (a.at || 0));
  }
  const rowOf = (s) => ({ key: 'music:' + s.videoId, kind: 'music', title: s.title, position: 0, duration: null, updated_at: new Date(s.at || Date.now()).toISOString(),
    source: { kind: 'music', videoId: s.videoId, title: s.title, artist: s.artist || '', album: s.album || '', art: s.art || '', duration: s.duration || '' } });

  const doc = () => UserDocs.list('music_history');
  const rows = () => (typeof Account !== 'undefined' && Account.history) || [];
  let made = null;
  /** Every song played in Sahra, newest first: { videoId, title, artist, ..., at }. Made again only when something changed. */
  function songs() {
    const a = rows(), b = doc().items();
    if (!made || made.a !== a || made.b !== b) made = { a, b, list: join(a, b) };
    return made.list;
  }

  /** Songs of the short list that are about to fall off it and have no row, or may not have reached the account. */
  function loose(recent, have, online, safe = SAFE) {
    const at = new Map((have || []).filter(isSong).map((h) => [h.source.videoId, Date.parse(h.updated_at) || 0]));
    return recent.slice(safe).filter((s) => s.title && (!at.has(s.videoId) || (!online && at.get(s.videoId) <= (s.at || 0) + 600000)));
  }
  const waitKey = () => WAIT + '.' + (Account.user?.id || 'local');
  let settling = false;
  async function settle() {
    if (settling || typeof Account === 'undefined') return;
    const online = typeof navigator === 'undefined' || navigator.onLine !== false, key = waitKey();
    const wait = new Map((read(key) || []).map((s) => [s.videoId, s]));
    for (const s of loose(doc().items(), rows(), online)) wait.set(s.videoId, s);
    if (!wait.size) return;
    write(key, [...wait.values()]);
    if (!online) return;
    settling = true;
    try {
      const at = new Map(rows().filter(isSong).map((h) => [h.source.videoId, Date.parse(h.updated_at) || 0]));
      const add = [...wait.values()].filter((s) => !(at.get(s.videoId) > (s.at || 0) + 600000));
      if (!add.length || await Account.restoreHistory(add.map(rowOf))) write(key, null);
    } catch {} finally { settling = false; }
  }
  function record(track) {
    doc().add(track);
    settle();
  }

  /** Take songs off Sahra's history. Returns what puts them back. */
  async function remove(ids) {
    const drop = new Set(ids), gone = doc().items().filter((s) => drop.has(s.videoId));
    write(waitKey(), (read(waitKey()) || []).filter((s) => !drop.has(s.videoId)));
    const taken = await Account.removeHistory(rows().filter((h) => isSong(h) && drop.has(h.source.videoId)).map((h) => h.key));
    dropped([...drop].map((id) => 'music:' + id)); // those with no row of their own
    return async () => { await Account.restoreHistory(taken); for (const s of [...gone].reverse()) doc().add(s, s.at); };
  }
  /** Rows were taken off the watch history (Continue watching does it too): their songs leave the short list with them. */
  function dropped(keys) {
    const ids = new Set(keys.filter((k) => /^music:/.test(k)).map((k) => k.slice(6)));
    const list = doc(), left = list.items().filter((s) => !ids.has(s.videoId));
    if (left.length < list.items().length) list.save({ items: left });
  }

  /* ---------- YouTube's side ---------- */
  const yt = { live: false, list: [], more: '', readAt: 0 };
  let reading = null, run = {};
  const take = (h, have) => h.sections.flatMap((s) => s.items).filter((v) => v.kind === 'video' && !have.has(v.videoId) && have.add(v.videoId));
  const can = () => typeof YouTube !== 'undefined' && !!YouTube.status?.signedIn;
  /** The newest part of it. True when YouTube answered for the person. */
  function refresh() {
    if (!can()) return Promise.resolve(false);
    if (yt.readAt && Date.now() - yt.readAt < FRESH) return Promise.resolve(yt.live);
    return (reading ||= first().catch(() => yt.live).finally(() => { reading = null; }));
  }
  async function first() {
    const me = run, have = new Set();
    let j = await YouTube.web('browse', { browseId: 'FEhistory', params: MUSIC });
    if (me !== run) return false;
    if (!j?.sahraTv) return (yt.live = false); // another way of asking knows no "Music" choice
    let h = YTParse.history(j);
    const list = take(h, have);
    for (let i = 0; i < 2 && h.more; i++) {
      try { j = await YouTube.web('browse', { continuation: h.more }, { tv: true }); } catch { break; }
      if (me !== run) return false;
      h = YTParse.history(j);
      list.push(...take(h, have));
    }
    Object.assign(yt, { live: true, list, more: h.more, readAt: Date.now() });
    const ids = list.map((v) => v.videoId), old = read(DAYS), now = YtSync.stamp(ids, old);
    // Songs further down than this read keep the days they have.
    const days = { ...(old?.days || {}) };
    for (const id of ids) delete days[id];
    write(DAYS, { ...now, days: { ...days, ...now.days } });
    return true;
  }
  /** The part after what was read. True when there may be still more. */
  let going = null;
  function next() {
    if (!yt.more) return Promise.resolve(false);
    return (going ||= (async () => {
      const me = run, token = yt.more;
      let h;
      try { h = YTParse.history(await YouTube.web('browse', { continuation: token }, { tv: true })); } catch { return false; } // asked again at the next scroll
      if (me !== run || yt.more !== token) return !!yt.more;
      yt.list = [...yt.list, ...take(h, new Set(yt.list.map((v) => v.videoId)))];
      yt.more = h.more;
      return !!yt.more;
    })().finally(() => { going = null; }));
  }
  /** Take a song off YouTube's history. It cannot be put back. */
  async function forgetYt(v) {
    const token = v.menu?.items?.[0]?.token;
    if (!token) throw new Error('no menu');
    await YouTube.feedback(token);
    yt.list = yt.list.filter((x) => x.videoId !== v.videoId);
  }
  /** Another YouTube account, or none: nothing of the last one stays. */
  function reset() {
    run = {};
    reading = going = null;
    Object.assign(yt, { live: false, list: [], more: '', readAt: 0 });
    write(DAYS, null);
  }

  /** The two as one: { dated: [{ song, at, v?, yt }] newest first, undated: [{ song, v, yt }] in YouTube's order }.
   *  A song in both stands once, where it was played last. mine: Sahra's songs. list: YouTube's. days: from stamp. */
  function merge(mine, list, days, songFrom) {
    const there = new Map(list.map((v) => [v.videoId, v])), here = new Set(mine.map((s) => s.videoId));
    const dated = mine.map((song) => {
      const v = there.get(song.videoId), on = (v && days[song.videoId]) || 0;
      return on > (song.at || 0) + 60000 ? { song, at: on, v, yt: true, both: true } : { song, at: song.at || 0, v, yt: false };
    });
    const undated = [];
    for (const v of list) {
      if (here.has(v.videoId)) continue;
      const x = { song: songFrom(v), v, yt: true, at: days[v.videoId] || 0 };
      (x.at ? dated : undated).push(x);
    }
    return { dated: dated.sort((a, b) => b.at - a.at), undated };
  }
  const all = () => merge(songs(), yt.list, read(DAYS)?.days || {}, (v) => {
    const s = YouTube.songFrom(v);
    return { ...s, art: (s.art || '').replace(/\/(hq|sd)default\.jpg/, '/mqdefault.jpg') }; // the one with no black bars
  });

  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('online', () => setTimeout(settle, 5000)); // songs played offline

  const api = { songs, record, remove, dropped, settle, join, loose, rowOf, merge, all, yt, can, refresh, next, forgetYt, reset };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
