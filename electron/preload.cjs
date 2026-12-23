// Only these functions are visible to the web page (context isolation is ON).
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('api', {
  init: call('app:init'),
  saveData: call('app:saveData'),
  readConfig: call('config:read'),
  writeConfig: call('config:write'),
  backupOnce: call('config:backupOnce'),
  pickFile: call('dialog:file'),
  pickFolder: call('dialog:folder'),
  pickJson: call('dialog:openJson'),
  newJson: call('dialog:newJson'),
  launch: call('launch'),
  showInFolder: call('showInFolder'),
  pathInfo: call('pathInfo'),
  fileIcon: call('fileIcon'),
  power: call('power'),
  lock: call('lock'),
  getStartup: call('startup:get'),
  setStartup: call('startup:set'),
  setSidebar: call('window:sidebar'),
  saveWindowState: call('window:saveState'),
  setTheme: call('theme:set'),
  quit: call('app:quit'),
  onSystemTheme: (cb) => {
    const h = (_e, dark) => cb(!!dark);
    ipcRenderer.on('theme:system', h);
    return () => ipcRenderer.removeListener('theme:system', h);
  },
});
