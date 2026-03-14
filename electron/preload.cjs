const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getLogs: () => ipcRenderer.invoke('logs:get'),
  subscribeLogs: (callback) => {
    ipcRenderer.on('logs:line', (_e, line) => callback(line));
    return () => ipcRenderer.removeAllListeners('logs:line');
  },
  getLogFiles: () => ipcRenderer.invoke('logs:list-files'),
  readLogFile: (filename) => ipcRenderer.invoke('logs:read', filename),
  getLogsDir: () => ipcRenderer.invoke('logs:dir'),
});
