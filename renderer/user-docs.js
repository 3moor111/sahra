/* Small lists that follow the Sahra account to every device (table user_docs,
 * supabase/migration-2026-12-user-docs.sql; sync-core.js keeps them in step):
 *   music_history   songs played lately (newest first, 50; the whole history: music-history.js, which says why this stays 50)
 *   music_searches  recent music searches (12)
 *   mylist          IPTV "My list", for each IPTV provider (the same provider and user on any device)
 *   dismissed       banners closed with their X (the yearly recap banner)
 *   playlists       the IPTV playlists, logins included (App.applyPlaylists)
 * Each is kept on this device too, so it works signed out, offline, or before the table exists.
 * Ready sites' "My list" (ReadySite, ready-site.js) register their own kind, rs_<site>, with register().
 * Pure parts (createList, providerKey) run in node tests with a fake storage. */
const UserDocs = (() => {
  const SC = () => (typeof SyncCore !== 'undefined' ? SyncCore : require('./sync-core.js'));
  const str = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : '');

  /**
   * A list kept under one localStorage key, with the same list on the account as { items: [...] }.
   * spec: { kind, key (localStorage), clean(item) -> item|null, id(item), max, legacy?(storage) -> items }.
   * Items carry `at` (when added or last used): newest first, and the newer one wins when both devices have it.
   */
  function createList(spec, storage, onChange) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const byAt = (a, b) => (b.at || 0) - (a.at || 0);
    function normalize(raw) {
      const src = Array.isArray(raw) ? raw : raw && Array.isArray(raw.items) ? raw.items : [];
      const seen = new Set(), out = [];
      for (const x of src) {
        const o = spec.clean(x);
        if (!o) continue;
        const k = spec.id(o);
        if (seen.has(k)) continue;
        seen.add(k);
        o.at = Number(x.at) || 0;
        out.push(o);
      }
      return { items: out.sort(byAt).slice(0, spec.max) };
    }
    const merge3 = (base, mine, theirs) => normalize({
      items: SC().mergeList(base ? base.items : null, mine.items, theirs ? theirs.items : [], spec.id, {
        pick: (m, t) => ((m.at || 0) >= (t.at || 0) ? m : t),
        sort: byAt,
      }),
    });
    let cache = null;
    function load() {
      if (cache) return cache;
      let raw = null;
      try { raw = JSON.parse(store.getItem(spec.key) || 'null'); } catch {}
      if (raw == null && spec.legacy) { try { raw = spec.legacy(store); } catch {} }
      cache = normalize(raw);
      return cache;
    }
    function save(state, { quiet } = {}) {
      cache = normalize(state);
      try { store.setItem(spec.key, JSON.stringify(cache)); } catch {}
      if (!quiet && onChange) { try { onChange(cache); } catch {} }
      return cache;
    }
    const list = {
      kind: spec.kind, normalize, merge3, load, save,
      clear() { cache = { items: [] }; try { store.setItem(spec.key, JSON.stringify(cache)); } catch {} },
      items: () => load().items,
      has: (o) => { const c = spec.clean(o); return !!c && load().items.some((x) => spec.id(x) === spec.id(c)); },
      /** Put it at the top (or move it there). */
      add(o, at = Date.now()) {
        const c = spec.clean(o);
        if (!c) return null;
        const k = spec.id(c);
        save({ items: [{ ...c, at }, ...load().items.filter((x) => spec.id(x) !== k)] });
        return c;
      },
      remove(o) {
        const c = spec.clean(o);
        if (!c) return false;
        const k = spec.id(c), before = load().items.length;
        save({ items: load().items.filter((x) => spec.id(x) !== k) });
        return load().items.length < before;
      },
      empty() { save({ items: [] }); },
    };
    return list;
  }

  /* ---------- The lists ---------- */
  const songOf = (s) => (s && typeof s.videoId === 'string' && s.videoId
    ? { videoId: s.videoId.slice(0, 40), title: str(s.title), artist: str(s.artist), album: str(s.album), duration: str(s.duration, 12), art: str(s.art, 600), kind: 'song' }
    : null);
  const SPECS = {
    music_history: {
      kind: 'music_history', key: 'sahra.musicHistory.v2', max: 50, id: (s) => s.videoId, clean: songOf,
      // Before 1.1.3: an array, newest first, with no times.
      legacy: (st) => { const l = JSON.parse(st.getItem('sahra.musicHistory') || '[]'); return Array.isArray(l) ? l.map((s, i) => ({ ...s, at: l.length - i })) : null; },
    },
    music_searches: {
      kind: 'music_searches', key: 'sahra.musicSearches.v2', max: 12,
      id: (x) => x.q.toLowerCase(),
      clean: (x) => { const q = String(typeof x === 'string' ? x : x?.q || '').trim().slice(0, 120); return q.length >= 2 ? { q } : null; },
      legacy: (st) => { const l = JSON.parse(st.getItem('sahra.musicRecent.v1') || '[]'); return Array.isArray(l) ? l.filter((q) => typeof q === 'string').map((q, i) => ({ q, at: l.length - i })) : null; },
    },
    mylist: {
      kind: 'mylist', key: 'sahra.myList.v2', max: 3000,
      id: (x) => x.p + '|' + x.kind + '|' + x.id,
      // No stream addresses: an M3U address can carry the provider's login. They are found again when played.
      clean: (x) => (x && x.p && x.kind && x.id != null && x.id !== ''
        ? { p: str(x.p, 40), kind: str(x.kind, 20), id: str(String(x.id), 120), name: str(x.name), logo: str(x.logo, 600), ext: str(x.ext, 10), ...(x.m3uItem ? { m3uItem: true } : {}), raw: { rating: str(String(x.raw?.rating ?? ''), 10) } }
        : null),
    },
    // The IPTV playlists themselves, logins included, so a device newly signed in to the account has them
    // ready (Omar chose this on Dec 27, 2026; before it each device kept its playlists to itself). One entry
    // per provider (providerKey). App.applyPlaylists turns the list into the device's own playlists.
    playlists: {
      kind: 'playlists', key: 'sahra.playlists.v1', max: 50, id: (x) => x.k,
      clean: (x) => {
        if (!x || (x.type !== 'xtream' && x.type !== 'm3u')) return null;
        const o = { type: x.type, name: str(x.name, 120) || 'IPTV', server: str(x.server, 400), username: str(x.username, 200), password: str(x.password, 200), m3u: str(x.m3u, 2000) };
        if (o.type === 'xtream' ? !(o.server && o.username) : !o.m3u) return null;
        return { k: providerKey(o), ...o };
      },
    },
    // Things the person closed for good (an X on a home banner), the same on every device.
    dismissed: {
      kind: 'dismissed', key: 'sahra.dismissed.v1', max: 50, id: (x) => x.id,
      clean: (x) => { const id = str(typeof x === 'string' ? x : x?.id, 60); return /^[a-z0-9_.:-]+$/i.test(id) ? { id } : null; },
    },
  };

  /** Which IPTV provider a playlist is, the same on every device, without its login: a short hash of
   * the server (or M3U address without its query) and the user name. */
  function providerKey(acc) {
    if (!acc) return '';
    let base = '';
    if (acc.type === 'xtream') base = 'x|' + String(acc.server || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '') + '|' + String(acc.username || '').trim();
    else base = 'm|' + String(acc.m3u || acc.url || acc.server || '').trim().replace(/[?#].*$/, '').replace(/^https?:\/\//i, '').toLowerCase();
    let h1 = 0x811c9dc5, h2 = 5381;
    for (let i = 0; i < base.length; i++) { const c = base.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0; h2 = (Math.imul(h2, 33) + c) >>> 0; }
    return 'p' + h1.toString(36) + h2.toString(36);
  }

  /* ---------- Wiring (in Sahra) ---------- */
  const lists = {}, syncs = {}, listeners = {};
  function list(kind) {
    if (!lists[kind]) {
      lists[kind] = createList(SPECS[kind], undefined, () => { sync(kind)?.schedule(); });
    }
    return lists[kind];
  }
  function sync(kind) {
    if (typeof Account === 'undefined') return null;
    return (syncs[kind] ||= SC().createSync({
      name: 'doc.' + kind, store: list(kind), normalize: list(kind).normalize, merge3: list(kind).merge3,
      remote: Account.docRemote('user_docs', kind), userId: () => Account.user?.id || null, delayMs: 1500,
    }));
  }
  /** A list made while Sahra runs (a ready site's My list). Same spec as SPECS; returns the list. */
  function register(spec) {
    if (!SPECS[spec.kind]) {
      SPECS[spec.kind] = spec;
      if (started && typeof Account !== 'undefined' && Account.user?.id) sync(spec.kind).pull().then((changed) => { if (changed) notify(spec.kind); });
    }
    return list(spec.kind);
  }
  const notify = (kind) => { for (const fn of listeners[kind] || []) { try { fn(); } catch {} } };
  /** fn runs when the list changed because of another device. */
  function on(kind, fn) { (listeners[kind] ||= []).push(fn); }
  function pullAll() { for (const kind of Object.keys(SPECS)) sync(kind)?.poll().then((changed) => { if (changed) notify(kind); }); }
  let started = false;
  function start() {
    if (started || typeof Account === 'undefined') return;
    started = true;
    let who = Account.user?.id || null;
    Account.on(() => {
      const id = Account.user?.id || null;
      if (id === who) return;
      who = id;
      if (id) for (const kind of Object.keys(SPECS)) sync(kind).pull().then((changed) => { if (changed) notify(kind); });
    });
    const before = Account.beforeSignOut, after = Account.onSignedOut;
    Account.beforeSignOut = async () => { await Promise.all([before?.(), ...Object.keys(SPECS).map((k) => sync(k).flush())]); };
    Account.onSignedOut = (id) => { after?.(id); for (const kind of Object.keys(SPECS)) { sync(kind).signedOut(id); notify(kind); } };
    SC().every('userDocs', () => { if (Account.user?.id) pullAll(); });
    if (Account.user?.id) pullAll();
  }

  const api = { createList, providerKey, SPECS, list, sync, on, start, register };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
