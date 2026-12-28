/* Playlist import: the parts that need no screen, shared by the desktop app, the Android app and the tests.
 *
 * Someone pastes a playlist link from another music service (Spotify, Anghami, Deezer, YouTube). This file
 * works out which service and which playlist it is, reads the songs from what that service shows anyone
 * (Spotify's public embed page, Anghami's public playlist page read in a web view, Deezer's public API),
 * and finds each song on YouTube Music, so the playlist plays in Sahra like any other.
 *
 * Nothing here touches the network itself: the caller passes `get(url)` for web pages and `search(q, kind)`
 * for YouTube Music, so the same code runs in node tests with recorded answers.
 *
 * Matching: a song from the other service is { title, artists: [names], durationMs? }. For each one YouTube
 * Music is searched (songs first, then videos, then the title alone) and every result is scored on its title
 * (Arabic spellings folded: أ/إ/آ, ة/ه, ى/ي, diacritics), its singer (compared across Arabic and Latin letters
 * by their consonants: «عمرو دياب» and «Amr Diab» agree) and its length when both sides know it. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PlaylistImportCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- Which service and which playlist a pasted link is ----------
  const SERVICES = ['spotify', 'anghami', 'deezer', 'youtube', 'apple', 'soundcloud'];
  /** The first link in the text (people paste "Check this out https://…"), or a spotify: address. */
  function firstLink(text) {
    const s = String(text || '').trim();
    const uri = /spotify:(playlist|album|track):([A-Za-z0-9]{22})/.exec(s);
    if (uri) return 'https://open.spotify.com/' + uri[1] + '/' + uri[2];
    const m = /https?:\/\/[^\s<>"'«»]+/i.exec(s) || /(?:^|\s)((?:open\.spotify\.com|spotify\.link|play\.anghami\.com|open\.anghami\.com|anghami\.com|(?:www\.)?deezer\.com|link\.deezer\.com|deezer\.page\.link|music\.youtube\.com|(?:www\.|m\.)?youtube\.com|youtu\.be|music\.apple\.com|soundcloud\.com)\/[^\s<>"'«»]+)/i.exec(s);
    if (!m) return '';
    const url = m[1] && !/^https?:/i.test(m[0].trim()) ? 'https://' + m[1] : m[0];
    return url.replace(/[).,!?؟،]+$/, '');
  }

  /**
   * { service, kind, id, url, short } for a supported link, { service, unsupported: true } for a known
   * service Sahra can't read yet, or null when the text holds no music link at all.
   * short: a share link that has to be opened first to learn the playlist (spotify.link, open.anghami.com…).
   */
  function parseLink(text) {
    const raw = firstLink(text);
    if (!raw) return null;
    let u;
    try { u = new URL(raw); } catch { return null; }
    const host = u.hostname.toLowerCase().replace(/^www\.|^m\./, '');
    const path = u.pathname;
    let m;
    if (host === 'open.spotify.com' || host === 'play.spotify.com') {
      m = /^\/(?:intl-[a-z-]+\/)?(?:embed\/)?(playlist|album|track)\/([A-Za-z0-9]{22})/.exec(path);
      if (m) return { service: 'spotify', kind: m[1], id: m[2], url: `https://open.spotify.com/${m[1]}/${m[2]}` };
      return { service: 'spotify', unsupported: true, url: raw };
    }
    if (host === 'spotify.link' || host === 'spotify.app.link') return { service: 'spotify', short: true, url: raw };
    if (host === 'play.anghami.com' || host === 'anghami.com') {
      m = /^\/(playlist|album|song)\/(\d+)/.exec(path);
      if (m) return { service: 'anghami', kind: m[1] === 'song' ? 'track' : m[1], id: m[2], url: `https://play.anghami.com/${m[1]}/${m[2]}` };
      return { service: 'anghami', unsupported: true, url: raw };
    }
    if (host === 'open.anghami.com') return { service: 'anghami', short: true, url: raw };
    if (host === 'deezer.com') {
      m = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(playlist|album|track)\/(\d+)/.exec(path);
      if (m) return { service: 'deezer', kind: m[1], id: m[2], url: `https://www.deezer.com/${m[1]}/${m[2]}` };
      return { service: 'deezer', unsupported: true, url: raw };
    }
    if (host === 'link.deezer.com' || host === 'deezer.page.link') return { service: 'deezer', short: true, url: raw };
    if (host === 'music.youtube.com' || host === 'youtube.com' || host === 'youtu.be') {
      const list = u.searchParams.get('list') || '';
      if (/^[A-Za-z0-9_-]{10,}$/.test(list) && !/^(RD|LL|WL)/.test(list)) return { service: 'youtube', kind: 'playlist', id: list, url: `https://music.youtube.com/playlist?list=${list}` };
      return { service: 'youtube', unsupported: true, url: raw };
    }
    if (host === 'music.apple.com') return { service: 'apple', unsupported: true, url: raw };
    if (host === 'soundcloud.com' || host === 'on.soundcloud.com') return { service: 'soundcloud', unsupported: true, url: raw };
    return null;
  }

  /** The playlist a page address or a share link's answer points to (after a short link was opened). */
  function linkIn(text, service) {
    const s = String(text || '');
    const pats = {
      spotify: /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(playlist|album|track)\/([A-Za-z0-9]{22})/,
      anghami: /play\.anghami\.com\/(playlist|album|song)\/(\d+)/,
      deezer: /deezer\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(playlist|album|track)\/(\d+)/,
    };
    const m = pats[service] && pats[service].exec(s);
    if (!m) return null;
    return parseLink(service === 'spotify' ? `https://open.spotify.com/${m[1]}/${m[2]}` : service === 'anghami' ? `https://play.anghami.com/${m[1]}/${m[2]}` : `https://www.deezer.com/${m[1]}/${m[2]}`);
  }

  // ---------- Reading the songs ----------
  const decodeHtml = (s) => String(s || '').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const splitArtists = (s) => String(s || '').split(/\s*(?:,|،|٬|&|\bx\b|\band\b|\bfeat\.?|\bft\.?)\s*|\s+و\s+/i).map((x) => x.trim()).filter(Boolean);

  /** Spotify's public embed page: its name and up to 100 songs. { title, owner, art, tracks, maybeMore } */
  function parseSpotifyEmbed(html) {
    const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(String(html || ''));
    if (!m) return null;
    let e;
    try { e = JSON.parse(m[1]).props.pageProps.state.data.entity; } catch { return null; }
    if (!e) return null;
    const list = Array.isArray(e.trackList) ? e.trackList : [];
    const tracks = list.map((x) => ({
      title: decodeHtml(x.title || ''),
      artists: splitArtists(decodeHtml(x.subtitle || '')),
      durationMs: Number(x.duration) || 0,
      id: String(x.uri || '').split(':').pop(),
    })).filter((x) => x.title);
    const art = ((e.coverArt && e.coverArt.sources) || []).slice(-1)[0];
    return { title: decodeHtml(e.name || e.title || ''), owner: decodeHtml(e.subtitle || ''), art: (art && art.url) || '', tracks, maybeMore: list.length >= 100 };
  }

  /** One page of Deezer's public API (a playlist's or album's songs). { title, tracks, next } */
  function parseDeezer(json) {
    const j = typeof json === 'string' ? JSON.parse(json) : json;
    if (!j || j.error) return null;
    const rows = Array.isArray(j.data) ? j.data : (j.tracks && j.tracks.data) || [];
    const tracks = rows.map((x) => ({ title: x.title || '', artists: [x.artist && x.artist.name].filter(Boolean), durationMs: (Number(x.duration) || 0) * 1000, id: String(x.id || '') })).filter((x) => x.title);
    return { title: j.title || '', art: j.picture_xl || j.cover_xl || '', total: Number(j.nb_tracks) || (typeof j.total === 'number' ? j.total : 0), tracks, next: j.next || (j.tracks && j.tracks.next) || '' };
  }

  /**
   * Scripts run inside the service's own page (in a web view) that read the songs it shows.
   * Each returns { url, title, total, rows: [{ id, title, artists }], more } where `more` says whether the
   * page offers a button or a scroll that shows more songs (the script presses or scrolls it itself).
   */
  const READERS = {
    anghami: `(() => {
      const txt = (e) => (e ? e.textContent.replace(/\\s+/g, ' ').trim() : '');
      const seen = new Map();
      for (const a of document.querySelectorAll('a[href*="/song/"]')) {
        const id = (/\\/song\\/(\\d+)/.exec(a.getAttribute('href') || '') || [])[1];
        const art = a.querySelectorAll('a[href*="/artist/"]');
        if (!id || !art.length || seen.has(id)) continue;
        let title = '';
        const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const v = n.textContent.replace(/\\s+/g, ' ').trim();
          if (!v || n.parentElement.closest('a[href*="/artist/"]')) continue;
          if (v === 'E' || /^\\d+:\\d\\d$/.test(v)) continue;
          title = v; break;
        }
        const artists = [...art].map(txt).filter(Boolean);
        if (title) seen.set(id, { id, title, artists });
      }
      const h1 = txt(document.querySelector('h1'));
      const count = /(\\d[\\d,]*)\\s*(songs?|أغاني|أغنية|اغاني|اغنية)/i.exec(document.body ? document.body.innerText : '');
      const more = [...document.querySelectorAll('button, [role=button]')].find((b) => /^(more|show more|see all|المزيد|عرض المزيد|عرض الكل)$/i.test(txt(b)));
      const pressed = !!more && seen.size > 0;
      if (pressed) more.click();
      else {
        // The list scrolls inside its own box, not the window: bringing its end into view loads the next songs.
        const links = document.querySelectorAll('a[href*="/song/"]');
        const end = document.querySelector('.section-moredataloader') || links[links.length - 1];
        if (end) end.scrollIntoView({ block: 'end' });
      }
      return { url: location.href, title: h1, docTitle: document.title, total: count ? Number(count[1].replace(/,/g, '')) : 0, rows: [...seen.values()], more: pressed };
    })()`,
    spotify: `(() => {
      const txt = (e) => (e ? e.textContent.replace(/\\s+/g, ' ').trim() : '');
      const keep = (window.__sahraRows ||= new Map());
      for (const r of document.querySelectorAll('[data-testid="tracklist-row"]')) {
        const row = r.closest('[aria-rowindex]') || r;
        const n = Number(row.getAttribute('aria-rowindex')) || keep.size + 2;
        const link = r.querySelector('a[href*="/track/"]');
        const title = txt(r.querySelector('[data-testid="internal-track-link"]') || link);
        const artists = [...r.querySelectorAll('a[href*="/artist/"]')].map(txt).filter(Boolean);
        const dur = [...r.querySelectorAll('div, span')].map(txt).reverse().find((v) => /^\\d+:\\d\\d$/.test(v)) || '';
        const id = (/\\/track\\/([A-Za-z0-9]{22})/.exec(link ? link.getAttribute('href') : '') || [])[1] || '';
        if (title && !keep.has(n)) keep.set(n, { id, title, artists, duration: dur });
      }
      const grid = document.querySelector('[role="grid"][aria-rowcount]');
      const total = grid ? Math.max(0, Number(grid.getAttribute('aria-rowcount')) - 1) : 0;
      let box = grid;
      while (box && box !== document.body && !(box.scrollHeight > box.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      const rows = document.querySelectorAll('[data-testid="tracklist-row"]');
      if (rows.length) rows[rows.length - 1].scrollIntoView({ block: 'start' });
      if (box && box !== document.body) box.scrollTop += box.clientHeight * 0.8;
      const h1 = txt(document.querySelector('h1'));
      return { url: location.href, title: h1, total, rows: [...keep.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]), more: !total || keep.size < total };
    })()`,
  };

  /** A reader's rows as songs to match. */
  function rowsToTracks(rows) {
    return (rows || []).map((r) => ({
      title: String(r.title || '').trim(),
      artists: (r.artists || []).flatMap(splitArtists),
      durationMs: durMs(r.duration),
      id: r.id || '',
    })).filter((x) => x.title);
  }
  function durMs(v) {
    if (typeof v === 'number') return v;
    const m = /^(?:(\d+):)?(\d+):(\d\d)$/.exec(String(v || '').trim());
    return m ? ((Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + Number(m[3])) * 1000 : 0;
  }
  /** Anghami's tab name, "Omar Ahmed 's Likes playlist | Play on Anghami", as a playlist name. */
  function anghamiTitle(h1, docTitle) {
    if (h1) return h1;
    return String(docTitle || '').replace(/\s*\|.*$/, '').replace(/\s+(playlist|album)$/i, '').replace(/^.*?\s+'s\s+/, '').trim();
  }

  // ---------- Matching on YouTube Music ----------
  const AR_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
  /** Text folded for comparing: case, accents, Arabic letter forms and diacritics, digits, punctuation. */
  function fold(s) {
    return String(s || '').normalize('NFKC').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(AR_MARKS, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/[ىیي]/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/ک/g, 'ك').replace(/ڤ/g, 'ف').replace(/پ/g, 'ب').replace(/[گچ]/g, 'ج')
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }
  /** A title without what versions add: (feat. …), (من مسلسل …), [Live], " - from the studio". */
  function coreTitle(s) {
    let t = String(s || '');
    t = t.replace(/\s*[([{【][^)\]}】]*[)\]}】]/g, ' ');
    t = t.replace(/\s+[-–—|]\s+.*$/, '');
    t = t.replace(/\s+(feat\.?|ft\.?|featuring|with|مع)\s+.*$/i, '');
    t = t.replace(/\b(official|music|lyric|lyrics|audio|video|clip|visualizer|hd|4k|remastered)\b/gi, ' ');
    t = t.replace(/(فيديو كليب|كليب|اوديو|أوديو|حصريا|حصري|بالكلمات)/g, ' ');
    return fold(t) || fold(s);
  }
  const hasArabic = (s) => /[\u0600-\u06FF]/.test(s);
  const hasLatin = (s) => /[a-z]/i.test(s);

  /**
   * The consonants of a name, the same for Arabic and Latin spellings: «عمرو دياب» and «Amr Diab» → "mrdb".
   * Returns a few readings, because the same letter is written more than one way: ق as "k", "q" or nothing
   * (Egyptian "2"), ث as "t" or "s", a final ة/ه as "a" or "h", a final Latin "h" heard or not.
   */
  function skeletons(s) {
    const raw = String(s || '');
    if (hasArabic(raw)) {
      const f = fold(raw.replace(/ة(?=\s|$)/g, ' ')); // a final ة is a vowel
      const base = { 'ب': 'b', 'ت': 't', 'ج': 'j', 'ح': 'h', 'خ': 'k', 'د': 'd', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 's', 'ص': 's', 'ض': 'd', 'ط': 't', 'غ': 'g', 'ف': 'f', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h' };
      const read = (extra, dropFinalH) => {
        const m = { ...base, ...extra };
        const words = f.split(' ').map((w) => {
          let o = [...w].map((c) => (m[c] !== undefined ? m[c] : /[a-z0-9]/.test(c) ? c : '')).join('');
          if (dropFinalH && /ه$/.test(w) && w.length > 2) o = o.replace(/h$/, '');
          return o;
        });
        return words.join(' ').replace(/g/g, 'j').replace(/z/g, 's').replace(/(.)\1+/g, '$1').trim();
      };
      return [...new Set([read({ 'ق': 'k', 'ث': 't', 'ذ': 'd', 'ظ': 'z' }, false), read({ 'ق': '', 'ث': 's', 'ذ': 'z', 'ظ': 'z' }, true), read({ 'ق': 'k', 'ث': 's', 'ذ': 'z', 'ظ': 'd' }, true)])];
    }
    const f = fold(raw).replace(/8/g, 'at').replace(/7/g, 'h').replace(/5/g, 'k').replace(/9/g, 'k').replace(/6/g, 't').replace(/[234]/g, '');
    const read = (dropFinalH, digraphs) => f.split(' ').map((w) => {
      let x = digraphs ? w.replace(/kh/g, 'k').replace(/sh|ch/g, 's').replace(/gh/g, 'g').replace(/th|dh/g, 't').replace(/ph/g, 'f') : w;
      x = x.replace(/c(?=[eiy])/g, 's').replace(/c|q/g, 'k').replace(/x/g, 'ks').replace(/v/g, 'f').replace(/p/g, 'b');
      if (dropFinalH && x.length > 2) x = x.replace(/([aeiouy])h$/, '$1');
      return x.replace(/[aeiouyw]/g, '');
    }).join(' ').replace(/g/g, 'j').replace(/z/g, 's').replace(/(.)\1+/g, '$1').trim();
    // "th" is one sound (ث) or two letters (ت + ه, as in "Ebathalo" for «ابعتهالو»): both readings.
    return [...new Set([read(false, true), read(true, true), read(false, false)])];
  }
  /** The first reading, without spaces (kept for callers that want one string). */
  function skeleton(s) { return skeletons(s)[0].replace(/\s+/g, ''); }
  /** How alike two names sound by their consonants (0..1), the best of their readings. */
  function skDice(a, b) {
    let best = 0;
    for (const x of skeletons(a)) for (const y of skeletons(b)) best = Math.max(best, dice(x, y));
    return best;
  }
  /** Every word of `a` is a word of `b` by its consonants (Arabic and Latin letters alike). 0..1 */
  function skWords(a, b) {
    let best = 0;
    for (const x of skeletons(a)) for (const y of skeletons(b)) {
      const A = x.split(' ').filter(Boolean), B = y.split(' ').filter(Boolean);
      if (!A.length || !B.length) continue;
      const used = new Set();
      let hit = 0;
      for (const w of A) {
        const i = B.findIndex((v, k) => !used.has(k) && (v === w || (w.length >= 3 && v.length >= 3 && dice(v, w) >= 0.8) || (w.length >= 2 && Math.abs(v.length - w.length) === 1 && (v.startsWith(w) || w.startsWith(v)))));
        if (i >= 0) { used.add(i); hit++; }
      }
      if (hit === A.length && A.join('').length >= 2) best = Math.max(best, 0.9 - Math.min(0.2, (B.length - A.length) * 0.05));
    }
    return best;
  }

  function bigrams(s) { const out = []; for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2)); return out; }
  /** Dice similarity of two strings (0..1), on letter pairs. */
  function dice(a, b) {
    a = String(a || '').replace(/\s+/g, ''); b = String(b || '').replace(/\s+/g, '');
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.length < 2 || b.length < 2) return 0;
    const A = bigrams(a), B = bigrams(b);
    const count = new Map();
    for (const x of A) count.set(x, (count.get(x) || 0) + 1);
    let hit = 0;
    for (const x of B) { const n = count.get(x) || 0; if (n) { hit++; count.set(x, n - 1); } }
    return (2 * hit) / (A.length + B.length);
  }
  const within = (a, b) => a.length >= 2 && (' ' + b + ' ').includes(' ' + a + ' ');

  /** How alike two titles are (0..1). A result's title may carry the singer ("Amr Diab - Ana Wenta"). */
  function titleScore(trackTitle, candTitle, candArtist) {
    const t = coreTitle(trackTitle), tf = fold(trackTitle);
    const parts = [candTitle, ...String(candTitle || '').split(/\s+[-–—|/]\s+|\s*[|｜/–—]\s*|(?<=[\u0600-\u06FF])-|-(?=[\u0600-\u06FF])/)].map(coreTitle).filter(Boolean);
    const a = fold(candArtist);
    let best = 0;
    for (const c of parts) {
      const cNoArtist = a ? fold(c.replace(new RegExp('(^|\\s)' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\s|$)'), ' ')) : c;
      for (const x of [c, cNoArtist]) {
        if (!x) continue;
        let s;
        if (x === t || x === tf) s = x === coreTitle(candTitle) ? 1 : 0.95; // the whole title, or one part of it
        else if ((within(t, x) && t.length >= 3) || (within(x, t) && x.length >= 3)) s = 0.88 - Math.min(0.2, Math.abs(x.length - t.length) / 60);
        else s = dice(t, x);
        // The same words in other letters or spellings ("صح" and "Ana Sah", "Hakoullak" and "Ha2ollak").
        if (s < 0.9) s = Math.max(s, skDice(t, x) * 0.95, skWords(t, x), skWords(x, t) - 0.04);
        if (s > best) best = s;
      }
    }
    return Math.max(0, Math.min(1, best));
  }

  /** Whether the singer matches (0..1), or null when it can't be told. The result's own artist (its channel)
   *  counts; the singer only named in a video's title counts for less (fan uploads name the singer too). */
  function artistScore(trackArtists, candArtist, candTitle) {
    const names = (trackArtists || []).map((x) => String(x || '').trim()).filter(Boolean);
    if (!names.length || !candArtist) return null;
    const ca = fold(candArtist);
    let best = 0;
    for (const n of names) {
      const f = fold(n);
      if (!f) continue;
      if (within(f, ca) || within(ca, f)) { best = 1; break; }
      const words = f.split(' ').filter((w) => w.length > 1);
      const share = words.length ? words.filter((w) => within(w, ca)).length / words.length : 0;
      best = Math.max(best, share >= 1 ? 1 : share * 0.8);
      // Different letters (Arabic and Latin): their consonants.
      const d = skDice(n, candArtist);
      best = Math.max(best, d >= 0.75 ? 0.9 : d >= 0.6 ? 0.7 : d * 0.6);
      // A shorter stage name ("Asala" for «أصالة نصري») counts; the asked name inside a longer one ("Rawan Rime"
      // for «أوريم») only when the name is long enough to tell people apart.
      if (skWords(candArtist, n)) best = Math.max(best, 0.85);
      if (skWords(n, candArtist)) best = Math.max(best, skeleton(n).length >= 4 ? 0.85 : 0.6);
    }
    if (best < 0.7 && candTitle) {
      const tt = fold(candTitle);
      if (names.some((n) => { const f = fold(n); return (f.length >= 3 && within(f, tt)) || skWords(n, candTitle) >= 0.8; })) best = Math.max(best, 0.55);
    }
    return best;
  }

  // Versions other than the song itself: a cover, a live recording, a remix, a lyrics or status clip…
  const OTHER = /\b(cover|karaoke|instrumental|remix|live|concert|slowed|sped|speed ?up|reverb|8d|status|medley|mashup|piano|guitar|accordion|tiktok|ringtone|reaction|shorts|extended)\b|حفل|مباشر|كوكتيل|ميدلي|ريمكس|عزف|بدون موسيقى|بدون موسيقي|موسيقى|حالات|حالة واتس|واتس|ستوري|نغمة|تيك توك|ريأكشن|كاريوكي/i;
  const LYRICS = /\b(lyrics?|paroles)\b|كلمات|بالكلمات/i;
  const ytDurMs = (s) => durMs(s);
  /**
   * Score one YouTube Music result for one song. Returns { score, t, a, d } (0..1 each; a and d null when
   * unknown). A song (not a video) and a higher place in the results count a little.
   */
  function scoreCandidate(track, cand, rank = 0) {
    const t = titleScore(track.title, cand.title, cand.artist);
    const a = artistScore(track.artists, cand.artist, cand.title);
    let d = null;
    const tm = track.durationMs || 0, cm = ytDurMs(cand.duration);
    if (tm && cm) { const diff = Math.abs(tm - cm) / 1000; d = diff <= 4 ? 1 : diff <= 12 ? 0.6 : diff <= 40 ? 0.25 : 0; }
    let score = t * 0.6 + (a == null ? 0.18 : a * 0.3) + (d == null ? 0.05 : d * 0.1);
    score += Math.max(0, 0.03 - rank * 0.006);
    // The song itself (YouTube Music's audio track) over a video of it; a video from someone else's channel less.
    if (cand.kind === 'song') score += 0.04;
    else if (a != null && a < 0.7) score -= 0.05;
    // A cover, live, remix or status clip when the song asked for isn't one; a lyrics video a little less.
    const asked = String(track.title || '');
    const other = OTHER.test(cand.title || '') && !OTHER.test(asked);
    if (other) score -= 0.12;
    else if (LYRICS.test(cand.title || '') && !LYRICS.test(asked)) score -= 0.05;
    return { score: Math.round(score * 1000) / 1000, t: Math.round(t * 100) / 100, a: a == null ? null : Math.round(a * 100) / 100, d, o: other };
  }

  /** How sure a scored pick is: 'sure', 'likely' or 'unsure'. */
  function tierOf(s) {
    if (!s) return 'none';
    const { t, a, d, o } = s;
    if (o) return 'unsure';
    if (d === 0 && t < 0.95) return 'unsure';
    if (t >= 0.82 && a != null && a >= 0.7) return 'sure';
    if (t >= 0.82 && a == null) return 'likely';
    if (t >= 0.95 && a != null && a >= 0.5) return 'likely';
    if (t >= 0.7 && a != null && a >= 0.9) return 'likely';
    return 'unsure';
  }

  /** The searches tried for one song, best first: [query, kind]. */
  function queriesFor(track) {
    const first = (track.artists || [])[0] || '';
    const core = String(track.title || '').replace(/\s*[([{][^)\]}]*[)\]}]/g, ' ').replace(/\s+[-–—|]\s+.*$/, '').replace(/\s+/g, ' ').trim() || track.title;
    const q = [];
    const add = (s, k) => { s = String(s || '').replace(/\s+/g, ' ').trim(); if (s && !q.some(([x, y]) => x === s && y === k)) q.push([s, k]); };
    add(`${core} ${first}`, 'songs');
    if (core !== track.title) add(`${track.title} ${first}`, 'songs');
    add(`${core} ${first}`, 'videos');
    add(core, 'songs');
    return q;
  }

  /**
   * Find one song on YouTube Music. search(query, kind) → [{ videoId, title, artist, album, duration, art, kind }].
   * Returns { track, song, tier, score, alts } where song is the pick (null when nothing looked right),
   * and alts are other results to choose from.
   */
  async function matchTrack(track, search) {
    const seen = new Map();
    let best = null;
    const qs = queriesFor(track);
    for (let i = 0; i < qs.length; i++) {
      const [q, kind] = qs[i];
      let list = [];
      try { list = (await search(q, kind)) || []; } catch { list = []; }
      list.slice(0, 8).forEach((c, rank) => {
        if (!c || !c.videoId) return;
        const s = scoreCandidate(track, { ...c, kind: c.kind || (kind === 'videos' ? 'video' : 'song') }, rank);
        const prev = seen.get(c.videoId);
        if (!prev || prev.s.score < s.score) seen.set(c.videoId, { c, s });
        if (!best || s.score > best.s.score) best = { c, s };
      });
      if (best && tierOf(best.s) === 'sure') break;
      // A likely pick from the first search with the singer's name is good enough; later searches only for doubt.
      if (best && tierOf(best.s) === 'likely' && i >= 1) break;
    }
    const ranked = [...seen.values()].sort((x, y) => y.s.score - x.s.score);
    let tier = best ? tierOf(best.s) : 'none';
    let song = best && best.s.t >= 0.5 ? best.c : null;
    // The title fits but it's plainly someone else's song: not saved unless the person picks it.
    if (song && tier === 'unsure' && best.s.a != null && best.s.a < 0.3) song = null;
    if (!song) tier = 'none';
    return { track, song, tier, score: best ? best.s : null, alts: ranked.slice(0, 6).map((x) => ({ ...x.c, score: x.s.score })) };
  }

  /** Match every song, a few at a time. onProgress(done, total, result) after each one. */
  async function matchAll(tracks, search, { concurrency = 4, onProgress, signal } = {}) {
    const out = new Array(tracks.length);
    let next = 0, done = 0;
    async function worker() {
      while (next < tracks.length) {
        if (signal && signal.aborted) return;
        const i = next++;
        out[i] = await matchTrack(tracks[i], search);
        done++;
        if (onProgress) { try { onProgress(done, tracks.length, out[i], i); } catch {} }
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, tracks.length) }, worker));
    return out;
  }

  /** The songs to save, in the playlist's order, each once: matched ones (sure or likely), and the unsure ones too
   *  when `withUnsure`. */
  function songsToSave(results, { withUnsure = true } = {}) {
    const seen = new Set();
    const out = [];
    for (const r of results || []) {
      if (!r || !r.song) continue;
      if (r.tier === 'unsure' && !withUnsure) continue;
      if (seen.has(r.song.videoId)) continue;
      seen.add(r.song.videoId);
      out.push(r.song);
    }
    return out;
  }

  return { SERVICES, firstLink, parseLink, linkIn, parseSpotifyEmbed, parseDeezer, READERS, rowsToTracks, anghamiTitle, durMs, fold, coreTitle, skeleton, skeletons, skDice, skWords, dice, titleScore, artistScore, scoreCandidate, tierOf, queriesFor, matchTrack, matchAll, songsToSave, splitArtists };
});
