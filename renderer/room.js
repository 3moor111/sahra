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

  async create() { await this.connect(); this.send({ type: 'create', name: settings.get().name }); },
  async join(code) { await this.connect(); this.send({ type: 'join', code: code.trim().toUpperCase(), name: settings.get().name }); },
  leave() { this.send({ type: 'leave' }); this.ws?.close(); this.reset(); },

  reset() {
    this.stopBroadcast();
    this.closeInPeer();
    clearInterval(this.hb);
    this.code = null;
    this.source = null;
    this.members = [];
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
        RoomUI.render();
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
          if (this.isOwner && this.outStream && this.source.relay === 'all') this.offerTo(msg.joined.id);
        }
        if (msg.left) {
          RoomUI.system(`${leftName} left.`);
          if (msg.hostId === this.id) RoomUI.system('You are now the host.');
          this.closeOutPeer(msg.left);
          if (this.source?.ownerId === msg.left && ['screen', 'file'].includes(this.source.kind)) RoomUI.system('The person sharing left.');
        }
        RoomUI.render();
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
          if (msg.action !== 'seek') RoomUI.system(`${this.nameOf(msg.from)} ${msg.paused ? 'paused' : 'pressed play'}.`);
        }
        break;
      case 'chat':
        RoomUI.chat(msg.name, msg.text);
        break;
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
    this.send({ type: 'sync', action, paused: st.paused, time: st.time, rate: st.rate });
  },

  heartbeat() {
    if (!this.inRoom || !this.isHost || !Player.adapter || !['media', 'web'].includes(Player.kind)) return;
    const st = Player.adapter.state();
    this.send({ type: 'sync', action: 'heartbeat', paused: st.paused, time: st.time, rate: st.rate });
  },

  expectedTime(state) {
    const serverNow = Date.now() + this.clockOffset;
    return state.paused ? state.time : state.time + ((serverNow - state.at) / 1000) * (state.rate || 1);
  },

  applyState(state, isHeartbeat) {
    const a = Player.adapter;
    if (!a || !['media', 'web'].includes(Player.kind)) return;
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

/* Room side panel. */
const RoomUI = {
  render() {
    const inRoom = Room.inRoom;
    $('#roomLobby').classList.toggle('hidden', inRoom);
    $('#roomLive').classList.toggle('hidden', !inRoom);
    $('#toggleRoom').textContent = inRoom ? `👥 Room ${Room.code} (${Room.members.length})` : '👥 Watch Together';
    if (!inRoom) return;
    $('#roomCode').textContent = Room.code;
    $('#guestCtlRow').classList.toggle('hidden', !Room.isHost);
    $('#guestCtl').checked = Room.guestControl;
    const ul = $('#memberList');
    ul.innerHTML = '';
    for (const m of Room.members) {
      ul.append(el('li', {}, m.host ? '👑 ' : '• ', m.name, m.id === Room.id ? ' (you)' : ''));
    }
  },
  error(text) { $('#roomErr').textContent = text; },
  system(text) { this.line(el('div', { class: 'sys' }, text)); },
  chat(name, text) { this.line(el('div', {}, el('b', {}, name + ': '), text)); },
  line(node) {
    const log = $('#chatLog');
    log.append(node);
    log.scrollTop = log.scrollHeight;
  },
};
