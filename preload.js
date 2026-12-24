const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sahra', {
  xtream: (args) => ipcRenderer.invoke('xtream', args),
  fetchText: (url) => ipcRenderer.invoke('fetch-text', url),
  ytm: (endpoint, body, hl, gl) => ipcRenderer.invoke('ytm', { endpoint, body, hl, gl }),
  playlistGet: (url) => ipcRenderer.invoke('playlist:get', url),
  clipboardText: () => ipcRenderer.invoke('clipboard:text'),
  importProgress: (p) => ipcRenderer.invoke('import:progress', p),
  onImportOpen: (fn) => ipcRenderer.on('import:open', () => fn()),
  // A line for Sahra's diagnostics log (userData/diagnostics.log), to trace a playback stop afterwards.
  diag: (...parts) => ipcRenderer.send('diag', parts.slice(0, 10).map((x) => String(x ?? '').slice(0, 200))),
  ytWeb: (endpoint, body, hl, gl, opts) => ipcRenderer.invoke('ytweb', { endpoint, body, hl, gl, auth: !!(opts && opts.auth) }),
  ytPlayed: (videoId, where) => ipcRenderer.invoke('yt:played', { videoId, where }),
  ytSuggest: (q, hl, gl) => ipcRenderer.invoke('ytsuggest', { q, hl, gl }),
  youtube: {
    status: () => ipcRenderer.invoke('yt:status'),
    signIn: (client) => ipcRenderer.invoke('yt:signin', { client }),
    api: (path, params, client) => ipcRenderer.invoke('yt:api', { path, params, client }),
    edit: (method, path, params, body, client) => ipcRenderer.invoke('yt:edit', { method, path, params, body, client }),
    signOut: (client) => ipcRenderer.invoke('yt:signout', { client }),
  },
  lyrics: (track) => ipcRenderer.invoke('lyrics', track),
  saveImage: (data, name) => ipcRenderer.invoke('image:save', { data, name }), // the yearly recap's picture
  // Opt-in audio-only music: Innertube /player as visionOS (see main.js). Returns
  // { url, itag, mimeType, bitrate, duration, loudnessDb, opus, hlsUrl, client }.
  audio: (videoId, want) => ipcRenderer.invoke('ytm:audio', { videoId, want }),
  // Songs saved for offline play (offline-store.js). url() is where the page plays a saved file from.
  offline: {
    download: (job) => ipcRenderer.invoke('offline:download', job),
    abort: (name) => ipcRenderer.invoke('offline:abort', name),
    remove: (names) => ipcRenderer.invoke('offline:remove', names),
    list: () => ipcRenderer.invoke('offline:list'),
    read: (name) => ipcRenderer.invoke('offline:read', name),
    write: (name, text) => ipcRenderer.invoke('offline:write', name, text),
    space: () => ipcRenderer.invoke('offline:space'),
    // A computer's connection is not counted as mobile data.
    network: async () => ({ online: navigator.onLine, metered: false }),
    url: (name) => 'sahra-song://file/' + encodeURIComponent(name),
    onProgress: (fn) => ipcRenderer.on('offline:progress', (_e, p) => fn(p)),
  },
  // The keyboard's media keys, while a song is loaded (see main.js).
  musicKeys: (on) => ipcRenderer.invoke('music:keys', !!on),
  onMusicKey: (fn) => ipcRenderer.on('music:key', (_e, action) => fn(action)),
  loadAccounts: () => ipcRenderer.invoke('accounts:load'),
  saveAccounts: (list) => ipcRenderer.invoke('accounts:save', list),
  screenSources: () => ipcRenderer.invoke('screen:sources'),
  selectScreen: (id) => ipcRenderer.invoke('screen:select', id),
  googleAuth: (url) => ipcRenderer.invoke('auth:google', url),
  authRedirect: () => ipcRenderer.invoke('auth:redirect'),
  authStore: {
    get: (k) => ipcRenderer.invoke('auth:store:get', k),
    set: (k, v) => ipcRenderer.invoke('auth:store:set', k, v),
    remove: (k) => ipcRenderer.invoke('auth:store:remove', k),
  },
  updates: {
    get: () => ipcRenderer.invoke('update:get'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    on: (fn) => ipcRenderer.on('update:state', (_e, s) => fn(s)),
  },
  fullscreen: (on) => ipcRenderer.invoke('window:fs', on),
  onFullscreen: (fn) => ipcRenderer.on('window:fs', (_e, v) => fn(v)),
  onRoomLink: (fn) => ipcRenderer.on('room:link', (_e, url) => fn(url)),
  onMediaFound: (fn) => ipcRenderer.on('media:found', (_e, d) => fn(d)),
  // A link clicked on a website that opens a new tab: Sahra opens it as a tab of its own page view.
  onOpenTab: (fn) => ipcRenderer.on('web:open-tab', (_e, d) => fn(d)),
  mediaPrepare: (info) => ipcRenderer.invoke('media:prepare', info),
  streamServer: () => ipcRenderer.invoke('stream:server'), // the local streaming server's address and token
  stardimaGet: (url, opts) => ipcRenderer.invoke('stardima:get', { url, ...(opts || {}) }),
  mycimaGet: (url, opts) => ipcRenderer.invoke('mycima:get', { url, ...(opts || {}) }),
  stardimaPass: (url) => ipcRenderer.invoke('stardima:pass', url),
  stardimaRender: (url) => ipcRenderer.invoke('stardima:render', url),
  stardimaDownloads: {
    start: (job) => ipcRenderer.invoke('stardima:download', job),
    stop: (id) => ipcRenderer.invoke('stardima:dlStop', id),
    dir: () => ipcRenderer.invoke('stardima:dlDir'),
    chooseDir: () => ipcRenderer.invoke('stardima:dlChoose'),
    useDefaultDir: () => ipcRenderer.invoke('stardima:dlUseDefault'),
    list: () => ipcRenderer.invoke('stardima:dlList'),
    open: (file) => ipcRenderer.invoke('stardima:dlOpen', file),
    show: (file) => ipcRenderer.invoke('stardima:dlShow', file),
    remove: (file) => ipcRenderer.invoke('stardima:dlDelete', file),
    on: (fn) => ipcRenderer.on('stardima:dl', (_e, j) => fn(j)),
  },
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  platform: () => ipcRenderer.invoke('platform'),
  recovered: () => ipcRenderer.invoke('app:recovered'),
  streamLogins: {
    get: () => ipcRenderer.invoke('stream:logins'),
    forget: (id) => ipcRenderer.invoke('stream:forget', id),
    on: (fn) => ipcRenderer.on('stream:logins', (_e, map) => fn(map)),
  },
});
