/* Turns for the trending film and series on the home banner (renderer/app.js loadPicks). No DOM: it runs in
 * node tests (test/banner-turns.test.js).
 *
 * They used to be the first trending title every time, so the banner showed the same film and series for
 * days. Now each opening of the app starts on the next title, and while the app stays open the slide moves
 * on to the next one when it comes round again, but only once a while has passed (GAP), so it doesn't
 * change every time it shows. */
const BannerTurns = (() => {
  const GAP = 15 * 60 * 1000;
  const MAX = 6;

  /** Where to start in a list of n titles, read from storage under key; the next opening starts one on. */
  function start(storage, key, n) {
    if (!(n > 0)) return 0;
    let turn = 0;
    try {
      turn = ((parseInt(storage.getItem(key), 10) || 0) % n + n) % n;
      storage.setItem(key, String((turn + 1) % n));
    } catch {}
    return turn;
  }

  /** The titles to take turns with: the ones in the playlist when two or more are (so the button plays them
   *  straight away), else the top ones. At most MAX. */
  function choose(items, inList) {
    const top = (items || []).slice(0, MAX);
    const mine = (items || []).filter((x, i) => inList && inList[i]).slice(0, MAX);
    return mine.length >= 2 ? mine : mine.length ? [mine[0], ...top.filter((x) => x !== mine[0])].slice(0, MAX) : top;
  }

  /** A slide coming round again moves on only if GAP has passed since it last changed. */
  function due(changedAt, now, gap = GAP) {
    return !(changedAt > 0) || now - changedAt >= gap;
  }

  /** Videos from the channels the person comes back to: only channels met twice or more in what they watched
   *  and liked (one video watched once says little), most watched first, one video from each.
   *  watched: the channel name of each of those; videos: candidates, newest or best first. */
  function favorites(watched, videos) {
    const name = (s) => String(s || '').trim().toLowerCase();
    const count = new Map();
    for (const c of watched || []) if (name(c)) count.set(name(c), (count.get(name(c)) || 0) + 1);
    const best = new Map();
    for (const v of videos || []) {
      const c = name(v.channel);
      if (count.get(c) >= 2 && !best.has(c)) best.set(c, v);
    }
    return [...best.keys()].sort((a, b) => count.get(b) - count.get(a)).map((c) => best.get(c));
  }

  return { GAP, MAX, start, choose, due, favorites };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = BannerTurns;
