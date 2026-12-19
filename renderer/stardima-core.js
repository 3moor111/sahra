/* Stardima inside Sahra: reads the site's own pages and data answers into plain lists for Sahra's Stardima
 * screens (stardima.js), and finds the video file inside each video server's page, so the film or episode
 * plays in Sahra's own player. The site's pages, its ads and its pop-ups are never shown.
 *
 * Where the data comes from (seen on the live site, December 2026):
 *  - www.stardima.com/            the home page: a top carousel, then rows (مسلسلات, أفلام, الرائج…) of cards.
 *  - /aflam, /mosalsalat, /newrelases, /search?query=…  asked with X-Requested-With: XMLHttpRequest they
 *                                 answer JSON: { videos: [...], pagination: { current_page, last_page } }.
 *  - /movie/<id>, /tvshow/<id>    a title's page (picture, year, dubbed or subtitled, story, the play link).
 *  - /play/<id>, /tvshow/<id>/play/<episode>  the player page: the video page's address, and for a series
 *                                 its seasons (data-season-id).
 *  - /series/season/<id>?X-Requested-With=XMLHttpRequest  a season's episodes, each with its video page.
 *  - v2.hyperwatching.com/watch/<hash>  the video page: its servers, in the page's data-page JSON.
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
      if (!SD_HOST.test(x.hostname) || /^www\.stardima\.com$/i.test(x.hostname) || /^\/(storage|images?|img|assets|build)\//i.test(x.pathname)) return u;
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
    if ((m = p.match(/^\/tvshow\/([^/]+)\/?$/))) return { kind: 'show', id: m[1] };
    if ((m = p.match(/^\/movie\/([^/]+)\/?$/))) return { kind: 'movie', id: m[1] };
    if ((m = p.match(/^\/play\/([^/]+)\/?$/))) return { kind: 'play', id: m[1] };
    return null;
  }

  // ---------- Cards (rows on the home page, lists, search) ----------

  /** The cards in a piece of a page: each title's link with its poster, name, line of facts and story. */
  function cardsIn(html) {
    const out = [];
    const seen = new Set();
    const re = /<a\s[^>]*href="((?:https?:\/\/[a-z0-9.-]+)?\/(?:tvshow|movie)\/[^"#?]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html))) {
      const inner = m[2];
      const h3 = inner.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
      if (!h3) continue; // the small title link under a card repeats the card
      const url = abs(m[1]);
      const r = route(url);
      if (!r || seen.has(url)) continue;
      seen.add(url);
      // The card's picture and its free / members-only mark stand just before its link.
      const before = html.slice(Math.max(0, m.index - 1600), m.index);
      const imgs = [...before.matchAll(/<img\s[^>]*src="([^"]+)"[^>]*alt="Poster for ([^"]*)"/gi)];
      const img = imgs[imgs.length - 1];
      const head = before.slice(before.lastIndexOf('</a>') + 1);
      const spans = [...inner.matchAll(/<span[^>]*>([\s\S]*?)<\/span>/gi)].map((x) => text(x[1])).filter((x) => x && x !== '•');
      const p = inner.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
      out.push({
        kind: r.kind === 'movie' || r.kind === 'play' ? 'movie' : 'show',
        id: r.id,
        ep: r.ep || null,
        url,
        title: text(h3[1]),
        poster: img ? abs(img[1]) : '',
        facts: spans.slice(0, 3),
        story: p ? story(p[1]) : '',
        members: /title="محتوى حصري/.test(head),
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
    const heroEnd = html.indexOf('<main');
    const top = heroEnd > 0 ? html.slice(0, heroEnd) : '';
    const slideRe = /background-image:\s*url\('([^']+)'\)[\s\S]*?<h2[^>]*>([\s\S]*?)<\/h2>([\s\S]*?)<a\s[^>]*href="([^"]+)"[^>]*>(?:(?!<\/a>)[\s\S]){0,600}?<span>[^<]*<\/span>\s*<\/a>/gi;
    let m;
    while ((m = slideRe.exec(top))) {
      const r = route(abs(m[4]));
      if (!r) continue;
      const facts = [...m[3].matchAll(/<span[^>]*>([\s\S]*?)<\/span>/gi)].map((x) => text(x[1])).filter(Boolean);
      const p = m[3].match(/<p[^>]*>([\s\S]*?)<\/p>/i);
      const after = top.slice(slideRe.lastIndex, slideRe.lastIndex + 1500);
      const poster = (after.match(/<img\s[^>]*src="([^"]+)"[^>]*alt="Poster for/i) || [])[1];
      hero.push({ kind: r.kind === 'movie' ? 'movie' : 'show', id: r.id, url: abs(m[4]), title: text(m[2]), backdrop: abs(m[1]), poster: poster ? abs(poster) : '', year: facts.find((f) => /^\d{4}$/.test(f)) || '', facts, story: p ? story(p[1]) : '' });
    }
    const main = heroEnd > 0 ? html.slice(heroEnd) : html;
    const heads = [...main.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>(?:\s*<h4[^>]*>([\s\S]*?)<\/h4>)?/gi)];
    const rows = [];
    heads.forEach((h, i) => {
      const seg = main.slice(h.index, i + 1 < heads.length ? heads[i + 1].index : main.length);
      const items = cardsIn(seg);
      if (items.length) rows.push({ title: text(h[1]), sub: h[2] ? text(h[2]) : '', items });
    });
    if (!rows.length) {
      // Cards that look different from the ones Sahra knows: any link to a title, row by row, else one row.
      heads.forEach((h, i) => {
        const seg = main.slice(h.index, i + 1 < heads.length ? heads[i + 1].index : main.length);
        const items = cardsLoose(seg);
        if (items.length) rows.push({ title: text(h[1]), sub: h[2] ? text(h[2]) : '', items });
      });
      if (!rows.length) { const items = cardsLoose(html); if (items.length) rows.push({ title: '', sub: '', items }); }
    }
    return { hero, rows };
  }

  /** A card from the site's JSON lists (films, series, new, search). */
  function fromJson(v) {
    if (!v || typeof v !== 'object' || !v.url) return null;
    const url = abs(v.url);
    const r = route(url);
    if (!r) return null;
    const facts = [v.seasons_count, v.status_text, v.video_quality].map((x) => (x == null ? '' : String(x).trim())).filter(Boolean);
    return {
      kind: v.is_series || r.kind === 'show' || r.kind === 'episode' ? 'show' : 'movie',
      id: r.id, ep: r.ep || null, url,
      title: text(v.title || ''), poster: abs(v.poster_url || ''), backdrop: abs(v.background_url || ''),
      year: v.year ? String(v.year) : '', facts, story: story(v.description || ''),
      members: !!(v.is_premium || v.is_exclusive || v.is_vip),
    };
  }

  /** A JSON list answer: { items, page, last }. */
  function list(json) {
    let d = json;
    if (typeof d === 'string') {
      try { d = JSON.parse(d); } catch {
        // The list came back as a web page: its cards, read as on the home page.
        const c = cardsIn(d);
        return { items: c.length ? c : cardsLoose(d), page: 1, last: 1 };
      }
    }
    // The search box's suggestions come as a plain array ({ title, url, image, year, quality }).
    const raw = Array.isArray(d) ? d.map((v) => v && ({ ...v, poster_url: v.poster_url || v.image })) : Array.isArray(d?.videos) ? d.videos : [];
    const items = raw.map(fromJson).filter(Boolean);
    const p = d?.pagination || {};
    return { items, page: +p.current_page || 1, last: +p.last_page || 1 };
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

  /** A film's or series' page: { title, backdrop, poster, year, lang, rating, story, play, kind, id }. */
  function details(html, url) {
    html = String(html || '');
    const meta = (p) => unescape((html.match(new RegExp(`<meta\\s+property="${p}"\\s+content="([^"]*)"`, 'i')) || [])[1] || '');
    const sec = (html.match(/<section[^>]*>([\s\S]*?)<\/section>/i) || [])[1] || '';
    const h1 = (sec.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1];
    const bg = (sec.match(/background-image:\s*url\('([^']+)'\)/i) || [])[1];
    const p = (sec.match(/<p[^>]*>([\s\S]*?)<\/p>/i) || [])[1];
    const metaBox = (sec.match(/<\/h1>([\s\S]*?)<p[\s>]/i) || [])[1] || '';
    const bits = [...metaBox.matchAll(/<(?:div|span)[^>]*>([^<]+)<\/(?:div|span)>/gi)].map((x) => text(x[1])).filter(Boolean);
    const year = bits.find((b) => /^\d{4}$/.test(b)) || '';
    const rating = bits.find((b) => /^\d+(\.\d)?$/.test(b) && b !== year && +b <= 10) || '';
    const lang = bits.find((b) => /مدبلج|مترجم|dub|sub/i.test(b)) || '';
    const play = (sec.match(/<a\s[^>]*href="([^"]*\/play\/[^"]+)"/i) || [])[1];
    const r = route(url || meta('og:url')) || {};
    return {
      kind: r.kind === 'movie' ? 'movie' : 'show', id: r.id || '',
      title: h1 ? text(h1) : meta('og:title').split('|')[0].trim(),
      backdrop: bg ? abs(bg) : '', poster: abs(meta('og:image')), year, lang, rating,
      story: p ? story(p) : story(meta('og:description')),
      play: play ? abs(play) : abs(meta('og:video')),
    };
  }

  /** A player page: { video: the video page's address, seasons: [{ id, name }], season, episode, number }. */
  function playPage(html) {
    html = String(html || '');
    const frame = (html.match(/id="video-player-container"[\s\S]{0,400}?<iframe[^>]*\ssrc="([^"]*)"/i) || [])[1] || '';
    let ld = {};
    const ldm = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
    if (ldm) { try { ld = JSON.parse(ldm[1]); } catch {} }
    const seasons = [];
    const seen = new Set();
    for (const s of html.matchAll(/data-season-id="(\d+)"[^>]*data-season-number="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
      if (seen.has(s[1])) continue;
      seen.add(s[1]);
      seasons.push({ id: s[1], name: text(s[3]) || text(s[2]) });
    }
    const list = html.match(/id="episodes-list-container"[^>]*data-initial-season-id="(\d*)"[^>]*data-initial-episode-id="(\d*)"/i);
    const num = (html.match(/id="current-episode-number"[^>]*>\s*(\d+)/i) || [])[1];
    return {
      video: unescape(frame) || ld.embedUrl || '',
      seasons,
      season: list ? list[1] : seasons[0]?.id || '',
      episode: list ? list[2] : '',
      number: num ? +num : ld.episodeNumber || null,
      title: ld.name || '',
    };
  }

  /** A season's answer: { series, episodes: [{ id, number, title, video, members }] }. */
  function season(json) {
    let d = json;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return { series: '', episodes: [] }; } }
    const episodes = (Array.isArray(d?.episodes) ? d.episodes : []).map((e, i) => ({
      id: String(e.id), number: +e.episode_number || i + 1, title: cleanEpisodeTitle(e.title), raw: String(e.title || ''),
      video: e.watch_url || '', members: !!e.is_exclusive,
    }));
    return { series: d?.series_id ? String(d.series_id) : '', episodes };
  }

  /** "Wistoria - Wand And Sword - S01e02 - As Though Undaunted [1080P]" → "As Though Undaunted": the
   *  episode's own name when the file name has one, '' when it is only the series and a number. */
  function cleanEpisodeTitle(t) {
    t = text(t || '');
    const m = t.match(/S\d+\s*E\d+\s*[-–:]\s*(.+)$/i);
    let name = m ? m[1] : '';
    name = name.replace(/\[[^\]]*\]|\((?:1080|720|480)p?\)/gi, '').replace(/\s+/g, ' ').trim();
    if (!name || /^(episode|ep|الحلقة|حلقة)?\s*\d+$/i.test(name)) return '';
    return name;
  }

  // ---------- The video page and its servers ----------

  /** The video page's data (Inertia's data-page): { servers: [{ id, name, logo }], poster, hash }. */
  function videoPage(html) {
    const dp = (String(html || '').match(/data-page="([^"]+)"/) || [])[1];
    if (!dp) return { servers: [], poster: '', hash: '' };
    let d = {};
    try { d = JSON.parse(unescape(dp)); } catch { return { servers: [], poster: '', hash: '' }; }
    const v = d?.props?.video || {};
    const servers = (Array.isArray(v.servers) ? v.servers : [])
      .filter((s) => s && s.id && (s.status == null || s.status === 'completed') && !s.is_vip)
      .map((s) => ({ id: String(s.id), name: String(s.name || ''), logo: s.logo || '', type: s.type || 'iframe' }));
    return { servers, poster: v.poster || '', hash: v.hashid || '' };
  }
  const hashOf = (url) => (String(url || '').match(/hyperwatching\.com\/(?:watch|embed|download)\/([A-Za-z0-9]+)/) || [])[1] || '';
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
   *  page's own filter panel, so new categories show up by themselves. "all" is each group's first option. */
  function filters(html) {
    html = String(html || '');
    const out = [];
    const heads = [...html.matchAll(/<h3[^>]*>\s*([^<]{1,40}?)\s*<\/h3>/gi)];
    heads.forEach((h, i) => {
      const seg = html.slice(h.index, i + 1 < heads.length ? heads[i + 1].index : h.index + 40000);
      const opts = [...seg.matchAll(/<input\s[^>]*type="radio"[^>]*>\s*<label[^>]*>[\s\S]*?<\/label>/gi)].map((m) => {
        const tag = m[0].slice(0, m[0].indexOf('>') + 1);
        const at = (n) => (tag.match(new RegExp('\\b' + n + '="([^"]*)"', 'i')) || [])[1] || '';
        return { name: at('name'), value: at('value'), label: text(m[0].slice(tag.length)) };
      }).filter((o) => /^[a-z_]{2,20}$/i.test(o.name) && /^[a-z0-9_-]{1,60}$/i.test(o.value) && o.label);
      if (!opts.length) return;
      const name = opts[0].name;
      if (out.some((g) => g.name === name)) return;
      const options = opts.filter((o) => o.name === name).map(({ value, label }) => ({ value, label }));
      if (options.length > 1) out.push({ name, title: text(h[1]), options });
    });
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
  const seasonAddress = (id) => `${BASE}/series/season/${id}?X-Requested-With=XMLHttpRequest`;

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

  return { SONGS, songsAddress, playlistsAddress, songLyricsAddress, songPage, songs, playlists, songLyrics, findSongs, loose, BASE, VIDEO_HOST, route, cardsIn, cardsLoose, fromLinks, scan, filters, home, list, works, fromJson, details, playPage, season, cleanEpisodeTitle, videoPage, hashOf, serverUrlAddress, serverPage, unpack, mediaIn, orderServers, listAddress, searchAddress, seasonAddress, text, unescape };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = StardimaCore;
