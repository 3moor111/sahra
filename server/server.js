// WatchTogether room server: rooms, playback sync, chat, voice messages, voice calls and WebRTC signaling.
// Run: node server/server.js   (PORT env var, default 8787)
const http = require('http');
const { WebSocketServer } = require('ws');
const crypto = require('crypto');

const PORT = process.env.PORT || 8787;
const rooms = new Map(); // code -> { code, hostId, members: Map(id -> {ws,name,color,voice}), source, state }
// Clients only use what the server announces: voice UI, keep-alive pings, and resuming a room after a dropped connection.
const FEATURES = ['voice', 'voice-msg', 'ping', 'resume', 'clock', 'ice', 'kick', 'lock', 'grant', 'promote'];
const VOICE_MSG_MAX = 700 * 1024; // base64 audio (~60 s of Opus at 24 kbps is ~240 KB)
// Limits on what one connection may send (a client can be anything, not only the Sahra app).
const CHAT_MAX = 1000;
const CHAT_BURST = 8, CHAT_WINDOW_MS = 5000; // at most 8 chat messages per 5 s
const MSG_BURST = 250, MSG_WINDOW_MS = 5000; // at most 250 messages of any kind per 5 s
const TIME_MAX = 1e6; // seconds (about 11 days)
const RATE_MIN = 0.1, RATE_MAX = 4;
const SYNC_ACTIONS = ['play', 'pause', 'seek', 'heartbeat'];
// Limits on rooms and on how hard one address may knock. Room codes are 6 of 32 characters (about 1e9),
// so a few wrong codes a minute per address make guessing a live room hopeless.
const ROOM_MAX = Number(process.env.ROOM_MAX) || 20; // people in one room
const CONN_MAX = Number(process.env.MAX_CONNECTIONS) || 1000; // open connections on the whole server
const CONN_PER_IP = Number(process.env.MAX_CONNECTIONS_PER_IP) || 40; // many people can share one address (mobile carriers)
const JOIN_BURST = 20, JOIN_WINDOW_MS = 60000; // join attempts per address per minute
const JOIN_FAIL_MAX = 30, JOIN_FAIL_WINDOW_MS = 10 * 60000; // wrong room codes per address per 10 minutes
const BANNED_MAX = 200; // removed people remembered per room
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v, min, max, fallback) => { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };

// What the server will relay as "what the room is watching". Only known kinds and fields, http(s) addresses only.
const SOURCE_KINDS = ['web', 'media', 'music', 'screen', 'file', 'iptv'];
function httpUrl(v) {
  if (typeof v !== 'string' || v.length > 2048) return null;
  try { const u = new URL(v); return u.protocol === 'http:' || u.protocol === 'https:' ? v : null; } catch { return null; }
}
function cleanSource(s, depth = 0) {
  if (!s || typeof s !== 'object' || Array.isArray(s) || !SOURCE_KINDS.includes(s.kind)) return undefined;
  const o = { kind: s.kind };
  const text = (k, max = 300) => { const v = str(s[k], max); if (v) o[k] = v; };
  const link = (k) => { const v = httpUrl(s[k]); if (v) o[k] = v; };
  text('title'); text('ownerId', 64); link('image');
  if (s.relay === 'all' || s.relay === 'ondemand') o.relay = s.relay;
  if (typeof s.live === 'boolean') o.live = s.live;
  switch (s.kind) {
    case 'web': link('url'); if (!o.url) return undefined; text('yt', 32); text('platform', 100); text('site', 100); break;
    case 'media': {
      link('url'); if (!o.url) return undefined; link('referer');
      if (s.page && depth === 0) { const pg = cleanSource(s.page, 1); if (pg) o.page = pg; }
      break;
    }
    case 'music': text('videoId', 32); text('artist'); text('album'); link('art'); if (Number.isFinite(s.duration)) o.duration = num(s.duration, 0, TIME_MAX, 0); break;
    case 'iptv': {
      text('host', 253); if (['live', 'movies', 'episode'].includes(s.streamType)) o.streamType = s.streamType;
      if (typeof s.streamId === 'string' || typeof s.streamId === 'number') o.streamId = String(s.streamId).slice(0, 40);
      const ext = str(s.ext, 10); if (/^\w+$/.test(ext)) o.ext = ext;
      if (s.relayOnly === true) o.relayOnly = true;
      break; // never 'direct': it carried the host's login
    }
  }
  return o;
}
const VOICE_MIME = /^audio\/(webm|ogg|mp4|aac)(;\s*codecs=[\w."]+)?$/;

// TURN relay for people behind strict networks (mobile carriers' CGNAT, office firewalls), where a direct
// WebRTC link fails. Credentials are short-lived and only handed to people in a room. Two setups:
//  - Cloudflare Realtime TURN: CF_TURN_KEY_ID + CF_TURN_API_TOKEN
//  - Your own coturn with use-auth-secret: TURN_URLS (comma separated) + TURN_SECRET
// With neither set, rooms work as before (STUN only).
const ICE_TTL = 24 * 3600; // seconds a credential stays valid
let iceCache = null; // { servers, until }
let iceLoading = null;
async function turnServers() {
  if (iceCache && Date.now() < iceCache.until) return iceCache.servers;
  if (iceLoading) return iceLoading;
  iceLoading = (async () => {
    let servers = [];
    try {
      if (process.env.CF_TURN_KEY_ID && process.env.CF_TURN_API_TOKEN) {
        const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(process.env.CF_TURN_KEY_ID)}/credentials/generate-ice-servers`, {
          method: 'POST',
          headers: { authorization: `Bearer ${process.env.CF_TURN_API_TOKEN}`, 'content-type': 'application/json' },
          body: JSON.stringify({ ttl: ICE_TTL }),
          signal: AbortSignal.timeout(8000),
        });
        if (!r.ok) throw new Error('Cloudflare TURN ' + r.status);
        const j = await r.json();
        servers = (Array.isArray(j.iceServers) ? j.iceServers : [j.iceServers]).filter(Boolean)
          // Port 53 is blocked by browsers (and pointless for us): keep the other addresses.
          .map((s) => ({ ...s, urls: [].concat(s.urls).filter((u) => !/:53(\?|$)/.test(u)) }))
          .filter((s) => s.urls.length);
      } else if (process.env.TURN_URLS && process.env.TURN_SECRET) {
        const username = `${Math.floor(Date.now() / 1000) + ICE_TTL}:sahra`;
        const credential = crypto.createHmac('sha1', process.env.TURN_SECRET).update(username).digest('base64');
        servers = [{ urls: process.env.TURN_URLS.split(',').map((u) => u.trim()).filter(Boolean), username, credential }];
      }
    } catch (e) { console.error('TURN credentials:', e && e.message); }
    // Reuse for half their life; after a failure try again in a minute.
    iceCache = { servers, until: Date.now() + (servers.length ? (ICE_TTL / 2) * 1000 : 60000) };
    return servers;
  })();
  try { return await iceLoading; } finally { iceLoading = null; }
}

// Public pages: Google's sign-in screen links to the home page and privacy policy.
const PAGE = (title, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0;background:#0b0b0e;color:#f3efe8;font:17px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}main{max-width:680px;margin:0 auto;padding:56px 20px}h1{font-size:40px;margin:0 0 4px}h2{font-size:20px;margin:32px 0 8px}p,li{color:#cfc9c0}a{color:#e8b931}.ar{font-size:28px;color:#d42d25}</style>
<main>${body}<p style="margin-top:48px"><a href="/">Home</a> · <a href="/privacy">Privacy policy</a></p></main></html>`;
const HOME = PAGE('Sahra', `<h1>Sahra</h1><div class="ar" lang="ar">سهرة</div>
<p>Sahra is a desktop app for Windows and Mac for watching together with family and friends: your IPTV playlist, YouTube, video files, a shared screen or any website link, with playback kept in sync for everyone in the room.</p>
<p>Sign in with a username or with your Google account to see which friends are online, invite them to a room and keep your watch history.</p>`);
const PRIVACY = PAGE('Sahra privacy policy', `<h1>Privacy policy</h1><p>Last updated 5 December 2026</p>
<h2>What we keep</h2><ul>
<li><b>Your account:</b> a username, the name you show to others and a colour. If you sign in with Google we receive your name and email address from Google, only to create and sign in to your account.</li>
<li><b>Friends and presence:</b> your friend list, and whether you are online and in a room, so friends can see it.</li>
<li><b>Watch history:</b> titles you played, so you can continue where you stopped.</li></ul>
<h2>What stays on your computer</h2><p>IPTV playlist addresses, usernames and passwords are stored only on your device, encrypted by your operating system, and are never sent to us.</p>
<h2>Rooms</h2><p>When you watch together, the room server passes playback commands, chat messages and connection details between the people in the room. Rooms are not stored after everyone leaves.</p>
<h2>Sharing</h2><p>We do not sell your data or share it with advertisers. Account data is stored with our database provider, Supabase.</p>
<h2>Deleting your data</h2><p>You can delete your account at any time in the app: <b>Settings &gt; Delete account</b>. This erases your profile, your friend list (on both sides) and your watch history right away, and removes your sign-in. It cannot be undone. Data kept only on your device (IPTV logins, settings) is removed when you uninstall the app. If you can no longer open the app, ask us through the support email shown on Google's sign-in screen for Sahra and we will delete it for you.</p>`);

const server = http.createServer((req, res) => {
  const path = (req.url || '/').split('?')[0];
  if (path === '/' || path === '/privacy') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(path === '/' ? HOME : PRIVACY);
  }
  res.writeHead(200, { 'content-type': 'text/plain' });
  res.end(`WatchTogether server OK - ${rooms.size} room(s)\n`);
});
const wss = new WebSocketServer({ server, maxPayload: 1024 * 1024 });

const newId = () => crypto.randomBytes(6).toString('hex');
function newCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({ length: 6 }, () => abc[crypto.randomInt(abc.length)]).join(''); } while (rooms.has(c));
  return c;
}
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
function broadcast(room, msg, exceptId) {
  for (const [id, m] of room.members) if (id !== exceptId) send(m.ws, msg);
}
// Who is knocking: Render sits behind Cloudflare, which puts the visitor's address in cf-connecting-ip.
function clientIp(req) {
  const h = req.headers || {};
  const v = h['cf-connecting-ip'] || h['true-client-ip'] || String(h['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '';
  return String(v).slice(0, 64);
}
const byIp = new Map(); // address -> { conns, joins: [times], fails: [times] }
const ipInfo = (ip) => { let o = byIp.get(ip); if (!o) byIp.set(ip, (o = { conns: 0, joins: [], fails: [] })); return o; };
const recent = (list, windowMs, now) => { while (list.length && now - list[0] > windowMs) list.shift(); return list; };
setInterval(() => { // forget quiet addresses
  const now = Date.now();
  for (const [ip, o] of byIp) if (!o.conns && !recent(o.joins, JOIN_WINDOW_MS, now).length && !recent(o.fails, JOIN_FAIL_WINDOW_MS, now).length) byIp.delete(ip);
}, 60000).unref();

const memberList = (room) => [...room.members].map(([id, m]) => ({ id, name: m.name, color: m.color, host: id === room.hostId, voice: m.voice || null, control: !!m.control }));
const voiceState = (msg) => ({ muted: !!msg.muted, deafened: !!msg.deafened });

wss.on('connection', (ws, req) => {
  const ip = clientIp(req || {});
  const knock = ipInfo(ip);
  ws.on('error', () => {});
  // Too many connections (server-wide or from one address): say why, then hang up.
  if (wss.clients.size > CONN_MAX || knock.conns >= CONN_PER_IP) {
    send(ws, { type: 'error', code: 'busy', message: 'The room server is busy. Try again in a minute.' });
    return ws.close(1013, 'busy');
  }
  knock.conns++;
  ws.on('close', () => { knock.conns--; });
  const id = newId();
  const token = crypto.randomBytes(12).toString('hex'); // private: lets this person resume their place after a dropped connection
  let room = null;
  let lastVoiceMsg = 0;
  let winStart = 0, winCount = 0, chatTimes = [];
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
  const refuse = (code, message) => send(ws, { type: 'error', code, message });
  send(ws, { type: 'hello', id, token, now: Date.now(), features: FEATURES });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return; // `null`, numbers, strings, arrays
    const t = Date.now();
    if (t - winStart > MSG_WINDOW_MS) { winStart = t; winCount = 0; }
    if (++winCount > MSG_BURST) return; // flooding: drop
    try { handle(msg); } catch (e) { console.error('bad message ignored:', e && e.message); }
  });

  function handle(msg) {
    const name = str(msg.name, 32) || 'Guest';
    const device = str(msg.device, 64); // the same app install across its connections ('' from older apps)
    const color = typeof msg.color === 'string' && /^#[0-9a-f]{6}$/i.test(msg.color) ? msg.color : '#B3261E';

    switch (msg.type) {
      case 'create': {
        if (room) return;
        const code = newCode();
        room = { code, hostId: id, members: new Map(), source: null, state: null, guestControl: false, locked: false, banned: new Set() };
        rooms.set(code, room);
        room.members.set(id, { ws, name, color, token, device, kick });
        send(ws, { type: 'joined', code, you: id, hostId: id, members: memberList(room), source: null, state: null, guestControl: false, locked: false });
        break;
      }
      case 'join': {
        if (room) return;
        const r = rooms.get(str(msg.code, 16).toUpperCase());
        // Coming back after a dropped connection: take over the old (dead) connection's place,
        // including host and the source they own, without a "left / joined" for everyone.
        const rs = msg.resume && typeof msg.resume === 'object' ? msg.resume : {};
        const rsToken = typeof rs.token === 'string' ? rs.token : '';
        let oldId = str(rs.id, 64);
        let old = r?.members.get(oldId);
        let resumed = !!(old && rsToken && old.token === rsToken);
        // Rate limit fresh joins per address (each try may come on a new connection). A valid resume is exempt:
        // a dropped connection must always be able to come back.
        const now = Date.now();
        if (!resumed) {
          if (recent(knock.joins, JOIN_WINDOW_MS, now).length >= JOIN_BURST || recent(knock.fails, JOIN_FAIL_WINDOW_MS, now).length >= JOIN_FAIL_MAX)
            return refuse('rate', 'Too many tries. Wait a minute and try again.');
          knock.joins.push(now);
        }
        if (!r) { knock.fails.push(now); return refuse('not-found', 'Room not found'); }
        // Removed by the host: neither the old place's token nor this install may come back.
        if ((rsToken && r.banned.has('t:' + rsToken)) || (device && r.banned.has('d:' + device)))
          return refuse('kicked', 'You were removed from this room.');
        // The same device is already in the room on a connection that died without closing (a Mac waking from
        // sleep, Wi-Fi switching): that is this person, not a second one. Take its place the same way.
        if (!resumed && device) {
          const same = [...r.members].find(([, m]) => m.device === device);
          if (same) { [oldId, old] = same; resumed = true; }
        }
        if (!resumed && r.locked) return refuse('locked', 'This room is locked.');
        if (!resumed && r.members.size >= ROOM_MAX) return refuse('full', `This room is full (${ROOM_MAX} people).`);
        room = r;
        clearTimeout(room.emptyTimer);
        const carried = {}; // what the old place had that this one keeps
        if (resumed) {
          old.replaced = true;
          if (old.control) carried.control = true;
          room.members.delete(oldId);
          if (room.hostId === oldId) room.hostId = id;
          if (room.source?.ownerId === oldId) room.source.ownerId = id;
          try { old.ws.terminate(); } catch {}
        }
        room.members.set(id, { ws, name, color, token, device, kick, ...carried });
        send(ws, { type: 'joined', code: room.code, you: id, hostId: room.hostId, members: memberList(room), source: room.source, state: room.state, guestControl: room.guestControl, locked: room.locked, resumed });
        broadcast(room, resumed
          ? { type: 'members', members: memberList(room), hostId: room.hostId, resumed: { from: oldId, to: id } }
          : { type: 'members', members: memberList(room), joined: { id, name, color } }, id);
        break;
      }
      case 'ping': // keep-alive: lets the app notice a connection that died without closing
        // Echo the sender's time with ours, so the app can measure the round trip and the clock difference.
        send(ws, Number.isFinite(msg.t) ? { type: 'pong', t: msg.t, now: Date.now() } : { type: 'pong' });
        break;
      case 'ice': // TURN credentials, only for people in a room
        if (!room) return;
        turnServers().then((servers) => send(ws, { type: 'ice', iceServers: servers }));
        break;
      case 'source': // host (or allowed guest) sets what the room watches
        if (!room || !canControl(room, id)) return;
        if (msg.source === null || msg.source === undefined) room.source = null;
        else { const clean = cleanSource(msg.source); if (!clean) return; room.source = clean; }
        room.state = null;
        broadcast(room, { type: 'source', source: room.source, from: id }, id);
        break;
      case 'sync': // play / pause / seek / heartbeat
        if (!room) return;
        if (!SYNC_ACTIONS.includes(msg.action)) return;
        if (msg.action !== 'heartbeat' && !canControl(room, id)) return;
        if (msg.action === 'heartbeat' && id !== room.hostId) return;
      { // The sender says when (on the server's clock) its player was at `time`; trust it if within the last 5 s,
        // so the trip from the sender to here is not counted as playback.
        const now = Date.now();
        const sent = Number(msg.at);
        const at = Number.isFinite(sent) && now - sent < 5000 && sent - now < 1000 ? Math.min(sent, now) : now;
        room.state = { paused: !!msg.paused, time: num(msg.time, 0, TIME_MAX, 0), at, rate: num(msg.rate, RATE_MIN, RATE_MAX, 1) };
      }
        broadcast(room, { type: 'sync', action: msg.action, paused: room.state.paused, time: room.state.time, rate: room.state.rate, at: room.state.at, from: id }, id);
        break;
      case 'settings':
        if (!room || id !== room.hostId) return;
        room.guestControl = !!msg.guestControl;
        broadcast(room, { type: 'settings', guestControl: room.guestControl, locked: room.locked });
        break;
      case 'lock': // host: no new people (those in the room can still come back after a dropped connection)
        if (!room || id !== room.hostId) return;
        room.locked = !!msg.locked;
        broadcast(room, { type: 'settings', guestControl: room.guestControl, locked: room.locked });
        break;
      case 'grant': { // host lets one guest play, pause, seek and change what plays (or takes it back)
        if (!room || id !== room.hostId) return;
        const m = room.members.get(str(msg.id, 64));
        if (!m || msg.id === id) return;
        m.control = !!msg.control;
        broadcast(room, { type: 'members', members: memberList(room), hostId: room.hostId, granted: { id: msg.id, control: m.control } });
        break;
      }
      case 'promote': { // host hands the room to someone else
        if (!room || id !== room.hostId) return;
        const to = str(msg.id, 64);
        if (!room.members.has(to) || to === id) return;
        room.hostId = to;
        room.members.get(to).control = false; // the host controls anyway
        broadcast(room, { type: 'members', members: memberList(room), hostId: room.hostId, promoted: { from: id, to } });
        break;
      }
      case 'kick': { // host removes someone; they cannot come back with the same token or app install
        if (!room || id !== room.hostId) return;
        const targetId = str(msg.id, 64);
        const target = room.members.get(targetId);
        if (!target || targetId === id) return;
        if (room.banned.size < BANNED_MAX) {
          room.banned.add('t:' + target.token);
          if (target.device) room.banned.add('d:' + target.device);
        }
        send(target.ws, { type: 'kicked', code: room.code });
        target.kick();
        try { target.ws.close(4000, 'removed'); } catch {}
        break;
      }
      case 'chat':
        if (!room) return;
      { const text = str(msg.text, CHAT_MAX);
        if (!text.trim()) return;
        const n = Date.now();
        chatTimes = chatTimes.filter((x) => n - x < CHAT_WINDOW_MS);
        if (chatTimes.length >= CHAT_BURST) return; // chat flood: drop
        chatTimes.push(n);
        broadcast(room, { type: 'chat', from: id, name: room.members.get(id)?.name, text, at: n });
        break; }
        break;
      case 'voice-msg': { // recorded voice note: relayed to the others, never stored
        if (!room) return;
        const data = typeof msg.data === 'string' ? msg.data : '';
        const mime = String(msg.mime || '');
        const duration = Number(msg.duration);
        if (!data || data.length > VOICE_MSG_MAX || !/^[A-Za-z0-9+/=]+$/.test(data) || !VOICE_MIME.test(mime)) return;
        if (!(duration > 0 && duration <= 61)) return;
        const now = Date.now();
        if (now - lastVoiceMsg < 1500) return;
        lastVoiceMsg = now;
        const peaks = Array.isArray(msg.peaks) ? msg.peaks.slice(0, 64).map((p) => Math.max(0, Math.min(15, p | 0))) : [];
        broadcast(room, { type: 'voice-msg', from: id, name: room.members.get(id)?.name, mime, duration, peaks, data, at: now }, id);
        break;
      }
      case 'voice': { // voice call: join / leave / mute or deafen state
        if (!room) return;
        const me = room.members.get(id);
        if (!me) return;
        if (msg.action === 'join') {
          const peers = [...room.members].filter(([pid, m]) => pid !== id && m.voice).map(([pid]) => pid);
          me.voice = voiceState(msg);
          send(ws, { type: 'voice-joined', peers }); // the newcomer calls everyone already in voice (no glare)
        } else if (msg.action === 'leave') {
          if (!me.voice) return;
          me.voice = null;
        } else if (msg.action === 'state') {
          if (!me.voice) return;
          me.voice = voiceState(msg);
        } else return;
        broadcast(room, { type: 'voice', id, voice: me.voice });
        break;
      }
      case 'signal': { // WebRTC offer/answer/ice, or relay requests, addressed to one peer
        if (!room) return;
        if (typeof msg.to !== 'string' || !msg.data || typeof msg.data !== 'object') return;
        if (JSON.stringify(msg.data).length > 100000) return;
        const target = room.members.get(msg.to);
        if (target) send(target.ws, { type: 'signal', from: id, data: msg.data });
        break;
      }
      case 'leave':
        leave(true);
        break;
    }
  }

  function kick() { leave(false, true); }
  function leave(intentional, kicked) {
    if (!room) return;
    if (!room.members.has(id)) { room = null; return; } // this connection was taken over by a resume
    room.members.delete(id);
    // Their screen, file or relayed stream left with them: late joiners must not wait on it.
    if (room.source?.ownerId === id && (['screen', 'file'].includes(room.source.kind) || room.source.relayOnly)) { room.source = null; room.state = null; }
    if (room.members.size === 0) {
      // A dropped connection may come back: keep an empty room for 2 minutes unless it was a real "Leave".
      const r = room;
      if (intentional === true) rooms.delete(r.code);
      else r.emptyTimer = setTimeout(() => { if (r.members.size === 0) rooms.delete(r.code); }, 120000);
    } else {
      if (room.hostId === id) room.hostId = room.members.keys().next().value; // hand host to next member
      broadcast(room, kicked === true
        ? { type: 'members', members: memberList(room), left: id, hostId: room.hostId, kicked: true }
        : { type: 'members', members: memberList(room), left: id, hostId: room.hostId });
    }
    room = null;
  }
  ws.on('close', leave);
});

function canControl(room, id) { return id === room.hostId || room.guestControl || !!room.members.get(id)?.control; }

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

server.listen(PORT, () => console.log(`WatchTogether server listening on :${PORT}`));

// Last line of defence: one bad connection must never take every room down.
process.on('uncaughtException', (e) => console.error('uncaught:', e && e.stack || e));
process.on('unhandledRejection', (e) => console.error('unhandled rejection:', e));
