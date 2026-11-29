/* Player adapters. Each one exposes the same small interface so the room can sync it:
 *   apply({ action, time, paused })   – do what the room says
 *   state()  → { time, paused, rate, live }
 *   onLocal(event, state)             – set by the owner; fired on user play/pause/seek
 *   destroy()
 */

class MediaAdapter {
  // Direct media: IPTV streams (.m3u8 / .ts), .mp4 links, local files.
  constructor(stage, { url, file, live }) {
    this.live = !!live;
    this.suppressUntil = 0;
    this.onLocal = () => {};
    const v = (this.video = el('video', { controls: true, autoplay: true, playsinline: true }));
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
    const w = (this.view = el('webview', { src: url, allowpopups: true }));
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
    this.video = el('video', { autoplay: true, playsinline: true, controls: true });
    this.msg = el('div', { class: 'overlay-msg' }, waitingText || 'Waiting for the stream…');
    stage.append(this.video, this.msg);
  }
  setStream(stream) {
    this.video.srcObject = stream;
    this.video.play().catch(() => {});
    this.msg.remove();
  }
  state() { return { time: 0, paused: false, live: true }; }
  apply() {}
  destroy() { this.video.srcObject = null; this.video.remove(); this.msg.remove(); }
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
    const map = { media: MediaAdapter, web: WebAdapter, stream: StreamAdapter, preview: LocalPreviewAdapter };
    this.adapter = kind === 'preview' ? new LocalPreviewAdapter(stage, opts) : new map[kind](stage, opts);
    this.kind = kind;
    this.source = source;
    this.adapter.onLocal = (ev, st) => this.onLocal(ev, st);
    if (kind === 'web') this.adapter.onNavigate = (url) => { $('#webUrl').value = url; this.onNavigate(url); };

    $('#playerTitle').textContent = source.title || 'Playing';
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
