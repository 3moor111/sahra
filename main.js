const { app, BrowserWindow, Menu, ipcMain, session, desktopCapturer, safeStorage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { autoUpdater } = require('electron-updater');
const { ElectronBlocker } = require('@ghostery/adblocker-electron');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Separate profile for testing (keeps the everyday sign-in and history untouched).
if (process.env.SAHRA_USER_DATA) app.setPath('userData', process.env.SAHRA_USER_DATA);
// Running from source (npm start) gets its own profile, so it never shares the installed app's
// sign-in: two copies refreshing the same Supabase token make Supabase cancel the login.
else if (!app.isPackaged) app.setPath('userData', app.getPath('userData') + ' Dev');

// Only one Sahra at a time (per profile). A second copy, from a double-click or the installer's
// "Run Sahra" after an update, would refresh the same sign-in token and get the account signed out.
if (!app.requestSingleInstanceLock()) {
  app.exit(0);
} else {
  app.on('second-instance', () => {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });
}

const WEB_PARTITION = 'persist:web'; // YouTube / Netflix / websites keep their own logins here
const ACCOUNTS_FILE = () => path.join(app.getPath('userData'), 'accounts.json');
let win;
const AUTH_HOSTS = /(^|\.)(accounts\.google\.com|google\.com|youtube\.com|appleid\.apple\.com|facebook\.com|login\.microsoftonline\.com|login\.live\.com)$/;
let pendingSourceId = null;

// ---------- Diagnostics: a short log of crashes and reloads (userData/diagnostics.log) ----------
// Kept small (the last ~200 KB) so a playback drop can be traced afterwards. No addresses with tokens.
function diag(...parts) {
  try {
    const file = path.join(app.getPath('userData'), 'diagnostics.log');
    try { if (fs.statSync(file).size > 200 * 1024) fs.writeFileSync(file, fs.readFileSync(file, 'utf8').slice(-100 * 1024)); } catch {}
    const clean = (v) => String(typeof v === 'object' ? JSON.stringify(v) : v).replace(/([?&][^=&]*(token|sig|key|auth)[^=&]*=)[^&\s"]+/gi, '$1…');
    fs.appendFileSync(file, `${new Date().toISOString()} ${parts.map(clean).join(' ')}\n`);
  } catch {}
}
let recovered = false; // the window was reloaded after its page crashed: the interface carries on playing
// Streaming platforms (the Streaming tab). Their sign-in and account pages also live on these sites.
const STREAM_SITES = { 'netflix.com': 'netflix', 'mbc.net': 'shahid', 'shahid.net': 'shahid', 'osnplus.com': 'osn', 'disneyplus.com': 'disney',
  'primevideo.com': 'prime', 'amazon.com': 'prime', 'watchit.com': 'watchit', 'yango.com': 'yango', 'apple.com': 'apple' };
const siteOf = (h) => String(h || '').toLowerCase().split('.').slice(-2).join('.');
const streamIdOf = (u) => { try { return STREAM_SITES[siteOf(new URL(u).hostname)] || null; } catch { return null; } };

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
  // If the interface itself crashes, bring it back and continue what was playing instead of leaving a
  // blank window (the start screen then resumes the last item, see App.init).
  win.webContents.on('render-process-gone', (_e, d) => {
    diag('window page gone', d.reason, 'exit', d.exitCode);
    if (d.reason === 'clean-exit' || win.isDestroyed()) return;
    recovered = true;
    setTimeout(() => { if (!win.isDestroyed()) win.reload(); }, 500);
  });
  win.webContents.on('unresponsive', () => diag('window page unresponsive'));
  win.webContents.on('responsive', () => diag('window page responsive again'));
  win.webContents.on('did-start-navigation', (d) => { if (d.isMainFrame && d.url.startsWith('file:')) diag('window loaded', recovered ? '(after crash)' : ''); });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Lock down every <webview>: our controller preload, no node.
  win.webContents.on('will-attach-webview', (_e, prefs, params) => {
    prefs.preload = path.join(__dirname, 'webview-preload.js');
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
    // Many sites play the film in an <iframe> from another site (an embed player): the preload runs there
    // too, so the room can see and drive that video.
    prefs.nodeIntegrationInSubFrames = true;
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
    // Streaming platforms keep their sign-in in cookies or in the page's own storage (WATCH IT keeps a token
    // there). Write both to disk soon after each page change and every minute while one is open, so a
    // sign-in is never lost if Sahra is closed suddenly.
    let saveSoon;
    const onStream = () => !!streamIdOf(wc.getURL());
    const save = () => { clearTimeout(saveSoon); saveSoon = setTimeout(() => { if (!wc.isDestroyed() && onStream()) flushWebLogins(); }, 3000); };
    wc.on('did-navigate', save);
    wc.on('did-navigate-in-page', save);
    const every = setInterval(() => { if (wc.isDestroyed()) return clearInterval(every); if (onStream()) flushWebLogins(); }, 60000);
    wc.once('destroyed', () => { clearInterval(every); clearTimeout(saveSoon); flushWebLogins(); });
  });
}

// Protected video (Netflix, Shahid, OSN+, Disney+…): Sahra runs on castlabs' Electron, which brings
// Google's Widevine module. It is installed (or updated) in the background on first start and then kept;
// wait for it before the window opens so streaming pages find it, but never block the app on it:
// offline on the very first start, Sahra still opens (protected video then waits for the next start).
function widevineReady() {
  const { components } = require('electron');
  if (!components) return Promise.resolve(); // stock Electron (no Widevine)
  return Promise.race([
    components.whenReady().catch((e) => console.warn('Widevine not ready:', e?.message || e)),
    new Promise((r) => setTimeout(r, 15000)),
  ]);
}

app.whenReady().then(widevineReady).then(() => {
  // No application menu: Sahra has its own controls, and the default menu's Reload (Ctrl+R / F5) and Close
  // (Ctrl+W) shortcuts work even inside a website, so a stray key press could restart the app mid-film.
  // macOS keeps its standard app and Edit menus (Quit, copy and paste).
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);
  diag('start', app.getVersion(), 'electron', process.versions.electron, 'widevine', require('electron').components ? 'yes' : 'no');
  app.on('render-process-gone', (_e, wc, d) => { if (wc.getType() !== 'window') diag(wc.getType(), 'page gone', d.reason, 'exit', d.exitCode, siteOf(hostOf(wc.getURL()))); });
  app.on('child-process-gone', (_e, d) => diag('process gone', d.type, d.reason, d.name || '', 'exit', d.exitCode));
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
  try { session.defaultSession.flushStorageData(); } catch {} // the app's own settings and history
  return Promise.all([ses.cookies.flushStore().catch(() => {}), Promise.resolve(ses.flushStorageData())]);
}
app.whenReady().then(() => {
  session.fromPartition(WEB_PARTITION).cookies.on('changed', (_e, cookie) => {
    const d = cookie.domain.replace(/^\./, '');
    if (!/(google|youtube)\.com$/.test(d) && !STREAM_SITES[siteOf(d)]) return;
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

// ---------- Streaming platforms: the email each one was signed in with ----------
// Only the email (or phone number) typed into a platform's own sign-in form is kept, never a password,
// encrypted like the IPTV logins. The site is taken from the page that sent it, not from the message.
const STREAM_FILE = () => path.join(app.getPath('userData'), 'stream-logins.json');
function loadStreamLogins() {
  try {
    const raw = fs.readFileSync(STREAM_FILE());
    return JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8')) || {};
  } catch { return {}; }
}
function saveStreamLogins(map) {
  const json = JSON.stringify(map);
  fs.writeFileSync(STREAM_FILE(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(json) : Buffer.from(json, 'utf8'));
  win?.webContents.send('stream:logins', map);
}
const LOGIN_ID = /^(?:[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}|\+?[0-9][0-9 ()-]{6,19})$/;
ipcMain.on('stream:email', (e, email) => {
  const id = streamIdOf(e.sender.getURL());
  email = String(email || '').trim();
  if (!id || !LOGIN_ID.test(email)) return;
  const map = loadStreamLogins();
  if (map[id] === email) return;
  map[id] = email;
  saveStreamLogins(map);
});
ipcMain.handle('stream:email:get', (e) => { const id = streamIdOf(e.sender.getURL()); return id ? loadStreamLogins()[id] || null : null; });
ipcMain.handle('stream:logins', () => loadStreamLogins());
ipcMain.handle('stream:forget', (_e, id) => { const map = loadStreamLogins(); delete map[id]; saveStreamLogins(map); return map; });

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

// ---------- Audio-only music (opt-in) ----------
// FRAGILE: this talks to YouTube's InnerTube /player as the visionOS client,
// which (as of late 2026) returns plain, unciphered audio stream URLs that need
// neither signature deobfuscation nor a PO token — the same client definition
// yt-dlp uses ("visionos"). YouTube can change, throttle or block this client at
// any time (some networks already cut its progressive URLs off after ~1 MiB);
// when it breaks, audio mode falls back to the embedded player automatically,
// and this section needs re-checking against yt-dlp's current visionos client.
// Re-implemented in JS from the client definition in ytm-rs (innertube.rs);
// the Rust code was not copied. No visitor data is sent: Sahra stores none.
const YTM_AUDIO_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const YTM_AUDIO_IOS_PRODUCER_UA = 'com.google.ios.youtubeproducer/0.147.945 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';
const YTM_AUDIO_CLIENTS = {
  visionos: { name: 'VISIONOS', id: '101', version: '1.02', ua: YTM_AUDIO_UA, model: 'RealityDevice17,1', os: 'visionOS', osVersion: '26.5.23O471' },
  // Made for Kids songs, which visionOS refuses: direct AAC files, no PO token or cipher.
  iosProducer: { name: 'IOS_PRODUCER', id: '92', version: '0.147.945', ua: YTM_AUDIO_IOS_PRODUCER_UA, model: 'iPhone16,2', os: 'iPhone', osVersion: '18.3.2.22D82' },
};

async function ytmAudioPlayer(videoId, client) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': client.ua,
        'X-YouTube-Client-Name': client.id,
        'X-YouTube-Client-Version': client.version,
        Origin: 'https://www.youtube.com',
      },
      body: JSON.stringify({
        context: { client: { clientName: client.name, clientVersion: client.version, deviceMake: 'Apple', deviceModel: client.model, userAgent: client.ua, osName: client.os, osVersion: client.osVersion, hl: 'en', gl: 'US' } },
        videoId,
        contentCheckOk: true,
        racyCheckOk: true,
      }),
    });
    if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
    const resp = await res.json();
    const status = resp.playabilityStatus || {};
    if (status.status !== 'OK') throw new Error(`${status.status || 'UNPLAYABLE'}: ${status.reason || 'no reason given'}`);
    return resp;
  } finally {
    clearTimeout(t);
  }
}

// A format's loudness relative to YouTube's -14 LUFS target (positive = louder),
// falling back to the track-level figure in playerConfig.audioConfig.
function ytmAudioLoudness(resp, format) {
  if (Number.isFinite(format?.loudnessDb)) return format.loudnessDb;
  const a = resp?.playerConfig?.audioConfig || {};
  const track = a.trackAbsoluteLoudnessLkfs ?? a.perceptualLoudnessDb;
  if (!Number.isFinite(track)) return null;
  return track - (a.loudnessTargetLkfs ?? -14);
}

// `xtags` (URL-safe base64 of a protobuf of key/value pairs) holds
// `acont=original` for a video's original audio track; a dub says `acont=dubbed`.
function ytmAudioIsOriginal(xtags) {
  try {
    const buf = Buffer.from(String(xtags).replace(/=+$/, ''), 'base64url');
    const needle = Buffer.concat([Buffer.from([0x05]), Buffer.from('acont'), Buffer.from([0x12, 0x08]), Buffer.from('original')]);
    return buf.indexOf(needle) !== -1;
  } catch { return false; }
}

// The audio format with `itag`, in the video's own language: the original track
// first (a dubbed video lists each itag once per language, dubs first), then the
// default track, then any.
function ytmAudioFormat(formats, itag) {
  const same = formats.filter((f) => f.itag === itag);
  return same.find((f) => f.xtags && ytmAudioIsOriginal(f.xtags))
    || same.find((f) => f.audioTrack?.audioIsDefault === true)
    || same[0] || null;
}

// The HLS audio playlist (itag 234, the AAC-LC of itag 140) out of the master
// manifest: what plays where YouTube cuts the visionOS progressive URLs off.
function ytmAudioHlsUrl(master, trackId) {
  if (typeof master !== 'string') return null;
  const group = 'GROUP-ID="234"';
  const renditions = master.split('\n').filter((l) => l.startsWith('#EXT-X-MEDIA:') && l.includes('TYPE=AUDIO') && l.includes(group) && l.includes('URI="'));
  if (!renditions.length) return null;
  const wanted = trackId ? `YT-EXT-AUDIO-CONTENT-ID="${trackId}"` : null;
  const line = (wanted && renditions.find((l) => l.includes(wanted))) || renditions[0];
  const m = /URI="([^"]+)"/.exec(line);
  if (!m) return null;
  try { return new URL(m[1], master).toString(); }
  catch { return m[1]; }
}

async function ytmAudioHlsFallback(resp, aacFormat) {
  const manifest = resp?.streamingData?.hlsManifestUrl;
  if (!manifest) return null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(manifest, { signal: ctrl.signal, headers: { 'User-Agent': YTM_AUDIO_UA } });
      if (!res.ok) return null;
      return ytmAudioHlsUrl(await res.text(), aacFormat?.audioTrack?.id);
    } finally { clearTimeout(t); }
  } catch { return null; }
}

// Best audio-only format: Opus 251 (~130 kbps free, ~256 kbps Premium) first,
// then AAC-LC 140, then HE-AAC 139. `want: 'aac'` takes AAC only (downloads).
function ytmAudioPick(resp, want) {
  const formats = resp?.streamingData?.adaptiveFormats || [];
  const itags = want === 'aac' ? [140, 139] : [251, 140, 139];
  for (const itag of itags) {
    const f = ytmAudioFormat(formats, itag);
    if (!f?.url) continue;
    const bitrate = f.averageBitrate || f.bitrate || 0;
    const duration = f.approxDurationMs ? Number(f.approxDurationMs) / 1000 : Number(resp?.videoDetails?.lengthSeconds || 0);
    return { url: f.url, itag, mimeType: f.mimeType || '', bitrate, duration, loudnessDb: ytmAudioLoudness(resp, f), opus: itag === 251, aacFormat: itag === 140 ? f : ytmAudioFormat(formats, 140) };
  }
  return null;
}

ipcMain.handle('ytm:audio', async (_e, { videoId, want }) => {
  if (typeof videoId !== 'string' || !/^[\w-]{6,20}$/.test(videoId)) throw new Error('Bad video id');
  let lastErr;
  // visionOS first; iOS Producer (AAC only) when it fails — e.g. Made for Kids.
  for (const [key, client] of Object.entries(YTM_AUDIO_CLIENTS)) {
    try {
      const resp = await ytmAudioPlayer(videoId, client);
      const picked = ytmAudioPick(resp, key === 'iosProducer' ? 'aac' : (want === 'aac' ? 'aac' : 'play'));
      if (!picked) throw new Error('no audio stream in player response');
      const { aacFormat, ...stream } = picked;
      // The HLS fallback is only fetched when the progressive URL exists but may
      // be cut off; a failed manifest fetch never fails the call.
      stream.hlsUrl = await ytmAudioHlsFallback(resp, aacFormat);
      stream.client = key;
      return stream;
    } catch (e) { lastErr = e; diag('ytm:audio', key, 'failed', e?.message || e); }
  }
  throw lastErr || new Error('Audio stream unavailable');
});

// ---------- Synced lyrics ----------
// Four sources, best result wins: Better Lyrics v2 (its own TTML and BiniLyrics,
// behind a Turnstile JWT), Unison (word-timed TTML/LRC when it has it), LRCLIB
// (free, public lyrics database) and NetEase Cloud Music (word-timed yrc and
// line-timed lrc, with translation and romanization). All are asked at once; one
// failing never fails the call.
const LYRICS_UA = 'Sahra (https://github.com/3moor111/sahra)';

// The song's title as the lyrics services know it: no "Artist - " prefix, no
// " - Topic" / "(Official Video)" style suffix, no "(Slowed)" / "(Nightcore)" speed
// marker. Other qualifiers ("(2022 Remaster)") are kept. The original title is
// untouched — it is only used for searching, never shown.
function bareTitle(title, artist) {
  let t = String(title || '').trim();
  const a = String(artist || '').trim();
  if (a && t.toLowerCase().startsWith(a.toLowerCase() + ' - ')) t = t.slice(a.length + 3).trim();
  const suffixes = [
    /\s+-\s+topic$/i,
    /\s*\(\s*official\s+(?:music\s+)?video\s*\)$/i,
    /\s*\(\s*official\s+audio\s*\)$/i,
    /\s*\(\s*official\s+lyric\s+video\s*\)$/i,
    /\s*\(\s*official\s+visualizer\s*\)$/i,
    /\s*\[\s*official\s+video\s*\]$/i,
    /\s*\[\s*official\s+audio\s*\]$/i,
    /\s+-\s*official\s+video$/i,
    /\s+-\s*official\s+audio$/i,
    /\s*[\(\[]\s*(?:super\s+slowed|slowed\s+down|slowed|sped\s+up|speed\s+up|nightcore|daycore)(?:\s*\+\s*reverb)?\s*[\)\]]$/i,
  ];
  for (;;) {
    const before = t;
    for (const re of suffixes) t = t.replace(re, '').trim();
    if (t === before) break;
  }
  return t;
}

// The first artist only: "A, B" / "A & B" / "A feat. B" all search as "A".
function firstArtist(artist) {
  return String(artist || '').split(/,|&|\bfeat\.?|\bft\.?|\bfeaturing\b/i)[0].trim();
}

// fetch with a timeout that never throws: any failure (network, timeout, non-2xx,
// bad JSON) is just "this source has nothing".
async function fetchJson(url, { timeoutMs = 10000, headers = {} } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
  finally { clearTimeout(t); }
}

// "[mm:ss.xx]" for an LRC stamp, and "<mm:ss.xx>" for an inline word tag.
function lrcStamp(ms) {
  const cs = Math.max(0, Math.round(ms / 10));
  return `[${String(Math.floor(cs / 6000)).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}]`;
}

// A TTML time: "0:01.640", "00:01.640", "1.640s", "1640ms", "90s", "1:02.345".
function ttmlTime(t) {
  const s = String(t || '').trim();
  if (!s) return 0;
  const suf = s.match(/^([\d.]+)\s*(ms|h|m|s)$/i);
  if (suf) return Math.round(parseFloat(suf[1]) * { ms: 1, h: 3600000, m: 60000, s: 1000 }[suf[2].toLowerCase()]);
  const parts = s.split(':').map((p) => parseFloat(p.replace(/[^\d.]/g, '')) || 0);
  if (parts.length === 1) return Math.round(parts[0] * 1000);
  if (parts.length === 2) return Math.round(parts[0] * 60000 + parts[1] * 1000);
  if (parts.length === 3) return Math.round(parts[0] * 3600000 + parts[1] * 60000 + parts[2] * 1000);
  return 0;
}

function decodeEntities(s) {
  return String(s || '').replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) => {
    if (e === 'amp') return '&';
    if (e === 'lt') return '<';
    if (e === 'gt') return '>';
    if (e === 'quot') return '"';
    if (e === 'apos') return "'";
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return m;
  });
}

function attrVal(attrs, name) {
  const m = String(attrs || '').match(new RegExp(`(?:^|\\s)(?:[A-Za-z][\\w.-]*:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
  return m ? (m[1] ?? m[2]) : null;
}

// The timed words inside one <p>: spans (possibly nested, e.g. background vocals
// wrapped in a role="x-bg" span) and the plain text between them, in document order.
// A part has { start, dur, text, bg, begin } — begin is null for untimed text.
function parseTtmlSpans(inner, lineStartMs) {
  const parts = [];
  let wordSynced = false;
  const stack = [];
  const pushText = (raw) => {
    const t = decodeEntities(raw);
    if (!t) return;
    const cur = stack[stack.length - 1];
    if (cur) cur.text += t;
    else parts.push({ start: lineStartMs, dur: 0, text: t, bg: false, begin: null });
  };
  const closeSpan = () => {
    const s = stack.pop();
    if (!s || !s.text) return;
    const begin = s.begin != null ? s.begin : lineStartMs;
    parts.push({ start: begin, dur: s.begin != null && s.end != null ? Math.max(0, s.end - s.begin) : 0, text: s.text, bg: s.bg, begin: s.begin });
    if (s.begin != null) wordSynced = true;
  };
  const tagRe = /<(\/?)(?:[A-Za-z][\w.-]*:)?(span|br)\b([^>]*)>/gi;
  let last = 0, m;
  while ((m = tagRe.exec(inner))) {
    pushText(inner.slice(last, m.index));
    const closing = !!m[1], name = m[2].toLowerCase(), attrs = m[3] || '';
    if (name === 'br') pushText('\n');
    else if (!closing) {
      const begin = attrVal(attrs, 'begin'), end = attrVal(attrs, 'end');
      stack.push({ begin: begin != null ? ttmlTime(begin) : null, end: end != null ? ttmlTime(end) : null, bg: /role\s*=\s*["']x-bg["']/.test(attrs), text: '' });
      if (/\/\s*$/.test(attrs)) closeSpan(); // self-closing <span ... />
    } else if (stack.length) closeSpan();
    last = tagRe.lastIndex;
  }
  pushText(inner.slice(last));
  while (stack.length) closeSpan();
  return { parts, wordSynced };
}

// Apple-style TTML (what Unison serves) to enhanced LRC, with no XML library — the
// main process has no DOM parser, so <p> and <span> are read with regexes.
// A word-timed line becomes "[mm:ss.xx]word <mm:ss.xx>word ...", a line-timed line
// "[mm:ss.xx]line". Translations / transliterations in the iTunes metadata are
// matched to lines by their key and returned as whole tracks when present.
function parseTtml(ttml) {
  const src = String(ttml || '');
  const langMatch = src.match(/<(?:tt|body)\b[^>]*\b(?:xml:)?lang\s*=\s*"([^"]+)"/i);
  const language = langMatch ? langMatch[1] : null;
  const extras = (tag) => {
    const sec = src.match(new RegExp(`<${tag}[\\s\\S]*?<\\/${tag}>`, 'i'));
    const map = new Map();
    if (!sec) return map;
    const re = /<text\b[^>]*\bfor\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/text>/gi;
    let m;
    while ((m = re.exec(sec[0]))) {
      const text = decodeEntities(m[2].replace(/<[^>]*>/g, '')).trim();
      if (text) map.set(m[1], text);
    }
    return map;
  };
  const translations = extras('translations');
  const transliterations = extras('transliterations');
  const lines = [];
  const pRe = /<(?:[A-Za-z][\w.-]*:)?p\b([^>]*)>([\s\S]*?)<\/(?:[A-Za-z][\w.-]*:)?p\s*>/gi;
  let m;
  while ((m = pRe.exec(src))) {
    const begin = attrVal(m[1], 'begin');
    if (begin == null) continue;
    const start = ttmlTime(begin);
    const { parts, wordSynced } = parseTtmlSpans(m[2], start);
    const text = parts.map((p) => p.text).join('');
    if (!text.trim()) continue;
    let line = lrcStamp(start);
    let lastStamp = start;
    for (const part of parts) {
      if (part.begin != null && part.begin !== lastStamp) {
        line += `<${lrcStamp(part.begin).slice(1, -1)}>`;
        lastStamp = part.begin;
      }
      line += part.text;
    }
    lines.push({ synced: line, text: text.trim(), wordSynced, key: attrVal(m[1], 'key') });
  }
  if (!lines.length) return null;
  const out = {
    synced: lines.map((l) => l.synced).join('\n'),
    plain: lines.map((l) => l.text).join('\n'),
    wordSynced: lines.some((l) => l.wordSynced),
  };
  if (language) out.language = language;
  if (translations.size) {
    const t = lines.map((l) => (l.key && translations.get(l.key)) || '').join('\n').trim();
    if (t) out.translation = t;
  }
  if (transliterations.size) {
    const r = lines.map((l) => (l.key && transliterations.get(l.key)) || '').join('\n').trim();
    if (r) out.romanization = r;
  }
  return out;
}

// LRC (timed or enhanced) to plain words: drop line stamps, metadata tags and
// inline word tags, drop lines left empty.
function lrcToPlain(text) {
  return String(text || '').split('\n')
    .map((l) => l.replace(/^\s*(?:\[[^\]]*\])+/g, '').replace(/<\d{1,2}:\d{2}[.:]\d{2,3}>/g, '').trim())
    .filter(Boolean).join('\n');
}

const hasInlineWordTags = (s) => /<\d{1,2}:\d{2}[.:]\d{2,3}>/.test(s || '');

function unisonCandidate(data) {
  if (!data || typeof data !== 'object') return null;
  const text = data.lyrics;
  if (typeof text !== 'string' || !text.trim()) return null;
  const language = typeof data.language === 'string' && data.language ? data.language : undefined;
  if (data.format === 'ttml') {
    const parsed = parseTtml(text);
    if (!parsed) return null;
    return { ...parsed, source: 'unison', ...(language ? { language } : {}) };
  }
  if (data.format === 'lrc') {
    if (!/^\s*\[\d{1,2}:\d{2}[.:]\d{2}/m.test(text)) {
      // No time stamps at all: plain text wearing an "lrc" label.
      return { synced: '', plain: lrcToPlain(text) || text.trim(), wordSynced: false, source: 'unison', ...(language ? { language } : {}) };
    }
    return {
      synced: text.trim(),
      plain: lrcToPlain(text),
      wordSynced: data.syncType === 'richsync' || hasInlineWordTags(text),
      source: 'unison',
      ...(language ? { language } : {}),
    };
  }
  if (data.format === 'plain') {
    return { synced: '', plain: text.trim(), wordSynced: false, source: 'unison', ...(language ? { language } : {}) };
  }
  return null;
}

async function fetchUnison({ videoId, bare, artist, album, durationSecs }) {
  if (!videoId) return null; // Unison is keyed on the YouTube video id.
  const q = new URLSearchParams({ v: videoId, song: bare, artist });
  if (durationSecs) q.set('duration', String(durationSecs));
  if (album) q.set('album', album);
  const json = await fetchJson('https://unison.betterlyrics.org/lyrics?' + q, { timeoutMs: 10000 });
  if (!json || !json.success || !json.data) return null; // 404 is "no lyrics".
  return unisonCandidate(json.data);
}

function lrclibCandidate(hit) {
  if (!hit || typeof hit !== 'object' || hit.instrumental) return null;
  const synced = typeof hit.syncedLyrics === 'string' ? hit.syncedLyrics.trim() : '';
  const plain = typeof hit.plainLyrics === 'string' ? hit.plainLyrics.trim() : '';
  if (!synced && !plain) return null;
  return { synced, plain: plain || lrcToPlain(synced), wordSynced: hasInlineWordTags(synced), source: 'lrclib' };
}

// LRCLIB's best search hit, not its first: instrumental hits are out; when the
// song's length is known, hits within 3 s of it win — and when none is, any hit
// with synced lyrics wins over any plain one. Then the closest length.
function pickLrclibHit(hits, durationSecs) {
  const list = (Array.isArray(hits) ? hits : []).filter((h) => h && !h.instrumental && (h.syncedLyrics || h.plainLyrics));
  if (!list.length) return null;
  const delta = (h) => (durationSecs && typeof h.duration === 'number' ? Math.abs(h.duration - durationSecs) : Infinity);
  const inRange = list.filter((h) => delta(h) <= 3);
  const pool = inRange.length ? inRange : list;
  pool.sort((a, b) => ((a.syncedLyrics ? 0 : 1) - (b.syncedLyrics ? 0 : 1)) || (delta(a) - delta(b)));
  return pool[0];
}

async function fetchLrclib({ bare, artist, album, durationSecs }) {
  const headers = { 'User-Agent': LYRICS_UA };
  const getQ = new URLSearchParams({ track_name: bare, artist_name: artist });
  if (album) getQ.set('album_name', album);
  if (durationSecs) getQ.set('duration', String(durationSecs));
  const exact = await fetchJson('https://lrclib.net/api/get?' + getQ, { timeoutMs: 10000, headers });
  const fromGet = lrclibCandidate(exact);
  if (fromGet) return fromGet;
  const list = await fetchJson('https://lrclib.net/api/search?' + new URLSearchParams({ track_name: bare, artist_name: artist }), { timeoutMs: 10000, headers });
  return lrclibCandidate(pickLrclibHit(list, durationSecs));
}

// ---------- Better Lyrics v2 (needs a Turnstile JWT) ----------
// The v2 API streams its providers as server-sent events; the token for it comes
// from exchanging a Cloudflare Turnstile token, which only a real browser engine
// can obtain — so the challenge page runs in a hidden Electron window, the way
// ytm-rs does it in WebView2. Nothing here solves or forges the challenge: the
// widget runs the page's own Turnstile and reports its token. The JWT is cached
// in userData (it lasts 24 h); a failed challenge is not retried for 15 minutes,
// so every song doesn't pop a window. If the challenge can't be completed, v2
// just yields nothing and the other sources carry the call.
const BLYRICS_API = 'https://lyrics.api.dacubeking.com/';
const BLYRICS_CHALLENGE = BLYRICS_API + 'challenge';
const CHALLENGE_SHOW_AFTER_MS = 15000; // loaded this long with no token: show it
const CHALLENGE_GIVE_UP_MS = 120000;
const CHALLENGE_RETRY_MS = 15 * 60 * 1000;
const LYRICS_JWT_FILE = () => path.join(app.getPath('userData'), 'lyrics_jwt');

// Seconds until a JWT's `exp`, from its payload alone (no verification needed:
// the API rejects an expired one and the call is retried with a fresh token).
function jwtSecondsLeft(jwt) {
  try {
    const payload = String(jwt || '').split('.')[1];
    if (!payload) return 0;
    const json = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const exp = typeof json.exp === 'number' ? json.exp : 0;
    return exp - Math.floor(Date.now() / 1000);
  } catch { return 0; }
}

function loadLyricsJwt() {
  try {
    const jwt = fs.readFileSync(LYRICS_JWT_FILE(), 'utf8').trim();
    return jwtSecondsLeft(jwt) > 3600 ? jwt : null;
  } catch { return null; }
}

function saveLyricsJwt(jwt) {
  try { fs.writeFileSync(LYRICS_JWT_FILE(), jwt); } catch {}
}

let lyricsJwtCache = null;
let lyricsChallengeFailedAt = 0;
let turnstileFlight = null; // the challenge running now, if any (shared by callers)

function showTurnstileWindow(win) {
  if (!win || win.isDestroyed() || win.isVisible()) return;
  // Shown unfocusable so it never steals the keyboard from the app the user is
  // in, then focusable again so a click on it works as usual.
  win.setFocusable(false);
  win.show();
  win.setAlwaysOnTop(true);
  win.setFocusable(true);
}

// The challenge page's Turnstile messages, forwarded by turnstile-preload.js.
function routeTurnstileMessage(msg) {
  const flight = turnstileFlight;
  if (!flight || !msg || typeof msg !== 'object') return;
  switch (msg.type) {
    case 'turnstile-token':
      if (typeof msg.token === 'string' && msg.token) flight.resolve(msg.token);
      break;
    case 'turnstile-error':
      flight.reject(new Error(`challenge error ${msg.error || 'unknown'}`));
      break;
    case 'turnstile-timeout':
      flight.reject(new Error('challenge timed out'));
      break;
    case 'turnstile-interactive':
      showTurnstileWindow(flight.win);
      break;
    case 'turnstile-expired':
      // Expired before use: ask the widget for a fresh token.
      if (flight.win && !flight.win.isDestroyed()) {
        flight.win.webContents.executeJavaScript('if (window.turnstile) { turnstile.reset(); }').catch(() => {});
      }
      break;
    default:
      break;
  }
}
ipcMain.on('lyrics:turnstile', (_e, msg) => routeTurnstileMessage(msg));

function obtainTurnstileToken() {
  if (turnstileFlight) return turnstileFlight.promise;
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  const flight = { promise, resolve, reject, win: null, showTimer: null, giveUpTimer: null };
  turnstileFlight = flight;
  const done = () => {
    if (turnstileFlight === flight) turnstileFlight = null;
    clearTimeout(flight.showTimer);
    clearTimeout(flight.giveUpTimer);
    if (flight.win && !flight.win.isDestroyed()) flight.win.destroy();
  };
  flight.resolve = (token) => { done(); resolve(token); };
  flight.reject = (err) => { done(); reject(err); };
  let win;
  try {
    win = new BrowserWindow({
      width: 360, height: 160, show: false, focusable: false,
      title: 'Sahra — lyrics verification',
      webPreferences: {
        preload: path.join(__dirname, 'turnstile-preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: false,
        partition: 'persist:lyrics-verify', // its own cookies, kept between runs
      },
    });
  } catch (e) {
    flight.reject(e);
    return promise;
  }
  flight.win = win;
  win.center();
  flight.giveUpTimer = setTimeout(() => flight.reject(new Error('timed out waiting for verification')), CHALLENGE_GIVE_UP_MS);
  win.webContents.once('did-finish-load', () => {
    flight.showTimer = setTimeout(() => showTurnstileWindow(win), CHALLENGE_SHOW_AFTER_MS);
  });
  win.on('closed', () => flight.reject(new Error('verification window closed')));
  win.loadURL(BLYRICS_CHALLENGE).catch((e) => flight.reject(e));
  return promise;
}

// A valid JWT, from memory or disk, or by running the Turnstile challenge.
async function betterLyricsJwt(forceNew) {
  if (!forceNew && lyricsJwtCache && jwtSecondsLeft(lyricsJwtCache) > 60) return lyricsJwtCache;
  if (!forceNew) {
    const cached = loadLyricsJwt();
    if (cached) { lyricsJwtCache = cached; return cached; }
  }
  if (Date.now() - lyricsChallengeFailedAt < CHALLENGE_RETRY_MS) throw new Error('lyrics verification failed recently; retrying later');
  try {
    const token = await obtainTurnstileToken();
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    let res;
    try {
      res = await fetch(BLYRICS_API + 'verify-turnstile', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
    } finally { clearTimeout(t); }
    if (!res.ok) throw new Error(`verify-turnstile answered ${res.status}`);
    const json = await res.json().catch(() => null);
    const jwt = json && json.jwt;
    if (typeof jwt !== 'string' || !jwt) throw new Error('no JWT in response');
    lyricsJwtCache = jwt;
    saveLyricsJwt(jwt);
    return jwt;
  } catch (e) {
    lyricsChallengeFailedAt = Date.now();
    throw e;
  }
}

// The v2 stream's providers, as SSE events. Better Lyrics' own TTML (golyrics)
// and BiniLyrics (binimum) reuse parseTtml; LRCLib's entries are the same lyrics
// the direct LRCLib call asks for. KuGou (kugou) and QQ (qq) are skipped — QQ's
// QRC format would need its own parser.
function parseBetterLyricsStream(body) {
  const out = [];
  for (const block of String(body || '').split(/\n\n|\r\n\r\n/)) {
    let event = '', data = '';
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data += line.slice(5).trim();
    }
    if (!data || data === '[DONE]') continue;
    let v;
    try { v = JSON.parse(data); } catch { continue; }
    if (event === 'metadata') continue;
    const r = (v && v.results) || {};
    const str = (k) => (typeof r[k] === 'string' && r[k].trim() ? r[k] : null);
    if (v.provider === 'golyrics' || v.provider === 'binimum') {
      const raw = str('lyrics');
      if (!raw) continue;
      let ttml = raw;
      try { const j = JSON.parse(raw); if (typeof j.ttml === 'string') ttml = j.ttml; } catch {}
      const parsed = parseTtml(ttml);
      if (parsed) out.push({ ...parsed, source: 'betterlyrics' });
    } else if (v.provider === 'lrclib') {
      const synced = str('synced');
      const plain = str('plain');
      if (synced || plain) {
        out.push({ synced: synced || '', plain: plain || (synced ? lrcToPlain(synced) : ''), wordSynced: hasInlineWordTags(synced || ''), source: 'lrclib' });
      }
    }
  }
  return out;
}

// Every provider the v2 stream has for the song (usually none or one), as an
// array — [] when there is no token, the stream fails, or it has nothing.
async function fetchBetterLyrics({ videoId, bare, artist, album, durationSecs }) {
  if (!videoId) return [];
  let jwt;
  try { jwt = await betterLyricsJwt(false); } catch { return []; }
  for (let attempt = 0; attempt < 2; attempt++) {
    const form = new URLSearchParams({ videoId });
    if (bare) form.set('song', bare);
    if (artist) form.set('artist', artist);
    if (durationSecs) form.set('duration', String(durationSecs));
    if (album) form.set('album', album);
    form.set('alwaysFetchMetadata', 'false');
    form.set('token', jwt);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 20000);
    let res;
    try {
      res = await fetch(BLYRICS_API + 'v2/lyrics', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': LYRICS_UA },
        body: form.toString(),
      });
    } catch { clearTimeout(t); return []; }
    clearTimeout(t);
    if (res.status === 403 && attempt === 0) {
      // A stale or rejected JWT: solve once more and retry.
      try { jwt = await betterLyricsJwt(true); } catch { return []; }
      continue;
    }
    if (!res.ok) return [];
    const body = await res.text().catch(() => '');
    return parseBetterLyricsStream(body);
  }
  return [];
}


// ---------- NetEase Cloud Music ----------
// Search, then the matched recording's lyrics in every timing it has: word-timed
// `yrc`, line-timed `lrc`, and its translation (`tlyric` / `ytlrc`) and
// romanization (`romalrc` / `yromalrc`). The matching follows ytm-rs's
// `netease_matches`: the same title (or the title before its translation, or one
// of the hit's other names), an artist going by the artist's name, and a length
// within 4 s. Only synced lyrics count — a plain-only answer is dropped, so
// NetEase never beats a word-synced result from the other sources, but it does
// beat plain text. Re-implemented in JS from the idea, not copied from the Rust.
const NETEASE_API = 'https://music.163.com';
const NETEASE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const NETEASE_HEADERS = { Referer: NETEASE_API, 'User-Agent': NETEASE_UA };
const NETEASE_VERSION_WORDS = ['live', 'remix', 'mix', 'edit', 'slowed', 'sped', 'speed', 'nightcore', 'daycore', 'reverb', 'acoustic', 'instrumental', 'inst', 'version', 'ver', 'cover', 'demo', 'karaoke', 'remaster', 'remastered'];

// A name for comparing: letters and digits only, in one width and case, with
// "Slowed Down" and "Speed Up" spelt as the shorter forms other releases use.
function neteaseNorm(name) {
  return String(name || '').normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
    .replace(/sloweddown/g, 'slowed').replace(/speedup/g, 'spedup');
}

// A NetEase song's or artist's name and its other names, for comparing.
function neteaseNames(v) {
  if (!v || typeof v !== 'object') return [];
  const out = [];
  if (typeof v.name === 'string') out.push(neteaseNorm(v.name));
  for (const k of ['alia', 'alias', 'tns', 'transNames']) {
    const arr = v[k];
    if (Array.isArray(arr)) for (const n of arr) if (typeof n === 'string') out.push(neteaseNorm(n));
  }
  return out.filter(Boolean);
}

// Latin letters, accented ones too.
function isLatinScript(s) {
  return [...String(s || '')].filter((c) => /\p{L}/u.test(c))
    .every((c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= 'À' && c <= 'ɏ') || (c >= 'Ḁ' && c <= 'ỿ'));
}

// The title before its translation: "晴天" for "晴天 (Sunny Day)" and for
// "孤勇者 - Warrior of the Darkness". Only a title in another script has one,
// and a bracket or dash naming a version ("(Live)", "- Slowed") isn't one.
function neteaseBase(title) {
  const t = String(title || '').normalize('NFKC').trimEnd();
  if (!t) return null;
  let base = null, extra = null;
  const openIdx = Math.max(t.lastIndexOf('('), t.lastIndexOf('['));
  if (openIdx >= 0 && (t.endsWith(')') || t.endsWith(']'))) {
    base = t.slice(0, openIdx);
    extra = t.slice(openIdx + 1, -1);
  } else {
    for (const dash of [' - ', ' – ', ' — ']) {
      const i = t.lastIndexOf(dash);
      if (i < 0) continue;
      const e = t.slice(i + dash.length);
      if ([...e].some((c) => /\p{L}/u.test(c)) && isLatinScript(e)) { base = t.slice(0, i); extra = e; }
      break;
    }
  }
  if (base == null) return null;
  const ex = extra.toLowerCase();
  const version = ex.split(/[^a-z0-9]+/).some((w) => NETEASE_VERSION_WORDS.includes(w))
    || ['版', '现场', '現場', '伴奏', '翻唱'].some((w) => ex.includes(w));
  if (version) return null;
  if (![...base].some((c) => /\p{L}/u.test(c)) || isLatinScript(base)) return null;
  const b = base.trimEnd();
  return neteaseBase(b) || b;
}

// The NetEase recordings that are this song, best first: the same title (or the
// title before its translation, or one of the hit's other names), an artist going
// by the artist's name, and a length within 4 s. Slowed and sped-up releases say
// so in their titles, so they only match their own entry. When the artist is
// written in another script ("Kenshi Yonezu" for 米津玄師), the title has to
// match, the length be within a second, and every such hit be by the same
// artist. After the best come its other releases: the same name by the same
// artists, within a second of its length.
function neteaseMatches(hits, title, artist, durationMs) {
  const titles = [title, neteaseBase(title)].map((t) => neteaseNorm(t)).filter(Boolean);
  const artistNorm = neteaseNorm(artist);
  const artistLatin = isLatinScript(artist);
  if (!titles.length || !artistNorm) return [];
  const all = [], named = [], byLength = [];
  for (const song of Array.isArray(hits) ? hits : []) {
    if (!song || typeof song !== 'object') continue;
    const id = song.id;
    const length = typeof song.dt === 'number' ? song.dt : (typeof song.duration === 'number' ? song.duration : null);
    if (typeof id !== 'number' || typeof length !== 'number') continue;
    const delta = durationMs ? Math.abs(length - durationMs) : 0;
    if (durationMs && delta > 4000) continue;
    const artists = Array.isArray(song.ar) ? song.ar : (Array.isArray(song.artists) ? song.artists : []);
    const names = neteaseNames(song);
    if (!names.some((n) => titles.includes(n))) continue;
    const first = (artists[0] && typeof artists[0].name === 'string') ? artists[0].name : '';
    const credits = artists.map((a) => neteaseNorm(a && a.name)).sort();
    const shortened = !names.includes(titles[0]);
    const name = neteaseNorm(song.name);
    const aliased = !titles.includes(name);
    const hit = { shortened, aliased, delta, id, length, name, first, credits };
    if (artists.some((a) => neteaseNames(a).includes(artistNorm))) named.push(all.length);
    else if (first && delta <= 1000 && isLatinScript(first) !== artistLatin) byLength.push(all.length);
    all.push(hit);
  }
  // By length alone, only when every such hit is by one artist.
  const picks = (named.length || byLength.some((_, i, arr) => i > 0 && all[arr[i]].first !== all[arr[i - 1]].first)) ? named : byLength;
  if (!picks.length) return [];
  const cmp = (a, b) => ((a.shortened - b.shortened) || (a.aliased - b.aliased) || (a.delta - b.delta) || (a.id - b.id));
  const best = picks.map((i) => all[i]).reduce((a, b) => (cmp(a, b) <= 0 ? a : b));
  const same = all.filter((h) => h.name === best.name && h.credits.join('\n') === best.credits.join('\n') && Math.abs(h.length - best.length) <= 1000);
  same.sort((a, b) => ((a.id !== best.id) - (b.id !== best.id)) || (a.delta - b.delta) || (a.id - b.id));
  return same.map((h) => h.id);
}

// Credit lines ("作词 : …", "Written by: …") that NetEase puts in the lyrics.
const NETEASE_WRITER_TAGS = ['词', '詞', '作词', '作詞', '曲', '作曲', '词曲', '詞曲', '作词作曲', '作詞作曲', 'writtenby', 'lyricsby', 'composedby', 'lyricist', 'composer'];
const NETEASE_CREDIT_TAGS = ['编曲', '編曲', '和声', '和聲', '混音', '吉他', '制作人', '製作人', '演唱', '原唱', '翻唱', '后期', '後期', '和音', '录音', '錄音', '策划', '策劃', '伴奏', '美工', '海报', '海報', '旁白', 'producedby', 'arrangedby', 'mixing', 'mastering', 'vocal', 'vocals', 'guitar', 'bass', 'drums', 'producer', 'arranger'];
const NETEASE_CREDIT_SUFFIXES = ['词', '詞', '曲', '声', '聲', '音'];

function splitLabel(t) {
  const i = String(t).search(/[:：]/);
  if (i < 0) return null;
  const name = String(t).slice(0, i), rest = String(t).slice(i + 1).trimStart();
  return (name && rest) ? [name, rest] : null;
}

function isCreditLabel(t) {
  const n = String(t || '').toLowerCase().replace(/\s+/g, '');
  if (NETEASE_WRITER_TAGS.includes(n) || NETEASE_CREDIT_TAGS.includes(n)) return true;
  const pieces = n.replace(/[a-z]/g, '').split(/[/&、,，・·]/).filter(Boolean);
  if (!pieces.length) return false;
  return pieces.every((p) => NETEASE_WRITER_TAGS.includes(p) || NETEASE_CREDIT_TAGS.includes(p)
    || ([...p].length <= 4 && NETEASE_CREDIT_SUFFIXES.some((s) => p.endsWith(s))));
}

// A "Label: names" credit line rather than a lyric.
function isCreditLine(t) {
  const s = splitLabel(String(t || '').trim());
  return !!s && isCreditLabel(s[0]);
}

// Lines of NetEase's own that aren't lyrics: who holds the rights, and "pure
// music, enjoy" on instrumentals.
function isNeteaseNotice(t) {
  const s = String(t || '').trim();
  if (s.includes('纯音乐，请欣赏')) return true;
  const l = splitLabel(s);
  return !!l && l[0].includes('版权');
}

const LRC_META_TAGS = new Set(['ti', 'ar', 'al', 'au', 'lr', 'length', 'by', 'offset', 're', 'tool', 've', '#']);

// Plain LRC to [{ start (ms), text }], one entry per row (its earliest stamp).
// Metadata tags ([ti:…], [by:…]) and empty rows are dropped.
function parseLrcLines(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const a = raw.trim();
    const meta = a.match(/^\[([A-Za-z_#][\w#]*):[^\]]*\]$/);
    if (meta && LRC_META_TAGS.has(meta[1].toLowerCase())) continue;
    const stamps = [...a.matchAll(/\[(\d+:\d+(?:[.:]\d+)?)\]/g)];
    if (!stamps.length) continue;
    const start = Math.min(...stamps.map((m) => ttmlTime(m[1])));
    const line = a.replace(/\[\d+:\d+(?:[.:]\d+)?\]/g, '').trim();
    if (line) out.push({ start, text: line });
  }
  return out;
}

// NetEase's word-timed `yrc`: `[start,dur](start,dur,0)word(start,dur,0)word…`
// a line, in ms. Returns [{ start, dur, text, words: [{ t, dur, text }] }].
function parseYrc(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (!line.startsWith('[')) continue;
    const close = line.indexOf(']');
    if (close < 0) continue;
    const head = line.slice(1, close).split(',');
    const start = Number(head[0]), dur = Number(head[1]);
    if (!Number.isFinite(start) || !Number.isFinite(dur) || start < 0 || start > 86400000 || dur < 0 || dur > 86400000) continue;
    let rest = line.slice(close + 1);
    const words = [];
    let cur = null;
    while (rest.length) {
      const m = rest.match(/^\((\d+),(\d+),\d+\)/);
      if (m) {
        cur = { t: Number(m[1]), dur: Number(m[2]), text: '' };
        words.push(cur);
        rest = rest.slice(m[0].length);
      } else {
        if (cur) cur.text += rest[0];
        rest = rest.slice(1);
      }
    }
    const text = words.map((w) => w.text).join('').trim();
    if (!text || isCreditLine(text) || isNeteaseNotice(text)) continue;
    out.push({ start, dur, text, words: words.filter((w) => w.text) });
  }
  return out;
}

// NetEase's lyrics in every timing it has: word-timed (`yrc`), by line (`lrc`),
// or nothing when its `lrc` has no times — a plain-only answer is dropped, so
// this returns null unless some line is actually timed.
function neteaseLyrics(value, songMs) {
  if (!value || typeof value !== 'object') return null;
  const track = (k) => (value[k] && typeof value[k].lyric === 'string' ? value[k].lyric : '');
  // The credit lines are JSON; the rest is LRC.
  const lrcOnly = (t) => String(t || '').split('\n').filter((l) => !l.trimStart().startsWith('{')).join('\n');
  const clean = (lines) => lines.filter((l) => l.text && !isCreditLine(l.text) && !isNeteaseNotice(l.text));
  // One extra track's text per main line: the extra stamped nearest it, within
  // 80 ms. A line takes one.
  const aligned = (main, extras) => {
    const got = main.map(() => '');
    for (const e of extras) {
      let best = -1, bestDelta = 81;
      main.forEach((l, i) => { const d = Math.abs(l.start - e.start); if (d < bestDelta) { bestDelta = d; best = i; } });
      if (best >= 0 && !got[best]) got[best] = e.text;
    }
    return got;
  };
  const joinTrack = (arr) => arr.join('\n').trim();

  const lrcLines = clean(parseLrcLines(lrcOnly(track('lrc'))));
  const yrcLines = parseYrc(track('yrc'));
  const lrcTranslation = aligned(lrcLines, clean(parseLrcLines(lrcOnly(track('tlyric')))));
  const lrcRomanization = aligned(lrcLines, clean(parseLrcLines(lrcOnly(track('romalrc')))));
  // Word lines take their own timed extras first (ytlrc/yromalrc); what they
  // lack comes from the line track's extras for the same words — in order when
  // both have the same lines, else the nearest within a second.
  const fillFromLrc = (wordExtras, lrcExtras) => {
    const inOrder = lrcLines.length === yrcLines.length && lrcLines.every((l, i) => neteaseNorm(l.text) === neteaseNorm(yrcLines[i].text));
    return yrcLines.map((wl, i) => {
      if (wordExtras[i]) return wordExtras[i];
      if (inOrder) return lrcExtras[i] || '';
      const same = lrcLines.map((l, j) => ({ l, extra: lrcExtras[j] }))
        .filter((x) => x.extra && neteaseNorm(x.l.text) === neteaseNorm(wl.text) && Math.abs(x.l.start - wl.start) <= 1000)
        .sort((a, b) => Math.abs(a.l.start - wl.start) - Math.abs(b.l.start - wl.start))[0];
      return same ? same.extra : '';
    });
  };
  const wordTranslation = fillFromLrc(aligned(yrcLines, clean(parseLrcLines(lrcOnly(track('ytlrc'))))), lrcTranslation);
  const wordRomanization = fillFromLrc(aligned(yrcLines, clean(parseLrcLines(lrcOnly(track('yromalrc'))))), lrcRomanization);

  if (yrcLines.length) {
    const synced = yrcLines.map((l) => {
      let line = lrcStamp(l.start);
      for (const w of l.words) line += `<${lrcStamp(w.t).slice(1, -1)}>${w.text}`;
      return line;
    }).join('\n');
    const out = { synced, plain: yrcLines.map((l) => l.text).join('\n'), wordSynced: true, source: 'netease' };
    const tr = joinTrack(wordTranslation);
    const ro = joinTrack(wordRomanization);
    if (tr) out.translation = tr;
    if (ro) out.romanization = ro;
    return out;
  }
  // An untimed `lrc` comes as bare lines, or every line at one time.
  const starts = lrcLines.map((l) => l.start);
  const timed = starts.some((s, i) => i > 0 && s !== starts[0]) || (starts.length === 1 && starts[0] > 0);
  if (!timed) return null;
  const out = {
    synced: lrcLines.map((l) => lrcStamp(l.start) + l.text).join('\n'),
    plain: lrcLines.map((l) => l.text).join('\n'),
    wordSynced: false, source: 'netease',
  };
  const tr = joinTrack(lrcTranslation);
  const ro = joinTrack(lrcRomanization);
  if (tr) out.translation = tr;
  if (ro) out.romanization = ro;
  return out;
}

async function fetchNetEase({ bare, artist, durationSecs }) {
  if (!bare || !artist) return null;
  const durationMs = durationSecs ? durationSecs * 1000 : 0;
  // Searched by the title before its translation: "孤勇者 - Warrior of the
  // Darkness" finds nothing.
  const query = `${neteaseBase(bare) || bare} ${artist}`;
  const found = await fetchJson(NETEASE_API + '/api/cloudsearch/pc?' + new URLSearchParams({ s: query, type: '1', limit: '10' }), { timeoutMs: 10000, headers: NETEASE_HEADERS });
  const songs = found && found.result && found.result.songs;
  const ids = neteaseMatches(songs, bare, artist, durationMs);
  if (!ids.length) return null;
  const lyric = (id) => fetchJson(NETEASE_API + '/api/song/lyric/v1?' + new URLSearchParams({ id: String(id), lv: '-1', tv: '-1', rv: '-1', yv: '-1' }), { timeoutMs: 10000, headers: NETEASE_HEADERS });
  const first = await lyric(ids[0]);
  let best = first ? neteaseLyrics(first, durationMs) : null;
  if (best && best.wordSynced) return best;
  // A single can have its lyrics line by line where the album has each word
  // timed ("Lemon"): up to two more releases are asked for those. Only their
  // word timing is taken here — the whole word-timed answer replaces the
  // line-timed one, rather than merging the two releases' extras.
  for (const id of ids.slice(1, 3)) {
    const other = await lyric(id);
    const cand = other ? neteaseLyrics(other, durationMs) : null;
    if (cand && cand.wordSynced) return cand;
  }
  return best;
}

// Word-synced beats line-synced beats plain; within the same rank the better
// source wins: Better Lyrics v2, then Unison, then LRCLib, then NetEase.
// NetEase only counts when it has synced lyrics, and never beats a word-synced
// result from the others — but it does beat plain text.
const LYRICS_SOURCE_ORDER = ['betterlyrics', 'unison', 'lrclib', 'netease'];
function lyricsRank(c) {
  if (c.source === 'netease') return c.synced ? 1 : 2;
  return c.wordSynced ? 0 : (c.synced ? 1 : 2);
}

ipcMain.handle('lyrics', async (_e, { title, artist, album, duration, videoId }) => {
  const main = firstArtist(artist);
  const bare = bareTitle(title, main);
  if (!bare) return null;
  const durationSecs = duration ? Math.round(duration) : 0;
  const settled = await Promise.allSettled([
    fetchUnison({ videoId, bare, artist: main, album, durationSecs }).then((c) => (c ? [c] : [])),
    fetchLrclib({ bare, artist: main, album, durationSecs }).then((c) => (c ? [c] : [])),
    fetchBetterLyrics({ videoId, bare, artist: main, album, durationSecs }),
    fetchNetEase({ bare, artist: main, durationSecs }).then((c) => (c ? [c] : [])),
  ]);
  const candidates = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).filter(Boolean);
  candidates.sort((a, b) => (lyricsRank(a) - lyricsRank(b)) || (LYRICS_SOURCE_ORDER.indexOf(a.source) - LYRICS_SOURCE_ORDER.indexOf(b.source)));
  return candidates[0] || null;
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

// The Sahra account sign-in (Supabase session). It used to live in the window's localStorage, which
// Chromium writes to disk only every so often: closing the app soon after Supabase handed out a new
// refresh token left the old one on disk, Supabase rejected it on the next start (a used refresh token
// cancels the login) and the app asked to sign in again. Kept here instead, encrypted like the other
// logins and written to disk at once.
const AUTH_FILE = () => path.join(app.getPath('userData'), 'auth-session.json');
let authCache = null;
function authLoad() {
  if (authCache) return authCache;
  try {
    const raw = fs.readFileSync(AUTH_FILE());
    authCache = JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8')) || {};
  } catch { authCache = {}; }
  return authCache;
}
function authWrite() {
  const json = JSON.stringify(authCache || {});
  const tmp = AUTH_FILE() + '.tmp';
  fs.writeFileSync(tmp, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(json) : Buffer.from(json, 'utf8'));
  fs.renameSync(tmp, AUTH_FILE());
}
const authKey = (k) => { if (typeof k !== 'string' || !/^sahra\.auth[\w.-]*$/.test(k)) throw new Error('Bad key'); return k; };
ipcMain.handle('auth:store:get', (_e, k) => authLoad()[authKey(k)] ?? null);
ipcMain.handle('auth:store:set', (_e, k, v) => { authLoad()[authKey(k)] = String(v); authWrite(); });
ipcMain.handle('auth:store:remove', (_e, k) => { delete authLoad()[authKey(k)]; authWrite(); });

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
  // Silent install (no setup wizard), then Sahra starts again by itself, once.
  if (updateState.state === 'ready') autoUpdater.quitAndInstall(true, true);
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
    // Paid streaming platforms are left exactly as they are too: their apps break when their own
    // analytics or player scripts are blocked (Shahid shows "page not found"), and they carry no ad pop-ups.
    const isStream = (h) => !!STREAM_SITES[siteOf(h)];
    const onSignIn = (d) => {
      const page = d.webContentsId ? pageHost(d.webContentsId) : '';
      return SIGN_IN.test(hostOf(d.url)) || SIGN_IN.test(page) || SIGN_IN.test(hostOf(d.referrer || '')) || isStream(page) || isStream(hostOf(d.referrer || ''));
    };
    const { onBeforeRequest, onHeadersReceived, onInjectCosmeticFilters } = blocker;
    blocker.onBeforeRequest = (d, cb) => (onSignIn(d) ? cb({}) : onBeforeRequest(d, cb));
    blocker.onHeadersReceived = (d, cb) => (onSignIn(d) ? cb({}) : onHeadersReceived(d, cb));
    blocker.onInjectCosmeticFilters = (e, url, msg) => (SIGN_IN.test(hostOf(url)) || isStream(hostOf(url)) ? undefined : onInjectCosmeticFilters(e, url, msg));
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
    // The whole file's size (a byte-range answer names it after the slash), shown in the list of videos.
    const total = +(/\/(\d+)\s*$/.exec(header('content-range'))?.[1] || 0) || (isFile ? size : 0);
    win?.webContents.send('media:found', { url: d.url, kind: isHls ? 'hls' : 'file', page, referer: d.referrer || page, wcId: d.webContentsId, size: total || undefined });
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
ipcMain.handle('app:recovered', () => { const r = recovered; recovered = false; return r; });

// ---------- YouTube account (official YouTube Data API) ----------
// Google refuses sign-in inside embedded browsers, so YouTube sign-in happens in the person's own
// browser (OAuth for installed apps: loopback redirect + PKCE). Sahra keeps only the refresh token,
// encrypted with the OS keychain, so the person signs in once and stays signed in.
const YT_FILE = () => path.join(app.getPath('userData'), 'youtube.json');
const YT_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
let ytAccess = null; // { token, expires }
function ytLoad() {
  try {
    const raw = fs.readFileSync(YT_FILE());
    return JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8'));
  } catch { return null; }
}
function ytSave(data) {
  const json = JSON.stringify(data);
  fs.writeFileSync(YT_FILE(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(json) : Buffer.from(json, 'utf8'));
}
async function ytTokenRequest(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(j.error_description || j.error || `Google answered ${res.status}`); e.code = j.error; throw e; }
  return j;
}
async function ytAccessToken(client) {
  if (ytAccess && ytAccess.expires > Date.now() + 60000) return ytAccess.token;
  const saved = ytLoad();
  if (!saved?.refresh_token) throw new Error('signed-out');
  try {
    const j = await ytTokenRequest({ client_id: client.clientId, client_secret: client.clientSecret, refresh_token: saved.refresh_token, grant_type: 'refresh_token' });
    ytAccess = { token: j.access_token, expires: Date.now() + (j.expires_in || 3600) * 1000 };
    return ytAccess.token;
  } catch (e) {
    // Revoked, or the sign-in ran out: forget it so the screen offers to sign in again.
    if (e.code === 'invalid_grant') { try { fs.unlinkSync(YT_FILE()); } catch {} throw new Error('signed-out'); }
    throw e;
  }
}
async function ytApi(resource, params, client) {
  if (!/^[a-zA-Z]+$/.test(resource)) throw new Error('Bad YouTube request');
  const url = `https://www.googleapis.com/youtube/v3/${resource}?` + new URLSearchParams(params || {});
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, { headers: { Authorization: 'Bearer ' + (await ytAccessToken(client)) } });
    if (res.status === 401 && attempt === 0) { ytAccess = null; continue; }
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error?.message || `YouTube answered ${res.status}`);
    return j;
  }
}
ipcMain.handle('yt:status', () => { const s = ytLoad(); return s?.refresh_token ? { signedIn: true, profile: s.profile || null } : { signedIn: false }; });
ipcMain.handle('yt:api', (_e, { path: resource, params, client }) => ytApi(resource, params, client));
ipcMain.handle('yt:signout', async () => {
  const s = ytLoad();
  ytAccess = null;
  try { fs.unlinkSync(YT_FILE()); } catch {}
  if (s?.refresh_token) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(s.refresh_token), { method: 'POST' }).catch(() => {});
  return true;
});
ipcMain.handle('yt:signin', (_e, { client }) => new Promise((resolve, reject) => {
  if (!client?.clientId) return reject(new Error('YouTube sign-in is not set up yet.'));
  const crypto = require('crypto');
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('hex');
  const page = (title, line) => `<!doctype html><meta charset="utf-8"><title>Sahra</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#0b0b0e;color:#f3efe8;font:16px system-ui,sans-serif;text-align:center"><div><h1 style="font-weight:600;margin:0 0 8px">${title}</h1><p style="color:#a29d95;margin:0">${line}</p></div><script>setTimeout(()=>window.close(),1500)</script>`;
  let done = false;
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname !== '/') { res.writeHead(404); return res.end(); }
    const code = u.searchParams.get('code');
    const ok = !!code && u.searchParams.get('state') === state;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(ok ? page('YouTube is connected', 'You can go back to Sahra now.') : page('Sign-in did not finish', 'Go back to Sahra and try again.'));
    if (done) return;
    done = true;
    clearTimeout(timer);
    const redirect = `http://127.0.0.1:${server.address().port}`;
    setTimeout(() => server.close(), 500);
    if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
    if (!ok) return reject(new Error(u.searchParams.get('error') === 'access_denied' ? 'Sign-in was cancelled.' : 'Sign-in did not finish. Try again.'));
    try {
      const j = await ytTokenRequest({ client_id: client.clientId, client_secret: client.clientSecret, code, code_verifier: verifier, redirect_uri: redirect, grant_type: 'authorization_code' });
      if (!j.refresh_token) throw new Error('Google did not allow staying signed in. Try again.');
      ytAccess = { token: j.access_token, expires: Date.now() + (j.expires_in || 3600) * 1000 };
      ytSave({ refresh_token: j.refresh_token });
      let profile = null;
      try {
        const me = await ytApi('channels', { part: 'snippet', mine: 'true' }, client);
        const sn = me.items?.[0]?.snippet;
        if (sn) profile = { name: sn.title, avatar: sn.thumbnails?.default?.url || '' };
      } catch {}
      ytSave({ refresh_token: j.refresh_token, profile });
      resolve({ signedIn: true, profile });
    } catch (e) { reject(e); }
  });
  server.on('error', (e) => { if (!done) { done = true; reject(e); } });
  const timer = setTimeout(() => { if (!done) { done = true; server.close(); reject(new Error('Sign-in timed out. Try again.')); } }, 5 * 60 * 1000);
  server.listen(0, '127.0.0.1', () => {
    const q = new URLSearchParams({ client_id: client.clientId, redirect_uri: `http://127.0.0.1:${server.address().port}`, response_type: 'code', scope: YT_SCOPE, code_challenge: challenge, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent select_account' });
    shell.openExternal('https://accounts.google.com/o/oauth2/v2/auth?' + q);
  });
}));

// YouTube search without an account: YouTube's own web API (metadata only; videos play in YouTube's player).
ipcMain.handle('ytweb', async (_e, { endpoint, body, hl, gl }) => {
  if (!/^(search|browse|next)$/.test(endpoint)) throw new Error('Unsupported YouTube request');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Origin: 'https://www.youtube.com', Referer: 'https://www.youtube.com/', 'User-Agent': chromeUA() },
      body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20251110.00.00', hl: hl || 'en', gl: gl || 'US' } }, ...body }),
    });
    if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
    return await res.json();
  } finally { clearTimeout(t); }
});
