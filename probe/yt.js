const YTParse = require('../renderer/yt-parse.js');
async function yt(endpoint, body, ua) {
  const h = { 'Content-Type': 'application/json', Origin: 'https://www.youtube.com', Referer: 'https://www.youtube.com/' };
  if (ua) h['User-Agent'] = ua;
  const r = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, { method: 'POST', headers: h, body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20251110.00.00', hl: 'ar', gl: 'EG' } }, ...body }) });
  return r.json();
}
(async () => {
  const uas = {
    chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
    dalvik: 'Dalvik/2.1.0 (Linux; U; Android 14; SM-A546E Build/UP1A.231005.007)',
    webview: 'Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36',
    none: '',
  };
  for (const [k, ua] of Object.entries(uas)) {
    const n = await yt('next', { videoId: 'Kx7B-XvmFtE' }, ua);
    const d = YTParse.watch(n);
    const home = await yt('browse', { browseId: 'FEwhat_to_watch' }, ua);
    const s = await yt('search', { query: 'ويجز' }, ua);
    console.log('UA', k, 'related', d.related.length, 'comments', !!d.commentsToken, 'home', YTParse.items(home).length, 'search', YTParse.items(s).length, 'reel', YTParse.items(await yt('reel/reel_watch_sequence', { sequenceParams: '' }, ua)).length);
  }
})();
