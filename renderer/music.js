/* YouTube Music: catalogue (home shelves, search, radio queues) and synced lyrics.
 * Approach borrowed from ytm-rs: talk to YouTube Music's own web API for metadata and draw
 * everything in Sahra's style. Unlike ytm-rs, audio is not pulled out of YouTube: songs play in
 * the real YouTube Music player (a hidden webview), so each person uses their own account. */
const SONGS_FILTER = 'EgWKAQIIAWoMEA4QChADEAQQCRAF';

const YTM = {
  cache: new Map(),

  call(endpoint, body) {
    const lang = settings.get().lang === 'ar' ? 'ar' : 'en';
    return window.sahra.ytm(endpoint, body, lang);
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
    const videoId = r.playlistItemData?.videoId || this.first(r.overlay || r, 'videoId') || this.first(cols[0], 'videoId');
    if (!videoId) return null;
    const sub = cols.slice(1).flat();
    const parts = this.text(sub).split(' • ').map((s) => s.trim()).filter(Boolean);
    const duration = this.text(r.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs) || parts.find((p) => /^\d+:\d\d(:\d\d)?$/.test(p)) || '';
    const rest = parts.filter((p) => p !== duration && !/^(Song|Video|أغنية|فيديو)$/i.test(p) && !/plays|views|مشاهدة|تشغيل/i.test(p));
    return { videoId, title: cols[0]?.[0]?.text || '', artist: rest[0] || '', album: rest[1] || '', duration, art: this.art(r.thumbnail || r) };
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
    };
  },

  async home() {
    if (this.cache.has('home')) return this.cache.get('home');
    const data = await this.call('browse', { browseId: 'FEmusic_home' });
    const shelves = this.collect(data, 'musicCarouselShelfRenderer').map((s) => ({
      title: this.text(s.header?.musicCarouselShelfBasicHeaderRenderer?.title?.runs),
      items: (s.contents || []).map((c) => (c.musicTwoRowItemRenderer ? { kind: 'card', ...this.fromTwoRow(c.musicTwoRowItemRenderer) } : c.musicResponsiveListItemRenderer ? { kind: 'song', ...this.fromListItem(c.musicResponsiveListItemRenderer) } : null)).filter((x) => x && (x.videoId || x.playlistId || x.browseId)),
    })).filter((s) => s.items.length);
    this.cache.set('home', shelves);
    return shelves;
  },

  async search(q) {
    const data = await this.call('search', { query: q, params: SONGS_FILTER });
    return this.collect(data, 'musicResponsiveListItemRenderer').map((r) => this.fromListItem(r)).filter(Boolean);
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

  /** LRC → [{ t: seconds, line }]. */
  parseLrc(lrc) {
    const out = [];
    for (const raw of String(lrc || '').split(/\r?\n/)) {
      const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      const line = raw.replace(/\[[^\]]*\]/g, '').trim();
      for (const m of stamps) out.push({ t: Number(m[1]) * 60 + Number(m[2]), line });
    }
    return out.sort((a, b) => a.t - b.t);
  },

  async lyrics(track) {
    const key = 'ly:' + track.videoId;
    if (!this.cache.has(key)) {
      const secs = toSeconds(track.duration);
      this.cache.set(key, window.sahra.lyrics({ title: track.title, artist: track.artist, album: track.album, duration: secs }).then((r) => (r ? { lines: this.parseLrc(r.synced), plain: r.plain } : null)).catch(() => null));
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

  get current() { return this.queue[this.index] || null; },

  bind() {
    let timer;
    $('#musicSearch').addEventListener('input', (e) => {
      clearTimeout(timer);
      const q = e.target.value.trim();
      timer = setTimeout(() => (q.length >= 2 ? this.search(q) : this.renderHome()), 350);
    });
    $('#musicSignIn').addEventListener('click', () => this.signIn());
  },

  enter() { if (!this.rendered) this.renderHome(); },

  skeleton(n = 8) {
    return el('div', { class: 'skel-row' }, Array.from({ length: n }, () => el('div', { class: 'skel', style: 'width:180px;height:230px' })));
  },

  async renderHome() {
    this.rendered = true;
    const body = $('#musicBody');
    body.innerHTML = '';
    body.append(this.skeleton());
    let shelves;
    try { shelves = await YTM.home(); } catch (e) { body.innerHTML = ''; body.append(el('div', { class: 'empty' }, 'Music is not loading right now. Check your connection and try again.')); return; }
    if ($('#musicSearch').value.trim().length >= 2) return;
    body.innerHTML = '';
    const rows = el('div', { class: 'rows', style: 'margin-top:0' });
    body.append(rows);
    // Your own music first (liked songs, playlists, artists you follow), when YouTube is connected.
    const mine = el('div', { class: 'music-mine' });
    rows.append(mine);
    this.renderMine(mine);
    for (const s of shelves) rows.append(this.shelf(s.title, s.items));
  },

  async renderMine(box) {
    const st = await YouTube.loadStatus();
    this.renderSignIn();
    if (!st.signedIn) return;
    const [liked, lists, artists] = await Promise.all([YouTube.likedSongs().catch(() => []), YouTube.musicPlaylists().catch(() => []), YouTube.artists().catch(() => [])]);
    if (!box.isConnected) return;
    if (liked.length) box.append(this.shelf(t('music.likedSongs'), liked));
    if (lists.length) box.append(this.shelf(t('music.yourPlaylists'), lists));
    if (artists.length) box.append(this.shelf(t('music.yourArtists'), artists));
  },

  renderSignIn() {
    const b = $('#musicSignIn');
    if (!b) return;
    const st = YouTube.status;
    b.classList.toggle('hidden', st.signedIn || !YouTube.ready);
  },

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
    const open = () => (it.kind === 'song' ? this.play(songs, songs.indexOf(it)) : this.openCollection(it));
    return el('button', { class: 'music-card', type: 'button', style: `--i:${i}`, title: it.title, onclick: open },
      el('div', { class: 'music-art' + (it.round ? ' round' : ''), style: it.art ? `background-image:url("${it.art.replace(/"/g, '%22')}")` : '' },
        el('span', { class: 'poster-play' }, el('span', {}, icon('i-play')))),
      el('span', { class: 'music-title' }, it.title),
      el('span', { class: 'music-sub' }, it.kind === 'song' ? it.artist : it.subtitle));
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
    const body = $('#musicBody');
    body.innerHTML = '';
    body.append(this.skeleton(6));
    let songs = [];
    try { songs = await YTM.search(q); } catch (e) { songs = []; }
    if ($('#musicSearch').value.trim() !== q) return;
    body.innerHTML = '';
    if (!songs.length) return body.append(el('div', { class: 'empty' }, `No songs found for “${q}”.`));
    body.append(el('div', { class: 'browse-head' }, el('h2', {}, `“${q}”`)),
      el('ol', { class: 'song-list' }, songs.map((s, i) => this.songRow(s, i, () => this.play(songs, i)))));
  },

  songRow(s, i, onclick, active) {
    return el('li', {}, el('button', { class: 'song-row' + (active ? ' active' : ''), type: 'button', style: `--i:${i}`, onclick },
      el('span', { class: 'song-art', style: s.art ? `background-image:url("${s.art.replace(/"/g, '%22')}")` : '' }, el('span', { class: 'poster-play' }, el('span', {}, icon('i-play')))),
      el('span', { class: 'song-text' }, el('b', {}, s.title), el('small', {}, [s.artist, s.album].filter(Boolean).join(' · '))),
      el('span', { class: 'song-dur num' }, s.duration || '')));
  },

  /** Play songs[i]; with one song, the rest of the queue comes from its radio. */
  async play(songs, i, { keep } = {}) {
    if (!App.canStart()) return;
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
    const source = { kind: 'music', videoId: t.videoId, title: t.title, artist: t.artist, album: t.album, art: t.art, duration: t.duration };
    App.startPlayback('music', source, { source });
  },

  next() {
    if (Room.inRoom && !Room.isOwner && Room.source?.kind === 'music') return; // the person who picked the music leads the queue
    if (this.index + 1 < this.queue.length) { this.index++; this.start(); }
    else if (this.current) this.play([this.current], 0).then(() => { if (this.queue.length > 1) { this.index = 1; this.start(); } });
  },

  prev() {
    if (Player.adapter?.state().time > 4) return Player.adapter.seekTo(0);
    if (this.index > 0) { this.index--; this.start(); }
  },

  jump(i) { if (App.canStart()) { this.index = i; this.start(); } },

  /** The same Google sign-in as the YouTube screen: one sign-in brings your liked songs, playlists and artists. */
  async signIn() {
    await YouTube.signIn();
    this.rendered = false;
    this.renderHome();
  },
};
