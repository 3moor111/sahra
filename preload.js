const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sahra', {
  xtream: (args) => ipcRenderer.invoke('xtream', args),
  fetchText: (url) => ipcRenderer.invoke('fetch-text', url),
  loadAccounts: () => ipcRenderer.invoke('accounts:load'),
  saveAccounts: (list) => ipcRenderer.invoke('accounts:save', list),
  screenSources: () => ipcRenderer.invoke('screen:sources'),
  selectScreen: (id) => ipcRenderer.invoke('screen:select', id),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  platform: () => ipcRenderer.invoke('platform'),
});
