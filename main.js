const { app, BrowserWindow, ipcMain, session, desktopCapturer, safeStorage, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Separate profile for testing (keeps the everyday sign-in and history untouched).
if (process.env.SAHRA_USER_DATA) app.setPath('userData', process.env.SAHRA_USER_DATA);

const WEB_PARTITION = 'persist:web'; // YouTube / Netflix / websites keep their own logins here
const ACCOUNTS_FILE = () => path.join(app.getPath('userData'), 'accounts.json');
let win;
let pendingSourceId = null;

function chromeUA() {
  // Streaming and Google sign-in pages reject Electron's user agent: present as plain Chrome.
  const major = process.versions.chrome.split('.')[0];
  const os = process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : 'Windows NT 10.0; Win64; x64';
  return `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: '#0b0d1a',
    title: 'Sahra',
    fullscreen: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  // F11 switches fullscreen on and off.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { e.preventDefault(); win.setFullScreen(!win.isFullScreen()); }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Lock down every <webview>: our controller preload, no node.
  win.webContents.on('will-attach-webview', (_e, prefs, params) => {
    prefs.preload = path.join(__dirname, 'webview-preload.js');
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
    prefs.sandbox = false;
    params.partition = WEB_PARTITION;
  });
  win.webContents.on('did-attach-webview', (_e, wc) => {
    // Popups (e.g. "Sign in") open inside the same webview instead of new windows.
    wc.setWindowOpenHandler(({ url }) => { wc.loadURL(url); return { action: 'deny' }; });
  });
}

app.whenReady().then(() => {
  const ua = chromeUA();
  session.fromPartition(WEB_PARTITION).setUserAgent(ua);

  // IPTV servers rarely send CORS headers; add them for the app's own media/XHR
  // requests so hls.js works and the video can be captured for room relay.
  session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
    if (!/^https?:/.test(details.url)) return cb({});
    // Only fill the gap: a server that already answers CORS (YouTube, Supabase…) is left alone,
    // because replacing its header with "*" breaks requests that carry cookies.
    const headers = details.responseHeaders || {};
    if (Object.keys(headers).some((k) => /^access-control-allow-origin$/i.test(k))) return cb({});
    cb({ responseHeaders: { ...headers, 'Access-Control-Allow-Origin': ['*'] } });
  });
  session.defaultSession.webRequest.onBeforeSendHeaders((details, cb) => {
    const h = details.requestHeaders;
    if (/^https?:/.test(details.url)) h['User-Agent'] = 'IPTVSmartersPlayer';
    cb({ requestHeaders: h });
  });

  // Screen share: the renderer shows its own picker, then calls getDisplayMedia().
  session.defaultSession.setDisplayMediaRequestHandler(async (_req, cb) => {
    const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
    const chosen = sources.find((s) => s.id === pendingSourceId) || sources[0];
    pendingSourceId = null;
    // System audio loopback is only supported on Windows.
    cb(process.platform === 'win32' ? { video: chosen, audio: 'loopback' } : { video: chosen });
  });

  hookDownloads(session.defaultSession);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// ---------- IPC ----------

async function fetchText(url, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'IPTVSmartersPlayer' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

// Xtream Codes API (player_api.php). Runs here so there is no CORS and the
// password never appears in renderer network logs.
ipcMain.handle('xtream', async (_e, { server, username, password, action, params }) => {
  const u = new URL(server.replace(/\/+$/, '') + '/player_api.php');
  u.searchParams.set('username', username);
  u.searchParams.set('password', password);
  if (action) u.searchParams.set('action', action);
  for (const [k, v] of Object.entries(params || {})) u.searchParams.set(k, v);
  const text = await fetchText(u.toString());
  try { return JSON.parse(text); } catch { throw new Error('Server did not return JSON — check the URL.'); }
});

ipcMain.handle('fetch-text', (_e, url) => fetchText(url, 60000));

// YouTube Music catalogue (home shelves, search, queues) through the web client's API.
// Only metadata comes from here; songs play in the real YouTube Music player (a webview),
// so each person listens with their own account and YouTube's own player.
const YTM_CLIENT = { clientName: 'WEB_REMIX', clientVersion: '1.20251110.01.00', hl: 'en', gl: 'US' };
ipcMain.handle('ytm', async (_e, { endpoint, body, hl, gl }) => {
  if (!/^(browse|search|next)$/.test(endpoint)) throw new Error('Unsupported YouTube Music request');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/', 'User-Agent': chromeUA() },
      body: JSON.stringify({ context: { client: { ...YTM_CLIENT, hl: hl || YTM_CLIENT.hl, gl: gl || YTM_CLIENT.gl } }, ...body }),
    });
    if (!res.ok) throw new Error(`YouTube Music answered ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
});

// Synced lyrics from LRCLIB (free, public lyrics database).
ipcMain.handle('lyrics', async (_e, { title, artist, album, duration }) => {
  const q = new URLSearchParams({ track_name: title || '', artist_name: artist || '' });
  if (album) q.set('album_name', album);
  if (duration) q.set('duration', String(Math.round(duration)));
  const get = async (url) => {
    const res = await fetch(url, { headers: { 'User-Agent': 'Sahra (https://github.com/3moor111/sahra)' } });
    return res.ok ? res.json() : null;
  };
  let hit = await get('https://lrclib.net/api/get?' + q).catch(() => null);
  if (!hit || (!hit.syncedLyrics && !hit.plainLyrics)) {
    const list = await get('https://lrclib.net/api/search?' + new URLSearchParams({ track_name: title || '', artist_name: artist || '' })).catch(() => null);
    hit = (list || []).find((x) => x.syncedLyrics) || (list || [])[0] || null;
  }
  return hit ? { synced: hit.syncedLyrics || '', plain: hit.plainLyrics || '' } : null;
});

// Saved accounts, encrypted with the OS keychain (DPAPI on Windows, Keychain on macOS).
ipcMain.handle('accounts:load', () => {
  try {
    const raw = fs.readFileSync(ACCOUNTS_FILE());
    const json = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8');
    return JSON.parse(json);
  } catch { return []; }
});
ipcMain.handle('accounts:save', (_e, accounts) => {
  const json = JSON.stringify(accounts || []);
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(json) : Buffer.from(json, 'utf8');
  fs.writeFileSync(ACCOUNTS_FILE(), data);
  return true;
});

ipcMain.handle('screen:sources', async () => {
  const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 } });
  return sources.map((s) => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL() }));
});
ipcMain.handle('screen:select', (_e, id) => { pendingSourceId = id; return true; });

// Google sign-in: Google refuses sign-in inside embedded browsers, so the page opens in the
// person's own browser and comes back to a one-shot listener on this computer.
const AUTH_PORT = 47821;
let authServer = null;
ipcMain.handle('auth:google', (_e, url) => new Promise((resolve, reject) => {
  if (!/^https:\/\//.test(url)) return reject(new Error('Bad sign-in address'));
  if (authServer) { try { authServer.close(); } catch {} }
  const page = (title, line) => `<!doctype html><meta charset="utf-8"><title>Sahra</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#0b0b0e;color:#f3efe8;font:16px system-ui,sans-serif;text-align:center"><div><h1 style="font-weight:600;margin:0 0 8px">${title}</h1><p style="color:#a29d95;margin:0">${line}</p></div><script>setTimeout(()=>window.close(),1500)</script>`;
  let done = false;
  const finish = (err, code) => {
    if (done) return; done = true;
    clearTimeout(timer);
    setTimeout(() => { try { authServer?.close(); } catch {} authServer = null; }, 500);
    if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
    err ? reject(err) : resolve(code);
  };
  authServer = http.createServer((req, res) => {
    const u = new URL(req.url, `http://127.0.0.1:${AUTH_PORT}`);
    if (u.pathname !== '/auth/callback') { res.writeHead(404); return res.end(); }
    const code = u.searchParams.get('code');
    const err = u.searchParams.get('error_description') || u.searchParams.get('error');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(code ? page('You are signed in', 'You can go back to Sahra now.') : page('Sign-in did not finish', 'Go back to Sahra and try again.'));
    code ? finish(null, code) : finish(new Error(err || 'Sign-in was cancelled.'));
  });
  authServer.on('error', (e) => finish(new Error(e.code === 'EADDRINUSE' ? 'Another sign-in is already open. Close it and try again.' : e.message)));
  const timer = setTimeout(() => finish(new Error('Sign-in timed out. Try again.')), 5 * 60 * 1000);
  authServer.listen(AUTH_PORT, '127.0.0.1', () => shell.openExternal(url));
}));
ipcMain.handle('auth:redirect', () => `http://127.0.0.1:${AUTH_PORT}/auth/callback`);

// Downloads: ask where to save, then let Chromium fetch it (with the IPTV client header) and
// report progress to the window.
const downloads = new Map(); // id -> DownloadItem
const pendingSave = []; // { url, path, id }
let nextDl = 1;
ipcMain.handle('download:start', async (_e, { url, name }) => {
  if (!/^https?:\/\//.test(url)) throw new Error('Bad address');
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), name) });
  if (r.canceled || !r.filePath) return { canceled: true };
  const id = nextDl++;
  pendingSave.push({ url, path: r.filePath, id });
  win.webContents.downloadURL(url);
  return { id };
});
ipcMain.handle('download:cancel', (_e, id) => downloads.get(id)?.cancel());
ipcMain.handle('download:show', (_e, p) => { if (p) shell.showItemInFolder(p); });
function hookDownloads(ses) {
  ses.on('will-download', (_e, item) => {
    const i = pendingSave.findIndex((p) => p.url === item.getURLChain()[0] || p.url === item.getURL());
    if (i < 0) return; // not one of ours (e.g. a site's own download): Chromium's default dialog
    const { path: savePath, id } = pendingSave.splice(i, 1)[0];
    item.setSavePath(savePath);
    downloads.set(id, item);
    const send = (state) => win?.webContents.send('download:progress', { id, state, received: item.getReceivedBytes(), total: item.getTotalBytes(), path: savePath });
    let last = 0;
    item.on('updated', (_ev, state) => { if (Date.now() - last > 500) { last = Date.now(); send(state); } });
    item.once('done', (_ev, state) => { downloads.delete(id); send(state); });
  });
}

// What people are searching for, from Google Trends' public feed (top searches per country,
// refreshed through the day). Each refresh is kept for a week, so the list builds up over time.
const TREND_FILE = () => path.join(app.getPath('userData'), 'trending.json');
const TREND_GEOS = { EG: ['EG'], global: ['US', 'GB', 'IN', 'SA', 'AE', 'FR', 'DE', 'BR', 'MX', 'TR', 'ID', 'CA', 'AU', 'ES', 'IT', 'JP'] };
function readTrendCache() { try { return JSON.parse(fs.readFileSync(TREND_FILE(), 'utf8')); } catch { return {}; } }
const xmlText = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&apos;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
async function trendFeed(geo) {
  const res = await fetch(`https://trends.google.com/trending/rss?geo=${geo}`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`Google Trends answered ${res.status}`);
  const xml = await res.text();
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const title = xmlText((m[1].match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const traffic = parseInt(((m[1].match(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/) || [])[1] || '0').replace(/[^\d]/g, ''), 10) || 0;
    const news = [...m[1].matchAll(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/g)].map((n) => xmlText(n[1])).slice(0, 3);
    return { q: title, traffic, news };
  }).filter((x) => x.q);
}
ipcMain.handle('trending', async (_e, region) => {
  const geos = TREND_GEOS[region];
  if (!geos) throw new Error('Unknown region');
  const cache = readTrendCache();
  const entry = cache[region] && cache[region].v === 2 ? cache[region] : { v: 2, at: 0, items: [] };
  if (Date.now() - entry.at > 60 * 60 * 1000) {
    const got = (await Promise.all(geos.map((g) => trendFeed(g).catch(() => [])))).flat();
    if (got.length) {
      const now = Date.now();
      const byQ = new Map(entry.items.map((x) => [x.q.toLowerCase(), x]));
      for (const x of got) {
        const k = x.q.toLowerCase();
        const old = byQ.get(k);
        byQ.set(k, { q: x.q, news: x.news.length ? x.news : old?.news || [], traffic: Math.max(x.traffic, old?.traffic || 0) + (old && old.at < now - 3600e3 ? old.traffic * 0.25 : 0), at: now, first: old?.first || now });
      }
      const weekAgo = now - 7 * 24 * 3600e3;
      entry.items = [...byQ.values()].filter((x) => x.at > weekAgo);
      entry.at = now;
      cache[region] = entry;
      try { fs.writeFileSync(TREND_FILE(), JSON.stringify(cache)); } catch {}
    } else if (!entry.items.length) throw new Error('Google Trends is not answering');
  }
  // Newer and bigger searches first.
  const now = Date.now();
  return entry.items.map((x) => ({ ...x, score: x.traffic / (1 + (now - x.at) / (24 * 3600e3)) })).sort((a, b) => b.score - a.score);
});

ipcMain.handle('open-external', (_e, url) => { if (/^https?:/.test(url)) shell.openExternal(url); });
ipcMain.handle('platform', () => process.platform);
