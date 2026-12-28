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
 * Songs of playlists are read and changed in a way that has no daily limit (yt-lists.js). Likes, and making or
 * deleting a playlist, use the official one, where YouTube allows each app about 10,000 "units" a day: a read costs 1,
 * a change 50. When that runs out Sahra waits a few hours and carries on where it stopped.
 *
 * The core below takes the library store and a small YouTube interface, so it runs in node tests. */
const MusicYT = (() => {
  const OUTBOX = 'sahra.ytOutbox.v1';
  const STATE = 'sahra.ytState.v1';
  const RECENT_MS = 15 * 60000; // YouTube's lists can lag a little behind a change just made
  const SONGS_MS = 90000; // the songs of a playlist: only a few seconds
  const PAUSE_MS = 3 * 3600e3; // after the daily limit
  const FULL_MS = 5 * 60000; // a whole read of YouTube at most this often (unless forced)
  const DAY_MS = 24 * 3600e3;
  const BATCH = 50; // songs sent to YouTube in one ask

  /** "[quota] …" → 'quota'. Errors cross from the main process as text with the kind in front. */
  const kindOf = (e) => { const m = /\[(scope|quota|gone|sort|refused)\]/.exec(String(e?.message || e || '')); return (e && e.code) || (m ? m[1] : ''); };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const lower = (s) => String(s || '').trim().toLowerCase();

  /**
   * store: MusicLib store. api: {
   *   account() → channel id ('' when not signed in with changes allowed),
   *   rate(videoId, 'like'|'dislike'|'none'), ratings([ids]) → { id: rating },
   *   liked() → { songs, complete }, playlists() → { lists: [{ id, title, count }], complete },
   *   items(playlistId, count) → { items: [{ item, song }], complete, held: [items there whose video YouTube does not show now] },
   *   createPlaylist(title) → id, renamePlaylist(id, title), deletePlaylist(id),
   *   insertMany(playlistId, [videoId], position) → the item ids of the last of them, one or more ('' for a song YouTube
   *     no longer has, null for one it did not take or does not show yet),
   *   deleteItem(item), moveItem(item, playlistId, videoId, position, the item it goes before or '') }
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
      for (const k of Object.keys(r)) if (now() - (r[k].at || 0) > (/^[adm]:/.test(k) ? SONGS_MS : RECENT_MS)) delete r[k];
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
        const there = (x) => x.item && x.item !== 'none'; // YouTube counts only its own songs
        if (p.yt && i >= 0 && there(p.songs[i])) await api.moveItem(p.songs[i].item, p.yt, op.videoId, p.songs.slice(0, i).filter(there).length, p.songs.slice(i + 1).find(there)?.item || '');
        return;
      }
      if (op.op === 'push') {
        let yt = p.yt;
        if (!yt) {
          yt = await api.createPlaylist(p.name);
          remember('p:' + yt, {});
          edit((s) => { const q = s.playlists.find((x) => x.id === p.id); if (q) q.yt = yt; });
        }
        // The songs YouTube doesn't have yet, those beside each other together. The last ones go first: a playlist
        // YouTube sorts by "newest first" takes no places and puts each lot on top of the one before, so they end up in order.
        const left = new Set(); // not taken, or not shown yet: they wait for the next read
        for (;;) {
          const q = store.load().playlists.find((x) => x.id === p.id);
          if (!q || q.yt !== yt) return;
          const todo = (x) => !x.item && !left.has(x.videoId);
          let end = q.songs.length;
          while (end && !todo(q.songs[end - 1])) end--;
          if (!end) return;
          let at = end - 1;
          while (at && end - at < BATCH && todo(q.songs[at - 1])) at--;
          const ids = q.songs.slice(at, end).map((x) => x.videoId);
          let got = [];
          // Their place on YouTube: after the songs before them that YouTube has too.
          const place = q.songs.slice(0, at).filter((x) => x.item && x.item !== 'none').length;
          try {
            got = await api.insertMany(yt, ids, place).catch((e) => {
              if (kindOf(e) !== 'sort') throw e;
              return api.insertMany(yt, ids); // a playlist YouTube sorts by itself takes no places
            });
          } catch (e) {
            if (kindOf(e) !== 'gone') throw e;
            // The playlist itself was removed on YouTube: it becomes Sahra's own again and is made anew.
            if (/playlist/i.test(String(e?.message || ''))) { edit((s) => { const r = s.playlists.find((x) => x.id === p.id); if (r) { delete r.yt; r.songs.forEach((x) => { delete x.item; }); } }); return doOp(op, acct); }
            got = ['']; // a song YouTube no longer has: left out on YouTube, kept in Sahra
          }
          if (!got.length) return;
          ids.splice(0, ids.length - got.length); // what was sent: all of them, or the last few
          const kept = edit((s) => {
            const r = s.playlists.find((x) => x.id === p.id);
            return got.map((item, i) => {
              if (item === null) { left.add(ids[i]); return true; }
              const t = r && r.songs.find((x) => x.videoId === ids[i] && !x.item);
              if (t) t.item = item || 'none';
              return !!t;
            });
          });
          got.forEach((item, i) => {
            if (!item) return;
            if (kept[i]) remember('a:' + item, {});
            // Taken out in Sahra while it was on its way: it goes from YouTube too.
            else { remember('d:' + item, {}); queue({ op: 'del', item }, false); }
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
            // Refused for good: only this change is given up (its songs stay marked as not on YouTube), the rest go on.
            if (k === 'refused') stop(k, e);
            else if (k !== 'gone') { stop(k, e); return false; }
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
        const it = await api.items(yp.id, yp.count);
        lists.push({ id: yp.id, title: yp.title, items: it.items || [], held: new Set(it.held || []), complete: it.complete !== false });
      }
      return { L, P, lists };
    }

    async function likesFrom(L, acct) {
      const rec = recent();
      const ids = new Set((L.songs || []).map((x) => x.videoId));
      // Liked here and on YouTube before, missing from YouTube's list now: ask YouTube what it is now.
      const lib = store.load();
      // Still liked, and not on that list (it leaves out what is not music): asked about again a day later.
      const asked = state().asked || {};
      for (const id of Object.keys(asked)) if (ids.has(id) || now() - asked[id] > DAY_MS) delete asked[id];
      // Only when the whole list was read: otherwise a missing song says nothing.
      const ask = L.complete === false ? [] : lib.liked.filter((x) => x.yt === acct && !ids.has(x.videoId) && !asked[x.videoId] && !(rec['r:' + x.videoId]?.rating === 'like')).map((x) => x.videoId).slice(0, 200);
      let ratings = {};
      if (ask.length) ratings = (await api.ratings(ask)) || {};
      for (const [id, rating] of Object.entries(ratings)) if (rating === 'like') asked[id] = now();
      setState((s) => { s.asked = asked; });
      let changed = false;
      edit((s) => {
        const have = new Map(s.liked.map((x) => [x.videoId, x]));
        let at = now(); // a song new here comes in beside the one before it on YouTube's list
        (L.songs || []).forEach((y) => {
          const r = rec['r:' + y.videoId];
          if (r && r.rating !== 'like') return; // unliked or disliked here a moment ago
          const x = have.get(y.videoId);
          if (x) { at = Math.min(at, x.at); if (x.yt !== acct) { x.yt = acct; changed = true; } return; }
          s.disliked = s.disliked.filter((v) => v !== y.videoId);
          const n = { ...y, at: --at, yt: acct };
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
        // The songs on YouTube's list stand in its order (newest like first); the others keep their places among them.
        const rank = new Map((L.songs || []).map((x, i) => [x.videoId, i]));
        const places = s.liked.flatMap((x, i) => (rank.has(x.videoId) ? [i] : []));
        const times = places.map((i) => s.liked[i].at);
        const inOrder = places.map((i) => s.liked[i]).sort((a, b) => rank.get(a.videoId) - rank.get(b.videoId));
        places.forEach((i, k) => { if (s.liked[i] !== inOrder[k]) changed = true; s.liked[i] = inOrder[k]; });
        places.forEach((i, k) => { s.liked[i].at = times[k]; });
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
        const leaving = new Set(outbox().filter((o) => o.op === 'del').map((o) => o.item));
        for (const read of lists) {
          // Songs just taken out in Sahra that YouTube's list still shows stay out.
          const yp = { ...read, items: read.items.filter((it) => !leaving.has(it.item) && !rec['d:' + it.item]) };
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
          // Songs YouTube doesn't have yet stay (they are on their way, or were added a moment ago and its list
          // lags), each next to the song it stood after here; songs removed on YouTube go, unless YouTube's list
          // of this playlist was cut short.
          const items = new Set(out.map((o) => o.item));
          let after = null; // the last song of this device's order that is in the new list
          for (const x of p.songs) {
            const own = !x.item || x.item === 'none';
            const there = own ? onYT.has(x.videoId) : items.has(x.item);
            if (there) { after = out.find((o) => (own ? o.videoId === x.videoId : o.item === x.item)); continue; }
            if (!own && yp.complete && !rec['a:' + x.item] && !yp.held.has(x.item)) continue;
            out.splice(after ? out.indexOf(after) + 1 : 0, 0, x);
            after = x;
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

    /** Songs that never reached YouTube (the change was lost, or another device made it) are sent again after a whole
     *  read, each playlist's at most once a day. Not songs left behind from before this was kept: the person sends those
     *  (sendMissing), as they may be many. */
    function mend() {
      const short = store.load().playlists.filter((p) => p.songs.some((x) => !x.item));
      if (!short.length) return setState((s) => { s.whole = store.load().yt; delete s.tried; });
      if (state().whole !== store.load().yt) return;
      const tried = state().tried || {};
      for (const p of short) {
        const sig = p.songs.filter((x) => !x.item).map((x) => x.videoId).join();
        if (tried[p.id]?.sig === sig && now() - tried[p.id].at < DAY_MS) continue;
        tried[p.id] = { sig, at: now() };
        queue({ op: 'push', pid: p.id }, false);
      }
      setState((s) => { s.tried = tried; });
    }

    let running = null, whole = false; // whole: the one running reads all of YouTube for sure
    /** Send the waiting changes, then (at most every 10 minutes, or when forced) read YouTube's side. */
    function sync({ force = false } = {}) {
      if (running) return force && !whole ? running.then(() => sync({ force }), () => sync({ force })) : running;
      whole = force;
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
        mend();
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
      removedSong(song) { if (song?.item && song.item !== 'none') { remember('d:' + song.item, {}); queue({ op: 'del', item: song.item }); } },
      /** Songs in Sahra's playlists that YouTube does not have (not counting those it no longer offers). */
      missing: () => (store.load().yt ? store.load().playlists.reduce((n, p) => n + p.songs.filter((x) => !x.item).length, 0) : 0),
      /** How one playlist stands: 'here' (only in Sahra), 'sending', 'missing' (n songs) or 'same' as on YouTube. */
      standing(pid) {
        const p = store.load().playlists.find((x) => x.id === pid);
        if (!p) return null;
        const n = p.songs.filter((x) => !x.item).length;
        if (outbox().some((o) => o.pid === pid)) return { state: 'sending', n };
        return !p.yt ? { state: 'here', n } : n ? { state: 'missing', n } : { state: 'same', n: 0 };
      },
      /** Send all of those now, and from now on by themselves. */
      sendMissing() {
        setState((s) => { s.whole = store.load().yt; delete s.tried; });
        for (const p of store.load().playlists) if (p.songs.some((x) => !x.item)) queue({ op: 'push', pid: p.id }, false);
        return sync({ force: true });
      },
      moved(pid, videoId) { remember('m:' + pid, {}); queue({ op: 'move', pid, videoId }); },
      renamed(pid) { queue({ op: 'rename', pid }); },
      deletedPlaylist(p) { if (p?.yt) queue({ op: 'delPl', yt: p.yt }); },
    };
  }

  const api = { create, kindOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
