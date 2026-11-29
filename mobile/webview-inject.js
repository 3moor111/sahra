// Android: runs inside every website view (YouTube, Netflix, any site, Music's YouTube player).
// The same job as webview-preload.js on the desktop: find the main <video>, report play/pause/seek
// to Sahra and apply what the room says. Talks to Sahra through the native SahraHost bridge.
(() => {
  if (window.__sahraInjected || window.top !== window) return;
  window.__sahraInjected = true;
  const host = window.SahraHost;
  if (!host) return;
  const sendToHost = (channel, data) => { try { host.post(channel, JSON.stringify(data)); } catch (e) {} };

  let video = null;
  let suppressUntil = 0;

  function pickVideo() {
    const vids = [...document.querySelectorAll('video')].filter((v) => v.offsetWidth > 0 || v.readyState > 0);
    if (!vids.length) return null;
    return vids.sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0];
  }

  function report(event) {
    if (!video || Date.now() < suppressUntil) return;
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
  setInterval(() => {
    if (video) sendToHost('wt-state', { time: video.currentTime, paused: video.paused, rate: video.playbackRate, duration: video.duration });
  }, 500);

  window.__sahraRecv = async (channel, cmd) => {
    if (channel !== 'wt-cmd' || !video || !cmd) return;
    suppressUntil = Date.now() + 700;
    try {
      if (cmd.action === 'seek' && !cmd.customSeek) video.currentTime = cmd.time;
      if (cmd.action === 'play' || (cmd.paused === false && video.paused)) await video.play();
      if (cmd.action === 'pause' || (cmd.paused === true && !video.paused)) video.pause();
    } catch (e) { /* autoplay blocked or player busy */ }
  };
})();
