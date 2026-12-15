// Temporary: what YouTube's web requests answer without an account, saved into the log (run on GitHub's machines).
const zlib = require('zlib');
const ctx = { client: { clientName: 'WEB', clientVersion: '2.20251110.00.00', hl: 'ar', gl: 'EG' } };
async function call(ep, body) {
  const r = await fetch(`https://www.youtube.com/youtubei/v1/${ep}?prettyPrint=false`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://www.youtube.com', Referer: 'https://www.youtube.com/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' }, body: JSON.stringify({ context: ctx, ...body }) });
  return { status: r.status, j: r.ok ? await r.json() : null };
}
function dump(name, j) {
  const b = zlib.gzipSync(Buffer.from(JSON.stringify(j))).toString('base64');
  for (let i = 0; i < b.length; i += 8000) console.log(`DUMP ${name} ${i / 8000} ${b.slice(i, i + 8000)}`);
}
function find(o, key, out = []) {
  if (Array.isArray(o)) o.forEach((x) => find(x, key, out));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (k === key) out.push(v); find(v, key, out); }
  return out;
}
(async () => {
  const tests = [
    ['home', 'browse', { browseId: 'FEwhat_to_watch' }],
    ['trending', 'browse', { browseId: 'FEtrending' }],
    ['shorts', 'browse', { browseId: 'FEshorts' }],
    ['channel', 'browse', { browseId: 'UCq-Fj5jknLsUf-MWSy4_brA' }],
    ['channel-videos', 'browse', { browseId: 'UCq-Fj5jknLsUf-MWSy4_brA', params: 'EgZ2aWRlb3PyBgQKAjoA' }],
    ['channel-shorts', 'browse', { browseId: 'UCq-Fj5jknLsUf-MWSy4_brA', params: 'EgZzaG9ydHPyBgUKA5oBAA%3D%3D' }],
    ['next', 'next', { videoId: 'kJQP7kiw5Fk' }],
    ['search', 'search', { query: 'عمرو دياب' }],
    ['search-channel', 'search', { query: 'عمرو دياب', params: 'EgIQAg%3D%3D' }],
  ];
  for (const [name, ep, body] of tests) {
    try {
      const { status, j } = await call(ep, body);
      console.log(`PROBE ${name} ${status}`);
      if (j) dump(name, j);
      if (name === 'next' && j) {
        const tok = find(j, 'continuationCommand').map((c) => c.token);
        console.log('PROBE next-tokens', tok.length);
        let k = 0;
        for (const t of tok.slice(0, 3)) { const r = await call('next', { continuation: t }); console.log('PROBE next-cont', r.status); if (r.j) dump('nextcont' + (k++), r.j); }
      }
      if (name === 'shorts' && j) {
        const ids = find(j, 'reelWatchEndpoint').map((x) => x.videoId);
        console.log('PROBE shorts-ids', ids.slice(0, 5).join(','));
      }
    } catch (e) { console.log(`PROBE ${name} ERR ${e.message}`); }
  }
  for (const u of ['https://suggestqueries-clients6.youtube.com/complete/search?client=youtube&ds=yt&hl=ar&gl=eg&q=%D8%B9%D9%85%D8%B1', 'https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&hl=ar&gl=eg&q=%D8%B9%D9%85%D8%B1&callback=x']) {
    try { const r = await fetch(u); console.log('PROBE suggest', r.status, (await r.text()).slice(0, 300)); } catch (e) { console.log('PROBE suggest ERR', e.message); }
  }
  // Shorts sequence: the reel endpoint
  try { const r = await call('reel/reel_item_watch', { playerRequest: { videoId: 'kJQP7kiw5Fk' }, params: 'CAUwAg%3D%3D' }); console.log('PROBE reel', r.status); if (r.j) dump('reel', r.j); } catch (e) { console.log('PROBE reel ERR', e.message); }
})();
