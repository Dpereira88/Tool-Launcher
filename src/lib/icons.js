// Icon tokens stored in a tool's "icon" field:
//   "😀" / "\uE8B7"   a glyph (emoji or Segoe MDL2 symbol)
//   "@vs:python"      bundled VS Code (Material Icon Theme) icon
//   "@vsauto"         VS Code icon picked from the path's extension / folder name
//   "@lx:folder"      bundled Linux (Papirus) icon
//   "@auto"           the icon Windows shows for the tool's path (yellow folder, Excel, ...)
//   "@file:<path>"    the icon of any file / program
//   "@ext:.xlsx"      the Windows icon of a file type (also "@ext:folder")
//   "@stock:<id>"     old Windows stock icon ids (mapped to the closest equivalent)
import vsData from '../data/vs.json';
import lxData from '../data/lx.json';
import { parseHex } from './util.js';

export const VS_FILES = vsData.files;
export const VS_FOLDERS = vsData.folders;
export const LX_ICONS = lxData;
const VS_SET = new Set([...VS_FILES, ...VS_FOLDERS].map((i) => i.name));
const LX_SET = new Set(LX_ICONS.map((i) => i.name));

export const isToken = (v) => typeof v === 'string' && v.startsWith('@');

const vsUrl = (name) => `./icons/vs/${name}.png`;
const lxUrl = (name) => `./icons/lx/${name}.png`;
const WIN_FOLDER = './icons/win/folder.png';

// ── VS Code "auto" mapping (file name / extension / folder name) ──
let maps = null;
function getMaps() {
  if (!maps) {
    const names = {}, exts = {}, folders = {};
    for (const { name, keys } of VS_FILES) {
      for (const k0 of keys.split(/\s+/).filter(Boolean)) {
        const k = k0.toLowerCase();
        names[k] ??= name;
        if (k.startsWith('.') && (k.match(/\./g) || []).length === 1) exts[k] ??= name;
      }
    }
    for (const { name, keys } of VS_FOLDERS) for (const k of keys.split(/\s+/).filter(Boolean)) folders[k.toLowerCase()] ??= name;
    maps = { names, exts, folders };
  }
  return maps;
}
const splitExt = (s) => { const i = s.lastIndexOf('.'); return i > 0 && i < s.length - 1 ? s.slice(i) : ''; };

export function vsAutoName(path, isDirKnown) {
  const p = String(path || '').trim().replace(/^"(.*)"$/, '$1');
  const low = p.toLowerCase();
  if (!p) return 'document';
  if (low.includes('://') || low.startsWith('www.')) return 'http';
  const { names, exts, folders } = getMaps();
  const base = p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
  const lb = base.toLowerCase();
  const ext = splitExt(lb);
  const isDir = isDirKnown ?? (!ext && !(lb in names));
  if (isDir) return folders[lb] || 'folder-base';
  return names[lb] || exts[ext] || 'document';
}

const STOCK_MAP = { 3: '@ext:folder', 4: '@ext:folder', 57: '@ext:folder', 75: '@ext:folder', 76: '@ext:folder',
  0: '@ext:.txt', 1: '@ext:.txt', 2: '@ext:.exe', 105: '@ext:.zip', 82: '@ext:.msi' };

// Immediate URL when no async work is needed (bundled icons); otherwise null.
export function syncIconSrc(token, path) {
  if (token.startsWith('@lx:')) return LX_SET.has(token.slice(4)) ? lxUrl(token.slice(4)) : null;
  if (token.startsWith('@vs:')) return VS_SET.has(token.slice(4)) ? vsUrl(token.slice(4)) : null;
  if (token === '@vsauto') return vsUrl(vsAutoName(path));
  if (token === '@ext:folder') return WIN_FOLDER;
  return null;
}

const srcCache = new Map();
export async function iconSrc(token, path) {
  const sync = syncIconSrc(token, path);
  if (token === '@vsauto') {
    const info = await window.api.pathInfo(path);
    return info.exists ? vsUrl(vsAutoName(path, info.isDir)) : sync;
  }
  if (sync) return sync;
  let key = null, target = null;
  if (token.startsWith('@stock:')) {
    const mapped = STOCK_MAP[token.slice(7)];
    return mapped ? iconSrc(mapped, path) : null;
  }
  if (token === '@auto') {
    const info = await window.api.pathInfo(path);
    if (info.isDir) return WIN_FOLDER;
    target = path || '';
  } else if (token.startsWith('@file:')) {
    const f = token.slice(6);
    const info = await window.api.pathInfo(f);
    if (info.isDir) return WIN_FOLDER;
    target = f;
  } else if (token.startsWith('@ext:')) {
    target = 'file' + token.slice(5);
  } else return null;
  key = target;
  if (!srcCache.has(key)) srcCache.set(key, window.api.fileIcon(target));
  return srcCache.get(key);
}

// ── recolour a colour icon with one colour, keeping shading + transparency ──
const tintCache = new Map();
export function tintSrc(src, color) {
  const rgb = parseHex(color);
  if (!src || !rgb) return Promise.resolve(src);
  const key = src.length > 200 ? src.slice(-120) + src.length + color : src + color;
  if (tintCache.has(key)) return tintCache.get(key);
  const p = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || 64, h = img.naturalHeight || 64;
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h);
        const px = d.data;
        const hist = new Array(256).fill(0);
        let n = 0;
        for (let i = 0; i < px.length; i += 4) {
          if (px[i + 3] > 16) { hist[Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2])]++; n++; }
        }
        let lo = 0, hi = 255, acc = 0;
        for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.02) { lo = v; break; } }
        acc = 0;
        for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > n * 0.02) { hi = v; break; } }
        if (hi <= lo) { lo = 0; hi = 255; }
        const [r, gg, b] = rgb;
        const black = [r * 0.28, gg * 0.28, b * 0.28];
        const white = [r + (255 - r) * 0.6, gg + (255 - gg) * 0.6, b + (255 - b) * 0.6];
        for (let i = 0; i < px.length; i += 4) {
          const L = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
          const t = Math.max(0, Math.min(1, (L - lo) / (hi - lo)));
          let o;
          if (t < 0.5) { const k = t * 2; o = [black[0] + (r - black[0]) * k, black[1] + (gg - black[1]) * k, black[2] + (b - black[2]) * k]; }
          else { const k = (t - 0.5) * 2; o = [r + (white[0] - r) * k, gg + (white[1] - gg) * k, b + (white[2] - b) * k]; }
          px[i] = o[0]; px[i + 1] = o[1]; px[i + 2] = o[2];
        }
        g.putImageData(d, 0, 0);
        resolve(c.toDataURL('image/png'));
      } catch { resolve(src); }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
  tintCache.set(key, p);
  return p;
}

// Windows file-type icons offered in the picker (shell icons – real colours on Windows)
export const SYSTEM_TYPES = [
  ['@ext:folder', 'Folder'], ['@ext:.txt', 'Text'], ['@ext:.docx', 'Word'], ['@ext:.xlsx', 'Excel'],
  ['@ext:.pptx', 'PowerPoint'], ['@ext:.pdf', 'PDF'], ['@ext:.zip', 'Archive'], ['@ext:.exe', 'Program'],
  ['@ext:.dll', 'Library'], ['@ext:.msi', 'Installer'], ['@ext:.bat', 'Batch'], ['@ext:.ps1', 'PowerShell'],
  ['@ext:.py', 'Python'], ['@ext:.json', 'JSON'], ['@ext:.xml', 'XML'], ['@ext:.html', 'Web page'],
  ['@ext:.url', 'Web shortcut'], ['@ext:.lnk', 'Shortcut'], ['@ext:.csv', 'CSV'], ['@ext:.log', 'Log'],
  ['@ext:.ini', 'Settings'], ['@ext:.png', 'Image'], ['@ext:.jpg', 'JPEG'], ['@ext:.mp3', 'Audio'],
  ['@ext:.mp4', 'Video'], ['@ext:.iso', 'Disc image'],
];

export function tokenLabel(token) {
  if (token === '@auto') return 'Windows icon of the tool\u2019s path';
  if (token === '@vsauto') return 'VS Code icon \u2013 automatic, by extension';
  if (token.startsWith('@vs:')) { const n = token.slice(4); return 'VS Code icon \u2013 ' + (([...VS_FILES, ...VS_FOLDERS].find((i) => i.name === n) || {}).label || n); }
  if (token.startsWith('@lx:')) { const n = token.slice(4); return 'Linux icon \u2013 ' + ((LX_ICONS.find((i) => i.name === n) || {}).label || n); }
  if (token.startsWith('@file:')) return 'Icon of ' + (token.slice(6).split(/[\\/]/).pop() || 'file');
  if (token.startsWith('@ext:')) return 'Windows icon \u2013 ' + ((SYSTEM_TYPES.find((i) => i[0] === token) || [])[1] || token.slice(5));
  if (token.startsWith('@stock:')) return 'Windows icon';
  return '';
}
