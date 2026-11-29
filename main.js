const { app, BrowserWindow, ipcMain, session, desktopCapturer, safeStorage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { autoUpdater } = require('electron-updater');
const { ElectronBlocker } = require('@ghostery/adblocker-electron');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Separate profile for testing (keeps the everyday sign-in and history untouched).
if (process.env.SAHRA_USER_DATA) app.setPath('userData', process.env.SAHRA_USER_DATA);

const WEB_PARTITION = 'persist:web'; // YouTube / Netflix / websites keep their own logins here
const ACCOUNTS_FILE = () => path.join(app.getPath('userData'), 'accounts.json');
let win;
const AUTH_HOSTS = /(^|\.)(accounts\.google\.com|google\.com|youtube\.com|appleid\.apple\.com|facebook\.com|login\.microsoftonline\.com|login\.live\.com)$/;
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
    show: false, // shown fullscreen once ready, so Windows hides the taskbar properly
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
  // Become fullscreen only once the window is showing and focused: a window that goes fullscreen
  // while another app has focus leaves the Windows taskbar drawn on top of it.
  win.once('ready-to-show', () => { win.show(); win.focus(); win.setFullScreen(true); });
  win.on('focus', () => { if (win.isFullScreen()) win.moveTop(); });
  const sendFs = () => win.webContents.send('window:fs', win.isFullScreen());
  win.on('enter-full-screen', sendFs);
  // Sahra always stays fullscreen (the player's fullscreen button only resizes the picture).
  win.on('leave-full-screen', () => { if (!win.isMinimized()) setImmediate(() => win.setFullScreen(true)); sendFs(); });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') e.preventDefault();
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
    // Pop-ups: a sign-in window or a link on the same site opens inside the same view; anything else
    // (ad pop-ups and pop-unders) is dropped.
    wc.setWindowOpenHandler(({ url }) => {
      try {
        const to = new URL(url).hostname, from = new URL(wc.getURL()).hostname;
        const site = (h) => h.split('.').slice(-2).join('.');
        if (site(to) === site(from) || AUTH_HOSTS.test(to)) wc.loadURL(url);
      } catch {}
      return { action: 'deny' };
    });
  });
}

app.whenReady().then(() => {
  const ua = chromeUA();
  session.fromPartition(WEB_PARTITION).setUserAgent(ua);

  // IPTV servers rarely send CORS headers; add them for the app's own media/XHR
  // requests so hls.js works and the video can be captured for room relay.
  session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
    if (!/^https?:/.test(details.url)) return cb({});
    // A video taken from a website: its servers expect the site as origin, Sahra's player is a file page.
    if (mediaHosts.has(hostOf(details.url))) {
      const h = {};
      for (const [k, v] of Object.entries(details.responseHeaders || {})) if (!/^access-control-allow-(origin|credentials)$/i.test(k)) h[k] = v;
      return cb({ responseHeaders: { ...h, 'Access-Control-Allow-Origin': ['*'] } });
    }
    // Only fill the gap: a server that already answers CORS (YouTube, Supabase…) is left alone,
    // because replacing its header with "*" breaks requests that carry cookies.
    const headers = details.responseHeaders || {};
    if (Object.keys(headers).some((k) => /^access-control-allow-origin$/i.test(k))) return cb({});
    cb({ responseHeaders: { ...headers, 'Access-Control-Allow-Origin': ['*'] } });
  });
  session.defaultSession.webRequest.onBeforeSendHeaders((details, cb) => {
    const h = details.requestHeaders;
    const ref = mediaHosts.get(hostOf(details.url));
    if (ref) { h['User-Agent'] = chromeUA(); h.Referer = ref; h.Origin = new URL(ref).origin; }
    else if (/^https?:/.test(details.url)) h['User-Agent'] = 'IPTVSmartersPlayer';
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

  setupUpdates();
  setupAdblock(session.fromPartition(WEB_PARTITION));
  setupSniffer(session.fromPartition(WEB_PARTITION));
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// Website logins (YouTube, Google, Shahid…) live in the website profile's cookies. Chromium writes
// them to disk only every so often, so save them when a login changes and before quitting;
// otherwise closing the app soon after signing in can lose the login.
let flushTimer;
function flushWebLogins() {
  const ses = session.fromPartition(WEB_PARTITION);
  return Promise.all([ses.cookies.flushStore().catch(() => {}), Promise.resolve(ses.flushStorageData())]);
}
app.whenReady().then(() => {
  session.fromPartition(WEB_PARTITION).cookies.on('changed', (_e, cookie) => {
    if (!/(google|youtube)\.com$/.test(cookie.domain.replace(/^\./, ''))) return;
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flushWebLogins, 1500);
  });
});
let flushedOnQuit = false;
app.on('before-quit', (e) => {
  if (flushedOnQuit) return;
  e.preventDefault();
  flushedOnQuit = true;
  Promise.race([flushWebLogins(), new Promise((r) => setTimeout(r, 1500))]).finally(() => app.quit());
});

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
  // A whole catalogue (no category) can be tens of megabytes on big providers: allow more time.
  const whole = /^get_(vod_streams|series|live_streams)$/.test(action || '') && !(params && params.category_id);
  const text = await fetchText(u.toString(), whole ? 120000 : 20000);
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

// ---------- Updates ----------
// New versions are published as GitHub releases. The app checks at start and every 6 hours,
// downloads in the background, and installs when the person chooses "Restart now" (or on quit).
let updateState = { state: 'idle', version: app.getVersion() };
function sendUpdate(patch) {
  updateState = { ...updateState, ...patch };
  win?.webContents.send('update:state', updateState);
}
function setupUpdates() {
  // A Mac app can only replace itself when it is signed by Apple; until then the Mac version
  // says a new version is out and opens the download page.
  const MAC = process.platform === 'darwin';
  autoUpdater.autoDownload = !MAC;
  autoUpdater.autoInstallOnAppQuit = !MAC;
  autoUpdater.on('checking-for-update', () => sendUpdate({ state: 'checking' }));
  autoUpdater.on('update-available', (i) => MAC ? sendUpdate({ state: 'available', next: i.version }) : sendUpdate({ state: 'downloading', next: i.version, percent: 0, notes: typeof i.releaseNotes === 'string' ? i.releaseNotes : '' }));
  autoUpdater.on('update-not-available', () => sendUpdate({ state: 'latest' }));
  autoUpdater.on('download-progress', (p) => sendUpdate({ state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => sendUpdate({ state: 'ready', next: i.version }));
  autoUpdater.on('error', (e) => sendUpdate({ state: 'error', error: String(e && e.message || e).split('\n')[0] }));
  if (!app.isPackaged) return; // running from source: nothing to update
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 8000);
  setInterval(check, 6 * 3600 * 1000);
}
ipcMain.handle('update:get', () => updateState);
ipcMain.handle('update:check', async () => {
  if (!app.isPackaged) { sendUpdate({ state: 'dev' }); return updateState; }
  try { await autoUpdater.checkForUpdates(); } catch (e) { sendUpdate({ state: 'error', error: String(e.message || e).split('\n')[0] }); }
  return updateState;
});
ipcMain.handle('update:install', () => {
  if (updateState.state === 'ready') autoUpdater.quitAndInstall(false, true);
  else if (updateState.state === 'available') shell.openExternal('https://github.com/3moor111/sahra/releases/latest');
});

ipcMain.handle('window:fs', () => win.isFullScreen());

// ---------- Websites: ad blocking and "video only" ----------
// Ads and trackers are blocked in the website profile with Ghostery's open-source engine and the
// EasyList-based lists (kept on disk and refreshed online).
function hostOf(u) { try { return new URL(u).hostname; } catch { return ''; } }
async function setupAdblock(ses) {
  const cache = path.join(app.getPath('userData'), 'adblock.bin');
  try {
    const blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, { path: cache, read: fs.promises.readFile, write: fs.promises.writeFile });
    // Sign-in pages stay exactly as their sites made them: no blocked requests, no injected scripts or
    // styles. Google refuses to sign in ("This browser or app may not be secure") on a page that was altered.
    const SIGN_IN = /^(accounts\.google\.[a-z.]+|accounts\.youtube\.com|myaccount\.google\.com|appleid\.apple\.com|login\.live\.com|login\.microsoftonline\.com)$/;
    const pageHost = (wcId) => { try { return hostOf(require('electron').webContents.fromId(wcId)?.getURL() || ''); } catch { return ''; } };
    const onSignIn = (d) => SIGN_IN.test(hostOf(d.url)) || (d.webContentsId && SIGN_IN.test(pageHost(d.webContentsId))) || SIGN_IN.test(hostOf(d.referrer || ''));
    const { onBeforeRequest, onHeadersReceived, onInjectCosmeticFilters } = blocker;
    blocker.onBeforeRequest = (d, cb) => (onSignIn(d) ? cb({}) : onBeforeRequest(d, cb));
    blocker.onHeadersReceived = (d, cb) => (onSignIn(d) ? cb({}) : onHeadersReceived(d, cb));
    blocker.onInjectCosmeticFilters = (e, url, msg) => (SIGN_IN.test(hostOf(url)) ? undefined : onInjectCosmeticFilters(e, url, msg));
    blocker.enableBlockingInSession(ses);
  } catch (e) { console.warn('Ad blocking unavailable:', e.message); }
}
// Video only: watch what each page loads; a plain stream (.m3u8 / .mp4, not YouTube or DRM
// services) is offered to the window so it can play in Sahra's own player.
const mediaHosts = new Map(); // host -> referer, for requests made by Sahra's player
const pageMediaHosts = new Map(); // webContentsId -> Set(host) of media files the page loaded
const NO_SNIFF = /(^|\.)(googlevideo\.com|youtube\.com|ytimg\.com|nflxvideo\.net|netflix\.com|primevideo\.com|aiv-cdn\.net|media-amazon\.com|disneyplus\.com|bamgrid\.com|dssott\.com|shahid\.net|mbc\.net)$/;
function setupSniffer(ses) {
  ses.webRequest.onResponseStarted({ urls: ['http://*/*', 'https://*/*'] }, (d) => {
    if (!d.webContentsId || d.resourceType === 'mainFrame' || d.statusCode >= 400) return;
    const host = hostOf(d.url);
    if (!host || NO_SNIFF.test(host)) return;
    const header = (n) => { const e = Object.entries(d.responseHeaders || {}).find(([k]) => k.toLowerCase() === n); return e ? String(e[1][0] || '').toLowerCase() : ''; };
    const type = header('content-type');
    const path_ = d.url.split('?')[0].toLowerCase();
    const isHls = /\.m3u8$/.test(path_) || /mpegurl/.test(type);
    const isSeg = /\.(ts|m4s|aac|key)$/.test(path_) || /mp2t/.test(type);
    const isFile = (/^video\/(mp4|webm|x-matroska)/.test(type) || /\.(mp4|webm|mkv)$/.test(path_)) && !/text|json|html/.test(type);
    if (!isHls && !isSeg && !isFile) return;
    if (!pageMediaHosts.has(d.webContentsId)) pageMediaHosts.set(d.webContentsId, new Set());
    pageMediaHosts.get(d.webContentsId).add(host);
    if (isSeg) return;
    const size = +header('content-length') || 0;
    if (isFile && size && size < 3e6 && !/content-range/.test(JSON.stringify(d.responseHeaders || {}).toLowerCase())) return; // short clips are usually ads
    let page = '';
    try { page = require('electron').webContents.fromId(d.webContentsId)?.getURL() || ''; } catch {}
    win?.webContents.send('media:found', { url: d.url, kind: isHls ? 'hls' : 'file', page, referer: d.referrer || page, wcId: d.webContentsId });
  });
}
// Before Sahra's player opens a found video: send the page as referer to every media host it used.
ipcMain.handle('media:prepare', (_e, { url, referer, wcId }) => {
  const ref = referer || url;
  mediaHosts.set(hostOf(url), ref);
  for (const h of pageMediaHosts.get(wcId) || []) mediaHosts.set(h, ref);
  return true;
});

ipcMain.handle('open-external', (_e, url) => { if (/^https?:/.test(url)) shell.openExternal(url); });
ipcMain.handle('platform', () => process.platform);
