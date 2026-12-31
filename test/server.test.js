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

  test('password: needed for new people, wrong one refused, resume needs none, host can change or remove it', async () => {
    const a = await create(srv.port, 'A', { password: 'ful 1' });
    const b = await join(srv.port, a.code, 'B');
    assert.equal(b.result.code, 'password');
    const c = await join(srv.port, a.code, 'C', { password: 'nope' });
    assert.equal(c.result.code, 'wrong-password');
    const d = await join(srv.port, a.code, 'D', { password: 'ful 1' });
    assert.equal(d.result.type, 'joined'); assert.equal(d.result.password, 'ful 1');
    d.send({ type: 'password', password: 'x' }); // guest cannot change it
    assert.ok(await a.none('settings'));
    const d2 = await join(srv.port, a.code, 'D', { resume: { id: d.id, token: d.token } });
    assert.equal(d2.result.type, 'joined');
    a.send({ type: 'password', password: 'new' });
    assert.equal((await d2.next('settings')).password, 'new');
    const e = await join(srv.port, a.code, 'E', { password: 'ful 1' });
    assert.equal(e.result.code, 'wrong-password');
    a.send({ type: 'password', password: '' });
    assert.equal((await d2.next('settings')).password, '');
    const f = await join(srv.port, a.code, 'F');
    assert.equal(f.result.type, 'joined');
    for (const x of [a, b, c, d, d2, e, f]) x.close();
  });

  test('Android app links: the room server lists the Sahra app', async () => {
    const r = await fetch(`http://127.0.0.1:${srv.port}/.well-known/assetlinks.json`);
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j[0].target.package_name, 'app.sahra.watchtogether');
    assert.match(j[0].target.sha256_cert_fingerprints[0], /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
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

describe('prayer breaks', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(() => srv.stop());
  const brk = { type: 'prayer', phase: 'break', name: 'maghrib', at: 1764950100000, city: 'Cairo', tz: 'Africa/Cairo' };

  test("announced; only the host's are relayed; late joiners see an active break", async () => {
    const a = await create(srv.port, 'A');
    assert.ok((await hello(client(srv.port))).features.includes('prayer'));
    const b = await join(srv.port, a.code, 'B');
    await a.next('members');
    b.send({ ...brk }); // a guest cannot call a break
    assert.ok(await a.none('prayer'));
    a.send({ type: 'prayer', phase: 'break', name: 'lunch', at: 1 }); // unknown prayer
    assert.ok(await b.none('prayer'));
    a.send({ ...brk, city: 'x'.repeat(200) });
    const p = await b.next('prayer');
    assert.equal(p.phase, 'break'); assert.equal(p.name, 'maghrib'); assert.equal(p.at, brk.at); assert.equal(p.tz, 'Africa/Cairo'); assert.equal(p.city.length, 60); assert.equal(p.from, a.id);
    const c = await join(srv.port, a.code, 'C');
    assert.equal(c.result.prayer.name, 'maghrib');
    // A heads-up is relayed but not remembered as a break.
    a.send({ type: 'prayer', phase: 'soon', name: 'isha', at: 2 });
    assert.equal((await c.next('prayer')).phase, 'soon');
    a.close(); b.close(); c.close();
  });

  test('play, end or a new source closes the break', async () => {
    const a = await create(srv.port, 'A');
    a.send({ ...brk }); await wait(80);
    a.send({ type: 'sync', action: 'pause', paused: true, time: 5 }); await wait(50);
    assert.ok((await join(srv.port, a.code, 'B')).result.prayer, 'a pause keeps it');
    a.send({ type: 'sync', action: 'play', paused: false, time: 5 }); await wait(80);
    assert.equal((await join(srv.port, a.code, 'C')).result.prayer, null);
    a.send({ ...brk }); await wait(50);
    a.send({ type: 'prayer', phase: 'end' }); await wait(80);
    assert.equal((await join(srv.port, a.code, 'D')).result.prayer, null);
    a.send({ ...brk }); await wait(50);
    a.send({ type: 'source', source: { kind: 'web', url: 'https://example.com/x' } }); await wait(80);
    assert.equal((await join(srv.port, a.code, 'E')).result.prayer, null);
    a.close();
  });

  test('host turns prayer breaks on and off for the room', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    assert.equal(b.result.prayerMode, null);
    b.send({ type: 'prayer', phase: 'mode', on: true, city: 'Hack' });
    assert.ok(await a.none('settings'));
    a.send({ type: 'prayer', phase: 'mode', on: true, city: 'Cairo' });
    assert.deepEqual((await b.next('settings')).prayerMode, { city: 'Cairo' });
    assert.deepEqual((await join(srv.port, a.code, 'C')).result.prayerMode, { city: 'Cairo' });
    a.send({ type: 'settings', guestControl: true });
    assert.deepEqual((await b.next('settings')).prayerMode, { city: 'Cairo' }, 'other settings keep it');
    a.send({ type: 'prayer', phase: 'mode', on: false });
    assert.equal((await b.next('settings')).prayerMode, null);
    a.close(); b.close();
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

describe('watch vote', () => {
  let srv;
  before(async () => { srv = await startServer({ VOTE_PLAY_MS: '300' }); });
  after(() => srv.stop());

  /** The newest message of a type after a short wait (drops older ones of that type). */
  const latest = async (c, type, ms = 150) => {
    await wait(ms);
    let x = null;
    for (let k = c.q.findIndex((m) => m.type === type); k >= 0; k = c.q.findIndex((m) => m.type === type)) x = c.q.splice(k, 1)[0];
    return x;
  };
  const yt = (id) => ({ kind: 'web', url: 'https://www.youtube.com/watch?v=' + id, yt: id, title: 'YT ' + id });
  const tv = (streamId) => ({ kind: 'iptv', title: 'Movie ' + streamId, host: 'tv.example.com', streamType: 'movies', streamId: String(streamId), ext: 'mp4' });

  test('hello announces vote', async () => {
    const c = client(srv.port); const h = await hello(c);
    assert.ok(h.features.includes('vote'));
    c.close();
  });

  test('open/close need control; guest suggests and votes; late joiner sees the round', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    b.send({ type: 'vote-open' });
    assert.ok(await a.none('vote-state'), 'guest cannot open');
    a.send({ type: 'vote-open' });
    assert.ok((await b.next('vote-state')).vote);
    b.send({ type: 'suggest', source: yt('abc'), ref: 'r1' });
    const st = await latest(a, 'vote-state');
    assert.equal(st.vote.suggestions.length, 1);
    assert.equal(st.vote.suggestions[0].by, b.id);
    assert.ok(!JSON.stringify(st).includes('r1'), 'ref stays private');
    b.send({ type: 'vote', id: st.vote.suggestions[0].id });
    assert.deepEqual((await latest(a, 'vote-state')).vote.suggestions[0].votes, [b.id]);
    const c = await join(srv.port, a.code, 'C');
    assert.equal(c.result.vote.suggestions.length, 1);
    for (const x of [a, b, c]) x.close();
  });

  test('duplicates and the per-person limit are refused', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    a.send({ type: 'vote-open' }); await b.next('vote-state');
    a.send({ type: 'suggest', source: yt('dup'), ref: 'x' }); await b.next('vote-state');
    b.send({ type: 'suggest', source: yt('dup'), ref: 'y' });
    assert.equal((await b.next('vote-error')).code, 'duplicate');
    for (const id of ['1', '2', '3']) b.send({ type: 'suggest', source: yt('b' + id), ref: id });
    b.send({ type: 'suggest', source: yt('b4'), ref: '4' });
    assert.equal((await b.next('vote-error')).code, 'limit-person');
    for (const x of [a, b]) x.close();
  });

  test('a browser guest cannot suggest but can vote', async () => {
    const a = await create(srv.port, 'A');
    const w = await join(srv.port, a.code, 'W', { web: true });
    a.send({ type: 'vote-open' }); await w.next('vote-state');
    a.send({ type: 'suggest', source: yt('a1'), ref: 'x' });
    const sid = (await w.next('vote-state')).vote.suggestions[0].id;
    w.send({ type: 'suggest', source: yt('w1'), ref: 'y' });
    assert.ok(await a.none('vote-state'), 'web suggestion ignored');
    w.send({ type: 'vote', id: sid });
    assert.deepEqual((await latest(a, 'vote-state')).vote.suggestions[0].votes, [w.id]);
    for (const x of [a, w]) x.close();
  });

  test('a tie asks the closer; the host can pick any suggestion', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    a.send({ type: 'vote-open' });
    a.send({ type: 'suggest', source: yt('t1'), ref: 'x' });
    b.send({ type: 'suggest', source: yt('t2'), ref: 'y' });
    const st = await latest(a, 'vote-state');
    const [s1, s2] = st.vote.suggestions.map((s) => s.id);
    a.send({ type: 'vote', id: s1 }); b.send({ type: 'vote', id: s2 }); await wait(100);
    a.send({ type: 'vote-close' });
    assert.deepEqual((await a.next('vote-tie')).ids.sort(), [s1, s2].sort());
    assert.ok(await b.none('vote-result'), 'round stays open');
    a.send({ type: 'vote-close', pick: s2 });
    const r = await b.next('vote-result');
    assert.equal(r.suggestion.id, s2); assert.equal(r.owner, b.id); assert.equal(r.ref, 'y', 'owner gets its ref');
    const ra = await a.next('vote-result'); assert.equal(ra.ref, undefined, 'others do not');
    assert.equal((await latest(a, 'vote-state')).vote, null);
    for (const x of [a, b]) x.close();
  });

  test("the winner's owner starts only the winner, gets control and leads sync until the source changes", async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    const c = await join(srv.port, a.code, 'C');
    a.send({ type: 'vote-open' });
    b.send({ type: 'suggest', source: tv(9), ref: 'r9' });
    await latest(a, 'vote-state');
    a.send({ type: 'vote-close' });
    await b.next('vote-result');
    b.send({ type: 'source', source: { ...tv(10), ownerId: b.id } });
    assert.ok(await a.none('source'), 'a different title is refused');
    b.send({ type: 'source', source: { ...tv(9), ownerId: b.id } });
    assert.equal((await a.next('source')).from, b.id);
    const m = await latest(c, 'members');
    assert.equal(m.members.find((x) => x.id === b.id).leader, true);
    b.send({ type: 'sync', action: 'pause', paused: true, time: 4 });
    assert.equal((await c.next('sync')).from, b.id);
    b.send({ type: 'sync', action: 'heartbeat', paused: true, time: 4 });
    assert.equal((await c.next('sync')).action, 'heartbeat');
    a.send({ type: 'sync', action: 'play', paused: false, time: 4 });
    assert.equal((await c.next('sync')).from, a.id, 'host keeps control');
    a.send({ type: 'sync', action: 'heartbeat', paused: false, time: 4 });
    assert.ok(await c.none('sync'), 'host heartbeat ignored while the owner leads');
    a.send({ type: 'source', source: yt('new') });
    await c.next('source');
    const m2 = await latest(c, 'members');
    assert.ok(!m2.members.find((x) => x.id === b.id).leader, 'leader cleared');
    b.send({ type: 'sync', action: 'pause', paused: true, time: 1 });
    assert.ok(await c.none('sync'), 'control ended');
    for (const x of [a, b, c]) x.close();
  });

  test('the start window expires: everyone is told', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    a.send({ type: 'vote-open' });
    b.send({ type: 'suggest', source: tv(1), ref: 'r' });
    await latest(a, 'vote-state');
    a.send({ type: 'vote-close' });
    assert.ok(!(await a.next('vote-result')).failed);
    const f = await a.next('vote-result', 1500);
    assert.equal(f.failed, true);
    b.send({ type: 'source', source: { ...tv(1), ownerId: b.id } });
    assert.ok(await a.none('source'), 'too late');
    for (const x of [a, b]) x.close();
  });

  test('the host changing the source cancels the pending start', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    a.send({ type: 'vote-open' });
    b.send({ type: 'suggest', source: yt('w'), ref: 'r' });
    await latest(a, 'vote-state');
    a.send({ type: 'vote-close' });
    await b.next('vote-result');
    a.send({ type: 'source', source: yt('other') });
    await b.next('source');
    b.send({ type: 'source', source: { ...yt('w'), ownerId: b.id } });
    assert.ok(await a.none('source'));
    for (const x of [a, b]) x.close();
  });

  test('a real leave drops IPTV suggestions; a dropped connection keeps them and they follow the person back', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B', { device: 'dev-b' });
    const c = await join(srv.port, a.code, 'C');
    a.send({ type: 'vote-open' });
    c.send({ type: 'suggest', source: tv(5), ref: 'r' });
    b.send({ type: 'suggest', source: yt('bw'), ref: 'r' });
    const sid = (await latest(a, 'vote-state')).vote.suggestions.find((s) => s.by === b.id).id;
    b.send({ type: 'vote', id: sid });
    await latest(a, 'vote-state');
    c.send({ type: 'leave' });
    assert.equal((await latest(a, 'vote-state')).vote.suggestions.length, 1, "C's IPTV title went with C");
    b.close();
    await wait(150);
    assert.equal((await latest(a, 'vote-state')), null, 'a dropped connection changes nothing');
    const b2 = await join(srv.port, a.code, 'B', { device: 'dev-b' });
    const st = await latest(a, 'vote-state');
    const s = st.vote.suggestions[0];
    assert.equal(s.by, b2.id); assert.deepEqual(s.votes, [b2.id]);
    for (const x of [a, b2]) x.close();
  });

  test('a new host can close the round after the host leaves', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    a.send({ type: 'vote-open' });
    b.send({ type: 'suggest', source: yt('n'), ref: 'r' });
    await latest(b, 'vote-state');
    a.send({ type: 'leave' });
    await b.next('members');
    b.send({ type: 'vote-close' });
    assert.ok(await b.next('vote-result'));
    for (const x of [a, b]) x.close();
  });

  test('find goes to the others, rate limited; found goes only to the asker', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    const c = await join(srv.port, a.code, 'C');
    a.send({ type: 'find', q: 'matrix' });
    const f = await b.next('find');
    assert.equal(f.q, 'matrix'); assert.equal(f.from, a.id); assert.ok(f.fid);
    assert.ok(await c.next('find'));
    assert.ok(await a.none('find', 100), 'not back to the asker');
    a.send({ type: 'find', q: 'again' });
    assert.ok(await b.none('find'), 'second find within 3 s dropped');
    b.send({ type: 'found', fid: f.fid, to: a.id, hits: [{ ref: 'h1', source: { ...tv(7), password: 'leak', url: 'http://x/y' } }, { ref: 'bad', source: { kind: 'nope' } }] });
    const got = await a.next('found');
    assert.equal(got.from, b.id); assert.equal(got.hits.length, 1);
    assert.equal(got.hits[0].source.password, undefined); assert.equal(got.hits[0].source.url, undefined);
    assert.ok(await c.none('found'));
    for (const x of [a, b, c]) x.close();
  });
});

describe('watch vote: reconnects and limits', () => {
  let srv;
  before(async () => { srv = await startServer({ VOTE_PLAY_MS: '1500', VOTE_GONE_MS: '400' }); });
  after(() => srv.stop());
  const latest = async (c, type, ms = 150) => { await wait(ms); let x = null; for (let k = c.q.findIndex((m) => m.type === type); k >= 0; k = c.q.findIndex((m) => m.type === type)) x = c.q.splice(k, 1)[0]; return x; };
  const tv = (streamId) => ({ kind: 'iptv', title: 'Movie ' + streamId, host: 'tv.example.com', streamType: 'movies', streamId: String(streamId), ext: 'mp4' });

  test('an owner who drops after the result gets it again on return, with its ref', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B', { device: 'dev-own' });
    a.send({ type: 'vote-open' });
    b.send({ type: 'suggest', source: tv(3), ref: 'r3' });
    await latest(a, 'vote-state');
    a.send({ type: 'vote-close' });
    assert.equal((await b.next('vote-result')).ref, 'r3');
    b.close(); await wait(100);
    const b2 = await join(srv.port, a.code, 'B', { device: 'dev-own' });
    const again = await b2.next('vote-result');
    assert.equal(again.ref, 'r3'); assert.equal(again.owner, b2.id); assert.equal(again.suggestion.source.ownerId, b2.id);
    b2.send({ type: 'source', source: { ...tv(3), ownerId: b2.id } });
    assert.equal((await a.next('source')).from, b2.id);
    for (const x of [a, b2]) x.close();
  });

  test('someone who dropped and never came back loses their vote and IPTV titles after a while', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B', { device: 'dev-gone' });
    a.send({ type: 'vote-open' });
    b.send({ type: 'suggest', source: tv(4), ref: 'r' });
    a.send({ type: 'suggest', source: { kind: 'web', url: 'https://x.example/a', title: 'A' }, ref: '' });
    const st = await latest(a, 'vote-state');
    b.send({ type: 'vote', id: st.vote.suggestions[1].id });
    await latest(a, 'vote-state');
    b.close();
    const after = await latest(a, 'vote-state', 900);
    assert.equal(after.vote.suggestions.length, 1);
    assert.deepEqual(after.vote.suggestions[0].votes, []);
    a.close();
  });

  test('a foreign owner only for an IPTV hit with a ref', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    a.send({ type: 'vote-open' }); await b.next('vote-state');
    a.send({ type: 'suggest', source: { kind: 'web', url: 'https://x.example/b', title: 'B' }, ref: 'r1', owner: b.id });
    assert.equal((await a.next('vote-error')).code, 'bad');
    a.send({ type: 'suggest', source: tv(8), ref: '', owner: b.id });
    assert.equal((await a.next('vote-error')).code, 'bad');
    a.send({ type: 'suggest', source: tv(8), ref: 'h1', owner: b.id });
    assert.equal((await latest(b, 'vote-state')).vote.suggestions[0].owner, b.id);
    for (const x of [a, b]) x.close();
  });

  test('an IPTV winner its app cannot find fails at once: no ref, or the owner says so', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    a.send({ type: 'vote-open' });
    a.send({ type: 'suggest', source: tv(11), ref: '' });
    await latest(b, 'vote-state');
    a.send({ type: 'vote-close' });
    assert.equal((await b.next('vote-result', 400)).failed, true, 'no ref: failed without waiting');
    a.send({ type: 'vote-open' });
    b.send({ type: 'suggest', source: tv(12), ref: 'r12' });
    const sid = (await latest(a, 'vote-state')).vote.suggestions[0].id;
    a.send({ type: 'vote-close' });
    const r = await b.next('vote-result');
    assert.ok(r.ms > 0 && r.ms <= 1500, 'the owner is told how long it has');
    await a.next('vote-result');
    b.send({ type: 'vote-fail', id: 'other' });
    assert.ok(await a.none('vote-result'), 'only for the pending winner');
    b.send({ type: 'vote-fail', id: sid });
    assert.equal((await a.next('vote-result', 400)).failed, true);
    b.send({ type: 'source', source: { ...tv(12), ownerId: b.id } });
    assert.ok(await a.none('source'), 'the start is over');
    for (const x of [a, b]) x.close();
  });

  test("found answers only the asker's latest find", async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    const hit = [{ ref: 'h', source: tv(13) }];
    b.send({ type: 'found', fid: 'made-up', to: a.id, hits: hit });
    assert.ok(await a.none('found'), 'nobody asked');
    a.send({ type: 'find', q: 'film' });
    const f = await b.next('find');
    b.send({ type: 'found', fid: 'wrong', to: a.id, hits: hit });
    assert.ok(await a.none('found'), 'not this find');
    b.send({ type: 'found', fid: f.fid, to: a.id, hits: hit });
    assert.equal((await a.next('found')).hits.length, 1);
    for (const x of [a, b]) x.close();
  });

  test('the start window still ends after the host who closed the vote leaves', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    const c = await join(srv.port, a.code, 'C');
    a.send({ type: 'vote-open' });
    b.send({ type: 'suggest', source: tv(14), ref: 'r14' });
    await latest(c, 'vote-state');
    a.send({ type: 'vote-close' });
    await c.next('vote-result');
    a.send({ type: 'leave' });
    assert.equal((await c.next('vote-result', 2500)).failed, true, 'the room is still told');
    assert.doesNotMatch(srv.stderr(), /uncaught/);
    for (const x of [b, c]) x.close();
  });

  test('closing an empty round cancels it', async () => {
    const a = await create(srv.port, 'A');
    const b = await join(srv.port, a.code, 'B');
    a.send({ type: 'vote-open' }); await b.next('vote-state');
    a.send({ type: 'vote-close' });
    const s = await b.next('vote-state');
    assert.equal(s.vote, null); assert.equal(s.cancelled, true);
    for (const x of [a, b]) x.close();
  });
});

describe('sign in a TV page', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(() => srv.stop());
  test('the TV QR address serves the page and its files', async () => {
    const res = await fetch(`http://localhost:${srv.port}/tv/ABCD2345`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-security-policy'), /default-src 'self'; connect-src https:\/\/[\w-]+\.supabase\.co/);
    assert.match(await res.text(), /<script src="\/web\/tv\.js"/);
    for (const f of ['tv.js', 'tv.css', 'vendor/supabase.js']) assert.equal((await fetch(`http://localhost:${srv.port}/web/${f}`)).status, 200, f);
  });
});

describe('behind the Cloudflare worker', () => {
  let srv;
  before(async () => { srv = await startServer({ MAX_CONNECTIONS_PER_IP: '1' }); });
  after(() => srv.stop());
  const open = (headers) => new Promise((resolve) => {
    const ws = new WebSocket('ws://127.0.0.1:' + srv.port, { headers });
    ws.once('message', (m) => resolve({ ws, type: JSON.parse(m).type }));
  });
  const proxied = (ip) => ({ 'cf-connecting-ip': '2a06:98c0:3600::103', 'cf-worker': 'omarworks83.workers.dev', 'x-sahra-ip': ip });
  test('visitors keep their own address', async () => {
    const a = await open(proxied('1.1.1.1')), b = await open(proxied('2.2.2.2'));
    assert.deepEqual([a.type, b.type], ['hello', 'hello']);
    for (const c of [a, b]) c.ws.close();
  });
  test('nobody else may name an address', async () => {
    const fake = (ip) => ({ ...proxied(ip), 'cf-connecting-ip': '7.7.7.7' });
    const a = await open(fake('3.3.3.3')), b = await open(fake('4.4.4.4'));
    assert.deepEqual([a.type, b.type], ['hello', 'error']);
    for (const c of [a, b]) c.ws.close();
  });
});
