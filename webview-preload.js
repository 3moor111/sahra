// Injected into every <webview> (YouTube, Netflix, any site). Finds the main
// <video> on the page, reports play/pause/seek to the app and applies remote commands.
const { ipcRenderer } = require('electron');

let video = null;
let suppressUntil = 0;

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
}

setInterval(() => attach(pickVideo()), 1000);

// Periodic state so the app can send heartbeats / correct drift.
setInterval(() => {
  if (video) ipcRenderer.sendToHost('wt-state', { time: video.currentTime, paused: video.paused, rate: video.playbackRate, duration: video.duration });
}, 500);

ipcRenderer.on('wt-cmd', async (_e, cmd) => {
  if (!video) return;
  suppressUntil = Date.now() + 700;
  try {
    if (cmd.action === 'seek' && !cmd.customSeek) video.currentTime = cmd.time;
    if (cmd.action === 'play' || (cmd.paused === false && video.paused)) await video.play();
    if (cmd.action === 'pause' || (cmd.paused === true && !video.paused)) video.pause();
  } catch { /* autoplay blocked or player busy */ }
});
