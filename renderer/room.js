/* Watch-together room: WebSocket connection, playback sync, chat and WebRTC streaming.
 *
 * Sync model
 *  - Anyone allowed to control sends play/pause/seek; everyone applies it.
 *  - The host sends a heartbeat every 2s; others correct drift > 2s (VOD only, not live TV).
 * Streaming model (WebRTC, one-to-many from the "owner" of the source)
 *  - screen share and local files: owner streams to everyone.
 *  - IPTV: guests who have their own login on the same server play it directly;
 *    others ask the owner to relay its player (video.captureStream()).
 */
const Room = {
  ws: null,
  id: null,
  code: null,
  hostId: null,
  members: [],
  guestControl: true,
  source: null,
  clockOffset: 0,
  quietUntil: 0,
  outPeers: new Map(), // peers I stream to
  inPeer: null, // peer I receive from
  outStream: null,
  features: [], // what the room server supports ('voice', 'voice-msg'), from its hello

  get inRoom() { return !!this.code; },
  get isHost() { return this.id === this.hostId; },
  get canControl() { return !this.inRoom || this.isHost || this.guestControl; },
  get isOwner() { return this.source && this.source.ownerId === this.id; },
  nameOf(id) { return this.members.find((m) => m.id === id)?.name || 'Someone'; },

  connect() {
    return new Promise((resolve, reject) => {
      const url = settings.get().server;
      let ws;
      try { ws = new WebSocket(url); } catch (e) { return reject(new Error('Bad server URL')); }
      this.ws = ws;
      const timer = setTimeout(() => { ws.close(); reject(new Error('Could not reach the room server at ' + url)); }, 8000);
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.type === 'hello') {
          clearTimeout(timer);
          this.id = msg.id;
          this.features = Array.isArray(msg.features) ? msg.features : [];
          this.clockOffset = msg.now - Date.now();
          resolve();
        }
        this.handle(msg);
      };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('Could not reach the room server at ' + url)); };
      ws.onclose = () => {
        if (this.code) { RoomUI.system('Disconnected from server.'); this.reset(); }
      };
    });
  },

  send(msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg)); },

  async create() { await this.connect(); this.send({ type: 'create', name: Account.me.name, color: Account.me.color }); },
  async join(code) { await this.connect(); this.send({ type: 'join', code: code.trim().toUpperCase(), name: Account.me.name, color: Account.me.color }); },
  leave() { this.send({ type: 'leave' }); this.ws?.close(); this.reset(); },

  reset() {
    Voice.leave(false);
    if (VoiceNote.recording) VoiceNote.cancel();
    NotePlayer.stopAll();
    this.stopBroadcast();
    this.closeInPeer();
    clearInterval(this.hb);
    this.code = null;
    this.source = null;
    this.members = [];
    Account.setPresence('');
    RoomUI.render();
  },

  handle(msg) {
    switch (msg.type) {
      case 'error':
        RoomUI.error(msg.message);
        this.ws?.close();
        break;
      case 'joined':
        this.code = msg.code;
        this.hostId = msg.hostId;
        this.members = msg.members;
        this.guestControl = msg.guestControl;
        this.hb = setInterval(() => this.heartbeat(), 2000);
        RoomUI.render(msg.members.map((m) => m.id));
        Account.setPresence(this.code);
        Band.shuttle();
        App.toggleDrawer(true);
        RoomUI.system(msg.hostId === this.id ? 'Room created. Share the code!' : 'You joined the room.');
        if (msg.source) {
          this.source = msg.source;
          App.playRoomSource(msg.source).then(() => msg.state && setTimeout(() => this.applyState(msg.state), 1500));
        } else if (this.isHost && Player.source) {
          this.shareCurrent(); // already watching something: bring it into the new room
        }
        break;
      case 'members': {
        const leftName = msg.left ? this.nameOf(msg.left) : '';
        this.members = msg.members;
        if (msg.hostId) this.hostId = msg.hostId;
        if (msg.joined) {
          RoomUI.system(`${msg.joined.name} joined.`);
          Band.shuttle();
          if (this.isOwner && this.outStream && this.source.relay === 'all') this.offerTo(msg.joined.id);
        }
        if (msg.left) {
          RoomUI.system(`${leftName} left.`);
          if (msg.hostId === this.id) RoomUI.system('You are now the host.');
          this.closeOutPeer(msg.left);
          Voice.onMemberLeft(msg.left);
          if (this.source?.ownerId === msg.left && ['screen', 'file'].includes(this.source.kind)) RoomUI.system('The person sharing left.');
        }
        RoomUI.render(msg.joined ? [msg.joined.id] : []);
        break;
      }
      case 'settings':
        this.guestControl = msg.guestControl;
        RoomUI.render();
        break;
      case 'source':
        this.source = msg.source;
        this.stopBroadcast();
        this.closeInPeer();
        if (!msg.source) { Player.stop(); RoomUI.system(`${this.nameOf(msg.from)} stopped playback.`); break; }
        RoomUI.system(`${this.nameOf(msg.from)} is playing: ${msg.source.title || msg.source.url || msg.source.kind}`);
        App.playRoomSource(msg.source);
        break;
      case 'sync':
        if (msg.action === 'heartbeat') { if (Date.now() > this.quietUntil) this.applyState(msg, true); }
        else {
          this.quietUntil = Date.now() + 3000;
          this.applyState(msg);
          Band.shuttle();
          if (msg.action !== 'seek') RoomUI.system(`${this.nameOf(msg.from)} ${msg.paused ? 'paused' : 'pressed play'}.`);
        }
        break;
      case 'chat':
        RoomUI.chat(msg.name, msg.text, msg.from === this.id);
        break;
      case 'voice-msg':
        if (!/^audio\//.test(msg.mime || '') || typeof msg.data !== 'string') break;
        try {
          VoiceUI.note({ name: msg.name || this.nameOf(msg.from), mine: false, blob: base64ToBlob(msg.data, msg.mime), duration: Number(msg.duration) || 0, peaks: Array.isArray(msg.peaks) ? msg.peaks : [] });
        } catch (e) { console.warn('bad voice message', e); }
        break;
      case 'voice-joined':
        Voice.onJoined(msg.peers || []);
        break;
      case 'voice': {
        const m = this.members.find((x) => x.id === msg.id);
        if (!m) break;
        const was = m.voice;
        m.voice = msg.voice || null;
        Voice.onState(msg.id, m.voice, was);
        RoomUI.render();
        break;
      }
      case 'signal':
        this.onSignal(msg.from, msg.data);
        break;
    }
  },

  // ---------- Sync ----------

  /** Local user played/paused/seeked. */
  onLocal(action, st) {
    if (!this.inRoom || !Player.source || ['screen', 'stream'].includes(Player.kind)) return;
    if (!this.canControl) {
      toast('The host has turned off guest controls.');
      return;
    }
    this.quietUntil = Date.now() + 3000;
    Band.shuttle();
    this.send({ type: 'sync', action, paused: st.paused, time: st.time, rate: st.rate });
  },

  heartbeat() {
    if (!this.inRoom || !this.isHost || !Player.adapter || !['media', 'web', 'music'].includes(Player.kind)) return;
    const st = Player.adapter.state();
    this.send({ type: 'sync', action: 'heartbeat', paused: st.paused, time: st.time, rate: st.rate });
  },

  expectedTime(state) {
    const serverNow = Date.now() + this.clockOffset;
    return state.paused ? state.time : state.time + ((serverNow - state.at) / 1000) * (state.rate || 1);
  },

  applyState(state, isHeartbeat) {
    const a = Player.adapter;
    if (!a || !['media', 'web', 'music'].includes(Player.kind)) return;
    const cur = a.state();
    const target = this.expectedTime(state);
    const drift = Math.abs(cur.time - target);
    if (isHeartbeat && drift < 2 && cur.paused === state.paused) return;
    a.apply({ paused: state.paused, time: cur.live || this.source?.live ? undefined : target });
    this.lastState = state;
  },

  resync() { if (this.lastState) this.applyState(this.lastState); },

  // ---------- Sources ----------

  /** I started playing something locally: tell the room. */
  setSource(source) {
    if (!this.inRoom) return false;
    if (!this.canControl) { toast('Only the host can change what plays.'); return false; }
    this.stopBroadcast();
    this.closeInPeer();
    this.source = { ...source, ownerId: this.id };
    this.send({ type: 'source', source: this.source });
    return true;
  },

  /** Bring whatever I'm already watching into the room (after create/join). */
  shareCurrent() {
    const s = Player.source;
    if (!s || !this.setSource(s)) return;
    if (Player.kind === 'preview') this.startBroadcast(Player.adapter.stream);
    else if (s.relay === 'all') this.relayMyPlayer('all');
  },

  // ---------- WebRTC ----------

  iceServers() {
    const list = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
    const t = settings.get().turn.trim();
    const m = t.match(/^(turns?):([^:@]+):([^@]+)@(.+)$/);
    if (m) list.push({ urls: `${m[1]}:${m[4]}`, username: m[2], credential: m[3] });
    return list;
  },

  /** Stream to everyone (screen share, local file). */
  startBroadcast(stream) {
    this.outStream = stream;
    for (const m of this.members) if (m.id !== this.id) this.offerTo(m.id);
  },

  /** Relay my <video> element (IPTV / local file). mode 'all' = push to everyone now. */
  async relayMyPlayer(mode, toId) {
    if (!this.outStream) {
      const a = Player.adapter;
      if (!a?.captureStream) return;
      if (a.video.readyState < 2) await new Promise((r) => a.video.addEventListener('playing', r, { once: true }));
      this.outStream = a.captureStream();
    }
    if (mode === 'all') this.startBroadcast(this.outStream);
    else this.offerTo(toId);
  },

  async offerTo(peerId) {
    if (!this.outStream) return;
    this.closeOutPeer(peerId);
    const pc = new RTCPeerConnection({ iceServers: this.iceServers() });
    this.outPeers.set(peerId, pc);
    for (const track of this.outStream.getTracks()) {
      if (track.kind === 'video') track.contentHint = this.source?.kind === 'screen' ? 'detail' : 'motion';
      pc.addTrack(track, this.outStream);
    }
    pc.onicecandidate = (e) => e.candidate && this.signal(peerId, { kind: 'ice', candidate: e.candidate, dir: 'toViewer' });
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.signal(peerId, { kind: 'offer', sdp: pc.localDescription });
  },

  signal(to, data) { this.send({ type: 'signal', to, data }); },

  async onSignal(from, data) {
    if (typeof data?.kind === 'string' && data.kind.startsWith('v-')) return Voice.onSignal(from, data);
    if (data.kind === 'want-stream') {
      if (this.isOwner) this.relayMyPlayer('one', from);
    } else if (data.kind === 'offer') {
      this.closeInPeer();
      const pc = (this.inPeer = new RTCPeerConnection({ iceServers: this.iceServers() }));
      pc.ontrack = (e) => {
        if (Player.kind === 'stream') Player.adapter.setStream(e.streams[0]);
      };
      pc.onicecandidate = (e) => e.candidate && this.signal(from, { kind: 'ice', candidate: e.candidate, dir: 'toSender' });
      await pc.setRemoteDescription(data.sdp);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.signal(from, { kind: 'answer', sdp: pc.localDescription });
    } else if (data.kind === 'answer') {
      const pc = this.outPeers.get(from);
      if (!pc) return;
      await pc.setRemoteDescription(data.sdp);
      // Keep resolution high (WebRTC otherwise starts tiny and ramps slowly).
      for (const sender of pc.getSenders()) {
        if (sender.track?.kind !== 'video') continue;
        const p = sender.getParameters();
        p.degradationPreference = 'maintain-resolution';
        (p.encodings || []).forEach((e) => { e.maxBitrate = 8_000_000; e.maxFramerate = 30; });
        sender.setParameters(p).catch(() => {});
      }
    } else if (data.kind === 'ice') {
      const pc = data.dir === 'toViewer' ? this.inPeer : this.outPeers.get(from);
      try { await pc?.addIceCandidate(data.candidate); } catch {}
    }
  },

  closeOutPeer(id) { this.outPeers.get(id)?.close(); this.outPeers.delete(id); },
  stopBroadcast() {
    for (const id of [...this.outPeers.keys()]) this.closeOutPeer(id);
    this.outStream = null; // tracks are owned by the player/preview and stopped there
  },
  closeInPeer() { this.inPeer?.close(); this.inPeer = null; },
};

/* Room activity pulse (the corner room pill). */
const Band = {
  shuttle() {
    const p = $('#roomPill');
    if (!p) return;
    p.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(0.16,1,0.3,1)' });
  },
};

/* Room UI: corner pill, the floating watch-party card, the start-screen tick. */
const RoomUI = {
  render(newIds = []) {
    const inRoom = Room.inRoom;
    $('#app').classList.toggle('in-room', inRoom);
    $('#roomPill').classList.toggle('hidden', !inRoom);
    $('#tgLobby').classList.toggle('hidden', inRoom);
    if (!inRoom) {
      $('#roomDrawer').classList.add('hidden');
      VoiceUI.render();
      if (App.screen === 'menu') App.renderMenu();
      return;
    }
    const n = Room.members.length;
    $('#roomPillText').textContent = t('room.inRoom', { code: Room.code, n });
    $('#partyStatus').textContent = `Connected · ${n} watching`;
    $('#drawerCode').textContent = Room.code;
    $('#roomCode').textContent = Room.code;
    $('#guestCtlRow').classList.toggle('hidden', !Room.isHost);
    $('#guestCtl').checked = Room.guestControl;
    const ul = $('#drawerMembers');
    ul.innerHTML = '';
    for (const m of Room.members) {
      const role = m.host ? 'Host' : 'Watching';
      const li = el('li', { class: newIds.includes(m.id) ? 'new' : '' }, avatar({ name: m.name, color: m.color }, 'avatar-sm'),
        el('div', { class: 'who' }, el('div', { class: 'nm' }, m.name + (m.id === Room.id ? ' (you)' : '')), el('div', { class: 'rl' }, m.voice ? `${role} · ${t('voice.inVoice')}` : role)));
      VoiceUI.memberRow(li, m);
      ul.append(li);
    }
    VoiceUI.render();
    if (App.screen === 'menu') App.renderMenu();
  },
  error(text) { $('#roomErr').textContent = text; },
  system(text) { this.line(el('div', { class: 'msg sys' }, text)); },
  chat(name, text, mine) {
    if (/^\p{Extended_Pictographic}️?$/u.test(text.trim())) {
      App.floatReaction(text.trim());
      if (App.screen === 'player') return;
    }
    this.line(el('div', { class: 'msg' + (mine ? ' me' : '') }, el('b', {}, mine ? 'You' : name), text));
  },
  line(node) {
    const log = $('#chatLog');
    log.append(node);
    log.scrollTop = log.scrollHeight;
  },
};
