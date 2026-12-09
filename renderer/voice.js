/* Voice in rooms: voice messages in the chat, and voice calls like a Discord voice channel.
 *
 * Voice call model
 *  - Audio-only WebRTC mesh between the people who joined voice, separate from the video stream peers.
 *  - Whoever joins voice later calls (offers to) everyone already in it, so two peers never offer at once.
 *  - Opus is tuned for speech: DTX (almost no traffic while silent), in-band FEC (rides out packet
 *    loss), mono, about 40 kbps. The browser's echo cancellation, noise suppression and gain control
 *    are on, so the film playing in the room is not sent back through the microphone.
 *  - Speaking rings come from a level meter on each stream here, so they cost no traffic.
 *  - A dropped link is repaired with an ICE restart by the side that called; after 3 tries it redials.
 * Voice messages
 *  - Recorded with MediaRecorder (Opus, 24 kbps, up to 60 s), sent once through the room socket with a
 *    small waveform, never stored on the server. Played with Web Audio so seeking works.
 */

const VOICE_MAX_NOTE = 60; // seconds
const VOICE_NOTE_B64_MAX = 700 * 1024; // matches the server limit
const MIC_CONSTRAINTS = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };

/** Add speech-friendly Opus settings to an SDP (they tell the other side how to send to us). */
function tuneOpus(sdp) {
  const m = sdp.match(/a=rtpmap:(\d+) opus\/48000/i);
  if (!m) return sdp;
  const pt = m[1];
  const extra = { minptime: 10, useinbandfec: 1, usedtx: 1, stereo: 0, 'sprop-stereo': 0, maxaveragebitrate: 40000 };
  return sdp.replace(new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`), (_, params) => {
    const kv = {};
    for (const part of params.split(';')) {
      const [k, v] = part.trim().split('=');
      if (k) kv[k] = v;
    }
    Object.assign(kv, extra);
    return `a=fmtp:${pt} ` + Object.entries(kv).map(([k, v]) => `${k}=${v}`).join(';');
  });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function base64ToBlob(b64, type) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

function micError(e) {
  return t(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'voice.micBlocked' : 'voice.noMic');
}

const VOICE_VOL_KEY = 'sahra.voiceVolumes';

/* ---------- Voice ducking ----------
 * While someone in the call talks, the film drops to a share of the person's own volume and comes back
 * about half a second after they stop (Player.setDuck; the person's volume setting is never changed).
 * Against pumping: a sound counts as speech only once it has lasted DUCK_MIN_TALK, short gaps between
 * words keep it going (DUCK_GAP), the film waits DUCK_HOLD before coming back, and the level glides down
 * (attack) and back up (release) instead of jumping. Optional in Settings → Voice. */
const DUCK_LEVELS = { light: 0.5, medium: 0.3, strong: 0.15 };
const DUCK_MIN_TALK = 150; // ms of sound before it counts as speech (a cough, a click or a laugh's first beat don't)
const DUCK_GAP = 250; // ms of quiet that ends a run of sound
const DUCK_HOLD = 500; // ms after the last sound before the film comes back
const DUCK_ATTACK = 0.15; // s down
const DUCK_RELEASE = 0.6; // s back up

const Duck = {
  level: 1, // factor sent to the player now
  get enabled() { return settings.get().duck !== false; },
  get factor() { return DUCK_LEVELS[settings.get().duckLevel] || DUCK_LEVELS.medium; },
  get self() { return settings.get().duckSelf === true; },

  /** One meter reading (from Voice.tick): runFrom..loudAt is the current run of sound. */
  feed(m, loud, now) {
    if (!loud) return;
    if (!m.runFrom || now - m.loudAt > DUCK_GAP) m.runFrom = now;
    m.loudAt = now;
  },
  talking(m, now) { return !!m.runFrom && m.loudAt - m.runFrom >= DUCK_MIN_TALK && now - m.loudAt < DUCK_HOLD; },

  update(now = performance.now()) {
    let want = false;
    if (this.enabled && Voice.active && !Voice.deafened) {
      for (const [id, m] of Voice.meters) {
        // Me only if chosen; someone I turned down to 0% doesn't count.
        if (id === Room.id ? !this.self : !(Voice.peers.get(id)?.audio.volume > 0)) continue;
        if (this.talking(m, now)) { want = true; break; }
      }
    }
    const level = want ? this.factor : 1;
    if (level === this.level) return;
    const down = level < this.level;
    this.level = level;
    Player.setDuck(level, down ? DUCK_ATTACK : DUCK_RELEASE);
  },
};

/* ---------- Voice diagnostics ----------
 * Read-only numbers about each voice link, shown in the room card so a slow call can be
 * blamed on the right thing (a TURN relay, a growing jitter buffer, or loss). Nothing
 * here touches the audio path: getStats() only reads the peer connection. */

 /** Parse one pc.getStats() report — an array, or the Map-like RTCStatsReport — into
  *  { via, rttMs, bufMs, lossPct }. Missing pieces come back null; never throws. */
function parseVoiceStats(reports) {
  const out = { via: 'direct', rttMs: null, bufMs: null, lossPct: null };
  let list = [];
  try {
    if (!reports) return out;
    list = Array.isArray(reports) ? reports : [...reports.values()];
  } catch { return out; }
  const byId = new Map();
  for (const r of list) if (r && typeof r.id === 'string') byId.set(r.id, r);
  // The pair carrying the call: the transport's selected pair first, else the nominated
  // pair, else any succeeded pair.
  const pairs = list.filter((r) => r && r.type === 'candidate-pair');
  const transport = list.find((r) => r && r.type === 'transport' && r.selectedCandidatePairId);
  let pair = (transport && byId.get(transport.selectedCandidatePairId)) || null;
  if (!pair) pair = pairs.find((r) => r.nominated) || pairs.find((r) => r.state === 'succeeded') || pairs[0] || null;
  if (pair) {
    if (typeof pair.currentRoundTripTime === 'number') out.rttMs = Math.round(pair.currentRoundTripTime * 1000);
    const local = byId.get(pair.localCandidateId);
    const remote = byId.get(pair.remoteCandidateId);
    if (local?.candidateType === 'relay' || remote?.candidateType === 'relay') out.via = 'relay';
  }
  const inbound = list.find((r) => r && r.type === 'inbound-rtp' && (r.kind === 'audio' || r.mediaType === 'audio'))
    || list.find((r) => r && r.type === 'inbound-rtp');
  if (inbound) {
    if (typeof inbound.jitterBufferDelay === 'number' && typeof inbound.jitterBufferEmittedCount === 'number' && inbound.jitterBufferEmittedCount > 0)
      out.bufMs = Math.round((inbound.jitterBufferDelay / inbound.jitterBufferEmittedCount) * 1000);
    if (typeof inbound.packetsLost === 'number' && typeof inbound.packetsReceived === 'number') {
      const total = inbound.packetsReceived + inbound.packetsLost;
      if (total > 0) out.lossPct = Math.round((inbound.packetsLost / total) * 1000) / 10;
    }
  }
  return out;
}

/** One word for a voice link, from its numbers: 'good', 'fair' or 'poor' ('wait' before any numbers). */
function voiceQuality({ rttMs, bufMs, lossPct } = {}) {
  if (rttMs == null && bufMs == null && lossPct == null) return 'wait';
  if ((lossPct ?? 0) >= 5 || (rttMs ?? 0) >= 400 || (bufMs ?? 0) >= 300) return 'poor';
  if ((lossPct ?? 0) >= 2 || (rttMs ?? 0) >= 200 || (bufMs ?? 0) >= 150) return 'fair';
  return 'good';
}

const Voice = {
  active: false,
  joining: false,
  muted: false,
  deafened: false,
  mutedBeforeDeafen: false,
  stream: null, // my microphone
  peers: new Map(), // id -> { pc, audio, offerer, pending: [], restarts, timer }
  diagTimer: null, // 2 s poll of Voice.diag() while in voice
  meters: new Map(), // id -> { src, an, buf, last }
  speaking: new Set(),
  ctx: null,
  volumes: (() => { try { return JSON.parse(localStorage.getItem(VOICE_VOL_KEY)) || {}; } catch { return {}; } })(),

  get supported() {
    return Room.features.includes('voice') && !!navigator.mediaDevices?.getUserMedia && typeof RTCPeerConnection !== 'undefined';
  },
  /** People in this room's voice channel (from the room's member list). */
  get members() { return Room.members.filter((m) => m.voice); },
  voiceOf(id) { return Room.members.find((m) => m.id === id)?.voice || null; },

  audioCtx() {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (settings.get().voiceOut) this.ctx.setSinkId?.(settings.get().voiceOut).catch(() => {});
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  },

  /** The microphone chosen in Settings (falls back to the system default if it's gone). */
  getMic() {
    const id = settings.get().voiceIn;
    return navigator.mediaDevices.getUserMedia({ audio: { ...MIC_CONSTRAINTS, ...(id ? { deviceId: { ideal: id } } : {}) }, video: false });
  },

  /** Send call audio, voice messages and sounds to the speakers chosen in Settings. */
  applyOutput() {
    const id = settings.get().voiceOut || '';
    for (const p of this.peers.values()) p.audio.setSinkId?.(id).catch(() => {});
    if (this.ctx?.setSinkId) this.ctx.setSinkId(id).catch(() => {});
  },

  // ---------- Push to talk ----------
  get ptt() { return settings.get().voiceMode === 'ptt'; },
  pttKey() { return settings.get().pttKey || { code: 'Backquote', label: '`' }; },
  pttDown: false,
  pttTimer: null,
  setTalking(on) {
    clearTimeout(this.pttTimer);
    if (on) { this.pttDown = true; this.applyMute(); VoiceUI.speaking(); return; }
    // A short release delay keeps the end of the last word.
    this.pttTimer = setTimeout(() => { this.pttDown = false; this.applyMute(); VoiceUI.speaking(); }, 160);
  },
  /** Mic is actually sending: not muted, and the key is held in push-to-talk mode. */
  get transmitting() { return this.active && !this.muted && (!this.ptt || this.pttDown); },

  // ---------- Join / leave / mute ----------

  async join() {
    if (this.active || this.joining || !Room.inRoom) return;
    if (!this.supported) return toast(t('voice.serverOld'), 4000);
    this.joining = true;
    this.audioCtx(); // created inside the click so it may play
    VoiceUI.render();
    let stream;
    try { stream = await this.getMic(); } catch (e) {
      this.joining = false;
      VoiceUI.render();
      return toast(micError(e), 4000);
    }
    this.joining = false;
    if (!Room.inRoom) { stream.getTracks().forEach((tr) => tr.stop()); return VoiceUI.render(); }
    this.stream = stream;
    this.watchMicTrack();
    this.active = true;
    this.startDiag();
    this.pollDiag(); // first numbers without waiting for the 2 s tick
    this.deafened = false;
    this.applyMute();
    this.watch(Room.id, stream);
    Room.send({ type: 'voice', action: 'join', muted: this.muted, deafened: false });
    this.cue('join');
    VoiceUI.render();
  },

  /** notify=false when the room itself is gone (the server already knows). */
  leave(notify = true) {
    if (!this.active) return;
    if (notify) Room.send({ type: 'voice', action: 'leave' });
    for (const id of [...this.peers.keys()]) this.closePeer(id);
    this.unwatch(Room.id);
    this.stream?.getTracks().forEach((tr) => tr.stop());
    this.stream = null;
    this.active = false;
    this.stopDiag();
    this.renderDiag([]);
    this.deafened = false;
    this.pttDown = false;
    clearTimeout(this.pttTimer);
    this.speaking.clear();
    Duck.update();
    if (notify) this.cue('leave');
    VoiceUI.render();
  },

  toggleMute() {
    if (!this.active) return;
    if (this.deafened) { this.deafened = false; this.muted = false; } // like Discord: unmuting also undeafens
    else this.muted = !this.muted;
    this.applyMute();
    this.sendState();
    this.cue(this.muted ? 'mute' : 'unmute');
    VoiceUI.render();
  },

  toggleDeafen() {
    if (!this.active) return;
    this.deafened = !this.deafened;
    if (this.deafened) { this.mutedBeforeDeafen = this.muted; this.muted = true; } else this.muted = this.mutedBeforeDeafen;
    this.applyMute();
    this.sendState();
    this.cue(this.deafened ? 'mute' : 'unmute');
    VoiceUI.render();
  },

  applyMute() {
    const send = !this.muted && (!this.ptt || this.pttDown);
    this.stream?.getAudioTracks().forEach((tr) => { tr.enabled = send; });
    for (const p of this.peers.values()) p.audio.muted = this.deafened;
  },

  sendState() { Room.send({ type: 'voice', action: 'state', muted: this.muted, deafened: this.deafened }); },

  /** Microphone unplugged or switched by the system: pick up the new default without dropping the call. */
  watchMicTrack() {
    const tr = this.stream?.getAudioTracks()[0];
    if (tr) tr.onended = () => this.replaceMic();
  },

  async replaceMic() {
    if (!this.active) return;
    let s;
    try { s = await this.getMic(); } catch (e) { toast(micError(e), 4000); return this.leave(); }
    if (!this.active) return s.getTracks().forEach((tr) => tr.stop());
    this.unwatch(Room.id);
    this.stream?.getTracks().forEach((tr) => tr.stop());
    this.stream = s;
    const track = s.getAudioTracks()[0];
    for (const p of this.peers.values()) for (const snd of p.pc.getSenders()) snd.replaceTrack(track).catch(() => {});
    this.applyMute();
    this.watch(Room.id, s);
    this.watchMicTrack();
  },

  // ---------- Room events ----------

  /** The server accepted my join: call everyone who was already in voice. */
  onJoined(peers) {
    if (!this.active) return;
    for (const id of peers) this.call(id);
  },

  /** Someone's voice state changed (Room has already updated its member list). */
  onState(id, voice, was) {
    if (id === Room.id) return;
    if (!voice) this.closePeer(id);
    if (this.active && !!voice !== !!was) this.cue(voice ? 'join' : 'leave');
    VoiceUI.render();
  },

  onMemberLeft(id) {
    if (this.peers.has(id) && this.active) this.cue('leave');
    this.closePeer(id);
  },

  // ---------- WebRTC ----------

  newPeer(id, offerer) {
    this.closePeer(id);
    const pc = new RTCPeerConnection({ iceServers: Room.iceServers(), bundlePolicy: 'max-bundle', rtcpMuxPolicy: 'require' });
    const audio = el('audio', { autoplay: '' });
    audio.muted = this.deafened;
    audio.volume = this.volumeOf(id);
    if (settings.get().voiceOut) audio.setSinkId?.(settings.get().voiceOut).catch(() => {});
    $('#voiceAudio').append(audio);
    const p = { pc, audio, offerer, pending: [], restarts: 0, timer: null };
    this.peers.set(id, p);
    const track = this.stream?.getAudioTracks()[0];
    if (track) pc.addTrack(track, this.stream);
    else pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.ontrack = (e) => {
      const s = e.streams[0] || new MediaStream([e.track]);
      audio.srcObject = s;
      audio.play().catch(() => {});
      this.watch(id, s);
    };
    pc.onicecandidate = (e) => e.candidate && Room.signal(id, { kind: 'v-ice', candidate: e.candidate });
    pc.onconnectionstatechange = () => this.onConnState(id, p);
    return p;
  },

  async call(id) {
    const p = this.newPeer(id, true);
    try { await this.sendOffer(id, p, false); } catch (e) { console.warn('voice offer failed', e); }
  },

  async sendOffer(id, p, restart) {
    const offer = await p.pc.createOffer({ iceRestart: restart });
    await p.pc.setLocalDescription({ type: 'offer', sdp: tuneOpus(offer.sdp) });
    Room.signal(id, { kind: 'v-offer', sdp: p.pc.localDescription, restart });
  },

  async onSignal(from, data) {
    if (!this.active || from === Room.id) return;
    try {
      if (data.kind === 'v-offer') {
        let p = this.peers.get(from);
        // An ICE restart renegotiates the same link; any other offer starts a fresh one.
        if (!p || p.offerer || !data.restart) p = this.newPeer(from, false);
        await p.pc.setRemoteDescription(data.sdp);
        await this.flush(p);
        const answer = await p.pc.createAnswer();
        await p.pc.setLocalDescription({ type: 'answer', sdp: tuneOpus(answer.sdp) });
        Room.signal(from, { kind: 'v-answer', sdp: p.pc.localDescription });
        this.tuneSender(p.pc);
      } else if (data.kind === 'v-answer') {
        const p = this.peers.get(from);
        if (!p || p.pc.signalingState !== 'have-local-offer') return;
        await p.pc.setRemoteDescription(data.sdp);
        await this.flush(p);
        this.tuneSender(p.pc);
      } else if (data.kind === 'v-ice') {
        const p = this.peers.get(from);
        if (!p) return;
        if (!p.pc.remoteDescription) p.pending.push(data.candidate);
        else await p.pc.addIceCandidate(data.candidate).catch(() => {});
      }
    } catch (e) { console.warn('voice signal', data.kind, e); }
  },

  async flush(p) {
    const list = p.pending.splice(0);
    for (const c of list) await p.pc.addIceCandidate(c).catch(() => {});
  },

  tuneSender(pc) {
    for (const s of pc.getSenders()) {
      if (s.track && s.track.kind !== 'audio') continue;
      const prm = s.getParameters();
      if (!prm.encodings?.length) continue;
      for (const enc of prm.encodings) { enc.maxBitrate = 40000; enc.priority = 'high'; enc.networkPriority = 'high'; }
      s.setParameters(prm).catch(() => {});
    }
  },

  onConnState(id, p) {
    if (this.peers.get(id) !== p) return;
    const st = p.pc.connectionState;
    clearTimeout(p.timer);
    if (st === 'connected') p.restarts = 0;
    else if (st === 'disconnected') p.timer = setTimeout(() => p.pc.connectionState === 'disconnected' && this.restart(id, p), 4000);
    else if (st === 'failed') this.restart(id, p);
    RoomUI.render(); // the People list shows a "connecting" dot until the link is up
  },

  restart(id, p) {
    if (!this.active || !p.offerer || this.peers.get(id) !== p || !this.voiceOf(id)) return; // the caller repairs the link
    if (p.restarts++ >= 3) return this.call(id);
    p.pc.restartIce?.();
    this.sendOffer(id, p, true).catch(() => {});
  },

  closePeer(id) {
    const p = this.peers.get(id);
    if (!p) return;
    clearTimeout(p.timer);
    p.pc.onconnectionstatechange = null;
    p.pc.close();
    p.audio.srcObject = null;
    p.audio.remove();
    this.peers.delete(id);
    this.unwatch(id);
    this.speaking.delete(id);
    VoiceUI.speaking();
  },

  /** 'connecting' | 'connected' | 'failed' for a voice member I am linked to. */
  linkState(id) {
    const st = this.peers.get(id)?.pc.connectionState;
    return st === 'connected' ? 'connected' : st === 'failed' ? 'failed' : 'connecting';
  },

  // ---------- Voice diagnostics (read-only; the audio path is untouched) ----------

  /** One stats row per voice peer: { id, name, via, rttMs, bufMs, lossPct }. */
  async diag() {
    const rows = [];
    for (const [id, p] of this.peers) {
      let stats = null;
      try { stats = await p.pc.getStats(); } catch { stats = null; }
      rows.push({ id, name: Room.nameOf(id), ...parseVoiceStats(stats) });
    }
    return rows;
  },

  startDiag() {
    this.stopDiag();
    this.diagTimer = setInterval(() => this.pollDiag(), 2000);
    if (this.diagTimer && typeof this.diagTimer.unref === 'function') this.diagTimer.unref();
  },
  stopDiag() {
    if (this.diagTimer) { clearInterval(this.diagTimer); this.diagTimer = null; }
  },
  async pollDiag() {
    if (!this.active) return this.stopDiag();
    // getStats() only while the room panel is open: nobody sees the numbers otherwise.
    const drawer = $('#roomDrawer');
    if (drawer && drawer.classList.contains('hidden')) return;
    this.renderDiag(await this.diag());
  },
  diagOpen: false, // the numbers (RTT, buffer, loss) show only after a tap on the title
  renderDiag(rows) {
    const box = $('#voiceDiag');
    if (!box) return;
    const show = this.active && rows.length > 0;
    box.classList.toggle('hidden', !show);
    if (!show) { box.replaceChildren(); return; }
    const num = (v, unit) => (v == null ? '—' : v + unit);
    const head = el('button', { class: 'micro vd-head', type: 'button', 'aria-expanded': String(this.diagOpen), title: t('voice.diagMore'), onclick: () => { this.diagOpen = !this.diagOpen; this.renderDiag(rows); } }, t('voice.diag'));
    box.replaceChildren(
      head,
      ...rows.map((r) => {
        const q = voiceQuality(r);
        return el('div', { class: 'vd-row' },
          el('b', {}, r.name),
          el('span', { class: 'small vd-q vd-' + q }, el('i', { class: 'vd-dot' }), t('voice.q.' + q)),
          el('span', { class: 'muted small' }, t(r.via === 'relay' ? 'voice.diagRelay' : 'voice.diagDirect')),
          ...(this.diagOpen ? [
            el('span', { class: 'muted small vd-num' }, 'RTT ' + num(r.rttMs, 'ms')),
            el('span', { class: 'muted small vd-num' }, 'buf ' + num(r.bufMs, 'ms')),
            el('span', { class: 'muted small vd-num' }, 'loss ' + num(r.lossPct, '%')),
          ] : []));
      }),
    );
  },

  // ---------- Per-person volume (kept by name so it lasts across rooms) ----------

  /** Volumes are keyed by display name: the same person keeps their level across reconnects. */
  volumeByName(name) { const v = this.volumes[name]; return typeof v === 'number' ? v : 1; },
  volumeOf(id) { return this.volumeByName(Room.nameOf(id)); },
  /** What a voice note from this person plays at (my own notes always play full). */
  noteGainFor(note) { return note.mine ? 1 : this.volumeByName(note.name); },
  setVolume(id, v) {
    this.volumes[Room.nameOf(id)] = v;
    try { localStorage.setItem(VOICE_VOL_KEY, JSON.stringify(this.volumes)); } catch {}
    const p = this.peers.get(id);
    if (p) p.audio.volume = v;
    // A voice note from them playing right now follows the same level.
    const cur = NotePlayer.cur;
    if (cur?.note && !cur.note.mine && cur.note.name === Room.nameOf(id) && cur.gain) cur.gain.gain.value = v;
  },

  // ---------- Speaking detection ----------

  watch(id, stream) {
    this.unwatch(id);
    try {
      const ctx = this.audioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an); // not connected to the speakers: the <audio> element plays it
      this.meters.set(id, { src, an, buf: new Float32Array(an.fftSize), last: 0, runFrom: 0, loudAt: 0 });
      if (!this.meterTimer) this.meterTimer = setInterval(() => this.tick(), 50);
    } catch (e) { console.warn('voice meter', e); }
  },

  unwatch(id) {
    const m = this.meters.get(id);
    if (!m) return;
    m.src.disconnect();
    this.meters.delete(id);
    if (!this.meters.size) { clearInterval(this.meterTimer); this.meterTimer = null; }
    Duck.update(); // the one talking may have just left
  },

  tick() {
    const now = performance.now();
    let changed = false;
    for (const [id, m] of this.meters) {
      m.an.getFloatTimeDomainData(m.buf);
      let sum = 0;
      for (let i = 0; i < m.buf.length; i++) sum += m.buf[i] * m.buf[i];
      const rms = Math.sqrt(sum / m.buf.length);
      const silenced = id === Room.id ? !this.transmitting : !!this.voiceOf(id)?.muted;
      const loud = rms > 0.02 && !silenced;
      if (loud) m.last = now;
      Duck.feed(m, loud, now);
      const on = now - m.last < 280;
      if (on !== this.speaking.has(id)) { if (on) this.speaking.add(id); else this.speaking.delete(id); changed = true; }
    }
    if (changed) VoiceUI.speaking();
    Duck.update(now);
  },

  // ---------- Sounds (short tones, made here so nothing is downloaded) ----------

  cue(kind) {
    try {
      const ctx = this.audioCtx();
      const notes = { join: [523, 784], leave: [784, 523], mute: [440], unmute: [660] }[kind] || [600];
      let t0 = ctx.currentTime + 0.01;
      for (const f of notes) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(0.07, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
        o.connect(g).connect(ctx.destination);
        o.start(t0);
        o.stop(t0 + 0.15);
        t0 += 0.09;
      }
    } catch {}
  },
};

/* ---------- Voice messages: record ---------- */
const VoiceNote = {
  rec: null,
  stream: null,
  chunks: [],
  started: 0,
  duration: 0,
  cancelled: false,
  timer: null,

  get supported() {
    return Room.features.includes('voice-msg') && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  },
  get recording() { return !!this.rec; },

  mime() {
    return ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
  },

  async start() {
    if (this.rec || this.starting || !Room.inRoom) return;
    if (!this.supported) return toast(t('voice.serverOld'), 4000);
    this.starting = true;
    try { this.stream = await Voice.getMic(); } catch (e) {
      this.starting = false;
      return toast(micError(e), 4000);
    }
    this.starting = false;
    const mime = this.mime();
    try { this.rec = new MediaRecorder(this.stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 24000 }); } catch (e) {
      this.stream.getTracks().forEach((tr) => tr.stop());
      return toast(t('voice.noMic'));
    }
    this.chunks = [];
    this.cancelled = false;
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.onstop = () => this.finish();
    this.rec.start(250);
    this.started = performance.now();
    VoiceUI.recording(true);
    this.timer = setInterval(() => {
      const s = this.elapsed();
      VoiceUI.recTime(s);
      if (s >= VOICE_MAX_NOTE) this.stop();
    }, 200);
  },

  elapsed() { return (performance.now() - this.started) / 1000; },
  stop() { if (this.rec?.state === 'recording') { this.duration = this.elapsed(); this.rec.stop(); } },
  cancel() { this.cancelled = true; this.stop(); },

  async finish() {
    clearInterval(this.timer);
    this.stream?.getTracks().forEach((tr) => tr.stop());
    this.stream = null;
    const rec = this.rec;
    this.rec = null;
    VoiceUI.recording(false);
    if (this.cancelled) return;
    if (this.duration < 0.7) return toast(t('voice.tooShort'));
    if (!Room.inRoom) return;
    const blob = new Blob(this.chunks, { type: rec.mimeType || this.chunks[0]?.type || 'audio/webm' });
    const [peaks, data] = await Promise.all([notePeaks(blob), blobToBase64(blob)]);
    if (data.length > VOICE_NOTE_B64_MAX) return toast(t('voice.tooBig'));
    const duration = Math.min(VOICE_MAX_NOTE, Math.round(this.duration * 10) / 10);
    Room.send({ type: 'voice-msg', mime: blob.type, duration, peaks, data });
    VoiceUI.note({ name: Account.me.name, mine: true, blob, duration, peaks });
  },
};

/** A 40-bar waveform (0–15 each) for the chat bubble. */
async function notePeaks(blob, n = 40) {
  try {
    const buf = await Voice.audioCtx().decodeAudioData(await blob.arrayBuffer());
    const ch = buf.getChannelData(0);
    const size = Math.max(1, Math.floor(ch.length / n));
    const out = [];
    for (let i = 0; i < n; i++) {
      let max = 0;
      for (let j = i * size; j < (i + 1) * size && j < ch.length; j += 8) max = Math.max(max, Math.abs(ch[j]));
      out.push(max);
    }
    const top = Math.max(...out, 0.01);
    return out.map((v) => Math.round(Math.sqrt(v / top) * 15));
  } catch { return []; }
}

/* ---------- Voice messages: play (Web Audio, so seeking works on recorder files) ---------- */
const NotePlayer = {
  cur: null, // { note, src, t0 }
  decoded: null, // the one note whose audio is decoded (decoding all of them would waste memory)

  async toggle(note) {
    if (this.cur?.note === note) return this.pause();
    this.pause();
    const ctx = Voice.audioCtx();
    if (!note.buffer) {
      try { note.buffer = await ctx.decodeAudioData(await note.blob.arrayBuffer()); } catch { return toast(t('voice.cantPlay')); }
      if (this.decoded && this.decoded !== note) this.decoded.buffer = null;
      this.decoded = note;
    }
    if (note.offset >= note.buffer.duration - 0.05) note.offset = 0;
    this.start(note, note.offset || 0);
  },

  start(note, offset) {
    const ctx = Voice.audioCtx();
    const src = ctx.createBufferSource();
    src.buffer = note.buffer;
    // Voice notes used to play at full volume no matter what: route them through a gain node
    // at the sender's per-person level, like the live call audio.
    const gain = ctx.createGain();
    gain.gain.value = Voice.noteGainFor(note);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.onended = () => {
      if (this.cur?.src !== src) return;
      this.cur = null;
      note.offset = 0;
      note.render(0, false);
    };
    src.start(0, offset);
    this.cur = { note, src, gain, t0: ctx.currentTime - offset };
    const tick = () => {
      const c = this.cur;
      if (!c || c.note !== note) return;
      note.render(Math.min(1, (ctx.currentTime - c.t0) / note.buffer.duration), true);
      requestAnimationFrame(tick);
    };
    tick();
  },

  pause() {
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    c.src.onended = null;
    try { c.src.stop(); } catch {}
    try { c.gain?.disconnect(); } catch {}
    c.note.offset = Voice.audioCtx().currentTime - c.t0;
    c.note.render(c.note.offset / c.note.buffer.duration, false);
  },

  seek(note, frac) {
    const total = note.buffer?.duration || note.duration;
    note.offset = Math.max(0, Math.min(1, frac)) * total;
    if (this.cur?.note === note) {
      this.cur.src.onended = null;
      try { this.cur.src.stop(); } catch {}
      this.cur = null;
      this.start(note, note.offset);
    } else note.render(frac, false);
  },

  stopAll() { this.pause(); },
};

/* ---------- Voice UI: the room card's voice section, the corner voice bar, chat bubbles ---------- */
const VoiceUI = {
  openVolume: new Set(), // member ids whose volume slider is open

  bind() {
    $('#voiceJoin').addEventListener('click', () => Voice.join());
    $('#vdMute').addEventListener('click', () => Voice.toggleMute());
    $('#vdDeaf').addEventListener('click', () => Voice.toggleDeafen());
    $('#vdLeave').addEventListener('click', () => Voice.leave());
    $('#vdPeople').addEventListener('click', () => App.toggleDrawer(true));
    $('#noteBtn').addEventListener('click', () => VoiceNote.start());
    $('#recCancel').addEventListener('click', () => VoiceNote.cancel());
    $('#recSend').addEventListener('click', () => VoiceNote.stop());
    // Escape discards a recording before it closes the room card.
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && VoiceNote.recording) { e.preventDefault(); e.stopImmediatePropagation(); VoiceNote.cancel(); }
    }, true);
    // Push to talk: hold the chosen key (not while typing). Caught first so the player ignores it.
    const typing = (e) => e.target.closest?.('input, textarea, select, [contenteditable]');
    const isPtt = (e) => Voice.active && Voice.ptt && !VoiceSettings.capturing && e.code === Voice.pttKey().code && !typing(e);
    document.addEventListener('keydown', (e) => {
      if (!isPtt(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) Voice.setTalking(true);
    }, true);
    document.addEventListener('keyup', (e) => {
      if (!Voice.pttDown || e.code !== Voice.pttKey().code) return;
      e.stopImmediatePropagation();
      Voice.setTalking(false);
    }, true);
    window.addEventListener('blur', () => { if (Voice.pttDown) Voice.setTalking(false); });
    VoiceSettings.bind();
    document.addEventListener('keydown', (e) => {
      // Ctrl+Shift+M mute, Ctrl+Shift+D deafen (Discord's keys), anywhere in the app.
      if (!Voice.active || !(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'm') { e.preventDefault(); Voice.toggleMute(); } else if (k === 'd') { e.preventDefault(); Voice.toggleDeafen(); }
    });
  },

  /** Voice bits for one row of the People list. */
  memberRow(li, m) {
    li.dataset.id = m.id;
    if (!m.voice) return;
    li.classList.add('in-voice');
    if (Voice.speaking.has(m.id)) li.classList.add('speaking');
    const me = m.id === Room.id;
    const badges = el('span', { class: 'v-badges' });
    if (m.voice.deafened) badges.append(el('span', { class: 'v-badge', title: t('voice.deafened') }, icon('i-headset-off')));
    else if (m.voice.muted) badges.append(el('span', { class: 'v-badge', title: t('voice.muted') }, icon('i-mic-off')));
    if (Voice.active && !me && Voice.linkState(m.id) !== 'connected') badges.append(el('span', { class: 'v-link', title: t('voice.connecting') }));
    li.append(badges);
    if (!Voice.active || me) return;
    const btn = el('button', { class: 'icon-btn v-volbtn', type: 'button', 'aria-label': t('voice.volumeOf', { name: m.name }), 'aria-expanded': String(this.openVolume.has(m.id)) }, icon('i-volume'));
    btn.addEventListener('click', () => { this.openVolume.has(m.id) ? this.openVolume.delete(m.id) : this.openVolume.add(m.id); RoomUI.render(); });
    li.append(btn);
    if (this.openVolume.has(m.id)) {
      const pct = Math.round(Voice.volumeOf(m.id) * 100);
      const label = el('span', { class: 'v-vol-val' }, pct + '%');
      const range = el('input', { type: 'range', min: '0', max: '100', step: '1', value: String(pct), 'aria-label': t('voice.volumeOf', { name: m.name }) });
      range.addEventListener('input', () => { Voice.setVolume(m.id, range.value / 100); label.textContent = range.value + '%'; });
      li.append(el('div', { class: 'v-vol' }, icon('i-volume'), range, label));
    }
  },

  render() {
    const inRoom = Room.inRoom;
    const vm = inRoom ? Voice.members : [];
    // Room card: join button and who is in voice (hidden once I'm in: the corner bar takes over)
    const panel = $('#voicePanel');
    panel.classList.toggle('hidden', !inRoom || Voice.active);
    const join = $('#voiceJoin');
    join.disabled = Voice.joining;
    $('#voiceJoinText').textContent = t(Voice.joining ? 'voice.joining' : 'voice.join');
    $('#voiceCount').textContent = vm.length ? t('voice.count', { n: vm.length }) : t('voice.empty');
    $('#noteBtn').setAttribute('aria-label', t('voice.record'));
    $('#noteBtn').title = t('voice.record');
    // Corner voice bar
    const dock = $('#voiceDock');
    dock.classList.toggle('hidden', !Voice.active);
    $('#app').classList.toggle('in-voice', Voice.active);
    if (Voice.active) {
      const people = $('#vdPeople');
      people.innerHTML = '';
      for (const m of vm.slice(0, 5)) {
        const a = avatar({ name: m.name, color: m.color }, 'avatar-xs');
        a.dataset.id = m.id;
        people.append(a);
      }
      if (vm.length > 5) people.append(el('span', { class: 'vd-more' }, '+' + (vm.length - 5)));
      people.setAttribute('aria-label', t('voice.count', { n: vm.length }));
      this.toggle($('#vdMute'), Voice.muted, Voice.muted ? 'i-mic-off' : 'i-mic', t(Voice.muted ? 'voice.unmute' : 'voice.mute'));
      this.toggle($('#vdDeaf'), Voice.deafened, Voice.deafened ? 'i-headset-off' : 'i-headset', t(Voice.deafened ? 'voice.undeafen' : 'voice.deafen'));
      $('#vdLeave').setAttribute('aria-label', t('voice.leave'));
      $('#vdLeave').title = t('voice.leave');
    }
    this.speaking();
  },

  toggle(btn, on, ic, label) {
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', label);
    btn.title = label + (btn.id === 'vdMute' ? ' (Ctrl+Shift+M)' + (Voice.ptt ? ' · ' + t('voice.pttTitle', { key: Voice.pttKey().label }) : '') : ' (Ctrl+Shift+D)');
    btn.querySelector('use').setAttribute('href', '#' + ic);
  },

  /** Light up whoever is talking (People list and the corner bar). */
  speaking() {
    for (const n of $$('#drawerMembers li[data-id], #vdPeople .avatar[data-id]')) n.classList.toggle('speaking', Voice.speaking.has(n.dataset.id));
    $('#vdMute')?.classList.toggle('live', Voice.speaking.has(Room.id) || (Voice.ptt && Voice.transmitting));
    $('#voiceDock')?.classList.toggle('ptt', Voice.active && Voice.ptt && !Voice.transmitting && !Voice.muted);
  },

  // ----- recording state in the chat box -----
  recording(on) {
    $('#chatForm').classList.toggle('hidden', on);
    $('#recBar').classList.toggle('hidden', !on);
    if (on) { this.recTime(0); $('#recSend').focus(); } else if (document.activeElement === document.body || !document.activeElement) $('#noteBtn').focus();
  },
  recTime(s) {
    $('#recTime').textContent = fmtClock(s);
    $('#recLeft').style.setProperty('--p', Math.min(1, s / VOICE_MAX_NOTE));
  },

  // ----- a voice message in the chat -----
  note({ name, mine, blob, duration, peaks }) {
    const bars = peaks.length ? peaks : Array(40).fill(4);
    const note = { name, mine, blob, duration, offset: 0, buffer: null };
    const play = el('button', { class: 'vn-play', type: 'button', 'aria-label': t('voice.play') }, icon('i-play'));
    const wave = el('div', { class: 'vn-wave', role: 'slider', tabindex: '0', 'aria-label': t('voice.position'), 'aria-valuemin': '0', 'aria-valuemax': String(Math.round(duration)), 'aria-valuenow': '0' },
      bars.map((h) => el('i', { style: `--h:${Math.max(2, h)}` })));
    const time = el('span', { class: 'vn-time' }, fmtClock(duration));
    const barEls = [...wave.children];
    note.render = (frac, playing) => {
      const n = Math.round(frac * barEls.length);
      barEls.forEach((b, i) => b.classList.toggle('on', i < n));
      play.querySelector('use').setAttribute('href', playing ? '#i-pause' : '#i-play');
      play.setAttribute('aria-label', t(playing ? 'voice.pause' : 'voice.play'));
      time.textContent = fmtClock(playing || frac > 0 ? frac * duration : duration);
      wave.setAttribute('aria-valuenow', String(Math.round(frac * duration)));
    };
    play.addEventListener('click', () => NotePlayer.toggle(note));
    const seekAt = (x) => {
      const r = wave.getBoundingClientRect();
      let f = (x - r.left) / r.width;
      if (document.documentElement.dir === 'rtl') f = 1 - f;
      NotePlayer.seek(note, f);
    };
    wave.addEventListener('pointerdown', (e) => { seekAt(e.clientX); wave.setPointerCapture(e.pointerId); });
    wave.addEventListener('pointermove', (e) => { if (wave.hasPointerCapture(e.pointerId)) seekAt(e.clientX); });
    wave.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 2, ArrowLeft: -2, ArrowUp: 2, ArrowDown: -2 }[e.key];
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); return NotePlayer.toggle(note); }
      if (!step) return;
      e.preventDefault();
      const dir = document.documentElement.dir === 'rtl' && e.key.startsWith('Arrow') && !/Up|Down/.test(e.key) ? -1 : 1;
      NotePlayer.seek(note, ((note.offset || 0) + step * dir) / duration);
    });
    RoomUI.line(el('div', { class: 'msg vnote' + (mine ? ' me' : '') }, el('b', {}, mine ? t('voice.you') : name),
      el('div', { class: 'vn' }, play, wave, time)));
  },
};

/* ---------- Settings → Voice: microphone, speakers, input mode, push-to-talk key ---------- */
const VoiceSettings = {
  capturing: false, // waiting for the new push-to-talk key
  test: null, // { stream, src, an, buf, raf }

  get canPickOutput() { return typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype; },

  bind() {
    if (!$('#voiceSettings')) return;
    $('#setMicIn').addEventListener('change', (e) => {
      settings.set({ voiceIn: e.target.value });
      if (Voice.active) Voice.replaceMic();
      if (this.test) this.startTest();
    });
    $('#setSpkOut').addEventListener('change', (e) => { settings.set({ voiceOut: e.target.value }); Voice.applyOutput(); });
    for (const b of $$('#setVoiceMode button')) b.addEventListener('click', () => {
      settings.set({ voiceMode: b.dataset.mode });
      Voice.pttDown = false;
      Voice.applyMute();
      this.render();
      VoiceUI.render();
    });
    $('#setPttKey').addEventListener('click', () => this.capture());
    $('#setDuck').addEventListener('change', (e) => { settings.set({ duck: e.target.checked }); this.render(); Duck.update(); });
    $('#setDuckSelf').addEventListener('change', (e) => { settings.set({ duckSelf: e.target.checked }); Duck.update(); });
    for (const b of $$('#setDuckLevel button')) b.addEventListener('click', () => {
      settings.set({ duckLevel: b.dataset.level });
      this.render();
      Duck.update();
    });
    $('#micAllow').addEventListener('click', async () => {
      try { (await Voice.getMic()).getTracks().forEach((tr) => tr.stop()); } catch (e) { toast(micError(e), 4000); }
      this.render();
    });
    $('#micTest').addEventListener('click', () => (this.test ? this.stopTest() : this.startTest()));
    navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (App.screen === 'settings') this.render(); });
  },

  async render() {
    if (!$('#voiceSettings')) return;
    if (App.screen !== 'settings') this.stopTest();
    const s = settings.get();
    let devices = [];
    try { devices = await navigator.mediaDevices.enumerateDevices(); } catch {}
    const fill = (sel, kind, saved, unnamed) => {
      const list = devices.filter((d) => d.kind === kind && !['default', 'communications'].includes(d.deviceId));
      sel.innerHTML = '';
      sel.append(el('option', { value: '' }, t('voice.default')));
      list.forEach((d, i) => sel.append(el('option', { value: d.deviceId }, d.label || t(unnamed, { n: i + 1 }))));
      sel.value = list.some((d) => d.deviceId === saved) ? saved : '';
      return list;
    };
    const mics = fill($('#setMicIn'), 'audioinput', s.voiceIn, 'voice.micN');
    fill($('#setSpkOut'), 'audiooutput', s.voiceOut, 'voice.spkN');
    // Device names stay hidden until the microphone has been allowed once.
    $('#micAllow').classList.toggle('hidden', !mics.length || mics.some((d) => d.label));
    $('#spkField').classList.toggle('hidden', !this.canPickOutput);
    const ptt = s.voiceMode === 'ptt';
    for (const b of $$('#setVoiceMode button')) {
      const on = (b.dataset.mode === 'ptt') === ptt;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    $('#pttField').classList.toggle('hidden', !ptt);
    // Voice ducking: on/off, how much lower, and whether my own voice counts.
    $('#setDuck').checked = Duck.enabled;
    $('#setDuckSelf').checked = Duck.self;
    const lvl = DUCK_LEVELS[s.duckLevel] ? s.duckLevel : 'medium';
    for (const b of $$('#setDuckLevel button')) {
      const on = b.dataset.level === lvl;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    $('#duckField').classList.toggle('hidden', !Duck.enabled);
    $('#duckSelfRow').classList.toggle('hidden', !Duck.enabled);
    if (!this.capturing) $('#setPttKey').textContent = Voice.pttKey().label;
  },

  /** Next key pressed becomes the push-to-talk key (Escape cancels). */
  capture() {
    if (this.capturing) return;
    this.capturing = true;
    const btn = $('#setPttKey');
    btn.textContent = t('voice.pressKey');
    btn.classList.add('capturing');
    const done = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      document.removeEventListener('keydown', done, true);
      this.capturing = false;
      btn.classList.remove('capturing');
      if (e.key !== 'Escape' && !['Tab', 'Enter'].includes(e.key)) settings.set({ pttKey: { code: e.code, label: keyLabel(e) } });
      this.render();
      VoiceUI.render();
    };
    document.addEventListener('keydown', done, true);
  },

  async startTest() {
    this.stopTest();
    let stream;
    try { stream = await Voice.getMic(); } catch (e) { return toast(micError(e), 4000); }
    const ctx = Voice.audioCtx();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const buf = new Float32Array(an.fftSize);
    const bar = $('#micLevel');
    const test = (this.test = { stream, src, an });
    const stopAt = performance.now() + 20000;
    const tick = () => {
      if (this.test !== test) return;
      if (App.screen !== 'settings' || performance.now() > stopAt) return this.stopTest();
      an.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      bar.style.setProperty('--lvl', Math.min(1, Math.sqrt(sum / buf.length) * 6).toFixed(3));
      test.raf = requestAnimationFrame(tick);
    };
    tick();
    $('#micTest').textContent = t('voice.stopTest');
    $('#micMeter').classList.remove('hidden');
  },

  stopTest() {
    const tst = this.test;
    if (!tst) return;
    this.test = null;
    cancelAnimationFrame(tst.raf);
    tst.src.disconnect();
    tst.stream.getTracks().forEach((tr) => tr.stop());
    $('#micTest').textContent = t('voice.test');
    $('#micMeter').classList.add('hidden');
    $('#micLevel').style.setProperty('--lvl', 0);
  },
};

function keyLabel(e) {
  if (e.code === 'Space') return 'Space';
  if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3);
  if (/^Digit\d$/.test(e.code)) return e.code.slice(5);
  if (/^F\d+$/.test(e.code)) return e.code;
  if (e.key && e.key.length === 1) return e.key.toUpperCase();
  return e.code.replace(/^(Numpad|Arrow)/, '$1 ').replace(/(Left|Right)$/, ' $1').trim();
}

function fmtClock(s) {
  s = Math.max(0, Math.floor(s));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Voice, NotePlayer, VoiceUI, Duck, parseVoiceStats, voiceQuality };
