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
    this.closeDrawer(true);
    this.cm = null; this.cmSort = 0; this.cmView = null;
    this.data = { videoId: id, title: source.title || '', related: [] };
    this.rating = '';
    this.subscribed = null;
    this.main().replaceChildren(this.controlsRow(), this.head(this.data), el('div', { class: 'ytw-loading' }, App.spinner()));
    this.tab = 'next';
    this.fillSide(Array.from({ length: 6 }, () => el('div', { class: 'ytw-rel skel' })));
    this.root().scrollTop = 0;
    this.main().scrollTop = 0;
    this.side().scrollTop = 0;
    this.load(id);
  },
  close() {
    this.miniOff();
    $('#ytMiniBar')?.remove();
    this.closeDrawer(true);
    this.cancelCountdown();
    this.closeMenus();
    clearInterval(this.roomTimer);
    clearInterval(this.chapterTimer);
    this.id = '';
    this.data = null;
    const s = this.screen();
    s?.classList.remove('yt-watch', 'yt-theater');
    $('#ytWatch')?.remove();
  },

  // ---------- Mini player ----------
  // Leaving the video's page for another page of Sahra (its channel, a search, another screen) while the video
  // is on: it goes on in a small window in the corner, as on YouTube, instead of playing unseen. A tap on it
  // brings the video's page back; X stops it. The video's own view is not moved (that would load it again),
  // the player screen itself shrinks into the corner.
  miniOn() {
    if (!this.id || !Player.adapter || Player.kind !== 'web' || !this.screen()?.classList.contains('yt-watch')) return;
    this.closeDrawer(true);
    this.closeMenus();
    let bar = $('#ytMiniBar');
    if (!bar) {
      bar = el('div', { id: 'ytMiniBar', class: 'ytw-mini-bar' },
        el('button', { class: 'ytw-mini-txt', type: 'button', title: t('ytw.miniOpen'), onclick: () => App.go('player') }, el('b', {}), el('small', { class: 'muted' })),
        el('button', { class: 'ytw-mini-btn ytw-mini-play', type: 'button', title: t('ytw.miniPlay'), 'aria-label': t('ytw.miniPlay'), onclick: () => this.miniToggle() }, icon('i-pause')),
        el('button', { class: 'ytw-mini-btn', type: 'button', title: t('ytw.miniOpen'), 'aria-label': t('ytw.miniOpen'), onclick: () => App.go('player') }, icon('i-expand')),
        el('button', { class: 'ytw-mini-btn', type: 'button', title: t('ytw.miniClose'), 'aria-label': t('ytw.miniClose'), onclick: () => App.stop() }, icon('i-x')));
      $('#s-player .player').append(bar);
    }
    bar.querySelector('b').textContent = this.data?.title || $('#playerTitle').textContent || '';
    bar.querySelector('small').textContent = this.data?.channel?.name || '';
    $('#app').classList.add('yt-mini');
    clearInterval(this.miniTimer);
    this.miniTimer = setInterval(() => this.miniPaint(), 400);
    this.miniPaint();
  },
  miniOff() {
    clearInterval(this.miniTimer);
    this.miniTimer = null;
    $('#app')?.classList.remove('yt-mini');
  },
  get mini() { return !!$('#app')?.classList.contains('yt-mini'); },
  miniToggle() {
    const v = Player.adapter?.page;
    if (!v) return;
    if (v.paused) v.play(); else v.pause();
    this.miniPaint();
  },
  miniPaint() {
    if (!Player.adapter) return this.miniOff();
    const b = $('#ytMiniBar .ytw-mini-play use');
    const paused = !!Player.adapter.page?.paused;
    if (b) b.setAttribute('href', paused ? '#i-play' : '#i-pause');
  },

  async load(id) {
    let j;
    try { j = await window.sahra.ytWeb('next', { videoId: id }, YouTube.lang(), YouTube.gl(), { auth: true }); } catch (e) { j = null; }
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
    main.replaceChildren(...[
      this.controlsRow(),
      el('div', { class: 'ytw-countdown-slot' }),
      this.head(d),
      this.ownerRow(d),
      this.chapters(d),
      this.description(d),
      this.commentsCard(),
    ].filter(Boolean)); // replaceChildren would write a missing part as the word "null"
    this.fillSide(d.related.map((v, i) => this.relRow(v, i)), d.relatedMore ? this.moreBtn(() => this.moreRelated()) : null);
  },

  // ---------- Under the video: theater, full screen, speed, quality, captions ----------
  controlsRow() {
    const tip = (k) => ({ title: t(k), 'aria-label': t(k) });
    return el('div', { class: 'ytw-ctl' },
      el('button', { class: 'ytw-chip ytw-theater', type: 'button', ...tip('ytw.theater'), 'aria-pressed': String(this.theater), onclick: (e) => { this.theater = !this.theater; this.screen().classList.toggle('yt-theater', this.theater); e.currentTarget.setAttribute('aria-pressed', String(this.theater)); } }, icon('i-tv'), el('span', {}, t('ytw.theater'))),
      el('button', { class: 'ytw-chip tv-full', type: 'button', ...tip('ytw.full'), onclick: () => this.fullScreen() }, icon('i-expand'), el('span', {}, t('ytw.full'))),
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
    // On a TV the remote now belongs to the video: OK pauses and plays (YouTube's own button there would leave full screen).
    if (document.documentElement.classList.contains('tvapp')) {
      const keys = "(() => { const p = document.getElementById('movie_player'); if (!p) return 0; p.focus(); if (window.__sahraTvKeys) return 1; window.__sahraTvKeys = 1; addEventListener('keydown', (e) => { if (e.key !== 'Enter' || !document.fullscreenElement) return; const v = document.querySelector('video'); if (!v) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) { if (v.paused) v.play(); else v.pause(); } }, true); return 1; })()";
      setTimeout(() => v.executeJavaScript(keys).catch(() => {}), 600);
    }
  },
  menu(anchor, title, items) {
    this.closeMenus();
    const m = el('div', { class: 'ytw-menu glass', role: 'menu' }, el('div', { class: 'ytw-menu-h' }, title),
      items.length ? items.map((it) => el('button', { class: 'vp-item' + (it.on ? ' on' : ''), type: 'button', role: 'menuitemradio', 'aria-checked': String(!!it.on), onclick: () => { this.closeMenus(); it.pick(); } }, it.on ? icon('i-check') : el('span', { class: 'ic' }), el('span', {}, it.label))) : el('p', { class: 'muted small' }, t('ytw.nothingHere')));
    anchor.closest('.ytw-ctl').append(m);
    const r = anchor.getBoundingClientRect(), box = anchor.closest('.ytw-ctl').getBoundingClientRect();
    m.style.insetInlineStart = (document.dir === 'rtl' ? box.right - r.right : r.left - box.left) + 'px';
    const edge = this.root().getBoundingClientRect(), mr = m.getBoundingClientRect();
    const off = mr.left < edge.left + 8 ? edge.left + 8 - mr.left : Math.min(0, edge.right - 8 - mr.right); // never past the side of the page
    if (off) m.style.insetInlineStart = parseFloat(m.style.insetInlineStart) + (document.dir === 'rtl' ? -off : off) + 'px';
    m.style.maxHeight = `min(50vh, ${Math.max(150, innerHeight - m.getBoundingClientRect().top - 12)}px)`; // all of it on the screen; the rest scrolls inside
    setTimeout(() => document.addEventListener('click', this.offMenu = (e) => { if (!m.contains(e.target)) this.closeMenus(); }), 0);
    // Escape, or the phone's Back, closes the menu; the video stays.
    document.addEventListener('keydown', this.menuKey = (e) => { if (e.key !== 'Escape') return; e.preventDefault(); e.stopImmediatePropagation(); this.closeMenus(); anchor.focus({ preventScroll: true }); }, true);
    const on = m.querySelector('.vp-item.on') || m.querySelector('button');
    on?.focus({ preventScroll: true });
    if (on) m.scrollTop = on.offsetTop - m.clientHeight / 2;
    m.scrollIntoView({ block: 'nearest' });
    return m;
  },
  closeMenus() { $$('.ytw-menu').forEach((m) => m.remove()); if (this.offMenu) document.removeEventListener('click', this.offMenu); if (this.menuKey) document.removeEventListener('keydown', this.menuKey, true); this.offMenu = this.menuKey = null; },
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
        d.live ? null : el('button', { class: 'ytw-act', type: 'button', onclick: () => YouTube.later({ videoId: this.id }) }, icon('i-history'), el('span', {}, t('ytw.later'))),
        el('button', { class: 'ytw-act', type: 'button', onclick: () => this.share() }, icon('i-share'), el('span', {}, t('ytw.share'))),
        Room.inRoom ? null : el('button', { class: 'ytw-act ytw-act-room', type: 'button', onclick: () => this.startRoom() }, icon('i-users'), el('span', {}, t('ytw.inRoom')))));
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
      YouTube.dropFeeds();
    } catch (e) { YouTube.editError(e); }
    btn.disabled = false;
    this.paintSubscribe();
  },
  async saveMenu(anchor) {
    if (!this.needEdit()) return;
    YouTube.saveTo({ videoId: this.id, title: this.data?.title }, anchor);
  },

  // ---------- Comments: a card under the video, and a drawer like the YouTube app's ----------
  /** The card under the description: how many comments, and the top one. A press opens the drawer. */
  commentsCard() {
    const d = this.data || {};
    if (!d.commentsToken) return el('section', { class: 'ytw-c-card off' }, el('b', {}, t('ytw.comments')), el('span', { class: 'muted' }, t('ytw.commentsOff')));
    const cm = this.cm;
    const top = cm?.items?.[0];
    const count = this.countOnly(cm?.count || d.commentsCount || '');
    const card = el('button', { class: 'ytw-c-card', type: 'button', 'aria-haspopup': 'dialog', onclick: () => this.openDrawer() },
      el('div', { class: 'ytw-c-card-h' }, el('b', {}, t('ytw.comments')), count ? el('span', { class: 'muted num' }, count) : null, icon('i-chevron-down', 'ic sm ytw-c-open')),
      top ? el('div', { class: 'ytw-c-card-b' }, this.avatar(top, 'xs'), el('span', { class: 'ytw-c-card-t' }, top.text))
        : cm ? el('div', { class: 'ytw-c-card-b muted' }, t('ytw.noComments')) : el('div', { class: 'ytw-c-card-b' }, el('span', { class: 'skel ytw-c-skel' })));
    return card;
  },
  /** "1,234 Comments" or "72 تعليقًا": the number alone, as YouTube's app shows it beside the title. */
  countOnly(c) { const m = /[\d٠-٩][\d٠-٩.,\s]*(?:[KMBkmb]\b|ألف|مليون)?/.exec(String(c || '')); return m ? m[0].trim() : ''; },
  avatar(x, size = 'sm') {
    return x.avatar ? el('img', { class: 'ytw-avatar ' + size, src: x.avatar, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' }) : el('span', { class: 'ytw-avatar yt-initial ' + size }, (x.author || '?').replace('@', '').slice(0, 1));
  },
  async fetchComments(token) {
    try { return YTParse.comments(await window.sahra.ytWeb('next', { continuation: token }, YouTube.lang(), YouTube.gl(), { auth: true })); } catch { return null; }
  },
  /** The first page of comments, for the card; the drawer shows them and loads the rest as you scroll. */
  async loadComments(token) {
    if (!token) return;
    const id = this.id;
    const c = await this.fetchComments(token);
    if (this.id !== id) return;
    this.cm = c ? { ...c, token } : { items: [], more: '', sort: [], failed: true, token };
    $('#ytWatch .ytw-c-card')?.replaceWith(this.commentsCard());
  },

  /** Where the drawer sits: over Up next beside the video, or under the video on narrow screens and in theater. */
  placeDrawer() {
    const dr = this.drawer;
    if (!dr) return;
    const player = $('#s-player .player');
    const pr = player.getBoundingClientRect();
    const side = this.side();
    const sr = side && side.getBoundingClientRect();
    const wide = side && getComputedStyle(side).position === 'absolute' && sr.width > 200;
    const rr = this.root().getBoundingClientRect(), beside = !wide && rr.width > 200 && rr.width < pr.width * 0.7; // a phone on its side
    dr.classList.toggle('side', !!wide || beside);
    if (wide) {
      Object.assign(dr.style, { top: (sr.top - pr.top + (side.querySelector('.ytw-tabs')?.offsetHeight || 0) + 10) + 'px', bottom: '12px', width: sr.width + 'px', insetInlineEnd: getComputedStyle(side).insetInlineEnd, insetInlineStart: 'auto' });
    } else if (beside) {
      Object.assign(dr.style, { top: (rr.top - pr.top + 8) + 'px', bottom: '8px', width: (rr.width - 20) + 'px', insetInlineEnd: '10px', insetInlineStart: 'auto' });
    } else {
      const st = $('#s-player .stage')?.getBoundingClientRect();
      const top = st && st.height > 40 ? st.bottom - pr.top : pr.height * 0.35;
      Object.assign(dr.style, { top: Math.max(60, top) + 'px', bottom: '0', width: '', insetInlineEnd: '0', insetInlineStart: '0' });
    }
  },
  openDrawer() {
    if (this.drawer) return;
    const cm = this.cm;
    const list = el('div', { class: 'ytw-dr-list', role: 'list' });
    const scroller = el('div', { class: 'ytw-dr-scroll' }, list);
    const title = el('h3', {}, t('ytw.comments'), this.countOnly(cm?.count) ? el('span', { class: 'muted num' }, ' ' + this.countOnly(cm.count)) : null);
    const sort = el('div', { class: 'ytw-sort' });
    const back = el('button', { class: 'ytw-dr-x ytw-dr-back hidden', type: 'button', 'aria-label': t('yt.back'), onclick: () => this.drawerMain() }, icon('i-arrow-back'));
    const head = el('div', { class: 'ytw-dr-head' }, el('span', { class: 'ytw-dr-grip', 'aria-hidden': 'true' }),
      el('div', { class: 'ytw-dr-bar' }, back, title, el('button', { class: 'ytw-dr-x', type: 'button', 'aria-label': t('common.cancel'), onclick: () => this.closeDrawer() }, icon('i-x'))), sort);
    const dr = el('div', { class: 'ytw-drawer glass', role: 'dialog', 'aria-label': t('ytw.comments') }, head, scroller);
    this.drawer = dr;
    this.dv = { list, scroller, title, sort, back, head };
    $('#s-player .player').append(dr);
    this.placeDrawer();
    requestAnimationFrame(() => dr.classList.add('open'));
    this.onDrKey = (e) => { if (e.key === 'Escape' && this.drawer) { e.stopPropagation(); if (!this.dv.back.classList.contains('hidden')) this.drawerMain(); else this.closeDrawer(); } };
    this.onDrResize = () => this.placeDrawer();
    document.addEventListener('keydown', this.onDrKey, true);
    window.addEventListener('resize', this.onDrResize);
    this.dragToClose(head, dr);
    this.drawerMain();
    dr.querySelector('.ytw-dr-x:not(.ytw-dr-back)')?.focus({ preventScroll: true });
  },
  closeDrawer(now) {
    const dr = this.drawer;
    if (!dr) return;
    this.drawer = null;
    if (this.tab === 'comments') { this.tab = 'next'; this.showTab(); }
    this.keepView();
    this.dv?.io?.disconnect();
    document.removeEventListener('keydown', this.onDrKey, true);
    window.removeEventListener('resize', this.onDrResize);
    if (now) return dr.remove();
    dr.classList.remove('open');
    setTimeout(() => dr.remove(), 260);
    $('#ytWatch .ytw-c-card')?.focus({ preventScroll: true });
  },
  /** On a phone, pull the drawer down by its top to close it. */
  dragToClose(handle, dr) {
    let y0 = null, dy = 0;
    handle.addEventListener('pointerdown', (e) => { if (dr.classList.contains('side') || e.target.closest('button')) return; y0 = e.clientY; dy = 0; dr.classList.add('drag'); handle.setPointerCapture(e.pointerId); });
    handle.addEventListener('pointermove', (e) => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); dr.style.transform = `translateY(${dy}px)`; });
    const end = () => { if (y0 == null) return; y0 = null; dr.classList.remove('drag'); dr.style.transform = ''; if (dy > 90) this.closeDrawer(); };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  },
  /** Keep loading as the end of the list comes into view. */
  onEnd(list, load) {
    this.dv.io?.disconnect();
    const mark = el('div', { class: 'ytw-dr-end' });
    list.append(mark);
    let busy = false;
    const io = new IntersectionObserver(async (es) => {
      if (busy || !es.some((x) => x.isIntersecting)) return;
      busy = true;
      mark.replaceChildren(App.spinner());
      const more = await load();
      mark.remove();
      io.disconnect();
      if (more) this.onEnd(list, more);
    }, { root: this.dv.scroller, rootMargin: '400px' });
    io.observe(mark);
    this.dv.io = io;
  },
  /** The drawer's main view: the sort choice and every comment. */
  drawerMain() {
    const v = this.dv;
    if (!v) return;
    const cm = this.cm;
    v.back.classList.add('hidden');
    v.title.replaceChildren(t('ytw.comments'), this.countOnly(cm?.count) ? el('span', { class: 'muted num' }, ' ' + this.countOnly(cm.count)) : null);
    v.sort.classList.remove('hidden');
    v.sort.replaceChildren(...(cm?.sort?.length > 1 ? cm.sort.map((s, i) => el('button', { class: 'ytw-chip' + ((this.cmSort || 0) === i ? ' on' : ''), type: 'button', onclick: async () => {
      if ((this.cmSort || 0) === i) return;
      this.cmSort = i;
      v.sort.querySelectorAll('.ytw-chip').forEach((b, k) => b.classList.toggle('on', k === i));
      v.list.replaceChildren(App.spinner());
      const id = this.id;
      const c = await this.fetchComments(s.token);
      if (this.id !== id || !this.drawer) return;
      this.showComments(c);
    } }, i === 0 ? t('ytw.top') : t('ytw.newest'))) : []));
    v.scroller.scrollTop = 0;
    if (!cm) { v.list.replaceChildren(App.spinner()); this.loadComments(this.data?.commentsToken).then(() => this.drawer && this.drawerMain()); return; }
    if (this.cmView && this.cmView.sort === (this.cmSort || 0) && this.cmView.nodes.length) { v.list.replaceChildren(...this.cmView.nodes); if (this.cmView.more) this.onEnd(v.list, this.cmView.loader); v.scroller.scrollTop = this.cmView.scroll || 0; return; }
    this.showComments(cm);
  },
  showComments(c) {
    const v = this.dv;
    if (!c || c.failed) return v.list.replaceChildren(el('p', { class: 'muted ytw-dr-note' }, t('yt.loadError')));
    if (!c.items.length) return v.list.replaceChildren(el('p', { class: 'muted ytw-dr-note' }, t('ytw.noComments')));
    v.list.replaceChildren(...c.items.map((x) => this.comment(x)));
    const id = this.id;
    const view = { sort: this.cmSort || 0, more: c.more, nodes: [] };
    const loader = async () => {
      const r = view.more ? await this.fetchComments(view.more) : null;
      if (this.id !== id || !this.drawer) return null;
      view.more = r?.more || '';
      if (r?.items?.length) this.dv.list.append(...r.items.map((x) => this.comment(x)));
      return view.more ? loader : null;
    };
    view.loader = loader;
    this.cmView = view;
    if (c.more) this.onEnd(v.list, loader);
  },
  /** One comment: long ones fold to a few lines with Read more; replies open in the drawer. */
  comment(x, reply) {
    const txt = el('div', { class: 'ytw-cm-txt', dir: 'auto' }, this.linkify(x.text));
    const long = (x.text || '').length > 260 || (x.text || '').split('\n').length > 5;
    if (long) txt.classList.add('fold');
    const readMore = long ? el('button', { class: 'ytw-cm-more', type: 'button', onclick: (e) => { const open = txt.classList.toggle('fold'); e.currentTarget.textContent = t(open ? 'ytw.readMore' : 'ytw.showLess'); } }, t('ytw.readMore')) : null;
    return el('div', { class: 'ytw-cm' + (reply ? ' reply' : ''), role: 'listitem' },
      this.avatar(x, reply ? 'xs' : 'sm'),
      el('div', { class: 'ytw-cm-body' },
        el('div', { class: 'ytw-cm-top' }, el('b', { class: x.creator ? 'creator' : '', dir: 'auto' }, x.author), x.verified ? icon('i-check', 'ic ytw-v') : null, el('small', { class: 'muted' }, x.when), x.pinned ? el('small', { class: 'muted ytw-pin' }, t('ytw.pinned')) : null),
        txt, readMore,
        el('div', { class: 'ytw-cm-meta muted' }, icon('i-like', 'ic sm'), el('span', { class: 'num' }, x.likes || ''), x.hearted ? el('span', { class: 'ytw-heart', title: t('ytw.hearted') }, icon('i-heart-fill', 'ic sm')) : null),
        !reply && x.repliesToken && x.replies ? el('button', { class: 'ytw-rep-btn', type: 'button', onclick: (e) => this.drawerReplies(x, e.currentTarget) }, el('span', {}, String(x.replies) === '1' ? t('ytw.reply1') : t('ytw.replies', { n: x.replies })), icon('i-chevron-down', 'ic sm')) : null));
  },
  /** Remember the comments list as it stands, to show it again after replies or when the drawer reopens. */
  keepView() {
    const v = this.dv;
    if (!v || !this.cmView || !v.back.classList.contains('hidden')) return;
    this.cmView.nodes = [...v.list.children].filter((n) => !n.classList.contains('ytw-dr-end'));
    this.cmView.scroll = v.scroller.scrollTop;
  },
  /** A comment's replies, in the drawer under the comment itself, with a back arrow, as YouTube does. */
  async drawerReplies(x) {
    const v = this.dv;
    if (!v) return;
    this.keepView();
    v.io?.disconnect();
    v.back.classList.remove('hidden');
    v.sort.classList.add('hidden');
    v.title.replaceChildren(t('ytw.repliesTitle'));
    const parent = this.comment({ ...x, repliesToken: '' });
    parent.classList.add('parent');
    const list = el('div', { class: 'ytw-dr-replies' }, App.spinner());
    v.list.replaceChildren(parent, list);
    v.scroller.scrollTop = 0;
    const id = this.id;
    let tok = x.repliesToken;
    const loader = async () => {
      const r = tok ? await this.fetchComments(tok) : null;
      if (this.id !== id || !this.drawer || v.back.classList.contains('hidden')) return null;
      tok = r?.more || '';
      list.querySelector('.spinner')?.remove();
      if (r?.items?.length) list.append(...r.items.map((y) => this.comment(y, true)));
      else if (!list.children.length) list.append(el('p', { class: 'muted ytw-dr-note' }, t('yt.loadError')));
      return tok ? loader : null;
    };
    const next = await loader();
    if (next) this.onEnd(list, next);
  },

  // ---------- Beside the video: Up next, the comments, the room ----------
  /** list: the videos of Up next. */
  fillSide(list, more) {
    const tab = (id, label) => el('button', { type: 'button', role: 'tab', 'data-tab': id, 'aria-selected': String(this.tab === id), onclick: () => this.pickTab(id) }, t(label));
    this.side().replaceChildren(
      el('div', { class: 'ytw-tabs', role: 'tablist' }, tab('next', 'ytw.upNext'), tab('comments', 'ytw.comments'), tab('room', 'ytw.room')),
      el('div', { class: 'ytw-next' }, this.sideHead(), el('div', { class: 'ytw-list' }, list), more),
      el('div', { class: 'ytw-room' }));
    this.showTab();
  },
  showTab() {
    const s = this.side();
    s.dataset.tab = this.tab;
    s.querySelectorAll('.ytw-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === this.tab)));
    clearInterval(this.roomTimer);
    if (this.tab !== 'room') return;
    this.paintRoom();
    this.roomTimer = setInterval(() => { if (!this.id || this.tab !== 'room') return clearInterval(this.roomTimer); this.paintRoom(); }, 1500);
  },
  /** Beside the video the comments take the panel's place; under it (narrow window, theater) they are the
   *  drawer that comes up from below, and Up next stays the open tab. */
  pickTab(id) {
    if (id === 'comments') {
      if (!this.data?.commentsToken) return toast(t('ytw.commentsOff'));
      this.openDrawer();
      if (this.drawer?.classList.contains('side')) { this.tab = id; this.showTab(); }
      return;
    }
    this.tab = id;
    this.closeDrawer(true);
    this.showTab();
  },
  paintRoom() {
    const box = $('#ytWatch .ytw-room');
    if (!box) return;
    const sig = Room.inRoom ? Room.code + Room.members.map((m) => m.id + m.name).join() : '';
    if (box.childElementCount && box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.replaceChildren(...(Room.inRoom ? [
      el('p', {}, t('ytw.roomOn'), ' ', el('b', { class: 'num', dir: 'ltr' }, Room.code)),
      el('ul', { class: 'ytw-members' }, Room.members.map((m) => el('li', {}, avatar(m, 'avatar-sm'), el('span', {}, m.name)))),
      el('button', { class: 'btn btn-white', type: 'button', onclick: () => App.toggleDrawer(true) }, icon('i-chat'), t('ytw.roomChat')),
    ] : [
      el('p', { class: 'muted' }, t('ytw.roomSub')),
      el('button', { class: 'btn btn-primary', type: 'button', onclick: () => this.startRoom() }, icon('i-users'), t('ytw.roomOpen')),
    ]));
  },
  /** A room with this video: what is playing is brought into a new room by itself (room.js shareCurrent). */
  async startRoom() {
    if (!(await App.ensureRoom())) return;
    $('#ytWatch .ytw-act-room')?.remove();
    if (this.tab === 'room') this.paintRoom(); else this.pickTab('room');
  },
  /** The video's parts, to jump to. */
  chapters(d) {
    clearInterval(this.chapterTimer);
    if (!(d.chapters?.length > 1)) return null;
    this.chapterTimer = setInterval(() => { const v = this.adapter?.page; if (v && !v.paused) this.paintChapter(v.currentTime || 0); }, 1000);
    return el('div', { class: 'ytw-chapters', 'aria-label': t('ytw.chapters') }, d.chapters.map((c) => el('button', { type: 'button', title: c.title, onclick: () => this.seek(c.at) }, el('span', { class: 'num' }, c.time), el('b', { dir: 'auto' }, c.title))));
  },
  paintChapter(sec) {
    const list = this.data?.chapters || [], at = list.findLastIndex((c) => c.at <= sec + 0.5);
    if (at === this.chapterAt && $('#ytWatch .ytw-chapters [aria-current]')) return;
    this.chapterAt = at;
    $$('#ytWatch .ytw-chapters button').forEach((b, i) => {
      if (i !== at) return b.removeAttribute('aria-current');
      b.setAttribute('aria-current', 'true');
      const box = b.parentElement, a = b.getBoundingClientRect(), c = box.getBoundingClientRect();
      box.scrollBy({ left: a.left + a.width / 2 - c.left - c.width / 2, behavior: 'smooth' }); // only the strip, never the page
    });
  },

  sideHead() {
    const sw = el('input', { type: 'checkbox', checked: this.autoplay ? '' : undefined, onchange: (e) => { this.autoplay = e.target.checked; if (!this.autoplay) this.cancelCountdown(); } });
    return el('div', { class: 'ytw-side-h' }, el('label', { class: 'switch ytw-auto' }, el('span', {}, t('ytw.autoplay')), sw, el('span', { class: 'track' }, el('i'))));
  },
  relRow(v, i) {
    const img = (v.thumb || '').replace(/"/g, '%22');
    const isList = v.kind === 'playlist';
    return el('button', { class: 'ytw-rel', type: 'button', style: `--i:${Math.min(i, 10)}`, title: v.title, onclick: () => (isList ? YouTube.openPlaylist({ id: v.playlistId, title: v.title, videoId: v.videoId, mix: v.mix }) : YouTube.play(v)) },
      el('span', { class: 'ytw-rel-th', style: img ? `background-image:url("${img}")` : '' },
        isList ? el('span', { class: 'yt-count' }, icon(v.mix ? 'i-radio' : 'i-list'), v.count || '') : v.duration ? el('span', { class: 'yt-dur num' }, v.duration) : v.live ? el('span', { class: 'badge badge-live' }, t('ytw.live')) : null,
        isList ? null : YouTube.progressBar(v.videoId, v)),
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
    try { j = await window.sahra.ytWeb('next', { continuation: tok }, YouTube.lang(), YouTube.gl(), { auth: true }); } catch { return; }
    if (this.id !== id) return;
    const seen = new Set(this.data.related.map((v) => v.videoId || v.playlistId));
    const more = YTParse.items(j).filter((v) => v.kind !== 'channel' && !seen.has(v.videoId || v.playlistId));
    this.data.related.push(...more);
    this.data.relatedMore = YTParse.more(j);
    const list = $('#ytWatch .ytw-list');
    const n = list.childElementCount;
    list.append(...more.map((v, i) => this.relRow(v, n + i)));
    if (this.data.relatedMore) $('#ytWatch .ytw-next')?.append(this.moreBtn(() => this.moreRelated()));
  },
  /** What plays next: the next video of the playlist playing, or else the first video of Up next. */
  nextVideo() {
    const q = this.queue;
    if (q) { const i = q.items.findIndex((x) => x.videoId === this.id); if (i >= 0 && q.items[i + 1]) return q.items[i + 1]; }
    return (this.data?.related || []).find((v) => v.kind === 'video' && !v.live);
  },
  playNext(next) { YouTube.play(next, { queue: this.queue && this.queue.items.includes(next) ? this.queue : null }); },

  onVideo(ev, st) {
    // Watched to its end: saved now, before the next video takes its place (an advert's end is not the video's).
    if (ev === 'ended' && st?.duration > 0 && st.time / st.duration >= HistoryCore.FINISHED) App.saveProgress();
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
