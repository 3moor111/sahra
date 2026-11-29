/* Player adapters. Each one exposes the same small interface so the room can sync it:
 *   apply({ action, time, paused })   – do what the room says
 *   state()  → { time, paused, rate, live }
 *   onLocal(event, state)             – set by the owner; fired on user play/pause/seek
 *   destroy()
 */

class MediaAdapter {
  // Direct media: IPTV streams (.m3u8 / .ts), .mp4 links, local files.
  constructor(stage, { url, file, live, title }) {
    this.live = !!live;
    this.suppressUntil = 0;
    this.onLocal = () => {};
    const v = (this.video = el('video', { autoplay: true, playsinline: true }));
    v.crossOrigin = 'anonymous'; // lets us captureStream() for relay (CORS headers are added in main.js)
    stage.append(v);

    if (file) {
      this.objectUrl = URL.createObjectURL(file);
      v.src = this.objectUrl;
    } else if (/\.m3u8(\?|$)/i.test(url) && window.Hls && Hls.isSupported()) {
      this.hls = new Hls({ enableWorker: true, lowLatencyMode: live });
      this.hls.loadSource(url);
      this.hls.attachMedia(v);
      this.hls.on(Hls.Events.ERROR, (_e, d) => {
        if (!d.fatal) return;
        if (d.type === Hls.ErrorTypes.NETWORK_ERROR) this.hls.startLoad();
        else if (d.type === Hls.ErrorTypes.MEDIA_ERROR) this.hls.recoverMediaError();
        else toast('Stream error: ' + d.details);
      });
    } else if (/\.ts(\?|$)/i.test(url) && window.mpegts && mpegts.isSupported()) {
      this.mpegts = mpegts.createPlayer({ type: 'mpegts', isLive: true, url }, { enableWorker: true, liveBufferLatencyChasing: true });
      this.mpegts.attachMediaElement(v);
      this.mpegts.load();
      this.mpegts.play().catch(() => {});
    } else {
      v.src = url;
    }
    v.addEventListener('error', () => {
      if (!this.hls && !this.mpegts) toast('This video format could not be played.');
    });
    // Films and episodes from a link can be saved for later; live channels cannot.
    const canDownload = !live && !file && /^https?:\/\//i.test(url || '') && !/\.m3u8(\?|$)/i.test(url);
    this.controls = new VideoControls(stage, v, {
      live, hls: this.hls,
      download: canDownload ? () => Downloads.start(url, title) : null,
    });
    // A channel that never sends video: say so instead of leaving a black screen.
    this.stallTimer = setTimeout(() => {
      if (v.readyState < 2 && v.isConnected) {
        stage.append(el('div', { class: 'overlay-msg' }, live ? 'This channel is not responding right now. Try another one.' : 'This video is not loading. It may be offline at your provider.'));
      }
    }, 15000);

    for (const ev of ['play', 'pause', 'seeked']) {
      v.addEventListener(ev, () => {
        if (Date.now() < this.suppressUntil) return;
        this.onLocal(ev === 'seeked' ? 'seek' : ev, this.state());
      });
    }
  }

  state() {
    const v = this.video;
    return { time: v.currentTime, paused: v.paused, rate: v.playbackRate, live: this.live || !Number.isFinite(v.duration) };
  }

  async apply(cmd) {
    const v = this.video;
    this.suppressUntil = Date.now() + 600;
    try {
      if (cmd.time !== undefined && !this.live && Math.abs(v.currentTime - cmd.time) > 0.3) v.currentTime = cmd.time;
      if (cmd.paused === false && v.paused) await v.play();
      if (cmd.paused === true && !v.paused) v.pause();
    } catch { /* autoplay may need a click */ }
  }

  captureStream() {
    return this.video.captureStream ? this.video.captureStream() : null;
  }

  destroy() {
    clearTimeout(this.stallTimer);
    this.controls?.destroy();
    this.hls?.destroy();
    this.mpegts?.destroy();
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.video.remove();
  }
}

class WebAdapter {
  // Any website in a <webview>: YouTube, Netflix, Shahid… Each viewer uses their own login.
  constructor(stage, { url }) {
    this.onLocal = () => {};
    this.onNavigate = () => {};
    this.ready = false;
    this.last = { time: 0, paused: true, rate: 1, live: false };
    const w = (this.view = el('webview', { src: url, allowpopups: true, partition: 'persist:web' }));
    stage.append(w);

    w.addEventListener('dom-ready', () => (this.ready = true));
    w.addEventListener('ipc-message', (e) => {
      const d = e.args[0] || {};
      if (e.channel === 'wt-state') this.last = { ...this.last, ...d };
      if (e.channel === 'wt-video') {
        this.last = { ...this.last, ...d };
        if (d.event !== 'attached') this.onLocal(d.event, this.state());
      }
    });
    const nav = (e) => this.onNavigate(e.url);
    w.addEventListener('did-navigate', nav);
    w.addEventListener('did-navigate-in-page', (e) => e.isMainFrame && nav(e));
  }

  get isNetflix() { return /netflix\.com$/i.test(hostOf(this.view.getURL?.() || '')); }

  state() { return { ...this.last }; }

  async apply(cmd) {
    if (!this.ready) return;
    const live = this.last.live;
    const needSeek = cmd.time !== undefined && !live && Math.abs(this.last.time - cmd.time) > 1;
    let customSeek = false;
    if (needSeek && this.isNetflix) {
      // Setting currentTime crashes Netflix's player; use its internal API instead.
      customSeek = true;
      const ms = Math.round(cmd.time * 1000);
      this.view.executeJavaScript(`(() => { try {
        const vp = netflix.appContext.state.playerApp.getAPI().videoPlayer;
        const ids = vp.getAllPlayerSessionIds();
        vp.getVideoPlayerBySessionId(ids[ids.length - 1]).seek(${ms});
      } catch (e) {} })()`).catch(() => {});
    }
    this.view.send('wt-cmd', { action: needSeek ? 'seek' : 'state', time: cmd.time, paused: cmd.paused, customSeek });
  }

  navigate(url) { if (this.ready && this.view.getURL() !== url) this.view.loadURL(url); }

  destroy() { this.view.remove(); }
}

class StreamAdapter {
  // Shows a live WebRTC stream from another member (screen share or relayed video).
  constructor(stage, { waitingText }) {
    this.onLocal = () => {};
    this.video = el('video', { autoplay: true, playsinline: true });
    this.msg = el('div', { class: 'overlay-msg' }, waitingText || 'Waiting for the stream…');
    stage.append(this.video, this.msg);
    this.controls = new VideoControls(stage, this.video, { live: true, canSeek: false });
  }
  setStream(stream) {
    this.video.srcObject = stream;
    this.video.play().catch(() => {});
    this.msg.remove();
  }
  state() { return { time: 0, paused: false, live: true }; }
  apply() {}
  destroy() { this.controls?.destroy(); this.video.srcObject = null; this.video.remove(); this.msg.remove(); }
}

class LocalPreviewAdapter extends StreamAdapter {
  // What the sharer sees of their own screen share (muted to avoid echo).
  constructor(stage, stream) {
    super(stage, {});
    this.video.muted = true;
    this.stream = stream;
    this.setStream(stream);
  }
  destroy() { this.stream.getTracks().forEach((t) => t.stop()); super.destroy(); }
}

/* ---------- Music "Now playing" ----------
 * Sahra draws the screen (art, lyrics, queue, controls); the song plays in YouTube's official
 * embedded player, a webview kept out of sight (or shown with "Video"). */
const EMBED_REFERRER = 'https://sahra-rooms.onrender.com/';
class WebviewEngine {
  constructor(host, videoId) {
    this.listeners = {};
    this.ready = false;
    this.wantPlay = true;
    const q = new URLSearchParams({ autoplay: '1', playsinline: '1', rel: '0', modestbranding: '1', enablejsapi: '1', origin: EMBED_REFERRER.replace(/\/$/, '') });
    // The embed needs to know which site it is on; a desktop app has none, so name Sahra's own page.
    this.view = el('webview', { class: 'np-web', partition: 'persist:web', src: `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${q}`, httpreferrer: EMBED_REFERRER });
    host.append(this.view);
    this.view.addEventListener('dom-ready', () => (this.ready = true));
    this.view.addEventListener('ipc-message', (e) => {
      const d = e.args[0] || {};
      if (d.event === 'attached') {
        this.attached = true;
        if (this.wantPlay) { this.wantPlay = false; this.send({ action: 'state', paused: false }); }
      }
      this.emit(e.channel === 'wt-state' ? 'state' : 'video', d);
    });
    // Some songs are not allowed outside YouTube: if nothing plays, say so and move on.
    this.watchdog = setTimeout(() => { if (!this.attached) this.emit('video', { event: 'unavailable' }); }, 12000);
  }
  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  emit(ev, d) { (this.listeners[ev] || []).forEach((fn) => fn(d)); }
  send(cmd) { if (this.ready) this.view.send('wt-cmd', cmd); }
  destroy() { clearTimeout(this.watchdog); this.view.remove(); }
}

class MusicAdapter {
  constructor(stage, { source }) {
    this.src = source;
    this.born = Date.now();
    this.onLocal = () => {};
    this.last = { time: 0, paused: true, rate: 1, live: false, duration: toSeconds(source.duration) };
    this.lines = [];
    this.tab = 'lyrics';
    const art = (source.art || '').replace(/"/g, '%22');
    this.root = el('div', { class: 'np-music' });
    this.bg = el('div', { class: 'np-bg', style: art ? `background-image:url("${art}")` : '' });
    this.cover = el('div', { class: 'np-cover', style: art ? `background-image:url("${art}")` : '' });
    this.playBtn = el('button', { class: 'np-play', type: 'button', 'aria-label': 'Play or pause', onclick: () => this.toggle() }, icon('i-play'));
    this.seek = el('input', { class: 'np-seek', type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Position' });
    this.tCur = el('span', { class: 'num' }, '0:00');
    this.tDur = el('span', { class: 'num' }, source.duration || '');
    this.panel = el('div', { class: 'np-panel' });
    this.tabs = el('div', { class: 'seg' },
      el('button', { class: 'tab active', type: 'button', 'data-t': 'lyrics', onclick: () => this.showTab('lyrics') }, 'Lyrics'),
      el('button', { class: 'tab', type: 'button', 'data-t': 'queue', onclick: () => this.showTab('queue') }, 'Up next'));
    const videoBtn = el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => { this.root.classList.toggle('show-video'); videoBtn.classList.toggle('on'); } }, 'Video');
    this.root.append(this.bg,
      el('div', { class: 'np-main' },
        el('div', { class: 'np-left' },
          el('div', { class: 'np-media' }, this.cover),
          el('div', { class: 'np-meta' }, el('h2', { class: 'np-song' }, source.title), el('p', { class: 'np-artist' }, [source.artist, source.album].filter(Boolean).join(' · '))),
          el('div', { class: 'np-time' }, this.tCur, this.seek, this.tDur),
          el('div', { class: 'np-controls' },
            el('button', { class: 'np-skip', type: 'button', 'aria-label': 'Previous', onclick: () => Music.prev() }, icon('i-prev')),
            this.playBtn,
            el('button', { class: 'np-skip', type: 'button', 'aria-label': 'Next', onclick: () => Music.next() }, icon('i-next')),
            videoBtn)),
        el('div', { class: 'np-right glass' }, this.tabs, this.panel)));
    stage.append(this.root);

    this.engine = window.SAHRA_PREVIEW ? new PreviewEngine(this.last.duration) : new WebviewEngine(this.root.querySelector('.np-media'), source.videoId);
    this.engine.on('state', (d) => this.update(d));
    this.engine.on('video', (d) => {
      this.update(d);
      if (d.event === 'ended') return Music.next();
      if (d.event === 'unavailable') { toast(t('music.unavailable')); return Music.next(); }
      // Ignore YouTube Music's own autoplay while the song loads, or a joining guest would rewind everyone.
      if (['play', 'pause', 'seek'].includes(d.event) && Date.now() - this.born > 4000) this.onLocal(d.event, this.state());
    });
    this.seek.addEventListener('input', () => { this.scrubbing = true; this.tCur.textContent = fmtTime(this.seek.value / 1000 * this.last.duration); });
    this.seek.addEventListener('change', () => { this.scrubbing = false; this.seekTo(this.seek.value / 1000 * this.last.duration); });
    this.loadLyrics();
    this.renderQueue();
  }

  update(d) {
    this.last = { ...this.last, ...d, duration: Number.isFinite(d.duration) && d.duration > 0 ? d.duration : this.last.duration };
    this.playBtn.replaceChildren(icon(this.last.paused ? 'i-play' : 'i-pause'));
    this.root.classList.toggle('paused', this.last.paused);
    if (!this.scrubbing && this.last.duration) {
      this.seek.value = Math.round((this.last.time / this.last.duration) * 1000);
      this.tCur.textContent = fmtTime(this.last.time);
      this.tDur.textContent = fmtTime(this.last.duration);
    }
    this.highlight();
  }

  // Our own buttons: the page script mutes its echo for 700ms, so report to the room here.
  toggle() {
    const paused = !this.last.paused;
    this.engine.send({ action: 'state', paused });
    this.last.paused = paused;
    this.onLocal(paused ? 'pause' : 'play', this.state());
    this.update({});
  }
  seekTo(time) {
    this.engine.send({ action: 'seek', time, paused: this.last.paused });
    this.last.time = time;
    this.onLocal('seek', this.state());
    this.update({});
  }

  state() { return { time: this.last.time, paused: this.last.paused, rate: 1, live: false }; }

  async apply(cmd) {
    const needSeek = cmd.time !== undefined && Math.abs(this.last.time - cmd.time) > 1;
    this.engine.send({ action: needSeek ? 'seek' : 'state', time: cmd.time, paused: cmd.paused });
    if (needSeek) this.last.time = cmd.time;
    if (cmd.paused !== undefined) this.last.paused = cmd.paused;
    this.update({});
  }

  showTab(t) {
    this.tab = t;
    $$('.tab', this.tabs).forEach((b) => b.classList.toggle('active', b.dataset.t === t));
    t === 'lyrics' ? this.renderLyrics() : this.renderQueue();
  }

  async loadLyrics() {
    this.panel.replaceChildren(el('p', { class: 'np-note' }, 'Looking for lyrics…'));
    const ly = await YTM.lyrics(this.src);
    if (!this.root.isConnected) return;
    this.lyrics = ly;
    this.lines = (ly && ly.lines.filter((l) => l.line)) || [];
    if (this.tab === 'lyrics') this.renderLyrics();
  }

  renderLyrics() {
    if (this.tab !== 'lyrics') return;
    if (!this.lyrics) return this.panel.replaceChildren(el('p', { class: 'np-note' }, this.lyrics === null ? 'No lyrics found for this song.' : 'Looking for lyrics…'));
    if (!this.lines.length) return this.panel.replaceChildren(el('div', { class: 'np-plain' }, this.lyrics.plain || 'No lyrics found for this song.'));
    this.lineEls = this.lines.map((l, i) => el('p', { class: 'lyric', onclick: () => this.seekTo(l.t) }, l.line));
    this.panel.replaceChildren(el('div', { class: 'lyrics' }, this.lineEls));
    this.cur = -1;
    this.highlight();
  }

  highlight() {
    if (!this.lineEls || this.tab !== 'lyrics') return;
    const t = this.last.time + 0.3;
    let i = -1;
    for (let k = 0; k < this.lines.length && this.lines[k].t <= t; k++) i = k;
    if (i === this.cur) return;
    this.lineEls[this.cur]?.classList.remove('now');
    this.cur = i;
    const elx = this.lineEls[i];
    if (elx) { elx.classList.add('now'); elx.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  }

  renderQueue() {
    if (this.tab !== 'queue') return;
    const leading = !Room.inRoom || Room.isOwner || Room.source?.kind !== 'music';
    if (!leading) return this.panel.replaceChildren(el('p', { class: 'np-note' }, `${Room.nameOf(Room.source?.ownerId)} is choosing the music. You'll hear each song as it starts.`));
    const items = Music.queue.map((s, i) => Music.songRow(s, i, () => Music.jump(i), i === Music.index));
    this.panel.replaceChildren(items.length ? el('ol', { class: 'song-list compact' }, items) : el('p', { class: 'np-note' }, 'Nothing queued.'));
    this.panel.querySelector('.song-row.active')?.scrollIntoView({ block: 'nearest' });
  }

  destroy() { this.engine.destroy(); this.root.remove(); }
}

/** Preview build only: a clock in place of the YouTube Music webview. */
class PreviewEngine {
  constructor(duration) {
    this.listeners = {}; this.t = 0; this.paused = false; this.d = duration || 210;
    this.timer = setInterval(() => { if (!this.paused) this.t += 0.25; if (this.t >= this.d) { this.t = this.d; this.emit('video', { event: 'ended', time: this.t, paused: true }); clearInterval(this.timer); } else this.emit('state', { time: this.t, paused: this.paused, duration: this.d }); }, 250);
  }
  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  emit(ev, d) { (this.listeners[ev] || []).forEach((fn) => fn(d)); }
  send(cmd) { if (cmd.time !== undefined && cmd.action === 'seek') this.t = cmd.time; if (cmd.paused !== undefined) this.paused = cmd.paused; }
  destroy() { clearInterval(this.timer); }
}

/* Owns the stage and the current adapter. */
const Player = {
  adapter: null,
  source: null,
  onLocal: () => {},
  onNavigate: () => {},

  load(kind, source, opts) {
    this.stop(true);
    const stage = $('#stage');
    stage.innerHTML = '';
    const map = { media: MediaAdapter, web: WebAdapter, stream: StreamAdapter, preview: LocalPreviewAdapter, music: MusicAdapter };
    if (kind === 'media' && opts) opts.title = opts.title || source.title;
    this.adapter = kind === 'preview' ? new LocalPreviewAdapter(stage, opts) : new map[kind](stage, opts);
    this.kind = kind;
    this.source = source;
    this.adapter.onLocal = (ev, st) => this.onLocal(ev, st);
    if (kind === 'web') this.adapter.onNavigate = (url) => { $('#webUrl').value = url; this.onNavigate(url); };

    $('#playerTitle').textContent = source.title || 'Playing';
    $('#s-player').classList.toggle('music-mode', kind === 'music');
    $('#s-player').classList.toggle('web-mode', kind === 'web');
    $('#webUrl').classList.toggle('hidden', kind !== 'web');
    if (kind === 'web') $('#webUrl').value = opts.url;
    const np = $('#nowPlaying');
    np.querySelector('.np-title').textContent = source.title || 'Playing';
    np.classList.remove('hidden');
    App.go('player');
    return this.adapter;
  },

  stop(silent) {
    this.adapter?.destroy();
    this.adapter = null;
    this.source = null;
    this.kind = null;
    if (!silent) {
      $('#stage').innerHTML = '';
      $('#stage').append(el('div', { class: 'stage-empty' }, icon('i-play', 'ic ic-xl'), el('span', {}, t('player.empty'))));
      $('#playerTitle').textContent = t('player.nothing');
      $('#nowPlaying').classList.add('hidden');
      $('#webUrl').classList.add('hidden');
    }
  },
};

/* Downloads of films and episodes. Saving and progress happen in the main process; this shows
 * a small card with the progress and a "Show in folder" button when it finishes. */
const Downloads = {
  items: new Map(),
  async start(url, title) {
    const ext = ((url.split('?')[0].match(/\.([a-z0-9]{2,4})$/i) || [])[1] || 'mp4').toLowerCase();
    const name = String(title || 'video').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + '.' + ext;
    const res = await window.sahra.download(url, name);
    if (!res || res.canceled) return;
    this.items.set(res.id, { name, received: 0, total: 0, state: 'progressing' });
    toast(`Downloading “${name}”…`);
    this.render();
  },
  update(d) {
    const it = this.items.get(d.id);
    if (!it) return;
    Object.assign(it, d);
    if (d.state === 'completed') toast(`Saved “${it.name}”.`);
    if (d.state === 'interrupted' || d.state === 'cancelled') toast(`Download stopped: ${it.name}`);
    this.render();
  },
  render() {
    let box = $('#downloads');
    if (!box) { box = el('div', { id: 'downloads', class: 'downloads' }); document.body.append(box); }
    box.replaceChildren(...[...this.items].map(([id, it]) => {
      const pct = it.total ? Math.round((it.received / it.total) * 100) : 0;
      const done = it.state === 'completed';
      return el('div', { class: 'dl-card glass' + (done ? ' done' : '') },
        el('div', { class: 'dl-top' }, el('b', { class: 'dl-name' }, it.name),
          el('button', { class: 'vp-btn dl-x', type: 'button', 'aria-label': done ? 'Dismiss' : 'Cancel download', onclick: () => { if (!done && it.state === 'progressing') window.sahra.downloadCancel(id); this.items.delete(id); this.render(); } }, icon('i-x'))),
        done ? el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => window.sahra.showFile(it.path) }, 'Show in folder')
          : el('div', { class: 'dl-bar' }, el('i', { style: `width:${pct}%` })),
        done ? null : el('small', { class: 'muted num' }, it.state === 'progressing' ? (it.total ? `${pct}% · ${fmtBytes(it.received)} of ${fmtBytes(it.total)}` : fmtBytes(it.received)) : 'Stopped'));
    }));
  },
};
function fmtBytes(n) { return n > 1e9 ? (n / 1e9).toFixed(2) + ' GB' : (n / 1e6).toFixed(0) + ' MB'; }
window.sahra?.onDownload?.((d) => Downloads.update(d));
