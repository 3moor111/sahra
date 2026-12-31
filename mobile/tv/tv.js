/* Sahra TV: the remote-control layer of the separate Android TV app (app.sahra.watchtogether.tv).
 *
 * Only the TV app carries this file (android/app/src/tv/assets/public/tv, copied there by mobile/tv/build-tv.js),
 * and mobile/android.js loads it only when the user agent says SahraTVApp, so the phone app never runs it.
 *
 * What it does (docs/tv/REMOTE_NAVIGATION.md explains the rules):
 *   - lays the screens out on a 1280x720 canvas that the web view scales to the real screen;
 *   - moves focus with the D-pad inside one "layer" at a time (a menu, a dialog, the room panel, the screen),
 *     row by row, remembering the last item of every row and every screen;
 *   - gives focus back to what had it when a menu or dialog closes, and never leaves focus nowhere;
 *   - Back closes the top thing first (keyboard, menu, dialog, player controls), then leaves the screen;
 *   - the video player follows the remote: OK plays/pauses, left/right skip, up/down bring the controls,
 *     media keys work whatever has focus, live TV has no skipping.
 */
(() => {
  if (!/SahraTVApp/.test(navigator.userAgent)) return;
  const root = document.documentElement;
  root.classList.add('tvapp');

  // ---------- Older web views ----------
  // A TV keeps the web view it was sold with when nobody updates it: Android 11 and 12 TVs start with Chrome 90
  // and 91. These few things the app uses came later. (Older than 88: MainActivity says to update it.)
  if (!Element.prototype.replaceChildren) {
    const replaceChildren = function (...nodes) { while (this.lastChild) this.removeChild(this.lastChild); this.append(...nodes); };
    for (const T of [Element, Document, DocumentFragment]) T.prototype.replaceChildren = replaceChildren;
  }
  if (window.crypto && !crypto.randomUUID) {
    crypto.randomUUID = () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
  }
  if (!Element.prototype.checkVisibility) {
    Element.prototype.checkVisibility = function (o = {}) {
      if (!this.isConnected || !this.getClientRects().length) return false;
      if ((o.checkVisibilityCSS || o.visibilityProperty) && getComputedStyle(this).visibility !== 'visible') return false;
      if (o.checkOpacity || o.opacityProperty) for (let p = this; p; p = p.parentElement) if (getComputedStyle(p).opacity === '0') return false;
      return true;
    };
  }

  // Sizes by "dvh" (Chrome 108) and "cqw" (105, the yearly recap) are thrown away by these web views, which leaves
  // the recap with no size at all. On a TV nothing slides over the page, so dvh is vh; cqw is counted here.
  window.SahraOldStyles = (css) => css.replace(/(\d)dvh/g, '$1vh').replace(/(-?[\d.]+)cq([wh])\b/g, 'calc($1 * var(--cq$2, 1px))');
  if (window.CSS && (!CSS.supports('height', '1dvh') || !CSS.supports('width', '1cqw'))) {
    addEventListener('DOMContentLoaded', () => {
      for (const link of document.querySelectorAll('link[rel="stylesheet"][href$=".css"]')) {
        fetch(link.href).then((r) => r.text()).then((css) => {
          if (!/\ddvh|\dcq[wh]/.test(css)) return;
          const st = document.createElement('style');
          st.textContent = window.SahraOldStyles(css);
          link.replaceWith(st); // same place, so the order of the rules stays
        }).catch(() => {});
      }
      new MutationObserver(() => {
        for (const n of document.querySelectorAll('.wrap-stage')) if (n.clientWidth) { n.style.setProperty('--cqw', n.clientWidth / 100 + 'px'); n.style.setProperty('--cqh', n.clientHeight / 100 + 'px'); }
      }).observe(document.body, { childList: true, subtree: true });
    });
  }

  // Icons are <use> of shared symbols. Web views before 105 paint them in the page's own text colour, not the button's:
  // a black Play sign on the black button, black icons on the player's bar. There the symbol's shapes are put in place.
  if (window.CSS && !CSS.supports('selector(:has(a))')) {
    const place = (use) => {
      const svg = use.parentNode, id = (use.getAttribute('href') || '').slice(1), sym = id && document.getElementById(id);
      if (!svg || !sym || sym.tagName !== 'symbol' || svg.tagName !== 'svg' || use.hasAttribute('width') || use.hasAttribute('x')) return;
      const box = svg.getAttribute('viewBox');
      if (box && svg.dataset.tvIcon === undefined) return; // it has its own drawing size
      svg.dataset.tvIcon = id;
      if (sym.getAttribute('viewBox')) svg.setAttribute('viewBox', sym.getAttribute('viewBox'));
      let g = use.nextElementSibling;
      if (!g || !g.classList.contains('tv-icon')) { g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', 'tv-icon'); use.after(g); }
      for (const a of ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin']) if (sym.hasAttribute(a)) g.setAttribute(a, sym.getAttribute(a)); else g.removeAttribute(a);
      g.replaceChildren(...[...sym.childNodes].map((n) => n.cloneNode(true)));
      use.style.display = 'none';
    };
    const all = (n) => { if (n.nodeType !== 1) return; if (n.tagName === 'use') place(n); else for (const u of n.querySelectorAll('use')) place(u); };
    addEventListener('DOMContentLoaded', () => {
      all(document.body);
      new MutationObserver((list) => { for (const m of list) if (m.type === 'attributes') { if (m.target.tagName === 'use') place(m.target); } else m.addedNodes.forEach(all); })
        .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
    });
  }

  // ---------- The 1280x720 canvas ----------
  // The web view scales the page to the screen (MainActivity: wide viewport + overview mode), so every TV,
  // 720p, 1080p or 4K at any density, shows the same layout. Not a fixed zoom: the width follows the screen's
  // shape, so a 16:10 or 4:3 screen gets a taller canvas instead of empty bars.
  const CANVAS_W = 1280;
  function setCanvas() {
    let m = document.querySelector('meta[name="viewport"]');
    if (!m) { m = document.createElement('meta'); m.name = 'viewport'; document.head.prepend(m); }
    const want = `width=${CANVAS_W}, user-scalable=no`;
    if (m.content !== want) m.content = want;
  }
  setCanvas();

  // ---------- Light on the TV's hardware ----------
  // TV boxes have weak graphics. The app already has a calmer path for people who ask for less motion (no
  // cross-fade between screens, a short opening, no logo glide): the TV app always takes it. tv.css turns off
  // the rest (entrance animations, background blur).
  // (The tests can turn this off with localStorage sahra.tvLight = off, to compare.)
  let light = true, off = new Set();
  try { light = localStorage.getItem('sahra.tvLight') !== 'off'; off = new Set((localStorage.getItem('sahra.tvOff') || '').split(',').filter(Boolean)); } catch {}
  const on = (f) => light && !off.has(f);
  if (!light) root.classList.add('tvlight-off');
  for (const f of off) root.classList.add('tvoff-' + f);
  try { if (localStorage.getItem('sahra.tvFix') === 'off') root.classList.add('tvfix-off'); } catch {}
  if (on('mm') && window.matchMedia) {
    const nativeMatch = window.matchMedia.bind(window);
    window.matchMedia = (q) => nativeMatch(/prefers-reduced-motion:\s*reduce/.test(String(q)) ? '(min-width: 0px)' : q);
  }
  if (on('lite') && document.readyState === 'loading') document.write('<link rel="stylesheet" href="tv/tv-lite.css" />');

  // A first install has nothing "new" to it (whatsnew.js looks for anything Sahra kept before). Said here, before the line
  // below keeps something of its own: every new TV began with the phone's news.
  try {
    if (/^\d+\.\d+\.\d+$/.test(window.SAHRA_VERSION || '') && !Object.keys(localStorage).some((k) => k.startsWith('sahra.'))) localStorage.setItem('sahra.seenVersion', window.SAHRA_VERSION);
  } catch {}

  // The TV player always fills the screen (a TV has no page around the video to keep).
  try { const p = JSON.parse(localStorage.getItem('sahra.vp') || '{}'); if (!p.full) localStorage.setItem('sahra.vp', JSON.stringify({ ...p, full: true })); } catch {}

  // eslint-disable-next-line no-undef
  const app = () => (typeof App !== 'undefined' ? App : null);
  // eslint-disable-next-line no-undef
  const player = () => (typeof Player !== 'undefined' ? Player : null);
  const screenName = () => document.getElementById('app')?.dataset.screen || '';
  const controls = () => player()?.adapter?.controls || null;

  // ---------- What can take focus ----------
  const FOCUSABLE = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [tabindex], label.tick, label.switch';
  // Things the app draws as plain boxes but people press: made focusable so the remote reaches them.
  // (.vp-empty: a player menu with nothing to choose still has to hold the remote until it is closed.)
  const MAKE_FOCUSABLE = '[role=button], [role=option], [role=tab], [role=menuitem], [role=menuitemradio], [role=switch], [role=checkbox], .ms-opt, .city-opt, .sd-sug, label#dropZone, label.drop, .yt-res, .np-cover, .vp-empty, label.tick, label.switch';
  function markOne(n) {
    if (!n.hasAttribute('tabindex') && !n.matches('button, a[href], input, select, textarea')) n.tabIndex = 0;
  }
  function markFocusable(scope) {
    if (scope.nodeType === 1 && scope.matches(MAKE_FOCUSABLE)) markOne(scope);
    for (const n of scope.querySelectorAll(MAKE_FOCUSABLE)) markOne(n);
  }

  const isText = (n) => !!n && (n.tagName === 'TEXTAREA' || (n.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|reset|file|color)$/i.test(n.type)));
  const shows = (n) => n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  function visible(n) {
    if (!n || !n.isConnected) return false;
    if (n.closest('[inert], [aria-hidden="true"], .hidden, [hidden]')) return false;
    const r = n.getBoundingClientRect();
    return r.width >= 2 && r.height >= 2 && shows(n);
  }
  function usable(n) {
    if (!n.matches(FOCUSABLE)) return false;
    if (n.disabled || n.getAttribute('aria-disabled') === 'true') return false;
    if (n.getAttribute('tabindex') === '-1' && !n.dataset.tvKeep) return false;
    if (n.matches('input[type=checkbox], input[type=radio]') && n.closest('label')) return false; // the label stands for it
    if (n.matches('input[type=file]')) return false;
    if (n.matches('.yt-card .yt-meta-link')) return false; // the channel's name under every video cost Down one press more a row; it is on the video's own page
    return visible(n);
  }

  // ---------- Layers: only the top one takes the remote ----------
  // Small menus first, then dialogs over the page, the room panel, a film's details, then the screen itself.
  const POPUPS = '.vp-menu:not(.hidden), .sl-menu, .found-menu, .ytw-menu, .yt-menu, .song-menu, [role="menu"]:not(.hidden):not(.vp-menu), [role="listbox"]:not(.hidden)';
  // Suggestions under a search box are not a dialog: they take the remote only once Down has moved into them.
  const isSuggest = (n) => n.matches('[role="listbox"]');
  const NOT_LAYERS = new Set(['app', 'intro', 'toast', 'inviteToast', 'updateCard', 'voiceAudio', 'fileInput']);
  const hasFocusable = (n) => [...n.querySelectorAll(FOCUSABLE)].some(usable) || (n.matches(FOCUSABLE) && usable(n));
  function topLayer() {
    const pops = [...document.querySelectorAll(POPUPS)].filter((n) => visible(n) && hasFocusable(n) && (!isSuggest(n) || n.contains(document.activeElement)));
    if (pops.length) return pops[pops.length - 1];
    const kids = [...document.body.children].reverse();
    for (const n of kids) {
      if (NOT_LAYERS.has(n.id) || /^(SCRIPT|STYLE|LINK|svg|SVG|TEMPLATE)$/.test(n.tagName)) continue;
      const r = n.getBoundingClientRect();
      if (r.width * r.height < innerWidth * innerHeight * 0.06 && !n.matches('[role=dialog], .yt-modal')) continue;
      if (visible(n) && hasFocusable(n)) return n;
    }
    const dlg = [...document.querySelectorAll('#app [role="dialog"], #app [aria-modal="true"], #app dialog[open]')].filter((n) => visible(n) && hasFocusable(n));
    if (dlg.length) return dlg[dlg.length - 1];
    const drawer = document.getElementById('roomDrawer');
    if (drawer && !drawer.classList.contains('hidden') && visible(drawer)) return drawer;
    const detail = document.getElementById('detail');
    if (detail && !detail.classList.contains('hidden') && visible(detail) && screenName() === 'iptv') return detail;
    return document.getElementById('app') || document.body;
  }
  // The parts of the page a layer covers. The screen layer also reaches the notices that sit outside the app box
  // (an invite, a toast's Undo).
  function scopesOf(layer) {
    // The app box keeps every screen in the page: look only at the one showing, plus what sits around it.
    const scopes = layer.id === 'app' && on('scope')
      ? [...layer.children].filter((c) => !(c.classList.contains('screen') && !c.classList.contains('active')) && c.id !== 'roomDrawer')
      : [layer];
    if (layer.id === 'app') for (const id of ['inviteToast', 'toast', 'updateCard']) { const n = document.getElementById(id); if (n && !layer.contains(n)) scopes.push(n); }
    return scopes;
  }
  // Inside the app box: the room panel is a layer of its own, and the player's hidden controls are not there.
  const belongs = (n, layer) => !(layer.id === 'app' && n.closest('#roomDrawer')) && !n.closest('.player.idle .vp-bottom');
  // Everything on the layer that could take focus, with its place. Cheap: one measure of each, nothing else. Whether
  // it can really be used (usable: the costly question) is asked only about the few that matter for a press.
  // On an IPTV list with hundreds of posters, asking it of all of them on every press is what made a TV box lag.
  function scan(layer) {
    const out = [];
    const add = (n) => { if (n.disabled) return; const r = n.getBoundingClientRect(); if (r.width >= 2 && r.height >= 2) out.push({ n, r }); };
    for (const s of scopesOf(layer)) {
      if (s.matches(FOCUSABLE)) add(s);
      for (const n of s.querySelectorAll(FOCUSABLE)) add(n);
    }
    return out;
  }
  const good = (n, layer) => belongs(n, layer) && usable(n);
  const candidates = (layer) => scan(layer).filter((x) => good(x.n, layer)).map((x) => x.n);

  // A short record of what the remote did (for the tests and for diagnosing a report from a TV).
  const trace = [];
  const log = (m) => { trace.push(`${(performance.now() / 1000).toFixed(1)} ${m}`); if (trace.length > 60) trace.shift(); };

  // A screen's own frame (its Back button, tabs, search box, the profile button): never where a new screen starts.
  const CHROME = '.tv-nav, .head, .corner, #ytRail, .music-tabs, #s-youtube .ytw-chip, .home-top, .back, [data-home], .row-nav, .seg, .tabs, [role="tablist"], #homeNav, .home-slides';
  const LOADING = '.skel, .skel-row, .loading-block, .spinner, .hero.waiting';

  // ---------- Remembering ----------
  const railMemory = new WeakMap(); // row -> its last focused item
  const screenMemory = new Map(); // screen name -> last focused item
  // Lists are often drawn again (a new page of the same channels): remember what the item was, too, so focus
  // can return to the same channel or poster even when it is a new element.
  const keyOf = (n) => n.id ? `#${n.id}` : `${n.tagName}|${String(n.className).split(' ')[0]}|${(n.getAttribute('title') || n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 50)}`;
  const screenKeys = new Map(); // screen name -> keyOf(last focused item)
  // A website's video that filled the screen is small again: the remote goes back to the button that made it full.
  // Android 14 puts it on the title bar's Back button as the page gets the keys again.
  function watchFull() {
    const s = document.getElementById('s-player');
    if (!s) return;
    let was = false, from = null;
    new MutationObserver(() => {
      const full = s.classList.contains('site-full');
      if (full === was) return;
      was = full;
      if (full) { const ae = document.activeElement; from = ae && ae !== document.body && s.contains(ae) ? ae : last && last.n && s.contains(last.n) ? last.n : null; return; }
      const left = Date.now();
      for (const ms of [60, 250, 600, 1100]) setTimeout(() => {
        const ae = document.activeElement;
        if (s.classList.contains('site-full') || lastKeyAt > left || !from || !from.isConnected || ae === from || !usable(from)) return;
        if (!ae || ae === document.body || ae.closest('.player-top, .corner')) focusEl(from);
      }, ms);
    }).observe(s, { attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', watchFull); else watchFull();

  function recall(name, scope) {
    if (name === 'player') return null; // another song or film: from its Play button, not where the last one was left
    const n = screenMemory.get(name);
    if (n && n.isConnected && usable(n) && scope.contains(n)) return n;
    const k = screenKeys.get(name);
    if (!k) return null;
    return candidates(scope).find((c) => c.closest('.screen.active') && keyOf(c) === k) || null;
  }
  const openers = new WeakMap(); // a menu or dialog -> what had focus when it opened
  const lastIn = new WeakMap(); // a menu or dialog -> its last focused item (it may come back, e.g. after the player)
  let lastLayer = null;
  let lastFocus = null;
  // The last focused thing as it was: what it was, where it was, on which layer and screen. When the page draws a
  // list again and takes that element away, this finds the same item, or the nearest one to where it was.
  let last = null;
  // Focus is waiting for the screen's content: { screen, since, want, at }. While a screen loads there is only its Back
  // button and its tabs; putting focus there made the next OK leave the screen that was being opened.
  let waiting = null;
  const HOLD_MS = 1500; // how long to keep focus nowhere, before the Back button gets it for good

  // A row that scrolls sideways (posters, channels, songs): left/right stay in it.
  function hRow(n) {
    for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/(auto|scroll)/.test(cs.overflowX) && p.scrollWidth > p.clientWidth + 4) return p;
      if (p.matches('.strip, .rail, .row-scroll, .cw-row, .channel-row, .shelf-row, .ms-row, [data-tv-row]')) return p;
    }
    return null;
  }
  function vScroller(n) {
    for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 4) return p;
    }
    return document.scrollingElement;
  }

  // ---------- Focus ----------
  // A TV box draws a smooth scroll at a few frames a second, and the ring trails behind the presses: jump instead.
  let smooth = !light;
  function focusEl(n, { scroll = true } = {}) {
    if (!n) return false;
    // A text box is only highlighted while passing over it (read-only, so the TV keyboard stays closed and the
    // arrows keep moving); OK opens the keyboard.
    if (isText(n) && !n.readOnly) { n.readOnly = true; n.dataset.tvLocked = '1'; }
    placed = n;
    n.focus({ preventScroll: true });
    // A menu beside its button closes when the page scrolls (YouTube's popAt): the menu is on the screen already.
    if (scroll && !n.closest('.yt-pop')) {
      const row = hRow(n);
      n.scrollIntoView({ block: 'nearest', inline: row ? 'center' : 'nearest', behavior: smooth ? 'smooth' : 'auto' });
    }
    note(n);
    return document.activeElement === n;
  }
  function note(n) {
    lastFocus = n;
    const r = n.getBoundingClientRect();
    last = { n, key: keyOf(n), x: r.left + r.width / 2, y: r.top + r.height / 2, screen: screenName(), layer: lastLayer, content: !n.closest(CHROME) };
    if (lastLayer && lastLayer.id !== 'app' && lastLayer.contains(n)) lastIn.set(lastLayer, n);
    const row = hRow(n);
    if (row) railMemory.set(row, n);
    const s = n.closest('.screen.active');
    if (s) { screenMemory.set(screenName(), n); screenKeys.set(screenName(), keyOf(n)); }
  }
  // ---------- How the focused thing is shown (tv.css) ----------
  const PICTURE = '.poster-img, .channel-img, .cw-img, .sg-img, .sd-img, .yt-thumb, .music-art, .st-art, .yt-short-th, .sd-song-pic, .sd-poster, .sp-poster, .ep-thumb, .home-card-img';
  addEventListener('focusin', (e) => {
    const n = e.target;
    if (!(n instanceof HTMLElement)) return;
    delete n.dataset.tvself; delete n.dataset.tvwide;
    if (isText(n) || n.matches('select, .vp-bar')) return void delete n.dataset.tvf;
    if (n.matches('#s-menu .card')) return void (n.dataset.tvf = 'card');
    // A poster or thumbnail keeps its picture. A low row with a small cover in it is filled like any row.
    const pic = n.offsetHeight > 80 ? (n.matches(PICTURE) ? n : n.querySelector(PICTURE)) : null;
    const self = !pic && (n.matches('.swatches button') || (n.offsetHeight > 80 && !!n.querySelector('img, video, [style*="background-image"]')));
    if (pic && pic !== n) pic.dataset.tvpic = '';
    if (self || pic === n) n.dataset.tvself = '';
    n.dataset.tvf = pic || self ? 'pic' : 'fill';
    if (n.offsetWidth > 600) n.dataset.tvwide = '';
  }, true);

  addEventListener('focusin', (e) => {
    const n = e.target;
    if (!(n instanceof Element) || !n.matches(FOCUSABLE)) return;
    // The app put the cursor in a text box by itself (a screen that starts with its search box): on a TV that would
    // open the keyboard over the screen and keep left and right inside the box. Only highlight it. A box that has
    // just appeared because of a press (New folder: its name) is the exception: the person wants to type.
    if (isText(n) && !n.readOnly && !typingBox(n)) { n.readOnly = true; n.dataset.tvLocked = '1'; }
    note(n);
  }, true);
  addEventListener('focusout', (e) => { const n = e.target; if (isText(n) && n.dataset.tvLocked) { n.readOnly = false; delete n.dataset.tvLocked; } }, true);

  const PREFERRED = '.card, .hero button, .poster, .poster-card, .cw-card, .channel-card, .tile, .stream-tile, .yt-card, .music-card, .sd-card, .song-row, .yt-card-hit, .btn-primary';
  // Reading order: top to bottom, then from the start of the line (right in Arabic).
  function readingOrder(list) {
    const rtl = getComputedStyle(document.body).direction === 'rtl';
    return list.map((n) => ({ n, r: n.getBoundingClientRect() })).sort((a, b) => (Math.abs(a.r.top - b.r.top) > 12 ? a.r.top - b.r.top : rtl ? b.r.right - a.r.right : a.r.left - b.r.left)).map((x) => x.n);
  }
  const isContent = (n) => !!n.closest('.screen.active') && !n.closest(CHROME);
  function firstIn(layer) {
    const list = candidates(layer);
    if (!list.length) return null;
    if (layer.id === 'app') {
      const inScreen = list.filter((n) => n.closest('.screen.active'));
      const onScreen = inScreen.filter((n) => { const r = n.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
      let pool = onScreen.length ? onScreen : inScreen.length ? inScreen : list;
      // Start on the content, not on the screen's Back button, tabs or search box.
      const content = pool.filter(isContent);
      if (content.length) pool = content;
      // A song's screen: Play, not "Listen together" (a second OK there would open a room).
      const play = pool.find((n) => n.matches('.np-play, .ytw-chip.tv-full'));
      if (play) return play;
      // YouTube Shorts: the button for the next one.
      const next = pool.find((n) => n.matches('.yt-short-btn.down'));
      if (next) return next;
      // Settings: its list of sections, not the Sign out button above it.
      const section = pool.find((n) => n.matches('#setNav .set-tab.on'));
      if (section) return section;
      const calm = pool.filter((n) => !n.matches('.btn-danger, #btnSignOut, .cw-remove, .cw-clear'));
      if (calm.length) pool = calm;
      // Nothing but the frame (an empty tab): the tab that is open, never Back, so OK does not leave the screen.
      if (!content.length) { const tab = pool.find((n) => n.matches('.on, .active, [aria-selected="true"]')); if (tab) return tab; }
      const best = readingOrder(pool.filter((n) => n.matches(PREFERRED)))[0] || readingOrder(pool)[0];
      // A form: its first empty box, not its button, which does nothing until the box is filled.
      const form = best && best.matches('.btn-primary, [type=submit]') && best.closest('form');
      return (form && readingOrder(pool.filter((n) => form.contains(n) && isText(n) && !n.value))[0]) || best;
    }
    // A menu or dialog: what is chosen now, the main button, else the first thing.
    const content = list.filter((n) => !n.matches('.back, .back-glass, [aria-label="Back"], [aria-label="Close"], .vp-backbtn'));
    const pool = content.length ? content : list;
    // A film's page: Play. The room panel: from the top. A menu: what is chosen. A dialog: its main button.
    if (layer.id === 'detail') return pool.find((n) => n.matches('.detail-actions .btn')) || readingOrder(pool)[0];
    if (layer.id === 'roomDrawer') return readingOrder(pool)[0];
    return pool.find((n) => n.matches('[autofocus], .on, [aria-checked="true"], [aria-selected="true"]'))
      || pool.find((n) => n.matches('.btn-primary, .btn-white, button[type=submit]')) || readingOrder(pool)[0];
  }
  // The big film at the top of IPTV comes after the first row: wait for it, or focus on the row pushes it off the top.
  const heroComing = (layer) => layer.id === 'app' && !!document.querySelector('.screen.active .hero.waiting');
  const loading = (layer) => scopesOf(layer).some((s) => [...s.querySelectorAll(LOADING)].some(visible));
  /** The thing that had focus, drawn again: the same item (the nearest, if there are several). Null when it is gone. */
  function sameAgain(l, list) {
    let best = null, bd = Infinity;
    for (const x of list) {
      if (keyOf(x.n) !== l.key) continue;
      const d = Math.hypot(x.r.left + x.r.width / 2 - l.x, x.r.top + x.r.height / 2 - l.y);
      if (d < bd && usable(x.n)) { best = x.n; bd = d; }
    }
    return best;
  }
  function nearestTo(l, list, layer) {
    return list.filter((x) => layer.id !== 'app' || !l.content || isContent(x.n))
      .map((x) => ({ n: x.n, d: Math.hypot(x.r.left + x.r.width / 2 - l.x, x.r.top + x.r.height / 2 - l.y) }))
      .sort((a, b) => a.d - b.d).find((x) => good(x.n, layer));
  }
  /**
   * Nothing has focus: where it should go. { n, same } (same: it is the very item that had focus), or null to
   * keep waiting for the screen's content.
   */
  // Pages inside one screen (Music's artist, YouTube's channel): the card that opened each, to come back to. The new page
  // may hold that same card far down ("similar artists"): it starts at its top, not there.
  const PAGE_CARD = '.music-card, .mp-pl-open, .mp-liked, .yt-meta-link';
  let pages = [], turnedAt = 0, returning = null;
  function turnPage(n) {
    if (!/^(music|youtube)$/.test(screenName()) || !n.matches(PAGE_CARD) || !last) return;
    pages = pages.filter((x) => x.screen === last.screen).slice(-20);
    pages.push({ ...last, n: null }); turnedAt = Date.now(); returning = null;
  }
  function pageBack() { const p = pages[pages.length - 1]; if (p && p.screen === screenName()) { pages.pop(); returning = { ...p, at: Date.now() }; turnedAt = 0; } }

  function recover(layer) {
    const list = scan(layer), name = screenName();
    let l = last && last.screen === name && (last.layer === layer || !last.layer) ? last : null;
    if (name === 'player' && turnedAt) { pages.pop(); turnedAt = 0; } // the card played a song: no page was opened
    if (layer.id === 'app') {
      if (returning && (returning.screen !== name || Date.now() - returning.at > 9000)) returning = null;
      if (returning) {
        const card = sameAgain(returning, list.filter((x) => belongs(x.n, layer)));
        if (card) { returning = null; waiting = null; return { n: card }; }
        l = null;
      } else if (turnedAt && Date.now() - turnedAt < 9000) l = null;
    }
    if (l) {
      const again = sameAgain(l, list.filter((x) => belongs(x.n, layer)));
      if (again) { waiting = null; return { n: again, same: true }; }
    }
    if (layer.id !== 'app') {
      const near = l && nearestTo(l, list, layer);
      const n = near ? near.n : firstIn(layer);
      return n && { n };
    }
    const w = waiting && waiting.screen === name ? waiting : (waiting = { screen: name, since: Date.now(), at: null });
    const busy = loading(layer);
    const back = recall(name, layer);
    if (back && isContent(back)) { waiting = null; return { n: back }; }
    // The item is gone (removed from the list, or another list took its place): the nearest one to where it was.
    if (l && l.content && !busy) { const near = nearestTo(l, list, layer); if (near) { waiting = null; return { n: near.n }; } }
    const first = firstIn(layer);
    if (first && isContent(first) && (!busy || (first.matches(PREFERRED) && !heroComing(layer)))) { waiting = null; return { n: first }; }
    if (Date.now() - w.since < HOLD_MS) return null;
    const n = back || first;
    if (n) w.at = n; // for now: the content takes focus when it comes, unless the person has moved
    return n && { n };
  }

  // A menu or dialog that is gone (removed, hidden, closing), not just covered by another screen.
  const closed = (n) => !n.isConnected || n.hidden || n.classList.contains('hidden') || n.classList.contains('leaving') || (!visible(n) && !n.closest('.screen:not(.active)'));

  // A search box that is only highlighted (not typing) shows no suggestions over the results.
  function hideIdleSuggestions() {
    const ae = document.activeElement;
    if (!ae || !ae.dataset || !ae.dataset.tvLocked) return;
    for (const n of document.querySelectorAll('[role="listbox"]')) if (!n.contains(ae) && visible(n)) { n.hidden = true; n.classList.add('hidden'); }
  }
  const isSearch = (n) => isText(n) && (n.type === 'search' || !!n.closest('.tv-search, [role="search"]') || n.getAttribute('enterkeyhint') === 'search');

  // Keeps focus somewhere sensible: on the top layer, never on nothing. Runs on every key and a few times a second.
  function settle() {
    if (!document.body || !document.getElementById('app')) return null;
    hideIdleSuggestions();
    const layer = topLayer();
    // The yearly recap reads the remote itself and puts the focus on its last page's buttons, which fade in: chosen
    // while still faint, they were taken for hidden and the focus moved off them for good.
    if (layer.classList.contains('wrap-ov')) {
      lastLayer = layer;
      const ae = document.activeElement;
      if (!layer.contains(ae) || (ae !== layer && !ae.getClientRects().length)) (layer.querySelector('.wrap-actions button, .wrap-years button') || layer).focus({ preventScroll: true });
      return layer;
    }
    if (layer !== lastLayer) {
      const prev = lastLayer;
      lastLayer = layer;
      log(`layer ${prev ? prev.id || prev.className : '-'} -> ${layer.id || layer.className}`);
      // The menu or dialog on top closed: focus goes back to what opened it.
      if (prev && prev.id !== 'app' && closed(prev)) {
        const op = openers.get(prev);
        openers.delete(prev); lastIn.delete(prev);
        if (op && op.isConnected && usable(op) && layer.contains(op)) { focusEl(op, { scroll: false }); return layer; }
      }
      // A menu or dialog came up (or back, after the player): its last item, else its first.
      if (layer.id !== 'app') {
        const op = openers.get(layer);
        if ((!op || !op.isConnected) && lastFocus && !layer.contains(lastFocus)) openers.set(layer, lastFocus);
        if (!layer.contains(document.activeElement)) {
          const back = lastIn.get(layer);
          const f = back && back.isConnected && usable(back) && layer.contains(back) ? back : firstIn(layer);
          if (f) focusEl(f);
          // Nothing in it yet (it is loading): let go of what is behind it, so OK does not press that again.
          else if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
        }
        return layer;
      }
    }
    if (!document.hasFocus()) return layer; // a website's own view (native) has the remote
    // Its video fills the screen: Sahra's buttons are hidden behind it. Moved now, the focus was on Back afterwards.
    if (isPlayerScreen() && document.getElementById('s-player')?.classList.contains('site-full')) return layer;
    // While the film was loading only the Back button could take the focus. The film is here now: the keys are its own.
    if (settled && settled.n === document.activeElement && isPlayerScreen() && controls()?.ui?.isConnected && settled.n.closest('.player-top') && lastKeyAt < settled.at) { settled.n.blur(); settled = null; return layer; }
    if (videoMode()) return layer; // the video's controls are hidden: keys go to the player
    const ae = document.activeElement;
    // Focus stood on the Back button because the screen had nothing else yet: the content is here now.
    if (waiting && waiting.at && waiting.at === ae && layer.id === 'app' && waiting.screen === screenName() && lastKeyAt < waiting.since) {
      const f = firstIn(layer);
      if (f && isContent(f) && ((f.matches(PREFERRED) && !heroComing(layer)) || !loading(layer))) { waiting = null; focusEl(f); }
      return layer;
    }
    // Android gave the page its focus back (a website's view closed) and put it on the first thing it found, the profile
    // button: nobody chose that.
    const stray = ae && ae !== placed && layer.id === 'app' && Date.now() - pageFocusAt < 900 && lastKeyAt < pageFocusAt && !!ae.closest('.corner, .tv-nav, .head, .player-top');
    const ok = !stray && ae && ae !== document.body && layer.contains(ae) && usable(ae) || (ae && layer.id === 'app' && ae.closest('#inviteToast, #toast, #updateCard') && usable(ae));
    if (!ok) {
      const f = recover(layer);
      settled = f ? { n: f.n, same: !!f.same, at: Date.now() } : null;
      if (f) focusEl(f.n);
    } else if (layer.id === 'app' && ae !== (waiting && waiting.at)) waiting = null;
    return layer;
  }
  let placed = null, pageFocusAt = 0;
  addEventListener('focus', (e) => { if (e.target === window) { pageFocusAt = Date.now(); for (const ms of [0, 60, 250]) setTimeout(settle, ms); } });
  let settled = null; // the last time focus was put back by itself: { n, same, at }
  // The page changed: look again soon (a few times a second at most: each look measures the page, which costs a weak
  // TV box). When nothing changes, only a slow check is left, for what no change on the page announces.
  let settleT = 0, lastSettle = 0;
  function settleSoon(ms = 120) {
    if (settleT) return;
    settleT = setTimeout(() => { settleT = 0; lastSettle = Date.now(); settle(); }, Math.max(0, Math.min(ms, 120)));
  }
  if (on('mo')) {
    new MutationObserver(() => {
      // The focused item was just taken out of the page: put focus back before the next press can come.
      const ae = document.activeElement;
      settleSoon(!ae || ae === document.body ? 0 : 120);
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  }
  setInterval(() => { if (!on('mo') || waiting || Date.now() - lastSettle > 1400) { lastSettle = Date.now(); settle(); } }, 300);

  // ---------- Moving ----------
  function move(dir) {
    const layer = settle();
    let cur = document.activeElement;
    // Focus was nowhere and is only now somewhere new: that was this press's work, unless it is where it stood before.
    if (!cur || cur === document.body) { const f = firstIn(layer); if (f) focusEl(f); return !!f; }
    if (settled && settled.n === cur && !settled.same && Date.now() - settled.at < 60) return true;
    if (!layer.contains(cur) && !cur.closest('#inviteToast, #toast, #updateCard')) { const f = firstIn(layer); if (f) focusEl(f); return !!f; }
    const forward = getComputedStyle(document.body).direction === 'rtl' ? 'left' : 'right';
    // The small player is one button with others inside it: forward goes in to them.
    if (cur.matches('.mini-player') && dir === forward) { const b = readingOrder([...cur.querySelectorAll('button')].filter(usable))[0]; if (b) return focusEl(b); }
    // YouTube Shorts: down from the lowest button is the next one, up from the highest the previous one.
    if (/up|down/.test(dir) && cur.matches(dir === 'down' ? '.yt-short-btn.down' : '.yt-short-btn.up')) { document.querySelector(`.yt-short-side .${dir === 'down' ? 'down' : 'up'}`)?.click(); return true; }
    const best = pick(dir, cur, scan(layer), layer);
    if (best) return focusEl(best);
    const horiz = dir === 'left' || dir === 'right';
    // From YouTube's places to the page, also when nothing on it is level with them (Shorts).
    if (dir === forward && cur.closest('#ytRail')) { const f = firstIn(layer); if (f && !f.closest('#ytRail')) return focusEl(f); }
    const row = hRow(cur);
    // Nothing more that way: scroll the page or list so more comes into view (text, lists still loading).
    if (!horiz) {
      const sc = vScroller(cur);
      if (sc) sc.scrollBy({ top: (dir === 'down' ? 1 : -1) * Math.round((sc.clientHeight || innerHeight) * 0.45), behavior: smooth ? 'smooth' : 'auto' });
    } else if (row) {
      row.scrollBy({ left: (dir === 'right' ? 1 : -1) * 240, behavior: smooth ? 'smooth' : 'auto' });
    }
    return false;
  }
  // The best thing to move to from cur in that direction. all: scan()'s list; what is hidden or switched off is found
  // out only for the nearest ones, one by one, until one is good.
  function pick(dir, cur, all, layer) {
    const a = cur.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    const horiz = dir === 'left' || dir === 'right';
    const others = all.filter((x) => x.n !== cur && !cur.contains(x.n) && !x.n.contains(cur));
    const known = new Map();
    const ok = (x) => { let v = known.get(x.n); if (v === undefined) known.set(x.n, v = good(x.n, layer)); return v; };
    const first = (list, score) => { const s = list.map((x) => ({ x, s: score(x) })).sort((p, q) => p.s - q.s); const hit = s.find((y) => ok(y.x)); return hit ? hit.x : null; };
    const row = hRow(cur);
    if (horiz) {
      const ahead = (b) => (dir === 'right' ? b.left + b.width / 2 > ax + 2 && b.right > a.right - 1 : b.left + b.width / 2 < ax - 2 && b.left < a.left + 1);
      const gap = (b) => (dir === 'right' ? Math.max(0, b.left - a.right) : Math.max(0, a.left - b.right));
      const overlap = (b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const score = ({ r }) => gap(r) + Math.abs(r.top + r.height / 2 - ay) * 1.5;
      // 1. The same row: things beside it that share its height.
      const level = others.filter(({ r }) => ahead(r) && overlap(r) > Math.min(a.height, r.height) * 0.3);
      if (row) {
        // In a sideways row, stay in it: the end of the row is the end. Only leave the row for something right
        // next to it (a "more" arrow, the row's own button).
        const hit = first(level.filter((x) => row.contains(x.n)), score) || first(level.filter((x) => !row.contains(x.n) && gap(x.r) < 80), score);
        return hit && hit.n;
      }
      // 2. Nothing level with it: something a little higher or lower, but close (a button beside a tall card).
      const hit = first(level, score) || first(others.filter(({ r }) => ahead(r) && r.top < a.bottom + a.height && r.bottom > a.top - a.height), score);
      return hit && hit.n;
    }
    const ahead = (b) => (dir === 'down' ? b.top >= a.bottom - Math.min(8, a.height * 0.25) && b.top + b.height / 2 > ay + 4 : b.bottom <= a.top + Math.min(8, a.height * 0.25) && b.top + b.height / 2 < ay - 4);
    const gap = (b) => (dir === 'down' ? Math.max(0, b.top - a.bottom) : Math.max(0, a.top - b.bottom));
    // The next row: the nearest things that way, then the one most in line with where focus is.
    const pool = others.filter((x) => ahead(x.r)).sort((x, y) => gap(x.r) - gap(y.r));
    const head = pool.find(ok);
    if (!head) return null;
    // Two columns (a video's page): what is under this one comes before the other column's next thing far to the side.
    const over = (r) => Math.min(a.right, r.right) > Math.max(a.left, r.left);
    if (!over(head.r) && Math.max(head.r.left - a.right, a.left - head.r.right) > 240) {
      const col = pool.find((x) => over(x.r) && gap(x.r) - gap(head.r) < 220 && ok(x));
      if (col) return col.n;
    }
    const near = pool.filter((x) => gap(x.r) <= gap(head.r) + 24);
    const rowOf = hRow(head.n);
    const remembered = rowOf && railMemory.get(rowOf);
    if (remembered && remembered !== cur) { const x = near.find((y) => y.n === remembered); if (x && ok(x)) return remembered; }
    const inLine = ({ r }) => { const ov = Math.min(a.right, r.right) - Math.max(a.left, r.left); return (ov > 0 ? -ov : Math.abs(r.left + r.width / 2 - ax)) + gap(r) * 0.5; };
    const hit = first(near, inLine);
    return hit && hit.n;
  }

  // ---------- The video player ----------
  const isPlayerScreen = () => screenName() === 'player';
  const videoEl = () => document.querySelector('#s-player .player');
  // The controls are hidden and focus is not in them: the arrows and OK go to the video itself.
  function videoMode() {
    const c = controls(), p = videoEl();
    if (!isPlayerScreen() || !c || !p || !c.ui?.isConnected) return false;
    if (document.querySelector('.vp-menu:not(.hidden)')) return false;
    const ae = document.activeElement;
    // Focus on any visible button of the player (the controls, the title bar, the Watch party button) stays there.
    return p.classList.contains('idle') || !ae || ae === document.body || !ae.closest('#s-player, #roomDrawer, .vp-menu');
  }
  const wake = () => videoEl()?.dispatchEvent(new Event('mousemove'));
  // While someone is choosing among the controls, keep them up a little longer than the app's 3 s after a key.
  let lastKeyAt = 0;
  setInterval(() => {
    const ae = document.activeElement;
    if (isPlayerScreen() && ae && ae.closest && ae.closest('#s-player') && !videoEl()?.classList.contains('idle') && Date.now() - lastKeyAt < 3000) wake();
  }, 700);
  function hideControls() {
    const p = videoEl();
    if (!p) return false;
    document.activeElement?.blur?.();
    p.classList.add('idle');
    return true;
  }
  let seekRun = { dir: 0, n: 0, t: 0 };
  // Holding left or right skips further the longer it is held: 10 s, then 20, 30, up to 60 s a press.
  function seekStep(dir, repeat) {
    const now = Date.now();
    if (!repeat || seekRun.dir !== dir || now - seekRun.t > 700) seekRun = { dir, n: 0, t: now };
    seekRun.n++; seekRun.t = now;
    return dir * Math.min(60, 10 * (1 + Math.floor((seekRun.n - 1) / 4)));
  }
  function canSeek(c) { return c && c.canSeek !== false && !c.isLive; }
  function videoKey(e, k) {
    const c = controls();
    if (k === 'Enter' || k === ' ') { if (!e.repeat) { c.toggle?.(true); } wake(); return true; }
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      wake();
      if (!canSeek(c)) return true; // live TV: nothing to skip; the controls show "Live"
      const rtl = getComputedStyle(c.ui).direction === 'rtl';
      const fwd = (k === 'ArrowRight') !== rtl;
      c.skip?.(seekStep(fwd ? 1 : -1, e.repeat));
      return true;
    }
    if (k === 'ArrowUp' || k === 'ArrowDown') {
      wake();
      const p = videoEl();
      const toControls = () => { const b = p?.querySelector('.vp-bottom .vp-btn'); if (b && document.activeElement !== b) { b.focus({ preventScroll: true }); note(b); } };
      toControls();
      setTimeout(toControls, 120); // the controls may still be fading in
      log('video: up/down -> controls');
      return true;
    }
    return false;
  }

  // ---------- Channel up and down: the next channel of the same category ----------
  let zapping = false;
  async function zap(dir) {
    const A = app(), src = player()?.source;
    if (!A?.iptv || !src || zapping) return;
    zapping = true;
    try {
      const all = await A.iptv.items('live', 'all');
      const at = all.find((c) => c.id === String(src.streamId));
      const cat = at?.raw?.category_id;
      const list = cat === undefined ? all : all.filter((c) => c.raw?.category_id === cat);
      const i = list.findIndex((c) => c.id === String(src.streamId));
      // Another channel was opened while the list was read, or the player was left: do nothing.
      if (i < 0 || list.length < 2 || player()?.source !== src || !isPlayerScreen()) return;
      const next = list[(i + dir + list.length) % list.length];
      log(`channel ${dir > 0 ? 'up' : 'down'}: ${next.name}`);
      A.playIptv(next);
      wake();
    } catch (e) { log('channel list: ' + (e && e.message)); } finally { zapping = false; }
  }

  // ---------- Media keys: work whatever has focus ----------
  // eslint-disable-next-line no-undef
  const musicAdapter = () => { const P = player(); return P && typeof MusicAdapter !== 'undefined' && P.adapter instanceof MusicAdapter ? P.adapter : null; };
  const MEDIA = { MediaPlayPause: 'toggle', MediaPlay: 'play', MediaPause: 'pause', MediaFastForward: 'ff', MediaRewind: 'rw', MediaTrackNext: 'next', MediaTrackPrevious: 'prev', MediaStop: 'stop' };
  const MEDIA_CODES = { 85: 'toggle', 126: 'play', 127: 'pause', 90: 'ff', 89: 'rw', 87: 'next', 88: 'prev', 86: 'stop', 179: 'toggle', 228: 'ff', 227: 'rw', 176: 'next', 177: 'prev', 178: 'stop' };
  function mediaKey(action) {
    const m = musicAdapter();
    if (m) {
      const t0 = m.last?.time || 0;
      // eslint-disable-next-line no-undef
      const Mu = typeof Music !== 'undefined' ? Music : null;
      if (action === 'toggle') m.toggle();
      else if (action === 'play') { if (m.last?.paused) m.toggle(); }
      else if (action === 'pause') { if (!m.last?.paused) m.toggle(); }
      else if (action === 'ff') m.seekTo(t0 + 10);
      else if (action === 'rw') m.seekTo(Math.max(0, t0 - 10));
      else if (action === 'next') Mu?.next();
      else if (action === 'prev') Mu?.prev();
      else if (action === 'stop') app()?.stop?.();
      return true;
    }
    // A website's or YouTube's video, while Sahra's own buttons have the remote.
    const view = isPlayerScreen() && player()?.kind === 'web' && player()?.adapter?.view;
    if (view && view.executeJavaScript) {
      const js = { toggle: 'v.paused ? v.play() : v.pause()', play: 'v.play()', pause: 'v.pause()', stop: 'v.pause()', ff: 'v.currentTime += 10', rw: 'v.currentTime -= 10' }[action];
      if (js) Promise.resolve(view.executeJavaScript(`(() => { const v = document.querySelector('video'); if (v) { ${js}; } return !!v; })()`)).catch(() => {});
      return true;
    }
    const c = controls();
    if (!c) return false;
    if (action === 'toggle') c.toggle?.(true);
    else if (action === 'play') c.v?.play?.();
    else if (action === 'pause') c.v?.pause?.();
    else if (action === 'ff' || action === 'rw') { if (canSeek(c)) c.skip?.(action === 'ff' ? 30 : -30); }
    else if (action === 'stop') app()?.stop?.();
    else return false;
    if (isPlayerScreen()) wake();
    return true;
  }

  // ---------- Back ----------
  // Called by mobile/android.js for the remote's Back before its usual steps. True = handled here.
  function back() {
    const ae = document.activeElement;
    log(`back: screen ${screenName()}, focus ${ae ? ae.tagName + '.' + String(ae.className).split(' ')[0] : '-'}, layer ${topLayer().id || topLayer().className}`);
    // 1. Typing: Android already closed the keyboard; leave the box (the next Back leaves the screen).
    if (isText(ae) && !ae.readOnly) { ae.blur(); focusEl(ae, { scroll: false }); return true; }
    // 2. The player's own menu (subtitles, quality, speed).
    const vpMenu = document.querySelector('.vp-menu:not(.hidden)');
    if (vpMenu) {
      vpMenu.classList.add('hidden');
      const c = controls();
      const opener = c && (vpMenu.dataset.kind === 'cc' ? c.ccBtn : c.gearBtn);
      if (opener && usable(opener)) focusEl(opener, { scroll: false });
      return true;
    }
    // 3. Any other menu or dialog: it closes on Escape (each has its own handler); sent to what has focus.
    const layer = topLayer();
    if (layer.id !== 'app' && layer.id !== 'roomDrawer' && layer.id !== 'detail') {
      const esc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
      esc.sahraBack = true;
      (layer.contains(ae) ? ae : layer).dispatchEvent(esc);
      if (isSuggest(layer) && layer.isConnected && visible(layer)) { layer.hidden = true; layer.classList.add('hidden'); }
      if (topLayer() === layer && layer.isConnected) {
        // Still open: its own close button.
        const x = layer.querySelector('[data-close], .close, .x-btn, .modal-close, button[aria-label="Close"], button[aria-label="إغلاق"], .btn-ghost');
        if (x && usable(x)) x.click();
        else if (layer.matches(POPUPS)) { layer.hidden = true; layer.classList.add('hidden'); }
      }
      settle();
      return true;
    }
    // 4. A website (a platform, Any link, the YouTube page): its own pages went back natively while it could
    //    (SahraWeb); a Back that reaches here leaves the site, so a site that redirects cannot trap Back.
    if (isPlayerScreen() && player()?.kind === 'web' && !document.querySelector('.yt-modal') && document.getElementById('roomDrawer')?.classList.contains('hidden')) {
      const A = app();
      if (A) { log('back: leave the website'); A.back(); return true; }
    }
    // 5. The video player: Back first hides the controls, the next Back leaves (no half-size step on a TV).
    if (isPlayerScreen() && controls()) {
      const p = videoEl();
      if (p && !p.classList.contains('idle') && (!ae || ae === document.body || ae.closest('.vp-bottom, .player-top'))) { log('back: hide the controls'); return hideControls(); }
      log(`back: leave the player (controls ${p ? (p.classList.contains('idle') ? 'hidden' : 'showing') : 'none'})`);
      const A = app();
      if (A && !document.querySelector('.yt-modal') && document.getElementById('roomDrawer')?.classList.contains('hidden')) { A.back(); return true; }
    }
    pageBack();
    return false; // mobile/android.js goes on: room panel, the screen's own Back, leaving from the start screen
  }

  // ---------- Keys ----------
  const DIRS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  // Elements that use the arrows themselves.
  const KEEP_ARROWS = 'input[type=range], [role=slider], .wrap-ov *';
  let lastMove = 0, lastOkAt = 0;
  // Text boxes opened for typing: the one OK was pressed on, or one that appeared because of a press.
  let opened = null, pressAt = 0, pressScreen = '', boxesBefore = new Set();
  function typingBox(n) {
    if (n === opened) return true;
    return performance.now() > 0 && Date.now() - pressAt < 900 && pressScreen === screenName() && !boxesBefore.has(n);
  }
  /** OK on something: one click, whatever kind of thing it is, and nothing else hears the key (so nothing acts twice). */
  function press(n) {
    turnPage(n);
    opened = null; pressAt = Date.now(); pressScreen = screenName();
    boxesBefore = new Set([...document.querySelectorAll('input, textarea')].filter((x) => isText(x) && visible(x)));
    if (n.tagName === 'SELECT') { // a list to pick from (a season): Android's own picker
      try { n.showPicker(); } catch { n.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); n.click(); }
      return;
    }
    if (n.matches('.vp-empty')) { back(); return; } // a menu with nothing to choose: OK closes it
    if (n.matches('.vp-bar')) { controls()?.toggle?.(true); return; } // the seek bar: OK plays or pauses
    // Voice notes play and pause with the key itself (a click would jump to where the pointer is).
    if (n.matches('[role=slider]')) { n.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: false, cancelable: true })); return; }
    // Some suggestion lists act on mousedown, not click.
    if (!n.matches('button, a, input')) {
      n.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      n.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    }
    n.click();
    // A switch's click moves the focus into its hidden box: keep it on the switch, or the next OK is spent on that.
    const ae = document.activeElement;
    if (ae !== n && n.contains(ae) && usable(n)) focusEl(n, { scroll: false });
  }
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    const k = e.key;
    if (!(k in DIRS)) log(`key ${k} (${e.keyCode})${e.repeat ? ' held' : ''}`);
    lastKeyAt = Date.now();
    // The yearly recap turns its own pages with the remote.
    if (document.querySelector('.wrap-ov') && !MEDIA[k]) return;
    // The opening: any key skips it (app.js), and does nothing else to the screen coming up behind it.
    const intro = document.getElementById('intro');
    if (intro && !intro.classList.contains('out') && !intro.classList.contains('gone')) { e.preventDefault(); return; }
    const media = MEDIA[k] || MEDIA_CODES[e.keyCode];
    if (media) { if (mediaKey(media)) { e.preventDefault(); e.stopImmediatePropagation(); } return; }
    if (k === 'ChannelUp' || k === 'ChannelDown' || k === 'PageUp' || k === 'PageDown') {
      // Live TV: the next or previous channel of the same category.
      if (isPlayerScreen() && player()?.source?.streamType === 'live') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) zap(k === 'ChannelUp' || k === 'PageUp' ? 1 : -1); return; }
    }
    const ae = document.activeElement;
    const typing = isText(ae) && !ae.readOnly;
    // Asked before the controls come back: after wake() they are no longer hidden, and with the focus left on the
    // title bar's Back button the first press went to that button instead of the video.
    const toVideo = videoMode();
    if (isPlayerScreen() && !/^(GoBack|BrowserBack|Escape|Unidentified)$/.test(k)) wake(); // any key brings the controls back (not Back)
    if (toVideo && (k in DIRS || k === 'Enter' || k === ' ')) {
      if (videoKey(e, k)) { e.preventDefault(); e.stopImmediatePropagation(); }
      return;
    }
    const dir = DIRS[k];
    if (dir) {
      if (typing && (dir === 'left' || dir === 'right')) return; // moving the cursor in the text
      if (ae && ae.matches && ae.matches(KEEP_ARROWS) && (dir === 'left' || dir === 'right')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      // Held down: one step every 90 ms, so the focus can be followed.
      const now = Date.now();
      if (e.repeat && now - lastMove < 90) return;
      // The page fell behind and repeats piled up: drop the old ones, so focus stops when the button is let go.
      if (e.repeat && e.timeStamp > 0 && performance.now() - e.timeStamp > 250) return;
      move(dir);
      lastMove = Date.now();
      return;
    }
    if (k === 'Enter') {
      if (e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); return; } // a long press must not press again and again
      const okBefore = lastOkAt; lastOkAt = Date.now();
      let n = ae;
      if (!n || n === document.body || !usable(n)) {
        // What had focus was drawn again a moment ago: this press is for the same item. For anything else, focus is
        // shown first, so OK never presses something the person has not seen chosen.
        settle();
        n = document.activeElement;
        e.preventDefault(); e.stopImmediatePropagation();
        if (!n || n === document.body || !(settled && settled.n === n && settled.same)) return;
      }
      // The Back button got focus only because the screen is still loading: an impatient second OK does not leave it.
      // (Try again is never pressed by mistake: it counts at once.)
      const sure = !!n.closest('.tv-failed');
      if (!sure && waiting && waiting.at === n && Date.now() - waiting.since < HOLD_MS + 1200) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      // Focus went to this by itself a moment ago (the screen's content has just arrived): this press was meant for
      // the screen that was loading, not for a film nobody chose. Only an impatient second OK, never a first one.
      if (!sure && settled && settled.n === n && !settled.same && Date.now() - settled.at < 450 && settled.at - okBefore < 4000) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (n.dataset.tvLocked) { // open the keyboard
        e.preventDefault(); e.stopImmediatePropagation();
        n.readOnly = false; delete n.dataset.tvLocked;
        opened = n;
        n.blur(); n.focus(); n.click();
        return;
      }
      if (typing) {
        // The box's own Enter (search, send). After a search, the keyboard closes and the box goes back to
        // being highlighted, so Down goes straight to the results.
        if (isSearch(n)) setTimeout(() => { if (document.activeElement === n && !n.readOnly) { n.blur(); focusEl(n, { scroll: false }); setTimeout(hideIdleSuggestions, 250); } }, 120);
        return;
      }
      if (n.matches('input[type=range]')) return;
      e.preventDefault(); e.stopImmediatePropagation();
      press(n);
    }
  }, true);

  // ---------- A new screen ----------
  addEventListener('DOMContentLoaded', () => {
    setCanvas();
    markFocusable(document);
    const appEl = document.getElementById('app');
    if (!appEl) return;
    let prev = appEl.dataset.screen;
    new MutationObserver(() => {
      const now = appEl.dataset.screen;
      if (now === prev) return;
      log(`screen ${prev} -> ${now}`);
      prev = now;
      // Back on a screen seen before: the item that had focus; a new screen: its first card or button.
      // The old screen's button may still have focus while it slides away: let go of it, so that OK pressed again
      // does not press it again, and settle() finds the new screen's place as soon as it is there.
      waiting = now === 'player' ? null : { screen: now, since: Date.now(), at: null };
      const ae = document.activeElement;
      if (ae && ae !== document.body && !ae.closest('.screen.active, #roomDrawer') && ae.closest('.screen, .corner')) ae.blur();
      settleSoon(60);
    }).observe(appEl, { attributes: true, attributeFilter: ['data-screen'] });
    new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1 && n.isConnected) markFocusable(n); }).observe(document.body, { childList: true, subtree: true });
  });

  // ---------- An address to open elsewhere ----------
  /** Android TV has no web browser: the address is shown as a QR code to open on a phone. */
  async function showLink(url) {
    if (!/^https?:\/\//i.test(String(url))) return;
    document.querySelector('.tv-link')?.remove();
    const ar = document.documentElement.lang === 'ar';
    const box = document.createElement('div');
    box.className = 'tv-link';
    box.setAttribute('role', 'dialog');
    box.innerHTML = `<div class="tv-link-card"><h3>${ar ? 'افتحه على هاتفك' : 'Open it on your phone'}</h3><div class="tv-link-qr"></div><p></p><button class="btn btn-primary" type="button" data-close>${ar ? 'إغلاق' : 'Close'}</button></div>`;
    try { const q = window.qrcode(0, 'M'); q.addData(String(url)); q.make(); box.querySelector('.tv-link-qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch { /* the address alone */ }
    box.querySelector('p').textContent = String(url).replace(/^https?:\/\/(www\.)?/i, '').slice(0, 90);
    box.querySelector('button').addEventListener('click', () => box.remove());
    document.body.append(box);
  }

  // ---------- For the tests (tests/tv) and diagnostics ----------
  const describe = (n) => {
    if (!n || n === document.body) return null;
    const r = n.getBoundingClientRect();
    return {
      tag: n.tagName.toLowerCase(), id: n.id || null, tvId: n.dataset?.tvId || null,
      cls: (n.className && n.className.baseVal === undefined ? String(n.className) : '').split(/\s+/).filter(Boolean).slice(0, 4).join('.'),
      text: (n.getAttribute('aria-label') || n.textContent || n.value || '').trim().replace(/\s+/g, ' ').slice(0, 60),
      rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    };
  };
  window.SahraTV = {
    lastKeyAt: () => lastKeyAt, // for the tests' key-to-focus timing (arrow keys stop at this script)
    back, move, settle, showLink,
    state() {
      const layer = topLayer();
      return {
        screen: screenName(), layer: layer.id || layer.className || layer.tagName, focus: describe(document.activeElement),
        videoMode: videoMode(), canvas: [innerWidth, innerHeight], scale: window.visualViewport?.scale || 1,
        candidates: candidates(layer).length, lang: document.documentElement.lang, dir: getComputedStyle(document.body).direction, trace: trace.slice(-12),
      };
    },
    // Every focusable thing on the top layer with where it is, to check that nothing is out of reach.
    map() { return candidates(topLayer()).map(describe); },
    _candidates: () => candidates(topLayer()), _layer: topLayer,
  };
})();
