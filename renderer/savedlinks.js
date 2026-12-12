/* Saved links + folders for the Any-link screen. Kept on this device, and on the Sahra account
 * when signed in (table saved_links, supabase/migration-2026-12-saved-links.sql), so they show
 * on every device.
 *
 * Store: localStorage 'sahra.savedLinks.v1', shape
 *   { folders: [{id, name, createdAt}], links: [{id, url, title, folderId|null, addedAt}] }
 * folderId null = Unsorted. Deleting a folder never deletes its links: they
 * move to Unsorted. Recent links stay on the device.
 *
 * Sync (createSync): the account copy is one JSON document per person. The first time a person
 * signs in on a device, the links already on it are merged into the account copy once (nothing
 * is lost). After that the account copy wins on every pull, and every change is pushed, so a
 * delete on one device stays deleted everywhere.
 *
 * Pure store: every function takes/returns plain state, so it runs in node
 * tests with a fake storage. The App wires it to localStorage and renders the
 * section (renderer/app.js renderSavedLinks).
 */
const SavedLinks = (() => {
  const KEY = 'sahra.savedLinks.v1';
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function cleanStr(v) { return typeof v === 'string' ? v : ''; }

  /** Anything (null, an old array shape, a half-filled object) becomes valid state. */
  function normalize(raw) {
    const folders = [];
    const links = [];
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    // An old shape that was just an array of links still loads, as Unsorted links.
    const rawLinks = Array.isArray(raw) ? raw : (Array.isArray(src.links) ? src.links : []);
    if (Array.isArray(src.folders)) for (const f of src.folders) {
      if (f && typeof f.name === 'string' && f.name.trim()) folders.push({ id: cleanStr(f.id) || uid(), name: f.name.trim().slice(0, 60), createdAt: Number(f.createdAt) || Date.now() });
    }
    const folderIds = new Set(folders.map((f) => f.id));
    for (const l of rawLinks) {
      if (!l || typeof l.url !== 'string' || !l.url.trim()) continue;
      links.push({
        id: cleanStr(l.id) || uid(),
        url: l.url.trim(),
        title: (typeof l.title === 'string' && l.title.trim()) || l.url.trim(),
        folderId: (typeof l.folderId === 'string' && folderIds.has(l.folderId)) ? l.folderId : null,
        addedAt: Number(l.addedAt) || Date.now(),
      });
    }
    return { folders, links };
  }

  /** Union of two states: folders by id, links by URL. `a` wins where both have the same link. */
  function merge(a, b) {
    const A = normalize(a), B = normalize(b);
    const folders = [...A.folders];
    const ids = new Set(folders.map((f) => f.id));
    const byName = new Map(folders.map((f) => [f.name.toLowerCase(), f.id]));
    const remap = new Map();
    for (const f of B.folders) {
      if (ids.has(f.id)) continue;
      const same = byName.get(f.name.toLowerCase()); // same folder made on two devices: one folder
      if (same) { remap.set(f.id, same); continue; }
      folders.push(f); ids.add(f.id); byName.set(f.name.toLowerCase(), f.id);
    }
    const links = [...A.links];
    const urls = new Set(links.map((l) => l.url));
    for (const l of B.links) {
      if (urls.has(l.url)) continue;
      urls.add(l.url);
      links.push({ ...l, folderId: l.folderId ? (remap.get(l.folderId) || l.folderId) : null });
    }
    links.sort((x, y) => y.addedAt - x.addedAt);
    return normalize({ folders, links });
  }

  const same = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

  function createStore(storage, onChange) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    function load() {
      try { return normalize(JSON.parse(store.getItem(KEY) || 'null')); } catch { return normalize(null); }
    }
    /** quiet: a copy that came from the account (no push back). */
    function save(state, { quiet } = {}) {
      try { store.setItem(KEY, JSON.stringify(state)); } catch {}
      if (!quiet && onChange) { try { onChange(state); } catch {} }
      return state;
    }
    function clear() { try { store.removeItem(KEY); } catch {} }
    return {
      KEY, load, save, clear,
      addFolder(name) {
        const s = load();
        const f = { id: uid(), name: String(name || '').trim().slice(0, 60), createdAt: Date.now() };
        if (!f.name) return null;
        s.folders.push(f); save(s); return f;
      },
      renameFolder(id, name) {
        const s = load();
        const f = s.folders.find((x) => x.id === id);
        if (!f) return null;
        const n = String(name || '').trim().slice(0, 60);
        if (!n) return null;
        f.name = n; save(s); return f;
      },
      /** Delete a folder: its links move to Unsorted, they are never deleted. */
      deleteFolder(id) {
        const s = load();
        s.links.forEach((l) => { if (l.folderId === id) l.folderId = null; });
        s.folders = s.folders.filter((f) => f.id !== id);
        save(s); return s;
      },
      /** Save a link (upsert by URL: saving it again moves it to the picked folder). */
      saveLink(url, title, folderId) {
        const s = load();
        const u = String(url || '').trim();
        if (!u) return null;
        const fid = (typeof folderId === 'string' && s.folders.some((f) => f.id === folderId)) ? folderId : null;
        const ex = s.links.find((l) => l.url === u);
        if (ex) {
          ex.folderId = fid;
          if (title && String(title).trim()) ex.title = String(title).trim();
          save(s); return ex;
        }
        const l = { id: uid(), url: u, title: (title && String(title).trim()) || u, folderId: fid, addedAt: Date.now() };
        s.links.unshift(l); save(s); return l;
      },
      moveLink(id, folderId) {
        const s = load();
        const l = s.links.find((x) => x.id === id);
        if (!l) return null;
        l.folderId = (typeof folderId === 'string' && s.folders.some((f) => f.id === folderId)) ? folderId : null;
        save(s); return l;
      },
      removeLink(id) {
        const s = load();
        const removed = s.links.find((x) => x.id === id) || null;
        s.links = s.links.filter((x) => x.id !== id);
        save(s); return removed;
      },
      linksIn(folderId) { return load().links.filter((l) => l.folderId === folderId); },
    };
  }

  /**
   * Keeps the store in step with the account copy.
   * remote: { pull() -> state | null (no copy yet) | undefined (could not read), push(state) -> Promise }
   * userId(): the signed-in person, or null.
   */
  function createSync({ store, remote, userId, storage, delayMs = 800 }) {
    const flags = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const flagKey = (id) => `sahra.savedLinks.synced.${id}`;
    let timer = null, pushing = Promise.resolve();
    const synced = (id) => { try { return flags.getItem(flagKey(id)) === '1'; } catch { return false; } };
    const mark = (id) => { try { flags.setItem(flagKey(id), '1'); } catch {} };

    function push() {
      const id = userId();
      if (!id || !synced(id)) return pushing; // first pull (the merge) not done yet
      const state = store.load();
      pushing = pushing.then(() => remote.push(state)).catch(() => {});
      return pushing;
    }
    return {
      synced: () => { const id = userId(); return !!id && synced(id); },
      /** A local change: push it shortly (several quick changes make one push). */
      schedule() {
        if (!userId()) return;
        clearTimeout(timer);
        timer = setTimeout(push, delayMs);
      },
      flush() { clearTimeout(timer); return push(); },
      /** Read the account copy. Resolves true when the links on screen changed. Never throws. */
      async pull() {
        const id = userId();
        if (!id) return false;
        let theirs;
        try { theirs = await remote.pull(); } catch { theirs = undefined; }
        if (theirs === undefined || userId() !== id) return false; // offline, or the table is not there yet
        const mine = store.load();
        if (!synced(id)) { // first time on this device: merge once, keep everything
          const merged = merge(theirs || null, mine);
          try { await remote.push(merged); } catch { return false; } // try again next pull
          mark(id);
          store.save(merged, { quiet: true });
          return !same(merged, mine);
        }
        if (theirs === null) { await push(); return false; } // account copy missing: this device has it
        if (same(theirs, mine)) return false;
        store.save(normalize(theirs), { quiet: true });
        return true;
      },
      /** Signing out: the links belong to the account, so they leave this device with it. */
      signedOut(id) { clearTimeout(timer); if (id && synced(id)) store.clear(); },
    };
  }

  const api = { KEY, normalize, uid, merge, createStore, createSync };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
