// Room server: rooms, sync, clock, TURN credentials and the host's room controls.
// Starts the real server/server.js on a free port per suite. Run: npm test
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const net = require('node:net');
const path = require('node:path');
const WebSocket = require('ws');

const SERVER = path.join(__dirname, '..', 'server', 'server.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
}

/** Start the server with extra env; resolves once it listens. */
async function startServer(env = {}) {
  const port = await freePort();
  const clean = { CF_TURN_KEY_ID: '', CF_TURN_API_TOKEN: '', TURN_URLS: '', TURN_SECRET: '' };
  const proc = spawn(process.execPath, [SERVER], { env: { ...process.env, ...clean, ...env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  proc.stderr.on('data', (d) => (err += d));
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    proc.on('exit', (c) => reject(new Error('server exited ' + c + ' ' + err)));
  });
  return { port, proc, stderr: () => err, stop: () => proc.kill() };
}

/** A test client. `ip` fakes the visitor address (the server trusts cf-connecting-ip, as behind Cloudflare). */
function client(port, ip = '10.0.0.' + (1 + Math.floor(Math.random() * 250))) {
  const ws = new WebSocket('ws://127.0.0.1:' + port, { headers: { 'cf-connecting-ip': ip } });
  const q = [];
  let closed = false;
  ws.on('message', (m) => q.push(JSON.parse(m)));
  ws.on('close', () => (closed = true));
  ws.on('error', () => {});
  const next = async (type, ms = 3000) => {
    for (let i = 0; i < ms / 20; i++) { const k = q.findIndex((x) => x.type === type); if (k >= 0) return q.splice(k, 1)[0]; await wait(20); }
    return null;
  };
  // Nothing of this type arrives from now on (older ones still queued do not count).
  const none = async (type, ms = 250) => { q.splice(0, q.length, ...q.filter((x) => x.type !== type)); await wait(ms); return !q.some((x) => x.type === type); };
  return { ws, q, next, none, ip, get closed() { return closed; }, send: (o) => ws.send(JSON.stringify(o)), close: () => ws.close() };
}

async function hello(c) { const h = await c.next('hello'); assert.ok(h, 'hello'); return h; }
async function create(port, name = 'Host', extra = {}) {
  const c = client(port); const h = await hello(c);
  c.send({ type: 'create', name, ...extra }); const j = await c.next('joined');
  return Object.assign(c, { id: h.id, token: h.token, code: j.code });
}
async function join(port, code, name = 'Guest', extra = {}, ip) {
  const c = client(port, ip); const h = await hello(c);
  c.send({ type: 'join', code, name, ...extra });
  const r = await Promise.race([c.next('joined'), c.next('error')]);
  return Object.assign(c, { id: h.id, token: h.token, result: r });
}

describe('rooms and sync', () => {
  let srv;
  before(async () => { srv = await startServer({ TURN_URLS: 'turn:t.example.com:3478,turns:t.example.com:5349', TURN_SECRET: 's3cret' }); });
  after(() => srv.stop());

  test('hello announces features', async () => {
    const c = client(srv.port); const h = await hello(c);
    for (const f of ['voice', 'voice-msg', 'ping', 'resume', 'clock', 'ice', 'kick', 'lock', 'grant', 'promote']) assert.ok(h.features.includes(f), f);
    assert.ok(h.id && h.token);
    c.close();
  });

  test('pong echoes t with server time; old ping still answered', async () => {
    const c = client(srv.port); await hello(c);
    const t0 = Date.now(); c.send({ type: 'ping', t: t0 });
    const p = await c.next('pong'); assert.equal(p.t, t0); assert.ok(Number.isFinite(p.now));
    c.send({ type: 'ping' }); const p2 = await c.next('pong'); assert.equal(p2.t, undefined);
    c.close();
  });

  test('create, join, members, wrong code', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    assert.equal(b.result.type, 'joined');
    assert.equal(b.result.hostId, a.id);
    assert.equal(b.result.members.length, 2);
    const m = await a.next('members'); assert.equal(m.joined.name, 'B');
    const c = await join(srv.port, 'ZZZZZZ', 'C');
    assert.equal(c.result.type, 'error'); assert.equal(c.result.code, 'not-found'); assert.equal(c.result.message, 'Room not found');
    a.close(); b.close(); c.close();
  });

  test('TURN credentials only for room members, coturn HMAC valid for ~24 h', async () => {
    const c = client(srv.port); await hello(c);
    c.send({ type: 'ice' }); assert.ok(await c.none('ice', 300), 'no TURN before joining');
    c.send({ type: 'create', name: 'A' }); await c.next('joined');
    c.send({ type: 'ice' }); const ice = await c.next('ice');
    const s = ice.iceServers[0];
    assert.equal(s.urls.length, 2);
    assert.equal(s.credential, crypto.createHmac('sha1', 's3cret').update(s.username).digest('base64'));
    assert.ok(Number(s.username.split(':')[0]) > Date.now() / 1000 + 23 * 3600);
    c.close();
  });

  test('sync: sender stamp used when fresh, stale or bad stamps replaced; guest heartbeat refused', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    const sent = Date.now() - 1200;
    a.send({ type: 'sync', action: 'heartbeat', paused: false, time: 100, rate: 1, at: sent });
    assert.equal((await b.next('sync')).at, sent);
    a.send({ type: 'sync', action: 'heartbeat', paused: false, time: 100, rate: 1, at: Date.now() - 60000 });
    assert.ok(Math.abs((await b.next('sync')).at - Date.now()) < 500);
    a.send({ type: 'sync', action: 'heartbeat', paused: false, time: 100, rate: 1, at: 'x' });
    assert.ok(Math.abs((await b.next('sync')).at - Date.now()) < 500);
    a.send({ type: 'sync', action: 'play', paused: false, time: 1e9, rate: 99 });
    const s = await b.next('sync'); assert.equal(s.time, 1e6); assert.equal(s.rate, 4);
    b.send({ type: 'sync', action: 'heartbeat', paused: false, time: 5, at: Date.now() });
    assert.ok(await a.none('sync'), 'guest heartbeat refused');
    b.send({ type: 'sync', action: 'pause', paused: true, time: 5 });
    assert.ok(await a.none('sync'), 'guest without control refused');
    a.close(); b.close();
  });

  test('resume with token keeps host; same device takes over a ghost', async () => {
    const a = await create(srv.port, 'A', { device: 'dev-a' });
    const b = await join(srv.port, a.code, 'B', { device: 'dev-b' });
    await a.next('members');
    // A comes back on a new connection with its resume token.
    const a2 = await join(srv.port, a.code, 'A', { resume: { id: a.id, token: a.token } });
    assert.equal(a2.result.type, 'joined'); assert.equal(a2.result.resumed, true); assert.equal(a2.result.hostId, a2.id);
    const m = await b.next('members'); assert.deepEqual(m.resumed, { from: a.id, to: a2.id });
    // B's ghost: same device, no token.
    const b2 = await join(srv.port, a.code, 'B', { device: 'dev-b' });
    assert.equal(b2.result.resumed, true); assert.equal(b2.result.members.length, 2);
    a2.close(); b2.close(); a.close(); b.close();
  });

  test('chat relayed to all, flood dropped; bad source refused', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    a.send({ type: 'chat', text: 'hi' });
    assert.equal((await b.next('chat')).text, 'hi');
    assert.equal((await a.next('chat')).text, 'hi');
    for (let i = 0; i < 12; i++) a.send({ type: 'chat', text: 'x' + i });
    await wait(300); assert.equal(b.q.filter((x) => x.type === 'chat').length, 7); // 8 per 5 s, 'hi' was the first
    a.send({ type: 'source', source: { kind: 'web', url: 'javascript:alert(1)' } });
    assert.ok(await b.none('source'));
    a.send({ type: 'source', source: { kind: 'web', url: 'https://example.com/v', title: 'T' } });
    assert.equal((await b.next('source')).source.url, 'https://example.com/v');
    a.close(); b.close();
  });
});

describe('host room controls', () => {
  let srv;
  before(async () => { srv = await startServer({ ROOM_MAX: '3' }); });
  after(() => srv.stop());

  test('kick: member removed, told why, cannot come back with token or device', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B', { device: 'dev-kicked' });
    const c = await join(srv.port, a.code, 'C');
    await a.next('members'); await a.next('members');
    b.send({ type: 'kick', id: c.id }); // a guest cannot kick
    assert.ok(await c.none('kicked'));
    a.send({ type: 'kick', id: a.id }); // nor the host itself
    assert.ok(await a.none('kicked'));
    a.send({ type: 'kick', id: b.id });
    assert.ok(await b.next('kicked'));
    const m = await c.next('members'); assert.equal(m.left, b.id); assert.equal(m.kicked, true); assert.equal(m.members.length, 2);
    await wait(100); assert.ok(b.closed, 'kicked connection closed');
    const back = await join(srv.port, a.code, 'B', { resume: { id: b.id, token: b.token } });
    assert.equal(back.result.code, 'kicked');
    const back2 = await join(srv.port, a.code, 'B', { device: 'dev-kicked' });
    assert.equal(back2.result.code, 'kicked');
    a.close(); c.close(); back.close(); back2.close();
  });

  test('lock: no new people, members can still resume, unlock opens again', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    b.send({ type: 'lock', locked: true }); // guest cannot lock
    assert.ok(await a.none('settings'));
    a.send({ type: 'lock', locked: true });
    const s = await b.next('settings'); assert.equal(s.locked, true); assert.equal(s.guestControl, false);
    const c = await join(srv.port, a.code, 'C');
    assert.equal(c.result.code, 'locked');
    const b2 = await join(srv.port, a.code, 'B', { resume: { id: b.id, token: b.token } });
    assert.equal(b2.result.type, 'joined'); assert.equal(b2.result.locked, true);
    a.send({ type: 'settings', guestControl: true }); // guest-control change keeps the lock
    assert.equal((await b2.next('settings')).locked, true);
    a.send({ type: 'lock', locked: false });
    await b2.next('settings');
    const d = await join(srv.port, a.code, 'D');
    assert.equal(d.result.type, 'joined');
    for (const x of [a, b, b2, c, d]) x.close();
  });

  test('room cap: refused when full', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    const c = await join(srv.port, a.code, 'C');
    const d = await join(srv.port, a.code, 'D');
    assert.equal(c.result.type, 'joined');
    assert.equal(d.result.code, 'full');
    for (const x of [a, b, c, d]) x.close();
  });

  test('grant: one guest gets control, others do not; host can take it back', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    const c = await join(srv.port, a.code, 'C');
    await a.next('members'); await a.next('members'); await b.next('members');
    c.send({ type: 'grant', id: b.id, control: true }); // only the host grants
    assert.ok(await b.none('members'));
    a.send({ type: 'grant', id: b.id, control: true });
    const m = await c.next('members');
    assert.deepEqual(m.granted, { id: b.id, control: true });
    assert.equal(m.members.find((x) => x.id === b.id).control, true);
    b.send({ type: 'sync', action: 'pause', paused: true, time: 3 });
    assert.equal((await c.next('sync')).from, b.id);
    b.send({ type: 'source', source: { kind: 'web', url: 'https://example.com/b' } });
    assert.equal((await c.next('source')).from, b.id);
    c.send({ type: 'sync', action: 'play', paused: false, time: 3 });
    assert.ok(await a.none('sync'), 'ungranted guest still refused');
    b.send({ type: 'sync', action: 'heartbeat', paused: false, time: 3 });
    assert.ok(await a.none('sync'), 'heartbeat stays host-only');
    // Control survives a dropped connection.
    const b2 = await join(srv.port, a.code, 'B', { resume: { id: b.id, token: b.token } });
    assert.equal(b2.result.members.find((x) => x.id === b2.id).control, true);
    a.send({ type: 'grant', id: b2.id, control: false });
    await c.next('members'); await c.next('members');
    b2.send({ type: 'sync', action: 'play', paused: false, time: 3 });
    assert.ok(await c.none('sync'), 'control taken back');
    for (const x of [a, b, b2, c]) x.close();
  });

  test('promote: host hands the room over', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    await a.next('members');
    b.send({ type: 'promote', id: b.id });
    assert.ok(await a.none('members'), 'guest cannot promote');
    a.send({ type: 'promote', id: b.id });
    const m = await b.next('members');
    assert.equal(m.hostId, b.id); assert.deepEqual(m.promoted, { from: a.id, to: b.id });
    assert.equal(m.members.find((x) => x.id === b.id).host, true);
    a.send({ type: 'lock', locked: true });
    assert.ok(await b.none('settings'), 'old host lost host tools');
    b.send({ type: 'sync', action: 'heartbeat', paused: false, time: 9 });
    assert.equal((await a.next('sync')).time, 9);
    b.send({ type: 'kick', id: a.id });
    assert.ok(await a.next('kicked'));
    b.close();
  });
});

describe('abuse limits', () => {
  let srv;
  before(async () => { srv = await startServer({ MAX_CONNECTIONS_PER_IP: '5', MAX_CONNECTIONS: '12' }); });
  after(() => srv.stop());

  test('join attempts per address are rate limited across connections', async () => {
    const ip = '203.0.113.7';
    const host = await create(srv.port, 'H');
    const results = [];
    for (let i = 0; i < 22; i++) {
      const c = await join(srv.port, 'AAAA' + String(i).padStart(2, '0'), 'X', {}, ip);
      results.push(c.result.code); c.close(); await wait(10);
    }
    assert.equal(results.filter((r) => r === 'not-found').length, 20);
    assert.equal(results.at(-1), 'rate');
    // The right code is refused too from that address for now...
    const late = await join(srv.port, host.code, 'X', {}, ip);
    assert.equal(late.result.code, 'rate');
    // ...but another address joins fine.
    const other = await join(srv.port, host.code, 'Y', {}, '198.51.100.9');
    assert.equal(other.result.type, 'joined');
    // A member's resume is never rate limited.
    const res = await join(srv.port, host.code, 'Y', { resume: { id: other.id, token: other.token } }, ip);
    assert.equal(res.result.type, 'joined');
    for (const x of [host, late, other, res]) x.close();
  });

  test('connections per address and in total are capped', async () => {
    const ip = '192.0.2.50';
    const mine = [];
    for (let i = 0; i < 5; i++) { const c = client(srv.port, ip); await hello(c); mine.push(c); }
    const extra = client(srv.port, ip);
    const e = await extra.next('error'); assert.equal(e.code, 'busy');
    await wait(100); assert.ok(extra.closed);
    // Total cap (12): fill up from other addresses.
    const others = [];
    for (let i = 0; i < 7; i++) { const c = client(srv.port, '192.0.2.' + (60 + i)); await hello(c); others.push(c); }
    const over = client(srv.port, '192.0.2.99');
    assert.equal((await over.next('error')).code, 'busy');
    // Closing frees a place.
    mine[0].close(); await wait(150);
    const again = client(srv.port, ip); assert.ok(await again.next('hello'));
    for (const x of [...mine, ...others, again]) x.close();
  });
});

describe('TURN setups', () => {
  test('no TURN configured: empty list', async () => {
    const srv = await startServer();
    const c = await create(srv.port);
    c.send({ type: 'ice' }); const ice = await c.next('ice');
    assert.deepEqual(ice.iceServers, []);
    c.close(); srv.stop();
  });
  test('Cloudflare error handled', async () => {
    const srv = await startServer({ CF_TURN_KEY_ID: 'bogus', CF_TURN_API_TOKEN: 'bogus' });
    const c = await create(srv.port);
    c.send({ type: 'ice' }); const ice = await c.next('ice', 10000);
    assert.deepEqual(ice.iceServers, []);
    assert.match(srv.stderr(), /TURN credentials/);
    c.close(); srv.stop();
  });
});
