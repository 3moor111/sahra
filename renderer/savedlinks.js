/* Saved links + folders for the Any-link screen (local only, like Recent links).
 *
 * Store: localStorage 'sahra.savedLinks.v1', shape
 *   { folders: [{id, name, createdAt}], links: [{id, url, title, folderId|null, addedAt}] }
 * folderId null = Unsorted. Deleting a folder never deletes its links: they
 * move to Unsorted. No sync in this phase (recentLinks is local-only too).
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

  function createStore(storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    function load() {
      try { return normalize(JSON.parse(store.getItem(KEY) || 'null')); } catch { return normalize(null); }
    }
    function save(state) { try { store.setItem(KEY, JSON.stringify(state)); } catch {} return state; }
    return {
      KEY, load, save,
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

  const api = { KEY, normalize, uid, createStore };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
