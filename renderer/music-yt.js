/* Sahra's music library kept on the person's own YouTube account.
 *
 * With a YouTube sign-in that may make changes (the full "youtube" scope, from 1.0.9 on), a like, a
 * dislike and every playlist change in Sahra is made on YouTube too, so it shows in YouTube Music and
 * YouTube on every device; and what was liked or changed there shows in Sahra. Sahra's own library
 * (music-lib.js) stays the working copy that the screens, downloads and the car read, so everything
 * still works with no internet: it carries the links to YouTube (a liked song's `yt`, a playlist's
 * `yt`, a playlist song's `item`), and changes wait in a list on this device until YouTube takes them.
 *
 * The first time a library meets a YouTube account, the likes and playlists made in Sahra before are
 * copied there (`ytMove`). A different account later is a fresh start: nothing is copied or removed.
 *
 * YouTube allows each app about 10,000 "units" a day: a read costs 1, a like or a playlist change 50.
 * When that runs out Sahra waits a few hours and carries on where it stopped.
 *
 * The core below takes the library store and a small YouTube interface, so it runs in node tests. */
const MusicYT = (() => {
  const OUTBOX = 'sahra.ytOutbox.v1';
  const STATE = 'sahra.ytState.v1';
  const RECENT_MS = 15 * 60000; // YouTube's lists can lag a little behind a change just made
  const PAUSE_MS = 3 * 3600e3; // after the daily limit
  const FULL_MS = 5 * 60000; // a whole read of YouTube at most this often (unless forced)

  /** "[quota] …" → 'quota'. Errors cross from the main process as text with the kind in front. */
  const kindOf = (e) => { const m = /\[(scope|quota|gone)\]/.exec(String(e?.message || e || '')); return (e && e.code) || (m ? m[1] : ''); };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const lower = (s) => String(s || '').trim().toLowerCase();

  /**
   * store: MusicLib store. api: {
   *   account() → channel id ('' when not signed in with changes allowed),
   *   rate(videoId, 'like'|'dislike'|'none'), ratings([ids]) → { id: rating },
   *   liked() → { songs, complete }, playlists() → { lists: [{ id, title }], complete },
   *   items(playlistId) → { items: [{ item, song }], complete },
   *   createPlaylist(title) → id, renamePlaylist(id, title), deletePlaylist(id),
   *   insert(playlistId, videoId, position) → item id, deleteItem(item), moveItem(item, playlistId, videoId, position) }
   * storage: this device's storage for the waiting changes. onChanged(): the library changed from YouTube.
   */
  function create({ store, api, storage, now = () => Date.now(), uid, onChanged, onStop }) {
    const flags = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const newId = uid || (() => now().toString(36) + Math.random().toString(36).slice(2, 8));
    const read = (k, d) => { try { const v = JSON.parse(flags.getItem(k) || 'null'); return v == null ? d : v; } catch { return d; } };
    const write = (k, v) => { try { flags.setItem(k, JSON.stringify(v)); } catch {} };
    const outbox = () => { const o = read(OUTBOX, []); return Array.isArray(o) ? o : []; };
    const state = () => { const s = read(STATE, {}); return s && typeof s === 'object' ? s : {}; };
    const setState = (fn) => { const s = state(); fn(s); write(STATE, s); return s; };
    const edit = (fn) => { const s = clone(store.load()); const out = fn(s); store.save(s); return out; };
    const recent = () => {
      const r = state().recent || {};
      for (const k of Object.keys(r)) if (now() - (r[k].at || 0) > RECENT_MS) delete r[k];
      return r;
    };
    const remember = (key, v) => setState((s) => { s.recent = { ...recent(), [key]: { ...v, at: now() } }; });
    let seq = 0;

    // ---------- Changes made in Sahra, waiting for YouTube ----------
    /** Queue a change. A newer change of the same thing replaces the older one. Only for a library tied to an account. */
    function queue(op, kick = true) {
      if (!store.load().yt) return false;
      const key = op.op + ':' + (op.id || op.pid || op.item || op.yt || '') + (op.op === 'move' ? ':' + op.videoId : '');
      const list = outbox().filter((o) => o.key !== key);
      list.push({ ...op, key, n: now() + '.' + seq++ });
      write(OUTBOX, list);
      if (kick) scheduleOps();
      return true;
    }
    let opsTimer = null;
    function scheduleOps(ms = 700) { clearTimeout(opsTimer); opsTimer = setTimeout(() => { flush().catch(() => {}); }, ms); }

    function stop(kind, e) {
      if (kind === 'quota') setState((s) => { s.pausedUntil = now() + PAUSE_MS; });
      if (kind === 'scope') setState((s) => { s.needScope = true; });
      setState((s) => { s.lastError = kind || 'network'; s.lastErrorAt = now(); });
      try { onStop && onStop(kind || 'network', e); } catch {}
    }

    async function doOp(op, acct) {
      const lib = store.load();
      if (op.op === 'rate') {
        await api.rate(op.id, op.rating);
        if (op.rating === 'like') edit((s) => { const x = s.liked.find((y) => y.videoId === op.id); if (x) x.yt = acct; });
        return;
      }
      if (op.op === 'del') return api.deleteItem(op.item);
      if (op.op === 'delPl') return api.deletePlaylist(op.yt);
      const p = lib.playlists.find((x) => x.id === op.pid);
      if (!p) return;
      if (op.op === 'rename') { if (p.yt) await api.renamePlaylist(p.yt, p.name); return; }
      if (op.op === 'move') {
        const i = p.songs.findIndex((x) => x.videoId === op.videoId);
        if (p.yt && i >= 0 && p.songs[i].item) await api.moveItem(p.songs[i].item, p.yt, op.videoId, p.songs.slice(0, i).filter((x) => x.item && x.item !== 'none').length); // YouTube counts only its own songs
        return;
      }
      if (op.op === 'push') {
        let yt = p.yt;
        if (!yt) {
          yt = await api.createPlaylist(p.name);
          remember('p:' + yt, {});
          edit((s) => { const q = s.playlists.find((x) => x.id === p.id); if (q) q.yt = yt; });
        }
        // Each song that YouTube doesn't have yet, in order.
        for (;;) {
          const q = store.load().playlists.find((x) => x.id === p.id);
          if (!q || q.yt !== yt) return;
          const at = q.songs.findIndex((x) => !x.item);
          if (at < 0) return;
          const song = q.songs[at];
          let item = '';
          try { item = await api.insert(yt, song.videoId, at); } catch (e) {
            if (kindOf(e) !== 'gone') throw e;
            // The playlist itself was removed on YouTube: it becomes Sahra's own again and is made anew.
            if (/playlist/i.test(String(e?.message || ''))) { edit((s) => { const r = s.playlists.find((x) => x.id === p.id); if (r) { delete r.yt; r.songs.forEach((x) => { delete x.item; }); } }); return doOp(op, acct); }
            item = ''; // a song YouTube no longer has: left out on YouTube, kept in Sahra
          }
          edit((s) => {
            const r = s.playlists.find((x) => x.id === p.id);
            const t = r && r.songs.find((x) => x.videoId === song.videoId && !x.item);
            if (t) { if (item) t.item = item; else t.item = 'none'; }
          });
        }
      }
    }

    let flushing = null;
    /** Send the waiting changes, oldest first. Resolves true when none is left. */
    function flush() {
      if (flushing) return flushing;
      flushing = (async () => {
        const acct = await api.account();
        if (!acct || store.load().yt !== acct) return false;
        if ((state().pausedUntil || 0) > now()) return false;
        for (;;) {
          const op = outbox()[0];
          if (!op) break;
          try { await doOp(op, acct); } catch (e) {
            const k = kindOf(e);
            if (k !== 'gone') { stop(k, e); return false; }
          }
          write(OUTBOX, outbox().filter((o) => o.n !== op.n));
        }
        setState((s) => { delete s.lastError; delete s.needScope; });
        return true;
      })().finally(() => { flushing = null; });
      return flushing;
    }

    // ---------- Bringing YouTube's side in ----------
    async function readYouTube() {
      const L = await api.liked();
      const P = await api.playlists();
      const lists = [];
      for (const yp of (P.lists || []).slice(0, 60)) {
        const it = await api.items(yp.id);
        lists.push({ id: yp.id, title: yp.title, items: it.items || [], complete: it.complete !== false });
      }
      return { L, P, lists };
    }

    async function likesFrom(L, acct) {
      const rec = recent();
      const ids = new Set((L.songs || []).map((x) => x.videoId));
      // Liked here and on YouTube before, missing from YouTube's list now: ask YouTube what it is now.
      const lib = store.load();
      const ask = lib.liked.filter((x) => x.yt === acct && !ids.has(x.videoId) && !(rec['r:' + x.videoId]?.rating === 'like')).map((x) => x.videoId).slice(0, 200);
      let ratings = {};
      if (ask.length) ratings = (await api.ratings(ask)) || {};
      let changed = false;
      edit((s) => {
        const have = new Map(s.liked.map((x) => [x.videoId, x]));
        const t = now();
        (L.songs || []).forEach((y, i) => {
          const r = rec['r:' + y.videoId];
          if (r && r.rating !== 'like') return; // unliked or disliked here a moment ago
          const x = have.get(y.videoId);
          if (x) { if (x.yt !== acct) { x.yt = acct; changed = true; } return; }
          s.disliked = s.disliked.filter((v) => v !== y.videoId);
          const n = { ...y, at: t - i - 1, yt: acct };
          s.liked.push(n);
          have.set(y.videoId, n);
          changed = true;
        });
        for (const [id, rating] of Object.entries(ratings)) {
          if (rating === 'like') continue;
          const before = s.liked.length;
          s.liked = s.liked.filter((x) => x.videoId !== id);
          if (s.liked.length !== before) changed = true;
          if (rating === 'dislike' && !s.disliked.includes(id)) { s.disliked.unshift(id); changed = true; }
        }
        s.liked.sort((a, b) => b.at - a.at);
      });
      return changed;
    }

    function playlistsFrom(P, lists) {
      const rec = recent();
      let changed = false;
      const pushes = [];
      const before = JSON.stringify(store.load().playlists);
      edit((s) => {
        const seen = new Set();
        for (const yp of lists) {
          let p = s.playlists.find((x) => x.yt === yp.id);
          if (!p) {
            // A playlist of the same name made in Sahra and not on YouTube yet becomes that one.
            p = s.playlists.find((x) => !x.yt && !seen.has(x.id) && lower(x.name) === lower(yp.title));
            if (p) pushes.push(p.id);
          }
          if (!p) { p = { id: newId(), name: yp.title || 'Playlist', songs: [], createdAt: now() }; s.playlists.push(p); }
          p.yt = yp.id;
          seen.add(p.id);
          if (yp.title) p.name = String(yp.title).slice(0, 80);
          const local = new Map();
          for (const x of p.songs) { if (!local.has(x.videoId)) local.set(x.videoId, []); local.get(x.videoId).push(x); }
          const out = yp.items.map((it) => {
            const mine = (local.get(it.song.videoId) || []).shift();
            return { ...(mine || it.song), item: it.item };
          });
          const onYT = new Set(yp.items.map((it) => it.song.videoId));
          // Songs YouTube doesn't have yet stay (they are on their way); songs removed on YouTube go,
          // unless YouTube's list of this playlist was cut short.
          for (const x of p.songs) {
            if ((!x.item || x.item === 'none') && !onYT.has(x.videoId)) out.push(x);
            else if (!yp.complete && x.item && !out.some((o) => o.item === x.item)) out.push(x);
          }
          // A song just dragged to a new place (waiting for YouTube, or YouTube's list still the old order):
          // this device's order stays; YouTube's list must not put it back.
          if (rec['m:' + p.id] || outbox().some((o) => o.op === 'move' && o.pid === p.id)) {
            const rank = new Map();
            p.songs.forEach((x, i) => { if (!rank.has(x.videoId)) rank.set(x.videoId, i); });
            out.sort((a, b) => (rank.has(a.videoId) ? rank.get(a.videoId) : 1e9) - (rank.has(b.videoId) ? rank.get(b.videoId) : 1e9));
          }
          p.songs = out;
        }
        // Linked playlists that are no longer on YouTube were deleted there.
        if (P.complete !== false) s.playlists = s.playlists.filter((p) => !p.yt || seen.has(p.id) || rec['p:' + p.yt]);
      });
      if (JSON.stringify(store.load().playlists) !== before) changed = true;
      for (const pid of pushes) queue({ op: 'push', pid }, false);
      return changed;
    }

    let running = null;
    /** Send the waiting changes, then (at most every 10 minutes, or when forced) read YouTube's side. */
    function sync({ force = false } = {}) {
      if (running) return running;
      running = (async () => {
        const acct = await api.account();
        if (!acct) return 'off';
        if ((state().pausedUntil || 0) > now()) return 'paused';
        let lib = store.load();
        if (lib.yt !== acct) {
          const first = !lib.yt;
          edit((s) => {
            if (!first) { // another account: links to the old one mean nothing here
              s.liked.forEach((x) => { delete x.yt; });
              s.playlists.forEach((p) => { delete p.yt; p.songs.forEach((x) => { delete x.item; }); });
              delete s.ytMove;
            } else s.ytMove = 1;
            s.yt = acct;
          });
          write(OUTBOX, []);
          force = true;
        }
        if (!(await flush())) return 'stopped';
        if (!force && now() - (state().lastFull || 0) < FULL_MS) return 'ok';
        let changed = false;
        try {
          const yt = await readYouTube();
          if (await likesFrom(yt.L, acct)) changed = true;
          if (playlistsFrom(yt.P, yt.lists)) changed = true;
        } catch (e) { stop(kindOf(e), e); if (changed) onChanged && onChanged(); return 'stopped'; }
        setState((s) => { s.lastFull = now(); });
        // The first time: Sahra's likes and playlists from before go to YouTube too.
        lib = store.load();
        if (lib.ytMove) {
          for (const x of lib.liked) if (x.yt !== acct) queue({ op: 'rate', id: x.videoId, rating: 'like' }, false);
          for (const p of lib.playlists) if (!p.yt || p.songs.some((x) => !x.item)) queue({ op: 'push', pid: p.id }, false);
          edit((s) => { delete s.ytMove; });
        }
        if (changed) { try { onChanged && onChanged(); } catch {} }
        const done = await flush();
        if (done) { try { onChanged && onChanged(); } catch {} }
        return done ? 'ok' : 'stopped';
      })().finally(() => { running = null; });
      return running;
    }

    return {
      sync, flush, queue,
      waiting: () => outbox().length,
      state,
      /** After a new sign-in: try again at once, whatever stopped it before. */
      reset() { setState((s) => { delete s.pausedUntil; delete s.needScope; delete s.lastFull; delete s.lastError; }); },
      // What Sahra's screens call after changing the library.
      liked(song, on) { if (!song?.videoId) return; remember('r:' + song.videoId, { rating: on ? 'like' : 'none' }); queue({ op: 'rate', id: song.videoId, rating: on ? 'like' : 'none' }); },
      disliked(song, on) { if (!song?.videoId) return; remember('r:' + song.videoId, { rating: on ? 'dislike' : 'none' }); queue({ op: 'rate', id: song.videoId, rating: on ? 'dislike' : 'none' }); },
      pushPlaylist(pid) { queue({ op: 'push', pid }); },
      removedSong(song) { if (song?.item && song.item !== 'none') queue({ op: 'del', item: song.item }); },
      moved(pid, videoId) { remember('m:' + pid, {}); queue({ op: 'move', pid, videoId }); },
      renamed(pid) { queue({ op: 'rename', pid }); },
      deletedPlaylist(p) { if (p?.yt) queue({ op: 'delPl', yt: p.yt }); },
    };
  }

  const api = { create, kindOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
