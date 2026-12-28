const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopPetAPI', {
  getInitialState: () => ipcRenderer.invoke('pet:get-initial-state'),
  saveSettings: (patch) => ipcRenderer.invoke('pet:save-settings', patch),
  setIgnoreMouseEvents: (ignore) => ipcRenderer.send('pet:set-ignore-mouse', ignore),
  openWardrobe: () => ipcRenderer.send('pet:open-wardrobe'),
  showContextMenu: () => ipcRenderer.send('pet:show-context-menu'),
  sendCommand: (cmd, payload) => ipcRenderer.send('pet:command', { cmd, payload }),
  saveBenches: (benches) => ipcRenderer.invoke('pet:save-benches', benches),
  onStateUpdated: (cb) => {
    const listener = (_event, state) => cb(state);
    ipcRenderer.on('pet:state-updated', listener);
    return () => ipcRenderer.removeListener('pet:state-updated', listener);
  },
  onWindowsUpdated: (cb) => {
    const listener = (_event, windows) => cb(windows);
    ipcRenderer.on('pet:windows-updated', listener);
    return () => ipcRenderer.removeListener('pet:windows-updated', listener);
  },
  onFullscreenChanged: (cb) => {
    const listener = (_event, isFullscreen) => cb(Boolean(isFullscreen));
    ipcRenderer.on('pet:fullscreen-changed', listener);
    return () => ipcRenderer.removeListener('pet:fullscreen-changed', listener);
  },
  onCommand: (cb) => {
    const listener = (_event, data) => cb(data);
    ipcRenderer.on('pet:command', listener);
    return () => ipcRenderer.removeListener('pet:command', listener);
  },
});
