const YTParse = require('../renderer/yt-parse.js');
async function yt(endpoint, body, hl, gl = 'EG') {
  const r = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://www.youtube.com', Referer: 'https://www.youtube.com/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36' }, body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20251110.00.00', hl, gl } }, ...body }) });
  return r.json();
}
(async () => {
  for (const hl of ['en', 'ar']) {
    const n = await yt('next', { videoId: 'Ks-_Mh1QhMc' }, hl);
    const lks = YTParse.find(n, 'lockupViewModel').slice(0, 2);
    for (const lk of lks) console.log(hl, 'LOCKUP md', JSON.stringify(lk.metadata).slice(0, 3000));
    for (const lk of lks) console.log(hl, 'LOCKUP a11y', JSON.stringify(YTParse.find(lk, 'accessibilityText').slice(0, 4)));
    // Trending / topic browse (home-like grid)
    const tr = await yt('browse', { browseId: 'UC4R8DWoMoI7CAwX8_LjQHig' }, hl);
    const l2 = YTParse.find(tr, 'lockupViewModel')[0];
    if (l2) console.log(hl, 'TOPIC lockup md', JSON.stringify(l2.metadata).slice(0, 2000));
    const items = YTParse.items(tr).slice(0, 4); console.log(hl, 'TOPIC items', JSON.stringify(items.map((v) => ({ t: v.title, views: v.views, when: v.when, ch: v.channel }))));
  }
})();
