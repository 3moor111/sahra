/* The person's own playlists and Liked music, read and changed with the Google sign-in the way YouTube's TV app
 * does it (media-core.js tvOnly, tvWants). It has no daily limit, takes many songs in one ask, and a read after a
 * change shows that change at once. It is not an official feature, so every call has the official one (old) behind it:
 * a read or a change YouTube refuses here is made there, and after a few such refusals this way rests for an hour.
 *
 * Checked on a throwaway playlist, 2026-12: an ask with many changes is made whole or not at all; songs added in one
 * ask stay together, from the first one's place on; a playlist item's id in the official API is
 * base64("<playlist>.<set id>"), so links made either way are the same.
 *
 * No DOM and no network of its own: it runs in node tests (test/yt-lists.test.js). */
const YTLists = (() => {
  const REST_MS = 3600e3, MAX_PAGES = 400; // 15 songs a page
  const OWN = /^PL[\w-]+$/;
  const status = (e) => Number((/(?:answered|HTTP) (\d{3})/.exec(String(e?.message || e || '')) || [])[1] || 0);
  const kind = (e) => (/\[(\w+)\]/.exec(String(e?.message || '')) || [])[1] || e?.code || '';
  const itemId = (list, set) => btoa(list + '.' + set);
  const setOf = (item) => { try { const m = /^(PL[\w-]+)\.(\w+)$/.exec(atob(item)); return m ? { list: m[1], set: m[2] } : null; } catch { return null; } };

  /**
   * ask(endpoint, body) → YouTube's answer. read(answer) → { rows: [{ set, song or null }], odd, more } (yt-parse.js tvList).
   * old: the official way { items(id, count), liked(), insert(id, videoId, place), insertMany(id, ids, place), deleteItem, moveItem, renamePlaylist }.
   */
  function create({ ask, read, old, now = () => Date.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
    let rest = 0, wrong = 0, jar = null, jarUntil = 0;
    const open = (list) => now() >= rest && (!list || OWN.test(list));
    const close = () => { rest = now() + REST_MS; wrong = 0; };
    /** YouTube said no (4xx), or gave no answer for this account: the official way is tried. Otherwise no internet. */
    const no = (e) => (status(e) >= 400 && status(e) < 500) || /signed-out/.test(String(e?.message || ''));
    const page = (body) => ask('browse', jar && now() < jarUntil ? { ...body, jar } : body);

    async function change(list, actions) {
      const j = await ask('browse/edit_playlist', { playlistId: list, actions });
      if (j?.status && j.status !== 'STATUS_SUCCEEDED') throw new Error('YouTube answered 400 ' + j.status);
      const t = j?.responseContext?.consistencyTokenJar; // sent with the next reads, so they show this change
      if (t?.encryptedTokenJarContents) { jar = t; jarUntil = now() + (Number(t.expirationSeconds) || 600) * 1000; }
    }
    /** Every row of a list ("LM" is Liked music). until(rows): stop early. */
    async function rowsOf(list, until) {
      let j = read(await page({ browseId: 'VL' + list }));
      const rows = [...j.rows];
      let odd = j.odd, complete = true;
      const seen = new Set();
      while (j.more && !(until && until(rows))) {
        if (seen.has(j.more) || seen.size >= MAX_PAGES) { complete = false; break; }
        seen.add(j.more);
        j = read(await page({ continuation: j.more }));
        if (!j.rows.length) { complete = !j.more; break; }
        rows.push(...j.rows);
        odd += j.odd;
      }
      // A list that changed between two pages can show a row on both.
      const once = new Set(), all = rows.filter((r) => !r.set || (!once.has(r.set) && once.add(r.set)));
      return { rows: all, complete: complete && !odd };
    }
    /** Read this way, or officially when YouTube refuses or shows nothing (a page that changed its shape looks empty). */
    async function reading(list, make, official) {
      if (open()) {
        try { const r = await rowsOf(list); if (r.rows.length) return make(r); } catch (e) {
          if (!no(e)) throw e;
          if (status(e) !== 404) close();
        }
      }
      return official();
    }
    /** One change on a list: this way, or officially when YouTube refuses it here. */
    async function changing(list, action, official) {
      if (open(list)) { try { return await change(list, [action]); } catch (e) { if (!no(e)) throw e; } }
      return official();
    }

    return {
      /** count: how many songs YouTube says the list has. Fewer rows than that is not the whole list, so nothing is taken out. */
      items: (list, count = 0) => (OWN.test(list) ? reading(list, ({ rows, complete }) => ({ items: rows.filter((r) => r.song && r.set).map((r) => ({ item: itemId(list, r.set), song: r.song })), held: rows.filter((r) => !r.song).map((r) => itemId(list, r.set)), complete: complete && rows.length >= count && rows.every((r) => r.set) }), () => old.items(list)) : old.items(list)),
      liked: () => reading('LM', ({ rows, complete }) => ({ songs: rows.map((r) => r.song).filter(Boolean), complete }),
        // The official list leaves out some of YouTube Music's likes (and says they are not liked): not the whole list.
        async () => ({ ...(await old.liked()), complete: false })),

      /** Add songs beside each other, the first at `place` (none: at the end). → their item ids, for all of them or the
       *  last few: '' for a song YouTube no longer has, null for one it refused or does not show yet. */
      async insertMany(list, ids, place) {
        if (!open(list)) return old.insertMany(list, ids, place);
        const at = Number.isInteger(place) ? place : null, gone = new Set();
        const send = async (part, from) => {
          if (open(list)) {
            try {
              await change(list, part.map((v, i) => ({ action: 'ACTION_ADD_VIDEO', addedVideoId: v, dedupeOption: 'DEDUPE_OPTION_DROP_DUPLICATE', ...(from == null ? {} : { addedVideoPositionIfManualSort: from + i }) })));
              return;
            } catch (e) { if (!no(e)) throw e; if (status(e) !== 400 && status(e) !== 404) close(); }
          }
          // One song YouTube cannot add refuses the whole ask: halve it until that song is alone.
          if (part.length > 1) {
            // The second half first, then the first half in front of it: right where places count, and where new songs go on top.
            const half = part.length >> 1;
            await send(part.slice(half), from);
            return send(part.slice(0, half), from);
          }
          try { await old.insert(list, part[0], from == null ? undefined : from); if (++wrong >= 3) close(); } catch (e) {
            const k = kind(e);
            if (k === 'gone' && !/playlist/i.test(String(e.message))) gone.add(part[0]);
            else if (k !== 'refused') throw e;
          }
        };
        await send(ids, at);
        const want = ids.filter((v) => !gone.has(v)), found = new Map();
        for (let i = 0; want.length && i < 3; i++) {
          if (i) await wait(1500);
          const have = (rows) => { for (const r of rows) if (r.set && r.song && !found.has(r.song.videoId)) found.set(r.song.videoId, itemId(list, r.set)); return want.every((v) => found.has(v)); };
          try { if (have((await rowsOf(list, have)).rows)) break; } catch (e) { if (!no(e)) throw e; break; }
        }
        return ids.map((v) => (gone.has(v) ? '' : found.get(v) || null));
      },
      async deleteItem(item) {
        const x = setOf(item);
        if (!x || !open(x.list)) return old.deleteItem(item);
        try { await change(x.list, [{ action: 'ACTION_REMOVE_VIDEO', setVideoId: x.set }]); } catch (e) {
          if (!no(e)) throw e;
          const r = await rowsOf(x.list).catch(() => null);
          if (r?.rows.length && r.complete && !r.rows.some((y) => y.set === x.set)) throw new Error('[gone] not in the playlist any more');
          return old.deleteItem(item);
        }
      },
      /** before: the item it goes in front of ('' for the end). */
      moveItem(item, list, videoId, place, before) {
        const x = setOf(item), b = before ? setOf(before) : null;
        const official = () => old.moveItem(item, list, videoId, place);
        if (!x || (before && !b)) return official();
        return changing(list, { action: 'ACTION_MOVE_VIDEO_BEFORE', setVideoId: x.set, ...(b ? { movedSetVideoIdSuccessor: b.set } : {}) }, official);
      },
      renamePlaylist: (list, title) => changing(list, { action: 'ACTION_SET_PLAYLIST_NAME', playlistName: String(title).slice(0, 150) }, () => old.renamePlaylist(list, title)),
    };
  }

  const api = { create, itemId, setOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
