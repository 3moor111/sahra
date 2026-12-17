const YTParse = require('../renderer/yt-parse.js');
async function ytm(endpoint, body) {
  const r = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/' }, body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20251110.01.00', hl: 'en', gl: 'US' } }, ...body }) });
  return r.json();
}
async function web(endpoint, body) {
  const r = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://www.youtube.com', Referer: 'https://www.youtube.com/' }, body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20251110.00.00', hl: 'en', gl: 'US' } }, ...body }) });
  return r.json();
}
const types = (j) => [...JSON.stringify(j).matchAll(/"videoId":"([\w-]{11})"[^{}]{0,400}?"musicVideoType":"(\w+)"/g)].slice(0, 4).map((m) => m[1] + ':' + m[2]);
(async () => {
  for (const id of ['Kx7B-XvmFtE', '7wtfhZwyrcc', 'TPQKd9KlxJM']) {
    const j = await ytm('next', { videoId: id });
    const s = JSON.stringify(j);
    const mvt = (s.match(/"musicVideoType":"(\w+)"/g) || []).slice(0, 3);
    console.log('NEXT', id, mvt, types(j));
    const w = YTParse.watch(await web('next', { videoId: id }));
    console.log('  web title', w.title, 'comments', !!w.commentsToken, w.commentsCount);
  }
  for (const [q, p] of [['Imagine Dragons Believer', 'EgWKAQIQAWoMEA4QChADEAQQCRAF'], ['Imagine Dragons Believer', 'EgWKAQIIAWoQEAMQBBAJEAoQBRAREBAQFQ=='], ['Wegz', 'EgWKAQIQAWoMEA4QChADEAQQCRAF']]) {
    const sr = await ytm('search', { query: q, params: p });
    const rows = [];
    (function walk(o) { if (!o || typeof o !== 'object') return; if (o.musicResponsiveListItemRenderer) { const r = o.musicResponsiveListItemRenderer; const t = (r.flexColumns || []).map((c) => (c.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []).map((x) => x.text).join('')).join(' | '); const vid = /"videoId":"([\w-]{11})"/.exec(JSON.stringify(r))?.[1]; const ty = /"musicVideoType":"(\w+)"/.exec(JSON.stringify(r))?.[1]; rows.push(vid + ' ' + ty + ' ' + t.slice(0, 90)); return; } for (const v of Object.values(o)) walk(v); })(sr);
    console.log('SEARCH', q, p.slice(0, 12)); rows.slice(0, 4).forEach((r) => console.log('  ', r));
  }
})();
