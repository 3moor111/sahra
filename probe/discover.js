// TEMPORARY (playlist import research, remove before merge): reads public playlist pages of music services
// as anyone's browser sees them, and prints only their shape (sizes, counts, field names), no song lists.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
async function get(name, url, opts = {}) {
  try {
    const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 25000);
    const r = await fetch(url, { signal: ctrl.signal, method: opts.method || 'GET', body: opts.body, headers: { 'User-Agent': UA, 'Accept-Language': 'en,ar;q=0.8', ...(opts.headers || {}) } });
    clearTimeout(tm);
    const t = await r.text();
    console.log('GOT', name, r.status, new URL(r.url).host + new URL(r.url).pathname, Math.round(t.length / 1024) + ' KB');
    return { status: r.status, url: r.url, text: t };
  } catch (e) { console.log('FAILED', name, e.message); return { status: 0, url, text: '' }; }
}
const keys = (o, d = 0, p = '') => { if (!o || typeof o !== 'object' || d > 6) return []; const out = []; for (const [k, v] of Object.entries(o)) { const path = p + '.' + k; if (Array.isArray(v)) out.push(path + `[${v.length}]`); if (v && typeof v === 'object') out.push(...keys(Array.isArray(v) ? v[0] : v, d + 1, path + (Array.isArray(v) ? '[0]' : ''))); } return out; };
(async () => {
  // Anghami: the page is drawn by its scripts. Which servers do they read, and does the public widget carry the songs?
  const page = await get('anghami-page', 'https://play.anghami.com/playlist/229491939');
  const scripts = [...new Set([...page.text.matchAll(/src="([^"]+\.js)"/g)].map((m) => new URL(m[1], 'https://play.anghami.com/').href))];
  console.log('ANGHAMI scripts', scripts.length, scripts.map((s) => new URL(s).pathname).join(' '));
  const hosts = new Map();
  for (const s of scripts) {
    const js = (await get('ang-js', s)).text;
    for (const m of js.matchAll(/https?:\/\/[a-z0-9.-]*anghami\.com[a-zA-Z0-9_\/.-]*/g)) hosts.set(m[0], (hosts.get(m[0]) || 0) + 1);
    for (const m of js.matchAll(/.{0,120}(GETplaylistdata|getplaylistdata|playlistid|PLAYLIST_DATA).{0,160}/gi)) console.log('ANG SNIP', m[0].replace(/\s+/g, ' '));
  }
  console.log('ANGHAMI hosts', [...hosts].slice(0, 60).map(([h, n]) => h + 'x' + n).join(' '));
  for (const w of ['https://widget.anghami.com/playlist/229491939', 'https://widget.anghami.com/playlist/229491939/?theme=dark&layout=wide']) {
    const r = await get('anghami-widget', w);
    console.log('WIDGET song ids:', (r.text.match(/song\/?\d+|"id":"?\d+/g) || []).length, 'size', r.text.length, r.text.slice(0, 300).replace(/\s+/g, ' '));
  }
  // Spotify: a public playlist of 150 songs, embed and open page.
  const sp = '37i9dQZF1DX4UtSsGT1Sbe';
  const emb = await get('spotify-embed-150', 'https://open.spotify.com/embed/playlist/' + sp);
  const nd = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(emb.text);
  if (nd) { const j = JSON.parse(nd[1]); const e = j.props.pageProps.state.data.entity; console.log('EMBED150 trackList', e.trackList.length, 'item keys', Object.keys(e.trackList[0] || {}).join(','), 'entity keys', Object.keys(e).join(',')); }
  const open = await get('spotify-open', 'https://open.spotify.com/playlist/' + sp);
  const is = /<script id="initialState"[^>]*>([\s\S]*?)<\/script>/.exec(open.text);
  console.log('OPEN initialState', !!is, is ? is[1].length : 0);
  if (is) { try { const j = JSON.parse(Buffer.from(is[1], 'base64').toString()); const s = JSON.stringify(j); console.log('OPEN items', (s.match(/"itemV2"/g) || []).length, 'totalCount', (s.match(/"totalCount":\d+/g) || []).slice(0, 5).join(',')); } catch (e) { console.log('OPEN parse', e.message); } }
  // Apple Music: the shape of its page data.
  const ap = await get('apple', 'https://music.apple.com/us/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb');
  const sd = /<script[^>]*id="serialized-server-data"[^>]*>([\s\S]*?)<\/script>/.exec(ap.text);
  if (sd) { try { const j = JSON.parse(sd[1]); console.log('APPLE keys', keys(j).slice(0, 60).join(' ')); const s = JSON.stringify(j); console.log('APPLE trackLockup', (s.match(/"trackLockup"|"track-lockup"/g) || []).length, 'artistName', (s.match(/"artistName"/g) || []).length); } catch (e) { console.log('APPLE parse', e.message); } }
})();
