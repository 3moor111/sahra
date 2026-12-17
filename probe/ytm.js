const YTParse = require('../renderer/yt-parse.js');
async function web(endpoint, body, hl, gl) {
  const r = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://www.youtube.com', Referer: 'https://www.youtube.com/' }, body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20251110.00.00', hl, gl } }, ...body }) });
  const t = await r.text();
  return { status: r.status, t };
}
(async () => {
  for (const [hl, gl] of [['ar', 'EG'], ['ar-EG', 'EG'], ['en-US', 'US'], ['en-GB', 'EG'], ['ar_EG', 'EG'], ['en', 'eg'], ['ar', 'EG-x']]) {
    const r = await web('next', { videoId: 'Kx7B-XvmFtE' }, hl, gl);
    let rel = -1; try { rel = YTParse.watch(JSON.parse(r.t)).related.length; } catch {}
    console.log('HL', hl, gl, r.status, 'related', rel, r.status >= 400 ? r.t.slice(0, 160) : '');
  }
})();
