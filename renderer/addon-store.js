/* The addons a person added to Streaming (by address, or installed from the directory), kept on this
 * device and on the Sahra account (table user_docs, kind 'addons'), so they are the same on every device
 * signed in to the same account, the way My list and Continue watching already are.
 *
 * On this device they live under localStorage 'sahra.addons.v2'. Until 1.3.1 the list was one plain array
 * at 'sahra.addons', on that device only: the first read moves it over, so nobody loses an addon.
 *
 * The order is the order the addons were added, and it decides which addons' lists show on Home, so a
 * merge never reorders them.
 *
 * Pure parts (normalize, merge, merge3) run in node tests; createStore and createSync are the
 * localStorage and sync-core.js wiring, as in savedlinks.js. */
const AddonStore = (() => {
  const KEY = 'sahra.addons.v2';
  const LEGACY = 'sahra.addons'; // before 1.3.1: an array on this device only
  const MAX = 60;
  const str = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : '');
  const webUrl = (v) => (typeof v === 'string' && /^https?:\/\//i.test(v) ? v : '');
  const arr = (v) => (Array.isArray(v) ? v : []);

  /** One addon as it is kept, or null: the shape addon-core.js parseManifest gives, cleaned and capped.
   *  Nothing but what a manifest says, so a stored list can never carry anything else. */
  function clean(a) {
    const url = webUrl(a && a.url);
    if (!url || typeof a.id !== 'string' || !a.id || typeof a.name !== 'string' || !a.name) return null;
    const resources = arr(a.resources).filter((r) => r && typeof r.name === 'string' && r.name).slice(0, 12).map((r) => ({
      name: str(r.name, 20),
      types: arr(r.types).slice(0, 12).map((t) => str(t, 20)),
      ...(arr(r.idPrefixes).length ? { idPrefixes: arr(r.idPrefixes).slice(0, 20).map((p) => str(p, 40)) } : {}),
    }));
    const catalogs = arr(a.catalogs).filter((c) => c && typeof c.type === 'string' && c.type && typeof c.id === 'string' && c.id).slice(0, 60).map((c) => ({
      type: str(c.type, 20), id: str(c.id, 80), name: str(c.name, 80) || str(c.id, 80),
      search: !!c.search, genres: arr(c.genres).slice(0, 40).map((g) => str(g, 40)), browse: !!c.browse,
      // Cinemeta's "New" needs a genre to answer; without this it would come back empty after a reload.
      ...(c.needsGenre ? { needsGenre: true } : {}),
    }));
    return { url: str(url, 500), id: str(a.id, 120), name: str(a.name, 60), description: str(a.description, 200),
      logo: webUrl(a.logo), resources, catalogs, configurable: !!a.configurable,
      // The addon is still installed and still answers searches; its lists are kept off Home and Discover.
      ...(a.off ? { off: true } : {}) };
  }

  /** Anything (null, an old array, a half-filled document) becomes valid state, in order, no repeats. */
  function normalize(raw) {
    const src = Array.isArray(raw) ? raw : arr(raw && raw.addons);
    const seen = new Set(), addons = [];
    for (const x of src) {
      const a = clean(x);
      if (!a || seen.has(a.url)) continue;
      seen.add(a.url);
      addons.push(a);
    }
    return { addons: addons.slice(0, MAX) };
  }

  /** This device's addons first, then the ones only the other side has: the first meeting. */
  const merge = (mine, theirs) => normalize([...normalize(mine).addons, ...normalize(theirs).addons]);

  /** Three-way merge (sync-core.js): what either side added is kept, what either removed stays removed.
   *  No sort, so an addon that was already there keeps its place. */
  function merge3(base, mine, theirs) {
    const SC = () => (typeof SyncCore !== 'undefined' ? SyncCore : require('./sync-core.js'));
    if (!base) return merge(mine, theirs);
    const B = normalize(base), M = normalize(mine), T = normalize(theirs);
    return normalize({ addons: SC().mergeList(B.addons, M.addons, T.addons, (a) => a.url) });
  }

  const same = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

  /** The list on this device. onChange runs on a change made here, never on one that came from the account. */
  function createStore(storage, onChange) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    let moved = false;
    function load() {
      try {
        const raw = JSON.parse(store.getItem(KEY) || 'null');
        if (raw != null) return normalize(raw);
      } catch {}
      // Before 1.3.1: one plain array, on this device only. Moved over once, then the old key goes, so
      // signing out (which clears this key) cannot bring the old list back.
      if (!moved) {
        moved = true;
        let old = null;
        try { old = JSON.parse(store.getItem(LEGACY) || 'null'); } catch {}
        if (Array.isArray(old)) {
          const state = normalize(old);
          try { store.setItem(KEY, JSON.stringify(state)); store.removeItem(LEGACY); } catch {}
          return state;
        }
      }
      return normalize(null);
    }
    /** quiet: a copy that came from the account, so it is not pushed back. */
    function save(state, { quiet } = {}) {
      const next = normalize(state);
      try { store.setItem(KEY, JSON.stringify(next)); } catch {}
      if (!quiet && onChange) { try { onChange(next); } catch {} }
      return next;
    }
    function clear() { try { store.removeItem(KEY); } catch {} }
    return {
      KEY, load, save, clear,
      addons: () => load().addons,
      /** The whole list, in this order (a change made here). */
      set(list) { return save({ addons: list }); },
    };
  }

  /**
   * Keeps the store in step with the account copy (sync-core.js).
   * remote: { pull() -> { state, ver } | state | null (no copy yet) | undefined (could not read), push(state, ver) }
   * userId(): the signed-in person, or null.
   */
  function createSync({ store, remote, userId, storage, delayMs = 800 }) {
    const SC = () => (typeof SyncCore !== 'undefined' ? SyncCore : require('./sync-core.js'));
    return SC().createSync({ name: 'addons', store, normalize, merge3, remote, userId, storage, delayMs });
  }

  const api = { KEY, LEGACY, MAX, clean, normalize, merge, merge3, same, createStore, createSync };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
