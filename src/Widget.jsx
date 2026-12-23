import React, { useEffect, useMemo, useState } from 'react';
import { Tile } from './components/Tile.jsx';
import { byPosName, cleanPath, normalizeConfig, orderedCategories } from './lib/util.js';
import { usePathWarn } from './lib/usePathWarn.js';

const DEF = { font_size: 13, text_anchor: 'center', topic_color: '#3a7ebf', topic_font: 'bold', btn_columns: 3, btn_square: true, btn_height: 72, theme_mode: 'dark' };

// "Second window": only the buttons, no search / settings. It is the same exe started with --widget, locked to the top of the screen and sized to the buttons. It never writes the config (the main window owns it) and re-reads it every 2 s.
export default function Widget() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let alive = true, last = '';
    const load = async () => {
      try {
        const r = await window.api.init();
        const app = r.appData || {};
        const list = app.configs_list || [];
        const cfg = list.find((c) => c.name === (app.settings || {}).last_config) || list[0];
        let tools = {};
        if (cfg) { const res = await window.api.readConfig(cfg.path); if (res.ok) tools = normalizeConfig(res.data).tools; }
        const next = { st: app.settings || {}, tools, cfgName: cfg ? cfg.name : '', sysDark: !!r.systemDark };
        const key = JSON.stringify(next);
        if (alive && key !== last) { last = key; setData(next); }
      } catch (e) { /* try again in 2 s */ }
    };
    load();
    const iv = setInterval(load, 2000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  const view = useMemo(() => {
    if (!data) return null;
    const { st, tools, cfgName } = data;
    const btn = Math.max(40, Math.min(200, +st.widget_btn || 72));
    const S = { ...DEF, ...st, font_size: +st.font_size || 13, btn_height: btn };
    const cats = orderedCategories(tools, st, cfgName);
    const shown = st.widget_cat ? cats.filter((c) => c === st.widget_cat) : cats;
    const items = shown.flatMap((c) => (tools[c] || []).slice().sort(byPosName)).filter((t) => t.kind !== 'note' && t.kind !== 'timer');
    const alpha = Math.max(0, Math.min(100, st.widget_alpha == null ? 100 : +st.widget_alpha));
    const bgColor = /^#[0-9a-f]{6}$/i.test(st.widget_bg || '') ? st.widget_bg : 'var(--bg)';
    return { S, btn, items, bg: `color-mix(in srgb, ${bgColor} ${alpha}%, transparent)`, cols: +st.widget_cols || 0, dark: st.theme_mode === 'system' ? data.sysDark : st.theme_mode !== 'light' };
  }, [data]);

  useEffect(() => { if (view) document.documentElement.dataset.theme = view.dark ? 'dark' : 'light'; }, [view && view.dark]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { document.documentElement.classList.add('widget-mode'); }, []);
  // the window is exactly as big as the chosen arrangement
  const n = view ? view.items.length : 0;
  const cols = view ? Math.max(1, Math.min(view.cols || n, n)) : 1;
  const rows = Math.max(1, Math.ceil(n / cols));
  const width = n ? 34 + cols * view?.btn + (cols - 1) * 6 : 220;
  const height = n ? 12 + rows * view?.btn + (rows - 1) * 6 : 60;
  useEffect(() => { if (view) window.api.fitWidget?.(msg ? Math.max(width, 280) : width, msg ? height + 56 : height); }, [!!view, width, height, !!msg]); // eslint-disable-line react-hooks/exhaustive-deps
  const warns = usePathWarn(view ? view.items : []);
  if (!view) return null;

  const launch = async (t) => {
    const list = [t.path, ...String(t.extra || '').split(/\r?\n/)].map(cleanPath).filter(Boolean);
    const errs = [];
    for (let i = 0; i < list.length; i++) {
      if (i) await new Promise((r) => setTimeout(r, 300));
      const r = await window.api.launch(list[i]);
      if (!r.ok) errs.push(list[i] + ' — ' + r.error);
    }
    if (errs.length) { setMsg(errs.join('\n')); setTimeout(() => setMsg(''), 6000); }
  };

  return (
    <div className="widget-root" style={{ '--wb': view.btn + 'px', '--wc': cols, background: view.bg }}>
      <div className="widget-side">
        <button type="button" className="widget-x" title="Close this window (turn it on again in Settings)" onClick={() => window.api.quit()}>✕</button>
        <div className="widget-grip" title="Drag to move along the top" onMouseDown={(e) => { if (e.button === 0) window.api.dragWidget?.(); }}>⠿</div>
      </div>
      <div className="widget-grid">
        {view.items.map((t) => (
          <div key={t._id} className="widget-cell">
            <Tile warn={warns[t._id]} tool={t} h={view.btn} span={1} cellW={view.btn} horizontal={false} S={view.S}
              onClick={() => launch(t)} onContextMenu={(e) => e.preventDefault()} />
          </div>
        ))}
      </div>
      {view.items.length === 0 && <div className="widget-empty">No buttons to show</div>}
      {msg && <div className="widget-msg">{msg}</div>}
    </div>
  );
};
