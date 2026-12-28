// Android: runs inside every website view (YouTube, Netflix, any site, Music's YouTube player).
// The same job as webview-preload.js on the desktop: find the main <video>, report play/pause/seek
// to Sahra and apply what the room says. Talks to Sahra through the native SahraHost bridge.
(() => {
  if (window.__sahraInjected || window.top !== window) return;
  window.__sahraInjected = true;
  const host = window.SahraHost;
  if (!host) return;

  // Protected video (Widevine) as a computer page asks for it: Android's web view refuses some settings a
  // desktop Chrome accepts (no device identifier, software-only robustness levels). When Android says no,
  // ask again without those settings so the platform's player can start. Every request is noted in
  // window.__sahraEme for debugging.
  const eme = navigator.requestMediaKeySystemAccess && navigator.requestMediaKeySystemAccess.bind(navigator);
  if (eme) {
    window.__sahraEme = [];
    const relax = (configs) => configs.map((c) => {
      const r = { ...c };
      if (r.distinctiveIdentifier === 'not-allowed') r.distinctiveIdentifier = 'optional';
      if (r.persistentState === 'not-allowed') r.persistentState = 'optional';
      const strip = (caps) => (caps || []).map((x) => ({ ...x, robustness: /^HW_SECURE/.test(x.robustness || '') ? x.robustness : '' }));
      if (r.videoCapabilities) r.videoCapabilities = strip(r.videoCapabilities);
      if (r.audioCapabilities) r.audioCapabilities = strip(r.audioCapabilities);
      return r;
    });
    navigator.requestMediaKeySystemAccess = async (ks, configs) => {
      const note = { ks, configs: JSON.stringify(configs).slice(0, 1500) };
      window.__sahraEme.push(note);
      try { const a = await eme(ks, configs); note.ok = 'as asked'; return a; }
      catch (e) {
        note.first = e.name;
        if (!/widevine/i.test(ks)) throw e;
        const a = await eme(ks, relax(configs)).catch((e2) => { note.second = e2.name; throw e; });
        note.ok = 'relaxed';
        return a;
      }
    };
  }
  const sendToHost = (channel, data) => { try { host.post(channel, JSON.stringify(data)); } catch (e) {} };
  // YouTube's embedded player (Sahra's YouTube video page and Shorts): speed, quality, captions, and swipes.
  const YT_EMBED = /(^|\.)youtube(-nocookie)?\.com$/i.test(location.hostname) && /^\/embed\//.test(location.pathname);
  if (YT_EMBED) sahraSwipes((dir) => sendToHost('wt-swipe', { dir }));
  if (YT_EMBED) {
    sahraH264(); // runs at the page's start: only H.264 video (see sahraH264)
    sahraYtWatch(sendToHost, () => sahraYtOp('stats'), () => adNow);
    sahraYtLoading(() => adNow);
  }

  let video = null;
  let suppressUntil = 0;
  let metaNow = () => {}; // streaming platforms: report the episode now (asked before "Play video only")
  // The browser's own seek, kept from before the page runs: some players (WATCH IT on tablets) put their own
  // currentTime on the video element that ignores outside jumps.
  const nativeSeek = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime').set;
  const seekTo = (v, t) => nativeSeek.call(v, t);

  function pickVideo() {
    const vids = [...document.querySelectorAll('video')].filter((v) => v.offsetWidth > 0 || v.readyState > 0);
    if (!vids.length) return null;
    return vids.sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0];
  }

  // YouTube's embed plays its ads in the same video element: muted, fast-forwarded and skipped as soon as
  // YouTube offers Skip (as in webview-preload.js), and nothing is reported while one shows.
  let adNow = false;
  if (YT_EMBED) {
    // The sound waits at the start until no ad comes first (see sahraAdHold in webview-preload.js).
    const hold = sahraAdHold((op) => sahraYtOp(op), () => { suppressUntil = Date.now() + 1000; });
    let was = null;
    setInterval(() => {
      const p = document.getElementById('movie_player');
      const on = !!p && (p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting'));
      const v = p && p.querySelector('video');
      if (!on) hold.tick(v);
      if (on && v) {
        if (!adNow) { adNow = true; was = { muted: v.muted && !hold.on, rate: v.playbackRate }; }
        if (!v.muted) v.muted = true;
        try { if (v.playbackRate < 16) v.playbackRate = 16; } catch (e) {}
        for (const b of p.querySelectorAll('.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, button[class*="skip-ad"], .ytp-ad-overlay-close-button')) b.click();
      } else if (adNow) {
        adNow = false;
        if (v) { if (was && !was.muted) v.muted = false; v.playbackRate = was && was.rate <= 4 ? was.rate : 1; }
        hold.done();
        was = null;
        if (video) sendToHost('wt-video', { event: video.paused ? 'pause' : 'play', time: video.currentTime, paused: video.paused, rate: video.playbackRate, duration: video.duration });
      }
    }, 250);
  }

  function report(event) {
    if (!video || Date.now() < suppressUntil || adNow) return;
    sendToHost('wt-video', { event, time: video.currentTime, paused: video.paused, rate: video.playbackRate, live: !Number.isFinite(video.duration), duration: video.duration });
  }

  const handlers = {
    play: () => report('play'),
    pause: () => report('pause'),
    seeked: () => report('seek'),
    ended: () => sendToHost('wt-video', { event: 'ended', time: video.currentTime, paused: true }),
  };

  function attach(v) {
    if (v === video) return;
    if (video) for (const [ev, fn] of Object.entries(handlers)) video.removeEventListener(ev, fn);
    video = v;
    if (!video) return;
    for (const [ev, fn] of Object.entries(handlers)) video.addEventListener(ev, fn);
    sendToHost('wt-video', { event: 'attached', time: video.currentTime, paused: video.paused });
  }

  setInterval(() => attach(pickVideo()), 1000);

  // Streaming platforms: what is playing (title, picture, page), for Continue watching. Same as the desktop.
  if (/(^|\.)(netflix\.com|mbc\.net|shahid\.net|osnplus\.com|disneyplus\.com|primevideo\.com|amazon\.com|watchit\.com|yango\.com|apple\.com)$/i.test(location.hostname)) {
    const metaOf = (n) => (document.querySelector(`meta[property="${n}"], meta[name="${n}"]`) || {}).content || '';
    const NAME = /^\s*(netflix|shahid|شاهد|mbc شاهد|osn\+?|disney\+?|prime video|amazon prime video|watch ?it|yango play|apple tv\+?)\s*$/i;
    const clean = (t) => String(t || '').replace(/\s+/g, ' ').replace(/\s*[|\-–—]\s*(netflix|shahid|شاهد|mbc شاهد|osn\+?|disney\+?|prime video|watch ?it|yango play|apple tv\+?)\s*$/i, '').replace(/\s*[–—-]\s*(watch( online| now)?|مشاهدة( اونلاين| أونلاين)?)\s*$/i, '').trim();
    const PLATFORM_IN = /(netflix|shahid|شاهد|osn\+|disney\+|prime video|watch ?it|yango play|apple tv)/i;
    const strong = (t) => (t = useful(t)) && !PLATFORM_IN.test(t) ? t : '';
    const useful = (t) => (t = clean(t)) && t.length <= 120 && !NAME.test(t) ? t : '';
    const sendMeta = (force) => {
      if (!video || (video.paused && !force)) return;
      const ms = navigator.mediaSession && navigator.mediaSession.metadata;
      const shown = [...document.querySelectorAll('[class*="content-title" i], [class*="video-title" i], [class*="player-title" i], [class*="title" i], h1')].find((n) => n.offsetWidth > 0 && useful(n.textContent) && !PLATFORM_IN.test(n.textContent));
      const logo = [...document.querySelectorAll('img[class*="logo" i][alt], [class*="meta" i] img[alt], [class*="title" i] img[alt]')].find((n) => n.offsetWidth > 0 && strong(n.alt));
      const title = strong(ms && ms.title) || strong(logo && logo.alt) || strong(metaOf('og:title')) || strong(shown && shown.textContent) || strong(document.title)
        || useful(ms && ms.title) || useful(metaOf('og:title')) || useful(document.title);
      if (!title) return;
      const art = ms && ms.artwork && ms.artwork.length ? ms.artwork[ms.artwork.length - 1].src : '';
      sendToHost('wt-meta', { url: location.href, title, image: art || metaOf('og:image') || metaOf('twitter:image') || video.poster || '', duration: Number.isFinite(video.duration) ? video.duration : null });
    };
    setInterval(sendMeta, 20000);
    document.addEventListener('play', () => setTimeout(sendMeta, 1500), true);
    metaNow = () => sendMeta(true);
  }
  setInterval(() => {
    if (video && !adNow) sendToHost('wt-state', { time: video.currentTime, paused: video.paused, rate: video.playbackRate, duration: video.duration, protected: !!video.mediaKeys });
  }, 500);

  // Voice ducking (as in webview-preload.js): the video plays at the person's level × factor; a change the
  // site makes itself becomes the new level.
  const nativeVol = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
  const duck = { f: 1, level: 1, el: null, wrote: -1, timer: null };
  const duckWrite = (v) => {
    const cur = nativeVol.get.call(v);
    if (duck.el !== v || Math.abs(cur - duck.wrote) > 0.004) { duck.el = v; duck.level = cur; }
    const want = Math.max(0, Math.min(1, duck.level * duck.f));
    if (cur !== want) nativeVol.set.call(v, want);
    duck.wrote = nativeVol.get.call(v);
  };
  const duckTo = (f, sec) => {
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
  };
  setInterval(() => { if (video && duck.f < 1) duckWrite(video); }, 500);

  window.__sahraRecv = async (channel, cmd) => {
    if (channel === 'wt-do' && cmd && cmd.op === 'duck') return duckTo(cmd.val ? cmd.val.f : 1, cmd.val && cmd.val.sec);
    // The music player's own volume (as webview-preload.js): the new level, with ducking still on top.
    if (channel === 'wt-do' && cmd && cmd.op === 'volume') {
      if (!video) return;
      duck.el = video; duck.level = Math.max(0, Math.min(1, Number(cmd.val))); duck.wrote = nativeVol.get.call(video);
      const want = Math.max(0, Math.min(1, duck.level * duck.f));
      nativeVol.set.call(video, want); duck.wrote = nativeVol.get.call(video);
      return;
    }
    // Pressed in Sahra itself (a chapter, the small player's button): as the person's own press, so it is
    // reported and the room follows (as doUser in webview-preload.js).
    if (channel === 'wt-do' && cmd && YT_EMBED) {
      const v = video;
      if (!v || adNow) return;
      try {
        if (cmd.op === 'play') await v.play();
        else if (cmd.op === 'pause') v.pause();
        else if (cmd.op === 'seek') seekTo(v, Math.max(0, Math.min(Number(cmd.val) || 0, (v.duration || 0) - 0.5)));
        else if (cmd.op === 'muted') v.muted = !!cmd.val;
        else if (cmd.op === 'rate') v.playbackRate = Number(cmd.val) || 1;
      } catch (e) { /* the player is busy */ }
      return;
    }
    if (channel === 'yt-do' && cmd && YT_EMBED) {
      const r = sahraYtOp(cmd.op, cmd.val);
      if (cmd.op === 'cc' || cmd.op === 'quality') { await new Promise((ok) => setTimeout(ok, 700)); return sendToHost('wt-yt', sahraYtOp('info')); }
      return sendToHost('wt-yt', r);
    }
    if (channel === 'wt-cmd' && cmd && cmd.action === 'meta') return metaNow();
    if (channel !== 'wt-cmd' || !video || !cmd) return;
    suppressUntil = Date.now() + 700;
    try {
      if (cmd.action === 'seek' && !cmd.customSeek) seekTo(video, cmd.time);
      if (cmd.action === 'play' || (cmd.paused === false && video.paused)) await video.play();
      if (cmd.action === 'pause' || (cmd.paused === true && !video.paused)) video.pause();
    } catch (e) { /* autoplay blocked or player busy */ }
  };
})();

// Streaming platforms: tell Sahra this platform is signed in, for the mark on its tile (as webview-preload.js
// does on the desktop). An email typed to sign in is kept on this device; a sign-in by phone, code or Google
// is kept as "signed in" only. Platforms that keep the sign-in in the page's storage are checked for a token,
// only whether one is there.
(() => {
  if (window.__sahraSignIn || window.top !== window || !window.SahraHost) return;
  if (!/(^|\.)(netflix\.com|mbc\.net|shahid\.net|osnplus\.com|disneyplus\.com|primevideo\.com|amazon\.com|watchit\.com|yango\.com|apple\.com)$/i.test(location.hostname)) return;
  window.__sahraSignIn = true;
  const post = (channel, v) => { try { window.SahraHost.post(channel, v === undefined ? '' : JSON.stringify(v)); } catch {} };
  const FIELD = 'input[type="email"], input[autocomplete~="username"], input[autocomplete~="email"], input[name="userLoginId"], input[name*="email" i], input[id*="email" i], input[name*="login" i][type="text"], input[type="tel"][autocomplete~="username"]';
  const SECRET = 'input[type="password"], input[autocomplete~="one-time-code"], input[name*="otp" i], input[inputmode="numeric"][maxlength="1"], input[inputmode="numeric"][maxlength="4"], input[inputmode="numeric"][maxlength="6"]';
  const field = () => [...document.querySelectorAll(FIELD)].find((n) => n.offsetParent !== null && n.type !== 'password' && n.type !== 'hidden');
  const remember = () => {
    const f = field();
    if (f && f.value.trim()) return post('stream:email', f.value.trim());
    const sec = [...document.querySelectorAll(SECRET)].find((n) => n.offsetParent !== null && n.value);
    if (sec) post('stream:signedin');
  };
  document.addEventListener('submit', remember, true);
  document.addEventListener('click', (e) => { if (e.target.closest?.('button, [role="button"], input[type="submit"]')) remember(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.(FIELD)) remember(); }, true);
  if (/(^|\.)(watchit\.com|mbc\.net|shahid\.net|osnplus\.com|disneyplus\.com)$/i.test(location.hostname)) {
    const JWT = /eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}/;
    const NAMED = /\\?"(access_?token|accessToken|auth_?token|authToken|id_?token|idToken|refresh_?token|refreshToken|jwt|token|userToken|sessionToken)\\?"\s*:\s*\\?"[\w.~+/=-]{20,}/i;
    const TOKEN_KEY = /(access|auth|id|refresh|user|session)?[_-]?token|jwt|logged.?in|auth/i;
    const looksSigned = (k, v) => {
      if (!v || v.length < 20 || v === 'null' || v === 'undefined') return false;
      if (JWT.test(v) || NAMED.test(v)) return true;
      return TOKEN_KEY.test(k || '') && /^"?[\w.~+/=-]{24,}"?$/.test(v.trim());
    };
    let told = false;
    const scan = (store) => { try { for (let i = 0; i < store.length; i++) { const k = store.key(i); if (looksSigned(k, store.getItem(k))) return true; } } catch {} return false; };
    const cookieSigned = () => { try { return document.cookie.split(/;\s*/).some((c) => { const i = c.indexOf('='); return looksSigned(c.slice(0, i), decodeURIComponent(c.slice(i + 1))); }); } catch { return false; } };
    const check = () => { if (!told && (scan(localStorage) || scan(sessionStorage) || cookieSigned())) { told = true; post('stream:signedin'); } };
    setTimeout(check, 1500);
    const every = setInterval(() => { check(); if (told) clearInterval(every); }, 8000);
    setTimeout(() => clearInterval(every), 10 * 60e3);
    addEventListener('storage', check);
  }
})();

/** Runs in the embed page itself (its own world): reads and sets the player's speed, quality and captions. */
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

// Stardima (Any link > Ready sites): its app and Telegram bubbles, which cover the episode list on a phone,
// its VIP (app) promotion and the Google bar over its own search stay out of sight, as on the desktop
// (webview-preload.js). Nothing else on the site changes.
(() => {
  if (window.__sahraStardima || window.top !== window || !/(^|\.)stardima\.com$/i.test(location.hostname)) return;
  window.__sahraStardima = true;
  const NAG = 'a[href*="t.me/"], a[href*="telegram.me"], a[href*="stardima.app"], a[href*="play.google.com"], a[href*="apps.apple.com"], a[href*="/membership"]';
  const hide = () => {
    if (!document.getElementById('sahra-stardima')) {
      const st = document.createElement('style');
      st.id = 'sahra-stardima';
      st.textContent = '.gsc-control-cse, .gsc-control-wrapper-cse, [id^="___gcse"], a[href*="/membership"] { display: none !important; }';
      (document.head || document.documentElement).append(st);
    }
    for (const a of document.querySelectorAll(NAG)) {
      let box = null;
      for (let p = a, i = 0; p && p !== document.body && i < 6; p = p.parentElement, i++) {
        const cs = getComputedStyle(p);
        if (cs.position === 'fixed' || cs.position === 'sticky') { box = p; break; }
      }
      const b = box && box.getBoundingClientRect();
      const target = box && b.width < innerWidth * 0.9 && b.height < innerHeight * 0.5 && !box.querySelector('video, iframe') ? box : a;
      target.style.setProperty('display', 'none', 'important');
    }
  };
  const start = () => {
    hide();
    let pending = 0;
    new MutationObserver(() => { if (!pending) pending = setTimeout(() => { pending = 0; hide(); }, 300); }).observe(document.documentElement, { childList: true, subtree: true });
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start, { once: true }) : start();
})();
