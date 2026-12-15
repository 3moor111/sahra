/* A YouTube video's own page, around the player (as on YouTube): the title, views and date, the channel with
 * Subscribe, Like, Save to a playlist and Share, the description, the comments, and Up next with autoplay.
 * Under the video: theater mode, full screen, speed, quality and captions. The details come from YouTube's
 * web answers (no account, read by yt-parse.js); like, subscribe and save use the signed-in account through
 * the YouTube Data API (youtube.js). The video stays where it is while the page beside and below it scrolls,
 * so on Android the native video view never has to move. */
const YTWatch = {
  id: '',
  data: null,
  info: null, // the player's speed, quality and captions, as the embed page reports them
  get autoplay() { return localStorage.getItem('sahra.ytAutoplay') !== '0'; },
  set autoplay(on) { localStorage.setItem('sahra.ytAutoplay', on ? '1' : '0'); },
  get theater() { return localStorage.getItem('sahra.ytTheater') === '1'; },
  set theater(on) { localStorage.setItem('sahra.ytTheater', on ? '1' : '0'); },

  screen() { return $('#s-player'); },
  root() {
    let r = $('#ytWatch');
    if (!r) {
      r = el('div', { id: 'ytWatch', class: 'ytw' }, el('div', { class: 'ytw-main' }), el('aside', { class: 'ytw-side' }));
      $('#s-player .player').append(r);
    }
    return r;
  },
  main() { return this.root().querySelector('.ytw-main'); },
  side() { return this.root().querySelector('.ytw-side'); },

  open(source, adapter) {
    const id = source.yt;
    const same = id === this.id && this.data;
    this.id = id;
    this.adapter = adapter;
    this.info = null;
    this.endedFor = '';
    this.cancelCountdown();
    adapter.onYt = (ch, d) => this.fromPage(ch, d);
    const s = this.screen();
    s.classList.add('yt-watch');
    s.classList.toggle('yt-theater', this.theater);
    this.root();
    if (same) return;
    this.data = { videoId: id, title: source.title || '', related: [] };
    this.rating = '';
    this.subscribed = null;
    this.main().replaceChildren(this.controlsRow(), this.head(this.data), el('div', { class: 'ytw-loading' }, App.spinner()));
    this.side().replaceChildren(this.sideHead(), el('div', { class: 'ytw-list' }, Array.from({ length: 6 }, () => el('div', { class: 'ytw-rel skel' }))));
    this.root().scrollTop = 0;
    this.main().scrollTop = 0;
    this.side().scrollTop = 0;
    this.load(id);
  },
  close() {
    this.cancelCountdown();
    this.closeMenus();
    this.id = '';
    this.data = null;
    const s = this.screen();
    s?.classList.remove('yt-watch', 'yt-theater');
    $('#ytWatch')?.remove();
  },

  async load(id) {
    let j;
    try { j = await window.sahra.ytWeb('next', { videoId: id }, YouTube.lang(), YouTube.gl()); } catch (e) { j = null; }
    if (this.id !== id) return;
    if (!j) {
      this.main().querySelector('.ytw-loading')?.replaceWith(el('div', { class: 'empty' }, t('yt.loadError'), ' ', el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => { this.data = null; this.open({ yt: id, title: this.data?.title }, this.adapter); } }, t('ytw.retry'))));
      return;
    }
    const d = YTParse.watch(j);
    d.videoId = id;
    if (!d.title) d.title = this.data?.title || '';
    this.data = d;
    // The bar and the mini player show YouTube's own title (a resumed video may have saved an old one).
    if (d.title && Player.source?.yt === id) { $('#playerTitle').textContent = d.title; $('#nowPlaying .np-title').textContent = d.title; }
    this.render();
    this.loadComments(d.commentsToken);
    this.loadAccountState();
  },

  render() {
    const d = this.data;
    const main = this.main();
    main.replaceChildren(
      this.controlsRow(),
      el('div', { class: 'ytw-countdown-slot' }),
      this.head(d),
      this.ownerRow(d),
      this.description(d),
      el('section', { class: 'ytw-comments' }, el('div', { class: 'ytw-c-head' }, el('h3', {}, t('ytw.comments'), d.commentsCount ? el('span', { class: 'muted' }, ' ' + d.commentsCount) : null)), el('div', { class: 'ytw-c-list' }, d.commentsToken ? App.spinner() : el('p', { class: 'muted' }, t('ytw.commentsOff')))),
    );
    this.side().replaceChildren(this.sideHead(), el('div', { class: 'ytw-list' }, d.related.map((v, i) => this.relRow(v, i))), d.relatedMore ? this.moreBtn(() => this.moreRelated()) : null);
  },

  // ---------- Under the video: theater, full screen, speed, quality, captions ----------
  controlsRow() {
    const tip = (k) => ({ title: t(k), 'aria-label': t(k) });
    return el('div', { class: 'ytw-ctl' },
      el('button', { class: 'ytw-chip', type: 'button', ...tip('ytw.theater'), 'aria-pressed': String(this.theater), onclick: (e) => { this.theater = !this.theater; this.screen().classList.toggle('yt-theater', this.theater); e.currentTarget.setAttribute('aria-pressed', String(this.theater)); } }, icon('i-tv'), el('span', {}, t('ytw.theater'))),
      el('button', { class: 'ytw-chip', type: 'button', ...tip('ytw.full'), onclick: () => this.fullScreen() }, icon('i-expand'), el('span', {}, t('ytw.full'))),
      el('button', { class: 'ytw-chip ytw-speed', type: 'button', onclick: (e) => this.speedMenu(e.currentTarget) }, icon('i-sliders'), el('span', {}, t('ytw.speed') + ' ' + this.rateLabel(this.info?.rate || 1))),
      el('button', { class: 'ytw-chip ytw-quality', type: 'button', onclick: (e) => this.qualityMenu(e.currentTarget) }, icon('i-settings'), el('span', {}, t('ytw.quality'))),
      el('button', { class: 'ytw-chip ytw-cc', type: 'button', onclick: (e) => this.ccMenu(e.currentTarget) }, icon('i-translate'), el('span', {}, t('ytw.captions'))));
  },
  rateLabel(r) { return (Math.round(r * 100) / 100) + '×'; },
  toPage(op, val) { this.adapter?.toPage?.('yt-do', { op, val }); },
  ask(op, val) {
    return new Promise((resolve) => {
      this.waiters = this.waiters || [];
      const done = (d) => { clearTimeout(tm); resolve(d); };
      const tm = setTimeout(() => { this.waiters = this.waiters.filter((w) => w !== done); resolve(this.info); }, 2500);
      this.waiters.push(done);
      this.toPage(op, val);
    });
  },
  fromPage(ch, d) {
    if (ch === 'wt-swipe') return;
    if (!d) return;
    this.info = d;
    const sp = $('#ytWatch .ytw-speed span');
    if (sp) sp.textContent = t('ytw.speed') + ' ' + this.rateLabel(d.rate || 1);
    const w = this.waiters || [];
    this.waiters = [];
    w.forEach((fn) => fn(d));
  },
  async fullScreen() {
    const v = this.adapter?.view;
    if (!v) return;
    // The player's own full screen button, pressed as the person's own press so the page may go full screen.
    const code = "(() => { const b = document.querySelector('.ytp-fullscreen-button'); if (b) { b.click(); return 1; } const p = document.getElementById('movie_player'); if (p && p.requestFullscreen) { p.requestFullscreen(); return 1; } return 0; })()";
    try { await v.executeJavaScript(code, true); } catch {}
  },
  menu(anchor, title, items) {
    this.closeMenus();
    const m = el('div', { class: 'ytw-menu glass', role: 'menu' }, el('div', { class: 'ytw-menu-h' }, title),
      items.length ? items.map((it) => el('button', { class: 'vp-item' + (it.on ? ' on' : ''), type: 'button', role: 'menuitemradio', 'aria-checked': String(!!it.on), onclick: () => { this.closeMenus(); it.pick(); } }, it.on ? icon('i-check') : el('span', { class: 'ic' }), el('span', {}, it.label))) : el('p', { class: 'muted small' }, t('ytw.nothingHere')));
    anchor.closest('.ytw-ctl').append(m);
    const r = anchor.getBoundingClientRect(), box = anchor.closest('.ytw-ctl').getBoundingClientRect();
    m.style.insetInlineStart = (document.dir === 'rtl' ? box.right - r.right : r.left - box.left) + 'px';
    setTimeout(() => document.addEventListener('click', this.offMenu = (e) => { if (!m.contains(e.target)) this.closeMenus(); }), 0);
    m.querySelector('button')?.focus();
    return m;
  },
  closeMenus() { $$('.ytw-menu').forEach((m) => m.remove()); if (this.offMenu) document.removeEventListener('click', this.offMenu); this.offMenu = null; },
  async speedMenu(anchor) {
    const cur = this.info?.rate || this.adapter?.page?.playbackRate || 1;
    const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    this.menu(anchor, t('ytw.speed'), rates.map((r) => ({ label: r === 1 ? t('vp.normal') : this.rateLabel(r), on: Math.abs(r - cur) < 0.01, pick: () => { this.toPage('rate', r); if (this.info) this.info.rate = r; anchor.querySelector('span').textContent = t('ytw.speed') + ' ' + this.rateLabel(r); } })));
  },
  async qualityMenu(anchor) {
    const d = await this.ask('info');
    const NAMES = { hd2160: '2160p 4K', hd1440: '1440p', hd1080: '1080p HD', hd720: '720p HD', large: '480p', medium: '360p', small: '240p', tiny: '144p', auto: t('vp.auto') };
    let list = (d?.qualities || []).filter((q) => NAMES[q]);
    if (!list.length) list = ['auto']; // before the video starts the player lists none: Auto is still the choice
    this.menu(anchor, t('ytw.quality'), list.map((q) => ({ label: NAMES[q], on: q === d.quality || (q === 'auto' && !list.includes(d.quality)), pick: () => this.toPage('quality', q) })));
  },
  async ccMenu(anchor) {
    let d = await this.ask('info');
    if (d && !d.tracks?.length) { d = await this.ask('ccload'); await new Promise((r) => setTimeout(r, 900)); d = await this.ask('info'); }
    const tracks = d?.tracks || [];
    const items = [{ label: t('vp.off'), on: !d?.cc, pick: () => this.toPage('cc', 'off') }, ...tracks.map((tr) => ({ label: tr.name + (tr.auto ? ' ' + t('ytw.autoCc') : ''), on: tr.code === d.cc, pick: () => this.toPage('cc', tr.code) }))];
    const m = this.menu(anchor, t('ytw.captions'), items);
    if (!tracks.length) m.append(el('p', { class: 'muted small ytw-menu-note' }, t('ytw.noCc')));
  },

  // ---------- Title, channel, actions, description ----------
  head(d) {
    return el('div', { class: 'ytw-head' },
      el('h1', { class: 'ytw-title' }, d.title || ''),
      el('div', { class: 'ytw-sub muted' }, [d.live ? t('ytw.liveNow') : d.views, d.ago || d.date].filter(Boolean).join(' · ')));
  },
  ownerRow(d) {
    const c = d.channel || {};
    const subBtn = el('button', { class: 'btn btn-sm ytw-subscribe', type: 'button', onclick: () => this.toggleSubscribe(subBtn) }, t('ytw.subscribe'));
    this.subBtn = subBtn;
    this.paintSubscribe();
    const like = el('button', { class: 'ytw-act ytw-like', type: 'button', 'aria-pressed': 'false', onclick: () => this.rate(this.rating === 'like' ? 'none' : 'like') }, icon('i-like'), el('span', {}, d.likes || t('ytw.like')));
    const dislike = el('button', { class: 'ytw-act ytw-dislike', type: 'button', 'aria-pressed': 'false', title: t('ytw.dislike'), 'aria-label': t('ytw.dislike'), onclick: () => this.rate(this.rating === 'dislike' ? 'none' : 'dislike') }, icon('i-dislike'));
    return el('div', { class: 'ytw-owner' },
      el('button', { class: 'ytw-ch', type: 'button', onclick: () => c.id && YouTube.openChannel(c.id, c.name) },
        c.thumb ? el('img', { class: 'ytw-avatar', src: c.thumb, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }) : el('span', { class: 'ytw-avatar yt-initial' }, (c.name || '?').slice(0, 1)),
        el('span', { class: 'ytw-ch-txt' }, el('b', {}, c.name || '', c.verified ? el('span', { class: 'ytw-verified', title: t('ytw.verified') }, icon('i-check')) : null), el('small', { class: 'muted' }, c.subs || ''))),
      subBtn,
      el('span', { class: 'spacer' }),
      el('div', { class: 'ytw-acts' },
        el('div', { class: 'ytw-likes' }, like, dislike),
        el('button', { class: 'ytw-act', type: 'button', onclick: (e) => this.saveMenu(e.currentTarget) }, icon('i-playlist-add'), el('span', {}, t('ytw.save'))),
        el('button', { class: 'ytw-act', type: 'button', onclick: () => this.share() }, icon('i-share'), el('span', {}, t('ytw.share')))));
  },
  description(d) {
    if (!d.description) return null;
    const box = el('div', { class: 'ytw-desc', tabindex: '0', role: 'button', 'aria-expanded': 'false' },
      el('div', { class: 'ytw-desc-txt' }, this.linkify(d.description)),
      el('span', { class: 'ytw-desc-more' }, t('ytw.more')));
    const toggle = (e) => {
      if (e.target.closest('a')) return;
      const open = box.classList.toggle('open');
      box.setAttribute('aria-expanded', String(open));
      box.querySelector('.ytw-desc-more').textContent = open ? t('ytw.less') : t('ytw.more');
    };
    box.addEventListener('click', toggle);
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(e); } });
    return box;
  },
  /** Plain text with its web links, hashtags and times (0:45) made pressable. */
  linkify(text) {
    const out = [];
    const re = /(https?:\/\/[^\s]+)|(#[\p{L}\p{N}_]+)|(\b(?:\d{1,2}:)?\d{1,2}:\d{2}\b)/gu;
    let at = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > at) out.push(text.slice(at, m.index));
      const s = m[0];
      if (m[1]) out.push(el('a', { href: '#', onclick: (e) => { e.preventDefault(); App.openLink(s); } }, s.length > 60 ? s.slice(0, 57) + '…' : s));
      else if (m[2]) out.push(el('a', { href: '#', onclick: (e) => { e.preventDefault(); YouTube.searchFor(s); } }, s));
      else { const sec = YTParse.seconds(s.includes(':') && s.split(':').length === 2 ? '0:' + s : s) || YTParse.seconds(s); out.push(el('a', { href: '#', onclick: (e) => { e.preventDefault(); this.seek(sec); } }, s)); }
      at = m.index + s.length;
    }
    if (at < text.length) out.push(text.slice(at));
    return out;
  },
  seek(sec) {
    if (!(sec >= 0) || !this.adapter?.page) return;
    this.adapter.page.currentTime = sec;
    this.adapter.page.play();
  },
  share() {
    const url = 'https://www.youtube.com/watch?v=' + this.id;
    navigator.clipboard?.writeText(url).then(() => toast(t('ytw.linkCopied'))).catch(() => toast(url, 6000));
  },

  // ---------- Your account: like, subscribe, save ----------
  /** Signed in with a sign-in that may make changes; otherwise say what is needed and offer it. */
  needEdit() {
    if (YouTube.canEdit) return true;
    if (!YouTube.ready) { toast(t('yt.notSetUp'), 5000); return false; }
    toast(YouTube.status.signedIn ? t('ytw.allowNeeded') : t('ytw.signinNeeded'), 6000, { label: YouTube.status.signedIn ? t('ytw.allow') : t('yt.signin'), onclick: () => YouTube.signIn() });
    return false;
  },
  async loadAccountState() {
    if (!YouTube.status.signedIn) return;
    const id = this.id, ch = this.data?.channel?.id;
    const [r, s] = await Promise.all([
      YouTube.api('videos/getRating', { id }).catch(() => null),
      ch ? YouTube.api('subscriptions', { part: 'id', mine: 'true', forChannelId: ch, maxResults: 1 }).catch(() => null) : null,
    ]);
    if (this.id !== id) return;
    this.rating = r?.items?.[0]?.rating || 'none';
    this.subscribed = s ? (s.items?.[0]?.id || '') : null;
    this.paintRating();
    this.paintSubscribe();
  },
  paintRating() {
    const like = $('#ytWatch .ytw-like'), dis = $('#ytWatch .ytw-dislike');
    if (!like) return;
    like.setAttribute('aria-pressed', String(this.rating === 'like'));
    dis.setAttribute('aria-pressed', String(this.rating === 'dislike'));
    like.querySelector('use').setAttribute('href', this.rating === 'like' ? '#i-like-fill' : '#i-like');
    dis.querySelector('use').setAttribute('href', this.rating === 'dislike' ? '#i-dislike-fill' : '#i-dislike');
  },
  paintSubscribe() {
    const b = this.subBtn;
    if (!b) return;
    const on = !!this.subscribed;
    b.classList.toggle('on', on);
    b.classList.toggle('btn-white', !on);
    b.classList.toggle('btn-glass', on);
    b.replaceChildren(on ? icon('i-check') : '', t(on ? 'ytw.subscribed' : 'ytw.subscribe'));
  },
  async rate(rating) {
    if (!this.needEdit()) return;
    const was = this.rating;
    this.rating = rating;
    this.paintRating();
    try {
      await YouTube.edit('POST', 'videos/rate', { id: this.id, rating });
      if (rating === 'like') toast(t('ytw.liked'));
    } catch (e) {
      this.rating = was;
      this.paintRating();
      YouTube.editError(e);
    }
  },
  async toggleSubscribe(btn) {
    if (!this.needEdit()) return;
    const ch = this.data?.channel?.id;
    if (!ch || btn.disabled) return;
    btn.disabled = true;
    try {
      if (this.subscribed === null) await this.loadAccountState();
      if (this.subscribed) {
        await YouTube.edit('DELETE', 'subscriptions', { id: this.subscribed });
        this.subscribed = '';
        toast(t('ytw.unsubscribedFrom', { n: this.data.channel.name }));
      } else {
        const r = await YouTube.edit('POST', 'subscriptions', { part: 'snippet' }, { snippet: { resourceId: { kind: 'youtube#channel', channelId: ch } } });
        this.subscribed = r?.id || 'yes';
        toast(t('ytw.subscribedTo', { n: this.data.channel.name }));
      }
      YouTube.cache.delete('feed'); YouTube.cache.delete('subsList');
    } catch (e) { YouTube.editError(e); }
    btn.disabled = false;
    this.paintSubscribe();
  },
  async saveMenu(anchor) {
    if (!this.needEdit()) return;
    YouTube.saveTo({ videoId: this.id, title: this.data?.title }, anchor);
  },

  // ---------- Comments ----------
  async loadComments(token, { append } = {}) {
    const list = $('#ytWatch .ytw-c-list');
    if (!list || !token) return;
    const id = this.id;
    let c;
    try { c = YTParse.comments(await window.sahra.ytWeb('next', { continuation: token }, YouTube.lang(), YouTube.gl())); } catch { c = null; }
    if (this.id !== id || !list.isConnected) return;
    list.querySelector('.spinner, .ytw-more')?.remove();
    if (!append) list.replaceChildren();
    if (!c) return list.append(el('p', { class: 'muted' }, t('yt.loadError')));
    if (!append && c.count) { const h = $('#ytWatch .ytw-c-head h3'); h.replaceChildren(t('ytw.comments'), el('span', { class: 'muted' }, ' ' + c.count)); }
    if (!append && c.sort.length > 1 && !$('#ytWatch .ytw-sort')) {
      $('#ytWatch .ytw-c-head').append(el('div', { class: 'ytw-sort' }, c.sort.map((s, i) => el('button', { class: 'ytw-chip' + (s.selected ? ' on' : ''), type: 'button', onclick: (e) => {
        $$('#ytWatch .ytw-sort .ytw-chip').forEach((b) => b.classList.toggle('on', b === e.currentTarget));
        list.replaceChildren(App.spinner());
        this.loadComments(s.token);
      } }, i === 0 ? t('ytw.top') : t('ytw.newest')))));
    }
    if (!c.items.length && !append) list.append(el('p', { class: 'muted' }, t('ytw.noComments')));
    list.append(...c.items.map((x) => this.comment(x)));
    if (c.more) list.append(this.moreBtn(() => this.loadComments(c.more, { append: true }), 'ytw.moreComments'));
  },
  comment(x, reply) {
    const box = el('div', { class: 'ytw-cm' + (reply ? ' reply' : '') },
      x.avatar ? el('img', { class: 'ytw-avatar sm', src: x.avatar, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }) : el('span', { class: 'ytw-avatar sm yt-initial' }, (x.author || '?').replace('@', '').slice(0, 1)),
      el('div', { class: 'ytw-cm-body' },
        el('div', { class: 'ytw-cm-top' }, el('b', { class: x.creator ? 'creator' : '' }, x.author), x.verified ? icon('i-check', 'ic ytw-v') : null, el('small', { class: 'muted' }, x.when), x.pinned ? el('small', { class: 'muted' }, ' · ' + t('ytw.pinned')) : null),
        el('div', { class: 'ytw-cm-txt' }, this.linkify(x.text)),
        el('div', { class: 'ytw-cm-meta muted' }, icon('i-like', 'ic sm'), el('span', {}, x.likes || ''), x.hearted ? el('span', { class: 'ytw-heart', title: t('ytw.hearted') }, icon('i-heart-fill', 'ic sm')) : null)));
    if (x.repliesToken && x.replies) {
      const holder = el('div', { class: 'ytw-replies' });
      const btn = el('button', { class: 'ytw-rep-btn', type: 'button', onclick: async () => {
        if (holder.childElementCount) { holder.replaceChildren(); btn.lastChild.textContent = t('ytw.replies', { n: x.replies }); return; }
        holder.append(App.spinner());
        let r;
        try { r = YTParse.comments(await window.sahra.ytWeb('next', { continuation: x.repliesToken }, YouTube.lang(), YouTube.gl())); } catch { r = null; }
        holder.replaceChildren(...(r?.items || []).map((y) => this.comment(y, true)));
        btn.lastChild.textContent = t('ytw.hideReplies');
      } }, icon('i-chevron-down'), el('span', {}, t('ytw.replies', { n: x.replies })));
      box.querySelector('.ytw-cm-body').append(btn, holder);
    }
    return box;
  },

  // ---------- Up next ----------
  sideHead() {
    const sw = el('input', { type: 'checkbox', checked: this.autoplay ? '' : undefined, onchange: (e) => { this.autoplay = e.target.checked; if (!this.autoplay) this.cancelCountdown(); } });
    return el('div', { class: 'ytw-side-h' }, el('h3', {}, t('ytw.upNext')), el('label', { class: 'switch ytw-auto' }, el('span', {}, t('ytw.autoplay')), sw, el('span', { class: 'track' }, el('i'))));
  },
  relRow(v, i) {
    const img = (v.thumb || '').replace(/"/g, '%22');
    const isList = v.kind === 'playlist';
    return el('button', { class: 'ytw-rel', type: 'button', style: `--i:${Math.min(i, 10)}`, title: v.title, onclick: () => (isList ? YouTube.openPlaylist({ id: v.playlistId, title: v.title, videoId: v.videoId, mix: v.mix }) : YouTube.play(v)) },
      el('span', { class: 'ytw-rel-th', style: img ? `background-image:url("${img}")` : '' },
        isList ? el('span', { class: 'yt-count' }, icon(v.mix ? 'i-radio' : 'i-list'), v.count || '') : v.duration ? el('span', { class: 'yt-dur num' }, v.duration) : v.live ? el('span', { class: 'badge badge-live' }, t('ytw.live')) : null),
      el('span', { class: 'ytw-rel-txt' },
        el('span', { class: 'ytw-rel-t' }, v.title),
        el('small', { class: 'muted' }, v.channel || ''),
        el('small', { class: 'muted' }, [v.views, v.when].filter(Boolean).join(' · '))));
  },
  moreBtn(fn, key = 'ytw.showMore') {
    const b = el('button', { class: 'btn btn-glass btn-sm ytw-more', type: 'button', onclick: async () => { b.disabled = true; b.replaceChildren(App.spinner()); await fn(); b.remove(); } }, t(key));
    return b;
  },
  async moreRelated() {
    const tok = this.data?.relatedMore;
    if (!tok) return;
    const id = this.id;
    let j;
    try { j = await window.sahra.ytWeb('next', { continuation: tok }, YouTube.lang(), YouTube.gl()); } catch { return; }
    if (this.id !== id) return;
    const seen = new Set(this.data.related.map((v) => v.videoId || v.playlistId));
    const more = YTParse.items(j).filter((v) => v.kind !== 'channel' && !seen.has(v.videoId || v.playlistId));
    this.data.related.push(...more);
    this.data.relatedMore = YTParse.more(j);
    const list = $('#ytWatch .ytw-list');
    const n = list.childElementCount;
    list.append(...more.map((v, i) => this.relRow(v, n + i)));
    if (this.data.relatedMore) this.side().append(this.moreBtn(() => this.moreRelated()));
  },
  /** What plays next: the next video of the playlist playing, or else the first video of Up next. */
  nextVideo() {
    const q = this.queue;
    if (q) { const i = q.items.findIndex((x) => x.videoId === this.id); if (i >= 0 && q.items[i + 1]) return q.items[i + 1]; }
    return (this.data?.related || []).find((v) => v.kind === 'video' && !v.live);
  },
  playNext(next) { YouTube.play(next, { queue: this.queue && this.queue.items.includes(next) ? this.queue : null }); },

  onVideo(ev) {
    if (ev !== 'ended' || this.endedFor === this.id) return;
    this.endedFor = this.id;
    const at = this.queue ? this.queue.items.findIndex((x) => x.videoId === this.id) : -1;
    const inList = at >= 0 && at < this.queue.items.length - 1;
    if ((!this.autoplay && !inList) || App.screen !== 'player') return; // a playlist goes on to its next video as on YouTube
    if (typeof Room !== 'undefined' && Room.inRoom && !Room.canControl) return; // the host picks what plays next
    const next = this.nextVideo();
    if (next) this.countdown(next);
  },
  countdown(next) {
    this.cancelCountdown();
    const slot = $('#ytWatch .ytw-countdown-slot');
    if (!slot) return;
    let n = 5;
    const num = el('b', { class: 'num' }, String(n));
    const card = el('div', { class: 'ytw-countdown glass' },
      el('span', { class: 'ytw-rel-th', style: next.thumb ? `background-image:url("${next.thumb.replace(/"/g, '%22')}")` : '' }),
      el('span', { class: 'ytw-cd-txt' }, el('small', { class: 'muted' }, t('ytw.nextIn'), ' ', num), el('span', { class: 'ytw-rel-t' }, next.title)),
      el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => this.cancelCountdown() }, t('common.cancel')),
      el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => { this.cancelCountdown(); this.playNext(next); } }, icon('i-play'), t('ytw.playNow')));
    slot.replaceChildren(card);
    this.cdTimer = setInterval(() => {
      n -= 1;
      num.textContent = String(n);
      if (n <= 0) { this.cancelCountdown(); this.playNext(next); }
    }, 1000);
  },
  cancelCountdown() { clearInterval(this.cdTimer); this.cdTimer = null; $('#ytWatch .ytw-countdown')?.remove(); },
};
