/* YouTube inside Sahra.
 * Your account (subscriptions, liked videos, playlists) comes from the official YouTube Data API after
 * signing in once through Google in your own browser (desktop) or with a code at google.com/device
 * (Android, TV). Search works without an account. Videos play in YouTube's own embedded player, in
 * sync for everyone in the room. */
const YouTube = {
  status: { signedIn: false },
  cache: new Map(),
  view: 'home', // home | search | playlist
  rendered: false,

  get android() { return document.documentElement.classList.contains('android'); },
  /** The Google OAuth client for this kind of device (see config.js). */
  client() {
    const c = (window.SAHRA_CONFIG && SAHRA_CONFIG.youtube) || {};
    return (this.android ? c.tv : c.desktop) || null;
  },
  get ready() { return !!(this.client()?.clientId && window.sahra.youtube); },
  lang() { return settings.get().lang === 'ar' ? 'ar' : 'en'; },

  // ---------- Data ----------
  api(resource, params) { return window.sahra.youtube.api(resource, params, this.client()); },
  async cached(key, ms, fn) {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < ms) return hit.value;
    // Two screens asking at once share one answer.
    this.pending = this.pending || new Map();
    if (this.pending.has(key)) return this.pending.get(key);
    const p = (async () => fn())();
    this.pending.set(key, p);
    try {
      const value = await p;
      this.cache.set(key, { at: Date.now(), value });
      return value;
    } finally { this.pending.delete(key); }
  },
  thumb(sn) { const t = sn?.thumbnails || {}; return (t.maxres || t.high || t.medium || t.default || {}).url || ''; },
  isoDuration(iso) {
    const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || '');
    if (!m) return '';
    const [h, mi, s] = [m[1], m[2], m[3]].map((x) => Number(x || 0));
    return h ? `${h}:${String(mi).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${mi}:${String(s).padStart(2, '0')}`;
  },
  ago(date) {
    const d = new Date(date);
    if (isNaN(d)) return '';
    const sec = (d - Date.now()) / 1000;
    const rtf = new Intl.RelativeTimeFormat(this.lang(), { numeric: 'auto' });
    for (const [u, s] of [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(sec) >= s) return rtf.format(Math.round(sec / s), u);
    return rtf.format(0, 'minute');
  },
  /** Add durations to videos that came from lists without them (1 quota unit per 50 videos). */
  async withDurations(videos) {
    const need = videos.filter((v) => !v.duration);
    for (let i = 0; i < need.length; i += 50) {
      const r = await this.api('videos', { part: 'contentDetails', id: need.slice(i, i + 50).map((v) => v.videoId).join(','), maxResults: 50 }).catch(() => null);
      const map = new Map((r?.items || []).map((x) => [x.id, this.isoDuration(x.contentDetails?.duration)]));
      for (const v of need) if (map.has(v.videoId)) v.duration = map.get(v.videoId);
    }
    return videos;
  },
  fromItem(it) { // playlistItems / videos results
    const sn = it.snippet || {};
    const videoId = it.contentDetails?.videoId || sn.resourceId?.videoId || (typeof it.id === 'string' ? it.id : null);
    if (!videoId || /^(Private|Deleted) video$/.test(sn.title || '')) return null;
    return { videoId, title: sn.title || '', channel: sn.videoOwnerChannelTitle || sn.channelTitle || '', thumb: this.thumb(sn), published: it.contentDetails?.videoPublishedAt || sn.publishedAt || '', duration: it.contentDetails?.duration ? this.isoDuration(it.contentDetails.duration) : '' };
  },

  /** Newest from the channels you subscribe to. kind: 'all', 'videos' (no Shorts) or 'shorts'. Each channel's
   *  uploads list has two sister lists on YouTube: UULF… holds its videos only and UUSH… its Shorts only.
   *  Every channel you subscribe to counts (not only the first ones), and the list goes on as you scroll. */
  uploadLists() {
    return this.cached('uploads', 60 * 60000, async () => {
      const subs = [];
      let page = '';
      for (let i = 0; i < 20; i++) {
        const r = await this.api('subscriptions', { part: 'snippet', mine: 'true', maxResults: 50, order: 'relevance', ...(page ? { pageToken: page } : {}) });
        subs.push(...(r.items || []));
        page = r.nextPageToken;
        if (!page) break;
      }
      const ids = subs.map((s) => s.snippet?.resourceId?.channelId).filter(Boolean);
      const uploads = [];
      for (let i = 0; i < ids.length; i += 50) {
        const r = await this.api('channels', { part: 'contentDetails', id: ids.slice(i, i + 50).join(','), maxResults: 50 });
        for (const c of r.items || []) if (c.contentDetails?.relatedPlaylists?.uploads) uploads.push(c.contentDetails.relatedPlaylists.uploads);
      }
      return uploads;
    });
  },
  /** After a subscribe or unsubscribe: every subscriptions list is read again. */
  dropFeeds() { for (const k of ['pager:own', 'pager:all', 'pager:videos', 'pager:shorts', 'uploads', 'subsList']) this.cache.delete(k); },
  /** The merged list for one kind; it keeps what it has read, so coming back shows the same videos. */
  async feedPager(kind = 'all') {
    // YouTube's own Subscriptions page: one ask, where reading every channel takes about a hundred (and uses up
    // the day's Data API quota). It has only a few Shorts, so the Shorts list still reads the channels.
    const own = kind === 'shorts' ? null : await this.cached('pager:own', 20 * 60000, async () => {
      const j = await this.web('browse', { browseId: 'FEsubscriptions' }).catch(() => null);
      const page = j?.sahraTv ? YTParse.subscriptions(j) : null;
      if (!page?.items.length) return null;
      return Object.assign(YTFeed.paged(page, async (tok) => YTParse.subscriptions(await this.web('browse', { continuation: tok }, { tv: true }))), { ready: true, shorts: page.shorts, channels: page.channels });
    });
    if (own) return own;
    return this.cached('pager:' + kind, 20 * 60000, async () => {
      const uploads = (await this.uploadLists()).map((pl) => (kind === 'all' || !/^UU/.test(pl) ? pl : (kind === 'shorts' ? 'UUSH' : 'UULF') + pl.slice(2)));
      return YTFeed.merger(uploads, async (pl, token) => {
        const r = await this.api('playlistItems', { part: 'snippet,contentDetails', playlistId: pl, maxResults: 20, ...(token ? { pageToken: token } : {}) });
        return { items: (r.items || []).map((x) => this.fromItem(x)).filter(Boolean), next: r.nextPageToken || '' };
      }, { batch: 16 });
    });
  },
  /** What a page of the feed shows: durations for videos, the Short look for Shorts, original titles. */
  async feedLook(kind, list, p) {
    if (p.ready) return list;
    if (kind === 'shorts') return list.map((v) => ({ ...v, kind: 'short' }));
    return this.withDurations(list);
  },
  /** The first part of the feed (everything read so far, when it was read before). */
  async feed(kind = 'all') {
    const p = await this.feedPager(kind);
    if (!p.got.length) await p.next(p.ready ? 15 : 40);
    return this.feedLook(kind, p.got.slice(), p);
  },
  /** The next part as you scroll; an empty list at the end. */
  async feedMore(kind = 'all', n = 30) {
    const p = await this.feedPager(kind);
    return this.feedLook(kind, await p.next(p.ready ? 15 : n), p);
  },
  async feedDone(kind = 'all') { return (await this.feedPager(kind)).done; },
  liked() {
    return this.cached('liked', 3 * 60000, async () => {
      const r = await this.api('videos', { part: 'snippet,contentDetails', myRating: 'like', maxResults: 40 });
      return (r.items || []).map((x) => this.fromItem(x)).filter(Boolean);
    });
  },
  playlists() {
    return this.cached('playlists', 3 * 60000, async () => {
      const r = await this.api('playlists', { part: 'snippet,contentDetails', mine: 'true', maxResults: 50 });
      return (r.items || []).map((p) => ({ id: p.id, title: p.snippet?.title || '', thumb: this.thumb(p.snippet), count: p.contentDetails?.itemCount || 0 })).filter((p) => p.count);
    });
  },
  playlistVideos(id) {
    return this.cached('pl:' + id, 10 * 60000, async () => {
      const out = [];
      let page = '';
      for (let i = 0; i < 4; i++) {
        const r = await this.api('playlistItems', { part: 'snippet,contentDetails', playlistId: id, maxResults: 50, ...(page ? { pageToken: page } : {}) });
        out.push(...(r.items || []).map((x) => this.fromItem(x)).filter(Boolean));
        page = r.nextPageToken;
        if (!page) break;
      }
      return this.withDurations(out);
    });
  },
  // ---------- Your music (for the Music screen), from the same sign-in ----------
  songFrom(v) { return { kind: 'song', videoId: v.videoId, title: v.title, artist: (v.channel || '').replace(/ - Topic$/, ''), album: '', duration: v.duration, art: v.thumb }; },
  /** The songs of a mix YouTube Music made for the person (Supermix and the like), read with their sign-in. start: only its first songs, at once. */
  async ownMix(id, start = false) {
    const first = () => this.cached('mix1:' + id, 10 * 60000, async () => YTParse.tvList(await this.web('browse', { browseId: 'VL' + id }, { tv: true })));
    if (start) return (await first()).rows.filter((x) => x.v).map((x) => this.songFrom(x.v));
    return this.cached('mix:' + id, 10 * 60000, async () => {
      const out = new Map();
      let r = await first();
      for (let i = 0; i < 8; i++) {
        for (const x of r.rows) if (x.v) out.set(x.v.videoId, this.songFrom(x.v));
        if (!r.more || !r.rows.length || out.size >= 120) break;
        r = YTParse.tvList(await this.web('browse', { continuation: r.more }, { tv: true }).catch(() => ({})));
      }
      if (!out.size) throw new Error('No songs in this mix');
      return [...out.values()];
    });
  },
  /** Songs you liked (in YouTube Music or YouTube): liked videos in the Music category. */
  likedSongs() {
    return this.cached('likedSongs', 3 * 60000, async () => {
      const out = [];
      let page = '';
      for (let i = 0; i < 4 && out.length < 60; i++) {
        const r = await this.api('videos', { part: 'snippet,contentDetails', myRating: 'like', maxResults: 50, ...(page ? { pageToken: page } : {}) });
        for (const it of r.items || []) if (it.snippet?.categoryId === '10') { const v = this.fromItem(it); if (v) out.push(this.songFrom(v)); }
        page = r.nextPageToken;
        if (!page) break;
      }
      return out;
    });
  },
  /** Artists you follow: subscriptions to music channels (an artist's "Topic" channel or one with music uploads). */
  artists() {
    return this.cached('artists', 60 * 60000, async () => {
      const subs = [];
      let page = '';
      for (let i = 0; i < 4; i++) {
        const r = await this.api('subscriptions', { part: 'snippet', mine: 'true', maxResults: 50, order: 'relevance', ...(page ? { pageToken: page } : {}) });
        subs.push(...(r.items || []));
        page = r.nextPageToken;
        if (!page) break;
      }
      const ids = subs.map((s) => s.snippet?.resourceId?.channelId).filter(Boolean);
      const music = new Set();
      for (let i = 0; i < ids.length; i += 50) {
        const r = await this.api('channels', { part: 'topicDetails', id: ids.slice(i, i + 50).join(','), maxResults: 50 }).catch(() => null);
        for (const c of r?.items || []) if ((c.topicDetails?.topicCategories || []).some((u) => /\/wiki\/(Music|.*_music|Hip_hop|Rhythm_and_blues|Rock_music|Pop_music|Electronic_music|Jazz|Reggae|Soul_music|Country_music|Classical_music)/i.test(u))) music.add(c.id);
      }
      return subs.filter((s) => music.has(s.snippet?.resourceId?.channelId) || / - Topic$/.test(s.snippet?.title || '')).slice(0, 30).map((s) => ({
        kind: 'card', title: (s.snippet.title || '').replace(/ - Topic$/, ''), subtitle: t('music.artist'), art: this.thumb(s.snippet), browseId: s.snippet.resourceId.channelId, round: true,
      }));
    });
  },
  musicPlaylists() {
    return this.playlists().then((list) => list.map((p) => ({ kind: 'card', title: p.title, subtitle: t('yt.videos', { n: p.count }), art: p.thumb, playlistId: p.id, mine: true })));
  },

  // ---------- Changes on your account (likes, your playlists): the music library in music-yt.js ----------
  /** Signed in with a sign-in that may make changes (from 1.0.9; an older one can only read). */
  get canEdit() { return !!(this.status?.signedIn && this.status.canEdit && window.sahra.youtube?.edit); },
  /** A change makes the lists read before old: they are read again next time. */
  forgetLists() { for (const k of [...this.cache.keys()]) if (/^(liked|likedSongs|playlists|pl:)/.test(k)) this.cache.delete(k); },
  edit(method, resource, params, body) {
    this.forgetLists();
    return window.sahra.youtube.edit(method, resource, params, body, this.client());
  },
  /** What music-yt.js needs from YouTube, all fresh (no cache). */
  libraryApi() {
    const self = this;
    const pages = async (resource, params, max, take) => {
      let page = '', complete = true;
      for (let i = 0; ; i++) {
        if (i >= max) { complete = false; break; }
        const r = await self.api(resource, { ...params, maxResults: 50, ...(page ? { pageToken: page } : {}) });
        take(r.items || []);
        page = r.nextPageToken;
        if (!page) break;
      }
      return complete;
    };
    const song = (it) => { const v = self.fromItem(it); return v ? self.songFrom(v) : null; };
    const official = {
      account: async () => {
        if (!self.canEdit) return '';
        if (!self.status.profile?.channelId) {
          const me = await self.api('channels', { part: 'id', mine: 'true' }).catch(() => null);
          if (!me?.items?.[0]?.id) return '';
          self.status.profile = { ...(self.status.profile || {}), channelId: me.items[0].id };
        }
        return self.status.profile.channelId;
      },
      rate: (id, rating) => self.edit('POST', 'videos/rate', { id, rating }),
      ratings: async (ids) => {
        const out = {};
        for (let i = 0; i < ids.length; i += 50) {
          const r = await self.api('videos/getRating', { id: ids.slice(i, i + 50).join(',') });
          for (const x of r.items || []) out[x.videoId] = x.rating;
        }
        return out;
      },
      liked: async () => {
        const songs = [];
        // Songs only (YouTube's Music category), as YouTube Music's Liked music shows them.
        const complete = await pages('videos', { part: 'snippet,contentDetails', myRating: 'like' }, 20, (items) => { for (const it of items) if (it.snippet?.categoryId === '10') { const s = song(it); if (s) songs.push(s); } });
        return { songs, complete };
      },
      playlists: async () => {
        const lists = [];
        const complete = await pages('playlists', { part: 'snippet,contentDetails', mine: 'true' }, 4, (items) => { for (const p of items) lists.push({ id: p.id, title: p.snippet?.title || '', count: p.contentDetails?.itemCount || 0 }); });
        return { lists, complete };
      },
      items: async (playlistId) => {
        const raw = [];
        const complete = await pages('playlistItems', { part: 'snippet,contentDetails', playlistId }, 10, (items) => raw.push(...items));
        const items = [];
        for (const it of raw) { const s = song(it); if (s && it.id) items.push({ item: it.id, song: s }); }
        // Durations for the song rows (1 unit for 50 songs).
        const withLen = await self.withDurations(items.map((x) => ({ videoId: x.song.videoId, duration: x.song.duration }))).catch(() => []);
        withLen.forEach((v, i) => { if (v.duration && items[i]) items[i].song.duration = v.duration; });
        return { items, complete };
      },
      createPlaylist: async (title) => (await self.edit('POST', 'playlists', { part: 'snippet,status' }, { snippet: { title: String(title).slice(0, 150), description: '' }, status: { privacyStatus: 'private' } })).id,
      renamePlaylist: async (id, title) => {
        // Changing the name sends the whole snippet: the description is kept as it is.
        const cur = await self.api('playlists', { part: 'snippet', id }).catch(() => null);
        const sn = cur?.items?.[0]?.snippet || {};
        await self.edit('PUT', 'playlists', { part: 'snippet' }, { id, snippet: { title: String(title).slice(0, 150), description: sn.description || '' } });
      },
      deletePlaylist: (id) => self.edit('DELETE', 'playlists', { id }),
      insert: async (playlistId, videoId, position) => (await self.edit('POST', 'playlistItems', { part: 'snippet' }, { snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId }, ...(Number.isInteger(position) && position >= 0 ? { position } : {}) } })).id,
      // One song at a time (50 units each): the last of them, the caller asks for the rest.
      insertMany: async (playlistId, ids, place) => [await official.insert(playlistId, ids[ids.length - 1], place)],
      deleteItem: (id) => self.edit('DELETE', 'playlistItems', { id }),
      moveItem: (id, playlistId, videoId, position) => self.edit('PUT', 'playlistItems', { part: 'snippet' }, { id, snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId }, position } }),
    };
    // Songs of the playlists and Liked music go the way that has no daily limit (yt-lists.js); the list of playlists,
    // making or deleting one, and likes stay official.
    return { ...official, ...YTLists.create({
      old: official,
      read: (j) => { const r = YTParse.tvList(j); return { ...r, rows: r.rows.map((x) => ({ set: x.set, song: x.v && self.songFrom(x.v) })) }; },
      ask: async (endpoint, body) => {
        if (endpoint !== 'browse') self.forgetLists();
        const j = await self.web(endpoint, body, { tv: true });
        if (!j?.sahraTv) throw new Error('signed-out');
        return j;
      },
    }) };
  },

  /** Search through YouTube's own web API: no account and no quota needed (videos only; the vote box uses it). */
  async search(q) {
    const data = await window.sahra.ytWeb('search', { query: q, params: 'EgIQAQ%3D%3D' }, this.lang(), this.gl());
    return YTParse.items(data).filter((v) => v.kind === 'video');
  },
  /** The country YouTube's lists are for: the device's own region, or Egypt for Arabic and the US otherwise. */
  gl() {
    const m = /[-_]([A-Z]{2})\b/.exec(navigator.language || '');
    return m ? m[1] : (this.lang() === 'ar' ? 'EG' : 'US');
  },

  // ---------- Account ----------
  async loadStatus() {
    try { this.status = (await window.sahra.youtube?.status()) || { signedIn: false }; } catch { this.status = { signedIn: false }; }
    if (this.accountSig === undefined) this.accountSig = JSON.stringify([!!this.status.signedIn, this.status.profile?.name || '', this.status.profile?.avatar || '']);
    this.renderAccount();
    if (this.canEdit && typeof MusicUI !== 'undefined') MusicUI.ytSync(); // likes and playlists kept on the account
    this.fillLengths();
    // Android: Sahra was closed while the person was entering the code in the browser; show it again and keep waiting.
    if (!this.status.signedIn && this.ready && (await window.sahra.youtube?.pending?.().catch(() => false))) this.signIn();
    return this.status;
  },
  /** The Google account button, on the YouTube and Music screens alike: the picture and name when
   * signed in (a menu to switch account or sign out), Sign in otherwise. */
  renderAccount() {
    const p = this.status.profile;
    for (const b of [$('#ytAccount'), $('#musicAccount')]) {
      if (!b) continue;
      if (this.status.signedIn) {
        b.replaceChildren(p?.avatar ? el('img', { class: 'yt-avatar', src: p.avatar, alt: '', referrerpolicy: 'no-referrer' }) : el('span', { class: 'yt-avatar yt-initial' }, (p?.name || 'Y').slice(0, 1)), el('span', {}, p?.name || t('yt.account')));
        b.title = t('yt.account');
      } else {
        b.replaceChildren(icon('i-person'), el('span', {}, t('yt.signin')));
        b.title = '';
      }
      b.classList.remove('hidden'); // always there: if sign-in is not set up in this build, a tap says so
    }
  },
  /** After a sign-in, a switch or a sign-out: both screens show the new account's things. */
  accountChanged() {
    // Only a real change of account draws the screens again (the same account found again changes nothing).
    const sig = JSON.stringify([!!this.status.signedIn, this.status.profile?.name || '', this.status.profile?.avatar || '']);
    if (sig === this.accountSig) return this.renderAccount();
    if (this.accountSig) { YtSync.reset(); if (typeof MusicHistory !== 'undefined') MusicHistory.reset(); }
    this.accountSig = sig;
    this.renderAccount();
    if (this.status.signedIn) YtSync.refresh({ force: true }).then((ok) => { if (ok && App.screen === 'youtube' && this.page && /^(home|library|history|account)$/.test(this.page.view)) this.redraw?.(); });
    if (typeof CarLib !== 'undefined') CarLib.loadAccount(true); // the car's Liked and Playlists follow the account
    this.redraw?.();
    if (typeof Music !== 'undefined') { Music.rendered = false; if (App.screen === 'music') Music.renderView('home'); }
  },
  async signIn() {
    if (!this.ready) return toast(t('yt.notSetUp'), 5000);
    if (this.signingIn) return;
    this.signingIn = true;
    // Remember where the sign-in began: if Android closes Sahra meanwhile, it reopens on the start screen,
    // and the finished sign-in brings the person back here.
    const resumed = App.screen !== 'music' && App.screen !== 'youtube';
    if (!resumed) localStorage.setItem('sahra.ytSignFrom', App.screen);
    const panel = this.android ? this.codePanel() : this.waitPanel();
    try {
      this.status = await window.sahra.youtube.signIn(this.client(), (c) => panel.showCode(c));
      this.cache.clear();
      toast(t('yt.connected'));
      const from = localStorage.getItem('sahra.ytSignFrom');
      if (resumed && (from === 'music' || from === 'youtube') && App.screen !== from) App.go(from);
    } catch (e) {
      if (!/cancel/i.test(e.message || '')) toast(e.message || String(e), 5000);
    } finally {
      this.signingIn = false;
      localStorage.removeItem('sahra.ytSignFrom');
      panel.close();
      this.accountChanged();
      // A new sign-in that may make changes: the library goes to (and comes from) YouTube at once.
      if (this.canEdit && typeof MusicUI !== 'undefined') { MusicUI.yt().reset(); MusicUI.ytSync(true); MusicUI.changed(); }
    }
  },
  async signOut({ quiet } = {}) {
    await window.sahra.youtube.signOut(this.client());
    this.status = { signedIn: false };
    this.cache.clear();
    this.accountChanged();
    if (!quiet) toast(t('yt.signedOut'));
  },
  /** Another Google account: sign out, then sign in again (Google asks which account). */
  async switchAccount() {
    await this.signOut({ quiet: true });
    await this.signIn();
  },
  accountClick(screen = 'youtube') {
    if (screen === 'youtube') return this.page?.view === 'account' ? this.back() : this.show({ view: 'account' });
    if (!this.status.signedIn) return screen === 'music' ? Music.signIn() : this.signIn();
    const pop = $('#ytAccountMenu');
    if (pop) return pop.remove();
    const p = this.status.profile;
    const btn = screen === 'music' ? $('#musicAccount') : $('#ytAccount');
    const menu = el('div', { id: 'ytAccountMenu', class: 'yt-menu glass' },
      el('div', { class: 'yt-menu-who' },
        p?.avatar ? el('img', { class: 'yt-avatar yt-avatar-lg', src: p.avatar, alt: '', referrerpolicy: 'no-referrer' }) : el('span', { class: 'yt-avatar yt-avatar-lg yt-initial' }, (p?.name || 'Y').slice(0, 1)),
        el('span', {}, el('b', {}, p?.name || t('yt.account')), el('small', { class: 'muted' }, t('yt.googleAccount')))),
      el('small', { class: 'muted' }, t('yt.staysSignedIn')),
      el('button', { class: 'vp-item', type: 'button', onclick: () => { menu.remove(); this.switchAccount(); } }, icon('i-users', 'ic'), el('span', {}, t('yt.switch'))),
      el('button', { class: 'vp-item', type: 'button', onclick: () => { menu.remove(); this.signOut(); } }, icon('i-logout', 'ic'), el('span', {}, t('yt.signOut'))));
    $(`#s-${screen} .tv-nav`).append(menu);
    menu.querySelector('button').focus();
    setTimeout(() => document.addEventListener('click', function off(e) { if (!menu.contains(e.target) && !btn?.contains(e.target)) { menu.remove(); document.removeEventListener('click', off); } }), 0);
  },
  /** Desktop: the browser does the work; say so until it comes back. */
  waitPanel() {
    const box = el('div', { class: 'yt-modal' }, el('div', { class: 'yt-modal-card glass' },
      App.spinner(),
      el('h3', {}, t('yt.finishInBrowser')),
      el('p', { class: 'muted' }, t('yt.finishInBrowserSub'))));
    document.body.append(box);
    return { showCode() {}, close: () => box.remove() };
  },
  /** Android and TV: show the code to enter at google.com/device on any phone or computer. */
  codePanel() {
    const code = el('div', { class: 'yt-code' }, '· · · ·');
    const url = el('b', {}, 'google.com/device');
    const open = el('button', { class: 'btn btn-primary', type: 'button', onclick: () => window.sahra.openExternal('https://www.google.com/device') }, t('yt.openDevice'));
    const cancel = el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => window.sahra.youtube.cancel?.() }, t('common.cancel'));
    const tv = document.documentElement.classList.contains('tv');
    const box = el('div', { class: 'yt-modal' }, el('div', { class: 'yt-modal-card glass' },
      el('h3', {}, t('yt.codeTitle')),
      el('p', { class: 'muted' }, t('yt.codeStep1'), ' ', url),
      code,
      el('p', { class: 'muted small' }, t('yt.codeStep2')),
      el('div', { class: 'yt-modal-actions' }, tv ? null : open, cancel)));
    document.body.append(box);
    if (tv) cancel.focus(); else if (!document.documentElement.classList.contains('touch')) open.focus();
    return {
      showCode: (c) => {
        code.textContent = c.code;
        url.textContent = String(c.url).replace(/^https?:\/\/(www\.)?/, '');
        navigator.clipboard?.writeText(c.code).catch(() => {});
      },
      close: () => box.remove(),
    };
  },

  // The screens (home, search, channels, playlists, subscriptions, library, Shorts) are in yt-screens.js.

  /** Where the person left a video: Sahra's row, else what YouTube says of it (yt-sync.js), else undefined.
   *  The list is read again only when the history changed. */
  place(id) {
    if (this._placesOf !== Account.history) { this._placesOf = Account.history; this._places = HistoryCore.ytPlaces(Account.history); }
    const row = this._places.get(id), there = !row && YtSync.seen.get(id);
    return there ? { source: { kind: 'web', yt: id }, ...there } : row;
  },
  /** The line over a card's picture: how much of the video was watched. v: the video as YouTube listed it. */
  progressBar(id, v) {
    if (v) YtSync.note([v]);
    const p = HistoryCore.progress(this.place(id));
    return p ? el('span', { class: 'yt-progress' }, el('i', { style: `width:${Math.max(2, Math.round(p * 100))}%` })) : null;
  },
  /** Videos saved by earlier versions have no length, so no progress shows and finished ones never leave
   *  Continue watching: ask YouTube for it (1 quota unit for 50 videos, each asked once). */
  async fillLengths() {
    if (!this.status.signedIn || this._filling) return;
    this._asked = this._asked || new Set();
    const need = [...HistoryCore.ytPlaces((Account.history || []).filter((h) => !(h.duration > 0) && !this._asked.has(h.source?.yt))).keys()];
    if (!need.length) return;
    this._filling = true;
    try {
      need.forEach((id) => this._asked.add(id));
      const got = await this.withDurations(need.map((videoId) => ({ videoId })));
      await Account.setYtDurations(new Map(got.map((v) => [v.videoId, toSeconds(v.duration)])));
    } catch (e) { console.warn('YouTube lengths unavailable', e); } finally { this._filling = false; }
  },

  /** Play in YouTube's own embedded player, with the video's page around it (yt-watch.js); the room plays
   *  the same video in sync. at: start there; not given: where the person left this video, as on YouTube.
   *  queue: a playlist playing in order. */
  play(v, { at, queue } = {}) {
    if (!App.canStart()) return;
    at ??= v.live ? 0 : HistoryCore.resumeAt(this.place(v.videoId));
    const start = at > 5 ? `&start=${Math.floor(at)}` : '';
    const url = `https://www.youtube.com/embed/${encodeURIComponent(v.videoId)}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1${start}&origin=${encodeURIComponent(EMBED_REFERRER.replace(/\/$/, ''))}`;
    if (typeof YTWatch !== 'undefined') YTWatch.queue = queue && queue.items.some((x) => x.videoId === v.videoId) ? queue : (YTWatch.queue?.items.some((x) => x.videoId === v.videoId) ? YTWatch.queue : null);
    App.startPlayback('web', { kind: 'web', url, title: v.title, image: v.thumb, yt: v.videoId, ...(v.channel ? { channel: v.channel } : {}) }, { url });
  },
};
