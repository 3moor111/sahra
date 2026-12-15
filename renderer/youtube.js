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
    const value = await fn();
    this.cache.set(key, { at: Date.now(), value });
    return value;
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

  /** Newest videos from the channels you subscribe to. */
  feed() {
    return this.cached('feed', 20 * 60000, async () => {
      const subs = [];
      let page = '';
      for (let i = 0; i < 2; i++) {
        const r = await this.api('subscriptions', { part: 'snippet', mine: 'true', maxResults: 50, order: 'relevance', ...(page ? { pageToken: page } : {}) });
        subs.push(...(r.items || []));
        page = r.nextPageToken;
        if (!page) break;
      }
      const ids = subs.map((s) => s.snippet?.resourceId?.channelId).filter(Boolean).slice(0, 36);
      const uploads = [];
      for (let i = 0; i < ids.length; i += 50) {
        const r = await this.api('channels', { part: 'contentDetails', id: ids.slice(i, i + 50).join(','), maxResults: 50 });
        for (const c of r.items || []) if (c.contentDetails?.relatedPlaylists?.uploads) uploads.push(c.contentDetails.relatedPlaylists.uploads);
      }
      const lists = [];
      for (let i = 0; i < uploads.length; i += 8) {
        lists.push(...(await Promise.all(uploads.slice(i, i + 8).map((pl) => this.api('playlistItems', { part: 'snippet,contentDetails', playlistId: pl, maxResults: 4 }).catch(() => null)))));
      }
      const videos = lists.flatMap((r) => (r?.items || []).map((x) => this.fromItem(x))).filter(Boolean);
      videos.sort((a, b) => String(b.published).localeCompare(String(a.published)));
      return this.withDurations(videos.slice(0, 40));
    });
  },
  liked() {
    return this.cached('liked', 20 * 60000, async () => {
      const r = await this.api('videos', { part: 'snippet,contentDetails', myRating: 'like', maxResults: 40 });
      return (r.items || []).map((x) => this.fromItem(x)).filter(Boolean);
    });
  },
  playlists() {
    return this.cached('playlists', 20 * 60000, async () => {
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
  /** Songs you liked (in YouTube Music or YouTube): liked videos in the Music category. */
  likedSongs() {
    return this.cached('likedSongs', 20 * 60000, async () => {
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
  edit(method, resource, params, body) {
    // A change makes the lists read before old: they are read again next time.
    for (const k of [...this.cache.keys()]) if (/^(liked|likedSongs|playlists|pl:)/.test(k)) this.cache.delete(k);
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
    return {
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
        const complete = await pages('playlists', { part: 'snippet', mine: 'true' }, 4, (items) => { for (const p of items) lists.push({ id: p.id, title: p.snippet?.title || '' }); });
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
      insert: async (playlistId, videoId) => (await self.edit('POST', 'playlistItems', { part: 'snippet' }, { snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } })).id,
      deleteItem: (id) => self.edit('DELETE', 'playlistItems', { id }),
      moveItem: (id, playlistId, videoId, position) => self.edit('PUT', 'playlistItems', { part: 'snippet' }, { id, snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId }, position } }),
    };
  },

  /** Search through YouTube's own web API: no account and no quota needed. */
  async search(q) {
    const data = await window.sahra.ytWeb('search', { query: q, params: 'EgIQAQ%3D%3D' }, this.lang());
    return YTM.collect(data, 'videoRenderer').map((v) => ({
      videoId: v.videoId,
      title: YTM.text(v.title?.runs),
      channel: YTM.text(v.ownerText?.runs) || YTM.text(v.longBylineText?.runs),
      thumb: (v.thumbnail?.thumbnails || []).slice(-1)[0]?.url || '',
      duration: v.lengthText?.simpleText || '',
      when: v.publishedTimeText?.simpleText || '',
      live: !v.lengthText && !!(v.badges || []).length,
    })).filter((v) => v.videoId);
  },

  // ---------- Account ----------
  async loadStatus() {
    try { this.status = (await window.sahra.youtube?.status()) || { signedIn: false }; } catch { this.status = { signedIn: false }; }
    if (this.accountSig === undefined) this.accountSig = JSON.stringify([!!this.status.signedIn, this.status.profile?.name || '', this.status.profile?.avatar || '']);
    this.renderAccount();
    if (this.canEdit && typeof MusicUI !== 'undefined') MusicUI.ytSync(); // likes and playlists kept on the account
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
    this.accountSig = sig;
    this.renderAccount();
    if (typeof CarLib !== 'undefined') CarLib.loadAccount(true); // the car's Liked and Playlists follow the account
    this.renderHome();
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

  // ---------- Screen ----------
  bind() {
    let timer;
    $('#ytSearch').addEventListener('input', (e) => {
      clearTimeout(timer);
      const q = e.target.value.trim();
      timer = setTimeout(() => (q.length >= 2 ? this.renderSearch(q) : this.renderHome()), 400);
    });
    $('#ytAccount').addEventListener('click', () => this.accountClick());
    $('#ytWebsite').addEventListener('click', () => App.openLink('https://www.youtube.com'));
  },
  async enter() {
    await this.loadStatus();
    if (!this.rendered) this.renderHome();
  },
  body() { return $('#ytBody'); },
  skeleton() { return el('div', { class: 'skel-row' }, Array.from({ length: 6 }, () => el('div', { class: 'skel', style: 'width:300px;height:220px' }))); },

  async renderHome() {
    this.rendered = true;
    this.view = 'home';
    const body = this.body();
    if ($('#ytSearch').value.trim().length >= 2) return;
    body.innerHTML = '';
    if (!this.status.signedIn) return body.append(this.welcome());
    body.append(this.skeleton());
    const rows = el('div', { class: 'rows', style: 'margin-top:0' });
    const [feed, liked, lists] = await Promise.all([this.feed().catch((e) => e), this.liked().catch((e) => e), this.playlists().catch((e) => e)]);
    if (this.view !== 'home' || $('#ytSearch').value.trim().length >= 2) return;
    // One call saying "signed out" is checked against the saved sign-in first, so a passing error does not
    // put the screens back to their signed-out look.
    if ([feed, liked, lists].some((x) => x instanceof Error && /signed-out/.test(x.message))) {
      const st = await this.loadStatus();
      if (!st.signedIn) { this.accountChanged(); return; }
    }
    body.innerHTML = '';
    if (Array.isArray(feed) && feed.length) rows.append(this.shelf(t('yt.subs'), feed.map((v, i) => this.card(v, i))));
    if (Array.isArray(liked) && liked.length) rows.append(this.shelf(t('yt.liked'), liked.map((v, i) => this.card(v, i))));
    if (Array.isArray(lists) && lists.length) rows.append(this.shelf(t('yt.playlists'), lists.map((p, i) => this.playlistCard(p, i))));
    if (!rows.children.length) {
      const err = [feed, liked, lists].find((x) => x instanceof Error);
      return body.append(el('div', { class: 'empty' }, err ? t('yt.loadError') : t('yt.nothing')));
    }
    body.append(rows);
  },
  welcome() {
    return el('div', { class: 'yt-welcome' },
      el('span', { class: 'stage-art', style: '--c1:#FF5A36;--c2:#D81F3C' }, icon('o-youtube', '')),
      el('h2', {}, t('yt.welcomeTitle')),
      el('p', { class: 'muted' }, this.ready ? t(this.android ? 'yt.welcomeSubCode' : 'yt.welcomeSub') : t('yt.notSetUp')),
      el('div', { class: 'yt-welcome-actions' },
        this.ready ? el('button', { class: 'btn btn-white btn-lg', type: 'button', onclick: () => this.signIn() }, $('#authGoogle .g-mark')?.cloneNode(true), t('yt.signinGoogle')) : null,
        el('button', { class: 'btn btn-glass btn-lg', type: 'button', onclick: () => $('#ytSearch').focus() }, icon('i-search'), t('yt.searchOnly'))));
  },
  async renderSearch(q) {
    this.view = 'search';
    const body = this.body();
    body.innerHTML = '';
    body.append(this.skeleton());
    let list = [];
    try { list = await this.search(q); } catch { list = null; }
    if ($('#ytSearch').value.trim() !== q) return;
    body.innerHTML = '';
    if (!list) return body.append(el('div', { class: 'empty' }, t('yt.loadError')));
    if (!list.length) return body.append(el('div', { class: 'empty' }, t('yt.noResults', { q })));
    body.append(el('div', { class: 'browse-head' }, el('h2', {}, `“${q}”`)), el('div', { class: 'yt-grid' }, list.map((v, i) => this.card(v, i, list))));
  },
  async openPlaylist(p) {
    this.view = 'playlist';
    const body = this.body();
    body.innerHTML = '';
    body.append(this.skeleton());
    let list = [];
    try { list = await this.playlistVideos(p.id); } catch { list = null; }
    if (this.view !== 'playlist') return;
    body.innerHTML = '';
    body.append(el('div', { class: 'browse-head' },
      el('button', { class: 'back', type: 'button', 'aria-label': t('yt.back'), onclick: () => this.renderHome() }, icon('i-back')),
      el('h2', {}, p.title)));
    if (!list || !list.length) return body.append(el('div', { class: 'empty' }, list ? t('yt.nothing') : t('yt.loadError')));
    body.append(el('div', { class: 'yt-grid' }, list.map((v, i) => this.card(v, i, list))));
  },

  shelf(title, cards) {
    const strip = el('div', { class: 'strip' }, cards);
    const scroll = (d) => strip.scrollBy({ left: (document.dir === 'rtl' ? -d : d) * strip.clientWidth * 0.85, behavior: 'smooth' });
    return el('section', { class: 'row' },
      el('div', { class: 'row-head' }, el('h3', {}, title),
        el('div', { class: 'row-nav' },
          el('button', { type: 'button', 'aria-label': 'Scroll back', onclick: () => scroll(-1) }, icon('i-back')),
          el('button', { type: 'button', 'aria-label': 'Scroll forward', onclick: () => scroll(1) }, icon('i-chevron')))),
      strip);
  },
  card(v, i) {
    const img = (v.thumb || '').replace(/"/g, '%22');
    const meta = [v.channel, v.when || (v.published ? this.ago(v.published) : '')].filter(Boolean).join(' · ');
    return el('button', { class: 'yt-card', type: 'button', title: v.title, style: `--i:${Math.min(i, 12)}`, onclick: () => this.play(v) },
      el('span', { class: 'yt-thumb', style: img ? `background-image:url("${img}")` : '' },
        v.duration ? el('span', { class: 'yt-dur num' }, v.duration) : v.live ? el('span', { class: 'badge badge-live' }, 'LIVE') : null,
        el('span', { class: 'poster-play' }, el('span', {}, icon('i-play')))),
      el('span', { class: 'yt-title' }, v.title),
      el('span', { class: 'yt-meta' }, meta));
  },
  playlistCard(p, i) {
    const img = (p.thumb || '').replace(/"/g, '%22');
    return el('button', { class: 'yt-card yt-pl', type: 'button', title: p.title, style: `--i:${Math.min(i, 12)}`, onclick: () => this.openPlaylist(p) },
      el('span', { class: 'yt-thumb', style: img ? `background-image:url("${img}")` : '' },
        el('span', { class: 'yt-count' }, icon('i-list'), String(p.count))),
      el('span', { class: 'yt-title' }, p.title),
      el('span', { class: 'yt-meta' }, t('yt.videos', { n: p.count })));
  },

  /** Play in YouTube's own embedded player; the room plays the same video in sync. */
  play(v) {
    if (!App.canStart()) return;
    const url = `https://www.youtube.com/embed/${encodeURIComponent(v.videoId)}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1&origin=${encodeURIComponent(EMBED_REFERRER.replace(/\/$/, ''))}`;
    App.startPlayback('web', { kind: 'web', url, title: v.title, image: v.thumb, yt: v.videoId }, { url });
  },
};
