/* App shell: start screen (big logo + option cards + "Watch together" tick),
 * a streaming-app style IPTV screen (hero, rows, detail pages), and the other option screens. */
const MEDIA_EXT = /\.(mp4|m4v|webm|mkv|mov|m3u8|ts|mp3|aac)(\?|$)/i;
const GRID_MAX = 300;
// Sahra TV (the separate Android TV app: mobile/tv/tv.js marks the page before this file runs). A TV box has
// little memory and weak graphics, so there posters load only as they come near the screen, and a long list
// is drawn a few rows at a time as focus moves down it. The phone and desktop apps keep drawing as before.
const TV_LIGHT = typeof document !== 'undefined' && document.documentElement.classList.contains('tvapp') && !document.documentElement.classList.contains('tvlight-off');
const GRID_CHUNK = TV_LIGHT ? 36 : GRID_MAX;
const LazyArt = (() => {
  let io = null;
  const show = (n) => { if (n.dataset.bg) { n.style.backgroundImage = `url("${n.dataset.bg}")`; delete n.dataset.bg; } };
  return {
    /** A poster whose picture is in data-bg: shown once it is within a screen of being seen. */
    watch(n) {
      if (typeof IntersectionObserver === 'undefined') return show(n);
      io ||= new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); show(e.target); } }, { rootMargin: '720px 1280px' });
      io.observe(n);
    },
  };
})();
/** Streaming platforms: each opens in the in-app web view with the viewer's own account.
 *  `ar` marks platforms with a mainly Arabic catalogue; b1/b2 tint the tile, the mark is the site's own icon. */
const PLATFORMS = [
  { id: 'netflix', name: 'Netflix', url: 'https://www.netflix.com/browse', b1: '#E50914', b2: '#3B0306' },
  { id: 'shahid', name: 'Shahid', url: 'https://shahid.mbc.net', b1: '#2FB86A', b2: '#0B3B2A', ar: true },
  { id: 'osn', name: 'OSN+', url: 'https://www.osnplus.com', b1: '#C1308F', b2: '#2C0B3F', ar: true },
  { id: 'disney', name: 'Disney+', url: 'https://www.disneyplus.com', b1: '#1F6BFF', b2: '#0A1A4A' },
  { id: 'prime', name: 'Prime Video', url: 'https://www.primevideo.com', b1: '#1AA3E8', b2: '#0B2233' },
  { id: 'watchit', name: 'WATCH IT', url: 'https://www.watchit.com', b1: '#F5A524', b2: '#4A2A05', ar: true },
  { id: 'yango', name: 'Yango Play', url: 'https://play.yango.com', b1: '#8B3DFF', b2: '#250B4D', ar: true },
  { id: 'apple', name: 'Apple TV', url: 'https://tv.apple.com', b1: '#9AA0A6', b2: '#16171A' },
];
const siteOf = (h) => String(h || '').toLowerCase().split('.').slice(-2).join('.');
const PLATFORM_SITES = { 'amazon.com': 'prime', 'shahid.net': 'shahid' };
/** The streaming platform (or ready site) a web address belongs to (its own site, or a sign-in site it uses), if any. */
const platformOf = (url) => { const s = siteOf(hostOf(url)); return [...PLATFORMS, ...READY_SITES].find((p) => siteOf(hostOf(p.url)) === s || PLATFORM_SITES[s] === p.id) || null; };
const platformIcon = (p) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostOf(p.url))}&sz=128`;
const TITLES = { stardima: 'sd.title', mycima: 'mc.title',streaming:'screen.streaming', music: 'screen.music',link: 'screen.link', screen: 'screen.screen', file: 'screen.file', together: 'screen.together', playlists: 'screen.playlists', settings: 'screen.settings' };

const App = {
  accounts: [],
  iptv: null,
  screen: null,
  stack: [],
  tab: 'home',

  /** Opening: the crescent turns in, the Sadu band weaves up, the star lights, the name appears.
   * Any key or click skips it. */
  playIntro() {
    const intro = $('#intro');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // The animation itself runs from CSS as soon as the page paints; wait for its last part.
    return new Promise((resolve) => {
      const done = () => { clearTimeout(timer); removeEventListener('keydown', done); intro.removeEventListener('click', done); resolve(); };
      const timer = setTimeout(done, reduce ? 500 : 2400);
      intro.querySelector('.intro-word').addEventListener('animationend', () => setTimeout(done, 250), { once: true });
      addEventListener('keydown', done, { once: true });
      intro.addEventListener('click', done, { once: true });
    });
  },
  /** The opening logo and name glide onto the first screen's own logo and name, then hand over. */
  endIntro() {
    const intro = $('#intro');
    const screen = $('.screen.active');
    const pairs = [[intro.querySelector('.intro-logo'), screen?.querySelector('.big-logo, .auth-logo')], [intro.querySelector('.intro-word'), screen?.querySelector('.wordmark')]];
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.body.classList.add('revealing');
    // The first screen stands still (no slide-in) so the logo lands exactly on its spot. Its entrance
    // animations come back once it is left, so turning them back on never replays them here.
    if (screen && !reduce) {
      const still = [screen, ...screen.querySelectorAll('.start-side, .big-logo, .auth-logo')];
      for (const n of still) n.style.animation = 'none';
      const mo = new MutationObserver(() => { if (!screen.classList.contains('active')) { for (const n of still) n.style.animation = ''; mo.disconnect(); } });
      mo.observe(screen, { attributes: true, attributeFilter: ['class'] });
    }
    for (const [from, to] of pairs) {
      if (!from || !to || reduce) continue;
      const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      if (!b.width) continue;
      to.style.visibility = 'hidden';
      from.style.transformOrigin = '50% 50%';
      const filter = getComputedStyle(to).filter;
      requestAnimationFrame(() => {
        from.style.transform = `translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(${b.height / a.height})`;
        if (filter && filter !== 'none') from.style.filter = filter;
      });
    }
    intro.classList.add('out');
    setTimeout(() => {
      // Swap in one step: the real logo appears exactly where the travelling one stops.
      for (const [, to] of pairs) if (to) to.style.visibility = '';
      intro.remove();
      document.body.classList.remove('revealing');
    }, reduce ? 300 : 780);
  },

  /** Once after an update: what changed (renderer/whatsnew.js). */
  maybeWhatsNew(version) {
    this.appVersion = version || this.appVersion;
    $('#updWhatsNew')?.classList.toggle('hidden', !WhatsNew.notesFor(this.appVersion, 'en'));
    if (this.wnChecked) return;
    this.wnChecked = true;
    if (!WhatsNew.check(this.appVersion)) return;
    // Opened only once the opening animation is over and the first screen is up, with the window in view.
    // (Opened during the opening animation, it sat under the animation, and the tap that skips the animation
    // landed on it and closed it before it was ever seen.)
    const visible = () => document.hidden ? new Promise((r) => document.addEventListener('visibilitychange', function on() { if (!document.hidden) { document.removeEventListener('visibilitychange', on); r(); } })) : null;
    Promise.resolve(this.started).then(visible).then(() => setTimeout(() => this.showWhatsNew({ due: true }), 400));
  },
  showWhatsNew({ due = false } = {}) {
    const notes = WhatsNew.notesFor(this.appVersion, settings.get().lang);
    if (!notes || $('#whatsNew')) return;
    // Seen once it is closed (Got it or Esc). A tap beside the cards doesn't close them, so a stray tap can't hide them.
    const close = () => {
      if (back.classList.contains('closing')) return;
      if (due) WhatsNew.markSeen(this.appVersion);
      back.classList.add('closing'); setTimeout(() => back.remove(), 200); document.removeEventListener('keydown', esc, true);
    };
    // Opens on "What's new?" with one update at a time: Next and Previous, the arrow keys, a swipe, or a dot.
    // "All at once" (kept for next time) shows every card together, as before.
    const VIEW_KEY = 'sahra.wnView';
    let view = localStorage.getItem(VIEW_KEY) === 'all' ? 'all' : 'one';
    let at = 0;
    const rtl = () => document.documentElement.dir === 'rtl';
    const body = el('div', { class: 'wn-body' });
    const foot = el('div', { class: 'wn-foot' });
    const viewBtn = (v, label, ic) => el('button', { class: 'wn-view-btn', type: 'button', 'data-view': v, 'aria-pressed': String(view === v), onclick: () => setView(v) }, icon(ic), el('span', {}, label));
    const views = el('div', { class: 'wn-views', role: 'group' }, viewBtn('one', t('wn.oneByOne'), 'i-copy'), viewBtn('all', t('wn.all'), 'i-list'));
    const slide = (dir) => {
      const n = notes[at];
      const s = el('div', { class: 'wn-slide' + (dir ? ' from-' + dir : ''), role: 'group', 'aria-roledescription': 'slide', 'aria-label': t('wn.count', { i: at + 1, n: notes.length }) },
        el('div', { class: 'wn-slide-art' }, this.wnArt(n.a, n.s)), el('b', {}, n.title), el('p', {}, n.text));
      return s;
    };
    const go = (to, dir) => {
      if (to < 0 || to >= notes.length || to === at) return;
      at = to;
      draw(dir || 'next');
    };
    const next = () => (at < notes.length - 1 ? go(at + 1, 'next') : close());
    const prev = () => go(at - 1, 'prev');
    const draw = (dir) => {
      if (view === 'all') {
        body.replaceChildren(el('div', { class: 'wn-grid' }, notes.map((n, i) => el('div', { class: 'wn-item', style: `--i:${i}` },
          this.wnArt(n.a, n.s), el('b', {}, n.title), el('p', {}, n.text)))));
        foot.replaceChildren(el('div', { class: 'form-actions' }, el('button', { class: 'btn btn-primary', type: 'button', onclick: close }, t('wn.ok'))));
        return;
      }
      const last = at === notes.length - 1;
      const dots = el('div', { class: 'wn-dots' }, notes.map((_, i) => el('button', {
        class: 'wn-dot' + (i === at ? ' on' : ''), type: 'button', 'aria-label': t('wn.goTo', { i: i + 1 }), 'aria-current': i === at ? 'true' : null, onclick: () => go(i, i < at ? 'prev' : 'next') })));
      body.replaceChildren(el('div', { class: 'wn-stage' },
        el('button', { class: 'wn-nav wn-prev', type: 'button', 'aria-label': t('wn.prev'), disabled: at === 0 ? '' : null, onclick: prev }, icon('i-arrow-back')),
        slide(dir),
        el('button', { class: 'wn-nav wn-next', type: 'button', 'aria-label': t('wn.next'), disabled: last ? '' : null, onclick: next }, icon('i-arrow-forward'))), dots);
      foot.replaceChildren(el('span', { class: 'wn-count muted' }, t('wn.count', { i: at + 1, n: notes.length })),
        el('div', { class: 'form-actions' },
          last ? null : el('button', { class: 'btn', type: 'button', onclick: close }, t('wn.skip')),
          el('button', { class: 'btn btn-primary', type: 'button', onclick: next }, last ? t('wn.ok') : t('wn.next'))));
    };
    const setView = (v) => {
      view = v;
      try { localStorage.setItem(VIEW_KEY, v); } catch {}
      for (const b of views.children) b.setAttribute('aria-pressed', String(b.dataset.view === v));
      back.querySelector('.wn-card').classList.toggle('wn-all', v === 'all');
      draw();
    };
    const keys = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
      if (view !== 'one' || e.target.closest?.('input, textarea')) return;
      const fwd = rtl() ? 'ArrowLeft' : 'ArrowRight', bwd = rtl() ? 'ArrowRight' : 'ArrowLeft';
      if (e.key === fwd) { e.preventDefault(); e.stopPropagation(); next(); }
      else if (e.key === bwd) { e.preventDefault(); e.stopPropagation(); prev(); }
    };
    const esc = keys;
    const back = el('div', { id: 'whatsNew', class: 'wn-back', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'wnTitle' },
      el('div', { class: 'wn-card glass' + (view === 'all' ? ' wn-all' : '') },
        el('div', { class: 'wn-head' },
          el('div', { class: 'wn-head-top' }, el('span', { class: 'wn-badge' }, t('wn.version', { v: this.appVersion })), views),
          el('h2', { id: 'wnTitle' }, t('wn.title'))),
        body, foot));
    // A swipe on the card moves to the next or previous update.
    let x0 = null;
    body.addEventListener('pointerdown', (e) => { if (view === 'one' && !e.target.closest('button')) x0 = e.clientX; });
    body.addEventListener('pointerup', (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0; x0 = null;
      if (Math.abs(dx) < 40) return;
      ((dx < 0) !== rtl() ? next : prev)();
    });
    body.addEventListener('pointercancel', () => { x0 = null; });
    draw();
    document.body.append(back);
    document.addEventListener('keydown', esc, true);
    back.querySelector('.wn-foot .btn-primary').focus();
  },

  /** A picture of one specific change: a tiny copy of the screen it happens on, with the real words, looping (CSS: .ws-* in styles.css). */
  wnScene(name) {
    const ar = settings.get().lang === 'ar';
    const s = (cls, ...kids) => el('span', { class: cls }, ...kids);
    const T = (a, e) => (ar ? a : e);
    const scenes = {
      // Three screens, one Sahra: they light up together.
      onesahra: () => [1, 2, 3].map((k) => s('ws-d ws-d' + k, '☾')),
      // The TV's code, a phone that reads it, and the tick on the TV.
      tvqr: () => [s('ws-tvb', s('ws-qr')), s('ws-ph', s('ws-line')), s('ws-yes', '✓')],
      // A sign-in box, the button, and the message that answers it.
      signsay: () => [s('ws-box', 'name@mail'), s('ws-go', T('دخول', 'Sign in')), s('ws-say', T('اكتب اسم مستخدم', 'Type a username'))],
      // The update card: its bar fills, the ✕ stays inside.
      updfit: () => [s('ws-card', s('ws-ct', T('إصدار جديد', 'New version')), s('ws-pr'), s('ws-cx', '✕'))],
      // A film that stopped goes on: the bar runs past the place where it broke.
      bigfilm: () => [s('ws-film', s('ws-go', '▶'), s('ws-gb', '4 GB'), s('ws-pr'))],
      // WATCH IT: the full-screen button is pressed and Sahra's bar leaves the picture.
      wsfull: () => [s('ws-scr', s('ws-top', 'WATCH IT'), s('ws-go', '▶'), s('ws-fs', '⛶'))],
      // The banner's two picks take turns: a song, then a video.
      forpicks: () => [s('ws-pick ws-song', s('ws-go', '♪'), s('ws-pt', T('أغنية ليك', 'A song for you'))), s('ws-pick ws-vid', s('ws-go', '▶'), s('ws-pt', T('فيديو ليك', 'A video for you')))],
      wideart: () => [s('ws-old'), s('ws-new', s('ws-go', '▶'), s('ws-pr'))],
      // Stardima's page: the empty places fill with posters again.
      sdback: () => [s('ws-lt', T('ستارديما', 'Stardima')), ...[1, 2, 3, 4].map((k) => s('ws-slot ws-s' + k, s('ws-poster', '▶'))), s('ws-chip', '✓ ' + T('رجعت', 'Back'))],
      // No internet: Next passes the song that is not downloaded and lands on the one that is.
      offnext: () => [s('ws-off', T('مفيش نت', 'No internet')), ...[1, 2, 3].map((k) => s('ws-o ws-o' + k, k === 2 ? '✕' : '♪'))],
      // The TV start screen: the main cards move up above Continue watching.
      tvhome: () => [s('ws-tv', s('ws-cont', s('ws-v1'), s('ws-v2'), s('ws-v3')), s('ws-cards', ...[1, 2, 3, 4, 5, 6].map((k) => s('ws-cd ws-c' + k))))],
      // The remote moves along the buttons: the chosen one fills and grows.
      tvfocus: () => [s('ws-btns', ...[1, 2, 3].map((k) => s('ws-b ws-b' + k, s('ws-bl')))), s('ws-ok', 'OK')],
      // Sahra comes up on an older phone, and stays.
      opensold: () => [s('ws-phone', s('ws-moon'), s('ws-app', s('ws-ap1'), s('ws-ap2'), s('ws-ap3'))), s('ws-ver', T('أندرويد 12', 'Android 12'))],
      // Music's own page: a mix in a big picture, and rows of covers under it.
      musichome: () => [s('ws-hero', s('ws-note', '♪'), s('ws-hname', T('مكساتك', 'Your mixes'))), ...[1, 2, 3, 4].map((k) => s('ws-cov ws-c' + k))],
      // One song, three ways of writing it, found each time.
      songsearch: () => [s('ws-box', ...[T('حبيبي', 'habibi'), '7abiby', T('habibi', 'حبيبي')].map((x, k) => s('ws-q ws-q' + (k + 1), x))), s('ws-found', s('ws-cov'), s('ws-ftx', T('حبيبي', 'Habibi')), s('ws-ok', '✓'))],
      // The same list on both sides, song by song.
      listsync: () => [...['a', 'b'].map((c) => s('ws-list ws-l' + c, s('ws-lt', c === 'a' ? T('سهرة', 'Sahra') : T('يوتيوب', 'YouTube')), ...[1, 2, 3].map((k) => s('ws-li ws-i' + k)))), s('ws-arrow', '⇄')],
      // Songs from both places fall into one history.
      heard: () => [s('ws-lt', T('سجل السماع', 'Listening history')), ...[1, 2, 3].map((k) => s('ws-row ws-h' + k, s('ws-sart'), s('ws-from', k % 2 ? T('في سهرة', 'In Sahra') : T('على يوتيوب', 'On YouTube'))))],
      // Two devices: the second one's playhead draws level with the first.
      insync: () => ['a', 'b'].map((c) => s('ws-dev ws-d' + c, s('ws-note', '♪'), s('ws-bar', s('ws-fill')))),
      // The playhead is moved along the bar, and the picture goes on from there.
      jumpon: () => [s('ws-scr', s('ws-play', '▶'), s('ws-w1'), s('ws-w2'), s('ws-w3')), s('ws-bar', s('ws-fill'), s('ws-knob'))],
      // YouTube's home: the places down the side, the video to go on with in a big picture, others beside it.
      ytnew: () => [
        s('ws-rail', ...[1, 2, 3, 4].map((k) => s('ws-rd ws-r' + k))),
        s('ws-hero', s('ws-hplay', '▶'), s('ws-hname', T('كمّل من 5:01', 'Resume from 5:01')), s('ws-hbar', s('ws-hfill'))),
        ...[1, 2, 3].map((k) => s('ws-side ws-v' + k, s('ws-vart'), s('ws-vl1'), s('ws-vl2'))),
      ],
      // One history: rows from YouTube join the ones from Sahra.
      ythistory: () => [
        s('ws-lt', T('سجل المشاهدة', 'Watch history')),
        ...[1, 2, 3].map((k) => s('ws-row ws-h' + k + (k === 2 ? '' : ' ws-fromyt'), s('ws-vart'), s('ws-vl1'), s('ws-from', k === 2 ? T('في سهرة', 'In Sahra') : T('على يوتيوب', 'On YouTube')))),
      ],
      // The list goes on, back to last year.
      keepall: () => [
        s('ws-lt', T('سجل المشاهدة', 'Watch history')),
        s('ws-view', s('ws-roll', ...[T('النهارده', 'Today'), T('امبارح', 'Yesterday'), T('من أسبوع', 'A week ago'), T('من شهر', 'A month ago'), T('من 6 شهور', '6 months ago'), T('من سنة', 'A year ago')].map((d) => s('ws-row', s('ws-sart'), s('ws-stx', d))))),
      ],
      // The three dots of a video open its menu.
      ytmenu: () => [
        s('ws-vid', s('ws-vart'), s('ws-vl1'), s('ws-dots', '•••')),
        s('ws-pop', ...[T('المشاهدة لاحقًا', 'Watch later'), T('حفظ في قايمة', 'Save to playlist'), T('شغّله في غرفة', 'Play in a room'), T('مش مهتم', 'Not interested')].map((x) => s('ws-pi', x))),
      ],
      // The phone turns with the video, and its details stand beside it.
      ytturn: () => [s('ws-phone', s('ws-scr', '▶'), s('ws-det', s('ws-dl1'), s('ws-dl2'), s('ws-dl3')))],
      // The added section fades away and the platforms tile takes its name back.
      removed: () => [s('ws-tile ws-t1', 'Streaming'), s('ws-tile ws-t2', T('أفلام وإضافات', 'Addons'))],
      // MyCima inside Sahra: a search box, posters, an ad that is stopped.
      mycima: () => [
        s('ws-bar', s('ws-search', T('ابحث في سيما وبس', 'Search MyCima'))),
        ...[1, 2, 3, 4].map((k) => s('ws-poster ws-p' + k, s('ws-pt'))),
        s('ws-ad', 'AD'),
        s('ws-chip ws-ok', '✓ ' + T('من غير إعلانات', 'No ads')),
      ],
      // Stardima download: where to save the video.
      savefolder: () => [
        s('ws-dialog',
          s('ws-dt', T('احفظ الفيديو في…', 'Save the video to…')),
          s('ws-path', s('ws-folder'), s('ws-ptext', 'Downloads\\Stardima')),
          s('ws-btns', s('ws-btn', T('غيّر', 'Change')), s('ws-btn ws-go', T('حفظ', 'Save')))),
        s('ws-file', s('ws-fn', 'episode-04.mp4'), s('ws-prog', s('ws-fill'))),
      ],
      // Continue watching: a tap on a title opens its page.
      titlepage: () => [
        s('ws-layer ws-l1',
          s('ws-lt', T('كمّل المشاهدة', 'Continue watching')),
          ...[1, 2].map((k) => s('ws-card ws-c' + k, s('ws-cart'), s('ws-cprog', s('ws-cfill')))),
          s('ws-tap')),
        s('ws-layer ws-l2',
          s('ws-head', s('ws-hart'), s('ws-htext', s('ws-hl1'), s('ws-hl2'))),
          ...[1, 2, 3].map((k) => s('ws-ep', s('ws-en', (ar ? 'حلقة ' : 'Ep ') + k), s('ws-el')))),
      ],
      // A song dragged up stays there.
      reorder: () => [
        s('ws-lt', T('قايمتي', 'My playlist')),
        ...['A', 'B', 'C'].map((k, i) => s('ws-song ws-s' + (i + 1), s('ws-grip', '≡'), s('ws-sart'), s('ws-stx', (ar ? 'أغنية ' : 'Song ') + k))),
        s('ws-chip ws-ok ws-saved', '✓ ' + T('اتحفظ', 'Saved')),
      ],
      // The playing song is marked in the list, and the mark moves to the next song.
      playing: () => [
        s('ws-lt', T('قايمتي', 'My playlist')),
        ...['A', 'B', 'C'].map((k, i) => s('ws-song ws-s' + (i + 1), s('ws-sart'), s('ws-eq', s('ws-b1'), s('ws-b2'), s('ws-b3')), s('ws-stx', (ar ? 'أغنية ' : 'Song ') + k))),
      ],
      // The car plays inside the playlist you picked: the tapped song is marked and the rest of the list follows.
      carlist: () => [
        s('ws-lt', T('أندرويد أوتو · قايمتي', 'Android Auto · My playlist')),
        ...['A', 'B', 'C'].map((k, i) => s('ws-song ws-s' + (i + 1), s('ws-sart'), s('ws-stx', (ar ? 'أغنية ' : 'Song ') + k))),
        s('ws-tap'),
        s('ws-chip ws-ok', '✓ ' + T('من نفس القايمة', 'Same playlist')),
      ],
      // The car shows the whole playlist: the list scrolls past 150 to the last song.
      carfull: () => [
        s('ws-lt', T('أندرويد أوتو · قايمتي', 'Android Auto · My playlist')),
        s('ws-view', s('ws-roll', ...[149, 150, 151, 152, 153, 154].map((n) => s('ws-row', s('ws-sart'), s('ws-stx', (ar ? 'أغنية ' : 'Song ') + n))))),
        s('ws-chip ws-ok', '✓ ' + T('كل الأغاني', 'All songs')),
      ],
      // Playlist import: the list keeps loading past the first 30 songs.
      importfull: () => [
        s('ws-lt', T('استيراد من أنغامي', 'Import from Anghami')),
        s('ws-view', s('ws-roll', ...[29, 30, 31, 32, 33, 34].map((n) => s('ws-row', s('ws-sart'), s('ws-stx', (ar ? 'أغنية ' : 'Song ') + n))))),
        s('ws-chip ws-ok', '✓ ' + T('كل الأغاني', 'All songs')),
      ],
      // Continue watching: "All" keeps films and series, the songs sit under the Music chip.
      musicchip: () => [
        s('ws-tab ws-all', T('الكل', 'All')),
        s('ws-tab ws-mus', T('الموسيقى', 'Music')),
        s('ws-group ws-films', ...[1, 2, 3].map((k) => s('ws-film ws-f' + k))),
        s('ws-group ws-songs', ...[1, 2, 3].map((k) => s('ws-disc ws-d' + k, '♪'))),
      ],
      // Closing the song screen opened from the widget returns to the playlist it came from.
      backtolist: () => [
        s('ws-lt', T('قايمتي', 'My playlist')),
        ...['A', 'B', 'C'].map((k, i) => s('ws-song ws-s' + (i + 1), s('ws-sart'), s('ws-stx', (ar ? 'أغنية ' : 'Song ') + k))),
        s('ws-sheet', s('ws-shl1'), s('ws-shl2'), s('ws-shbtn')),
      ],
      // The home-screen widget: translucent navy glass with a gold accent.
      widgetglass: () => [
        s('ws-wg', s('ws-wart'), s('ws-wl1'), s('ws-wl2'), s('ws-wbar', s('ws-wfill')), s('ws-wbtn')),
      ],
      // Signed in / signed out, as it really is.
      marks: () => [
        s('ws-mt ws-m1', s('ws-mn', 'NETFLIX'), s('ws-ms ws-on', s('ws-dot'), T('مسجّل', 'Signed in'))),
        s('ws-mt ws-m2', s('ws-mn', 'WATCH IT'), s('ws-ms', T('غير مسجّل', 'Signed out'))),
      ],
      // Suggestions keep the name from the playlist.
      keepname: () => [
        s('ws-lt ws-ltb', T('لأنك شاهدت', 'Because you watched')),
        s('ws-name ws-keep', s('ws-nart'), s('ws-ntext', 'Inception (2010)'), s('ws-nok', '✓')),
        s('ws-name ws-gone', s('ws-nart'), s('ws-ntext', 'استهلال')),
        s('ws-cap', T('الاسم زي ما في قايمتك', 'The name from your playlist')),
      ],
    };
    if (!scenes[name]) return null;
    return el('span', { class: 'wn-art ws-scene ws-' + name, 'aria-hidden': 'true' }, ...scenes[name]());
  },

  /** A small looping animation that shows one change (drawn with CSS, see .wn-art in styles.css). */
  wnArt(a, scene) {
    const pic = scene && this.wnScene(scene);
    if (pic) return pic;
    const s = (cls, ...kids) => el('span', { class: cls }, ...kids);
    const parts = {
      eps: () => [1, 2, 3].map((k) => s('wa-row', s('wa-num', String(k)), s('wa-line'), s('wa-fill'))),
      resume: () => [s('wa-track', s('wa-prog')), s('wa-play', icon('i-play'))],
      clean: () => [s('wa-messy'), s('wa-neat')],
      adblock: () => [s('wa-page'), s('wa-ad'), s('wa-shield', icon('i-x'))],
      tabs: () => [s('wa-tab t1'), s('wa-tab t2'), s('wa-tab t3'), s('wa-win')],
      signed: () => [s('wa-tile'), s('wa-check')],
      cloud: () => [s('wa-cloud'), s('wa-dot'), s('wa-dev d1'), s('wa-dev d2')],
      music: () => [1, 2, 3, 4, 5].map((k) => s('wa-bar b' + k)),
      settings: () => [s('wa-gear', icon('i-settings'))],
      account: () => [s('wa-person'), s('wa-key')],
      smooth: () => [s('wa-ball')],
      home: () => [s('wa-hero'), s('wa-htitle'), s('wa-hbtn'), ...[1, 2, 3, 4].map((k) => s('wa-mini m' + k))],
      tiles: () => [1, 2, 3, 4].map((k) => s('wa-tile2 t' + k)),
      suggest: () => [1, 2, 3, 4].map((k) => s('wa-poster p' + k, k === 2 ? s('wa-star', '★') : null)),
      prayer: () => [s('wa-mosque', icon('i-mosque')), s('wa-search'), s('wa-cityrow r1'), s('wa-cityrow r2'), s('wa-cityrow r3')],
    };
    const art = el('span', { class: 'wn-art a-' + a, 'aria-hidden': 'true' }, ...((parts[a] || (() => []))()));
    if (a === 'trending') {
      art.innerHTML = '<svg viewBox="0 0 120 60" class="wa-trend"><polyline points="8,50 36,36 58,42 84,18 112,10" /></svg>';
    }
    return art;
  },

  /** Updates: a small card when a new version is downloading or ready, and the Settings panel. */
  bindUpdates() {
    const U = window.sahra.updates;
    if (!U) return;
    const render = (s) => {
      this.update = s;
      $('#updVersion').textContent = `Sahra ${s.version}`;
      const msg = {
        checking: t('upd.checking'), latest: t('upd.latest'), dev: t('upd.dev'),
        downloading: t('upd.downloading', { v: s.next, p: s.percent || 0 }),
        ready: t('upd.ready', { v: s.next }), available: t('upd.available', { v: s.next }), error: t('upd.error'),
      }[s.state] || '';
      $('#updStatus').textContent = msg;
      $('#updBar').classList.toggle('hidden', s.state !== 'downloading');
      $('#updBar i').style.width = (s.percent || 0) + '%';
      $('#updInstall').classList.toggle('hidden', s.state !== 'ready' && s.state !== 'available');
      $('#updInstall').textContent = t(s.state === 'available' ? 'upd.download' : 'upd.restart');
      $('#updCheck').disabled = s.state === 'checking' || s.state === 'downloading';
      // The card appears as soon as a new version is found (with the download's progress), then offers the restart.
      let card = $('#updateCard');
      const shown = ['downloading', 'ready', 'available'].includes(s.state) && s.next && !this.updateDismissed?.[s.state];
      if (!shown) { card?.remove(); return; }
      if (!card) { card = el('div', { id: 'updateCard', class: 'update-card glass', role: 'status', 'aria-live': 'polite' }); document.body.append(card); }
      const title = { downloading: t('upd.cardDownloading', { v: s.next }), ready: t('upd.cardTitle'), available: t('upd.cardAvailable', { v: s.next }) }[s.state];
      const sub = { downloading: t('upd.cardDownloadingSub', { p: s.percent || 0 }), ready: t('upd.cardSub', { v: s.next }), available: t('upd.cardAvailableSub') }[s.state];
      card.classList.toggle('is-downloading', s.state === 'downloading');
      card.replaceChildren(...[
        el('div', { class: 'update-text' }, el('b', {}, title), el('span', { class: 'muted' }, sub),
          s.state === 'downloading' ? el('i', { class: 'update-bar' }, el('i', { style: `width:${s.percent || 0}%` })) : null),
        s.state === 'ready' ? el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => U.install() }, t('upd.restartNow'))
          : s.state === 'available' ? el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => U.install() }, t('upd.download')) : null,
        el('button', { class: 'vp-btn', type: 'button', 'aria-label': t('upd.later'), title: t('upd.later'), onclick: () => { this.updateDismissed = { ...this.updateDismissed, [s.state]: true }; card.remove(); } }, icon('i-x'))].filter(Boolean));
    };
    this.renderUpdate = render;
    U.on(render);
    U.get().then((st) => { render(st); this.maybeWhatsNew(st?.version || window.SAHRA_VERSION); });
    $('#updCheck').addEventListener('click', () => U.check().then(render));
    $('#updInstall').addEventListener('click', () => U.install());
    $('#updWhatsNew')?.addEventListener('click', () => this.showWhatsNew());
  },

  async init() {
    // Settles once the opening animation has handed over to the first screen (What's new waits for it).
    this.started = new Promise((r) => { this.markStarted = r; });
    Room.warm(); // the room server may be asleep: start waking it now
    const introDone = this.playIntro();
    applyI18n();
    this.accounts = (await window.sahra.loadAccounts()) || [];
    this.bindShell();
    const corner = $('.corner');
    // On the computer the light/dark button sits in the corner right beside the avatar, on its line
    // (in the home bar it sat lower and further off). It shows on the start screen only.
    if (!document.documentElement.classList.contains('android')) corner.insertBefore($('#themeBtn'), $('#profileBtn'));
    new ResizeObserver(() => document.documentElement.style.setProperty('--corner-w', corner.offsetWidth + 'px')).observe(corner);
    this.bindStart();
    this.bindAuth();
    this.bindIptv();
    Music.bind();
    YouTube.bind();
    this.bindLink();
    this.bindFile();
    this.bindTogether();
    Prayer.init();
    VoteUI.bind();
    this.bindPlayer();
    this.bindPlaylists();
    this.bindSettings();
    const themeSel = $('#setTheme');
    themeSel.value = window.SahraTheme?.pref || 'system';
    themeSel.addEventListener('change', () => window.SahraTheme?.set(themeSel.value));
    $('#themeBtn').addEventListener('click', () => { window.SahraTheme?.set(window.SahraTheme.current === 'light' ? 'dark' : 'light'); themeSel.value = window.SahraTheme.pref; });
    this.bindUpdates();
    Player.onLocal = (ev, st) => Room.onLocal(ev, st);
    Player.onNavigate = (url) => this.onWebNavigate(url);
    Account.on(() => this.refresh());
    Account.on(() => YouTube.fillLengths());
    Account.on(() => { if (Account.user?.id && this._savedPulled?.id !== Account.user.id) this.pullSavedLinks(true); });
    Account.beforeSignOut = () => this.savedSync().flush();
    Account.onSignedOut = (id) => { this._savedPulled = null; this.savedSync().signedOut(id); this.renderSavedLinks(); };
    MusicUI.bindAccount();
    UserDocs.start();
    this.startPlaylistSync();
    UserDocs.on('music_history', () => { if (typeof CarLib !== 'undefined') CarLib.schedule(); });
    SyncCore.every('history', () => Account.refreshHistory());
    SyncCore.every('savedLinks', () => { if (Account.user?.id) this.savedSync().poll().then((changed) => { if (changed) this.renderSavedLinks(); }); });
    await this.activate(localStorage.getItem('sahra.active'));
    RoomUI.render();
    let state = 'local';
    // A request that never answers (weak Wi-Fi) must not keep the opening screen up: after 12 s go on
    // to the menu, and to sign-in later if it turns out there is no saved sign-in.
    const accountInit = Account.init();
    try {
      state = await Promise.race([accountInit, new Promise((r) => setTimeout(() => r('slow'), 12000))]);
      if (state === 'slow') accountInit.then((s) => { if (s === 'signed-out' && this.screen === 'menu') this.go('auth', { replace: true }); }, () => {});
    } catch (e) { console.warn('Accounts unavailable', e); }
    // The record behind the yearly recap, and the recap's places on the home screen and in Settings.
    try { Activity.init(); Wrapped.mount(); } catch (e) { console.warn('Recap unavailable', e); }
    try { YtSync.start(); } catch (e) { console.warn('YouTube sync unavailable', e); }
    try { YtHistory.start(); } catch (e) { console.warn('YouTube history unavailable', e); }
    await introDone;
    this.go(state === 'signed-out' ? 'auth' : 'menu', { replace: true });
    // Back after a crash of the interface: carry on with what was playing a moment ago.
    if (await window.sahra.recovered?.()) {
      const last = Account.history[0];
      if (last && Date.now() - Date.parse(last.updated_at) < 3 * 60000) { toast(t('app.recovered'), 6000); setTimeout(() => this.resume(last), 2600); }
    }
    this.endIntro();
    this.bindWidgets();
    CarLib.start();
    setTimeout(() => this.markStarted(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 350 : 850); // endIntro's hand-off
    setInterval(() => this.saveProgress(), 15000);
  },

  // ---------- Navigation ----------
  go(name, { replace, instant } = {}) {
    this.closeSavedPicker();
    if (name === this.screen) return;
    // A YouTube video left for another page goes on in the corner (yt-watch.js); back on the player it fills it again.
    if (typeof YTWatch !== 'undefined') { if (name === 'player') YTWatch.miniOff(); else if (this.screen === 'player') YTWatch.miniOn(); }
    if (!replace && this.screen && this.screen !== 'auth') this.stack.push(this.screen);
    if (name === 'menu') this.stack = [];
    const swap = () => {
      $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 's-' + name));
      this.screen = name;
      $('#app').dataset.screen = name;
      $('#screenTitle').textContent = TITLES[name] ? t(TITLES[name]) : 'Sahra';
      $('.cards').classList.remove('leaving');
      $$('.card.picked').forEach((c) => c.classList.remove('picked'));
      this.onEnter(name);
    };
    // The player opens and closes with a straight cut, like other players: during an animated change the
    // whole page takes the mouse, so the player could not see it moving.
    // Leaving the player animates like any other screen change (the player is gone by then).
    // The song screen opening or closing as a sheet: it moves by itself, so the page switch is a plain cut.
    if (instant) {
      swap();
      this.settleScreen($('#s-' + name));
      return;
    }
    if (this.screen && name !== 'player' && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const vt = document.startViewTransition(swap);
      vt.ready.catch(() => {});
      vt.finished.catch(() => {});
    }
    else swap();
  },

  /** A screen that shows with no entrance: its own fade and those of its rows are taken to their end before they are
   * drawn. (They begin again whenever a hidden screen shows. Switching them off for a moment only put them off: they
   * played afterwards, a flash each time the song screen opened or closed.) Endless ones, like the playing bars, go on. */
  settleScreen(s) {
    for (const a of s?.getAnimations?.({ subtree: true }) || []) {
      try { if (a.effect?.getComputedTiming().endTime !== Infinity) a.finish(); } catch {}
    }
  },

  back({ instant } = {}) {
    // In Music, Back steps through the music pages (a playlist, an album, search) before it leaves Music.
    if (this.screen === 'music' && typeof Music !== 'undefined' && Music.back()) return;
    // In YouTube, Back steps back through its pages (a channel, search, Shorts) before it leaves YouTube.
    if (this.screen === 'youtube' && YouTube.back()) return;
    // In Stardima, Back steps back through its pages (a title, a list, search) before it leaves.
    if (this.screen === 'stardima' && typeof Stardima !== 'undefined' && Stardima.back()) return;
    if (this.screen === 'mycima' && typeof Mycima !== 'undefined' && Mycima.back()) return;
    // A video played from a page with "Play video only": Back returns to that page.
    if (this.screen === 'player' && this.isFoundPlayback()) return this.stop();
    // Leaving a film, an episode, a channel or a page with Back (Escape, the phone's Back) stops it, the same as the
    // player's own Back button: it used to keep playing out of sight, with its sound. Music keeps playing in the
    // mini player, and in a watch party the picture stays on for the others.
    if (this.screen === 'player' && Player.kind && Player.kind !== 'music' && !Room.inRoom) return this.stop();
    // The film/series details panel lives inside the IPTV screen: close it only when that screen is showing.
    if (this.screen === 'iptv' && !$('#detail').classList.contains('hidden')) return this.closeDetail();
    this.go(this.stack.pop() || 'menu', { replace: true, instant });
  },

  onEnter(name) {
    if (name === 'menu') this.renderMenu();
    // The TV opens straight on the QR code (a username and password are slow to type with a remote); off the page it stops asking.
    if (name === 'auth' && document.documentElement.classList.contains('tv') && Account.configured) this.showAuthQr?.(true);
    else if (name !== 'auth' && this.showAuthQr && !$('#authQrBox').classList.contains('hidden')) this.showAuthQr(false);
    if (name === 'iptv' && !this.tvRendered) this.setTab(this.tab);
    if (name === 'streaming') { this.renderStreaming(); this.loadStreamLogins(); }
    if (name === 'music') Music.enter();
    if (name === 'youtube') YouTube.enter(); else YouTube.leave?.();
    if (name === 'stardima' && typeof Stardima !== 'undefined') Stardima.enter();
    if (name === 'mycima' && typeof Mycima !== 'undefined') Mycima.enter();
    if (name === 'screen') this.loadScreenSources();
    if (name === 'playlists') this.renderAccounts();
    if (name === 'settings') this.renderSettings();
    if (name === 'link') this.pullSavedLinks();
    // Until Ready sites has been seen once, Any link opens on it (it is new); then on the link box.
    // Phones: no automatic keyboard over half the screen; the Paste button and the box are a tap away.
    if (name === 'link') this.linkTab(settings.get().readySeen ? 'link' : 'ready');
    if (name === 'together' && Room.inRoom) this.toggleDrawer(true);
  },

  refresh() {
    this.renderCorner();
    if (this.screen === 'menu') this.renderMenu();
    if (this.screen === 'settings') this.renderSettings();
  },

  bindShell() {
    $('#btnBack').addEventListener('click', () => this.back());
    $('#playerBack').addEventListener('click', () => (Player.kind === 'music' ? (Player.adapter?.minimise ? Player.adapter.minimise() : this.back()) : this.stop()));
    // The previous page inside the website, staying on the site (the button before it leaves the site).
    $('#webBack').addEventListener('click', () => { if (Player.kind === 'web') Player.adapter?.goBack(); });
    $('#webFwd').addEventListener('click', () => { if (Player.kind === 'web') Player.adapter?.goForward(); });
    document.addEventListener('click', (e) => {
      const g = e.target.closest('[data-go]');
      if (g) this.go(g.dataset.go);
      if (e.target.closest('[data-home]') && !(this.screen === 'youtube' && YouTube.back())) this.go('menu', { replace: true });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      // A text box keeps Escape for itself; the phone's Back still leaves (Android has already closed the keyboard).
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
        if (!e.sahraBack) return;
        document.activeElement.blur();
      }
      // The YouTube sign-in code box: Back closes it (and stops waiting), as on any phone dialog.
      const ytBox = document.querySelector('.yt-modal');
      if (ytBox) { window.sahra.youtube?.cancel?.(); return; }
      if (this.foundMenu) return this.closeFoundMenu();
      if (!$('#roomDrawer').classList.contains('hidden')) return this.toggleDrawer(false);
      // The phone's Back on a website steps back through the site first, as in a browser.
      if (e.sahraBack && this.screen === 'player' && Player.kind === 'web' && Player.adapter?.goBack()) return;
      // Escape first shrinks a full-size picture; only the next Escape leaves the video.
      if (this.screen === 'player' && Player.adapter?.controls?.isFull) return Player.adapter.controls.fullscreen(false);
      // The song screen slides down into the mini player, the same as the down arrow and the swipe.
      if (this.screen === 'player' && Player.kind === 'music' && Player.adapter?.minimise) return Player.adapter.minimise();
      if (this.screen !== 'menu' && this.screen !== 'auth') this.back();
    });
    $('#roomPill').addEventListener('click', () => this.toggleDrawer());
    $('#playerRoomBtn').addEventListener('click', () => this.toggleDrawer());
    $('#fsPartyBtn').addEventListener('click', () => this.toggleDrawer());
    $('#closeDrawer').addEventListener('click', () => this.toggleDrawer(false));
    // App settings from inside the room as well. Back returns to the player (go() pushes it).
    const ds = $('#drawerSettings');
    ds.title = t('screen.settings');
    ds.setAttribute('aria-label', t('screen.settings'));
    ds.addEventListener('click', () => { this.toggleDrawer(false); this.go('settings'); });
    ChatToasts.ensure(); // chat toast stack (created once; moves into the player in fullscreen)
    $('#nowPlaying .np-open').addEventListener('click', () => this.go('player'));
    // Stop what plays in the background without opening it first.
    $('#nowPlaying .np-close').addEventListener('click', (e) => { e.stopPropagation(); this.stop(); });
    $('#profileBtn').addEventListener('click', () => this.go('settings'));
    // Settings from inside the player (the corner steps aside there). The video keeps playing,
    // and Back returns to it.
    const ps = $('#playerSettings');
    ps.title = t('screen.settings'); ps.setAttribute('aria-label', t('screen.settings'));
    ps.addEventListener('click', (e) => { e.stopPropagation(); this.go('settings'); });
    $('#chatForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('#chatInput').value.trim();
      if (!v) return;
      Room.send({ type: 'chat', text: v });
      $('#chatInput').value = '';
    });
    $$('#reactions button').forEach((b) => b.addEventListener('click', () => Room.send({ type: 'chat', text: b.textContent })));
    VoiceUI.bind();
  },

  toggleDrawer(force) {
    const d = $('#roomDrawer');
    if (!Room.inRoom) return d.classList.add('hidden');
    d.classList.toggle('hidden', !(force ?? d.classList.contains('hidden')));
    if (!d.classList.contains('hidden')) { ChatAlert.clear(); PartyDrag.restore(); }
  },

  renderCorner() {
    $('#cornerAvatar').replaceWith(Object.assign(avatar(Account.me, 'avatar-sm'), { id: 'cornerAvatar' }));
  },

  // ---------- Start screen ----------
  bindStart() {
    const tog = $('#togetherToggle');
    tog.checked = !!settings.get().together;
    tog.addEventListener('change', () => {
      settings.set({ together: tog.checked });
      if (!tog.checked && Room.inRoom) { Room.leave(); toast('You left the room.'); }
      this.renderTogetherBar();
    });
    $('#quickJoin').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = $('#quickJoinCode').value.trim();
      if (code.length < 4) return toast(t('room.enterCode'));
      this.joinRoom(code);
    });
    $$('.card[data-pick]').forEach((c) => c.addEventListener('click', () => this.pick(c.dataset.pick, c)));
  },

  renderTogetherBar() {
    const on = $('#togetherToggle').checked;
    $('#togetherBar').classList.toggle('on', on);
    $('#togetherRoom').classList.toggle('hidden', !on);
    const label = $('#trLabel');
    label.innerHTML = '';
    if (Room.inRoom) {
      label.append('Room ', el('b', {}, Room.code), ` · ${Room.members.length} ${Room.members.length === 1 ? 'person' : 'people'}`);
      $('#quickJoin').classList.add('hidden');
      if (!$('#trOpen')) $('#togetherRoom').append(el('button', { id: 'trOpen', class: 'btn btn-sm tr-open', type: 'button', onclick: () => this.toggleDrawer(true) }, icon('i-users'), t('party.title')));
    } else {
      label.append(t('tg.newRoom'));
      $('#quickJoin').classList.remove('hidden');
      $('#trOpen')?.remove();
    }
  },

  async pick(option, card) {
    if ($('#togetherToggle').checked && !(await this.ensureRoom())) return;
    card?.classList.add('picked');
    $('.cards').classList.add('leaving');
    await new Promise((r) => setTimeout(r, 160));
    if (option === 'youtube') return this.go('youtube');
    if (option === 'music') return this.go('music');
    this.go(option);
  },

  /** With "Watch together" ticked, make sure we're in a room before anything plays. */
  ensureRoom() {
    // Pressed again while the room is opening: the same room.
    return (this.openingRoom ||= this.openRoom().finally(() => { this.openingRoom = null; }));
  },
  async openRoom() {
    if (Room.inRoom) return true;
    toast(t('room.starting'), 8000);
    try {
      await Room.create();
      await new Promise((r) => { const t0 = Date.now(); const w = () => (Room.inRoom || Date.now() - t0 > 8000 ? r() : setTimeout(w, 100)); w(); });
      if (!Room.inRoom) throw new Error('The room server did not answer');
      toast(t('room.ready', { code: Room.code }));
      return true;
    } catch (e) {
      toast(t('room.notReady'), 5000);
      return false;
    }
  },

  renderMenu() {
    $('#greeting').textContent = t(greetingKey());
    $('#menuName').textContent = (settings.get().lang === 'ar' ? '، ' : ', ') + Account.me.name;
    this.renderTogetherBar();
    this.renderCorner();
    this.renderSideRecent();
    this.markReadyNew();
    // Fetch the streaming platforms' icons while the start screen is idle, so that tab opens complete.
    if (!this.iconsWarm) {
      this.iconsWarm = true;
      const warm = () => PLATFORMS.forEach((p) => { new Image().src = platformIcon(p); });
      window.requestIdleCallback ? requestIdleCallback(warm, { timeout: 4000 }) : setTimeout(warm, 1500);
    }
    const strip = $('#friendsStrip');
    strip.innerHTML = '';
    if (!Account.signedIn) return;
    const online = Account.friends.filter((f) => f.state === 'accepted' && Account.statusOf(f.id).key !== 'offline');
    const incoming = Account.friends.filter((f) => f.state === 'incoming');
    if (!online.length && !incoming.length) return;
    strip.append(el('span', {}, online.length ? t('friends.online') : ''));
    for (const f of online) {
      const st = Account.statusOf(f.id);
      strip.append(el('button', {
        class: 'f ' + st.key, type: 'button', title: st.text,
        onclick: () => (st.inRoom ? Account.askJoin(f.id) : Room.inRoom ? this.inviteFriend(f) : this.go('settings')),
      }, avatar({ name: f.display_name || f.username, color: f.color }, 'avatar-sm'), f.display_name || f.username, el('span', { class: 'st' }, st.inRoom ? t('friend.join') : Room.inRoom ? t('friend.invite') : '●')));
    }
    for (const f of incoming) strip.append(el('button', { class: 'f', type: 'button', onclick: () => Account.acceptFriend(f.id).catch((e) => toast(e.message)) }, avatar({ name: f.display_name, color: f.color }, 'avatar-sm'), `${f.display_name} · ${t('friend.accept')}`));
  },

  /** Where a history entry came from, in a word: the site, YouTube, IPTV, Music, Any link or Video file. */
  sourceLabel(h) {
    return h.source?.site ? h.source.site : h.source?.yt ? 'YouTube' : { iptv: 'IPTV', youtube: 'YouTube', music: t('card.musicT'), web: t('card.linkT') }[h.kind] || t('card.fileT');
  },

  /** Start screen hero: slides that take turns. The first is the last thing watched (with Continue),
   *  then picks of different kinds: a trending film, a trending series, a song and a video
   *  picked for this person. With nothing watched yet the picks alone take turns; with nothing
   *  at all (no connection), the greeting stays as the headline. */
  renderHomeFeature() {
    const lang = settings.get().lang;
    const h = HistoryCore.visible(Account.history)[0];
    const img = h ? h.source?.image || h.source?.art || '' : '';
    const pct = h?.duration ? Math.min(100, (h.position / h.duration) * 100) : 0;
    const sig = JSON.stringify([lang, h?.key, h?.title, img, Math.round(pct), this.iptv?.acc.id || '', this.iptvReady === this.iptv?.acc.id]);
    if (sig !== this.featSig) {
      const sameTitle = this.featKey && h && this.featKey === HistoryCore.groupKey(h);
      this.featSig = sig;
      this.featKey = h ? HistoryCore.groupKey(h) : null;
      this.lastSlide = h ? this.slideLast(h, img, pct, lang) : null;
      const onLast = (this.slideAt || 0) === 0 && this.slideList()[0]?.id === 'last';
      if (!this.slideList().length) this.showSlide(null);
      else if (onLast || !this.slidesShown) this.showSlide(0, { keepArt: sameTitle });
      else this.drawDots();
    }
    if (!this.picksAt || Date.now() - this.picksAt > 30 * 60 * 1000 || this.picksLang !== lang) this.loadPicks(lang);
    this.slideTimer();
  },

  slideList() { return [this.lastSlide, ...(this.picks || [])].filter(Boolean); },

  /** The last thing watched, as the first slide. */
  slideLast(h, img, pct, lang) {
    const s = h.source || {};
    // A film or a series gets its scene across the screen; a song, a video, a channel or a page has its
    // picture big and sharp at the end side, fading under the title.
    const media = !(h.kind === 'iptv' && !s.live && ['movies', 'episode', 'series'].includes(s.streamType));
    return {
      id: 'last', media,
      title: HistoryCore.displayTitle(h, lang),
      by: (h.kind === 'music' || s.kind === 'music') && s.artist ? s.artist : this.sourceLabel(h),
      pct,
      button: { label: t('home.resume'), run: () => this.resume(h) },
      pic: async () => {
        // A song: a slowly moving wall of the songs you played and saved, with this one framed in front.
        if (h.kind === 'music' || s.kind === 'music') {
          const wall = await Home.musicWall(img);
          if (wall) return wall;
        }
        if (media) {
          const big = Home.bigArt(img);
          const url = (big !== img && await Home.size(big)) ? big : (await Home.size(img)) ? img : '';
          return url ? { url, mode: 'side' } : null;
        }
        const scene = await this.featureBackdrop(h).catch(() => '');
        if (scene && await Home.size(scene)) return { url: scene, mode: 'wide' };
        const d = await Home.size(img);
        return d ? { url: img, mode: d.w >= d.h * 1.3 ? 'wide' : 'tall' } : null;
      },
    };
  },

  /** Picks of different kinds for the slides, each on its own so one failing never takes the others. */
  async loadPicks(lang) {
    if (this.picksBusy) return;
    this.picksBusy = true;
    this.picksLang = lang;
    const tl = lang === 'ar' ? 'ar' : 'en';
    const go = (fn) => { if (this.screen !== 'iptv') this.go('iptv'); fn(); };
    const tmdbPick = async (kind) => {
      // The room server sleeps when nobody has used it for a while, and its first answer can take longer than
      // the app waits (13 seconds when tried). That first try lost the film and the series for half an hour,
      // so the banner showed two cards, not four. Now it tries again a few times while the server wakes up.
      let items = [];
      for (let k = 0; k < 4 && !items.length; k++) {
        if (k) await new Promise((r) => setTimeout(r, 4000));
        if (!Ratings.tmdbReady()) return null;
        items = ((await Ratings.fetchTrending(kind, tl).catch(() => null)) || []).filter((x) => x.backdrop);
      }
      if (!items.length) return null;
      // The film and the series take turns, like the singer: each opening of the app starts on the next of the
      // top trending titles, and the slide moves on when it comes round again once a while has passed. They
      // used to be the first title every time, so the same film and series stayed on the banner for days.
      // Titles that are in the playlist come first, so the button plays them straight away.
      const top = items.slice(0, 8);
      const inList = [];
      if (this.iptv) for (const x of top) inList.push(!!(await this.findInPlaylist(kind, x).catch(() => null)));
      const list = BannerTurns.choose(top, inList);
      const slide = { id: kind, media: false, by: t(kind === 'series' ? 'home.pickSeries' : 'home.pickFilm'), turn: 0, changedAt: 0 };
      const set = (k) => {
        const tm = list[k % list.length];
        slide.changedAt = Date.now();
        Object.assign(slide, {
          title: tm.title,
          button: { label: t('home.watch'), run: () => go(() => this.openTrending({ kind: tm.kind, name: tm.title, tm })) },
          pic: async () => (await Home.size(Home.tmdbBig(tm.backdrop)) ? { url: Home.tmdbBig(tm.backdrop), mode: 'wide' } : { url: tm.backdrop, mode: 'wide' }),
        });
      };
      slide.turn = BannerTurns.start(localStorage, 'sahra.trendTurn.' + kind, list.length);
      set(slide.turn);
      if (list.length > 1) slide.rotate = () => { if (BannerTurns.due(slide.changedAt, Date.now())) set(++slide.turn); };
      return slide;
    };
    // A song and a video picked for this person from what they play and watch (it used to be the most played
    // singer in Egypt and the top chart video). With nothing played yet, the chart's stand in.
    let chartsAsk = null;
    const chartsOnce = () => (chartsAsk ||= (async () => {
      if (typeof YTM === 'undefined') return null;
      let charts = await YTM.charts('EG').catch(() => null);
      if (!charts?.top?.length) charts = await YTM.charts().catch(() => null);
      if (charts?.top?.length) Home.chartArts = charts.top.map((x) => Home.midArt(x.art)).filter(Boolean);
      return charts;
    })());
    // The picks take turns, like the film and the series: each opening starts one further on, and the slide
    // moves on when it comes round again once a while has passed.
    const turns = (slide, key, list, fill) => {
      const set = (k) => { slide.changedAt = Date.now(); Object.assign(slide, fill(k % list.length)); };
      slide.turn = BannerTurns.start(localStorage, key, list.length);
      set(slide.turn);
      if (list.length > 1) slide.rotate = () => { if (BannerTurns.due(slide.changedAt, Date.now())) set(++slide.turn); };
      return slide;
    };
    const songPick = async () => {
      if (typeof YTM === 'undefined') return null;
      const charts = await chartsOnce();
      // The radios of the songs played most and liked, without what was just played.
      const radios = await Promise.all(Music.mixSeeds().slice(0, 3).map((x) => YTM.queue({ videoId: x.videoId }).catch(() => [])));
      let list = MusicHome.picks(radios, { played: Music.history().slice(0, 40), disliked: (x) => MusicUI.isDisliked(x) });
      if (!list.length) list = (charts?.top || []).filter((x) => x.videoId);
      if (!list.length) return null;
      return turns({ id: 'song', media: true, turn: 0, changedAt: 0 }, 'sahra.songTurn', list.slice(0, BannerTurns.MAX), (i) => {
        const s = list[i];
        const play = (k) => Music.play(list, k, { keep: true });
        return {
          title: s.title, by: t('home.pickSong') + (s.artist ? ' · ' + s.artist : ''),
          extra: () => el('div', { class: 'home-songs' }, list.slice(i + 1, i + 5).map((x, k) => el('button', { class: 'home-song', type: 'button', onclick: () => play(i + 1 + k), onpointerdown: () => AudioStreams?.warm?.(x.videoId) },
            el('span', { class: 'home-song-art', style: x.art ? `background-image:url("${x.art.replace(/"/g, '%22')}")` : '' }), el('span', { class: 'home-song-t' }, x.title)))),
          button: { label: t('home.listen'), run: () => play(i) },
          pic: async () => {
            const got = await Home.firstSize([Home.bigArt(s.art), s.art]);
            // The song's picture framed in front of a moving wall of the other picks.
            const tiles = Home.uniq([...list.map((x) => Home.midArt(x.art)), ...(Home.chartArts || [])]);
            if (!got) return tiles.length >= 3 ? { url: tiles[0], mode: 'wall', tiles, ar: '1 / 1' } : null;
            const { url, w, h } = got;
            if (tiles.length >= 3 && w < h * 1.3) return { url, mode: 'wall', tiles, ar: `${w} / ${h}` };
            return { url, mode: w >= h * 1.3 ? 'wide' : 'side' };
          },
        };
      });
    };
    const videoPick = async () => {
      if (typeof YouTube === 'undefined') return null;
      await YouTube.loadStatus().catch(() => null);
      // The same suggestions as the YouTube home: the account's own, else made from what was watched here.
      const fy = await YouTube.forYou().catch(() => null);
      const seen = new Set(YouTube.ytHistory().map((h) => h.source.yt));
      const fresh = (l) => (l || []).filter((v) => v.videoId && !v.watched && !seen.has(v.videoId));
      // First the channels they come back to (their subscriptions' new videos, then the suggestions).
      const signedIn = YouTube.status?.signedIn;
      const [subs, liked] = signedIn ? await Promise.all([YouTube.feed().catch(() => []), YouTube.liked().catch(() => [])]) : [[], []];
      // Much of the history (what came from YouTube) has no channel name: ask once for the latest ones, and keep it.
      let known = {};
      try { known = JSON.parse(localStorage.getItem('sahra.ytChannels') || '{}') || {}; } catch {}
      const channels = await Promise.all(YouTube.ytHistory().slice(0, 30).map(async (h) => {
        const id = h.source.yt;
        if (h.source.channel || known[id]) return h.source.channel || known[id];
        const j = await YouTube.webCached('next:' + id, 30 * 60000, 'next', { videoId: id }).catch(() => null);
        const got = j ? YTParse.watch(j).channel?.name || '' : '';
        if (got) known[id] = got;
        return got;
      }));
      try { localStorage.setItem('sahra.ytChannels', JSON.stringify(Object.fromEntries(Object.entries(known).slice(-200)))); } catch {}
      const watched = [...channels, ...liked.map((v) => v.channel)];
      let vids = BannerTurns.favorites(watched, fresh([...subs, ...(fy?.list || [])]));
      if (!vids.length) vids = fresh(fy?.list);
      if (!vids.length) vids = ((await chartsOnce())?.top || []).filter((x) => x.videoId);
      if (!vids.length) return null;
      return turns({ id: 'video', media: true, turn: 0, changedAt: 0 }, 'sahra.videoTurn', vids.slice(0, BannerTurns.MAX), (i) => {
        const v = vids[i], who = v.channel || v.artist || '';
        return {
          title: v.title, by: t('home.pickVideo') + (who ? ' · ' + who : ''),
          button: { label: t('home.play'), run: () => YouTube.play({ videoId: v.videoId, title: v.title, thumb: v.thumb || v.art }) },
          pic: async () => {
            for (const q of ['maxresdefault', 'sddefault', 'hqdefault']) {
              const url = `https://i.ytimg.com/vi/${encodeURIComponent(v.videoId)}/${q}.jpg`;
              const sz = await Home.size(url);
              if (sz && sz.w > 130) return { url, mode: 'wide' };
            }
            return null;
          },
        };
      });
    };
    // Each pick joins the slides the moment it arrives, so the dots show within seconds and never wait for
    // the slowest source. A later refresh swaps the whole set at once, so slides never move under the viewer.
    const first = !this.picks?.length;
    const fresh = [];
    const keep = (x) => x && x.title.toLowerCase() !== (this.lastSlide?.title || '').toLowerCase();
    const show = () => {
      if (!this.slidesShown && this.slideList().length) this.showSlide(0);
      else this.drawDots();
      this.slideTimer();
    };
    const add = (got) => {
      const items = (Array.isArray(got) ? got : [got]).filter(keep);
      if (!items.length) return;
      fresh.push(...items);
      if (first) { this.picks = fresh.slice(); show(); }
    };
    try {
      await Promise.all([
        tmdbPick('movies').catch(() => null).then(add),
        tmdbPick('series').catch(() => null).then(add),
        songPick().catch(() => null).then(add),
        videoPick().catch(() => null).then(add),
      ]);
      this.picks = fresh;
      // A film or a series that didn't come is asked for again on the next visit after five minutes, not thirty.
      this.picksAt = Date.now() - (Ratings.tmdbReady() && !fresh.some((x) => x.id === 'movies' || x.id === 'series') ? 25 * 60 * 1000 : 0);
    } finally { this.picksBusy = false; }
    show();
  },

  /** Show slide i (wraps around, so Back on the first slide shows the last); null clears the hero back to
   *  the greeting. (It used to be -1, so Back on the first slide emptied the top: just the greeting, no slide.) */
  showSlide(i, { keepArt } = {}) {
    const hero = $('#homeHero'), feat = $('#homeFeature'), slot = $('#homeResume'), art = $('#homeArt');
    if (!hero) return;
    const list = this.slideList();
    const wall = $('#homeWall'), cover = $('#homeCover');
    const offWall = () => { wall?.classList.remove('on'); cover?.classList.remove('on'); };
    if (i == null || !list.length) {
      this.slidesShown = false;
      hero.classList.add('empty'); hero.classList.remove('is-media');
      feat.replaceChildren(); slot.replaceChildren(); art.classList.remove('on', 'wide', 'tall', 'soft', 'side'); offWall();
      this.drawDots();
      return;
    }
    const n = ((i % list.length) + list.length) % list.length;
    const sl = list[n];
    // A slide with turns (the trending singer, film and series) shows its next one when it comes round again.
    if (sl.rotate && sl.seen && this.slideAt !== n) sl.rotate();
    if (sl.rotate) sl.seen = true;
    this.slideAt = n;
    this.slidesShown = true;
    const tok = this.slideTok = (this.slideTok || 0) + 1;
    const fill = () => {
      if (tok !== this.slideTok) return;
      hero.classList.remove('empty');
      hero.classList.toggle('is-media', !!sl.media);
      feat.replaceChildren(...this.slideWords(sl));
      slot.replaceChildren(this.slideButton(sl));
      hero.classList.remove('slide-out');
      this.drawDots();
    };
    // The words fade and the picture changes under them, so one slide never jumps into the next.
    const swapping = feat.childElementCount && !keepArt;
    if (swapping) { hero.classList.add('slide-out'); setTimeout(fill, 220); } else fill();
    if (!keepArt) { art.classList.remove('on'); offWall(); }
    const tries = { n: 0 };
    const pic = () => sl.pic().catch(() => null).then((p) => {
      if (tok !== this.slideTok) return;
      // Nothing loaded (a weak connection): ask once more a little later while this slide is still on.
      if (!p) { art.classList.remove('on'); offWall(); if (tries.n++ < 1) setTimeout(() => { if (tok === this.slideTok) pic(); }, 4000); return; }
      setTimeout(() => {
        if (tok !== this.slideTok) return;
        if (p.mode === 'wall' && wall && cover) {
          art.classList.remove('on');
          Home.fillWall(wall, p.tiles);
          cover.style.setProperty('--cover-img', `url("${p.url.replace(/"/g, '%22')}")`);
          cover.style.setProperty('--cover-ar', p.ar || '1 / 1');
          wall.classList.add('on'); cover.classList.add('on');
          return;
        }
        offWall();
        art.style.setProperty('--feat-img', `url("${p.url.replace(/"/g, '%22')}")`);
        art.classList.remove('wide', 'tall', 'soft', 'side');
        art.classList.add('on', p.mode);
      }, keepArt ? 0 : 260);
    });
    pic();
  },

  /** A slide's words: the title, who or what it is (and how far you got), and its extra row. */
  slideWords(sl) {
    return [
      el('h2', { class: 'home-title', title: sl.title }, sl.title),
      el('p', { class: 'home-meta' }, el('span', { class: 'home-by' }, sl.by || ''),
        sl.pct ? el('i', { class: 'home-bar', 'aria-hidden': 'true' }, el('i', { style: `width:${sl.pct}%` })) : null,
        sl.pct ? el('span', { class: 'home-pct' }, `${Math.round(sl.pct)}%`) : null),
      // replaceChildren() writes a null as the word "null", so only real nodes go in.
      ...(sl.extra ? [sl.extra()] : [])];
  },
  slideButton(sl) {
    return el('button', { class: 'btn btn-primary btn-lg home-resume', type: 'button', onclick: sl.button.run }, icon('i-play'), sl.button.label);
  },

  /** The top keeps one height whatever the slide: every slide's words are laid out once, out of sight, at
   *  the screen's width, and the tallest sets the height. Before, a two-line title or a row of songs made
   *  the top grow and shrink as the slides changed, and everything under it moved up and down. */
  lockHeroHeight() {
    const hero = $('#homeHero');
    if (!hero) return;
    const list = this.slidesShown ? this.slideList() : [];
    const box = hero.parentElement;
    const cs = getComputedStyle(box);
    const width = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const sig = width + '|' + list.map((x) => [x.title, x.by, x.media ? 1 : 0, x.pct ? 1 : 0, x.extra ? 1 : 0].join('~')).join('§');
    if (sig === this.heroSig) return;
    this.heroSig = sig;
    hero.style.minHeight = '';
    if (list.length < 2 || width <= 0) return;
    const probe = hero.cloneNode(true);
    probe.removeAttribute('id');
    probe.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    probe.classList.remove('slide-out', 'empty');
    probe.setAttribute('aria-hidden', 'true');
    Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', pointerEvents: 'none', top: '0', insetInlineStart: '0', width: width + 'px', minHeight: '' });
    const feat = probe.querySelector('.home-feature'), slot = probe.querySelector('.home-resume-slot');
    box.append(probe);
    let tallest = 0;
    try {
      for (const sl of list) {
        probe.classList.toggle('is-media', !!sl.media);
        feat?.replaceChildren(...this.slideWords(sl));
        slot?.replaceChildren(this.slideButton(sl));
        tallest = Math.max(tallest, probe.offsetHeight);
      }
    } catch { tallest = 0; }
    probe.remove();
    if (tallest) hero.style.minHeight = Math.ceil(tallest) + 'px';
  },

  /** The bar under the top: one short line per slide, like stories. The slide on show fills over 8 seconds,
   *  the ones already seen stay lit, the rest wait faint; a count and the arrows sit at its end. */
  drawDots() {
    const hero = $('#homeHero');
    if (!hero) return;
    let nav = $('#homeSlides');
    const list = this.slideList();
    if (!nav) {
      nav = el('div', { class: 'home-slides', id: 'homeSlides' });
      hero.append(nav);
      // The pointer on the top holds the filling dot where it is; leaving lets it fill on from there.
      hero.addEventListener('pointerenter', () => { this.slideHold = true; this.fillAnim?.pause(); });
      hero.addEventListener('pointerleave', () => { this.slideHold = false; this.slideTimer(); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.slideTimer(); });
      // Phones: a sideways swipe on the top moves to the next or previous slide.
      let sx = null, sy = null;
      hero.addEventListener('touchstart', (e) => { const p = e.touches[0]; sx = p.clientX; sy = p.clientY; }, { passive: true });
      hero.addEventListener('touchend', (e) => {
        if (sx == null) return;
        const p = e.changedTouches[0], dx = p.clientX - sx, dy = p.clientY - sy;
        sx = null;
        if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5 || this.slideList().length < 2) return;
        const fwd = (dx < 0) !== (document.dir === 'rtl');
        this.showSlide((this.slideAt || 0) + (fwd ? 1 : -1));
        this.slideTimer(true);
      }, { passive: true });
    }
    if (!this.heroResize) {
      let rt = 0;
      this.heroResize = () => { clearTimeout(rt); rt = setTimeout(() => this.lockHeroHeight(), 150); };
      addEventListener('resize', this.heroResize);
    }
    this.lockHeroHeight();
    const prev = this.fillAnim;
    // Redrawn for the same slide (a pick arrived), the fill carries on from where it was.
    const from = prev && prev.slideAt === this.slideAt ? prev.currentTime || 0 : 0;
    prev?.cancel();
    this.fillAnim = null;
    if (list.length < 2 || !this.slidesShown) { nav.replaceChildren(); return; }
    const step = (d) => { this.showSlide((this.slideAt || 0) + d); this.slideTimer(true); };
    const rtl = document.dir === 'rtl';
    const fill = el('i', { class: 'home-dot-fill', 'aria-hidden': 'true' });
    const at = this.slideAt || 0;
    nav.replaceChildren(
      el('div', { class: 'home-segs' },
        ...list.map((x, k) => el('button', { class: 'home-dot' + (k === at ? ' on' : k < at ? ' done' : ''), type: 'button', 'aria-label': x.title, 'aria-current': k === at ? 'true' : null, onclick: () => { this.showSlide(k); this.slideTimer(true); } },
          el('i', { class: 'home-dot-track', 'aria-hidden': 'true' }, k === at ? fill : null)))),
      el('span', { class: 'home-count', 'aria-hidden': 'true' }, el('b', {}, String(at + 1)), ' / ' + list.length),
      el('button', { class: 'home-slide-arrow prev', type: 'button', 'aria-label': t('home.prevSlide'), onclick: () => step(-1) }, icon(rtl ? 'i-chevron' : 'i-back')),
      el('button', { class: 'home-slide-arrow next', type: 'button', 'aria-label': t('home.nextSlide'), onclick: () => step(1) }, icon(rtl ? 'i-back' : 'i-chevron')));
    // The dot of the slide on show is a short bar that fills over 8 seconds; full, the next slide comes and
    // this bar shrinks back to a dot. With reduced motion the bar stays full and nothing moves by itself.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !fill.animate) return;
    const a = fill.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: Home.SLIDE_MS, easing: 'linear', fill: 'forwards' });
    a.slideAt = this.slideAt;
    a.currentTime = Math.min(from, Home.SLIDE_MS);
    a.onfinish = () => {
      if (this.fillAnim !== a) return;
      if (this.screen !== 'menu' || document.hidden) { this.slideDue = true; return; }
      this.showSlide((this.slideAt || 0) + 1);
    };
    if (this.slideHold || this.screen !== 'menu') a.pause();
    this.fillAnim = a;
  },

  /** Keeps the filling dot going while the start screen shows and the pointer is off the top; restart
   *  sends it back to empty. A slide that came due while away moves on when the start screen is back. */
  slideTimer(restart) {
    const a = this.fillAnim;
    if (!a) return;
    if (restart) a.currentTime = 0;
    if (this.screen !== 'menu' || document.hidden) { a.pause(); return; }
    if (this.slideDue) { this.slideDue = false; this.showSlide((this.slideAt || 0) + 1); return; }
    if (!this.slideHold && a.playState !== 'finished') a.play();
  },

  /** A wide scene for a title on the start screen: the playlist's own backdrop (Xtream has one for most
   *  films and series), else TMDB's. '' for live channels and anything that isn't from IPTV. */
  async featureBackdrop(h) {
    const s = h.source || {};
    if (h.kind !== 'iptv' || s.live || s.streamType === 'live') return '';
    this.artCache = this.artCache || new Map();
    const key = HistoryCore.groupKey(h);
    if (this.artCache.has(key)) return this.artCache.get(key);
    let url = '';
    const ours = this.iptv && hostOf(this.iptv.acc.server || '') === s.host;
    if (ours) {
      try {
        const info = s.streamType === 'movies' ? await this.iptv.vodInfo(s.streamId) : s.seriesId ? (await this.iptv.seriesInfo(s.seriesId)).info : null;
        const bd = info && (Array.isArray(info.backdrop_path) ? info.backdrop_path[0] : info.backdrop_path);
        if (bd && /^https?:/i.test(bd)) url = bd;
      } catch { /* the provider may not have it; Cinemeta next */ }
    }
    if (!url) {
      const seed = HistoryCore.suggestSeeds([h], 1)[0];
      if (seed) {
        // Cinemeta first: it needs no server of ours, which may be asleep or out of reach.
        const year = seed.kind === 'series' ? '' : Ratings.cleanTitle(s.title || h.title).year;
        url = await Ratings.wideArt(seed.kind, seed.title, year).catch(() => '');
        if (!url) url = (await Ratings.findTitle(seed.kind, seed.title).catch(() => null))?.backdrop || '';
      }
    }
    if (url || ours) this.artCache.set(key, url); // without the playlist yet, ask again once it's there
    return url;
  },

  /** Start screen: "Suggested from IPTV", titles in the playlist picked for this person.
   *  Built from what they watched lately (newer, and watched through, counts more): TMDB's "if you liked this"
   *  for each title, plus well-rated titles in the genres and language they watch most. Ranked by how well each
   *  fits and by its IMDb rating (under 6.5 is left out), with nothing they already watched or are in the
   *  middle of. With no history yet it shows the best-rated popular titles. */
  async renderSuggest() {
    const box = $('#homeSuggest');
    if (!box) return;
    if (!Ratings.tmdbReady() || !this.iptv) { this.suggestSig = null; box.replaceChildren(); return; }
    const lang = settings.get().lang;
    const tl = lang === 'ar' ? 'ar' : 'en';
    const seeds = HistoryCore.suggestSeeds(Account.history, 5);
    const sig = JSON.stringify([lang, this.iptv.acc.id, this.iptvReady === this.iptv.acc.id, seeds]);
    if (sig === this.suggestSig) return;
    this.suggestSig = sig;
    const live = () => this.suggestSig === sig && box.isConnected;
    // Nothing to show this time (TMDB's server still waking up, or the playlist's full list not read yet,
    // as on a phone on a slow line): forget this try so the next visit to the start screen asks again, and
    // ask once more by itself in a minute. Why it came out empty goes in the problem log.
    const again = (why) => {
      if (this.suggestSig !== sig) return;
      this.suggestSig = null;
      window.sahra?.diag?.('suggest', why);
      clearTimeout(this._sgRetry);
      if ((this._sgTries = (this._sgTries || 0) + 1) <= 5) this._sgRetry = setTimeout(() => { if (this.screen === 'menu') this.renderSuggest(); }, 60000 * this._sgTries);
    };
    this._plFail = '';
    const hits = await Promise.all(seeds.map((x) => Ratings.findTitle(x.kind, x.title).catch(() => null)));
    if (!live()) return;
    const recs = await Promise.all(seeds.map((x, i) => (hits[i] ? Ratings.recommendations(x.kind, hits[i].tmdbId, tl) : [])));
    if (!live()) return;
    // What they like: genres and language of what they watched, each counted by how much that title counts.
    const taste = { genres: {}, langs: {} }, byKind = { movies: {}, series: {} }, lists = [];
    seeds.forEach((x, i) => {
      const h = hits[i];
      if (!h) return;
      for (const g of h.genreIds || []) { taste.genres[g] = (taste.genres[g] || 0) + x.weight; byKind[x.kind][g] = (byKind[x.kind][g] || 0) + x.weight; }
      if (h.lang) taste.langs[h.lang] = (taste.langs[h.lang] || 0) + x.weight;
      if (recs[i].length) lists.push({ weight: x.weight, seed: x.title, // the name as watched in the playlist, never TMDB's translation
           items: recs[i] });
    });
    const top = (o, n) => Object.entries(o).sort((p, q) => q[1] - p[1]).slice(0, n).map(([k]) => k);
    const mainLang = top(taste.langs, 1)[0] || null;
    const strongest = Math.max(0, ...seeds.map((x) => x.weight));
    const picks = await Promise.all(['series', 'movies'].filter((k) => Object.keys(byKind[k]).length).map((k) =>
      Ratings.discover(k, { genres: top(byKind[k], 2), lang: mainLang, uiLang: tl }).catch(() => [])));
    if (!live()) return;
    for (const items of picks) if (items.length) lists.push({ weight: strongest * 0.5, items });
    if (lists.reduce((n, l) => n + l.items.length, 0) < 20) {
      for (const kind of ['series', 'movies']) lists.push({ weight: lists.length ? 0.15 : 1, items: (await Ratings.fetchTrending(kind, tl).catch(() => null)) || [] });
      if (!live()) return;
    }
    const watched = (Account.history || []).map((r) => HistoryCore.cleanName((r.source && r.source.seriesName) || (HistoryCore.parseEpisodeTitle(r.title) || {}).name || r.title));
    const opts = { taste, skip: [...seeds.map((x) => x.title), ...watched], max: 60 };
    // A first order from TMDB's own scores, then the IMDb rating (the one the app shows) for the best of them.
    const imdb = new Map(), first = Ratings.rankSuggestions(lists, opts).slice(0, 36);
    for (let i = 0; i < first.length; i += 6) {
      await Promise.all(first.slice(i, i + 6).map(async (tm) => {
        const r = await Ratings.imdbFor(tm.kind, tm.tmdbId).catch(() => null);
        if (Number.isFinite(r)) imdb.set(`${tm.kind}:${tm.tmdbId}`, r);
      }));
      if (!live()) return;
    }
    const inList = [], shown = new Set();
    for (const tm of Ratings.rankSuggestions(lists, { ...opts, imdb })) {
      if (inList.length >= 16) break;
      const match = await this.findInPlaylist(tm.kind, tm).catch(() => null);
      if (!live()) return;
      const key = match && `${tm.kind}:${match.id ?? match.name}`;
      if (match && !shown.has(key)) { shown.add(key); inList.push({ tm, match }); }
      await new Promise((r) => setTimeout(r)); // a big playlist: let the screen breathe between titles
    }
    if (!inList.length) {
      box.replaceChildren();
      const tmdbDown = seeds.length ? !hits.some(Boolean) : !lists.some((l) => l.items.length);
      return again(tmdbDown ? 'no answer from TMDB' : this._plFail || (lists.some((l) => l.items.length) ? 'no suggested title is in the playlist' : 'no titles from TMDB'));
    }
    this._sgTries = 0;
    // "Because you watched …": the one or two watched titles behind most of the row.
    const count = new Map();
    for (const { tm } of inList) if (tm.seed) count.set(tm.seed, (count.get(tm.seed) || 0) + 1);
    const why = top(Object.fromEntries(count), 2);
    const whyText = why.length ? t('sg.because', { t: why.join(lang === 'ar' ? ' و' : ' and ') }) : t(seeds.length ? 'sg.taste' : 'sg.popular');
    const go = (fn) => { if (this.screen !== 'iptv') this.go('iptv'); fn(); };
    const card = ({ tm, match }, i) => {
      const img = tm.poster || match.logo;
      const name = HistoryCore.cleanName(match.name || '') || tm.title; // the playlist's own name, never translated
      return el('button', { class: 'sg-card', type: 'button', title: name, style: `--i:${i}`, onclick: () => go(() => this.openDetail(match)) },
        el('span', { class: 'sg-img', style: img ? `background-image:url("${img.replace(/"/g, '%22')}")` : '' }, img ? null : name,
          tm.rating ? el('span', { class: 'sg-tag', title: imdb.has(`${tm.kind}:${tm.tmdbId}`) ? 'IMDb' : 'TMDB' }, `★ ${tm.rating.toFixed(1)}`) : null),
        el('b', {}, name),
        el('small', {}, [t(tm.kind === 'series' ? 'where.series' : 'where.movie'), tm.year].filter(Boolean).join(' · ')));
    };
    box.replaceChildren(el('section', { class: 'sg-row' },
      el('div', { class: 'cw-head' }, el('h3', {}, t('sg.iptv'), el('span', { class: 'sg-why' }, whyText))),
      el('div', { class: 'cw-row' }, inList.map(card))));
  },

  /** Start screen: a "Continue watching" row, like the streaming apps, one click to carry on.
   *  Each card has its own remove button; "Clear all" asks first. Both can be undone. */
  renderSideRecent() {
    this.renderHomeFeature();
    this.renderSuggest();
    const box = $('#sideRecent');
    const lang = settings.get().lang;
    const all = HistoryCore.visible(Account.history);
    this.pushWidget(all, lang);
    // Filter chips: one per kind that has something to continue, plus All.
    const songs = HistoryCore.visible(Account.history, 'music');
    const cats = HistoryCore.CATEGORIES.filter((c) => c === 'all' || (c === 'music' ? songs.length : all.some((h) => HistoryCore.category(h) === c)));
    let cat = localStorage.getItem('sahra.cwFilter') || 'all';
    if (!cats.includes(cat)) cat = 'all';
    // The whole history is here: the first cards now, more as the row is scrolled to its end.
    const CW_STEP = 24;
    if (this._cwCat !== cat) { this._cwCat = cat; this._cwShown = CW_STEP; }
    const found = HistoryCore.visible(Account.history, cat), items = found.slice(0, this._cwShown);
    // The start screen re-renders on every room, friend and progress update: rebuild this row only when what
    // it shows changed, so the cards don't flash and replay their entrance (and an open "Clear all?" stays).
    const sig = JSON.stringify([lang, cat, cats, items.map((h) => [h.key, h.title, h.kind, h.source?.image || h.source?.art || '', h.duration ? Math.round((h.position / h.duration) * 100) : 0])]);
    if (sig === this.recentSig) return;
    const firstShow = this.recentSig === undefined;
    this.recentSig = sig;
    if (!all.length && !songs.length) return box.replaceChildren();
    const scrolled = box.querySelector('.cw-row')?.scrollLeft || 0;
    box.classList.toggle('cw-static', !firstShow && !this._cwSwitch); // only the first appearance animates
    box.classList.toggle('cw-switch', !!this._cwSwitch); // a filter chip pressed: the cards come in quickly
    this._cwSwitch = false;
    const actions = el('div', { class: 'cw-actions' });
    const showClear = () => actions.replaceChildren(el('button', { class: 'cw-clear', type: 'button', onclick: askClear }, icon('i-trash'), t('cw.clear')));
    const askClear = () => {
      const no = el('button', { class: 'cw-clear', type: 'button', onclick: showClear }, t('common.cancel'));
      actions.replaceChildren(el('span', { class: 'cw-ask' }, t('cw.clearAsk')),
        el('button', { class: 'cw-clear cw-yes', type: 'button', onclick: () => this.clearRecent() }, t('cw.yes')), no);
      no.focus();
    };
    showClear();
    const chips = cats.length > 2 ? el('div', { class: 'cw-filters', role: 'tablist', 'aria-label': t('cw.filter') }, cats.map((c) => el('button', {
      class: 'chip' + (c === cat ? ' active' : ''), type: 'button', role: 'tab', 'aria-selected': c === cat ? 'true' : 'false',
      onclick: (e) => {
        if (c === cat) return;
        // The chip lights up at once and the cards fade out, then the new ones come in.
        e.currentTarget.parentElement.querySelectorAll('.chip').forEach((b) => { const on = b === e.currentTarget; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
        box.querySelector('.cw-row')?.classList.add('cw-fading');
        clearTimeout(this._cwT);
        this._cwT = setTimeout(() => { localStorage.setItem('sahra.cwFilter', c); this._cwSwitch = true; this.renderSideRecent(); }, 150);
      },
    }, t('cw.f.' + c)))) : null;
    box.replaceChildren(el('div', { class: 'cw-head' }, el('h3', {}, t('browse.continue')), actions), chips || '', el('div', { class: 'cw-row' }, items.map((h, i) => {
      const pct = h.duration ? Math.min(100, (h.position / h.duration) * 100) : 0;
      const img = h.source?.image || h.source?.art || '';
      const name = HistoryCore.displayTitle(h, lang);
      const item = el('div', { class: 'cw-item', style: `--i:${i}` });
      const art = el('span', { class: 'cw-img', style: img ? `background-image:url("${img.replace(/"/g, '%22')}")` : '' },
        img ? null : el('span', { class: 'ph' }, shortLabel(name)),
        el('span', { class: 'cw-play', 'aria-hidden': 'true' }, icon('i-play')),
        pct ? el('i', { class: 'cw-bar' }, el('i', { style: `width:${pct}%` })) : null);
      this.fitCardArt(art, h, img);
      item.append(el('button', { class: 'cw-card', type: 'button', title: name, onclick: () => this.resume(h) },
        art,
        el('span', { class: 'cw-text' }, el('b', {}, name), el('small', {}, this.sourceLabel(h)))),
      el('button', { class: 'cw-remove', type: 'button', title: t('cw.remove'), 'aria-label': `${t('cw.remove')}: ${name}`, onclick: () => this.removeRecent(h, item) }, icon('i-x')));
      return item;
    })));
    if (!items.length) box.querySelector('.cw-row').append(el('p', { class: 'muted cw-none' }, t('cw.noneHere')));
    const row = box.querySelector('.cw-row');
    if (scrolled) row.scrollLeft = scrolled;
    if (found.length > items.length) row.addEventListener('scroll', () => {
      // Once the scroll has settled, so new cards don't cut it short.
      clearTimeout(this._cwMoreT);
      this._cwMoreT = setTimeout(() => {
        // Math.abs: in Arabic the row scrolls towards negative numbers.
        if (!row.isConnected || Math.abs(row.scrollLeft) + row.clientWidth < row.scrollWidth - 600) return;
        this._cwShown = items.length + CW_STEP;
        this.renderSideRecent();
      }, 120);
    }, { passive: true });
  },

  /** Continue watching cards are wide and posters are tall. A title gets its wide scene instead (kept for
   *  the next start); a poster with none is shown whole over a blurred copy of itself. */
  fitCardArt(box, h, img) {
    const css = (url) => `url("${url.replace(/"/g, '%22')}")`;
    const load = (url) => new Promise((done) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = url; });
    if (!this.cwArt) { try { this.cwArt = JSON.parse(localStorage.getItem('sahra.cwArt')) || {}; } catch { this.cwArt = {}; } }
    const key = HistoryCore.groupKey(h);
    const keep = () => { try { localStorage.setItem('sahra.cwArt', JSON.stringify(this.cwArt)); } catch {} };
    let wide = false;
    const showWide = (url) => {
      wide = true;
      box.classList.remove('poster');
      box.querySelectorAll('.cw-blur, .cw-poster').forEach((x) => x.remove());
      box.querySelector('.ph')?.remove();
      box.style.backgroundImage = css(url);
    };
    const showPoster = async () => {
      const pic = img ? await load(img) : null;
      if (wide || !pic || pic.naturalWidth >= pic.naturalHeight * 1.2) return false;
      box.classList.add('poster');
      box.style.backgroundImage = '';
      box.prepend(el('span', { class: 'cw-blur', style: `background-image:${css(img)}` }), el('span', { class: 'cw-poster', style: `background-image:${css(img)}` }));
      return true;
    };
    const find = async () => {
      const tall = await showPoster();
      // Outside IPTV only a tall poster needs a scene: video pictures are wide already.
      if (h.kind !== 'iptv' && !tall) return;
      // One title at a time: a row can hold many, and each asks the playlist or a title database.
      this.cwArtQueue = (this.cwArtQueue || Promise.resolve()).then(async () => {
        const url = await (h.kind === 'iptv' ? this.featureBackdrop(h) : this.posterBackdrop(h));
        if (!url || !(await load(url))) return;
        this.cwArt[key] = url;
        keep();
        showWide(url);
      }).catch(() => {});
    };
    const saved = this.cwArt[key];
    if (!saved) return find();
    showWide(saved);
    load(saved).then((pic) => {
      if (pic) return;
      // The saved address stopped working: back to the poster, and ask again.
      delete this.cwArt[key];
      this.artCache?.delete(key);
      keep();
      wide = false;
      box.style.backgroundImage = img ? css(img) : '';
      find();
    });
  },

  /** A wide scene for a film or series watched on a site (Stardima, a pasted link), or ''. */
  async posterBackdrop(h) {
    const url = h.source?.url || '';
    if (/youtu\.?be|tiktok|instagram|facebook/i.test(url)) return '';
    const name = String(h.title || '').split(' · ')[0];
    const kind = String(h.title || '').includes(' · ') || /\/(tvshow|series)\//i.test(url) ? 'series' : 'movies';
    return (await Ratings.wideArt(kind, name).catch(() => '')) || (await Ratings.findTitle(kind, name).catch(() => null))?.backdrop || '';
  },

  async removeRecent(h, item) {
    item.classList.add('removing');
    await new Promise((r) => setTimeout(r, 220));
    // The row shows one card per title: take every saved entry with that title.
    const removed = await Account.removeHistory(Account.history.filter((x) => x.title === h.title || HistoryCore.sameTitle(x, h)).map((x) => x.key));
    toast(t('cw.removed'), 6000, { label: t('cw.undo'), onclick: () => Account.restoreHistory(removed) });
  },

  async clearRecent() {
    const removed = await Account.removeHistory(Account.history.map((x) => x.key));
    toast(t('cw.cleared'), 8000, { label: t('cw.undo'), onclick: () => Account.restoreHistory(removed) });
  },

  /** Android's "Continue watching" home screen widget shows the newest unfinished title that isn't a song
   *  (songs have their own widget, "Now playing"). Sent only when what it shows changes. */
  pushWidget(all, lang) {
    const api = window.sahra?.widget;
    if (!api) return;
    const h = all.find((x) => HistoryCore.category(x) !== 'music');
    let d = { key: '' };
    if (h) {
      const full = HistoryCore.displayTitle(h, lang);
      const cut = full.indexOf(' · ');
      const name = cut > 0 ? full.slice(0, cut) : full;
      const ep = cut > 0 ? full.slice(cut + 3) : '';
      const leftMin = h.duration && h.position < h.duration ? Math.max(1, Math.round((h.duration - h.position) / 60)) : 0;
      d = {
        key: h.key, title: name, sub: [ep, this.sourceLabel(h)].filter(Boolean).join(' · '),
        left: leftMin ? t('ml.sleepLeft', { n: leftMin }) : '',
        pct: h.duration ? Math.min(1, h.position / h.duration) : 0,
        image: h.source?.image || h.source?.art || '',
      };
    }
    Object.assign(d, { label: t('browse.continue'), play: t('cw.play'), empty: t('browse.cwEmpty'), nowPlaying: t('ml.nowPlaying'), musicEmpty: t('widget.musicEmpty') });
    const sig = JSON.stringify([d.key, d.title, d.sub, d.left, Math.round(d.pct * 100), d.image, d.label, lang]);
    if (sig === this.widgetSig) return;
    this.widgetSig = sig;
    api.update(d);
  },

  /** A home screen widget opened Sahra: carry on watching, or play / open music. */
  bindWidgets() {
    window.sahra?.widget?.onOpen(({ what, key }) => {
      if (what === 'continue') {
        const h = key && Account.history.find((x) => x.key === key);
        if (h) return this.resume(h);
        return this.go('menu');
      }
      // The widget opens the song screen, as a music app does: the song loaded now (started again if it
      // was paused, for its play button), or the last song played, started again.
      if (what === 'music-open' || what === 'music-play') {
        if (Player.adapter instanceof MusicAdapter) {
          this.musicUnderSong();
          SongSheet.open();
          if (what === 'music-play' && Player.adapter.last?.paused) Player.adapter.toggle();
          return;
        }
        const last = HistoryCore.visible(Account.history, 'music')[0] || Account.history.find((x) => HistoryCore.category(x) === 'music');
        if (last) { if (last.source?.kind === 'music') this.musicUnderSong(); return this.resume(last); }
      }
      if (what === 'music' || what === 'music-play' || what === 'music-open') return this.go('music');
    });
  },

  /** Put the music page the song came from under the song screen, so closing the song returns there and not to the home screen. */
  musicUnderSong() {
    if (this.screen === 'player' || typeof Music === 'undefined') return;
    if (this.screen !== 'music') this.go('music', { instant: true });
    Music.showOrigin();
  },

  resume(h) {
    const s = h.source || {};
    // A film or a series episode from a playlist opens its info page; Continue is the first button there.
    if (s.kind === 'iptv' && !s.live && (s.streamType === 'movies' || s.streamType === 'episode') && !h.direct) return this.openTitleFromHistory(h);
    if (s.kind === 'iptv') {
      const url = IPTV.resolveForGuest(s, this.accounts);
      if (!url) return toast('Add the playlist this came from to play it again.');
      this.startPlayback('media', s, { url, live: s.live }, !s.live && h.position > 5 ? h.position : 0);
    } else if (s.kind === 'music') Music.play([{ ...s }], 0, { keepOrigin: true });
    else if (s.yt) YouTube.play({ videoId: s.yt, title: s.title, thumb: s.image }, { at: HistoryCore.resumeAt(h) });
    else if (s.platform === 'stardima' && typeof Stardima !== 'undefined') Stardima.openFromHistory(h);
    else if (s.platform === 'mycima' && typeof Mycima !== 'undefined') Mycima.openFromHistory(h);
    else if (s.url) this.openLink(s.url, s.platform ? s.title : undefined, s.platform && h.position > 5 ? { resumeAt: h.position, resumeDur: h.duration } : undefined);
  },

  /** Continue watching → the title's info page in the IPTV screen (switching to the playlist it came from). */
  async openTitleFromHistory(h) {
    const s = h.source;
    const acc = this.accounts.find((a) => a.type === 'xtream' && hostOf(a.server) === s.host);
    if (!acc) return toast('Add the playlist this came from to play it again.');
    if (this.iptv?.acc.id !== acc.id) await this.activate(acc.id);
    let item = null;
    if (s.streamType === 'movies') item = { kind: 'movies', id: String(s.streamId), ext: s.ext, name: s.title, logo: s.image || '' };
    else if (s.seriesId) item = { kind: 'series', id: String(s.seriesId), name: s.seriesName || s.title, logo: s.image || '' };
    else {
      // Saved before episodes knew their series: find the series by the name in the title.
      const p = HistoryCore.parseEpisodeTitle(h.title);
      const all = p ? await this.iptv.items('series', 'all').catch(() => []) : [];
      const want = p && p.name.toLowerCase();
      const hit = want && all.find((x) => HistoryCore.cleanName(x.name).toLowerCase() === want);
      if (hit) item = hit;
    }
    if (!item) return this.resume({ ...h, direct: true });
    if (this.screen !== 'iptv') this.go('iptv');
    this.openDetail(item);
  },

  /** The saved place for a playlist title: the series' entry (any episode) or the film's. */
  savedFor(item) {
    const host = this.iptv && hostOf(this.iptv.acc.server || '');
    const name = HistoryCore.cleanName(item.name).toLowerCase();
    return Account.history.find((h) => {
      const s = h.source || {};
      if (s.kind !== 'iptv' || s.host !== host) return false;
      if (item.kind === 'movies') return s.streamType === 'movies' && String(s.streamId) === String(item.id);
      if (item.kind === 'series') return s.streamType === 'episode' && (String(s.seriesId) === String(item.id) || (!s.seriesId && (HistoryCore.parseEpisodeTitle(h.title)?.name || '').toLowerCase() === name));
      if (item.kind === 'episode') return s.streamType === 'episode' && String(s.streamId) === String(item.id);
      return false;
    }) || null;
  },

  saveProgress() {
    if (!Player.source || !['media', 'web', 'music'].includes(Player.kind) || !Player.adapter) return;
    // Streaming platforms: remember the episode or film page itself (its address, title and picture), not the
    // platform's home page or a video address whose token expires, so Continue watching opens it again.
    const page = Player.source.page || (Player.source.platform && Player.adapter.meta && { ...Player.adapter.meta, platform: Player.source.platform, site: Player.source.site });
    if (page || Player.source.platform) {
      if (!page?.url || !page.title) return; // browsing, nothing played yet
      const st = Player.adapter.state();
      if (st.time < 5) return;
      const dur = Player.adapter.video ? Player.adapter.video.duration : (page.duration ?? st.duration);
      if (!(dur >= 300)) return; // trailers, previews and adverts that play on the platform's pages are not saved
      Account.saveProgress({ kind: 'web', url: page.url, title: page.title, image: page.image || undefined, platform: page.platform, site: page.site, ...(page.season ? { season: page.season, number: page.number } : {}) }, st.time, dur).catch(() => {});
      return;
    }
    // A plain pasted web page (no YouTube video, nothing found playing on it) belongs to Recent links only.
    if (Account.isLinkOnlySource(Player.source)) return;
    const st = Player.adapter.state();
    if (st.paused && st.time === 0) return;
    // A YouTube video in its first seconds: nothing to save yet, and a place saved before stays until it plays on.
    if (Player.source.yt && st.time < 5) return;
    // The YouTube player has no video element here: its length comes with its reported state.
    const dur = Player.adapter.video ? Player.adapter.video.duration : (st.duration ?? NaN);
    // An episode watched to the end: the series' place moves on to the next episode, from its start.
    const nx = Player.source.seriesId && dur > 0 && st.time / dur > HistoryCore.FINISHED && EpisodesUI.nav && EpisodesUI.next();
    if (nx && this.iptv) {
      const it = EpisodesUI.itemFor(nx);
      Account.saveProgress({ ...this.iptv.roomSource(it), image: it.logo || undefined }, 0, NaN, { finished: { id: Player.source.streamId, dur } }).catch(() => {});
      return;
    }
    Account.saveProgress(Player.source, st.time, dur).catch(() => {});
  },

  // ---------- Sign in ----------
  bindAuth() {
    let mode = 'signin';
    const authProblem = (user, pass) => {
      const u = user.trim();
      if (u.includes('@')) return 'auth.badEmail';
      if (!/^[A-Za-z0-9_.]{3,20}$/.test(u)) return 'auth.badUser';
      return pass.length < 6 ? 'auth.badPass' : '';
    };
    $$('[data-auth]').forEach((b) => b.addEventListener('click', () => {
      mode = b.dataset.auth;
      $$('[data-auth]').forEach((x) => x.classList.toggle('active', x === b));
      $$('.signup-only').forEach((n) => n.classList.toggle('hidden', mode !== 'signup'));
      $$('.signin-only').forEach((n) => n.classList.toggle('hidden', mode !== 'signin'));
      $('#authSubmit').textContent = t(mode === 'signup' ? 'auth.signup' : 'auth.signin');
      $('#authPass').autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
      $('#authMsg').textContent = '';
    }));
    $('#authForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = $('#authMsg');
      if (!Account.configured) { msg.className = 'form-msg err'; msg.textContent = 'Online accounts are not set up yet. Continue without an account for now.'; return; }
      // Said in words here: Android's web view shows no bubble for a box that breaks its rule, so the button did nothing.
      const bad = authProblem($('#authUser').value, $('#authPass').value);
      if (bad) { msg.className = 'form-msg err'; msg.textContent = t(bad); return; }
      msg.className = 'form-msg';
      msg.textContent = mode === 'signup' ? 'Creating your account…' : 'Signing in…';
      $('#authSubmit').disabled = true;
      try {
        if (mode === 'signup') await Account.signUp($('#authUser').value, $('#authPass').value, $('#authName').value.trim());
        else await Account.signIn($('#authUser').value, $('#authPass').value);
        $('#authPass').value = '';
        msg.textContent = '';
        this.go('menu', { replace: true });
      } catch (err) { msg.className = 'form-msg err'; msg.textContent = err.message; } finally { $('#authSubmit').disabled = false; }
    });
    // Forgot password: username -> a code to the recovery email -> a new password.
    const forgot = $('#forgotForm');
    let codeSent = false;
    const showForgot = (on) => {
      forgot.classList.toggle('hidden', !on);
      $('#authForm').classList.toggle('hidden', on);
      $('.auth .seg').classList.toggle('hidden', on);
      codeSent = false;
      $('.forgot-step2').classList.add('hidden');
      $('#forgotSubmit').textContent = t('rec.send');
      $('#forgotMsg').textContent = '';
      if (on) { $('#forgotUser').value = $('#authUser').value; $('#forgotUser').focus(); }
    };
    $('#authForgot').addEventListener('click', () => showForgot(true));
    $('#forgotBack').addEventListener('click', () => showForgot(false));
    forgot.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = $('#forgotMsg'), btn = $('#forgotSubmit');
      msg.className = 'form-msg';
      btn.disabled = true;
      try {
        if (!codeSent) {
          await Account.requestPasswordCode($('#forgotUser').value);
          codeSent = true;
          $('.forgot-step2').classList.remove('hidden');
          btn.textContent = t('acc.changePass');
          msg.textContent = t('rec.sent');
          $('#forgotCode').focus();
        } else {
          await Account.resetPasswordWithCode($('#forgotUser').value, $('#forgotCode').value, $('#forgotPass').value);
          const user = $('#forgotUser').value;
          showForgot(false);
          $('#authUser').value = user;
          $('#authPass').value = '';
          $('#authPass').focus();
          $('#authMsg').className = 'form-msg';
          $('#authMsg').textContent = t('rec.done');
        }
      } catch (err) { msg.className = 'form-msg err'; msg.textContent = err.message; } finally { btn.disabled = false; }
    });
    // Sign in with a QR code: shown by itself on a TV, where typing with a remote is slow.
    let qrStop = null;
    const showQr = (on) => {
      qrStop?.(); qrStop = null;
      $('#authQrBox').classList.toggle('hidden', !on);
      $('#authQrBox').closest('.auth').classList.toggle('with-qr', on); // for web views without :has() (tv/tv.css)
      for (const n of [$('#authQr'), $('.auth .auth-quick'), $('.auth .auth-or'), $('.auth .seg'), $('#authForm')]) n?.classList.toggle('hidden', on);
      if (on) { $('#forgotForm').classList.add('hidden'); qrStop = QrLogin.show($('#authQrInner'), () => { showQr(false); this.go('menu', { replace: true }); }); $('#authQrBack').focus(); }
    };
    this.showAuthQr = showQr;
    $('#authQr').addEventListener('click', () => showQr(true));
    $('#authQrBack').addEventListener('click', () => { showQr(false); $('#authQr').focus(); });
    $('#authGoogle').addEventListener('click', async () => {
      const msg = $('#authGoogleMsg');
      if (!Account.configured) { msg.className = 'form-msg err'; msg.textContent = 'Online accounts are not set up yet. Continue without an account for now.'; return; }
      const btn = $('#authGoogle');
      btn.disabled = true;
      msg.className = 'form-msg';
      msg.textContent = t('auth.googleWait');
      try {
        await Account.signInWithGoogle();
        msg.textContent = '';
        this.go('menu', { replace: true });
      } catch (err) { msg.className = 'form-msg err'; msg.textContent = err.message; } finally { btn.disabled = false; }
    });
    $('#authOffline').addEventListener('click', () => { Account.useLocal(); this.go('menu', { replace: true }); });
  },

  // ---------- IPTV ----------
  async activate(id) {
    const acc = this.accounts.find((a) => a.id === id) || this.accounts[0];
    const sel = $('#accountSelect');
    sel.innerHTML = '';
    sel.classList.toggle('hidden', this.accounts.length < 2);
    for (const a of this.accounts) sel.append(el('option', { value: a.id, selected: a === acc }, a.name));
    this.tvRendered = false;
    if (!acc) { this.iptv = null; return; }
    localStorage.setItem('sahra.active', acc.id);
    this.iptv = new IPTV(acc);
    this.iptv.login().then((r) => { this.accInfo = r; this.iptvReady = acc.id; this.loadStartBackdrop(); if (this.screen === 'menu') { this.renderHomeFeature(); this.renderSuggest(); } }).catch((e) => (this.accInfo = { error: e.message }));
    if (this.screen === 'iptv') this.setTab(this.tab);
  },

  bindIptv() {
    $$('#tvTabs button').forEach((b) => b.addEventListener('click', () => this.setTab(b.dataset.tab)));
    $('#accountSelect').addEventListener('change', (e) => this.activate(e.target.value));
    $('#tvBody').addEventListener('scroll', (e) => $('.tv-nav').classList.toggle('solid', e.target.scrollTop > 40), { passive: true });
    $('#ytBody').addEventListener('scroll', (e) => $('#s-youtube .tv-nav').classList.toggle('solid', e.target.scrollTop > 10), { passive: true });
    let timer;
    $('#tvSearch').addEventListener('input', (e) => {
      clearTimeout(timer);
      const q = e.target.value.trim();
      timer = setTimeout(() => (q.length >= 2 ? this.search(q) : this.setTab(this.tab)), 300);
    });
  },

  /** Each drawing of the IPTV page counts one up; an answer that comes back for an older one is dropped.
   *  Without this, Movies that answered slowly were drawn into Live TV when the person had moved on. */
  tvDraw() { const run = (this.tvRun = (this.tvRun || 0) + 1); return () => this.tvRun === run; },

  /** The playlist did not answer: say so where its rows would be, with a button to ask again. */
  tvFailed(message, again) {
    return el('div', { class: 'empty tv-failed' }, el('p', { class: 'err' }, message && !/^(HTTP \d|Failed to fetch|Network|timeout|The (operation|user) )/i.test(message) ? message : t('iptv.noAnswer')),
      el('button', { class: 'btn btn-primary', type: 'button', onclick: again }, t('iptv.again')));
  },

  setTab(tab) {
    this.tab = tab;
    $('#tvSearch').placeholder = t({ live: 'search.live', movies: 'search.movies', series: 'search.series' }[tab] || 'search.all');
    this.tvRendered = true;
    $$('#tvTabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    $('#tvBody').scrollTop = 0;
    $('#tvTabs [data-tab="trending"]')?.classList.toggle('hidden', !Ratings.tmdbReady());
    if (tab === 'trending') return this.renderTrending(); // TMDB only: works without a playlist
    if (!this.iptv) return this.tvEmpty();
    if (tab === 'home') this.renderHome();
    else this.renderBrowse(tab);
  },

  /** Trending tab: this week's films and series on TMDB, in Arabic or English, as poster grids.
   *  A tap opens the playlist's own title when it has it, otherwise TMDB's info and where to watch. */
  renderTrending() {
    this.tvDraw();
    const body = $('#tvBody');
    body.className = 'tv-body browse-mode';
    body.innerHTML = '';
    const seg = el('div', { class: 'seg trend-seg' },
      el('button', { class: 'tab', type: 'button', 'data-lang': 'ar', onclick: () => { Ratings.setTrendingLang('ar'); this.renderTrending(); } }, 'عربي'),
      el('button', { class: 'tab', type: 'button', 'data-lang': 'en', onclick: () => { Ratings.setTrendingLang('en'); this.renderTrending(); } }, 'English'));
    const lang = Ratings.trendingLang();
    for (const b of seg.querySelectorAll('.tab')) b.classList.toggle('active', b.dataset.lang === lang);
    const kind = this.trendKind === 'series' ? 'series' : 'movies';
    const kseg = el('div', { class: 'seg trend-seg' },
      ...['movies', 'series'].map((k) => el('button', { class: 'tab' + (k === kind ? ' active' : ''), type: 'button', onclick: () => { this.trendKind = k; this.renderTrending(); } }, t(k === 'series' ? 'trending.series' : 'trending.movies'))));
    body.append(el('div', { class: 'browse-head trend-head' }, el('h2', {}, t('tv.trending')), el('div', { class: 'trend-switches' }, kseg, seg)));
    if (!Ratings.tmdbReady()) { body.append(el('div', { class: 'empty' }, t('trending.off'))); return; }
    const rows = el('div', { class: 'rows', style: 'margin-top:0' });
    body.append(rows);
    const sec = el('section', { class: 'row' }, this.skeletonRow(kind));
    rows.append(sec);
    Ratings.fetchTrending(kind, lang).catch(() => null).then((items) => {
      if (!sec.isConnected) return;
      if (!items || !items.length) { sec.querySelector('.skel-row').replaceWith(el('div', { class: 'empty' }, t('trending.none'))); return; }
      sec.querySelector('.skel-row').replaceWith(el('div', { class: 'grid' }, items.map((tm, i) => this.trendingTile(tm, i))));
      Ratings.scan(sec);
    });
  },

  tvEmpty() {
    this.tvDraw();
    const body = $('#tvBody');
    body.className = 'tv-body';
    body.innerHTML = '';
    body.append(el('div', { class: 'empty', style: 'padding-top:180px' },
      el('span', { class: 'stage-art', style: '--c1:#E0322A;--c2:#7A1410' }, el('svg', {}), ''),
      el('h2', { class: 'stage-h' }, t('iptv.emptyT')),
      el('p', { class: 'muted' }, t('iptv.emptyS')),
      el('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: () => this.go('playlists') }, t('iptv.emptyBtn'))));
    body.querySelector('.stage-art svg').outerHTML = '<svg><use href="#o-iptv"/></svg>';
  },

  skeletonRow(kind) {
    const w = kind === 'live' ? 236 : 168, h = kind === 'live' ? 133 : 252;
    return el('div', { class: 'skel-row' }, Array.from({ length: 8 }, () => el('div', { class: 'skel', style: `width:${w}px;height:${h}px` })));
  },

  async renderHome() {
    const live = this.tvDraw();
    const body = $('#tvBody');
    body.className = 'tv-body';
    body.innerHTML = '';
    const hero = el('section', { class: 'hero waiting' }, el('div', { class: 'hero-bg' }));
    const rows = el('div', { class: 'rows' });
    body.append(hero, rows);
    const plan = [['live', t('iptv.liveNow')], ['movies', t('nav.movies')], ['series', t('nav.series')], ['movies', t('iptv.moreMovies'), 1]];
    const history = HistoryCore.visible(Account.history, 'iptv').filter((h) => h.source?.host === hostOf(this.iptv.acc.server || ''));
    if (history.length) rows.append(this.historyRow(history));
    // Trending has its own tab now (renderTrending), so Home is the playlist's own rows.
    const slots = plan.map(([kind, title, offset]) => {
      const row = el('section', { class: 'row' }, el('div', { class: 'row-head' }, el('h3', {}, title)), this.skeletonRow(kind));
      rows.append(row);
      return { kind, title, offset: offset || 0, row };
    });
    let featured = null;
    for (const s of slots) {
      try {
        const found = await this.goodCategories(s.kind, s.offset + 1);
        if (!live()) return;
        const pick = found[s.offset];
        if (!pick) { s.row.remove(); continue; }
        const { cat, items } = pick;
        if (!featured && s.kind !== 'live') { featured = items.find((i) => i.logo) || items[0]; this.renderHero(hero, featured); }
        s.row.replaceWith(this.row(`${s.title} · ${cat.name}`, items.slice(0, 40), s.kind, () => this.renderBrowse(s.kind, cat.id)));
        Ratings.scan(rows);
      } catch (e) {
        if (!live()) return;
        // The first list did not answer: the others would each wait out the same timeout. Say it once, with a way to try again.
        if (s === slots[0]) { hero.remove(); body.classList.add('browse-mode'); rows.replaceWith(this.tvFailed(e.message, () => this.setTab('home'))); return; }
        s.row.replaceWith(el('p', { class: 'err', style: 'padding:0 48px' }, e.message));
      }
    }
    if (!featured) this.renderHero(hero, null);
    if (!rows.children.length) rows.append(el('div', { class: 'empty' }, t('iptv.nothing')));
  },

  /** Start screen backdrop: a film from the playlist, blurred like the IPTV banner. */
  async loadStartBackdrop() {
    try {
      const found = (await this.goodCategories('movies', 1))[0];
      const pool = (found?.items || []).filter((i) => i.logo).slice(0, 12);
      if (!pool.length) return;
      const it = pool[Math.floor(Math.random() * pool.length)];
      const info = await this.iptv.vodInfo(it.id).catch(() => ({}));
      const img = (Array.isArray(info.backdrop_path) ? info.backdrop_path[0] : info.backdrop_path) || it.logo;
      const bg = $('#startBg');
      bg.style.setProperty('--bg-img', `url("${img.replace(/"/g, '%22')}")`);
      bg.classList.add('has-img');
    } catch { /* plain background is fine */ }
  },

  /** Providers often put announcement categories (offers, contact us) first; skip ones with few items. */
  async goodCategories(kind, want) {
    this.goodCats = this.goodCats || {};
    const key = kind + ':' + this.iptv.acc.id;
    const found = this.goodCats[key] || (this.goodCats[key] = []);
    if (found.length >= want) return found;
    // Names providers use for notice boards rather than real content.
    const NOTICE = /offer|review|contact|support|telegram|announce|notice|scam|info|whatsapp|renew|عرض|عروض|آراء|اراء|تواصل|تعليمات|إعلان|اعلان|هام|تيلجرام|تلجرام|جدول|دعم|تجديد/i;
    const cats = (await this.iptv.categories(kind)).slice(1).filter((c) => !NOTICE.test(c.name));
    // Read once each. One that did not answer is asked again next time: counted as read, a moment without a
    // connection left Home empty until Sahra was opened again.
    const read = found.read || (found.read = new Set());
    let failed = null;
    for (const cat of cats.slice(0, 16)) {
      if (read.has(cat.id)) continue;
      let items;
      try { items = await this.iptv.items(kind, cat.id); } catch (e) { if (failed) break; failed = e; continue; }
      if (read.has(cat.id)) continue; // read meanwhile by another screen
      read.add(cat.id);
      if (items.length >= 8) found.push({ cat, items });
      else if (items.length && items.length > (found.small?.items.length || 0)) found.small = { cat, items };
      if (found.length >= want) break;
    }
    // A small playlist, with no category of 8 or more: its fullest one, not an empty screen.
    if (!found.length && found.small) return [found.small];
    if (!found.length && failed) throw failed;
    return found;
  },

  async renderHero(hero, item) {
    if (!item) { const rows = hero.nextElementSibling; hero.remove(); if (rows) rows.style.marginTop = '90px'; return; }
    const info = item.kind === 'series' ? (await this.iptv.seriesInfo(item.id).catch(() => ({ info: {} }))).info : await this.iptv.vodInfo(item.id).catch(() => ({}));
    const backdrop = (Array.isArray(info.backdrop_path) ? info.backdrop_path[0] : info.backdrop_path) || '';
    const bg = hero.querySelector('.hero-bg');
    bg.style.backgroundImage = `url("${(backdrop || item.logo || '').replace(/"/g, '%22')}")`;
    if (!backdrop) { bg.classList.add('blurred'); if (item.logo) hero.append(el('div', { class: 'hero-poster', style: `background-image:url("${item.logo.replace(/"/g, '%22')}")` })); }
    const meta = this.metaLine(info, item);
    hero.classList.remove('waiting');
    hero.append(el('div', { class: 'hero-text' },
      el('h2', { class: 'hero-title' }, info.name || item.name),
      meta,
      info.plot || info.description ? el('p', { class: 'hero-plot' }, info.plot || info.description) : null,
      el('div', { class: 'hero-actions' },
        el('button', { class: 'btn btn-white btn-lg', type: 'button', onclick: () => (item.kind === 'series' ? this.openDetail(item) : this.playIptv(item)) }, icon('i-play'), item.kind === 'series' ? t('iptv.episodes') : t('detail.play')),
        el('button', { class: 'btn btn-glass btn-lg', type: 'button', onclick: () => this.openDetail(item) }, icon('i-info'), t('iptv.moreInfo')))));
    Ratings.scan(hero);
  },

  metaLine(info, item) {
    const rating = parseFloat(info.rating || info.rating_5based * 2 || item.raw?.rating || 0);
    const year = (info.releasedate || info.releaseDate || info.release_date || item.raw?.year || '').toString().slice(0, 4);
    const useImdb = Ratings.enabled();
    const badge = (rating || useImdb)
      ? el('span', {
        class: 'badge badge-gold',
        ...(useImdb ? { 'data-rating-badge': '', 'data-rating-kind': item.kind, 'data-rating-title': info.name || item.name, 'data-rating-year': year, 'data-rating-detail': '1' } : {}),
        ...(rating ? {} : { style: 'display:none' }),
      }, icon('i-star'), rating ? rating.toFixed(1) : '')
      : null;
    return el('div', { class: 'meta' },
      el('span', { class: 'kind' }, item.kind === 'series' ? t('iptv.kindSeries') : t('iptv.kindFilm')),
      badge,
      year ? el('span', {}, year) : null,
      info.duration ? el('span', {}, fmtRuntime(info.duration)) : null,
      info.genre ? el('span', {}, info.genre.split(/[,/]/).slice(0, 3).join(' · ')) : null);
  },

  row(title, items, kind, onSee) {
    const strip = el('div', { class: 'strip' }, items.map((it, i) => this.tile(it, i)));
    const scroll = (dir) => strip.scrollBy({ left: (document.dir === 'rtl' ? -dir : dir) * strip.clientWidth * 0.85, behavior: 'smooth' });
    return el('section', { class: 'row' },
      el('div', { class: 'row-head' }, el('h3', {}, title),
        el('div', { class: 'row-nav' },
          el('button', { class: 'see', type: 'button', onclick: onSee }, t('iptv.seeAll')),
          el('button', { type: 'button', 'aria-label': 'Scroll back', onclick: () => scroll(-1) }, icon('i-back')),
          el('button', { type: 'button', 'aria-label': 'Scroll forward', onclick: () => scroll(1) }, icon('i-chevron')))),
      strip);
  },

  /** A TMDB trending row: title + عربي/English toggle + poster strip. */
  /** A TMDB trending title as a poster card. Tap resolves it against the playlist. */
  trendingTile(tm, i) {
    const item = { kind: tm.kind, name: tm.title, logo: tm.poster || '', trending: true, year: tm.year, raw: { rating: tm.tmdbRating || 0 }, tm };
    return this.tile(item, i);
  },

  /** Best playlist item for a TMDB title, or null. The full-list fetch is
   * cached by the IPTV layer, and the index is kept for the session, so the
   * first tap may take a moment on a huge playlist and later taps are instant. */
  async findInPlaylist(kind, tm) {
    if (!this.iptv) return null;
    const accId = this.iptv.acc?.id || 'none';
    this._plIndex = this._plIndex || {};
    const key = kind + ':' + accId;
    if (!this._plIndex[key]?.length) {
      // A failed or empty fetch isn't kept, so the next tap tries the playlist again.
      const all = await this.iptv.items(kind, 'all').catch((e) => { this._plFail = `playlist ${kind}: ${e?.message || e}`; return []; });
      if (!all?.length) { this._plFail = this._plFail || `playlist ${kind}: empty`; return null; }
      this._plIndex[key] = all;
    }
    const list = this._plIndex[key];
    const hit = Ratings.matchPlaylistItem(tm, list);
    if (hit || !tm?.tmdbId || !Ratings.tmdbReady()) return hit;
    // Not found by the shown name: try the title's English and Arabic names too.
    const altTitles = await Ratings.altTitles(tm).catch(() => []);
    return altTitles.length ? Ratings.matchPlaylistItem({ ...tm, altTitles }, list) : null;
  },

  /** Tap on a trending title: open the matching playlist title, or its TMDB info. */
  async openTrending(item) {
    const tm = item.tm;
    if (!tm) return this.openDetail(item);
    const d = this.detailEl();
    d.innerHTML = '';
    d.classList.remove('hidden');
    d.append(el('div', { class: 'loading-block', style: 'position:relative;z-index:2' }, this.spinner()));
    const run = this.detailRun;
    let match = null;
    try { match = await this.findInPlaylist(tm.kind, tm); } catch { match = null; }
    if (run !== this.detailRun) return; // user closed it / opened something else meanwhile
    if (match) return this.openDetail(match);
    this.openTrendingInfo(tm);
  },

  /** Read-only TMDB info view for a trending title that is not in the playlist.
   * No Play button and no invented stream — info only. */
  openTrendingInfo(tm) {
    const d = this.detailEl();
    const poster = tm.poster || '';
    const backdrop = tm.backdrop || poster;
    const genres = Ratings.genreNames(tm.kind, tm.genreIds);
    const info = { name: tm.title, rating: tm.tmdbRating || 0, releasedate: tm.year || '', genre: '', plot: tm.overview || '' };
    const item = { kind: tm.kind, name: tm.title, logo: poster, raw: {} };
    d.innerHTML = '';
    d.append(
      el('div', { class: 'detail-bg' + (backdrop ? '' : ' blurred'), style: `background-image:url("${(backdrop || poster).replace(/"/g, '%22')}")` }),
      el('button', { class: 'back back-glass', type: 'button', 'aria-label': t('yt.back'), onclick: () => this.closeDetail() }, icon('i-back')),
      el('div', { class: 'detail-inner' },
        el('div', { class: 'detail-info' },
          el('h2', { class: 'detail-title' }, tm.title),
          this.metaLine(info, item),
          genres.length ? el('div', { class: 'detail-group' }, el('span', { class: 'micro' }, t('trending.genres')), el('div', { class: 'chip-row' }, genres.map((g) => el('span', { class: 'chip' }, g)))) : null,
          tm.overview ? el('p', { class: 'detail-plot' }, tm.overview) : null,
          el('p', { class: 'muted' }, t('trending.notInPlaylist')),
          this.whereGroup(tm),
          el('div', { class: 'detail-actions' },
            tm.kind === 'movies' ? el('button', { class: 'btn btn-glass btn-lg', type: 'button', onclick: async () => Ratings.openLetterboxd(tm.title, tm.year) }, icon('i-star'), t('lb.rate')) : null)),
        el('aside', { class: 'side-panel side-movie glass' }, el('div', { class: 'sp-movie' }, el('div', { class: 'sp-poster', style: poster ? `background-image:url("${poster.replace(/"/g, '%22')}")` : '' }),
          el('p', { class: 'muted small' }, t('trending.fromTmdb'))))));
    Ratings.scan(d);
  },

  historyRow(history) {
    const strip = el('div', { class: 'strip' }, history.map((h, i) => this.historyCard(h, i)));
    return el('section', { class: 'row' }, el('div', { class: 'row-head' }, el('h3', {}, t('history.title'))), strip);
  },

  historyCard(h, i) {
    const pct = h.duration ? Math.min(100, (h.position / h.duration) * 100) : 0;
    const name = HistoryCore.displayTitle(h, settings.get().lang);
    const img = h.source?.image || h.source?.art || '';
    const art = el('div', { class: 'channel-img art', style: img ? `background-image:url("${img.replace(/"/g, '%22')}")` : '' },
      img ? null : el('span', { class: 'ph' }, shortLabel(name)),
      pct ? el('i', { style: `position:absolute;inset:auto 0 0 0;height:4px;background:linear-gradient(90deg,var(--red) ${pct}%,rgba(255,255,255,.2) ${pct}%)` }) : null);
    this.fitCardArt(art, h, img);
    return el('button', { class: 'channel-card', type: 'button', title: name, style: `--i:${i}`, onclick: () => this.resume(h) },
      art, el('span', { class: 'channel-name' }, name));
  },

  /** Films (or series episodes) from this playlist that were started and not finished. */
  continueItems(kind) {
    if (!this.iptv) return [];
    const host = hostOf(this.iptv.acc.server || '');
    const type = kind === 'series' ? 'episode' : 'movies';
    return HistoryCore.visible(Account.history, 'iptv').filter((h) => h.source?.host === host && h.source?.streamType === type);
  },

  // ---------- My list: per IPTV provider, the same on every device of the account (user-docs.js) ----------
  myListProvider() { return UserDocs.providerKey(this.iptv?.acc); },
  myList() {
    const p = this.myListProvider();
    if (!p) return [];
    const doc = UserDocs.list('mylist');
    // Before 1.1.3 the list was kept on this device only, under the playlist's id here: bring it in once.
    const old = 'sahra.mylist.' + (this.iptv?.acc?.id || 'none');
    try {
      const was = JSON.parse(localStorage.getItem(old) || 'null');
      if (Array.isArray(was)) {
        localStorage.removeItem(old);
        const have = new Set(doc.items().filter((x) => x.p === p).map((x) => x.kind + '|' + x.id));
        const add = was.filter((x) => x && !have.has(x.kind + '|' + x.id));
        if (add.length) doc.save({ items: [...doc.items(), ...add.map((x, i) => ({ ...x, p, at: add.length - i }))] });
      }
    } catch {}
    return doc.items().filter((x) => x.p === p);
  },
  inMyList(item) { const p = this.myListProvider(); return !!p && UserDocs.list('mylist').has({ ...item, p }); },
  toggleMyList(item) {
    const p = this.myListProvider();
    if (!p) return false;
    const doc = UserDocs.list('mylist');
    const on = !doc.has({ ...item, p });
    if (on) doc.add({ ...item, p }); else doc.remove({ ...item, p });
    toast(on ? t('ml.added') : t('ml.removed'));
    return on;
  },

  tile(item, i) {
    const img = (item.logo || '').replace(/"/g, '%22');
    if (item.kind === 'live') {
      return el('button', { class: 'channel-card', type: 'button', title: item.name, style: `--i:${i}`, onclick: () => this.playIptv(item) },
        el('div', { class: 'channel-img' }, el('span', { class: 'badge badge-live' }, 'LIVE'), img ? el('img', { src: item.logo, alt: '', loading: 'lazy', onerror: (e) => e.target.replaceWith(el('span', { class: 'ph' }, shortLabel(item.name))) }) : el('span', { class: 'ph' }, shortLabel(item.name))),
        el('span', { class: 'channel-name' }, item.name));
    }
    const rating = parseFloat(item.raw?.rating || 0);
    const useImdb = Ratings.enabled() && Ratings.cardSource() === 'imdb';
    const badge = (rating || useImdb)
      ? el('span', {
        class: 'badge badge-gold poster-rating',
        ...(useImdb ? { 'data-rating-badge': '', 'data-rating-kind': item.kind, 'data-rating-title': item.name, ...(item.trending && item.year ? { 'data-rating-year': item.year } : {}) } : {}),
        ...(rating ? {} : { style: 'display:none' }),
      }, rating ? rating.toFixed(1) : '')
      : null;
    const art = el('div', { class: 'poster-img', style: img && !TV_LIGHT ? `background-image:url("${img}")` : '' },
      img ? null : item.name,
      badge,
      el('span', { class: 'poster-play' }, el('span', {}, icon('i-play'))));
    if (img && TV_LIGHT) { art.dataset.bg = img; LazyArt.watch(art); }
    return el('button', { class: 'poster-card', type: 'button', title: item.name, style: `--i:${i}`, onclick: () => (item.trending ? this.openTrending(item) : this.openDetail(item)) },
      art,
      el('span', { class: 'poster-name' }, item.name));
  },

  /** Sahra TV: the rest of a long list, a few rows at a time, as its last poster comes near the screen. */
  growGrid(grid, items, scope) {
    if (typeof IntersectionObserver === 'undefined') { grid.append(...items.slice(grid.children.length).map((it, i) => this.tile(it, grid.children.length + i))); return; }
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting) || !grid.isConnected) { if (!grid.isConnected) io.disconnect(); return; }
      io.disconnect();
      const from = grid.children.length;
      grid.append(...items.slice(from, from + GRID_CHUNK).map((it, i) => this.tile(it, from + i)));
      Ratings.scan(scope);
      if (grid.children.length < items.length) io.observe(grid.lastElementChild);
    }, { rootMargin: '720px 0px' });
    io.observe(grid.lastElementChild);
  },

  async renderBrowse(kind, catId) {
    const live = this.tvDraw();
    this.tab = kind;
    $('#tvSearch').placeholder = t({ live: 'search.live', movies: 'search.movies', series: 'search.series' }[kind] || 'search.all');
    $$('#tvTabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === kind));
    const body = $('#tvBody');
    body.className = 'tv-body browse-mode';
    body.innerHTML = '';
    body.scrollTop = 0;
    const chips = el('div', { class: 'cat-chips' });
    const count = el('span', { class: 'count' });
    const grid = el('div', { class: 'grid' + (kind === 'live' ? ' channels' : '') });
    const nudge = (d) => chips.scrollBy({ left: (document.dir === 'rtl' ? -d : d) * chips.clientWidth * 0.7, behavior: 'smooth' });
    body.append(el('div', { class: 'browse-head' }, el('h2', {}, t('nav.' + kind)), el('div', { class: 'chips-wrap' }, chips, el('div', { class: 'row-nav' }, el('button', { type: 'button', 'aria-label': 'Previous categories', onclick: () => nudge(-1) }, icon('i-back')), el('button', { type: 'button', 'aria-label': 'More categories', onclick: () => nudge(1) }, icon('i-chevron')))), count), grid);
    grid.replaceWith(this.skeletonRow(kind));
    // Trending row at the top of the Movies / Series lists (TMDB, hidden when no key is set).
    // NOTE: the trending skeleton uses plain .skel tiles, never .skel-row, so open()
    // below can never mistake it for the grid placeholder.
    // (Trending moved to its own tab: renderTrending.)
    let cats;
    const failed = (e, again) => body.querySelector('.grid, .skel-row, .empty')?.replaceWith(this.tvFailed(e && e.message, again));
    try { cats = await this.iptv.categories(kind); } catch (e) { if (live()) failed(e, () => this.renderBrowse(kind, catId)); return; }
    if (!live()) return;
    let asked = 0;
    const open = async (id) => {
      const mineRun = ++asked; // another category chosen while this one loads: this answer is dropped
      $$('.chip', chips).forEach((c) => c.classList.toggle('active', c.dataset.id === id));
      const old = body.querySelector('.grid, .skel-row, .empty');
      old && old.replaceWith(this.skeletonRow(kind));
      if (id === '__cw' || id === '__ml') {
        const mine = id === '__cw' ? this.continueItems(kind) : this.myList().filter((x) => x.kind === kind);
        count.textContent = t('browse.titles', { n: mine.length });
        const g = mine.length
          ? el('div', { class: 'grid' + (id === '__cw' ? ' channels' : '') }, mine.map((x, i) => (id === '__cw' ? this.historyCard(x, i) : this.tile(x, i))))
          : el('div', { class: 'empty' }, t(id === '__cw' ? 'browse.cwEmpty' : 'browse.mlEmpty'));
        body.querySelector('.skel-row')?.replaceWith(g);
        Ratings.scan(body);
        return;
      }
      let items;
      try { items = await this.iptv.items(kind, id); } catch (e) { if (live() && mineRun === asked) { count.textContent = ''; failed(e, () => open(id)); } return; }
      if (!live() || mineRun !== asked) return;
      count.textContent = t(kind === 'live' ? 'browse.channels' : 'browse.titles', { n: items.length }) + (items.length > GRID_MAX ? ' · ' + t('browse.showing', { n: GRID_MAX }) : '');
      const g = el('div', { class: 'grid' + (kind === 'live' ? ' channels' : '') }, items.slice(0, GRID_CHUNK).map((it, i) => this.tile(it, i)));
      body.querySelector('.skel-row')?.replaceWith(g);
      Ratings.scan(body);
      if (items.length > GRID_CHUNK) this.growGrid(g, items.slice(0, GRID_MAX), body);
    };
    if (kind === 'movies' || kind === 'series') {
      chips.append(
        el('button', { class: 'chip chip-mine', type: 'button', 'data-id': '__cw', onclick: () => open('__cw') }, t('browse.continue')),
        el('button', { class: 'chip chip-mine', type: 'button', 'data-id': '__ml', onclick: () => open('__ml') }, t('browse.mylist')),
        el('span', { class: 'chip-sep', 'aria-hidden': 'true' }));
    }
    for (const c of cats) chips.append(el('button', { class: 'chip', type: 'button', 'data-id': c.id, onclick: () => open(c.id) }, c.name));
    if (!catId && (kind === 'movies' || kind === 'series')) catId = this.continueItems(kind).length ? '__cw' : this.myList().some((x) => x.kind === kind) ? '__ml' : null;
    if (!catId) {
      const best = await this.goodCategories(kind, 1).catch(() => []);
      if (!live() || asked) return; // moved on, or a category was already chosen
      catId = (best[0]?.cat || cats[1] || cats[0]).id;
    }
    open(catId);
    setTimeout(() => chips.querySelector('.chip.active')?.scrollIntoView({ inline: 'center', block: 'nearest' }), 50);
  },

  async search(q) {
    const live = this.tvDraw();
    const body = $('#tvBody');
    body.className = 'tv-body browse-mode';
    body.innerHTML = '';
    body.append(el('div', { class: 'browse-head' }, el('h2', {}, `“${q}”`)), this.skeletonRow('movies'));
    const ql = q.toLowerCase();
    const out = [];
    const kinds = ['live', 'movies', 'series'].includes(this.tab) ? [this.tab] : ['live', 'movies', 'series'];
    for (const kind of kinds) {
      const all = this.iptv ? await this.iptv.items(kind, 'all').catch(() => []) : [];
      const hits = all.filter((i) => (i.name || '').toLowerCase().includes(ql)).slice(0, 40);
      if (hits.length) out.push(this.row(`${t('nav.' + kind)} · ${hits.length}`, hits, kind, () => this.renderBrowse(kind)));
    }
    if (!live() || $('#tvSearch').value.trim() !== q) return;
    body.querySelector('.skel-row')?.remove();
    const global = kinds.length > 1 && Ratings.tmdbReady();
    if (!out.length) body.append(el('div', { class: global ? 'muted where-none' : 'empty' }, t('search.noPlaylist', { q })));
    else body.append(el('div', { class: 'rows', style: 'margin-top:0' }, out));
    Ratings.scan(body);
    if (global) this.whereSearch(q, body);
  },

  /** Global search, part two: where each matching film or series is, on the playlist or the app's platforms. */
  async whereSearch(q, body) {
    const sec = el('section', { class: 'where' }, el('div', { class: 'row-head' }, el('h3', {}, t('where.title'))), this.skeletonRow('movies'));
    body.append(sec);
    const lang = settings.get().lang === 'ar' ? 'ar' : 'en-US';
    let json = null;
    try { json = await Ratings.tmdbJson('search/multi', `query=${encodeURIComponent(q)}&language=${lang}`); } catch { json = null; }
    if (!sec.isConnected || $('#tvSearch').value.trim() !== q) return;
    const hits = WhereCore.pickResults(json, 8);
    if (!hits.length) { sec.remove(); return; }
    const list = el('div', { class: 'where-list' }, hits.map((r) => this.whereCard(Ratings.normalizeTrending(r.kind, r))));
    sec.querySelector('.skel-row').replaceWith(list);
    sec.append(el('p', { class: 'where-credit muted' }, t('where.credit')));
  },

  /** One search hit: poster, title and year, then where it is. */
  whereCard(tm) {
    const open = async () => { const m = await this.findInPlaylist(tm.kind, tm).catch(() => null); if (m) this.openDetail(m); else this.openTrendingInfo(tm); };
    const img = (tm.poster || '').replace(/"/g, '%22');
    return el('div', { class: 'where-card' },
      el('button', { class: 'where-art', type: 'button', title: tm.title, onclick: open, style: img ? `background-image:url("${img}")` : '' }, img ? null : shortLabel(tm.title)),
      el('div', { class: 'where-text' },
        el('button', { class: 'where-name', type: 'button', onclick: open }, tm.title),
        el('span', { class: 'muted' }, [t(tm.kind === 'series' ? 'where.series' : 'where.movie'), tm.year].filter(Boolean).join(' · ')),
        this.whereChips(tm)));
  },

  /** Chips that fill in once known: the playlist (when it has the title), then each platform that streams it. */
  whereChips(tm) {
    const row = el('div', { class: 'chip-row where-chips' }, el('span', { class: 'chip chip-wait' }, t('where.checking')));
    (async () => {
      const type = tm.kind === 'series' ? 'tv' : 'movie';
      const [match, prov] = await Promise.all([
        this.findInPlaylist(tm.kind, tm).catch(() => null),
        tm.tmdbId ? Ratings.tmdbJson(`${type}/${tm.tmdbId}/watch/providers`).catch(() => null) : null,
      ]);
      const chips = [];
      if (match) chips.push(el('button', { class: 'chip chip-on', type: 'button', onclick: () => this.openDetail(match) }, icon('i-play', 'ic'), t('where.iptv')));
      const { ids } = WhereCore.platformsFrom(prov);
      for (const id of ids) {
        const p = PLATFORMS.find((x) => x.id === id);
        if (p) chips.push(el('button', { class: 'chip', type: 'button', title: t('where.openOn', { p: p.name }), onclick: () => { this.openPlatform(p); toast(t('where.searchThere', { t: tm.title, p: p.name }), 6000); } }, p.name));
      }
      row.replaceChildren(...(chips.length ? chips : [el('span', { class: 'muted' }, t('where.nowhere'))]));
    })();
    return row;
  },

  /** "Where to watch" block for the TMDB info view. */
  whereGroup(tm) {
    return el('div', { class: 'detail-group' }, el('span', { class: 'micro' }, t('where.title')), this.whereChips(tm));
  },

  // Detail page: backdrop + info on one side, episodes / poster panel on the other
  async openDetail(item) {
    const d = this.detailEl();
    d.innerHTML = '';
    d.classList.remove('hidden');
    d.append(el('div', { class: 'loading-block', style: 'position:relative;z-index:2' }, this.spinner()));
    const isSeries = item.kind === 'series' && !item.m3uItem;
    let info = {}, seasons = {};
    const run = this.detailRun;
    try {
      if (isSeries) ({ info, seasons } = await this.iptv.seriesInfo(item.id));
      else info = await this.iptv.vodInfo(item.id);
    } catch (e) { info = {}; }
    if (run !== this.detailRun) return; // closed, or another title opened, while this one was loading
    const backdrop = (Array.isArray(info.backdrop_path) ? info.backdrop_path[0] : info.backdrop_path) || '';
    const poster = info.cover || info.movie_image || item.logo || '';
    const lbYear = (info.releasedate || info.releaseDate || info.release_date || '').toString().slice(0, 4) || null;
    const chipList = (label, val) => val ? el('div', { class: 'detail-group' }, el('span', { class: 'micro' }, label), el('div', { class: 'chip-row' }, String(val).split(/[,/]/).map((s) => s.trim()).filter(Boolean).slice(0, 6).map((s) => el('span', { class: 'chip' }, s)))) : null;
    const playItem = isSeries ? null : (item.kind === 'series' ? { ...item, kind: 'movies' } : item);
    const firstEp = () => { const s = Object.keys(seasons).sort((a, b) => a - b)[0]; const ep = s && seasons[s][0]; return ep && this.epItem(item, s, ep); };
    // Where you left this title: the film's minute, or the series' last episode and minute.
    const saved = this.savedFor(isSeries ? item : playItem || item);
    let resumeBtn = null, savedEp = null;
    if (saved && isSeries) {
      const order = HistoryCore.episodeOrder(seasons);
      const sid = String(saved.source.streamId);
      const at = order.find((o) => String(o.ep.id) === sid) || (() => { const p = HistoryCore.parseEpisodeTitle(saved.title); return p && order.find((o) => Number(o.season) === p.season && Number(o.ep.episode_num) === p.episode); })();
      if (at) {
        savedEp = { ...at, row: saved, pct: saved.duration ? Math.min(100, (saved.position / saved.duration) * 100) : 0 };
        const label = HistoryCore.episodeLabel(at.season, at.ep.episode_num, HistoryCore.labelLang(item.name, settings.get().lang), { showSeason: Object.keys(seasons).length > 1 });
        resumeBtn = el('button', { class: 'btn btn-white btn-lg', type: 'button', onclick: () => this.playIptv(this.epItem(item, at.season, at.ep)) },
          icon('i-play'), saved.position > 5 ? t('detail.continueEp', { ep: label, t: fmtTime(saved.position) }) : t('detail.playEp', { ep: label }));
      }
    } else if (saved && !isSeries && saved.position > 5 && !HistoryCore.isFinished(saved)) {
      resumeBtn = el('button', { class: 'btn btn-white btn-lg', type: 'button', onclick: () => this.playIptv(playItem) }, icon('i-play'), t('detail.resumeAt', { t: fmtTime(saved.position) }));
    }
    d.innerHTML = '';
    d.append(
      el('div', { class: 'detail-bg' + (backdrop ? '' : ' blurred'), style: `background-image:url("${(backdrop || poster).replace(/"/g, '%22')}")` }),
      el('button', { class: 'back back-glass', type: 'button', 'aria-label': t('yt.back'), onclick: () => this.closeDetail() }, icon('i-back')),
      el('div', { class: 'detail-inner' },
        el('div', { class: 'detail-info' },
          el('h2', { class: 'detail-title' }, info.name || item.name),
          this.metaLine(info, item),
          chipList(t('iptv.genres'), info.genre),
          chipList(t('iptv.cast'), info.cast || info.actors),
          chipList(t('iptv.director'), info.director),
          info.plot || info.description ? el('p', { class: 'detail-plot' }, info.plot || info.description) : null,
          el('div', { class: 'detail-actions' },
            resumeBtn,
            el('button', { class: 'btn ' + (resumeBtn ? 'btn-glass' : 'btn-white') + ' btn-lg', type: 'button', onclick: () => { const it = playItem || firstEp(); it && this.playIptv(it, { fromStart: !!resumeBtn }); } }, icon('i-play'), resumeBtn ? t('detail.fromStart') : isSeries ? t('detail.playEp1') : t('detail.play')),
            Room.inRoom ? null : el('button', { class: 'btn btn-glass btn-lg', type: 'button', onclick: async () => { if (await this.ensureRoom()) { const it = playItem || firstEp(); it && this.playIptv(it); } } }, icon('i-users'), t('opt.together')),
            this.myListButton(item),
            // Films only — Letterboxd has no series. Direct film page when the
            // slug verifies, Letterboxd film search otherwise (never an unverified slug).
            item.kind === 'movies' ? el('button', { class: 'btn btn-glass btn-lg', type: 'button', onclick: async () => Ratings.openLetterboxd(info.name || item.name, lbYear) }, icon('i-star'), t('lb.rate')) : null)),
        isSeries ? this.episodePanel(item, info, seasons, savedEp) : el('aside', { class: 'side-panel side-movie glass' }, el('div', { class: 'sp-movie' }, el('div', { class: 'sp-poster', style: poster ? `background-image:url("${poster.replace(/"/g, '%22')}")` : '' }),
          el('p', { class: 'muted small' }, t('iptv.sideNote'))))));
    Ratings.scan(d);
  },

  myListButton(item) {
    const b = el('button', { class: 'btn btn-glass btn-lg mylist-btn', type: 'button' });
    const paint = (on) => { b.classList.toggle('on', on); b.replaceChildren(on ? vpIcon('check') : icon('i-plus'), t(on ? 'ml.inList' : 'ml.add')); b.setAttribute('aria-pressed', String(on)); };
    paint(this.inMyList(item));
    b.addEventListener('click', () => paint(this.toggleMyList(item)));
    return b;
  },

  /** The details page, kept from closing if it was on its way out. */
  detailEl() {
    this.detailRun = (this.detailRun || 0) + 1; // a late answer for the title opened before is dropped
    clearTimeout(this._detailT);
    const d = $('#detail');
    d.classList.remove('leaving');
    return d;
  },

  /** Back from a film or series: the page slides away instead of vanishing. */
  closeDetail() {
    const d = $('#detail');
    if (d.classList.contains('hidden') || d.classList.contains('leaving')) return;
    this.detailRun = (this.detailRun || 0) + 1;
    const done = () => { d.classList.remove('leaving'); d.classList.add('hidden'); d.innerHTML = ''; };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
    d.classList.add('leaving');
    clearTimeout(this._detailT);
    this._detailT = setTimeout(done, 240);
  },

  /** An episode to play: its title is just the series and the episode number (providers often put a
   *  file name in the episode title), and it carries its series so Continue watching keeps one place. */
  epItem(series, s, ep) {
    const name = HistoryCore.cleanName(series.name) || series.name;
    return { kind: 'episode', id: String(ep.id), ext: ep.container_extension || 'mp4', seriesId: String(series.id), seriesName: name, season: Number(s), episode: Number(ep.episode_num),
      name: HistoryCore.episodeName(name, s, ep.episode_num, settings.get().lang), logo: series.logo };
  },

  episodePanel(item, info, seasons, savedEp) {
    const keys = Object.keys(seasons).sort((a, b) => a - b);
    const list = el('div', { class: 'episodes' });
    const sel = el('select', { class: 'input input-sm', 'aria-label': t('ep.seasonLabel') }, keys.map((k) => el('option', { value: k, selected: savedEp && String(savedEp.season) === String(k) }, t('ep.season', { n: k }))));
    const filter = el('input', { class: 'input input-sm', placeholder: 'Search episodes', type: 'search' });
    const render = () => {
      const s = sel.value, q = filter.value.toLowerCase();
      list.innerHTML = '';
      const marks = savedEp ? HistoryCore.episodeMarks(Account.history, savedEp.row, HistoryCore.episodeOrder(seasons)) : new Map();
      (seasons[s] || []).filter((ep) => !q || `${ep.episode_num} ${ep.title}`.toLowerCase().includes(q)).forEach((ep, i) => {
        const thumb = ep.info?.movie_image || info.cover || item.logo || '';
        const here = savedEp && String(savedEp.ep.id) === String(ep.id);
        const mark = marks.get(String(ep.id)) || { pct: 0, watched: false };
        const watched = mark.watched || (here && HistoryCore.watchedTo(savedEp.row.position, savedEp.row.duration));
        const pct = watched ? 100 : here ? savedEp.pct : mark.pct;
        // Provider titles that are only a file name ("Name.S01E02") or "Episode 2" say nothing: show the number.
        const title = ep.title && !/^episode \d+$/i.test(ep.title) && !HistoryCore.parseEpisodeTitle(ep.title) ? ep.title : t('ep.episode', { n: ep.episode_num });
        list.append(el('button', { class: 'episode' + (here ? ' is-here' : ''), type: 'button', style: `--i:${i}`, onclick: () => this.playIptv(this.epItem(item, s, ep)) },
          el('div', { class: 'ep-thumb', style: thumb ? `background-image:url("${thumb.replace(/"/g, '%22')}")` : '' }, el('span', { class: 'poster-play' }, el('span', {}, icon('i-play'))),
            pct > 0.5 ? el('i', { class: 'ep-bar' + (watched ? ' done' : '') }, el('i', { style: `width:${pct}%` })) : null,
            watched ? el('span', { class: 'ep-check', title: t('ep.watched'), 'aria-label': t('ep.watched') }) : null),
          el('div', {}, el('div', { class: 'ep-title' }, `${ep.episode_num}. ${title}`), el('div', { class: 'ep-meta num' }, [ep.info?.duration, ep.info?.releasedate || ep.info?.air_date].filter(Boolean).join(' · ')))));
      });
      if (!list.children.length) list.append(el('p', { class: 'empty-note' }, 'No episodes found.'));
    };
    sel.addEventListener('change', render);
    filter.addEventListener('input', render);
    render();
    if (savedEp) setTimeout(() => list.querySelector('.is-here')?.scrollIntoView({ block: 'center' }), 60);
    return el('aside', { class: 'side-panel glass' }, el('div', { class: 'sp-head' }, el('b', {}, t(keys.length === 1 ? 'ep.seasons1' : 'ep.seasonsN', { n: keys.length })), sel), el('div', { class: 'sp-search' }, filter), list);
  },

  spinner() {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('class', 'spinner');
    s.innerHTML = '<use href="#logo"/>';
    return s;
  },

  // ---------- Starting playback (shared with the room when in one) ----------
  canStart() {
    if (Room.inRoom && !Room.canControl) { toast('The host controls what plays in this room.'); return false; }
    return true;
  },

  startPlayback(kind, source, opts, seekTo, { force } = {}) {
    if (!force && !this.canStart()) return;
    Player.load(kind, source, opts);
    Room.setSource(source, { force });
    if (seekTo && Player.adapter?.video) {
      const v = Player.adapter.video, go = () => Player.adapter.apply({ time: seekTo, paused: false });
      v.readyState >= 1 ? go() : v.addEventListener?.('loadedmetadata', go, { once: true });
    }
  },

  playIptv(item, { fromStart } = {}) {
    // An M3U film or channel from My list on another device: its address (which can hold the login) is not
    // kept with the list, so it is found again in this playlist.
    if (item.m3uItem && !item.url && this.iptv?.loadM3U) {
      this.iptv.loadM3U().then((list) => {
        // M3U entries are numbered in playlist order, so the name decides when the playlist changed.
        const l = list || [];
        const e = l.find((x) => String(x.id) === String(item.id) && x.name === item.name) || l.find((x) => x.name === item.name && (!x.kind || x.kind === item.kind));
        if (e?.url) this.playIptv({ ...item, url: e.url }, { fromStart });
        else toast(t('iptv.notFound'));
      }).catch((e) => toast(e.message || String(e)));
      return;
    }
    const url = this.iptv.streamUrl(item);
    const source = { ...this.iptv.roomSource(item), relay: 'ondemand', image: item.logo || undefined };
    // Opening a film or an episode yourself carries on from where you left it.
    const saved = !fromStart && item.kind !== 'live' && this.savedFor(item);
    const at = saved && !HistoryCore.isFinished(saved) && saved.position > 5 ? saved.position : 0;
    this.startPlayback('media', source, { url, live: item.kind === 'live' }, at);
    if (item.kind === 'episode' && item.seriesId && Player.source === source) EpisodesUI.attach(item, this.iptv);
  },

  // ---------- Streaming platforms ----------
  /** Built once per language: eight tiles, nothing to fetch but each site's icon (cached by the browser). */
  renderStreaming() {
    // Redrawn only when the language or a saved sign-in changes.
    const logins = this.streamLogins || {};
    const key = settings.get().lang + JSON.stringify(logins);
    if (this.streamKey === key) return;
    this.streamKey = key;
    $('#streamGrid').replaceChildren(...PLATFORMS.map((p, i) => {
      // The initial shows until the icon arrives (or for good, offline); the icon fades in over it.
      const mark = el('span', { class: 'st-mark' }, el('span', { class: 'st-initial', 'aria-hidden': 'true' }, p.name.slice(0, 1)));
      const img = el('img', { src: platformIcon(p), alt: '', decoding: 'async', draggable: 'false', onerror: () => img.remove() });
      const shown = () => mark.classList.add('has-icon');
      img.addEventListener('load', shown, { once: true });
      mark.append(img);
      if (img.complete && img.naturalWidth) shown();
      const email = logins[p.id];
      const tile = el('button', { class: 'stream-tile', type: 'button', 'data-platform': p.id, title: p.name, onclick: () => this.openPlatform(p) },
        el('span', { class: 'st-art' }, mark,
          p.ar ? el('span', { class: 'st-badge' }, t('stream.arabic')) : null,
          el('span', { class: 'st-open', 'aria-hidden': 'true' }, icon('i-play'), t('stream.open'))),
        el('span', { class: 'st-text' }, el('b', {}, p.name), el('small', {}, t('pf.' + p.id))));
      // The email this platform was signed in with: shown under the tile, with a way to forget it.
      // '*': signed in, but no email was seen (a phone number, Google, or a sign-in cookie).
      const who = email === '*' ? t('stream.signedIn') : email;
      const acct = email ? el('div', { class: 'st-acct' },
        el('i', { class: 'dot dot-on', 'aria-hidden': 'true' }),
        el('span', { class: 'st-email', title: who }, who),
        el('button', { class: 'st-forget', type: 'button', title: t('stream.forget'), 'aria-label': `${t('stream.forget')}: ${p.name}`, onclick: () => this.forgetPlatformLogin(p) }, icon('i-x'))) : null;
      return el('div', { class: 'stream-item', role: 'listitem', style: `--b1:${p.b1};--b2:${p.b2};--i:${i}` }, tile, acct);
    }));
  },

  /** Saved sign-in emails per platform (kept encrypted by the app; the sites keep the login itself). */
  async loadStreamLogins() {
    const S = window.sahra.streamLogins;
    if (!S) return;
    if (!this.streamLoginsBound) { this.streamLoginsBound = true; S.on((map) => { this.streamLogins = map || {}; if (this.screen === 'streaming') this.renderStreaming(); }); }
    this.streamLogins = (await S.get().catch(() => ({}))) || {};
    if (this.screen === 'streaming') this.renderStreaming();
  },

  async forgetPlatformLogin(p) {
    const old = this.streamLogins?.[p.id];
    this.streamLogins = await window.sahra.streamLogins.forget(p.id);
    this.renderStreaming();
    toast(t('stream.forgotten', { name: p.name }), 6000);
    return old;
  },

  openPlatform(p) { this.openLink(p.url, p.name); },

  openLink(raw, name, resume) {
    let url = String(raw || '').trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    // Stardima opens as Sahra's own Stardima screens (stardima.js), never as the site's pages with their ads.
    if (typeof Stardima !== 'undefined' && /^https?:\/\/([^/]+\.)?stardima\.com(\/|$)/i.test(url)) { this.rememberLink(url, name); return Stardima.openUrl(url, resume); }
    // MyCima the same way (mycima.js).
    if (typeof Mycima !== 'undefined' && /^https?:\/\/([^/]+\.)?mycima\.cc(\/|$)/i.test(url)) { this.rememberLink(url, name); return Mycima.openUrl(url, resume); }
    this.rememberLink(url, name);
    let path = url; try { path = new URL(url).pathname; } catch {}
    const source = MEDIA_EXT.test(path) // the file type of the address itself, not of a link inside its query
      ? { kind: 'media', url, title: decodeURIComponent(url.split('/').pop().split('?')[0]) || url, live: /\.m3u8/i.test(url) ? undefined : false }
      : { kind: 'web', url, title: name || hostOf(url).replace(/^www\./, '') };
    const pf = source.kind === 'web' && platformOf(url);
    if (pf) {
      const site = pf.nameAr && settings.get().lang === 'ar' ? pf.nameAr : pf.name;
      source.platform = pf.id; source.site = site; if (!name) source.title = site;
    }
    // Phones: some platforms only play in their own app (Android decides; see window.sahra.platformApp).
    if (pf && window.sahra.platformApp) {
      window.sahra.platformApp(pf.id, url).then((opened) => {
        if (opened) toast(t(opened === 'store' ? 'stream.needApp' : 'stream.inApp', { name: pf.name }), 7000);
        else this.startPlayback(source.kind, source, { url, live: source.live, ...resume });
      });
      return;
    }
    this.startPlayback(source.kind, source, { url, live: source.live, ...resume });
  },

  // ---------- "Any link": a link of your own, or a ready site ----------
  /** Show one of the link screen's two tabs. The first visit to Ready sites takes the "New" marks away. */
  linkTab(which) {
    const ready = which === 'ready';
    for (const b of $$('#linkTabs .tab')) { const on = b.dataset.linkTab === which; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }
    $('#readyPane').classList.toggle('hidden', !ready);
    $('#linkPane').classList.toggle('hidden', ready);
    if (ready) {
      this.renderReady();
      if (!settings.get().readySeen) settings.set({ readySeen: true });
    } else if (!/\b(touch|tvapp)\b/.test(document.documentElement.className)) setTimeout(() => $('#linkInput').focus(), 80);
    this.markReadyNew();
  },

  /** "New" on the Ready sites tab and on the Any link card, until Ready sites has been opened once. */
  markReadyNew() {
    const fresh = !settings.get().readySeen;
    $('#readyNew')?.classList.toggle('hidden', !fresh);
    $('#linkCardNew')?.classList.toggle('hidden', !fresh);
  },

  renderReady() {
    const key = settings.get().lang;
    if (this.readyKey === key) return;
    this.readyKey = key;
    const ar = key === 'ar';
    $('#readyGrid').replaceChildren(...READY_SITES.map((p, i) => {
      const name = ar && p.nameAr ? p.nameAr : p.name;
      const mark = el('span', { class: 'st-mark' }, el('span', { class: 'st-initial', 'aria-hidden': 'true' }, name.slice(0, 1)));
      const img = el('img', { src: platformIcon(p), alt: '', decoding: 'async', draggable: 'false', onerror: () => img.remove() });
      img.addEventListener('load', () => mark.classList.add('has-icon'), { once: true });
      mark.append(img);
      if (img.complete && img.naturalWidth) mark.classList.add('has-icon');
      const tile = el('button', { class: 'stream-tile ready-tile', type: 'button', 'data-site': p.id, title: name, onclick: () => this.openLink(p.url) },
        el('span', { class: 'st-art' }, mark,
          el('span', { class: 'st-badge' }, t('stream.arabic')),
          el('span', { class: 'st-open', 'aria-hidden': 'true' }, icon('i-play'), t('rs.open'))),
        el('span', { class: 'st-text' }, el('b', {}, name), el('small', {}, t(p.sub))));
      return el('div', { class: 'stream-item', role: 'listitem', style: `--b1:${p.b1};--b2:${p.b2};--i:${i}` }, tile);
    }));
  },

  bindLink() {
    for (const b of $$('#linkTabs .tab')) b.addEventListener('click', () => this.linkTab(b.dataset.linkTab));
    this.markReadyNew();
    $('#linkForm').addEventListener('submit', (e) => { e.preventDefault(); this.openLink($('#linkInput').value); $('#linkInput').value = ''; });
    $('#linkPaste').addEventListener('click', async () => {
      try { const txt = (await navigator.clipboard.readText()).trim(); if (txt) { $('#linkInput').value = txt; this.openLink(txt); $('#linkInput').value = ''; } else toast(t('link.clipEmpty')); }
      catch { $('#linkInput').focus(); }
    });
    // A page that loads a plain video stream: offer it in Sahra's own player.
    window.sahra.onMediaFound?.((d) => {
      const a = Player.adapter;
      if (Player.kind !== 'web' || !a || (a.wcId && d.wcId !== a.wcId)) return;
      // Protected video (Widevine) cannot play outside its page, and a piece of a DASH stream is not a whole video.
      if (a.last?.protected || /init[-_.]|stream_type=dash|\.m4s(\?|$)|\/segment/i.test(d.url)) return;
      // A sound-only file is not a video to pick: it is played beside the picture file (found-media.js).
      if (d.kind === 'audio') {
        const list = (a.foundAudio ||= []), key = d.url.split('?')[0];
        const i = list.findIndex((x) => x.url.split('?')[0] === key);
        if (i >= 0) list.splice(i, 1);
        list.push(d);
        if (list.length > 6) list.shift();
        return;
      }
      if (this.addFound(a, d)) this.showFound(a.found);
    });
    $('#playFound').addEventListener('click', (e) => { e.stopPropagation(); this.playFound(); });
    // A link clicked on a website that opens a new tab: a new tab in the page view, like a browser.
    window.sahra.onOpenTab?.((d) => {
      const a = Player.adapter;
      if (!d?.url) return;
      if (Player.kind === 'web' && a?.openTab && this.screen === 'player') a.openTab(d.url);
      else this.openLink(d.url);
    });
    $('#cleanBtn').addEventListener('click', (e) => { e.stopPropagation(); const a = Player.adapter; a?.setCleanWanted?.(!a.controls); });
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.found-menu, #playFound')) this.closeFoundMenu(); }, true);
    $('#linkSave').addEventListener('click', () => this.saveLinkFlow($('#linkInput').value, null, $('#linkSave')));
    $('#linkSave').title = t('sl.save');
    this.renderRecentLinks();
    this.renderSavedLinks();
    this.pullSavedLinks();
  },

  /** Every video the page loads is kept (a page can hold several); false when it is one already known. */
  addFound(a, d) {
    const list = a.found || (a.found = []);
    const parts = (u) => { try { const x = new URL(u); return { host: x.host, path: x.pathname, dir: x.host + x.pathname.replace(/[^/]*$/, ''), full: x.origin + x.pathname + x.search }; } catch { return { host: '', path: u, dir: u, full: u }; } };
    const p = parts(d.url);
    // The same file asked for again (another byte range or a fresh token) is the same video: keep the newest address.
    const same = list.find((x) => { const q = parts(x.url); return q.full === p.full || (d.kind === 'file' && x.kind === 'file' && q.host === p.host && q.path === p.path && /\.(mp4|webm|mkv)$/i.test(p.path)); });
    if (same) { Object.assign(same, { url: d.url, referer: d.referer, size: d.size || same.size }); return false; }
    // An HLS quality list inside a master playlist already found (same folder or below it) is that same video.
    if (d.kind === 'hls' && list.some((x) => x.kind === 'hls' && p.dir.startsWith(parts(x.url).dir))) return false;
    if (list.length >= 12) return false;
    list.push({ ...d, n: list.length + 1 });
    return true;
  },

  showFound(list) {
    const n = list?.length || 0, btn = $('#playFound');
    btn.classList.toggle('hidden', !n);
    let badge = btn.querySelector('.found-count');
    if (!badge) btn.append(badge = el('span', { class: 'found-count' }));
    badge.textContent = n > 1 ? String(n) : '';
    badge.classList.toggle('hidden', n < 2);
    btn.title = n > 1 ? t('link.foundMany', { n }) : '';
    if (!n) this.closeFoundMenu();
    else if (this.foundMenu) this.openFoundMenu(); // a new video turned up while the list is open
  },

  /** Clean view's switch in the top bar: shown while a whole film or episode plays on a streaming platform. */
  showClean(ready, on) {
    const btn = $('#cleanBtn');
    if (!btn) return;
    btn.classList.toggle('hidden', !ready);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    // A ready site with cinema mode: the switch is its full screen.
    const cinema = !!Player.adapter?.cinemaSite;
    const label = cinema ? t(on ? 'rs.cinemaOff' : 'rs.cinema') : on ? t('clean.off', { name: Player.source?.site || '' }) : t('clean.on');
    const span = btn.querySelector('span');
    if (span.textContent !== label) span.textContent = label;
    btn.title = on ? '' : t(cinema ? 'rs.cinemaTitle' : 'clean.title');
    btn.classList.toggle('btn-primary', !on);
    btn.classList.toggle('btn-glass', on);
  },

    closeFoundMenu() { this.foundMenu?.remove(); this.foundMenu = null; $('#playFound')?.setAttribute('aria-expanded', 'false'); },

  /** Several videos on the page: a list to pick from, newest first (usually the one just started). */
  openFoundMenu() {
    const a = Player.adapter, list = a?.found || [];
    this.foundMenu?.remove();
    const btn = $('#playFound'), box = btn.closest('.player');
    const newest = list[list.length - 1];
    const fmtSize = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB');
    const item = (d) => {
      let name = '', host = '';
      try { const u = new URL(d.url); host = u.host.replace(/^www\./, ''); name = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || ''); } catch {}
      const ext = (/\.([a-z0-9]{2,4})$/i.exec(name)?.[1] || '').toUpperCase();
      const kind = d.kind === 'hls' ? t('link.stream') + ' · HLS' : ext || 'Video';
      const sub = [kind, d.size ? fmtSize(d.size) : '', host].filter(Boolean).join(' · ');
      return el('button', { class: 'vp-item found-item', type: 'button', role: 'menuitem', title: d.url, onclick: () => { this.closeFoundMenu(); this.playFound(d); } },
        el('span', { class: 'found-num' }, String(d.n)),
        el('span', { class: 'found-text' }, el('b', {}, t('link.videoN', { n: d.n }), d === newest ? el('em', { class: 'found-new' }, t('link.latest')) : ''), el('small', {}, sub)),
        icon('i-play', 'ic'));
    };
    const menu = (this.foundMenu = el('div', { class: 'vp-menu found-menu', role: 'menu' },
      el('div', { class: 'vp-head' }, t('link.choose')), ...list.slice().reverse().map(item)));
    box.append(menu);
    // Under the button, kept inside the player.
    const b = btn.getBoundingClientRect(), r = box.getBoundingClientRect();
    menu.style.top = Math.round(b.bottom - r.top + 8) + 'px';
    const left = Math.min(Math.max(12, b.left - r.left), r.width - menu.offsetWidth - 12);
    menu.style.left = Math.round(Math.max(12, left)) + 'px';
    btn.setAttribute('aria-expanded', 'true');
    menu.querySelector('.found-item')?.focus();
  },

  /** True while the player shows a video taken from a page with "Play video only". */
  isFoundPlayback() { return !!(this.foundBack && Player.kind === 'media' && Player.source?.url === this.foundBack.media); },

  async playFound(pick) {
    const a = Player.adapter, list = a?.found || [];
    if (!pick && list.length > 1) return this.foundMenu ? this.closeFoundMenu() : this.openFoundMenu();
    const d = pick || list[0];
    if (!d) return;
    await window.sahra.mediaPrepare({ url: d.url, referer: d.referer, wcId: d.wcId });
    const title = (Player.source?.title || hostOf(d.page)).replace(/^www\./, '');
    this.showFound(null);
    // A streaming platform: know the episode (title, picture, page) before leaving its page, so Continue
    // watching saves the episode and not a video address that expires. Ask the page if it has not said yet.
    if (Player.source?.platform && !a.meta) {
      try { a.view.send('wt-cmd', { action: 'meta' }); } catch {}
      for (let i = 0; i < 15 && !a.meta && Player.adapter === a; i++) await new Promise((r) => setTimeout(r, 200));
    }
    if (Player.adapter !== a) return;
    let pageUrl = ''; try { pageUrl = a.view.getURL(); } catch {}
    const from = Player.source?.platform
      ? { ...(a.meta || { url: pageUrl || Player.source.url, title: Player.source.title }), platform: Player.source.platform, site: Player.source.site }
      : undefined;
    const onDead = from && ((pos) => { toast(t('link.expired'), 6000); this.openLink(from.url, from.title, { resumeAt: pos, resumeDur: from.duration }); });
    // Carry on from the minute the page was at (the stream itself starts from the beginning).
    const at = Player.adapter?.last && !Player.adapter.last.live ? Player.adapter.last.time : 0;
    // Back from this video returns to the page it came from, not to the screen before the page.
    const back = { source: { ...Player.source }, url: pageUrl || Player.source?.url, media: d.url };
    // Picture and sound together: many sites (WATCH IT among them) send them separately (found-media.js).
    const opts = { url: d.url, onDead, hls: d.kind === 'hls', found: d.kind };
    if (d.kind === 'hls') {
      const pick = await this.foundHls(d, list);
      if (Player.adapter !== a) return;
      if (pick.master) opts.url = URL.createObjectURL(new Blob([pick.master], { type: 'application/vnd.apple.mpegurl' }));
      else if (pick.url) opts.url = pick.url;
      opts.how = pick.master ? 'joined' : pick.url !== d.url ? 'master' : 'as-is';
    } else {
      const s = FoundMedia.soundFor(d, a.foundAudio);
      if (s) { opts.audio = s.url; await window.sahra.mediaPrepare({ url: s.url, referer: s.referer || d.referer, wcId: s.wcId }); }
    }
    this.startPlayback('media', { kind: 'media', url: d.url, title: from?.title || title, referer: d.referer, live: undefined, page: from }, opts, at > 5 ? at : 0);
    if (Player.source?.url === d.url) this.foundBack = back;
  },

  /** The HLS lists the page loaded, read (the page's own headers go with them), and what to play for d. */
  async foundHls(d, list) {
    const hls = list.filter((x) => x.kind === 'hls').slice(-8);
    if (!hls.includes(d)) hls.push(d);
    const read = async (x) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      try {
        const r = await fetch(x.url, { signal: ctrl.signal });
        const text = r.ok ? await r.text() : '';
        return { url: x.url, text: text.length < 2e6 ? text : '' };
      } catch { return { url: x.url, text: '' }; } finally { clearTimeout(timer); }
    };
    try { return FoundMedia.pickHls(d, await Promise.all(hls.map(read))); } catch { return { url: d.url }; }
  },

  /** Leave a "Play video only" video for the page it came from, at the same minute when the page's video allows. */
  backToFoundPage() {
    const fb = this.foundBack;
    this.foundBack = null;
    const v = Player.adapter?.video;
    const at = v && Number.isFinite(v.duration) ? v.currentTime : 0;
    this.saveProgress();
    this.startPlayback('web', { ...fb.source, kind: 'web', url: fb.url }, { url: fb.url, resumeAt: at, resumeDur: at ? v.duration : undefined });
    return Player.kind === 'web';
  },

  rememberLink(url, title) {
    if (platformOf(url)) return; // streaming platforms live on their own screen, not in Links
    try {
      const list = JSON.parse(localStorage.getItem('sahra.recentLinks') || '[]').filter((x) => x.url !== url);
      list.unshift({ url, title: title || hostOf(url), at: Date.now() });
      localStorage.setItem('sahra.recentLinks', JSON.stringify(list.slice(0, 8)));
    } catch {}
    this.renderRecentLinks();
  },

  recentLinks() { try { return JSON.parse(localStorage.getItem('sahra.recentLinks') || '[]').filter((x) => !platformOf(x.url)); } catch { return []; } },
  saveRecentLinks(list) { try { localStorage.setItem('sahra.recentLinks', JSON.stringify(list.slice(0, 8))); } catch {} this.renderRecentLinks(); },

  /** "Paste a link": recent sites, like Continue watching: × on each, "Clear all" asks first, both can be undone. */
  renderRecentLinks() {
    const list = this.recentLinks();
    const box = $('#recentLinks');
    box.classList.toggle('hidden', !list.length);
    const actions = $('#recentActions');
    const showClear = () => actions.replaceChildren(el('button', { class: 'cw-clear', type: 'button', onclick: askClear }, icon('i-trash'), t('cw.clear')));
    const askClear = () => {
      const no = el('button', { class: 'cw-clear', type: 'button', onclick: showClear }, t('common.cancel'));
      actions.replaceChildren(el('span', { class: 'cw-ask' }, t('link.clearAsk')),
        el('button', { class: 'cw-clear cw-yes', type: 'button', onclick: () => {
          const old = this.recentLinks();
          this.saveRecentLinks([]);
          toast(t('link.cleared'), 8000, { label: t('cw.undo'), onclick: () => this.saveRecentLinks(old) });
        } }, t('cw.yes')), no);
      no.focus();
    };
    showClear();
    $('#recentList').replaceChildren(...list.map((x) => {
      const item = el('div', { class: 'rl-item' });
      item.append(el('button', { class: 'recent-link', type: 'button', title: x.url, onclick: () => this.openLink(x.url) },
        el('img', { src: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostOf(x.url))}&sz=64`, alt: '', onerror: (e) => e.target.remove() }),
        el('span', {}, el('b', {}, (x.title || hostOf(x.url)).replace(/^www\./, '')), el('small', { class: 'muted' }, x.url.replace(/^https?:\/\/(www\.)?/, '')))),
      el('button', { class: 'cw-remove rl-second', type: 'button', title: t('sl.save'), 'aria-label': `${t('sl.save')}: ${x.title || hostOf(x.url)}`, onclick: (e) => { e.stopPropagation(); this.saveLinkFlow(x.url, x.title, e.currentTarget); } }, icon('i-bookmark')),
      el('button', { class: 'cw-remove rl-remove', type: 'button', title: t('cw.remove'), 'aria-label': `${t('cw.remove')}: ${x.title || hostOf(x.url)}`, onclick: () => {
        item.classList.add('removing');
        setTimeout(() => {
          const old = this.recentLinks();
          this.saveRecentLinks(old.filter((y) => y.url !== x.url));
          toast(t('link.removed'), 6000, { label: t('cw.undo'), onclick: () => this.saveRecentLinks(old) });
        }, 200);
      } }, icon('i-x')));
      return item;
    }));
  },

  // ---------- Saved links + folders (Any link) ----------
  savedStore() { return (this._savedStore ||= SavedLinks.createStore(undefined, () => this.savedSync().schedule())); },
  /** Saved links follow the account (pulled on sign-in and when the Links screen opens, pushed on each change). */
  savedSync() {
    return (this._savedSync ||= SavedLinks.createSync({
      store: this.savedStore(),
      userId: () => Account.user?.id || null,
      remote: Account.docRemote('saved_links'),
    }));
  },
  pullSavedLinks(force) {
    const id = Account.user?.id;
    if (!id) return;
    const now = Date.now();
    if (!force && this._savedPulled?.id === id && now - this._savedPulled.at < 30000) return;
    this._savedPulled = { id, at: now };
    this.savedSync().pull().then((changed) => { if (changed) this.renderSavedLinks(); });
  },

  renderSavedLinks() {
    const box = $('#savedLinks');
    if (!box) return;
    const state = this.savedStore().load();
    const collapsed = this._savedCollapsed || (this._savedCollapsed = new Set());
    $('#savedActions').replaceChildren(el('button', { class: 'cw-clear', type: 'button', onclick: () => { this._savedNewFolder = true; this.renderSavedLinks(); } }, icon('i-plus'), t('sl.newFolder')));
    const list = $('#savedList');
    const blocks = [];
    if (this._savedNewFolder) {
      let done = false;
      const input = el('input', { class: 'input input-sm sl-new-input', type: 'text', placeholder: t('sl.newFolderName'), 'aria-label': t('sl.newFolderName') });
      const finish = (commit) => {
        if (done) return; done = true;
        this._savedNewFolder = false;
        if (commit && input.value.trim()) {
          const f = this.savedStore().addFolder(input.value);
          if (f) collapsed.delete(f.id);
        }
        this.renderSavedLinks();
      };
      input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
      input.addEventListener('blur', () => finish(true));
      blocks.push(el('div', { class: 'sl-folder' }, el('div', { class: 'sl-new-row sl-new-row-block' }, input,
        el('button', { class: 'cw-clear', type: 'button', onclick: () => finish(true) }, icon('i-plus'), t('sl.create')))));
    }
    const folderBlock = (folder) => {
      const fid = folder ? folder.id : null;
      const links = state.links.filter((l) => l.folderId === fid);
      if (!folder && !links.length) return null; // hide an empty Unsorted
      if (folder && this._savedConfirmDelete === fid) {
        return el('div', { class: 'sl-folder' }, el('div', { class: 'sl-ask' },
          el('span', { class: 'cw-ask' }, t('sl.deleteAsk', { name: folder.name })),
          el('button', { class: 'cw-clear cw-yes', type: 'button', onclick: () => {
            const old = this.savedStore().load();
            this._savedConfirmDelete = null;
            this.savedStore().deleteFolder(fid);
            this.renderSavedLinks();
            toast(t('sl.folderRemoved'), 8000, { label: t('cw.undo'), onclick: () => { this.savedStore().save(old); this.renderSavedLinks(); } });
          } }, t('sl.yesDelete')),
          el('button', { class: 'cw-clear', type: 'button', onclick: () => { this._savedConfirmDelete = null; this.renderSavedLinks(); } }, t('common.cancel'))));
      }
      const closed = collapsed.has(fid);
      const block = el('div', { class: 'sl-folder' + (closed ? ' closed' : '') });
      if (folder && this._savedRenaming === fid) {
        let done = false;
        const input = el('input', { class: 'input input-sm sl-rename', type: 'text', value: folder.name, 'aria-label': t('sl.rename') });
        const finish = (commit) => {
          if (done) return; done = true;
          if (commit && input.value.trim()) this.savedStore().renameFolder(fid, input.value);
          this._savedRenaming = null;
          this.renderSavedLinks();
        };
        input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
        input.addEventListener('blur', () => finish(true));
        block.append(el('div', { class: 'sl-folder-head' }, el('span', { class: 'sl-folder-ic' }, icon('i-folder')), input));
      } else {
        block.append(el('button', { class: 'sl-folder-head', type: 'button', 'aria-expanded': String(!closed), onclick: (e) => {
          const shut = !block.classList.contains('closed');
          shut ? collapsed.add(fid) : collapsed.delete(fid);
          block.classList.toggle('closed', shut);
          e.currentTarget.setAttribute('aria-expanded', String(!shut));
        } },
          el('span', { class: 'sl-folder-ic' }, icon('i-folder')),
          el('span', { class: 'sl-folder-name' }, folder ? folder.name : t('sl.unsorted')),
          el('span', { class: 'sl-count' }, String(links.length)),
          icon('i-chevron', 'ic chev sl-chev')));
      }
      if (folder) block.append(el('button', { class: 'cw-remove sl-more', type: 'button', title: t('common.menu'), 'aria-label': t('common.menu'), onclick: (e) => { e.stopPropagation(); this.openFolderMenu(e.currentTarget, folder); } }, icon('i-more')));
      // Add a link straight into this folder, without going through the link box above.
      const key = fid || '__unsorted';
      let adder;
      if (this._savedAddIn === key) {
        let done = false;
        const input = el('input', { class: 'input input-sm sl-add-input', type: 'url', inputmode: 'url', placeholder: t('sl.addHerePh'), 'aria-label': t('sl.addHere') });
        const finish = (commit) => {
          if (done) return; done = true;
          this._savedAddIn = null;
          let u = input.value.trim();
          if (commit && u) {
            if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
            if (hostOf(u).includes('.')) {
              this.savedStore().saveLink(u, hostOf(u).replace(/^www\./, ''), fid);
              toast(t('sl.saved', { name: folder ? folder.name : t('sl.unsorted') }));
            } else toast(t('sl.needUrl'));
          }
          this.renderSavedLinks();
        };
        input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
        input.addEventListener('blur', () => setTimeout(() => finish(true), 120));
        adder = el('div', { class: 'sl-new-row sl-add-row' }, input,
          el('button', { class: 'cw-clear', type: 'button', onmousedown: (e) => e.preventDefault(), onclick: () => finish(true) }, icon('i-plus'), t('sl.add')));
      } else {
        adder = el('button', { class: 'sl-add-here', type: 'button', onclick: () => { this._savedAddIn = key; collapsed.delete(fid); this.renderSavedLinks(); } }, icon('i-plus'), t('sl.addHere'));
      }
      block.append(el('div', { class: 'sl-links' }, el('div', { class: 'sl-links-in' }, ...links.map((l) => this.savedLinkRow(l)), adder)));
      return block;
    };
    for (const f of state.folders) { const b = folderBlock(f); if (b) blocks.push(b); }
    const unsorted = folderBlock(null);
    if (unsorted) blocks.push(unsorted);
    if (!blocks.length) blocks.push(el('p', { class: 'sl-empty' }, t('sl.empty')));
    list.replaceChildren(...blocks);
    const focusInput = list.querySelector('.sl-rename, .sl-new-input, .sl-add-input');
    if (focusInput) { focusInput.focus(); if (focusInput.select) focusInput.select(); }
  },

  /** One saved link row: the same card as a recent link, plus move + remove. */
  savedLinkRow(l) {
    const item = el('div', { class: 'rl-item' });
    item.append(
      el('button', { class: 'recent-link', type: 'button', title: l.url, onclick: () => this.openLink(l.url) },
        el('img', { src: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostOf(l.url))}&sz=64`, alt: '', onerror: (e) => e.target.remove() }),
        el('span', {}, el('b', {}, (l.title || hostOf(l.url)).replace(/^www\./, '')), el('small', { class: 'muted' }, l.url.replace(/^https?:\/\/(www\.)?/, '')))),
      el('button', { class: 'cw-remove rl-second', type: 'button', title: t('sl.move'), 'aria-label': `${t('sl.move')}: ${l.title}`, onclick: (e) => {
        e.stopPropagation();
        this.openFolderPicker(e.currentTarget, { title: t('sl.moveTo'), onPick: (fid, fname) => {
          this.savedStore().moveLink(l.id, fid);
          this.renderSavedLinks();
          toast(t('sl.moved', { name: fname }));
        } });
      } }, icon('i-folder')),
      el('button', { class: 'cw-remove rl-remove', type: 'button', title: t('cw.remove'), 'aria-label': `${t('cw.remove')}: ${l.title}`, onclick: () => {
        item.classList.add('removing');
        setTimeout(() => {
          const old = this.savedStore().load();
          this.savedStore().removeLink(l.id);
          this.renderSavedLinks();
          toast(t('sl.removed'), 6000, { label: t('cw.undo'), onclick: () => { this.savedStore().save(old); this.renderSavedLinks(); } });
        }, 200);
      } }, icon('i-x')));
    return item;
  },

  /** Save a link into a folder: asks which folder with a small picker. */
  saveLinkFlow(url, title, anchor) {
    let u = String(url || '').trim();
    if (!u) { toast(t('sl.needUrl')); $('#linkInput')?.focus(); return; }
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    const name = (title && String(title).trim()) || hostOf(u).replace(/^www\./, '');
    this.openFolderPicker(anchor, { title: t('sl.pickFolder'), onPick: (fid, fname) => {
      this.savedStore().saveLink(u, name, fid);
      this.renderSavedLinks();
      toast(t('sl.saved', { name: fname }));
    } });
  },

  /** Folder picker (save / move): existing folders + Unsorted + a new-folder row. */
  openFolderPicker(anchor, { title, onPick }) {
    const state = this.savedStore().load();
    const menu = el('div', { class: 'sl-menu', role: 'menu' }, el('div', { class: 'vp-head' }, title));
    const pick = (fid, fname) => { this.closeSavedPicker(); onPick(fid, fname); };
    const item = (fid, label, ic) => {
      const n = fid === null ? state.links.filter((l) => !l.folderId).length : state.links.filter((l) => l.folderId === fid).length;
      return el('button', { class: 'vp-item', type: 'button', role: 'menuitem', onclick: () => pick(fid, label) },
        icon(ic, 'ic'), el('span', { style: 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, label),
        el('span', { class: 'sl-count' }, String(n)));
    };
    menu.append(item(null, t('sl.unsorted'), 'i-list'));
    for (const f of state.folders) menu.append(item(f.id, f.name, 'i-folder'));
    const input = el('input', { class: 'input input-sm sl-new-input', type: 'text', placeholder: t('sl.newFolderName'), 'aria-label': t('sl.newFolderName') });
    const add = el('button', { class: 'cw-clear', type: 'button' }, icon('i-plus'), t('sl.create'));
    const create = () => {
      const f = this.savedStore().addFolder(input.value);
      if (!f) { input.focus(); return; }
      this.renderSavedLinks();
      pick(f.id, f.name);
    };
    add.addEventListener('click', create);
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') create(); });
    menu.append(el('div', { class: 'sl-new-row' }, input, add));
    this.showSavedPopover(anchor, menu);
  },

  /** A folder's ⋯ menu: rename / delete (delete asks first, links move to Unsorted). */
  openFolderMenu(anchor, folder) {
    const menu = el('div', { class: 'sl-menu', role: 'menu' }, el('div', { class: 'vp-head' }, folder.name));
    menu.append(
      el('button', { class: 'vp-item', type: 'button', role: 'menuitem', onclick: () => { this.closeSavedPicker(); this._savedRenaming = folder.id; this.renderSavedLinks(); } }, icon('i-edit', 'ic'), el('span', {}, t('sl.rename'))),
      el('button', { class: 'vp-item', type: 'button', role: 'menuitem', onclick: () => { this.closeSavedPicker(); this._savedConfirmDelete = folder.id; this.renderSavedLinks(); } }, icon('i-trash', 'ic'), el('span', {}, t('sl.delete'))));
    this.showSavedPopover(anchor, menu);
  },

  /** A small fixed popover next to its anchor (same look as .vp-menu), closed by tapping outside. */
  showSavedPopover(anchor, menu) {
    this.closeSavedPicker();
    document.body.append(menu);
    this.savedPicker = menu;
    const r = anchor.getBoundingClientRect();
    const w = Math.min(300, window.innerWidth - 24);
    menu.style.width = w + 'px';
    let left = Math.min(Math.max(12, r.left), window.innerWidth - w - 12);
    let top = r.bottom + 8;
    const h = menu.offsetHeight;
    if (top + h > window.innerHeight - 12) top = Math.max(12, r.top - h - 8);
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
    this._savedPickerCloser = (e) => { if (!menu.contains(e.target)) this.closeSavedPicker(); };
    document.addEventListener('pointerdown', this._savedPickerCloser, true);
  },
  closeSavedPicker() {
    if (this.savedPicker) { this.savedPicker.remove(); this.savedPicker = null; }
    if (this._savedPickerCloser) { document.removeEventListener('pointerdown', this._savedPickerCloser, true); this._savedPickerCloser = null; }
  },

  async loadScreenSources() {
    const grid = $('#screenGrid');
    grid.innerHTML = '';
    grid.append(el('div', { class: 'loading-block' }, this.spinner()));
    const platform = await window.sahra.platform();
    $('#screenNote').textContent = platform === 'win32'
      ? 'Your computer sound is shared too. Netflix and other protected video shows black when screen-shared; use the Netflix card instead.'
      : platform === 'android'
        ? 'Android asks before sharing your screen. Sound is shared from apps that allow it; protected apps like Netflix show black.'
        : 'macOS asks for Screen Recording permission the first time. Computer sound is not shared on macOS.';
    const sources = await window.sahra.screenSources();
    grid.innerHTML = '';
    sources.forEach((s, i) => grid.append(el('button', { type: 'button', style: `--i:${i}`, onclick: () => this.startScreen(s) }, el('img', { src: s.thumb, alt: '' }), el('span', {}, s.name))));
  },

  async startScreen(s) {
    if (!this.canStart()) return;
    await window.sahra.selectScreen(s.id);
    let stream;
    try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true }); } catch (e) { toast('Screen sharing was blocked: ' + e.message); return; }
    const source = { kind: 'screen', title: `${Account.me.name}'s screen`, relay: 'all' };
    Player.load('preview', source, stream);
    stream.getVideoTracks()[0].addEventListener('ended', () => this.stop());
    if (Room.setSource(source)) Room.startBroadcast(stream);
  },

  bindFile() {
    const dz = $('#dropZone');
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('over'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('over'));
    dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('over'); this.playFile(e.dataTransfer.files[0]); });
    $('#fileInput').addEventListener('change', (e) => { this.playFile(e.target.files[0]); e.target.value = ''; });
  },

  playFile(file) {
    if (!file || !this.canStart()) return;
    const source = { kind: 'file', title: file.name, relay: 'all' };
    Player.load('media', source, { file });
    if (Room.setSource(source)) Room.relayMyPlayer('all');
  },

  stop() {
    if (this.screen === 'player' && this.isFoundPlayback() && this.backToFoundPage()) return;
    this.foundBack = null;
    this.saveProgress();
    Player.stop();
    if (Room.inRoom && Room.canControl && Room.isOwner) { Room.source = null; Room.stopBroadcast(); Room.send({ type: 'source', source: null }); }
    if (this.screen === 'player') this.go(this.stack.pop() || 'menu', { replace: true });
  },

  // ---------- What the room tells us to play ----------
  async playRoomSource(src) {
    // Only open web addresses (the room server checks too, but a custom server might not).
    const web = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);
    if (((src.kind === 'web' || src.kind === 'media') && !web(src.url)) || (src.referer && !web(src.referer))) { toast(t('room.blockedSrc')); return; }
    switch (src.kind) {
      case 'web': {
        // A phone in the room: a platform that only plays in its own app opens the same title there.
        // The app cannot be paused or moved by the room; voice and chat stay in Sahra.
        const pf = platformOf(src.url);
        if (pf && window.sahra.platformApp) {
          const opened = await window.sahra.platformApp(pf.id, src.url);
          if (opened) { toast(t(opened === 'store' ? 'stream.needApp' : 'stream.inAppRoom', { name: pf.name }), 9000); break; }
        }
        if (Player.kind === 'web' && Player.adapter) { Player.follow(src); this.go('player'); }
        else Player.load('web', src, { url: src.url });
        break;
      }
      case 'media':
        if (src.referer) await window.sahra.mediaPrepare({ url: src.url, referer: src.referer });
        Player.load('media', src, { url: src.url, live: src.live }); break;
      case 'music': Player.load('music', src, { source: src }); break;
      case 'screen': Player.load('stream', src, { waitingText: t('room.connectingTo', { n: Room.nameOf(src.ownerId) }) }); break;
      // A video file: watch the host's stream, or open your own copy of the same file for full quality.
      case 'file': Player.load('stream', src, { waitingText: t('room.connectingTo', { n: Room.nameOf(src.ownerId) }), ownCopy: (file) => this.playOwnCopy(file, src) }); break;
      case 'iptv': {
        const url = IPTV.resolveForGuest(src, this.accounts);
        if (url) { Player.load('media', src, { url, live: src.live }); toast(t('room.ownLogin')); }
        else { Player.load('stream', src, { waitingText: t('room.streamingFrom', { n: Room.nameOf(src.ownerId) }) }); Room.signal(src.ownerId, { kind: 'want-stream' }); }
        break;
      }
    }
  },

  /** A guest plays their own copy of the file the host shares; the room keeps it in sync. */
  playOwnCopy(file, src) {
    Room.closeInPeer();
    Player.load('media', src, { file });
    toast(t('room.ownCopyPlaying'));
    setTimeout(() => Room.resync?.(), 800);
  },

  onWebNavigate(url) {
    clearTimeout(this.navTimer);
    this.navTimer = setTimeout(() => {
      if (!Room.inRoom || !Room.isOwner || Room.source?.kind !== 'web' || Room.source.url === url) return;
      Room.source = { ...Room.source, url };
      Room.send({ type: 'source', source: Room.source });
    }, 800);
  },

  // ---------- Rooms ----------
  async joinRoom(code, password = '') {
    RoomUI.error('');
    code = String(code || '').trim().toUpperCase();
    if (Room.inRoom && Room.code === code) return this.toggleDrawer(true); // the link of the room we are in
    if (Room.inRoom) Room.leave();
    try {
      await Room.join(code, password);
      $('#togetherToggle').checked = true;
      settings.set({ together: true });
      this.toggleDrawer(true);
    } catch (e) {
      // A password room: ask for it here (again, after a wrong one) and try once more with it.
      if (e.code === 'password' || e.code === 'wrong-password') {
        if (e.code === 'wrong-password') toast(t('room.wrongPassword'));
        const pw = await this.askRoomPassword(code);
        if (pw) return this.joinRoom(code, pw);
        return;
      }
      const msg = e.message === 'Room not found' ? t('room.notFound') : e.message; // older room.js gave the raw text
      RoomUI.error(msg); toast(msg);
    }
  },
  askRoomPassword(code) {
    return new Promise((resolve) => {
      const input = el('input', { class: 'input', maxlength: '32', autocomplete: 'off', spellcheck: 'false' });
      const done = (v) => { box.remove(); resolve(v); };
      const box = el('div', { class: 'yt-modal room-pw-modal' }, el('form', { class: 'yt-modal-card glass', onsubmit: (e) => { e.preventDefault(); done(input.value.trim()); } },
        el('h3', {}, t('room.pwAsk', { code })), input,
        el('div', { class: 'yt-modal-actions' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => done('') }, t('common.cancel')), el('button', { class: 'btn btn-primary', type: 'submit' }, t('room.pwAskBtn')))));
      document.body.append(box);
      input.focus();
    });
  },
  /** A room link opened from outside (sahra://room/CODE, https://<server>/r/CODE): join once signed in. */
  openRoomLink(url) {
    const r = Room.parseLink(url);
    if (!r) return;
    const go = () => { toast(t('room.linkJoining', { code: r.code }), 2500); this.joinRoom(r.code, r.password); };
    if (Account.me && this.screen && this.screen !== 'auth') return go();
    clearInterval(this.linkWait);
    let tries = 0; // still starting or signing in: wait for it (up to 10 minutes)
    this.linkWait = setInterval(() => { if (Account.me && this.screen && this.screen !== 'auth') { clearInterval(this.linkWait); go(); } else if (++tries > 600) clearInterval(this.linkWait); }, 1000);
  },

  bindTogether() {
    $('#btnCreate').addEventListener('click', async () => { $('#btnCreate').disabled = true; if (await this.ensureRoom()) { $('#togetherToggle').checked = true; settings.set({ together: true }); this.go('menu'); } $('#btnCreate').disabled = false; });
    $('#joinForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const c = $('#joinCode').value.trim();
      if (c.length < 4) return RoomUI.error(t('room.enterCode'));
      const r = Room.parseLink(c); // a code, or a whole invite link pasted in
      if (!r) return RoomUI.error(t('room.badLink'));
      this.joinRoom(r.code, r.password);
    });
    $('#pwRow').addEventListener('submit', (e) => { e.preventDefault(); if (!Room.isHost) return; Room.setPassword($('#roomPw').value); $('#roomPw').blur(); });
    // Links opened from outside: the desktop app gets them from the system (main.js), the phone app from android.js.
    window.sahra?.onRoomLink?.((url) => this.openRoomLink(url));
    $('#btnLeave').addEventListener('click', () => { Room.leave(); $('#chatLog').innerHTML = ''; });
    $('#copyCode').addEventListener('click', () => navigator.clipboard.writeText(Room.code).then(() => toast(t('room.codeCopied')), () => toast(t('room.code') + ': ' + Room.code)));
    // A link friends open in any browser (WhatsApp, phone or PC) to join with no install; the room server serves the page.
    $('#copyLink').addEventListener('click', () => { const url = Room.inviteLink; if (url) navigator.clipboard.writeText(t('party.inviteMsg', { url })).then(() => toast(t('party.linkCopied'), 4000), () => toast(url, 8000)); });
    $('#guestCtl').addEventListener('change', (e) => Room.send({ type: 'settings', guestControl: e.target.checked }));
    PartyDrag.bind();
    $('#lockRoom').addEventListener('change', (e) => Room.setLocked(e.target.checked));
    $('#setChatSound').checked = settings.get().chatSound !== false;
    $('#setChatSound').addEventListener('change', (e) => { settings.set({ chatSound: e.target.checked }); if (e.target.checked) ChatAlert.chime(); });
    $('#addFriendForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!Account.signedIn) return toast(t('friends.signin'));
      const v = $('#addFriendInput').value.trim();
      if (!v) return;
      try { await Account.addFriend(v); $('#addFriendInput').value = ''; toast('Friend request sent'); } catch (err) { toast(err.message); }
    });
  },

  inviteFriend(f) {
    Account.invite(f.id, Room.code).then(() => toast(t('friend.invited', { n: f.display_name || f.username })), (e) => toast(e.message));
  },

  showInvite(p) {
    const box = $('#inviteToast');
    box.innerHTML = '';
    box.append(avatar({ name: p.name, color: p.color }), el('div', {}, el('b', {}, p.name), el('div', { class: 'muted small' }, t('invite.text', { code: p.code }))),
      el('div', { class: 'inv-actions' },
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => box.classList.add('hidden') }, t('invite.notNow')),
        el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => { box.classList.add('hidden'); this.joinRoom(p.code); } }, t('friend.join'))));
    box.classList.remove('hidden');
    clearTimeout(this.inviteTimer);
    this.inviteTimer = setTimeout(() => box.classList.add('hidden'), 30000);
  },

  floatReaction(emoji) {
    const layer = $('#reactionsLayer');
    const n = el('span', { class: 'float-emoji', style: `inset-inline-start:${10 + Math.random() * 70}%` }, emoji);
    layer.append(n);
    setTimeout(() => n.remove(), 2700);
  },

  // ---------- Player ----------
  bindPlayer() {
    $('#btnResync').addEventListener('click', () => Room.resync());
    $('#webUrl').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || Player.kind !== 'web') return;
      let u = e.target.value.trim();
      if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
      (Player.adapter.navView || Player.adapter.view).loadURL(u);
    });
    let idle;
    const wake = () => { $('.player').classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => { if (!$('.vp-bottom:hover')) $('.player').classList.add('idle'); else wake(); }, 3000); };
    // Listen on the whole window, in the capture phase: a press on the hidden bar shows it before the click
    // is handled, and movement still counts when something else is on top (a screen animation, an overlay).
    for (const ev of ['mousemove', 'pointermove', 'pointerdown', 'wheel']) window.addEventListener(ev, () => { if (this.screen === 'player') wake(); }, { capture: true, passive: true });
    setInterval(() => {
      const show = Room.inRoom && !!Player.source;
      $('#syncBadge').classList.toggle('hidden', !show);
      $('#playerRoomBtn').classList.toggle('hidden', !Room.inRoom);
      $('#fsPartyBtn').classList.toggle('hidden', !Room.inRoom);
      $('#btnResync').classList.toggle('hidden', !show || !['media', 'web', 'music'].includes(Player.kind) || Room.isHost);
      if (show) $('#syncBadge').lastChild.textContent = t('player.inSync', { n: Room.members.length });
    }, 1000);
  },

  // ---------- Playlists on every device of the account (user-docs.js, kind "playlists") ----------
  // The device keeps its own playlists (window.sahra.saveAccounts); this list on the account is the shared copy.
  // An account marked synced came from (or went to) the account: if the shared list no longer has it, it was
  // removed on another device. One not marked yet was added here while signed out: it is sent up, not removed.
  startPlaylistSync() {
    const doc = UserDocs.list('playlists');
    const key = (a) => UserDocs.providerKey(a);
    this.pushPlaylists = () => {
      if (!Account.user?.id) return;
      const now = Date.now();
      this.accounts.forEach((a, i) => { a.synced = true; a.at = Number(a.at) || now - i; });
      doc.save({ items: this.accounts });
      window.sahra.saveAccounts(this.accounts).catch?.(() => {});
    };
    this.applyPlaylists = async () => {
      if (!Account.user?.id) return;
      const items = doc.items();
      const byKey = new Map(this.accounts.map((a) => [key(a), a]));
      const shared = new Set(items.map((x) => x.k));
      const next = items.map((x) => {
        const a = byKey.get(x.k);
        const o = { type: x.type, name: x.name, server: x.server, username: x.username, password: x.password, m3u: x.m3u, at: x.at, synced: true };
        return a ? { ...a, ...o } : { id: crypto.randomUUID(), ...o };
      });
      const localOnly = this.accounts.filter((a) => !a.synced && !shared.has(key(a)));
      next.push(...localOnly);
      const sig = (l) => JSON.stringify(l.map((a) => [a.id, a.type, a.name, a.server, a.username, a.password, a.m3u]));
      const changed = sig(next) !== sig(this.accounts);
      this.accounts = next;
      if (changed) {
        await window.sahra.saveAccounts(this.accounts);
        const active = localStorage.getItem('sahra.active');
        if (!this.iptv || !this.accounts.some((a) => a.id === this.iptv.acc.id)) await this.activate(this.accounts.some((a) => a.id === active) ? active : this.accounts[0]?.id);
        else this.activate(this.iptv.acc.id); // the picker lists the playlists again
        this.renderAccounts();
      }
      if (localOnly.length) this.pushPlaylists();
    };
    UserDocs.on('playlists', () => this.applyPlaylists());
    let who = Account.user?.id || null;
    Account.on(() => {
      const id = Account.user?.id || null;
      if (id === who) return;
      who = id;
      // Signed out: the playlists stay on this device, as its own again (the next account signed in gets them).
      if (!id) { for (const a of this.accounts) delete a.synced; window.sahra.saveAccounts(this.accounts); return; }
      // Signed in: once the account's list has come down, this device's own playlists join it.
      setTimeout(() => { if (Account.user?.id === id) this.applyPlaylists(); }, 5000);
    });
    // This device's playlists join the shared list (the first time, or after a sign-out), and what the
    // account already has comes down once the first pull answers.
    if (Account.user?.id) {
      if (this.accounts.some((a) => !a.synced)) this.applyPlaylists();
      else if (doc.items().length) this.applyPlaylists();
    }
  },

  // ---------- Playlists ----------
  bindPlaylists() {
    let type = 'xtream';
    $$('#s-playlists .tab').forEach((tb) => tb.addEventListener('click', () => {
      type = tb.dataset.tab;
      $$('#s-playlists .tab').forEach((x) => x.classList.toggle('active', x === tb));
      $('.xtream-only').classList.toggle('hidden', type !== 'xtream');
      $('.m3u-only').classList.toggle('hidden', type !== 'm3u');
    }));
    $('#accountForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      let server = String(f.get('server') || '').trim();
      if (server && !/^https?:\/\//i.test(server)) server = 'http://' + server;
      const acc = { id: crypto.randomUUID(), type, name: String(f.get('name')).trim(), server, username: String(f.get('username') || '').trim(), password: String(f.get('password') || ''), m3u: String(f.get('m3u') || '').trim() };
      const msg = $('#accountMsg');
      msg.className = 'form-msg';
      if (type === 'xtream' && !(acc.server && acc.username && acc.password)) { msg.className = 'form-msg err'; return (msg.textContent = t('iptv.fillAll')); }
      if (type === 'm3u' && !acc.m3u) { msg.className = 'form-msg err'; return (msg.textContent = t('iptv.pasteM3u')); }
      msg.textContent = t('iptv.checking');
      try { await new IPTV(acc).login(); } catch (err) { msg.className = 'form-msg err'; msg.textContent = err.message; return; }
      this.accounts.push(acc);
      await window.sahra.saveAccounts(this.accounts);
      this.pushPlaylists?.();
      e.target.reset();
      msg.textContent = t('iptv.added');
      await this.activate(acc.id);
      this.renderAccounts();
    });
  },

  renderAccounts() {
    const list = $('#accountList');
    list.innerHTML = '';
    if (!this.accounts.length) list.append(el('p', { class: 'empty-note' }, t('pl.none')));
    const activeId = this.iptv?.acc.id;
    for (const a of this.accounts) {
      const info = a.id === activeId && this.accInfo?.user_info;
      list.append(el('div', { class: 'account-row' + (a.id === activeId ? ' active' : '') },
        el('div', { class: 'grow' }, el('b', {}, a.name), el('div', { class: 'muted small' }, a.type === 'xtream' ? `${hostOf(a.server)} · ${a.username}` : t('pl.m3u'),
          info ? ` · ${info.status} · ${t('pl.expires', { d: fmtDate(info.exp_date) })} · ${t('pl.cons', { a: info.active_cons, m: info.max_connections })}` : '')),
        a.id === activeId ? el('span', { class: 'status-pill' }, el('i', { class: 'dot' }), t('pl.inUse')) : el('button', { class: 'btn btn-sm', type: 'button', onclick: async () => { await this.activate(a.id); this.renderAccounts(); } }, t('pl.use')),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': t('pl.remove', { n: a.name }), onclick: async () => {
          if (!confirm(t('pl.removeQ', { n: a.name }))) return;
          this.accounts = this.accounts.filter((x) => x !== a);
          await window.sahra.saveAccounts(this.accounts);
          this.pushPlaylists?.();
          await this.activate(localStorage.getItem('sahra.active'));
          this.renderAccounts();
        } }, icon('i-x'))));
    }
  },

  // ---------- Profile & settings ----------
  renderSettings() {
    const s = settings.get(), me = Account.me;
    VoiceSettings.render();
    $('#meAvatar').replaceWith(Object.assign(avatar(me, 'avatar-lg'), { id: 'meAvatar' }));
    $('#meName').textContent = me.name;
    $('#meStatus').textContent = Account.signedIn ? '@' + me.username + ' · ' + t('status.online') : t('status.localOnly');
    $('#btnSignOut').classList.toggle('hidden', !Account.signedIn && !Account.local);
    $('#btnDeleteAcc').classList.toggle('hidden', !Account.signedIn);
    // The account section: a password can be changed only on a username account (Google has its own),
    // and signing out everywhere needs a signed-in account.
    $('#accountPanel').classList.toggle('hidden', !Account.signedIn);
    $('#accPassBtn').classList.toggle('hidden', !Account.hasPassword);
    if (!Account.hasPassword) $('#accPassForm').classList.add('hidden');
    $('#accRecBtn').classList.toggle('hidden', !Account.hasPassword);
    if (Account.hasPassword) Account.recoveryEmail().then((e) => { this.recEmail = e; this.renderRecovery(); });
    $('#setLang').value = s.lang;
    $('#setLiveFmt').value = s.liveFmt;
    $('#setRatings').checked = s.ratingsEnabled !== false;
    $('#setRatingsCard').value = s.ratingsCard || 'imdb';
    // Where Stardima's video downloads are saved (desktop only).
    const D = window.sahra?.stardimaDownloads;
    if (D?.dir) {
      $('#dlDirField').classList.remove('hidden');
      D.dir().then((r) => { $('#dlDirPath').textContent = r.dir; });
      $('#dlDirChange').onclick = async () => { const r = await D.chooseDir(); if (r) $('#dlDirPath').textContent = r.dir; };
    }
    $('#setTmdbKey').value = s.tmdbApiKey || '';
    $('#setOmdbKey').value = s.omdbApiKey || '';
    $('#setServer').value = s.server === DEFAULT_SERVER ? '' : s.server;
    $('#setTurn').value = s.turn;
    const sw = $('#setColor');
    sw.innerHTML = '';
    for (const c of USER_COLORS) sw.append(el('button', { type: 'button', style: `--sw:${c}`, 'aria-label': 'Colour', 'aria-pressed': String(c === me.color), onclick: (e) => { $$('button', sw).forEach((b) => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); this.pickedColor = c; } }));
    this.renderFriends($('#friendsList'));
  },

  renderFriends(ul) {
    ul.innerHTML = '';
    if (!Account.signedIn) return ul.append(el('li', { class: 'empty-note' }, t('friends.signin')));
    if (!Account.friends.length) return ul.append(el('li', { class: 'empty-note' }, t('friends.none')));
    for (const f of Account.friends) {
      const st = Account.statusOf(f.id);
      let action = null;
      if (f.state === 'incoming') action = el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => Account.acceptFriend(f.id).catch((e) => toast(e.message)) }, t('friend.accept'));
      else if (st.inRoom && f.state === 'accepted') action = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => Account.askJoin(f.id) }, t('friend.join'));
      else if (st.key !== 'offline' && Room.inRoom && f.state === 'accepted') action = el('button', { class: 'btn btn-sm', type: 'button', onclick: () => this.inviteFriend(f) }, t('friend.invite'));
      // Decline a request, cancel yours, or remove a friend.
      const label = f.state === 'incoming' ? t('friend.decline') : f.state === 'outgoing' ? t('friend.cancel') : t('friend.remove');
      const remove = el('button', { class: 'btn btn-ghost btn-sm friend-remove', type: 'button', title: label, 'aria-label': label, onclick: () => {
        if (f.state === 'accepted' && !window.confirm(t('friend.removeQ', { n: f.display_name || f.username }))) return;
        Account.removeFriend(f.id).catch((e) => toast(e.message));
      } }, '✕');
      action = el('span', { class: 'friend-actions' }, action, remove);
      ul.append(el('li', { class: `friend ${st.key}` }, avatar({ name: f.display_name || f.username, color: f.color }, 'avatar-sm'),
        el('div', { style: 'min-width:0' }, el('div', { class: 'friend-name' }, f.display_name || f.username), el('div', { class: 'friend-status' }, f.state === 'outgoing' ? t('friend.pending') : f.state === 'incoming' ? '@' + f.username : [el('i', { class: 'dot' + (st.key === 'offline' ? '' : ' dot-on') }), st.text])),
        action));
    }
  },

  renderRecovery() {
    const e = this.recEmail;
    $('#accRecState').textContent = e === null ? t('rec.notReadyShort') : e ? e : t('rec.none');
  },

  /** One section of the settings page at a time; the choice is remembered for next time. */
  setSect(name) {
    const tabs = $$('#setNav .set-tab');
    if (!tabs.some((b) => b.dataset.sect === name)) name = 'account';
    this.setSection = name;
    localStorage.setItem('sahra.setSect', name);
    tabs.forEach((b) => { const on = b.dataset.sect === name; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'true' : 'false'); });
    $$('#s-settings .set-sect').forEach((d) => d.classList.toggle('on', d.dataset.sect === name));
    $('#setSaveBar').classList.toggle('on', ['look', 'play', 'room'].includes(name));
  },

  bindSettings() {
    $$('#setNav .set-tab').forEach((b) => b.addEventListener('click', () => this.setSect(b.dataset.sect)));
    this.setSect(localStorage.getItem('sahra.setSect') || 'account');
    // Account: change the password (checked against the current one first) and sign out everywhere.
    const passForm = $('#accPassForm');
    const showPass = (on) => { passForm.classList.toggle('hidden', !on); $('#accPassBtn').classList.toggle('hidden', on); if (on) $('#accPassOld').focus(); else passForm.reset(); };
    $('#accPassBtn').addEventListener('click', () => showPass(true));
    $('#accPassCancel').addEventListener('click', () => showPass(false));
    passForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const oldP = $('#accPassOld').value, a = $('#accPassNew').value, b = $('#accPassNew2').value;
      if (a.length < 6) return toast(t('acc.passShort'));
      if (a !== b) return toast(t('acc.passMismatch'));
      const btn = passForm.querySelector('.btn-primary');
      btn.disabled = true;
      try { await Account.changePassword(oldP, a); showPass(false); toast(t('acc.passChanged'), 5000); }
      catch (err) { toast(err.message, 6000); }
      finally { btn.disabled = false; }
    });
    // Recovery email: where a "Forgot password?" code goes.
    const recForm = $('#accRecForm');
    const showRec = (on) => { recForm.classList.toggle('hidden', !on); $('#accRecBtn').classList.toggle('hidden', on); if (on) $('#accRecEmail').focus(); };
    $('#accRecBtn').addEventListener('click', () => { if (this.recEmail === null) return toast(t('rec.notReady'), 6000); $('#accRecEmail').value = this.recEmail || ''; $('#accRecRemove').classList.toggle('hidden', !this.recEmail); showRec(true); });
    $('#accRecCancel').addEventListener('click', () => showRec(false));
    recForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await Account.setRecoveryEmail($('#accRecEmail').value); this.recEmail = $('#accRecEmail').value.trim(); showRec(false); this.renderRecovery(); toast(t('rec.saved'), 5000); }
      catch (err) { toast(err.message, 6000); }
    });
    $('#accRecRemove').addEventListener('click', async () => {
      try { await Account.removeRecoveryEmail(); this.recEmail = ''; showRec(false); this.renderRecovery(); toast(t('rec.removed'), 5000); }
      catch (err) { toast(err.message, 6000); }
    });
    $('#accQrBtn').addEventListener('click', () => QrLogin.scan());
    $('#accSignOutAll').addEventListener('click', async () => {
      if (!confirm(t('acc.signOutAllQ'))) return;
      try {
        if (Room.inRoom) Room.leave();
        await Account.signOut({ everywhere: true });
        toast(t('acc.signedOutAll'), 5000);
        this.go(Account.configured ? 'auth' : 'menu', { replace: true });
      } catch (err) { toast(err.message, 6000); }
    });
    $('#saveSettings').addEventListener('click', async () => {
      const lang = $('#setLang').value;
      // A new language: drawn screens (music shelves, YouTube rows, the empty IPTV page) are drawn again in it.
      if (lang !== settings.get().lang) {
        YTM.cache.clear();
        Music.rendered = false;
        YouTube.cache?.clear?.();
        if (typeof Stardima !== 'undefined') { Stardima.page = null; Stardima.pages = []; }
        if (typeof Mycima !== 'undefined') { Mycima.page = null; Mycima.pages = []; }
        if (!this.iptv && $('#tvBody .empty')) queueMicrotask(() => this.tvEmpty());
      }
      const before = settings.get();
      settings.set({ liveFmt: $('#setLiveFmt').value, server: $('#setServer').value.trim() || DEFAULT_SERVER, turn: $('#setTurn').value.trim(), lang, ratingsEnabled: $('#setRatings').checked, ratingsCard: $('#setRatingsCard').value, tmdbApiKey: $('#setTmdbKey').value.trim(), omdbApiKey: $('#setOmdbKey').value.trim() });
      // Posters already drawn carry the old rating choice, and a new TMDB key adds the Trending rows:
      // draw the IPTV page again next time it opens.
      const after = settings.get();
      if (['ratingsEnabled', 'ratingsCard', 'tmdbApiKey', 'omdbApiKey'].some((k) => before[k] !== after[k])) this.tvRendered = false;
      if (this.pickedColor) await Account.updateProfile({ color: this.pickedColor }).catch(() => {});
      applyI18n();
      this.renderSettings();
      Prayer.fillSettings();
      toast(lang === 'ar' ? 'تم الحفظ' : 'Saved');
    });
    $('#btnDeleteAcc').addEventListener('click', async () => {
      if (!confirm(t('acc.deleteQ', { n: Account.me.username || Account.me.name }))) return;
      const b = $('#btnDeleteAcc');
      b.disabled = true;
      try {
        if (Room.inRoom) Room.leave();
        await Account.deleteAccount();
        toast(t('acc.deleted'), 6000);
        this.go(Account.configured ? 'auth' : 'menu', { replace: true });
      } catch (e) { toast(e.message, 6000); } finally { b.disabled = false; }
    });
    $('#btnSignOut').addEventListener('click', async () => { if (Room.inRoom) Room.leave(); await Account.signOut(); this.go(Account.configured ? 'auth' : 'menu', { replace: true }); });
  },
};

/* The largest copy of a song's or a video's picture that its site offers, for the top of the start screen. */
const Home = {
  SLIDE_MS: 8000,
  /** { w, h } of a picture once it loads, or null. */
  size(url) {
    if (!url) return Promise.resolve(null);
    if (Home.sizes.has(url)) return Promise.resolve(Home.sizes.get(url));
    const once = () => new Promise((done) => {
      const p = new Image();
      const end = (v) => { clearTimeout(tm); p.onload = p.onerror = null; done(v); };
      // A picture that never answers counts as missing, so the slide can try another one.
      const tm = setTimeout(() => { p.src = ''; end(null); }, 15000);
      p.onload = () => end(p.naturalWidth ? { w: p.naturalWidth, h: p.naturalHeight } : null);
      p.onerror = () => end(null);
      p.src = url;
    });
    // Google's picture servers sometimes refuse one request out of a burst (on Android the singer's
    // picture failed this way and the top of the screen stayed black), so a failed picture is asked again.
    return once().then((v) => v || new Promise((r) => setTimeout(r, 1500)).then(once)).then((v) => { if (v) Home.sizes.set(url, v); return v; });
  },
  sizes: new Map(),
  /** The first of these pictures that loads, as { url, w, h }, or null when none does. */
  async firstSize(urls) {
    for (const url of Home.uniq(urls)) { const sz = await Home.size(url); if (sz) return { url, ...sz }; }
    return null;
  },
  /** TMDB's backdrop at full size instead of w500, sharp across a wide screen. */
  tmdbBig(url) { return (url || '').replace('/t/p/w500/', '/t/p/w1280/'); },
  /** A middle size for the small covers on the wall. */
  midArt(url) {
    if (!url) return '';
    if (/googleusercontent\.com|ggpht\.com/.test(url)) return url.replace(/=w\d+-h\d+[^/?#]*$/, '=w400-h400-l90-rj').replace(/=s\d+[^/?#]*$/, '=s400');
    if (/i\.ytimg\.com\/vi\//.test(url)) return url.replace(/\/(default|hqdefault|sddefault|maxresdefault)\.jpg.*$/, '/mqdefault.jpg');
    return url;
  },
  uniq(list) { return [...new Set(list.filter(Boolean))]; },
  /** The wall behind a song: covers of the songs you played, liked and saved in playlists; topped up with
   *  the most played songs in Egypt while you have only a few. null when there are too few to make one. */
  async musicWall(img) {
    const big = Home.bigArt(img);
    const url = (big !== img && await Home.size(big)) ? big : img;
    const sz = await Home.size(url);
    if (!sz) return null;
    const mine = [];
    for (const h of HistoryCore.visible(Account.history, 'music')) { const s = h.source || {}; mine.push(s.art || s.image); }
    try {
      const lib = MusicUI.lib.load();
      for (const x of lib.liked || []) mine.push(x.art);
      for (const p of lib.playlists || []) for (const x of p.songs || []) mine.push(x.art);
    } catch { /* no library yet */ }
    let tiles = Home.uniq(mine.map((u) => Home.midArt(u))).slice(0, 40);
    if (tiles.length < 12) {
      if (!Home.chartArts && typeof YTM !== 'undefined') {
        const c = await YTM.charts('EG').catch(() => null);
        if (c?.top?.length) Home.chartArts = c.top.map((x) => Home.midArt(x.art)).filter(Boolean);
      }
      tiles = Home.uniq([...tiles, ...(Home.chartArts || [])]);
    }
    if (tiles.length < 3) return null;
    return { url, mode: 'wall', tiles, ar: `${sz.w} / ${sz.h}` };
  },
  /** Six rows of covers, each twice over so its slow slide loops without a seam. */
  fillWall(box, tiles) {
    const key = tiles.join('\n');
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    const rows = [];
    for (let r = 0; r < 6; r++) {
      const row = [];
      for (let k = 0; k < 12; k++) row.push(tiles[(r * 5 + k) % tiles.length]);
      rows.push(el('div', { class: 'home-wall-row' + (r % 2 ? ' rev' : ''), style: `animation-delay:${-r * 23}s` },
        [...row, ...row].map((u) => el('i', { class: 'home-wall-tile', style: `background-image:url("${u.replace(/"/g, '%22')}")` }))));
    }
    box.replaceChildren(...rows);
  },
  bigArt(url) {
    if (!url) return url;
    // YouTube Music / Google pictures: =w120-h120-... asks for a size; ask for a big one.
    if (/googleusercontent\.com|ggpht\.com/.test(url)) return url.replace(/=w\d+-h\d+[^/?#]*$/, '=w1200-h1200-l90-rj').replace(/=s\d+[^/?#]*$/, '=s1200');
    // YouTube thumbnails: the HD one (it exists for nearly every video; the caller falls back if not).
    if (/i\.ytimg\.com\/vi\//.test(url)) return url.replace(/\/(default|mqdefault|hqdefault|sddefault)\.jpg.*$/, '/maxresdefault.jpg');
    return url;
  },
};

/* Arrows on the home screen's rows (Continue watching, Suggested): a round button at each end scrolls the
 * row by about a screen, so the last items are in reach with a mouse. Each shows only when there is more
 * that way, and only with a mouse (on a phone the finger scrolls). Works right to left too. */
App.init();

const RowArrows = {
  wire(row) {
    if (row.dataset.arrows || !row.parentNode) return;
    row.dataset.arrows = '1';
    const wrap = el('div', { class: 'row-scroll' });
    const at = row.scrollLeft; // moving the row in the page puts it back at its start
    row.replaceWith(wrap);
    const step = (dir) => {
      const rtl = getComputedStyle(row).direction === 'rtl';
      row.scrollBy({ left: dir * (rtl ? -1 : 1) * Math.max(240, row.clientWidth * 0.85), behavior: 'smooth' });
    };
    const prev = el('button', { class: 'row-arrow prev', type: 'button', tabindex: '-1', 'aria-label': document.documentElement.lang === 'ar' ? 'السابق' : 'Previous', onclick: () => step(-1) }, icon('i-chevron'));
    const next = el('button', { class: 'row-arrow next', type: 'button', tabindex: '-1', 'aria-label': document.documentElement.lang === 'ar' ? 'التالي' : 'Next', onclick: () => step(1) }, icon('i-chevron'));
    wrap.append(prev, row, next);
    if (at) row.scrollLeft = at;
    const sync = () => {
      const pos = Math.abs(row.scrollLeft), room = row.scrollWidth - row.clientWidth;
      prev.classList.toggle('on', pos > 4);
      next.classList.toggle('on', room - pos > 4);
      wrap.classList.toggle('at-end', room - pos <= 4);
    };
    row.addEventListener('scroll', sync, { passive: true });
    new ResizeObserver(sync).observe(row);
    new MutationObserver(sync).observe(row, { childList: true });
    requestAnimationFrame(sync);
  },
  start() {
    const root = document.getElementById('s-menu');
    if (!root) return;
    const scan = () => root.querySelectorAll('.cw-row:not([data-arrows])').forEach((r) => this.wire(r));
    new MutationObserver(scan).observe(root, { childList: true, subtree: true });
    scan();
  },
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => RowArrows.start());
else RowArrows.start();
