/* YouTube Music: catalogue (home shelves, search, radio queues) and synced lyrics.
 * Approach borrowed from ytm-rs: talk to YouTube Music's own web API for metadata and draw
 * everything in Sahra's style. Unlike ytm-rs, audio is not pulled out of YouTube: songs play in
 * the real YouTube Music player (a hidden webview), so each person uses their own account. */
/* ytm-rs's current Songs filter (Filter::Songs.params, URL-decoded — the %3D%3D
 * is just ==). Sahra's old filter decoded to a different protobuf and is stale:
 * an Arabic artist query could come back with no usable rows at all. */
const SONGS_FILTER = 'EgWKAQIIAWoQEAMQBBAJEAoQBRAREBAQFQ==';

const YTM = {
  cache: new Map(),

  /* hl override: search always asks in English (ytm-rs's search_songs_in_english),
   * because a non-English hl breaks matching against titles/names that are not
   * translated. The UI language is untouched — titles are provider data and still
   * come back in Arabic where YouTube has them that way. */
  call(endpoint, body, gl, hl) {
    const lang = hl || (settings.get().lang === 'ar' ? 'ar' : 'en');
    return window.sahra.ytm(endpoint, body, lang, gl);
  },

  /** Every value stored under `key` anywhere in a YouTube response. */
  collect(o, key, out = []) {
    if (o && typeof o === 'object') {
      if (o[key]) out.push(o[key]);
      for (const v of Object.values(o)) this.collect(v, key, out);
    }
    return out;
  },
  first(o, key) { return this.collect(o, key)[0]; },
  text(runs) { return (runs || []).map((r) => r.text).join(''); },

  art(o, size = 544) {
    const list = this.collect(o, 'thumbnails')[0] || [];
    const url = (list[list.length - 1] || {}).url || '';
    return url.replace(/=w\d+-h\d+/, `=w${size}-h${size}`).replace(/\/(hq|mq|sd)default\.jpg/, '/hqdefault.jpg');
  },

  /** A song row (search results, song shelves, album tracks). */
  fromListItem(r) {
    const cols = (r.flexColumns || []).map((c) => c.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []);
    /* videoId can live in several places; the old code only looked at two of
     * them, so rows whose id is only on the row's own watch endpoint were
     * dropped as "not a song". navigationEndpoint first, then the overlay/play
     * button, then the title column. */
    const watch = r.navigationEndpoint?.watchEndpoint || this.first(r, 'watchEndpoint');
    const videoId = r.playlistItemData?.videoId || watch?.videoId || this.first(r.overlay || r, 'videoId') || this.first(cols[0], 'videoId');
    if (!videoId) return null;
    const sub = cols.slice(1).flat();
    const parts = this.text(sub).split(' • ').map((s) => s.trim()).filter(Boolean);
    const duration = this.text(r.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs) || parts.find((p) => /^\d+:\d\d(:\d\d)?$/.test(p)) || '';
    const rest = parts.filter((p) => p !== duration && !/^(Song|Video|أغنية|فيديو)$/i.test(p) && !/plays|views|مشاهدة|تشغيل/i.test(p));
    return { videoId, title: cols[0]?.[0]?.text || '', artist: rest[0] || '', album: rest[1] || '', duration, art: this.art(r.thumbnail || r) };
  },

  /** The page type of a card's browse endpoint, e.g. MUSIC_PAGE_TYPE_ALBUM / ARTIST. */
  pageType(r) {
    return r.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || '';
  },

  /** A square card (albums, playlists, mixes, singles). */
  fromTwoRow(r) {
    const nav = r.navigationEndpoint || {};
    const play = this.first(r.thumbnailOverlay || {}, 'watchPlaylistEndpoint') || this.first(r.thumbnailOverlay || {}, 'watchEndpoint') || nav.watchEndpoint || {};
    return {
      title: this.text(r.title?.runs),
      subtitle: this.text(r.subtitle?.runs),
      art: this.art(r.thumbnailRenderer || r),
      videoId: nav.watchEndpoint?.videoId || play.videoId || null,
      playlistId: play.playlistId || nav.watchEndpoint?.playlistId || null,
      browseId: nav.browseEndpoint?.browseId || null,
      pageType: this.pageType(r),
    };
  },

  /** Carousel shelves anywhere in a browse response, as home() reads them. */
  shelvesFrom(data) {
    return this.collect(data, 'musicCarouselShelfRenderer').map((s) => ({
      title: this.text(s.header?.musicCarouselShelfBasicHeaderRenderer?.title?.runs),
      items: (s.contents || []).map((c) => (c.musicTwoRowItemRenderer ? { kind: 'card', ...this.fromTwoRow(c.musicTwoRowItemRenderer) } : c.musicResponsiveListItemRenderer ? { kind: 'song', ...this.fromListItem(c.musicResponsiveListItemRenderer) } : null)).filter((x) => x && (x.videoId || x.playlistId || x.browseId)),
    })).filter((s) => s.items.length);
  },

  async home() {
    if (this.cache.has('home')) return this.cache.get('home');
    const data = await this.call('browse', { browseId: 'FEmusic_home' });
    const shelves = this.shelvesFrom(data);
    this.cache.set('home', shelves);
    return shelves;
  },

  /** New albums and singles. ytm-rs reads the same page (FEmusic_new_releases_albums)
   * as a grid of cards; carousel shelves are the fallback if the grid is absent. */
  async newReleases() {
    if (this.cache.has('newReleases')) return this.cache.get('newReleases');
    const data = await this.call('browse', { browseId: 'FEmusic_new_releases_albums' });
    let cards = this.collect(data, 'gridRenderer').flatMap((g) => (g.items || []).map((i) => i.musicTwoRowItemRenderer).filter(Boolean).map((r) => ({ kind: 'card', ...this.fromTwoRow(r) })));
    if (!cards.length) cards = this.shelvesFrom(data).flatMap((s) => s.items);
    cards = cards.filter((c) => c.title && (c.videoId || c.playlistId || c.browseId));
    this.cache.set('newReleases', cards);
    return cards;
  },

  /** Charts. ytm-rs asks FEmusic_charts with params "sgYPRkVtdXNpY19leHBsb3Jl"
   * ("music_explore") and formData.selectedValues = [gl]; Sahra has no country
   * setting, so gl is the same 'US' the main process already defaults to — there
   * is no FEmusic_explore browseId in ytm-rs. Rank is the song's position in the
   * chart shelf (the response carries no rank field); the year/release date, when
   * present, rides in a card's subtitle, as elsewhere. */
  async charts() {
    if (this.cache.has('charts')) return this.cache.get('charts');
    const data = await this.call('browse', { browseId: 'FEmusic_charts', params: 'sgYPRkVtdXNpY19leHBsb3Jl', formData: { selectedValues: ['US'] } }, 'US');
    const out = { top: [], playlists: [], artists: [] };
    let rank = 0;
    for (const s of [...this.collect(data, 'musicCarouselShelfRenderer'), ...this.collect(data, 'musicShelfRenderer')]) {
      for (const c of s.contents || []) {
        if (c.musicTwoRowItemRenderer) {
          const card = { kind: 'card', ...this.fromTwoRow(c.musicTwoRowItemRenderer) };
          if (card.playlistId || card.browseId) out.playlists.push(card);
        } else if (c.musicResponsiveListItemRenderer) {
          const r = c.musicResponsiveListItemRenderer;
          const nav = r.navigationEndpoint?.browseEndpoint;
          if (nav?.browseId && /ARTIST/.test(this.pageType(r))) {
            out.artists.push({ kind: 'card', title: this.text(r.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs), subtitle: t('music.artist'), art: this.art(r.thumbnail || r), browseId: nav.browseId, round: true });
          } else {
            const song = this.fromListItem(r);
            if (song) out.top.push({ ...song, rank: ++rank });
          }
        }
      }
    }
    // One song once, keeping its best (first) rank.
    const seen = new Set();
    out.top = out.top.filter((s) => !seen.has(s.videoId) && seen.add(s.videoId));
    this.cache.set('charts', out);
    return out;
  },

  /** Album / artist / playlist page: header (art, title, subtitle) and its songs.
   * Album pages carry a musicDetailHeaderRenderer, artist pages a
   * musicImmersiveHeaderRenderer / musicVisualHeaderRenderer (top songs in the
   * first musicShelfRenderer, releases and similar artists in carousel shelves);
   * playlists share the album shape. One browse call, behind the same 20s timeout
   * as every other 'ytm' call. */
  async detail(browseId) {
    const data = await this.call('browse', { browseId });
    const headerKinds = [['musicDetailHeaderRenderer', 'collection'], ['musicResponsiveHeaderRenderer', 'collection'], ['musicImmersiveHeaderRenderer', 'artist'], ['musicVisualHeaderRenderer', 'artist']];
    let header = null, headerKind = 'collection';
    for (const [key, kind] of headerKinds) { const h = this.first(data, key); if (h) { header = h; headerKind = kind; break; } }
    if (!header) header = data;
    const title = this.text(header.title?.runs) || '';
    const subtitle = this.text(header.subtitle?.runs) || this.text(header.straplineTextOne?.runs) || this.text(header.subscriptionButton?.subscribeButtonRenderer?.subscriberCountText?.runs) || '';
    const art = this.art(header.thumbnail || header);
    let songs = [];
    if (headerKind === 'artist') {
      const shelf = this.collect(data, 'musicShelfRenderer')[0];
      songs = (shelf?.contents || []).map((c) => (c.musicResponsiveListItemRenderer ? this.fromListItem(c.musicResponsiveListItemRenderer) : null)).filter(Boolean);
    } else {
      songs = this.collect(data, 'musicResponsiveListItemRenderer').map((r) => this.fromListItem(r)).filter(Boolean).map((s) => ({ ...s, art: s.art || art }));
    }
    const kind = /^UC/.test(browseId) ? 'artist' : /^MPRE/.test(browseId) ? 'album' : headerKind === 'artist' ? 'artist' : /^(Album|Single)\b/i.test(subtitle) ? 'album' : 'collection';
    return { title, subtitle, art, songs, shelves: headerKind === 'artist' ? this.shelvesFrom(data) : [], kind, round: headerKind === 'artist' };
  },

  /** Parse a search answer the way ytm-rs's search_page_rows does: rows live in
   * contents.tabbedSearchResultsRenderer.tabs[0].tabRenderer.content
   * .sectionListRenderer.contents, one musicShelfRenderer per section — NOT
   * every list item anywhere in the document (that also sweeps up the card
   * shelf's top songs, continuation junk and unrelated rows). Each section can
   * be a musicShelfRenderer (titled song list), a musicCarouselShelfRenderer
   * (cards), a musicCardShelfRenderer (the top hit: an artist/album card with
   * its own top songs) or an itemSectionRenderer wrapping a single row.
   * Returns { songs, cards } — songs deduped by videoId, in section order. */
  searchSections(data) {
    const sections = data?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents;
    const songs = [], cards = [];
    const seenSongs = new Set(), seenCards = new Set();
    const addSong = (r) => {
      const s = r && this.fromListItem(r);
      if (s && !seenSongs.has(s.videoId)) { seenSongs.add(s.videoId); songs.push(s); }
    };
    const addCard = (c) => {
      if (!c || !c.title) return;
      const key = (c.browseId || '') + '|' + c.title;
      if (!seenCards.has(key)) { seenCards.add(key); cards.push(c); }
    };
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (node.musicResponsiveListItemRenderer) { addSong(node.musicResponsiveListItemRenderer); return; }
      if (node.musicTwoRowItemRenderer) { addCard({ kind: 'card', ...this.fromTwoRow(node.musicTwoRowItemRenderer) }); return; }
      if (node.musicCardShelfRenderer) {
        const sh = node.musicCardShelfRenderer;
        const titleRuns = sh.title?.runs || [];
        const nav = titleRuns[0]?.navigationEndpoint?.browseEndpoint;
        const card = {
          kind: 'card',
          title: this.text(titleRuns),
          subtitle: this.text(sh.subtitle?.runs),
          art: this.art(sh.thumbnail || sh),
          browseId: nav?.browseId || null,
          pageType: nav?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || '',
          round: (sh.thumbnail?.musicThumbnailRenderer?.thumbnailCrop || '') === 'MUSIC_THUMBNAIL_CROP_CIRCLE',
        };
        addCard(card);
        (sh.contents || []).forEach(walk);
        return;
      }
      if (node.musicShelfRenderer || node.musicCarouselShelfRenderer) {
        (node.musicShelfRenderer || node.musicCarouselShelfRenderer).contents?.forEach(walk);
        return;
      }
      if (node.itemSectionRenderer) { (node.itemSectionRenderer.contents || []).forEach(walk); return; }
      // Unknown wrapper: walk its values, but never the whole document.
      Object.values(node).forEach(walk);
    };
    if (Array.isArray(sections) && sections.length) sections.forEach(walk);
    else this.collect(data, 'musicResponsiveListItemRenderer').forEach(addSong);
    return { songs, cards };
  },

  /** A top-hit card is only a real match when YouTube says it is an artist,
   * album or playlist (subtitle starts with one of those), or its title
   * contains the query. Without this, a nonsense query's unfiltered answer —
   * a random song as "top hit" plus 30 unrelated songs — would look like
   * results. Note the card title may be Latin ("Wegz") while the query is
   * Arabic ("ويجز"), so the title text alone can never be the check. */
  isTopHit(card, q) {
    const sub = (card.subtitle || '').trim().toLowerCase();
    if (/^(artist|album|playlist|single|فنان|ألبوم|قائمة)/.test(sub)) return true;
    const hay = ((card.title || '') + ' ' + (card.subtitle || '')).toLowerCase();
    return q.trim().toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
  },

  /** YouTube Music has no "no results" signal: for a nonsense query it still
   * returns a shelf of 30 generic popular songs. So results only count when
   * they are actually about the query — either a song whose title/artist
   * contains it, or a real top-hit card (an artist/album card is relevant by
   * construction, even when its title is Latin and the query is Arabic). */
  resultsMatch(songs, cards, q) {
    if (cards.length) return true;
    /* Non-Latin queries ("انا مش بتاع حد") often come back with Latin titles
     * ("Ana Mesh Beta3 Had"), so their text can't be compared: trust YouTube. */
    if (/[^\u0000-ɏ]/.test(q)) return songs.length > 0;
    // Every word somewhere in title/artist/album, in any order: "adele hello" matches "Hello · Adele".
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return songs.some((s) => { const hay = [s.title, s.artist, s.album].join(' ').toLowerCase(); return words.every((w) => hay.includes(w)); });
  },

  /** Search in English (see call()): the songs-filtered call and the
   * unfiltered call run in parallel. Songs come from the filtered call; the
   * top-hit artist/album card comes from the unfiltered one. If the filtered
   * call returns nothing, the unfiltered songs are used ONLY when a real top
   * hit exists. And if nothing actually matches the query (see
   * resultsMatch), the answer is genuinely empty — not 30 random songs.
   * Throws when both calls fail, so the caller can tell "search failed"
   * apart from "no results". */
  async search(q) {
    const [f, u] = await Promise.allSettled([
      this.call('search', { query: q, params: SONGS_FILTER }, 'US', 'en'),
      this.call('search', { query: q }, 'US', 'en'),
    ]);
    if (f.status === 'rejected' && u.status === 'rejected') throw f.reason;
    let songs = f.status === 'fulfilled' ? this.searchSections(f.value).songs : [];
    const unfiltered = u.status === 'fulfilled' ? this.searchSections(u.value) : { songs: [], cards: [] };
    const cards = unfiltered.cards.filter((c) => this.isTopHit(c, q));
    if (!songs.length && cards.length) songs = unfiltered.songs;
    if (!this.resultsMatch(songs, cards, q)) return { songs: [], cards: [] };
    return { songs, cards };
  },

  /** "Up next": a song's radio, or a playlist / album / mix as a queue. */
  async queue({ videoId, playlistId }) {
    const body = { isAudioOnly: true };
    if (videoId) body.videoId = videoId;
    body.playlistId = playlistId || (videoId ? 'RDAMVM' + videoId : undefined);
    const data = await this.call('next', body);
    return this.collect(data, 'playlistPanelVideoRenderer').map((v) => ({
      videoId: v.videoId,
      title: this.text(v.title?.runs),
      artist: this.text(v.shortBylineText?.runs) || this.text(v.longBylineText?.runs).split(' • ')[0],
      duration: this.text(v.lengthText?.runs),
      art: this.art(v.thumbnail || v),
    })).filter((v) => v.videoId);
  },

  /** Album or playlist page → its songs. */
  async tracks(browseId) {
    const data = await this.call('browse', { browseId });
    const art = this.art(this.first(data, 'musicResponsiveHeaderRenderer') || this.first(data, 'musicDetailHeaderRenderer') || data);
    return this.collect(data, 'musicResponsiveListItemRenderer').map((r) => this.fromListItem(r)).filter(Boolean).map((s) => ({ ...s, art: s.art || art }));
  },

  /** LRC → [{ t: seconds, line, words: [{ t, end?, text }] }].
   * Line-level [mm:ss.xx] stamps as before, plus enhanced LRC: a line may carry inline
   * <mm:ss.xx>word stamps. `line` is the plain text with all tags stripped; `words` is []
   * when only line timing exists. Each word's end is the next word's t in the same line
   * (or the next line's t for the last word). A line with no stamps at all keeps its place
   * at the previous line's time (or 0). */
  parseLrc(lrc) {
    const out = [];
    const stamp = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
    const wordTag = /<(\d+):(\d+(?:\.\d+)?)>/g;
    const toSec = (m, s) => Number(m) * 60 + Number(s);
    for (const raw of String(lrc || '').split(/\r?\n/)) {
      const lead = raw.match(/^(?:\[\d+:\d+(?:\.\d+)?\])+/);
      const stamps = lead ? [...lead[0].matchAll(stamp)] : [];
      const rest = lead ? raw.slice(lead[0].length) : raw;
      // Inline word stamps: <mm:ss.xx>word — the word runs until the next stamp or the end
      // of the line. Spacing is kept inside the word text so the words re-join as written.
      const words = [];
      const tags = [...rest.matchAll(wordTag)];
      for (let i = 0; i < tags.length; i++) {
        const text = rest.slice(tags[i].index + tags[i][0].length, i + 1 < tags.length ? tags[i + 1].index : rest.length);
        if (text !== '') words.push({ t: toSec(tags[i][1], tags[i][2]), text });
      }
      const line = rest.replace(/\[[^\]]*\]/g, '').replace(/<[^>]*>/g, '').trim();
      if (!line && !words.length) continue; // metadata ([ti:...]) or an empty line
      if (!stamps.length && !words.length) {
        out.push({ t: out.length ? out[out.length - 1].t : 0, line, words: [] });
        continue;
      }
      // No leading stamp but word stamps: the line starts when its first word is sung.
      const times = stamps.length ? stamps.map((s) => toSec(s[1], s[2])) : [words[0].t];
      for (const t of times) out.push({ t, line, words: words.map((w) => ({ ...w })) });
    }
    out.sort((a, b) => a.t - b.t);
    for (let i = 0; i < out.length; i++) {
      const ws = out[i].words;
      for (let j = 0; j < ws.length; j++) {
        const next = j + 1 < ws.length ? ws[j + 1].t : (out[i + 1] ? out[i + 1].t : undefined);
        if (next !== undefined && next > ws[j].t) ws[j].end = next;
      }
    }
    return out;
  },

  async lyrics(track) {
    const key = 'ly:' + track.videoId;
    if (!this.cache.has(key)) {
      const secs = toSeconds(track.duration);
      this.cache.set(key, window.sahra.lyrics({ videoId: track.videoId, title: track.title, artist: track.artist, album: track.album, duration: secs }).then((r) => (r ? { lines: this.parseLrc(r.synced), plain: r.plain, wordSynced: !!r.wordSynced, source: r.source, language: r.language } : null)).catch(() => null));
    }
    return this.cache.get(key);
  },
};

function toSeconds(d) {
  if (typeof d === 'number') return d;
  const p = String(d || '').split(':').map(Number);
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : 0;
}

/* ---------- The YouTube Music screen and queue ---------- */
const Music = {
  queue: [],
  index: -1,
  rendered: false,
  view: 'home', // home | explore | library | detail | search
  returnView: 'home', // the tab a detail view returns to
  beforeSearch: 'home',
  HISTORY_KEY: 'sahra.musicHistory',

  get current() { return this.queue[this.index] || null; },

  /** Which way the now-playing screen moves when the song changes: 1 next, -1 back, 'open' for a song picked
   * from a list, 'same' for the same song again (switching audio mode). Read once by the screen, then cleared. */
  change: null,
  takeChange() { const c = this.change; this.change = null; return c; },

  bind() {
    let timer;
    $('#musicSearch').addEventListener('input', (e) => {
      clearTimeout(timer);
      const q = e.target.value.trim();
      timer = setTimeout(() => (q.length >= 2 ? this.search(q) : this.renderView(this.view === 'search' ? (this.beforeSearch || 'home') : this.view)), 350);
    });
    $('#musicAccount').addEventListener('click', () => YouTube.accountClick('music'));
  },

  enter() { if (!this.rendered) this.renderView('home'); },

  /** Local listening history: no YouTube history helper exists in youtube.js, and
   * the signed-in Innertube history page (FEmusic_history) needs a signed-in
   * session Sahra's unsigned 'ytm' IPC cannot provide — so the last played songs
   * are kept here, in localStorage, newest first, max 50. */
  history() {
    try { const list = JSON.parse(localStorage.getItem(this.HISTORY_KEY) || '[]'); return Array.isArray(list) ? list : []; } catch { return []; }
  },
  recordHistory(track) {
    if (!track?.videoId) return;
    try {
      const list = this.history().filter((s) => s.videoId !== track.videoId);
      list.unshift({ kind: 'song', videoId: track.videoId, title: track.title, artist: track.artist, album: track.album || '', duration: track.duration || '', art: track.art || '' });
      localStorage.setItem(this.HISTORY_KEY, JSON.stringify(list.slice(0, 50)));
    } catch {}
  },
  clearHistory() {
    try { localStorage.removeItem(this.HISTORY_KEY); } catch {}
    this.renderView('library');
  },

  tabs(view) {
    return el('nav', { class: 'music-tabs' }, ['home', 'explore', 'library'].map((v) =>
      el('button', { class: 'music-tab' + (view === v ? ' active' : ''), type: 'button', 'aria-pressed': String(view === v), onclick: () => this.renderView(v) }, t('music.' + v))));
  },

  /** One tab's content area, with the tab bar on top. Detail and search render
   * their own body instead (no tabs). */
  renderView(view) {
    if (view === 'detail') return;
    this.view = view;
    this.rendered = true;
    const body = $('#musicBody');
    body.innerHTML = '';
    body.append(this.tabs(view));
    const box = el('div', { class: 'music-view' });
    body.append(box);
    if (view === 'explore') this.renderExplore(box);
    else if (view === 'library') this.renderLibrary(box);
    else this.renderHome(box);
  },

  skeleton(n = 8) {
    return el('div', { class: 'skel-row' }, Array.from({ length: n }, () => el('div', { class: 'skel', style: 'width:180px;height:230px' })));
  },

  async renderHome(box = $('#musicBody')) {
    const body = box;
    body.innerHTML = '';
    body.append(this.skeleton());
    let shelves;
    try { shelves = await YTM.home(); } catch (e) { body.innerHTML = ''; body.append(el('div', { class: 'empty' }, t('music.loadError'))); return; }
    if (!box.isConnected) return;
    if ($('#musicSearch').value.trim().length >= 2) return;
    body.innerHTML = '';
    const rows = el('div', { class: 'rows music-home', style: 'margin-top:0' });
    body.append(rows);
    // Laid out like YouTube Music's home, signed in or not: Listen again (what you played here), Quick picks,
    // then your playlists and artists when your account is connected, then the rest of YouTube Music's shelves.
    const again = this.history().slice(0, 16);
    if (again.length >= 4) rows.append(this.listenAgain(again));
    const mine = el('div', { class: 'music-mine' });
    let rest = shelves;
    const qi = shelves.findIndex((s) => { const songs = s.items.filter((x) => x.kind === 'song'); return songs.length >= 8 && songs.length === s.items.length; });
    if (qi >= 0) { rows.append(this.quickPicks(shelves[qi].title, shelves[qi].items)); rest = shelves.filter((_, i) => i !== qi); }
    rows.append(mine);
    this.renderMine(mine);
    for (const s of rest) rows.append(this.shelf(s.title, s.items));
  },

  /** Listen again: the songs you played lately as square tiles, two rows scrolling sideways. */
  listenAgain(songs) {
    const grid = el('div', { class: 'la-grid' }, songs.map((s, i) => this.card(s, i, songs)));
    return el('section', { class: 'row la' }, el('div', { class: 'row-head' }, el('h3', {}, t('music.listenAgain'))), grid);
  },

  /** Songs in columns of four, scrolling sideways: many songs to pick from at a glance. */
  quickPicks(title, songs) {
    const grid = el('div', { class: 'qp-grid' }, songs.slice(0, 20).map((s, i) => this.songRow(s, i, () => this.play(songs, i))));
    const scroll = (d) => grid.scrollBy({ left: (document.dir === 'rtl' ? -d : d) * grid.clientWidth * 0.85, behavior: 'smooth' });
    return el('section', { class: 'row qp' },
      el('div', { class: 'row-head' }, el('h3', {}, title),
        el('div', { class: 'row-nav' },
          el('button', { type: 'button', 'aria-label': 'Scroll back', onclick: () => scroll(-1) }, icon('i-back')),
          el('button', { type: 'button', 'aria-label': 'Scroll forward', onclick: () => scroll(1) }, icon('i-chevron')))),
      grid);
  },

  /** Explore: new releases and charts, each behind its own call so one failing
   * section never takes the other (or the screen) down. */
  async renderExplore(box) {
    box.innerHTML = '';
    box.append(this.skeleton());
    const [rel, ch] = await Promise.allSettled([YTM.newReleases(), YTM.charts()]);
    if (!box.isConnected) return;
    box.innerHTML = '';
    const rows = el('div', { class: 'rows', style: 'margin-top:0' });
    box.append(rows);
    let shown = false;
    if (rel.status === 'fulfilled' && rel.value.length) { shown = true; rows.append(this.shelf(t('music.newReleases'), rel.value)); }
    else rows.append(el('p', { class: 'music-note' }, t('music.exploreEmpty')));
    if (ch.status === 'fulfilled') {
      const c = ch.value;
      if (c.top.length) {
        shown = true;
        rows.append(el('div', { class: 'music-lib-head' }, el('h2', {}, t('music.topSongs'))),
          el('ol', { class: 'song-list' }, c.top.slice(0, 25).map((s, i) => this.songRow(s, i, () => this.play(c.top, i), false, s.rank))));
      }
      if (c.playlists.length) { shown = true; rows.append(this.shelf(t('music.charts'), c.playlists)); }
      if (c.artists.length) { shown = true; rows.append(this.shelf(t('music.topArtists'), c.artists)); }
      if (!c.top.length && !c.playlists.length && !c.artists.length) rows.append(el('p', { class: 'music-note' }, t('music.exploreEmpty')));
    } else rows.append(el('p', { class: 'music-note' }, t('music.exploreEmpty')));
    if (!shown && rel.status === 'rejected' && ch.status === 'rejected') { box.innerHTML = ''; box.append(el('div', { class: 'empty' }, t('music.loadError'))); }
  },

  /** Library: liked songs, your playlists and artists from the signed-in YouTube
   * helpers, plus local listening history (always available). Saved albums have
   * no helper in youtube.js and need a signed-in music session, so the view says
   * so instead of showing an empty shelf. Not signed in: a clear note and the
   * existing sign-in button, with history still shown below it. */
  async renderLibrary(box) {
    box.innerHTML = '';
    box.append(this.skeleton(4));
    const st = await YouTube.loadStatus();
    this.renderSignIn();
    if (!box.isConnected) return;
    box.innerHTML = '';
    const rows = el('div', { class: 'rows', style: 'margin-top:0' });
    box.append(rows);
    if (!st.signedIn) {
      rows.append(el('p', { class: 'music-note' }, t('music.signInNote')),
        el('div', { class: 'music-note' }, el('button', { class: 'btn btn-primary', type: 'button', onclick: () => this.signIn() }, t('music.signin'))));
      this.libHistory(rows);
      return;
    }
    const [liked, lists, artists] = await Promise.all([YouTube.likedSongs().catch(() => []), YouTube.musicPlaylists().catch(() => []), YouTube.artists().catch(() => [])]);
    if (!box.isConnected) return;
    const parts = { playlists: lists.length, songs: liked.length, artists: artists.length, history: 1 };
    let part = localStorage.getItem('sahra.musicLib') || 'playlists';
    if (!parts[part]) part = Object.keys(parts).find((k) => parts[k]) || 'history';
    const chips = el('div', { class: 'cw-filters music-chips', role: 'group' });
    const view = el('div', { class: 'music-lib-view' });
    const show = (k) => {
      part = k;
      localStorage.setItem('sahra.musicLib', k);
      chips.querySelectorAll('.chip').forEach((c) => { c.classList.toggle('active', c.dataset.k === k); c.setAttribute('aria-pressed', String(c.dataset.k === k)); });
      view.replaceChildren();
      view.classList.remove('lib-in'); void view.offsetWidth; view.classList.add('lib-in'); // a soft change between parts
      if (k === 'playlists') {
        // Liked songs come first, as their own tile, like in music apps.
        const tiles = liked.length ? [{ likedPseudo: true, title: t('music.likedSongs'), subtitle: t('music.songsN', { n: liked.length }) }, ...lists] : lists;
        view.append(el('div', { class: 'music-grid' }, tiles.map((it, i) => it.likedPseudo
          ? el('button', { class: 'music-card', type: 'button', style: `--i:${i}`, onclick: () => show('songs') },
              el('div', { class: 'music-art liked-art' }, icon('i-star')), el('span', { class: 'music-title' }, it.title), el('span', { class: 'music-sub' }, it.subtitle))
          : this.card(it, i, lists))));
      } else if (k === 'songs') {
        view.append(el('div', { class: 'music-lib-head' }, el('h2', {}, t('music.likedSongs')),
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => this.play(liked, 0, { keep: true }) }, t('music.playAll'))),
          el('ol', { class: 'song-list' }, liked.map((s, i) => this.songRow(s, i, () => this.play(liked, i, { keep: true })))));
      } else if (k === 'artists') {
        view.append(el('div', { class: 'music-grid' }, artists.map((it, i) => this.card(it, i, artists))));
      } else this.libHistory(view);
    };
    for (const k of Object.keys(parts)) if (parts[k]) chips.append(el('button', { class: 'chip', type: 'button', 'data-k': k, onclick: () => show(k) }, t('music.lib.' + k)));
    rows.append(chips, view);
    show(part);
  },

  libHistory(box) {
    const hist = this.history();
    box.append(el('div', { class: 'music-lib-head' }, el('h2', {}, t('music.history')),
      hist.length ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => this.clearHistory() }, t('music.clearHistory')) : null));
    if (hist.length) box.append(el('ol', { class: 'song-list' }, hist.map((s, i) => this.songRow(s, i, () => this.play(hist, i)))));
    else box.append(el('p', { class: 'music-note' }, t('music.noHistory')));
  },

  async renderMine(box) {
    const st = YouTube.status?.signedIn ? YouTube.status : await YouTube.loadStatus();
    this.renderSignIn();
    if (!st.signedIn) return;
    const [liked, lists, artists] = await Promise.all([YouTube.likedSongs().catch(() => []), YouTube.musicPlaylists().catch(() => []), YouTube.artists().catch(() => [])]);
    if (!box.isConnected) return;
    // Your playlists start with Liked songs as its own tile, as in YouTube Music.
    const tiles = liked.length ? [{ likedPseudo: true, kind: 'liked', title: t('music.likedSongs'), subtitle: t('music.songsN', { n: liked.length }) }, ...lists] : lists;
    if (tiles.length) {
      const strip = el('div', { class: 'strip' }, tiles.map((it, i) => it.likedPseudo
        ? el('button', { class: 'music-card', type: 'button', style: `--i:${i}`, onclick: () => { localStorage.setItem('sahra.musicLib', 'songs'); this.renderView('library'); } },
            el('div', { class: 'music-art liked-art' }, icon('i-star')), el('span', { class: 'music-title' }, it.title), el('span', { class: 'music-sub' }, it.subtitle))
        : this.card(it, i, lists)));
      box.append(el('section', { class: 'row' }, el('div', { class: 'row-head' }, el('h3', {}, t('music.yourPlaylists'))), strip));
    }
    if (artists.length) box.append(this.shelf(t('music.yourArtists'), artists));
  },

  renderSignIn() { YouTube.renderAccount(); },

  shelf(title, items) {
    const strip = el('div', { class: 'strip' }, items.map((it, i) => this.card(it, i, items)));
    const scroll = (d) => strip.scrollBy({ left: (document.dir === 'rtl' ? -d : d) * strip.clientWidth * 0.85, behavior: 'smooth' });
    return el('section', { class: 'row' },
      el('div', { class: 'row-head' }, el('h3', {}, title),
        el('div', { class: 'row-nav' },
          el('button', { type: 'button', 'aria-label': 'Scroll back', onclick: () => scroll(-1) }, icon('i-back')),
          el('button', { type: 'button', 'aria-label': 'Scroll forward', onclick: () => scroll(1) }, icon('i-chevron')))),
      strip);
  },

  card(it, i, list) {
    const songs = list.filter((x) => x.kind === 'song');
    const open = () => (it.kind === 'song' ? this.play(songs, songs.indexOf(it)) : this.openDetailOrCollection(it));
    return el('button', { class: 'music-card', type: 'button', style: `--i:${i}`, title: it.title, onclick: open },
      el('div', { class: 'music-art' + (it.round ? ' round' : ''), style: it.art ? `background-image:url("${it.art.replace(/"/g, '%22')}")` : '' },
        el('span', { class: 'poster-play' }, el('span', {}, icon('i-play')))),
      el('span', { class: 'music-title' }, it.title),
      el('span', { class: 'music-sub' }, it.kind === 'song' ? it.artist : it.subtitle));
  },

  /** Album / artist cards open a detail view; playlists and mixes keep the old
   * behaviour — openCollection() plays them straight away. */
  detailKind(it) {
    if (/ARTIST/.test(it.pageType || '')) return 'artist';
    if (/ALBUM/.test(it.pageType || '')) return 'album';
    if (/PLAYLIST/.test(it.pageType || '')) return 'playlist';
    if (it.round || /^UC/.test(it.browseId || '')) return 'artist';
    if (/^MPRE/.test(it.browseId || '')) return 'album';
    if (/^(VL|PL|RD)/.test(it.browseId || '')) return 'playlist';
    if (/^(Album|Single)\b/.test(it.subtitle || '')) return 'album';
    if (it.playlistId) return 'playlist';
    if (it.browseId) return 'collection';
    return null;
  },

  openDetailOrCollection(it) {
    const kind = this.detailKind(it);
    if (kind === 'album' || kind === 'artist') return this.openDetail(it);
    return this.openPlaylist(it);
  },

  /** The songs of a playlist or a mix (private ones through the YouTube sign-in). */
  async collectionSongs(it) {
    if (it.mine) return (await YouTube.playlistVideos(it.playlistId)).map((v) => YouTube.songFrom(v));
    return it.playlistId || it.videoId ? YTM.queue({ videoId: it.videoId, playlistId: it.playlistId }) : YTM.tracks(it.browseId);
  },

  /** A playlist's own page, like an album's: its picture, name, how many songs, Play all, Shuffle,
   * and every song in order. Nothing plays until a song or Play is pressed. */
  async openPlaylist(it) {
    this.returnView = this.view === 'detail' ? this.returnView : (this.view === 'search' ? (this.beforeSearch || 'home') : this.view);
    this.view = 'detail';
    const body = $('#musicBody');
    body.innerHTML = '';
    body.append(this.skeleton(4));
    let songs = [];
    try { songs = await this.collectionSongs(it); } catch (e) { toast(t('music.playlistError')); return this.renderView(this.returnView || 'home'); }
    if (this.view !== 'detail') return;
    body.innerHTML = '';
    const art = it.art || songs[0]?.art || '';
    body.append(el('div', { class: 'browse-head' },
      el('button', { class: 'back', type: 'button', 'aria-label': t('yt.back'), onclick: () => this.renderView(this.returnView || 'home') }, icon('i-back'))));
    const shuffle = () => { const s = songs.slice(); for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; } this.play(s, 0, { keep: true }); };
    body.append(el('div', { class: 'music-detail-head' },
      el('div', { class: 'music-detail-art', style: art ? `background-image:url("${art.replace(/"/g, '%22')}")` : '' }),
      el('div', { class: 'music-detail-meta' },
        el('small', { class: 'muted' }, t('music.playlist')),
        el('h2', {}, it.title),
        el('p', { class: 'muted' }, [it.subtitle, songs.length ? t('music.songsN', { n: songs.length }) : ''].filter(Boolean).join(' · ')),
        songs.length ? el('div', { class: 'music-detail-actions' },
          el('button', { class: 'btn btn-primary', type: 'button', onclick: () => this.play(songs, 0, { keep: true }) }, icon('i-play'), t('music.playAll')),
          el('button', { class: 'btn btn-glass', type: 'button', onclick: shuffle }, icon('i-sync'), t('music.shuffle'))) : null)));
    if (songs.length) body.append(el('ol', { class: 'song-list' }, songs.map((s, i) => this.songRow(s, i, () => this.play(songs, i, { keep: true })))));
    else body.append(el('div', { class: 'empty' }, t('yt.nothing')));
  },

  /** Album / artist detail: header art, title and subtitle, its song list, and
   * for artists the release / similar shelves below. Back returns to the tab the
   * card was opened from. A failed load toasts and goes back — never a crash. */
  async openDetail(it) {
    const browseId = it.browseId;
    if (!browseId) return this.openCollection(it);
    this.returnView = this.view === 'detail' ? this.returnView : (this.view === 'search' ? (this.beforeSearch || 'home') : this.view);
    this.view = 'detail';
    const body = $('#musicBody');
    body.innerHTML = '';
    body.append(this.skeleton(4));
    let d;
    try { d = await YTM.detail(browseId); } catch (e) { toast(t('music.loadError')); return this.renderView(this.returnView || 'home'); }
    if (this.view !== 'detail') return;
    body.innerHTML = '';
    body.append(el('div', { class: 'browse-head' },
      el('button', { class: 'back', type: 'button', 'aria-label': t('yt.back'), onclick: () => this.renderView(this.returnView || 'home') }, icon('i-back'))));
    body.append(el('div', { class: 'music-detail-head' },
      el('div', { class: 'music-detail-art' + (d.round ? ' round' : ''), style: d.art ? `background-image:url("${d.art.replace(/"/g, '%22')}")` : '' }),
      el('div', { class: 'music-detail-meta' },
        d.kind === 'artist' ? el('small', { class: 'muted' }, t('music.artist')) : null,
        el('h2', {}, d.title || it.title),
        d.subtitle ? el('p', { class: 'muted' }, d.subtitle) : null,
        d.songs.length ? el('button', { class: 'btn btn-primary', type: 'button', onclick: () => this.play(d.songs, 0, { keep: true }) }, t('music.playAll')) : null)));
    if (d.songs.length) body.append(el('ol', { class: 'song-list' }, d.songs.map((s, i) => this.songRow(s, i, () => this.play(d.songs, i)))));
    else body.append(el('div', { class: 'empty' }, t('yt.nothing')));
    for (const s of d.shelves) body.append(this.shelf(s.title, s.items));
  },

  async openCollection(it) {
    toast('Loading…', 1500);
    let songs = [];
    try {
      // Your own playlists are often private: read them through your YouTube sign-in.
      if (it.mine) songs = (await YouTube.playlistVideos(it.playlistId)).map((v) => YouTube.songFrom(v));
      else songs = it.playlistId || it.videoId ? await YTM.queue({ videoId: it.videoId, playlistId: it.playlistId }) : await YTM.tracks(it.browseId);
    } catch (e) { return toast('Could not open this playlist.'); }
    if (!songs.length) return toast('Nothing playable here.');
    this.play(songs, 0, { keep: true });
  },

  async search(q) {
    if (this.view !== 'search') this.beforeSearch = this.view === 'detail' ? this.returnView : this.view;
    this.view = 'search';
    const body = $('#musicBody');
    body.innerHTML = '';
    body.append(this.skeleton(6));
    let result = null, failed = false;
    try { result = await YTM.search(q); } catch (e) { failed = true; console.error('Music search failed:', e); }
    if ($('#musicSearch').value.trim() !== q) return;
    body.innerHTML = '';
    /* A thrown error is NOT "no results": the old code showed the same message
     * for both, so a network/API failure looked like YouTube having no Wegz. */
    if (failed) return body.append(el('div', { class: 'empty' }, t('music.searchError')));
    const songs = result?.songs || [], cards = result?.cards || [];
    if (!songs.length && !cards.length) return body.append(el('div', { class: 'empty' }, t('music.noResults', { q })));
    body.append(el('div', { class: 'browse-head' }, el('h2', {}, `“${q}”`)));
    /* Artist/album cards first (the top hit for a name query), then the songs:
     * "ويجز" shows the Wegz artist card + his top songs, not an empty page. */
    if (cards.length) body.append(this.shelf(t('music.searchTop'), cards));
    if (songs.length) body.append(el('ol', { class: 'song-list' }, songs.map((s, i) => this.songRow(s, i, () => this.play(songs, i)))));
  },

  songRow(s, i, onclick, active, rank) {
    return el('li', {}, el('button', { class: 'song-row' + (active ? ' active' : ''), type: 'button', style: rank != null ? `--i:${i};grid-template-columns:28px 52px minmax(0,1fr) auto` : `--i:${i}`, onclick },
      rank != null ? el('span', { class: 'song-rank num' }, String(rank)) : null,
      el('span', { class: 'song-art', style: s.art ? `background-image:url("${s.art.replace(/"/g, '%22')}")` : '' }, el('span', { class: 'poster-play' }, el('span', {}, icon('i-play')))),
      el('span', { class: 'song-text' }, el('b', {}, s.title), el('small', {}, [s.artist, s.album].filter(Boolean).join(' · '))),
      el('span', { class: 'song-dur num' }, s.duration || '')));
  },

  /** Play songs[i]; with one song, the rest of the queue comes from its radio. */
  async play(songs, i, { keep, change = 'open' } = {}) {
    if (!App.canStart()) return;
    this.change = change; // a song picked from a list opens the player
    this.queue = songs.slice();
    this.index = Math.max(0, i);
    this.start();
    if (!keep && this.queue.length - this.index < 5) {
      const radio = await YTM.queue({ videoId: this.current.videoId }).catch(() => []);
      const have = new Set(this.queue.map((s) => s.videoId));
      this.queue.push(...radio.filter((s) => !have.has(s.videoId)));
      Player.adapter?.renderQueue?.();
    }
  },

  start() {
    const t = this.current;
    if (!t) return;
    this.recordHistory(t);
    const source = { kind: 'music', videoId: t.videoId, title: t.title, artist: t.artist, album: t.album, art: t.art, duration: t.duration };
    App.startPlayback('music', source, { source });
  },

  next() {
    if (Room.inRoom && !Room.isOwner && Room.source?.kind === 'music') return; // the person who picked the music leads the queue
    this.change = 1;
    if (this.index + 1 < this.queue.length) { this.index++; this.start(); }
    else if (this.current) this.play([this.current], 0, { change: 'same' }).then(() => { if (this.queue.length > 1) { this.index = 1; this.start(); } });
  },

  prev() {
    if (Player.adapter?.state().time > 4) return Player.adapter.seekTo(0);
    if (this.index > 0) { this.change = -1; this.index--; this.start(); }
  },

  jump(i) { if (App.canStart()) { this.change = i < this.index ? -1 : 1; this.index = i; this.start(); } },

  /** The same Google sign-in as the YouTube screen: one sign-in brings your liked songs, playlists and artists. */
  async signIn() {
    await YouTube.signIn(); // YouTube.accountChanged() draws Music again
  },
};
