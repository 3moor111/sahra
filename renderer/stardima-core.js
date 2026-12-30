/* Stardima inside Sahra: reads the site's own pages and data answers into plain lists for Sahra's Stardima
 * screens (stardima.js), and finds the video file inside each video server's page, so the film or episode
 * plays in Sahra's own player. The site's pages, its ads and its pop-ups are never shown.
 *
 * Where the data comes from (the site as rebuilt, seen on 30 December 2026; every page is a web page now):
 *  - www.stardima.com/            the home page: a top carousel, then rows of cards. The address redirects to
 *                                 a mirror (watch-17.stardima.com.im…) whose number changes: never written here.
 *  - /aflam, /mosalsalat, /newrelases, /search?query=…  a grid of cards and the page numbers; the films' and
 *                                 series' filters are the <select> boxes above it.
 *  - /api/suggest?q=…             the search box's suggestions, as JSON.
 *  - /movie/<id>, /tvshow/<id>    a title's page; a series' also has its seasons (?season=N) and episodes, 24
 *                                 at a time (?season=N&from=25).
 *  - /play/<id>, /tvshow/<id>/play/<episode>  the player page: the video page's address (data-src).
 *  - v2.hyperwatching.com/p/<hash>  the video page: one button per server (data-srv).
 *  - v2.hyperwatching.com/embed/<hash>/server/<id>/url  one server's own page ({ watch_url }).
 *  - the server's page (Uqload, Lulustream, Mixdrop…) packs the player's setup with "p,a,c,k,e,d"; the
 *    unpacked setup holds the video's address (an .m3u8 or .mp4).
 * The cartoon songs (music.stardima.com, "نوستالجيا كرتون ستارديما"), seen December 2026:
 *  - /api/songs                   every song as JSON: id, title, youtubeId, durationSeconds, playlistId,
 *                                 likesCount, playsCount, createdAt, visible, lyricsVisible, credits…
 *  - /api/playlists               its four lists: [{ id, name, description }].
 *  - /api/songs/<id>/lyrics       a song's karaoke words, synced line by line: { lyrics: "[mm:ss.xx]line\n…" }.
 *  The songs themselves are YouTube videos, so they play in Sahra's own music player.
 * No DOM and no network here: it runs in node tests (test/stardima-core.test.js). Every reader returns
 * empty answers rather than failing when the site changes its pages. */
const StardimaCore = (() => {
  const BASE = 'https://www.stardima.com';
  const VIDEO_HOST = 'https://v2.hyperwatching.com';

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#039': "'", '#39': "'", apos: "'", nbsp: ' ' };
  const unescape = (s) => String(s || '').replace(/&(#x?[0-9a-f]+|[a-z]+|#039);/gi, (m, e) => {
    if (ENT[e] != null) return ENT[e];
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return m;
  });
  const text = (html) => unescape(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  // The site writes **bold** in its stories (Markdown it never turns into bold): plain words in Sahra.
  const story = (s) => text(s).replace(/\*\*/g, '');
  // Stardima's own addresses: www.stardima.com, and the other addresses it sends some viewers to (for one
  // viewer in Egypt, watch-vc.stardima.com.im). Their title, player and list pages are asked at
  // www.stardima.com, which answers them all; their pictures stay where they are.
  const SD_HOST = /^(?:[a-z0-9-]+\.)*stardima\.com(?:\.[a-z]{2,4})?$/i;
  const canon = (u) => {
    try {
      const x = new URL(u);
      if (!SD_HOST.test(x.hostname) || /^www\.stardima\.com$/i.test(x.hostname) || /^\/(storage|media|images?|img|assets|static|build)\//i.test(x.pathname)) return u;
      return BASE + x.pathname + x.search + x.hash;
    } catch { return u; }
  };
  const abs = (u) => { u = unescape(u || '').trim(); if (!u) return ''; if (/^https?:\/\//i.test(u)) return canon(u); if (u.startsWith('//')) return canon('https:' + u); return BASE + (u.startsWith('/') ? '' : '/') + u; };

  /** What a stardima.com address is: { kind: 'movie'|'show'|'play'|'episode', id, ep } or null. */
  function route(url) {
    let p = '';
    try { const u = new URL(url, BASE); if (!SD_HOST.test(u.hostname)) return null; p = u.pathname; } catch { return null; }
    let m;
    if ((m = p.match(/^\/tvshow\/([^/]+)\/play\/(\d+)\/?$/))) return { kind: 'episode', id: m[1], ep: m[2] };
    if ((m = p.match(/^\/tvshow\/([^/]+)(?:\/play)?\/?$/))) return { kind: 'show', id: m[1] };
    if ((m = p.match(/^\/movie\/([^/]+)\/?$/))) return { kind: 'movie', id: m[1] };
    if ((m = p.match(/^\/play\/([^/]+)\/?$/))) return { kind: 'play', id: m[1] };
    return null;
  }

  // ---------- Cards (rows on the home page, lists, search) ----------

  const attr = (tag, n) => unescape((String(tag).match(new RegExp('(?:^|\\s)' + n + '\\s*=\\s*"([^"]*)"', 'i')) || [])[1] || '');
  const first = (s, re) => (String(s).match(re) || [])[1] || '';
  // The card shapes the site uses: the grid and rows ("card", "card gem"), the top ten, the classics wall,
  // "watched now" and "coming soon". Episode and review cards are left out.
  const CARD = /^(card|t10|cl-c|now-c|soon-c)(\s|$)/;

  /** The cards in a piece of a page: each title's link with its poster, name, year and language. */
  function cardsIn(html) {
    const out = [];
    const seen = new Set();
    const re = /<a\s([^>]*)>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(String(html || '')))) {
      const [, tag, inner] = m;
      if (!CARD.test(attr(tag, 'class'))) continue;
      const url = abs(attr(tag, 'href'));
      const r = route(url);
      if (!r || r.kind === 'episode' || seen.has(url)) continue;
      const img = first(inner, /(<img\s[^>]*>)/i);
      const title = text(first(inner, /<span class="card-title"[^>]*>([\s\S]*?)<\/span>/i) || first(inner, /<b(?:\s[^>]*)?dir="auto"[^>]*>([\s\S]*?)<\/b>/i)) || attr(img, 'alt') || attr(tag, 'title');
      if (!title) continue;
      seen.add(url);
      const facts = [...first(inner, /<span class="card-sub">([\s\S]*)$/i).matchAll(/<span>([\s\S]*?)<\/span>/gi)].map((x) => text(x[1])).filter(Boolean);
      const src = attr(img, 'data-src') || attr(img, 'src');
      // A wide picture (watched now, coming soon) stands as the backdrop: the card crops it.
      const wide = /^(now-c|soon-c)/.test(attr(tag, 'class'));
      out.push({
        kind: r.kind === 'show' ? 'show' : 'movie', id: r.id, ep: null, url, title,
        poster: src && !wide ? abs(src) : '', backdrop: src && wide ? abs(src) : '',
        year: facts.find((f) => /^\d{4}$/.test(f)) || '', facts, story: '', members: false,
      });
    }
    return out;
  }

  /** Cards from any link to a title, for a page whose cards look different from the ones Sahra knows (no
   *  <h3> name, no "Poster for" picture, the address written another way). The name comes from the card's
   *  heading, its picture's alt text, the link's title or its words; the picture from inside the link or just
   *  before it. */
  const SD_LINK = /<a\s[^>]*?href\s*=\s*["']((?:https?:)?(?:\/\/[a-z0-9.-]+)?\/(?:tvshow|movie)\/[^"'#?\s]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const imgOf = (s) => {
    const tags = [...String(s).matchAll(/<img\s[^>]*>/gi)].map((x) => x[0]);
    const tag = tags[tags.length - 1];
    if (!tag) return null;
    const at = (n) => (tag.match(new RegExp('\\b' + n + '\\s*=\\s*["\']([^"\']*)["\']', 'i')) || [])[1] || '';
    return { src: at('data-src') || at('data-lazy-src') || at('src'), alt: at('alt') };
  };
  const sameSite = (u) => abs(u);
  // Words on a button, not a title's name.
  const CTA = /^(شاهد( الآن)?|مشاهدة|المزيد|عرض (الكل|المزيد)|الكل|تفاصيل|watch( now)?|more|see all|view all|details|play)$/i;
  function cardsLoose(html) {
    html = String(html || '');
    const out = [];
    const byUrl = new Map();
    const re = new RegExp(SD_LINK.source, 'gi');
    let m;
    while ((m = re.exec(html))) {
      const url = sameSite(m[1]);
      const r = route(url);
      if (!r || r.kind === 'episode') continue;
      const tag = m[0].slice(0, m[0].indexOf('>') + 1);
      const inner = m[2];
      const h = inner.match(/<h[2-4][^>]*>([\s\S]*?)<\/h[2-4]>/i);
      const own = imgOf(inner);
      const near = own || imgOf(html.slice(Math.max(0, m.index - 1600), m.index));
      const attr = (n) => text((tag.match(new RegExp('\\b' + n + '\\s*=\\s*["\']([^"\']*)["\']', 'i')) || [])[1] || '');
      const words = text(inner);
      const title = (h && text(h[1])) || (own && text(own.alt).replace(/^(poster for|بوستر)\s*/i, '')) || attr('title') || attr('aria-label')
        || (words.length > 1 && words.length < 90 ? words : '');
      const poster = near && near.src && !/^data:/i.test(near.src) ? abs(near.src) : '';
      const had = byUrl.get(url);
      if (had) { if (!had.title) had.title = title; if (!had.poster) had.poster = poster; continue; }
      const it = { kind: r.kind === 'show' ? 'show' : 'movie', id: r.id, ep: null, url, title, poster, facts: [], story: '', members: false };
      byUrl.set(url, it);
      out.push(it);
    }
    return out.filter((x) => x.title && !CTA.test(x.title));
  }

  /** Rows read from the page as the browser drew it ({ title, items: [{ url, title, poster }] }). */
  function fromLinks(rows) {
    const out = [];
    for (const row of [].concat(rows || [])) {
      const items = [];
      const seen = new Set();
      for (const x of [].concat(row?.items || [])) {
        const url = sameSite(String(x?.url || ''));
        const r = route(url);
        if (!r || r.kind === 'episode' || seen.has(url)) continue;
        const title = text(x.title || '').replace(/^(poster for|بوستر)\s*/i, '').slice(0, 120);
        if (!title || CTA.test(title)) continue;
        seen.add(url);
        const poster = /^https?:\/\//i.test(String(x.poster || '')) ? String(x.poster) : '';
        items.push({ kind: r.kind === 'show' ? 'show' : 'movie', id: r.id, ep: null, url, title, poster, facts: [], story: '', members: false });
      }
      if (items.length) out.push({ title: text(row.title || '').slice(0, 80), sub: '', items });
    }
    return out;
  }

  /** A short account of a page Sahra couldn't read, for the error screen and its details. */
  function scan(html) {
    html = String(html || '');
    const n = (re) => (html.match(re) || []).length;
    return `${Math.round(html.length / 1024)} KB · main ${html.indexOf('<main')} · h2 ${n(/<h2[\s>]/gi)} · h3 ${n(/<h3[\s>]/gi)} · tvshow ${n(/\/tvshow\//g)} · movie ${n(/\/movie\//g)} · posters ${n(/Poster for/g)} · img ${n(/<img\s/gi)}`;
  }

  /** The home page: the top carousel's slides, then each row with its name and cards. */
  function home(html) {
    html = String(html || '');
    const hero = [];
    const slideRe = /<article class="slide\b[^"]*"[^>]*>([\s\S]*?)<\/article>/gi;
    let m, end = 0;
    while ((m = slideRe.exec(html))) {
      end = slideRe.lastIndex;
      const a = m[1];
      const url = abs(first(a, /href="((?:https?:\/\/[a-z0-9.-]+)?\/(?:movie|tvshow)\/[^"\/#?]+)"/i));
      const r = route(url);
      if (!r) continue;
      const bg = first(a, /(<img class="slide-bg"[^>]*>)/i);
      const facts = [...first(a, /<div class="slide-meta">([\s\S]*?)<\/div>/i).matchAll(/<span[^>]*>([\s\S]*?)<\/span>/gi)].map((x) => text(x[1])).filter(Boolean);
      const year = first(a, /class="slide-kicker">[\s\S]*?(\d{4})\s*<\/p>/i);
      hero.push({ kind: r.kind === 'show' ? 'show' : 'movie', id: r.id, url,
        title: text(first(a, /<h[12][^>]*>([\s\S]*?)<\/h[12]>/i)), backdrop: abs(attr(bg, 'src')), poster: '', year,
        facts: year ? [year, ...facts] : facts, story: story(first(a, /<p class="slide-desc">([\s\S]*?)<\/p>/i)) });
    }
    const main = html.slice(end || Math.max(0, html.indexOf('<main')));
    const heads = [...main.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)];
    const each = (read) => heads.map((h, i) => ({ title: text(h[1]), sub: '', items: read(main.slice(h.index, i + 1 < heads.length ? heads[i + 1].index : main.length)) })).filter((r) => r.items.length);
    let rows = each(cardsIn);
    // Cards that look different from the ones Sahra knows: any link to a title, row by row, else one row.
    if (!rows.length) rows = each(cardsLoose);
    if (!rows.length) { const items = cardsLoose(html); if (items.length) rows.push({ title: '', sub: '', items }); }
    return { hero, rows };
  }

  /** A list page (films, series, new, search): { items, page, last }. */
  function list(html) {
    html = String(html || '');
    let items = cardsIn(html);
    if (!items.length) items = cardsLoose(first(html, /<div class="grid">([\s\S]*?)<\/main>/i));
    const pager = first(html, /<nav class="pager"[^>]*>([\s\S]*?)<\/nav>/i);
    const nums = [...pager.matchAll(/[?;]page=(\d+)/g)].map((x) => +x[1]);
    const page = +first(pager, /class="pg on"[^>]*href="[^"]*[?;]page=(\d+)/i) || 1;
    return { items, page, last: Math.max(page, ...nums) };
  }

  /** The search box's suggestions ([{ name, url, poster, meta: "مسلسل • 1960 • مدبلج" }]) as cards. */
  function suggestions(json) {
    const d = parse(json);
    return (Array.isArray(d) ? d : []).map((v) => {
      const url = abs(v?.url || ''), r = v && !v.tag && route(url);
      if (!r || !v.name) return null;
      const facts = String(v.meta || '').split('•').map((x) => x.trim()).filter(Boolean);
      return { kind: r.kind === 'show' ? 'show' : 'movie', id: r.id, ep: null, url, title: text(v.name), poster: v.poster ? abs(v.poster) : '',
        year: facts.find((f) => /^\d{4}$/.test(f)) || '', facts, story: '', members: false };
    }).filter(Boolean);
  }

  /** Search results as works only: an episode the site lists on its own becomes its series (one card each),
   *  and is dropped when the series is already there. Films and series pass through unchanged. */
  function works(items) {
    const all = items || [];
    const have = new Set(all.filter((it) => !it.ep).map((it) => it.kind + ':' + it.id));
    const out = [], seen = new Set();
    for (const it of all) {
      let w = it;
      if (it.ep) {
        if (have.has('show:' + it.id)) continue;
        const name = String(it.title || '').replace(/\s*[-–—|:،]?\s*(?:الحلقة|حلقة|episode|ep\.?)\s*\d+.*$/i, '').trim();
        w = { ...it, ep: null, url: `${BASE}/tvshow/${it.id}`, title: name || it.title, kind: 'show' };
      }
      const k = w.kind + ':' + w.id;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(w);
    }
    return out;
  }

  // ---------- A title's page ----------

  /** A film's or series' page: { title, backdrop, poster, year, lang, rating, story, play, kind, id, members,
   *  seasons: [{ id, number }] }. A season's id is what its page is asked with: "<show>?season=2". */
  function details(html, url) {
    html = String(html || '');
    const meta = (p) => unescape(first(html, new RegExp(`<meta\\s+property="${p}"\\s+content="([^"]*)"`, 'i')));
    const facts = {};
    for (const x of first(html, /<dl class="wk-facts">([\s\S]*?)<\/dl>/i).matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi)) facts[text(x[1])] = text(x[2]);
    const h1 = first(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const bg = first(html, /<div class="wk-bg"[^>]*>\s*<img\s[^>]*?src="([^"]+)"/i);
    const poster = first(html, /data-poster="([^"]+)"/i).replace('/t/p/w92/', '/t/p/w342/');
    const play = first(first(html, /<div class="wk-actions">([\s\S]*?)<\/div>/i), /href="(\/(?:play\/[^"]+|tvshow\/[^"\/]+\/play(?:\/\d+)?))"/i);
    const r = route(url || meta('og:url')) || {};
    const kind = r.kind === 'movie' || r.kind === 'play' ? 'movie' : 'show';
    const id = r.id || '';
    let seasons = [...html.matchAll(/<a class="sea-c[^"]*" href="\?season=(\d+)[^"]*"/gi)].map((x) => ({ id: `${id}?season=${x[1]}`, number: +x[1] }));
    if (!seasons.length && /class="epc"/.test(html)) seasons = [{ id, number: 1 }];
    return {
      kind, id,
      title: h1 ? text(h1) : meta('og:title').split('|')[0].trim(),
      backdrop: bg ? abs(bg) : '', poster: abs(poster || meta('og:image')),
      year: facts['سنة الإصدار'] || '', lang: facts['اللغة'] || '',
      rating: (first(html, /class="rate-chip" href="#reviews">[\s\S]*?<b>([\d.]+)<\/b>/i).match(/^(?!0(\.0)?$).*/) || [''])[0],
      story: story(first(html, /<div class="wk-desc">\s*<p[^>]*>([\s\S]*?)<\/p>/i) || meta('og:description')),
      play: play ? abs(play) : '', seasons,
      members: !!facts['الوصول'] && !/مجاني/.test(facts['الوصول']),
    };
  }

  /** A player page: { video: the video page's address, season, number, title }. */
  function playPage(html) {
    html = String(html || '');
    let ld = {};
    try { ld = JSON.parse(first(html, /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i) || '{}'); } catch {}
    const h1 = text(first(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i));
    return {
      video: unescape(first(html, /<div class="player"[^>]*\sdata-src="([^"]+)"/i)),
      season: +first(h1, /الموسم\s*(\d+)/) || 1,
      number: +first(h1, /الحلقة\s*(\d+)/) || null,
      title: ld.name || h1,
    };
  }

  /** One page of a season's episodes: { episodes: [{ id, number, title, video, members }], more: the next
   *  page's address or '' }. */
  function season(html, seasonId) {
    html = String(html || '');
    const episodes = [];
    for (const m of html.matchAll(/<a class="epc[^"]*" href="\/tvshow\/[^"\/]+\/play\/(\d+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
      const raw = text(first(m[2], /<b class="epc-t"[^>]*>([\s\S]*?)<\/b>/i));
      const n = raw.match(/^ح\s*(\d+)\s*(?:[-–:]\s*(.*))?$/);
      const title = n ? n[2] || '' : raw;
      episodes.push({ id: m[1], number: n ? +n[1] : episodes.length + 1, title: /^(episode|ep|الحلقة|حلقة)?\s*\d*$/i.test(title) ? '' : title,
        raw, video: '', members: /للمشتركين|حصري/.test(m[2]) });
    }
    const next = unescape(first(html, /data-ep-more[^>]*>\s*<a[^>]*href="(\?[^"#]*from=\d+)/i));
    const show = String(seasonId || '').split('?')[0];
    return { episodes, more: next && show ? `${BASE}/tvshow/${show}${next}` : '' };
  }

  // ---------- The video page and its servers ----------

  /** The video page's server buttons: { servers: [{ id, name }], hash }. A server still being prepared
   *  (disabled) is left out. */
  function videoPage(html) {
    html = String(html || '');
    const servers = [], seen = new Set();
    for (const m of html.matchAll(/<button\s([^>]*data-srv="(\d+)"[^>]*)>([\s\S]*?)<\/button>/gi)) {
      if (m[2] === '0' || /\sdisabled\b/.test(m[1]) || seen.has(m[2])) continue;
      seen.add(m[2]);
      servers.push({ id: m[2], name: text(m[3]) });
    }
    return { servers, hash: first(html, /data-hash="([^"]+)"/i) };
  }
  const hashOf = (url) => first(url, /hyperwatching\.com\/(?:p|watch|embed|download)\/([A-Za-z0-9]+)/);
  const videoAddress = (hash) => `${VIDEO_HOST}/p/${hash}`;
  const serverUrlAddress = (hash, id) => `${VIDEO_HOST}/embed/${hash}/server/${id}/url`;

  /** A server's answer ({ watch_url }) → the server's own page, without wrappers in front of it
   *  (a page on another site that only frames the real server's page, passing it as ?id=). */
  function serverPage(json) {
    let d = json;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return ''; } }
    let u = String(d?.watch_url || d?.url || '');
    for (let i = 0; i < 3; i++) {
      try {
        const x = new URL(u);
        const inner = x.searchParams.get('id') || x.searchParams.get('url');
        if (inner && /^https?:\/\//i.test(inner) && !/(^|\.)(uqload|lulustream|luluvdo|mixdrop|savefiles|hgcloud|streamhg)\./i.test(x.hostname)) { u = inner; continue; }
      } catch { return ''; }
      break;
    }
    // Mixdrop's file page (/f/) carries no player; its player page is /e/.
    u = u.replace(/^(https?:\/\/[^/]*mi?x?drop[^/]*)\/f\//i, '$1/e/');
    return u;
  }

  /** Dean Edwards' packer ("eval(function(p,a,c,k,e,d)…") turned back into the script it hides. */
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

  /** The video file inside a server's page: { url, kind: 'hls'|'file' } or null. */
  function mediaIn(html) {
    const sources = [String(html || '')];
    for (const block of String(html || '').match(/eval\(function\(p,a,c,k,e,[dr]\)[\s\S]*?\.split\('\|'\)[^)]*\)\)/g) || []) sources.push(unpack(block));
    for (const s of sources) {
      const hls = s.match(/["'](https?:\/\/[^"'\s]+?\.m3u8[^"'\s]*)["']/i);
      if (hls) return { url: hls[1].replace(/\\\//g, '/'), kind: 'hls' };
      // Mixdrop: MDCore.wurl = "//…mp4?…"
      const md = s.match(/wurl\s*=\s*["']((?:https?:)?\/\/[^"']+)["']/i);
      if (md) return { url: md[1].startsWith('//') ? 'https:' + md[1] : md[1], kind: 'file' };
      const mp4 = s.match(/(?:file|src)\s*:\s*["'](https?:\/\/[^"'\s]+?\.mp4[^"'\s]*)["']/i);
      if (mp4) return { url: mp4[1], kind: 'file' };
    }
    return null;
  }

  /** The servers in the order Sahra tries them: the ones whose video played straight in Sahra's player in the
   *  live checks first (Uqload 1080p, Mixdrop 720p); Lulustream's video host often doesn't answer. */
  const SERVER_ORDER = ['uqload', 'mixdrop', 'lulustream', 'streamhg', 'savefiles'];
  function orderServers(servers) {
    const rank = (s) => { const i = SERVER_ORDER.indexOf(String(s.name).toLowerCase()); return i < 0 ? SERVER_ORDER.length : i; };
    return [...servers].sort((a, b) => rank(a) - rank(b));
  }

  /** A list page's filters (films, series): [{ name, title, options: [{ value, label }] }], read from the
   *  page's own <select> boxes, so new categories show up by themselves. "all" is each one's first option. */
  function filters(html) {
    const out = [];
    for (const m of String(html || '').matchAll(/<label class="f"><span>([^<]*)<\/span>\s*<select name="([a-z_]{2,20})">([\s\S]*?)<\/select>/gi)) {
      if (m[2] === 'media') continue; // the list itself already says films or series
      const options = [...m[3].matchAll(/<option([^>]*)>([\s\S]*?)<\/option>/gi)].map((o) => {
        const label = text(o[2]);
        return { value: /value="/.test(o[1]) ? attr(o[1], 'value') || 'all' : label, label };
      }).filter((o) => /^[a-z0-9_-]{1,60}$/i.test(o.value) && o.label);
      if (options.length > 1) out.push({ name: m[2], title: text(m[1]), options });
    }
    return out;
  }

  /** The address to ask a list's page n (films, series, new): JSON when asked with X-Requested-With. */
  const LISTS = { movies: '/aflam', series: '/mosalsalat', new: '/newrelases' };
  const listAddress = (which, page = 1, filter = {}) => {
    const u = new URL(BASE + (LISTS[which] || LISTS.movies));
    if (page > 1) u.searchParams.set('page', page);
    for (const [k, v] of Object.entries(filter || {})) if (v && v !== 'all') u.searchParams.set(k, v);
    return u.toString();
  };
  const searchAddress = (q, page = 1) => `${BASE}/search?query=${encodeURIComponent(String(q || '').trim())}${page > 1 ? '&page=' + page : ''}`;
  const suggestAddress = (q) => `${BASE}/api/suggest?q=${encodeURIComponent(String(q || '').trim())}`;
  const seasonAddress = (id) => `${BASE}/tvshow/${id}`;

  // ---------- The cartoon songs (music.stardima.com) ----------
  const SONGS = 'https://music.stardima.com';
  const songsAddress = () => SONGS + '/api/songs';
  const playlistsAddress = () => SONGS + '/api/playlists';
  const songLyricsAddress = (id) => SONGS + '/api/songs/' + encodeURIComponent(String(id)) + '/lyrics';
  const songPage = (id) => SONGS + '/song/' + encodeURIComponent(String(id));
  const parse = (t) => { try { return typeof t === 'string' ? JSON.parse(t) : t; } catch { return null; } };
  const clock = (sec) => { sec = Math.max(0, Math.round(Number(sec) || 0)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
  /** Arabic written loosely: no diacritics or stretching, one alef, ى as ي, ة as ه, so a search finds the song
   * however it is spelled. */
  const loose = (x) => String(x || '').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  /** Every song the site shows, newest first. */
  const songs = (t) => {
    const a = parse(t);
    if (!Array.isArray(a)) return [];
    const out = [];
    for (const x of a) {
      const vid = String(x?.youtubeId || '').trim();
      if (!x || x.visible === false || !/^[\w-]{6,20}$/.test(vid) || !x.id) continue;
      const sec = Number(x.durationSeconds) || Number(x.duration) || 0;
      const people = [];
      for (const c of [].concat(x.credits || [])) if (c?.name && c.role !== 'approved_by' && !people.includes(c.name)) people.push(c.name);
      out.push({
        id: String(x.id), videoId: vid, title: text(x.title) || vid,
        art: 'https://i.ytimg.com/vi/' + vid + '/hqdefault.jpg',
        pic: /^https:\/\/(img\.youtube\.com|i\.ytimg\.com)\//.test(String(x.thumbnail || '')) ? String(x.thumbnail) : 'https://i.ytimg.com/vi/' + vid + '/hqdefault.jpg',
        seconds: sec, duration: sec ? clock(sec) : '',
        playlist: String(x.playlistId || ''), plays: Number(x.playsCount) || 0, likes: Number(x.likesCount) || 0,
        added: Date.parse(x.createdAt) || 0, lyrics: x.lyricsVisible !== false, people,
      });
    }
    return out.sort((p, q) => q.added - p.added);
  };
  const playlists = (t) => {
    const a = parse(t);
    return Array.isArray(a) ? a.filter((p) => p && p.id && p.name).map((p) => ({ id: String(p.id), name: text(p.name), about: text(p.description) })) : [];
  };
  /** A song's synced words (LRC text), or '' when it has none. */
  const songLyrics = (t) => {
    const o = parse(t);
    const l = typeof o?.lyrics === 'string' ? o.lyrics : '';
    return /\[\d+:\d+/.test(l) ? l : '';
  };
  /** The songs that match a search: every word of it, in the title or the names of who wrote or sent it. */
  const findSongs = (list, q) => {
    const words = loose(q).split(' ').filter(Boolean);
    if (!words.length) return list.slice();
    return list.filter((s) => { const hay = loose(s.title + ' ' + s.people.join(' ')); return words.every((w) => hay.includes(w)); });
  };

  return { SONGS, songsAddress, playlistsAddress, songLyricsAddress, songPage, songs, playlists, songLyrics, findSongs, loose, BASE, VIDEO_HOST, route, cardsIn, cardsLoose, fromLinks, scan, filters, home, list, suggestions, suggestAddress, works, details, playPage, season, videoPage, videoAddress, hashOf, serverUrlAddress, serverPage, unpack, mediaIn, orderServers, listAddress, searchAddress, seasonAddress, text, unescape };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = StardimaCore;
