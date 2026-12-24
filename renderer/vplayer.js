/* Sahra's own video controls, drawn over a <video>: seek bar with buffered range and hover time,
 * ±10 s, volume, speed, subtitles, audio language, quality, picture-in-picture, fullscreen,
 * keyboard shortcuts. Used for IPTV, video links, files and room streams. */

if (typeof I18N !== 'undefined') {
  Object.assign(I18N.en, { 'vp.subDelay': 'Timing', 'vp.subLater': 'Later (+0.5 s)', 'vp.subEarlier': 'Earlier (-0.5 s)', 'vp.subReset': 'Reset timing', 'vp.subLook': 'Look', 'vp.subSize': 'Size', 'vp.size.s': 'Small', 'vp.size.m': 'Normal', 'vp.size.l': 'Large', 'vp.size.xl': 'Very large', 'vp.subYellow': 'Yellow text', 'vp.subClear': 'No background', 'vp.subFile': 'Load from a file (.srt, .vtt)', 'vp.subBad': "That file isn't a subtitle." });
  Object.assign(I18N.ar, { 'vp.subDelay': 'التوقيت', 'vp.subLater': 'أخّر (+0.5 ث)', 'vp.subEarlier': 'قدّم (-0.5 ث)', 'vp.subReset': 'التوقيت الأصلي', 'vp.subLook': 'الشكل', 'vp.subSize': 'الحجم', 'vp.size.s': 'صغير', 'vp.size.m': 'عادي', 'vp.size.l': 'كبير', 'vp.size.xl': 'كبير جداً', 'vp.subYellow': 'خط أصفر', 'vp.subClear': 'من غير خلفية', 'vp.subFile': 'حمّل ملف من الجهاز (.srt, .vtt)', 'vp.subBad': 'الملف ده مش ترجمة.' });
}

const VP_ICONS = {
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
  back10: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4 4v4.5h4.5"/><text x="12.2" y="15.6" font-size="7.2" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">10</text>',
  fwd10: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M20 4v4.5h-4.5"/><text x="11.8" y="15.6" font-size="7.2" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">10</text>',
  vol: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  volLow: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  cc: '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M10.5 10.2a2.3 2.3 0 1 0 0 3.6M17 10.2a2.3 2.3 0 1 0 0 3.6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  pip: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><rect x="12" y="11.5" width="7" height="5.5" rx="1.2" fill="currentColor" stroke="none"/>',
  full: '<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/>',
  exitFull: '<path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4M20 9h-3.5A1.5 1.5 0 0 1 15 7.5V4M15 20v-3.5a1.5 1.5 0 0 1 1.5-1.5H20M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  next: '<path d="M6 5.5v13l9-6.5z" fill="currentColor" stroke="none"/><path d="M18 5.5v13"/>',
  server: '<rect x="4" y="4.5" width="16" height="6" rx="2"/><rect x="4" y="13.5" width="16" height="6" rx="2"/><path d="M8 7.5h.01M8 16.5h.01M12 7.5h5M12 16.5h5"/>',
  list: '<rect x="3.5" y="5" width="4" height="4" rx="1"/><rect x="3.5" y="15" width="4" height="4" rx="1"/><path d="M11 7h9.5M11 17h9.5M11 12h9.5"/>',
};
function vpIcon(name, cls = 'ic') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', cls);
  s.innerHTML = VP_ICONS[name];
  return s;
}

const VP_PREFS = {
  get() { try { return JSON.parse(localStorage.getItem('sahra.vp') || '{}'); } catch { return {}; } },
  set(p) { try { localStorage.setItem('sahra.vp', JSON.stringify({ ...this.get(), ...p })); } catch {} },
};

class VideoControls {
  /**
   * @param host     element that holds the video (fullscreen target is the whole player)
   * @param video    the <video>
   * @param opts     { live, hls, canSeek, full, duration } (full: open as the video alone, whatever was
   *                 remembered; duration: the length the source reported, for a file that is still growing)
   */
  constructor(host, video, opts = {}) {
    this.v = video;
    this.opts = opts;
    this.host = host;
    const prefs = VP_PREFS.get();
    this.screenEl = host.closest('#s-player');
    this.screenEl?.classList.toggle('vfull', opts.full ?? !!prefs.full);
    this.delay = 0; // subtitle shift in seconds, for this video only
    this.styleSubs();
    video.controls = false;
    if (typeof prefs.volume === 'number') video.volume = prefs.volume;
    if (prefs.muted) video.muted = true;

    const btn = (name, label, onclick, extra = '') => {
      const b = el('button', { class: 'vp-btn ' + extra, type: 'button', 'aria-label': label, title: label, onclick: (e) => { e.stopPropagation(); onclick(e); } });
      b.append(vpIcon(name));
      return b;
    };

    // Centre: buffering ring and the play/pause flash
    this.spinner = el('div', { class: 'vp-spinner', 'aria-hidden': 'true' });
    this.flash = el('div', { class: 'vp-flash', 'aria-hidden': 'true' });
    this.bigPlay = el('button', { class: 'vp-bigplay', type: 'button', 'aria-label': t('vp.play'), onclick: (e) => { e.stopPropagation(); this.toggle(); } }, vpIcon('play'));

    // Seek bar
    this.buf = el('div', { class: 'vp-buf' });
    this.fill = el('div', { class: 'vp-fill' });
    this.knob = el('div', { class: 'vp-knob' });
    this.tip = el('div', { class: 'vp-tip num' });
    this.bar = el('div', { class: 'vp-bar', role: 'slider', tabindex: '0', 'aria-label': t('vp.seek') }, el('div', { class: 'vp-track' }, this.buf, this.fill), this.knob, this.tip);

    // Buttons
    this.playBtn = btn('play', t('vp.playKey'), () => this.toggle());
    this.backBtn = btn('back10', t('vp.back10'), () => this.skip(-10));
    this.fwdBtn = btn('fwd10', t('vp.fwd10'), () => this.skip(10));
    this.volBtn = btn('vol', t('vp.mute'), () => this.setMuted(!this.v.muted));
    this.volRange = el('input', { class: 'vp-vol', type: 'range', min: 0, max: 1, step: 0.02, 'aria-label': t('vp.volume') });
    this.volRange.addEventListener('input', () => { this.v.volume = +this.volRange.value; this.setMuted(+this.volRange.value === 0); });
    this.volRange.addEventListener('click', (e) => e.stopPropagation());
    this.time = el('span', { class: 'vp-time num' });
    this.liveBadge = el('button', { class: 'vp-live', type: 'button', onclick: (e) => { e.stopPropagation(); this.goLive(); } }, el('i'), t('vp.live'));
    this.ccBtn = btn('cc', t('vp.subsKey'), (e) => this.menu('cc', e.currentTarget));
    this.gearBtn = btn('gear', t('vp.settings'), (e) => this.menu('settings', e.currentTarget));
    this.pipBtn = btn('pip', t('vp.pip'), () => this.pip());
    this.fullBtn = btn('full', t('vp.fullKey'), () => this.fullscreen());
    this.pop = el('div', { class: 'vp-menu hidden', role: 'menu' });
    this.pop.addEventListener('click', (e) => e.stopPropagation());

    const live = () => this.isLive;
    this.ui = el('div', { class: 'vp' + (live() ? ' is-live' : '') },
      this.spinner, this.flash, this.bigPlay,
      el('div', { class: 'vp-bottom' },
        this.bar,
        el('div', { class: 'vp-row' },
          this.playBtn, this.backBtn, this.fwdBtn,
          el('div', { class: 'vp-volwrap' }, this.volBtn, this.volRange),
          this.time, this.liveBadge,
          el('span', { class: 'vp-spacer' }),
          this.ccBtn, this.gearBtn, this.pipBtn, this.fullBtn)),
      this.pop);
    host.append(this.ui);

    // Click the picture: play/pause. Double-click: fullscreen.
    let clickTimer;
    this.ui.addEventListener('click', (e) => {
      if (e.target !== this.ui) return;
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => this.toggle(true), 220);
    });
    this.ui.addEventListener('dblclick', (e) => { if (e.target === this.ui) { clearTimeout(clickTimer); this.fullscreen(); } });
    document.addEventListener('click', this.closeMenu = () => this.pop.classList.add('hidden'));

    this.bindSeek();
    const sync = () => this.render();
    for (const ev of ['play', 'pause', 'timeupdate', 'durationchange', 'progress', 'volumechange', 'ratechange', 'loadedmetadata', 'seeked'])
      video.addEventListener(ev, sync);
    video.addEventListener('timeupdate', () => this.shiftCues());
    video.addEventListener('waiting', () => this.ui.classList.add('buffering'));
    for (const ev of ['playing', 'canplay', 'seeked', 'pause']) video.addEventListener(ev, () => this.ui.classList.remove('buffering'));
    video.addEventListener('loadstart', () => this.ui.classList.add('buffering'));
    document.addEventListener('fullscreenchange', this.onFs = () => this.render());
    document.addEventListener('keydown', this.onKey = (e) => this.key(e));
    video.addEventListener('enterpictureinpicture', sync);
    video.addEventListener('leavepictureinpicture', sync);
    if (opts.hls) opts.hls.on(Hls.Events.MANIFEST_PARSED, sync);
    this.ui.classList.add('buffering');
    if (typeof prefs.rate === 'number' && !live()) video.playbackRate = prefs.rate;
    this.render();
  }

  /** The length to show and to seek within: the video's own once it knows it, and before that the length the
   *  source reported - a file that is being written as it plays has none of its own until the end. */
  get dur() {
    const own = this.v.duration;
    if (Number.isFinite(own) && own > 0) return own;
    const told = Number(this.opts.duration);
    return Number.isFinite(told) && told > 0 ? told : NaN;
  }
  get isLive() { return !!this.opts.live || (this.v.readyState > 0 && !Number.isFinite(this.dur)); }
  get canSeek() { return this.opts.canSeek !== false && !this.isLive; }

  toggle(flash) {
    if (this.v.paused) this.v.play().catch(() => {}); else this.v.pause();
    if (flash) this.showFlash(this.v.paused ? 'pause' : 'play');
  }
  showFlash(name) {
    this.flash.replaceChildren(vpIcon(name));
    this.flash.classList.remove('go'); void this.flash.offsetWidth; this.flash.classList.add('go');
  }
  skip(s) {
    if (!this.canSeek) return;
    this.v.currentTime = Math.max(0, Math.min((this.dur || 0) - 0.5, this.v.currentTime + s));
    this.showFlash(s < 0 ? 'back10' : 'fwd10');
  }
  setMuted(m) {
    this.v.muted = m;
    if (!m && this.v.volume === 0) this.v.volume = 0.5;
    VP_PREFS.set({ muted: m, volume: this.v.volume });
  }
  goLive() {
    const r = this.v.seekable;
    if (r && r.length) this.v.currentTime = r.end(r.length - 1) - 1;
    this.v.play().catch(() => {});
  }
  async pip() {
    try { document.pictureInPictureElement ? await document.exitPictureInPicture() : await this.v.requestPictureInPicture(); } catch { toast(t('vp.pipNo')); }
  }
  /** The app window always stays fullscreen. This only changes the size of the picture:
   * framed (with the title bar around it) or the video alone, edge to edge. Remembered. */
  get isFull() { return !!this.screenEl?.classList.contains('vfull'); }
  fullscreen(on = !this.isFull) {
    // A ready site's cinema mode is this full screen: leaving it goes back to the site's page (player.js).
    if (this.opts.onFull) return this.opts.onFull(on);
    this.screenEl?.classList.toggle('vfull', on);
    VP_PREFS.set({ full: on });
    this.render();
  }
  /** Another button in the control row (the episode list, the next episode), placed before the
   * subtitles button. Returns it, so the caller can hide or remove it. */
  addButton(name, label, onclick, { before = this.ccBtn, cls = '' } = {}) {
    const b = el('button', { class: 'vp-btn ' + cls, type: 'button', 'aria-label': label, title: label, onclick: (e) => { e.stopPropagation(); onclick(e); } });
    b.append(vpIcon(name));
    before.before(b);
    return b;
  }

  /** Replace a button's icon only when it changes: swapping it on every timeupdate removed the
   * icon under the mouse between press and release, so clicks were lost. */
  setIcon(b, name) {
    if (b.dataset.icon === name) return;
    b.dataset.icon = name;
    b.replaceChildren(vpIcon(name));
  }

  bindSeek() {
    const pos = (e) => { const r = this.bar.getBoundingClientRect(); const x = Math.min(Math.max(e.clientX - r.left, 0), r.width); return { frac: r.width ? x / r.width : 0, x }; };
    const isRtl = () => getComputedStyle(this.bar).direction === 'rtl';
    const frac = (e) => { const p = pos(e); return { ...p, frac: isRtl() ? 1 - p.frac : p.frac }; };
    this.bar.addEventListener('mousemove', (e) => {
      if (!this.canSeek || !this.dur) return;
      const p = frac(e);
      this.tip.textContent = fmtTime(p.frac * this.dur);
      this.tip.style.left = pos(e).x + 'px';
    });
    this.bar.addEventListener('pointerdown', (e) => {
      if (!this.canSeek || !this.dur) return;
      e.stopPropagation();
      this.bar.setPointerCapture(e.pointerId);
      this.scrub = true;
      this.ui.classList.add('scrubbing');
      const move = (ev) => { this.scrubFrac = frac(ev).frac; this.render(); };
      const up = (ev) => {
        this.bar.removeEventListener('pointermove', move);
        this.bar.removeEventListener('pointerup', up);
        this.scrub = false;
        this.ui.classList.remove('scrubbing');
        this.v.currentTime = frac(ev).frac * this.dur;
      };
      move(e);
      this.bar.addEventListener('pointermove', move);
      this.bar.addEventListener('pointerup', up);
    });
    this.bar.addEventListener('click', (e) => e.stopPropagation());
    this.bar.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); this.skip((e.key === 'ArrowRight') !== (getComputedStyle(this.bar).direction === 'rtl') ? 5 : -5); }
    });
  }

  key(e) {
    if (!this.ui.isConnected || App.screen !== 'player') return;
    if (e.target.closest && e.target.closest('input, textarea, [contenteditable], .drawer')) return;
    const k = e.key.toLowerCase();
    const map = {
      ' ': () => this.toggle(true), k: () => this.toggle(true),
      arrowleft: () => this.skip(-10), j: () => this.skip(-10),
      arrowright: () => this.skip(10), l: () => this.skip(10),
      arrowup: () => { this.v.volume = Math.min(1, this.v.volume + 0.05); this.setMuted(false); },
      arrowdown: () => { this.v.volume = Math.max(0, this.v.volume - 0.05); VP_PREFS.set({ volume: this.v.volume }); },
      m: () => this.setMuted(!this.v.muted), f: () => this.fullscreen(), c: () => this.toggleSubs(),
    };
    if (!map[k] || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    map[k]();
    this.host.closest('.player')?.dispatchEvent(new Event('mousemove'));
  }

  // ---------- Subtitles, audio, quality, speed ----------
  subTracks() {
    if (this.opts.tracks) return this.opts.tracks.subs();
    const h = this.opts.hls;
    if (h && h.subtitleTracks && h.subtitleTracks.length) {
      const list = h.subtitleTracks.map((tr, i) => ({ id: i, label: tr.name || tr.lang || t('vp.track', { n: i + 1 }), on: h.subtitleTrack === i && h.subtitleDisplay !== false }));
      if (this.file) list.push({ id: 'file', label: this.file.label, on: this.file.track.mode === 'showing' });
      return list;
    }
    return [...this.v.textTracks].filter((t) => /subtitles|captions/.test(t.kind)).map((tr, i) => ({ id: i, label: tr.label || tr.language || t('vp.track', { n: i + 1 }), on: tr.mode === 'showing' }));
  }
  setSub(id) {
    if (this.opts.tracks) return this.opts.tracks.setSub(id);
    const h = this.opts.hls;
    if (h && h.subtitleTracks && h.subtitleTracks.length) {
      if (this.file) this.file.track.mode = id === 'file' ? 'showing' : 'disabled';
      h.subtitleTrack = id === 'file' ? -1 : id; h.subtitleDisplay = id !== 'file' && id >= 0;
    }
    else [...this.v.textTracks].filter((t) => /subtitles|captions/.test(t.kind)).forEach((t, i) => (t.mode = i === id ? 'showing' : 'disabled'));
    VP_PREFS.set({ subLang: this.subTracks().find((x) => x.id === id)?.label || null });
  }
  /** Subtitles from the person's device work on anything Sahra plays itself, except live TV. */
  get canLoadSubs() { return !this.opts.tracks && !this.isLive && typeof AddonCore !== 'undefined'; }
  pickSubFile() {
    const input = el('input', { type: 'file', accept: '.srt,.vtt' });
    input.addEventListener('change', async () => {
      const f = input.files[0];
      if (f) this.addSubFile(f.name, await f.arrayBuffer());
    });
    input.click();
  }
  addSubFile(name, buffer) {
    const vtt = AddonCore.toVtt(AddonCore.decodeSubtitle(buffer));
    if (!vtt.includes('-->')) return toast(t('vp.subBad'));
    this.file?.remove();
    this.file = el('track', { kind: 'subtitles', label: name, src: URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' })) });
    this.v.append(this.file);
    const file = this.file;
    const only = () => {
      if (this.file !== file) return;
      const h = this.opts.hls;
      this.setSub(h?.subtitleTracks?.length ? 'file' : this.subTracks().length - 1);
      this.render();
    };
    only();
    // Chromium may switch on an English track of its own when a track is added: choose again once loaded.
    file.addEventListener('load', only, { once: true });
  }
  setDelay(d) {
    this.delay = Math.round(d * 10) / 10;
    this.shiftCues();
  }
  /** Moves the shown subtitles by `delay`, always from their own times (streams keep adding cues). */
  shiftCues() {
    if (!this.delay && !this.shifted) return;
    this.shifted = true;
    for (const track of this.v.textTracks) {
      if (track.mode === 'disabled' || !track.cues) continue;
      for (const c of [...track.cues]) {
        c.sahraAt ||= [c.startTime, c.endTime];
        const start = Math.max(0, c.sahraAt[0] + this.delay), end = Math.max(start, c.sahraAt[1] + this.delay);
        if (c.startTime !== start || c.endTime !== end) { c.endTime = end; c.startTime = start; }
      }
    }
  }
  /** Size, colour and background of the subtitles, remembered. */
  styleSubs() {
    const p = VP_PREFS.get();
    for (const s of ['s', 'l', 'xl']) this.host.classList.toggle('cue-' + s, p.subSize === s);
    this.host.classList.toggle('cue-yellow', !!p.subYellow);
    this.host.classList.toggle('cue-clear', !!p.subClear);
  }
  toggleSubs() {
    const tr = this.subTracks();
    if (!tr.length) return toast(t('vp.noSubs'));
    const on = tr.findIndex((t) => t.on);
    this.setSub(on >= 0 ? -1 : tr[0].id);
    toast(on >= 0 ? t('vp.subsOff') : t('vp.subsOn', { l: tr[0].label }));
  }
  audioTracks() {
    if (this.opts.tracks) return this.opts.tracks.audio();
    const h = this.opts.hls;
    if (h && h.audioTracks && h.audioTracks.length > 1) return h.audioTracks.map((tr, i) => ({ id: i, label: tr.name || tr.lang || t('vp.audioN', { n: i + 1 }), on: h.audioTrack === i }));
    const a = this.v.audioTracks;
    if (a && a.length > 1) return [...a].map((tr, i) => ({ id: i, label: tr.label || tr.language || t('vp.audioN', { n: i + 1 }), on: tr.enabled }));
    return [];
  }
  setAudio(id) {
    if (this.opts.tracks) return this.opts.tracks.setAudio(id);
    const h = this.opts.hls;
    if (h && h.audioTracks && h.audioTracks.length > 1) h.audioTrack = id;
    else if (this.v.audioTracks) [...this.v.audioTracks].forEach((t, i) => (t.enabled = i === id));
  }
  levels() {
    const h = this.opts.hls;
    if (!h || !h.levels || h.levels.length < 2) return [];
    const name = (l) => (l?.height ? `${l.height}p` : l ? `${Math.round(l.bitrate / 1000)} kbps` : '');
    // What the person chose counts, not the level still playing: a switch takes a moment to happen.
    const sel = this.chosenLevel ?? (h.autoLevelEnabled ? -1 : h.loadLevel);
    const playing = h.levels[h.currentLevel];
    return [{ id: -1, label: sel === -1 && playing ? t('vp.autoQ', { q: name(playing) }) : t('vp.auto'), on: sel === -1 },
      ...h.levels.map((l, i) => ({ id: i, label: name(l), on: sel === i })).reverse()];
  }

  menu(kind, anchor) {
    if (!this.pop.classList.contains('hidden') && this.pop.dataset.kind === kind) return this.pop.classList.add('hidden');
    this.pop.dataset.kind = kind;
    const item = (label, on, fn, sub) => el('button', { class: 'vp-item' + (on ? ' on' : ''), type: 'button', role: 'menuitemradio', 'aria-checked': on ? 'true' : 'false', onclick: fn },
      el('span', { class: 'vp-check' }, on ? vpIcon('check') : null), el('span', {}, label), sub ? el('span', { class: 'vp-sub' }, sub) : null);
    const list = (title, items, back) => {
      const head = el('div', { class: 'vp-head' }, back ? el('button', { class: 'vp-backbtn', type: 'button', 'aria-label': t('vp.backMenu'), onclick: back }, vpIcon('chevron')) : null, title);
      this.pop.replaceChildren(head, ...items);
    };
    // Clean view over a streaming platform: what Sahra cannot list, the platform's own menu can.
    const siteMenu = () => this.opts.siteMenu && el('button', { class: 'vp-item vp-nav', type: 'button', onclick: () => { this.pop.classList.add('hidden'); this.opts.siteMenu(); } },
      el('span', { class: 'vp-check' }), el('span', {}, t('vp.siteMenu', { name: this.opts.siteName || '' })), vpIcon('chevron'));
    const render = {
      cc: () => {
        const tr = this.subTracks();
        const nav = (label, sub, fn) => el('button', { class: 'vp-item vp-nav', type: 'button', onclick: fn }, el('span', { class: 'vp-check' }), el('span', {}, label), sub ? el('span', { class: 'vp-sub' }, sub) : null, vpIcon('chevron'));
        const rows = tr.length
          ? [item(t('vp.off'), !tr.some((t) => t.on), () => { this.setSub(-1); render.cc(); }), ...tr.map((t) => item(t.label, t.on, () => { this.setSub(t.id); render.cc(); }))]
          : [el('p', { class: 'vp-empty' }, t('vp.noSubs'))];
        if (tr.length && !this.opts.tracks) rows.push(nav(t('vp.subDelay'), this.delay ? `${this.delay > 0 ? '+' : ''}${this.delay} s` : '', () => render.delay()), nav(t('vp.subLook'), '', () => render.look()));
        if (this.canLoadSubs) rows.push(nav(t('vp.subFile'), '', () => { this.pop.classList.add('hidden'); this.pickSubFile(); }));
        if (siteMenu()) rows.push(siteMenu());
        list(t('vp.subs'), rows);
      },
      delay: () => list(`${t('vp.subDelay')} ${this.delay > 0 ? '+' : ''}${this.delay} s`, [
        item(t('vp.subEarlier'), false, () => { this.setDelay(this.delay - 0.5); render.delay(); }),
        item(t('vp.subLater'), false, () => { this.setDelay(this.delay + 0.5); render.delay(); }),
        item(t('vp.subReset'), !this.delay, () => { this.setDelay(0); render.delay(); }),
      ], () => render.cc()),
      look: () => {
        const p = VP_PREFS.get(), set = (patch) => { VP_PREFS.set(patch); this.styleSubs(); render.look(); };
        list(t('vp.subLook'), [
          ...['s', 'm', 'l', 'xl'].map((s) => item(t('vp.size.' + s), (p.subSize || 'm') === s, () => set({ subSize: s }))),
          item(t('vp.subYellow'), !!p.subYellow, () => set({ subYellow: !p.subYellow })),
          item(t('vp.subClear'), !!p.subClear, () => set({ subClear: !p.subClear })),
        ], () => render.cc());
      },
      settings: () => {
        const rate = this.v.sahraBaseRate || this.v.playbackRate; // without the room's catch-up nudge
        const lv = this.levels(), au = this.audioTracks();
        const rows = [];
        if (!this.isLive) rows.push(el('button', { class: 'vp-item vp-nav', type: 'button', onclick: () => render.speed() }, el('span', { class: 'vp-check' }), el('span', {}, t('vp.speed')), el('span', { class: 'vp-sub' }, rate === 1 ? t('vp.normal') : `${rate}×`), vpIcon('chevron')));
        if (lv.length) rows.push(el('button', { class: 'vp-item vp-nav', type: 'button', onclick: () => render.quality() }, el('span', { class: 'vp-check' }), el('span', {}, t('vp.quality')), el('span', { class: 'vp-sub' }, (lv.find((l) => l.on) || lv[0]).label), vpIcon('chevron')));
        if (au.length) rows.push(el('button', { class: 'vp-item vp-nav', type: 'button', onclick: () => render.audio() }, el('span', { class: 'vp-check' }), el('span', {}, t('vp.audio')), el('span', { class: 'vp-sub' }, (au.find((a) => a.on) || au[0]).label), vpIcon('chevron')));
        if (!au.length && siteMenu()) rows.push(siteMenu());
        if (!rows.length) rows.push(el('p', { class: 'vp-empty' }, t('vp.nothing')));
        list(t('vp.settings'), rows);
      },
      speed: () => list(t('vp.speed'), [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => item(r === 1 ? t('vp.normal') : `${r}×`, (this.v.sahraBaseRate || this.v.playbackRate) === r, () => { this.v.playbackRate = r; VP_PREFS.set({ rate: r }); render.speed(); })), () => render.settings()),
      quality: () => list(t('vp.quality'), this.levels().map((l) => item(l.label, l.on, () => { this.chosenLevel = l.id; this.opts.hls.currentLevel = l.id; render.quality(); })), () => render.settings()),
      audio: () => list(t('vp.audio'), this.audioTracks().map((a) => item(a.label, a.on, () => { this.setAudio(a.id); setTimeout(render.audio, 50); })), () => render.settings()),
    };
    render[kind]();
    this.pop.classList.remove('hidden');
    const r = anchor.getBoundingClientRect(), hr = this.ui.getBoundingClientRect();
    // Measured from the side the menu is anchored to: the right edge in English, the left edge in Arabic.
    const rtl = getComputedStyle(this.ui).direction === 'rtl';
    this.pop.style.insetInlineEnd = Math.max(12, (rtl ? r.left - hr.left : hr.right - r.right) - 40) + 'px';
  }

  render() {
    const v = this.v;
    const live = this.isLive;
    this.ui.classList.toggle('is-live', live);
    this.ui.classList.toggle('paused', v.paused);
    this.setIcon(this.playBtn, v.paused ? 'play' : 'pause');
    this.playBtn.setAttribute('aria-label', v.paused ? t('vp.playKey') : t('vp.pauseKey'));
    this.setIcon(this.volBtn, v.muted || v.volume === 0 ? 'mute' : v.volume < 0.5 ? 'volLow' : 'vol');
    this.volRange.value = v.muted ? 0 : v.volume;
    this.volRange.style.setProperty('--p', (v.muted ? 0 : v.volume) * 100 + '%');
    const fs = this.isFull;
    this.setIcon(this.fullBtn, fs ? 'exitFull' : 'full');
    this.fullBtn.setAttribute('aria-label', fs ? t('vp.exitFullKey') : t('vp.fullKey'));
    this.pipBtn.classList.toggle('hidden', !!this.opts.noPip || !document.pictureInPictureEnabled || !!v.srcObject && !v.videoWidth);
    this.ccBtn.classList.toggle('hidden', !this.subTracks().length && !this.opts.siteMenu && !this.canLoadSubs);
    const d = this.dur;
    if (!live && Number.isFinite(d) && d > 0) {
      const t = this.scrub ? this.scrubFrac * d : v.currentTime;
      const p = (t / d) * 100;
      this.fill.style.width = p + '%';
      this.knob.style.insetInlineStart = p + '%';
      let b = 0;
      for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 1) b = Math.max(b, v.buffered.end(i));
      this.buf.style.width = (b / d) * 100 + '%';
      this.time.textContent = `${fmtTime(t)} / ${fmtTime(d)}`;
    } else {
      this.time.textContent = '';
    }
    const r = v.seekable;
    const behind = live && r && r.length && r.end(r.length - 1) - v.currentTime > 8;
    this.liveBadge.classList.toggle('behind', !!behind);
  }

  destroy() {
    document.removeEventListener('keydown', this.onKey);
    document.removeEventListener('fullscreenchange', this.onFs);
    this.screenEl?.classList.remove('vfull');
    document.removeEventListener('click', this.closeMenu);
    if (document.pictureInPictureElement === this.v) document.exitPictureInPicture().catch(() => {});
    this.ui.remove();
  }
}

