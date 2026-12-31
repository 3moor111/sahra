/* YouTube Music: catalogue (home shelves, search, radio queues) and synced lyrics.
 * Approach borrowed from ytm-rs: talk to YouTube Music's own web API for metadata and draw
 * everything in Sahra's style. Unlike ytm-rs, audio is not pulled out of YouTube: songs play in
 * the real YouTube Music player (a hidden webview), so each person uses their own account. */
/* ytm-rs's current Songs filter (Filter::Songs.params, URL-decoded — the %3D%3D
 * is just ==). Sahra's old filter decoded to a different protobuf and is stale:
 * an Arabic artist query could come back with no usable rows at all. */
const SONGS_FILTER = 'EgWKAQIIAWoQEAMQBBAJEAoQBRAREBAQFQ==';

/* Search filters as YouTube Music's own chips send them (the same values ytmusicapi uses). Songs keep the
 * filter above; the others ask for one kind of result each. */
const SEARCH_FILTERS = {
  songs: SONGS_FILTER,
  videos: 'EgWKAQIQAWoMEA4QChADEAQQCRAF',
  albums: 'EgWKAQIYAWoMEA4QChADEAQQCRAF',
  artists: 'EgWKAQIgAWoMEA4QChADEAQQCRAF',
  playlists: 'EgeKAQQoAEABagwQDhAKEAMQBBAJEAU=',
  podcasts: 'EgWKAQJQAWoMEA4QChADEAQQCRAF',
};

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
    // The artist and the album may each be a column of their own.
    const parts = cols.slice(1).map((c) => this.text(c)).join(' • ').split(' • ').map((s) => s.trim()).filter(Boolean);
    const duration = this.text(r.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs) || parts.find((p) => /^\d+:\d\d(:\d\d)?$/.test(p)) || '';
    const rest = parts.filter((p) => p !== duration && !/^(Song|Video|أغنية|فيديو)$/i.test(p) && !/plays|views|مشاهدة|تشغيل/i.test(p));
    return { videoId, title: cols[0]?.[0]?.text || '', artist: rest[0] || '', album: rest[1] || '', duration, art: this.art(r.thumbnail || r), ...this.links(sub) };
  },

  /** The artist and album pages a song's byline links to, when YouTube gives them. */
  links(runs) {
    const out = {};
    for (const r of runs || []) {
      const b = r.navigationEndpoint?.browseEndpoint;
      if (!b?.browseId) continue;
      const type = b.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || '';
      if (!out.artistId && (/ARTIST/.test(type) || /^UC/.test(b.browseId))) out.artistId = b.browseId;
      else if (!out.albumId && (/ALBUM/.test(type) || /^MPRE/.test(b.browseId))) out.albumId = b.browseId;
    }
    return out;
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

  async home(gl) {
    const ck = gl ? 'home:' + gl : 'home';
    if (this.cache.has(ck)) return this.cache.get(ck);
    const data = await this.call('browse', { browseId: 'FEmusic_home' }, gl);
    const shelves = this.shelvesFrom(data);
    this.cache.set(ck, shelves);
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
  async charts(gl = 'US') {
    const ck = gl === 'US' ? 'charts' : 'charts:' + gl;
    if (this.cache.has(ck)) return this.cache.get(ck);
    const data = await this.call('browse', { browseId: 'FEmusic_charts', params: 'sgYPRkVtdXNpY19leHBsb3Jl', formData: { selectedValues: [gl] } }, gl);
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
    // YouTube's charts page no longer lists the top songs itself (Egypt, Dec 2026: only the trending playlists
    // and the top singers), so the songs come from its first trending playlist. Without them the banner lost
    // its video card, the top-songs row was empty and new people got no wall of covers.
    if (!out.top.length && out.playlists[0]?.browseId) {
      const d = await this.detail(out.playlists[0].browseId).catch(() => null);
      for (const song of d?.songs || []) if (song.videoId && !seen.has(song.videoId) && seen.add(song.videoId)) out.top.push({ ...song, rank: out.top.length + 1 });
      out.top = out.top.slice(0, 50);
    }
    this.cache.set(ck, out);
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
      songs = await this.mainTracks(data, art);
    }
    let kind = /^UC/.test(browseId) ? 'artist' : /^MPRE/.test(browseId) ? 'album' : headerKind === 'artist' ? 'artist' : /^(Album|Single)\b/i.test(subtitle) ? 'album' : 'collection';
    if (/^MPSP/.test(browseId) || (!songs.length && this.first(data, 'musicMultiRowListItemRenderer'))) { kind = 'podcast'; songs = this.episodes(data, title, art); }
    // About the artist / the album: YouTube's own description, when it has one.
    const about = this.text(header.description?.runs) || this.text(this.first(header, 'musicDescriptionShelfRenderer')?.description?.runs) || this.text(this.first(data, 'musicDescriptionShelfRenderer')?.description?.runs) || '';
    return { title, subtitle, art, songs, shelves: headerKind === 'artist' ? this.shelvesFrom(data) : [], kind, round: headerKind === 'artist', about: about.slice(0, 2000) };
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
   * is the query, by its letters or its sound. Without this, a nonsense query's unfiltered answer —
   * a random song as "top hit" plus 30 unrelated songs — would look like
   * results. Note the card title may be Latin ("Wegz") while the query is
   * Arabic ("ويجز"), so the title text alone can never be the check. */
  isTopHit(card, q) {
    const sub = (card.subtitle || '').trim().toLowerCase();
    if (/^(artist|album|playlist|single|فنان|ألبوم|قائمة)/.test(sub)) return true;
    return SongFind.matches(q, (card.title || '') + ' ' + (card.subtitle || ''));
  },

  /** Which songs are about what was typed, by the letters or by the sound ("3ein se7reya" = "عين سحرية"), and whether
   * any is. YouTube reads misspelt and Franco-Arabic queries well, so its songs are always shown, in its order; only
   * when none of its first three fits are the ones that do put before them. It has no "no results" signal (a nonsense
   * query gets popular songs), so near: false lets the screen say that nothing has this name. */
  closest(songs, others, q) {
    const read = SongFind.reader(q), fits = (s) => read([s.title, s.artist, s.album].join(' ')) < Infinity;
    if (songs.slice(0, 3).some(fits)) return { songs, near: true };
    const have = new Set(songs.map((s) => s.videoId));
    const first = [...songs, ...others.filter((s) => !have.has(s.videoId))].filter(fits);
    return { songs: [...first, ...songs.filter((s) => !first.includes(s))], near: first.length > 0 };
  },

  /** Search in English (see call()): the songs-filtered call and the
   * unfiltered call run in parallel. Songs come from the filtered call; the
   * top-hit artist/album card comes from the unfiltered one. If the filtered
   * call returns nothing, the unfiltered songs are used ONLY when a real top
   * hit exists or they fit the query. near: false when nothing found has this
   * name (see closest).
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
    const r = this.closest(songs, unfiltered.songs, q);
    return { songs: r.songs, cards, near: r.near || cards.length > 0 };
  },

  /** What YouTube Music suggests while you type (the words only, at most 7). */
  async suggest(q) {
    const data = await this.call('music/get_search_suggestions', { input: q }, 'US', 'en');
    const out = [], seen = new Set();
    for (const r of this.collect(data, 'searchSuggestionRenderer')) {
      const text = (r.navigationEndpoint?.searchEndpoint?.query || this.text(r.suggestion?.runs) || '').trim();
      if (text && !seen.has(text.toLowerCase())) { seen.add(text.toLowerCase()); out.push(text); }
    }
    return out.slice(0, 7);
  },

  /** A list row that opens a page (album, artist, playlist, podcast) rather than playing a song. */
  fromListCard(r) {
    const cols = (r.flexColumns || []).map((c) => c.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []);
    const nav = r.navigationEndpoint?.browseEndpoint;
    if (!nav?.browseId) return null;
    const pageType = nav.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || '';
    const play = this.first(r.overlay || {}, 'watchPlaylistEndpoint') || {};
    return {
      kind: 'card',
      title: cols[0]?.[0]?.text || this.text(cols[0]),
      subtitle: this.text(cols.slice(1).flat()),
      art: this.art(r.thumbnail || r),
      browseId: nav.browseId,
      playlistId: play.playlistId || null,
      pageType,
      round: /ARTIST/.test(pageType) || (r.thumbnail?.musicThumbnailRenderer?.thumbnailCrop || '') === 'MUSIC_THUMBNAIL_CROP_CIRCLE',
    };
  },

  /** One kind of result only (Songs, Videos, Albums, Artists, Playlists, Podcasts), like YouTube Music's chips. */
  async searchKind(q, kind) {
    const data = await this.call('search', { query: q, params: SEARCH_FILTERS[kind] }, 'US', 'en');
    const rows = this.collect(data, 'musicResponsiveListItemRenderer');
    if (kind === 'songs' || kind === 'videos') {
      const seen = new Set();
      const songs = rows.map((r) => this.fromListItem(r)).filter((x) => x && !seen.has(x.videoId) && seen.add(x.videoId));
      return { songs, cards: [] };
    }
    const seen = new Set();
    const cards = rows.map((r) => this.fromListCard(r)).filter((c) => c && c.title && !seen.has(c.browseId) && seen.add(c.browseId));
    return { songs: [], cards };
  },

  /** A song's other half on YouTube Music, as its Song / Video switch: the official music video of a song,
   *  or the song of an official music video. Each has its own comments. Returns { type, other } where type
   *  is 'song', 'video' or '' and other is { videoId, type } or null. */
  pair(song) {
    const key = 'pair:' + song.videoId;
    if (!this.cache.has(key)) this.cache.set(key, this.findPair(song).catch(() => ({ type: '', other: null })));
    return this.cache.get(key);
  },
  async findPair(song) {
    const nx = await this.call('next', { videoId: song.videoId }, 'US', 'en');
    const own = this.collect(nx, 'playlistPanelVideoRenderer').find((r) => r.videoId === song.videoId);
    const vt = this.first(own || nx, 'musicVideoType') || '';
    const type = this.videoKind(vt);
    // Only a song and its official video are one pair; a fan upload (lyrics video, cover) is not.
    if (vt !== 'MUSIC_VIDEO_TYPE_ATV' && vt !== 'MUSIC_VIDEO_TYPE_OMV') return { type, other: null };
    const want = vt === 'MUSIC_VIDEO_TYPE_ATV' ? 'MUSIC_VIDEO_TYPE_OMV' : 'MUSIC_VIDEO_TYPE_ATV';
    const title = song.title || this.text(own?.title?.runs) || '';
    const artist = song.artist || this.text(own?.longBylineText?.runs).split(' • ')[0] || '';
    const data = await this.call('search', { query: `${artist} ${title}`.trim(), params: SEARCH_FILTERS[want === 'MUSIC_VIDEO_TYPE_OMV' ? 'videos' : 'songs'] }, 'US', 'en');
    const hit = this.collect(data, 'musicResponsiveListItemRenderer').find((r) => {
      if (this.first(r, 'musicVideoType') !== want) return false;
      const x = this.fromListItem(r);
      return x && x.videoId !== song.videoId && this.sameSong(x, { title, artist });
    });
    const id = hit && this.fromListItem(hit).videoId;
    return { type, other: id ? { videoId: id, type: this.videoKind(want) } : null };
  },
  videoKind(vt) { return vt === 'MUSIC_VIDEO_TYPE_ATV' ? 'song' : vt ? 'video' : ''; },
  /** Whether a search result is the same song: its name in the title (official videos often add the
   *  artist and "Official Video", and an official video's long title holds the song's) and the same singer. */
  sameSong(x, s) {
    const norm = (v) => String(v || '').toLowerCase().replace(/[([{].*?[)\]}]/g, ' ').replace(/\b(official|music|video|lyrics?|audio|clip|hd|4k|ft|feat)\b\.?/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const t = norm(s.title), xt = norm(x.title);
    const within = (a, b) => a.length >= 3 && (` ${b} `).includes(` ${a} `);
    if (!t || !xt || !(xt === t || within(t, xt) || within(xt, t))) return false;
    const a = norm(String(s.artist || '').split(/,|&| x | and |،/i)[0]);
    const xa = norm(x.artist) + ' ' + xt;
    return !a || xa.includes(a);
  },

  /** Moods & genres: YouTube Music's coloured buttons, in its own groups. */
  async moods() {
    const data = await this.call('browse', { browseId: 'FEmusic_moods_and_genres' });
    const button = (b) => {
      const e = b?.clickCommand?.browseEndpoint;
      if (!e?.browseId) return null;
      const c = Number(b.solid?.leftStripeColor);
      return { title: this.text(b.buttonText?.runs), browseId: e.browseId, params: e.params || '', color: Number.isFinite(c) && c ? '#' + ((c >>> 0) & 0xffffff).toString(16).padStart(6, '0') : '' };
    };
    let groups = this.collect(data, 'gridRenderer').map((g) => ({
      title: this.text(g.header?.gridHeaderRenderer?.title?.runs),
      items: (g.items || []).map((i) => button(i.musicNavigationButtonRenderer)).filter((x) => x && x.title),
    })).filter((g) => g.items.length);
    if (!groups.length) {
      const items = this.collect(data, 'musicNavigationButtonRenderer').map(button).filter((x) => x && x.title);
      if (items.length) groups = [{ title: '', items }];
    }
    return groups;
  },

  /** One mood or genre: its playlists, as shelves. */
  async category(browseId, params) {
    const data = await this.call('browse', { browseId, params });
    const shelves = this.shelvesFrom(data);
    for (const g of this.collect(data, 'gridRenderer')) {
      const items = (g.items || []).map((i) => (i.musicTwoRowItemRenderer ? { kind: 'card', ...this.fromTwoRow(i.musicTwoRowItemRenderer) } : null)).filter((x) => x && (x.playlistId || x.browseId || x.videoId));
      if (items.length) shelves.push({ title: this.text(g.header?.gridHeaderRenderer?.title?.runs), items });
    }
    return shelves;
  },

  /** Song credits (performed by, written by, produced by): YouTube Music's "View song credits" page. */
  async credits(videoId) {
    const data = await this.call('browse', { browseId: 'MPTC' + videoId });
    const out = [];
    for (const r of this.collect(data, 'dismissableDialogContentSectionRenderer')) {
      const role = this.text(r.title?.runs).trim();
      const names = this.text(r.subtitle?.runs).trim();
      if (role && names) out.push({ role, names });
    }
    return out;
  },

  /** A podcast's episodes. They play like songs: each episode is a video on YouTube. */
  episodes(data, show, art) {
    return this.collect(data, 'musicMultiRowListItemRenderer').map((r) => {
      const videoId = r.onTap?.watchEndpoint?.videoId || this.first(r.playNavigationEndpoint || r.onTap || r, 'videoId') || this.first(r, 'videoId');
      if (!videoId) return null;
      const sub = this.text(r.subtitle?.runs);
      const duration = (sub.match(/\b\d+:\d\d(:\d\d)?\b/) || [])[0] || (sub.match(/(\d+\s*hr\s*)?\d+\s*min|\d+\s*hr/i) || [])[0] || '';
      return { videoId, title: this.text(r.title?.runs), artist: show || '', album: '', duration, art: this.art(r.thumbnail || r) || art, podcast: true };
    }).filter(Boolean);
  },

  /** "Up next": a song's radio, or a playlist / album / mix as a queue. */
  async queue({ videoId, playlistId }) {
    const body = { isAudioOnly: true };
    if (videoId) body.videoId = videoId;
    body.playlistId = playlistId || (videoId ? 'RDAMVM' + videoId : undefined);
    const data = await this.call('next', body);
    return this.panelSongs(data);
  },

  /** The songs of a "next" answer's queue panel, and nothing else: a song row
   * wrapped with its music-video twin counts once (the song, not the video),
   * and the "autoplay" suggestions YouTube Music adds after a playlist are left
   * out, so a playlist's queue holds only that playlist. */
  panelSongs(data) {
    const panels = this.collect(data, 'playlistPanelRenderer');
    const items = panels.length ? panels.flatMap((p) => p.contents || []) : [];
    const rows = items.length
      ? items.map((c) => c.playlistPanelVideoRenderer || c.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer).filter(Boolean)
      : this.collect(data, 'playlistPanelVideoRenderer');
    const seen = new Set();
    return rows.map((v) => ({
      videoId: v.videoId,
      title: this.text(v.title?.runs),
      artist: this.text(v.shortBylineText?.runs) || this.text(v.longBylineText?.runs).split(' • ')[0],
      duration: this.text(v.lengthText?.runs),
      art: this.art(v.thumbnail || v),
      ...this.links(v.longBylineText?.runs),
    })).filter((v) => v.videoId && !seen.has(v.videoId) && seen.add(v.videoId));
  },

  /** A playlist's or album's own song list: only its main list (never the
   * "suggestions" or "you might also like" rows on the same page), with the
   * rest of a long playlist fetched page by page (up to 1000 songs). */
  async mainTracks(data, art = '') {
    const shelf = this.first(data, 'musicPlaylistShelfRenderer') || this.first(data, 'musicShelfRenderer');
    const seen = new Set();
    const out = [];
    const add = (list) => {
      for (const c of list || []) {
        const r = c.musicResponsiveListItemRenderer;
        const s = r && this.fromListItem(r);
        if (s && !seen.has(s.videoId)) { seen.add(s.videoId); out.push({ ...s, art: s.art || art }); }
      }
    };
    const tokenOf = (list, sh) => (list || []).map((c) => c.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token).find(Boolean)
      || sh?.continuations?.[0]?.nextContinuationData?.continuation || null;
    if (!shelf) { add(this.collect(data, 'musicResponsiveListItemRenderer').map((r) => ({ musicResponsiveListItemRenderer: r }))); return out; }
    add(shelf.contents);
    let token = tokenOf(shelf.contents, shelf);
    for (let page = 0; token && page < 10; page++) {
      let more;
      try { more = await this.call('browse', { continuation: token }); } catch { break; }
      const items = this.first(more, 'appendContinuationItemsAction')?.continuationItems || this.first(more, 'musicPlaylistShelfContinuation')?.contents || [];
      const before = out.length;
      add(items);
      token = tokenOf(items, this.first(more, 'musicPlaylistShelfContinuation'));
      if (out.length === before) break;
    }
    return out;
  },

  /** Album or playlist page → its songs. */
  async tracks(browseId) {
    const data = await this.call('browse', { browseId });
    const art = this.art(this.first(data, 'musicResponsiveHeaderRenderer') || this.first(data, 'musicDetailHeaderRenderer') || data);
    return this.mainTracks(data, art);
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

  readLyrics(track, quick) {
    return window.sahra.lyrics({ videoId: track.videoId, title: track.title, artist: track.artist, album: track.album, duration: toSeconds(track.duration), quick })
      .then((r) => (r ? { lines: this.parseLrc(r.synced), plain: r.plain, wordSynced: !!r.wordSynced, source: r.source, language: r.language, more: !!r.more } : null)).catch(() => null);
  },
  /** A song's words: the first good answer. `more` on it: other sources are still looking (betterLyrics). */
  async lyrics(track) {
    const key = 'ly:' + track.videoId;
    if (!this.cache.has(key)) this.cache.set(key, this.readLyrics(track, true));
    return this.cache.get(key);
  },
  /** What the slower sources had, when it is better than what `now` shows (timed, or timed by word); else null. */
  async betterLyrics(track, now) {
    const full = await this.readLyrics(track, false), rank = (l) => (l?.wordSynced ? 2 : l?.lines?.length ? 1 : 0);
    now.more = false;
    if (!full || rank(full) <= rank(now)) return null;
    this.cache.set('ly:' + track.videoId, Promise.resolve(full));
    return full;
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
  // Shuffle, repeat ('off' | 'all' | 'one') and the volume are remembered; the sleep timer is not.
  shuffle: (() => { try { return settings.get().musicShuffle === true; } catch { return false; } })(),
  repeat: (() => { try { return ['all', 'one'].includes(settings.get().musicRepeat) ? settings.get().musicRepeat : 'off'; } catch { return 'off'; } })(),
  volume: (() => { try { const v = Number(settings.get().musicVolume); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1; } catch { return 1; } })(),
  muted: false,
  sleep: null, // { at } or { end: true }
  unshuffled: null, // the queue's order before shuffle was turned on

  get current() { return this.queue[this.index] || null; },
  /** Audio-only quality: 'high' | 'normal' | 'low'. */
  quality() { try { const q = settings.get().musicQuality; return ['high', 'normal', 'low'].includes(q) ? q : 'high'; } catch { return 'high'; } },

  /** Which way the now-playing screen moves when the song changes: 1 next, -1 back, 'open' for a song picked
   * from a list, 'same' for the same song again (switching audio mode). Read once by the screen, then cleared. */
  change: null,
  takeChange() { const c = this.change; this.change = null; return c; },

  searchKind: 'all', // the chip picked on the results page

  /* ---------- Back, page by page ---------- */
  nav: [], // the music pages to go back to, oldest first
  here: null, // { key, show } of the page on screen
  goingBack: false,
  skipPush: false,
  /** Each music page calls this as it opens: the page that was showing is kept, so Back returns to it. */
  visit(key, show) {
    const prev = this.here;
    const searching = prev && /^search:/.test(prev.key) && /^search:/.test(key); // typing more replaces the results, it is not a new page
    if (!this.goingBack && !this.skipPush && !searching && prev && prev.key !== key) {
      this.nav.push(prev);
      if (this.nav.length > 30) this.nav.shift();
    }
    // Each new page slides in from the side it comes from (back: from the start, forward: from the end).
    const body = $('#musicBody');
    if (body && (!prev || prev.key !== key) && !searching) {
      body.classList.remove('mv-in');
      body.dataset.dir = this.goingBack ? 'back' : 'fwd';
      void body.offsetWidth; // restart the animation
      body.classList.add('mv-in');
    }
    this.goingBack = false;
    this.skipPush = false;
    this.here = { key, show };
  },
  /** One page back inside Music; false when there is nowhere left to go back to (the caller leaves Music). */
  back() {
    this.hideSuggest?.();
    const prev = this.nav.pop();
    if (!prev) return false;
    this.goingBack = true;
    if (!/^search:/.test(prev.key) && $('#musicSearch').value) $('#musicSearch').value = '';
    prev.show();
    return true;
  },
  /** Open the music page the playing song was picked from (a playlist, Liked songs), under the song screen. After a restart only the
   * pages that can be rebuilt from their key come back (a Sahra playlist, a library view); otherwise the Music home. */
  showOrigin() {
    let key = this.origin?.key, show = this.origin?.show;
    if (!key) { try { key = localStorage.getItem('sahra.musicOrigin') || ''; } catch { key = ''; } }
    if (!show && key) {
      if (/^sahra:/.test(key)) show = () => this.openSahraPlaylist(key.slice(6));
      else if (/^view:/.test(key)) show = () => this.renderView(key.slice(5));
    }
    if (!show || this.here?.key === key) return;
    try { show(); } catch {}
  },
  /** Nothing came: say it, with a way to ask again (a remote has nothing else to press there). */
  failed(view) {
    return el('div', { class: 'empty tv-failed' }, el('p', {}, t('music.loadError')), el('button', { class: 'btn btn-primary', type: 'button', onclick: () => this.renderView(view) }, t('iptv.again')));
  },
  goBack(fallback = 'home') { if (!this.back()) { this.goingBack = true; this.renderView(fallback); } },

  bind() {
    let timer;
    const input = $('#musicSearch');
    $('#musicBack')?.addEventListener('click', () => { if (!this.back()) App.go('menu', { replace: true }); });
    input.addEventListener('input', (e) => {
      clearTimeout(timer);
      const q = e.target.value.trim();
      // A playlist link from Spotify, Anghami, Deezer or YouTube: offer to import it (playlist-import.js).
      if (/^(https?:\/\/|spotify:)\S+$/i.test(q) && typeof PlaylistImport !== 'undefined' && PlaylistImport.offerFor(q)) { this.hideSuggest(); return; }
      this.suggest(q);
      timer = setTimeout(() => { if (q.length >= 2) return this.search(q); if (this.view === 'search') this.skipPush = true; this.renderView(this.view === 'search' ? (this.beforeSearch || 'home') : this.view); }, 350);
    });
    input.addEventListener('focus', () => this.suggest(input.value.trim()));
    input.addEventListener('keydown', (e) => {
      const box = this.suggestBox();
      const opts = [...box.querySelectorAll('.ms-opt')];
      const at = opts.indexOf(box.querySelector('.ms-opt.on'));
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!opts.length || box.hidden) return;
        e.preventDefault();
        const n = (at + (e.key === 'ArrowDown' ? 1 : -1) + opts.length + 1) % (opts.length + 1); // opts.length = none picked
        opts.forEach((o, i) => o.classList.toggle('on', i === n));
        return;
      }
      if (e.key === 'Escape' && !box.hidden) { e.stopPropagation(); this.hideSuggest(); return; }
      if (e.key === 'Enter') {
        e.preventDefault();
        const pick = at >= 0 ? opts[at].dataset.q : input.value.trim();
        this.pickSearch(pick);
      }
    });
    input.addEventListener('blur', () => setTimeout(() => this.hideSuggest(), 150));
    // Voice (phones): say a song, an artist, or "next", "pause" and the like.
    if (window.sahra?.music?.listen) {
      input.closest('label')?.append(el('button', { class: 'ms-mic', type: 'button', title: t('ml.voice'), 'aria-label': t('ml.voice'), onclick: (e) => { e.preventDefault(); this.voice(); } }, icon('i-mic')));
    }
    $('#musicAccount').addEventListener('click', () => YouTube.accountClick('music'));
  },

  enter() {
    MusicUI.bindAccount();
    MusicUI.pull();
    YouTube.loadStatus().catch(() => {}); // the Sign in / account button shows at once, on phones too
    if (!this.rendered) this.renderView('home');
  },

  /** Every song played in Sahra, on any of the account's devices, newest first and with no limit (music-history.js). */
  history() { return MusicHistory.songs(); },
  recordHistory(track) {
    if (!track?.videoId) return;
    MusicHistory.record(track);
    CarLib.schedule();
  },

  tabs(view) {
    return el('nav', { class: 'music-tabs' }, ['home', 'explore', 'library'].map((v) =>
      el('button', { class: 'music-tab' + (view === v ? ' active' : ''), type: 'button', 'aria-pressed': String(view === v), onclick: () => this.renderView(v) }, t('music.' + v))));
  },

  /** One tab's content area, with the tab bar on top. Detail and search render
   * their own body instead (no tabs). */
  renderView(view) {
    if (view === 'detail') return;
    this.visit('view:' + view, () => this.renderView(view));
    this.detailRefresh = null;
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
    // No internet: the home page can't load, so the downloads show instead (they play as usual).
    if (typeof Offline !== 'undefined' && !navigator.onLine && Offline.count()) { Offline.renderView(body.appendChild(el('div', { class: 'music-lib-view' })), { offlineNote: true }); return; }
    // Each part of the page has its own place, so the order never jumps. The last home shows at once; the parts that
    // changed since then are drawn again, except under the hand of someone already using the page.
    const slots = {}, rows = el('div', { class: 'rows music-home', style: 'margin-top:0' },
      ['chips', 'lead', 'again', 'mixes', 'forgotten', 'mine', 'artists', 'fresh', 'top', 'more'].map((k) => (slots[k] = el('div', { class: 'mh-slot' }))));
    let busy = false;
    const touch = () => { busy = true; };
    const scrolled = (e) => { if (!box.isConnected) window.removeEventListener('scroll', scrolled, true); else if (e.target.contains?.(box)) touch(); };
    box.addEventListener('pointerdown', touch);
    window.addEventListener('scroll', scrolled, { capture: true, passive: true });
    const put = (k, sig, nodes) => {
      const slot = slots[k], s = JSON.stringify(sig ?? null);
      if (slot.sig === s || (busy && slot.childElementCount)) return;
      slot.sig = s;
      slot.replaceChildren(...[nodes()].flat().filter(Boolean));
    };
    const st = await YouTube.loadStatus().catch(() => ({ signedIn: false }));
    if (!box.isConnected) return;
    const whose = () => { const s = YouTube.status, p = s?.profile || {}; return (s?.signedIn ? `in ${p.name || ''} ${p.avatar || ''}` : 'out') + ':' + YouTube.lang(); };
    const who = whose(), last = MusicHome.saved(localStorage, who);
    if (last) { body.append(rows); this.drawHome(put, last); } else body.append(this.skeleton());
    const car = (d) => CarLib.setHome(d.picks ? { title: t('music.quickPicks'), songs: d.picks } : null, d.charts?.top || []);
    if (last?.fresh) return car(last);
    const data = { ...(last || {}) };
    delete data.fresh;
    const show = () => {
      if (!box.isConnected || $('#musicSearch').value.trim().length >= 2) return false;
      if (!rows.isConnected) { if (!this.homeHas(data)) return true; body.replaceChildren(rows); }
      this.drawHome(put, data);
      return true;
    };
    const played = this.history().slice(0, 16);
    const radios = Promise.all(this.mixSeeds().slice(0, 3).map((x) => YTM.queue({ videoId: x.videoId }).catch(() => [])));
    const choose = async () => {
      const list = MusicHome.picks([(data.mine?.videos || []), ...(await radios)], { played, disliked: (x) => MusicUI.isDisliked(x) });
      if (list.length >= 8) data.picks = list;
    };
    const mine = st.signedIn ? MusicHome.load((q, more) => YouTube.web('browse', q, more ? { tv: true } : {}), YTParse, async (part) => {
      if (!last) { data.mine = part; await choose(); show(); }
    }).catch(() => null) : Promise.resolve(null);
    const others = Promise.allSettled([YTM.home('EG'), YTM.moods(), YTM.newReleases(), YTM.charts('EG')]).then(([homeR, moodR, relR, chartR]) => {
      const got = (r, k, v) => { if (r.status === 'fulfilled') data[k] = v(r.value); }; // what did not answer stays as it was
      got(moodR, 'moods', (v) => (v?.[0]?.items || []).slice(0, 14));
      got(relR, 'rel', (v) => (v || []).slice(0, 24));
      got(chartR, 'charts', (v) => ({ top: (v?.top || []).slice(0, 20), artists: (v?.artists || []).slice(0, 20) }));
      got(homeR, 'shelves', (v) => (v || []).slice(0, 12));
      if (!last && !st.signedIn) show();
    });
    const [m] = await Promise.all([mine, others]);
    if (m && Object.keys(m).some((k) => k !== 'more' || m.more.length)) data.mine = m;
    await choose();
    if (!box.isConnected) return;
    if (whose() !== who) return this.renderHome(box); // another account signed in, or out, meanwhile
    if (!this.homeHas(data)) {
      if (rows.isConnected) return;
      body.innerHTML = '';
      if (typeof Offline !== 'undefined' && Offline.count()) { Offline.renderView(body.appendChild(el('div', { class: 'music-lib-view' })), { offlineNote: true }); return; }
      body.append(this.failed(this.view));
      return;
    }
    if (navigator.onLine) MusicHome.save(localStorage, who, data);
    car(data);
    show();
  },
  homeHas(d) { return !!(d.picks?.length || d.rel?.length || d.charts?.top?.length || d.shelves?.length || d.mine || this.history().length); },

  /** The parts of the Music home, drawn from what music-home.js gathered. put(place, what it is made of, its elements). */
  drawHome(put, d) {
    const mine = d.mine || {}, history = this.history();
    const ok = (l) => (l || []).filter((x) => x.kind !== 'song' || !MusicUI.isDisliked(x));
    put('chips', d.moods, () => (d.moods?.length ? el('div', { class: 'cw-filters music-chips music-moods', role: 'group' },
      d.moods.map((m) => el('button', { class: 'chip', type: 'button', onclick: () => this.openCategory(m) }, m.title))) : null));

    // The person's Supermix (or Sahra's own mix for them) beside the quick picks.
    const best = MusicHome.lead(mine.mixed), own = best ? null : this.mixCard(), hero = best || own;
    const arts = [...new Set([...history, ...MusicUI.lib.load().liked].map((x) => x.art).filter((a) => /googleusercontent|ggpht/.test(a || '')))].slice(0, 3);
    if (!arts.length && hero?.art) arts.push(hero.art);
    const picks = ok(d.picks).slice(0, 12);
    put('lead', [hero?.title, hero?.playlistId, arts, picks.map((x) => x.videoId), Room.inRoom], () => (hero || picks.length ? el('section', { class: 'mh-lead' + (hero && picks.length ? '' : ' one') },
      hero ? this.homeHero(hero, arts) : null,
      picks.length ? el('div', { class: 'mh-picks' },
        el('div', { class: 'mh-head' }, el('h3', {}, t('music.quickPicks')), el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => this.play(picks, 0) }, icon('i-play'), t('music.playAll'))),
        el('ol', { class: 'mh-songs' }, picks.map((s, i) => this.songRow(s, i, () => this.play(picks, i))))) : null) : null));

    const again = ok(MusicHome.again(history.slice(0, 20), mine.again, mine.recent)).slice(0, 24);
    put('again', again.map((x) => x.videoId || x.playlistId), () => (again.length >= 4 ? this.shelf(t('music.listenAgain'), again, mine.again || mine.recent ? t('mh.both') : '') : null));

    const mixes = best ? [...(mine.mixed || []).filter((x) => x !== best), ...(mine.artistMix || [])] : this.mixCards().slice(1);
    put('mixes', mixes.map((x) => x.playlistId || x.title), () => (mixes.length ? el('section', { class: 'row' }, el('div', { class: 'row-head' }, el('h3', {}, t('mh.mixes'))),
      el('div', { class: 'strip mh-mixes' }, mixes.map((x, i) => this.mixTile(x, i)))) : null));

    const old = ok(mine.forgotten?.length ? mine.forgotten : MusicHome.forgotten(MusicUI.lib.load().liked, history));
    put('forgotten', old.map((x) => x.videoId || x.playlistId), () => (old.length ? this.shelf(t('mh.forgotten'), old) : null));

    const kept = MusicUI.ytActive() || !YouTube.status?.signedIn, lib = MusicUI.lib.load(), lists = kept ? lib.playlists.filter((p) => p.songs.length) : [];
    put('mine', kept ? [lib.liked.length, lists.map((p) => [p.id, p.name, p.songs.length, p.songs[0].art])] : 'account', () => {
      if (!kept) { const box = el('div', { class: 'music-mine' }); this.renderMine(box, !mine.artists); return box; }
      if (!lists.length) return null;
      return el('section', { class: 'row' }, el('div', { class: 'row-head' }, el('h3', {}, t('music.yourPlaylists'))), el('div', { class: 'strip' },
        lib.liked.length ? el('button', { class: 'music-card', type: 'button', onclick: () => { localStorage.setItem('sahra.musicLib', 'songs'); this.renderView('library'); } },
          el('div', { class: 'music-art liked-art' }, icon('i-heart-fill')), el('span', { class: 'music-title' }, t('music.likedSongs')), el('span', { class: 'music-sub' }, t('music.songsN', { n: lib.liked.length }))) : null,
        lists.map((p, i) => el('button', { class: 'music-card', type: 'button', style: `--i:${i + 1}`, onclick: () => this.openSahraPlaylist(p.id) },
          el('div', { class: 'music-art', style: p.songs[0].art ? `background-image:url("${p.songs[0].art.replace(/"/g, '%22')}")` : '' }),
          el('span', { class: 'music-title' }, p.name), el('span', { class: 'music-sub' }, t('music.songsN', { n: p.songs.length }))))));
    });

    const artists = mine.artists?.length ? [t('mh.artists'), mine.artists] : d.charts?.artists?.length ? [t('music.topArtistsEgypt'), d.charts.artists] : null;
    put('artists', artists && artists[1].map((x) => x.browseId), () => artists && this.shelf(...artists));
    const fresh = mine.fresh?.length ? mine.fresh : d.rel || [];
    put('fresh', fresh.map((x) => x.playlistId || x.browseId), () => (fresh.length ? this.shelf(t('music.newReleases'), fresh) : null));
    const top = d.charts?.top || [];
    put('top', top.map((x) => x.videoId), () => (top.length ? el('section', { class: 'row mh-top' }, el('div', { class: 'row-head' }, el('h3', {}, t('music.topEgypt'))),
      el('ol', { class: 'mh-chart' }, top.slice(0, 12).map((s, i) => this.songRow(s, i, () => this.play(top, i), false, s.rank ?? i + 1)))) : null));
    // YouTube Music's other shelves: the person's own, or the ones everyone in Egypt gets.
    const more = d.mine ? [...(mine.moodMix ? [mine.moodMix] : []), ...(mine.more || [])] : (d.shelves || []).filter((s) => MusicHome.kindOf(s) !== 'fresh'); // new releases have their own place
    put('more', more.map((s) => [s.title, s.items.map((x) => x.videoId || x.playlistId || x.browseId)]), () => more.map((s) => this.shelf(s.title, s.items)));
  },

  /** The mix that leads the home: three covers from the person's own songs, Play, and Play in a room. */
  homeHero(it, arts) {
    const go = async (e, room) => {
      const b = e.currentTarget;
      b.disabled = true;
      try {
        if (room && !(await App.ensureRoom())) return;
        if (it.kind === 'mix') return await this.playMyMix(it.seeds);
        // The mix starts with its first songs; the rest join the queue as they come.
        const own = /^RDTMAK/.test(it.playlistId || '');
        const songs = await (own ? YouTube.ownMix(it.playlistId, true) : this.collectionSongs(it)).catch(() => []);
        if (!songs.length) return toast(t('music.playlistError'));
        await this.play(songs, 0, { keep: true, from: it.title });
        if (!own) return;
        const queue = this.queue, have = new Set(songs.map((x) => x.videoId));
        const rest = (await YouTube.ownMix(it.playlistId).catch(() => [])).filter((x) => !have.has(x.videoId));
        if (this.queue !== queue || !rest.length) return; // something else is playing by now
        queue.push(...(this.shuffle ? MusicLib.shuffled(rest) : rest));
        if (this.unshuffled) this.unshuffled.push(...rest);
        this.queueChanged();
      } finally { b.disabled = false; }
    };
    return el('div', { class: 'mh-hero' },
      el('div', { class: 'mh-fan', 'aria-hidden': 'true' }, arts.map((a) => el('span', { style: `background-image:url("${a.replace(/"/g, '%22')}")` }))),
      el('h2', {}, it.kind === 'mix' ? it.title : el('button', { type: 'button', onclick: () => this.openPlaylist(it) }, it.title)),
      el('p', {}, it.subtitle || t('mh.heroSub')),
      el('div', { class: 'mh-actions' },
        el('button', { class: 'btn mh-play', type: 'button', onclick: (e) => go(e) }, icon('i-play'), t('mh.play')),
        Room.inRoom ? null : el('button', { class: 'btn mh-room', type: 'button', onclick: (e) => go(e, true) }, icon('i-users'), t('ytw.inRoom'))));
  },
  /** A mix as a wide tile in its own colour. */
  mixTile(it, i) {
    return el('button', { class: 'mh-mix', type: 'button', 'data-c': String(i % 5), title: it.title, onclick: () => (it.kind === 'mix' ? this.playMyMix(it.seeds) : this.openPlaylist(it)) },
      el('span', { class: 'mh-mix-text' }, el('b', {}, it.title), el('small', {}, it.subtitle)),
      el('span', { class: 'mh-mix-art', style: this.artStyle(it.art) }));
  },

  /** Explore: new releases and charts, each behind its own call so one failing
   * section never takes the other (or the screen) down. */
  async renderExplore(box) {
    box.innerHTML = '';
    box.append(this.skeleton());
    const [rel, ch, md] = await Promise.allSettled([YTM.newReleases(), YTM.charts(), YTM.moods()]);
    if (!box.isConnected) return;
    box.innerHTML = '';
    const rows = el('div', { class: 'rows', style: 'margin-top:0' });
    box.append(rows);
    let shown = false;
    if (md.status === 'fulfilled' && md.value.length) { shown = true; rows.append(this.moodGrid(md.value)); }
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
    if (!shown && rel.status === 'rejected' && ch.status === 'rejected') { box.innerHTML = ''; box.append(this.failed('explore')); }
  },

  /** Library: Sahra's own library (liked songs, playlists, albums, artists; on every device through
   * the Sahra account) together with what your Google sign-in brings from YouTube, plus listening
   * history and stats on this device. Nothing here needs the Google sign-in to work. */
  async renderLibrary(box) {
    this.libraryAgain = null;
    if (!YouTube.status) box.append(this.skeleton(4));
    const st = await YouTube.loadStatus().catch(() => ({ signedIn: false }));
    this.renderSignIn();
    if (!box.isConnected) return;
    box.innerHTML = '';
    // Likes and playlists kept on the YouTube account: YouTube's playlists are Sahra's own here (no second copy).
    const mirrored = MusicUI.ytActive();
    let lib, liked = [], lists = [], artists = [], likedAll, followed;
    const gather = () => {
      lib = MusicUI.lib.load();
      likedAll = [...lib.liked];
      const seen = new Set(likedAll.map((x) => x.videoId));
      for (const x of liked) if (!seen.has(x.videoId) && !MusicUI.isDisliked(x)) { seen.add(x.videoId); likedAll.push(x); }
      followed = [...lib.artists.map((a) => ({ ...a, kind: 'card', round: true, pageType: 'MUSIC_PAGE_TYPE_ARTIST' }))];
      const fids = new Set(followed.map((a) => a.browseId));
      for (const a of artists) if (!fids.has(a.browseId)) followed.push(a);
    };
    gather();
    const rows = el('div', { class: 'rows', style: 'margin-top:0' });
    box.append(rows);
    const head = el('div', { class: 'mp-head' }, el('h2', {}, t('music.library')),
      typeof PlaylistImport !== 'undefined' ? el('button', { class: 'btn btn-glass pli-open', type: 'button', onclick: () => PlaylistImport.open() }, icon('i-import'), t('pli.button')) : null,
      el('button', { class: 'btn btn-primary', type: 'button', onclick: async () => { const p = await MusicUI.newPlaylist(); if (p) this.openSahraPlaylist(p.id); } }, icon('i-plus'), t('ml.newPl')));
    const card = el('div', { class: 'mh-slot' });
    const drawCard = () => card.replaceChildren(...[MusicScreens.syncCard({ signedIn: st.signedIn, canEdit: YouTube.canEdit || !YouTube.ready, lib,
      signIn: () => this.signIn(), allow: () => YouTube.signIn(),
      send: () => { MusicUI.yt().sendMissing().catch(() => {}); this.libraryAgain?.(); } })].filter(Boolean));
    drawCard();
    rows.append(head, card);
    const parts = ['playlists', 'songs', 'albums', 'artists', 'history', 'stats'];
    if (typeof Offline !== 'undefined' && Offline.available()) parts.splice(1, 0, 'downloads'); // songs saved to play with no internet
    let part = localStorage.getItem('sahra.musicLib') || 'playlists';
    if (!parts.includes(part)) part = 'playlists';
    const chips = el('div', { class: 'cw-filters music-chips', role: 'group' });
    const view = el('div', { class: 'music-lib-view' });
    const sortKey = () => localStorage.getItem('sahra.musicSort') || 'recent';
    const sortLabel = { az: 'ml.sortAZ', za: 'ml.sortZA', artist: 'ml.sortArtist', oldest: 'ml.sortOldest', count: 'ml.sortCount' };
    const sortSel = (onChange, opts = ['recent', 'az'], store = 'sahra.musicSort') => {
      const cur = () => localStorage.getItem(store) || 'recent';
      return el('select', { class: 'input select-quiet ml-sort', 'aria-label': t('mp.sort'), onchange: (e) => { localStorage.setItem(store, e.target.value); onChange(); } },
        opts.map((k) => el('option', { value: k, selected: k === cur() || undefined }, t(sortLabel[k] || 'ml.sortRecent'))));
    };
    const plSort = () => localStorage.getItem('sahra.playlistSort') || 'recent';
    const byName = (a, b) => (a.title || a.name || '').localeCompare(b.title || b.name || '');
    const show = (k) => {
      part = k;
      localStorage.setItem('sahra.musicLib', k);
      chips.querySelectorAll('.chip').forEach((c) => { c.classList.toggle('active', c.dataset.k === k); c.setAttribute('aria-pressed', String(c.dataset.k === k)); });
      // On a phone the row is wider than the screen: the chosen part is brought into it.
      requestAnimationFrame(() => {
        const on = chips.querySelector('.chip.active');
        if (!on || chips.scrollWidth <= chips.clientWidth) return;
        const a = on.getBoundingClientRect(), b = chips.getBoundingClientRect();
        chips.scrollBy({ left: (a.left + a.right - b.left - b.right) / 2 });
      });
      view.replaceChildren();
      view.classList.remove('lib-in'); void view.offsetWidth; view.classList.add('lib-in'); // a soft change between parts
      if (k === 'playlists') {
        const list = el('ul', { class: 'mp-pls' });
        const draw = () => {
          const mine = lib.playlists.map((p) => ({ sahra: p, title: p.name, n: p.songs.length }));
          const sk = plSort();
          const sortPl = (arr) => (sk === 'az' ? [...arr].sort(byName) : sk === 'za' ? [...arr].sort((a, b) => byName(b, a))
            : sk === 'oldest' ? [...arr].reverse() : sk === 'count' ? [...arr].sort((a, b) => (b.n || 0) - (a.n || 0)) : arr);
          const theirs = sk === 'az' || sk === 'za' || sk === 'oldest' ? sortPl(lists) : lists;
          list.replaceChildren(...[...sortPl(mine), ...theirs].map((it) => (it.sahra
            ? MusicScreens.row({ title: it.title, sub: MusicScreens.about(it.sahra.songs), art: it.sahra.songs[0]?.art, state: MusicScreens.standing(it.sahra),
              open: () => this.openSahraPlaylist(it.sahra.id), menu: () => this.playlistMenu(it.sahra.id) })
            : MusicScreens.row({ title: it.title, sub: it.subtitle || '', art: it.art, open: () => this.openPlaylist(it) }))));
          if (!list.childElementCount) list.append(el('li', { class: 'music-note' }, t('ml.noPls')));
        };
        view.append(el('div', { class: 'mp-lib' },
          el('button', { class: 'mp-liked', type: 'button', onclick: () => show('songs') }, icon('i-heart-fill'), el('b', {}, t('music.likedSongs')), el('small', {}, t('music.songsN', { n: likedAll.length }))),
          el('div', { class: 'mp-lib-lists' }, el('div', { class: 'mp-lib-sort' }, sortSel(draw, ['recent', 'oldest', 'az', 'za', 'count'], 'sahra.playlistSort')), list)));
        draw();
      } else if (k === 'songs') {
        if (!likedAll.length) { view.append(el('p', { class: 'music-note' }, t('ml.noLiked'))); return; }
        const list = el('ol', { class: 'song-list' });
        const filter = el('input', { class: 'input ml-filter', type: 'search', placeholder: t('ml.filter'), 'aria-label': t('ml.filter') });
        const draw = () => {
          const q = filter.value.trim();
          let songs = q ? SongFind.filter(likedAll, q).map(([x]) => x) : likedAll;
          if (sortKey() === 'az') songs = [...songs].sort(byName);
          if (sortKey() === 'artist') songs = [...songs].sort((a, b) => (a.artist || '').localeCompare(b.artist || ''));
          list.replaceChildren(...songs.map((x, i) => this.songRow(x, i, () => this.play(songs, i, { keep: true, from: t('car.likedSongs') }))));
        };
        filter.addEventListener('input', draw);
        view.append(el('div', { class: 'music-lib-head' }, el('h2', {}, t('music.likedSongs')),
          el('div', { class: 'music-detail-actions' },
            el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => this.play(likedAll, 0, { keep: true, from: t('car.likedSongs') }) }, icon('i-play'), t('music.playAll')),
            el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => this.playShuffled(likedAll, { from: t('car.likedSongs') }) }, icon('i-shuffle'), t('music.shuffle')),
            typeof Offline !== 'undefined' ? Offline.setButton('liked', { kind: 'liked', title: t('off.liked') }, () => Offline.likedSongs()) : null)),
          el('div', { class: 'ml-tools' }, filter, sortSel(draw, ['recent', 'az', 'artist'])), list);
        draw();
      } else if (k === 'albums') {
        if (!lib.albums.length) { view.append(el('p', { class: 'music-note' }, t('ml.noAlbums'))); return; }
        const items = lib.albums.map((a) => ({ ...a, kind: 'card', pageType: 'MUSIC_PAGE_TYPE_ALBUM' }));
        view.append(el('div', { class: 'music-grid' }, (sortKey() === 'az' ? items.sort(byName) : items).map((it, i) => this.card(it, i, items))));
      } else if (k === 'artists') {
        if (!followed.length) { view.append(el('p', { class: 'music-note' }, t('ml.noArtists'))); return; }
        view.append(el('div', { class: 'music-grid' }, followed.map((it, i) => this.card(it, i, followed))));
      } else if (k === 'downloads') Offline.renderView(view, { offlineNote: !navigator.onLine });
      else if (k === 'stats') MusicUI.renderStats(view);
      else this.libHistory(view);
    };
    for (const k of parts) chips.append(el('button', { class: 'chip', type: 'button', 'data-k': k, onclick: () => show(k) }, k === 'albums' ? t('ml.albums') : k === 'stats' ? t('ml.stats') : k === 'downloads' ? t('off.chip') : t('music.lib.' + k)));
    rows.append(chips, view);
    show(part);
    // Something changed (here, on another device or on YouTube): only what shows it is drawn again, where the person is.
    const sig = () => JSON.stringify([likedAll.map((x) => x.videoId), lib.playlists.map((p) => [p.id, p.name, p.songs.length, p.songs[0]?.art, MusicUI.ytActive() && MusicUI.yt().standing(p.id)]), lists.map((x) => x.title), lib.albums.length, followed.map((x) => x.browseId || x.title)]);
    let drawn = sig();
    this.libraryAgain = () => {
      if (!box.isConnected) return false;
      if (MusicUI.ytActive() !== mirrored) return false; // signed in or out: the whole page
      gather();
      drawCard();
      const now = sig();
      if (now === drawn || !['playlists', 'songs', 'albums', 'artists'].includes(part)) return true;
      drawn = now;
      const body = $('#musicBody'), top = body.scrollTop, typed = $('.ml-filter', view)?.value || '';
      show(part);
      view.classList.remove('lib-in');
      const f = $('.ml-filter', view);
      if (typed && f) { f.value = typed; f.dispatchEvent(new Event('input')); }
      body.scrollTop = top;
      return true;
    };
    MusicUI.ytSync();
    if (!st.signedIn) return;
    // What only YouTube knows joins when it comes; the page never waits for it.
    const [l, p, a] = await Promise.all([mirrored ? [] : YouTube.likedSongs().catch(() => []), mirrored ? [] : YouTube.musicPlaylists().catch(() => []), YouTube.artists().catch(() => [])]);
    liked = l; lists = p; artists = a;
    this.libraryAgain?.();
  },

  /** Rename, queue or delete a playlist of Sahra's (from its page and from the library). */
  playlistMenu(id) {
    const p = MusicUI.lib.playlist(id);
    if (!p) return;
    const songs = p.songs;
    Sheet.open({ title: p.name, items: [
      { icon: 'i-edit', label: t('ml.rename'), onclick: async () => { const n = await Sheet.prompt(t('ml.rename'), p.name); if (n) { MusicUI.lib.renamePlaylist(id, n); MusicUI.yt().renamed(id); MusicUI.changed(); } } },
      ...(songs.length && Player.kind === 'music' ? [{ icon: 'i-list', label: t('ml.addQueue'), onclick: () => this.addToQueue(songs) }] : []),
      { icon: 'i-trash', label: t('ml.delete'), danger: true, onclick: () => {
        const gone = MusicUI.lib.deletePlaylist(id);
        MusicUI.yt().deletedPlaylist(gone);
        MusicUI.changed();
        // Undo after it went from YouTube too: it is made there again, with the same songs.
        if (gone) toast(t('ml.deleted', { p: gone.name }), 5000, { label: t('ml.undo'), onclick: () => {
          const back = gone.yt ? { ...gone, yt: undefined, songs: gone.songs.map((x) => ({ ...x, item: '' })) } : gone;
          MusicUI.lib.save({ ...MusicUI.lib.load(), playlists: [back, ...MusicUI.lib.load().playlists] });
          if (gone.yt) MusicUI.yt().pushPlaylist(gone.id);
          MusicUI.changed();
        } });
      } },
    ] });
  },

  /** Play a list in a random order (the shuffle button on a playlist, album or liked songs). */
  playShuffled(songs, { from = '' } = {}) {
    if (!songs.length) return;
    // The Shuffle button turns shuffle on, so the list keeps playing in a random order and never drifts into other songs.
    if (!this.shuffle) { this.shuffle = true; settings.set({ musicShuffle: true }); Player.adapter?.syncModes?.(); }
    this.play(songs, Math.floor(Math.random() * songs.length), { keep: true, from }); // play() puts every other song of the list after it, shuffled
  },

  /** Play, Shuffle and (outside a room) Play in a room: the first buttons of every list of songs. */
  playActions(songs, { from = '', keep = true } = {}) {
    // What Play and Play in a room need is on its way while the page is read: the first song's sound, the room server.
    if (songs[0]?.videoId) AudioStreams.warm(songs[0].videoId);
    if (!Room.inRoom) Room.warm();
    return [
      el('button', { class: 'btn mp-white', type: 'button', onclick: () => this.play(songs, 0, { keep, from }) }, icon('i-play'), t('mh.play')),
      el('button', { class: 'btn btn-glass', type: 'button', onclick: () => this.playShuffled(songs, { from }) }, icon('i-shuffle'), t('music.shuffle')),
      Room.inRoom ? null : el('button', { class: 'btn btn-glass', type: 'button', onclick: async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        try { if (await App.ensureRoom()) await this.play(songs, 0, { keep, from }); } finally { b.disabled = false; }
      } }, icon('i-users'), t('ytw.inRoom')),
    ].filter(Boolean);
  },

  /** A playlist made in Sahra: play, shuffle, rename, delete, find a song, drag to reorder. */
  openSahraPlaylist(id) {
    this.visit('sahra:' + id, () => this.openSahraPlaylist(id));
    this.returnView = this.view === 'detail' ? this.returnView : (this.view === 'search' ? (this.beforeSearch || 'home') : this.view);
    this.view = 'detail';
    const body = $('#musicBody');
    const draw = () => {
      const p = MusicUI.lib.playlist(id);
      if (!p) { this.detailRefresh = null; return this.goBack(this.returnView || 'library'); }
      const keep = $('.ml-filter', body)?.value || '';
      body.innerHTML = '';
      const songs = p.songs;
      const line = MusicScreens.standing(p);
      body.append(MusicScreens.hero({ art: songs[0]?.art, kind: t('music.playlist'), title: p.name, seed: id, sub: [MusicScreens.about(songs), line], actions: [
        ...(songs.length ? this.playActions(songs, { from: p.name }) : []),
        songs.length && typeof Offline !== 'undefined' ? Offline.setButton('pl:' + id, { kind: 'pl', title: p.name }, () => MusicUI.lib.playlist(id)?.songs || []) : null,
        el('button', { class: 'btn btn-glass', type: 'button', 'aria-label': t('ml.more'), title: t('ml.more'), onclick: () => this.playlistMenu(id) }, icon('i-more')),
      ] }));
      if (!songs.length) { body.append(el('div', { class: 'empty' }, t('ml.empty'))); return; }
      const filter = el('input', { class: 'input ml-filter', type: 'search', placeholder: t('ml.filter'), 'aria-label': t('ml.filter'), value: keep });
      const list = el('ol', { class: 'song-list' });
      let order = 'custom'; // a view only: the saved order of the playlist never changes here
      const cmp = { az: (a, b) => (a[0].title || '').localeCompare(b[0].title || ''), za: (a, b) => (b[0].title || '').localeCompare(a[0].title || ''),
        artist: (a, b) => (a[0].artist || '').localeCompare(b[0].artist || '') };
      const drawList = () => {
        const q = filter.value.trim();
        const rows = q ? SongFind.filter(songs, q) : songs.map((x, i) => [x, i]);
        if (cmp[order]) rows.sort(cmp[order]);
        const shown = rows.map(([x]) => x);
        list.replaceChildren(...rows.map(([x, i], n) => this.songRow(x, n, () => this.play(shown, n, { keep: true, from: p.name }), Player.source?.videoId === x.videoId, null, { playlistId: id, index: i, drag: !q && order === 'custom', wide: true, wait: MusicUI.ytActive() && !!p.yt && !x.item })));
      };
      filter.addEventListener('input', drawList);
      const sortPick = el('select', { class: 'input select-quiet ml-sort', 'aria-label': t('mp.sort'), onchange: (e) => { order = e.target.value; drawList(); } },
        [['custom', 'ml.sortCustom'], ['az', 'ml.sortAZ'], ['za', 'ml.sortZA'], ['artist', 'ml.sortArtist']].map(([k, l]) => el('option', { value: k }, t(l))));
      makeSortable(list, (from, to) => {
        if (MusicUI.lib.moveInPlaylist(id, from, to)) MusicUI.yt().moved(id, MusicUI.lib.playlist(id)?.songs[Math.max(0, Math.min(songs.length - 1, to))]?.videoId);
        MusicUI.sync().schedule(); draw();
      });
      body.append(el('div', { class: 'ml-tools' }, filter, sortPick), list);
      drawList();
    };
    this.detailRefresh = draw;
    draw();
  },

  /** One history: what was played in Sahra and on YouTube together, by day. YouTube gives no dates, so what Sahra did
   *  not see come in stands in a row of its own above them. */
  libHistory(box) {
    let kind = 'all', shown = 0, run = 0;
    const chips = el('div', { class: 'mhist-kinds', role: 'group' }), list = el('div', { class: 'mhist' }), count = el('span', { class: 'mhist-count num' });
    const filter = el('input', { class: 'input ml-filter', type: 'search', placeholder: t('ml.filter'), 'aria-label': t('ml.filter') });
    const clear = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: async () => {
      const undo = await MusicHistory.remove(MusicHistory.songs().map((s) => s.videoId));
      CarLib.schedule();
      draw();
      toast(t(MusicHistory.yt.list.length ? 'mhist.clearedNotYt' : 'mhist.cleared'), 8000, { label: t('cw.undo'), onclick: () => undo().then(draw) });
    } }, t('music.clearHistory'));
    box.append(el('div', { class: 'music-lib-head' }, el('h2', {}, t('mhist.title')), count, clear), el('div', { class: 'ml-tools' }, filter, chips), list);

    const row = (x, i, songs) => {
      const li = this.songRow(x.song, 0, () => this.play(songs, i));
      li.querySelector('.song-row').after(
        el('small', { class: 'yt-src mhist-src' + (x.yt ? ' yt' : '') }, el('span', {}, t(x.yt ? 'ytw.srcYt' : 'ytw.srcSahra') + (x.at && !x.yt ? ' ' + new Date(x.at).toLocaleTimeString(YouTube.lang(), { hour: 'numeric', minute: '2-digit' }) : ''))),
        el('button', { class: 'song-more mhist-x', type: 'button', title: t('ytw.forget'), 'aria-label': `${t('ytw.forget')}: ${x.song.title}`, onclick: (e) => forget(x, e.currentTarget) }, icon('i-x')));
      return li;
    };
    const forget = async (x, btn) => {
      btn.disabled = true;
      const here = !x.yt || x.both, there = !!x.v;
      try { if (there) await MusicHistory.forgetYt(x.v); } catch { btn.disabled = false; return toast(t('mhist.ytFailed')); }
      const undo = here ? await MusicHistory.remove([x.song.videoId]) : null;
      CarLib.schedule();
      draw(true);
      toast(t(here && there ? 'ytw.forgotBoth' : 'ytw.forgot'), 6000, undo ? { label: t('cw.undo'), onclick: () => undo().then(() => draw(true)) } : undefined);
    };
    /** keep: as many rows as there were, so the page does not jump. */
    const draw = (keep) => {
      const me = ++run, q = filter.value.trim(), { dated, undated } = MusicHistory.all();
      const signed = MusicHistory.can();
      chips.replaceChildren(...(signed ? [['all', 'ytw.all'], ['yt', 'ytw.fromYt'], ['sahra', 'ytw.fromSahra']] : []).map(([k, l]) => el('button', { class: 'chip' + (k === kind ? ' active' : ''), type: 'button', 'aria-pressed': String(k === kind), onclick: () => { kind = k; draw(); } }, t(l))));
      const own = MusicHistory.songs().length;
      count.textContent = own ? t('off.songsN', { n: own.toLocaleString() }) + (signed ? ' ' + t('mhist.inSahra') : '') : '';
      clear.hidden = !own || kind === 'yt';
      // From YouTube: in YouTube's own order, the newest first. From Sahra: when it was played here.
      const byId = new Map([...dated, ...undated].map((x) => [x.song.videoId, x]));
      let rows = kind === 'yt' ? MusicHistory.yt.list.map((v) => ({ ...byId.get(v.videoId), v, yt: true, at: 0, both: MusicHistory.songs().some((s) => s.videoId === v.videoId) }))
        : kind === 'sahra' ? MusicHistory.songs().map((song) => ({ song, at: song.at, yt: false, v: byId.get(song.videoId)?.v })) : q ? [...dated, ...undated] : dated;
      if (q) { const found = SongFind.filter(rows.map((x) => x.song), q); rows = found.map(([, i]) => rows[i]); }
      const songs = rows.map((x) => x.song), days = kind !== 'yt' && !q;
      list.replaceChildren();
      if (kind === 'all' && !q && undated.length) {
        const items = undated.slice(0, 20).map((x) => x.song);
        list.append(this.shelf(t('ytw.onYt'), items), el('button', { class: 'btn btn-glass btn-sm mhist-all', type: 'button', onclick: () => { kind = 'yt'; draw(); $('#musicBody').scrollTop = 0; } }, t('mhist.allYt')));
      }
      const want = keep ? Math.max(shown, 60) : 60;
      let day = null, ol = null;
      shown = 0;
      const more = (n) => {
        for (const x of rows.slice(shown, shown + n)) {
          const d = days ? (x.at ? YouTube.dayName(x.at) : t('mhist.before')) : '';
          if (!ol || d !== day) { if (d) list.append(el('h3', { class: 'yt-day' }, d)); list.append(ol = el('ol', { class: 'song-list' })); day = d; }
          ol.append(row(x, shown, songs));
          shown++;
        }
      };
      more(want);
      const older = () => signed && kind !== 'sahra' && (kind === 'yt' || !!q) && !!MusicHistory.yt.more;
      if (!rows.length && !older() && !(kind === 'all' && undated.length)) list.append(el('p', { class: 'music-note' }, q ? t('music.noResults', { q }) : t('music.noHistory')));
      if (shown >= rows.length && !older()) return;
      const end = el('div', { class: 'yt-sentinel' }, App.spinner());
      list.append(end);
      let busy = false, tries = 0;
      const io = new IntersectionObserver(async (es) => {
        if (!es.some((e) => e.isIntersecting) || busy) return;
        if (me !== run || !end.isConnected) return io.disconnect();
        if (shown < rows.length) { more(60); list.append(end); if (shown >= rows.length && !older()) { io.disconnect(); end.remove(); } else { io.unobserve(end); io.observe(end); } return; }
        busy = true;
        const had = MusicHistory.yt.list.length;
        await MusicHistory.next();
        if (me !== run || !end.isConnected) return io.disconnect();
        busy = false;
        if (MusicHistory.yt.list.length > had) return draw(true);
        if (!MusicHistory.yt.more || ++tries > 3) { io.disconnect(); end.remove(); } else { io.unobserve(end); io.observe(end); }
      }, { root: $('#musicBody'), rootMargin: '500px' });
      io.observe(end);
    };
    filter.addEventListener('input', () => draw());
    draw();
    const before = MusicHistory.yt.readAt;
    (YouTube.status?.signedIn ? Promise.resolve() : YouTube.loadStatus().catch(() => {})).then(() => MusicHistory.refresh()).then(() => {
      if (list.isConnected && MusicHistory.yt.readAt !== before) draw(true);
    });
  },

  async renderMine(box, withArtists = true) {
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
    if (withArtists && artists.length) box.append(this.shelf(t('music.yourArtists'), artists));
  },

  renderSignIn() { YouTube.renderAccount(); },

  shelf(title, items, note = '') {
    const strip = el('div', { class: 'strip' }, items.map((it, i) => this.card(it, i, items)));
    const scroll = (d) => strip.scrollBy({ left: (document.dir === 'rtl' ? -d : d) * strip.clientWidth * 0.85, behavior: 'smooth' });
    return el('section', { class: 'row' },
      el('div', { class: 'row-head' }, el('h3', {}, title, note ? el('small', {}, note) : null),
        el('div', { class: 'row-nav' },
          el('button', { type: 'button', 'aria-label': t('mp.back'), onclick: () => scroll(-1) }, icon('i-back')),
          el('button', { type: 'button', 'aria-label': t('mp.forward'), onclick: () => scroll(1) }, icon('i-chevron')))),
      strip);
  },

  /** YouTube Music draws a mix's name on the right of its cover: a square of it shows the picture on the left. */
  artStyle(art) { return art ? `background-image:url("${art.replace(/"/g, '%22')}")${/\/image\/mixart/.test(art) ? ';background-position:left' : ''}` : ''; },

  card(it, i, list) {
    const songs = list.filter((x) => x.kind === 'song');
    const open = () => (it.kind === 'song' ? this.play(songs, songs.indexOf(it)) : it.kind === 'mix' ? this.playMyMix(it.seeds) : this.openDetailOrCollection(it));
    return el('button', { class: 'music-card', type: 'button', style: `--i:${i}`, title: it.title, onclick: open,
      onpointerdown: it.kind === 'song' ? () => AudioStreams.warm(it.videoId) : null },
      el('div', { class: 'music-art' + (it.round ? ' round' : ''), style: this.artStyle(it.art) },
        el('span', { class: 'poster-play' }, el('span', {}, icon('i-play')))),
      el('span', { class: 'music-title' }, it.title),
      el('span', { class: 'music-sub' }, it.kind === 'song' ? it.artist : it.subtitle));
  },

  /** Album / artist cards open a detail view; playlists and mixes keep the old
   * behaviour — openCollection() plays them straight away. */
  detailKind(it) {
    if (/ARTIST/.test(it.pageType || '')) return 'artist';
    if (/ALBUM/.test(it.pageType || '')) return 'album';
    if (/PODCAST/.test(it.pageType || '') || /^MPSP/.test(it.browseId || '')) return 'podcast';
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
    if (kind === 'album' || kind === 'artist' || kind === 'podcast') return this.openDetail(it);
    return this.openPlaylist(it);
  },

  /** The songs of a playlist or a mix (private ones through the YouTube sign-in). */
  async collectionSongs(it) {
    if (it.mine) return (await YouTube.playlistVideos(it.playlistId)).map((v) => YouTube.songFrom(v));
    // A real playlist (not a radio or mix) is read from its own page, so it holds exactly its songs, all of them.
    const pid = it.playlistId || (/^VL/.test(it.browseId || '') ? it.browseId.slice(2) : '');
    if (/^RDTMAK/.test(pid)) return YouTube.ownMix(pid); // made for the person: only their account can read it
    if (pid && !/^RD(?!CLAK)/.test(pid) && !it.videoId) {
      const songs = await YTM.tracks('VL' + pid).catch(() => []);
      if (songs.length) return songs;
    }
    return it.playlistId || it.videoId ? YTM.queue({ videoId: it.videoId, playlistId: it.playlistId }) : YTM.tracks(it.browseId);
  },

  /** A playlist's own page, like an album's: its picture, name, how many songs, Play all, Shuffle,
   * and every song in order. Nothing plays until a song or Play is pressed. */
  async openPlaylist(it) {
    const own = it.playlistId && MusicUI.lib.load().playlists.find((p) => p.yt === it.playlistId);
    if (own) return this.openSahraPlaylist(own.id); // the person's own playlist, kept in Sahra
    this.visit('pl:' + (it.playlistId || it.browseId || it.title), () => this.openPlaylist(it));
    this.detailRefresh = null;
    this.returnView = this.view === 'detail' ? this.returnView : (this.view === 'search' ? (this.beforeSearch || 'home') : this.view);
    this.view = 'detail';
    const body = $('#musicBody');
    body.innerHTML = '';
    body.append(this.skeleton(4));
    let songs = [];
    try { songs = await this.collectionSongs(it); } catch (e) { toast(t('music.playlistError')); return this.goBack(this.returnView || 'home'); }
    if (this.view !== 'detail') return;
    body.innerHTML = '';
    const art = it.art || songs[0]?.art || '';
    body.append(MusicScreens.hero({ art, kind: t('music.playlist'), title: it.title, seed: it.playlistId || it.browseId || it.title,
      sub: [it.subtitle, songs.length ? MusicScreens.about(songs) : ''].filter(Boolean).join(' · '),
      actions: songs.length ? [...this.playActions(songs, { from: it.title }),
        typeof Offline !== 'undefined' ? (() => {
          // Download the whole playlist, kept in step with it, as in YouTube Music.
          const pid = it.playlistId || String(it.browseId || '').replace(/^VL/, '') || it.title;
          const src = { playlistId: it.playlistId, browseId: it.browseId, videoId: it.videoId, mine: it.mine, title: it.title };
          return Offline.setButton('yt:' + pid, { kind: 'yt', title: it.title, art, src }, async () => songs);
        })() : null,
        el('button', { class: 'btn btn-glass', type: 'button', title: t('ml.addTo'), 'aria-label': t('ml.addTo'), onclick: () => MusicUI.addToPlaylist(songs, it.title) }, icon('i-playlist-add'))] : [] }));
    if (songs.length) body.append(el('ol', { class: 'song-list' }, songs.map((s, i) => this.songRow(s, i, () => this.play(songs, i, { keep: true })))));
    else body.append(el('div', { class: 'empty' }, t('yt.nothing')));
  },

  /** Album / artist detail: header art, title and subtitle, its song list, and
   * for artists the release / similar shelves below. Back returns to the tab the
   * card was opened from. A failed load toasts and goes back — never a crash. */
  async openDetail(it) {
    this.detailRefresh = null;
    const browseId = it.browseId;
    if (!browseId) return this.openCollection(it);
    this.visit('detail:' + browseId, () => this.openDetail(it));
    this.returnView = this.view === 'detail' ? this.returnView : (this.view === 'search' ? (this.beforeSearch || 'home') : this.view);
    this.view = 'detail';
    const body = $('#musicBody');
    body.innerHTML = '';
    body.append(this.skeleton(4));
    let d;
    try { d = await YTM.detail(browseId); } catch (e) { toast(t('music.loadError')); return this.goBack(this.returnView || 'home'); }
    if (this.view !== 'detail') return;
    body.innerHTML = '';
    const name = d.title || it.title;
    body.append(MusicScreens.hero({ art: d.art, round: d.round, symbol: d.round ? 'i-person' : 'i-disc', kind: d.kind === 'artist' ? t('music.artist') : '', title: name, seed: browseId, sub: d.subtitle,
      actions: [...(d.songs.length ? this.playActions(d.songs, { from: name }) : []),
        this.saveButton(d.kind === 'artist' ? 'artists' : d.kind === 'album' ? 'albums' : null, { browseId, title: name, subtitle: d.subtitle, art: d.art }),
        d.songs.length && d.kind !== 'artist' ? el('button', { class: 'btn btn-glass', type: 'button', title: t('ml.addTo'), 'aria-label': t('ml.addTo'), onclick: () => MusicUI.addToPlaylist(d.songs, d.title) }, icon('i-playlist-add')) : null,
        // Download the album (or a playlist opened by its page) to play with no internet.
        d.songs.length && typeof Offline !== 'undefined' && (d.kind === 'album' || d.kind === 'collection')
          ? Offline.setButton(d.kind === 'album' ? 'al:' + browseId : 'yt:' + browseId.replace(/^VL/, ''), { kind: d.kind === 'album' ? 'al' : 'yt', title: name, art: d.art, src: { browseId } }, async () => d.songs) : null],
      after: d.about ? el('p', { class: 'music-about', dir: 'auto', title: t('ml.more'), onclick: (e) => e.currentTarget.classList.toggle('open') }, d.about) : null }));
    if (d.songs.length) body.append(el('ol', { class: 'song-list' }, d.songs.map((s, i) => this.songRow(s, i, () => this.play(d.songs, i, { keep: d.kind !== 'artist' })))));
    else body.append(el('div', { class: 'empty' }, t('yt.nothing')));
    for (const s of d.shelves) body.append(this.shelf(s.title, s.items));
  },

  /** Save an album / follow an artist (kept in Sahra's library). */
  saveButton(kind, item) {
    if (!kind || !item.browseId) return null;
    const label = (on) => t(kind === 'artists' ? (on ? 'ml.following' : 'ml.follow') : (on ? 'ml.savedAlbum' : 'ml.saveAlbum'));
    const b = el('button', { class: 'btn btn-glass', type: 'button' });
    const draw = () => { const on = MusicUI.lib.isSaved(kind, item.browseId); b.classList.toggle('on', on); b.replaceChildren(icon(on ? 'i-check' : 'i-plus'), label(on)); };
    b.addEventListener('click', () => { MusicUI.lib.setSaved(kind, item, !MusicUI.lib.isSaved(kind, item.browseId)); draw(); });
    draw();
    return b;
  },

  async openCollection(it) {
    toast(t('mp.loading'), 1500);
    let songs = [];
    try {
      // Your own playlists are often private: read them through your YouTube sign-in.
      if (it.mine) songs = (await YouTube.playlistVideos(it.playlistId)).map((v) => YouTube.songFrom(v));
      else songs = it.playlistId || it.videoId ? await YTM.queue({ videoId: it.videoId, playlistId: it.playlistId }) : await YTM.tracks(it.browseId);
    } catch (e) { return toast(t('music.playlistError')); }
    if (!songs.length) return toast(t('yt.nothing'));
    this.play(songs, 0, { keep: true });
  },

  /* ---------- Search box: suggestions while typing, recent searches when empty ---------- */
  suggestBox() {
    let box = $('#musicSuggest');
    if (!box) {
      box = el('div', { id: 'musicSuggest', class: 'ms-suggest', role: 'listbox', hidden: true });
      const label = $('#musicSearch').closest('label');
      label.classList.add('ms-anchor');
      label.append(box);
      box.addEventListener('pointerdown', (e) => e.preventDefault()); // keep the box open while picking
    }
    return box;
  },
  hideSuggest() { const b = $('#musicSuggest'); if (b) b.hidden = true; },
  suggestSeq: 0,
  async suggest(q) {
    const box = this.suggestBox();
    const seq = ++this.suggestSeq;
    const draw = (list, recent) => {
      box.replaceChildren();
      if (!list.length) { box.hidden = true; return; }
      if (recent) box.append(el('div', { class: 'ms-head' }, el('span', {}, t('ml.recentSearch')), el('button', { type: 'button', class: 'ms-clear', onclick: () => { MusicUI.recent.clear(); this.hideSuggest(); } }, t('ml.clear'))));
      for (const text of list) {
        box.append(el('div', { class: 'ms-opt', role: 'option', 'data-q': text, onclick: () => this.pickSearch(text) },
          icon(recent ? 'i-history' : 'i-search'), el('span', { dir: 'auto' }, text),
          recent ? el('button', { type: 'button', class: 'ms-x', 'aria-label': t('ml.remove'), onclick: (e) => { e.stopPropagation(); MusicUI.recent.remove(text); this.suggest(''); } }, icon('i-x')) : null));
      }
      box.hidden = document.activeElement !== $('#musicSearch');
    };
    if (!q) return draw(MusicUI.recent.load().slice(0, 8), true);
    let list = [];
    try { list = await YTM.suggest(q); } catch {}
    if (seq !== this.suggestSeq) return;
    draw(list.filter((x) => x.toLowerCase() !== q.toLowerCase()), false);
  },
  pickSearch(q) {
    q = (q || '').trim();
    this.hideSuggest();
    if (q.length < 2) return;
    $('#musicSearch').value = q;
    MusicUI.recent.add(q);
    this.search(q);
  },

  async search(q, kind = this.searchKind) {
    this.visit('search:' + kind, () => { $('#musicSearch').value = q; this.search(q, kind); });
    if (this.view !== 'search') this.beforeSearch = this.view === 'detail' ? this.returnView : this.view;
    this.view = 'search';
    this.searchKind = kind;
    const body = $('#musicBody');
    body.innerHTML = '';
    const kinds = ['all', 'songs', 'videos', 'albums', 'artists', 'playlists', 'podcasts'];
    body.append(el('div', { class: 'cw-filters music-chips ms-kinds', role: 'group' }, kinds.map((k) =>
      el('button', { class: 'chip' + (k === kind ? ' active' : ''), type: 'button', 'aria-pressed': String(k === kind), onclick: () => this.search(q, k) }, t('ml.k.' + k)))));
    const area = el('div', {});
    body.append(area);
    area.append(this.skeleton(6));
    let result = null, failed = false;
    try { result = kind === 'all' ? await YTM.search(q) : await YTM.searchKind(q, kind); } catch (e) { failed = true; console.error('Music search failed:', e); }
    if ($('#musicSearch').value.trim() !== q || this.searchKind !== kind || this.view !== 'search') return;
    area.innerHTML = '';
    /* A thrown error is NOT "no results": the old code showed the same message
     * for both, so a network/API failure looked like YouTube having no Wegz. */
    if (failed) return area.append(el('div', { class: 'empty' }, t('music.searchError')));
    const songs = (result?.songs || []).filter((x) => !MusicUI.isDisliked(x)), cards = result?.cards || [];
    if (!songs.length && !cards.length) return area.append(el('div', { class: 'empty' }, t('music.noResults', { q })));
    /* Artist/album cards first (the top hit for a name query), then the songs:
     * "ويجز" shows the Wegz artist card + his top songs, not an empty page. */
    if (cards.length) area.append(kind === 'all' ? this.shelf(t('music.searchTop'), cards) : el('div', { class: 'music-grid' }, cards.map((it, i) => this.card(it, i, cards))));
    if (result.near === false) area.append(el('p', { class: 'music-note' }, t('music.nearest', { q })));
    if (songs.length) area.append(el('ol', { class: 'song-list' }, songs.map((s, i) => this.songRow(s, i, () => this.play(songs, i), false, null, { addQueue: true }))));
  },

  /* ---------- Voice ---------- */
  async voice() {
    let said = '';
    try { said = await window.sahra.music.listen(settings.get().lang === 'ar' ? 'ar-EG' : '', t('ml.voicePrompt')); } catch { return toast(t('ml.voiceNone')); }
    said = (said || '').trim();
    if (!said) return;
    const cmd = MusicLib.voiceCommand(said);
    const a = Player.adapter instanceof MusicAdapter ? Player.adapter : null;
    if (cmd.action === 'next' && a) return Music.next();
    if (cmd.action === 'prev' && a) return Music.prev();
    if (cmd.action === 'pause' && a) { if (!a.last.paused) a.toggle(); return; }
    if (cmd.action === 'resume' && a) { if (a.last.paused) a.toggle(); return; }
    if (cmd.action === 'like' && a) return MusicUI.toggleLike(a.song());
    if (cmd.action === 'shuffle' && a) { Music.setShuffle(true); return a.syncModes(); }
    const q = cmd.query || said;
    $('#musicSearch').value = q;
    MusicUI.recent.add(q);
    toast(t('ml.voicePlaying', { q }), 2500);
    let r;
    try { r = await YTM.search(q); } catch { return toast(t('music.searchError')); }
    const songs = (r?.songs || []).filter((x) => !MusicUI.isDisliked(x));
    if (!songs.length) { this.search(q); return toast(t('music.noResults', { q })); }
    this.play(songs, 0);
  },

  /* ---------- Moods & genres ---------- */
  moodGrid(groups) {
    const wrap = el('section', { class: 'row moods' }, el('div', { class: 'row-head' }, el('h3', {}, t('ml.moods'))));
    const first = groups.slice(0, 2);
    for (const g of first) {
      if (g.title && first.length > 1) wrap.append(el('h4', { class: 'mood-group' }, g.title));
      wrap.append(el('div', { class: 'mood-grid' }, g.items.map((m, i) => el('button', { class: 'mood-btn', type: 'button', style: `--i:${i};--mood:${m.color || 'var(--gold)'}`, onclick: () => this.openCategory(m) }, m.title))));
    }
    return wrap;
  },
  async openCategory(m) {
    this.visit('cat:' + m.browseId + (m.params || ''), () => this.openCategory(m));
    this.detailRefresh = null;
    this.returnView = this.view === 'detail' ? this.returnView : (this.view === 'search' ? (this.beforeSearch || 'home') : this.view);
    this.view = 'detail';
    const body = $('#musicBody');
    body.innerHTML = '';
    body.append(this.skeleton(6));
    let shelves;
    try { shelves = await YTM.category(m.browseId, m.params); } catch { toast(t('music.loadError')); return this.goBack(this.returnView || 'home'); }
    if (this.view !== 'detail') return;
    body.innerHTML = '';
    body.append(el('div', { class: 'browse-head' },
      el('h2', { class: 'mood-title', style: `--mood:${m.color || 'var(--gold)'}` }, m.title)));
    if (!shelves.length) return body.append(el('div', { class: 'empty' }, t('yt.nothing')));
    const rows = el('div', { class: 'rows', style: 'margin-top:0' });
    for (const sh of shelves) rows.append(this.shelf(sh.title || m.title, sh.items));
    body.append(rows);
  },

  /* ---------- Your mix: radio from the songs you play most and like, mixed together ---------- */
  mixSeeds() {
    const out = [], seen = new Set();
    const add = (x) => { if (x?.videoId && !seen.has(x.videoId) && !MusicUI.isDisliked(x)) { seen.add(x.videoId); out.push(x); } };
    const month = MusicUI.stats.monthOf(Date.now());
    MusicUI.stats.summary([month]).songs.slice(0, 3).forEach(add);
    MusicUI.stats.summary().songs.slice(0, 3).forEach(add);
    MusicUI.lib.load().liked.slice(0, 2).forEach(add);
    this.history().slice(0, 3).forEach(add);
    return out.slice(0, 4);
  },
  mixCard() {
    const seeds = this.mixSeeds();
    if (seeds.length < 2) return null;
    return { kind: 'mix', title: t('ml.myMix'), subtitle: seeds.slice(0, 3).map((x) => x.artist).filter(Boolean).filter((a, i, l) => l.indexOf(a) === i).join('، '), art: seeds[0].art, seeds };
  },
  /** Mixed for you: your own mix, then a mix for each artist you play most (as YouTube Music has). */
  mixCards() {
    const out = [];
    const mine = this.mixCard();
    if (mine) out.push(mine);
    const seen = new Set();
    const pool = [...MusicUI.stats.summary().songs, ...this.history()];
    for (const x of pool) {
      const a = (x?.artist || '').split(/[,،&]| و /)[0].trim();
      if (!a || !x.videoId || seen.has(a) || MusicUI.isDisliked(x)) continue;
      seen.add(a);
      out.push({ kind: 'mix', title: t('music.artistMix', { a }), subtitle: t('music.artistMixSub', { a }), art: x.art, seeds: [x] });
      if (out.length >= 8) break;
    }
    return out;
  },
  async playMyMix(seeds = this.mixSeeds()) {
    if (!seeds.length) return;
    toast(t('ml.mixLoading'), 1500);
    const lists = await Promise.all(seeds.map((x) => YTM.queue({ videoId: x.videoId }).catch(() => [])));
    const mixed = MusicLib.interleave(lists).filter((x) => !MusicUI.isDisliked(x));
    if (!mixed.length) return toast(t('music.loadError'));
    this.play(mixed.slice(0, 60), 0, { keep: true });
  },

  /** One song in a list. ctx: { queueIndex } in the queue, { playlistId, index } in a Sahra playlist,
   * { drag: true } shows a handle to reorder, { menu: false } leaves out the ⋯ button. */
  songRow(s, i, onclick, active, rank, ctx = {}) {
    // The song that is playing is marked in every list, not only where the caller says so.
    active = active || (!!s.videoId && MusicUI.playingId() === s.videoId);
    const liked = MusicUI.isLiked(s);
    const menu = () => MusicUI.songMenu(s, ctx);
    const art = typeof Offline !== 'undefined' && Offline.available() ? Offline.artOf(s) : s.art;
    return el('li', { class: 'song-li' + (ctx.drag ? ' has-drag' : '') },
      ctx.drag ? el('span', { class: 'drag-handle', 'aria-hidden': 'true' }, icon('i-drag')) : null,
      el('button', { class: 'song-row' + (ctx.wide ? ' wide' : '') + (active ? ' active' : ''), 'data-vid': s.videoId || '', type: 'button', style: rank != null ? `--i:${i};grid-template-columns:28px 52px minmax(0,1fr) auto` : `--i:${i}`, onclick,
        onpointerdown: () => AudioStreams.warm(s.videoId), // the song's sound starts loading as the finger lands
        oncontextmenu: (e) => { if (ctx.menu === false) return; e.preventDefault(); menu(); } },
        rank != null ? el('span', { class: 'song-rank num' }, String(rank)) : null,
        el('span', { class: 'song-art', style: art ? `background-image:url("${art.replace(/"/g, '%22')}")` : '' }, el('span', { class: 'poster-play' }, el('span', {}, icon('i-play')))),
        el('span', { class: 'song-text' }, el('b', {}, s.title), el('small', {}, typeof Offline !== 'undefined' && Offline.available() ? Offline.mark(s.videoId) : null, liked ? icon('i-heart-fill', 'ic song-liked') : null, (ctx.wide ? [s.artist] : [s.artist, s.album]).filter(Boolean).join(' · '))),
        ctx.wide ? el('span', { class: 'song-album' }, ctx.wait ? el('span', { class: 'mp-st missing' }, t('mp.notThere')) : s.album || '') : null,
        el('span', { class: 'song-dur num' }, s.duration || '')),
      ctx.addQueue ? el('button', { class: 'song-addq', type: 'button', 'aria-label': t('ml.addQueue'), title: t('ml.addQueue'), onclick: (e) => { e.stopPropagation(); this.addToQueue([s]); } }, icon('i-queue-add')) : null,
      ctx.menu === false ? null : el('button', { class: 'song-more', type: 'button', 'aria-label': t('ml.more'), title: t('ml.more'), onclick: (e) => { e.stopPropagation(); menu(); } }, icon('i-more')));
  },

  /** Play songs[i]; with one song, the rest of the queue comes from its radio. */
  async play(songs, i, { keep, change = 'open', from = '', keepOrigin = false } = {}) {
    if (!App.canStart()) return;
    // The music page the song was picked from: the song screen opened later (from a home-screen widget) closes back to it.
    if (!keepOrigin && this.here) {
      this.origin = { key: this.here.key, show: this.here.show };
      try { localStorage.setItem('sahra.musicOrigin', this.here.key); } catch {}
    }
    this.from = from; // where the list came from, for the car's player ("Liked songs")
    this.change = change; // a song picked from a list opens the player
    this.queue = songs.slice();
    this.index = Math.max(0, Math.min(i, this.queue.length - 1));
    this.unshuffled = null;
    // Played from a playlist, album or liked songs: the queue is that list, and shuffle stays inside it.
    this.listMode = !!keep && this.queue.length > 1;
    if (this.shuffle && this.listMode) {
      // Shuffle a list from the song picked: that song first, then every other song of the list (before it too) in a random order.
      const pick = this.queue[this.index];
      this.unshuffled = this.queue.slice();
      this.queue = [pick, ...MusicLib.shuffled(this.queue.filter((_, k) => k !== this.index))];
      this.index = 0;
    } else if (this.shuffle && this.queue.length > 2) this.shuffleRest();
    this.start();
    if (!keep && this.queue.length - this.index < 5) {
      const radio = await YTM.queue({ videoId: this.current.videoId }).catch(() => []);
      const have = new Set(this.queue.map((s) => s.videoId));
      const more = radio.filter((s) => !have.has(s.videoId) && !MusicUI.isDisliked(s));
      this.queue.push(...(this.shuffle ? MusicLib.shuffled(more) : more));
      if (this.unshuffled) this.unshuffled.push(...more);
      this.queueChanged();
    }
  },

  start() {
    const t = this.current;
    if (!t) return;
    this.recordHistory(t);
    MusicUI.stats.play(t);
    const source = { kind: 'music', videoId: t.videoId, title: t.title, artist: t.artist, album: t.album, art: t.art, duration: t.duration };
    App.startPlayback('music', source, { source });
  },

  guest() { return Room.inRoom && !Room.isOwner && Room.source?.kind === 'music'; }, // the person who picked the music leads the queue

  /** The next song in the queue that you haven't marked "don't like", or -1. */
  nextIndex(from = this.index) {
    // With no internet, only downloaded songs can play: the others are passed over.
    const off = typeof Offline !== 'undefined' && !navigator.onLine;
    for (let k = from + 1; k < this.queue.length; k++) if (!MusicUI.isDisliked(this.queue[k]) && !(off && !Offline.has(this.queue[k].videoId))) return k;
    return -1;
  },

  /** Where the queue goes when this song ends by itself (repeat and "don't like" included), or -1. */
  upcomingIndex() {
    if (this.repeat === 'one') return this.index;
    const k = this.nextIndex();
    if (k >= 0) return k;
    if (this.repeat === 'all' && this.queue.length > 1) return this.nextIndex(-1);
    return -1;
  },
  upcoming() {
    const k = this.upcomingIndex();
    return k >= 0 && k !== this.index ? this.queue[k] : null;
  },

  /** byEnd: the song finished by itself (not a press of Next). */
  next(byEnd) {
    if (this.guest()) return;
    this.change = 1;
    const k = this.nextIndex();
    if (k >= 0) { this.index = k; this.start(); }
    else if (typeof Offline !== 'undefined' && !navigator.onLine && this.current) this.offlineNext(byEnd === true);
    else if (this.repeat === 'all' && this.queue.length > 1) { this.index = 0; this.start(); }
    else if (this.listMode && this.shuffle) this.reshuffleList();
    else if (this.current) this.play([this.current], 0, { change: 'same' }).then(() => { const j = this.nextIndex(0); if (j > 0) { this.index = j; this.start(); } });
  },

  /** No internet and nothing downloaded ahead: Next leaves the song playing (starting anything else would only
   * silence it). A song that ended goes on to the one after, which waits there for the internet to come back. */
  offlineNext(byEnd) {
    const first = this.repeat === 'all' ? this.nextIndex(-1) : -1;
    if (first >= 0 && first !== this.index) this.index = first;
    else if (byEnd && this.index + 1 < this.queue.length) this.index++;
    else return toast(t('ml.offlineNext'), 3000);
    this.start();
  },

  /** The song played to its end (not a press of Next): repeat and the sleep timer have their say first. */
  ended() {
    if (this.guest()) return;
    if (this.sleep?.end) return this.sleepNow();
    if (this.repeat === 'one' && Player.adapter) { Player.adapter.seekTo(0); if (Player.adapter.last.paused) Player.adapter.toggle(); return; }
    this.next(true);
  },

  /* ---------- Queue ---------- */
  queueChanged() { Player.adapter?.renderQueue?.(); Player.adapter?.engine?.refreshNext?.(); },
  playNext(songs) {
    songs = songs.filter((s) => s?.videoId);
    if (!songs.length) return;
    if (Player.kind !== 'music' || !this.current) return this.play(songs, 0, { keep: songs.length > 1 });
    // Songs you queue yourself are marked: they show in the Queue tab and play before the rest of the list.
    this.queue.splice(this.index + 1, 0, ...songs.map((x) => ({ ...x, queued: true })));
    toast(t('ml.queuedNext'), 1600);
    this.queueChanged();
  },
  addToQueue(songs) {
    songs = songs.filter((s) => s?.videoId);
    if (!songs.length) return;
    if (Player.kind !== 'music' || !this.current) return this.play(songs, 0, { keep: true });
    // After the song now and the songs you queued before (in the order you add them), before the rest of the list.
    let at = this.index + 1;
    while (at < this.queue.length && this.queue[at].queued) at++;
    this.queue.splice(at, 0, ...songs.map((x) => ({ ...x, queued: true })));
    toast(t('ml.queued'), 1600);
    this.queueChanged();
  },
  removeAt(i) {
    if (i === this.index || i < 0 || i >= this.queue.length) return;
    const [gone] = this.queue.splice(i, 1);
    if (i < this.index) this.index--;
    if (this.unshuffled) { const u = this.unshuffled.indexOf(gone); if (u >= 0) this.unshuffled.splice(u, 1); }
    this.queueChanged();
  },
  move(from, to) {
    if (from === to || from < 0 || from >= this.queue.length) return;
    const cur = this.current;
    const [x] = this.queue.splice(from, 1);
    this.queue.splice(Math.max(0, Math.min(this.queue.length, to)), 0, x);
    this.index = this.queue.indexOf(cur);
    this.queueChanged();
  },
  /** The songs you queued yourself that haven't played yet. */
  upQueued() { return this.queue.slice(this.index + 1).filter((x) => x.queued); },
  /** Take out only the songs you queued yourself; the list carries on. */
  clearQueued() {
    const up = new Set(this.upQueued());
    if (!up.size) return;
    const cur = this.current;
    this.queue = this.queue.filter((x) => !up.has(x));
    this.index = Math.max(0, this.queue.indexOf(cur));
    toast(t('ml.queueCleared'), 1600);
    this.queueChanged();
  },
  /** Clear what's coming up; the song playing now stays. */
  clearUpNext() {
    if (!this.current) return;
    this.queue = [this.current];
    this.index = 0;
    this.unshuffled = null;
    this.listMode = false;
    toast(t('ml.queueCleared'), 1600);
    this.queueChanged();
  },

  /* ---------- Shuffle and repeat ---------- */
  /** A shuffled playlist reached its end: play the same list again in a new order (never other songs). */
  reshuffleList() {
    let list = (this.unshuffled || this.queue).filter((x) => !MusicUI.isDisliked(x) && !x.queued); // a queued song played once
    if (!list.length) list = (this.unshuffled || this.queue).filter((x) => !MusicUI.isDisliked(x));
    if (!list.length) return;
    const last = this.current;
    let order = MusicLib.shuffled(list);
    if (order.length > 1 && order[0] === last) order.push(order.shift()); // not the same song twice in a row
    this.queue = order;
    this.unshuffled = list.slice();
    this.index = 0;
    this.change = 1;
    this.start();
    this.queueChanged();
  },
  shuffleRest() {
    this.unshuffled = this.queue.slice();
    const up = this.upQueued(); // the songs you queued keep their place right after the song now
    if (this.listMode) { // a playlist: the song now, then every other song of the list in a random order
      const cur = this.current;
      this.queue = [cur, ...up, ...MusicLib.shuffled(this.queue.filter((x, k) => k !== this.index && !up.includes(x)))];
      this.index = 0;
      return;
    }
    this.queue = [...this.queue.slice(0, this.index + 1), ...up, ...MusicLib.shuffled(this.queue.slice(this.index + 1).filter((x) => !up.includes(x)))];
  },
  setShuffle(on) {
    this.shuffle = !!on;
    settings.set({ musicShuffle: this.shuffle });
    if (this.queue.length > 1 && !this.guest()) {
      if (this.shuffle) this.shuffleRest();
      else if (this.unshuffled) {
        const cur = this.current;
        const have = new Set(this.unshuffled);
        const up = this.upQueued();
        const base = [...this.unshuffled.filter((s) => this.queue.includes(s)), ...this.queue.filter((s) => !have.has(s))].filter((s) => !up.includes(s));
        base.splice(base.indexOf(cur) + 1, 0, ...up);
        this.queue = base;
        this.index = Math.max(0, this.queue.indexOf(cur));
        this.unshuffled = null;
      }
      this.queueChanged();
    }
    toast(t(this.shuffle ? 'ml.shuffleOn' : 'ml.shuffleOff'), 1400);
  },
  cycleRepeat() {
    this.repeat = this.repeat === 'off' ? 'all' : this.repeat === 'all' ? 'one' : 'off';
    settings.set({ musicRepeat: this.repeat });
    toast(t(this.repeat === 'all' ? 'ml.repeatAll' : this.repeat === 'one' ? 'ml.repeatOne' : 'ml.repeatOff'), 1400);
    Player.adapter?.engine?.refreshNext?.();
  },

  /* ---------- Volume ---------- */
  effVolume() { return this.muted ? 0 : this.volume; },
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    this.muted = false;
    settings.set({ musicVolume: this.volume });
    Player.adapter?.setVolume?.(this.effVolume());
  },
  toggleMute() {
    this.muted = !this.muted;
    if (!this.muted && this.volume === 0) this.volume = 0.5;
    Player.adapter?.setVolume?.(this.effVolume());
  },

  /* ---------- Sleep timer ---------- */
  setSleep(min) {
    clearTimeout(this.sleepTimer);
    if (min === 'end') { this.sleep = { end: true }; toast(t('ml.sleepSetEnd'), 2200); }
    else if (min > 0) {
      this.sleep = { at: Date.now() + min * 60000 };
      this.sleepTimer = setTimeout(() => this.sleepNow(), min * 60000);
      toast(t('ml.sleepSet', { n: min }), 2200);
    } else this.sleep = null;
    Player.adapter?.syncModes?.();
    Player.adapter?.engine?.refreshNext?.(); // "at the song's end": no next song is queued in the player
  },
  sleepNow() {
    clearTimeout(this.sleepTimer);
    this.sleep = null;
    const a = Player.kind === 'music' ? Player.adapter : null;
    if (a) a.wantPlay = false; // asleep: Android must not start it again
    if (a && !a.last.paused) a.toggle();
    a?.syncModes?.();
    toast(t('ml.sleepDone'), 4000);
  },

  prev() {
    if (Player.adapter?.state().time > 4) return Player.adapter.seekTo(0);
    if (this.index > 0) { this.change = -1; this.index--; this.start(); }
  },

  jump(i) {
    if (!App.canStart() || this.guest()) return;
    // Jumping ahead in the list doesn't use up the songs you queued: they move along and still play next.
    if (i > this.index && this.queue[i] && !this.queue[i].queued) {
      const skipped = this.queue.slice(this.index + 1, i).filter((x) => x.queued);
      if (skipped.length) {
        const target = this.queue[i];
        this.queue = this.queue.filter((x) => !skipped.includes(x));
        i = this.queue.indexOf(target);
        this.queue.splice(i + 1, 0, ...skipped);
      }
    }
    this.change = i < this.index ? -1 : 1; this.index = i; this.start();
  },

  /** The same Google sign-in as the YouTube screen: one sign-in brings your liked songs, playlists and artists. */
  async signIn() {
    await YouTube.signIn(); // YouTube.accountChanged() draws Music again
  },
};
