// Pure helpers shared by the UI. Tools are kept in memory as { [category]: Tool[] }
// and saved as { [category]: { "": Tool[] } } (same file format as the Python version).

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const posValue = (t) => {
  const n = parseInt(String(t?.pos_id ?? 999).trim(), 10);
  return Number.isFinite(n) ? n : 999999;
};
export const byPosName = (a, b) =>
  posValue(a) - posValue(b) || String(a.name || '').toLowerCase().localeCompare(String(b.name || '').toLowerCase());

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);

// Old files: category -> subcategory -> tools. Subcategories were removed: merge them.
// Never throws on odd content. Returns { tools, changed }.
export function normalizeConfig(raw) {
  const out = {};
  let changed = false;
  for (const [cat, subs] of Object.entries(raw || {})) {
    let merged;
    if (Array.isArray(subs)) {
      merged = [...subs];
      changed = true;
    } else if (isObj(subs)) {
      const keys = Object.keys(subs);
      if (keys.length === 1 && keys[0] === '') {
        merged = [...(subs[''] || [])];
      } else {
        changed = true;
        merged = [];
        for (const sub of [...keys].sort()) {
          const lst = (subs[sub] || []).filter(isObj).sort(byPosName);
          merged.push(...lst);
        }
        if (keys.length > 1) merged.forEach((t, i) => { t.pos_id = String(i + 1); });
      }
    } else {
      changed = true; // junk value: ignore it
      continue;
    }
    const before = merged.length;
    merged = merged.filter(isObj);
    if (merged.length !== before) changed = true;
    (out[String(cat)] ||= []).push(...merged.map((t) => ({ ...t, _id: uid() })));
  }
  for (const list of Object.values(out)) for (const t of list) { delete t._cat; delete t._sub; }
  return { tools: out, changed };
}

export function serializeTools(tools) {
  const out = {};
  for (const [cat, list] of Object.entries(tools)) {
    if (!list || !list.length) continue;
    out[cat] = { '': list.map(({ _id, _cat, _sub, ...t }) => t) };
  }
  return out;
}

export function orderedCategories(tools, settings, cfgName) {
  const names = Object.keys(tools).filter(Boolean);
  let ordered;
  if (settings.category_custom_order) {
    const saved = settings.category_order?.[cfgName] || [];
    ordered = [...saved.filter((c) => names.includes(c)), ...names.filter((c) => !saved.includes(c)).sort()];
  } else {
    ordered = [...names].sort();
  }
  return (tools[''] ? [''] : []).concat(ordered);
}

export const shorten = (text, limit) => (text.length <= limit ? text : text.slice(0, limit - 1).trimEnd() + '…');

export function defaultGlyph(tool) {
  const p = String(tool?.path || '').trim();
  if (p.toLowerCase().startsWith('http')) return '🌐';
  const m = /\.[^.\\/]+$/.exec(p);
  const ext = m ? m[0].toLowerCase() : '';
  const map = { '.py': '🐍', '.bat': '⚙️', '.cmd': '⚙️', '.exe': '⚙️', '.xls': '📊', '.xlsx': '📊', '.xlsm': '📊', '.csv': '📊',
    '.png': '🖼️', '.jpg': '🖼️', '.pdf': '📄', '.txt': '📄' };
  return map[ext] || (ext ? '📄' : '📁');
}

export const isMdl2 = (g) => !!g && g.codePointAt(0) >= 0xe000 && g.codePointAt(0) <= 0xf8ff;

// ── colour helpers ──
export function parseHex(c) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const toHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

// readable black/white text on a colour
export function contrastText(c) {
  const rgb = parseHex(c);
  if (!rgb) return '#ffffff';
  return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 150 ? '#000000' : '#ffffff';
}
// slightly lighter / darker variant (hover of inverted tiles)
export function hoverFor(c) {
  const rgb = parseHex(c);
  if (!rgb) return c;
  const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  return lum > 0.5 ? toHex(...rgb.map((v) => v * 0.86)) : toHex(...rgb.map((v) => v + (255 - v) * 0.18));
}

// "C:\\My folder\\file.exe"  (Copy as path) -> C:\\My folder\\file.exe : drop surrounding quotes / spaces
export const cleanPath = (p) => String(p ?? '').trim().replace(/^["“”‘’']+|["“”‘’']+$/g, '').trim();

// default icon of a button with no icon chosen: programs / shortcuts / scripts show their OWN Windows icon ('@auto' = icon of the path)
export function programIcon(tool) {
  const p = cleanPath(tool?.path);
  if (p && !p.includes('://') && /\.(exe|lnk|bat|cmd|msi|com|scr)$/i.test(p)) return '@auto';
  return defaultGlyph(tool);
}
