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
  // Anghami: the short link Omar sent and the public playlist page it opens.
  const short = await get('anghami-short', 'https://open.anghami.com/vqwpBjtjZ8b');
  const id = (/playlist\/(\d+)/.exec(short.url + short.text) || [])[1];
  console.log('ANGHAMI redirect id found:', !!id);
  const page = await get('anghami-page', 'https://play.anghami.com/playlist/' + (id || '229491939'));
  const t = page.text;
  console.log('ANGHAMI song links in HTML:', (t.match(/\/song\/\d+/g) || []).length, 'ld+json:', (t.match(/application\/ld\+json/g) || []).length, 'transfer state:', /ng-state|serverApp-state|TRANSFER_STATE/i.test(t));
  for (const m of t.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) { try { const j = JSON.parse(m[1]); console.log('LD', j['@type'], 'keys', keys(j).slice(0, 40).join(' ')); } catch (e) { console.log('LD parse', e.message); } }
  const st = /<script id="(ng-state|serverApp-state)"[^>]*>([\s\S]*?)<\/script>/.exec(t);
  if (st) { try { const j = JSON.parse(st[2]); console.log('STATE keys', keys(j).slice(0, 80).join(' ')); } catch (e) { console.log('STATE parse', e.message, st[2].length); } }
  // Spotify: the public embed page and oEmbed of an editorial playlist.
  const sp = '37i9dQZF1DXcBWIGoYBM5M';
  const emb = await get('spotify-embed', 'https://open.spotify.com/embed/playlist/' + sp);
  const nd = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(emb.text);
  if (nd) { try { const j = JSON.parse(nd[1]); const ks = keys(j); console.log('SPOTIFY EMBED keys', ks.filter((k) => !/accessToken|token/i.test(k)).slice(0, 80).join(' ')); } catch (e) { console.log('SPOTIFY parse', e.message); } }
  await get('spotify-oembed', 'https://open.spotify.com/oembed?url=https://open.spotify.com/playlist/' + sp);
  const open = await get('spotify-open', 'https://open.spotify.com/playlist/' + sp);
  console.log('SPOTIFY open page track links:', (open.text.match(/\/track\/[A-Za-z0-9]{22}/g) || []).length, 'music:song metas:', (open.text.match(/music:song/g) || []).length);
  // Deezer's public API and Apple Music's public page.
  const dz = await get('deezer', 'https://api.deezer.com/playlist/908622995');
  try { const j = JSON.parse(dz.text); console.log('DEEZER', j.nb_tracks, (j.tracks?.data || []).length, keys(j).slice(0, 30).join(' ')); } catch {}
  const ap = await get('apple', 'https://music.apple.com/us/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb');
  console.log('APPLE serialized-server-data:', /serialized-server-data/.test(ap.text), 'ld+json:', /application\/ld\+json/.test(ap.text));
  // YouTube Music search on this machine.
  const y = await get('ytm-search', 'https://music.youtube.com/youtubei/v1/search?prettyPrint=false', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/' }, body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20251110.01.00', hl: 'en', gl: 'US' } }, query: 'Amr Diab', params: 'EgWKAQIIAWoQEAMQBBAJEAoQBRAREBAQFQ==' }) });
  console.log('YTM rows:', (y.text.match(/musicResponsiveListItemRenderer/g) || []).length);
})();
