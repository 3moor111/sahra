// WatchTogether room server: rooms, playback sync, chat and WebRTC signaling.
// Run: node server/server.js   (PORT env var, default 8787)
const http = require('http');
const { WebSocketServer } = require('ws');
const crypto = require('crypto');

const PORT = process.env.PORT || 8787;
const rooms = new Map(); // code -> { code, hostId, members: Map(id -> {ws,name}), source, state }

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain' });
  res.end(`WatchTogether server OK - ${rooms.size} room(s)\n`);
});
const wss = new WebSocketServer({ server, maxPayload: 256 * 1024 });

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
const memberList = (room) => [...room.members].map(([id, m]) => ({ id, name: m.name, color: m.color, host: id === room.hostId }));

wss.on('connection', (ws) => {
  const id = newId();
  let room = null;
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));
  send(ws, { type: 'hello', id, now: Date.now() });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const name = String(msg.name || 'Guest').slice(0, 32);
    const color = /^#[0-9a-f]{6}$/i.test(msg.color || '') ? msg.color : '#B3261E';

    switch (msg.type) {
      case 'create': {
        if (room) return;
        const code = newCode();
        room = { code, hostId: id, members: new Map(), source: null, state: null, guestControl: true };
        rooms.set(code, room);
        room.members.set(id, { ws, name, color });
        send(ws, { type: 'joined', code, you: id, hostId: id, members: memberList(room), source: null, state: null, guestControl: true });
        break;
      }
      case 'join': {
        if (room) return;
        const r = rooms.get(String(msg.code || '').toUpperCase());
        if (!r) return send(ws, { type: 'error', message: 'Room not found' });
        room = r;
        room.members.set(id, { ws, name, color });
        send(ws, { type: 'joined', code: room.code, you: id, hostId: room.hostId, members: memberList(room), source: room.source, state: room.state, guestControl: room.guestControl });
        broadcast(room, { type: 'members', members: memberList(room), joined: { id, name, color } }, id);
        break;
      }
      case 'source': // host (or allowed guest) sets what the room watches
        if (!room || !canControl(room, id)) return;
        room.source = msg.source || null;
        room.state = null;
        broadcast(room, { type: 'source', source: room.source, from: id }, id);
        break;
      case 'sync': // play / pause / seek / heartbeat
        if (!room) return;
        if (msg.action !== 'heartbeat' && !canControl(room, id)) return;
        if (msg.action === 'heartbeat' && id !== room.hostId) return;
        room.state = { paused: !!msg.paused, time: Number(msg.time) || 0, at: Date.now(), rate: Number(msg.rate) || 1 };
        broadcast(room, { type: 'sync', action: msg.action, paused: room.state.paused, time: room.state.time, rate: room.state.rate, at: room.state.at, from: id }, id);
        break;
      case 'settings':
        if (!room || id !== room.hostId) return;
        room.guestControl = !!msg.guestControl;
        broadcast(room, { type: 'settings', guestControl: room.guestControl });
        break;
      case 'chat':
        if (!room) return;
        broadcast(room, { type: 'chat', from: id, name: room.members.get(id)?.name, text: String(msg.text || '').slice(0, 1000), at: Date.now() });
        break;
      case 'signal': { // WebRTC offer/answer/ice, or relay requests, addressed to one peer
        if (!room) return;
        const target = room.members.get(msg.to);
        if (target) send(target.ws, { type: 'signal', from: id, data: msg.data });
        break;
      }
      case 'leave':
        leave();
        break;
    }
  });

  function leave() {
    if (!room) return;
    room.members.delete(id);
    if (room.members.size === 0) rooms.delete(room.code);
    else {
      if (room.hostId === id) room.hostId = room.members.keys().next().value; // hand host to next member
      broadcast(room, { type: 'members', members: memberList(room), left: id, hostId: room.hostId });
    }
    room = null;
  }
  ws.on('close', leave);
});

function canControl(room, id) { return id === room.hostId || room.guestControl; }

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

server.listen(PORT, () => console.log(`WatchTogether server listening on :${PORT}`));
