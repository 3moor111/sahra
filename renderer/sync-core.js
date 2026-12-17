/* Keeping one document (the music library, saved links, My List, ...) the same on every device
 * signed in to the same Sahra account.
 *
 * Each device keeps its own copy and, for each account, the account copy as it was the last time
 * they agreed (the "base"). To send or bring changes, a device reads the account copy, works out
 * what this device changed since the base and what the others changed, puts both together, and
 * writes the result back only if nobody wrote in between (otherwise it reads again and retries).
 * So a like on the phone and a like on the computer a minute later are both kept, a delete on one
 * device is a delete everywhere, and nothing waits for the screen to be opened: the hub at the end
 * of the file looks for news every minute while Sahra is open, and when it comes back to the front.
 *
 * The first time a device meets the account copy there is no base: the two are joined, nothing lost.
 *
 * Pure parts (mergeList, createSync) run in node tests with fakes. */
const SyncCore = (() => {
  const json = (x) => JSON.stringify(x === undefined ? null : x);
  const sameJson = (a, b) => json(a) === json(b);

  /**
   * Three-way merge of a list of things that each have a key.
   * base: the list both sides last agreed on, or null (first meeting: everything from both is kept).
   * Kept: what both still have, plus what either side added. Gone: what either side removed.
   * pick(m, t, b): the value when both sides have it (default: the side that changed it, else theirs).
   * sort(a, b): an order for the result; without it the order of the side that moved things is kept,
   * with the other side's additions next to their old neighbours.
   */
  function mergeList(base, mine, theirs, key, { pick, sort } = {}) {
    const index = (list) => { const m = new Map(); for (const x of Array.isArray(list) ? list : []) { const k = x == null ? null : key(x); if (k != null && k !== '' && !m.has(k)) m.set(k, x); } return m; };
    const B = base ? index(base) : null, M = index(mine), T = index(theirs);
    const keep = (k) => (B && B.has(k) ? M.has(k) && T.has(k) : M.has(k) || T.has(k));
    const value = (k) => {
      const m = M.get(k), t = T.get(k);
      if (m === undefined) return t;
      if (t === undefined) return m;
      const b = B ? B.get(k) : undefined;
      if (pick) return pick(m, t, b);
      return b !== undefined && !sameJson(m, b) && sameJson(t, b) ? m : t;
    };
    const keys = (map) => [...map.keys()];
    // Did this device move things around (same things, another order)? Then its order leads.
    const moved = (() => {
      if (!B) return false;
      const a = keys(B).filter((k) => M.has(k)), b = keys(M).filter((k) => B.has(k));
      return a.some((k, i) => k !== b[i]);
    })();
    const lead = moved ? keys(M) : keys(T), other = moved ? keys(T) : keys(M);
    const out = lead.filter(keep);
    const pos = new Map(out.map((k, i) => [k, i]));
    other.forEach((k, i) => {
      if (pos.has(k) || !keep(k)) return;
      let at = 0;
      for (let j = i - 1; j >= 0; j--) if (pos.has(other[j])) { at = out.indexOf(other[j]) + 1; break; }
      out.splice(at, 0, k);
      pos.set(k, at);
    });
    const res = out.map(value);
    if (sort) res.sort(sort);
    return res;
  }

  /** A single value: the side that changed it since the base wins (theirs when both did). */
  function mergeValue(base, mine, theirs) {
    if (base === undefined) return mine !== undefined && mine !== null && mine !== '' ? mine : theirs;
    return !sameJson(mine, base) && sameJson(theirs, base) ? mine : theirs;
  }

  /**
   * Keeps a store in step with its account copy.
   * name: names the flags on this device ('musicLib' keeps 'sahra.musicLib.synced.<user>').
   * store: { load(), save(state, { quiet: true }), clear() }.
   * normalize(raw): any value -> valid state. merge3(base|null, mine, theirs|null) -> state.
   * remote: { pull() -> { state, ver } | null (no copy yet) | undefined (can't read: offline, no table),
   *           push(state, ver|null) -> new ver; throws an error with .conflict when someone wrote first,
   *           peek?() -> ver | null | undefined: cheap look at the account copy's version }.
   * Older callers may pass pull() -> state and push(state) -> anything: then no version is used.
   */
  function createSync({ name, store, normalize, merge3, remote, userId, storage, delayMs = 1000 }) {
    const flags = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const flagKey = (id) => `sahra.${name}.synced.${id}`;
    const baseKey = (id) => `sahra.${name}.base.${id}`;
    const same = (a, b) => sameJson(normalize(a), normalize(b));
    const synced = (id) => { try { return flags.getItem(flagKey(id)) === '1'; } catch { return false; } };
    const readBase = (id) => { try { const b = JSON.parse(flags.getItem(baseKey(id)) || 'null'); return b && typeof b === 'object' && 'state' in b ? b : null; } catch { return null; } };
    const writeBase = (id, state, ver) => {
      try { flags.setItem(baseKey(id), JSON.stringify({ state: normalize(state), ver: ver == null ? null : String(ver) })); flags.setItem(flagKey(id), '1'); } catch {}
    };
    const unwrap = (got) => {
      if (got && typeof got === 'object' && 'state' in got && 'ver' in got && Object.keys(got).length === 2) return { theirs: got.state == null ? null : got.state, ver: got.ver == null ? null : String(got.ver) };
      return { theirs: got == null ? null : got, ver: null };
    };
    let timer = null, chain = Promise.resolve(false);

    async function once(first) {
      const id = userId();
      if (!id) return false;
      if (!first && !synced(id)) return false; // the first meeting comes from a pull, never from a quick push
      for (let tries = 0; tries < 5; tries++) {
        let got;
        try { got = await remote.pull(); } catch { got = undefined; }
        if (got === undefined || userId() !== id) return false;
        const { theirs, ver } = unwrap(got);
        // Nothing between the read and the save waits, so a change made meanwhile is never lost.
        const mine = store.load();
        let base = null;
        if (synced(id)) {
          const b = readBase(id);
          // Synced by an older Sahra (no base kept): it held the account copy, so this device's copy is the base.
          base = b ? b.state : mine;
        }
        const merged = normalize(merge3(base == null ? null : normalize(base), normalize(mine), theirs == null ? null : normalize(theirs)));
        const changed = !same(merged, mine);
        if (changed) store.save(merged, { quiet: true });
        if (theirs == null || !same(merged, theirs)) {
          let nv;
          try { nv = await remote.push(merged, ver); } catch (e) {
            if (e && e.conflict) continue; // someone wrote first: read again
            return changed; // offline: the base stays old, so next time this device's changes are still seen
          }
          if (userId() !== id) return changed;
          writeBase(id, merged, nv === undefined ? ver : nv);
        } else writeBase(id, merged, ver);
        return changed;
      }
      return false;
    }
    const run = (first) => (chain = chain.then(() => once(first)).catch(() => false));

    return {
      synced: () => { const id = userId(); return !!id && synced(id); },
      /** A change on this device: send it shortly (quick changes make one send). */
      schedule() { if (!userId()) return; clearTimeout(timer); timer = setTimeout(() => run(false), delayMs); },
      flush() { clearTimeout(timer); return run(false); },
      /** Bring the account copy and send this device's changes. Resolves true when the copy here changed. */
      pull() { clearTimeout(timer); return run(true); },
      /** Like pull, but first a cheap look: nothing is read when nothing changed anywhere. */
      async poll() {
        const id = userId();
        if (!id) return false;
        const b = synced(id) && readBase(id);
        if (b && b.ver && remote.peek) {
          let v;
          try { v = await remote.peek(); } catch { v = undefined; }
          if (v === undefined) return false;
          if (v != null && String(v) === b.ver && same(store.load(), b.state)) return false;
        }
        return run(true);
      },
      /** Signing out: what belongs to the account leaves this device with it. */
      signedOut(id) {
        clearTimeout(timer);
        if (!id || !synced(id)) return;
        store.clear();
        try { flags.removeItem(flagKey(id)); flags.removeItem(baseKey(id)); } catch {}
      },
    };
  }

  /* ---------- The hub: look for news while Sahra is open ---------- */
  const pollers = new Map();
  let started = false, last = 0;
  function tick(force) {
    const now = Date.now();
    if (!force && now - last < 20000) return;
    last = now;
    for (const [name, fn] of pollers) { try { Promise.resolve(fn()).catch(() => {}); } catch {} }
  }
  /** Each named poller runs every minute while Sahra is in front (every 5 minutes behind), and on coming back. */
  function every(name, fn) {
    pollers.set(name, fn);
    if (started || typeof document === 'undefined') return;
    started = true;
    let n = 0;
    setInterval(() => { n++; if (!document.hidden || n % 5 === 0) tick(true); }, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
    addEventListener('focus', () => tick());
    addEventListener('online', () => tick(true));
  }

  const api = { mergeList, mergeValue, createSync, every, tick };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
