// Browser guest page: the room server serves /r/<CODE> and web/ files, and marks browser guests in the member list.
// Run: npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const WebSocket = require('ws');

const SERVER = path.join(__dirname, '..', 'server', 'server.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let port, proc;

before(async () => {
  port = await new Promise((resolve) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  proc = spawn(process.execPath, [SERVER], { env: { ...process.env, CF_TURN_KEY_ID: '', TURN_URLS: '', PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    proc.on('exit', (c) => reject(new Error('server exited ' + c)));
  });
});
after(() => proc?.kill());

// Raw requests: fetch() would tidy the path (/web/../x) and refuses to set Host.
const http = require('node:http');
const get = (p, headers = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path: p, headers }, (res) => {
    let body = '';
    res.setEncoding('utf8');
    res.on('data', (d) => (body += d));
    res.on('end', () => resolve({ status: res.statusCode, headers: { get: (k) => res.headers[k.toLowerCase()] }, text: async () => body }));
  });
  req.on('error', reject);
  req.end();
});

function client() {
  const ws = new WebSocket('ws://127.0.0.1:' + port, { headers: { 'cf-connecting-ip': '10.9.0.' + (1 + Math.floor(Math.random() * 250)) } });
  const q = [];
  ws.on('message', (m) => q.push(JSON.parse(m)));
  ws.on('error', () => {});
  const next = async (type, ms = 3000) => {
    for (let i = 0; i < ms / 20; i++) { const k = q.findIndex((x) => x.type === type); if (k >= 0) return q.splice(k, 1)[0]; await wait(20); }
    return null;
  };
  return { ws, next, send: (o) => ws.send(JSON.stringify(o)), close: () => ws.close() };
}

test('guest page is served at /r/<CODE> with the code in its link preview', async () => {
  const r = await get('/r/ab23cd', { host: 'rooms.example.com', 'x-forwarded-proto': 'https' });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  const html = await r.text();
  assert.match(html, /Room AB23CD/);
  assert.match(html, /content="https:\/\/rooms\.example\.com\/web\/icon\.png"/);
  assert.doesNotMatch(html, /__CODE__|__ORIGIN__/);
});

test('/r without a code serves the page (it asks for the code)', async () => {
  assert.equal((await get('/r')).status, 200);
  assert.equal((await get('/r/')).status, 200);
});

test('a hostile Host header is not reflected into the page', async () => {
  const html = await (await get('/r/ABCDEF', { host: 'evil.com"><script>x</script>' })).text();
  assert.doesNotMatch(html, /<script>x<\/script>/);
});

test('web files are served; other paths are not', async () => {
  for (const [p, type] of [['/web/guest.js', /javascript/], ['/web/guest.css', /css/], ['/web/vendor/hls.light.min.js', /javascript/], ['/web/fonts/readex-pro-latin-400-normal.woff2', /woff2/], ['/web/icon.png', /png/]]) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-type'), type, p);
  }
  for (const p of ['/web/../server/server.js', '/web/%2e%2e/server/server.js', '/web/index.html', '/web/nope.js', '/web/a/b/c.js', '/web/.env']) {
    assert.equal((await get(p)).status, 404, p);
  }
});

test('browser guests are marked in the member list; app members are not', async () => {
  const host = client();
  await host.next('hello');
  host.send({ type: 'create', name: 'Host' });
  const { code } = await host.next('joined');
  const g = client();
  const h = await g.next('hello');
  assert.ok(h.features.includes('web'));
  g.send({ type: 'join', code, name: 'Phone', web: true });
  const j = await g.next('joined');
  assert.equal(j.members.find((m) => m.name === 'Phone').web, true);
  assert.equal(j.members.find((m) => m.name === 'Host').web, undefined);
  const m = await host.next('members');
  assert.equal(m.members.find((x) => x.name === 'Phone').web, true);
  host.close(); g.close();
});

test('guest page has the vote card', async () => {
  const html = await (await get('/r/ab23cd')).text();
  assert.match(html, /id="voteCard"/);
});
