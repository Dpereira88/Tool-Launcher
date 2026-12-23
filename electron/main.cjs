// Tool Launcher – Electron main process
// Keeps the same on-disk format as the Python version (app_config.json + one JSON per config).
const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme, screen, Menu, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

const SIDEBAR_W = 300;
const MIN_W = 240;
const MIN_H = 300;
const BASE_W = 450;
const IS_TEST = !!process.env.TOOL_LAUNCHER_DATA_DIR;

const DEFAULT_SETTINGS = {
  font_size: 13, text_anchor: 'center',
  topic_color: '#3a7ebf', topic_font: 'bold', subtopic_color: '', subtopic_font: 'italic',
  btn_columns: 3, btn_square: true, btn_height: 72,
  theme_mode: 'dark', layout_version: 2, scroll_speed: 2,
};

let win = null;
let dataDir = null;
let appConfigFile = null;
let sidebarOpen = false;
let windowState = null; // {w,h,x,y} without sidebar – what we persist
const PC_NAME = String(process.env.TOOL_LAUNCHER_PCNAME || os.hostname() || 'PC').toUpperCase();

// ───────────────────────── helpers ─────────────────────────
const asciiJson = (obj) =>
  // same as Python's json.dump(ensure_ascii=True): the files stay readable by the old Python app
  JSON.stringify(obj, null, 4).replace(/[\u0080-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const writeJson = (p, obj) => fs.writeFileSync(p, asciiJson(obj), 'utf8');

function writable(d) {
  try {
    fs.mkdirSync(d, { recursive: true });
    const t = path.join(d, '.tl-write-test');
    fs.writeFileSync(t, 'x');
    fs.unlinkSync(t);
    return true;
  } catch {
    return false;
  }
}

function resolveDataDir() {
  const candidates = [];
  if (process.env.TOOL_LAUNCHER_DATA_DIR) candidates.push(process.env.TOOL_LAUNCHER_DATA_DIR);
  if (process.env.PORTABLE_EXECUTABLE_DIR) candidates.push(process.env.PORTABLE_EXECUTABLE_DIR);
  candidates.push(app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, '..', 'data'));
  candidates.push(app.getPath('userData'));
  for (const d of candidates) if (writable(d)) return d;
  return app.getPath('userData');
}

function loadAppData() {
  let data = { configs_list: [], settings: { ...DEFAULT_SETTINGS } };
  if (fs.existsSync(appConfigFile)) {
    try {
      data = readJson(appConfigFile);
    } catch (e) {
      try { fs.copyFileSync(appConfigFile, appConfigFile + '.corrupt-' + Date.now()); } catch { /* ignore */ }
      data = { configs_list: [], settings: { ...DEFAULT_SETTINGS } };
    }
  }
  if (!Array.isArray(data.configs_list)) data.configs_list = [];
  const st = (data.settings = { ...(data.settings || {}) });
  if ((st.layout_version || 1) < 2) Object.assign(st, { btn_columns: 3, btn_square: true, text_anchor: 'center', layout_version: 2 });
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) if (!(k in st)) st[k] = v;
  return data;
}

// The window geometry belongs to the shell, not to the page: window_states (one entry per
// computer name) and window_state (last saved, kept for the old Python version) are never taken from the page.
function readDisk() {
  try { return fs.existsSync(appConfigFile) ? readJson(appConfigFile) : null; } catch { return null; }
}
function saveAppData(data) {
  const out = { ...data };
  const disk = readDisk();
  delete out.window_states; delete out.window_state;
  if (disk && disk.window_states) out.window_states = disk.window_states;
  if (disk && disk.window_state) out.window_state = disk.window_state;
  writeJson(appConfigFile, out);
}
function stateForThisPc(data) {
  return (data.window_states && data.window_states[PC_NAME]) || data.window_state || null;
}
function persistWindowState(st) {
  const saved = { w: st.w, h: st.h, x: st.x, y: st.y, saved_at: new Date().toISOString() };
  const d = readDisk() || { configs_list: [], settings: {} };
  d.window_states = { ...(d.window_states || {}), [PC_NAME]: saved };
  d.window_state = { w: st.w, h: st.h, x: st.x, y: st.y };
  writeJson(appConfigFile, d);
  return saved;
}
const autosaveOn = () => { const d = readDisk(); return !d || !d.settings || d.settings.window_autosave !== false; };

function uniqueName(list, name) {
  const taken = new Set(list.map((c) => c.name));
  let n = name, i = 2;
  while (taken.has(n)) n = `${name} (${i++})`;
  return n;
}

function ensureExampleConfig(data) {
  if (data.configs_list.length) return false;
  const tool = (pos, name, p, icon) => ({
    name, path: p, pos_id: String(pos), color: '#3a7ebf', btn_color: '', text_color: '', icon_color: '',
    invert: false, icon_size: 0, text_size: 0, bar_width: 22, bar_height: 3, icon, icon_mode: 'both', wide: false,
  });
  const tools = { Examples: { '': [
    tool(1, 'Open folder (Explorer)', os.homedir(), '📁'),
    tool(2, 'Google', 'https://www.google.pt', '🌐'),
  ] } };
  for (const folder of [dataDir, path.join(os.homedir(), 'ToolLauncher')]) {
    try {
      fs.mkdirSync(folder, { recursive: true });
      const p = path.join(folder, 'examples_config.json');
      if (!fs.existsSync(p)) writeJson(p, tools); // never overwrite an existing file
      data.configs_list.push({ name: uniqueName(data.configs_list, 'Examples'), path: p });
      return true;
    } catch { /* try next folder */ }
  }
  return false;
}

// ───────────────────────── window ─────────────────────────
function clampToScreen(s) {
  const b = { x: s.x, y: s.y, width: s.w, height: s.h };
  const wa = screen.getDisplayMatching(b).workArea;
  const width = Math.max(MIN_W, Math.min(s.w, wa.width));
  const height = Math.max(MIN_H, Math.min(s.h, wa.height));
  let x = Number.isFinite(s.x) ? s.x : wa.x + 100;
  let y = Number.isFinite(s.y) ? s.y : wa.y + 60;
  x = Math.min(Math.max(x, wa.x), wa.x + wa.width - width);
  y = Math.min(Math.max(y, wa.y), wa.y + wa.height - height);
  return { x, y, width, height };
}

function currentState() {
  if (!win || win.isDestroyed()) return windowState;
  const b = win.getNormalBounds();
  return {
    w: sidebarOpen ? Math.max(MIN_W, b.width - SIDEBAR_W) : b.width,
    h: b.height,
    x: sidebarOpen ? b.x + SIDEBAR_W : b.x,
    y: b.y,
  };
}

function createWindow(data) {
  const st = stateForThisPc(data) || { w: BASE_W, h: 700, x: 100, y: 100 };
  const b = clampToScreen({ w: Math.max(MIN_W, +st.w || BASE_W), h: +st.h || 700, x: +st.x, y: +st.y });
  windowState = { w: b.width, h: b.height, x: b.x, y: b.y };
  const dark = nativeTheme.shouldUseDarkColors;
  win = new BrowserWindow({
    ...b,
    minWidth: MIN_W, minHeight: MIN_H,
    title: 'Tool Launcher',
    show: false,
    autoHideMenuBar: true,
    backgroundColor: dark ? '#1c1d20' : '#f3f3f3',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: process.env.TL_TEST_PRELOAD || path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  if (process.env.TOOL_LAUNCHER_DEVTOOLS) win.webContents.openDevTools({ mode: 'detach' });
  win.webContents.setVisualZoomLevelLimits(1, 1);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', () => {
    windowState = currentState();
    if (windowState && autosaveOn()) { try { persistWindowState(windowState); } catch { /* ignore */ } }
  });
  win.on('closed', () => { win = null; });
  if (process.env.VITE_DEV_SERVER) win.loadURL(process.env.VITE_DEV_SERVER);
  else win.loadURL('app://local/index.html');
}

// ───────────────────────── IPC ─────────────────────────
function normalizeIconTarget(p) {
  p = String(p || '').trim().replace(/^"(.*)"$/, '$1');
  if (!p) return path.join(os.tmpdir(), 'file.txt');
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p) || /^www\./i.test(p)) return path.join(os.tmpdir(), 'page.html');
  try { if (!p.startsWith('\\\\') && fs.existsSync(p)) return p; } catch { /* ignore */ }
  const ext = path.extname(p);
  return ext ? path.join(os.tmpdir(), 'file' + ext) : null;
}

function registerIpc() {
  ipcMain.handle('app:init', () => {
    const data = loadAppData();
    const created = ensureExampleConfig(data);
    if (created) { try { saveAppData(data); } catch { /* ignore */ } }
    return {
      dataDir, pcName: PC_NAME, platform: process.platform, version: app.getVersion(),
      systemDark: nativeTheme.shouldUseDarkColors, appData: data,
    };
  });
  ipcMain.handle('app:saveData', (_e, data) => { try { saveAppData(data); return { ok: true }; } catch (e) { return { ok: false, error: String(e) }; } });

  ipcMain.handle('config:read', (_e, p) => {
    if (!p || !fs.existsSync(p)) return { ok: false, notFound: true, error: 'File not found' };
    try {
      const d = readJson(p);
      if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('config root must be a JSON object');
      return { ok: true, data: d };
    } catch (e) { return { ok: false, error: String(e.message || e) }; }
  });
  ipcMain.handle('config:write', (_e, p, data) => { try { writeJson(p, data); return { ok: true }; } catch (e) { return { ok: false, error: String(e) }; } });
  ipcMain.handle('config:backupOnce', (_e, p, suffix) => {
    try { const b = p + suffix; if (!fs.existsSync(b)) fs.copyFileSync(p, b); return true; } catch { return false; }
  });

  const dlgParent = () => (win && !win.isDestroyed() ? win : undefined);
  ipcMain.handle('dialog:file', async (_e, opt = {}) => {
    const r = await dialog.showOpenDialog(dlgParent(), { title: opt.title || 'Select file', defaultPath: opt.defaultPath || undefined, properties: ['openFile'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('dialog:folder', async (_e, opt = {}) => {
    const r = await dialog.showOpenDialog(dlgParent(), { title: opt.title || 'Select folder', defaultPath: opt.defaultPath || undefined, properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('dialog:openJson', async () => {
    const r = await dialog.showOpenDialog(dlgParent(), { title: 'Open existing config', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }, { name: 'All', extensions: ['*'] }] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('dialog:newJson', async () => {
    const r = await dialog.showSaveDialog(dlgParent(), { title: 'Create new config', defaultPath: 'my_tools.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return null;
    try { if (!fs.existsSync(r.filePath)) writeJson(r.filePath, {}); return r.filePath; } catch { return null; }
  });

  ipcMain.handle('launch', async (_e, p) => {
    p = String(p || '').trim().replace(/^"(.*)"$/, '$1');
    if (!p) return { ok: false, error: 'No path' };
    try {
      if (/^https?:\/\//i.test(p) || /^www\./i.test(p)) { await shell.openExternal(/^www\./i.test(p) ? 'https://' + p : p); return { ok: true }; }
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p)) { await shell.openExternal(p); return { ok: true }; }
      const err = await shell.openPath(p);
      return err ? { ok: false, error: err } : { ok: true };
    } catch (e) { return { ok: false, error: String(e.message || e) }; }
  });
  ipcMain.handle('showInFolder', (_e, p) => { try { if (p && fs.existsSync(p)) shell.showItemInFolder(path.normalize(p)); return true; } catch { return false; } });
  ipcMain.handle('pathInfo', (_e, p) => {
    p = String(p || '').trim().replace(/^"(.*)"$/, '$1');
    if (!p || p.startsWith('\\\\')) return { exists: false, isDir: false }; // never touch UNC paths (can block)
    try { const s = fs.statSync(p); return { exists: true, isDir: s.isDirectory() }; } catch { return { exists: false, isDir: false }; }
  });
  ipcMain.handle('fileIcon', async (_e, p) => {
    try {
      const target = normalizeIconTarget(p);
      if (!target) return null;
      const img = await app.getFileIcon(target, { size: 'large' });
      return img.isEmpty() ? null : img.toDataURL();
    } catch { return null; }
  });

  const run = (cmd, args = []) => { try { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref(); return { ok: true }; } catch (e) { return { ok: false, error: String(e) }; } };
  ipcMain.handle('power', (_e, action) => {
    if (process.platform !== 'win32') return { ok: false, error: 'Power actions are only available on Windows' };
    switch (action) {
      case 'sleep': return run('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0']);
      case 'signout': return run('shutdown', ['/l']);
      case 'restart': return run('shutdown', ['/r', '/t', '0']);
      case 'shutdown': return run('shutdown', ['/s', '/t', '0']);
      default: return { ok: false, error: 'Unknown action' };
    }
  });
  ipcMain.handle('lock', () => (process.platform === 'win32' ? run('rundll32.exe', ['user32.dll,LockWorkStation']) : { ok: false, error: 'Lock is only available on Windows' }));

  const exePath = () => process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  ipcMain.handle('startup:get', () => {
    try { return app.getLoginItemSettings({ path: exePath() }).openAtLogin; } catch { return false; }
  });
  ipcMain.handle('startup:set', (_e, on) => {
    try { app.setLoginItemSettings({ openAtLogin: !!on, path: exePath() }); return app.getLoginItemSettings({ path: exePath() }).openAtLogin; } catch { return false; }
  });

  ipcMain.handle('theme:set', (_e, mode) => { nativeTheme.themeSource = ['dark', 'light'].includes(mode) ? mode : 'system'; return nativeTheme.shouldUseDarkColors; });
  ipcMain.handle('window:saveState', () => {
    const st = currentState();
    if (!st) return null;
    try { return { pcName: PC_NAME, state: persistWindowState(st) }; } catch (e) { return { pcName: PC_NAME, error: String(e) }; }
  });
  ipcMain.handle('app:quit', () => { app.quit(); });

  // The window grows to the LEFT when a sidebar opens, and shrinks back when it closes
  ipcMain.handle('window:sidebar', (_e, open) => {
    if (!win || win.isDestroyed()) return false;
    if (win.isMaximized() || win.isFullScreen()) { sidebarOpen = !!open; return true; }
    const b = win.getBounds();
    const wa = screen.getDisplayMatching(b).workArea;
    if (open && !sidebarOpen) {
      sidebarOpen = true;
      win.setMinimumSize(MIN_W + SIDEBAR_W, MIN_H);
      const width = Math.min(b.width + SIDEBAR_W, wa.width);
      let x = Math.max(wa.x, b.x - SIDEBAR_W);
      if (x + width > wa.x + wa.width) x = wa.x + wa.width - width;
      win.setBounds({ x, y: b.y, width, height: b.height });
    } else if (!open && sidebarOpen) {
      sidebarOpen = false;
      win.setMinimumSize(MIN_W, MIN_H);
      const width = Math.max(MIN_W, b.width - SIDEBAR_W);
      win.setBounds({ x: Math.min(b.x + SIDEBAR_W, wa.x + wa.width - width), y: b.y, width, height: b.height });
    }
    return true;
  });
}

// ───────────────────────── app lifecycle ─────────────────────────
if (!IS_TEST && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    dataDir = resolveDataDir();
    appConfigFile = path.join(dataDir, 'app_config.json');

    // app://local/…  -> files inside dist/ (same origin, so images can be tinted on a canvas)
    const root = path.join(__dirname, '..', 'dist');
    protocol.handle('app', (req) => {
      const u = new URL(req.url);
      let rel = decodeURIComponent(u.pathname);
      if (rel === '/' || rel === '') rel = '/index.html';
      const file = path.normalize(path.join(root, rel));
      if (!file.startsWith(root)) return new Response('Forbidden', { status: 403 });
      return net.fetch(pathToFileURL(file).toString());
    });

    registerIpc();
    const data = loadAppData();
    nativeTheme.themeSource = ['dark', 'light'].includes(data.settings.theme_mode) ? data.settings.theme_mode : 'system';
    createWindow(data);
    nativeTheme.on('updated', () => {
      if (win && !win.isDestroyed()) win.webContents.send('theme:system', nativeTheme.shouldUseDarkColors);
    });
  });
  app.on('window-all-closed', () => app.quit());
}
