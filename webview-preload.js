// Injected into every <webview> (YouTube, Netflix, any site). Finds the main
// <video> on the page, reports play/pause/seek to the app and applies remote commands.
const { ipcRenderer, webFrame, contextBridge } = require('electron');
// A frame of an "I'm not a robot" check (Cloudflare, reCAPTCHA, hCaptcha…) gets nothing from Sahra: no styles,
// no listeners, no patched functions. The checks look for any change in their own frame and then fail every
// time, so inside them Sahra stays out completely (the same list as popup-policy.js isCaptcha).
const SAHRA_CAPTCHA_FRAME = (() => {
  try {
    const h = location.hostname.toLowerCase(), p = location.pathname;
    return /(^|\.)(challenges\.cloudflare\.com|turnstile\.cloudflare\.com|hcaptcha\.com|recaptcha\.net|arkoselabs\.com|funcaptcha\.com|captcha-delivery\.com|geetest\.com|geevisit\.com|captcha\.px-cdn\.net|perimeterx\.net|px-cloud\.net)$/i.test(h)
      || (/(^|\.)(google\.com|gstatic\.com)$/.test(h) && /^\/recaptcha\//.test(p)) || /^\/cdn-cgi\/challenge-platform\//.test(p);
  } catch { return false; }
})();
if (!SAHRA_CAPTCHA_FRAME) {
// The same thin rounded scrollbar as the app, on every site (a site's own scrollbar-color still wins).
try {
  webFrame.insertCSS('::-webkit-scrollbar{width:10px;height:10px;background:transparent}::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent}'
    + '::-webkit-scrollbar-thumb{background:rgba(128,128,128,.4);border-radius:999px;border:3px solid transparent;background-clip:padding-box;min-height:40px}'
    + '::-webkit-scrollbar-thumb:hover{background-color:rgba(128,128,128,.65)}::-webkit-scrollbar-button{display:none;width:0;height:0}', { cssOrigin: 'user' });
} catch { /* not every frame accepts it */ }

// Tell Sahra about each real click or key press (with the link clicked, if any), so a window the person
// asked for can open while ad pop-ups are dropped (popup-policy.js).
const gesture = (e) => {
  if (!e.isTrusted) return;
  const a = e.target?.closest?.('a[href]');
  let top = false;
  try { top = window === window.top; } catch {}
  try { ipcRenderer.send('web:gesture', a ? a.href : '', top); } catch {}
};
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, gesture, true);

// ---------- Ad cards and adult pop-ups drawn inside the page ----------
// The blocking lists stop most ads before they load. Some sites still draw their own ad cards: a box
// fixed in a corner or over the video with a picture or frame from an ad network, or an invisible layer
// over the whole page that opens an ad on the first click. They are removed as soon as they appear.
// Not on sign-in pages or paid streaming platforms, which are left exactly as their sites made them.
// ---- ad sweep start (mobile/build-web.js copies this part into the Android page script) ----
const LEAVE_ALONE = /(^|\.)(accounts\.google\.[a-z.]+|accounts\.youtube\.com|myaccount\.google\.com|appleid\.apple\.com|login\.live\.com|login\.microsoftonline\.com|netflix\.com|mbc\.net|shahid\.net|osnplus\.com|disneyplus\.com|primevideo\.com|amazon\.com|watchit\.com|yango\.com|apple\.com|youtube\.com|music\.youtube\.com|google\.com)$/i;
if (!LEAVE_ALONE.test(location.hostname) && /^https?:$/.test(location.protocol)) {
  // Closed "shadow" parts of the page are left closed. Sahra used to force them open to look for ad boxes
  // inside, but changing the browser's own attachShadow is exactly what Cloudflare's "I'm not a robot" check
  // looks for, and the check then failed on every site. Open shadow parts are still swept.
  ipcRenderer.invoke('adblock:rules').then((r) => {
    if (!r) return;
    const AD = new RegExp(r.ad, 'i');
    const LABEL = new RegExp(r.label, 'i');
    const KEEP = new RegExp(r.keep, 'i');
    const adultHost = (h) => r.adult.some((w) => h.includes(w));
    const pageAdult = adultHost(location.hostname.toLowerCase());
    const siteOf = (h) => { const p = String(h || '').split('.').filter(Boolean); if (p.length <= 2) return p.join('.'); const two = p.slice(-2).join('.'); return /^(co|com|net|org|gov|edu|ac)\.[a-z]{2}$/.test(two) ? p.slice(-3).join('.') : two; };
    const mySite = siteOf(location.hostname.toLowerCase());
    const hostOfUrl = (u) => { try { return new URL(u, location.href).hostname.toLowerCase(); } catch { return ''; } };
    const foreign = (u) => { const h = hostOfUrl(u); return !!h && siteOf(h) !== mySite && !KEEP.test(h); };
    const bad = (u) => { const h = hostOfUrl(u); return !!h && h !== location.hostname && (AD.test(h) || (!pageAdult && adultHost(h))); };
    const zOf = (cs) => (cs.zIndex === 'auto' ? 0 : +cs.zIndex || 0);
    const floatingCs = (cs) => cs.position === 'fixed' || cs.position === 'sticky' || (cs.position === 'absolute' && zOf(cs) >= 100);
    const floating = (n) => floatingCs(getComputedStyle(n));
    const hasVideo = (n) => !!n.querySelector?.('video');
    const up = (n) => n.parentElement || (n.parentNode && n.parentNode.host) || null; // climbs out of shadow parts too
    const top = (n) => n === document.body || n === document.documentElement;
    // The box that holds an ad: climb to the floating card around it, never past the page's body.
    const holder = (n, steps = 6) => {
      let box = n;
      for (let p = up(n), i = 0; p && !top(p) && i < steps; p = up(p), i++) {
        if (hasVideo(p)) break;
        if (floating(p)) { box = p; break; }
      }
      return box;
    };
    const drop = (n) => { try { n.remove(); } catch {} };
    const small = (b) => b.width > 40 && b.height > 30 && b.width <= innerWidth * 0.7 && b.height <= innerHeight * 0.75;
    const bgUrl = (n) => { const m = /url\(["']?([^"')]+)/.exec(getComputedStyle(n).backgroundImage || ''); return m ? m[1] : ''; };
    const hasPicture = (n) => !!n.querySelector('img, iframe, picture, canvas, embed, object') || !!bgUrl(n) || [...n.querySelectorAll('div, a, span')].slice(0, 40).some((c) => !!bgUrl(c));
    // A floating box that only shows a picture or frame from another site and sends the click to another site.
    const foreignAdBox = (box) => {
      if (box.querySelector('input, textarea, select, form, video')) return false;
      for (const f of box.querySelectorAll('iframe')) {
        const src = f.getAttribute('src') || '';
        if (!src || /^(about:|javascript:)/i.test(src) || foreign(src)) return true; // written by a script, or from another site
      }
      const pic = [...box.querySelectorAll('img')].some((i) => { const b = i.getBoundingClientRect(); return b.width >= 60 && b.height >= 40; }) || !!bgUrl(box);
      const out = [...box.querySelectorAll('a[href]')].some((a) => foreign(a.href)) || (box.matches('a[href]') && foreign(box.href));
      return pic && out;
    };
    // A frame fixed over the page: a video player (allowed full screen) stays; one from another site, or one a
    // script filled with another site's picture and link, goes.
    const adFrame = (f) => {
      if (f.hasAttribute('allowfullscreen') || /fullscreen|encrypted-media/i.test(f.getAttribute('allow') || '')) return false;
      const src = f.getAttribute('src') || '';
      if (src && !/^(about:|javascript:)/i.test(src)) return foreign(src) || bad(src);
      try { const body = f.contentDocument && f.contentDocument.body; return !!body && (foreignAdBox(body) || [...body.querySelectorAll('a[href], img[src], iframe[src]')].some((x) => bad(x.getAttribute('href') || x.getAttribute('src')))); } catch { return false; }
    };
    // Elements with an open shadow part, looked up again on the slow timer below (not on every sweep).
    let shadowHosts = [];
    const findShadows = () => { shadowHosts = []; if (!document.body) return; for (const n of document.body.getElementsByTagName('*')) { if (n.shadowRoot) shadowHosts.push(n); if (shadowHosts.length >= 200) break; } };
    const roots = () => [document, ...shadowHosts.map((h) => h.shadowRoot).filter(Boolean)];
    const sweepRoot = (root) => {
      // 1) Pictures, frames and links from ad networks or adult sites.
      for (const n of root.querySelectorAll('iframe[src], img[src], img[srcset], a[href], embed[src], object[data], source[src]')) {
        const u = n.getAttribute('src') || n.getAttribute('href') || n.getAttribute('data') || (n.getAttribute('srcset') || '').split(/[\s,]/)[0] || '';
        if (!bad(u)) continue;
        if (n.tagName === 'A' && !floating(n) && !n.querySelector('img, iframe')) { n.removeAttribute('href'); continue; }
        drop(holder(n));
      }
      // 2) A floating box labelled as an ad ("Advertisement", "Реклама", "إعلان"…) that holds a picture or frame.
      const walker = document.createTreeWalker(root === document ? document.body : root, NodeFilter.SHOW_TEXT, {
        acceptNode: (t) => (t.nodeValue.length < 40 && LABEL.test(t.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
      });
      const labelled = [];
      for (let t = walker.nextNode(); t; t = walker.nextNode()) labelled.push(t.parentElement || t.parentNode?.host);
      for (const el of labelled) {
        if (!el || !el.isConnected) continue;
        for (let p = el, i = 0; p && !top(p) && i < 8; p = up(p), i++) {
          if (hasVideo(p)) break;
          const cs = getComputedStyle(p);
          if (floatingCs(cs) && small(p.getBoundingClientRect()) && hasPicture(p)) { drop(p); break; }
        }
      }
      // 3) Small boxes fixed over the page that show another site's picture and send clicks to another site,
      //    or carry a frame from another site (the in-page "push" and corner ads of adult networks).
      for (const n of root.querySelectorAll('div, aside, section, a, ins, span, iframe')) {
        if (!n.isConnected) continue;
        const cs = getComputedStyle(n);
        if (cs.position !== 'fixed' || zOf(cs) < 10 || cs.display === 'none' || cs.visibility === 'hidden') continue;
        const b = n.getBoundingClientRect();
        if (!small(b)) continue;
        if (n.tagName === 'IFRAME' ? adFrame(n) : foreignAdBox(n)) drop(n);
      }
    };
    const sweep = () => {
      if (!document.body) return;
      for (const root of roots()) { try { sweepRoot(root); } catch {} }
      // An invisible layer over the whole page (its only job is to catch the first click for an ad).
      const vw = innerWidth, vh = innerHeight;
      for (const n of document.body.querySelectorAll('body > div, body > a, body > ins, body > span')) {
        const cs = getComputedStyle(n);
        if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
        const b = n.getBoundingClientRect();
        if (b.width < vw * 0.8 || b.height < vh * 0.8 || zOf(cs) < 100 || cs.pointerEvents === 'none' || hasVideo(n)) continue;
        const see = parseFloat(cs.opacity) < 0.05 || ((cs.backgroundColor === 'transparent' || /rgba\(.*,\s*0\)$/.test(cs.backgroundColor)) && cs.backgroundImage === 'none');
        if (see && !(n.innerText || '').trim() && !n.querySelector('img, iframe, input, button, svg, canvas')) drop(n);
      }
    };
    // At most about two sweeps a second, so pages that change all the time (subtitles, live chat) stay smooth.
    let pending = 0, last = 0;
    const later = () => { if (!pending) pending = setTimeout(() => { pending = 0; last = Date.now(); sweep(); }, Math.max(150, 500 - (Date.now() - last))); };
    const watched = new WeakSet();
    const watch = (root) => { if (watched.has(root)) return; watched.add(root); new MutationObserver(later).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'href', 'style', 'class'] }); };
    const start = () => {
      sweep();
      watch(document.documentElement);
      // Shadow parts made later get watched too; a slow timer catches boxes that only appear after a scroll or delay.
      findShadows();
      setInterval(() => { findShadows(); for (const h of shadowHosts) watch(h.shadowRoot); later(); }, 2500);
    };
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start, { once: true }) : start();
  }).catch(() => {});
}

// ---- ad sweep end ----

// ---------- WATCH IT: Continue watching opens the show's page ----------
// WATCH IT's own app opens a show's page from its Continue watching row; its website goes straight to the
// player (#/details/shows/170/play). A move to a player route from anywhere but that same show's pages goes
// to the show's page (#/details/shows/170) instead, so the person picks the episode there. Play on the
// show's page still plays, and a player address opened directly (Sahra's own Continue watching) still plays.
// The site's router runs in the page itself, so this runs there too (mobile/build-web.js copies it to Android).
// ---- watchit details start ----
function sahraWatchitDetails() {
  if (window.__sahraWatchit || window.top !== window || !/(^|\.)watchit\.com$/i.test(location.hostname)) return;
  window.__sahraWatchit = true;
  const SHOW = /^#\/details\/([^/?#]+)\/([^/?#]+)/i;
  const PLAY = /^#\/details\/([^/?#]+)\/([^/?#]+)\/play(?=$|[/?#])/i;
  const hashOf = (url) => { try { return new URL(String(url), location.href).hash; } catch { return ''; } };
  // Where to go instead of `to` when leaving `from`, or '' to let it be.
  const instead = (from, to) => {
    const m = PLAY.exec(to || '');
    if (!m) return '';
    const f = SHOW.exec(from || '');
    if (f && f[1].toLowerCase() === m[1].toLowerCase() && f[2] === m[2]) return '';
    return `#/details/${m[1]}/${m[2]}`;
  };
  const go = (hash, replace) => {
    const url = location.href.split('#')[0] + hash;
    if (replace) location.replace(url); else location.assign(url);
  };
  // A link to the player: open the show's page instead, before the player starts.
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target?.closest?.('a[href]');
    const to = a && instead(location.hash, hashOf(a.href));
    if (!to) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    go(to, false);
  }, true);
  // The site moving there itself (a card with its own click handler): as soon as it does, swap that step
  // in the history for the show's page, so Back still returns to the list.
  for (const name of ['pushState', 'replaceState']) {
    const orig = history[name];
    if (typeof orig !== 'function') continue;
    history[name] = function (state, title, url) {
      const to = url == null ? '' : instead(location.hash, hashOf(url));
      const r = orig.apply(this, arguments);
      if (to) setTimeout(() => { if (PLAY.test(location.hash)) go(to, true); }, 0);
      return r;
    };
  }
  addEventListener('hashchange', (e) => {
    const to = instead(hashOf(e.oldURL), hashOf(e.newURL));
    if (to && PLAY.test(location.hash)) go(to, true);
  });
  // WATCH IT's player has no full-screen button. The player already fills its page, so the whole page goes
  // full screen (its title, skip buttons and lists stay with it) and Sahra's bar steps aside.
  if (!window.SahraHost) return; // Android only: Windows and Mac have no such problem
  let full = false; // full screen asked for here
  setInterval(() => {
    const pip = document.querySelector('.vjs-control-bar .vjs-picture-in-picture-control');
    if (!pip) { // the player was closed
      if (full && document.fullscreenElement) document.exitFullscreen().catch(() => {});
      full = false;
      return;
    }
    if (pip.parentElement.querySelector('.sahra-full')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'vjs-control vjs-button sahra-full';
    b.title = 'Full screen';
    b.setAttribute('aria-label', 'Full screen');
    b.style.cssText = 'display:flex;align-items:center;justify-content:center;cursor:pointer';
    b.innerHTML = '<svg viewBox="0 0 24 24" width="55%" height="55%" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>';
    b.onclick = (e) => {
      e.stopPropagation();
      if (document.fullscreenElement) return document.exitFullscreen().catch(() => {});
      full = true;
      document.documentElement.requestFullscreen().catch(() => { full = false; });
    };
    pip.after(b);
  }, 1000);
}
// ---- watchit details end ----
if (/(^|\.)watchit\.com$/i.test(location.hostname)) {
  try { webFrame.executeJavaScript(`(${sahraWatchitDetails})()`).catch(() => {}); } catch {}
}

// The preload runs in every frame (embed players live in iframes from other sites). Each frame reports
// its own video with its size; the app follows the frame with the biggest one.
const TOP = (() => { try { return window === window.top; } catch { return false; } })();
const where = () => ({ top: TOP, area: video ? video.offsetWidth * video.offsetHeight : 0 });

let video = null;
let suppressUntil = 0;
// The browser's own seek, kept from before the page runs: some players (WATCH IT on tablets) put their own
// currentTime on the video element that ignores outside jumps.
const nativeSeek = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime').set;
const seekTo = (v, t) => nativeSeek.call(v, t);
let onAttach = () => {}; // set below on streaming platforms
let metaNow = () => {}; // streaming platforms: report the episode now (asked before "Play video only")

function pickVideo() {
  const vids = [...document.querySelectorAll('video')].filter((v) => v.offsetWidth > 0 || v.readyState > 0);
  if (!vids.length) return null;
  return vids.sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0];
}

// YouTube's embed plays its ads in the same video element: while one shows, nothing is reported (the room
// and Continue watching follow the real video only).
let adNow = false;
function report(event) {
  if (!video || Date.now() < suppressUntil || adNow) return;
  ipcRenderer.sendToHost('wt-video', {
    event,
    time: video.currentTime,
    paused: video.paused,
    rate: video.playbackRate,
    live: !Number.isFinite(video.duration),
    duration: video.duration,
    ...where(),
  });
}

const handlers = {
  play: () => report('play'),
  pause: () => report('pause'),
  seeked: () => report('seek'),
  ended: () => ipcRenderer.sendToHost('wt-video', { event: 'ended', time: video.currentTime, paused: true, ...where() }),
};

function attach(v) {
  if (v === video) return;
  if (video) for (const [ev, fn] of Object.entries(handlers)) video.removeEventListener(ev, fn);
  video = v;
  if (!video) return;
  for (const [ev, fn] of Object.entries(handlers)) video.addEventListener(ev, fn);
  ipcRenderer.sendToHost('wt-video', { event: 'attached', time: video.currentTime, paused: video.paused, ...where() });
  onAttach();
}

setInterval(() => attach(pickVideo()), 1000);

// ---------- Voice ducking: the film plays quieter while someone in the room's voice call talks ----------
// The person's level stays theirs: the video plays at level × factor and the reports below say the level.
// A change made by the site itself (its own slider, a new episode) becomes the new level.
const nativeVol = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
const duck = { f: 1, level: 1, el: null, wrote: -1, timer: null };
function duckLevel(v) {
  const cur = nativeVol.get.call(v);
  if (duck.el !== v || Math.abs(cur - duck.wrote) > 0.004) { duck.el = v; duck.level = cur; }
  return duck.level;
}
function duckWrite(v, level = duckLevel(v)) {
  const want = Math.max(0, Math.min(1, level * duck.f));
  if (nativeVol.get.call(v) !== want) nativeVol.set.call(v, want);
  duck.el = v;
  duck.level = level;
  duck.wrote = nativeVol.get.call(v);
}
function duckTo(f, sec) {
  clearInterval(duck.timer);
  f = Math.max(0, Math.min(1, Number(f)));
  const from = duck.f, t0 = Date.now(), ms = Math.max(0, Number(sec) || 0) * 1000;
  const step = () => {
    const k = ms ? Math.min(1, (Date.now() - t0) / ms) : 1;
    duck.f = k >= 1 ? f : from + (f - from) * k * k * (3 - 2 * k);
    if (video) duckWrite(video);
    if (k >= 1) clearInterval(duck.timer);
  };
  step();
  if (ms) duck.timer = setInterval(step, 20);
}
const ownVolume = (v) => (duck.f < 1 || duck.el === v ? duckLevel(v) : nativeVol.get.call(v));

// Periodic state so the app can send heartbeats / correct drift.
setInterval(() => {
  if (!video || adNow) return;
  if (duck.f < 1) duckWrite(video); // the site set its own volume again (a new episode): keep it ducked
  const b = video.buffered;
  let bufEnd = 0;
  for (let i = 0; i < b.length; i++) if (b.start(i) <= video.currentTime + 1) bufEnd = Math.max(bufEnd, b.end(i));
  ipcRenderer.sendToHost('wt-state', { time: video.currentTime, paused: video.paused, rate: video.playbackRate, duration: video.duration, protected: !!video.mediaKeys,
    volume: ownVolume(video), muted: video.muted, bufEnd, waiting: video.readyState < 3 && !video.ended, prompt: sitePrompt(), ...where() });
}, 500);

// ---------- Clean view: Sahra's own controls over a streaming platform's video ----------
// The person's presses on Sahra's bar arrive here. Unlike remote commands they are reported to the room
// as the person's own play, pause and seek. Netflix is driven through its player (setting currentTime
// crashes it); other sites through the video element.
const IS_NETFLIX = /(^|\.)netflix\.com$/i.test(location.hostname);
const nf = (body) => webFrame.executeJavaScript(`(() => { try {
    const vp = netflix.appContext.state.playerApp.getAPI().videoPlayer, ids = vp.getAllPlayerSessionIds();
    const p = vp.getVideoPlayerBySessionId(ids[ids.length - 1]);
    ${body}
  } catch (e) { return null; } })()`).catch(() => null);

// Subtitles and dubbing. Netflix: its own lists (what its menu shows). Elsewhere: the video's standard
// subtitle and audio tracks, when the site uses them; an empty list sends the person to the site's menu.
async function tracks() {
  if (IS_NETFLIX) {
    const r = await nf(`const s = p.getTimedTextTrack(), a = p.getAudioTrack();
      return {
        subs: p.getTimedTextTrackList().filter((t) => !t.isNoneTrack && !t.isForcedNarrative)
          .map((t) => ({ id: t.trackId, label: t.displayName + (/closedcaptions/i.test(t.rawTrackType || '') || t.trackType === 'ASSISTIVE' ? ' (CC)' : ''), on: !!s && s.trackId === t.trackId })),
        audio: p.getAudioTrackList().map((t) => ({ id: t.trackId, label: t.displayName, on: !!a && a.trackId === t.trackId })),
      };`);
    if (r) return r;
  }
  const v = video;
  if (!v) return { subs: [], audio: [] };
  const subs = [...v.textTracks].filter((t) => /subtitles|captions/.test(t.kind))
    .map((t, i) => ({ id: i, label: t.label || t.language || String(i + 1), on: t.mode === 'showing' }));
  const audio = v.audioTracks && v.audioTracks.length > 1 ? [...v.audioTracks].map((t, i) => ({ id: i, label: t.label || t.language || String(i + 1), on: t.enabled })) : [];
  return { subs, audio };
}

async function doUser(op, val) {
  if (!video) return;
  const v = video;
  if (op === 'play') { if (IS_NETFLIX && await nf('p.play(); return 1;')) return; return v.play().catch(() => {}); }
  if (op === 'pause') { if (IS_NETFLIX && await nf('p.pause(); return 1;')) return; return v.pause(); }
  if (op === 'seek') {
    const t = Math.max(0, Math.min(Number(val) || 0, (v.duration || 0) - 0.5));
    if (IS_NETFLIX) return nf(`p.seek(${Math.round(t * 1000)}); return 1;`);
    return seekTo(v, t);
  }
  if (op === 'volume') { duckWrite(v, Math.max(0, Math.min(1, Number(val)))); return; }
  if (op === 'duck') return duckTo(val?.f ?? 1, val?.sec);
  if (op === 'muted') { v.muted = !!val; return; }
  if (op === 'rate') { v.playbackRate = Number(val) || 1; return; }
  if (op === 'sub') {
    if (IS_NETFLIX) {
      return nf(`const l = p.getTimedTextTrackList(), id = ${JSON.stringify(val)};
        p.setTimedTextTrack(id === -1 ? l.find((t) => t.isNoneTrack) : l.find((t) => t.trackId === id)); return 1;`);
    }
    [...v.textTracks].filter((t) => /subtitles|captions/.test(t.kind)).forEach((t, i) => { t.mode = i === val ? 'showing' : 'disabled'; });
    return;
  }
  if (op === 'audio') {
    if (IS_NETFLIX) return nf(`p.setAudioTrack(p.getAudioTrackList().find((t) => t.trackId === ${JSON.stringify(val)})); return 1;`);
    if (v.audioTracks) [...v.audioTracks].forEach((t, i) => { t.enabled = i === val; });
  }
}

ipcRenderer.on('wt-do', async (_e, { op, val } = {}) => {
  if (!video && !(TOP && IS_NETFLIX)) return; // a frame without the video: the one with it answers
  await doUser(op, val);
  if (op === 'tracks' || op === 'sub' || op === 'audio') {
    if (op !== 'tracks') await new Promise((r) => setTimeout(r, 400)); // the player takes a moment to switch
    ipcRenderer.sendToHost('wt-tracks', await tracks());
  }
});

// A question from the site over its video ("Are you still watching?", "Next episode", a sign-in or
// age prompt): clean view steps aside while it is up, so the person can answer it on the site itself.
const PROMPT = '[role="alertdialog"], [role="dialog"][aria-modal="true"], [data-uia="interrupt-autoplay-continue"], [data-uia="interrupter"], [data-uia*="next-episode-seamless"]';
function sitePrompt() {
  return [...document.querySelectorAll(PROMPT)].some((n) => n.offsetWidth > 0 && n.offsetHeight > 0 && getComputedStyle(n).visibility !== 'hidden');
}

// In clean view the site's own picture-covering layers stay out of sight (its controls do not show at all,
// as the page never gets the mouse). Netflix: the title card it lays over a paused video.
let cleanStyle = null;
ipcRenderer.on('wt-clean', (_e, on) => {
  if (!on) { cleanStyle?.remove(); cleanStyle = null; return; }
  if (cleanStyle) return;
  cleanStyle = document.createElement('style');
  cleanStyle.textContent = IS_NETFLIX ? '.watch-video--evidence-overlay-container, [data-uia="evidence-overlay"] { display: none !important; }' : '';
  (document.head || document.documentElement).append(cleanStyle);
});

ipcRenderer.on('wt-cmd', async (_e, cmd) => {
  if (cmd?.action === 'meta') return metaNow();
  if (!video) return;
  suppressUntil = Date.now() + 700;
  try {
    if (cmd.action === 'seek' && !cmd.customSeek) seekTo(video, cmd.time);
    if (cmd.action === 'play' || (cmd.paused === false && video.paused)) await video.play();
    if (cmd.action === 'pause' || (cmd.paused === true && !video.paused)) video.pause();
  } catch { /* autoplay blocked or player busy */ }
});

// ---------- Netflix's home page: details first, and back to the same place ----------
if (IS_NETFLIX) {
  // A click on the picture of Netflix's hover preview plays episode 1 at once. Open the title's details
  // instead (its own "more info" button), as a click on the poster does; the preview's Play button still plays.
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    const area = e.target.closest?.('[data-uia="previewModal--player_container"]');
    if (!area || e.target.closest('button, a, [role="button"]')) return;
    const more = area.closest('[data-uia^="modal-motion-container-MINI_MODAL"]')?.querySelector('[data-uia="expand-to-detail-button"]');
    if (!more) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    more.click();
  }, true);

  // Leaving a film for the home page draws the home page anew at its top. Keep where each list page was
  // scrolled to, and on coming back from the player scroll there again once its rows are drawn (they come
  // in as the page grows). Netflix keeps the place itself when the title's details are open (?jbv=).
  const KEY = 'sahra.nfScroll';
  const saved = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const isList = () => !location.pathname.startsWith('/watch') && !/[?&]jbv=/.test(location.search)
    && !document.querySelector('[data-uia^="modal-motion-container-DETAIL_MODAL"]');
  let restoring = null, lastPath = location.pathname;
  const stopRestore = () => { clearInterval(restoring); restoring = null; };
  const restore = (y) => {
    stopRestore();
    const until = Date.now() + 8000;
    restoring = setInterval(() => {
      if (!isList() || Date.now() > until) return stopRestore();
      const max = document.documentElement.scrollHeight - innerHeight;
      scrollTo(0, Math.min(y, max));
      if (max >= y && Math.abs(scrollY - y) < 4) stopRestore();
    }, 200);
  };
  // Checked before each scroll is kept: the home page jumps to its top as it comes back, which must not
  // replace the place it is to return to.
  const checkPath = () => {
    const p = location.pathname;
    if (p === lastPath) return;
    const fromPlayer = lastPath.startsWith('/watch');
    lastPath = p;
    const y = saved()[p];
    if (fromPlayer && y > 0 && isList()) restore(y);
  };
  setInterval(checkPath, 250);
  addEventListener('popstate', checkPath);
  addEventListener('scroll', () => {
    checkPath();
    if (!isList() || restoring) return;
    try { sessionStorage.setItem(KEY, JSON.stringify({ ...saved(), [location.pathname]: scrollY })); } catch {}
  }, { passive: true });
  for (const ev of ['wheel', 'keydown', 'touchstart', 'mousedown']) addEventListener(ev, (e) => { if (e.isTrusted) stopRestore(); }, { capture: true, passive: true });
}

// ---------- Streaming platforms: remember the email you sign in with, fill it in next time ----------
// Only on the platforms in the Streaming tab, only the email / phone field, never a password.
const STREAM_SITE = /(^|\.)(netflix\.com|mbc\.net|shahid\.net|osnplus\.com|disneyplus\.com|primevideo\.com|amazon\.com|watchit\.com|yango\.com|apple\.com)$/i;
if (STREAM_SITE.test(location.hostname)) {
  // What is playing (for Continue watching): the page's own title and picture, sent while a video plays.
  const metaOf = (n) => document.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.content || '';
  // The best title the page offers: the player's own (media session), the page's share title, a visible
  // title element (WATCH IT shows the show's name only there), then the tab title. A value that is just the
  // platform's name says nothing, so it is skipped.
  const PLATFORM_NAME = /^\s*(netflix|shahid|شاهد|mbc شاهد|osn\+?|disney\+?|prime video|amazon prime video|watch ?it|yango play|apple tv\+?)\s*$/i;
  const clean = (t) => String(t || '').replace(/\s+/g, ' ').replace(/\s*[|\-–—]\s*(netflix|shahid|شاهد|mbc شاهد|osn\+?|disney\+?|prime video|watch ?it|yango play|apple tv\+?)\s*$/i, '').replace(/\s*[–—-]\s*(watch( online| now)?|مشاهدة( اونلاين| أونلاين)?)\s*$/i, '').trim();
  const PLATFORM_IN = /(netflix|shahid|شاهد|osn\+|disney\+|prime video|watch ?it|yango play|apple tv)/i;
  const useful = (t) => (t = clean(t)) && t.length <= 120 && !PLATFORM_NAME.test(t) ? t : '';
  const pageTitle = () => {
    const ms = navigator.mediaSession?.metadata;
    const shown = [...document.querySelectorAll('[class*="content-title" i], [class*="video-title" i], [class*="player-title" i], [class*="title" i], h1')]
      .find((n) => n.offsetWidth > 0 && useful(n.textContent) && !PLATFORM_IN.test(n.textContent));
    // A title still naming the platform is usually the site's tagline ("WATCH IT: Drama, Movies"): last choice.
    const strong = (t) => (t = useful(t)) && !PLATFORM_IN.test(t) ? t : '';
    // The player often shows the title as a logo picture whose text is the name (Yango Play).
    const logo = [...document.querySelectorAll('img[class*="logo" i][alt], [class*="meta" i] img[alt], [class*="title" i] img[alt]')].find((n) => n.offsetWidth > 0 && strong(n.alt));
    const show = strong(ms?.title) || strong(logo?.alt) || strong(metaOf('og:title')) || strong(shown?.textContent) || strong(document.title)
      || useful(ms?.title) || useful(metaOf('og:title')) || useful(document.title);
    const ep = ms?.title && ms?.album && useful(ms.album) && useful(ms.album) !== useful(ms.title) ? `${useful(ms.album)} · ${useful(ms.title)}` : '';
    return ep || show;
  };
  const pageImage = () => {
    const art = navigator.mediaSession?.metadata?.artwork;
    return (art && art.length ? art[art.length - 1].src : '') || metaOf('og:image') || metaOf('twitter:image') || video?.poster || '';
  };
  // Netflix's watch page names nothing (its tab says "Netflix", there is no media session) and shows the
  // title only while its controls are up: ask its player for the show, the episode and a picture.
  const netflixMeta = () => (/(^|\.)netflix\.com$/i.test(location.hostname) && location.pathname.startsWith('/watch/')
    ? webFrame.executeJavaScript(`(() => { try {
        const pa = netflix.appContext.state.playerApp, vp = pa.getAPI().videoPlayer;
        const ids = vp.getAllPlayerSessionIds(), p = vp.getVideoPlayerBySessionId(ids[ids.length - 1]);
        const vm = pa.getState().videoPlayer.videoMetadata, md = vm[p.getMovieId()] || Object.values(vm)[0];
        const top = md._metadataObject?.video || {}, cur = md.getCurrentVideo?.(), ep = cur?._video || {};
        const pic = (a) => (Array.isArray(a) && a.length ? a[a.length - 1].url : '');
        let title = md.getTitle?.() || top.title || '';
        if (top.type === 'show' && ep.title && ep.title !== title) {
          const s = cur?._season?._season?.seq;
          title += ' · ' + (s ? 'S' + s + ':' : '') + (ep.seq ? 'E' + ep.seq + ' ' : '') + ep.title;
        }
        return { title, image: pic(ep.stills) || pic(top.artwork) || pic(top.boxart) || pic(top.storyart) };
      } catch (e) { return null; } })()`).catch(() => null)
    : Promise.resolve(null));
  const sendMeta = async (force) => {
    if (!video || (video.paused && !force)) return;
    const nf = await netflixMeta();
    const title = nf?.title || pageTitle();
    if (!title || !video) return;
    ipcRenderer.sendToHost('wt-meta', { url: location.href, title, image: nf?.image || pageImage(), duration: Number.isFinite(video.duration) ? video.duration : null });
  };
  // Again a little later: Netflix's player fills in what is playing only after its video has appeared.
  onAttach = () => { for (const ms of [1500, 5000, 10000]) setTimeout(sendMeta, ms); };
  metaNow = () => sendMeta(true);
  setInterval(sendMeta, 20000);
  document.addEventListener('play', () => setTimeout(sendMeta, 1500), true);
  const FIELD = 'input[type="email"], input[autocomplete~="username"], input[autocomplete~="email"], input[name="userLoginId"], input[name*="email" i], input[id*="email" i], input[name*="login" i][type="text"], input[type="tel"][autocomplete~="username"]';
  const field = () => [...document.querySelectorAll(FIELD)].find((n) => n.offsetParent !== null && n.type !== 'password' && n.type !== 'hidden');
  // A sign-in with no email field (a phone number and code, or a password only): remember that this
  // platform was signed in, without any detail.
  const SECRET = 'input[type="password"], input[autocomplete~="one-time-code"], input[name*="otp" i], input[inputmode="numeric"][maxlength="1"], input[inputmode="numeric"][maxlength="4"], input[inputmode="numeric"][maxlength="6"]';
  const remember = () => {
    const f = field();
    if (f && f.value.trim()) return ipcRenderer.send('stream:email', f.value.trim());
    // (No "signed in" from a typed password or code: it may be wrong. The platform's own page tells, below.)
  };
  // Platforms that keep the sign-in in the page's storage, not a cookie (WATCH IT, Shahid, OSN+, Disney+):
  // a saved sign-in token means signed in. Only whether one is there is checked; nothing is read out or kept.
  // The token can sit under any name, inside a saved app state as escaped text, in session storage or in a
  // cookie the page can read, and it can appear only after signing in, so the check keeps running a while.
  if (window.top === window && /(^|\.)(watchit\.com|mbc\.net|shahid\.net|osnplus\.com|disneyplus\.com)$/i.test(location.hostname)) {
    const JWT = /eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}/;
    const NAMED = /\\?"(access_?token|accessToken|auth_?token|authToken|id_?token|idToken|refresh_?token|refreshToken|jwt|token|userToken|sessionToken)\\?"\s*:\s*\\?"[\w.~+/=-]{20,}/i;
    const TOKEN_KEY = /(access|auth|id|refresh|user|session)?[_-]?token|jwt|logged.?in|auth/i;
    const looksSigned = (k, v) => {
      if (!v || v.length < 20 || v === 'null' || v === 'undefined') return false;
      if (JWT.test(v) || NAMED.test(v)) return true;
      return TOKEN_KEY.test(k || '') && /^"?[\w.~+/=-]{24,}"?$/.test(v.trim());
    };
    const scan = (store) => {
      try { for (let i = 0; i < store.length; i++) { const k = store.key(i); if (looksSigned(k, store.getItem(k))) return true; } } catch {}
      return false;
    };
    const cookieSigned = () => { try { return document.cookie.split(/;\s*/).some((c) => { const i = c.indexOf('='); return looksSigned(c.slice(0, i), decodeURIComponent(c.slice(i + 1))); }); } catch { return false; } };
    // These sites leave their token keys in storage after the sign-in has ended (WATCH IT does), so the storage
    // alone says "signed in" for a signed-out person. The page itself tells the truth: a signed-out page shows
    // a "Sign in" button in its header (or is the sign-in page). That decides, both ways, and keeps being checked.
    const LOGIN_TXT = /^\s*(تسجيل\s*(الدخول|دخول)|دخول|سجل\s*دخولك|sign\s*in|log\s*in|login)\s*$/i;
    const signedOutPage = () => {
      if (/(#\/?|\/)(login|signin|sign-in|otp)\b/i.test(location.hash + location.pathname)) return true;
      return [...document.querySelectorAll('button, a, [role="button"]')].some((n) => n.offsetParent !== null && LOGIN_TXT.test(n.textContent || ''));
    };
    const pageDrawn = () => !!document.querySelector('nav, header, [class*="header" i]');
    let last = ''; // what the main process was last told: 'in' or 'out' (nothing yet at first, so a stale "in" is cleared)
    const checkStore = () => {
      if (!pageDrawn()) return; // the app has not drawn yet: no answer either way
      const now = signedOutPage() ? 'out' : (scan(localStorage) || scan(sessionStorage) || cookieSigned()) ? 'in' : 'out';
      if (now === last) return;
      last = now;
      ipcRenderer.send(now === 'in' ? 'stream:signedin' : 'stream:signedout');
    };
    setTimeout(checkStore, 1500);
    setInterval(checkStore, 8000);
    addEventListener('storage', checkStore);
  }
  // Pressing Continue / Sign in, or Enter in the form: the value is what was really used.
  document.addEventListener('submit', remember, true);
  document.addEventListener('click', (e) => { if (e.target.closest?.('button, [role="button"], input[type="submit"]')) remember(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.(FIELD)) remember(); }, true);

  // Fill an empty field with the saved email. Sign-in pages are web apps that draw the form late and may
  // redraw it once they start (clearing it), so try again a few times until it sticks; stop for good
  // as soon as the person types in it themselves.
  let saved, touched = false;
  const tries = new WeakMap();
  document.addEventListener('keydown', (e) => { if (e.isTrusted && e.target.matches?.(FIELD)) touched = true; }, true);
  const fill = () => {
    const f = field();
    if (!f || !saved || touched || f.value) return;
    const n = tries.get(f) || 0;
    if (n >= 6) return;
    tries.set(f, n + 1);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, saved);
    f.dispatchEvent(new Event('input', { bubbles: true }));
    f.dispatchEvent(new Event('change', { bubbles: true }));
  };
  ipcRenderer.invoke('stream:email:get').then((v) => {
    saved = v;
    if (!saved) return;
    let pending = 0;
    const watch = () => { if (!pending) pending = setTimeout(() => { pending = 0; fill(); }, 250); };
    const start = () => {
      fill();
      const mo = new MutationObserver(watch);
      mo.observe(document.documentElement, { childList: true, subtree: true });
      for (const ms of [600, 1500, 3000, 6000]) setTimeout(fill, ms);
      setTimeout(() => mo.disconnect(), 60000); // a sign-in form is drawn within a minute; stop watching after
    };
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start, { once: true }) : start();
  }).catch(() => {});
}

// ---------- Ready sites: cinema mode puts the episode's video alone on the screen ----------
// Asked for by Sahra (wt-cinema) when the person goes full screen on a ready site (renderer/player.js). Each
// frame passes it on to the frames inside it, since the video often sits two players deep: the frame with
// the video pins the video itself, the others pin the biggest frame on their page (the player). Everything
// else on the page is hidden, not removed, so leaving cinema mode puts the page back exactly as it was.
let cinemaOn = false, cinemaStyle = null, cinemaTimer = 0;
const CINEMA_CSS = 'html, body { overflow: hidden !important; background: #000 !important; }'
  + ' body * { visibility: hidden !important; }'
  + ' [data-sahra-cinema], [data-sahra-cinema] * { visibility: visible !important; }'
  + ' [data-sahra-cinema] { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; max-width: none !important; max-height: none !important;'
  + ' margin: 0 !important; padding: 0 !important; border: 0 !important; border-radius: 0 !important; transform: none !important; z-index: 2147483647 !important; background: #000 !important; }'
  + ' video[data-sahra-cinema] { object-fit: contain !important; }'
  + ' [data-sahra-cinema-up] { transform: none !important; filter: none !important; contain: none !important; will-change: auto !important; perspective: none !important; }';
const cinemaArea = (n) => { const b = n.getBoundingClientRect(); return b.width * b.height; };
function cinemaTarget() {
  if (video && video.isConnected && cinemaArea(video) > 0) return video;
  const min = innerWidth * innerHeight * 0.12;
  return [...document.querySelectorAll('iframe')].filter((f) => cinemaArea(f) >= min || f.hasAttribute('data-sahra-cinema'))
    .sort((a, b) => cinemaArea(b) - cinemaArea(a))[0] || null;
}
function cinemaPin() {
  const want = cinemaOn ? cinemaTarget() : null;
  const cur = document.querySelector('[data-sahra-cinema]');
  if (cur && cur !== want) cur.removeAttribute('data-sahra-cinema');
  for (const n of document.querySelectorAll('[data-sahra-cinema-up]')) if (!want || !n.contains(want)) n.removeAttribute('data-sahra-cinema-up');
  if (want && cur !== want) {
    want.setAttribute('data-sahra-cinema', '');
    // A moved or filtered box around it would hold a fixed element inside itself instead of the screen.
    for (let p = want.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none' || /paint|layout|strict|content/.test(cs.contain) || /transform|filter/.test(cs.willChange)) p.setAttribute('data-sahra-cinema-up', '');
    }
  }
  if (cinemaOn && !cinemaStyle) {
    cinemaStyle = document.createElement('style');
    cinemaStyle.textContent = CINEMA_CSS;
    (document.head || document.documentElement).append(cinemaStyle);
  }
  if (!cinemaOn) { cinemaStyle?.remove(); cinemaStyle = null; }
  for (const f of document.querySelectorAll('iframe')) { try { f.contentWindow?.postMessage({ __sahraCinema: cinemaOn }, '*'); } catch {} }
}
function cinemaSet(on) {
  on = !!on;
  if (on === cinemaOn && on) return;
  cinemaOn = on;
  clearInterval(cinemaTimer);
  cinemaPin();
  // The player can redraw itself (another server, the next part): keep the right box pinned meanwhile.
  if (on) cinemaTimer = setInterval(cinemaPin, 1500);
}
ipcRenderer.on('wt-cinema', (_e, on) => cinemaSet(on));
// From the page that holds this frame only, never from a frame inside it or another window.
if (!TOP) addEventListener('message', (e) => { if (e.source === window.parent && e.data && typeof e.data.__sahraCinema === 'boolean') cinemaSet(e.data.__sahraCinema); });

// ---------- Ready sites: arrows on rows that scroll sideways ----------
// A row of posters or channels that scrolls sideways can't be moved with a mouse wheel, and its end can't
// be reached. Each such row gets Sahra's round ‹ › buttons at its sides; each press moves it most of a
// screen. A button shows only while there is more that way. Right-to-left rows are handled. Pages of
// ready sites only (top page). mobile/build-web.js copies this part into the Android page script.
// ---- row arrows start ----
function sahraRowArrows() {
  if (window.__sahraArrows || !document.documentElement) return;
  window.__sahraArrows = true;
  const st = document.createElement('style');
  st.textContent = '.sahra-arw{position:absolute;z-index:30;width:38px;height:38px;margin:0;padding:0;border-radius:50%;'
    + 'border:1px solid rgba(244,238,228,.28);background:rgba(11,11,14,.84);color:#f4eee4;font:700 22px/1 system-ui,sans-serif;'
    + 'display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 2px 12px rgba(0,0,0,.55);transform:translateY(-50%)}'
    + '.sahra-arw:hover{background:#d42d25;border-color:#d42d25}.sahra-arw[hidden]{display:none!important}';
  (document.head || document.documentElement).append(st);
  const rows = new Set();
  const isRow = (el) => {
    if (el.clientWidth < 160 || el.scrollWidth <= el.clientWidth + 24 || el.clientHeight < 40) return false;
    const ox = getComputedStyle(el).overflowX;
    return (ox === 'auto' || ox === 'scroll') && !!el.querySelector('a, img, picture, [style*="background"]');
  };
  const place = (row) => {
    const { el, l, r } = row;
    const host = el.parentElement;
    if (!el.isConnected || !host) { l.remove(); r.remove(); rows.delete(row); return; }
    const max = el.scrollWidth - el.clientWidth, x = Math.abs(el.scrollLeft);
    const rtl = getComputedStyle(el).direction === 'rtl';
    // How far it can still go to the left and to the right (in a right-to-left row the start is on the right).
    const leftMore = rtl ? x < max - 2 : x > 2, rightMore = rtl ? x > 2 : x < max - 2;
    const fits = max <= 2 || el.clientWidth < 160;
    l.hidden = fits || !leftMore;
    r.hidden = fits || !rightMore;
    const top = el.offsetParent === host ? el.offsetTop : el.offsetTop - host.offsetTop;
    const left = el.offsetParent === host ? el.offsetLeft : el.offsetLeft - host.offsetLeft;
    const mid = (top + el.offsetHeight / 2) + 'px';
    l.style.top = r.style.top = mid;
    l.style.left = (left + 6) + 'px';
    r.style.left = (left + el.offsetWidth - 44) + 'px';
  };
  const add = (el) => {
    if ([...rows].some((x) => x.el === el)) return;
    const host = el.parentElement;
    if (!host) return;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const mk = (dir) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sahra-arw';
      b.textContent = dir < 0 ? '‹' : '›';
      b.setAttribute('aria-label', dir < 0 ? 'Left' : 'Right');
      b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        el.scrollBy({ left: dir * Math.max(160, el.clientWidth * 0.8), behavior: 'smooth' });
      });
      for (const ev of ['pointerdown', 'mousedown', 'touchstart']) b.addEventListener(ev, (e) => e.stopPropagation());
      host.append(b);
      return b;
    };
    const row = { el, l: mk(-1), r: mk(1) };
    rows.add(row);
    el.addEventListener('scroll', () => place(row), { passive: true });
    place(row);
  };
  const scan = () => {
    if (!document.body) return;
    for (const el of document.body.querySelectorAll('div, ul, ol, section, nav, main, aside, article')) {
      if (!el.classList.contains('sahra-arw') && isRow(el)) add(el);
    }
    for (const row of [...rows]) place(row);
  };
  let pending = 0;
  const soon = () => { if (!pending) pending = setTimeout(() => { pending = 0; scan(); }, 800); };
  const start = () => {
    scan();
    new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true });
    addEventListener('resize', soon);
    addEventListener('load', soon);
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start, { once: true }) : start();
}
// ---- row arrows end ----
// The ready sites' own pages (keep in step with popup-policy.js READY_SITES).
const READY_SITE_PAGE = /(^|\.)stardima\.com$/i;
if (TOP && READY_SITE_PAGE.test(location.hostname)) sahraRowArrows();

// ---------- Ready sites: Stardima ----------
// The site's own pages, as they are, without its app and Telegram bubbles, its VIP (app) promotion and the
// Google search bar over its own search. On a play page it tells Sahra which episode is on (for Continue
// watching) and lists the page's own episode links (for "Next episode" in cinema mode). Nothing more is read.
if (TOP && /(^|\.)stardima\.com$/i.test(location.hostname)) {
  const NAG = 'a[href*="t.me/"], a[href*="telegram.me"], a[href*="stardima.app"], a[href*="play.google.com"], a[href*="apps.apple.com"], a[href*="/membership"]';
  try { webFrame.insertCSS('.gsc-control-cse, .gsc-control-wrapper-cse, [id^="___gcse"] { display: none !important; } a[href*="/membership"] { display: none !important; }', { cssOrigin: 'user' }); } catch {}
  const hideNags = () => {
    for (const a of document.querySelectorAll(NAG)) {
      // A floating bubble or bar: hide the whole floating box (with its × button). A link in the page's own
      // menu or text: only that link.
      let box = null;
      for (let p = a, i = 0; p && p !== document.body && i < 6; p = p.parentElement, i++) {
        const cs = getComputedStyle(p);
        if (cs.position === 'fixed' || cs.position === 'sticky') { box = p; break; }
      }
      const b = box?.getBoundingClientRect();
      const target = box && b.width < innerWidth * 0.9 && b.height < innerHeight * 0.5 && !box.querySelector('video, iframe') ? box : a;
      if (target.style.getPropertyValue('display') !== 'none') target.style.setProperty('display', 'none', 'important');
    }
  };

  // A film plays at /play/<id>, an episode at /tvshow/<id>/play/<episode>.
  const playPage = () => /^\/((tvshow|movie)\/[^/]+\/)?play(\/|$)/.test(location.pathname);
  const meta = (n) => document.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.content || '';
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').replace(/\s*[|\-–—]\s*(stardima|ستارديما|ستار ديما)[^|]*$/i, '').replace(/^(stardima|ستارديما)\s*[|\-–—]\s*/i, '').trim();
  const showTitle = () => {
    const h = [...document.querySelectorAll('h1, h2')].find((n) => n.offsetWidth > 0 && tidy(n.textContent) && tidy(n.textContent).length <= 100);
    return tidy(meta('og:title')) || tidy(h?.textContent) || tidy(document.title);
  };
  // The page's own links to the episodes of this same show, in its order (by number when each has one).
  const episodes = () => {
    const m = /^\/(tvshow|movie)\/([^/]+)\/play/.exec(location.pathname);
    if (!m) return null;
    if (!/^[\w-]+$/.test(m[2])) return null;
    const re = new RegExp(`^/${m[1]}/${m[2]}/play/[^/?#]+`);
    const seen = new Map();
    for (const a of document.querySelectorAll('a[href]')) {
      let u; try { u = new URL(a.href, location.href); } catch { continue; }
      if (u.origin !== location.origin || !re.test(u.pathname) || seen.has(u.pathname)) continue;
      const label = String(a.textContent || a.title || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      const digits = label.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660));
      const n = +((/(\d+)(?!.*\d)/.exec(digits) || [])[1]) || 0;
      seen.set(u.pathname, { href: u.origin + u.pathname, label, n });
    }
    let list = [...seen.values()];
    if (list.length < 2) return null;
    if (list.every((x) => x.n > 0) && new Set(list.map((x) => x.n)).size === list.length) list.sort((a, b) => a.n - b.n);
    list = list.slice(0, 400);
    return { list, cur: list.findIndex((x) => new URL(x.href).pathname === location.pathname), title: showTitle() };
  };
  let lastEps = '';
  const report = () => {
    hideNags();
    if (!playPage()) return;
    const e = episodes();
    const sig = e ? JSON.stringify([e.cur, e.list.length, e.list[0]?.href]) : '';
    if (sig !== lastEps) { lastEps = sig; ipcRenderer.sendToHost('wt-eps', e || { list: [] }); }
    const show = showTitle(), ep = e && e.cur >= 0 ? e.list[e.cur].label : '';
    const title = ep && show && !show.includes(ep) ? `${show} · ${ep}` : show;
    // The video plays in a frame from another site: its length comes from there (renderer/app.js saveProgress).
    if (title) ipcRenderer.sendToHost('wt-meta', { url: location.origin + location.pathname, title, image: meta('og:image') || meta('twitter:image') || '', duration: null });
  };
  const start = () => {
    report();
    let pending = 0;
    new MutationObserver(() => { if (!pending) pending = setTimeout(() => { pending = 0; hideNags(); }, 300); }).observe(document.documentElement, { childList: true, subtree: true });
    setInterval(report, 5000);
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start, { once: true }) : start();
}

// ---------- YouTube's embedded player (Sahra's YouTube video page and Shorts) ----------
// Speed, quality and captions through the player's own functions, and a swipe or a wheel turn over a Short
// for the next or previous one. Only on youtube.com/embed pages.
if (TOP && /(^|\.)youtube(-nocookie)?\.com$/i.test(location.hostname) && /^\/embed\//.test(location.pathname)) {
  const ytOp = (op, val) => webFrame.executeJavaScript(`(${sahraYtOp})(${JSON.stringify(op)}, ${JSON.stringify(val ?? null)})`).catch(() => null);
  ipcRenderer.on('yt-do', async (_e, { op, val } = {}) => {
    const r = await ytOp(op, val);
    if (op === 'cc' || op === 'quality') { await new Promise((ok) => setTimeout(ok, 700)); ipcRenderer.sendToHost('wt-yt', await ytOp('info')); }
    else ipcRenderer.sendToHost('wt-yt', r);
  });
  sahraSwipes((dir) => ipcRenderer.sendToHost('wt-swipe', { dir }));
  // Before YouTube's player starts: only H.264 video (see sahraH264). executeInMainWorld runs at once; the
  // older way may run a moment later, still well before the player picks its video.
  try { contextBridge.executeInMainWorld({ func: sahraH264 }); } catch { webFrame.executeJavaScript(`(${sahraH264})()`).catch(() => {}); }
  sahraYtWatch((ch, d) => ipcRenderer.sendToHost(ch, d), () => ytOp('stats'), () => adNow);
  sahraYtLoading(() => adNow);
  // YouTube's own ads in the embed: muted, fast-forwarded and skipped as soon as YouTube offers Skip. Sahra
  // does not block YouTube's requests (that makes YouTube stop the video after about a minute), so this is
  // how ads stay out of the way.
  // YouTube often starts the video for a moment and only then shows the ad before it, and after the ad the
  // video starts over: a song is heard for a second, goes quiet and starts again. So the sound waits at the
  // start until YouTube's own answer says no ad comes first (or the ad is over); a moment that played
  // quietly meanwhile is played again.
  const hold = sahraAdHold((op) => ytOp(op), () => { suppressUntil = Date.now() + 1000; });
  let was = null;
  setInterval(() => {
    const p = document.getElementById('movie_player');
    const on = !!p && (p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting'));
    const v = p && p.querySelector('video');
    if (!on) hold.tick(v);
    if (on && v) {
      if (!adNow) { adNow = true; was = { muted: v.muted && !hold.on, rate: v.playbackRate }; }
      if (!v.muted) v.muted = true;
      try { if (v.playbackRate < 16) v.playbackRate = 16; } catch {}
      for (const b of p.querySelectorAll('.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, button[class*="skip-ad"], .ytp-ad-overlay-close-button')) b.click();
    } else if (adNow) {
      adNow = false;
      if (v) { if (was && !was.muted) v.muted = false; v.playbackRate = was && was.rate <= 4 ? was.rate : 1; }
      hold.done(); // the ad was the one before the video: the video starts from its beginning now
      was = null;
      if (video) ipcRenderer.sendToHost('wt-video', { event: video.paused ? 'pause' : 'play', time: video.currentTime, paused: video.paused, rate: video.playbackRate, duration: video.duration, ...where() });
    }
  }, 250);
}
} // not a robot-check frame
/** The sound at the start of a YouTube embed waits until it is known that no ad plays first.
 *  ask('preroll') answers true (an ad comes first), false (none) or null (not known yet). tick(v) runs four
 *  times a second while no ad shows; done() is called when an ad ends; quiet() before a seek of its own,
 *  so the app is not told the person moved the video. */
function sahraAdHold(ask, quiet = () => {}) {
  const h = { on: true, t0: Date.now(), start: -1, asking: false, v: null };
  const release = (back) => {
    if (!h.on) return;
    h.on = false;
    const v = h.v;
    if (!v) return;
    // What played quietly is played again, unless the app moved the video on its own (Continue watching).
    if (back && h.start >= 0 && v.currentTime - h.start > 0.3 && v.currentTime - h.start < 6) { quiet(); try { v.currentTime = h.start; } catch (e) {} }
    v.muted = false;
  };
  return {
    get on() { return h.on; },
    tick(v) {
      if (!h.on || !v) return;
      h.v = v;
      if (h.start < 0 && v.readyState > 0) h.start = v.currentTime;
      if (!v.muted) v.muted = true;
      if (Date.now() - h.t0 > 4000) return release(true);
      if (h.asking) return;
      h.asking = true;
      Promise.resolve(ask('preroll')).catch(() => null).then((r) => { h.asking = false; if (r === false) release(true); });
    },
    done() { if (h.on) { h.start = -1; release(false); } },
  };
}
/** Runs in the embed page itself (its own world): reads and sets the player's speed, quality and captions. */
function sahraYtOp(op, val) {
  const p = document.getElementById('movie_player');
  if (!p || typeof p.getPlayerState !== 'function') return null;
  if (op === 'stats') { try { const st = p.getStatsForNerds(); return { codecs: st.codecs || '', res: st.resolution || '' }; } catch (e) { return null; } }
  if (op === 'preroll') {
    // true: YouTube plans an ad before the video; false: none; null: the video's details are not in yet.
    try { const r = p.getPlayerResponse && p.getPlayerResponse(); if (!r || !r.videoDetails) return null; return JSON.stringify(r.adPlacements || []).includes('AD_PLACEMENT_KIND_START'); } catch (e) { return null; }
  }
  try {
    if (op === 'rate') p.setPlaybackRate(Number(val) || 1);
    if (op === 'quality' && val) { p.setPlaybackQualityRange(val, val); try { p.setPlaybackQuality(val); } catch (e) {} }
    if (op === 'cc') {
      if (val === 'off') { p.setOption('captions', 'track', {}); try { p.unloadModule('captions'); } catch (e) {} }
      else if (val) { p.loadModule('captions'); p.setOption('captions', 'track', { languageCode: val }); }
    }
    if (op === 'ccload') { p.loadModule('captions'); }
  } catch (e) {}
  const opt = (a, b) => { try { return p.getOption(a, b); } catch (e) { return null; } };
  const tl = opt('captions', 'tracklist') || [];
  const cur = opt('captions', 'track') || {};
  return {
    rate: p.getPlaybackRate ? p.getPlaybackRate() : 1,
    rates: p.getAvailablePlaybackRates ? p.getAvailablePlaybackRates() : [],
    quality: p.getPlaybackQuality ? p.getPlaybackQuality() : '',
    qualities: p.getAvailableQualityLevels ? p.getAvailableQualityLevels() : [],
    tracks: tl.map((t) => ({ code: t.languageCode, name: t.displayName || t.languageName || t.languageCode, auto: t.kind === 'asr' })),
    cc: cur.languageCode || '',
  };
}
/** A swipe up or down (finger) or a wheel turn over the page: dir 1 is the next Short, -1 the one before. */
function sahraSwipes(send) {
  let y0 = null, t0 = 0, wheelAt = 0, acc = 0;
  addEventListener('touchstart', (e) => { if (e.touches.length === 1) { y0 = e.touches[0].clientY; t0 = Date.now(); } }, { capture: true, passive: true });
  addEventListener('touchend', (e) => {
    if (y0 == null) return;
    const dy = (e.changedTouches[0] || {}).clientY - y0;
    y0 = null;
    if (Math.abs(dy) > 60 && Date.now() - t0 < 900) send(dy < 0 ? 1 : -1);
  }, { capture: true, passive: true });
  addEventListener('wheel', (e) => {
    const now = Date.now();
    if (now - wheelAt > 700) acc = 0;
    acc += e.deltaY;
    if (Math.abs(acc) > 60 && now - wheelAt > 700) { wheelAt = now; send(acc > 0 ? 1 : -1); acc = 0; }
  }, { capture: true, passive: true });
}
/** YouTube is told that only H.264 video plays here. On some PCs the graphics card fails on YouTube's AV1 or
 *  VP9 video once it moves to a sharper picture (often within the first minute), and the video goes black
 *  and stops. H.264 plays on every card; YouTube still offers it up to 1080p. Runs in the page's own world. */
function sahraH264() {
  if (window.__sahraH264) return;
  window.__sahraH264 = true;
  const bad = /av01|av1|vp0?9|vp8/i;
  for (const MS of [window.MediaSource, window.ManagedMediaSource, window.WebKitMediaSource]) {
    if (!MS || !MS.isTypeSupported) continue;
    const ok = MS.isTypeSupported.bind(MS);
    try { MS.isTypeSupported = (t) => (bad.test(String(t)) ? false : ok(t)); } catch (e) {}
  }
  const cpt = HTMLMediaElement.prototype.canPlayType;
  HTMLMediaElement.prototype.canPlayType = function (t) { return bad.test(String(t)) ? '' : cpt.call(this, t); };
  const mc = navigator.mediaCapabilities;
  if (mc && mc.decodingInfo) {
    const di = mc.decodingInfo.bind(mc);
    try { mc.decodingInfo = (c) => (bad.test(String((c && c.video && c.video.contentType) || '')) ? Promise.resolve({ supported: false, smooth: false, powerEfficient: false }) : di(c)); } catch (e) {}
  }
}
/** While a video on Sahra's YouTube page gets ready: its own picture, dimmed, with a turning ring and "Loading".
 *  It leaves once the video moves (its first picture is often black; an ad does not count), when YouTube shows an error or waits for a
 *  press, and after 20 seconds at most. Only on the pages Sahra shows (hl=…), not on the music player's. */
function sahraYtLoading(isAd) {
  const q = new URLSearchParams(location.search), hl = q.get('hl');
  const id = (/^\/embed\/([\w-]{6,})/.exec(location.pathname) || [])[1];
  if (!hl || !id) return;
  const box = document.createElement('div'), pic = document.createElement('div'), mid = document.createElement('div');
  const ring = document.createElement('div'), txt = document.createElement('div');
  const css = (n, o) => Object.assign(n.style, o);
  box.id = 'sahra-loading';
  box.dir = hl === 'ar' ? 'rtl' : 'ltr';
  css(box, { position: 'fixed', inset: '0', zIndex: '2147483000', background: '#0b0b0e', overflow: 'hidden', pointerEvents: 'none', display: 'grid', placeItems: 'center', transition: 'opacity .25s ease-out' });
  css(pic, { position: 'absolute', inset: '-24px', background: `center / cover no-repeat url("https://i.ytimg.com/vi/${id}/hqdefault.jpg")`, filter: 'blur(14px) brightness(.42)' });
  css(mid, { position: 'relative', display: 'grid', justifyItems: 'center', gap: '16px' });
  css(ring, { width: '44px', height: '44px', boxSizing: 'border-box', borderRadius: '50%', border: '3px solid rgba(255,255,255,.24)', borderTopColor: '#fff' });
  css(txt, { color: '#fff', font: '600 16px/1.5 Roboto, "Segoe UI", system-ui, sans-serif' });
  txt.textContent = hl === 'ar' ? 'الفيديو بيحمّل…' : 'Loading video…';
  mid.append(ring, txt);
  box.append(pic, mid);
  const put = () => { if (!document.documentElement) return false; document.documentElement.append(box); return true; };
  if (!put()) { const mo = new MutationObserver(() => { if (put()) mo.disconnect(); }); mo.observe(document, { childList: true }); }
  try { ring.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 900, iterations: Infinity }); } catch (e) {}
  const t0 = Date.now();
  let seen = null, gone = false, idle = 0;
  const leave = () => {
    if (gone) return;
    gone = true;
    clearInterval(tm);
    box.style.opacity = '0';
    setTimeout(() => box.remove(), 300);
  };
  const tm = setInterval(() => {
    const p = document.getElementById('movie_player'), v = p && p.querySelector('video');
    if (v && v !== seen && !isAd()) {
      seen = v;
      if (v.requestVideoFrameCallback) {
        let first = null;
        const frame = (_now, m) => {
          if (isAd()) first = null;
          else if (first === null) first = m.mediaTime;
          else if (Math.abs(m.mediaTime - first) > 0.15) return leave();
          if (!gone) v.requestVideoFrameCallback(frame);
        };
        v.requestVideoFrameCallback(frame);
      }
    }
    if (v && !v.requestVideoFrameCallback && !isAd() && v.readyState > 2 && !v.paused) leave();
    const err = document.querySelector('.ytp-error');
    if (err && err.offsetWidth > 0) leave();
    // Not started and nothing on its way: YouTube waits for a press on its own play button.
    idle = p && /\b(unstarted|cued|paused)-mode\b/.test(p.className) && v && v.paused ? idle + 1 : 0;
    if (idle > 20 || Date.now() - t0 > 20000) leave();
  }, 200);
}
/** Watches YouTube's player in the embed. Each change of its state goes to the app's log ('wt-ylog'), and a
 *  video that stopped by itself (an error, a black frozen picture, no progress, a player that reset) is
 *  reported once ('wt-stuck') so the app can start it again at the same minute. isAd() tells while an ad shows. */
function sahraYtWatch(send, stats, isAd) {
  const modeOf = (p) => (String(p.className).match(/\b(playing|paused|buffering|unstarted|ended|cued)-mode\b/) || [])[1] || '';
  const m = { mode: '', err: '', played: false, t: 0, good: 0, still: 0, frames: -1, same: 0, bad: '', badN: 0, sent: 0, dn: 0, d0: 0, t0: -1, dSent: 0 };
  setInterval(() => {
    const p = document.getElementById('movie_player');
    if (!p) return;
    const v = p.querySelector('video');
    const mode = modeOf(p);
    const e = p.querySelector('.ytp-error');
    const err = e && e.offsetWidth > 0 && e.offsetHeight > 0 ? (e.innerText || 'error').replace(/\s+/g, ' ').trim().slice(0, 120) : '';
    if (mode !== m.mode || err !== m.err) {
      m.mode = mode; m.err = err;
      send('wt-ylog', { mode, err, time: v ? Math.round(v.currentTime) : -1, ad: isAd(), shown: document.visibilityState });
    }
    if (!v || isAd()) { m.badN = 0; return; }
    if (!v.paused && v.currentTime > 1) m.played = true;
    let bad = '';
    if (m.played) {
      if (v.error) bad = 'error ' + v.error.code;
      else if (err) bad = 'yt-error';
      else if (mode === 'unstarted') bad = 'reset';
      else if (!v.paused && !v.ended) {
        m.still = Math.abs(v.currentTime - m.t) < 0.05 ? m.still + 1 : 0;
        if (m.still >= 15) bad = 'stall';
        const q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality().totalVideoFrames : -1;
        if (document.visibilityState === 'visible' && q >= 0 && q === m.frames && v.currentTime - m.t > 0.5) m.same++; else m.same = 0;
        m.frames = q;
        if (m.same >= 5) bad = 'frozen';
      }
    }
    // Smoothness: every 10 seconds of play, the share of frames the browser dropped. Many dropped frames
    // (a stutter the person sees) go to the problem log with the codec, the picture size and the view's size.
    if (!v.paused && !v.ended && document.visibilityState === 'visible' && v.getVideoPlaybackQuality) {
      const q = v.getVideoPlaybackQuality();
      if (++m.dn >= 10) {
        const dd = q.droppedVideoFrames - m.d0, tt = q.totalVideoFrames - m.t0;
        if (m.t0 >= 0 && tt > 60 && dd / tt > 0.08 && Date.now() - m.dSent > 60000) {
          m.dSent = Date.now();
          Promise.resolve(stats()).catch(() => null).then((s) => send('wt-ylog', { mode: 'drops', err: `${dd}/${tt} ${(s && s.codecs) || ''} ${(s && s.res) || ''} ${v.videoWidth}x${v.videoHeight} in ${innerWidth}x${innerHeight} x${devicePixelRatio}`, time: Math.round(v.currentTime), ad: false, shown: document.visibilityState }));
        }
        m.dn = 0; m.d0 = q.droppedVideoFrames; m.t0 = q.totalVideoFrames;
      }
    } else { m.dn = 0; m.t0 = -1; }
    if (!v.paused && Math.abs(v.currentTime - m.t) >= 0.05) m.good = v.currentTime;
    m.t = v.currentTime;
    m.badN = bad && bad === m.bad ? m.badN + 1 : (bad ? 1 : 0);
    m.bad = bad;
    // A short hiccup is YouTube's own to fix; three seconds of the same trouble (fifteen of no progress) is not.
    if (bad && m.badN >= 3 && Date.now() - m.sent > 30000) {
      m.sent = Date.now(); m.played = false; m.badN = 0; m.still = 0; m.same = 0;
      Promise.resolve(stats()).catch(() => null).then((s) => send('wt-stuck', {
        why: bad, time: Math.round(m.good), err, mode,
        codec: (s && s.codecs) || '', res: (s && s.res) || '', vw: v.videoWidth, vh: v.videoHeight,
      }));
    }
  }, 1000);
}
