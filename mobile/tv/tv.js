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
  const MAKE_FOCUSABLE = '[role=button], [role=option], [role=tab], [role=menuitem], [role=menuitemradio], [role=switch], [role=checkbox], .ms-opt, .city-opt, .sd-sug, label#dropZone, label.drop, .yt-res, .np-cover';
  function markFocusable(scope) {
    for (const n of (scope || document).querySelectorAll(MAKE_FOCUSABLE)) {
      if (!n.hasAttribute('tabindex') && !n.matches('button, a[href], input, select, textarea')) n.tabIndex = 0;
    }
    for (const l of (scope || document).querySelectorAll('label.tick:not([tabindex]), label.switch:not([tabindex])')) l.tabIndex = 0;
  }

  const isText = (n) => !!n && (n.tagName === 'TEXTAREA' || (n.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|reset|file|color)$/i.test(n.type)));
  function visible(n) {
    if (!n || !n.isConnected) return false;
    const r = n.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (n.checkVisibility && !n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    if (n.closest('[inert], [aria-hidden="true"], .hidden, [hidden]')) return false;
    return true;
  }
  function usable(n) {
    if (!n.matches(FOCUSABLE)) return false;
    if (n.disabled || n.getAttribute('aria-disabled') === 'true') return false;
    if (n.getAttribute('tabindex') === '-1' && !n.dataset.tvKeep) return false;
    if (n.matches('input[type=checkbox], input[type=radio]') && n.closest('label')) return false; // the label stands for it
    if (n.matches('input[type=file]')) return false;
    return visible(n);
  }

  // ---------- Layers: only the top one takes the remote ----------
  // Small menus first, then dialogs over the page, the room panel, a film's details, then the screen itself.
  const POPUPS = '.vp-menu:not(.hidden), .sl-menu, .found-menu, .ytw-menu, .song-menu, [role="menu"]:not(.hidden):not(.vp-menu), [role="listbox"]:not(.hidden)';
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
  // The screen layer also reaches the notices that sit outside the app box (an invite, a toast's Undo).
  // near: only what is on screen or about a screen away (an IPTV list can hold hundreds of posters, and measuring
  // all of them on every press is what makes a weak TV box lag). move() falls back to everything when needed.
  function candidates(layer, near) {
    // The app box keeps every screen in the page: look only at the one showing, plus what sits around it.
    const scopes = layer.id === 'app' && on('scope')
      ? [...layer.children].filter((c) => !(c.classList.contains('screen') && !c.classList.contains('active')) && c.id !== 'roomDrawer')
      : [layer];
    if (layer.id === 'app') for (const id of ['inviteToast', 'toast', 'updateCard']) { const n = document.getElementById(id); if (n && !layer.contains(n)) scopes.push(n); }
    const W = innerWidth, H = innerHeight;
    const out = [];
    for (const s of scopes) {
      markFocusable(s);
      if (s.matches(FOCUSABLE) && usable(s)) out.push(s);
      for (const n of s.querySelectorAll(FOCUSABLE)) {
        if (near) { const r = n.getBoundingClientRect(); if (r.bottom < -H || r.top > 2 * H || r.right < -W || r.left > 2 * W) continue; }
        if (usable(n)) out.push(n);
      }
    }
    // Inside the app box: the room panel is a layer of its own, and the player's hidden controls are not there.
    return out.filter((n) => {
      if (layer.id === 'app' && n.closest('#roomDrawer')) return false;
      if (n.closest('.player.idle .vp-bottom')) return false;
      return true;
    });
  }

  // A short record of what the remote did (for the tests and for diagnosing a report from a TV).
  const trace = [];
  const log = (m) => { trace.push(`${(performance.now() / 1000).toFixed(1)} ${m}`); if (trace.length > 60) trace.shift(); };

  // ---------- Remembering ----------
  const railMemory = new WeakMap(); // row -> its last focused item
  const screenMemory = new Map(); // screen name -> last focused item
  // Lists are often drawn again (a new page of the same channels): remember what the item was, too, so focus
  // can return to the same channel or poster even when it is a new element.
  const keyOf = (n) => `${n.tagName}|${String(n.className).split(' ')[0]}|${(n.getAttribute('title') || n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 50)}`;
  const screenKeys = new Map(); // screen name -> keyOf(last focused item)
  function recall(name, scope) {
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
  let smooth = true;
  function focusEl(n, { scroll = true } = {}) {
    if (!n) return false;
    // A text box is only highlighted while passing over it (read-only, so the TV keyboard stays closed and the
    // arrows keep moving); OK opens the keyboard.
    if (isText(n) && !n.readOnly) { n.readOnly = true; n.dataset.tvLocked = '1'; }
    n.focus({ preventScroll: true });
    if (scroll) {
      const row = hRow(n);
      n.scrollIntoView({ block: 'nearest', inline: row ? 'center' : 'nearest', behavior: smooth ? 'smooth' : 'auto' });
    }
    note(n);
    return document.activeElement === n;
  }
  function note(n) {
    lastFocus = n;
    if (lastLayer && lastLayer.id !== 'app' && lastLayer.contains(n)) lastIn.set(lastLayer, n);
    const row = hRow(n);
    if (row) railMemory.set(row, n);
    const s = n.closest('.screen.active');
    if (s) { screenMemory.set(screenName(), n); screenKeys.set(screenName(), keyOf(n)); }
  }
  addEventListener('focusin', (e) => { if (e.target instanceof Element && e.target.matches(FOCUSABLE)) note(e.target); }, true);
  addEventListener('focusout', (e) => { const n = e.target; if (isText(n) && n.dataset.tvLocked) { n.readOnly = false; delete n.dataset.tvLocked; } }, true);

  const CHROME = '.tv-nav, .head, .corner, .home-top, .back, [data-home], .row-nav, .seg, .tabs, [role="tablist"]';
  const PREFERRED = '.card, .hero button, .poster, .cw-card, .channel-card, .tile, .stream-tile, .yt-card, .music-card, .sd-card, .song-row, .btn-primary';
  // Reading order: top to bottom, then from the start of the line (right in Arabic).
  function readingOrder(list) {
    const rtl = getComputedStyle(document.body).direction === 'rtl';
    return list.map((n) => ({ n, r: n.getBoundingClientRect() })).sort((a, b) => (Math.abs(a.r.top - b.r.top) > 12 ? a.r.top - b.r.top : rtl ? b.r.right - a.r.right : a.r.left - b.r.left)).map((x) => x.n);
  }
  function firstIn(layer) {
    const list = candidates(layer);
    if (!list.length) return null;
    if (layer.id === 'app') {
      const inScreen = list.filter((n) => n.closest('.screen.active'));
      const onScreen = inScreen.filter((n) => { const r = n.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
      let pool = onScreen.length ? onScreen : inScreen.length ? inScreen : list;
      // Start on the content, not on the screen's Back button, tabs or search box.
      const content = pool.filter((n) => !n.closest(CHROME));
      if (content.length) pool = content;
      return readingOrder(pool.filter((n) => n.matches(PREFERRED)))[0] || readingOrder(pool)[0];
    }
    // A menu or dialog: what is chosen now, the main button, else the first thing.
    const content = list.filter((n) => !n.matches('.back, .back-glass, [aria-label="Back"], [aria-label="Close"]'));
    const pool = content.length ? content : list;
    // A film's page: Play. The room panel: from the top. A menu: what is chosen. A dialog: its main button.
    if (layer.id === 'detail') return pool.find((n) => n.matches('.detail-actions .btn')) || readingOrder(pool)[0];
    if (layer.id === 'roomDrawer') return readingOrder(pool)[0];
    return pool.find((n) => n.matches('[autofocus], .on, [aria-checked="true"], [aria-selected="true"]'))
      || pool.find((n) => n.matches('.btn-primary, .btn-white, button[type=submit]')) || readingOrder(pool)[0];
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
    hideIdleSuggestions();
    const layer = topLayer();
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
        }
        return layer;
      }
    }
    if (!document.hasFocus()) return layer; // a website's own view (native) has the remote
    if (videoMode()) return layer; // the video's controls are hidden: keys go to the player
    const ae = document.activeElement;
    const ok = ae && ae !== document.body && layer.contains(ae) && usable(ae) || (ae && layer.id === 'app' && ae.closest('#inviteToast, #toast, #updateCard') && usable(ae));
    if (!ok) {
      const remembered = layer.id === 'app' ? recall(screenName(), layer) : null;
      const f = remembered || firstIn(layer);
      if (f) focusEl(f, { scroll: true });
    }
    return layer;
  }
  // Checked often right after a key or a change on the page, rarely when nothing happens (each check measures
  // the page, which costs a weak TV box).
  let lastChange = Date.now(), ticks = 0;
  if (on('mo')) new MutationObserver(() => { lastChange = Date.now(); }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  setInterval(() => {
    ticks++;
    const busy = !on('mo') || Date.now() - Math.max(lastChange, lastKeyAt) < 3000;
    if (busy || ticks % 5 === 0) settle();
  }, 300);

  // ---------- Moving ----------
  function move(dir) {
    const layer = settle();
    const cur = document.activeElement;
    let list = candidates(layer, on('near'));
    if (!cur || cur === document.body || !list.includes(cur)) list = candidates(layer);
    if (!cur || cur === document.body || !list.includes(cur)) { const f = firstIn(layer); if (f) focusEl(f); return !!f; }
    let best = pick(dir, cur, list);
    if (!best && list.length) best = pick(dir, cur, candidates(layer)); // nothing near: look further
    if (best) return focusEl(best);
    const horiz = dir === 'left' || dir === 'right';
    const row = hRow(cur);
    // Nothing more that way: scroll the page or list so more comes into view (text, lists still loading).
    if (!horiz) {
      const sc = vScroller(cur);
      if (sc) sc.scrollBy({ top: (dir === 'down' ? 1 : -1) * Math.round((sc.clientHeight || innerHeight) * 0.45), behavior: smooth ? 'smooth' : 'auto' });
    } else if (row) {
      row.scrollBy({ left: (dir === 'right' ? 1 : -1) * 240, behavior: 'smooth' });
    }
    return false;
  }
  // The best thing to move to from cur in that direction, among list.
  function pick(dir, cur, list) {
    const a = cur.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    const horiz = dir === 'left' || dir === 'right';
    const others = list.filter((n) => n !== cur && !cur.contains(n) && !n.contains(cur));
    const rects = new Map(others.map((n) => [n, n.getBoundingClientRect()]));
    const row = hRow(cur);
    let best = null;
    if (horiz) {
      const ahead = (b) => (dir === 'right' ? b.left + b.width / 2 > ax + 2 && b.right > a.right - 1 : b.left + b.width / 2 < ax - 2 && b.left < a.left + 1);
      const gap = (b) => (dir === 'right' ? Math.max(0, b.left - a.right) : Math.max(0, a.left - b.right));
      const overlap = (b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      // 1. The same row: things beside it that share its height.
      let pool = others.filter((n) => { const b = rects.get(n); return ahead(b) && overlap(b) > Math.min(a.height, b.height) * 0.3; });
      // In a sideways row, stay in it: the end of the row is the end.
      if (row) {
        const inRow = pool.filter((n) => row.contains(n));
        if (inRow.length) pool = inRow;
        else if (pool.length && pool.every((n) => !row.contains(n))) {
          // Only leave the row for something right next to it (a "more" arrow, the row's own button).
          pool = pool.filter((n) => gap(rects.get(n)) < 80);
        }
      }
      // 2. Nothing level with it: something a little higher or lower, but close (a button beside a tall card).
      if (!pool.length && !row) pool = others.filter((n) => { const b = rects.get(n); return ahead(b) && b.top < a.bottom + a.height && b.bottom > a.top - a.height; });
      best = pool.map((n) => { const b = rects.get(n); return { n, s: gap(b) + Math.abs(b.top + b.height / 2 - ay) * 1.5 }; }).sort((x, y) => x.s - y.s)[0]?.n;
    } else {
      const ahead = (b) => (dir === 'down' ? b.top >= a.bottom - Math.min(8, a.height * 0.25) && b.top + b.height / 2 > ay + 4 : b.bottom <= a.top + Math.min(8, a.height * 0.25) && b.top + b.height / 2 < ay - 4);
      const gap = (b) => (dir === 'down' ? Math.max(0, b.top - a.bottom) : Math.max(0, a.top - b.bottom));
      const pool = others.filter((n) => ahead(rects.get(n)));
      if (pool.length) {
        // The next row: the nearest things that way, then the one most in line with where focus is.
        const g0 = Math.min(...pool.map((n) => gap(rects.get(n))));
        const near = pool.filter((n) => gap(rects.get(n)) <= g0 + 24);
        const rowOf = near.map((n) => hRow(n)).find(Boolean);
        const remembered = rowOf && railMemory.get(rowOf);
        if (remembered && near.includes(remembered) && remembered !== cur) best = remembered;
        else {
          const xOverlap = (b) => Math.min(a.right, b.right) - Math.max(a.left, b.left);
          best = near.map((n) => { const b = rects.get(n); const ov = xOverlap(b); return { n, s: (ov > 0 ? -ov : Math.abs(b.left + b.width / 2 - ax)) + gap(b) * 0.5 }; }).sort((x, y) => x.s - y.s)[0]?.n;
        }
      }
    }
    return best;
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
    return false; // mobile/android.js goes on: room panel, the screen's own Back, leaving from the start screen
  }

  // ---------- Keys ----------
  const DIRS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  // Elements that use the arrows themselves.
  const KEEP_ARROWS = 'input[type=range], [role=slider], .wrap-ov *';
  let lastMove = 0;
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    const k = e.key;
    if (!(k in DIRS)) log(`key ${k} (${e.keyCode})${e.repeat ? ' held' : ''}`);
    lastKeyAt = Date.now();
    // The yearly recap turns its own pages with the remote.
    if (document.querySelector('.wrap-ov') && !MEDIA[k]) return;
    const media = MEDIA[k] || MEDIA_CODES[e.keyCode];
    if (media) { if (mediaKey(media)) { e.preventDefault(); e.stopImmediatePropagation(); } return; }
    if (k === 'ChannelUp' || k === 'ChannelDown' || k === 'PageUp' || k === 'PageDown') {
      // Live TV: the next or previous channel of the list it was opened from (when the app offers it).
      const A = app();
      if (isPlayerScreen() && A?.zap) { e.preventDefault(); e.stopImmediatePropagation(); A.zap(k === 'ChannelUp' || k === 'PageUp' ? -1 : 1); return; }
    }
    const ae = document.activeElement;
    const typing = isText(ae) && !ae.readOnly;
    if (isPlayerScreen() && !/^(GoBack|BrowserBack|Escape|Unidentified)$/.test(k)) wake(); // any key brings the controls back (not Back)
    if (videoMode() && (k in DIRS || k === 'Enter' || k === ' ')) {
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
      lastMove = now;
      smooth = !e.repeat;
      move(dir);
      return;
    }
    if (k === 'Enter') {
      if (e.repeat) { e.preventDefault(); return; } // a long press must not press again and again
      if (!ae || ae === document.body) return;
      if (ae.dataset.tvLocked) { // open the keyboard
        e.preventDefault();
        ae.readOnly = false; delete ae.dataset.tvLocked;
        ae.blur(); ae.focus(); ae.click();
        return;
      }
      if (typing) {
        // The box's own Enter (search, send). After a search, the keyboard closes and the box goes back to
        // being highlighted, so Down goes straight to the results.
        if (isSearch(ae)) setTimeout(() => { if (document.activeElement === ae && !ae.readOnly) { ae.blur(); focusEl(ae, { scroll: false }); setTimeout(hideIdleSuggestions, 250); } }, 120);
        return;
      }
      if (ae.tagName === 'SELECT') { // a list to pick from (a season): Android's own picker
        e.preventDefault();
        try { ae.showPicker(); } catch { ae.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); ae.click(); }
        return;
      }
      if (ae.matches('label.tick, label.switch, summary, [tabindex]:not(button):not(a):not(input):not(select):not(textarea)')) {
        e.preventDefault();
        // Some suggestion lists act on mousedown, not click.
        ae.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        ae.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
        ae.click();
      }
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
      setTimeout(() => {
        if (now === 'player') return;
        const ae = document.activeElement;
        if (ae && ae !== document.body && ae.closest('.screen.active') && usable(ae)) return;
        const layer = topLayer();
        const remembered = layer.id === 'app' ? recall(now, layer) : null;
        if (remembered) focusEl(remembered);
        else { const f = firstIn(layer); if (f) focusEl(f); }
      }, 380);
    }).observe(appEl, { attributes: true, attributeFilter: ['data-screen'] });
    new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) markFocusable(n.parentElement || n); }).observe(document.body, { childList: true, subtree: true });
  });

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
    back, move, settle,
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
  };
})();
