import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ContextMenu, DialogProvider, Icon, IconButton, useDialog } from './components/ui.jsx';
import { TileGrid } from './components/Tile.jsx';
import Editor from './components/Editor.jsx';
import Settings from './components/Settings.jsx';
import IconPicker from './components/IconPicker.jsx';
import { beep, emptyTasks, hhmm, isDue, nextRepeat } from './components/NoteTile.jsx';
import { cleanPath, byPosName, normalizeConfig, orderedCategories, posValue, serializeTools, uid } from './lib/util.js';

const DEFAULTS = {
  font_size: 13, text_anchor: 'center', topic_color: '#3a7ebf', topic_font: 'bold',
  btn_columns: 3, btn_square: true, btn_height: 72, theme_mode: 'dark', scroll_speed: 2, category_custom_order: false,
  window_autosave: true,
};

function Launcher() {
  const dialog = useDialog();
  const [ready, setReady] = useState(false);
  const [info, setInfo] = useState({ platform: '', dataDir: '' });
  const [appData, setAppData] = useState({ configs_list: [], settings: {} });
  const [tools, setTools] = useState({});
  const [activePath, setActivePath] = useState(null);
  const [search, setSearch] = useState('');
  const [sidebar, setSidebar] = useState(null); // null | 'settings' | 'editor'
  const [editor, setEditor] = useState({ nonce: 0, toolId: null, cat: '' });
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [menu, setMenu] = useState(null);
  const [picker, setPicker] = useState(null);
  const [systemDark, setSystemDark] = useState(true);
  const [startup, setStartup] = useState(false);
  const [winFlash, setWinFlash] = useState(false);

  const dragState = useRef(null);
  const scrollRef = useRef(null);
  const searchRef = useRef(null);
  const saveTimer = useRef(null);
  const appDataRef = useRef(appData);
  const toolsRef = useRef(tools);
  const activePathRef = useRef(activePath);
  const lastCat = useRef('');
  appDataRef.current = appData;
  toolsRef.current = tools;
  activePathRef.current = activePath;

  // ── settings (with defaults) ──
  const raw = appData.settings || {};
  const S = useMemo(() => ({
    ...DEFAULTS, ...raw,
    btn_columns: Math.max(1, Math.min(6, +raw.btn_columns || DEFAULTS.btn_columns)),
    btn_height: +raw.btn_height || DEFAULTS.btn_height,
    font_size: +raw.font_size || DEFAULTS.font_size,
    topic_size: +raw.topic_size || Math.max(10, (+raw.font_size || 13) - 2),
    scroll_speed: +raw.scroll_speed || DEFAULTS.scroll_speed,
    btn_square: raw.btn_square !== false,
  }), [raw]);

  const persist = useCallback((next) => {
    setAppData(next);
    appDataRef.current = next;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => window.api.saveData(next), 250);
  }, []);
  const activeName = (appData.configs_list.find((c) => c.path === activePath) || {}).name || '';
  const activeNameRef = useRef(activeName);
  activeNameRef.current = activeName;

  const updateSettings = useCallback((patch) => {
    const cur = appDataRef.current;
    const st = { ...cur.settings, ...patch };
    // turning "custom order" on starts from the order that is shown now
    if (patch.category_custom_order === true && !(cur.settings.category_order || {})[activeNameRef.current]) {
      const names = orderedCategories(toolsRef.current, cur.settings, activeNameRef.current).filter(Boolean);
      st.category_order = { ...(cur.settings.category_order || {}), [activeNameRef.current]: names };
    }
    persist({ ...cur, settings: st });
  }, [persist]);

  // ── config files ──
  const commitTools = useCallback((next) => {
    setTools(next);
    toolsRef.current = next;
    if (activePathRef.current) window.api.writeConfig(activePathRef.current, serializeTools(next));
  }, []);

  const openConfig = useCallback(async (cfg) => {
    const res = await window.api.readConfig(cfg.path);
    if (!res.ok) {
      await dialog.alert(res.notFound
        ? `File not found:\n${cfg.path}\n\nIf it is on OneDrive, wait for it to sync.`
        : `Could not load:\n${cfg.path}\n\n${res.error}\n\nThe config was not opened, so nothing will be overwritten.`,
      { title: res.notFound ? 'Config not found' : 'Config error' });
      return false;
    }
    const { tools: t, changed } = normalizeConfig(res.data);
    if (changed) { // old file with subcategories: keep the original next to it, once
      await window.api.backupOnce(cfg.path, '.with_subcategories.bak');
      await window.api.writeConfig(cfg.path, serializeTools(t));
    }
    setTools(t); toolsRef.current = t;
    setActivePath(cfg.path); activePathRef.current = cfg.path;
    setCollapsed(new Set());
    return true;
  }, [dialog]);

  useEffect(() => {
    (async () => {
      const r = await window.api.init();
      if (r.appData?.settings?.widget_open) { window.api.widgetRun?.(true); setWidgetOn(true); }
      setInfo({ platform: r.platform, dataDir: r.dataDir, pcName: r.pcName || '' });
      setSystemDark(r.systemDark);
      setAppData(r.appData); appDataRef.current = r.appData;
      setStartup(await window.api.getStartup());
      const list = r.appData.configs_list;
      const first = list.find((c) => c.name === r.appData.settings?.last_config) || list[0];
      if (first) await openConfig(first);
      setReady(true);
    })();
    return window.api.onSystemTheme(setSystemDark);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── theme ──
  const dark = S.theme_mode === 'system' ? systemDark : S.theme_mode !== 'light';
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  useEffect(() => { window.api.setTheme(S.theme_mode).then((d) => { if (S.theme_mode === 'system') setSystemDark(d); }); }, [S.theme_mode]);
  useEffect(() => { window.api.setSidebar(!!sidebar); }, [!!sidebar]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── keyboard + mouse wheel speed ──
  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const h = (e) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      el.scrollTop += e.deltaY * (e.deltaMode === 1 ? 40 : 1) * S.scroll_speed;
    };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, [S.scroll_speed, ready]);

  // ── derived data ──
  const cats = useMemo(() => orderedCategories(tools, S, activeName), [tools, S, activeName]);
  const namedCats = useMemo(() => cats.filter(Boolean), [cats]);
  const counts = useMemo(() => Object.fromEntries(Object.entries(tools).map(([c, l]) => [c, l.length])), [tools]);
  const q = search.trim().toLowerCase();
  const findTool = (id) => { for (const [c, l] of Object.entries(tools)) { const t = l.find((x) => x._id === id); if (t) return { tool: t, cat: c }; } return null; };

  // ── sticky notes: edits are saved shortly after typing; alarms clear themselves ──
  const noteTimer = useRef(null);
  const patchTool = useCallback((id, patch, now = false) => {
    const next = {};
    for (const [c, l] of Object.entries(toolsRef.current)) next[c] = l.map((t) => (t._id === id ? { ...t, ...patch } : t));
    setTools(next); toolsRef.current = next;
    const write = () => { if (activePathRef.current) window.api.writeConfig(activePathRef.current, serializeTools(toolsRef.current)); };
    clearTimeout(noteTimer.current);
    if (now) write(); else noteTimer.current = setTimeout(write, 400);
  }, []);
  const ringing = useRef(false);
  const liveTool = (id) => { for (const l of Object.values(toolsRef.current)) { const t = l.find((x) => x._id === id); if (t) return t; } return null; };
  // a task that just rang: repeating tasks re-arm (daily / Mon-Fri), the others clear their alarm to ""
  const ringed = (k, nowTs) => {
    const out = { ...k, z: 0 };
    if (k.a && (k.ts ? k.ts <= nowTs : k.a <= hhmm())) { if (k.r) out.ts = nextRepeat(k); else { out.a = ''; out.ts = 0; } }
    return out;
  };
  useEffect(() => {
    const iv = setInterval(async () => {
      if (ringing.current) return;
      const now = hhmm(), nowTs = Date.now();
      const hits = [];
      for (const list of Object.values(toolsRef.current)) {
        for (const t of list) {
          if (t.kind === 'timer' && t.timer_end && t.timer_end <= nowTs) {
            hits.push({ id: t._id, timer: true, name: '⏱ ' + (t.name || 'Timer'), a: hhmm() });
            patchTool(t._id, { timer_end: 0 }, true);
            continue;
          }
          if (t.kind !== 'note' || (t.note_mode || 'tasks') !== 'tasks' || !Array.isArray(t.note_tasks)) continue;
          const idx = t.note_tasks.map((k, i) => (isDue(k, now, nowTs) ? i : -1)).filter((i) => i >= 0);
          if (!idx.length) continue;
          idx.forEach((i) => hits.push({ id: t._id, i, name: t.note_tasks[i].t || 'Task', a: hhmm(), o: t.note_tasks[i].o, rep: !!t.note_tasks[i].r }));
          patchTool(t._id, { note_tasks: t.note_tasks.map((k, i) => (idx.includes(i) ? ringed(k, nowTs) : k)) }, true);
        }
      }
      if (!hits.length) return;
      ringing.current = true;
      beep();
      window.api.notify?.('⏰ Alarm', hits.map((h) => h.name).join('\n')); // Windows toast + taskbar flash (+ shows the window)
      hits.forEach((h) => { if (h.o) window.api.launch(cleanPath(h.o)); }); // "alarm opens a file / link"
      const snooze = await dialog.confirm('⏰  ' + hits.map((h) => h.name + ' (' + h.a + ')' + (h.o ? '  → opened' : '')).join('\n⏰  '), { title: 'Alarm', okText: 'Snooze 10 min', cancelText: 'Dismiss' });
      if (snooze) {
        const ts = Date.now() + 10 * 60000, a = hhmm(new Date(ts)), by = {};
        hits.forEach((h) => { if (h.timer) patchTool(h.id, { timer_end: ts }, true); else (by[h.id] = by[h.id] || []).push(h.i); });
        Object.entries(by).forEach(([id, idx]) => {
          const t = liveTool(id);
          if (t) patchTool(id, { note_tasks: t.note_tasks.map((k, i) => (idx.includes(i) ? (k.r ? { ...k, z: ts } : { ...k, a, ts }) : k)) }, true);
        });
      }
      ringing.current = false;
    }, 1000);
    return () => clearInterval(iv);
  }, [dialog, patchTool]);

  // tell the Windows host whether alarms are pending -> closing the window then hides it to the tray instead of quitting
  useEffect(() => {
    const pending = Object.values(tools).some((l) => l.some((t) => t.kind === 'note' && Array.isArray(t.note_tasks) && t.note_tasks.some((k) => k.a && !k.d)));
    window.api.setPending?.(pending);
  }, [tools]);

  // 📂 on a task: choose what opens when its alarm rings (file, folder or web link)
  const pickAlarmTarget = async (id, i) => {
    const t = liveTool(id); const k = t?.note_tasks?.[i];
    if (!k) return;
    const v = await dialog.prompt('File, folder or web link to open when this alarm rings.\nLeave empty to remove.', k.o || '', { title: 'Alarm opens…' });
    if (v === null || v === undefined) return;
    patchTool(id, { note_tasks: t.note_tasks.map((x, j) => (j === i ? { ...x, o: cleanPath(v) } : x)) }, true);
  };

  // ── files dragged from Explorer onto the window become buttons ──
  const [dropHover, setDropHover] = useState(false);
  const addDropped = useCallback(async (paths) => {
    if (!Array.isArray(paths) || !paths.length) return;
    const cat = lastCat.current || '';
    const next = { ...toolsRef.current };
    let pos = Math.max(0, ...(next[cat] || []).map(posValue).filter((n) => n < 999999));
    let last = null;
    for (const raw of paths) {
      const p = cleanPath(raw);
      if (!p) continue;
      const info3 = await window.api.pathInfo(p);
      let base = p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
      if (!info3.isDir) base = base.replace(/\.[^.]+$/, '');
      last = { _id: uid(), name: base, path: p, pos_id: String(++pos), icon: '', icon_mode: 'text', span: 1, height: 0, wide: false, color: '#3a7ebf', btn_color: '', text_color: '', icon_color: '', invert: false, icon_size: 0, text_size: 0, bar_width: 22, bar_height: 3 };
      next[cat] = [...(next[cat] || []), last];
    }
    if (!last) return;
    commitTools(next);
    if (paths.length === 1) openEditor(last, cat);
  }, [commitTools]); // eslint-disable-line react-hooks/exhaustive-deps
  const dropRef = useRef(addDropped);
  dropRef.current = addDropped;
  useEffect(() => {
    const a = window.api.onFileDrop?.((paths) => dropRef.current(paths));
    const b = window.api.onDropHover?.(setDropHover);
    return () => { a?.(); b?.(); };
  }, []);

  // ── second window (buttons only) ──
  const [widgetOn, setWidgetOn] = useState(false);
  const widgetTimer = useRef(null);
  const toggleWidget = (on) => { setWidgetOn(on); updateSettings({ widget_open: on }); window.api.widgetRun?.(on); };
  const widgetCfg = (patch) => { // changes apply by restarting the second window a moment later
    updateSettings(patch);
    if (widgetOn) { clearTimeout(widgetTimer.current); widgetTimer.current = setTimeout(() => window.api.widgetRun?.(true), 700); }
  };
  useEffect(() => { if (sidebar === 'settings') window.api.widgetRunning?.().then((v) => setWidgetOn(!!v)); }, [sidebar]);

  // ── tool actions ──
  const launch = useCallback(async (tool) => {
    if (tool.kind === 'note') return;
    if (tool.kind === 'timer') { // click = start, click again = stop
      patchTool(tool._id, { timer_end: tool.timer_end ? 0 : Date.now() + (parseFloat(tool.timer_min) || 25) * 60000 }, true);
      return;
    }
    if (!tool.path) return;
    const errs = [];
    const r = await window.api.launch(cleanPath(tool.path));
    if (!r.ok) errs.push(`${tool.path}\n${r.error}`);
    const extra = String(tool.extra || '').split(/\r?\n/).map(cleanPath).filter(Boolean); // "also open" list
    for (const p of extra) {
      await new Promise((res) => setTimeout(res, 300));
      const rr = await window.api.launch(p);
      if (!rr.ok) errs.push(`${p}\n${rr.error}`);
    }
    if (errs.length) await dialog.alert(errs.join('\n\n'), { title: 'Cannot open' });
  }, [dialog, patchTool]);

  const openEditor = (tool, cat) => {
    setEditor((e) => ({ nonce: e.nonce + 1, toolId: tool ? tool._id : null, cat: tool ? cat : lastCat.current }));
    setSidebar('editor');
  };
  const onTileClick = (tool, cat) => { if (sidebar === 'editor') openEditor(tool, cat); else launch(tool); };

  const saveTool = async (form, cat, id) => {
    const cur = toolsRef.current;
    const next = {};
    let old = null;
    for (const [c, list] of Object.entries(cur)) next[c] = list.filter((t) => { if (t._id === id) { old = t; return false; } return true; });
    const obj = { ...(old || {}), ...form, _id: id || uid() };
    if (obj.kind === 'note') { if (!Array.isArray(obj.note_tasks)) obj.note_tasks = emptyTasks(); if (obj.note_text == null) obj.note_text = ''; }
    (next[cat] ||= []).push(obj);
    for (const c of Object.keys(next)) if (!next[c].length) delete next[c];
    lastCat.current = cat;
    commitTools(next);
    return obj._id;
  };
  const deleteTool = async (id) => {
    const next = {};
    for (const [c, list] of Object.entries(toolsRef.current)) { const l = list.filter((t) => t._id !== id); if (l.length) next[c] = l; }
    commitTools(next);
  };
  const duplicateTool = (tool, cat) => {
    // the copy goes right after the original; positions are renumbered 1..n
    const list = [...toolsRef.current[cat]].sort(byPosName);
    const i = list.findIndex((t) => t._id === tool._id);
    list.splice(i + 1, 0, { ...tool, _id: uid(), name: tool.name + ' (copy)' });
    commitTools({ ...toolsRef.current, [cat]: list.map((t, k) => ({ ...t, pos_id: String(k + 1) })) });
  };
  const reorder = (cat, srcId, dstId) => {
    const list = [...toolsRef.current[cat]].sort(byPosName);
    const si = list.findIndex((t) => t._id === srcId);
    const di = list.findIndex((t) => t._id === dstId);
    if (si < 0 || di < 0) return;
    const [m] = list.splice(si, 1);
    list.splice(di, 0, m);
    commitTools({ ...toolsRef.current, [cat]: list.map((t, i) => ({ ...t, pos_id: String(i + 1) })) });
  };
  const showContext = async (e, tool, cat) => {
    const { clientX: x, clientY: y } = e;
    const isNote = tool.kind === 'note' || tool.kind === 'timer';
    const isWeb = /^(https?:\/\/|www\.)/i.test(tool.path || '');
    const info2 = tool.path && !isWeb && !isNote ? await window.api.pathInfo(cleanPath(tool.path)) : { exists: false, isDir: false };
    const items = [
      { icon: '✏️', label: 'Edit', onClick: () => openEditor(tool, cat) },
      { icon: '📋', label: 'Duplicate', onClick: () => duplicateTool(tool, cat) },
    ];
    if (info2.exists && !info2.isDir) items.push({ icon: '📂', label: 'Open File Location', onClick: () => window.api.showInFolder(cleanPath(tool.path)) });
    if (!isNote) items.push('sep', { icon: '📄', label: 'Copy Path / URL', onClick: () => navigator.clipboard?.writeText(tool.path || '') });
    else items.push('sep', { icon: '🗑️', label: tool.kind === 'timer' ? 'Delete timer' : 'Delete note', danger: true, onClick: async () => { if (await dialog.confirm(tool.kind === 'timer' ? `Delete this timer?` : `Delete this note?`, { title: 'Delete', okText: 'Delete', danger: true })) deleteTool(tool._id); } });
    setMenu({ x, y, items });
  };

  // ── categories ──
  const storeOrder = (order) => updateSettings({ category_order: { ...(appDataRef.current.settings.category_order || {}), [activeNameRef.current]: order } });
  const moveCategory = (name, delta) => {
    const order = [...namedCats];
    const i = order.indexOf(name), j = i + delta;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    storeOrder(order);
  };
  const renameCategory = async (old) => {
    const nv0 = await dialog.prompt(`New name for “${old}”.\nType an existing category name to merge them;\nleave empty for “no category”.`, old, { title: 'Rename category' });
    if (nv0 === null) return;
    const nv = nv0.trim();
    const cur = toolsRef.current;
    if (nv === old || !(old in cur)) return;
    const next = { ...cur };
    const moved = next[old];
    delete next[old];
    if (nv in next) {
      if (!(await dialog.confirm(`“${nv || 'no category'}” already exists.\nMove all tools from “${old}” into it?`, { title: 'Merge categories', okText: 'Merge' }))) return;
      let nxt = Math.max(0, ...next[nv].map(posValue).filter((n) => n < 999999));
      const add = [...moved].sort(byPosName).map((t) => ({ ...t, pos_id: String(++nxt) }));
      next[nv] = [...next[nv], ...add];
    } else next[nv] = moved;
    const order = appDataRef.current.settings.category_order || {};
    const saved = order[activeNameRef.current];
    if (saved) {
      const mapped = saved.map((c) => (c === old ? nv : c)).filter(Boolean);
      storeOrder(mapped.filter((c, i) => mapped.indexOf(c) === i));
    }
    setCollapsed((s) => { const n = new Set(s); if (n.delete(old)) n.add(nv); return n; });
    commitTools(next);
  };
  const toggleCat = (c) => setCollapsed((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n; });

  // ── configs ──
  const uniqueName = (base) => {
    const taken = new Set(appDataRef.current.configs_list.map((c) => c.name));
    let n = base, i = 2;
    while (taken.has(n)) n = `${base} (${i++})`;
    return n;
  };
  const addConfig = async (p) => {
    if (!p) return;
    const cfg = { name: uniqueName(p.split(/[\\/]/).pop().replace(/\.json$/i, '')), path: p };
    persist({ ...appDataRef.current, configs_list: [...appDataRef.current.configs_list, cfg], settings: { ...appDataRef.current.settings, last_config: cfg.name } });
    await openConfig(cfg);
  };
  const selectConfig = async (name) => {
    const cfg = appDataRef.current.configs_list.find((c) => c.name === name);
    if (cfg && (await openConfig(cfg))) updateSettings({ last_config: name });
  };
  const deleteConfig = async (i) => {
    const list = appDataRef.current.configs_list;
    if (list.length <= 1) return;
    const cfg = list[i];
    if (!(await dialog.confirm(`Remove “${cfg.name}” from the list?\n(The file itself is not deleted.)`, { title: 'Remove config', okText: 'Remove', danger: true }))) return;
    const rest = list.filter((_, k) => k !== i);
    persist({ ...appDataRef.current, configs_list: rest });
    if (cfg.path === activePathRef.current) { await openConfig(rest[0]); updateSettings({ last_config: rest[0].name }); }
  };

  // ── power / lock / startup ──
  const power = async (action, label, confirm = true) => {
    if (confirm && !(await dialog.confirm(`${label} now?`, { title: 'Power', okText: label, danger: action === 'shutdown' }))) return;
    const r = await window.api.power(action);
    if (!r.ok) await dialog.alert(r.error || 'Failed', { title: 'Power' });
  };
  const showPower = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setMenu({ x: r.left, y: r.top, openUp: true, items: [
      { label: 'Sleep', onClick: () => power('sleep', 'Sleep', false) },
      { label: 'Sign out', onClick: () => power('signout', 'Sign out') },
      { label: 'Restart', onClick: () => power('restart', 'Restart') },
      { label: 'Shut down', danger: true, onClick: () => power('shutdown', 'Shut down') },
    ] });
  };
  const lock = async () => { const r = await window.api.lock(); if (!r.ok) await dialog.alert(r.error || 'Failed', { title: 'Lock' }); };
  const toggleStartup = async () => setStartup(await window.api.setStartup(!startup));
  // remember the window position + size of THIS computer (the shell stores it under the PC name)
  const saveWindow = async () => {
    const r = await window.api.saveWindowState();
    if (r && r.state) {
      setAppData((d) => ({ ...d, window_states: { ...(d.window_states || {}), [r.pcName]: r.state } }));
      setWinFlash(true);
      setTimeout(() => setWinFlash(false), 1800);
    } else await dialog.alert((r && r.error) || 'The window position could not be saved.', { title: 'Window' });
  };

  const pickIcon = (value, path) => new Promise((res) => setPicker({ value, path, res }));
  const editing = sidebar === 'editor' && editor.toolId ? findTool(editor.toolId) : null;
  const isWindows = info.platform === 'win32';

  // ── render ──
  const groups = cats.map((c) => {
    const list = [...(tools[c] || [])].sort(byPosName).filter((t) => !q || (t.name || '').toLowerCase().replace(/\s+/g, ' ').includes(q.replace(/\s+/g, ' ')));
    return { cat: c, list };
  }).filter((g) => g.list.length);

  return (
    <div className={'app' + (sidebar ? ' with-sidebar' : '')}>
      {sidebar && (
        <aside className="sidebar">
          {sidebar === 'settings' ? (
            <Settings onWin1Top={(v) => window.api.setOnTop?.(v)} widgetOn={widgetOn} onWidget={toggleWidget} onWidgetCfg={widgetCfg} S={S} update={updateSettings} configs={appData.configs_list} categories={namedCats} counts={counts}
              onOpenConfig={async () => addConfig(await window.api.pickJson())} onNewConfig={async () => addConfig(await window.api.newJson())}
              onDeleteConfig={deleteConfig} onClose={() => setSidebar(null)} onMoveCategory={moveCategory} onRenameCategory={renameCategory}
              startup={startup} onToggleStartup={toggleStartup} isWindows={isWindows}
              pcName={info.pcName} windowState={(appData.window_states || {})[info.pcName] || null} winFlash={winFlash} onSaveWindow={saveWindow} />
          ) : (
            <Editor key={editor.nonce} tool={editing?.tool || null} cat={editing ? editing.cat : editor.cat} categories={namedCats} S={S}
              onSave={saveTool} onDelete={deleteTool} onClose={() => setSidebar(null)} pickIcon={pickIcon} dialog={dialog} />
          )}
        </aside>
      )}
      <main className="main">
        <div className="header">
          <IconButton icon="settings" tip="Settings" className="hbtn" onClick={() => setSidebar(sidebar === 'settings' ? null : 'settings')} />
          <select className="field cfg-select" value={activeName} onChange={(e) => selectConfig(e.target.value)} aria-label="Config">
            {appData.configs_list.map((c) => <option key={c.path} value={c.name}>{c.name}</option>)}
          </select>
          <IconButton icon="plus" tip="Add tool" className="hbtn" onClick={() => (sidebar === 'editor' && !editor.toolId ? setSidebar(null) : openEditor(null))} />
        </div>
        <div className="searchbar"><Icon name="search" size={16} /><input ref={searchRef} placeholder="Search Apps & Tools" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <div className="scroller" ref={scrollRef}>
          {ready && groups.length === 0 && <div className="empty">{q ? 'No tools match your search.' : 'No tools yet. Press + to add one.'}</div>}
          {groups.map(({ cat, list }) => {
            const isCol = !!cat && collapsed.has(cat);
            return (
              <section key={cat || '__none'} className="group">
                {cat && (
                  <button type="button" className="topic" style={{ color: S.topic_color && S.topic_color.toLowerCase() !== '#3a7ebf' ? S.topic_color : 'var(--accent)', fontSize: S.topic_size, fontWeight: /bold/.test(S.topic_font) ? 700 : 400, fontStyle: /italic/.test(S.topic_font) ? 'italic' : 'normal' }} onClick={() => toggleCat(cat)}>
                    {isCol ? '▸' : '▾'}&nbsp; {cat.toUpperCase()}
                  </button>
                )}
                {!isCol && <TileGrid items={list} S={S} cat={cat} dragState={dragState} onLaunch={onTileClick} onContext={showContext} onReorder={reorder} onNoteChange={patchTool} onNotePick={pickAlarmTarget} />}
              </section>
            );
          })}
        </div>
        <div className="bottombar">
          <button type="button" className="pill" onClick={showPower}><Icon name="power" size={16} /> Power</button>
          <button type="button" className="pill" onClick={lock}><Icon name="lock" size={16} /> Lock</button>
        </div>
      </main>
      {dropHover && <div className="drop-overlay"><span>Drop to add buttons</span></div>}
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
      {picker && <IconPicker value={picker.value} path={picker.path} onClose={(r) => { picker.res(r); setPicker(null); }} />}
    </div>
  );
}

export default function App() {
  return <DialogProvider><Launcher /></DialogProvider>;
}
