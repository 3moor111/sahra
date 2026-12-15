// Temporary (removed before merge): stands in for googlevideo on the test machine, which YouTube refuses.
// HTTPS with a test certificate; answers YouTube's ?range=a-b (200 with just that piece) and Range headers (206).
// An address with tok=x... stops working after two pieces (403), like an expired YouTube address.
// node server.mjs <dir-with-files> <key.pem> <cert.pem> [port]
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';

const [dir, key, cert, port = '8443'] = process.argv.slice(2);
const stats = { requests: 0, byQuery: 0, byHeader: 0, whole: 0, expired: 0, bytes: 0, files: {} };
const used = new Map();

https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
  const u = new URL(req.url, 'https://x');
  if (u.pathname === '/stats') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(stats)); }
  const m = /^\/f\/([\w-]+\.(?:webm|m4a))$/.exec(u.pathname);
  const file = m && path.join(dir, m[1]);
  if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  stats.requests++;
  const tok = u.searchParams.get('tok') || '';
  if (tok.startsWith('x')) {
    const n = (used.get(tok) || 0) + 1;
    used.set(tok, n);
    if (n > 2) { stats.expired++; res.writeHead(403); return res.end(); }
  }
  const size = fs.statSync(file).size;
  const type = m[1].endsWith('.webm') ? 'audio/webm' : 'audio/mp4';
  let a = 0, b = size - 1, status = 200;
  const q = /^(\d+)-(\d+)$/.exec(u.searchParams.get('range') || '');
  const h = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  if (q) { a = +q[1]; b = Math.min(+q[2], size - 1); stats.byQuery++; }
  else if (h) { a = +h[1]; b = h[2] ? Math.min(+h[2], size - 1) : size - 1; status = 206; stats.byHeader++; }
  else stats.whole++;
  if (a > b) { res.writeHead(416); return res.end(); }
  const headers = { 'content-type': type, 'content-length': String(b - a + 1), 'accept-ranges': 'bytes' };
  if (status === 206) headers['content-range'] = `bytes ${a}-${b}/${size}`;
  res.writeHead(status, headers);
  stats.bytes += b - a + 1;
  stats.files[m[1]] = (stats.files[m[1]] || 0) + b - a + 1;
  fs.createReadStream(file, { start: a, end: b }).pipe(res);
}).listen(+port, '0.0.0.0', () => console.log('test file server on', port));
