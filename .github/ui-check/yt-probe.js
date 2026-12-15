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
    ['s-shorts', 'search', { query: 'عمرو دياب', params: 'EgIQCQ%3D%3D' }],
    ['s-week', 'search', { query: 'اغاني', params: 'CAMSBAgDEAE%3D' }],
    ['t-music', 'browse', { browseId: 'UC-9-kyTW8ZkZNDHQJ6FgpwQ' }],
    ['t-gaming', 'browse', { browseId: 'UCOpNcN46UbXVtpKMrmU4Abg' }],
    ['t-news', 'browse', { browseId: 'UCYfdidRxbB8Qhf0Nx7ioOYw' }],
    ['t-sports', 'browse', { browseId: 'UCEgdi0XIXXZ-qJOFPf4JSKw' }],
    ['t-live', 'browse', { browseId: 'UC4R8DWoMoI7CAwX8_LjQHig' }],
    ['ch-pl', 'browse', { browseId: 'UCq-Fj5jknLsUf-MWSy4_brA', params: 'EglwbGF5bGlzdHPyBgoKCEIGCgIQaCIA' }],
    ['ch-live', 'browse', { browseId: 'UCq-Fj5jknLsUf-MWSy4_brA', params: 'EgdzdHJlYW1z8gYECgJ6AA%3D%3D' }],
    ['pl', 'browse', { browseId: 'VLPLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI' }],
  ];
  for (const [name, ep, body] of tests) {
    try { const { status, j } = await call(ep, body); console.log(`PROBE ${name} ${status}`); if (j) dump(name, j); } catch (e) { console.log(`PROBE ${name} ERR ${e.message}`); }
  }
  // Shorts: sequence after one short from a search.
  try {
    const { j } = await call('search', { query: 'عمرو دياب', params: 'EgIQCQ%3D%3D' });
    const re = find(j, 'reelWatchEndpoint')[0];
    console.log('PROBE first-short', re?.videoId, !!re?.sequenceParams);
    if (re?.sequenceParams) { const r = await call('reel/reel_watch_sequence', { sequenceParams: re.sequenceParams }); console.log('PROBE seq', r.status); if (r.j) dump('seq', r.j); }
  } catch (e) { console.log('PROBE seq ERR', e.message); }
  // Replies of the first comment thread.
  try {
    const { j } = await call('next', { videoId: 'kJQP7kiw5Fk' });
    const isr = find(j, 'itemSectionRenderer').find((x) => x.sectionIdentifier === 'comment-item-section');
    const tok = find(isr, 'continuationCommand')[0]?.token;
    const c = await call('next', { continuation: tok });
    const rt = find(find(c.j, 'commentRepliesRenderer')[0], 'continuationCommand')[0]?.token;
    const r = await call('next', { continuation: rt }); console.log('PROBE replies', r.status); if (r.j) dump('replies', r.j);
  } catch (e) { console.log('PROBE replies ERR', e.message); }
  try { const r = await fetch('https://suggestqueries-clients6.youtube.com/complete/search?client=youtube&ds=yt&hl=ar&gl=eg&oe=utf-8&q=%D8%B9%D9%85%D8%B1'); console.log('PROBE suggest', r.status, r.headers.get('content-type'), (await r.text()).slice(0, 300)); } catch (e) { console.log('PROBE suggest ERR', e.message); }
})();
