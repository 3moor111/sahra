/* Player adapters. Each one exposes the same small interface so the room can sync it:
 *   apply({ action, time, paused })   – do what the room says
 *   state()  → { time, paused, rate, live }
 *   onLocal(event, state)             – set by the owner; fired on user play/pause/seek
 *   destroy()
 */

/** Catch-up speed for room sync: proportional to the drift, at most 5% either way (barely audible). */
function syncRate(base, nudge, ahead) {
  const k = nudge ? Math.max(-0.05, Math.min(0.05, -ahead / 4)) : 0;
  return Math.round(base * (1 + k) * 1000) / 1000;
}

/* ---------- Voice ducking ----------
 * While someone in the room's voice call talks, the film plays quieter (Duck in voice.js decides when).
 * The person's own volume is never changed: each player plays at their level × the duck factor, and the
 * factor glides there and back (attack and release times come from Duck). */
class DuckRamp {
  constructor(apply) { this.value = 1; this.apply = apply; this.timer = null; }
  to(target, sec = 0) {
    clearInterval(this.timer);
    const from = this.value, t0 = performance.now(), ms = Math.max(0, sec * 1000);
    if (!ms || Math.abs(target - from) < 0.001) { this.value = target; this.apply(target); return; }
    this.timer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      this.value = k >= 1 ? target : from + (target - from) * k * k * (3 - 2 * k); // smoothstep, lands exactly
      this.apply(this.value);
      if (k >= 1) clearInterval(this.timer);
    }, 20);
  }
  stop() { clearInterval(this.timer); }
}

/** Gives a <video> a duck factor while its `volume` keeps reading and writing the person's own level
 *  (so Sahra's volume slider and saved volume never see the ducked value, and moving it mid-duck works). */
function duckable(media) {
  const native = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
  let own = native.get.call(media);
  const ramp = new DuckRamp((f) => native.set.call(media, Math.max(0, Math.min(1, own * f))));
  Object.defineProperty(media, 'volume', {
    configurable: true,
    get: () => own,
    set: (v) => {
      v = Number(v);
      if (!(v >= 0 && v <= 1)) return native.set.call(media, v); // throws as the browser would
      own = v;
      ramp.apply(ramp.value);
    },
  });
  return ramp;
}

class MediaAdapter {
  // Direct media: IPTV streams (.m3u8 / .ts), .mp4 links, local files.
  constructor(stage, { url, file, live, title, onDead, full, hls, audio, found, how }) {
    this.live = !!live;
    this.suppressUntil = 0;
    this.onLocal = () => {};
    const v = (this.video = el('video', { autoplay: true, playsinline: true }));
    v.crossOrigin = 'anonymous'; // lets us captureStream() for relay (CORS headers are added in main.js)
    this.duck = duckable(v);
    stage.append(v);

    if (file) {
      this.objectUrl = URL.createObjectURL(file);
      v.src = this.objectUrl;
    } else if ((hls || /\.m3u8(\?|$)/i.test(url)) && window.Hls && Hls.isSupported()) {
      this.hls = new Hls({ enableWorker: true, lowLatencyMode: live });
      this.hls.loadSource(url);
      this.hls.attachMedia(v);
      // A video taken from a streaming platform's page uses an address that expires after a while: when it
      // keeps failing, hand back to the page (onDead) instead of retrying on a frozen picture.
      this.hls.on(Hls.Events.FRAG_LOADED, () => { this.netFails = 0; });
      this.hls.on(Hls.Events.ERROR, (_e, d) => {
        if (!d.fatal) return;
        if (d.type === Hls.ErrorTypes.NETWORK_ERROR && onDead && (this.netFails = (this.netFails || 0) + 1) >= 3) { onDead(v.currentTime); return; }
        if (d.type === Hls.ErrorTypes.NETWORK_ERROR) this.hls.startLoad();
        else if (d.type === Hls.ErrorTypes.MEDIA_ERROR) this.hls.recoverMediaError();
        else if (onDead) onDead(v.currentTime || 0);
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
    this.url = url;
    v.addEventListener('pause', () => { this.pausedAt = Date.now(); });
    v.addEventListener('error', () => {
      // An error event with no media error behind it (seen on Android TV as a video starts) is not a failure:
      // the picture plays on, so no "could not be played" note.
      if (!v.error) return;
      // A video taken from a platform's page that Sahra's player cannot play: back to the page, same minute.
      if (onDead) return onDead(v.currentTime || 0);
      // A film or episode whose connection the provider dropped (left playing or paused for a long time):
      // open it again from the same second instead of leaving a frozen picture.
      if (!this.live && !file && !this.hls && !this.mpegts && this.lastGood > 0 && this.reload('error')) return;
      if (!this.hls && !this.mpegts) toast('This video format could not be played.');
    });
    if (!live && !file) this.watchStalls(v);
    // "Play video only" on a site that sends the sound as its own file: play it beside the picture.
    if (audio && !file) this.pairSound(v, audio);
    if (found) this.foundDiag = setTimeout(() => this.reportFound(found, how), 8000);
    this.controls = new VideoControls(stage, v, { live, hls: this.hls, full });
    // A channel or video that never sends a picture: say so instead of leaving a black screen. Only when
    // nothing has played yet (a jump back or forward that waits a moment is not "offline"), and the note
    // goes away as soon as the picture moves.
    let played = false, note = null;
    const moving = () => { if (v.readyState >= 3) { played = true; if (note) { note.remove(); note = null; } } };
    v.addEventListener('playing', moving);
    v.addEventListener('timeupdate', moving);
    this.stallTimer = setTimeout(() => {
      if (!played && v.readyState < 2 && v.isConnected) {
        note = el('div', { class: 'overlay-msg' }, live ? 'This channel is not responding right now. Try another one.' : 'This video is not loading. It may be offline at your provider.');
        stage.append(note);
      }
    }, 15000);

    for (const ev of ['play', 'pause', 'seeked']) {
      v.addEventListener(ev, () => {
        if (this.reloading || Date.now() < this.suppressUntil) return;
        this.onLocal(ev === 'seeked' ? 'seek' : ev, this.state());
      });
    }
  }

  /** Films and episodes: when the picture stops for a while with the video still meant to play
   * (the provider closed a connection left open too long), load it again and carry on from the
   * same second. Up to 4 tries; a try that plays again resets the count. */
  watchStalls(v) {
    this.lastGood = 0;
    this.tries = 0;
    const check = () => {
      clearTimeout(this.stallWatch);
      if (v.paused || v.ended) return;
      const at = v.currentTime;
      this.stallWatch = setTimeout(() => {
        if (!v.isConnected || v.paused || v.ended) return;
        if (v.readyState < 3 && Math.abs(v.currentTime - at) < 0.5 && this.lastGood > 0) this.reload('stall');
      }, 12000);
    };
    v.addEventListener('waiting', check);
    v.addEventListener('stalled', check);
    v.addEventListener('timeupdate', () => {
      if (v.readyState >= 3 && !v.paused) { this.lastGood = v.currentTime; if (this.reloading && v.currentTime > this.reloadAt + 1) this.reloading = false; }
      if (this.tries && v.currentTime > (this.reloadAt || 0) + 30) this.tries = 0;
    });
    v.addEventListener('playing', () => clearTimeout(this.stallWatch));
    v.addEventListener('pause', () => clearTimeout(this.stallWatch));
  }

  /** Open the same address again at the last second that played. Returns false when out of tries. */
  reload(why) {
    const v = this.video;
    if (this.tries >= 4 || !this.url) return false;
    this.tries++;
    // Back to the last second that played, unless the viewer (or the room) had just moved elsewhere: then
    // there. And a paused video stays paused (the room may have paused it as the error came).
    // While a reopened video has not reached its place yet, the element says 0: a second failure then used to
    // start the film from the beginning.
    const now = v.currentTime || this.restoreAt || 0, good = this.lastGood || now;
    let at = Math.max(0, Math.abs(now - good) > 3 ? now : good - 2);
    // A bad spot in the film (the picture or sound there cannot be read): opening it again at the same second fails
    // again until the tries are used up. The second time at one spot, carry on just after it, a little further each time.
    if (v.error && v.error.code === 3) {
      const same = this.badAt !== undefined && Math.abs(now - this.badAt) < 8;
      this.badTimes = same ? this.badTimes + 1 : 0;
      this.badAt = now;
      if (this.badTimes) at = now + 2 * this.badTimes;
      if (Number.isFinite(v.duration) && at > v.duration - 1) at = Math.max(0, v.duration - 1);
    }
    const resume = !v.paused || v.seeking || Date.now() - (this.pausedAt || 0) < 1000; // a pause just now came with the error
    this.reloadAt = at;
    this.reloading = true;
    clearTimeout(this.stallWatch);
    console.info('[player] reopening the video after', why, 'at', Math.round(at));
    try { window.sahra?.diag?.('film reopened', why, 'try', this.tries, 'at', Math.round(at), v.error ? `code ${v.error.code} ${v.error.message || ''}` : ''); } catch {}
    if (this.hls) {
      this.hls.stopLoad();
      this.hls.startLoad(at);
      v.currentTime = at;
      if (resume) v.play().catch(() => {});
    } else {
      this.reopen(at, resume, this.tries > 1 ? 2000 * (this.tries - 1) : 0);
    }
    setTimeout(() => { this.reloading = false; }, 15000);
    return true;
  }

  /** Load the same address again and go to a second in it. */
  reopen(at, resume, wait) {
    const v = this.video;
    this.restoreAt = at;
    if (this.onMeta) v.removeEventListener('loadedmetadata', this.onMeta); // left by a try that never loaded
    this.onMeta = () => { this.onMeta = null; this.restoreAt = undefined; if (at > 0) v.currentTime = at; if (resume) v.play().catch(() => {}); };
    v.addEventListener('loadedmetadata', this.onMeta, { once: true });
    // The first try at once; the next ones after a wait, so a provider that is away for a moment gets time to return.
    const open = () => { if (!v.isConnected) return; v.src = this.url; v.load(); };
    if (wait) setTimeout(open, wait); else open();
  }

  state() {
    const v = this.video;
    return { time: v.currentTime || this.restoreAt || 0, paused: v.paused, rate: v.playbackRate, live: this.live || !Number.isFinite(v.duration),
      waiting: !v.paused && v.readyState < 3 && !v.ended };
  }

  /** Is this moment of the video already loaded (a jump there plays at once)? */
  isBuffered(t) {
    const b = this.video.buffered;
    for (let i = 0; i < b.length; i++) if (t >= b.start(i) && t < b.end(i) - 0.5) return true;
    return false;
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

  /** Room sync: play at the room's speed, nudged up to 5% faster or slower to close a small drift.
   *  `ahead` is how many seconds this player is ahead of the room. Live TV is left alone. */
  setSyncRate(base, nudge, ahead = 0) {
    if (this.live) return;
    const r = syncRate(base, nudge, ahead);
    this.syncBase = nudge ? base : null;
    this.video.sahraBaseRate = this.syncBase; // the speed menu shows the chosen speed, not the nudge
    if (Math.abs(this.video.playbackRate - r) > 0.001) this.video.playbackRate = r;
  }

  /** A sound-only file played in step with the picture. Used only when the picture has no sound of its own. */
  pairSound(v, url) {
    const a = (this.sound = document.createElement('audio'));
    a.crossOrigin = 'anonymous';
    a.preload = 'auto';
    a.src = url;
    const native = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
    let on = true; // until the picture is shown to carry sound of its own
    const level = () => { a.muted = v.muted || !on; try { a.volume = native.get.call(v); } catch {} };
    const syncTime = () => { if (on && Math.abs(a.currentTime - v.currentTime) > 0.25) { try { a.currentTime = v.currentTime; } catch {} } };
    const play = () => { if (!on) return; syncTime(); a.playbackRate = v.playbackRate; if (v.readyState >= 3) a.play().catch(() => {}); };
    const ev = {
      playing: play,
      play,
      pause: () => a.pause(),
      waiting: () => a.pause(),
      seeking: () => { if (on) { try { a.currentTime = v.currentTime; } catch {} } },
      seeked: play,
      ratechange: () => { a.playbackRate = v.playbackRate; },
      volumechange: level,
      timeupdate: () => { if (on && !v.paused) { syncTime(); if (a.paused && v.readyState >= 3) a.play().catch(() => {}); } },
      ended: () => a.pause(),
    };
    for (const [k, f] of Object.entries(ev)) v.addEventListener(k, f);
    this.unpair = () => { for (const [k, f] of Object.entries(ev)) v.removeEventListener(k, f); };
    level();
    // The picture has its own sound after all (a whole film file): leave it alone and drop the extra sound.
    v.addEventListener('playing', () => {
      setTimeout(() => {
        if (this.sound !== a || !v.isConnected) return;
        if ((v.webkitAudioDecodedByteCount || 0) > 0 || v.mozHasAudio) { on = false; a.pause(); level(); this.paired = 'own sound'; }
        else this.paired = 'yes';
      }, 1500);
    }, { once: true });
    a.addEventListener('error', () => { this.paired = 'sound file failed'; });
  }

  /** What "Play video only" ended up playing, for the problem log: is there sound, and from where. */
  reportFound(found, how) {
    const v = this.video;
    let host = ''; try { host = new URL(this.url).host; } catch {}
    const sound = (v.webkitAudioDecodedByteCount || 0) + (this.sound && !this.sound.paused ? 1 : 0) > 0;
    const tracks = this.hls ? (this.hls.audioTracks || []).length : '-';
    try { window.sahra?.diag?.('found playback', `kind=${found} how=${how || '-'} sound=${sound ? 'yes' : 'no'} hlsAudio=${tracks} paired=${this.sound ? this.paired || 'waiting' : 'no'} host=${host}`); } catch {}
  }

  captureStream() {
    const s = this.video.captureStream ? this.video.captureStream() : null;
    // Room relay: the separate sound goes with the picture.
    if (s && this.sound && this.paired !== 'own sound' && this.sound.captureStream) {
      try { for (const t of this.sound.captureStream().getAudioTracks()) s.addTrack(t); } catch {}
    }
    return s;
  }

  setDuck(f, sec) { this.duck.to(f, sec); }

  destroy() {
    this.duck.stop();
    clearTimeout(this.stallTimer);
    clearTimeout(this.stallWatch);
    this.controls?.destroy();
    this.hls?.destroy();
    this.mpegts?.destroy();
    clearTimeout(this.foundDiag);
    if (this.sound) { this.unpair?.(); this.sound.pause(); this.sound.removeAttribute('src'); this.sound.load(); this.sound = null; }
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    if (/^blob:/.test(this.url || '')) URL.revokeObjectURL(this.url); // a joined picture-and-sound list
    this.video.remove();
  }
}

class WebAdapter {
  // Any website in a <webview>: YouTube, Netflix, Shahid… Each viewer uses their own login.
  constructor(stage, { url, resumeAt, resumeDur }) {
    this.onLocal = () => {};
    this.onNavigate = () => {};
    this.onHistory = () => {};
    // Continue watching: once the episode's own video is playing, move it to where it was left.
    this.resume = resumeAt > 5 ? { at: resumeAt, dur: resumeDur, until: Date.now() + 120000 } : null;
    this.ready = false;
    this.last = { time: 0, paused: true, rate: 1, live: false };
    this.page = new PageVideo(this); // clean view's stand-in for the page's video
    // YouTube's embedded player needs a site to be on (as for Music); if a video may not be embedded,
    // the YouTube watch page opens instead.
    this.embed = /youtube\.com\/embed\//.test(url);
    const w = (this.view = el('webview', { src: ytHl(url), allowpopups: true, partition: 'persist:web', httpreferrer: this.embed ? EMBED_REFERRER : undefined, useragent: this.embed ? navigator.userAgent : undefined }));
    stage.append(w);
    // Until YouTube's page is there: the video's picture and "Loading" (the page then shows the same itself).
    if (this.embed) {
      stage.append(ytLoad(url, w));
    }
    if (this.embed) this.watchdog = setTimeout(() => {
      if (this.attached || !this.view.isConnected) return;
      const id = /embed\/([^?]+)/.exec(url)?.[1];
      if (id) { toast(t('yt.notEmbeddable'), 5000); this.ready = false; this.view.loadURL('https://www.youtube.com/watch?v=' + id); }
    }, 14000);

    w.addEventListener('dom-ready', () => { this.ready = true; try { this.mainWcId = w.getWebContentsId(); if (!this.active) this.wcId = this.mainWcId; } catch {} if (!this.active) this.onHistory(); });
    w.addEventListener('ipc-message', (e) => {
      const d = e.args[0] || {};
      // A length known later means it is not live (it can be unknown for a moment when the video first appears).
      if ((e.channel === 'wt-state' || e.channel === 'wt-video') && !this.fromVideoFrame(e, d)) return;
      if (e.channel === 'wt-state') {
        this.last = { ...this.last, ...d, ...(d.duration !== undefined ? { live: !Number.isFinite(d.duration) } : {}) };
        this.lastAt = performance.now();
        if (d.protected && this.found) { this.found = null; App.showFound(null); } // protected: no "Play video only"
        this.page.update(d);
        this.tryResume();
        this.updateClean(d.prompt);
      }
      if (e.channel === 'wt-meta') { // streaming platforms: the episode or film on screen
        this.meta = d;
        // The bar names what is playing now (after Netflix moves on to the next episode too).
        if (Player.adapter === this && Player.source?.platform && d.title) {
          $('#playerTitle').textContent = d.title;
          $('#nowPlaying .np-title').textContent = d.title;
        }
      }
      if (e.channel === 'wt-tracks') { this.tracks = d; this.controls?.render(); }
      if (e.channel === 'wt-eps') { this.eps = d && Array.isArray(d.list) && d.list.length ? d : null; this.paintEps(); return; }
      if (e.channel === 'wt-yt' || e.channel === 'wt-swipe') { this.onYt?.(e.channel, d); return; }
      // YouTube's player: each change goes to the log; a video that stopped by itself starts again where it was.
      if (e.channel === 'wt-ylog') { window.sahra?.diag?.('yt', d.mode, d.time, d.err || '', d.ad ? 'ad' : '', d.shown || ''); return; }
      if (e.channel === 'wt-stuck') { this.recover(d); return; }
      if (e.channel === 'wt-video') {
        if (d.event === 'attached') { this.attached = true; if (this.duckF < 1) this.doUser('duck', { f: this.duckF, sec: 0 }); }
        this.last = { ...this.last, ...d };
        this.lastAt = performance.now();
        if (d.event !== 'attached') this.onLocal(d.event, this.state());
      }
    });
    // The website's page crashed (out of memory, a player fault): load it again and go back to the same minute.
    w.addEventListener('render-process-gone', () => {
      if (!this.view.isConnected) return;
      const at = this.last.time, dur = this.last.duration, page = this.meta?.url;
      toast(t('web.crashed'), 6000);
      this.ready = false;
      if (at > 5) this.resume = { at, dur, until: Date.now() + 120000 };
      setTimeout(() => { try { page ? this.view.loadURL(page) : this.view.reload(); } catch {} }, 800);
    });
    // The site's own fullscreen (its player's button): the video takes the whole screen, without Sahra's bar.
    const siteFull = (on) => { $('#s-player').classList.toggle('site-full', on); $('#app').classList.toggle('site-full', on); };
    // A ready site with cinema mode: its player's own full-screen button opens Sahra's cinema mode instead
    // (the video alone, with Sahra's controls), once a whole episode plays. Before that, the site's own.
    w.addEventListener('enter-html-full-screen', () => {
      if (this.cinemaSite && this.cleanReady) {
        w.executeJavaScript('document.fullscreenElement && document.exitFullscreen().catch(() => {})').catch(() => {});
        this.setCleanWanted(true);
        return;
      }
      siteFull(true);
    });
    w.addEventListener('leave-html-full-screen', () => siteFull(false));
    this.siteFull = siteFull;
    // Page history, for the "previous page" button: Electron's webview knows it; the Android view does not
    // say, so the pages opened are kept here. Until the first page is ready, a new address is a redirect of
    // that first page, not another page.
    this.trail = [url];
    this.ahead = []; // pages left with "previous page", for "next page"
    const nav = (ev) => {
      const e = { url: noHl(ev.url) };
      const tr = this.trail;
      if (this.goingBack) { this.goingBack = false; if (tr.length > 1) this.ahead.push(tr.pop()); }
      else if (this.goingForward) { this.goingForward = false; tr.push(this.ahead.pop() || e.url); }
      else if (!this.ready) tr[tr.length - 1] = e.url;
      else if (e.url !== tr[tr.length - 1]) { tr.push(e.url); this.ahead = []; }
      this.found = null; App.showFound(null);
      if (!this.active) { this.onNavigate(e.url); this.onHistory(); }
      this.paintTabs();
    };
    w.addEventListener('did-navigate', nav);
    w.addEventListener('did-navigate', () => { this.vf = null; }); // a new page: find its video again
    // A ready site's next page (another episode, its list of servers): its video is not there yet, so cinema
    // steps aside until the new one plays, and then comes back by itself if it was on.
    w.addEventListener('did-navigate', () => {
      if (!this.cinemaSite) return;
      this.attached = false;
      this.eps = null;
      this.last = { ...this.last, duration: NaN, time: 0, paused: true };
      this.updateClean(false);
    });
    w.addEventListener('dom-ready', () => { if (this.controls && this.cinemaSite) this.toPage('wt-cinema', true); });
    w.addEventListener('did-navigate-in-page', (e) => e.isMainFrame && nav(e));
  }

  /** YouTube's video stopped by itself (a black picture, no sound): load the page again and go back to the
   *  same minute, three times in ten minutes at most, so a video that cannot play does not keep reloading. */
  recover(d = {}) {
    window.sahra?.diag?.('yt stuck', d.why, 'at', d.time, d.codec || '', d.res || '', `${d.vw || 0}x${d.vh || 0}`, d.err || '');
    if (!this.view.isConnected || Player.adapter !== this) return;
    const now = Date.now();
    this.recovered = (this.recovered || []).filter((at) => now - at < 600000);
    if (this.recovered.length >= 3) { toast(t('yt.stuckGiveUp'), 7000); return; }
    this.recovered.push(now);
    const at = d.time > 5 ? d.time : this.last.time, dur = this.last.duration;
    toast(t('yt.stuckRetry'), 5000);
    this.ready = false;
    if (at > 5) this.resume = { at, dur, until: now + 120000 };
    setTimeout(() => {
      try {
        if (typeof this.view.reload === 'function') this.view.reload(); // the Android view has no reload: load the page again
        else this.view.loadURL(this.view.getURL(), this.embed ? { httpReferrer: EMBED_REFERRER } : undefined);
      } catch {}
    }, 300);
  }

  /** Seek once to the saved position, only on a video of the right length (not a trailer or an advert that
   *  plays first), and only if the site did not already resume there by itself. */
  tryResume() {
    // After a jump: some players move back to their own remembered minute a moment later; jump again (twice at most).
    const c = this.resumeCheck;
    if (c && Date.now() > c.at) {
      this.resumeCheck = null;
      if (c.to - this.last.time > 15 && c.tries < 3) { this.apply({ time: c.to, paused: false }); this.resumeCheck = { to: c.to, at: Date.now() + 4000, tries: c.tries + 1 }; }
    }
    const r = this.resume, d = this.last.duration;
    if (!r || !this.ready) return;
    if (Date.now() > r.until) { this.resume = null; return; }
    if (!Number.isFinite(d) || d < r.at + 5) return;
    if (r.dur && Math.abs(d - r.dur) > Math.max(60, r.dur * 0.1)) return;
    if (this.last.time < 0.5 && this.last.paused) return; // wait until it really plays
    this.resume = null;
    // Only move forward: a site that resumed later than the saved minute knows something newer (watched on
    // another device, or after the last save), so its position is kept.
    if (r.at - this.last.time > 15) { this.apply({ time: r.at, paused: false }); this.resumeCheck = { to: r.at, at: Date.now() + 4000, tries: 1 }; }
  }

  // ---------- Tabs ----------
  // A link the person clicks that opens a new tab opens here as another tab, like a browser. The first tab
  // keeps the film and the room; the others are for browsing (a video found there can still be played).
  /** The page view shown now: the first tab, or another one. */
  get navView() { return this.active ? this.active.view : this.view; }

  openTab(url) {
    if (!this.view?.isConnected) return;
    this.tabs = this.tabs || [];
    if (this.tabs.length >= 8) { toast(t('web.tabsFull')); return; }
    const w = el('webview', { src: url, allowpopups: true, partition: 'persist:web', class: 'web-tab' });
    const tab = { view: w, url, title: hostOf(url), ready: false };
    w.addEventListener('dom-ready', () => {
      tab.ready = true;
      try { tab.wcId = w.getWebContentsId(); } catch {}
      if (this.active === tab) { this.wcId = tab.wcId; this.onHistory(); }
    });
    w.addEventListener('page-title-updated', (e) => { tab.title = e.title || tab.title; this.paintTabs(); });
    const nav = (e) => {
      if (e.isMainFrame === false) return;
      tab.url = e.url;
      if (this.active === tab) { this.found = null; App.showFound(null); this.onNavigate(e.url); this.onHistory(); }
      this.paintTabs();
    };
    w.addEventListener('did-navigate', nav);
    w.addEventListener('did-navigate-in-page', nav);
    w.addEventListener('enter-html-full-screen', () => this.siteFull?.(true));
    w.addEventListener('leave-html-full-screen', () => this.siteFull?.(false));
    this.view.parentElement.append(w);
    this.tabs.push(tab);
    this.showTab(tab);
  }

  /** Show a tab (null: the first one, with the film). */
  showTab(tab) {
    this.active = tab || null;
    this.view.classList.toggle('tab-away', !!tab);
    for (const x of this.tabs || []) x.view.classList.toggle('tab-away', x !== tab);
    this.wcId = tab ? tab.wcId : this.mainWcId;
    this.found = null; App.showFound(null);
    let u = '';
    try { u = this.navView.getURL?.() || ''; } catch {}
    this.onNavigate(u || (tab ? tab.url : this.trail[this.trail.length - 1]));
    this.onHistory();
    this.updateClean(this.last.prompt);
    this.paintTabs();
  }

  closeTab(tab) {
    const i = (this.tabs || []).indexOf(tab);
    if (i < 0) return;
    this.tabs.splice(i, 1);
    tab.view.remove();
    if (this.active === tab) this.showTab(this.tabs[i - 1] || null);
    else this.paintTabs();
  }

  /** The row of tabs under the bar, shown only while more than one tab is open. */
  paintTabs() {
    const screen = $('#s-player');
    let strip = $('#webTabs');
    const many = !!this.tabs?.length && Player.adapter === this;
    screen.classList.toggle('has-tabs', many);
    if (!many) { strip?.remove(); return; }
    if (!strip) { strip = el('div', { id: 'webTabs', class: 'web-tabs', role: 'tablist' }); $('#s-player .player-top').after(strip); }
    let firstTitle = '';
    try { firstTitle = Player.source?.title || this.meta?.title || hostOf(this.view.getURL?.() || ''); } catch {}
    const chip = (tab, title) => el('div', { class: 'web-tab-chip' + (this.active === tab ? ' on' : ''), role: 'tab', title },
      el('button', { type: 'button', class: 'wtc-name', onclick: () => this.showTab(tab) }, title || '…'),
      tab ? el('button', { type: 'button', class: 'wtc-x', 'aria-label': t('web.closeTab'), title: t('web.closeTab'), onclick: (e) => { e.stopPropagation(); this.closeTab(tab); } }, '×') : null);
    strip.replaceChildren(chip(null, firstTitle), ...this.tabs.map((x) => chip(x, x.title || hostOf(x.url))));
  }

  canGoBack() {
    if (this.active) { try { const v = this.active.view; return this.active.ready && (v.canGoBack ? v.canGoBack() : v.tabCanGoBack()); } catch { return false; } }
    if (!this.ready) return false;
    try { if (typeof this.view.canGoBack === 'function') return this.view.canGoBack(); } catch {}
    return this.trail.length > 1;
  }

  /** Back one page inside the website, without leaving it. */
  goBack() {
    if (!this.canGoBack()) return false;
    if (this.active) { const v = this.active.view; v.goBack ? v.goBack() : v.tabGoBack(); return true; }
    if (typeof this.view.goBack === 'function') this.view.goBack();
    else {
      this.goingBack = true;
      this.goingForward = false;
      clearTimeout(this.backTimer);
      this.backTimer = setTimeout(() => { this.goingBack = false; }, 4000); // the page did not move
      this.view.executeJavaScript('history.back()').catch(() => { this.goingBack = false; });
    }
    return true;
  }

  canGoForward() {
    if (this.active) { try { const v = this.active.view; return this.active.ready && (v.canGoForward ? v.canGoForward() : v.tabCanGoForward()); } catch { return false; } }
    if (!this.ready) return false;
    try { if (typeof this.view.canGoForward === 'function') return this.view.canGoForward(); } catch {}
    return this.ahead.length > 0;
  }

  /** Forward again to a page left with "previous page". */
  goForward() {
    if (!this.canGoForward()) return false;
    if (this.active) { const v = this.active.view; v.goForward ? v.goForward() : v.tabGoForward(); return true; }
    if (typeof this.view.goForward === 'function') this.view.goForward();
    else {
      this.goingForward = true;
      this.goingBack = false;
      clearTimeout(this.backTimer);
      this.backTimer = setTimeout(() => { this.goingForward = false; }, 4000);
      this.view.executeJavaScript('history.forward()').catch(() => { this.goingForward = false; });
    }
    return true;
  }

  // ---------- Clean view ----------
  // On a streaming platform, Sahra's own controls cover the page's video: the site never gets the mouse,
  // so its controls stay hidden, while its subtitles (drawn by the page) still show. Subtitles and dubbing
  // are chosen in Sahra's menu (Netflix: its full lists) or, where Sahra cannot list them, in the site's menu.

  /** The person's own press on Sahra's bar, carried out by the page (and reported to the room from there). */
  doUser(op, val) { this.toPage('wt-do', { op, val }); }

  /** Voice ducking: the page glides its video there itself (a new video on the page gets it on 'attached'). */
  setDuck(f, sec) { this.duckF = f; this.doUser('duck', { f, sec }); }

  /** Only the frame with the film counts (the page itself, or an embed player in an iframe), not an
   *  advert's little video elsewhere. A bigger video takes over; so does any, once the followed one is silent. */
  fromVideoFrame(e, d) {
    const key = String(e.frameId), now = performance.now(), area = d.area || 0, f = this.vf;
    if (f && f.key !== key && now - f.at < 3000 && !(area > f.area * 1.5)) return false;
    this.vf = { key, id: e.frameId, top: d.top !== false, area: area || (f?.key === key ? f.area : 0), at: now };
    return true;
  }

  /** A message for the page: to the top frame, and to the frame with the video when it is an iframe. */
  toPage(channel, arg) {
    try { this.view.send(channel, arg); } catch {}
    const f = this.vf;
    if (f && !f.top && Array.isArray(f.id)) try { this.view.sendToFrame(f.id, channel, arg); } catch {}
  }

  /** A whole film or episode is playing on a streaming platform (not a trailer or a preview on its pages). */
  get cleanReady() {
    if (window.Capacitor) return false; // Android's web view does not carry out the bar's presses yet
    if (!Player.source?.platform || Player.adapter !== this || !this.attached || this.active) return false;
    const d = this.last.duration;
    if (!(Number.isFinite(d) && d >= 300)) return false;
    return !this.isNetflix || /\/watch\//.test(this.view.getURL?.() || '');
  }

  /** What the person chose for this platform: Netflix starts in clean view (its menus are fully known). */
  get cleanWanted() {
    if (this.cinemaSite) return !!this.cinema; // cinema mode: only while asked for, never remembered
    const pref = settings.get().cleanView || {};
    const p = Player.source?.platform;
    return p in pref ? !!pref[p] : p === 'netflix';
  }
  setCleanWanted(on) {
    const p = Player.source?.platform;
    if (!p) return;
    if (this.cinemaSite) { this.cinema = !!on; return this.updateClean(this.last.prompt); }
    settings.set({ cleanView: { ...(settings.get().cleanView || {}), [p]: !!on } });
    this.updateClean(this.last.prompt);
  }

  updateClean(prompt) {
    const ready = this.cleanReady;
    const on = ready && this.cleanWanted && !prompt;
    // The site asks something over its video: step aside so it can be answered there, and say so once.
    if (prompt && this.controls && !this.promptSaid) { this.promptSaid = true; toast(t('clean.prompt', { name: Player.source?.site || '' }), 5000); }
    if (!prompt) this.promptSaid = false;
    if (on !== !!this.controls) this.applyClean(on);
    if (Player.adapter === this) App.showClean?.(ready, !!this.controls);
    if (this.controls && Date.now() - (this.tracksAt || 0) > 5000) { this.tracksAt = Date.now(); this.doUser('tracks'); }
  }

  applyClean(on) {
    const screen = $('#s-player');
    const cinema = this.cinemaSite;
    if (on) {
      const mark = (list, id) => list?.forEach((x) => { x.on = x.id === id; });
      this.controls = new VideoControls($('#stage'), this.page, {
        noPip: true,
        siteName: Player.source?.site || '',
        // Cinema mode is Sahra's full screen: the full-screen button, Escape and a double click leave it.
        ...(cinema ? { full: true, onFull: (full) => { if (!full) this.setCleanWanted(false); } } : { siteMenu: () => this.setCleanWanted(false) }),
        tracks: {
          subs: () => this.tracks?.subs || [],
          audio: () => (this.tracks?.audio?.length > 1 ? this.tracks.audio : []),
          setSub: (id) => { mark(this.tracks?.subs, id); this.doUser('sub', id); },
          setAudio: (id) => { mark(this.tracks?.audio, id); this.doUser('audio', id); },
        },
      });
      this.tracksAt = Date.now();
      this.doUser('tracks');
    } else {
      this.controls?.destroy();
      this.controls = null;
      this.epBtns = null;
    }
    screen.classList.toggle('clean', on);
    screen.classList.toggle('cinema', on && !!cinema);
    this.toPage('wt-clean', on);
    if (cinema) { this.toPage('wt-cinema', on); this.paintEps(); }
  }

  /** A ready site that has a cinema mode (Stardima): the episode or film, alone on the screen. */
  get cinemaSite() { return !!(typeof readySite === 'function' && readySite(Player.source?.platform)?.cinema); }

  /** Cinema mode on a ready site: "Next episode" and the list of episodes, from the episode page's own links. */
  paintEps() {
    const c = this.controls;
    if (!c || !this.cinemaSite) return;
    for (const b of this.epBtns || []) b.remove();
    c.ui.querySelector('.vp-eps')?.remove();
    this.epBtns = [];
    const e = this.eps;
    if (!e) return;
    const go = (x) => { if (x?.href) { this.setCleanWanted(true); this.view.loadURL(x.href); } };
    const list = c.addButton('list', t('ep.list'), () => this.toggleEps());
    this.epBtns.push(list);
    const nx = e.list[e.cur + 1];
    if (e.cur >= 0 && nx) this.epBtns.push(c.addButton('next', `${t('ep.next')} · ${nx.label || t('ep.episode', { n: nx.n || e.cur + 2 })}`, () => go(nx), { before: list }));
    this.goEp = go;
  }

  toggleEps() {
    const c = this.controls, e = this.eps;
    if (!c || !e) return;
    const old = c.ui.querySelector('.vp-eps');
    if (old) return old.remove();
    const items = e.list.map((x, i) => {
      const on = i === e.cur;
      return el('button', { class: 'vp-ep' + (on ? ' on' : ''), type: 'button', 'aria-current': on ? 'true' : 'false', onclick: (ev) => { ev.stopPropagation(); if (!on) this.goEp(x); } },
        el('span', { class: 'vp-ep-n num' }, String(x.n || i + 1)),
        el('span', { class: 'vp-ep-t' }, x.label || t('ep.episode', { n: x.n || i + 1 })),
        on ? el('span', { class: 'vp-ep-now' }, t('ep.now')) : null);
    });
    const listEl = el('div', { class: 'vp-eps-list' }, ...items);
    const panel = el('div', { class: 'vp-eps', role: 'dialog', 'aria-label': t('ep.list') },
      el('div', { class: 'vp-eps-head' }, el('b', {}, e.title || Player.source?.title || ''), el('span', { class: 'muted' }, t('ep.count', { n: e.list.length })),
        el('button', { class: 'vp-btn', type: 'button', 'aria-label': t('common.close'), title: t('common.close'), onclick: (ev) => { ev.stopPropagation(); panel.remove(); } }, icon('i-x'))),
      listEl);
    panel.addEventListener('click', (ev) => ev.stopPropagation());
    c.ui.append(panel);
    listEl.querySelector('.on')?.scrollIntoView({ block: 'center' });
  }

  get isNetflix() { return /netflix\.com$/i.test(hostOf(this.view.getURL?.() || '')); }

  /** The page reports twice a second: add the time played since its last report while it plays. */
  state() {
    const s = { ...this.last };
    if (!s.paused && !s.live && !s.waiting && this.lastAt) s.time += Math.min(1, (performance.now() - this.lastAt) / 1000) * (s.rate || 1);
    return s;
  }

  /** Loaded ahead of the current moment, as the page last reported it. */
  isBuffered(t) { return t >= this.last.time && t < (this.last.bufEnd || 0) - 0.5; }

  /** Room sync speed (see MediaAdapter.setSyncRate). Not on Netflix, whose player reacts badly to it. */
  setSyncRate(base, nudge, ahead = 0) {
    if (!this.ready || this.last.live || this.isNetflix) return;
    const r = syncRate(base, nudge, ahead);
    this.syncBase = nudge ? base : null;
    this.page.sahraBaseRate = this.syncBase;
    if (Math.abs((this.last.rate || 1) - r) > 0.001) this.doUser('rate', r);
  }

  async apply(cmd) {
    if (!this.ready) return;
    // Netflix sends a viewer who is not signed in (or whose plan lacks the title) to its title or sign-up
    // page, where a trailer plays by itself: the host's play, pause and minute are not for that trailer.
    if (this.isNetflix && !/\/watch\//.test(this.view.getURL?.() || '')) return;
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
    this.toPage('wt-cmd', { action: needSeek ? 'seek' : 'state', time: cmd.time, paused: cmd.paused, customSeek });
  }

  navigate(url) {
    if (!this.ready || noHl(this.view.getURL()) === url) return;
    this.view.loadURL(ytHl(url), /youtube\.com\/embed\//.test(url) ? { httpReferrer: EMBED_REFERRER } : undefined);
  }

  destroy() {
    clearTimeout(this.watchdog); this.siteFull?.(false);
    if (this.controls) { this.controls.destroy(); this.controls = null; }
    $('#s-player').classList.remove('clean', 'cinema');
    App.showClean?.(false, false);
    for (const x of this.tabs || []) x.view.remove();
    this.tabs = [];
    this.active = null;
    $('#webTabs')?.remove();
    $('#s-player').classList.remove('has-tabs');
    this.view.remove();
  }
}

/** Stands in for the <video> on a streaming platform's page, so Sahra's own controls (VideoControls) can
 *  drive it: the page reports its state twice a second, and presses on the bar go to the page. */
class PageVideo extends EventTarget {
  constructor(adapter) {
    super();
    this.a = adapter;
    this.s = { time: 0, paused: true, duration: NaN, volume: 1, muted: false, rate: 1, bufEnd: 0 };
    this.textTracks = [];
    this.srcObject = null;
    this.videoWidth = 0;
  }
  fire(name) { this.dispatchEvent(new Event(name)); }
  update(d) {
    const was = this.s.paused;
    // Right after a press, the page's report can still be from before it: keep what was pressed for a moment.
    const keep = Date.now() < (this.holdUntil || 0) ? { paused: this.s.paused, time: this.s.time } : {};
    this.s = { ...this.s, ...d, ...keep };
    if (was !== this.s.paused) this.fire(this.s.paused ? 'pause' : 'play');
    this.fire(d.waiting ? 'waiting' : 'playing');
    this.fire('timeupdate');
  }
  hold() { this.holdUntil = Date.now() + 1200; }
  get readyState() { return Number.isFinite(this.s.duration) ? 4 : 0; }
  get paused() { return !!this.s.paused; }
  get duration() { return this.s.duration ?? NaN; }
  get currentTime() { return this.s.time || 0; }
  set currentTime(v) { this.s.time = v; this.hold(); this.a.doUser('seek', v); this.fire('timeupdate'); }
  get volume() { return this.s.volume ?? 1; }
  set volume(v) { this.s.volume = v; this.a.doUser('volume', v); this.fire('volumechange'); }
  get muted() { return !!this.s.muted; }
  set muted(m) { this.s.muted = m; this.a.doUser('muted', m); this.fire('volumechange'); }
  get playbackRate() { return this.s.rate || 1; }
  set playbackRate(r) { this.s.rate = r; this.a.doUser('rate', r); this.fire('ratechange'); }
  get buffered() { const e = this.s.bufEnd || 0; return { length: e > 0 ? 1 : 0, start: () => 0, end: () => e }; }
  get seekable() { return { length: 0 }; }
  play() { this.s.paused = false; this.hold(); this.a.doUser('play'); this.fire('play'); return Promise.resolve(); }
  pause() { this.s.paused = true; this.hold(); this.a.doUser('pause'); this.fire('pause'); }
}

class StreamAdapter {
  // Shows a live WebRTC stream from another member (screen share or relayed video).
  constructor(stage, { waitingText, ownCopy }) {
    this.onLocal = () => {};
    this.video = el('video', { autoplay: true, playsinline: true });
    this.duck = duckable(this.video);
    this.msg = el('div', { class: 'overlay-msg' }, waitingText || 'Waiting for the stream…');
    if (ownCopy) {
      // Best quality: play your own copy of the same file instead of the host's stream.
      const pick = el('input', { type: 'file', accept: 'video/*,audio/*,.mkv', class: 'hidden' });
      pick.addEventListener('change', () => pick.files[0] && ownCopy(pick.files[0]));
      this.ownBtn = el('button', { class: 'btn btn-glass btn-sm own-copy', type: 'button', onclick: () => pick.click() }, icon('o-file', 'ic'), t('room.ownCopy'));
      stage.append(pick, this.ownBtn);
    }
    stage.append(this.video, this.msg);
    this.controls = new VideoControls(stage, this.video, { live: true, canSeek: false });
    // A play or pause the person pressed (not the stream starting by itself): the room hears it, so a
    // voted-in title's owner, who has the real player, follows (Room.onLocal decides).
    let userAt = 0;
    for (const ev of ['pointerdown', 'keydown']) stage.addEventListener(ev, () => (userAt = Date.now()), true);
    for (const ev of ['play', 'pause']) this.video.addEventListener(ev, () => { if (Date.now() - userAt < 800) this.onLocal(ev, this.state()); });
    // No picture after a while: say so instead of "Connecting…" forever.
    this.slowTimer = setTimeout(() => { if (!this.video.srcObject) this.msg.textContent = t('room.streamSlow'); }, 30000);
  }
  setStream(stream) {
    clearTimeout(this.slowTimer);
    this.video.srcObject = stream;
    this.video.play().catch(() => {});
    this.msg.remove();
  }
  state() { return { time: 0, paused: false, live: true }; }
  apply() {}
  setDuck(f, sec) { this.duck.to(f, sec); }
  destroy() { this.duck.stop(); clearTimeout(this.slowTimer); this.controls?.destroy(); this.video.srcObject = null; this.video.remove(); this.msg.remove(); this.ownBtn?.remove(); }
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
/** YouTube's embed in the app's own language, on this device only: a room and the history keep the plain address. */
const ytHl = (url) => (/youtube\.com\/embed\//.test(url) ? url + '&hl=' + YouTube.lang() : url);
/** What shows in the video's place until YouTube's page has come. */
function ytLoad(url, view) {
  const id = /embed\/([\w-]+)/.exec(url)?.[1] || '';
  const box = el('div', { class: 'yt-load', role: 'status' }, el('div', { class: 'yt-load-pic', style: `background-image:url("https://i.ytimg.com/vi/${id}/hqdefault.jpg")` }), el('div', { class: 'yt-load-in' }, el('div', { class: 'yt-load-ring' }), el('b', {}, t('yt.loadingVideo'))));
  view.addEventListener('dom-ready', () => box.remove(), { once: true });
  return box;
}
const noHl = (url) => String(url || '').replace(/(youtube\.com\/embed\/.*)&hl=[\w-]+$/, '$1');
class WebviewEngine {
  constructor(host, videoId) {
    this.listeners = {};
    this.ready = false;
    this.wantPlay = true;
    const q = new URLSearchParams({ autoplay: '1', playsinline: '1', rel: '0', modestbranding: '1', enablejsapi: '1', origin: EMBED_REFERRER.replace(/\/$/, '') });
    // The embed needs to know which site it is on; a desktop app has none, so name Sahra's own page.
    this.view = el('webview', { class: 'np-web', partition: 'persist:web', src: `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${q}`, httpreferrer: EMBED_REFERRER, useragent: navigator.userAgent });
    host.append(this.view);
    this.view.addEventListener('dom-ready', () => (this.ready = true));
    this.view.addEventListener('ipc-message', (e) => {
      const d = e.args[0] || {};
      if (d.event === 'attached') {
        this.attached = true;
        if (this.wantPlay) { this.wantPlay = false; this.send({ action: 'state', paused: false }); }
        if (this.duckF < 1) this.setDuck(this.duckF, 0);
        if (this.vol !== undefined) this.setVolume(this.vol);
      }
      this.emit(e.channel === 'wt-state' ? 'state' : 'video', d);
    });
    // Some songs are not allowed outside YouTube: if nothing plays, say so and move on.
    this.watchdog = setTimeout(() => { if (!this.attached) this.emit('video', { event: 'unavailable' }); }, 12000);
  }
  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  emit(ev, d) { (this.listeners[ev] || []).forEach((fn) => fn(d)); }
  send(cmd) { if (this.ready) this.view.send('wt-cmd', cmd); }
  setDuck(f, sec) { this.duckF = f; if (this.ready) this.view.send('wt-do', { op: 'duck', val: { f, sec } }); }
  /** The music player's own volume (0..1); voice ducking still works on top of it. */
  setVolume(v) { this.vol = v; if (this.ready) this.view.send('wt-do', { op: 'volume', val: v }); }
  destroy() { clearTimeout(this.watchdog); this.view.remove(); }
}

/* ---------- Audio-only music (opt-in) ----------
 * Same small interface as WebviewEngine (on/send/destroy, 'state' + 'video'
 * events), but the song plays in <audio> elements fed by direct stream URLs
 * from the main process (Innertube /player as visionOS), not in the YouTube
 * embed. Two elements (A/B) so the next song can be prefetched and started
 * with no gap, or crossfaded in. Both run through one Web Audio graph: a
 * 10-band EQ, then a loudness-normalisation gain, then the speakers.
 * The engine never advances the queue itself: when the prefetched next song
 * is ready it emits 'prefetched' and the adapter (which owns the queue and
 * the room broadcast) calls advance(). */
const AUDIO_EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
// Gains in dB, kept modest (<= 4 dB) so nothing clips or honks.
const AUDIO_EQ_PRESETS = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  Pop: [2, 2, 0, -1, 0, 0, 1, 2, 3, 2],
  Rock: [3, 3, 2, 0, -2, 0, 1, 3, 3, 2],
  Bass: [4, 4, 3, 1, 0, 0, 0, 0, 0, 0],
  Vocal: [-2, -2, -1, 0, 1, 2, 3, 3, 2, 1],
};

/** Song stream addresses, fetched once and kept for a while (YouTube's addresses last hours), so a song
 * that was prefetched, played before, or pressed a moment ago starts at once. Shared by every player. */
const AudioStreams = {
  map: new Map(),
  TTL: 3 * 3600e3,
  key(videoId) { return videoId + '|' + (typeof Music !== 'undefined' ? Music.quality() : 'high'); },
  get(videoId) {
    const k = this.key(videoId);
    const hit = this.map.get(k);
    if (hit && Date.now() - hit.at < this.TTL) return hit.p;
    const p = window.sahra.audio(videoId, typeof Music !== 'undefined' ? Music.quality() : 'high');
    this.map.set(k, { p, at: Date.now() });
    p.catch(() => { if (this.map.get(k)?.p === p) this.map.delete(k); }); // a failure is asked again next time
    if (this.map.size > 80) this.map.delete(this.map.keys().next().value);
    return p;
  },
  /** Start fetching early (a finger on a song, the next songs in the queue); errors stay quiet. */
  warm(videoId) {
    if (!videoId || !window.sahra?.audio || typeof settings === 'undefined' || settings.get().musicVideo === true) return;
    this.get(videoId).catch(() => {});
  },
  drop(videoId) { this.map.delete(this.key(videoId)); },
  /** The address of the song's HLS copy, for a song whose own file YouTube refuses; '' when there is none. */
  hls(videoId) { return window.sahra.audio(videoId, 'hls').then((r) => r?.hlsUrl || '', () => ''); },
};

/** Android only: copy Sahra's problem log (why a song went quiet, what was tried), to paste in a message. */
function soundLogItem() {
  if (!window.sahra?.diagText) return null;
  return {
    icon: 'i-sliders', label: t('ml.copyLog'),
    onclick: async () => {
      const text = await window.sahra.diagText();
      if (!text) return toast(t('ml.logEmpty'));
      try { await navigator.clipboard.writeText(text); toast(t('ml.logCopied'), 3000); } catch { toast(t('ml.logEmpty')); }
    },
  };
}

class AudioEngine {
  /** Waits before each new try at a song that went quiet (ms). */
  static RETRIES = [0, 1500, 4000, 8000, 15000];
  /** How long a song may wait for data before it is loaded again (ms). */
  static STALL_MS = 10000;

  constructor(host, videoId, { eq = 'Flat', xfade = 0, nextSong = () => null } = {}) {
    this.listeners = {};
    this.videoId = videoId;
    this.nextSong = nextSong;
    this.xfade = Math.max(0, Math.min(5, Number(xfade) || 0));
    this.eqPreset = AUDIO_EQ_PRESETS[eq] ? eq : 'Flat';
    this.suppressUntil = 0;
    this.pending = null; // a play/pause/seek that arrived before the stream loaded (e.g. a joining guest)
    this.failed = false;
    this.triedHls = false;
    this.xfading = false;
    this.nextStream = null;
    // Two elements with fixed gains: elA -> gainA, elB -> gainB. `cur`/`idle`
    // are just roles; the gains stay attached to their element, so a swap
    // never needs re-wiring — only the gain values change.
    this.elA = this.makeEl(host);
    this.elB = this.makeEl(host);
    this.cur = this.elA;
    this.idle = this.elB;
    this.gainA = null;
    this.gainB = null;
    this.load(videoId);
  }

  makeEl(host) {
    const a = el('audio', { preload: 'auto' });
    // Web Audio (EQ, loudness) hears a file from another site only when it is read with CORS. The desktop app
    // adds the header in main.js; on Android the native proxy does (SahraWebViewClient.isAudioOnlyStream).
    a.crossOrigin = 'anonymous';
    a.style.display = 'none';
    host.append(a);
    a.addEventListener('timeupdate', () => { if (a === this.activeEl()) { this.emit('state', this.readState(a)); this.settle(a); this.checkOutput(a); } if (a === this.cur) this.armNext(); });
    a.addEventListener('play', () => this.onMediaEvent(a, 'play'));
    a.addEventListener('pause', () => this.onMediaEvent(a, 'pause'));
    a.addEventListener('seeked', () => this.onMediaEvent(a, 'seek'));
    a.addEventListener('ended', () => { if (a === this.activeEl() && !this.xfading) this.onEnded(); });
    a.addEventListener('error', () => this.onElError(a));
    a.addEventListener('waiting', () => this.watchStall(a));
    a.addEventListener('stalled', () => this.watchStall(a));
    return a;
  }

  /** The song plays but its sound can stop reaching the speakers: the sound device changed (headphones, a
   * Bluetooth speaker, a call) and the Web Audio output stopped or was suspended. The song's clock then runs on
   * while the output's clock stands still. Wake the output; if it stays still, build the sound path again and
   * go on from the same second (the old path can't be moved to a new output). */
  checkOutput(a) {
    if (!this.ctx || a.paused || this.xfading) { this.outMark = null; return; }
    const now = { el: a.currentTime || 0, ctx: this.ctx.currentTime };
    const m = this.outMark;
    if (!m || now.el < m.el) { this.outMark = now; return; }
    if (now.ctx > m.ctx + 0.05) { this.outMark = now; return; } // the output is running
    const stuck = now.el - m.el;
    if (stuck > 1 && this.ctx.state !== 'closed') this.ctx.resume().catch(() => {});
    if (stuck > 4) {
      window.sahra?.diag?.('music output stopped', this.ctx.state, this.videoId, 'at', Math.round(now.el));
      this.outMark = null;
      if (this.rebuiltFor !== this.videoId) { this.rebuiltFor = this.videoId; this.rebuilds = 0; }
      if (this.rebuilds++ < 2) this.rebuild(now.el); // at most twice a song: a device that never runs it won't loop
    }
  }

  /** A new sound path (audio elements and Web Audio graph) for this song, from `at` seconds. */
  rebuild(at) {
    const host = this.elA.parentNode;
    if (!host) return;
    clearTimeout(this.xfadeTimer);
    this.destroyHls();
    for (const a of [this.elA, this.elB]) { try { a.pause(); } catch {} a.removeAttribute('src'); a.load(); a.remove(); }
    if (this.ctx) this.ctx.close().catch(() => {});
    this.ctx = null; this.gainA = null; this.gainB = null; this.eq = null; this.normGain = null; this.duckGain = null;
    this.elA = this.makeEl(host);
    this.elB = this.makeEl(host);
    this.cur = this.elA;
    this.idle = this.elB;
    this.nextStream = null;
    this.xfading = false;
    this.load(this.videoId, at);
  }

  gainFor(a) { return a === this.elA ? this.gainA : this.gainB; }
  activeEl() { return this.xfading ? this.idle : this.cur; }

  readState(a = this.activeEl()) {
    return { time: a.currentTime || 0, paused: a.paused, duration: Number.isFinite(a.duration) && a.duration > 0 ? a.duration : undefined };
  }

  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  emit(ev, d) { (this.listeners[ev] || []).forEach((fn) => fn(d)); }

  onMediaEvent(a, event) {
    if (a !== this.activeEl() || Date.now() < this.suppressUntil) return;
    this.emit('video', { event, ...this.readState(a) });
    this.emit('state', this.readState(a));
  }

  ensureGraph() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return; // no Web Audio: the elements still play, just without EQ/normalisation
    this.ctx = new AC();
    // Suspended or interrupted by the system while the song should play: start it again.
    this.ctx.onstatechange = () => {
      const a = this.activeEl();
      if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed' && a && !a.paused) this.ctx.resume().catch(() => {});
    };
    this.srcA = this.ctx.createMediaElementSource(this.elA);
    this.srcB = this.ctx.createMediaElementSource(this.elB);
    this.gainA = this.ctx.createGain();
    this.gainB = this.ctx.createGain();
    this.gainB.gain.value = 0; // the idle element starts silent
    this.eq = AUDIO_EQ_FREQS.map((f, i) => {
      const b = this.ctx.createBiquadFilter();
      b.type = i === 0 ? 'lowshelf' : i === AUDIO_EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
      b.frequency.value = f;
      b.Q.value = 1;
      return b;
    });
    this.normGain = this.ctx.createGain();
    this.srcA.connect(this.gainA);
    this.srcB.connect(this.gainB);
    this.gainA.connect(this.eq[0]);
    this.gainB.connect(this.eq[0]);
    this.eq.reduce((prev, b) => (prev.connect(b), b));
    this.eq[this.eq.length - 1].connect(this.normGain);
    // Voice ducking, last in line so the EQ and loudness are untouched.
    this.duckGain = this.ctx.createGain();
    this.duckGain.gain.value = (this.duckF ?? 1) * (this.vol ?? 1);
    for (const a of [this.elA, this.elB]) a.volume = 1;
    this.normGain.connect(this.duckGain);
    this.duckGain.connect(this.ctx.destination);
    this.setEq(this.eqPreset);
  }

  /** Voice ducking: glide the whole output to f (1 = as it was). */
  setDuck(f, sec = 0) {
    this.duckF = f;
    const out = f * (this.vol ?? 1);
    if (this.duckGain) {
      const g = this.duckGain.gain, t = this.ctx.currentTime;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(out, t + Math.max(0.01, sec));
    } else if (!this.ctx) for (const a of [this.elA, this.elB]) a.volume = out; // no Web Audio: the elements have no volume of their own here
  }

  /** The music player's own volume (0..1), under voice ducking. */
  setVolume(v) { this.vol = Math.max(0, Math.min(1, Number(v))); this.setDuck(this.duckF ?? 1, 0.05); }

  /** The queue changed (a song added, moved, removed, repeat turned on): drop a prefetched song that
   * is no longer the next one, and fetch the right one. */
  refreshNext() {
    if (this.xfading) return;
    const want = this.nextSong?.();
    if (this.nextStream && this.nextStream.song.videoId === want?.videoId) return;
    this.nextStream = null;
    if (this.idle.getAttribute('src')) { this.idle.removeAttribute('src'); this.idle.load(); }
    this.prefetchNext();
  }

  /** Loudness normalisation: bring the song to -14 LUFS. loudnessDb is dB above
   * that target (positive = louder), so the correction is its negative, clamped
   * to a sane range so a badly-tagged track never goes silent or deafening. */
  applyLoudness(loudnessDb) {
    if (!this.normGain || !Number.isFinite(loudnessDb)) return;
    const db = Math.max(-10, Math.min(6, -loudnessDb));
    this.normGain.gain.setTargetAtTime(Math.pow(10, db / 20), this.ctx.currentTime, 0.1);
  }

  /** One menu for how the song sounds: sound only or with the video, quality, EQ, crossfade. */
  soundMenu() {
    const xfName = (n) => (n === 0 ? t('ml.gapless') : t('ml.xfadeN', { n }));
    const pick = (title, list, cur, name, set) => Sheet.open({
      title, items: list.map((v) => ({ label: name(v), on: v === cur, onclick: () => set(v) })),
    });
    const items = [
      { icon: 'i-music', label: t('ml.audioOnly'), on: this.audioOnly, onclick: () => this.setAudioOnly(!this.audioOnly) },
      !this.audioOnly ? { icon: 'i-tv', label: t('ml.showVideo'), on: this.root.classList.contains('show-video'), onclick: () => this.root.classList.toggle('show-video') } : null,
      null,
      { icon: 'i-sliders', label: t('ml.quality') + ': ' + t('ml.q.' + Music.quality()), onclick: () => pick(t('ml.quality'), ['high', 'normal', 'low'], Music.quality(), (q) => t('ml.q.' + q), (q) => { settings.set({ musicQuality: q }); toast(t('ml.qualityNext')); }) },
    ];
    if (this.audioOnly) {
      items.push(
        { icon: 'i-sliders', label: t('ml.eq') + ': ' + this.eqPreset, onclick: () => pick(t('ml.eq'), Object.keys(AUDIO_EQ_PRESETS), this.eqPreset, (p) => p, (p) => this.setEq(p)) },
        { icon: 'i-sliders', label: t('ml.xfade') + ': ' + xfName(this.xfade), onclick: () => pick(t('ml.xfade'), [0, 1, 2, 3, 4, 5], this.xfade, xfName, (n) => this.setXfade(n)) });
    }
    const log = soundLogItem();
    if (log) items.push(null, log);
    Sheet.open({ title: t('ml.sound'), items: items.filter((it, i, a) => it || (i > 0 && a[i - 1])) });
  }

  setEq(preset) {
    if (!AUDIO_EQ_PRESETS[preset]) return;
    this.eqPreset = preset;
    if (!this.eq) return;
    const t = this.ctx.currentTime;
    AUDIO_EQ_PRESETS[preset].forEach((g, i) => this.eq[i].gain.setTargetAtTime(g, t, 0.05));
  }

  setXfade(sec) { this.xfade = Math.max(0, Math.min(5, Number(sec) || 0)); }
  /** Room sync speed (MusicAdapter.setSyncRate); the browser keeps the song's pitch. */
  setRate(r) { this.rate = r; this.activeEl().playbackRate = r; }

  /** at: where to start (seconds), for a song whose address ran out mid-song and is asked again. */
  async load(videoId, at = 0) {
    this.videoId = videoId;
    if (at > 1) this.pending = { ...this.pending, time: at, paused: false };
    this.failed = false;
    this.triedHls = false;
    this.loaded = false;
    this.stream = null;
    clearTimeout(this.watchdog);
    clearTimeout(this.stallTimer); this.stallTimer = null;
    this.watchdog = setTimeout(() => { if (!this.loaded && !this.failed) this.fail(at, 'slow'); }, 15000);
    let stream;
    try {
      stream = await AudioStreams.get(videoId);
    } catch (e) {
      if (this.videoId !== videoId) return; // another song started meanwhile
      return this.fail(at, 'address');
    }
    if (this.videoId !== videoId) return;
    if (!this.cur.isConnected) return; // destroyed while fetching
    this.stream = stream;
    this.ensureGraph();
    this.applyLoudness(stream.loudnessDb);
    this.attachStream(this.cur, stream);
    // No room command waiting: play as soon as the element can (like the embed's autoplay).
    if (!this.pending) this.playEl(this.cur);
    this.prefetchNext();
  }

  attachStream(a, stream) {
    this.destroyHls();
    a.src = stream.url;
    a.load();
    a.addEventListener('loadedmetadata', () => {
      this.loaded = true;
      this.playedId = this.videoId; // this song played once: a later cut is worth more tries
      clearTimeout(this.watchdog);
      // A room command that arrived before the stream loaded (a guest joining
      // mid-song): apply it now that seeking/playing can work.
      if (this.pending) {
        const p = this.pending;
        this.pending = null;
        this.send(p);
      }
      this.emit('state', this.readState(a));
    }, { once: true });
  }

  playEl(a) {
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
    a.playbackRate = this.rate || 1; // a new song in the element starts at normal speed
    a.play().catch(() => { /* autoplay may need a click; the play button retries */ });
  }

  /** Fetch the next queue song's stream URL while this one plays, so `ended`
   * can start it at once. A failure here is silent: the next song fetches its
   * stream on demand when it starts. */
  async prefetchNext() {
    const song = this.nextSong?.();
    if (!song || song.videoId === this.videoId) return;
    try {
      const stream = await AudioStreams.get(song.videoId);
      if (!this.idle.isConnected || this.idle.src || this.nextStream) return; // song already changed
      this.nextStream = { song, ...stream };
      this.armNext();
    } catch { /* on-demand fetch at next() covers it */ }
  }

  /** The next song starts loading only near the end of this one. Loaded at the start and left waiting for
   * minutes, YouTube cut it off a second after it began: it went quiet and started over. */
  armNext() {
    const n = this.nextStream, a = this.cur;
    if (!n || this.xfading || this.idle.getAttribute('src')) return;
    const left = Number.isFinite(a.duration) && a.duration > 0 ? a.duration - (a.currentTime || 0) : Infinity;
    if (left > 45) return;
    this.idle.src = n.url;
    this.idle.load();
  }

  onEnded() {
    if (this.nextStream && this.idle.readyState >= 2) {
      this.emit('video', { event: 'prefetched', song: this.nextStream.song, ...this.readState(this.idle) });
      return;
    }
    this.emit('video', { event: 'ended', ...this.readState(this.cur) });
  }

  /** Start the prefetched song now. Called by the adapter, which owns the
   * queue: it must advance Music.index and broadcast the new source first,
   * so prefetchNext() below already looks at the song after the new one. */
  advance() {
    const next = this.nextStream;
    if (!next) return false;
    this.nextStream = null;
    const oldEl = this.cur, newEl = this.idle;
    if (!newEl.getAttribute('src')) { newEl.src = next.url; newEl.load(); } // a jump to the very end: load it now
    this.applyLoudness(next.loudnessDb);
    this.videoId = next.song.videoId;
    this.loaded = true;
    this.stream = next; // its hlsUrl is the error fallback for this song
    this.triedHls = false;
    this.playedId = next.song.videoId; // prefetched: it plays from here, so a later cut gets the full tries
    clearTimeout(this.stallTimer); this.stallTimer = null; clearTimeout(this.retryTimer);
    if (this.xfade > 0 && this.ctx && this.gainA && this.gainB) {
      // Crossfade: both play, gains ramp over xfade seconds, then the old one stops.
      this.xfading = true;
      this.playEl(newEl);
      const t = this.ctx.currentTime, dur = this.xfade;
      const gOld = this.gainFor(oldEl), gNew = this.gainFor(newEl);
      gOld.gain.cancelScheduledValues(t);
      gNew.gain.cancelScheduledValues(t);
      gOld.gain.setValueAtTime(gOld.gain.value, t);
      gNew.gain.setValueAtTime(gNew.gain.value, t);
      gOld.gain.linearRampToValueAtTime(0, t + dur);
      gNew.gain.linearRampToValueAtTime(1, t + dur);
      this.xfadeTimer = setTimeout(() => this.finishAdvance(oldEl, newEl), dur * 1000 + 100);
    } else {
      if (this.ctx && this.gainA) {
        this.gainFor(newEl).gain.value = 1;
        this.gainFor(oldEl).gain.value = 0;
      }
      this.playEl(newEl);
      this.finishAdvance(oldEl, newEl);
    }
    this.emit('state', this.readState(newEl));
    this.prefetchNext();
    return true;
  }

  finishAdvance(oldEl, newEl) {
    clearTimeout(this.xfadeTimer);
    this.xfading = false;
    // Roles swap first, so the old element's pause is ignored as a non-active element.
    this.cur = newEl;
    this.idle = oldEl;
    if (this.hlsEl === oldEl) this.destroyHls();
    try { oldEl.pause(); } catch {}
    oldEl.removeAttribute('src');
    oldEl.load();
    if (this.ctx && this.gainA) {
      this.gainFor(newEl).gain.value = 1;
      this.gainFor(oldEl).gain.value = 0;
    }
    this.emit('state', this.readState(this.cur));
    this.prefetchNext(); // crossfade finishes later: prefetch the song after the new one now
  }

  onElError(a) {
    if (a !== this.activeEl() || this.failed) return;
    // A refused stream (403) or a cut-off progressive URL: try the HLS audio
    // playlist first (hls.js is already bundled for IPTV), then give up.
    const at = a.currentTime || 0; // the song goes on from here, not from its start
    window.sahra?.diag?.('music error', a.error?.code || '', this.videoId, 'at', Math.round(at));
    if (this.stream?.hls && !this.triedHls && window.Hls && Hls.isSupported()) {
      this.triedHls = true;
      this.playHls(a, at);
      return;
    }
    this.fail(at);
  }

  async playHls(a, at) {
    const id = this.videoId, url = await AudioStreams.hls(id);
    if (a !== this.activeEl() || this.videoId !== id || this.failed || !a.isConnected) return;
    if (url) {
      const hls = new Hls();
      this.hls = hls;
      this.hlsEl = a;
      hls.loadSource(url);
      hls.attachMedia(a);
      hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) this.fail(a.currentTime || at); });
      hls.on(Hls.Events.MANIFEST_PARSED, () => { if (at > 1) { this.suppressUntil = Date.now() + 1500; try { a.currentTime = at; } catch {} } this.playEl(a); });
      return;
    }
    this.fail(at);
  }

  /** The song stopped to wait for data. Most waits end in a second; one that lasts while the song should be
   * playing means the stream is stuck (no error comes when a connection just goes silent): load it again
   * from the same second. */
  watchStall(a) {
    if (a !== this.activeEl() || this.xfading || !this.loaded || this.failed || this.stallTimer) return;
    const t0 = a.currentTime || 0;
    this.stallTimer = setTimeout(() => {
      this.stallTimer = null;
      if (a !== this.activeEl() || this.xfading || this.failed || a.paused || a.ended) return;
      if ((a.currentTime || 0) > t0 + 0.5) return; // it went on
      this.fail(a.currentTime || t0, 'stall');
    }, AudioEngine.STALL_MS);
  }

  /** Playing well again for a while after a cut: the next cut gets its tries afresh. */
  settle(a) {
    if (this.retries && this.retryFor === this.videoId && (a.currentTime || 0) > (this.retryAt || 0) + 30) this.retries = 0;
  }

  /** The stream cannot play: hand back to the embed player for this song. */
  fail(at = 0, why = 'error') {
    if (this.failed) return;
    clearTimeout(this.stallTimer); this.stallTimer = null;
    const id = this.videoId;
    if (this.retryFor !== id) { this.retryFor = id; this.retries = 0; }
    // A song that played and then went quiet (in a car the signal drops all the time): try again from the same
    // second, a few times, waiting longer each time and for the network to come back. A song that never
    // started gets one more try, as before, then the embed player takes over.
    const max = this.playedId === id ? AudioEngine.RETRIES.length : 1;
    if ((this.stream || this.playedId === id) && this.retries < max) {
      const n = ++this.retries;
      this.retryAt = at;
      window.sahra?.diag?.('music retry', n, why, id, 'at', Math.round(at), navigator.onLine === false ? 'offline' : '');
      // A stall keeps its address the first time (the network dropped); an error may mean it ran out.
      if (why !== 'stall' || n > 1) AudioStreams.drop(id);
      const go = () => { if (this.videoId === id && !this.failed && this.cur.isConnected) this.load(id, at); };
      const wait = AudioEngine.RETRIES[n - 1];
      if (navigator.onLine === false) {
        // No network at all: start as soon as it is back (or after a while, in case the flag is wrong).
        let done = false;
        const once = () => { if (done) return; done = true; window.removeEventListener('online', once); clearTimeout(this.retryTimer); go(); };
        window.addEventListener('online', once);
        this.retryTimer = setTimeout(once, Math.max(wait, 20000));
      } else if (wait) {
        clearTimeout(this.retryTimer);
        this.retryTimer = setTimeout(go, wait);
      } else go();
      return;
    }
    window.sahra?.diag?.('music gave up', why, id, 'at', Math.round(at));
    this.failed = true;
    clearTimeout(this.watchdog);
    this.emit('video', { event: 'audio-failed', ...this.readState(this.cur) });
  }

  send(cmd) {
    if (!this.loaded && !this.failed) { this.pending = { ...this.pending, ...cmd }; return; }
    this.suppressUntil = Date.now() + 600;
    const a = this.activeEl();
    try {
      if (cmd.time !== undefined && Math.abs(a.currentTime - cmd.time) > 0.3) a.currentTime = cmd.time;
      if (cmd.paused === false) this.playEl(a);
      if (cmd.paused === true) a.pause();
    } catch { /* seeking before metadata loads */ }
    this.emit('state', this.readState(a));
  }

  destroyHls() { try { this.hls?.destroy(); } catch {} this.hls = null; this.hlsEl = null; }

  destroy() {
    clearTimeout(this.watchdog); clearTimeout(this.stallTimer); clearTimeout(this.retryTimer);
    clearTimeout(this.xfadeTimer);
    this.destroyHls();
    for (const a of [this.elA, this.elB]) {
      try { a.pause(); } catch {}
      a.removeAttribute('src');
      a.load();
      a.remove();
    }
    if (this.ctx) this.ctx.close().catch(() => {});
  }
}

/* ---------- Android: songs in Android's own music player ----------
 * The same small interface as AudioEngine, but the song plays in Media3 ExoPlayer (SahraPlayer.java), the
 * player YouTube Music, NewPipe and most Android music apps use, not in an <audio> element of this page:
 * - Android's audio focus is held for the whole listening, so a phone call pauses the song and the sound comes
 *   back by itself after it (in the web view the sound never came back: only a new song brought it).
 * - The next song waits in the same player and starts by itself, gapless, even with the phone locked in the car
 *   (no new player is built and no Play is pressed between two songs).
 * - A far skip is a new byte range from YouTube's server; a refused address is asked again here, from the same
 *   second. No Web Audio between the song and the speakers, so no song can play in silence.
 * The page still owns the queue: the player only ever holds this song and the next one. */
class NativeAudioEngine {
  static RETRIES = [0, 1500, 4000, 8000, 15000];

  constructor(host, videoId, { eq = 'Flat', nextSong = () => null } = {}) {
    this.native = true;
    this.listeners = {};
    this.api = window.sahra.player;
    this.nextSong = nextSong;
    this.eqPreset = AUDIO_EQ_PRESETS[eq] ? eq : 'Flat';
    this.vol = 1;
    this.duckF = 1;
    this.alive = true;
    this.pending = null;
    this.nextStream = null;
    this.st = { pos: 0, dur: 0, playing: false, want: true, buffering: true, suppressed: false, at: Date.now() };
    this.lastNative = null;
    this.suppressUntil = 0;
    this.off = this.api.onEvent((e) => this.onNative(e));
    this.timer = setInterval(() => { if (this.alive && this.st.playing) this.emit('state', this.readState()); }, 250);
    this.cmd('eq', { db: AUDIO_EQ_PRESETS[this.eqPreset] });
    this.cmd('rate', { v: 1 }); // Android's player goes on from the song before, with its speed
    this.load(videoId);
  }

  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  emit(ev, d) { (this.listeners[ev] || []).forEach((fn) => fn(d)); }
  cmd(op, d = {}) { if (this.alive || op === 'detach') this.api.cmd({ op, ...d }); }

  readState() {
    const s = this.st;
    const time = s.pos / 1000 + (s.playing ? Math.max(0, Date.now() - s.at) / 1000 * (this.rate || 1) : 0);
    return { time: s.dur > 0 ? Math.min(time, s.dur / 1000) : time, paused: !s.want, duration: s.dur > 0 ? s.dur / 1000 : undefined };
  }

  /** at: where to start (seconds): a song asked again after its address ran out goes on from where it was. */
  async load(videoId, at = 0, { hls = false } = {}) {
    this.videoId = videoId;
    this.failed = false;
    this.issued = false;
    this.started = false;
    clearTimeout(this.watchdog);
    // Nothing at all after 20 s (no answer from YouTube or the network): treat it like a failure.
    this.watchdog = setTimeout(() => { if (this.alive && this.videoId === videoId && !this.started) this.fail(at, 'slow'); }, 20000);
    let stream;
    try {
      const hlsUrl = hls ? await AudioStreams.hls(videoId) : '';
      if (hlsUrl) stream = { ...this.stream, hlsUrl };
      else { hls = false; stream = await AudioStreams.get(videoId); }
    } catch { if (this.alive && this.videoId === videoId) this.fail(at, 'address'); return; }
    if (!this.alive || this.videoId !== videoId) return;
    this.stream = stream;
    const p = this.pending;
    this.pending = null;
    const from = p?.time !== undefined ? p.time : at;
    const play = p?.paused !== true;
    this.st = { ...this.st, id: videoId, pos: Math.round(from * 1000), want: play, playing: false, at: Date.now() };
    this.issued = true;
    this.cmd('load', { item: { id: videoId, url: hls ? stream.hlsUrl : stream.url, hls, ldb: stream.loudnessDb }, at: Math.round(from * 1000), play });
    this.applyVolume();
    this.emit('state', this.readState());
    this.prefetchNext();
  }

  /** The song after this one goes into Android's player now, so it starts by itself when this one ends. */
  async prefetchNext() {
    const song = this.nextSong?.();
    if (!song || song.videoId === this.videoId) { if (this.nextStream || this.nextSent !== null) { this.nextStream = null; this.nextSent = null; this.cmd('next', { item: null }); } return; }
    if (this.nextStream?.song.videoId === song.videoId) return;
    let stream;
    try { stream = await AudioStreams.get(song.videoId); } catch { return; } // it is fetched when it starts, as before
    if (!this.alive || this.nextSong?.()?.videoId !== song.videoId) return;
    this.nextStream = { song, ...stream };
    this.nextSent = song.videoId;
    this.cmd('next', { item: { id: song.videoId, url: stream.url, ldb: stream.loudnessDb } });
  }

  /** The queue changed (a song added, moved, removed, repeat or the sleep timer): the right next song goes in. */
  refreshNext() {
    const want = this.nextSong?.();
    if (want && this.nextStream?.song.videoId === want.videoId) return;
    // The old next song leaves Android's player at once, so it can't start while the new one is being fetched.
    if (this.nextSent) { this.nextSent = null; this.cmd('next', { item: null }); }
    this.nextStream = null;
    this.prefetchNext();
  }

  onNative(e) {
    if (!this.alive || !e) return;
    if (e.type === 'state') {
      if (e.id && e.id !== this.videoId) return; // a report about the song before
      this.lastNative = e;
      if (e.playing || e.pos > 0) this.started = true;
      this.st = { ...this.st, pos: e.pos, dur: e.dur > 0 ? e.dur : this.st.dur, playing: !!e.playing, want: !!e.want, buffering: !!e.buffering, suppressed: !!e.suppressed, at: Date.now() };
      if (e.playing) { this.settle(); clearTimeout(this.watchdog); }
      return this.emit('state', this.readState());
    }
    if (e.type === 'advanced') {
      // The next song started by itself in Android's player: the screen, the queue and the room follow it.
      const n = this.nextStream?.song.videoId === e.id ? this.nextStream : null;
      const song = n?.song || Music.queue.find((x) => x.videoId === e.id) || { videoId: e.id };
      this.nextStream = null;
      this.nextSent = null;
      this.videoId = e.id;
      if (n) this.stream = n;
      this.retries = 0;
      this.st = { ...this.st, pos: 0, dur: 0, at: Date.now() };
      return this.emit('video', { event: 'prefetched', song, time: 0, paused: false });
    }
    if (e.type === 'ended') {
      if (e.id && e.id !== this.videoId) return;
      this.st = { ...this.st, playing: false, want: false };
      return this.emit('video', { event: 'ended', ...this.readState() });
    }
    if (e.type === 'pwr') {
      if (e.id && e.id !== this.videoId) return;
      this.st = { ...this.st, want: !!e.want, pos: e.pos ?? this.st.pos, at: Date.now() };
      // Our own presses are known already; a pause by Android (headphones out, another app took the sound for good)
      // is the person's or the phone's, and the room hears it like a press.
      if (e.reason === 'user' || e.reason === 'end' || Date.now() < this.suppressUntil) return;
      return this.emit('video', { event: e.want ? 'play' : 'pause', reason: e.reason, ...this.readState() });
    }
    if (e.type === 'error') {
      if (e.id && e.id !== this.videoId) {
        // The song queued next could not load: it is fetched again when its turn comes.
        if (this.nextStream?.song.videoId === e.id) { AudioStreams.drop(e.id); this.nextStream = null; this.nextSent = null; }
        return;
      }
      window.sahra?.diag?.('music error', e.code || '', e.http || '', this.videoId, 'at', Math.round((e.pos || 0) / 1000));
      return this.fail((e.pos || this.st.pos) / 1000, 'error', e.http);
    }
  }

  /** Playing well again for a while after a cut: the next cut gets its tries afresh. */
  settle() {
    if (this.retries && this.retryFor === this.videoId && this.readState().time > (this.retryAt || 0) + 30) this.retries = 0;
  }

  /** The song could not play from here: ask YouTube for a new address and go on from the same second, a few
   * times, waiting longer each time and for the network to come back; then YouTube's HLS copy; then the embed. */
  fail(at = 0, why = 'error', http = 0) {
    if (this.failed || !this.alive) return;
    clearTimeout(this.watchdog);
    const id = this.videoId;
    if (this.retryFor !== id) { this.retryFor = id; this.retries = 0; }
    const max = NativeAudioEngine.RETRIES.length;
    if (this.retries < max) {
      const n = ++this.retries;
      this.retryAt = at;
      window.sahra?.diag?.('music retry', n, why, http || '', id, 'at', Math.round(at), navigator.onLine === false ? 'offline' : '');
      // A refused address (403/410) has run out: a new one; refused again, YouTube's HLS copy of the song.
      if (why !== 'error' || http || n > 1) AudioStreams.drop(id);
      const useHls = (http === 403 || http === 410) && n >= 2 && this.stream?.hls;
      const go = () => { if (this.alive && this.videoId === id && !this.failed) this.load(id, at, { hls: !!useHls }); };
      const wait = NativeAudioEngine.RETRIES[n - 1];
      clearTimeout(this.retryTimer);
      if (navigator.onLine === false) {
        let done = false;
        const once = () => { if (done) return; done = true; window.removeEventListener('online', once); clearTimeout(this.retryTimer); go(); };
        window.addEventListener('online', once);
        this.retryTimer = setTimeout(once, Math.max(wait, 20000));
      } else if (wait) this.retryTimer = setTimeout(go, wait);
      else go();
      return;
    }
    window.sahra?.diag?.('music gave up', why, id, 'at', Math.round(at));
    this.failed = true;
    this.emit('video', { event: 'audio-failed', ...this.readState() });
  }

  send(cmd) {
    if (!this.issued) { this.pending = { ...this.pending, ...cmd }; return; }
    this.suppressUntil = Date.now() + 800;
    const now = this.readState();
    if (cmd.time !== undefined && Math.abs(now.time - cmd.time) > 0.3) {
      this.cmd('seek', { ms: Math.round(cmd.time * 1000) });
      this.st = { ...this.st, pos: Math.round(cmd.time * 1000), at: Date.now() };
    }
    if (cmd.paused === false) { this.cmd('play'); this.st = { ...this.st, want: true }; }
    if (cmd.paused === true) { this.cmd('pause'); this.st = { ...this.st, pos: Math.round(this.readState().time * 1000), want: false, playing: false, at: Date.now() }; }
    this.emit('state', this.readState());
  }

  applyVolume() { this.cmd('volume', { v: Math.max(0, Math.min(1, (this.duckF ?? 1) * (this.vol ?? 1))) }); }
  setDuck(f) { this.duckF = f; this.applyVolume(); }
  setVolume(v) { this.vol = Math.max(0, Math.min(1, Number(v))); this.applyVolume(); }
  setEq(preset) { if (!AUDIO_EQ_PRESETS[preset]) return; this.eqPreset = preset; this.cmd('eq', { db: AUDIO_EQ_PRESETS[preset] }); }
  /** Room sync speed (MusicAdapter.setSyncRate); Android's player keeps the song's pitch. */
  setRate(r) {
    this.st = { ...this.st, pos: Math.round(this.readState().time * 1000), at: Date.now() };
    this.rate = r;
    this.cmd('rate', { v: r });
  }
  setXfade() { /* Android's player goes from song to song gapless; crossfade is a desktop setting */ }

  /** The adapter took the song Android's player already started (see 'advanced'): only the next one is left to queue. */
  advance() { this.prefetchNext(); return true; }

  destroy() {
    this.alive = false;
    clearInterval(this.timer); clearTimeout(this.watchdog); clearTimeout(this.retryTimer);
    this.off?.();
    // Paused now, stopped in a few seconds unless the next song's screen loads one: Android's audio focus stays
    // with Sahra from one song to the next (letting it go between songs is what upset the car).
    this.api.cmd({ op: 'detach', ms: 4000 });
  }
}

/** The song screen moves like a sheet over the page it came from: while it is pulled down (or up from the
 * mini player) that page shows behind it, and when it closes the page is simply there, with no second
 * animation. */
const SongSheet = {
  peekEl: null,
  sheet() { return $('#s-player .player'); },
  /** Show the page under the song screen (the one Back returns to). */
  peek() {
    const name = App.stack[App.stack.length - 1] || 'menu';
    const s = $('#s-' + name);
    if (!s || s.classList.contains('active') || s === this.peekEl) return;
    this.unpeek();
    s.classList.add('peek');
    App.settleScreen(s);
    this.peekEl = s;
  },
  unpeek() { this.peekEl?.classList.remove('peek'); this.peekEl = null; },
  /** Slide the sheet to `y` (px, or a CSS length) with the closing/opening curve; then `done`. */
  slide(y, done, ms = 260) {
    const sh = this.sheet();
    if (!sh) return done?.();
    sh.classList.remove('np-dragging');
    sh.classList.add('np-leaving');
    sh.style.transitionDuration = ms + 'ms';
    sh.style.transform = typeof y === 'number' ? `translateY(${y}px)` : y;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { sh.classList.remove('np-leaving'); sh.style.transitionDuration = ''; done?.(); }, ms);
  },
  reset() { const sh = this.sheet(); if (sh) { sh.style.transform = ''; sh.style.opacity = ''; sh.classList.remove('np-dragging', 'np-leaving', 'np-closing'); } },
  /** Close the song screen into the mini player (music keeps playing). */
  close() {
    const sh = this.sheet();
    if (!sh || sh.classList.contains('np-closing') || App.screen !== 'player') return;
    this.peek();
    sh.classList.add('np-closing');
    this.slide('translateY(100%)', () => {
      App.back({ instant: true });
      this.reset();
      this.unpeek();
    }, 240);
  },
  /** Open the song screen from the mini player: it rises from the bottom over the page. */
  open() {
    if (App.screen === 'player' || Player.kind !== 'music') return;
    App.go('player', { instant: true });
    this.peek();
    const sh = this.sheet();
    if (!sh || matchMedia('(prefers-reduced-motion: reduce)').matches) return this.unpeek();
    sh.style.transition = 'none';
    sh.style.transform = 'translateY(100%)';
    void sh.offsetHeight;
    sh.style.transition = '';
    this.slide('translateY(0px)', () => { this.reset(); this.unpeek(); }, 300);
  },
  /** The mini player pulled up with a finger: the song screen follows it. Returns handlers for the drag. */
  dragFromMini(startY) {
    App.go('player', { instant: true });
    this.peek();
    const sh = this.sheet();
    const h = innerHeight;
    if (sh) { sh.style.transition = 'none'; sh.classList.add('np-dragging'); sh.style.transform = `translateY(${h}px)`; void sh.offsetHeight; sh.style.transition = ''; }
    return {
      move: (y) => { if (sh) sh.style.transform = `translateY(${Math.max(0, h - (startY - y) - 70)}px)`; },
      end: (y, v) => {
        const pulled = startY - y;
        if (pulled > h * 0.22 || v < -0.45) this.slide('translateY(0px)', () => { this.reset(); this.unpeek(); }, 240);
        else this.slide(`translateY(${h}px)`, () => { App.back({ instant: true }); this.reset(); this.unpeek(); }, 220);
      },
    };
  },
};

class MusicAdapter {
  constructor(stage, { source }) {
    this.src = source;
    this.born = Date.now();
    this.onLocal = () => {};
    this.last = { time: 0, paused: true, rate: 1, live: false, duration: toSeconds(source.duration) };
    // The song should be playing: true for a song that starts by itself, false once the person (or the room's
    // host, or the sleep timer) paused it. Android presses Play for a song that should play but sat waiting
    // (MusicService "kick"), which happened between two songs in the car with the phone locked.
    this.wantPlay = true;
    this.lines = [];
    this.wordEls = [];
    this.curWord = -1;
    this.lyricOffset = 0;
    this.loadLyricOffset();
    // Audio-only mode (opt-in, default off): remembered in settings; the embed
    // player is exactly as before when it is off.
    const s = settings.get();
    // Songs play as sound only unless you asked for the video: it starts much faster (no video page to load).
    this.audioOnly = s.musicVideo !== true;
    this.eqPreset = AUDIO_EQ_PRESETS[s.audioEq] ? s.audioEq : 'Flat';
    this.xfade = Math.max(0, Math.min(5, Number(s.audioXfade) || 0));
    this.fellBack = false;
    this.tab = 'lyrics';
    // A downloaded song shows its saved picture (with no internet too).
    const art = ((typeof Offline !== 'undefined' && Offline.artOf(source)) || source.art || '').replace(/"/g, '%22');
    this.root = el('div', { class: 'np-music' });
    this.bg = el('div', { class: 'np-bg', style: art ? `background-image:url("${art}")` : '' });
    this.cover = el('div', { class: 'np-cover', style: art ? `background-image:url("${art}")` : '' });
    this.songEl = el('h2', { class: 'np-song' }, source.title);
    this.artistEl = el('p', { class: 'np-artist' }, [source.artist, source.album].filter(Boolean).join(' · '));
    this.playBtn = el('button', { class: 'np-play', type: 'button', 'aria-label': t('mp.playPause'), onclick: () => this.toggle() }, icon('i-play'));
    this.seek = el('input', { class: 'np-seek', type: 'range', min: 0, max: 1000, value: 0, 'aria-label': t('mp.position') });
    this.tCur = el('span', { class: 'num' }, '0:00');
    this.tDur = el('span', { class: 'num' }, source.duration || '');
    this.panel = el('div', { class: 'np-panel' });
    // Each tab has an icon over its name; phones show them stacked so all four fit in one even row
    // (wide screens keep the plain words).
    const tabBtn = (key, ic, label, ...more) => el('button', { class: 'tab' + (key === 'lyrics' ? ' active' : ''), type: 'button', 'data-t': key, title: label, onclick: () => this.showTab(key) },
      el('span', { class: 'np-tab-ic' }, icon(ic), ...more), el('span', { class: 'np-tab-label' }, label));
    this.tabs = el('div', { class: 'seg np-tabs' },
      tabBtn('lyrics', 'i-mic', t('ml.lyricsTab')),
      tabBtn('next', 'i-queue-next', t('ml.upNext')),
      tabBtn('alike', 'i-radio', t('mp.alike')),
      tabBtn('queue', 'i-list', t('ml.queueTab'), this.qCount = el('i', { class: 'np-qcount hidden' })),
      tabBtn('comments', 'i-chat', t('ytw.comments')));
    // Phones and narrow windows: the lyrics and queue under the song fold away and open when you want them
    // (closed at first; your choice stays from song to song). Wide screens keep the panel beside the song.
    this.foldBtn = el('button', { class: 'np-fold', type: 'button', onclick: () => this.setPanelOpen(!this.root.classList.contains('panel-open')) }, icon('i-chevron-down'));
    const videoBtn = el('button', { class: 'btn btn-glass btn-sm' + (this.audioOnly ? ' hidden' : ''), type: 'button', onclick: () => { this.root.classList.toggle('show-video'); videoBtn.classList.toggle('on'); } }, t('ml.cmVideo'));
    this.videoBtn = videoBtn;
    this.audioBtn = el('button', { class: 'btn btn-glass btn-sm' + (this.audioOnly ? ' on' : ''), type: 'button', 'aria-pressed': String(this.audioOnly), title: t('ml.audioOnly'), onclick: () => this.setAudioOnly(!this.audioOnly) }, t('ml.audioOnly'));
    this.eqSel = el('select', { class: 'input select-quiet np-audio-sel', 'aria-label': t('ml.eq'), onchange: (e) => this.setEq(e.target.value) },
      Object.keys(AUDIO_EQ_PRESETS).map((p) => el('option', { value: p, selected: p === this.eqPreset || undefined }, p)));
    this.xfadeSel = el('select', { class: 'input select-quiet np-audio-sel', 'aria-label': t('ml.xfade'), onchange: (e) => this.setXfade(Number(e.target.value)) },
      [0, 1, 2, 3, 4, 5].map((n) => el('option', { value: n, selected: n === this.xfade || undefined }, n === 0 ? t('ml.gapless') : t('ml.xfadeN', { n }))));
    // EQ and crossfade only apply in audio mode; the toggle restarts the song.
    this.qualSel = el('select', { class: 'input select-quiet np-audio-sel', 'aria-label': t('ml.quality'), onchange: (e) => { settings.set({ musicQuality: e.target.value }); toast(t('ml.qualityNext')); } },
      ['high', 'normal', 'low'].map((q) => el('option', { value: q, selected: q === Music.quality() || undefined }, t('ml.q.' + q))));
    this.audioRow = el('div', { class: 'np-audio' + (this.audioOnly ? '' : ' hidden') },
      el('label', { class: 'np-audio-label' }, t('ml.quality'), this.qualSel),
      el('label', { class: 'np-audio-label' }, t('ml.eq'), this.eqSel),
      el('label', { class: 'np-audio-label' }, t('ml.xfade'), this.xfadeSel));
    const song = () => this.song();
    const act = (cls, ic, label, fn) => el('button', { class: 'np-act ' + cls, type: 'button', 'aria-label': label, title: label, onclick: fn }, icon(ic));
    this.shufBtn = el('button', { class: 'np-mode', type: 'button', 'aria-label': t('music.shuffle'), title: t('music.shuffle'), onclick: () => { Music.setShuffle(!Music.shuffle); this.syncModes(); } }, icon('i-shuffle'));
    this.repBtn = el('button', { class: 'np-mode', type: 'button', 'aria-label': t('ml.repeatAll'), title: t('ml.repeatAll'), onclick: () => { Music.cycleRepeat(); this.syncModes(); } }, icon('i-repeat'));
    this.likeBtn = act('np-like', 'i-heart', t('ml.like'), () => MusicUI.toggleLike(song()));
    this.dislikeBtn = act('np-dislike', 'i-dislike', t('ml.dislike'), () => MusicUI.toggleDislike(song()));
    this.addBtn = el('button', { class: 'btn np-add', type: 'button', onclick: () => MusicUI.addToPlaylist([song()]) }, icon('i-playlist-add'), t('ml.addTo'));
    // The song that is playing goes into the new room by itself (room.js shareCurrent).
    Room.warm(); // a room may be asked for from here: its server is awake by then
    this.roomBtn = el('button', { class: 'btn btn-primary np-room' + (Room.inRoom ? ' hidden' : ''), type: 'button', onclick: async () => {
      this.roomBtn.disabled = true;
      try { await App.ensureRoom(); } finally { this.roomBtn.disabled = false; this.syncModes(); }
    } }, icon('i-users'), t('mp.together'));
    this.sleepBtn = act('np-sleep', 'i-moon', t('ml.sleep'), () => MusicUI.sleepMenu());
    this.moreBtn = act('', 'i-more', t('ml.more'), () => MusicUI.songMenu(song()));
    this.volBtn = act('np-volbtn', 'i-volume', t('ml.mute'), () => { Music.toggleMute(); this.syncModes(); });
    this.volRange = el('input', { class: 'np-vol', type: 'range', min: 0, max: 100, value: Math.round(Music.effVolume() * 100), 'aria-label': t('ml.volume'),
      oninput: (e) => { Music.setVolume(e.target.value / 100); this.syncModes(); } });
    this.volBox = el('div', { class: 'np-volbox' }, this.volBtn, this.volRange);
    // Sound only, the video, quality, EQ and crossfade live in one menu (they used to be white boxes on the card).
    this.soundBtn = act('np-soundbtn', 'i-sliders', t('ml.sound'), () => this.soundMenu());
    this.root.append(this.bg,
      el('div', { class: 'np-main' },
        el('div', { class: 'np-left' },
          el('div', { class: 'np-media' }, this.cover),
          el('div', { class: 'np-meta' }, el('div', { class: 'np-names' }, this.songEl, this.artistEl), this.likeBtn),
          el('div', { class: 'np-time', dir: 'ltr' }, this.tCur, this.seek, this.tDur),
          el('div', { class: 'np-controls', dir: 'ltr' },
            this.shufBtn,
            el('button', { class: 'np-skip', type: 'button', 'aria-label': t('mp.prev'), onclick: () => Music.prev() }, icon('i-prev')),
            this.playBtn,
            el('button', { class: 'np-skip', type: 'button', 'aria-label': t('mp.next'), onclick: () => Music.next() }, icon('i-next')),
            this.repBtn),
          el('div', { class: 'np-big' }, this.roomBtn, this.addBtn),
          el('div', { class: 'np-actions' },
            this.dislikeBtn, this.sleepBtn, this.volBox, this.soundBtn, this.moreBtn)),
        el('div', { class: 'np-right glass' }, el('div', { class: 'np-right-head' }, this.tabs, this.foldBtn), this.panel)));
    this.setPanelOpen(settings.get().musicPanelOpen === true, { quiet: true });
    stage.append(this.root);
    this.animateIn(source);
    this.bindSwipe();
    // The top-left button makes the song small (a down arrow, as in other music players); the music keeps playing.
    const pb = $('#playerBack');
    if (pb) { pb.querySelector('use')?.setAttribute('href', '#i-chevron-down'); pb.setAttribute('aria-label', t('ml.minimise')); pb.title = t('ml.minimise'); pb.classList.add('np-min'); }

    this.engine = this.createEngine();
    this.wireEngine(this.engine);
    this.syncModes();
    this.seek.addEventListener('input', () => { this.scrubbing = true; this.tCur.textContent = fmtTime(this.seek.value / 1000 * this.last.duration); });
    this.seek.addEventListener('change', () => { this.scrubbing = false; this.seekTo(this.seek.value / 1000 * this.last.duration); });
    this.loadLyrics();
    this.renderQueue();
    if (Music.fullLyrics) this.toggleFullLyrics(true); // stays open from song to song
  }

  createEngine() {
    if (window.SAHRA_PREVIEW) return new PreviewEngine(this.last.duration);
    // A downloaded song plays from its file when there is no internet, even with the video chosen.
    if (this.audioOnly || (typeof Offline !== 'undefined' && Offline.has(this.src.videoId) && !navigator.onLine)) {
      // The song that comes next by itself: none for a guest in a room (the host leads) or with the sleep timer at the song's end.
      const nextSong = () => (Music.guest() || Music.sleep?.end ? null : Music.upcoming());
      // Android: Android's own music player (see NativeAudioEngine). Desktop: the page's audio elements.
      if (window.sahra?.player) return new NativeAudioEngine(this.root.querySelector('.np-media'), this.src.videoId, { eq: this.eqPreset, nextSong });
      return new AudioEngine(this.root.querySelector('.np-media'), this.src.videoId, {
        eq: this.eqPreset, xfade: this.xfade, nextSong,
      });
    }
    return new WebviewEngine(this.root.querySelector('.np-media'), this.src.videoId);
  }

  wireEngine(engine) {
    if (this.duckF < 1) engine.setDuck?.(this.duckF, 0); // a new engine (audio-only switch, fallback) starts ducked too
    if (Music.effVolume() < 1) engine.setVolume?.(Music.effVolume());
    engine.on('state', (d) => this.update(d));
    engine.on('video', (d) => {
      this.update(d);
      if (d.event === 'play') this.wantPlay = true;
      // A pause that isn't the song's end (a call, headphones out, the person): don't start it again by itself.
      if (d.event === 'pause' && !(d.duration && d.time >= d.duration - 1.5) && Date.now() - this.born > 1500) this.wantPlay = false;
      if (d.event === 'ended') return Music.ended();
      if (d.event === 'unavailable') { toast(t('music.unavailable')); return Music.next(); }
      if (d.event === 'audio-failed') return this.fallbackToEmbed();
      if (d.event === 'prefetched') return this.advanceTo(d.song);
      // Ignore YouTube Music's own autoplay while the song loads, or a joining guest would rewind everyone.
      if (['play', 'pause', 'seek'].includes(d.event) && Date.now() - this.born > 4000) this.onLocal(d.event, this.state());
    });
  }

  setAudioOnly(on) {
    this.audioOnly = !!on;
    settings.set({ musicVideo: !this.audioOnly });
    // Rebuild the adapter for the same song with the other engine (restarts the song), with no movement.
    Music.change = 'same';
    Music.start();
  }

  /** One menu for how the song sounds: sound only or with the video, quality, EQ, crossfade. */
  soundMenu() {
    const xfName = (n) => (n === 0 ? t('ml.gapless') : t('ml.xfadeN', { n }));
    const pick = (title, list, cur, name, set) => Sheet.open({
      title, items: list.map((v) => ({ label: name(v), on: v === cur, onclick: () => set(v) })),
    });
    const items = [
      { icon: 'i-music', label: t('ml.audioOnly'), on: this.audioOnly, onclick: () => this.setAudioOnly(!this.audioOnly) },
      !this.audioOnly ? { icon: 'i-tv', label: t('ml.showVideo'), on: this.root.classList.contains('show-video'), onclick: () => this.root.classList.toggle('show-video') } : null,
      null,
      { icon: 'i-sliders', label: t('ml.quality') + ': ' + t('ml.q.' + Music.quality()), onclick: () => pick(t('ml.quality'), ['high', 'normal', 'low'], Music.quality(), (q) => t('ml.q.' + q), (q) => { settings.set({ musicQuality: q }); toast(t('ml.qualityNext')); }) },
    ];
    if (this.audioOnly) {
      items.push({ icon: 'i-sliders', label: t('ml.eq') + ': ' + this.eqPreset, onclick: () => pick(t('ml.eq'), Object.keys(AUDIO_EQ_PRESETS), this.eqPreset, (p) => p, (p) => this.setEq(p)) });
      // Android's player goes from song to song gapless (no crossfade there).
      if (!this.engine?.native) items.push({ icon: 'i-sliders', label: t('ml.xfade') + ': ' + xfName(this.xfade), onclick: () => pick(t('ml.xfade'), [0, 1, 2, 3, 4, 5], this.xfade, xfName, (n) => this.setXfade(n)) });
    }
    const log = soundLogItem();
    if (log) items.push(null, log);
    Sheet.open({ title: t('ml.sound'), items: items.filter((it, i, a) => it || (i > 0 && a[i - 1])) });
  }

  setEq(preset) {
    if (!AUDIO_EQ_PRESETS[preset]) return;
    this.eqPreset = preset;
    settings.set({ audioEq: preset });
    this.engine.setEq?.(preset);
  }

  setXfade(sec) {
    this.xfade = Math.max(0, Math.min(5, Number(sec) || 0));
    settings.set({ audioXfade: this.xfade });
    this.engine.setXfade?.(this.xfade);
  }

  /** The audio stream could not play: swap this song to the embed player,
   * exactly as if audio mode had never been on. Only once per song. */
  fallbackToEmbed() {
    // With no internet the video can't load either: skip to the next song that is downloaded.
    if (!navigator.onLine && typeof Offline !== 'undefined') { toast(t('off.cantPlay'), 3000); return Music.next(); }
    if (this.fellBack || !this.audioOnly) return;
    this.fellBack = true;
    toast(t('mp.videoInstead'), 4000);
    this.engine.destroy();
    this.audioOnly = false;
    this.audioBtn.classList.remove('on');
    this.audioBtn.setAttribute('aria-pressed', 'false');
    this.audioRow.classList.add('hidden');
    this.videoBtn.classList.remove('hidden');
    this.root.classList.remove('show-video');
    this.engine = new WebviewEngine(this.root.querySelector('.np-media'), this.src.videoId);
    this.wireEngine(this.engine);
  }

  /** The prefetched next song is ready: start it now (gapless, or crossfaded)
   * and tell the room, without rebuilding the screen. Only the person leading
   * the queue advances it — a guest waits for the host's song change, exactly
   * as with Music.next(). */
  advanceTo(song) {
    if (Room.inRoom && !Room.isOwner && Room.source?.kind === 'music') return; // guest: the host leads
    if (this.engine.native) {
      // Android's player already started this song by itself: the queue follows it (it only ever holds the song
      // Music.upcoming() named, unless the queue changed in the same moment).
      let k = Music.upcomingIndex();
      if (!song || Music.queue[k]?.videoId !== song.videoId) k = song ? Music.queue.findIndex((x, i) => i > Music.index && x.videoId === song.videoId) : -1;
      if (k < 0 && song) k = Music.queue.findIndex((x) => x.videoId === song.videoId);
      if (k < 0) return Music.next();
      Music.index = k;
      this.engine.advance();
    } else {
      // Repeat one, the sleep timer at the song's end, or a queue changed since the prefetch: decide as at any song's end.
      if (!song || Music.repeat === 'one' || Music.sleep?.end || song.videoId !== Music.upcoming()?.videoId) return Music.ended();
      const was = Music.index;
      Music.index = Music.upcomingIndex(); // before advance(), so its prefetch looks past the new song
      if (!this.engine.advance?.()) { Music.index = was; return Music.next(); } // prefetch went stale: fetch on demand
    }
    MusicUI.stats.play(song);
    Music.recordHistory(song);
    this.src = { kind: 'music', videoId: song.videoId, title: song.title, artist: song.artist, album: song.album, art: song.art, duration: song.duration };
    Player.source = this.src;
    const oldArt = this.artNow;
    const art = (song.art || '').replace(/"/g, '%22');
    this.artNow = art;
    this.playChange(oldArt, 1);
    this.bg.style.backgroundImage = art ? `url("${art}")` : '';
    this.cover.style.backgroundImage = art ? `url("${art}")` : '';
    this.songEl.textContent = song.title;
    this.artistEl.textContent = [song.artist, song.album].filter(Boolean).join(' · ');
    this.last = { time: 0, paused: false, rate: 1, live: false, duration: toSeconds(song.duration) };
    this.wantPlay = true;
    this.seek.value = 0;
    this.tCur.textContent = '0:00';
    this.tDur.textContent = song.duration || '';
    this.syncModes();
    this.lines = [];
    this.wordEls = [];
    this.lineEls = undefined;
    this.cur = -1;
    this.curWord = -1;
    this.lyrics = null;
    this.trans = null;
    this.loadLyricOffset();
    this.loadLyrics();
    this.renderQueue();
    this.renderComments();
    Room.setSource(this.src); // the room follows the new song, as after Music.start()
    this.update({});
  }

  update(d) {
    this.last = { ...this.last, ...d, duration: Number.isFinite(d.duration) && d.duration > 0 ? d.duration : this.last.duration };
    // The button's picture changes only when the state does. It used to be drawn again on every tick of the
    // song (four times a second), so a press that began on the old picture ended on a new one and the
    // click never happened: Pause worked one time and not the next.
    const pIc = this.last.paused ? 'i-play' : 'i-pause';
    if (this.playIc !== pIc) { this.playIc = pIc; this.playBtn.replaceChildren(icon(pIc)); }
    this.root.classList.toggle('paused', this.last.paused);
    if (!this.scrubbing && this.last.duration) {
      this.seek.value = Math.round((this.last.time / this.last.duration) * 1000);
      this.tCur.textContent = fmtTime(this.last.time);
      this.tDur.textContent = fmtTime(this.last.duration);
    }
    this.highlight();
    MusicNotify.sync(this);
    MusicMini.sync();
    // Listening time for the stats: counted while the song plays, saved every 20 seconds.
    const now = Date.now();
    if (!this.last.paused && this.lastTick) {
      const add = Math.min(2, (now - this.lastTick) / 1000);
      this.listened = (this.listened || 0) + add;
      // The person's own YouTube Music history (yt-history.js): once 30 seconds of this play were heard.
      if (typeof YtHistory !== 'undefined' && this.src?.videoId) {
        if (this.heardAt > YtHistory.AFTER && this.last.time < 2) YtHistory.again(this.src.videoId); // repeat one: a new play
        YtHistory.heard(this.src.videoId, 'music', add);
      }
    }
    this.heardAt = this.last.time;
    this.lastTick = now;
    if (this.listened >= 20) this.flushListened();
    if (Music.sleep?.at && now >= Music.sleep.at) Music.sleepNow();
  }

  flushListened() {
    if (this.listened > 0) MusicUI.stats.listen(this.src, this.listened);
    if (this.listened > 0 && typeof Activity !== 'undefined') Activity.music(this.src, this.listened); // the yearly recap (activity.js)
    this.listened = 0;
  }

  /** The song on screen, as a song (for liking, playlists, the menu). */
  song() {
    const s = this.src || {};
    const q = Music.current?.videoId === s.videoId ? Music.current : null;
    return { ...(q || {}), videoId: s.videoId, title: s.title, artist: s.artist, album: s.album, duration: s.duration, art: s.art };
  }

  setVolume(v) { this.engine.setVolume?.(v); }

  /** Shuffle, repeat, like, sleep and volume buttons show their state. */
  syncModes() {
    if (!this.shufBtn) return;
    const guest = Music.guest();
    this.roomBtn.classList.toggle('hidden', Room.inRoom);
    this.shufBtn.classList.toggle('on', Music.shuffle);
    this.shufBtn.disabled = guest;
    this.repBtn.classList.toggle('on', Music.repeat !== 'off');
    this.repBtn.disabled = guest;
    this.repBtn.replaceChildren(icon(Music.repeat === 'one' ? 'i-repeat-one' : 'i-repeat'));
    const rl = t(Music.repeat === 'all' ? 'ml.repeatAll' : Music.repeat === 'one' ? 'ml.repeatOne' : 'ml.repeatOff');
    this.repBtn.title = rl; this.repBtn.setAttribute('aria-label', rl);
    const s = this.song();
    const liked = MusicUI.isLiked(s), disliked = MusicUI.isDisliked(s);
    this.likeBtn.classList.toggle('on', liked);
    this.likeBtn.replaceChildren(icon(liked ? 'i-heart-fill' : 'i-heart'));
    this.likeBtn.setAttribute('aria-pressed', String(liked));
    this.dislikeBtn.classList.toggle('on', disliked);
    this.dislikeBtn.replaceChildren(icon(disliked ? 'i-dislike-fill' : 'i-dislike'));
    this.sleepBtn.classList.toggle('on', !!Music.sleep);
    const v = Music.effVolume();
    this.volBtn.replaceChildren(icon(v === 0 ? 'i-volume-off' : 'i-volume'));
    if (document.activeElement !== this.volRange) this.volRange.value = Math.round(v * 100);
    this.volRange.style.setProperty('--v', Math.round(v * 100) + '%');
  }

  /** Drag the song screen down to make it small (the music keeps playing in the mini player), like
   * other music apps. Touch only; the lyrics, the queue and the sliders keep their own dragging. */
  bindSwipe() {
    const root = this.root;
    const sheet = root.closest('.player') || root; // the whole song screen moves, its top bar too
    let start = null, dragging = false, swiping = false, last = null, prev = null, scroller = null;
    // The nearest box under the finger that scrolls: the screen only follows the finger down once that box is at its top.
    const scrollerOf = (node) => {
      for (let n = node; n && n !== root; n = n.parentElement) {
        if (n.scrollHeight > n.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n;
      }
      return null;
    };
    const reset = () => {
      sheet.classList.remove('np-dragging');
      sheet.style.transform = '';
      this.cover.style.transform = '';
      this.cover.style.transition = '';
    };
    const swallowClick = () => {
      const stop = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      root.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => root.removeEventListener('click', stop, { capture: true }), 400);
    };
    root.addEventListener('touchstart', (e) => {
      start = null;
      if (e.touches.length !== 1 || e.target.closest('.np-right, input, select, textarea, .np-web, .show-video .np-media, .lyrics-full .np-lyrics')) return;
      const p = e.touches[0];
      scroller = scrollerOf(e.target);
      start = { x: p.clientX, y: p.clientY, t: Date.now(), onCover: !!e.target.closest('.np-cover'), atTop: !scroller || scroller.scrollTop <= 0 };
      last = prev = { y: p.clientY, x: p.clientX, t: Date.now() };
      dragging = swiping = false;
    }, { passive: true });
    root.addEventListener('touchmove', (e) => {
      if (!start) return;
      const p = e.touches[0];
      const dx = p.clientX - start.x, dy = p.clientY - start.y;
      prev = last; last = { y: p.clientY, x: p.clientX, t: Date.now() };
      if (!dragging && !swiping) {
        if (dy > 8 && dy > Math.abs(dx) && start.atTop && (!scroller || scroller.scrollTop <= 0)) {
          dragging = true;
          start.y = p.clientY; // follow from here, with no jump
          sheet.classList.add('np-dragging');
          SongSheet.peek(); // the page under the song shows through as it comes down
        } else if (start.onCover && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          swiping = true;
          start.x = p.clientX;
          this.cover.style.transition = 'none';
        } else if (Math.abs(dx) > 14 || Math.abs(dy) > 14) { start = null; return; }
      }
      if (dragging) {
        e.preventDefault(); // the page under the finger must not scroll or pull to refresh
        const d = Math.max(0, p.clientY - start.y);
        sheet.style.transform = `translateY(${d}px)`;
      } else if (swiping) {
        e.preventDefault();
        const d = p.clientX - start.x;
        this.cover.style.transform = `translateX(${d}px) rotate(${d / 40}deg)`;
      }
    }, { passive: false });
    const end = () => {
      if (!start) return;
      const v = last && prev && last.t > prev.t ? (last.y - prev.y) / (last.t - prev.t) : 0; // px per ms, at the end of the move
      const vx = last && prev && last.t > prev.t ? (last.x - prev.x) / (last.t - prev.t) : 0;
      const dy = (last?.y ?? start.y) - start.y, dx = (last?.x ?? start.x) - start.x;
      start = null;
      if (swiping) {
        swiping = false;
        swallowClick();
        const rtl = document.documentElement.dir === 'rtl';
        if (Math.abs(dx) > 70 || Math.abs(vx) > 0.5) {
          // Like other players: swipe the cover toward the start for the next song, the other way for the one before.
          const toNext = rtl ? dx > 0 : dx < 0;
          this.cover.style.transition = 'transform 180ms var(--ease), opacity 180ms';
          this.cover.style.transform = `translateX(${dx > 0 ? 120 : -120}%)`;
          this.cover.style.opacity = '0';
          setTimeout(() => { this.cover.style.opacity = ''; reset(); if (Player.adapter === this) (toNext ? Music.next() : Music.prev()); }, 160);
        } else {
          this.cover.style.transition = 'transform 260ms var(--ease)';
          this.cover.style.transform = '';
        }
        return;
      }
      if (!dragging) return;
      dragging = false;
      swallowClick();
      if (dy > 110 || (v > 0.45 && dy > 30)) this.minimise();
      else SongSheet.slide('translateY(0px)', () => { SongSheet.reset(); SongSheet.unpeek(); }, 220);
    };
    root.addEventListener('touchend', end);
    root.addEventListener('touchcancel', end);
  }

  /** Make the song screen small: it slides down and the music keeps playing in the mini player. */
  minimise() { SongSheet.close(); }


  // Our own buttons: the page script mutes its echo for 700ms, so report to the room here.
  toggle() {
    const paused = !this.last.paused;
    this.wantPlay = !paused;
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

  state() {
    // The engine's own second: the last report can be a quarter of a second old. (Just after a skip, or before the
    // song loads, the engine is not there yet: the second asked for counts.)
    const now = this.engine?.readState?.().time;
    const time = now !== undefined && Math.abs(now - this.last.time) < 1 ? now : this.last.time;
    return { time, paused: this.last.paused, rate: 1, live: false };
  }

  /** Room sync speed (see MediaAdapter.setSyncRate): songs a little apart from the room's come together unheard. */
  setSyncRate(base, nudge, ahead = 0) {
    if (!this.engine?.setRate) return; // the YouTube Music page (video on) plays at its own speed
    const r = syncRate(base, nudge, ahead);
    this.syncBase = nudge ? base : null;
    if (Math.abs((this.engine.rate || 1) - r) > 0.001) this.engine.setRate(r);
  }

  /** Android pressing Play for a song that should be playing but isn't (see wantPlay). A song at its very end
   * is left alone: the next one is on its way, and Play there would start this one again from the top. */
  kick() {
    if (!this.wantPlay) return;
    const d = this.last.duration;
    if (d && this.last.time >= d - 1.5) return;
    window.sahra?.diag?.('music kick', this.src?.videoId || '', 'at', Math.round(this.last.time || 0), 'paused', !!this.last.paused);
    this.engine.send({ action: 'state', paused: false });
    if (this.last.paused) { this.last.paused = false; this.onLocal('play', this.state()); }
    this.update({});
  }

  async apply(cmd) {
    const needSeek = cmd.time !== undefined && Math.abs(this.last.time - cmd.time) > 1;
    this.engine.send({ action: needSeek ? 'seek' : 'state', time: cmd.time, paused: cmd.paused });
    if (needSeek) this.last.time = cmd.time;
    if (cmd.paused !== undefined) { this.last.paused = cmd.paused; this.wantPlay = !cmd.paused; }
    this.update({});
  }

  /** Opens or folds the lyrics and queue under the song (phones and narrow windows only). */
  setPanelOpen(on, { quiet } = {}) {
    this.root.classList.toggle('panel-open', on);
    this.foldBtn.setAttribute('aria-expanded', String(on));
    const label = t(on ? 'ml.panelClose' : 'ml.panelOpen');
    this.foldBtn.setAttribute('aria-label', label); this.foldBtn.title = label;
    if (quiet) return;
    settings.set({ musicPanelOpen: on });
    if (on) requestAnimationFrame(() => this.root.querySelector('.np-right')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  }

  narrow() { return matchMedia('(max-width: 900px)').matches; }

  showTab(t) {
    // A tab tapped while the panel is folded opens it.
    if (this.narrow() && !this.root.classList.contains('panel-open')) this.setPanelOpen(true);
    this.tab = t;
    $$('.tab', this.tabs).forEach((b) => b.classList.toggle('active', b.dataset.t === t));
    if (t === 'comments') return this.renderComments();
    if (t === 'alike') return this.renderAlike();
    t === 'lyrics' ? this.renderLyrics() : this.renderQueue();
  }

  /** Songs like the one playing (its radio). Asked for only when this tab opens; a song pressed here starts its own queue. */
  async renderAlike() {
    if (this.tab !== 'alike') return;
    const id = this.src.videoId, note = (...x) => this.panel.replaceChildren(el('p', { class: 'np-note' }, ...x));
    if (Music.guest()) return note(t('mp.guest', { p: Room.nameOf(Room.source?.ownerId) }));
    if (this.alike?.id !== id) {
      this.panel.replaceChildren(App.spinner());
      const songs = (await YTM.queue({ videoId: id }).catch(() => [])).filter((s) => s.videoId !== id && !MusicUI.isDisliked(s));
      if (this.src.videoId !== id) return;
      if (songs.length) this.alike = { id, songs };
      if (!this.root.isConnected || this.tab !== 'alike') return;
      if (!songs.length) return note(t('mp.alikeFail'), ' ', el('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: () => this.renderAlike() }, t('mp.retry')));
    }
    const songs = this.alike.songs;
    this.panel.replaceChildren(el('ol', { class: 'song-list compact' }, songs.map((s, i) => Music.songRow(s, i, () => Music.play(songs, i, { from: t('mp.alike') }), false, null, { addQueue: true }))));
    this.panel.scrollTop = 0;
  }

  /** YouTube Music's comments for what is playing. A song and its official music video each have their own,
   *  as in YouTube Music: a Song / Video switch when both exist, starting on the one playing. */
  async renderComments() {
    if (this.tab !== 'comments') return;
    const song = this.src;
    const id = song.videoId;
    const here = () => this.root.isConnected && this.tab === 'comments' && this.src.videoId === id;
    const head = el('div', { class: 'np-cm-head' });
    const list = el('div', { class: 'np-cm-list' }, App.spinner());
    this.panel.replaceChildren(el('div', { class: 'np-cm' }, head, list));
    this.panel.scrollTop = 0;
    if (!id || !window.sahra?.ytWeb || typeof YTWatch === 'undefined') return list.replaceChildren(el('p', { class: 'np-note' }, t('yt.loadError')));
    const pair = await YTM.pair(song);
    if (!here()) return;
    const sides = [{ videoId: id, type: pair.type || 'song' }];
    if (pair.other) sides.push(pair.other);
    sides.sort((a, b) => (a.type === 'song' ? 0 : 1) - (b.type === 'song' ? 0 : 1));
    this.cmSide = this.cmSide?.of === id ? this.cmSide : { of: id, videoId: id, sort: 0 };
    // Comments come as YouTube's own page shows them; times in them (1:20) move the song there.
    const view = Object.create(YTWatch);
    view.seek = (sec) => { if (sec >= 0 && this.cmSide.videoId === id) this.seekTo(sec); };
    view.drawerReplies = (x, btn) => this.cmReplies(view, x, btn);
    const load = async () => {
      const side = this.cmSide;
      const sortRow = el('div', { class: 'np-cm-sort' });
      head.replaceChildren(
        sides.length > 1 ? el('div', { class: 'np-cm-sides seg' }, sides.map((x) => el('button', { class: 'tab' + (x.videoId === side.videoId ? ' active' : ''), type: 'button',
          onclick: () => { if (x.videoId === this.cmSide.videoId) return; this.cmSide = { of: id, videoId: x.videoId, sort: 0 }; load(); } }, t(x.type === 'song' ? 'ml.cmSong' : 'ml.cmVideo')))) : null,
        sortRow);
      list.replaceChildren(App.spinner());
      const j = await YouTube.webCached('next:' + side.videoId, 30 * 60000, 'next', { videoId: side.videoId }).catch(() => null);
      if (!here() || this.cmSide !== side) return;
      const d = j ? YTParse.watch(j) : null;
      if (!d) return list.replaceChildren(el('p', { class: 'np-note' }, t('yt.loadError')));
      if (!d.commentsToken) return list.replaceChildren(el('p', { class: 'np-note' }, t('ytw.commentsOff')));
      const first = await YTWatch.fetchComments(d.commentsToken);
      if (!here() || this.cmSide !== side) return;
      const count = YTWatch.countOnly(first?.count || d.commentsCount || '');
      const show = (c) => {
        if (!c) return list.replaceChildren(el('p', { class: 'np-note' }, t('yt.loadError')));
        if (!c.items.length) return list.replaceChildren(el('p', { class: 'np-note' }, t('ytw.noComments')));
        list.replaceChildren(...c.items.map((x) => view.comment(x)));
        this.cmMore(list, c.more, () => here() && this.cmSide === side, (x) => view.comment(x));
      };
      sortRow.replaceChildren(count ? el('span', { class: 'muted num' }, count) : el('span'),
        ...(first?.sort?.length > 1 ? first.sort.map((s, i) => el('button', { class: 'ytw-chip' + (side.sort === i ? ' on' : ''), type: 'button', onclick: async () => {
          if (side.sort === i) return;
          side.sort = i;
          sortRow.querySelectorAll('.ytw-chip').forEach((b, k) => b.classList.toggle('on', k === i));
          list.replaceChildren(App.spinner());
          const c = await YTWatch.fetchComments(s.token);
          if (here() && this.cmSide === side && side.sort === i) show(c);
        } }, i === 0 ? t('ytw.top') : t('ytw.newest'))) : []));
      show(first);
    };
    load();
  }

  /** Loads the next comments when the end of the list scrolls into view. */
  cmMore(list, token, still, draw) {
    if (!token) return;
    const mark = el('div', { class: 'ytw-dr-end' });
    list.append(mark);
    const io = new IntersectionObserver(async (es) => {
      if (!es.some((x) => x.isIntersecting)) return;
      io.disconnect();
      mark.replaceChildren(App.spinner());
      const r = await YTWatch.fetchComments(token);
      mark.remove();
      if (!still()) return;
      if (r?.items?.length) list.append(...r.items.map(draw));
      this.cmMore(list, r?.more || '', still, draw);
    }, { root: this.panel, rootMargin: '400px' });
    io.observe(mark);
  }

  /** A comment's replies, opened under it. */
  async cmReplies(view, x, btn) {
    const node = btn?.closest('.ytw-cm');
    if (!node) return;
    const body = node.querySelector('.ytw-cm-body');
    const open = body.querySelector('.np-cm-replies');
    if (open) { open.remove(); btn.classList.remove('open'); return; }
    btn.classList.add('open');
    const box = el('div', { class: 'np-cm-replies' }, App.spinner());
    body.append(box);
    const r = await YTWatch.fetchComments(x.repliesToken);
    box.replaceChildren(...(r?.items?.length ? r.items.map((y) => view.comment(y, true)) : [el('p', { class: 'np-note' }, t('yt.loadError'))]));
    let tok = r?.more || '';
    const more = () => tok ? el('button', { class: 'ytw-rep-btn', type: 'button', onclick: async (e) => {
      e.currentTarget.replaceWith(App.spinner());
      const n = await YTWatch.fetchComments(tok);
      box.querySelector('.spinner')?.remove();
      tok = n?.more || '';
      if (n?.items?.length) box.append(...n.items.map((y) => view.comment(y, true)));
      const m = more(); if (m) box.append(m);
    } }, el('span', {}, t('ytw.moreReplies'))) : null;
    const m = more(); if (m) box.append(m);
  }

  async loadLyrics() {
    if (this.tab === 'lyrics') this.panel.replaceChildren(el('p', { class: 'np-note' }, t('mp.lyricsWait')));
    const src = this.src;
    const show = (ly) => {
      if (!this.root.isConnected || this.src.videoId !== src.videoId) return;
      this.lyrics = ly;
      this.lines = (ly && ly.lines.filter((l) => l.line)) || [];
      if (this.tab === 'lyrics') this.renderLyrics();
    };
    const ly = await YTM.lyrics(src);
    show(ly);
    // Better ones (timed word by word) from a slower source take their place, unless the words are being read translated.
    if (ly?.more) YTM.betterLyrics(src, ly).then((b) => { if (b && !this.trans) show(b); });
    // The next song's words are ready before it starts.
    setTimeout(() => { const n = Player.adapter === this && navigator.onLine && Music.upcoming(); if (n?.videoId) YTM.lyrics(n); }, 4000);
  }

  /** Timing offset (seconds) for lyric highlighting only, per song. Stored in
   * localStorage under 'sahra.lyricOffset' as { videoId: seconds }. */
  loadLyricOffset() {
    try {
      const all = JSON.parse(localStorage.getItem('sahra.lyricOffset') || '{}');
      const v = Number(all[this.src.videoId]);
      this.lyricOffset = Number.isFinite(v) ? Math.max(-5, Math.min(5, v)) : 0;
    } catch { this.lyricOffset = 0; }
  }
  saveLyricOffset() {
    try {
      const all = JSON.parse(localStorage.getItem('sahra.lyricOffset') || '{}');
      all[this.src.videoId] = this.lyricOffset;
      localStorage.setItem('sahra.lyricOffset', JSON.stringify(all));
    } catch { /* private mode or quota: the offset just won't survive a restart */ }
  }
  setLyricOffset(v) {
    // Steps of 0.5s, clamped to −5s..+5s.
    this.lyricOffset = Math.max(-5, Math.min(5, Math.round(v * 2) / 2));
    this.saveLyricOffset();
    if (this.offsetLabel) this.offsetLabel.textContent = this.fmtOffset();
    this.highlight();
  }
  fmtOffset() {
    const v = this.lyricOffset || 0;
    return t('mp.sec', { n: v === 0 ? '0.0' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(1) });
  }

  renderLyrics() {
    if (this.tab !== 'lyrics') return;
    if (!this.lyrics) return this.panel.replaceChildren(el('p', { class: 'np-note' }, this.lyrics === null ? t('mp.lyricsNone') : t('mp.lyricsWait')));
    if (!this.lines.length) {
      return this.panel.replaceChildren(
        this.lyrics.plain ? el('div', { class: 'lyric-offset' }, el('span', { class: 'lyric-tools' },
          el('button', { type: 'button', class: 'lyric-tool' + (this.root.classList.contains('lyrics-full') ? ' on' : ''), title: t('ml.fullLyrics'), 'aria-label': t('ml.fullLyrics'), onclick: () => this.toggleFullLyrics() }, icon('i-expand')))) : '',
        el('div', { class: 'np-plain' }, this.lyrics.plain || t('mp.lyricsNone')));
    }
    this.offsetLabel = el('span', { class: 'lyric-offset-label', title: t('mp.lyricsReset'), ondblclick: () => this.setLyricOffset(0) }, this.fmtOffset());
    this.wordEls = [];
    this.lineEls = this.lines.map((l) => {
      if (l.words?.length) {
        const spans = l.words.map((w) => el('span', { class: 'lyric-word', onclick: (e) => { e.stopPropagation(); this.seekTo(w.t); } }, w.text));
        this.wordEls.push(spans);
        return el('p', { class: 'lyric', dir: 'auto', onclick: () => this.seekTo(l.t) }, spans);
      }
      this.wordEls.push([]);
      return el('p', { class: 'lyric', dir: 'auto', onclick: () => this.seekTo(l.t) }, l.line);
    });
    if (this.trans && this.trans.lines) this.lineEls.forEach((p, i) => { const tr = this.trans.lines[i]; if (tr && tr !== this.lines[i].line) p.append(el('small', { class: 'lyric-tr', dir: 'auto' }, tr)); });
    this.panel.replaceChildren(
      el('div', { class: 'lyric-offset' },
        el('button', { type: 'button', class: 'lyric-offset-btn', 'aria-label': t('mp.lyricsEarlier'), onclick: () => this.setLyricOffset((this.lyricOffset || 0) - 0.5) }, '−'),
        this.offsetLabel,
        el('button', { type: 'button', class: 'lyric-offset-btn', 'aria-label': t('mp.lyricsLater'), onclick: () => this.setLyricOffset((this.lyricOffset || 0) + 0.5) }, '+'),
        el('span', { class: 'lyric-tools' },
          el('button', { type: 'button', class: 'lyric-tool' + (this.trans?.on ? ' on' : ''), title: t('ml.translate'), 'aria-label': t('ml.translate'), 'aria-pressed': String(!!this.trans?.on), onclick: () => this.toggleTranslate() }, icon('i-translate')),
          el('button', { type: 'button', class: 'lyric-tool' + (this.root.classList.contains('lyrics-full') ? ' on' : ''), title: t('ml.fullLyrics'), 'aria-label': t('ml.fullLyrics'), onclick: () => this.toggleFullLyrics() }, icon('i-expand')))),
      el('div', { class: 'lyrics' + (this.trans?.on ? ' with-tr' : '') }, this.lineEls));
    this.cur = -1;
    this.curWord = -1;
    this.highlight();
  }

  /** Lyrics over the whole music screen, big, with the cover behind them (Escape or the button again closes). */
  toggleFullLyrics(on = !this.root.classList.contains('lyrics-full')) {
    this.root.classList.toggle('lyrics-full', on);
    Music.fullLyrics = on;
    if (on && this.tab !== 'lyrics') this.showTab('lyrics');
    else this.renderLyrics();
    if (on && !this.fullEsc) {
      this.fullEsc = (e) => { if (e.key === 'Escape' && this.root.classList.contains('lyrics-full')) { e.stopImmediatePropagation(); e.preventDefault(); this.toggleFullLyrics(false); } };
      document.addEventListener('keydown', this.fullEsc, true);
    } else if (!on && this.fullEsc) { document.removeEventListener('keydown', this.fullEsc, true); this.fullEsc = null; }
  }

  /** The lyrics' meaning under each line, in the app's language (or English when the song is already in it). */
  async toggleTranslate() {
    if (this.trans?.on) { this.trans.on = false; return this.renderLyrics(); }
    if (this.trans?.lines) { this.trans.on = true; return this.renderLyrics(); }
    const vid = this.src.videoId;
    this.trans = { on: true, lines: null };
    toast(t('ml.translating'), 1500);
    try {
      const lines = await LyricsTranslate.lines(this.lines.map((l) => l.line), settings.get().lang === 'ar' ? 'ar' : 'en');
      if (this.src.videoId !== vid || !this.trans) return;
      this.trans.lines = lines;
    } catch { this.trans = null; toast(t('ml.translateError')); }
    this.renderLyrics();
  }

  highlight() {
    if (!this.lineEls || this.tab !== 'lyrics') return;
    // The offset shifts highlighting only (display sync): a click still seeks to the
    // word's true time, so it lands on the sung word.
    const t = this.last.time + 0.3 + (this.lyricOffset || 0);
    let i = -1;
    for (let k = 0; k < this.lines.length && this.lines[k].t <= t; k++) i = k;
    let wi = -1;
    if (i >= 0) {
      const words = this.lines[i].words || [];
      for (let k = 0; k < words.length && words[k].t <= t; k++) wi = k;
    }
    if (i === this.cur && wi === this.curWord) return;
    const lineChanged = i !== this.cur;
    this.lineEls[this.cur]?.classList.remove('now');
    this.wordEls[this.cur]?.[this.curWord]?.classList.remove('now');
    this.cur = i;
    this.curWord = wi;
    const elx = this.lineEls[i];
    if (elx) {
      elx.classList.add('now');
      this.wordEls[i]?.[wi]?.classList.add('now');
      if (lineChanged) {
        const box = this.panel; // the lyrics list scrolls, never the music screen around it
        const pr = box.getBoundingClientRect(), er = elx.getBoundingClientRect();
        box.scrollTo({ top: box.scrollTop + (er.top - pr.top) - (box.clientHeight - er.height) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    }
  }

  renderQueue() {
    const up = Music.upQueued();
    if (this.qCount) { this.qCount.textContent = up.length ? String(up.length) : ''; this.qCount.classList.toggle('hidden', !up.length); }
    if (this.tab !== 'queue' && this.tab !== 'next') return;
    const leading = !Room.inRoom || Room.isOwner || Room.source?.kind !== 'music';
    if (!leading) return this.panel.replaceChildren(el('p', { class: 'np-note' }, t('mp.guest', { p: Room.nameOf(Room.source?.ownerId) })));
    if (this.tab === 'queue') {
      // Only the songs you queued yourself, in the order they will play, right after the song now.
      const upSet = new Set(up);
      const at = Music.queue.map((s, i) => i).filter((i) => i > Music.index && upSet.has(Music.queue[i]));
      if (!at.length) return this.panel.replaceChildren(el('div', { class: 'np-qempty' }, icon('i-queue-add'), el('b', {}, t('ml.queueEmpty')), el('small', {}, t('ml.queueHint'))));
      const qlist = el('ol', { class: 'song-list compact np-queue' }, at.map((i, n) => Music.songRow(Music.queue[i], n, () => Music.jump(i), false, null, { queueIndex: i, drag: true })));
      makeSortable(qlist, (from, to) => Music.move(at[from], at[to]));
      return this.panel.replaceChildren(
        el('div', { class: 'np-queue-tools' },
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => Music.clearQueued() }, icon('i-x'), t('ml.clearQueue'))),
        qlist);
    }
    // Up next: the list you're playing (the songs you queued are in the Queue tab).
    const upSet = new Set(up);
    const at = Music.queue.map((s, i) => i).filter((i) => !(i > Music.index && upSet.has(Music.queue[i])));
    const items = at.map((i, n) => Music.songRow(Music.queue[i], n, () => Music.jump(i), i === Music.index, null, { queueIndex: i, drag: i !== Music.index }));
    if (!items.length) return this.panel.replaceChildren(el('p', { class: 'np-note' }, t('mp.queueNone')));
    const list = el('ol', { class: 'song-list compact np-queue' }, items);
    makeSortable(list, (from, to) => Music.move(at[from], at[to]));
    this.panel.replaceChildren(
      el('div', { class: 'np-queue-tools' },
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => MusicUI.newPlaylist(Music.queue) }, icon('i-playlist-add'), t('ml.saveQueue')),
        Music.queue.length > 1 ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => Music.clearUpNext() }, icon('i-x'), t('ml.clearQueue')) : null),
      list);
    const row = this.panel.querySelector('.song-row.active');
    if (row) { const pr = this.panel.getBoundingClientRect(), r = row.getBoundingClientRect(); if (r.top < pr.top || r.bottom > pr.bottom) this.panel.scrollTop += r.top - pr.top - 8; }
  }

  setDuck(f, sec) { this.duckF = f; this.engine.setDuck?.(f, sec); }

  /** How the screen comes in: a song picked from the music screen opens (the cover rises and grows, the
   * rest follows); the next or previous song in the queue slides the old cover out and the new one in from
   * that side while the blurred background fades from one picture to the other. Changing the audio mode
   * rebuilds the screen for the same song, so it comes in with no movement at all. */
  animateIn(source) {
    const art = (source.art || '').replace(/"/g, '%22');
    this.artNow = art;
    const change = Music.takeChange();
    const prev = MusicAdapter.last;
    MusicAdapter.last = null;
    if (change === 'same') return;
    if (change !== 'open' && prev && Date.now() - prev.at < 2500) return this.playChange(prev.art, change || 1);
    // 'np-opening', not 'np-open': that name belongs to the Now playing button, whose style (inline-flex) also
    // reached the song screen while it opened, so the whole screen shrank to the left for a second and a half
    // and then jumped to its place.
    this.root.classList.add('np-opening');
    setTimeout(() => this.root.classList.remove('np-opening'), 1400);
  }

  playChange(oldArt, dir) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const side = (dir < 0 ? -1 : 1) * (document.dir === 'rtl' ? -1 : 1);
    this.root.querySelectorAll('.np-ghost').forEach((g) => g.remove());
    // Played with the Web Animations API and fixed numbers (not CSS keyframes with variables), so the
    // slide runs off the main thread: while the new song loads, the cover can no longer sit to one side
    // and then jump to the middle a second later.
    const ease = 'cubic-bezier(0.16, 1, 0.3, 1)';
    const off = (k, rot, sc) => `translateX(${k}%) rotate(${rot}deg) scale(${sc})`;
    if (oldArt) {
      const gBg = el('div', { class: 'np-bg np-ghost np-ghost-bg', style: `background-image:url("${oldArt}")` });
      this.bg.after(gBg);
      const gCover = el('div', { class: 'np-cover np-ghost np-ghost-cover', style: `background-image:url("${oldArt}")` });
      this.cover.before(gCover);
      gBg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 800, easing: ease, fill: 'forwards' });
      gCover.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: off(-side * 18, -side * 3, 0.9) }],
        { duration: 560, easing: 'cubic-bezier(.5, 0, .75, .3)', fill: 'forwards' });
      setTimeout(() => { gBg.remove(); gCover.remove(); }, 900);
    }
    this.changeAnims?.forEach((an) => an.cancel()); // a quick second change starts again
    const meta = this.root.querySelector('.np-meta');
    // The new cover grows in where it belongs, in the middle. It used to fly in from one side, and while the
    // new song was still loading the frames stalled, so the cover sat on the left and then jumped to the
    // middle. It also waits until the new screen has been drawn twice, after the heavy work of building it.
    this.cover.style.opacity = '0';
    if (meta) meta.style.opacity = '0';
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!this.root.isConnected) return;
      this.cover.style.opacity = ''; if (meta) meta.style.opacity = '';
      this.changeAnims = [
        this.cover.animate([{ opacity: 0, transform: 'scale(.86)' }, { opacity: 1, transform: 'none' }],
          { duration: 520, easing: 'cubic-bezier(.2, .9, .25, 1.06)', fill: 'backwards' }),
        meta?.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
          { duration: 460, delay: 120, easing: ease, fill: 'backwards' }),
      ].filter(Boolean);
    }));
  }

  destroy() {
    MusicAdapter.last = { art: this.artNow, at: Date.now() };
    this.flushListened();
    if (this.fullEsc) { document.removeEventListener('keydown', this.fullEsc, true); this.fullEsc = null; }
    this.engine.destroy(); this.root.remove(); MusicNotify.left(this);
    const pb = $('#playerBack');
    if (pb && Player.adapter === this) { pb.querySelector('use')?.setAttribute('href', '#i-back'); pb.setAttribute('aria-label', 'Back'); pb.title = ''; pb.classList.remove('np-min'); }
    setTimeout(() => MusicMini.sync(true), 0); // the next song builds a new screen at once; nothing playing hides the bar
  }
}

/* Music in the background on Android (window.sahra.music, MusicService.java): Sahra keeps running while a
 * song is loaded, and the song shows in the notification shade and on the lock screen with its buttons.
 * Those buttons act exactly like the player's own, so a room hears the same. The desktop app has none of
 * this to do: it keeps playing when minimised and the system media keys already work. */
const MusicNotify = {
  sent: null, // what Android shows now: { key, playing, at, pos }
  hideTimer: null,
  bound: false,
  api() { return window.sahra?.music || null; },
  bind() {
    const api = this.api();
    if (!api || this.bound) return;
    this.bound = true;
    api.onAction(({ action, ms, arg }) => {
      const a = Player.adapter instanceof MusicAdapter ? Player.adapter : null;
      if (action.startsWith('car')) return CarLib.act(action, arg, a);
      if (action === 'shuffle') { Music.setShuffle(!Music.shuffle); a?.syncModes?.(); return this.resend(a); }
      if (action === 'repeat') { Music.cycleRepeat(); a?.syncModes?.(); return this.resend(a); }
      if (action === 'jump' && Number.isFinite(ms)) return Music.jump(ms);
      if (action === 'close') { this.hide(); if (a) App.stop(); return; }
      if (!a) return this.hide(); // nothing to control any more
      if (action === 'next') return Music.next();
      if (action === 'prev') return Music.prev();
      if (action === 'like') { MusicUI.toggleLike(a.song()); this.sent = null; return this.sync(a); }
      if (action === 'seek' && Number.isFinite(ms)) return a.seekTo(ms / 1000);
      if (action === 'kick') return a.kick();
      if ((action === 'play' && a.last.paused) || (action === 'pause' && !a.last.paused)) a.toggle();
    });
  },
  /** Called on every player update: tells Android only when the song, play/pause or the position jumps. */
  sync(adapter) {
    DesktopMedia.sync(adapter);
    const api = this.api();
    if (!api || Player.adapter !== adapter) return;
    this.bind();
    clearTimeout(this.hideTimer);
    const src = adapter.src || {};
    const st = adapter.last || {};
    const playing = !st.paused;
    const pos = Math.max(0, st.time || 0);
    const dur = Number.isFinite(st.duration) && st.duration > 0 ? st.duration : 0;
    const liked = MusicUI.isLiked(adapter.song?.() || src);
    // A guest in a room follows the host: Android never presses Play for them.
    const wantPlay = adapter.wantPlay !== false && !(typeof Room !== 'undefined' && Room.inRoom && !Room.isOwner);
    // The car's player (Android Auto) also shows shuffle, repeat, where the song plays from and "Up next".
    const up = Music.queue.slice(Math.max(0, Music.index), Music.index + 40);
    const modes = [Music.shuffle, Music.repeat, Music.from || '', Music.index, Music.queue.length, up.map((x) => x.videoId).join(',')].join('|');
    const key = [src.videoId, src.title, src.artist, src.art, Math.round(dur), liked, wantPlay, modes].join('|');
    const now = Date.now();
    const prev = this.sent;
    // Android moves the bar on its own while playing; only a seek or a stall needs telling.
    const expected = prev ? prev.pos + (prev.playing ? (now - prev.at) / 1000 : 0) : 0;
    if (prev && prev.key === key && prev.playing === playing && Math.abs(expected - pos) < 3) return;
    this.sent = { key, playing, at: now, pos };
    const queue = up.map((x, k) => ({ i: Math.max(0, Music.index) + k, title: x.title || '', artist: x.artist || '', art: x.art || '' }));
    api.show({ title: src.title || '', artist: [src.artist, src.album].filter(Boolean).join(' · '), art: src.art || '', playing, liked, positionMs: Math.round(pos * 1000), durationMs: Math.round(dur * 1000),
      shuffle: !!Music.shuffle, repeat: Music.repeat || 'off', from: Music.from || '', queue, queueNow: Music.index, wantPlay })
      .then((r) => this.checkNotify(r))
      .catch(() => { this.sent = null; }); // Android refused (started from the background): try again on the next update
  },
  /** Notifications turned off for Sahra hide the song from the notification shade. Android asks on the first
   * song; if they stay off after that, say so once per launch with a way to turn them on. */
  firstShow: 0,
  warned: false,
  checkNotify(r) {
    if (!r || r.notify !== false || this.warned) return;
    const now = Date.now();
    if (!this.firstShow) { this.firstShow = now; return; } // Android's own question is on screen now
    if (now - this.firstShow < 15000) return;
    this.warned = true;
    toast(t('ml.notifyOff'), 8000, { label: t('ml.notifyOn'), onclick: () => this.api()?.openNotifySettings?.() });
  },
  /** The music player closed. The next song builds a new one at once, so wait a moment before hiding. */
  left(adapter) {
    DesktopMedia.left(adapter);
    if (!this.api() || !this.sent) return;
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => { if (!(Player.adapter instanceof MusicAdapter) || Player.adapter === adapter) this.hide(); }, 2500);
  },
  hide() {
    clearTimeout(this.hideTimer);
    if (!this.sent) return;
    this.sent = null;
    this.api()?.hide();
  },
  /** Shuffle or repeat changed from the car: show the new state there now, not at the next update. */
  resend(a) { this.sent = null; if (a) this.sync(a); },
};

/* Sahra's music in the car (Android Auto, SahraCarService.java). Google draws the screens; Sahra sends the four
 * tabs' songs (Home, Liked, Playlists, Recent), kept on the phone so the car can browse them while Sahra is
 * closed. A tap in the car comes back here and plays the song inside its list, as a tap in the app would. */
const CarLib = {
  timer: null,
  sentJson: '',
  asked: 0, // the latest thing asked for by voice or tap
  typed: 0, // the latest words in the car's search box
  lists: {}, // the page's own lists by the car's key, to play a tapped song inside its list
  home: { picks: null, top: [], at: 0 },
  // What the Google sign-in brings from YouTube Music (liked songs, your playlists with their songs),
  // shown in the car beside Sahra's own library, as the app's Library screen does.
  account: { liked: [], playlists: [], at: 0, loading: false },
  api() { return window.sahra?.car || null; },
  start() {
    if (!this.api()) return;
    MusicNotify.bind(); // the car's taps are heard even before the first song
    this.schedule(1500);
    setTimeout(() => this.loadAccount(), 4000);
    // The app goes to the background (or closes): send a change that is still waiting, so the car doesn't show an old copy.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'hidden' || !this.waiting) return;
      clearTimeout(this.timer);
      this.waiting = false;
      try { this.send(); } catch {}
    });
  },
  /** Read the signed-in account's liked songs and playlists (each playlist's songs too), then send the
   * car's library again. Again after a sign-in or switch (force), and at most every 20 minutes otherwise. */
  async loadAccount(force = false) {
    if (!this.api() || typeof YouTube === 'undefined') return;
    if (this.account.loading || (!force && Date.now() - this.account.at < 20 * 60000)) return;
    this.account.loading = true;
    this.account.at = Date.now();
    try {
      const st = YouTube.status && 'signedIn' in YouTube.status ? YouTube.status : await YouTube.loadStatus().catch(() => ({ signedIn: false }));
      if (!st.signedIn) { this.account.liked = []; this.account.playlists = []; return; }
      const [liked, lists] = await Promise.all([YouTube.likedSongs().catch(() => []), YouTube.musicPlaylists().catch(() => [])]);
      this.account.liked = liked;
      const playlists = [];
      for (const it of (lists || []).slice(0, 25)) {
        const songs = await Music.collectionSongs(it).catch(() => []);
        if (songs.length) playlists.push({ id: 'yt-' + it.playlistId, name: it.title, songs });
      }
      this.account.playlists = playlists;
    } catch {} finally {
      this.account.loading = false;
      this.schedule(500);
    }
  },
  /** The library changed (a like, a playlist, a song played): send it again soon, once. */
  schedule(ms = 3000) {
    if (!this.api()) return;
    clearTimeout(this.timer);
    this.waiting = true;
    this.timer = setTimeout(() => { this.waiting = false; this.send(); }, ms);
  },
  /** The music home found its Quick picks and Egypt's top songs: the car's Home gets the same rows. */
  setHome(picks, top) {
    this.home = { picks: picks?.songs?.length ? picks : this.home.picks, top: top?.length ? top : this.home.top, at: Date.now() };
    this.schedule();
  },
  /** The car opened Home: fetch fresh rows when the app's music home hasn't lately. */
  async refreshHome() {
    if (Date.now() - this.home.at < 30 * 60000) return;
    this.home.at = Date.now();
    const seed = Music.history()[0];
    const [picksR, chartR] = await Promise.allSettled([seed ? YTM.queue({ videoId: seed.videoId }) : Promise.resolve([]), YTM.charts('EG')]);
    const picks = picksR.status === 'fulfilled' ? (picksR.value || []).filter((x) => x.videoId && !MusicUI.isDisliked(x)).slice(0, 20) : [];
    const top = chartR.status === 'fulfilled' ? chartR.value?.top || [] : [];
    this.setHome(picks.length >= 4 ? { title: t('music.quickPicks'), songs: picks } : null, top);
  },
  songs(list, n) { return (list || []).map((s) => MusicLib.songOf(s)).filter(Boolean).slice(0, n); },
  build() {
    const lib = MusicUI.lib.load();
    const hist = this.songs(Music.history(), 30);
    const home = [];
    if (hist.length >= 4) home.push({ key: 'again', title: t('music.listenAgain'), songs: hist.slice(0, 12) });
    if (this.home.picks) home.push({ key: 'picks', title: this.home.picks.title, songs: this.songs(this.home.picks.songs, 20) });
    if (this.home.top.length) home.push({ key: 'top', title: t('music.topEgypt'), songs: this.songs(this.home.top, 20) });
    if (!home.length && hist.length) home.push({ key: 'again', title: t('music.listenAgain'), songs: hist.slice(0, 12) });
    // Liked: Sahra's own likes first, then the ones from YouTube Music (each song once, none you disliked).
    const likedAll = [...lib.liked];
    const seen = new Set(likedAll.map((x) => x.videoId));
    for (const x of MusicUI.ytActive() ? [] : this.account.liked) if (x?.videoId && !seen.has(x.videoId) && !MusicUI.isDisliked(x)) { seen.add(x.videoId); likedAll.push(x); }
    const liked = this.songs(likedAll, 300);
    // When the library is kept on the YouTube account, its playlists are already Sahra's own (no second copy).
    const playlists = [...lib.playlists.slice(0, 40), ...(MusicUI.ytActive() ? [] : this.account.playlists)].map((p) => ({ id: p.id, name: p.name, songs: this.songs(p.songs, 1000) })).filter((p) => p.songs.length);
    const lists = { liked, recent: hist };
    home.forEach((g, k) => { lists['home:' + k] = g.songs; });
    playlists.forEach((p) => { lists['pl:' + p.id] = p.songs; });
    if (this.lists.search) lists.search = this.lists.search;
    this.lists = lists;
    const labels = {};
    for (const k of ['home', 'liked', 'playlists', 'recent', 'likedSongs', 'shuffleAll', 'songs', 'upNext', 'openPhone', 'allowCar', 'allowTitle', 'allowText', 'carChannel', 'shuffleOn', 'shuffleOff', 'repeatAll', 'repeatOne', 'repeatOff', 'like', 'unlike', 'notFound']) labels[k] = t('car.' + k);
    return { home: home.map(({ title, songs }) => ({ title, songs })), liked, playlists, recent: hist, labels };
  },
  send() {
    const api = this.api();
    if (!api || typeof MusicUI === 'undefined') return;
    const d = this.build();
    const json = JSON.stringify(d);
    if (json === this.sentJson) return;
    this.sentJson = json;
    api.library(d);
  },
  /** A tap or a voice request in the car. */
  async act(action, arg, a) {
    if (action === 'carRefresh') { this.loadAccount(); return this.refreshHome(); }
    // A song was tapped in the car while Sahra was closed, and Android didn't let Sahra open by itself.
    if (action === 'carAskOverlay') {
      return toast(t('car.allowApp'), 12000, { label: t('car.allowBtn'), onclick: () => window.sahra?.music?.openOverlaySettings?.() });
    }
    if (action === 'carResume') {
      this.asked++;
      if (a) { if (a.last.paused) a.toggle(); return; }
      const h = this.songs(Music.history(), 30);
      if (h.length) Music.play(h.slice(0, 1), 0, { from: t('car.recent') });
      return;
    }
    if (action === 'carSearch' || action === 'carSearchPlay') {
      const q = String(arg || '').trim();
      // Searches can finish out of order: only the latest words count. A tap on a song also ends a voice search.
      const spoken = action === 'carSearchPlay';
      const n = spoken ? ++this.asked : ++this.typed;
      let songs = [];
      try { songs = ((await YTM.search(q))?.songs || []).filter((x) => !MusicUI.isDisliked(x)); } catch {}
      if (n !== (spoken ? this.asked : this.typed)) return;
      if (spoken) { if (songs.length) return Music.play(songs, 0); return this.api()?.searchFailed(); }
      this.lists.search = this.songs(songs, 30);
      return this.api()?.searchResult(q, this.lists.search);
    }
    if (action !== 'carPlay') return;
    this.asked++;
    let d;
    try { d = JSON.parse(arg); } catch { return; }
    if (Number.isFinite(d.jump)) return Music.jump(d.jump);
    const from = d.list === 'search' ? '' : String(d.from || '');
    if (d.shuffle) {
      const songs = this.lists[d.list] || this.songs(d.songs, 300);
      return Music.playShuffled(songs, { from });
    }
    // The page was just opened by the car tap: its lists are not built yet.
    if (!this.lists[d.list] && typeof MusicUI !== 'undefined') { try { this.build(); } catch {} }
    let songs = this.lists[d.list], i = Number(d.index) || 0;
    if (!songs || songs[i]?.videoId !== d.song?.videoId) {
      // The car showed an older copy of this list: find the song in the list now, else in the car's copy of it,
      // so the queue stays inside the list. Only then play the tapped song alone.
      const vid = d.song?.videoId;
      const now = songs ? songs.findIndex((x) => x.videoId === vid) : -1;
      const car = now < 0 ? this.songs(d.songs, 300) : [];
      const old = car.findIndex((x) => x.videoId === vid);
      if (now >= 0) i = now;
      else if (old >= 0) { songs = car; i = old; }
      else { songs = d.song ? [MusicLib.songOf(d.song)].filter(Boolean) : []; i = 0; }
    }
    if (!songs.length) return;
    const keep = d.list === 'liked' || d.list === 'recent' || d.list.startsWith('pl:');
    Music.play(songs, i, { keep, from });
  },
};

/* Lyrics translation through Google Translate's public web endpoint (the one browser extensions use).
 * Lines go in groups, joined by new lines, and come back in the same order. If the song is already in
 * the app's language, it is translated to the other one (Arabic songs to English for an Arabic app). */
const LyricsTranslate = {
  async once(text, tl) {
    const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&tl=' + tl + '&q=' + encodeURIComponent(text);
    const data = JSON.parse(await window.sahra.fetchText(url));
    const out = (data?.[0] || []).map((seg) => seg?.[0] || '').join('');
    return { text: out, src: data?.[2] || '' };
  },
  async lines(lines, lang) {
    const groups = [];
    for (let i = 0; i < lines.length; i += 40) groups.push(lines.slice(i, i + 40));
    let tl = lang;
    const first = await this.once(groups[0].join('\n'), tl);
    if (first.src && first.src.split('-')[0] === tl) tl = tl === 'ar' ? 'en' : 'ar';
    const res = [tl === lang ? first : await this.once(groups[0].join('\n'), tl)];
    for (const g of groups.slice(1)) res.push(await this.once(g.join('\n'), tl));
    const out = [];
    res.forEach((r, gi) => {
      const parts = r.text.split('\n');
      groups[gi].forEach((_, i) => out.push((parts[i] || '').trim()));
    });
    return out;
  },
};

/* The computer's own media controls for Sahra's music: the keyboard's media keys (main.js holds them
 * while a song is loaded) and the system's now-playing panel (Windows' media overlay, macOS' Now Playing)
 * through the page's media session. Both act exactly like the player's own buttons. */
const DesktopMedia = {
  keys: false,
  bound: false,
  shown: '',
  hideTimer: null,
  on() { return !!window.sahra?.musicKeys && !window.sahra?.music; },
  act(action) {
    const a = Player.adapter instanceof MusicAdapter ? Player.adapter : null;
    if (!a) return;
    if (action === 'next') return Music.next();
    if (action === 'prev') return Music.prev();
    if (action === 'close') return App.stop();
    if (action === 'toggle' || (action === 'play' && a.last.paused) || (action === 'pause' && !a.last.paused)) a.toggle();
  },
  sync(adapter) {
    if (!this.on() || Player.adapter !== adapter) return;
    clearTimeout(this.hideTimer);
    if (!this.bound) { this.bound = true; window.sahra.onMusicKey((action) => this.act(action)); }
    if (!this.keys) { this.keys = true; window.sahra.musicKeys(true).catch(() => { this.keys = false; }); }
    const ms = navigator.mediaSession;
    if (!ms) return;
    const src = adapter.src || {};
    const key = [src.videoId, src.title].join('|');
    if (this.shown !== key) {
      this.shown = key;
      try {
        ms.metadata = new MediaMetadata({ title: src.title || '', artist: src.artist || '', album: src.album || '', artwork: src.art ? [{ src: src.art, sizes: '544x544' }] : [] });
        for (const [k, v] of [['play', 'play'], ['pause', 'pause'], ['nexttrack', 'next'], ['previoustrack', 'prev'], ['stop', 'close']]) ms.setActionHandler(k, () => this.act(v));
        ms.setActionHandler('seekto', (d) => { if (Number.isFinite(d.seekTime)) adapter.seekTo?.(d.seekTime); });
      } catch {}
    }
    try { ms.playbackState = adapter.last?.paused ? 'paused' : 'playing'; } catch {}
  },
  left(adapter) {
    if (!this.on()) return;
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => {
      if (Player.adapter instanceof MusicAdapter && Player.adapter !== adapter) return;
      this.shown = '';
      if (this.keys) { this.keys = false; window.sahra.musicKeys(false).catch(() => {}); }
      try { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; } catch {}
    }, 2500);
  },
};

/* Keyboard shortcuts on the music screen (not while typing): Space play/pause, Shift+→/← next/previous
 * song, →/← 10 seconds, ↑/↓ volume, L like, S shuffle, R repeat, M mute, Q the queue. */
document.addEventListener('keydown', (e) => {
  const a = Player.adapter instanceof MusicAdapter ? Player.adapter : null;
  if (!a || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  if (typeof App !== 'undefined' && App.screen !== 'player') return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') && document.activeElement.type !== 'range') return;
  if (document.querySelector('.msheet, .modal-back')) return;
  const fwd = document.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight', bwd = document.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const t0 = a.last?.time || 0;
  const done = () => { e.preventDefault(); e.stopPropagation(); };
  if (k === ' ' && document.activeElement?.tagName !== 'BUTTON') { done(); return a.toggle(); }
  if (k === fwd) { done(); return e.shiftKey ? Music.next() : a.seekTo(t0 + 10); }
  if (k === bwd) { done(); return e.shiftKey ? Music.prev() : a.seekTo(Math.max(0, t0 - 10)); }
  if (k === 'ArrowUp' || k === 'ArrowDown') { done(); Music.setVolume(Math.max(0, Math.min(1, Music.effVolume() + (k === 'ArrowUp' ? 0.05 : -0.05)))); return a.syncModes(); }
  if (k === 'l') { done(); return MusicUI.toggleLike(a.song()); }
  if (k === 's') { done(); Music.setShuffle(!Music.shuffle); return a.syncModes(); }
  if (k === 'r') { done(); Music.cycleRepeat(); return a.syncModes(); }
  if (k === 'm') { done(); Music.toggleMute(); return a.syncModes(); }
  if (k === 'q') { done(); return a.showTab(a.tab === 'next' ? 'lyrics' : 'next'); }
}, true);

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
  duckF: 1, // voice ducking factor right now (Duck in voice.js sets it)
  prayerMute: false, // a live channel silent under the prayer card (Prayer in prayer-ui.js)
  source: null,
  onLocal: () => {},
  onNavigate: () => {},

  /** The room's next web page opens in the page view that is already on. What is around the view (the title, the
   *  address box, a YouTube video's own page) becomes the new one's, as load() does for a new view. */
  follow(source) {
    this.adapter.navigate(source.url);
    this.source = source;
    $('#playerTitle').textContent = source.title || 'Playing';
    $('#nowPlaying .np-title').textContent = source.title || 'Playing';
    $('#webUrl').classList.toggle('hidden', !!source.yt);
    $('#webUrl').value = source.url;
    if (typeof YTWatch !== 'undefined') { if (source.yt) YTWatch.open(source, this.adapter); else YTWatch.close(); }
  },

  load(kind, source, opts) {
    const wasMusic = this.kind === 'music';
    const change = kind === 'music' && typeof Music !== 'undefined' ? Music.change : null; // read before the new screen takes it
    this.stop(true);
    App.showFound?.(null); // the "Play video only" button and its list belong to the page that was showing
    const stage = $('#stage');
    stage.innerHTML = '';
    const map = { media: MediaAdapter, web: WebAdapter, stream: StreamAdapter, preview: LocalPreviewAdapter, music: MusicAdapter };
    if (kind === 'media' && opts) opts.title = opts.title || source.title;
    // IPTV (channels, films, series) always opens as the video alone, edge to edge.
    if (kind === 'media' && opts && source?.kind === 'iptv') opts.full = true;
    this.adapter = kind === 'preview' ? new LocalPreviewAdapter(stage, opts) : new map[kind](stage, opts);
    this.kind = kind;
    this.source = source;
    const mine = this.adapter;
    this.adapter.onLocal = (ev, st) => { this.onLocal(ev, st); if (this.adapter === mine && typeof YTWatch !== 'undefined' && YTWatch.id && this.source?.yt === YTWatch.id) YTWatch.onVideo(ev, st); };
    if (this.duckF < 1 || this.prayerMute) this.adapter.setDuck?.(this.prayerMute ? 0 : this.duckF, 0);
    if (kind === 'web') this.adapter.onNavigate = (url) => { $('#webUrl').value = url; this.onNavigate(url); };
    if (kind === 'web') this.adapter.onHistory = () => this.updateWebBack();
    $('#webBack').classList.toggle('hidden', kind !== 'web');
    $('#webFwd').classList.toggle('hidden', kind !== 'web');
    this.updateWebBack();

    $('#playerTitle').textContent = source.title || 'Playing';
    $('#s-player').classList.toggle('music-mode', kind === 'music');
    $('#s-player').classList.toggle('web-mode', kind === 'web');
    $('#webUrl').classList.toggle('hidden', kind !== 'web' || !!source.yt); // a YouTube video shows its title, not an address
    if (kind === 'web') $('#webUrl').value = opts.url;
    const np = $('#nowPlaying');
    np.querySelector('.np-title').textContent = source.title || 'Playing';
    const close = np.querySelector('.np-close');
    close.title = t('np.stop'); close.setAttribute('aria-label', t('np.stop'));
    np.classList.remove('hidden');
    // The next song while the player is small (mini player, lock screen, end of a song) stays small:
    // only a song picked from a list opens the full player.
    // A YouTube video gets its page around it: details, comments, what to watch next (yt-watch.js).
    if (typeof YTWatch !== 'undefined') { if (kind === 'web' && source?.yt) YTWatch.open(source, this.adapter); else YTWatch.close(); }
    const staySmall = kind === 'music' && wasMusic && App.screen !== 'player' && change !== 'open';
    if (!staySmall) App.go('player');
    else setTimeout(() => MusicMini.sync(true), 0);
    return this.adapter;
  },

  /** Voice ducking: what plays now goes to f of the person's level over sec seconds. */
  setDuck(f, sec) {
    this.duckF = f;
    this.adapter?.setDuck?.(this.prayerMute ? 0 : f, sec);
  },

  stop(silent) {
    if (!silent && typeof YTWatch !== 'undefined') YTWatch.close();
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
      $('#webBack').classList.add('hidden');
      $('#webFwd').classList.add('hidden');
    }
  },

  updateWebBack() {
    const b = $('#webBack');
    b.disabled = !(this.kind === 'web' && this.adapter?.canGoBack?.());
    b.title = t('web.back');
    b.setAttribute('aria-label', t('web.back'));
    const f = $('#webFwd');
    f.disabled = !(this.kind === 'web' && this.adapter?.canGoForward?.());
    f.title = t('web.forward');
    f.setAttribute('aria-label', t('web.forward'));
  },
};
