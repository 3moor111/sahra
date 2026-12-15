// Temporary (removed before merge): runs the real Sahra with a pretend YouTube account in the page
// and checks the music library kept on YouTube. Run: xvfb-run electron .github/ui-check/yt-lib.js (env V=edit|read)
const fs = require('fs');
const { app, BrowserWindow } = require('electron');
const V = process.env.V || 'edit';
const out = (line) => { try { fs.appendFileSync('yt-out.txt', line + '\n'); } catch {} };
const log = (...a) => out(['YT ' + V, ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x)))].join(' '));
process.on('uncaughtException', (e) => log('crash', String(e.stack || e)));
app.on('web-contents-created', (_e, wc) => {
  wc.on('console-message', (...args) => {
    const d = args[0] && args[0].message !== undefined ? args[0] : { message: args[2], level: args[1] };
    const m = String(d.message || '');
    if (/error|warn|uncaught|music-yt|MYT/i.test(m) || String(d.level) === '3' || d.level === 'error') log('console', String(d.level), m.slice(0, 400));
  });
});
require('../../main.js');
const FAKE = `(() => {
  const yt = { ratings: { b1: 'like', b2: 'like' }, lists: { PLgym: { title: 'Gym (YouTube)', items: [{ item: 'g1', videoId: 'x1' }, { item: 'g2', videoId: 'x2' }] } }, calls: [], n: 0 };
  window.__yt = yt;
  const video = (id) => ({ id, kind: 'youtube#video', snippet: { title: 'Song ' + id, channelTitle: 'Singer - Topic', categoryId: '10', thumbnails: { high: { url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' } } }, contentDetails: { duration: 'PT3M10S' } });
  YouTube.status = ${V === 'edit' ? "{ signedIn: true, canEdit: true, profile: { name: 'Test', avatar: '', channelId: 'UCtest' } }" : "{ signedIn: true, canEdit: false, profile: { name: 'Test', avatar: '' } }"};
  YouTube.client = () => ({ clientId: 'test' });
  YouTube.loadStatus = async function () { this.renderAccount(); if (this.canEdit) MusicUI.ytSync(); return this.status; };
  YouTube.api = async (resource, p) => {
    yt.calls.push(['GET', resource, p.id || p.playlistId || p.myRating || p.mine || '']);
    if (resource === 'videos' && p.myRating === 'like') return { items: Object.keys(yt.ratings).filter((k) => yt.ratings[k] === 'like').map(video) };
    if (resource === 'videos' && p.myRating) return { items: [] };
    if (resource === 'videos/getRating') return { items: p.id.split(',').map((id) => ({ videoId: id, rating: yt.ratings[id] || 'none' })) };
    if (resource === 'videos') return { items: String(p.id || '').split(',').map(video) };
    if (resource === 'playlists') return { items: Object.entries(yt.lists).filter(([id]) => !p.id || id === p.id).map(([id, l]) => ({ id, snippet: { title: l.title, description: '' }, contentDetails: { itemCount: l.items.length } })) };
    if (resource === 'playlistItems') return { items: (yt.lists[p.playlistId]?.items || []).map((x) => ({ id: x.item, kind: 'youtube#playlistItem', snippet: { title: 'Song ' + x.videoId, videoOwnerChannelTitle: 'Singer - Topic', resourceId: { videoId: x.videoId }, thumbnails: {} }, contentDetails: { videoId: x.videoId } })) };
    if (resource === 'subscriptions' || resource === 'channels') return { items: [] };
    return { items: [] };
  };
  YouTube.edit = async (method, resource, p, body) => {
    yt.calls.push([method, resource, p.id || p.rating || '', body ? JSON.stringify(body).slice(0, 120) : '']);
    if (resource === 'videos/rate') { if (p.rating === 'none') delete yt.ratings[p.id]; else yt.ratings[p.id] = p.rating; return {}; }
    if (resource === 'playlists' && method === 'POST') { const id = 'PLnew' + ++yt.n; yt.lists[id] = { title: body.snippet.title, items: [] }; return { id }; }
    if (resource === 'playlists' && method === 'PUT') { yt.lists[body.id].title = body.snippet.title; return {}; }
    if (resource === 'playlists' && method === 'DELETE') { delete yt.lists[p.id]; return {}; }
    if (resource === 'playlistItems' && method === 'POST') { const item = 'it' + ++yt.n; yt.lists[body.snippet.playlistId].items.push({ item, videoId: body.snippet.resourceId.videoId }); return { id: item }; }
    if (resource === 'playlistItems' && method === 'DELETE') { for (const l of Object.values(yt.lists)) l.items = l.items.filter((x) => x.item !== p.id); return {}; }
    return {};
  };
  MusicUI._yt = null;
  MusicUI.lib.save({ liked: [{ videoId: 'a1', title: 'Old Sahra like', artist: 'Someone', album: '', duration: '3:00', art: '', at: Date.now() }], disliked: [], playlists: [{ id: 'road', name: 'Road trip (Sahra)', songs: [{ videoId: 's1', title: 'Road song 1', artist: 'A', album: '', duration: '', art: '' }, { videoId: 's2', title: 'Road song 2', artist: 'B', album: '', duration: '', art: '' }], createdAt: Date.now() }], albums: [], artists: [] });
  return 'fake ready';
})()`;
const shotOf = async (w, name) => {
  const cap = await w.webContents.capturePage();
  const img = cap.resize({ width: 900 }).toJPEG(60).toString('base64');
  for (let i = 0; i < img.length; i += 3000) out(`IMG ${V}-${name} ${String(i / 3000).padStart(4, '0')} ${img.slice(i, i + 3000)}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w; for (let i = 0; i < 60 && !(w = BrowserWindow.getAllWindows()[0]); i++) await sleep(500);
  if (!w) { log('no window'); return app.exit(1); }
  if (w.webContents.isLoading()) await new Promise((r) => w.webContents.once('did-finish-load', r));
  await sleep(8000);
  const js = (code) => w.webContents.executeJavaScript(code).catch((e) => 'ERR ' + String(e));
  log(await js(FAKE));
  log('go', await js(`(async () => { App.go('music'); await new Promise((r) => setTimeout(r, 1500)); localStorage.setItem('sahra.musicLib', 'playlists'); Music.renderView('library'); return App.screen; })()`));
  await sleep(6000);
  log('state 1', await js(`JSON.stringify({ lib: MusicUI.lib.load(), waiting: MusicUI.yt().waiting(), ytState: MusicUI.yt().state(), yt: window.__yt, note: (document.querySelector('.myt-note, .music-note') || {}).textContent, cards: [...document.querySelectorAll('#musicBody .music-card .music-title')].map((x) => x.textContent) })`));
  await shotOf(w, 'library');
  if (V === 'edit') {
    log('like', await js(`(async () => { MusicUI.toggleLike({ videoId: 'n1', title: 'New like', artist: 'X', album: '', duration: '', art: '' }); MusicUI.toggleLike({ videoId: 'b1', title: 'Song b1', artist: 'Singer' }); await new Promise((r) => setTimeout(r, 2500)); return JSON.stringify(window.__yt.ratings); })()`));
    log('playlist', await js(`(async () => { const p = MusicUI.lib.createPlaylist('Made now', [{ videoId: 'm1', title: 'M1' }]); MusicUI.yt().pushPlaylist(p.id); await new Promise((r) => setTimeout(r, 2500)); const gym = MusicUI.lib.load().playlists.find((x) => x.yt === 'PLgym'); MusicUI.removeFromPlaylist(gym.id, 0); await new Promise((r) => setTimeout(r, 2500)); return JSON.stringify(window.__yt.lists); })()`));
    log('open', await js(`(async () => { const gym = MusicUI.lib.load().playlists.find((x) => x.yt === 'PLgym'); Music.openSahraPlaylist(gym.id); await new Promise((r) => setTimeout(r, 1500)); return [...document.querySelectorAll('#musicBody .song-list li')].length; })()`));
    await shotOf(w, 'playlist');
    log('songs', await js(`(async () => { localStorage.setItem('sahra.musicLib', 'songs'); Music.renderView('library'); await new Promise((r) => setTimeout(r, 2500)); return [...document.querySelectorAll('#musicBody .song-list li')].length; })()`));
    await shotOf(w, 'liked');
    log('calls', await js(`JSON.stringify(window.__yt.calls.filter((c) => c[0] !== 'GET'))`));
  }
  app.exit(0);
});
