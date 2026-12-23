// TEST ONLY: runs the BRIDGE_JS that is embedded in the Rust program, with Electron's main process
// answering the commands. Proves the Rust-side JavaScript protocol works with the React app.
const { contextBridge, ipcRenderer, webFrame } = require('electron');
const js = __BRIDGE_JS__;
const map = { init: 'app:init', saveData: 'app:saveData', readConfig: 'config:read', writeConfig: 'config:write', backupOnce: 'config:backupOnce',
  pickFile: 'dialog:file', pickFolder: 'dialog:folder', pickJson: 'dialog:openJson', newJson: 'dialog:newJson', launch: 'launch',
  showInFolder: 'showInFolder', pathInfo: 'pathInfo', fileIcon: 'fileIcon', power: 'power', lock: 'lock', getStartup: 'startup:get',
  setStartup: 'startup:set', setSidebar: 'window:sidebar', saveWindowState: 'window:saveState', setTheme: 'theme:set', quit: 'app:quit' };
contextBridge.exposeInMainWorld('ipc', {
  postMessage: (str) => {
    const m = JSON.parse(str);
    if (!map[m.cmd]) { webFrame.executeJavaScript(`window.__tlResolve(${m.id},false,"unknown command")`); return; }
    ipcRenderer.invoke(map[m.cmd], ...m.args).then(
      (r) => webFrame.executeJavaScript(`window.__tlResolve(${m.id},true,${JSON.stringify(r === undefined ? null : r)})`),
      (e) => webFrame.executeJavaScript(`window.__tlResolve(${m.id},false,${JSON.stringify(String(e))})`));
  },
});
webFrame.executeJavaScript(js);
ipcRenderer.on('theme:system', (_e, dark) => webFrame.executeJavaScript(`window.__tlTheme(${!!dark})`));
