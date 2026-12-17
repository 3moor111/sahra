const YTParse = require('../renderer/yt-parse.js');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
async function yt(endpoint, body, hl = 'ar', gl = 'EG') {
  const r = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://www.youtube.com', Referer: 'https://www.youtube.com/', 'User-Agent': UA }, body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20251110.00.00', hl, gl } }, ...body }) });
  return r.json();
}
async function ytm(endpoint, body) {
  const r = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/', 'User-Agent': UA }, body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20251110.01.00', hl: 'en', gl: 'EG' } }, ...body }) });
  return r.json();
}
const type = (r) => YTParse.find(r, 'musicVideoType')[0] || '';
(async () => {
  for (const q of ['Amr Diab Tamally Maak', 'Imagine Dragons Believer', 'Wegz']) {
    const s = await ytm('search', { query: q, params: 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D' }); // songs
    const id = YTParse.find(s, 'watchEndpoint').map((w) => w.videoId).find(Boolean);
    let n, w;
    for (const body of [{ videoId: id }, { videoId: id, playlistId: 'RDAMVM' + id }, { videoId: id, playlistId: 'RDAMVM' + id, isAudioOnly: true, tunerSettingValue: 'AUTOMIX_SETTING_NORMAL' }]) {
      n = await ytm('next', body);
      const ws = YTParse.find(n, 'playlistPanelVideoWrapperRenderer');
      console.log('  body', JSON.stringify(body), 'wrappers', ws.length, 'first wrapper ids', JSON.stringify(ws.slice(0, 2).map((x) => [x.primaryRenderer?.playlistPanelVideoRenderer?.videoId, x.counterpart?.[0]?.counterpartRenderer?.playlistPanelVideoRenderer?.videoId])));
      w = ws.find((x) => x.primaryRenderer?.playlistPanelVideoRenderer?.videoId === id) || w;
    }
    const prim = w?.primaryRenderer?.playlistPanelVideoRenderer || YTParse.find(n, 'playlistPanelVideoRenderer')[0];
    const cp = w?.counterpart?.[0]?.counterpartRenderer?.playlistPanelVideoRenderer;
    console.log('Q', q, 'id', id, 'prim', prim?.videoId, type(prim), 'counterpart', cp?.videoId, type(cp));
    for (const v of [prim?.videoId, cp?.videoId].filter(Boolean)) {
      const d = YTParse.watch(await yt('next', { videoId: v }));
      const c = d.commentsToken ? YTParse.comments(await yt('next', { continuation: d.commentsToken })) : null;
      console.log('  ', v, 'commentsToken', !!d.commentsToken, 'count', c?.count, 'first', (c?.items?.[0]?.text || '').slice(0, 60));
    }
  }
})();
