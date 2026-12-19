// Temporary (audio lab): serves the test songs to the Android emulator with Range support, the way
// YouTube's song servers do, and logs every request so the report shows what the player asked for.
//   /s/<id>.<ext>?n=<k>   the song file chosen by the id's first four letters (labA, labB, labC, m4aD)
//   ids with "X" in them  act like an address that ran out: the first address (n=1) answers 403 for any
//                         request that starts past 1 MB, a fresh address (n>=2) plays normally.
const http = require('http');
const fs = require('fs');
const path = require('path');

const dir = process.argv[2];
const port = Number(process.argv[3] || 8099);
const logFile = process.argv[4];
const files = { labA: 'a.webm', labB: 'b.webm', labC: 'c.webm', labX: 'a.webm', m4aD: 'd.m4a' };
const log = (o) => fs.appendFileSync(logFile, JSON.stringify({ t: Date.now(), ...o }) + '\n');

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const m = /^\/s\/([\w-]+)\.(webm|m4a)$/.exec(u.pathname);
  const range = req.headers.range || '';
  if (!m) { res.writeHead(404); res.end(); log({ path: u.pathname, status: 404 }); return; }
  const id = m[1];
  const file = path.join(dir, files[id.slice(0, 4)] || 'a.webm');
  const size = fs.statSync(file).size;
  const n = Number(u.searchParams.get('n') || 1);
  let start = 0, end = size - 1, status = 200;
  const r = /bytes=(\d*)-(\d*)/.exec(range);
  const rp = /^(\d+)-(\d+)$/.exec(u.searchParams.get('range') || ''); // YouTube's own range parameter: 200 with that slice
  if (rp) { start = Number(rp[1]); end = Math.min(Number(rp[2]), size - 1); }
  else if (r) {
    if (r[1] === '') { start = Math.max(0, size - Number(r[2] || 0)); }
    else { start = Number(r[1]); end = r[2] ? Math.min(Number(r[2]), size - 1) : size - 1; }
    status = 206;
  }
  if (id.includes('X') && n === 1 && start > 1024 * 1024) {
    res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('expired');
    log({ id, n, range: rp ? 'param ' + rp[0] : range, status: 403, ua: req.headers['user-agent'] || '' });
    return;
  }
  if (start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); log({ id, n, range, status: 416 }); return; }
  const type = file.endsWith('.m4a') ? 'audio/mp4' : 'audio/webm';
  const h = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1) };
  if (status === 206) h['Content-Range'] = `bytes ${start}-${end}/${size}`;
  res.writeHead(status, h);
  log({ id, n, range: rp ? 'param ' + rp[0] : range, status, bytes: end - start + 1, ua: (req.headers['user-agent'] || '').slice(0, 80) });
  // A little slower than a fast line (about 2 MB/s), so a far seek has to ask for its own range.
  const stream = fs.createReadStream(file, { start, end, highWaterMark: 64 * 1024 });
  stream.on('data', (chunk) => { if (!res.write(chunk)) { stream.pause(); res.once('drain', () => setTimeout(() => stream.resume(), 30)); } else { stream.pause(); setTimeout(() => stream.resume(), 30); } });
  stream.on('end', () => res.end());
  req.on('close', () => stream.destroy());
}).listen(port, '0.0.0.0', () => log({ started: port }));
