// live check of the comments path: YTM pair search + WEB next comments for both sides
const YTParse = require('../renderer/yt-parse.js');
const fs = require('fs'), vm = require('vm');
async function post(host, client, ver, endpoint, body) {
  const r = await fetch(`https://${host}/youtubei/v1/${endpoint}?prettyPrint=false`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://' + host, Referer: 'https://' + host + '/' }, body: JSON.stringify({ context: { client: { clientName: client, clientVersion: ver, hl: 'en', gl: 'US' } }, ...body }) });
  if (!r.ok) throw new Error('HTTP ' + r.status); return r.json();
}
(async () => {
  const src = fs.readFileSync('renderer/music.js', 'utf8') + '\n;globalThis.__YTM = YTM;';
  const ctx = { settings: { get: () => ({}) }, window: {}, console, localStorage: { getItem: () => null, setItem() {} } };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  const YTM = ctx.__YTM; YTM.call = (e, b) => post('music.youtube.com', 'WEB_REMIX', '1.20251110.01.00', e, b);
  for (const s of [{ videoId: 'Kx7B-XvmFtE', title: 'Believer', artist: 'Imagine Dragons' }, { videoId: '7wtfhZwyrcc', title: 'Believer', artist: 'Imagine Dragons' }, { videoId: 'TPQKd9KlxJM', title: 'El Hazz', artist: 'Wegz' }, { videoId: 'mNEMIGAzF4I', title: 'الزار', artist: 'Wegz' }]) {
    const p = await YTM.pair(s);
    const sides = [s.videoId, p.other?.videoId].filter(Boolean);
    const cm = [];
    for (const id of sides) { const d = YTParse.watch(await post('www.youtube.com', 'WEB', '2.20251110.00.00', 'next', { videoId: id })); let n = 0; if (d.commentsToken) { const c = YTParse.comments(await post('www.youtube.com', 'WEB', '2.20251110.00.00', 'next', { continuation: d.commentsToken })); n = c.items.length + ' sort' + c.sort.length + ' ' + (c.count || d.commentsCount); } cm.push(id + ':' + n); }
    console.log('PAIR', s.videoId, p.type, JSON.stringify(p.other), cm.join('  '));
  }
})().catch((e) => console.log('PAIR error', e.message));
