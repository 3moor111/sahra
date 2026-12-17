const YTParse = require('../renderer/yt-parse.js');
async function yt(endpoint, body, hl, gl = 'EG') {
  const r = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://www.youtube.com', Referer: 'https://www.youtube.com/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36' }, body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20251110.00.00', hl, gl } }, ...body }) });
  return r.json();
}
const report = (label, list) => {
  const v = list.filter((x) => x.kind === 'video');
  const noViews = v.filter((x) => !x.views && !x.live).length;
  console.log(label, 'videos', v.length, 'without views', noViews, JSON.stringify(v.slice(0, 3).map((x) => [x.channel, x.views, x.when])));
};
(async () => {
  for (const hl of ['en', 'ar']) {
    report(hl + ' related', YTParse.watch(await yt('next', { videoId: 'Ks-_Mh1QhMc' }, hl)).related);
    for (const [k, id] of [['live', 'UC4R8DWoMoI7CAwX8_LjQHig'], ['music', 'UC-9-kyTW8ZkZNDHQJ6FgpwQ'], ['news', 'UCYfdidRxbB8Qhf0Nx7ioOYw']]) report(hl + ' topic ' + k, YTParse.items(await yt('browse', { browseId: id }, hl)));
    report(hl + ' search', YTParse.items(await yt('search', { query: 'عمرو دياب' }, hl)));
    report(hl + ' channel videos', YTParse.items(await yt('browse', { browseId: 'UCYfdidRxbB8Qhf0Nx7ioOYw', params: 'EgZ2aWRlb3PyBgQKAjoA' }, hl)));
  }
})();
