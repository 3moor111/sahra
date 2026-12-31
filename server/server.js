// WatchTogether room server: rooms, playback sync, chat, voice messages, voice calls and WebRTC signaling.
// Run: node server/server.js   (PORT env var, default 8787)
const http = require('http');
const { WebSocketServer } = require('ws');
const crypto = require('crypto');
const fs = require('fs');
const nodePath = require('path');
const Vote = require('./vote');
const TmdbProxy = require('./tmdb-proxy');

const PORT = process.env.PORT || 8787;
const rooms = new Map(); // code -> { code, hostId, members: Map(id -> {ws,name,color,voice}), source, state }
// Clients only use what the server announces: voice UI, keep-alive pings, and resuming a room after a dropped connection.
// 'web': this server serves the browser guest page at /r/<CODE>, so the app can share an invite link.
const FEATURES = ['voice', 'voice-msg', 'ping', 'resume', 'clock', 'ice', 'kick', 'lock', 'grant', 'promote', 'web', 'prayer', 'vote', 'password', ...(process.env.TMDB_API_KEY ? ['tmdb'] : [])];
const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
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
// "What do we watch tonight?" vote: the winner's app has this long to start it, then everyone is told it failed.
const VOTE_PLAY_MS = Number(process.env.VOTE_PLAY_MS) || 30000;
const VOTE_GONE_MS = Number(process.env.VOTE_GONE_MS) || 120000; // a dropped person's vote and IPTV titles wait this long for them
const FIND_GAP_MS = 3000; // "Ask the room" searches: one per 3 s per person
const FIND_TTL_MS = 60000; // replies to a search are passed on for this long
const SUGGEST_KINDS = ['iptv', 'web'];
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

// Browser guest page: a link https://<server>/r/<CODE> (shared on WhatsApp, say) opens the room in any browser,
// with no install. Plain files from web/ (next to server/, or inside it), read once and kept in memory.
const WEB_DIR = [nodePath.join(__dirname, '..', 'web'), nodePath.join(__dirname, 'web')].find((d) => fs.existsSync(nodePath.join(d, 'index.html')));
const WEB_TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
const webCache = new Map(); // name -> Buffer (only files that exist, so random names cannot grow it)
function webFile(name) {
  if (!WEB_DIR || !/^(?:[\w-]+\/)?[\w-]+(?:\.[\w-]+)*\.\w+$/.test(name) || !WEB_TYPES[nodePath.extname(name)]) return null;
  if (!webCache.has(name)) { try { webCache.set(name, fs.readFileSync(nodePath.join(WEB_DIR, name))); } catch { return null; } }
  return webCache.get(name);
}
// The guest page runs YouTube's player and plays media from anywhere; nothing else may load scripts.
const GUEST_CSP = "default-src 'self'; script-src 'self' https://www.youtube.com https://s.ytimg.com; frame-src https://www.youtube.com https://www.youtube-nocookie.com; "
  + "img-src * data: blob:; media-src * data: blob:; connect-src * ws: wss: data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; worker-src 'self' blob:; "
  + "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
// The TV sign-in page takes a password: its own scripts only, and it talks to Supabase alone.
const TV_CSP = "default-src 'self'; connect-src https://erqqgeuiyqtvuynozrvn.supabase.co; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const escAttr = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function guestPage(req, code) {
  const html = webFile('index.html');
  if (!html) return null;
  const asked = viaProxy(req.headers) ? PROXY_HOST : req.headers.host || '';
  const host = /^[\w.-]+(:\d+)?$/.test(asked) ? asked : PROXY_HOST;
  const proto = req.headers['x-forwarded-proto'] === 'https' || !/^(localhost|127\.|\[::1\])/.test(host) ? 'https' : 'http';
  // Link previews (WhatsApp, Telegram) read these tags without running the page.
  return html.toString('utf8').replaceAll('__CODE__', escAttr(code)).replaceAll('__ORIGIN__', escAttr(`${proto}://${host}`));
}

// Sahra's Android app and the fingerprint of the key its releases are signed with.
const ASSET_LINKS = JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'app.sahra.watchtogether',
  sha256_cert_fingerprints: ['F8:45:75:9A:1A:E0:5B:DB:B3:E1:6D:35:DA:A9:54:1C:6F:60:28:F4:FA:59:3E:C7:39:21:02:04:8E:04:FB:E9'] } }]);
const tmdb = TmdbProxy.create(); // TMDB_API_KEY from the environment; without it /tmdb/ answers 503
const server = http.createServer((req, res) => {
  const path = (req.url || '/').split('?')[0];
  if (path.startsWith('/tmdb/')) return void tmdb.handle(req, res, clientIp(req)).catch(() => { try { res.writeHead(500); res.end(); } catch {} });
  if (path === '/' || path === '/privacy') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(path === '/' ? HOME : PRIVACY);
  }
  // Android opens https://<server>/r/<CODE> links straight in the Sahra app, once it sees the app listed here.
  if (path === '/.well-known/assetlinks.json') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' });
    return res.end(ASSET_LINKS);
  }
  const room = path.match(/^\/r(?:\/([A-Za-z0-9]{0,16}))?\/?$/);
  if (room) {
    const page = guestPage(req, (room[1] || '').toUpperCase());
    if (page) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'content-security-policy': GUEST_CSP,
        'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'permissions-policy': 'camera=(), microphone=(), geolocation=()' });
      return res.end(req.method === 'HEAD' ? undefined : page);
    }
  }
  // Sign in a TV from any phone's browser (web/tv.html): the TV's QR code is https://<server>/tv/<CODE>.
  if (/^\/tv(?:\/[A-Za-z0-9-]{0,16})?\/?$/.test(path)) {
    const page = webFile('tv.html');
    if (page) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'content-security-policy': TV_CSP,
        'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'permissions-policy': 'camera=(), microphone=(), geolocation=()' });
      return res.end(req.method === 'HEAD' ? undefined : page);
    }
  }
  if (path.startsWith('/web/')) {
    const name = path.slice(5);
    const file = webFile(name);
    if (file && name !== 'index.html') {
      res.writeHead(200, { 'content-type': WEB_TYPES[nodePath.extname(name)], 'cache-control': /\.(woff2|png)$/.test(name) || name.startsWith('vendor/') ? 'public, max-age=604800' : 'no-cache', // page code: always the deployed one
        'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' });
      return res.end(req.method === 'HEAD' ? undefined : file);
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end('Not found\n');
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
// Sahra's own Cloudflare Worker (worker/) stands in front for networks that cannot reach Render. Both marks are set
// by Cloudflare itself: every Worker's request comes from this one address, and cf-worker names whose Worker it is.
const PROXY_HOST = 'sahra-rooms.omarworks83.workers.dev';
const viaProxy = (h) => h['cf-connecting-ip'] === '2a06:98c0:3600::103' && h['cf-worker'] === 'omarworks83.workers.dev';
// Who is knocking: Render sits behind Cloudflare, which puts the visitor's address in cf-connecting-ip.
function clientIp(req) {
  const h = req.headers || {};
  if (viaProxy(h) && h['x-sahra-ip']) return String(h['x-sahra-ip']).slice(0, 64);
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

// web: joined from the browser guest page (older apps ignore the field).
const settingsMsg = (room) => ({ type: 'settings', guestControl: room.guestControl, locked: room.locked, prayerMode: room.prayerMode || null, password: room.password || '' });
// A room's password, compared in constant time so its length and letters cannot be timed.
const samePassword = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && require('crypto').timingSafeEqual(x, y); };
const memberList = (room) => [...room.members].map(([id, m]) => ({ id, name: m.name, color: m.color, host: id === room.hostId, voice: m.voice || null, control: !!m.control, ...(m.web ? { web: true } : {}), ...(room.sourceControl === id ? { leader: true } : {}) }));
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
  let winStart = 0, winCount = 0, chatTimes = [], lastFind = 0;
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
    const web = msg.web === true; // the browser guest page, not the app

    switch (msg.type) {
      case 'create': {
        if (room) return;
        const code = newCode();
        room = { code, hostId: id, members: new Map(), source: null, state: null, guestControl: false, locked: false, password: str(msg.password, 32).trim(), banned: new Set(), prayerMode: null, prayer: null, vote: null, pendingPlay: null, sourceControl: null, gone: new Map(), finds: new Map() };
        rooms.set(code, room);
        room.members.set(id, { ws, name, color, token, device, kick });
        send(ws, { type: 'joined', code, you: id, hostId: id, members: memberList(room), source: null, state: null, guestControl: false, locked: false, password: room.password, prayerMode: null, prayer: null, vote: null });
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
        // A password room: a fresh join needs it (a dropped connection coming back does not). Wrong tries count
        // toward the same per-address limit as wrong codes.
        if (!resumed && r.password && !samePassword(str(msg.password, 32).trim(), r.password)) {
          knock.fails.push(now);
          return msg.password ? refuse('wrong-password', 'Wrong room password.') : refuse('password', 'This room needs a password.');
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
          remapVote(room, oldId, id);
          try { old.ws.terminate(); } catch {}
        }
        room.members.set(id, { ws, name, color, token, device, kick, web, ...carried });
        // Back after a dropped connection that closed (so no resume): their suggestions, vote and pending start follow them.
        let cameBack = false;
        if (!resumed && device && room.gone.has(device)) { const g = room.gone.get(device); clearTimeout(g.timer); room.gone.delete(device); remapVote(room, g.id, id); cameBack = true; }
        send(ws, { type: 'joined', code: room.code, you: id, hostId: room.hostId, members: memberList(room), source: room.source, state: room.state, guestControl: room.guestControl, locked: room.locked, password: room.password || '', prayerMode: room.prayerMode || null, prayer: room.prayer || null, vote: voteView(room), resumed });
        broadcast(room, resumed
          ? { type: 'members', members: memberList(room), hostId: room.hostId, resumed: { from: oldId, to: id } }
          : { type: 'members', members: memberList(room), joined: { id, name, color } }, id);
        if (cameBack) { broadcastVote(room); broadcast(room, { type: 'members', members: memberList(room), hostId: room.hostId }); }
        // The vote's winner is theirs to start and the order went to the old connection: send it again.
        if (room.pendingPlay?.owner === id) send(ws, voteResult(room.pendingPlay, true));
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
      case 'source': { // host (or allowed guest) sets what the room watches
        if (!room) return;
        const clean = msg.source === null || msg.source === undefined ? null : cleanSource(msg.source);
        if (msg.source && !clean) return;
        // The vote's winner: its owner may start that one title once, even without control.
        const voted = !!(room.pendingPlay && room.pendingPlay.owner === id && clean && Vote.matchesWinner(clean, room.pendingPlay));
        if (!voted && !canControl(room, id)) return;
        room.source = clean;
        clearPending(room);
        setSourceControl(room, voted && id !== room.hostId ? id : null);
        room.state = null;
        room.prayer = null;
        broadcast(room, { type: 'source', source: room.source, from: id }, id);
        break;
      }
      case 'sync': // play / pause / seek / heartbeat
        if (!room) return;
        if (!SYNC_ACTIONS.includes(msg.action)) return;
        if (msg.action !== 'heartbeat' && !canControl(room, id)) return;
        if (msg.action === 'heartbeat' && id !== syncLeader(room)) return;
      { // The sender says when (on the server's clock) its player was at `time`; trust it if within the last 5 s,
        // so the trip from the sender to here is not counted as playback.
        const now = Date.now();
        const sent = Number(msg.at);
        const at = Number.isFinite(sent) && now - sent < 5000 && sent - now < 1000 ? Math.min(sent, now) : now;
        if (msg.action === 'play') room.prayer = null; // pressing play ends a prayer break (a live channel's heartbeats do not)
        room.state = { paused: !!msg.paused, time: num(msg.time, 0, TIME_MAX, 0), at, rate: num(msg.rate, RATE_MIN, RATE_MAX, 1) };
      }
        broadcast(room, { type: 'sync', action: msg.action, paused: room.state.paused, time: room.state.time, rate: room.state.rate, at: room.state.at, from: id }, id);
        break;
      case 'settings':
        if (!room || id !== room.hostId) return;
        room.guestControl = !!msg.guestControl;
        broadcast(room, settingsMsg(room));
        break;
      case 'prayer': { // host: prayer breaks at the adhan times of the host's city (the host's app computes them)
        if (!room || id !== room.hostId) return;
        const city = str(msg.city, 60);
        if (msg.phase === 'mode') {
          room.prayerMode = msg.on ? { city } : null;
          broadcast(room, settingsMsg(room));
          return;
        }
        if (msg.phase === 'end') { room.prayer = null; broadcast(room, { type: 'prayer', phase: 'end', from: id }, id); return; }
        if (!['soon', 'break'].includes(msg.phase) || !PRAYERS.includes(msg.name) || !Number.isFinite(msg.at)) return;
        const p = { phase: msg.phase, name: msg.name, at: msg.at, city, tz: str(msg.tz, 64) };
        if (p.phase === 'break') room.prayer = p;
        broadcast(room, { type: 'prayer', ...p, from: id }, id);
        break;
      }
      case 'password': // host: a password for new people ('' takes it off); those in the room see it to share it
        if (!room || id !== room.hostId) return;
        room.password = str(msg.password, 32).trim();
        broadcast(room, settingsMsg(room));
        break;
      case 'lock': // host: no new people (those in the room can still come back after a dropped connection)
        if (!room || id !== room.hostId) return;
        room.locked = !!msg.locked;
        broadcast(room, settingsMsg(room));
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
      case 'vote-open':
        if (!room || room.vote || !canControl(room, id)) return;
        room.vote = Vote.createRound();
        broadcastVote(room, id);
        break;
      case 'vote-cancel':
        if (!room || !room.vote || !canControl(room, id)) return;
        room.vote = null;
        broadcastVote(room, id, { cancelled: true });
        break;
      case 'suggest': {
        if (!room || !room.vote) return;
        const me = room.members.get(id);
        if (!me || me.web) return send(ws, { type: 'vote-error', code: 'bad' });
        const clean = cleanSource(msg.source);
        const owner = msg.owner === undefined ? id : str(msg.owner, 64);
        const ownerM = room.members.get(owner);
        if (!clean || !SUGGEST_KINDS.includes(clean.kind) || !ownerM || ownerM.web) return send(ws, { type: 'vote-error', code: 'bad' });
        // Someone else's app plays it only for an IPTV hit their app gave (with its private ref).
        if (owner !== id && (clean.kind !== 'iptv' || !str(msg.ref, 40))) return send(ws, { type: 'vote-error', code: 'bad' });
        const r = Vote.addSuggestion(room.vote, { by: id, owner, ref: str(msg.ref, 40), source: clean, at: Date.now() });
        if (!r.ok) return send(ws, { type: 'vote-error', code: r.code });
        broadcastVote(room, id);
        break;
      }
      case 'unsuggest': {
        if (!room || !room.vote) return;
        const s = room.vote.suggestions.find((x) => x.id === msg.id);
        if (!s || (s.by !== id && !canControl(room, id))) return;
        Vote.removeSuggestion(room.vote, s.id);
        broadcastVote(room, id);
        break;
      }
      case 'vote':
        if (!room || !room.vote) return;
        if (!Vote.castVote(room.vote, id, msg.id === null ? null : str(msg.id, 32))) return;
        broadcastVote(room, id);
        break;
      case 'vote-close': {
        if (!room || !room.vote || !canControl(room, id)) return;
        if (!room.vote.suggestions.length) { room.vote = null; broadcastVote(room, id, { cancelled: true }); break; } // nothing to pick: same as cancel
        const d = Vote.decide(room.vote, msg.pick ? str(msg.pick, 32) : undefined);
        if (d.tie) return send(ws, { type: 'vote-tie', ids: d.tie });
        const w = d.winner;
        room.vote = null;
        broadcastVote(room, id);
        let owner = w.owner;
        const pub = { id: w.id, by: w.by, owner, source: w.source };
        if (!room.members.has(owner)) {
          // Their app is gone. A web page anyone can open: the host starts it. An IPTV title only they could play: failed.
          if (w.source.kind !== 'web') { broadcast(room, { type: 'vote-result', suggestion: pub, owner, failed: true }); break; }
          owner = room.hostId; pub.owner = owner; pub.source = { ...w.source, ownerId: owner };
        }
        clearPending(room);
        const ref = owner === w.owner ? w.ref : '';
        if (w.source.kind === 'iptv' && !ref) { broadcast(room, { type: 'vote-result', suggestion: pub, owner, failed: true }); break; } // its app has nothing to find it by
        const pending = (room.pendingPlay = { owner, sid: w.id, source: pub.source, pub, ref, until: Date.now() + VOTE_PLAY_MS });
        const r = room; // this connection's room may be gone (left) when the window ends
        pending.timer = setTimeout(() => { if (r.pendingPlay === pending) failPending(r); }, VOTE_PLAY_MS);
        if (pending.timer.unref) pending.timer.unref();
        for (const [mid, m] of room.members) send(m.ws, voteResult(pending, mid === owner));
        break;
      }
      case 'vote-fail': // the winner's app could not start it: tell the room now, not when the window ends
        if (!room || room.pendingPlay?.owner !== id || room.pendingPlay.sid !== str(msg.id, 32)) return;
        failPending(room);
        break;
      case 'find': { // "Ask the room": the others' apps search their own IPTV catalogs
        if (!room) return;
        const q = str(msg.q, 80).trim();
        const n = Date.now();
        if (!q || n - lastFind < FIND_GAP_MS) return;
        lastFind = n;
        const fid = crypto.randomBytes(6).toString('hex');
        room.finds.set(id, { fid, at: n }); // replies count only for this, my latest search
        broadcast(room, { type: 'find', q, from: id, fid }, id);
        break;
      }
      case 'found': {
        if (!room || !Array.isArray(msg.hits)) return;
        const to = str(msg.to, 64);
        const target = room.members.get(to);
        const asked = room.finds.get(to);
        if (!target || to === id || !asked || asked.fid !== str(msg.fid, 32) || Date.now() - asked.at > FIND_TTL_MS) return;
        const hits = msg.hits.slice(0, 10).map((h) => {
          const source = h && cleanSource(h.source);
          return source && SUGGEST_KINDS.includes(source.kind) ? { ref: str(h.ref, 40), source } : null;
        }).filter(Boolean);
        send(target.ws, { type: 'found', fid: str(msg.fid, 32), from: id, hits });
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
    const gone = room.members.get(id);
    room.members.delete(id);
    room.finds.delete(id);
    // Their screen, file or relayed stream left with them: late joiners must not wait on it.
    if (room.source?.ownerId === id && (['screen', 'file'].includes(room.source.kind) || room.source.relayOnly)) { room.source = null; room.state = null; room.sourceControl = null; }
    const realLeave = intentional === true || kicked === true;
    if (realLeave) {
      if (room.sourceControl === id) room.sourceControl = null;
      if (room.vote && Vote.dropMember(room.vote, id) && room.members.size) broadcastVote(room);
    } else if (gone?.device) {
      // A dropped connection may come back on this device: keep their round entries a while, then let them go.
      const r = room, device = gone.device;
      const old = r.gone.get(device); if (old) clearTimeout(old.timer);
      if (r.gone.size >= BANNED_MAX) { const [k, v] = r.gone.entries().next().value; clearTimeout(v.timer); r.gone.delete(k); }
      const entry = { id, timer: setTimeout(() => {
        if (r.gone.get(device) !== entry) return;
        r.gone.delete(device);
        if (r.vote && Vote.dropMember(r.vote, id) && r.members.size) broadcastVote(r);
      }, VOTE_GONE_MS) };
      if (entry.timer.unref) entry.timer.unref();
      r.gone.set(device, entry);
    }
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

function canControl(room, id) { return id === room.hostId || room.guestControl || !!room.members.get(id)?.control || room.sourceControl === id; }
// Who sends heartbeats: the owner of a voted-in title while it plays (their app has the real player), else the host.
function syncLeader(room) { return room.sourceControl && room.members.has(room.sourceControl) ? room.sourceControl : room.hostId; }
const voteView = (room) => (room.vote ? Vote.publicState(room.vote) : null);
function broadcastVote(room, from, extra) { broadcast(room, { type: 'vote-state', vote: voteView(room), ...(from ? { from } : {}), ...extra }); }
/** The winner's start order: to everyone, and with the private ref only to its owner (when the owner suggested it from their own catalog). */
/** The owner also learns how long it has left to start it (ms), so it does not start a title the room has given up on. */
function voteResult(p, toOwner) { return { type: 'vote-result', suggestion: p.pub, owner: p.owner, ...(toOwner ? { ms: Math.max(0, p.until - Date.now()), ...(p.ref ? { ref: p.ref } : {}) } : {}) }; }
function failPending(room) { const p = room.pendingPlay; clearPending(room); broadcast(room, { type: 'vote-result', suggestion: p.pub, owner: p.owner, failed: true }); }
function clearPending(room) { if (room.pendingPlay) { clearTimeout(room.pendingPlay.timer); room.pendingPlay = null; } }
function setSourceControl(room, id) {
  if (room.sourceControl === id) return;
  room.sourceControl = id;
  broadcast(room, { type: 'members', members: memberList(room), hostId: room.hostId });
}
/** Same person on a new connection: their round entries, pending start and sync lead move with them. */
function remapVote(room, from, to) {
  if (room.vote) Vote.remapMember(room.vote, from, to);
  const p = room.pendingPlay;
  if (p?.owner === from) { p.owner = to; p.source = { ...p.source, ownerId: to }; p.pub = { ...p.pub, owner: to, source: p.source }; }
  if (room.sourceControl === from) room.sourceControl = to;
}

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
