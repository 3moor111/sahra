/* MyCima (Cimawbas) inside Sahra: reads the site's own pages into plain lists for Sahra's MyCima screens
 * (mycima.js), and finds the video file inside each video server's page, so the film or episode plays in
 * Sahra's own player. The site's pages, its ads and its pop-ups are never shown.
 *
 * Where the data comes from (seen on the live site, December 2026; it is a PHP Melody site):
 *  - vid.mycima.cc/index.php        the home page: the latest episodes, the latest films, then carousels
 *                                   (a category each). Every card is an <li> with a link to watch.php?vid=<id>.
 *  - /movies.php, /all-series.php, /episodes.php, /category.php?cat=<slug>, /search.php?keyw=<q>
 *                                   lists of the same cards, 24 a page (&page=N), a pager at the bottom.
 *  - /watch.php?vid=<id>            a title's page: its story, its cast, its categories, and for a series
 *                                   its seasons (#Season1… with a link to each episode's own watch.php).
 *                                   An episode's page lists the same seasons. Nothing says which series an
 *                                   episode belongs to, so a series is named by its first episode's id.
 *  - /embed.php?vid=<id>            the player: one iframe to the first video server (liiivideo.com).
 *  - /downloads.php?vid=<id>        the other servers (Mixdrop…), as download links.
 *  - the server's page packs the player's setup with "p,a,c,k,e,d"; the unpacked setup holds the video's
 *    address (an .m3u8, or Mixdrop's wurl).
 * No DOM and no network here: it runs in node tests (test/mycima-core.test.js). Every reader returns empty
 * answers rather than failing when the site changes its pages. */
const MycimaCore = (() => {
  const BASE = 'https://vid.mycima.cc';

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#039': "'", '#39': "'", apos: "'", nbsp: ' ' };
  const unescape = (s) => String(s || '').replace(/&(#x?[0-9a-f]+|[a-z]+|#039);/gi, (m, e) => {
    if (ENT[e] != null) return ENT[e];
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return m;
  });
  const text = (html) => unescape(String(html || '').replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

  // The site's own addresses: vid.mycima.cc, and the other mycima.cc names it sends some viewers to (w10…).
  // Their title pages are asked at vid.mycima.cc; their pictures stay where they are.
  const MC_HOST = /^(?:[a-z0-9-]+\.)*mycima\.cc$/i;
  const canon = (u) => {
    try {
      const x = new URL(u);
      if (!MC_HOST.test(x.hostname) || /^vid\.mycima\.cc$/i.test(x.hostname) || /^\/(uploads|templates|images?|img|assets)\//i.test(x.pathname)) return u;
      return BASE + x.pathname + x.search + x.hash;
    } catch { return u; }
  };
  const abs = (u) => {
    u = unescape(u || '').trim();
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return canon(u);
    if (u.startsWith('//')) return canon('https:' + u);
    return BASE + (u.startsWith('/') ? '' : '/') + u;
  };

  const VID = '[0-9a-z]{5,20}';
  const titleUrl = (id) => `${BASE}/watch.php?vid=${id}`;
  /** An episode's address as Sahra keeps it: the episode's page, with the series it belongs to (the site
   *  itself ignores the extra word). Continue watching groups the episodes of one series by it. */
  const episodeUrl = (show, ep) => `${BASE}/watch.php?vid=${ep}&show=${show}`;

  /** What a MyCima address is: { kind: 'title', id } for a film's or series' page, { kind: 'episode', id: the
   *  series, ep } for an episode kept by Sahra, or null. */
  function route(url) {
    let u;
    try { u = new URL(url, BASE); } catch { return null; }
    if (!MC_HOST.test(u.hostname) || !/^\/(watch|play|embed|downloads)\.php$/i.test(u.pathname)) return null;
    const id = u.searchParams.get('vid');
    if (!id || !new RegExp('^' + VID + '$', 'i').test(id)) return null;
    const show = u.searchParams.get('show');
    if (show && new RegExp('^' + VID + '$', 'i').test(show)) return { kind: 'episode', id: show, ep: id };
    return { kind: 'title', id };
  }

  // ---------- Names ----------
  /** "مسلسل البئر الأسود الحلقة 2 الثانية يوتيوب" → "البئر الأسود"; "مشاهدة فيلم Dune 2026 مترجم" → "Dune 2026". */
  function nameOf(raw) {
    let s = text(raw);
    s = s.replace(/^مشاهدة\s+/, '').replace(/^(فيلم|مسلسل|انمي|أنمي|برنامج|الانمي)\s+/, '');
    s = s.replace(/\s*(?:الحلقة|حلقة|الحلقه)\s*\d+.*$/, '');
    for (let i = 0; i < 4; i++) s = s.replace(/\s+(كاملة?|مترجمة?|مدبلجة?|اون\s*لاين|أون\s*لاين|يوتيوب|مباشر|بجودة.*)$/, '');
    return s.trim();
  }
  const langOf = (raw) => (/مدبلج/.test(raw) ? 'مدبلج' : /مترجم/.test(raw) ? 'مترجم' : '');
  const yearOf = (raw) => (String(raw).match(/\b(19[5-9]\d|20[0-3]\d)\b/) || [])[1] || '';
  const episodeNo = (raw) => { const m = String(raw).match(/(?:الحلقة|حلقة|الحلقه)\s*(\d+)/); return m ? +m[1] : null; };
  const kindOf = (raw) => (episodeNo(raw) != null ? 'episode' : /فيلم/.test(raw) ? 'movie' : /^(مشاهدة\s+)?(مسلسل|انمي|أنمي|برنامج)/.test(text(raw)) ? 'show' : 'title');

  // ---------- Cards (rows on the home page, lists, search) ----------
  const attr = (tag, n) => unescape((String(tag).match(new RegExp('\\b' + n + '\\s*=\\s*"([^"]*)"', 'i')) || [])[1] || '');

  /** The cards in a piece of a page: each <li> that links to a watch page. */
  function cards(html) {
    const out = [];
    const seen = new Set();
    for (const m of String(html || '').matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
      const li = m[1];
      const a = li.match(new RegExp('<a\\s[^>]*href="((?:https?:)?(?://[a-z0-9.-]+)?/?watch\\.php\\?vid=(' + VID + ')[^"]*)"[^>]*>', 'i'));
      if (!a) continue;
      const id = a[2].toLowerCase();
      if (seen.has(id)) continue;
      // The link with the title, then the picture: the lazy picture's real address is in data-echo.
      const tagged = [...li.matchAll(/<a\s[^>]*href="[^"]*watch\.php\?vid=[^"]*"[^>]*>/gi)].map((x) => x[0]);
      const raw = tagged.map((x) => attr(x, 'title')).find(Boolean) || text((li.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i) || [])[1]);
      if (!raw) continue;
      const img = (li.match(/<img\s[^>]*>/i) || [''])[0];
      const pic = attr(img, 'data-echo') || attr(img, 'data-src') || attr(img, 'src');
      const rating = (li.match(/class="rating"[^>]*>\s*([\d.]+)/i) || [])[1] || '';
      const ribbon = text((li.match(/class="hot"[^>]*>([\s\S]*?)<\/span>/i) || [])[1]);
      const duration = text((li.match(/class="pm-label-duration"[^>]*>([\s\S]*?)<\/span>/i) || [])[1]);
      seen.add(id);
      const kind = kindOf(raw);
      const no = episodeNo(raw);
      out.push({
        kind, id, url: titleUrl(id), title: nameOf(raw), raw: text(raw),
        poster: /melody-lzld|^data:/.test(pic) ? '' : abs(pic),
        year: yearOf(raw), lang: langOf(raw + ' ' + ribbon), number: no,
        facts: [langOf(raw + ' ' + ribbon), ribbon.replace(/مدبلج|مترجم/g, '').trim()].filter(Boolean).slice(0, 2),
        rating: +rating > 0 ? rating : '', duration,
      });
    }
    return out;
  }

  /** The home page: rows of cards, each with the heading above it. The row of the latest episodes is named so. */
  function home(html) {
    html = String(html || '');
    const rows = [];
    const re = /<ul class="[^"]*\b(?:pm-ul-browse-videos|pm-ul-carousel-videos)\b[^"]*"[^>]*>/gi;
    let m, prevEnd = 0;
    while ((m = re.exec(html))) {
      const end = html.indexOf('</ul>', m.index);
      if (end < 0) break;
      const before = html.slice(Math.max(prevEnd, m.index - 1500), m.index);
      // A row's name is the <h2> above it (the banner link above the first row is an <h4>, not a name).
      const heads = [...before.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)].map((x) => text(x[1])).filter(Boolean);
      const items = cards(html.slice(m.index, end));
      prevEnd = end;
      if (!items.length) continue;
      const allEps = items.filter((x) => x.kind === 'episode').length > items.length / 2;
      rows.push({ title: heads[heads.length - 1] || '', episodes: allEps, items });
    }
    return { rows };
  }

  /** A list page: { items, page, last } (the pager's active number and its highest). */
  function list(html) {
    html = String(html || '');
    const items = cards(html);
    const pager = (html.match(/<ul class="pagination[\s\S]*?<\/ul>/i) || [''])[0];
    let last = 1;
    for (const m of pager.matchAll(/[?&]page=(\d+)/g)) last = Math.max(last, +m[1]);
    const cur = (pager.match(/<li class="active">\s*<a[^>]*>\s*(\d+)/i) || [])[1];
    return { items, page: cur ? +cur : 1, last };
  }

  /** Search suggestions and results are the same cards; an episode the site lists on its own becomes its
   *  series' name once (one card each). */
  function works(items) {
    const out = [], seen = new Set();
    for (const it of items || []) {
      const k = it.kind === 'episode' ? 'show:' + it.title.toLowerCase() : it.id;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(it);
    }
    return out;
  }

  // ---------- A title's page ----------
  /** A film's, series' or episode's page: { kind, id, title, name, poster, thumb, year, lang, story, cast,
   *  cats, seasons: [{ id, name, episodes: [{ id, number, title, url, now }] }], show, number }. */
  function details(html, url) {
    html = String(html || '');
    const meta = (p) => unescape((html.match(new RegExp(`<meta\\s+(?:property|name)="${p}"\\s+content="([^"]*)"`, 'i')) || [])[1] || '');
    const h1 = text((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]) || meta('og:title');
    const raw = h1 || text((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]);
    const r = route(url || meta('og:url')) || {};
    const desc = (html.match(/itemprop="description">([\s\S]*?)<div class="video-info-container"/i) || html.match(/itemprop="description">([\s\S]{0,6000})/i) || [])[1] || '';
    const paras = [...desc.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((x) => text(x[1])).filter(Boolean);
    const cast = (paras.find((p) => /^فريق التمثيل/.test(p)) || '').replace(/^فريق التمثيل\s*[:：]?\s*/, '');
    const story = shortStory(paras.find((p) => !/^فريق التمثيل/.test(p)) || meta('og:description'));
    const pic = (desc.match(/<img\s[^>]*src="([^"]*uploads\/articles\/[^"]+)"/i) || [])[1];
    const cats = [];
    const catBox = (html.match(/class="info-label">\s*الاقسام\s*<\/div>\s*<div class="info-value">([\s\S]*?)<\/div>\s*<\/div>/i) || [])[1] || '';
    for (const c of catBox.matchAll(/<a[^>]*>([\s\S]*?)<\/a>/gi)) { const n = text(c[1]); if (n && !cats.includes(n)) cats.push(n); }

    // Seasons: the tab buttons name them, #SeasonN holds each one's episode links.
    const names = new Map();
    for (const b of html.matchAll(/openCity\(event,\s*'(Season\d+)'\)[^>]*>([\s\S]*?)<\/button>/gi)) names.set(b[1], text(b[2]));
    const seasons = [];
    for (const s of html.matchAll(/<div id="(Season\d+)"[^>]*class="tabcontent"[^>]*>([\s\S]*?)<\/ul>/gi)) {
      const episodes = [];
      const seenEp = new Set();
      for (const a of s[2].matchAll(/<a\s[^>]*>[\s\S]*?<\/a>/gi)) {
        const tag = a[0].slice(0, a[0].indexOf('>') + 1);
        const id = (attr(tag, 'href').match(new RegExp('watch\\.php\\?vid=(' + VID + ')', 'i')) || [])[1];
        if (!id || seenEp.has(id)) continue;
        seenEp.add(id);
        const label = text(a[0]);
        episodes.push({ id: id.toLowerCase(), number: episodeNo(label) ?? episodeNo(attr(tag, 'title')) ?? 0, title: attr(tag, 'title'), url: titleUrl(id), now: /\bactive\b/.test(attr(tag, 'class')) });
      }
      episodes.sort((x, y) => x.number - y.number);
      const n = +s[1].replace(/\D/g, '');
      seasons.push({ id: s[1], name: names.get(s[1]) || '', n, episodes });
    }
    seasons.sort((x, y) => x.n - y.n);
    const first = seasons.find((s) => s.episodes.length)?.episodes[0];
    const kind = seasons.length ? 'show' : 'movie';
    const year = yearOf(raw) || (cats.map(yearOf).find(Boolean) || '');
    const name = nameOf(raw);
    return {
      kind, id: r.id || (meta('og:url').match(/vid=(\w+)/) || [])[1] || '',
      title: name, raw, lang: langOf(raw), year,
      poster: pic ? abs(pic) : '', thumb: abs(meta('og:image').includes('thumbs/') ? meta('og:image') : ''),
      story, cast, cats, seasons,
      // The series is named by its first episode; an episode's own page says which one it is.
      show: first ? first.id : '', number: episodeNo(raw), episode: seasons.flatMap((s) => s.episodes).find((e) => e.now)?.id || '',
    };
  }
  /** The site's story starts with the same advertising sentence on every page; the story itself comes after. */
  function shortStory(s) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    // Most pages carry only a search-engine blurb ("مشاهدة وتنزيل فيلم … اون لاين كامل …"), not a story: left out.
    if (/^مشاهدة (?:وتنزيل|وتحميل|و تحميل)|اون\s*لاين كامل|شاهد (?:فور يو|ماي سيما|ايجي بست)/.test(s)) return '';
    return s.length > 420 ? s.slice(0, 417).replace(/\s+\S*$/, '') + '…' : s;
  }

  // ---------- Playing: the video servers ----------
  const embedAddress = (id) => `${BASE}/embed.php?vid=${id}`;
  const downloadsAddress = (id) => `${BASE}/downloads.php?vid=${id}`;

  /** The player page's iframe: the first server's own page. */
  function embedFrame(html) {
    const m = String(html || '').match(/id="video_player_container"[\s\S]{0,600}?<iframe[^>]*\ssrc="([^"]+)"/i) || String(html || '').match(/<iframe[^>]*\ssrc="(https?:[^"]+)"/i);
    return m ? unescape(m[1]) : '';
  }
  /** The other servers on the downloads page, turned into the player pages Sahra can read. Only Mixdrop's
   *  works from there (the others' pages change their address or give no file). */
  function downloadServers(html) {
    const out = [];
    for (const m of String(html || '').matchAll(/href="(https?:\/\/(?:[a-z0-9-]+\.)*(?:mixdrop|mxdrop)\.[a-z]{2,4}\/[fe]\/([a-z0-9]+)[^"]*)"/gi)) {
      const u = new URL(unescape(m[1]));
      const page = `${u.origin}/e/${m[2]}`;
      if (!out.some((s) => s.page === page)) out.push({ name: 'Mixdrop', page });
    }
    return out;
  }

  /** Dean Edwards' packer ("eval(function(p,a,c,k,e,d)…") turned back into the script it hides. */
  function unpack(src) {
    const m = String(src || '').match(/eval\(function\(p,a,c,k,e,[dr]\)\{[\s\S]*?\}\('((?:[^'\\]|\\[\s\S])*)',\s*(\d+),\s*(\d+),\s*'((?:[^'\\]|\\[\s\S])*)'\.split\('\|'\)/);
    if (!m) return '';
    const p = m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
    const a = +m[2];
    let c = +m[3];
    const k = m[4].split('|');
    const enc = (n) => (n < a ? '' : enc(Math.floor(n / a))) + ((n = n % a) > 35 ? String.fromCharCode(n + 29) : n.toString(36));
    const dict = {};
    while (c--) dict[enc(c)] = k[c] || enc(c);
    return p.replace(/\b\w+\b/g, (w) => (dict[w] != null ? dict[w] : w));
  }

  /** The video file inside a server's page: { url, kind: 'hls'|'file' } or null. */
  function mediaIn(html) {
    const sources = [String(html || '')];
    for (const block of String(html || '').match(/eval\(function\(p,a,c,k,e,[dr]\)[\s\S]*?\.split\('\|'\)[^)]*\)\)/g) || []) sources.push(unpack(block));
    for (const s of sources) {
      const hls = s.match(/["'](https?:\/\/[^"'\s]+?\.m3u8[^"'\s]*)["']/i);
      if (hls) return { url: hls[1].replace(/\\\//g, '/'), kind: 'hls' };
      const md = s.match(/wurl\s*=\s*["']((?:https?:)?\/\/[^"']+)["']/i);
      if (md) return { url: md[1].startsWith('//') ? 'https:' + md[1] : md[1], kind: 'file' };
      const mp4 = s.match(/(?:file|src)\s*:\s*["'](https?:\/\/[^"'\s]+?\.mp4[^"'\s]*)["']/i);
      if (mp4) return { url: mp4[1], kind: 'file' };
    }
    return null;
  }

  // ---------- Lists the tabs open ----------
  /** The categories under Films and Series (the site's own, by their address words). */
  const CATS = {
    movies: [['all-english-movies', 'أجنبي'], ['5-cimawbas-aflam-3arby', 'عربي'], ['indian-movies-cimawbas', 'هندي'], ['the-anime-movies-cimawbas', 'كرتون وأنمي'],
      ['the-korean-movies', 'كوري'], ['turkey-movie', 'تركي'], ['Asian-movies', 'آسيوي'], ['Movies-2026', '2026'], ['movies-2025-cimawbas', '2025'], ['movies-2024-cimawbas', '2024']],
    series: [['english-series-1', 'أجنبية'], ['1-cimawbas-mosalsalat-3araby', 'عربية'], ['moslslat-turkeya', 'تركية'], ['animition-cimawbas', 'أنمي'], ['korean-series', 'كورية'], ['Asian-series', 'آسيوية']],
  };
  const LISTS = { movies: '/movies.php', series: '/all-series.php', episodes: '/episodes.php' };
  /** The address of a list's page n: a tab (movies, series, episodes), or a category of one. */
  const listAddress = (which, page = 1, cat = '') => {
    const u = cat ? new URL(BASE + '/category.php') : new URL(BASE + (LISTS[which] || LISTS.movies));
    if (cat) { u.searchParams.set('cat', cat); u.searchParams.set('page', page); u.searchParams.set('order', 'DESC'); } else if (page > 1) u.searchParams.set('page', page);
    return u.toString();
  };
  const searchAddress = (q, page = 1) => `${BASE}/search.php?keywords=${encodeURIComponent(String(q || '').trim())}${page > 1 ? '&page=' + page : ''}`;

  return { BASE, CATS, route, titleUrl, episodeUrl, nameOf, langOf, episodeNo, kindOf, cards, home, list, works, details, embedAddress, downloadsAddress, embedFrame, downloadServers, unpack, mediaIn, listAddress, searchAddress, text, unescape };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = MycimaCore;
