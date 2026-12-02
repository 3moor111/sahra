// Injected into every <webview> (YouTube, Netflix, any site). Finds the main
// <video> on the page, reports play/pause/seek to the app and applies remote commands.
const { ipcRenderer } = require('electron');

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

function report(event) {
  if (!video || Date.now() < suppressUntil) return;
  ipcRenderer.sendToHost('wt-video', {
    event,
    time: video.currentTime,
    paused: video.paused,
    rate: video.playbackRate,
    live: !Number.isFinite(video.duration),
    duration: video.duration,
  });
}

const handlers = {
  play: () => report('play'),
  pause: () => report('pause'),
  seeked: () => report('seek'),
  ended: () => ipcRenderer.sendToHost('wt-video', { event: 'ended', time: video.currentTime, paused: true }),
};

function attach(v) {
  if (v === video) return;
  if (video) for (const [ev, fn] of Object.entries(handlers)) video.removeEventListener(ev, fn);
  video = v;
  if (!video) return;
  for (const [ev, fn] of Object.entries(handlers)) video.addEventListener(ev, fn);
  ipcRenderer.sendToHost('wt-video', { event: 'attached', time: video.currentTime, paused: video.paused });
  onAttach();
}

setInterval(() => attach(pickVideo()), 1000);

// Periodic state so the app can send heartbeats / correct drift.
setInterval(() => {
  if (video) ipcRenderer.sendToHost('wt-state', { time: video.currentTime, paused: video.paused, rate: video.playbackRate, duration: video.duration, protected: !!video.mediaKeys });
}, 500);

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
  const sendMeta = (force) => {
    if (!video || (video.paused && !force)) return;
    const title = pageTitle();
    if (!title) return;
    ipcRenderer.sendToHost('wt-meta', { url: location.href, title, image: pageImage(), duration: Number.isFinite(video.duration) ? video.duration : null });
  };
  onAttach = () => setTimeout(sendMeta, 1500);
  metaNow = () => sendMeta(true);
  setInterval(sendMeta, 20000);
  document.addEventListener('play', () => setTimeout(sendMeta, 1500), true);
  const FIELD = 'input[type="email"], input[autocomplete~="username"], input[autocomplete~="email"], input[name="userLoginId"], input[name*="email" i], input[id*="email" i], input[name*="login" i][type="text"], input[type="tel"][autocomplete~="username"]';
  const field = () => [...document.querySelectorAll(FIELD)].find((n) => n.offsetParent !== null && n.type !== 'password' && n.type !== 'hidden');
  const remember = () => { const f = field(); if (f && f.value.trim()) ipcRenderer.send('stream:email', f.value.trim()); };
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
