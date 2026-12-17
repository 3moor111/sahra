const YTParse = require('../renderer/yt-parse.js');
async function yt(endpoint, body, hl, gl = 'EG', client = { clientName: 'WEB', clientVersion: '2.20251110.00.00' }) {
  const r = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://www.youtube.com', Referer: 'https://www.youtube.com/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36' },
    body: JSON.stringify({ context: { client: { ...client, hl, gl } }, ...body }),
  });
  return r.json();
}
const show = (label, list) => { console.log('== ' + label); for (const v of list.slice(0, 10)) console.log(JSON.stringify({ k: v.kind, id: v.videoId, t: v.title, ch: v.channel, views: v.views, when: v.when })); };
(async () => {
  for (const hl of ['en', 'ar']) {
    const s = await yt('search', { query: 'الدحيح', params: 'EgIQAQ%3D%3D' }, hl);
    show('search الدحيح hl=' + hl, YTParse.items(s));
    const s2 = await yt('search', { query: 'عمرو دياب', params: 'EgIQAQ%3D%3D' }, hl);
    show('search عمرو دياب hl=' + hl, YTParse.items(s2));
    const h = await yt('browse', { browseId: 'FEwhat_to_watch' }, hl);
    show('home hl=' + hl, YTParse.items(h));
    const keys = new Set(); YTParse.find(h, 'richItemRenderer').slice(0, 3).forEach((r) => Object.keys(r.content || {}).forEach((k) => keys.add(k)));
    console.log('home item kinds', [...keys]);
    const lk = YTParse.find(h, 'lockupViewModel')[0];
    if (lk) console.log('home lockup sample', JSON.stringify(lk.metadata).slice(0, 2500));
    const n = await yt('next', { videoId: 'Ks-_Mh1QhMc' }, hl);
    show('next related hl=' + hl, YTParse.watch(n).related);
    const ch = await yt('browse', { browseId: 'UCcmdwMtnoDm0_GsS2X0-9Jw' }, hl); // a channel (probe)
    console.log('chan title', JSON.stringify(ch?.metadata?.channelMetadataRenderer?.title));
  }
  // A video page: does the title come translated and is there an original anywhere?
  const ids = (YTParse.items(await yt('search', { query: 'الدحيح', params: 'EgIQAQ%3D%3D' }, 'en'))).slice(0, 3).map((v) => v.videoId);
  for (const id of ids) {
    const n = await yt('next', { videoId: id }, 'en');
    const w = YTParse.watch(n);
    const p = await yt('player', { videoId: id }, 'en');
    console.log('video', id, 'next title:', w.title, '| player title:', p?.videoDetails?.title);
    const oe = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`).then((r) => r.json()).catch((e) => ({ e: String(e) }));
    console.log('  oembed:', oe.title);
    const raw = JSON.stringify(n); const m = raw.match(/"(originalTitle|untranslatedTitle|defaultLanguage|translated[A-Za-z]*)":[^,]{0,120}/g); console.log('  hints', m && m.slice(0, 5));
  }
})();
