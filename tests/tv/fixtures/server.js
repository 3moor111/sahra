// A pretend IPTV provider for the TV tests: an Xtream Codes API (live, movies, series), an M3U playlist, and
// real video to play: a live HLS channel (a sliding window, like a real live stream), an MPEG-TS channel,
// an MP4 film and an HLS film with two audio languages and subtitles. Made by tests/tv/fixtures/make-media.sh.
// No real accounts or providers: everything is local. Usage: node tests/tv/fixtures/server.js [port] [mediaDir]
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.argv[2] || process.env.TV_FIXTURE_PORT || 8099);
const MEDIA = path.resolve(process.argv[3] || path.join(__dirname, 'media'));
const HOST = process.env.TV_FIXTURE_HOST || '10.0.2.2'; // the computer, as the Android emulator sees it
const BASE = `http://${HOST}:${PORT}`;
const USER = 'tvtest', PASS = 'tvtest';

const art = (name, w = 300, h = 450) => `${BASE}/art/${encodeURIComponent(name)}.svg?w=${w}&h=${h}`;
const LIVE_CATS = [{ category_id: '1', category_name: 'News' }, { category_id: '2', category_name: 'Sports' }, { category_id: '3', category_name: 'Kids' }];
const LIVE = [
  { stream_id: 1, name: 'Sahra Test HLS', category_id: '1', fmt: 'hls' },
  { stream_id: 2, name: 'Sahra Test MPEG-TS', category_id: '1', fmt: 'ts' },
  ...Array.from({ length: 10 }, (_, i) => ({ stream_id: 10 + i, name: `Channel ${10 + i}`, category_id: String(1 + (i % 3)), fmt: 'hls' })),
].map((c, i) => ({ num: i + 1, stream_type: 'live', stream_icon: art(c.name, 320, 180), epg_channel_id: null, added: '1700000000', ...c }));
const VOD_CATS = [{ category_id: '11', category_name: 'Action' }, { category_id: '12', category_name: 'Drama' }];
const MOVIES = [
  { stream_id: 101, name: 'The Test Film (MP4)', container_extension: 'mp4', category_id: '11', rating: '7.8' },
  { stream_id: 102, name: 'Two Languages (HLS)', container_extension: 'm3u8', category_id: '11', rating: '8.1' },
  ...Array.from({ length: 14 }, (_, i) => ({ stream_id: 110 + i, name: `Film ${i + 1}`, container_extension: 'mp4', category_id: i % 2 ? '12' : '11', rating: (5 + (i % 5)).toFixed(1) })),
].map((m) => ({ stream_type: 'movie', stream_icon: art(m.name), added: '1700000000', ...m }));
const SERIES_CATS = [{ category_id: '21', category_name: 'Series' }];
const SERIES = [1, 2, 3, 4, 5, 6].map((n) => ({ series_id: 200 + n, name: `Test Series ${n}`, cover: art(`Series ${n}`), category_id: '21', rating: '7.5', plot: 'A series made for testing the TV app.' }));

// A big provider, like a real one (user "big", password "big"): 3,000 channels, 12,000 films, 2,000 series in
// dozens of categories. Used to check that Sahra TV stays quick with a playlist that size.
const BIG = (() => {
  const liveCats = Array.from({ length: 60 }, (_, i) => ({ category_id: String(1000 + i), category_name: `Channels ${i + 1}` }));
  const vodCats = Array.from({ length: 40 }, (_, i) => ({ category_id: String(2000 + i), category_name: `Films ${2027 - (i % 8)} ${i + 1}` }));
  const serCats = Array.from({ length: 20 }, (_, i) => ({ category_id: String(3000 + i), category_name: `Series ${i + 1}` }));
  const live = liveCats.flatMap((c, ci) => Array.from({ length: 50 }, (_, i) => ({ num: ci * 50 + i + 1, stream_id: 10000 + ci * 50 + i, name: `${c.category_name} · ${i + 1}`, stream_type: 'live', stream_icon: art(`C${ci}-${i}`, 320, 180), category_id: c.category_id, fmt: 'hls', added: '1700000000' })));
  const movies = vodCats.flatMap((c, ci) => Array.from({ length: 300 }, (_, i) => ({ stream_id: 100000 + ci * 300 + i, name: `Big Film ${ci + 1}-${i + 1}`, container_extension: 'mp4', category_id: c.category_id, rating: (5 + (i % 5)).toFixed(1), stream_type: 'movie', stream_icon: art(`F${ci}-${i}`), added: '1700000000' })));
  const series = serCats.flatMap((c, ci) => Array.from({ length: 100 }, (_, i) => ({ series_id: 500000 + ci * 100 + i, name: `Big Series ${ci + 1}-${i + 1}`, cover: art(`S${ci}-${i}`), category_id: c.category_id, rating: '7.0', plot: 'A series in a big test playlist.' })));
  return { liveCats, vodCats, serCats, live, movies, series };
})();
function bigApi(q) {
  const f = (list) => list.filter((c) => !q.category_id || c.category_id === q.category_id);
  switch (q.action || '') {
    case '': return { user_info: { auth: 1, status: 'Active', username: 'big', exp_date: null, max_connections: '1', active_cons: '0' }, server_info: { url: HOST, port: String(PORT), server_protocol: 'http', timezone: 'UTC' } };
    case 'get_live_categories': return BIG.liveCats;
    case 'get_vod_categories': return BIG.vodCats;
    case 'get_series_categories': return BIG.serCats;
    case 'get_live_streams': return f(BIG.live);
    case 'get_vod_streams': return f(BIG.movies);
    case 'get_series': return f(BIG.series);
    default: return api({ ...q, username: USER, password: PASS });
  }
}

function api(q) {
  if (q.username === 'big' && q.password === 'big') return bigApi(q);
  if (q.username !== USER || q.password !== PASS) return { user_info: { auth: 0 } };
  switch (q.action || '') {
    case '': return { user_info: { auth: 1, status: 'Active', username: USER, exp_date: null, max_connections: '1', active_cons: '0' }, server_info: { url: HOST, port: String(PORT), server_protocol: 'http', timezone: 'UTC' } };
    case 'get_live_categories': return LIVE_CATS;
    case 'get_vod_categories': return VOD_CATS;
    case 'get_series_categories': return SERIES_CATS;
    case 'get_live_streams': return LIVE.filter((c) => !q.category_id || c.category_id === q.category_id);
    case 'get_vod_streams': return MOVIES.filter((c) => !q.category_id || c.category_id === q.category_id);
    case 'get_series': return SERIES.filter((c) => !q.category_id || c.category_id === q.category_id);
    case 'get_vod_info': {
      const m = MOVIES.find((x) => String(x.stream_id) === String(q.vod_id)) || MOVIES[0];
      return { info: { name: m.name, plot: 'A short film made for testing Sahra TV with a remote.', cast: 'Test Cast', director: 'Test Director', genre: 'Action', releasedate: '2026-01-01', duration: '00:01:00', duration_secs: 60, rating: m.rating, backdrop_path: [art(m.name + ' backdrop', 1280, 720)], movie_image: m.stream_icon }, movie_data: { stream_id: m.stream_id, container_extension: m.container_extension } };
    }
    case 'get_series_info': {
      const s = SERIES.find((x) => String(x.series_id) === String(q.series_id)) || SERIES[0];
      const ep = (season, n) => ({ id: String(s.series_id * 100 + season * 10 + n), episode_num: n, season, title: `Episode ${n}`, container_extension: 'mp4', info: { plot: `Season ${season}, episode ${n}.`, duration_secs: 60, movie_image: art(`S${season}E${n}`, 320, 180) } });
      return { info: { name: s.name, plot: s.plot, cover: s.cover, backdrop_path: [art(s.name + ' backdrop', 1280, 720)], genre: 'Drama', rating: s.rating }, episodes: { 1: [1, 2, 3, 4].map((n) => ep(1, n)), 2: [1, 2, 3].map((n) => ep(2, n)) } };
    }
    default: return [];
  }
}

function m3u() {
  const lines = ['#EXTM3U'];
  for (const c of LIVE.slice(0, 6)) lines.push(`#EXTINF:-1 tvg-id="" tvg-logo="${c.stream_icon}" group-title="${LIVE_CATS.find((x) => x.category_id === c.category_id).category_name}",${c.name}`, `${BASE}/live/${USER}/${PASS}/${c.stream_id}.${c.fmt === 'ts' ? 'ts' : 'm3u8'}`);
  for (const m of MOVIES.slice(0, 4)) lines.push(`#EXTINF:-1 tvg-logo="${m.stream_icon}" group-title="Movies",${m.name}`, `${BASE}/movie/${USER}/${PASS}/${m.stream_id}.${m.container_extension}`);
  return lines.join('\n') + '\n';
}

// A live HLS window: 6 two-second segments that move on with the clock, looping the 15 made segments.
const SEG = 2, LOOP = 15;
// Counted from an hour before the server started, as a channel that has been on for a while. Counted from 1970 the
// discontinuity number was 60 million, and hls.js walks a list that long for every playlist: live TV stood still.
const FROM = Math.floor((Date.now() / 1000 - 3600) / SEG / LOOP) * LOOP;
function livePlaylist() {
  const now = Math.floor(Date.now() / 1000 / SEG) - FROM;
  const first = now - 6;
  const out = ['#EXTM3U', '#EXT-X-VERSION:3', `#EXT-X-TARGETDURATION:${SEG}`, `#EXT-X-MEDIA-SEQUENCE:${first}`, `#EXT-X-DISCONTINUITY-SEQUENCE:${Math.floor(first / LOOP)}`];
  for (let s = first; s < now; s++) {
    if (s % LOOP === 0 && s !== first) out.push('#EXT-X-DISCONTINUITY');
    out.push(`#EXTINF:${SEG}.000,`, `/media/live/seg${String(s % LOOP).padStart(3, '0')}.ts`);
  }
  return out.join('\n') + '\n';
}

const TYPES = { '.m3u8': 'application/vnd.apple.mpegurl', '.ts': 'video/mp2t', '.mp4': 'video/mp4', '.vtt': 'text/vtt', '.svg': 'image/svg+xml' };
function sendFile(req, res, file, { throttle = 0 } = {}) {
  if (!file.startsWith(MEDIA) || !fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
  const size = fs.statSync(file).size;
  const type = TYPES[path.extname(file)] || 'application/octet-stream';
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  let start = 0, end = size - 1;
  if (range) { start = range[1] ? +range[1] : size - +range[2]; end = range[1] && range[2] ? Math.min(+range[2], size - 1) : size - 1; }
  res.writeHead(range ? 206 : 200, { 'content-type': type, 'content-length': end - start + 1, 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', ...(range ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}) });
  const stream = fs.createReadStream(file, { start, end });
  if (!throttle) return stream.pipe(res);
  // A live MPEG-TS channel arrives as it is "broadcast" (at the speed it plays, a little ahead), not all at
  // once: a live player keeps close to the newest data, so a whole file sent at once would jump to its end.
  const bytesPerMs = (size / (throttle * 1000)) * 1.15; // `throttle` = the file's length in seconds
  const t0 = Date.now();
  let sent = 0;
  stream.on('data', (chunk) => {
    sent += chunk.length;
    res.write(chunk);
    const ahead = sent / bytesPerMs - (Date.now() - t0) - 4000; // keep ~4 s ahead of real time
    if (ahead > 0) { stream.pause(); setTimeout(() => stream.resume(), ahead); }
  });
  stream.on('end', () => res.end());
  req.on('close', () => stream.destroy());
}

function svg(name, w, h) {
  const hue = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
  const esc = name.replace(/[<>&"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},70%,45%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},70%,18%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><text x="50%" y="55%" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="${Math.round(Math.min(w, h) / 9)}" fill="#fff">${esc}</text></svg>`;
}

const server = http.createServer((req, res) => {
  res.on('finish', () => console.log(`${new Date().toISOString().slice(11, 19)} ${req.method} ${req.url.replace(/password=[^&]*/, 'password=***')} ${res.statusCode}`));
  const u = new URL(req.url, BASE);
  const q = Object.fromEntries(u.searchParams);
  const p = decodeURIComponent(u.pathname);
  if (p === '/health') { res.writeHead(200); return res.end('ok'); }
  if (p === '/player_api.php' || p === '/panel_api.php') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(api(q))); }
  if (p === '/get.php' || p === '/playlist.m3u') { res.writeHead(200, { 'content-type': 'audio/x-mpegurl' }); return res.end(m3u()); }
  if (p.startsWith('/art/')) { res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'max-age=3600' }); return res.end(svg(path.basename(p, '.svg'), +q.w || 300, +q.h || 450)); }
  if (p.startsWith('/media/')) return sendFile(req, res, path.join(MEDIA, p.slice('/media/'.length)));
  let m = p.match(/^\/live\/[^/]+\/[^/]+\/(\d+)\.(m3u8|ts)$/);
  if (m) {
    const ch = LIVE.find((c) => String(c.stream_id) === m[1]) || LIVE[0];
    if (m[2] === 'm3u8' && ch.fmt !== 'ts') { res.writeHead(200, { 'content-type': TYPES['.m3u8'], 'cache-control': 'no-cache', 'access-control-allow-origin': '*' }); return res.end(livePlaylist()); }
    return sendFile(req, res, path.join(MEDIA, 'channel.ts'), { throttle: 300 });
  }
  m = p.match(/^\/(movie|series)\/[^/]+\/[^/]+\/(\d+)\.(\w+)$/);
  if (m) {
    if (m[3] === 'm3u8') {
      // The two-language film: its master playlist, with every address made absolute (no redirect to follow).
      const file = path.join(MEDIA, 'vod', 'master.m3u8');
      if (!fs.existsSync(file)) { res.writeHead(404); return res.end('not made'); }
      const abs = (u) => `${BASE}/media/vod/${u}`;
      const text = fs.readFileSync(file, 'utf8').split('\n').map((l) => (l && !l.startsWith('#') ? abs(l.trim()) : l.replace(/URI="([^"]+)"/, (x, u) => `URI="${abs(u)}"`))).join('\n');
      res.writeHead(200, { 'content-type': TYPES['.m3u8'], 'access-control-allow-origin': '*' });
      return res.end(text);
    }
    return sendFile(req, res, path.join(MEDIA, 'movie.mp4'));
  }
  res.writeHead(404); res.end('not found');
});
server.listen(PORT, '0.0.0.0', () => console.log(`TV fixture server listening on ${PORT} (as ${BASE}), media in ${MEDIA}`));
module.exports = { USER, PASS };
