import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { programIcon, cleanPath, defaultGlyph, hoverFor, isMdl2, shorten } from '../lib/util.js';
import { NoteTile } from './NoteTile.jsx';
import { usePathWarn, warnText } from '../lib/usePathWarn.js';
import { isToken, iconSrc, syncIconSrc, tintSrc } from '../lib/icons.js';

// glyph (emoji / symbol) or a bundled / Windows image icon
export function IconView({ glyph, path, px, color, tint }) {
  const token = isToken(glyph) ? glyph : '';
  const [st, setSt] = useState(() => ({ src: token ? syncIconSrc(token, path) : null, done: !token }));
  useEffect(() => {
    if (!token) { setSt({ src: null, done: true }); return undefined; }
    let alive = true;
    setSt((s) => ({ src: s.src, done: false }));
    (async () => {
      let s = await iconSrc(token, path);
      if (s && tint) s = await tintSrc(s, tint);
      if (alive) setSt({ src: s || null, done: true });
    })();
    return () => { alive = false; };
  }, [token, path, tint]);
  if (token) {
    if (st.src) return <img className="ico" src={st.src} width={px} height={px} alt="" draggable={false} />;
    if (!st.done) return <span className="ico-ph" style={{ width: px, height: px }} />;
    glyph = defaultGlyph({ path });
  }
  return (
    <span className="glyph" style={{ fontSize: px, color, fontFamily: isMdl2(glyph) ? "'Segoe MDL2 Assets'" : undefined }}>{glyph}</span>
  );
}

const pad2 = (n) => String(n).padStart(2, '0');
// a timer button is a normal tile whose second line shows "▶ 25 min" or the running countdown
export function timerView(t, now = Date.now()) {
  const left = t.timer_end ? Math.max(0, t.timer_end - now) : 0;
  const label = t.timer_end ? pad2(Math.floor(left / 60000)) + ':' + pad2(Math.floor(left / 1000) % 60) : '▶ ' + (parseFloat(t.timer_min) || 25) + ' min';
  return { ...t, name: (String(t.name || '').trim() || 'Timer') + '\n' + label, icon: t.icon || '⏱️', icon_mode: t.icon ? t.icon_mode : 'both', path: '', invert: t.timer_end ? true : t.invert };
}

export function Tile({ tool, h, span = 1, cellW = 120, horizontal, S, preview = false, warn, draggable = false,
  dragProps = {}, onClick, onContextMenu, selected = false }) {
  const hasIcon = !!tool.icon;
  const mode = tool.icon_mode || 'text';
  const showIcon = !hasIcon ? true : mode === 'icon' || mode === 'both';
  const showText = !hasIcon ? true : mode === 'text' || mode === 'both';
  const glyph = hasIcon ? tool.icon : programIcon(tool);
  const customBtn = (tool.btn_color || '').trim();
  const customTxt = (tool.text_color || '').trim();
  const customIcon = (tool.icon_color || '').trim();
  const customBar = (tool.color || '').trim();
  const invert = !!tool.invert;
  const isz = parseInt(tool.icon_size, 10) || 0;
  const tsz = parseInt(tool.text_size, 10) || 0;

  let bg = customBtn || 'var(--tile)';
  let txt = customTxt || 'var(--text)';
  if (invert) [bg, txt] = [txt, bg];
  const icoCol = customIcon || txt;
  const hovBg = invert ? `color-mix(in srgb, ${bg} 85%, #808080)` : 'var(--tile-hov)';

  let autoIcon, autoText, maxIcon;
  if (horizontal) {
    autoIcon = 22; autoText = Math.max(11, tsz || S.font_size); maxIcon = Math.max(14, h - 16);
  } else {
    autoIcon = showText ? 20 : 26; autoText = Math.max(10, tsz || S.font_size - 1);
    maxIcon = Math.max(14, showText ? Math.floor(h / 2) - 8 : h - 20);
  }
  const iconPx = Math.min(isz > 0 ? isz : autoIcon, maxIcon);
  const textPx = tsz > 0 ? tsz : autoText;
  const anc = ['w', 'e', 'center'].includes(S.text_anchor) ? S.text_anchor : 'center';
  const flexAlign = { w: 'flex-start', e: 'flex-end', center: 'center' }[anc];
  const textAlign = { w: 'left', e: 'right', center: 'center' }[anc];
  const limit = (horizontal ? 48 : 40) * (horizontal ? 1 : span);
  // the name may contain line breaks typed in the editor (Enter = new line): keep them, shorten each line
  const name = String(tool.name || '').replace(/\r/g, '').replace(/\s+$/, '').split('\n').map((l) => shorten(l.trimEnd(), limit)).join('\n');
  const multi = name.includes('\n');
  const barW = Math.max(4, parseInt(tool.bar_width, 10) || 22) * (horizontal ? Math.max(2, span) : 1); // wider bar on 2x1 / wide buttons
  const barH = Math.max(1, parseInt(tool.bar_height, 10) || 3);
  const extraCount = String(tool.extra || '').split(/\r?\n/).filter((l) => l.trim()).length;
  const tip = name + (tool.path ? '\n' + shorten(tool.path, 70) : '');

  const style = {
    height: h, gridColumn: span > 1 ? `span ${span}` : undefined,
    '--t-bg': bg, '--t-hov': hovBg, '--t-hov-border': customBar || 'var(--accent)', color: txt,
    justifyContent: horizontal ? flexAlign : 'center', padding: horizontal ? '0 8px' : '0 4px',
  };
  return (
    <div className={'tile' + (preview ? ' preview' : '') + (selected ? ' selected' : '')} style={style} title={tip}
      role="button" tabIndex={preview ? -1 : 0} draggable={draggable} {...dragProps}
      onClick={onClick} onContextMenu={onContextMenu}
      onKeyDown={(e) => { if (!preview && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick?.(e); } }}>
      <div className={'tile-inner ' + (horizontal ? 'h' : 'v')} style={horizontal ? undefined : { alignItems: flexAlign, padding: anc === 'center' ? 0 : '0 8px' }}>
        {showIcon && <span className="tile-ico" style={{ width: iconPx + 4, height: iconPx + 4 }}><IconView glyph={glyph} path={cleanPath(tool.path)} px={iconPx} color={icoCol} tint={customIcon || null} /></span>}
        {showText && (
          <span className={'tile-name ' + (horizontal ? 'h' : 'v') + (multi ? ' multi' : '')} style={{ fontSize: textPx, textAlign, color: txt, fontWeight: horizontal ? 700 : 400, maxWidth: horizontal ? undefined : Math.max(56, cellW - 8) }}>
            {name}
          </span>
        )}
      </div>
      {warn && warn.length > 0 && <span className="tile-warn" title={warnText(warn)}>⚠</span>}
      {extraCount > 0 && <span className="tile-multi" title={extraCount + 1 + ' items open together'}>+{extraCount}</span>}
      {customBar && (
        <span className="tile-bar" style={{ width: barW, maxWidth: '90%', height: barH, background: customBar, bottom: 4, left: '50%', transform: 'translateX(-50%)' }} />
      )}
    </div>
  );
}

// grid of tiles of one category; computes the same square / height rule as the Python app.
// Re-ordering uses the mouse (pointer events) instead of HTML5 drag & drop, because the Windows host needs
// its own drag & drop handler to receive files dropped from Explorer.
export function TileGrid({ items, S, cat, dragState, onLaunch, onContext, onReorder, onNoteChange, onNotePick }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  const [overId, setOverId] = useState(null);
  const dragged = useRef(false);
  const warns = usePathWarn(items);
  const [, force] = useState(0);
  const running = items.some((t) => t.kind === 'timer' && t.timer_end);
  useEffect(() => { if (!running) return undefined; const iv = setInterval(() => force((x) => x + 1), 1000); return () => clearInterval(iv); }, [running]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const begin = (e, id) => {
    if (e.button !== 0) return;
    const sx = e.clientX, sy = e.clientY;
    let moving = false, over = null;
    const move = (ev) => {
      if (!moving && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      moving = true;
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('[data-tile-id]');
      over = el && el.dataset.cat === cat && el.dataset.tileId !== id ? el.dataset.tileId : null;
      setOverId(over);
      document.body.style.cursor = 'grabbing';
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      setOverId(null);
      if (moving) { dragged.current = true; setTimeout(() => { dragged.current = false; }, 0); if (over) onReorder(cat, id, over); }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const click = (t) => { if (dragged.current) { dragged.current = false; return; } onLaunch(t, cat); };

  const cols = Math.max(1, S.btn_columns | 0);
  const gap = 6;
  const cellW = Math.max(48, Math.floor((width - gap * (cols - 1)) / cols));
  const baseH = S.btn_height;
  const h = S.btn_square && cols > 1 ? Math.min(baseH, cellW) : baseH;
  return (
    <div className="grid" ref={ref} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap }}>
      {items.map((t) => {
        const span = Math.min(Math.max(1, parseInt(t.span, 10) || (t.wide ? 2 : 1)), cols);
        const th = parseInt(t.height, 10) > 0 ? parseInt(t.height, 10) : h;
        const horizontal = span > 1 || cols === 1;
        const tileW = cellW * span + gap * (span - 1);
        const dragProps = { onPointerDown: (e) => begin(e, t._id) };
        return (
          <div key={t._id} data-tile-id={t._id} data-cat={cat} className={'tile-slot' + (overId === t._id ? ' over' : '')} style={{ gridColumn: span > 1 ? `span ${span}` : undefined }}>
            {t.kind === 'note' ? (
              <NoteTile tool={t} h={th} span={span} fixedH={!!(S.btn_square && cols > 1)} dragProps={dragProps} onChange={(p) => onNoteChange(t._id, p)} onPick={(i) => onNotePick?.(t._id, i)}
                onClick={() => click(t)} onContextMenu={(e) => { e.preventDefault(); onContext(e, t, cat); }} />
            ) : (
              <Tile warn={warns[t._id]} tool={t.kind === 'timer' ? timerView(t) : t} h={th} span={span} cellW={tileW} horizontal={horizontal} S={S} dragProps={dragProps}
                onClick={() => click(t)} onContextMenu={(e) => { e.preventDefault(); onContext(e, t, cat); }} />
            )}
          </div>
        );
      })}
    </div>
  );
}
