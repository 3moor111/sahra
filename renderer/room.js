/* Watch-together room: WebSocket connection, playback sync, chat and WebRTC streaming.
 *
 * Sync model
 *  - Anyone allowed to control sends play/pause/seek; everyone applies it.
 *  - The host sends a heartbeat every 2s, stamped with the moment (server clock) its player was there.
 *    Others close a small drift (0.08–2 s) by playing up to 5% faster or slower, and jump for a larger
 *    one (VOD only, not live TV).
 *  - The server clock is learned from ping/pong round trips: the sample with the shortest trip wins.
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
  guestControl: false, // the host switches it on; the server starts every room with it off
  locked: false, // the host closed the room to new people
  unread: 0, // chat messages that arrived while the room card was closed
  source: null,
  clockOffset: 0,
  clockSamples: [], // { rtt, offset } from recent pongs
  turn: [], // TURN servers from the room server (short-lived credentials)
  quietUntil: 0,
  outPeers: new Map(), // peers I stream to
  inPeer: null, // peer I receive from
  outStream: null,
  features: [], // what the room server supports ('voice', 'voice-msg'), from its hello

  get inRoom() { return !!this.code; },
  get isHost() { return this.id === this.hostId; },
  get canControl() { return !this.inRoom || this.isHost || this.guestControl || !!this.me?.control || !!this.me?.leader; },
  /** Who sends heartbeats: the owner of a voted-in title while it plays (their app has the real player), else the host. */
  get leaderId() { return this.members.find((m) => m.leader)?.id || this.hostId; },
  get me() { return this.members.find((m) => m.id === this.id); },
  has(feature) { return this.features.includes(feature); },

  /** The server's refusal in the person's language (older servers send only an English message). */
  errorText(msg) {
    const key = { 'not-found': 'room.notFound', password: 'room.needPassword', 'wrong-password': 'room.wrongPassword', locked: 'room.locked', full: 'room.full', rate: 'room.rate', kicked: 'room.kickedErr', busy: 'room.busy' }[msg.code];
    if (key) return t(key);
    return msg.message === 'Room not found' ? t('room.notFound') : msg.message || t('room.noAnswer');
  },

  // ---------- Host tools ----------
  kick(id) { this.send({ type: 'kick', id }); },
  setLocked(locked) { this.send({ type: 'lock', locked: !!locked }); },
  grant(id, control) { this.send({ type: 'grant', id, control: !!control }); },
  promote(id) { this.send({ type: 'promote', id }); },
  get isOwner() { return this.source && this.source.ownerId === this.id; },
  nameOf(id) { return this.members.find((m) => m.id === id)?.name || t('room.someone'); },
  /** The room's browser link (https://<server>/r/<CODE>), if the room server serves the guest page. */
  get inviteLink() {
    if (!this.code || !this.has('web')) return null;
    const base = String(settings.get().server || '').trim().replace(/^ws(s?):\/\//i, 'http$1://').replace(/\/+$/, '');
    // The password rides after # so it opens the room straight away; the part after # never reaches a server.
    return /^https?:\/\/[^/]+$/i.test(base) ? `${base}/r/${this.code}` + (this.password ? '#p=' + encodeURIComponent(this.password) : '') : null;
  },
  /** A room link (https://<server>/r/CODE#p=…, sahra://room/CODE?p=…) or a bare code: its code and password. */
  parseLink(text) {
    const s = String(text || '').trim();
    if (/^[A-Za-z0-9]{4,16}$/.test(s)) return { code: s.toUpperCase(), password: '' };
    const m = s.match(/(?:^sahra:\/\/room\/|^https?:\/\/[^/\s]+\/r\/)([A-Za-z0-9]{4,16})\/?(?:\?([^#\s]*))?(?:#(\S*))?$/i);
    if (!m) return null;
    const pw = new URLSearchParams(m[3] || '').get('p') || new URLSearchParams(m[2] || '').get('p') || '';
    return { code: m[1].toUpperCase(), password: pw.slice(0, 32) };
  },
  setPassword(password) { this.send({ type: 'password', password: String(password || '').trim().slice(0, 32) }); },

  /** When to give up a connection that has not opened and make a new one (ms). On a weak network one connection can
   *  hang for most of a minute while a new one answers at once. Not side by side: browsers open only one connection
   *  at a time to a server, so a second one would wait behind the one that hangs. */
  TRIES: [3000, 7000, 12000, 20000, 30000, 42000],
  connect() {
    this.dropSocket();
    return new Promise((resolve, reject) => {
      const url = settings.get().server;
      const timers = [];
      let last = null, over = false, broken = 0;
      const quit = (x) => { if (!x) return; x.onmessage = x.onclose = x.onerror = null; try { x.close(); } catch {} };
      const end = () => {
        over = true;
        timers.forEach(clearTimeout);
        if (this.cancelConnect === cancel) this.cancelConnect = null;
        if (last !== this.ws) quit(last);
        const box = $('#toast'); // "waking up" stays while it is true
        if (box && box.textContent === t('room.waking')) box.classList.add('hidden');
      };
      const fail = (e) => { if (over) return; end(); reject(e || new Error(t('room.unreachable', { url }))); };
      const cancel = () => fail();
      this.cancelConnect = cancel;
      const open = () => {
        if (over || last?.readyState === 1) return; // open: its hello is on the way
        quit(last);
        let ws;
        try { ws = new WebSocket(url); } catch (e) { return fail(new Error('Bad server URL')); }
        last = ws;
        ws.onmessage = (e) => {
          if (over && this.ws !== ws) return;
          this.lastHeard = Date.now();
          const msg = JSON.parse(e.data);
          if (!over && msg.type === 'error') return fail(new Error(this.errorText(msg))); // refused before hello (server busy)
          if (!over && msg.type === 'hello') {
            this.ws = ws;
            end();
            this.id = msg.id;
            this.token = msg.token || null;
            this.features = Array.isArray(msg.features) ? msg.features : [];
            this.clockOffset = msg.now - Date.now(); // rough until the first pongs come back
            this.clockSamples = [];
            if (this.features.includes('clock')) for (let i = 0; i < 5; i++) setTimeout(() => this.ws === ws && this.ping(), 150 + i * 250);
            resolve();
          }
          if (this.ws === ws) this.handle(msg);
        };
        // No internet is told at once; a connection that broke while opening is tried twice more.
        const gone = () => {
          if (over || last !== ws) return;
          quit(ws);
          last = null;
          if (navigator.onLine === false || ++broken >= 3) return fail();
          timers.push(setTimeout(() => { if (!last) open(); }, 800));
        };
        ws.onerror = gone;
        ws.onclose = () => { gone(); if (this.ws === ws && this.code) this.lost(); };
      };
      // A free server asleep takes up to ~50 s to wake: wait for it, and say so instead of failing.
      timers.push(setTimeout(() => toast(t('room.waking'), 60000), 4000), setTimeout(fail, 60000));
      for (const ms of this.TRIES) timers.push(setTimeout(open, ms));
      open();
    });
  },

  /** Wake the room server early (a free host sleeps when idle), so creating or joining a room is quick. */
  warm() {
    if (this.ws || Date.now() - (this.warmedAt || 0) < 5 * 60000) return;
    this.warmedAt = Date.now();
    const url = String(settings.get().server || '').replace(/^ws/i, 'http');
    if (url.startsWith('http://') || url.startsWith('https://')) fetch(url, { mode: 'no-cors', cache: 'no-store' }).catch(() => {});
  },

  /** Forget the current socket without triggering "connection lost". keepOpen: don't close it yet. */
  dropSocket(keepOpen) {
    this.cancelConnect?.(); // one still being opened
    const ws = this.ws;
    this.ws = null;
    if (!ws) return null;
    ws.onmessage = ws.onclose = ws.onerror = null;
    if (!keepOpen) try { ws.close(); } catch {}
    return ws;
  },

  send(msg) {
    if (this.ws?.readyState === 1) { this.ws.send(JSON.stringify(msg)); return; }
    // No socket (reconnecting after a drop): hold chat and send it once back, instead of losing it.
    // Sync state would be stale by then, so only chat is queued.
    if (msg.type === 'chat' && this.reconnecting) this.chatQueue = pushCapped(this.chatQueue || [], msg, CHAT_QUEUE_MAX);
  },

  /** Keep-alive ping that also measures the server clock (the server echoes `t` with its own time). */
  ping() { this.send({ type: 'ping', t: Date.now() }); },

  onPong(msg) {
    if (!Number.isFinite(msg.t) || !Number.isFinite(msg.now)) return;
    const rtt = Date.now() - msg.t;
    if (rtt < 0 || rtt > 10000) return;
    // The server read its clock about halfway through the trip.
    this.clockSamples.push({ rtt, offset: msg.now - (msg.t + rtt / 2) });
    if (this.clockSamples.length > 12) this.clockSamples.shift();
    // The quickest trip is the least skewed by one-way delays (Wi-Fi bursts, a busy server).
    this.clockOffset = this.clockSamples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
  },

  serverNow() { return Date.now() + this.clockOffset; },

  /** TURN servers arrive just after joining; WebRTC links made before then wait for them (briefly). */
  iceWait() {
    if (!this.features.includes('ice') || this.iceReady) return Promise.resolve();
    return new Promise((r) => { const done = () => { clearTimeout(t); r(); }; const t = setTimeout(done, 3000); (this.iceWaiters ||= []).push(done); });
  },

  /** This install, the same across connections: a new connection from it replaces an old one still in the room. */
  get device() {
    let d = localStorage.getItem('sahra.device');
    if (!d) { d = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('sahra.device', d); }
    return d;
  },

  async create() { await this.connect(); this.send({ type: 'create', name: Account.me.name, color: Account.me.color, device: this.device }); },
  password: '',
  /** Resolves when the server has put us in the room; rejects with its message (e.g. 'Room not found'). */
  async join(code, password = '') {
    await this.connect();
    const answer = new Promise((resolve, reject) => {
      this.firstJoin = { resolve, reject };
      setTimeout(() => reject(new Error(t('room.noAnswer'))), 8000);
    });
    this.send({ type: 'join', code: code.trim().toUpperCase(), name: Account.me.name, color: Account.me.color, device: this.device, ...(password ? { password } : {}) });
    try { await answer; } finally { this.firstJoin = null; }
  },
  leave() { this.reconnecting = false; this.send({ type: 'leave' }); this.dropSocket(); this.reset(); },

  // ---------- Staying connected ----------
  // A connection can die without closing (an Android permission dialog, the tablet sleeping, Wi-Fi
  // switching). The app pings every 4 s; if the server is silent for 11 s, it reconnects and takes its
  // old place back in the same room (host, what it shares, voice) with a private resume token.

  startWatch() {
    clearInterval(this.watchTimer);
    this.lastHeard = Date.now();
    this.watchTimer = setInterval(() => this.checkAlive(), 4000);
  },

  checkAlive() {
    if (!this.code || this.reconnecting || !this.features.includes('ping')) return;
    if (Date.now() - this.lastHeard > 11000) return this.lost();
    this.ping();
  },

  /** Back in the app (screen on, a system dialog closed, network back): check at once. */
  pokeAlive() {
    if (!this.code || this.reconnecting || !this.features.includes('ping')) return;
    const asked = Date.now();
    this.ping();
    setTimeout(() => { if (this.code && !this.reconnecting && this.lastHeard < asked) this.lost(); }, 3500);
  },

  async lost() {
    if (this.reconnecting || !this.code) return;
    if (!this.features.includes('resume')) { RoomUI.system(t('room.disconnected')); this.dropSocket(); return this.reset(); }
    this.reconnecting = true;
    const back = { code: this.code, resume: { id: this.id, token: this.token }, voice: Voice.active };
    // Don't close the old connection yet: if the close reached the server first, it would remove us
    // and the resume would find no place to take back. The server drops it when we resume.
    const stale = this.dropSocket(true);
    const closeStale = () => { try { stale?.close(); } catch {} };
    setTimeout(closeStale, 30000);
    Voice.leave(false); // calls are tied to the old connection; rejoined below
    this.stopBroadcast();
    this.closeInPeer();
    clearInterval(this.hb);
    RoomUI.system(t('room.reconnecting'));
    toast(t('room.reconnecting')); // the chat log line is only seen with the drawer open
    RoomUI.render();
    for (let i = 0; i < 10 && this.reconnecting; i++) {
      try {
        await this.connect();
        this.rejoin = back;
        this.send({ type: 'join', code: back.code, name: Account.me.name, color: Account.me.color, resume: back.resume, device: this.device });
        const result = await new Promise((done) => { this.joinWait = done; setTimeout(() => done('timeout'), 8000); });
        this.joinWait = null;
        if (result === 'joined') return closeStale();
        if (result === 'error') break; // the room is gone
      } catch {}
      if (!this.reconnecting) return;
      await new Promise((r) => setTimeout(r, Math.min(15000, 1000 * 2 ** i)));
    }
    closeStale();
    if (!this.reconnecting) return;
    this.reconnecting = false;
    this.rejoin = null;
    RoomUI.system(t('room.lostRoom'));
    this.dropSocket();
    this.reset();
  },

  /** Is the room still on what I have open? By what it is, not letter by letter: the server keeps only some of the
   *  details its sharer has, and a song or film must not start over for that. */
  sameSource(a, b) {
    if (!a || !b) return !a && !b;
    const link = (u) => { try { return new URL(u).href; } catch { return u || ''; } };
    const id = (s) => JSON.stringify([s.kind, s.videoId || '', link(s.url), String(s.streamId ?? ''), s.streamType || '', s.host || '', s.kind === 'music' ? '' : s.title || '']);
    return id(a) === id(b);
  },

  /** Back in the room after a dropped connection: pick up where we were without restarting playback. */
  resumed(msg, back) {
    this.reconnecting = false;
    RoomUI.system(t('room.reconnected'));
    toast(t('room.reconnected'));
    // Chat typed while the socket was down goes out now, in order.
    const queued = this.chatQueue || [];
    this.chatQueue = [];
    for (const m of queued) this.send(m);
    const prev = this.source;
    const changed = !this.sameSource(msg.source, prev);
    this.source = msg.source;
    if (!msg.source) { if (prev) Player.stop(); }
    else if (changed || Player.kind === 'stream') {
      App.playRoomSource(msg.source).then(() => msg.state && setTimeout(() => this.applyState(msg.state), 1500));
    } else if (msg.state) this.applyState(msg.state);
    // I share the picture: send it again to everyone (their old links were to my dead connection).
    if (this.isOwner) {
      if (Player.kind === 'preview' && Player.adapter?.stream) this.startBroadcast(Player.adapter.stream);
      else if (this.source.relay === 'all') this.relayMyPlayer('all');
    }
    if (back.voice) Voice.join();
  },

  reset() {
    clearInterval(this.watchTimer);
    this.reconnecting = false;
    this.rejoin = null;
    Voice.leave(false);
    if (VoiceNote.recording) VoiceNote.cancel();
    NotePlayer.stopAll();
    this.stopBroadcast();
    this.closeInPeer();
    clearInterval(this.hb);
    Prayer.onLeft();
    Vote.reset();
    if (Player.adapter?.syncBase) Player.adapter.setSyncRate?.(Player.adapter.syncBase, false); // no catch-up speed left on
    this.code = null;
    this.source = null;
    this.members = [];
    this.locked = false;
    this.password = '';
    this.lastState = null;
    ChatAlert.clear();
    this.turn = []; this.iceReady = false; // fresh credentials for the next room
    $('#chatLog').replaceChildren(); // the next room starts with an empty chat
    Account.setPresence('');
    RoomUI.render();
  },

  handle(msg) {
    switch (msg.type) {
      case 'error':
        if (this.joinWait) { this.joinWait('error'); break; }
        if (this.firstJoin) { this.firstJoin.reject(Object.assign(new Error(this.errorText(msg)), { code: msg.code })); this.dropSocket(); break; }
        RoomUI.error(this.errorText(msg));
        this.ws?.close();
        break;
      case 'pong':
        this.onPong(msg);
        break;
      case 'kicked': // the host removed me
        this.dropSocket();
        this.reset();
        RoomUI.error(t('room.kickedYou'));
        toast(t('room.kickedYou'), 5000);
        break;
      case 'ice':
        this.turn = Array.isArray(msg.iceServers)
          ? msg.iceServers.filter((s) => s && (typeof s.urls === 'string' || Array.isArray(s.urls)))
          : [];
        this.iceReady = true;
        (this.iceWaiters || []).splice(0).forEach((f) => f());
        break;
      case 'joined': {
        this.firstJoin?.resolve();
        if (this.features.includes('ice') && !this.iceReady) this.send({ type: 'ice' });
        this.code = msg.code;
        this.hostId = msg.hostId;
        this.members = msg.members;
        this.guestControl = msg.guestControl;
        this.locked = !!msg.locked;
        this.password = typeof msg.password === 'string' ? msg.password : '';
        Prayer.onJoined(msg);
        Vote.round = msg.vote || null;
        clearInterval(this.hb);
        this.hb = setInterval(() => { this.heartbeat(); VoteUI.pageBtn(); }, 2000);
        this.startWatch();
        ChatAlert.ensurePermission(); // once per session, only while permission is still undecided
        const back = this.rejoin;
        if (back) {
          this.rejoin = null;
          this.joinWait?.('joined');
          RoomUI.render();
          Account.setPresence(this.code);
          this.resumed(msg, back);
          break;
        }
        RoomUI.render(msg.members.map((m) => m.id));
        Account.setPresence(this.code);
        Band.shuttle();
        App.toggleDrawer(true);
        RoomUI.system(msg.hostId === this.id ? t('room.created') : t('room.youJoined'));
        if (msg.source) {
          this.source = msg.source;
          this.sourceAt = Date.now();
          App.playRoomSource(msg.source).then(() => msg.state && setTimeout(() => this.applyState(msg.state), 1500));
        } else if (this.isHost && Player.source) {
          this.shareCurrent(); // already watching something: bring it into the new room
        }
        break;
      }
      case 'members': {
        const leftName = msg.left ? this.nameOf(msg.left) : '';
        const wasHost = this.isHost;
        this.members = msg.members;
        if (msg.hostId) this.hostId = msg.hostId;
        if (msg.resumed) {
          // Someone's connection dropped and came back: same person, new id. No "left / joined".
          const { from, to } = msg.resumed;
          this.closeOutPeer(from);
          Voice.closePeer(from); // they rejoin voice themselves and call us again
          if (this.source?.ownerId === from) this.source.ownerId = to;
          if (this.isOwner && this.outStream && this.source.relay === 'all') this.offerTo(to);
          RoomUI.render();
          break;
        }
        if (msg.promoted) {
          const { to } = msg.promoted;
          if (to === this.id) {
            RoomUI.system(t('room.nowHost'));
            toast(t('room.nowHost'));
            Player.adapter?.setSyncRate?.(this.lastState?.rate || 1, false); // I lead now: drop any catch-up speed
          } else RoomUI.system(t('room.hostIsN', { n: this.nameOf(to) }));
        }
        if (msg.granted) {
          const { id, control } = msg.granted;
          if (id === this.id) { RoomUI.system(t(control ? 'room.youCanControl' : 'room.youCantControl')); toast(t(control ? 'room.youCanControl' : 'room.youCantControl')); }
          else RoomUI.system(t(control ? 'room.canControlN' : 'room.cantControlN', { n: this.nameOf(id) }));
        }
        if (msg.joined) {
          RoomUI.system(t('room.joinedN', { n: msg.joined.name }));
          Band.shuttle();
          if (this.isOwner && this.outStream && this.source.relay === 'all') this.offerTo(msg.joined.id);
        }
        if (msg.left) {
          RoomUI.system(t(msg.kicked ? 'room.kickedN' : 'room.leftN', { n: leftName }));
          if (msg.hostId === this.id && !wasHost) {
            RoomUI.system(t('room.nowHost'));
            Player.adapter?.setSyncRate?.(this.lastState?.rate || 1, false); // I lead now: drop any catch-up speed
          }
          this.closeOutPeer(msg.left);
          Voice.onMemberLeft(msg.left);
          // Watching their stream: it cannot come back, so stop waiting on it.
          if (this.source?.ownerId === msg.left && (Player.kind === 'stream' || ['screen', 'file'].includes(this.source.kind))) {
            if (Player.kind === 'stream') { this.closeInPeer(); Player.stop(); }
            RoomUI.system(t('room.sharerLeft'));
          }
        }
        RoomUI.render(msg.joined ? [msg.joined.id] : []);
        break;
      }
      case 'settings': {
        const was = this.locked;
        this.guestControl = msg.guestControl;
        if ('locked' in msg) this.locked = !!msg.locked;
        const hadPw = this.password;
        if (typeof msg.password === 'string') this.password = msg.password;
        Prayer.onSettings(msg);
        if (hadPw !== this.password) RoomUI.system(t(this.password ? 'room.pwOn' : 'room.pwOff'));
        if (was !== this.locked) RoomUI.system(t(this.locked ? 'room.nowLocked' : 'room.nowOpen'));
        RoomUI.render();
        break;
      }
      case 'source':
        this.source = msg.source;
        this.sourceAt = Date.now();
        this.stopBroadcast();
        this.closeInPeer();
        Prayer.close();
        if (!msg.source) { Player.stop(); RoomUI.system(t('room.stoppedN', { n: this.nameOf(msg.from) })); break; }
        RoomUI.system(t('room.playingN', { n: this.nameOf(msg.from), s: msg.source.title || msg.source.url || msg.source.kind }));
        App.playRoomSource(msg.source);
        break;
      case 'sync':
        if (msg.action === 'heartbeat') { if (Date.now() > this.quietUntil) this.applyState(msg, true); }
        else {
          this.quietUntil = Date.now() + 3000;
          if (!msg.paused) Prayer.close(); // the host pressed play: the prayer break is over
          this.applyState(msg);
          Band.shuttle();
          if (msg.action !== 'seek') RoomUI.system(t(msg.paused ? 'room.pausedN' : 'room.playedN', { n: this.nameOf(msg.from) }));
        }
        break;
      case 'chat':
        RoomUI.chat(msg.name, msg.text, msg.from === this.id);
        if (msg.from !== this.id) ChatAlert.arrived(msg.name, msg.text);
        break;
      case 'voice-msg':
        if (!/^audio\//.test(msg.mime || '') || typeof msg.data !== 'string') break;
        try {
          VoiceUI.note({ name: msg.name || this.nameOf(msg.from), mine: false, blob: base64ToBlob(msg.data, msg.mime), duration: Number(msg.duration) || 0, peaks: Array.isArray(msg.peaks) ? msg.peaks : [] });
          ChatAlert.arrived(msg.name || this.nameOf(msg.from), t('chat.voiceNote'));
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
      case 'prayer':
        Prayer.onMessage(msg);
        break;
      case 'vote-state': case 'vote-error': case 'vote-tie': case 'vote-result': case 'find': case 'found':
        Vote.onMessage(msg);
        break;
    }
  },

  // ---------- Sync ----------

  /** Local user played/paused/seeked. */
  onLocal(action, st) {
    if (action === 'play' && Prayer.card && (!this.inRoom || this.canControl)) { // play pressed on the player during a prayer break
      if (this.inRoom && this.isHost && this.has('prayer')) this.send({ type: 'prayer', phase: 'end' });
      Prayer.close();
    }
    // Watching the stream of a voted-in title: its owner's app has the real player, so ask it to play or pause.
    if (this.inRoom && Player.kind === 'stream' && this.leaderId !== this.id && this.canControl && (action === 'play' || action === 'pause') && this.lastState) {
      this.quietUntil = Date.now() + 3000;
      const time = this.expectedTime(this.lastState);
      this.lastState = { paused: action === 'pause', time, at: this.serverNow(), rate: this.lastState.rate || 1 };
      this.send({ type: 'sync', action, ...this.lastState });
      return;
    }
    if (!this.inRoom || !Player.source || ['screen', 'stream'].includes(Player.kind)) return;
    // A guest's player starts by itself when the host's video loads: that is not the guest pressing play.
    if (!this.isHost && action === 'play' && Date.now() - (this.sourceAt || 0) < 8000) return;
    if (!this.canControl) {
      toast(t('room.noGuestCtl'));
      return;
    }
    this.quietUntil = Date.now() + 3000;
    Band.shuttle();
    const rate = this.baseRate(st);
    Player.adapter?.setSyncRate?.(rate, false); // my own press: no catch-up speed left over
    this.send({ type: 'sync', action, paused: st.paused, time: st.time, rate, at: this.serverNow() });
  },

  heartbeat() {
    if (!this.inRoom || this.id !== this.leaderId || !Player.adapter || !['media', 'web', 'music'].includes(Player.kind)) return;
    const st = Player.adapter.state();
    this.send({ type: 'sync', action: 'heartbeat', paused: st.paused, time: st.time, rate: this.baseRate(st), at: this.serverNow() });
  },

  /** The speed the person chose, without any catch-up nudge on top. */
  baseRate(st) { return Player.adapter?.syncBase || st.rate || 1; },

  expectedTime(state) {
    return state.paused ? state.time : state.time + ((this.serverNow() - state.at) / 1000) * (state.rate || 1);
  },

  applyState(state, isHeartbeat) {
    this.lastState = state; // kept even while watching a stream: a voted-in title's pause needs the room's time
    const a = Player.adapter;
    if (!a || !['media', 'web', 'music'].includes(Player.kind)) return;
    const cur = a.state();
    const live = cur.live || this.source?.live;
    const target = this.expectedTime(state);
    const ahead = cur.time - target; // seconds I am ahead of the room (negative: behind)
    this.lastState = state;
    if (isHeartbeat && cur.paused === state.paused) {
      // Still loading after a jump (or a network hiccup): leave it alone. Another jump now would throw
      // away what is loading and start over, so the player would never catch up. Give up waiting after 10 s.
      if (cur.waiting && !state.paused) {
        this.waitingSince ||= Date.now();
        if (Date.now() - this.waitingSince < 10000) return;
      } else this.waitingSince = 0;
      // Playing again after a jump: learn how long loading took, to aim that far ahead next time.
      if (this.jumped && !cur.waiting && !live) {
        this.jumped = false;
        this.seekLead = Math.max(0, Math.min(8, (this.seekLead ?? 1) - ahead));
      }
      if (live || Math.abs(ahead) < 2) {
        // Small drift: play a little faster or slower until it closes, instead of a visible jump.
        if (!live) a.setSyncRate?.(state.rate || 1, !state.paused && Math.abs(ahead) >= 0.08, ahead);
        return;
      }
    }
    a.setSyncRate?.(state.rate || 1, false);
    let time = live ? undefined : target;
    // Jumping forward to a part not loaded yet: it plays only once loaded, so aim that much further.
    if (time !== undefined && isHeartbeat && !state.paused && ahead < 0 && a.isBuffered && !a.isBuffered(target)) {
      time += this.seekLead ?? 1;
      this.jumped = true;
    }
    this.waitingSince = 0;
    a.apply({ paused: state.paused, time });
  },

  resync() { if (this.lastState) this.applyState(this.lastState); },

  // ---------- Sources ----------

  /** I started playing something locally: tell the room. */
  setSource(source, { force } = {}) {
    if (!this.inRoom) return false;
    if (!this.canControl && !force) { toast(t('room.onlyHost')); return false; } // force: the vote's winner, which the server lets its owner start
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
    const list = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, ...this.turn];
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
    await this.iceWait();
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
      // Only the person sharing what the room watches may send us a picture.
      // No waiting for TURN here: the sender's candidates follow this offer at once and need the link to
      // exist. The sender waited for its own TURN relay, and one relayed side is enough to connect.
      if (!this.source || from !== this.source.ownerId) return;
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
      if (data.dir === 'toViewer' && from !== this.source?.ownerId) return;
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

// Coming back to the app or the network: make sure the room connection is still alive.
document.addEventListener('visibilitychange', () => { if (!document.hidden) Room.pokeAlive(); });
window.addEventListener('focus', () => { Room.pokeAlive(); Room.warm(); });
window.addEventListener('online', () => Room.pokeAlive());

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
    $('#partyStatus').textContent = t('party.status', { n }) + (Room.locked ? ' · ' + t('room.lockedTag') : '') + (Room.password ? ' · ' + t('room.pwTag') : '');
    $('#drawerCode').textContent = Room.code;
    $('#roomCode').textContent = Room.code;
    $('#copyLink').classList.toggle('hidden', !Room.inviteLink);
    $('#copyLink').title = t('party.linkHint');
    $('#guestCtlRow').classList.toggle('hidden', !Room.isHost);
    $('#guestCtl').checked = Room.guestControl;
    $('#lockRow').classList.toggle('hidden', !Room.isHost || !Room.has('lock'));
    $('#lockRoom').checked = Room.locked;
    // Password: the host sets it; everyone in the room sees it (to pass on), and the invite link carries it.
    $('#pwRow').classList.toggle('hidden', !Room.has('password') || (!Room.isHost && !Room.password));
    if (document.activeElement !== $('#roomPw')) $('#roomPw').value = Room.password;
    $('#roomPw').readOnly = !Room.isHost;
    $('#roomPwSave').classList.toggle('hidden', !Room.isHost);
    // Prayer breaks: the host's switch (its city sets the times), or a line telling guests they are on.
    $('#prayerRow').classList.toggle('hidden', !Room.isHost);
    $('#prayerOn').checked = Prayer.on;
    $('#prayerRowText').textContent = t('prayer.roomSwitch', { c: Prayer.cityLabel });
    $('#prayerInfo').classList.toggle('hidden', Room.isHost || !Prayer.roomMode);
    $('#prayerInfo').textContent = Prayer.roomMode ? t('prayer.roomOn', { c: Prayer.roomMode.city }) : '';
    if (!Room.isHost) this.openActions = null;
    const ul = $('#drawerMembers');
    ul.innerHTML = '';
    for (const m of Room.members) {
      const role = (m.host ? t('room.host') : m.control && !Room.guestControl ? t('room.canControl') : t('room.watching')) + (m.web ? ' · ' + t('room.inBrowser') : '');
      const li = el('li', { class: newIds.includes(m.id) ? 'new' : '' }, avatar({ name: m.name, color: m.color }, 'avatar-sm'),
        el('div', { class: 'who' }, el('div', { class: 'nm' }, m.name + (m.id === Room.id ? ' (you)' : '')), el('div', { class: 'rl' }, m.voice ? `${role} · ${t('voice.inVoice')}` : role)));
      VoiceUI.memberRow(li, m);
      this.hostTools(li, m);
      ul.append(li);
    }
    VoiceUI.render();
    VoteUI.render();
    if (App.screen === 'menu') App.renderMenu();
  },
  openActions: null, // the member whose host tools are open

  /** Host only: a "more" button on each other person, opening give/take control, make host and remove. */
  hostTools(li, m) {
    if (!Room.isHost || m.id === Room.id || !['grant', 'promote', 'kick'].some((f) => Room.has(f))) return;
    const open = this.openActions === m.id;
    const label = t('room.actionsFor', { n: m.name });
    const more = el('button', { class: 'icon-btn m-more', type: 'button', 'aria-label': label, title: label, 'aria-expanded': String(open) }, icon('i-more'));
    more.addEventListener('click', () => { this.openActions = open ? null : m.id; this.render(); });
    li.insertBefore(more, li.querySelector('.v-vol'));
    if (!open) return;
    const act = (key, fn, cls = '') => el('button', { class: 'btn btn-sm ' + cls, type: 'button', onclick: () => { this.openActions = null; fn(); } }, t(key, { n: m.name }));
    const row = el('div', { class: 'm-actions' });
    if (Room.has('grant') && !Room.guestControl) row.append(act(m.control ? 'room.takeControl' : 'room.giveControl', () => Room.grant(m.id, !m.control)));
    if (Room.has('promote')) row.append(act('room.makeHost', () => confirm(t('room.makeHostQ', { n: m.name })) && Room.promote(m.id)));
    if (Room.has('kick')) row.append(act('room.kick', () => confirm(t('room.kickQ', { n: m.name })) && Room.kick(m.id), 'btn-danger'));
    li.append(row);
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

/* A chat message (or voice note) while the room card is closed or Sahra is in the background:
   a soft chime, a count on the room buttons, and a toast (a system notification when in the background). */
const ChatAlert = {
  lastChime: 0,
  _nTag: 0, // system notifications get a unique tag each, so the OS stacks them instead of collapsing
  _permAsked: false, // Notification permission is asked at most once per session
  arrived(name, text) {
    const open = !$('#roomDrawer').classList.contains('hidden');
    const away = document.hidden || !document.hasFocus();
    if (open && !away) return;
    const reaction = /^\p{Extended_Pictographic}️?$/u.test(String(text).trim());
    if (reaction && App.screen === 'player' && !away) return; // it floats over the video already
    if (!open) { Room.unread++; this.badge(); }
    if (settings.get().chatSound !== false) this.chime();
    const line = `${name}: ${text}`.slice(0, 140);
    if (away && typeof Notification === 'function' && Notification.permission === 'granted') {
      try {
        const n = new Notification('Sahra', { body: line, silent: true, tag: chatTag(++this._nTag, Date.now()) });
        n.onclick = () => { window.focus(); App.toggleDrawer(true); };
      } catch {}
    } else if (!open) ChatToasts.show(line, () => App.toggleDrawer(true));
  },
  /** Ask once, on joining a room, and only while permission is still undecided. Never nag. */
  ensurePermission() {
    if (typeof Notification !== 'function' || !shouldAskNotification(Notification.permission, this._permAsked)) return;
    this._permAsked = true;
    try { const p = Notification.requestPermission(); if (p && p.catch) p.catch(() => {}); } catch {}
  },
  clear() { Room.unread = 0; this.badge(); },
  badge() {
    const v = Room.unread ? String(Math.min(Room.unread, 99)) : '';
    for (const b of [$('#roomPill'), $('#playerRoomBtn'), $('#fsPartyBtn')]) if (b) b.dataset.unread = v;
  },
  /** Two short soft notes, made on the spot (no sound file). At most one every 1.5 s. */
  chime() {
    const now = Date.now();
    if (now - this.lastChime < 1500) return;
    this.lastChime = now;
    try {
      const ctx = (this.ctx ||= new AudioContext());
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const t0 = ctx.currentTime;
      [[880, 0], [1320, 0.12]].forEach(([f, d]) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + d);
        g.gain.exponentialRampToValueAtTime(0.18, t0 + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.35);
        o.connect(g).connect(ctx.destination);
        o.start(t0 + d); o.stop(t0 + d + 0.4);
      });
    } catch {}
  },
};

/* The watch-party card moves: drag it by its header anywhere in the window (it stays where it was put,
   also next time). Double-click the header to put it back in the corner. Phones keep it full width. */
const PartyDrag = {
  KEY: 'sahra.partyPos',
  narrow: () => matchMedia('(max-width: 640px)').matches,
  bind() {
    const d = $('#roomDrawer'), head = d.querySelector('.party-head');
    head.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button, a, input') || this.narrow() || !d.offsetParent) return;
      e.preventDefault();
      const r = d.getBoundingClientRect(), p = d.offsetParent.getBoundingClientRect();
      const dx = e.clientX - r.left, dy = e.clientY - r.top;
      head.setPointerCapture(e.pointerId);
      d.classList.add('dragging');
      document.documentElement.classList.add('dragging-party');
      getSelection()?.removeAllRanges();
      const move = (ev) => this.place(ev.clientX - dx - p.left, ev.clientY - dy - p.top);
      const up = () => {
        head.removeEventListener('pointermove', move);
        d.classList.remove('dragging');
        document.documentElement.classList.remove('dragging-party');
        const pos = this.pos();
        if (pos) localStorage.setItem(this.KEY, JSON.stringify(pos));
      };
      head.addEventListener('pointermove', move);
      head.addEventListener('pointerup', up, { once: true });
      head.addEventListener('pointercancel', up, { once: true });
    });
    head.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) { localStorage.removeItem(this.KEY); this.reset(); } });
    window.addEventListener('resize', () => this.restore());
  },
  /** Where the card is, as fractions of the free space (so it stays on screen when the window is resized). */
  pos() {
    const d = $('#roomDrawer'), p = d.offsetParent;
    if (!p || !d.style.left) return null;
    const fx = parseFloat(d.style.left) / Math.max(1, p.clientWidth - d.offsetWidth);
    const fy = parseFloat(d.style.top) / Math.max(1, p.clientHeight - 120);
    return { fx: Math.min(1, Math.max(0, fx)), fy: Math.min(1, Math.max(0, fy)) };
  },
  place(x, y) {
    const d = $('#roomDrawer'), p = d.offsetParent;
    if (!p) return;
    const m = 8;
    x = Math.max(m, Math.min(x, p.clientWidth - d.offsetWidth - m));
    y = Math.max(m, Math.min(y, p.clientHeight - Math.min(d.scrollHeight, 420) - m)); // keep most of it on screen
    Object.assign(d.style, { left: x + 'px', top: y + 'px', right: 'auto', maxHeight: p.clientHeight - y - m + 'px' });
  },
  reset() { Object.assign($('#roomDrawer').style, { left: '', top: '', right: '', maxHeight: '' }); },
  /** Put the card back where it was left (called when it opens and when the window size changes). */
  restore() {
    const d = $('#roomDrawer');
    if (this.narrow()) return this.reset();
    let pos = null;
    try { pos = JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch {}
    if (!pos || d.classList.contains('hidden') || !d.offsetParent) return;
    const p = d.offsetParent;
    this.place(pos.fx * (p.clientWidth - d.offsetWidth), pos.fy * (p.clientHeight - 120));
  },
};
