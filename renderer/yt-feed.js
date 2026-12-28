/* Your subscriptions' videos, newest first, all the way down, as on YouTube's own Subscriptions page.
 * Each channel's uploads list is read a page at a time, and the lists are merged by date: before the next
 * video is chosen, every channel whose read part is used up reads its next page, so a channel that posts
 * rarely still lands in its right place. No DOM and no network (fetchPage is given): node tests run it
 * (test/yt-feed.test.js). */
const YTFeed = (() => {
  /** lists: playlist ids. fetchPage(id, token) → { items: [{ videoId, published }], next: token or '' }.
   *  Returns { next(n) → up to n more videos, got: every video given so far, done }. */
  function merger(lists, fetchPage, { batch = 8 } = {}) {
    const state = [...new Set(lists)].map((id) => ({ id, buf: [], token: '', done: false }));
    const seen = new Set();
    const got = [];
    const fill = async (s) => {
      let r = null;
      try { r = await fetchPage(s.id, s.token); } catch { r = null; }
      const items = (r?.items || []).filter((v) => v && v.videoId);
      s.buf.push(...items);
      s.token = r?.next || '';
      if (!r || !s.token || !items.length) s.done = true;
    };
    let chain = Promise.resolve();
    const pager = {
      got,
      get done() { return state.every((s) => s.done && !s.buf.length); },
      /** Calls wait for one another, so two scrolls never read the same page twice. */
      next(n = 40) { const p = chain.then(() => take(n)); chain = p.catch(() => null); return p; },
    };
    async function take(n) {
      const out = [];
      while (out.length < n) {
        const need = state.filter((s) => !s.done && !s.buf.length);
        for (let i = 0; i < need.length; i += batch) await Promise.all(need.slice(i, i + batch).map(fill));
        let best = null;
        for (const s of state) if (s.buf.length && (!best || String(s.buf[0].published) > String(best.buf[0].published))) best = s;
        if (!best) break;
        const v = best.buf.shift();
        if (seen.has(v.videoId)) continue;
        seen.add(v.videoId);
        out.push(v);
      }
      got.push(...out);
      return out;
    }
    return pager;
  }
  /** The same kind of pager over one list that comes in order already. first: its first part, read before.
   *  fetchPage(token) → { items, more }. */
  function paged(first, fetchPage) {
    const seen = new Set(), got = [];
    let part = first, chain = Promise.resolve();
    async function take(n) {
      const out = [];
      while (out.length < n && part) {
        for (const v of part.items) if (!seen.has(v.videoId)) { seen.add(v.videoId); out.push(v); }
        const token = part.more;
        if (!token) { part = null; break; }
        if (out.length >= n) { part = { items: [], more: token }; break; }
        part = await fetchPage(token).catch(() => null);
      }
      got.push(...out);
      return out;
    }
    return { got, get done() { return !part; }, next(n = 15) { const p = chain.then(() => take(n)); chain = p.catch(() => null); return p; } };
  }
  return { merger, paged };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = YTFeed;
