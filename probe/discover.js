// Reads pages of Stardima (and its music site) as they are now and prints them into the job's log
// (gzip + base64 between ==FILE name== and ==END==), so the readers in renderer/ can be built against them.
// Reads only; nothing is signed in to, sent or kept.
const zlib = require('zlib');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const out = [];
async function get(name, url, xhr) {
  try {
    const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 25000);
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': UA, 'Accept-Language': 'ar,en;q=0.8', ...(xhr ? { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json, text/plain, */*' } : {}) } });
    clearTimeout(tm);
    const t = await r.text();
    out.push([name, `${r.status} ${r.url}\n` + t]);
    console.log('GOT', name, r.status, r.url, Math.round(t.length / 1024) + ' KB', t.slice(0, 100).replace(/\s+/g, ' '));
    return t;
  } catch (e) { console.log('FAILED', name, url, e.message); return ''; }
}
(async () => {
  const B = 'https://www.stardima.com';
  await get('mosalsalat-page.html', B + '/mosalsalat');
  await get('series-status-upcoming.json', B + '/mosalsalat?status=upcoming', true);
  await get('movies-category-anmy.json', B + '/aflam?category=anmy', true);
  await get('movies-free-dub.json', B + '/aflam?language=dub&premium=free', true);
  await get('suggest.json', B + '/search?query=' + encodeURIComponent('بن'), true);
  // The music site: its home, then one page of each kind it links to.
  const M = 'https://music.stardima.com';
  const home = await get('music-home.html', M + '/');
  const links = [...new Set([...home.matchAll(/href="((?:https:\/\/music\.stardima\.com)?\/[^"#]*)"/g)].map((m) => m[1].startsWith('http') ? m[1] : M + m[1]))];
  console.log('MUSIC LINKS', links.length, links.slice(0, 80).join(' '));
  const kinds = new Map();
  for (const l of links) { const p = new URL(l).pathname.split('/').filter(Boolean); const k = p.slice(0, 1).join('/') + '#' + Math.min(p.length, 3); if (!kinds.has(k) && p.length) kinds.set(k, l); }
  let n = 0;
  for (const [k, l] of kinds) { if (n++ >= 14) break; await get('music-' + k.replace(/[^a-z0-9]+/gi, '_') + '.html', l); }
  // JSON answers the music pages ask for, if they name any.
  const apis = [...new Set(out.filter(([f]) => f.startsWith('music')).flatMap(([, t]) => [...t.matchAll(/["'`](\/api\/[^"'`\s]+|https:\/\/music\.stardima\.com\/api\/[^"'`\s]+)["'`]/g)].map((m) => m[1])))];
  console.log('MUSIC APIS', apis.join(' '));
  for (const [i, a] of apis.slice(0, 8).entries()) if (!/\$\{/.test(a)) await get(`music-api-${i}.json`, a.startsWith('http') ? a : M + a, true);
  for (const [name, text] of out) {
    const b = zlib.gzipSync(Buffer.from(text)).toString('base64');
    console.log(`==FILE ${name}==`);
    for (let i = 0; i < b.length; i += 3000) console.log('~' + b.slice(i, i + 3000));
    console.log('==END==');
  }
})();
// 2026-12-18T10:19:13Z
