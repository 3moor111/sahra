/* Laroza inside Sahra: reads the site's own pages into plain lists for Sahra's Laroza screens (laroza.js),
 * and finds the video file inside each video server's page, so the film or episode plays in Sahra's own
 * player. The site's pages, its ads and its pop-ups are never shown.
 *
 * Where the data comes from (seen on the live site, December 2026):
 *  - laroza-tv.cyou/home.24         the home page: embedded JSON hero slides, then rows of .thumbnail cards.
 *  - /category.php?cat=<slug>&page= films / series / plays / TV programs by category, with sortby=date|views|rating|title.
 *  - /category.php                  all categories (foreign, Arabic, Indian, Asian, anime, dubbed, Turkish, Ramadan...).
 *  - /moslslat4.php?&page=<n>       the series directory (cards linking to view-serie1.php?ser=<id>).
 *  - /newvideos1.php                newly added episodes/videos.
 *  - /topvideos1.php                most viewed.
 *  - /search.php?keywords=<q>&page= search results (also used for live suggestions).
 *  - /view-serie1.php?ser=<id>      a series' page (poster, story, category, counts, episodes video.php?vid=<id>).
 *  - /video.php?vid=<id>            a film or episode page (title, poster, story, duration, play link, episode select).
 *  - /play.php?vid=<id>             the player page (<ul class="WatchList"> with data-embed-url for each server,
 *                                   plus episode select and /download.php?vid=<id>).
 *  - the server's page (okhd.site, film77.xyz, mixdrop.*, mp4plus.org, vidoba.org, anafast.org...) holds an
 *    .m3u8 or .mp4 directly or inside a packed ("p,a,c,k,e,d") script.
 * No DOM and no network here: it runs in node tests (test/laroza-core.test.js). */
const LarozaCore = (() => {
  const BASE = 'https://laroza-tv.cyou';

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#039': "'", '#39': "'", apos: "'", nbsp: ' ' };
  const unescape = (s) => String(s || '').replace(/&(#x?[0-9a-f]+|[a-z]+|#039);/gi, (m, e) => {
    if (ENT[e] != null) return ENT[e];
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return m;
  });
  const text = (html) => unescape(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const cleanTitle = (t) => text(t).replace(/^مشاهدة\s+/, '').replace(/\s*(كامل\s*)?(اون\s*لاين|أون\s*لاين)\s*(HD)?$/i, '').trim();

  // Accept Laroza's main domain and common mirrors (e.g. laroza-tv.cyou, laroza.now, *.laroza*.*).
  const LZ_HOST = /^(?:[a-z0-9-]+\.)*laroza(?:-[a-z0-9]+)?\.[a-z]{2,8}$/i;
  const canon = (u) => {
    try {
      const x = new URL(u);
      if (!LZ_HOST.test(x.hostname) || /^laroza-tv\.cyou$/i.test(x.hostname) || /^\/(uploads|templates|images?|img|assets)\//i.test(x.pathname)) return u;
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

  /** What a Laroza address is: { kind: 'video'|'play'|'series'|'cat'|'list'|'home'|'search', id, cat, q }. */
  function route(url) {
    let u;
    try { u = new URL(url, BASE); if (!LZ_HOST.test(u.hostname)) return null; } catch { return null; }
    const p = u.pathname.toLowerCase();
    if (p.endsWith('/video.php')) {
      const id = u.searchParams.get('vid');
      return id ? { kind: 'video', id } : null;
    }
    if (p.endsWith('/play.php')) {
      const id = u.searchParams.get('vid');
      return id ? { kind: 'play', id } : null;
    }
    if (p.endsWith('/view-serie1.php') || p.endsWith('/view-serie.php')) {
      const id = u.searchParams.get('ser');
      return id ? { kind: 'series', id } : null;
    }
    if (p.endsWith('/category.php')) {
      const cat = u.searchParams.get('cat') || '';
      return { kind: 'cat', cat };
    }
    if (p.endsWith('/moslslat4.php') || p.endsWith('/newvideos1.php') || p.endsWith('/topvideos1.php')) {
      return { kind: 'list', path: u.pathname };
    }
    if (p.endsWith('/search.php')) return { kind: 'search', q: u.searchParams.get('keywords') || '' };
    if (p === '/' || p.startsWith('/home')) return { kind: 'home' };
    return null;
  }

  // ---------- Card parsing ----------
  const isSeriesTitle = (t) => /مسلسل|الحلقة|حلقة|موسم/.test(t || '');

  function cardFromThumb(block) {
    const linkM = block.match(/<a\s[^>]*href=["']([^"']*video\.php\?vid=([^"'&#]+)[^"']*)["'][^>]*>/i);
    if (!linkM) return null;
    const url = abs(linkM[1]);
    const id = linkM[2];
    const h3 = block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
    const titleAttr = (linkM[0].match(/\btitle=["']([^"']+)["']/i) || [])[1];
    const imgTag = (block.match(/<img\s[^>]*>/i) || [])[0] || '';
    const at = (tag, n) => (tag.match(new RegExp('\\b' + n + '=["\']([^"\']*)["\']', 'i')) || [])[1] || '';
    const title = cleanTitle((h3 && h3[1]) || titleAttr || at(imgTag, 'alt') || '');
    if (!title) return null;
    const poster = abs(at(imgTag, 'data-original-thumbnail') || at(imgTag, 'data-src') || at(imgTag, 'src'));
    const dur = (block.match(/pm-label-duration[^>]*>\s*([^<]+)/i) || [])[1];
    const badge = (block.match(/class=["']hot["'][^>]*>\s*([^<]+)/i) || [])[1];
    const facts = [badge ? text(badge) : '', dur ? text(dur) : ''].filter(Boolean);
    return {
      kind: isSeriesTitle(title) ? 'episode' : 'movie',
      id, url, title, poster, backdrop: poster,
      facts, duration: dur ? text(dur) : '',
      year: (title.match(/\b(19|20)\d{2}\b/) || [])[0] || '',
    };
  }

  /** Cards in a chunk of HTML: tries .thumbnail blocks, then .lr-series-card blocks, then loose links. */
  function cardsIn(html) {
    html = String(html || '');
    const out = [];
    const seen = new Set();

    // 1. Standard PHP Melody video thumbnails
    const thumbs = html.split(/<div\s+class=["']thumbnail["']/i).slice(1);
    for (const chunk of thumbs) {
      const end = chunk.search(/<div\s+class=["'](?:col-|row|clearfix)/i);
      const c = cardFromThumb(end > 0 ? chunk.slice(0, end) : chunk.slice(0, 2200));
      if (c && !seen.has(c.url)) { seen.add(c.url); out.push(c); }
    }

    // 2. Series directory cards (.lr-series-card -> view-serie1.php?ser=...)
    for (const m of html.matchAll(/<a\s[^>]*class=["'][^"']*lr-series-card[^"']*["'][^>]*href=["']([^"']*view-serie\d*\.php\?ser=([^"'&#]+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const url = abs(m[1]);
      if (seen.has(url)) continue;
      seen.add(url);
      const inner = m[3];
      const imgTag = (inner.match(/<img\s[^>]*>/i) || [])[0] || '';
      const at = (tag, n) => (tag.match(new RegExp('\\b' + n + '=["\']([^"\']*)["\']', 'i')) || [])[1] || '';
      const h3 = inner.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
      const titleAttr = (m[0].match(/\btitle=["']([^"']+)["']/i) || [])[1];
      const title = text((h3 && h3[1]) || titleAttr || '');
      if (!title) continue;
      const poster = abs(at(imgTag, 'data-original-thumbnail') || at(imgTag, 'data-src') || at(imgTag, 'src'));
      out.push({ kind: 'series', id: m[2], url, title, poster, backdrop: poster, facts: [], year: '' });
    }

    if (out.length) return out;
    return cardsLoose(html);
  }

  /** Loose fallback: any link to video.php?vid= or view-serie*.php?ser=. */
  function cardsLoose(html) {
    html = String(html || '');
    const out = [];
    const seen = new Map();
    const re = /<a\s[^>]*href=["']([^"']*(?:video\.php\?vid=|view-serie\d*\.php\?ser=)[^"'#\s]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html))) {
      const url = abs(m[1]);
      const r = route(url);
      if (!r || (r.kind !== 'video' && r.kind !== 'series')) continue;
      const tag = m[0].slice(0, m[0].indexOf('>') + 1);
      const inner = m[2];
      const imgTag = (inner.match(/<img\s[^>]*>/i) || [])[0] || '';
      const at = (s, n) => (s.match(new RegExp('\\b' + n + '=["\']([^"\']*)["\']', 'i')) || [])[1] || '';
      const title = cleanTitle(at(tag, 'title') || at(imgTag, 'alt') || text(inner));
      const poster = abs(at(imgTag, 'data-original-thumbnail') || at(imgTag, 'data-src') || at(imgTag, 'src'));
      const had = seen.get(url);
      if (had) { if (!had.title && title) had.title = title; if (!had.poster && poster) had.poster = poster; continue; }
      if (!title || /^(شاهد|مشاهدة|عرض|المزيد|watch|play)$/i.test(title)) continue;
      const it = { kind: r.kind === 'series' ? 'series' : (isSeriesTitle(title) ? 'episode' : 'movie'), id: r.id, url, title, poster, backdrop: poster, facts: [], year: '' };
      seen.set(url, it);
      out.push(it);
    }
    return out;
  }

  function scan(html) {
    html = String(html || '');
    const n = (re) => (html.match(re) || []).length;
    return `${Math.round(html.length / 1024)} KB · thumbs ${n(/class="thumbnail"/gi)} · video ${n(/video\.php\?vid=/gi)} · series ${n(/view-serie\d*\.php\?ser=/gi)} · img ${n(/<img\s/gi)}`;
  }

  // ---------- Home page ----------
  function home(html) {
    html = String(html || '');
    const hero = [];
    const jm = html.match(/\[\s*\{\s*"title"\s*:[\s\S]*?\}\s*\]/);
    if (jm) {
      try {
        const arr = JSON.parse(jm[0]);
        for (const s of arr) {
          if (!s || !s.link || !s.title) continue;
          const url = abs(s.link);
          const r = route(url);
          if (!r) continue;
          hero.push({
            kind: r.kind === 'series' ? 'series' : (isSeriesTitle(s.title) ? 'episode' : 'movie'),
            id: r.id || '', url,
            title: cleanTitle(s.title),
            poster: abs(s.img || s.optimizedImg || ''),
            backdrop: abs(s.heroImg || s.img || s.optimizedImg || ''),
            year: String(s.year || ''),
            rating: String(s.rating || ''),
            story: text(s.desc || '').replace(/\s*شاهد بدون تحميل[\s\S]*$/, '').slice(0, 400),
            facts: Array.isArray(s.genre) ? s.genre.map(text).filter(Boolean) : [],
          });
        }
      } catch {}
    }

    // Parse sections/rows: each row starts with a section heading (h3 or h2) + "عرض الكل" link
    const rows = [];
    const secRe = /<h3[^>]*class=["'][^"']*["'][^>]*>([\s\S]*?)<\/h3>|<h3[^>]*>\s*(?:<a[^>]*href=["']([^"']*)["'][^>]*>)?([\s\S]*?)(?:<\/a>)?\s*<\/h3>/gi;
    // Better: split by <h3 ...> headings that contain a category/newvideos link or known Arabic row titles
    const rowHeads = [...html.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gi)]
      .map((m) => ({ index: m.index, raw: m[1], title: text(m[1]), link: (m[1].match(/href=["']([^"']*(?:category\.php\?cat=|newvideos1\.php)[^"']*)["']/i) || [])[1] || '' }))
      .filter((h) => h.title && h.title.length < 40 && !h.raw.includes('video.php') && /أخر الاضافات|افلام|مسلسلات|مسرحيات|برامج|رمضان|انمي|أنمي/.test(h.title));

    rowHeads.forEach((h, i) => {
      const next = i + 1 < rowHeads.length ? rowHeads[i + 1].index : html.length;
      const seg = html.slice(h.index, next);
      const items = cardsIn(seg);
      if (items.length) rows.push({ title: h.title, link: h.link ? abs(h.link) : '', items });
    });

    if (!rows.length) {
      const items = cardsIn(html);
      if (items.length) rows.push({ title: '', link: '', items });
    }
    return { hero, rows };
  }

  // ---------- Lists, categories & pagination ----------
  function parsePagination(html) {
    const pages = [...String(html || '').matchAll(/[?&]page=(\d+)/gi)].map((m) => +m[1]).filter((n) => n > 0 && n < 10000);
    const active = (String(html || '').match(/class=["'][^"']*active[^"']*["'][^>]*>\s*<a[^>]*>\s*(\d+)\s*<\/a>/i) || [])[1];
    return { page: active ? +active : 1, last: pages.length ? Math.max(...pages, active ? +active : 1) : 1 };
  }

  function list(html) {
    const items = cardsIn(html);
    const { page, last } = parsePagination(html);
    return { items, page, last };
  }

  /** Categories parsed from /category.php or the nav menu: [{ slug, label, group }]. */
  function categories(html) {
    html = String(html || '');
    const out = [];
    const seen = new Set();
    for (const m of html.matchAll(/<a\s[^>]*href=["'][^"']*category\.php\?cat=([^"'&#]+)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const slug = m[1].trim();
      const label = text(m[2]);
      if (!slug || !label || label.length > 40 || /عرض الكل|الأفلام|الأقسام|تصفح/.test(label)) continue;
      if (seen.has(slug)) continue;
      seen.add(slug);
      out.push({ slug, label });
    }
    return out;
  }

  // ---------- Series page (view-serie1.php?ser=<id>) ----------
  function seriesDetails(html, url) {
    html = String(html || '');
    const r = route(url) || {};
    const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1];
    const meta = (p) => unescape((html.match(new RegExp(`<meta\\s+property=["']${p}["']\\s+content=["']([^"']*)["']`, 'i')) || [])[1] || '');
    const posterM = html.match(/class=["']ls-poster["'][^>]*src=["']([^"']+)["']/i);
    const descM = html.match(/id=["']ls-description["'][^>]*>([\s\S]*?)<\/div>/i);
    const kickerM = html.match(/class=["']ls-kicker["'][^>]*>([\s\S]*?)<\/p>/i);
    const counts = [...(html.match(/class=["']ls-overview-counts["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '').matchAll(/<span[^>]*>([\s\S]*?)<\/span>/gi)].map((x) => text(x[1])).filter(Boolean);

    // Episodes: all unique video.php?vid= links inside the main content
    const mainIdx = html.indexOf('<main');
    const body = mainIdx >= 0 ? html.slice(mainIdx) : html;
    const episodes = [];
    const seen = new Set();
    for (const m of body.matchAll(/<a\s[^>]*href=["']([^"']*video\.php\?vid=([^"'&#]+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const epUrl = abs(m[1]);
      const epId = m[2];
      if (seen.has(epId)) continue;
      const lbl = text(m[3]);
      if (/شاهد|تشغيل|ابدأ|Watch/i.test(lbl) && episodes.length) continue;
      seen.add(epId);
      const imgTag = (m[3].match(/<img\s[^>]*>/i) || [])[0] || '';
      const poster = abs((imgTag.match(/\bsrc=["']([^"']+)["']/i) || [])[1] || '');
      const numM = lbl.match(/(?:الحلقة|حلقة|Episode|EP)\s*(\d+)/i);
      episodes.push({
        id: epId,
        number: numM ? +numM[1] : episodes.length + 1,
        title: lbl.replace(/^\s*▶\s*/, '').trim() || `الحلقة ${episodes.length + 1}`,
        url: epUrl,
        poster,
      });
    }
    return {
      kind: 'series',
      id: r.id || (html.match(/data-series-id=["']([^"']+)["']/i) || [])[1] || '',
      title: h1 ? text(h1) : meta('og:title').split('-')[0].trim(),
      poster: posterM ? abs(posterM[1]) : abs(meta('og:image')),
      backdrop: posterM ? abs(posterM[1]) : abs(meta('og:image')),
      story: descM ? text(descM[1]) : text(meta('og:description')),
      category: kickerM ? text(kickerM[1]) : '',
      facts: counts,
      episodes,
    };
  }

  // ---------- Video / Episode page (video.php?vid=<id>) ----------
  function videoDetails(html, url) {
    html = String(html || '');
    const r = route(url) || {};
    const meta = (p) => unescape((html.match(new RegExp(`<meta\\s+property=["']${p}["']\\s+content=["']([^"']*)["']`, 'i')) || [])[1] || '');
    const titleM = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
    const descM = html.match(/itemprop=["']description["'][^>]*>([\s\S]*?)<\/div>/i);
    const thumbM = (html.match(/thumb_url:\s*["']([^"']+)["']/i) || [])[1];
    const playM = (html.match(/href=["']([^"']*play\.php\?vid=[^"']+)["']/i) || [])[1];
    const serLinkM = (html.match(/href=["']([^"']*view-serie\d*\.php\?ser=[^"']+)["']/i) || [])[1];
    const id = r.id || (playM ? (playM.match(/vid=([^&#]+)/) || [])[1] : '') || '';
    const title = cleanTitle(meta('og:title') || titleM);

    // Episodes dropdown (<select class="episodeoption">)
    const episodes = [];
    const seen = new Set();
    for (const m of html.matchAll(/<option\s[^>]*value=["']([^"']*video\.php\?vid=([^"'&#]+)[^"']*)["'][^>]*>([\s\S]*?)<\/option>/gi)) {
      const epId = m[2];
      if (seen.has(epId)) continue;
      seen.add(epId);
      const lbl = text(m[3]);
      const numM = lbl.match(/(\d+)/);
      episodes.push({ id: epId, number: numM ? +numM[1] : episodes.length + 1, title: lbl, url: abs(m[1]) });
    }

    return {
      kind: episodes.length || isSeriesTitle(title) ? 'episode' : 'movie',
      id,
      title,
      poster: abs(thumbM || meta('og:image')),
      backdrop: abs(thumbM || meta('og:image')),
      story: descM ? text(descM[1]) : text(meta('og:description')),
      play: playM ? abs(playM) : (id ? `${BASE}/play.php?vid=${encodeURIComponent(id)}` : ''),
      seriesUrl: serLinkM ? abs(serLinkM) : '',
      episodes,
      year: (title.match(/\b(19|20)\d{2}\b/) || [])[0] || '',
    };
  }

  // ---------- Play page (play.php?vid=<id>) ----------
  function playPage(html) {
    html = String(html || '');
    const servers = [];
    const seen = new Set();
    // Primary: <li data-embed-id="..." data-embed-url="...">
    for (const m of html.matchAll(/data-embed-url=["']([^"']+)["']/gi)) {
      const url = unescape(m[1]).trim();
      if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);
      let name = '';
      try { name = new URL(url).hostname.replace(/^(www|mp\d+|rty\d+|s\d+)\./i, ''); } catch {}
      servers.push({ id: String(servers.length + 1), name: name || `Server ${servers.length + 1}`, url });
    }
    // Fallback: iframe src
    if (!servers.length) {
      for (const m of html.matchAll(/<iframe[^>]*\ssrc=["'](https?:\/\/[^"']+)["']/gi)) {
        const url = unescape(m[1]).trim();
        if (seen.has(url) || /google|doubleclick|facebook|twitter|adsystem/i.test(url)) continue;
        seen.add(url);
        let name = '';
        try { name = new URL(url).hostname.replace(/^www\./i, ''); } catch {}
        servers.push({ id: String(servers.length + 1), name: name || `Server ${servers.length + 1}`, url });
      }
    }
    const dlM = (html.match(/href=["']([^"']*download\.php\?vid=[^"']+)["']/i) || [])[1];
    const episodes = [];
    const epSeen = new Set();
    for (const m of html.matchAll(/<option\s[^>]*value=["']([^"']*video\.php\?vid=([^"'&#]+)[^"']*)["'][^>]*>([\s\S]*?)<\/option>/gi)) {
      const epId = m[2];
      if (epSeen.has(epId)) continue;
      epSeen.add(epId);
      const lbl = text(m[3]);
      const numM = lbl.match(/(\d+)/);
      episodes.push({ id: epId, number: numM ? +numM[1] : episodes.length + 1, title: lbl, url: abs(m[1]) });
    }
    return { servers, download: dlM ? abs(dlM) : '', episodes };
  }

  // ---------- Server order & media extraction ----------
  // Tested live (December 2026):
  // okhd.site (HLS 720p), film77.xyz (HLS 720p), mixdrop (MP4), mp4plus (MP4), vidoba (HLS 480p), anafast (HLS 480p)
  const SERVER_ORDER = ['okhd', 'film77', 'mixdrop', 'mp4plus', 'vidoba', 'anafast', 'vidmoly', 'uqload', 'lulustream'];
  function orderServers(servers) {
    const rank = (s) => {
      const h = String(s?.name || s?.url || '').toLowerCase();
      const i = SERVER_ORDER.findIndex((k) => h.includes(k));
      return i < 0 ? SERVER_ORDER.length : i;
    };
    return [...(servers || [])].sort((a, b) => rank(a) - rank(b));
  }

  function unpack(src) {
    const m = String(src || '').match(/eval\(function\(p,a,c,k,e,[dr]\)\{[\s\S]*?\}\('((?:[^'\\]|\\[\s\S])*)',\s*(\d+),\s*(\d+),\s*'((?:[^'\\]|\\[\s\S])*)'\.split\('\|'\)/);
    if (!m) return '';
    let p = m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
    const a = +m[2];
    let c = +m[3];
    const k = m[4].split('|');
    const enc = (n) => (n < a ? '' : enc(Math.floor(n / a))) + ((n = n % a) > 35 ? String.fromCharCode(n + 29) : n.toString(36));
    const dict = {};
    while (c--) dict[enc(c)] = k[c] || enc(c);
    return p.replace(/\b\w+\b/g, (w) => (dict[w] != null ? dict[w] : w));
  }

  function mediaIn(html) {
    const sources = [String(html || '')];
    for (const block of String(html || '').match(/eval\(function\(p,a,c,k,e,[dr]\)[\s\S]*?\.split\('\|'\)[^)]*\)\)/g) || []) {
      sources.push(unpack(block));
    }
    for (const s of sources) {
      const hls = s.match(/["'](https?:\/\/[^"'\s]+?\.m3u8[^"'\s]*)["']/i);
      if (hls) return { url: hls[1].replace(/\\\//g, '/'), kind: 'hls' };
      const md = s.match(/wurl\s*=\s*["']((?:https?:)?\/\/[^"']+)["']/i);
      if (md) return { url: md[1].startsWith('//') ? 'https:' + md[1] : md[1], kind: 'file' };
      const mp4 = s.match(/(?:file|src)\s*[:=]\s*["'](https?:\/\/[^"'\s]+?\.mp4[^"'\s]*)["']/i);
      if (mp4) return { url: mp4[1].replace(/\\\//g, '/'), kind: 'file' };
      const mp4any = s.match(/["'](https?:\/\/[^"'\s]+?\.mp4[^"'\s]*)["']/i);
      if (mp4any) return { url: mp4any[1].replace(/\\\//g, '/'), kind: 'file' };
      const hlsUnq = s.match(/(https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*)/i);
      if (hlsUnq) return { url: hlsUnq[1].replace(/\\\//g, '/'), kind: 'hls' };
    }
    return null;
  }

  // ---------- Addresses ----------
  const homeAddress = () => `${BASE}/home.24`;
  const seriesListAddress = (page = 1) => `${BASE}/moslslat4.php${page > 1 ? '?&page=' + page : ''}`;
  const newAddress = (page = 1) => `${BASE}/newvideos1.php${page > 1 ? '?&page=' + page : ''}`;
  const topAddress = (page = 1) => `${BASE}/topvideos1.php${page > 1 ? '?&page=' + page : ''}`;
  const catsAddress = () => `${BASE}/category.php`;
  const catAddress = (slug, page = 1, sort = '') => {
    const u = new URL(`${BASE}/category.php`);
    if (slug) u.searchParams.set('cat', slug);
    if (page > 1) u.searchParams.set('page', page);
    if (sort) u.searchParams.set('sortby', sort);
    return u.toString();
  };
  const searchAddress = (q, page = 1) => `${BASE}/search.php?keywords=${encodeURIComponent(String(q || '').trim())}${page > 1 ? '&page=' + page : ''}`;
  const playAddress = (id) => `${BASE}/play.php?vid=${encodeURIComponent(String(id || ''))}`;
  const videoAddress = (id) => `${BASE}/video.php?vid=${encodeURIComponent(String(id || ''))}`;
  const seriesAddress = (id) => `${BASE}/view-serie1.php?ser=${encodeURIComponent(String(id || ''))}`;

  return {
    BASE, LZ_HOST, SERVER_ORDER,
    route, canon, abs, text, unescape, cleanTitle, scan,
    home, list, categories, cardsIn, cardsLoose,
    seriesDetails, videoDetails, playPage,
    orderServers, unpack, mediaIn,
    homeAddress, seriesListAddress, newAddress, topAddress,
    catsAddress, catAddress, searchAddress, playAddress, videoAddress, seriesAddress,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = LarozaCore;
