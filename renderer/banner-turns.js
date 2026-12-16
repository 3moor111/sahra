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

  return { GAP, MAX, start, choose, due };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = BannerTurns;
