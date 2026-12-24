/* The parts of browsing that can be wrong without a screen: what to ask a catalog for (and where to start),
 * how a stream list should be ordered, and which one to offer first.
 *
 * Cinemeta's catalogs take `skip` and give a full page at a time; nothing here decides how many to fetch, only
 * what to ask for next. A stream's quality and seeders are written in its label and its detail line by the
 * addons (Torrentio writes "👤 1234 💾 2.5 GB"), so they are read out of the text rather than guessed. */
const LibraryBrowse = (() => {
  const PAGE = 50; // what a catalog gives per page (Cinemeta gives 50, not the 100 it advertises)
  const ROW = 24; // what a home row shows before "More"
  const MODES = ['quality', 'seeders', 'addon'];
  const KEY = 'sahra.lib.sort';

  /** The extra for a catalog request: the filters that are set, and where to start. null when there are none. */
  function extra({ genre, skip, search } = {}) {
    const e = {};
    if (search) e.search = String(search);
    if (genre) e.genre = String(genre);
    if (Number(skip) > 0) e.skip = String(Math.round(Number(skip)));
    return Object.keys(e).length ? e : null;
  }

  /** A full page means there is probably another one. */
  const hasMore = (list, size = PAGE) => Array.isArray(list) && list.length >= size;

  // A cam is checked first: it says "1080p" and still looks like a cam, so it must not win.
  const QUALITY = [
    [/\b(cam|hdcam|ts|tc|scr|screener|dvdscr)\b/i, 1],
    [/\b(2160p|4k|uhd)\b/i, 2160], [/\b1440p\b/i, 1440], [/\b1080p\b/i, 1080], [/\b720p\b/i, 720],
    [/\b(576p|480p|360p)\b/i, 480],
  ];

  /** How good the picture is said to be: 2160 down to 480, 1 for a cam, 0 when nothing says. */
  function quality(stream) {
    const text = `${(stream && stream.label) || ''} ${(stream && stream.detail) || ''}`;
    for (const [re, q] of QUALITY) if (re.test(text)) return q;
    return 0;
  }

  /** Seeders, as the addons write them: "👤 1234", "Seeders: 12", "S:12", "12 seeds". 0 when nothing says. */
  function seeders(stream) {
    const text = `${(stream && stream.detail) || ''} ${(stream && stream.label) || ''}`;
    const m = /👤\s*([\d,]{1,7})/.exec(text)
      || /\bseeders?\s*[:=]?\s*([\d,]{1,7})/i.exec(text)
      || /\bseeds?\s*[:=]?\s*([\d,]{1,7})/i.exec(text)
      || /\bs\s*[:=]\s*([\d,]{1,7})\b/i.exec(text)
      || /\b([\d,]{1,7})\s*seeds?\b/i.exec(text);
    return m ? Number(String(m[1]).replace(/,/g, '')) || 0 : 0;
  }

  /** The list in the order asked for. 'addon' keeps it exactly as the addons gave it. */
  function sortStreams(streams, mode) {
    const list = Array.isArray(streams) ? [...streams] : [];
    if (mode === 'seeders') list.sort((a, b) => seeders(b) - seeders(a) || quality(b) - quality(a));
    else if (mode !== 'addon') list.sort((a, b) => quality(b) - quality(a) || seeders(b) - seeders(a));
    return list;
  }

  /** The one to offer first: the best picture with the most seeders behind it. */
  const best = (streams) => sortStreams(streams, 'quality')[0] || null;

  /** The remembered choice, 'quality' unless the person picked another. */
  function read(storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    try {
      const v = store && store.getItem(KEY);
      return MODES.includes(v) ? v : 'quality';
    } catch { return 'quality'; }
  }
  function write(mode, storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const v = MODES.includes(mode) ? mode : 'quality';
    try { store && store.setItem(KEY, v); } catch {}
    return v;
  }

  const api = { PAGE, ROW, MODES, KEY, extra, hasMore, quality, seeders, sortStreams, best, read, write };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
