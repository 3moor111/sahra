const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sahra', {
  xtream: (args) => ipcRenderer.invoke('xtream', args),
  fetchText: (url) => ipcRenderer.invoke('fetch-text', url),
  ytm: (endpoint, body, hl, gl) => ipcRenderer.invoke('ytm', { endpoint, body, hl, gl }),
  lyrics: (track) => ipcRenderer.invoke('lyrics', track),
  loadAccounts: () => ipcRenderer.invoke('accounts:load'),
  saveAccounts: (list) => ipcRenderer.invoke('accounts:save', list),
  screenSources: () => ipcRenderer.invoke('screen:sources'),
  selectScreen: (id) => ipcRenderer.invoke('screen:select', id),
  googleAuth: (url) => ipcRenderer.invoke('auth:google', url),
  authRedirect: () => ipcRenderer.invoke('auth:redirect'),
  download: (url, name) => ipcRenderer.invoke('download:start', { url, name }),
  downloadCancel: (id) => ipcRenderer.invoke('download:cancel', id),
  showFile: (p) => ipcRenderer.invoke('download:show', p),
  onDownload: (fn) => ipcRenderer.on('download:progress', (_e, d) => fn(d)),
  updates: {
    get: () => ipcRenderer.invoke('update:get'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    on: (fn) => ipcRenderer.on('update:state', (_e, s) => fn(s)),
  },
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  platform: () => ipcRenderer.invoke('platform'),
});
