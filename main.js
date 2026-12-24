const { app, BrowserWindow, Menu, ipcMain, session, desktopCapturer, safeStorage, shell, globalShortcut, protocol } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const { autoUpdater } = require('electron-updater');
const { ElectronBlocker } = require('@ghostery/adblocker-electron');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Songs saved for offline play are served to the page as sahra-song://file/<name> (see offline-store.js).
// Registered before the app is ready, as Electron asks; corsEnabled + secure so <audio crossOrigin> and Web Audio hear them.
protocol.registerSchemesAsPrivileged([{ scheme: 'sahra-song', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);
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
  app.on('second-instance', (_e, argv) => {
    const link = roomLinkIn(argv);
    if (link) sendRoomLink(link);
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });
}

// ---------- Room links: sahra://room/<CODE> opens Sahra and joins the room ----------
// The browser page for https://<server>/r/<CODE> offers "Open in the Sahra app", which opens this link.
function roomLinkIn(argv) { return (argv || []).find((a) => /^sahra:\/\/room\//i.test(String(a))) || null; }
let pendingRoomLink = roomLinkIn(process.argv); // Windows passes it on the command line when Sahra starts from it
function sendRoomLink(link) {
  pendingRoomLink = link;
  if (win && !win.isDestroyed() && !win.webContents.isLoading()) { win.webContents.send('room:link', link); pendingRoomLink = null; }
}
app.on('open-url', (e, url) => { if (/^sahra:\/\/room\//i.test(url)) { e.preventDefault(); sendRoomLink(url); } }); // macOS
if (app.isPackaged) app.setAsDefaultProtocolClient('sahra');
else if (process.defaultApp && process.argv[1]) app.setAsDefaultProtocolClient('sahra', process.execPath, [path.resolve(process.argv[1])]);

const WEB_PARTITION = 'persist:web'; // YouTube / Netflix / websites keep their own logins here
const ACCOUNTS_FILE = () => path.join(app.getPath('userData'), 'accounts.json');
let win;
const PopupPolicy = require('./popup-policy.js');
// The live check of ready sites (probe/live-probe.js, .github/workflows/live-check.yml); never in the installed app.
if (process.env.SAHRA_PROBE) { try { require(process.env.SAHRA_PROBE === 'playlist' ? './probe/playlist-probe.js' : './probe/live-probe.js')(); } catch (e) { console.warn('probe:', e.message); } }
const AUTH_HOSTS = /(^|\.)(accounts\.google\.com|google\.com|youtube\.com|appleid\.apple\.com|facebook\.com|login\.microsoftonline\.com|login\.live\.com)$/;
let pendingSourceId = null;

// ---------- IPC: who may call what ----------
// Websites run in <webview>s and the lyrics check window loads a challenge page; they reach this same IPC
// through their preloads. Only Sahra's own window (its top frame) may use the app's channels; the few made
// for those pages check their sender themselves (stream:email*, lyrics:turnstile).
const fromApp = (e) => !!win && !win.isDestroyed() && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame;
function appHandle(channel, fn) {
  ipcMain.handle(channel, (e, ...args) => {
    if (!fromApp(e)) { console.warn('IPC refused:', channel, e.sender.getURL().slice(0, 80)); throw new Error('Not allowed'); }
    return fn(e, ...args);
  });
}
function appOn(channel, fn) {
  ipcMain.on(channel, (e, ...args) => { if (fromApp(e)) fn(e, ...args); else console.warn('IPC refused:', channel); });
}
const fromWebview = (e) => e.sender.getType() === 'webview';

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
      sandbox: true, // the preload needs only contextBridge + ipcRenderer
      webviewTag: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', () => { if (pendingRoomLink) setTimeout(() => sendRoomLink(pendingRoomLink), 500); });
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
    prefs.sandbox = true; // webview-preload.js needs only ipcRenderer + webFrame (both available sandboxed)
    params.partition = WEB_PARTITION;
  });
  win.webContents.on('did-attach-webview', (_e, wc) => {
    // Pop-ups: a sign-in window or a link on the same site opens inside the same view; anything else
    // (ad pop-ups and pop-unders) is dropped.
    // Pop-ups (popup-policy.js): a sign-in or payment window, or a link the person clicked that opens a
    // new window, opens as a real window beside Sahra, still linked to the page that opened it; a link
    // on the same site opens in the same view; ad pop-ups and pop-unders are dropped.
    popupHandler(wc);
    honestForChecks(wc);
    readySiteLock(wc);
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

// "I'm not a robot" checks (Cloudflare Turnstile and its full-page check). Website views present
// themselves as plain Chrome, because streaming platforms and Google sign-in refuse Electron. But a page
// that says "Chrome" lacks what real Chrome has (window.chrome.app, loadTimes, csi, the Google Chrome
// brand), and Cloudflare's check notices the mismatch: it stays on "Verifying…" and the site reports a
// failure. Sahra's own lyrics check runs with Electron's real user agent and passes. So when a page
// shows a Cloudflare check, that view switches to the real user agent and loads the page again, once.
// Streaming platforms and sign-in pages keep the Chrome one.
const CF_CHECK_FRAME = /^https:\/\/challenges\.cloudflare\.com\/cdn-cgi\/challenge-platform\//;
const NEEDS_CHROME_UA = /(^|\.)(google\.[a-z.]+|youtube\.com|youtube-nocookie\.com|googlevideo\.com|live\.com|microsoftonline\.com|microsoft\.com)$/;
const YT_EMBED_PAGE = /^https:\/\/(www\.)?youtube(-nocookie)?\.com\/embed\//;
const needsChromeUA = (host) => !!STREAM_SITES[siteOf(host)] || NEEDS_CHROME_UA.test(host);
function honestForChecks(wc) {
  let committed = ''; // the user agent the page on screen was loaded with
  let retried = ''; // the page already loaded again for a check (never twice)
  wc.on('did-start-navigation', (d) => {
    // Back to Chrome's user agent before a streaming platform or a sign-in page in the same view.
    if (!d.isMainFrame || d.isSameDocument) return;
    // YouTube's embedded player keeps Electron's real user agent (the webview is made with it). Under the
    // Chrome one, YouTube's own check sees a "Chrome" without Chrome's parts and stops serving the video after
    // about a minute (a black picture, no sound).
    if (YT_EMBED_PAGE.test(d.url)) { if (wc.getUserAgent() !== app.userAgentFallback) wc.setUserAgent(app.userAgentFallback); return; }
    if (needsChromeUA(hostOf(d.url)) && wc.getUserAgent() !== chromeUA()) wc.setUserAgent(chromeUA());
  });
  wc.on('did-navigate', () => { committed = wc.getUserAgent(); });
  wc.on('did-frame-navigate', (_e, url, _code, _status, isMain) => {
    if (isMain || !CF_CHECK_FRAME.test(url)) return;
    const page = wc.getURL(), host = hostOf(page);
    if (!host || needsChromeUA(host)) return;
    const real = app.userAgentFallback;
    if (committed === real || retried === page) return;
    retried = page;
    diag('robot check: real user agent for', siteOf(host));
    wc.setUserAgent(real);
    wc.reload();
  });
}

// Ready sites (Any link > Ready sites, popup-policy.js readyNav): the page itself never moves to an ad
// page or another site, whatever the page, a frame inside it or a server redirect tries. Moves Sahra makes
// (opening the site, the next episode) are not affected, and frames inside the page (the video players)
// keep working as their sites made them.
function readySiteLock(wc) {
  let pageMove = ''; // the address the page itself last asked to move to
  let byPage = false; // the main page's current move was started by the page (not by Sahra)
  wc.on('will-navigate', (e, legacyUrl) => {
    const url = (e && e.url) || legacyUrl || '';
    if (e && e.isMainFrame === false) return;
    if (PopupPolicy.readyNav({ from: wc.getURL(), to: url, gesture: gestures.get(wc.id) })) { pageMove = url; return; }
    e.preventDefault();
    diag('ready site: stopped a move to', hostOf(url) || '?');
  });
  wc.on('did-start-navigation', (d, legacyUrl, _inPlace, legacyMain) => {
    const url = (d && d.url) || legacyUrl || '';
    const main = d && typeof d.isMainFrame === 'boolean' ? d.isMainFrame : !!legacyMain;
    if (!main || (d && d.isSameDocument)) return;
    byPage = (!!pageMove && url === pageMove) || !!(d && d.initiator);
    pageMove = '';
  });
  wc.on('will-redirect', (e, legacyUrl, _inPlace, legacyMain) => {
    const url = (e && e.url) || legacyUrl || '';
    const main = e && typeof e.isMainFrame === 'boolean' ? e.isMainFrame : !!legacyMain;
    if (!main || !byPage) return;
    if (PopupPolicy.readyRedirect({ from: wc.getURL(), to: url })) return;
    e.preventDefault();
    diag('ready site: stopped a redirect to', hostOf(url) || '?');
  });
}

// The person's last click or key in each website view, sent by webview-preload.js (any frame), so the
// pop-up rule can tell a window they asked for from one a page opened on its own.
const gestures = new Map(); // webContents id -> { at, href, top }
ipcMain.on('web:gesture', (e, href, top) => {
  if (!fromWebview(e) && !popupWins.has(e.sender.id)) return;
  // top: false when the click was inside a frame of the page (a video player, where ads hide behind overlays).
  gestures.set(e.sender.id, { at: Date.now(), href: typeof href === 'string' ? href.slice(0, 2048) : '', top: top !== false });
});
const popupWins = new Set(); // webContents ids of pop-up windows Sahra opened for a website

function popupHandler(wc) {
  wc.setWindowOpenHandler(({ url, disposition, features }) => {
    const what = PopupPolicy.decide({ url, from: wc.getURL(), disposition, features, gesture: gestures.get(wc.id) });
    if (what === 'same') { try { wc.loadURL(url); } catch {} return { action: 'deny' }; }
    if (what === 'tab') {
      // A link the person clicked that opens a new tab: a new tab in Sahra's own page view, like a browser.
      gestures.delete(wc.id);
      if (win && !win.isDestroyed()) win.webContents.send('web:open-tab', { url, from: wc.id });
      else { try { wc.loadURL(url); } catch {} }
      return { action: 'deny' };
    }
    if (what !== 'window') { diag('pop-up dropped', (() => { try { return new URL(url).hostname; } catch { return '?'; } })()); return { action: 'deny' }; }
    gestures.delete(wc.id); // one click, one window
    const size = (k, d) => Math.min(Math.max(+((features || '').match(new RegExp(k + '\\s*=\\s*(\\d+)', 'i')) || [])[1] || d, 320), 1400);
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: size('width', 520), height: size('height', 680), parent: win || undefined, autoHideMenuBar: true,
        backgroundColor: '#0d0d10', title: 'Sahra',
        webPreferences: { partition: WEB_PARTITION, preload: path.join(__dirname, 'webview-preload.js'), nodeIntegration: false, nodeIntegrationInSubFrames: true, contextIsolation: true, sandbox: true },
      },
    };
  });
  wc.on('did-create-window', (child) => {
    const cwc = child.webContents;
    popupWins.add(cwc.id);
    cwc.once('destroyed', () => { popupWins.delete(cwc.id); gestures.delete(cwc.id); });
    popupHandler(cwc); // a pop-up's own pop-ups follow the same rule
    child.setMenuBarVisibility(false);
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
  try { diag('gpu', app.getGPUFeatureStatus()); } catch {}
  appOn('diag', (_e, parts) => { if (Array.isArray(parts)) diag('app', ...parts.slice(0, 10).map((x) => String(x).slice(0, 200))); });
  const ua = chromeUA();
  session.fromPartition(WEB_PARTITION).setUserAgent(ua);

  // IPTV servers rarely send CORS headers; add them for the app's own media/XHR
  // requests so hls.js works and the video can be captured for room relay.
  session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
    if (!/^https?:/.test(details.url)) return cb({});
    // A video taken from a website: its servers expect the site as origin, Sahra's player is a file page.
    if (mediaRef(hostOf(details.url))) {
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
    const ref = mediaRef(hostOf(details.url));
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
// The file keeps, per platform: the email typed in its sign-in form (map[id], for filling the form again) and,
// for platforms that keep the sign-in in the page's storage, whether the page last showed a signed-in
// person (map['~' + id] === 'in'). What the tiles show is worked out from the real state, never from an
// email alone: an email typed in a failed or ended sign-in must not make a tile say "signed in".
function saveStreamLogins(map) {
  const json = JSON.stringify(map);
  fs.writeFileSync(STREAM_FILE(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(json) : Buffer.from(json, 'utf8'));
  streamLoginsNow().then((shown) => win?.webContents.send('stream:logins', shown)).catch(() => {});
}
const LOGIN_ID = /^(?:[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}|\+?[0-9][0-9 ()-]{6,19})$/;
ipcMain.on('stream:email', (e, email) => {
  if (!fromWebview(e)) return; // a website's sign-in page, in a <webview>
  const id = streamIdOf(e.sender.getURL());
  email = String(email || '').trim();
  if (!id || !LOGIN_ID.test(email)) return;
  const map = loadStreamLogins();
  if (map[id] === email) return;
  map[id] = email;
  saveStreamLogins(map);
});
ipcMain.handle('stream:email:get', (e) => { if (!fromWebview(e)) return null; const id = streamIdOf(e.sender.getURL()); const v = id ? loadStreamLogins()[id] : null; return v && LOGIN_ID.test(v) ? v : null; });
// Platforms that keep the sign-in in the page's storage (Shahid, OSN+, Disney+, WATCH IT): the page tells
// (webview-preload.js) whether it shows a signed-in person or its "Sign in" button.
const SIGNED_IN = '*';
function pageSays(e, state) {
  if (!fromWebview(e)) return;
  const id = streamIdOf(e.sender.getURL());
  if (!id || LOGIN_COOKIES[id]) return; // those with a known cookie are read from the cookie
  const map = loadStreamLogins();
  if (state ? map['~' + id] === 'in' : !map['~' + id]) return;
  if (state) map['~' + id] = 'in'; else delete map['~' + id];
  saveStreamLogins(map);
}
ipcMain.on('stream:signedin', (e) => pageSays(e, true));
ipcMain.on('stream:signedout', (e) => pageSays(e, false));
// Platforms whose sign-in cookie is known: a tile shows signed in whenever that cookie is there,
// however the sign-in was made (also before this version, and with Google or a phone number).
const LOGIN_COOKIES = {
  netflix: { domain: 'netflix.com', names: ['NetflixId', 'SecureNetflixId'] },
  // Amazon names its sign-in cookies by region (at-main, at-acbeg, sess-at-acbae…) and Prime Video adds -av.
  prime: { domain: ['primevideo.com', 'amazon.com', 'amazon.eg', 'amazon.ae', 'amazon.sa', 'amazon.co.uk'], names: /^(sess-)?at-(main|acb\w*)(-av)?$|^x-(main|acb\w*)(-av)?$/ },
  apple: { domain: 'apple.com', names: ['myacinfo', 'media-user-token'] },
  yango: { domain: 'yango.com', names: ['Session_id'] },
};
/** What the tiles show: platform → the email it was signed in with, or '*' (signed in, no email seen). Only signed-in platforms are in it. */
async function streamLoginsNow() {
  const map = loadStreamLogins();
  const jar = session.fromPartition(WEB_PARTITION).cookies;
  const shown = {};
  await Promise.all([...new Set(Object.values(STREAM_SITES))].map(async (id) => {
    let on = false;
    const c = LOGIN_COOKIES[id];
    if (c) {
      try {
        const named = (n) => (c.names instanceof RegExp ? c.names.test(n) : c.names.includes(n));
        on = (await Promise.all([].concat(c.domain).map((d) => jar.get({ domain: d })))).flat().some((k) => named(k.name) && k.value);
      } catch {}
    } else on = map['~' + id] === 'in';
    if (on) shown[id] = map[id] && LOGIN_ID.test(map[id]) ? map[id] : SIGNED_IN;
  }));
  return shown;
}
// The ad and adult address rules, for the page-side sweeper in webview-preload.js (it can't load files).
ipcMain.handle('adblock:rules', () => ({ ad: PopupPolicy.AD_HOSTS.source, adult: PopupPolicy.ADULT_WORDS, label: PopupPolicy.AD_LABEL.source, keep: PopupPolicy.KEEP_HOSTS.source }));
appHandle('stream:logins', () => streamLoginsNow());
appHandle('stream:forget', (_e, id) => { const map = loadStreamLogins(); delete map[id]; delete map['~' + id]; saveStreamLogins(map); return streamLoginsNow(); });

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
appHandle('xtream', async (_e, { server, username, password, action, params }) => {
  const u = new URL(server.replace(/\/+$/, '') + '/player_api.php');
  u.searchParams.set('username', username);
  u.searchParams.set('password', password);
  if (action) u.searchParams.set('action', action);
  for (const [k, v] of Object.entries(params || {})) u.searchParams.set(k, v);
  // A whole catalogue (no category) can be tens of megabytes on big providers: allow more time.
  const whole = /^get_(vod_streams|series|live_streams)$/.test(action || '') && !(params && params.category_id);
  const text = await fetchText(u.toString(), whole ? 120000 : 20000);
  try { return JSON.parse(text); } catch {}
  // Same check as IPTV.htmlReason in renderer/iptv.js: the renderer turns these codes into the message.
  const head = text.slice(0, 20000);
  if (/<html|<!doctype/i.test(head)) {
    throw new Error(/quota|consumed\s+\d+\s*%|redirection page|tedata\.net|استهلاك|باقت/i.test(head) ? 'iptv:isp-quota' : 'iptv:html');
  }
  throw new Error('Server did not return JSON — check the URL.');
});

appHandle('fetch-text', (_e, url) => fetchText(url, 60000));
// Playlist import: the Paste button, and its progress on the taskbar and a notification when it ends while
// Sahra is in the background.
appHandle('clipboard:text', () => { try { return require('electron').clipboard.readText() || ''; } catch { return ''; } });
appHandle('import:progress', (_e, p = {}) => {
  if (!win || win.isDestroyed()) return;
  const { state = 'running', done = 0, total = 0, title = '', text = '' } = p;
  try { win.setProgressBar(state === 'running' ? (total > 0 ? Math.min(1, done / total) : 2) : -1); } catch {}
  if ((state === 'done' || state === 'failed') && title) {
    try {
      const { Notification } = require('electron');
      if (Notification.isSupported()) {
        const n = new Notification({ title: String(title).slice(0, 120), body: String(text).slice(0, 300) });
        n.on('click', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); win.webContents.send('import:open'); } });
        n.show();
      }
    } catch {}
  }
});
// Playlist import (renderer/playlist-import.js): public pages of the music services a playlist link comes from,
// read as a browser would (Spotify's embed page, Deezer's public API, the page a share link opens).
// Only these hosts, only GET, at most 8 MB.
const PLAYLIST_HOSTS = /^(open\.spotify\.com|spotify\.link|spotify\.app\.link|api\.deezer\.com|(www\.)?deezer\.com|link\.deezer\.com|deezer\.page\.link)$/i;
appHandle('playlist:get', async (_e, url) => {
  let u;
  try { u = new URL(String(url || '')); } catch { throw new Error('Bad address'); }
  if (u.protocol !== 'https:' || !PLAYLIST_HOSTS.test(u.hostname)) throw new Error('Not a playlist address Sahra reads');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 25000);
  try {
    const res = await fetch(u.toString(), { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': chromeUA(), 'Accept-Language': 'ar,en;q=0.8', Accept: 'text/html,application/json;q=0.9,*/*;q=0.8' } });
    const text = await res.text();
    return { status: res.status, url: res.url, text: text.slice(0, 8 * 1024 * 1024) };
  } finally {
    clearTimeout(t);
  }
});
// The yearly recap's picture (wrapped.js): saved where the person picks, as a PNG.
appHandle('image:save', async (_e, { data, name } = {}) => {
  const b64 = String(data || '').replace(/^data:image\/png;base64,/, '');
  if (!b64 || b64.length > 20 * 1024 * 1024 || /[^A-Za-z0-9+/=]/.test(b64)) return { ok: false };
  const safe = String(name || 'Sahra.png').replace(/[^\w\u0600-\u06FF .-]/g, '').slice(0, 80) || 'Sahra.png';
  const { dialog } = require('electron');
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('pictures'), safe.endsWith('.png') ? safe : safe + '.png'), filters: [{ name: 'PNG', extensions: ['png'] }] });
  if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  fs.writeFileSync(r.filePath, Buffer.from(b64, 'base64'));
  return { ok: true };
});

// YouTube Music catalogue (home shelves, search, queues) through the web client's API.
// Only metadata comes from here; songs play in the real YouTube Music player (a webview),
// so each person listens with their own account and YouTube's own player.
const YTM_CLIENT = { clientName: 'WEB_REMIX', clientVersion: '1.20251110.01.00', hl: 'en', gl: 'US' };
appHandle('ytm', async (_e, { endpoint, body, hl, gl }) => {
  if (!/^(browse|search|next|music\/get_search_suggestions)$/.test(endpoint)) throw new Error('Unsupported YouTube Music request');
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

// The keyboard's media keys (play/pause, next, previous) control Sahra's music while a song is loaded,
// even when Sahra is not in front. They go back to other apps as soon as the music player closes.
const MEDIA_KEYS = { MediaPlayPause: 'toggle', MediaNextTrack: 'next', MediaPreviousTrack: 'prev', MediaStop: 'close' };
let mediaKeysOn = false;
appHandle('music:keys', (_e, on) => {
  if (!!on === mediaKeysOn) return mediaKeysOn;
  if (on) {
    for (const [accel, action] of Object.entries(MEDIA_KEYS)) {
      try { globalShortcut.register(accel, () => { if (win && !win.isDestroyed()) win.webContents.send('music:key', action); }); } catch {}
    }
  } else {
    for (const accel of Object.keys(MEDIA_KEYS)) { try { globalShortcut.unregister(accel); } catch {} }
  }
  mediaKeysOn = !!on;
  return mediaKeysOn;
});
app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch {} });

// ---------- Offline music: songs saved inside Sahra to play with no internet ----------
// renderer/offline.js decides what to save; offline-store.js keeps the files in userData/offline-music.
// The files stay in Sahra's own folder: there is no way here to hand one out as an MP3.
const OfflineStore = require('./offline-store.js');
const offlineDir = () => process.env.SAHRA_OFFLINE_DIR || path.join(app.getPath('userData'), 'offline-music');
let offlineStore = null;
const offline = () => (offlineStore ||= OfflineStore.createStore(offlineDir(), {
  onProgress: (p) => { if (win && !win.isDestroyed()) win.webContents.send('offline:progress', p); },
}));
app.whenReady().then(() => {
  protocol.handle('sahra-song', (req) => offline().serve(req));
});
appHandle('offline:download', (_e, job) => offline().download(job || {}));
appHandle('offline:abort', (_e, name) => offline().abort(name));
appHandle('offline:remove', (_e, names) => offline().remove(names));
appHandle('offline:list', () => offline().list());
appHandle('offline:read', (_e, name) => offline().read(name));
appHandle('offline:write', (_e, name, text) => offline().write(name, text));
appHandle('offline:space', () => offline().space());

// Audio-only music and synced lyrics live in renderer/media-core.js (shared with the Android app).
const MediaCore = require('./renderer/media-core.js');
MediaCore.setHttp(async ({ url, method = 'GET', headers = {}, body, timeoutMs = 10000 }) => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method, headers, body, signal: ctrl.signal });
    return { status: res.status, text: await res.text() };
  } finally { clearTimeout(t); }
});
const { LYRICS_UA, parseTtml, lrcToPlain, hasInlineWordTags } = MediaCore;

appHandle('ytm:audio', (_e, { videoId, want }) => {
  if (typeof videoId !== 'string' || !/^[\w-]{6,20}$/.test(videoId)) throw new Error('Bad video id');
  return MediaCore.ytmAudio(videoId, want, diag);
});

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
ipcMain.on('lyrics:turnstile', (e, msg) => { if (turnstileFlight?.win && e.sender === turnstileFlight.win.webContents) routeTurnstileMessage(msg); });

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
        contextIsolation: true, nodeIntegration: false, sandbox: true,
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


appHandle('lyrics', (_e, track) => MediaCore.lyrics(track || {}, [fetchBetterLyrics]));

// Saved accounts, encrypted with the OS keychain (DPAPI on Windows, Keychain on macOS).
appHandle('accounts:load', () => {
  try {
    const raw = fs.readFileSync(ACCOUNTS_FILE());
    const json = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8');
    return JSON.parse(json);
  } catch { return []; }
});
appHandle('accounts:save', (_e, accounts) => {
  const json = JSON.stringify(accounts || []);
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(json) : Buffer.from(json, 'utf8');
  fs.writeFileSync(ACCOUNTS_FILE(), data);
  return true;
});

appHandle('screen:sources', async () => {
  const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 } });
  return sources.map((s) => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL() }));
});
appHandle('screen:select', (_e, id) => { pendingSourceId = id; return true; });

// Google sign-in: Google refuses sign-in inside embedded browsers, so the page opens in the
// person's own browser and comes back to a one-shot listener on this computer.
const AUTH_PORT = 47821;
let authServer = null;
appHandle('auth:google', (_e, url) => new Promise((resolve, reject) => {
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
appHandle('auth:redirect', () => `http://127.0.0.1:${AUTH_PORT}/auth/callback`);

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
appHandle('auth:store:get', (_e, k) => authLoad()[authKey(k)] ?? null);
appHandle('auth:store:set', (_e, k, v) => { authLoad()[authKey(k)] = String(v); authWrite(); });
appHandle('auth:store:remove', (_e, k) => { delete authLoad()[authKey(k)]; authWrite(); });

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
appHandle('update:get', () => updateState);
appHandle('update:check', async () => {
  if (!app.isPackaged) { sendUpdate({ state: 'dev' }); return updateState; }
  try { await autoUpdater.checkForUpdates(); } catch (e) { sendUpdate({ state: 'error', error: String(e.message || e).split('\n')[0] }); }
  return updateState;
});
appHandle('update:install', () => {
  // Silent install (no setup wizard), then Sahra starts again by itself, once.
  if (updateState.state === 'ready') autoUpdater.quitAndInstall(true, true);
  else if (updateState.state === 'available') shell.openExternal('https://github.com/3moor111/sahra/releases/latest');
});

appHandle('window:fs', () => win.isFullScreen());

// ---------- Websites: ad blocking and "video only" ----------
// Ads and trackers are blocked in the website profile with Ghostery's open-source engine and the
// EasyList-based lists (kept on disk and refreshed online).
function hostOf(u) { try { return new URL(u).hostname; } catch { return ''; } }
function builtInAdFilters() {
  const domains = PopupPolicy.AD_HOSTS.source.replace(/^\(\^\|\\\.\)\(|\)\$$/g, '').split('|')
    .map((d) => d.replace(/\\\./g, '.').replace(/\\d\*/g, '')).filter((d) => /^[a-z0-9.-]+$/i.test(d));
  return [
    ...domains.map((d) => `||${d}^$third-party`),
    '##.adsbygoogle', '##[id^="div-gpt-ad"]', '##[class*="popunder"]', '##[id*="popunder"]', '##.ad-container', '##.ad-banner', '##.ad-slot',
    '##[data-ad-slot]', '##[class^="ad-overlay"]', '##iframe[src*="/ads/"]', '##a[href*="/aff_c?"]', '##a[href*="clickadu"]',
  ].join('\n');
}
async function setupAdblock(ses) {
  // The full list: ads, trackers and the annoyance lists (pop-up overlays, "allow notifications" traps…).
  const store = (name) => ({ path: path.join(app.getPath('userData'), name), read: fs.promises.readFile, write: fs.promises.writeFile });
  try {
    let blocker;
    try { blocker = await ElectronBlocker.fromPrebuiltFull(fetch, store('adblock-full.bin')); }
    catch {
      try { blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, store('adblock.bin')); }
      // Offline on the first run (no saved list yet): the list built into Sahra still blocks the known
      // ad networks and the usual ad boxes, and the full lists are fetched again next start.
      catch (e) { console.warn('Ad lists unavailable, using the built-in list:', e.message); blocker = ElectronBlocker.parse(builtInAdFilters()); }
    }
    // Sign-in pages stay exactly as their sites made them: no blocked requests, no injected scripts or
    // styles. Google refuses to sign in ("This browser or app may not be secure") on a page that was altered.
    const SIGN_IN = /^(accounts\.google\.[a-z.]+|accounts\.youtube\.com|myaccount\.google\.com|appleid\.apple\.com|login\.live\.com|login\.microsoftonline\.com)$/;
    const pageHost = (wcId) => { try { return hostOf(require('electron').webContents.fromId(wcId)?.getURL() || ''); } catch { return ''; } };
    // Paid streaming platforms are left exactly as they are too: their apps break when their own
    // analytics or player scripts are blocked (Shahid shows "page not found"), and they carry no ad pop-ups.
    const isStream = (h) => !!STREAM_SITES[siteOf(h)];
    // YouTube is left alone too. With its requests or its player script changed by the lists, YouTube's
    // player plays about a minute and then stops for good (its answer to ad blockers). Sahra mutes and
    // skips the embed's ads itself (webview-preload.js) instead.
    const YT = /(^|\.)(youtube\.com|youtube-nocookie\.com|googlevideo\.com|ytimg\.com|youtubei\.googleapis\.com)$/;
    const isYouTube = (h) => YT.test(h);
    const onSignIn = (d) => {
      const page = d.webContentsId ? pageHost(d.webContentsId) : '';
      // "I'm not a robot" checks too: their scripts and frames load untouched, or the check fails.
      let frameUrl = ''; try { frameUrl = d.frame?.url || ''; } catch {}
      if (PopupPolicy.isCaptcha(d.url) || PopupPolicy.isCaptcha(frameUrl)) return true;
      return SIGN_IN.test(hostOf(d.url)) || SIGN_IN.test(page) || SIGN_IN.test(hostOf(d.referrer || '')) || isStream(page) || isStream(hostOf(d.referrer || ''))
        || isYouTube(page) || isYouTube(hostOf(frameUrl)) || isYouTube(hostOf(d.url));
    };
    const { onBeforeRequest, onHeadersReceived, onInjectCosmeticFilters } = blocker;
    // Known ad networks (adult ones included) and adult sites loaded inside another site's page are
    // always cancelled, even when a list has not caught up with a new address yet.
    const hardBlock = (d) => {
      if (d.resourceType === 'mainFrame') return false;
      const h = hostOf(d.url);
      if (PopupPolicy.AD_HOSTS.test(h)) return true;
      const page = d.webContentsId ? pageHost(d.webContentsId) : '';
      return PopupPolicy.isAdult(h) && !PopupPolicy.isAdult(page);
    };
    blocker.onBeforeRequest = (d, cb) => (onSignIn(d) ? cb({}) : hardBlock(d) ? cb({ cancel: true }) : onBeforeRequest(d, cb));
    blocker.onHeadersReceived = (d, cb) => (onSignIn(d) ? cb({}) : onHeadersReceived(d, cb));
    blocker.onInjectCosmeticFilters = (e, url, msg) => (SIGN_IN.test(hostOf(url)) || isStream(hostOf(url)) || isYouTube(hostOf(url)) || PopupPolicy.isCaptcha(url) ? undefined : onInjectCosmeticFilters(e, url, msg));
    blocker.enableBlockingInSession(ses);
  } catch (e) { console.warn('Ad blocking unavailable:', e.message); }
}
// Video only: watch what each page loads; a plain stream (.m3u8 / .mp4, not YouTube or DRM
// services) is offered to the window so it can play in Sahra's own player.
const FoundMedia = require('./renderer/found-media.js');
const mediaHosts = new Map(); // host -> referer, for requests made by Sahra's player
const mediaDomains = new Map(); // domain -> referer, for a video whose parts come from many hosts of one domain
const mediaRef = (host) => { if (mediaHosts.has(host)) return mediaHosts.get(host); for (const [d, r] of mediaDomains) if (host === d || host.endsWith('.' + d)) return r; return undefined; };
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
    // A sound-only file (a site that sends picture and sound separately): played beside the picture.
    const isAudio = !isHls && !isSeg && FoundMedia.isAudioFile(d.url, type);
    const isFile = !isAudio && (/^video\/(mp4|webm|x-matroska)/.test(type) || /\.(mp4|webm|mkv)$/.test(path_)) && !/text|json|html/.test(type);
    if (!isHls && !isSeg && !isFile && !isAudio) return;
    if (!pageMediaHosts.has(d.webContentsId)) pageMediaHosts.set(d.webContentsId, new Set());
    pageMediaHosts.get(d.webContentsId).add(host);
    if (isSeg) return;
    const size = +header('content-length') || 0;
    if ((isFile || isAudio) && size && size < 3e6 && !/content-range/.test(JSON.stringify(d.responseHeaders || {}).toLowerCase())) return; // short clips are usually ads
    let page = '';
    try { page = require('electron').webContents.fromId(d.webContentsId)?.getURL() || ''; } catch {}
    // The whole file's size (a byte-range answer names it after the slash), shown in the list of videos.
    const total = +(/\/(\d+)\s*$/.exec(header('content-range'))?.[1] || 0) || (isFile ? size : 0);
    win?.webContents.send('media:found', { url: d.url, kind: isHls ? 'hls' : isAudio ? 'audio' : 'file', page, referer: d.referrer || page, wcId: d.webContentsId, size: total || undefined });
  });
}
// Stardima inside Sahra (renderer/stardima.js): the site's pages and data, its video page and the video
// servers' pages are read here, through the web session's own network (the site's guard turns away plain
// requests that don't come from a real browser). Only these hosts, and only reading (GET).
const STARDIMA_HOSTS = /(^|\.)(stardima\.com|hyperwatching\.com|uqload\.[a-z]{2,4}|lulustream\.com|luluvdo\.com|luplaylu\.com|tnmr\.org|cdn-tnmr\.org|mixdrop\.[a-z]{2,4}|mxdrop\.[a-z]{2,4}|mxcontent\.net|savefiles\.com|hgcloud\.to|streamhg\.[a-z]{2,4})$/i;
// Stardima is read in a session of its own: no ad lists or other sites' cookies in the way, and a plain
// Chrome user agent. If the site's Cloudflare check stops a request, Sahra opens the site's own page in a
// hidden window so the check runs as in a browser, then asks again. A check that wants a click shows that
// window to the viewer (the check page only), and it closes by itself once passed.
const SD_PARTITION = 'persist:stardima';
let sdSes = null;
function sdSession() {
  if (!sdSes) { sdSes = session.fromPartition(SD_PARTITION); sdSes.setUserAgent(chromeUA()); }
  return sdSes;
}
const sdChallenged = (res, text) => (res.status === 403 || res.status === 503 || res.status === 429)
  && (/challenge/i.test(res.headers.get('cf-mitigated') || '') || /challenge-platform|cf-chl|Just a moment|Attention Required/i.test(text || ''));
const sdPassing = new Map(); // origin -> promise
// content: wait for the site's real page (links to films or series), for a check that answers 200 and
// builds the page with its own script instead of Cloudflare's usual 403.
function sdPass(url, content) {
  const origin = new URL(url).origin;
  if (sdPassing.has(origin)) return sdPassing.get(origin);
  const p = new Promise((resolve) => {
    diag('stardima: site check at', new URL(url).hostname);
    const w = new BrowserWindow({ show: false, width: 520, height: 640, autoHideMenuBar: true, title: 'Stardima',
      webPreferences: { partition: SD_PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    w.webContents.setUserAgent(chromeUA());
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e, to) => { try { if (new URL(to).origin !== origin) e.preventDefault(); } catch { e.preventDefault(); } });
    let done = false, shown = false;
    const start = Date.now();
    const finish = (ok) => { if (done) return; done = true; clearInterval(timer); diag('stardima: site check', ok ? 'passed' : 'not passed'); if (!w.isDestroyed()) w.destroy(); resolve(ok); };
    const timer = setInterval(async () => {
      if (w.isDestroyed()) return finish(false);
      const t = Date.now() - start;
      const busy = await w.webContents.executeJavaScript(content ? `!document.querySelector('a[href*="/movie/"], a[href*="/tvshow/"], a[href*="/play/"]')` : `/challenge-platform|cf-chl|Just a moment|Attention Required/i.test(document.documentElement.innerHTML.slice(0, 20000)) || !document.body`, true).catch(() => true);
      if (!busy && !w.webContents.isLoading() && t > 1500) { if (content) diag('stardima: page after its own script:', w.webContents.getURL()); return finish(true); }
      if (!shown && t > 12000) { shown = true; w.setTitle('ستارديما بتتأكد إنك مش روبوت'); w.show(); w.focus(); }
      if (t > 120000) finish(false);
    }, 1000);
    w.on('closed', () => finish(false));
    w.loadURL(origin + '/').catch(() => {});
  }).finally(() => setTimeout(() => sdPassing.delete(origin), 5000));
  sdPassing.set(origin, p);
  return p;
}
// A Stardima page as the browser draws it, for a viewer whose copy of the page doesn't show its cards to
// Sahra's reader: the page runs in a hidden window (muted, no new windows, no other sites), and once its
// links to titles are drawn, the rows are read from the drawn page: each heading with the links under it,
// each link's name and picture. The window shows itself only for the site's "are you a robot" check.
const SD_READ_ROWS = String.raw`(() => {
  const abs = (u) => { try { return new URL(u, location.href).href; } catch { return ''; } };
  const isTitle = (h) => /^https:\/\/([a-z0-9-]+\.)*stardima\.com(\.[a-z]{2,4})?\/(tvshow|movie)\/[^/?#]+\/?$/i.test(h);
  const pic = (img) => img ? (img.currentSrc || img.getAttribute('data-src') || img.src || '') : '';
  const rows = []; let cur = null; const seen = new Map();
  const walk = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
  for (let n = walk.currentNode; n; n = walk.nextNode()) {
    if (n.tagName === 'H2') { const t = (n.textContent || '').trim().replace(/\s+/g, ' '); if (t) { cur = { title: t.slice(0, 80), items: [] }; rows.push(cur); } continue; }
    if (n.tagName !== 'A') continue;
    const href = abs(n.getAttribute('href') || '');
    if (!isTitle(href)) continue;
    let img = n.querySelector('img'), up = n;
    for (let k = 0; !img && k < 4 && up.parentElement; k++) { up = up.parentElement; if (up.querySelectorAll('a[href*="/tvshow/"], a[href*="/movie/"]').length > 3) break; img = up.querySelector('img'); }
    const h = n.querySelector('h1,h2,h3,h4');
    const own = n.querySelector('img');
    const words = (n.textContent || '').trim().replace(/\s+/g, ' ');
    const title = (h && h.textContent.trim()) || (own && own.alt) || n.title || n.getAttribute('aria-label') || (words.length < 90 ? words : '');
    const had = seen.get(href);
    if (had) { if (!had.title) had.title = title; if (!had.poster) had.poster = pic(img); continue; }
    if (!cur) { cur = { title: '', items: [] }; rows.push(cur); }
    const it = { url: href, title: String(title || '').trim().slice(0, 140), poster: pic(img) };
    seen.set(href, it); cur.items.push(it);
  }
  return { rows: rows.filter((r) => r.items.length).slice(0, 20).map((r) => ({ title: r.title, items: r.items.slice(0, 60) })), title: document.title, url: location.href, links: seen.size, html: document.documentElement.outerHTML.slice(0, 3000000) };
})()`;
const sdRendering = new Map();
function sdRender(url) {
  if (sdRendering.has(url)) return sdRendering.get(url);
  const p = new Promise((resolve) => {
    const origin = new URL(url).origin;
    const start = Date.now();
    const w = new BrowserWindow({ show: false, width: 1280, height: 900, autoHideMenuBar: true, title: 'Stardima',
      webPreferences: { partition: SD_PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
    w.webContents.setUserAgent(chromeUA());
    w.webContents.setAudioMuted(true);
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e, to) => { try { if (new URL(to).origin !== origin) e.preventDefault(); } catch { e.preventDefault(); } });
    let done = false, shown = false, busy = false, failed = '';
    w.webContents.on('did-fail-load', (_e, code, desc, u, main) => { if (main && code !== -3) failed = `${code} ${desc}`; });
    const finish = async (why) => {
      if (done) return; done = true; clearInterval(timer);
      let got = null;
      try { if (!w.isDestroyed()) got = await w.webContents.executeJavaScript(SD_READ_ROWS); } catch (e) { failed = failed || e.message; }
      if (!w.isDestroyed()) w.destroy();
      const out = { ok: !!got?.rows?.length, why, ms: Date.now() - start, error: failed, title: got?.title || '', url: got?.url || '', links: got?.links || 0, rows: got?.rows || [], html: got?.html || '' };
      diag('stardima: drawn page', why, Math.round(out.ms / 1000) + ' s', 'links', out.links, 'rows', out.rows.length, out.error || '');
      resolve(out);
    };
    const timer = setInterval(async () => {
      if (w.isDestroyed()) return finish('closed');
      if (busy) return; busy = true;
      const t = Date.now() - start;
      try {
        const st = await w.webContents.executeJavaScript(`({ n: document.querySelectorAll('a[href*="/tvshow/"], a[href*="/movie/"]').length, check: /challenge-platform|cf-chl|Just a moment|Verifying you are human/i.test(document.documentElement.innerHTML.slice(0, 200000)) })`).catch(() => ({ n: 0, check: false }));
        if (st.n >= 8 && !w.webContents.isLoading() && t > 2500) return finish('drawn');
        if (st.check && !shown && t > 12000) { shown = true; w.setTitle('ستارديما بتتأكد إنك مش روبوت'); w.show(); w.focus(); }
        if (failed && t > 5000) return finish('failed');
        if (t > (st.check ? 120000 : 40000)) return finish('time');
      } finally { busy = false; }
    }, 1000);
    w.on('closed', () => finish('closed'));
    w.loadURL(url).catch(() => {});
  }).finally(() => setTimeout(() => sdRendering.delete(url), 3000));
  sdRendering.set(url, p);
  return p;
}
async function sdGet(u, headers, signal) {
  const res = await sdSession().fetch(u, { headers, signal });
  const text = await res.text();
  return { res, text };
}
appHandle('stardima:pass', (_e, url) => { const u = new URL(url); if (u.protocol !== 'https:' || !STARDIMA_HOSTS.test(u.hostname)) throw new Error('not a Stardima address'); return sdPass(u.toString(), true); });
appHandle('stardima:render', (_e, url) => { const u = new URL(url); if (u.protocol !== 'https:' || !/(^|\.)stardima\.com$/i.test(u.hostname)) throw new Error('not a Stardima page'); return sdRender(u.toString()); });
appHandle('stardima:get', async (_e, { url, json, referer } = {}) => {
  let u;
  try { u = new URL(url); } catch { throw new Error('bad address'); }
  if (u.protocol !== 'https:' || !STARDIMA_HOSTS.test(u.hostname)) throw new Error('not a Stardima address: ' + u.hostname);
  const headers = { 'Accept-Language': 'ar,en;q=0.8', Accept: json ? 'application/json, text/plain, */*' : 'text/html,application/xhtml+xml,*/*;q=0.8' };
  if (json) headers['X-Requested-With'] = 'XMLHttpRequest';
  if (referer && /^https:\/\//.test(referer)) headers.Referer = referer;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    let { res, text } = await sdGet(u.toString(), headers, ctrl.signal);
    if (sdChallenged(res, text)) {
      clearTimeout(timer);
      if (await sdPass(u.toString())) ({ res, text } = await sdGet(u.toString(), headers));
      if (sdChallenged(res, text)) { diag('stardima: still checked', u.hostname, res.status); return { status: res.status, url: u.toString(), text: '', checked: true }; }
    }
    if (res.status >= 400) diag('stardima:', u.hostname, 'HTTP', res.status);
    return { status: res.status, url: res.url || u.toString(), text };
  } catch (e) {
    diag('stardima:', u.hostname, ctrl.signal.aborted ? 'no answer in 25 s' : e.message);
    throw new Error(ctrl.signal.aborted ? 'no answer in 25 s' : e.message);
  } finally { clearTimeout(timer); }
});

// MyCima inside Sahra (renderer/mycima.js): the same way as Stardima above, in a session of its own. Its
// video servers' pages (liiivideo.com, the host its pieces come from, and Mixdrop) are read here too.
const MYCIMA_HOSTS = /(^|\.)(mycima\.cc|liiivideo\.com|visitmycityfor365days\.cc|mixdrop\.[a-z]{2,4}|mxdrop\.[a-z]{2,4}|mxcontent\.net)$/i;
const MC_PARTITION = 'persist:mycima';
let mcSes = null;
function mcSession() {
  if (!mcSes) { mcSes = session.fromPartition(MC_PARTITION); mcSes.setUserAgent(chromeUA()); }
  return mcSes;
}
// If the site's Cloudflare check stops a request, its home page runs in a hidden window so the check runs
// as in a browser, then Sahra asks again. A check that wants a click shows that window (the check only).
let mcPassing = null;
function mcPass(origin) {
  if (mcPassing) return mcPassing;
  mcPassing = new Promise((resolve) => {
    diag('mycima: site check at', new URL(origin).hostname);
    const w = new BrowserWindow({ show: false, width: 520, height: 640, autoHideMenuBar: true, title: 'MyCima',
      webPreferences: { partition: MC_PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    w.webContents.setUserAgent(chromeUA());
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e, to) => { try { if (new URL(to).origin !== origin) e.preventDefault(); } catch { e.preventDefault(); } });
    let done = false, shown = false;
    const start = Date.now();
    const finish = (ok) => { if (done) return; done = true; clearInterval(timer); diag('mycima: site check', ok ? 'passed' : 'not passed'); if (!w.isDestroyed()) w.destroy(); resolve(ok); };
    const timer = setInterval(async () => {
      if (w.isDestroyed()) return finish(false);
      const t = Date.now() - start;
      const busy = await w.webContents.executeJavaScript(`/challenge-platform|cf-chl|Just a moment|Attention Required/i.test(document.documentElement.innerHTML.slice(0, 20000)) || !document.body`, true).catch(() => true);
      if (!busy && !w.webContents.isLoading() && t > 1500) return finish(true);
      if (!shown && t > 12000) { shown = true; w.setTitle('سيما وبس بتتأكد إنك مش روبوت'); w.show(); w.focus(); }
      if (t > 120000) finish(false);
    }, 1000);
    w.on('closed', () => finish(false));
    w.loadURL(origin + '/').catch(() => {});
  }).finally(() => setTimeout(() => { mcPassing = null; }, 5000));
  return mcPassing;
}
async function mcFetch(u, headers, signal) {
  const res = await mcSession().fetch(u, { headers, signal });
  return { res, text: await res.text() };
}
appHandle('mycima:get', async (_e, { url, referer } = {}) => {
  let u;
  try { u = new URL(url); } catch { throw new Error('bad address'); }
  if (u.protocol !== 'https:' || !MYCIMA_HOSTS.test(u.hostname)) throw new Error('not a MyCima address: ' + u.hostname);
  const headers = { 'Accept-Language': 'ar,en;q=0.8', Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' };
  // A server's page is asked with the site's address as referer first, and with none if that is refused
  // ("Video embed restricted for this domain"): the caller passes the referer it wants, none for no referer.
  if (referer && /^https:\/\//.test(referer)) headers.Referer = referer;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    let { res, text } = await mcFetch(u.toString(), headers, ctrl.signal);
    if (sdChallenged(res, text)) {
      clearTimeout(timer);
      if (await mcPass(u.origin)) ({ res, text } = await mcFetch(u.toString(), headers));
      if (sdChallenged(res, text)) { diag('mycima: still checked', u.hostname, res.status); return { status: res.status, url: u.toString(), text: '', checked: true }; }
    }
    if (res.status >= 400) diag('mycima:', u.hostname, 'HTTP', res.status);
    return { status: res.status, url: res.url || u.toString(), text };
  } catch (e) {
    diag('mycima:', u.hostname, ctrl.signal.aborted ? 'no answer in 25 s' : e.message);
    throw new Error(ctrl.signal.aborted ? 'no answer in 25 s' : e.message);
  } finally { clearTimeout(timer); }
});

// ---------- Stardima downloads: a film or an episode saved as one video file in Videos\Sahra ----------
// An mp4 is saved as it is. An HLS video (a list of pieces) is saved piece by piece into one file: .ts for
// plain pieces, .mp4 for fMP4 pieces; AES-128 pieces are opened with their key. Nothing else is downloaded.
const sdJobs = new Map(); // id -> { id, name, file, state, got, total, unit, error, ctrl }
let sdJobN = 0;
// The folder the person chose for video downloads (asked once, changed in Settings); until then Videos\Sahra.
const sdCfg = () => path.join(app.getPath('userData'), 'stardima-dl.json');
const sdDefault = () => path.join(app.getPath('videos'), 'Sahra');
let sdChosen;
const sdChosenDir = () => { if (sdChosen === undefined) { try { const d = JSON.parse(fs.readFileSync(sdCfg(), 'utf8')).dir; sdChosen = typeof d === 'string' && path.isAbsolute(d) ? d : ''; } catch { sdChosen = ''; } } return sdChosen; };
const sdFolder = () => sdChosenDir() || sdDefault();
const sdSetDir = (dir) => { sdChosen = dir; try { fs.writeFileSync(sdCfg(), JSON.stringify({ dir })); } catch {} };
const sdSafe = (s) => String(s || 'video').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'video';
const sdPublic = (j) => ({ id: j.id, name: j.name, file: j.file, size: j.size, state: j.state, got: j.got, total: j.total, unit: j.unit, error: j.error, image: j.image, page: j.page });
function sdTell(j) { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('stardima:dl', sdPublic(j)); }
async function sdFetch(url, referer, signal, tries = 3) {
  const u = new URL(url);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad address');
  for (let k = 1; ; k++) {
    try {
      const res = await sdSession().fetch(u.toString(), { headers: referer ? { Referer: referer } : {}, signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res;
    } catch (e) {
      if (signal.aborted || k >= tries) throw e;
      await new Promise((r) => setTimeout(r, 1500 * k));
    }
  }
}
function sdAttrs(line) { const a = {}; for (const m of line.matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) a[m[1]] = m[2].replace(/^"|"$/g, ''); return a; }
async function sdHls(j, url, referer, out) {
  let base = url, text = await (await sdFetch(url, referer, j.ctrl.signal)).text();
  if (/#EXT-X-STREAM-INF/.test(text)) { // a list of qualities: the best one
    const lines = text.split(/\r?\n/); let best = null;
    lines.forEach((l, i) => { if (l.startsWith('#EXT-X-STREAM-INF')) { const a = sdAttrs(l); const bw = Number(a.BANDWIDTH) || 0; const next = lines.slice(i + 1).find((x) => x && !x.startsWith('#')); if (next && (!best || bw > best.bw)) best = { bw, url: new URL(next.trim(), base).toString() }; } });
    if (!best) throw new Error('no quality');
    base = best.url; text = await (await sdFetch(base, referer, j.ctrl.signal)).text();
  }
  const parts = []; let key = null, map = null, seq = 0;
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) continue;
    if (l.startsWith('#EXT-X-MEDIA-SEQUENCE:')) seq = Number(l.split(':')[1]) || 0;
    else if (l.startsWith('#EXT-X-KEY:')) { const a = sdAttrs(l.slice(11)); if (a.METHOD === 'NONE') key = null; else if (a.METHOD === 'AES-128') key = { uri: new URL(a.URI, base).toString(), iv: a.IV }; else throw new Error('protected video'); }
    else if (l.startsWith('#EXT-X-MAP:')) { const a = sdAttrs(l.slice(11)); map = new URL(a.URI, base).toString(); }
    else if (!l.startsWith('#')) parts.push({ url: new URL(l, base).toString(), key, n: seq + parts.length });
  }
  if (!parts.length) throw new Error('empty video list');
  const file = out + (map ? '.mp4' : '.ts');
  const tmp = file + '.part';
  const fd = fs.openSync(tmp, 'w');
  const keys = new Map();
  const getKey = async (uri) => { if (!keys.has(uri)) keys.set(uri, Buffer.from(await (await sdFetch(uri, referer, j.ctrl.signal)).arrayBuffer())); return keys.get(uri); };
  const piece = async (p) => {
    let b = Buffer.from(await (await sdFetch(p.url, referer, j.ctrl.signal)).arrayBuffer());
    if (p.key) {
      const iv = p.key.iv ? Buffer.from(p.key.iv.replace(/^0x/i, '').padStart(32, '0'), 'hex') : (() => { const x = Buffer.alloc(16); x.writeUInt32BE(p.n >>> 0, 12); return x; })();
      const d = require('crypto').createDecipheriv('aes-128-cbc', await getKey(p.key.uri), iv);
      b = Buffer.concat([d.update(b), d.final()]);
    }
    return b;
  };
  try {
    j.unit = 'parts'; j.total = parts.length; j.got = 0; sdTell(j);
    if (map) fs.writeSync(fd, Buffer.from(await (await sdFetch(map, referer, j.ctrl.signal)).arrayBuffer()));
    let last = 0;
    for (let i = 0; i < parts.length; i += 4) { // four pieces at a time, written in order
      const bufs = await Promise.all(parts.slice(i, i + 4).map(piece));
      for (const b of bufs) fs.writeSync(fd, b);
      j.got = Math.min(parts.length, i + 4);
      if (Date.now() - last > 700 || j.got === parts.length) { last = Date.now(); sdTell(j); }
    }
  } finally { fs.closeSync(fd); }
  return { tmp, file };
}
// One mp4 file. Video servers slow each connection down, so a file that allows it comes in 8 MB parts,
// four at a time, each written at its own place in the file.
async function sdMp4(j, url, referer, out) {
  const file = out + '.mp4', tmp = file + '.part';
  const res = await sdFetch(url, referer, j.ctrl.signal);
  const total = Number(res.headers.get('content-length')) || 0;
  j.unit = 'bytes'; j.total = total; j.got = 0; sdTell(j);
  let last = 0;
  const tick = (n) => { j.got += n; if (Date.now() - last > 700) { last = Date.now(); sdTell(j); } };
  if (total > 16e6 && /bytes/i.test(res.headers.get('accept-ranges') || '')) {
    try { await res.body.cancel(); } catch {}
    const fd = fs.openSync(tmp, 'w');
    try {
      const SIZE = 8 * 1024 * 1024, parts = [];
      for (let a = 0; a < total; a += SIZE) parts.push([a, Math.min(total, a + SIZE) - 1]);
      let next = 0;
      const worker = async () => {
        while (next < parts.length) {
          const [a, b] = parts[next++];
          for (let k = 1; ; k++) {
            let at = a;
            try {
              const r = await sdSession().fetch(url, { headers: { ...(referer ? { Referer: referer } : {}), Range: `bytes=${a}-${b}` }, signal: j.ctrl.signal });
              if (r.status !== 206) throw new Error('HTTP ' + r.status);
              for await (const c of r.body) { const buf = Buffer.from(c); fs.writeSync(fd, buf, 0, buf.length, at); at += buf.length; tick(buf.length); }
              if (at !== b + 1) throw new Error('short part');
              break;
            } catch (e) {
              j.got -= at - a;
              if (j.ctrl.signal.aborted || k >= 4) throw e;
              await new Promise((r) => setTimeout(r, 1500 * k));
            }
          }
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
    } finally { fs.closeSync(fd); }
    return { tmp, file };
  }
  const ws = fs.createWriteStream(tmp);
  try {
    for await (const chunk of res.body) {
      if (!ws.write(chunk)) await new Promise((r) => ws.once('drain', r));
      tick(chunk.length);
    }
  } finally { await new Promise((r) => ws.end(r)); }
  return { tmp, file };
}
appHandle('stardima:download', (_e, { url, hls, referer, name, image, page } = {}) => {
  if (!/^https:\/\//.test(String(url || ''))) throw new Error('bad address');
  fs.mkdirSync(sdFolder(), { recursive: true });
  const j = { id: 'd' + (++sdJobN), name: sdSafe(name), state: 'run', got: 0, total: 0, unit: hls ? 'parts' : 'bytes', ctrl: new AbortController(), image: /^https:\/\//.test(image || '') ? image : '', page: page || '' };
  sdJobs.set(j.id, j);
  let out = path.join(sdFolder(), j.name);
  for (let k = 2; ['.mp4', '.ts'].some((x) => fs.existsSync(out + x)); k++) out = path.join(sdFolder(), `${j.name} (${k})`);
  (async () => {
    let r = null;
    try {
      r = await (hls ? sdHls(j, url, referer, out) : sdMp4(j, url, referer, out));
      fs.renameSync(r.tmp, r.file);
      j.file = r.file; j.state = 'done'; j.got = j.total; try { j.size = fs.statSync(r.file).size; } catch {}
    } catch (e) {
      j.state = j.ctrl.signal.aborted ? 'stopped' : 'fail'; j.error = String(e.message || e);
      if (r?.tmp) fs.rmSync(r.tmp, { force: true });
      for (const x of ['.mp4.part', '.ts.part']) fs.rmSync(out + x, { force: true });
    }
    sdTell(j);
  })();
  return sdPublic(j);
});
appHandle('stardima:dlDir', () => ({ dir: sdFolder(), chosen: !!sdChosenDir(), def: sdDefault() }));
appHandle('stardima:dlChoose', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: sdFolder() });
  if (r.canceled || !r.filePaths[0]) return null;
  sdSetDir(r.filePaths[0]);
  return { dir: sdFolder() };
});
appHandle('stardima:dlUseDefault', () => { sdSetDir(sdDefault()); return { dir: sdFolder() }; });
appHandle('stardima:dlStop', (_e, id) => { const j = sdJobs.get(id); if (j && j.state === 'run') j.ctrl.abort(); return true; });
// Downloads made now, then the video files already in Videos\Sahra.
appHandle('stardima:dlList', () => {
  const jobs = [...sdJobs.values()].map(sdPublic).reverse();
  const seen = new Set(jobs.map((j) => j.file).filter(Boolean));
  let files = [];
  try {
    files = fs.readdirSync(sdFolder()).filter((f) => /\.(mp4|ts)$/i.test(f)).map((f) => path.join(sdFolder(), f)).filter((f) => !seen.has(f))
      .map((f) => ({ id: 'f:' + f, name: path.basename(f).replace(/\.(mp4|ts)$/i, ''), file: f, state: 'done', mtime: fs.statSync(f).mtimeMs, size: fs.statSync(f).size }))
      .sort((a, b) => b.mtime - a.mtime);
  } catch {}
  return [...jobs, ...files];
});
const sdOwn = (f) => typeof f === 'string' && path.resolve(f).startsWith(sdFolder() + path.sep) && fs.existsSync(f);
appHandle('stardima:dlOpen', (_e, f) => (sdOwn(f) ? shell.openPath(f) : 'not found'));
appHandle('stardima:dlShow', (_e, f) => { if (sdOwn(f)) shell.showItemInFolder(f); else { fs.mkdirSync(sdFolder(), { recursive: true }); shell.openPath(sdFolder()); } return true; });
appHandle('stardima:dlDelete', (_e, f) => { if (sdOwn(f)) fs.rmSync(f, { force: true }); for (const j of sdJobs.values()) if (j.file === f) sdJobs.delete(j.id); return true; });

// Before Sahra's player opens a found video: send the page as referer to every media host it used.
appHandle('media:prepare', (_e, { url, referer, wcId, domain }) => {
  const ref = referer || url;
  mediaHosts.set(hostOf(url), ref);
  // domain: the video's other parts come from other servers of the same company (Stardima's video servers
  // hand out a list on one host and its pieces on another), so the whole domain gets the page as referer.
  if (domain) { const d = hostOf(url).split('.').slice(-2).join('.'); if (d.includes('.')) mediaDomains.set(d, ref); }
  for (const h of pageMediaHosts.get(wcId) || []) mediaHosts.set(h, ref);
  return true;
});

appHandle('open-external', (_e, url) => { if (/^https?:/.test(url)) shell.openExternal(url); });
appHandle('platform', () => process.platform);
appHandle('app:recovered', () => { const r = recovered; recovered = false; return r; });

// ---------- The local streaming server (the Streaming section) ----------
// A stream an addon gives often only answers with the addon's own headers (behaviorHints.proxyHeaders), and a
// file on another site cannot be read by Sahra's page at all (CORS). So the player asks this server instead:
// it makes the request itself with those headers, follows the redirects the file server hands out, and passes
// the answer back with its real status and its byte ranges, so seeking works. It listens on 127.0.0.1 only and
// needs the token made when it starts, so no other program on the computer can use it to fetch anything.
const StreamProxy = require('./renderer/stream-proxy-core.js');
const TorrentCore = require('./renderer/torrent-core.js');
const MediaPlan = require('./renderer/media-plan-core.js');
const { spawn } = require('child_process');
// ffmpeg and ffprobe ship with the app (ffmpeg-static, ffprobe-static); a machine that has its own is fine too.
const FFMPEG = (() => { try { return require('ffmpeg-static'); } catch { return 'ffmpeg'; } })();
const FFPROBE = (() => { try { return require('ffprobe-static').path; } catch { return 'ffprobe'; } })();
const STREAM_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag', 'cache-control', 'content-disposition'];
const STREAM_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Range, Accept, Content-Type',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type, X-Sahra-Upstream',
};
let streamServerPromise = null;
function streamServer() {
  if (streamServerPromise) return streamServerPromise;
  streamServerPromise = new Promise((resolve) => {
    const token = require('crypto').randomBytes(18).toString('base64url');
    const server = http.createServer((req, res) => answerStreamRequest(req, res, token));
    server.on('error', (e) => { console.warn('stream server:', e.message); streamServerPromise = null; resolve(null); });
    server.listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${server.address().port}`, token }));
  });
  return streamServerPromise;
}
function streamFail(res, code, why) {
  if (res.headersSent) return res.destroy();
  res.writeHead(code, { ...STREAM_CORS, 'Content-Type': 'text/plain; charset=utf-8', 'X-Sahra-Error': why });
  res.end(why);
}
/** One request upstream, redirects followed (a file server almost always moves you to another host). */
function pipeStream(req, res, target, headers, asked, state, depth) {
  let up;
  try { up = (target.startsWith('https:') ? https : http).request(target, { method: req.method === 'HEAD' ? 'HEAD' : 'GET', headers, timeout: 25000 }); }
  catch { return streamFail(res, 400, 'bad url'); }
  state.up = up;
  let done = false;
  up.on('timeout', () => up.destroy(new Error('timeout')));
  up.on('error', (e) => { if (done) return; done = true; streamFail(res, /timeout/i.test(String(e && e.message)) ? 504 : 502, 'upstream'); });
  up.on('response', (r) => {
    done = true;
    const loc = r.headers.location;
    if (loc && [301, 302, 303, 307, 308].includes(r.statusCode) && depth < 5) {
      r.resume();
      let next = '';
      try { next = new URL(loc, target).toString(); } catch {}
      if (/^https?:\/\//i.test(next)) return pipeStream(req, res, next, headers, asked, state, depth + 1);
    }
    const out = { ...STREAM_CORS, 'X-Sahra-Upstream': String(r.statusCode || 0) };
    for (const k of STREAM_HEADERS) if (r.headers[k] != null) out[k] = r.headers[k];
    Object.assign(out, StreamProxy.responseHeaders(asked));
    res.writeHead(r.statusCode || 502, out);
    if (req.method === 'HEAD') { r.resume(); return res.end(); }
    r.on('error', () => res.destroy());
    r.pipe(res);
  });
  up.end();
}
function answerStreamRequest(req, res, token) {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'OPTIONS') { res.writeHead(204, STREAM_CORS); return res.end(); }
  if (u.searchParams.get('t') !== token) return streamFail(res, 403, 'no token');
  if (u.pathname.startsWith('/torrent/')) return answerTorrentRequest(req, res, u).catch(() => streamFail(res, 500, 'torrent'));
  if (u.pathname === '/remux') return answerRemuxRequest(req, res, u).catch(() => streamFail(res, 500, 'remux'));
  if (u.pathname !== '/proxy') return streamFail(res, 404, 'not found');
  const target = u.searchParams.get('url') || '';
  if (!/^https?:\/\//i.test(target)) return streamFail(res, 400, 'bad url');
  let asked = {};
  try { asked = JSON.parse(u.searchParams.get('h') || '{}'); } catch {}
  const headers = { 'Accept-Encoding': 'identity', ...StreamProxy.requestHeaders(asked) };
  if (!Object.keys(headers).some((k) => k.toLowerCase() === 'user-agent')) headers['User-Agent'] = chromeUA();
  if (req.headers.range) headers.Range = String(req.headers.range).slice(0, 100);
  const state = { up: null };
  // The player moving on (a seek, another source): stop asking for the bytes it no longer wants.
  res.on('close', () => { if (!res.writableEnded && state.up) state.up.destroy(); });
  pipeStream(req, res, target, headers, asked, state, 0);
}
appHandle('stream:server', () => streamServer());

// ---------- Torrents, on the same server (the Streaming section) ----------
// An addon can give a stream as an info hash instead of a link. WebTorrent runs here, picks the largest video
// file in the torrent, and hands the player a byte range at a time, so seeking works the way it does on any
// other file. Nothing is downloaded that is not being watched, and a torrent is forgotten a while after the
// player moves on.
let torrentClient = null;
const torrentAdded = new Map(); // hash -> when it was added
const torrentUsed = new Map(); // hash -> when it was last asked for
function torrents() {
  if (torrentClient) return torrentClient;
  const WebTorrent = require('webtorrent');
  torrentClient = new WebTorrent({ maxConns: 60 });
  torrentClient.on('error', (e) => console.warn('torrent client:', e.message));
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [hash, at] of torrentUsed) {
      if (now - at < 10 * 60 * 1000) continue;
      const t = torrentClient.get(hash);
      if (t) t.destroy({ destroyStore: true });
      torrentUsed.delete(hash);
      torrentAdded.delete(hash);
    }
  }, 60 * 1000);
  sweep.unref?.();
  return torrentClient;
}
const torrentDir = () => {
  const dir = path.join(app.getPath('userData'), 'torrents');
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  return dir;
};
const torrentSnapshot = (t) => TorrentCore.state({ numPeers: t.numPeers, progress: t.progress, downloadSpeed: t.downloadSpeed, downloaded: t.downloaded, length: t.length, ready: t.ready });
function torrentJson(res, body) {
  const raw = Buffer.from(JSON.stringify(body));
  res.writeHead(200, { ...STREAM_CORS, 'Content-Type': 'application/json', 'Content-Length': String(raw.length), 'Cache-Control': 'no-store' });
  res.end(raw);
}
async function answerTorrentRequest(req, res, u) {
  const p = TorrentCore.parsePath(u.pathname.replace(/\/status$/, ''));
  if (!p) return streamFail(res, 404, 'not found');
  let client;
  try { client = torrents(); } catch (e) { return streamFail(res, 503, 'torrent engine'); }
  let t = client.get(p.hash);
  if (!t) {
    const sources = u.searchParams.getAll('tr').slice(0, 12);
    try { t = client.add(TorrentCore.magnet(p.hash, { sources }), { path: torrentDir() }); } catch { return streamFail(res, 400, 'bad torrent'); }
    torrentAdded.set(p.hash, Date.now());
  }
  torrentUsed.set(p.hash, Date.now());
  const waited = (Date.now() - (torrentAdded.get(p.hash) || Date.now())) / 1000;
  const snapshot = { ...torrentSnapshot(t), metadata: !!t.ready };
  if (/\/status$/.test(u.pathname)) return torrentJson(res, { ...snapshot, phase: TorrentCore.phase(snapshot, waited), file: t.ready ? (TorrentCore.pickFile(t.files) || {}).name || '' : '' });
  // The player needs the file list before it can ask for bytes: wait for it, but not forever.
  if (!t.ready) {
    const until = Date.now() + 25000;
    while (!t.ready && !t.destroyed && Date.now() < until) await new Promise((r) => setTimeout(r, 200));
    if (!t.ready) return streamFail(res, 504, 'no metadata');
  }
  const picked = TorrentCore.pickFile(t.files);
  const index = p.index != null && t.files[p.index] ? p.index : picked && picked.index;
  const file = index == null ? null : t.files[index];
  if (!file) return streamFail(res, 404, 'no file');
  const size = file.length;
  const range = StreamProxy.resolveRange(StreamProxy.parseRange(req.headers.range), size);
  if (range && range.unsatisfiable) {
    res.writeHead(416, { ...STREAM_CORS, 'Content-Range': `bytes */${size}` });
    return res.end();
  }
  const start = range ? range.start : 0;
  const end = range ? range.end : size - 1;
  const out = { ...STREAM_CORS, 'Content-Type': TorrentCore.videoType(file.name), 'Accept-Ranges': 'bytes',
    'Content-Length': String(end - start + 1), 'X-Sahra-Torrent': String(torrentSnapshot(t).percent) };
  if (range) out['Content-Range'] = StreamProxy.contentRange(range, size);
  res.writeHead(range ? 206 : 200, out);
  if (req.method === 'HEAD') return res.end();
  const bytes = file.createReadStream({ start, end });
  bytes.on('error', () => res.destroy());
  res.on('close', () => bytes.destroy());
  bytes.pipe(res);
}
app.on('before-quit', () => { try { torrentClient?.destroy(); } catch {} for (const job of [...remuxJobs.values()]) stopRemux(job, true); });

// ---------- Remux, and audio-only transcode (the Streaming section) ----------
// Chromium cannot open an MKV and cannot decode AC-3, E-AC-3 or DTS. The picture inside those files is almost
// always H.264, which it plays happily - so the same tracks are put into a fragmented MP4 on the way to the
// player, and only the audio is re-encoded when the audio itself is the blocker. The picture is never
// re-encoded here: a format Chromium cannot decode (HEVC) is said plainly instead of playing black.
const probeCache = new Map();
function probeStream(target, headers) {
  if (probeCache.has(target)) return probeCache.get(target);
  const job = new Promise((resolve) => {
    const args = ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format'];
    const h = MediaPlan.headerArg(headers);
    if (h) args.push('-headers', h);
    args.push(target);
    let out = '';
    let child;
    try { child = spawn(FFPROBE, args, { windowsHide: true }); } catch { return resolve(null); }
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 20000);
    child.stdout.on('data', (d) => { if (out.length < 400000) out += d.toString(); });
    child.on('error', () => { clearTimeout(timer); resolve(null); });
    child.on('close', () => {
      clearTimeout(timer);
      try { resolve(MediaPlan.readProbe(JSON.parse(out))); } catch { resolve(null); }
    });
  });
  probeCache.set(target, job);
  setTimeout(() => probeCache.delete(target), 10 * 60 * 1000).unref?.();
  return job;
}
// The remux writes a fragmented MP4 into a file that grows, and that file is served with byte ranges from the
// part already written. A player that can range works out where a minute is from the total it was given; a
// growing file has no total of its own yet, so the probe's length and bit rates give one up front.
const REMUX_WAIT_MS = 45000; // how long a range request waits for bytes ffmpeg has not written yet
const REMUX_IDLE_MS = 90 * 1000; // a remux nothing has asked about for this long is stopped and its file removed
const remuxJobs = new Map(); // key -> job
let remuxPruned = false;

function remuxDir() {
  const d = path.join(app.getPath('userData'), 'remux');
  try { fs.mkdirSync(d, { recursive: true }); } catch {}
  // Leftovers from an earlier run are films nobody is watching: the folder starts empty.
  if (!remuxPruned) {
    remuxPruned = true;
    try { for (const f of fs.readdirSync(d)) fs.unlinkSync(path.join(d, f)); } catch {}
  }
  return d;
}
const remuxBytes = (job) => { try { return fs.statSync(job.file).size; } catch { return 0; } };
const remuxKey = (target, headers, start) =>
  require('crypto').createHash('sha1').update(start + '\n' + target + '\n' + JSON.stringify(headers || {})).digest('hex').slice(0, 24);
function stopRemux(job, remove) {
  try { job.child?.kill('SIGKILL'); } catch {}
  if (remove) { try { fs.unlinkSync(job.file); } catch {} }
  remuxJobs.delete(job.key);
}
/** The ffmpeg writing this source into a file, or a new one. One per source and seek point, so the second
 *  request for the same film goes on reading the file the first one started. */
function remuxJob(target, headers, plan, start, probe) {
  const key = remuxKey(target, headers, start);
  let job = remuxJobs.get(key);
  if (job && !job.failed) { job.used = Date.now(); return job; }
  if (job) stopRemux(job, true);
  const file = path.join(remuxDir(), key + '.mp4');
  try { fs.unlinkSync(file); } catch {}
  job = { key, file, start, used: Date.now(), done: false, failed: '', estimate: MediaPlan.estimateSize(probe, plan.copyAudio) || 0 };
  try {
    job.child = spawn(FFMPEG, MediaPlan.ffmpegArgs({ input: target, action: plan.action, copyAudio: plan.copyAudio, start, headers, out: file }), { windowsHide: true });
  } catch {
    job.done = true; job.failed = 'ffmpeg';
    return job;
  }
  job.child.stderr.on('data', (d) => { const line = d.toString().trim().slice(0, 300); if (line) console.warn('ffmpeg:', line); });
  job.child.on('error', () => { job.done = true; job.failed = job.failed || 'ffmpeg'; });
  job.child.on('close', (code) => { job.done = true; if (code) job.failed = job.failed || 'ffmpeg'; });
  remuxJobs.set(key, job);
  return job;
}
/** The total the player is given: the file's own size once ffmpeg has finished, the estimate before that. */
const remuxTotal = (job) => (job.done ? remuxBytes(job) : job.estimate || remuxBytes(job));
/** Resolves true when the file holds more than `need` bytes, false when it will not (done, failed, or the wait ran out). */
function remuxWait(job, need, ms) {
  return new Promise((resolve) => {
    const until = Date.now() + ms;
    const tick = () => {
      if (remuxBytes(job) > need || job.done || job.failed || Date.now() > until) return resolve(remuxBytes(job) > need);
      setTimeout(tick, 120);
    };
    tick();
  });
}
/** One stretch of the file, copied to the answer. */
function remuxSlice(res, job, start, end) {
  return new Promise((resolve) => {
    const bytes = fs.createReadStream(job.file, { start, end });
    let settled = false;
    const closed = () => done(false);
    const done = (ok) => { if (settled) return; settled = true; res.off('close', closed); bytes.destroy(); resolve(ok); };
    res.once('close', closed);
    bytes.on('error', () => done(false));
    bytes.on('end', () => done(true));
    bytes.on('data', (b) => { if (!res.write(b)) { bytes.pause(); res.once('drain', () => bytes.resume()); } });
  });
}
/** Sends the range that was asked for, waiting for the part ffmpeg has not written yet, so a seek ahead lands
 *  as soon as the remux reaches it. Ends when the file ends, the wait runs out, or the player moves on. */
async function remuxPump(res, job, from, to) {
  let at = from;
  while (!res.destroyed && at <= to) {
    const size = remuxBytes(job);
    if (size > at) {
      const stop = Math.min(to, size - 1);
      if (!(await remuxSlice(res, job, at, stop))) return;
      at = stop + 1;
      continue;
    }
    if (job.done || job.failed) break;
    if (!(await remuxWait(job, at, REMUX_WAIT_MS))) break;
  }
  if (!res.writableEnded && !res.destroyed) res.end();
}
async function answerRemuxRequest(req, res, u) {
  const target = u.searchParams.get('url') || '';
  if (!/^https?:\/\//i.test(target)) return streamFail(res, 400, 'bad url');
  let asked = {};
  try { asked = JSON.parse(u.searchParams.get('h') || '{}'); } catch {}
  const headers = StreamProxy.requestHeaders(asked);
  const probe = await probeStream(target, headers);
  const plan = probe ? MediaPlan.plan(probe) : { action: 'remux', copyAudio: false, why: '' };
  const duration = probe ? MediaPlan.lengthOf(probe) : 0;
  if (u.searchParams.get('plan')) return torrentJson(res, { probe, plan, duration });
  if (plan.action === 'unsupported') return streamFail(res, 415, 'format:' + ((probe && probe.video) || ''));
  if (plan.action === 'direct') return streamFail(res, 409, 'direct');
  const start = Math.max(0, Number(u.searchParams.get('ss')) || 0);
  const job = remuxJob(target, headers, plan, start, probe);
  job.used = Date.now();
  if (u.searchParams.get('status')) return torrentJson(res, { done: !!job.done, failed: job.failed || '', bytes: remuxBytes(job), total: remuxTotal(job), duration });
  const total = remuxTotal(job);
  const range = total > 0 ? StreamProxy.resolveRange(StreamProxy.parseRange(req.headers.range), total) : null;
  if (range && range.unsatisfiable) {
    res.writeHead(416, { ...STREAM_CORS, 'Content-Range': `bytes */${total}` });
    return res.end();
  }
  const from = range ? range.start : 0;
  const to = range ? range.end : (total > 0 ? total - 1 : Number.MAX_SAFE_INTEGER);
  const head = { ...STREAM_CORS, 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store', 'Accept-Ranges': total > 0 ? 'bytes' : 'none' };
  if (total > 0) head['Content-Length'] = String(to - from + 1);
  if (range) head['Content-Range'] = StreamProxy.contentRange(range, total);
  res.writeHead(range ? 206 : 200, head);
  if (req.method === 'HEAD') return res.end();
  await remuxPump(res, job, from, to);
  job.used = Date.now();
}
// Nothing is kept for a player that has moved on: the remux stops and its file goes.
const remuxSweep = setInterval(() => {
  const now = Date.now();
  for (const job of [...remuxJobs.values()]) if (now - job.used > REMUX_IDLE_MS) stopRemux(job, true);
}, 30 * 1000);
remuxSweep.unref?.();

// ---------- YouTube account (official YouTube Data API) ----------
// Google refuses sign-in inside embedded browsers, so YouTube sign-in happens in the person's own
// browser (OAuth for installed apps: loopback redirect + PKCE). Sahra keeps only the refresh token,
// encrypted with the OS keychain, so the person signs in once and stays signed in.
const YT_FILE = () => path.join(app.getPath('userData'), 'youtube.json');
// Full YouTube scope: reading, plus liking songs and keeping playlists on the person's own account.
// A sign-in from before 1.0.9 has the read-only scope; Sahra asks once to sign in again for the rest.
const YT_SCOPE = 'https://www.googleapis.com/auth/youtube';
const ytCanEdit = (scope) => String(scope || '').split(/\s+/).includes(YT_SCOPE);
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
    if (j.scope && j.scope !== saved.scope) ytSave({ ...saved, scope: j.scope });
    return ytAccess.token;
  } catch (e) {
    // Revoked, or the sign-in ran out: forget it so the screen offers to sign in again.
    if (e.code === 'invalid_grant') { try { fs.unlinkSync(YT_FILE()); } catch {} throw new Error('signed-out'); }
    throw e;
  }
}
async function ytApi(resource, params, client, method = 'GET', body = null) {
  if (method === 'GET' ? !/^([a-zA-Z]+|videos\/getRating)$/.test(resource) : !YT_EDITS[resource]?.includes(method)) throw new Error('Bad YouTube request');
  const url = `https://www.googleapis.com/youtube/v3/${resource}?` + new URLSearchParams(params || {});
  for (let attempt = 0; attempt < 2; attempt++) {
    const headers = { Authorization: 'Bearer ' + (await ytAccessToken(client)) };
    if (body) headers['Content-Type'] = 'application/json';
    const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (res.status === 401 && attempt === 0) { ytAccess = null; continue; }
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw ytError(res.status, j);
    return j;
  }
}
// The changes Sahra makes on the person's YouTube account: like or dislike a song, and their own playlists.
const YT_EDITS = { 'videos/rate': ['POST'], playlists: ['POST', 'PUT', 'DELETE'], playlistItems: ['POST', 'PUT', 'DELETE'], subscriptions: ['POST', 'DELETE'] };
// e.code: 'scope' (the sign-in can only read), 'quota' (YouTube's daily limit), 'gone' (not there any more).
function ytError(status, j) {
  const reason = j.error?.errors?.[0]?.reason || j.error?.details?.[0]?.reason || '';
  const e = new Error(j.error?.message || `YouTube answered ${status}`);
  e.status = status;
  if (/insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(reason) || (status === 403 && /insufficient.*scope/i.test(e.message))) e.code = 'scope';
  else if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded/i.test(reason)) e.code = 'quota';
  else if (status === 404) e.code = 'gone';
  return e;
}
const ytCode = (e) => new Error((e.code ? `[${e.code}] ` : '') + e.message);
appHandle('yt:status', () => { const s = ytLoad(); return s?.refresh_token ? { signedIn: true, profile: s.profile || null, canEdit: ytCanEdit(s.scope) } : { signedIn: false }; });
appHandle('yt:api', (_e, { path: resource, params, client }) => ytApi(resource, params, client));
// Errors cross to the page as text only, so the kind is put in front: "[scope] …", "[quota] …", "[gone] …".
appHandle('yt:edit', (_e, { method, path: resource, params, body, client }) => ytApi(resource, params, client, method, body).catch((e) => { throw ytCode(e); }));
appHandle('yt:signout', async () => {
  const s = ytLoad();
  ytAccess = null;
  try { fs.unlinkSync(YT_FILE()); } catch {}
  if (s?.refresh_token) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(s.refresh_token), { method: 'POST' }).catch(() => {});
  return true;
});
appHandle('yt:signin', (_e, { client }) => new Promise((resolve, reject) => {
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
      ytSave({ refresh_token: j.refresh_token, scope: j.scope || '' });
      let profile = null;
      try {
        const me = await ytApi('channels', { part: 'snippet', mine: 'true' }, client);
        const sn = me.items?.[0]?.snippet;
        if (sn) profile = { name: sn.title, avatar: sn.thumbnails?.default?.url || '', channelId: me.items[0].id || '' };
      } catch {}
      ytSave({ refresh_token: j.refresh_token, scope: j.scope || '', profile });
      resolve({ signedIn: true, profile, canEdit: ytCanEdit(j.scope) });
    } catch (e) { reject(e); }
  });
  server.on('error', (e) => { if (!done) { done = true; reject(e); } });
  const timer = setTimeout(() => { if (!done) { done = true; server.close(); reject(new Error('Sign-in timed out. Try again.')); } }, 5 * 60 * 1000);
  server.listen(0, '127.0.0.1', () => {
    const q = new URLSearchParams({ client_id: client.clientId, redirect_uri: `http://127.0.0.1:${server.address().port}`, response_type: 'code', scope: YT_SCOPE, code_challenge: challenge, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent select_account' });
    shell.openExternal('https://accounts.google.com/o/oauth2/v2/auth?' + q);
  });
}));

// Search suggestions as you type (YouTube's own suggest service, no account): the plain answer, read by YTParse.
appHandle('ytsuggest', async (_e, { q, hl, gl }) => {
  const query = String(q || '').slice(0, 120);
  if (!query.trim()) return '';
  const u = `https://suggestqueries-clients6.youtube.com/complete/search?client=youtube&ds=yt&oe=utf-8&hl=${encodeURIComponent(hl || 'en')}&gl=${encodeURIComponent((gl || 'US').toLowerCase())}&q=${encodeURIComponent(query)}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(u, { signal: ctrl.signal, headers: { 'User-Agent': chromeUA(), Referer: 'https://www.youtube.com/' } });
    if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
    return await res.text();
  } finally { clearTimeout(t); }
});

// YouTube search without an account: YouTube's own web API (metadata only; videos play in YouTube's player).
// auth: the YouTube home's suggestions ask as the person signed in to youtube.com inside Sahra (the website
// profile), the way YouTube's own site asks, so the suggestions are theirs. Signed out, the answer is YouTube's
// home for everyone. The answer carries sahraSignedIn.
async function ytWebAuth(origin = 'https://www.youtube.com') {
  try {
    const jar = await session.fromPartition(WEB_PARTITION).cookies.get({ url: origin });
    const sid = jar.find((c) => c.name === 'SAPISID') || jar.find((c) => c.name === '__Secure-3PAPISID');
    if (!sid) return null;
    const ts = Math.floor(Date.now() / 1000);
    const hash = require('crypto').createHash('sha1').update(`${ts} ${sid.value} ${origin}`).digest('hex');
    return { Cookie: jar.map((c) => `${c.name}=${c.value}`).join('; '), Authorization: `SAPISIDHASH ${ts}_${hash}`, 'X-Origin': origin, 'X-Goog-AuthUser': '0' };
  } catch { return null; }
}
// A song or video played in Sahra goes into the person's own YouTube Music / YouTube history (media-core.js
// ytPlayed), as the person signed in to youtube.com inside Sahra. Nothing happens when no one is signed in.
appHandle('yt:played', async (_e, { videoId, where } = {}) => {
  const music = where === 'music';
  const auth = await ytWebAuth(music ? 'https://music.youtube.com' : 'https://www.youtube.com');
  if (!auth) return { ok: false, why: 'signed-out' };
  const p = ytPrefLang(auth.Cookie, 'en', 'US');
  try {
    const r = await MediaCore.ytPlayed({ videoId, where: music ? 'music' : 'video', auth, ua: chromeUA(), hl: p.hl, gl: p.gl });
    if (!r.ok) diag('yt history', music ? 'music' : 'video', r.why);
    return r;
  } catch (e) { diag('yt history', music ? 'music' : 'video', e && e.message); return { ok: false, why: 'network' }; }
});
/** The language and country YouTube's own site uses for this person: their YouTube setting (the PREF cookie's
 *  hl and gl), else the computer's language. Signed-in answers with another language come back with
 *  machine-translated titles (an Arabic video shown with an English title), which YouTube's site never shows them. */
function ytPrefLang(cookie, hl, gl) {
  const pref = /(?:^|;\s*)PREF=([^;]*)/.exec(cookie || '');
  const q = new URLSearchParams(pref ? pref[1] : '');
  const loc = (app.getLocale() || '').replace('_', '-');
  return { hl: q.get('hl') || loc || hl, gl: q.get('gl') || gl };
}
appHandle('ytweb', async (_e, { endpoint, body, hl, gl, auth }) => {
  if (!/^(search|browse|next|reel\/reel_watch_sequence)$/.test(endpoint)) throw new Error('Unsupported YouTube request');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    let signed = auth ? await ytWebAuth() : null;
    const ask = async (who, lang, country) => {
      const res = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', Origin: 'https://www.youtube.com', Referer: 'https://www.youtube.com/', 'User-Agent': chromeUA(), ...(who || {}) },
        body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20251110.00.00', hl: lang || 'en', gl: country || 'US' } }, ...body }),
      });
      if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
      return res.json();
    };
    let j;
    if (signed) {
      const p = ytPrefLang(signed.Cookie, hl, gl);
      // A signed-in ask that fails falls back to YouTube's answer for everyone, so Up next still shows.
      try { j = await ask(signed, p.hl, p.gl); } catch (e) { if (ctrl.signal.aborted) throw e; signed = null; }
    }
    if (!j) j = await ask(null, hl, gl);
    if (auth) j.sahraSignedIn = !!signed && j.responseContext?.mainAppWebResponseContext?.loggedOut === false;
    return j;
  } finally { clearTimeout(t); }
});
