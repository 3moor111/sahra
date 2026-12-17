async function ytm(endpoint, body, ver = '1.20251110.01.00') {
  const r = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36' }, body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: ver, hl: 'en', gl: 'EG' } }, ...body }) });
  return r.json();
}
function find(o, pred, path = '', out = []) {
  if (!o || typeof o !== 'object' || out.length > 6) return out;
  for (const [k, v] of Object.entries(o)) { const p = path + '.' + k; if (pred(k, v)) out.push(p); find(v, pred, p, out); }
  return out;
}
(async () => {
  const id = 'Kx7B-XvmFtE';
  const bodies = {
    plain: { videoId: id },
    radio: { videoId: id, playlistId: 'RDAMVM' + id },
    full: { videoId: id, playlistId: 'RDAMVM' + id, isAudioOnly: true, enablePersistentPlaylistPanel: true, tunerSettingValue: 'AUTOMIX_SETTING_NORMAL', watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { hasPersistentPlaylistPanel: true, musicVideoType: 'MUSIC_VIDEO_TYPE_ATV' } } },
    audio: { videoId: id, isAudioOnly: true },
  };
  for (const [k, b] of Object.entries(bodies)) {
    const j = await ytm('next', b);
    const s = JSON.stringify(j);
    console.log(k, 'len', s.length, 'counterpart', s.includes('counterpart'), 'wrapper', s.includes('playlistPanelVideoWrapperRenderer'), 'OMV', (s.match(/MUSIC_VIDEO_TYPE_OMV/g) || []).length, find(j, (kk) => /counterpart/i.test(kk)).slice(0, 3));
    const m = /"counterpart":\[\{"counterpartRenderer":\{"playlistPanelVideoRenderer":\{"title":\{"runs":\[\{"text":"([^"]*)"\}\]\}.{0,4000}?"videoId":"([\w-]{11})"/.exec(s);
    if (m) console.log('  counterpart', m[1], m[2]);
  }
  // search fallback
  const sr = await ytm('search', { query: 'Imagine Dragons Believer', params: 'EgWKAQIQAWoKEAMQBBAJEAoQBQ%3D%3D' });
  const vids = [...JSON.stringify(sr).matchAll(/"videoId":"([\w-]{11})"/g)].map((m) => m[1]);
  console.log('search videos', [...new Set(vids)].slice(0, 5));
  // WEB next on the OMV id: comments?
})();
