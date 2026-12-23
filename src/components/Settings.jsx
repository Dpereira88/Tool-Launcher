import React, { useEffect, useState } from 'react';
import { Icon, IconButton, Line, MiniCard, Slider, Switch } from './ui.jsx';

const SAMPLE_COLORS = ['#3a7ebf', '#2e9e5b', '#e08a1e', '#b53030', '#1fa8a0', '#9a9a9a'];
const FONT_STYLES = ['normal', 'bold', 'italic', 'bold italic'];

const Sec = ({ children }) => <div className="sb-sec">{children}</div>;

export default function Settings({ onWin1Top, widgetOn, onWidget, onWidgetCfg, S, update, configs, onOpenConfig, onNewConfig, onDeleteConfig, onClose,
  categories, counts, onMoveCategory, onRenameCategory, startup, onToggleStartup, isWindows,
  pcName, windowState, winFlash, onSaveWindow }) {
  const cols = S.btn_columns;
  const cellW = Math.floor((254 - 6 * (cols - 1)) / cols);
  const sampleH = Math.min(86, S.btn_square && cols > 1 ? Math.min(S.btn_height, cellW) : S.btn_height);
  const topicStyle = { color: S.topic_color, fontWeight: /bold/.test(S.topic_font) ? 700 : 400, fontStyle: /italic/.test(S.topic_font) ? 'italic' : 'normal' };
  const alignCards = [['w', 'Left', 'flex-start'], ['center', 'Center', 'center'], ['e', 'Right', 'flex-end']];
  return (
    <>
      <div className="sb-head">
        <span className="sb-title">App Settings</span>
        <span className="sb-actions"><IconButton icon="x" tip="Close" onClick={onClose} /></span>
      </div>
      <div className="sb-body">
        <div className="row spread"><span className="lbl">Tema</span>
          <span className="seg" role="radiogroup" aria-label="Theme">
            {[['system', 'monitor', 'Same as Windows'], ['light', 'sun', 'Light'], ['dark', 'moon', 'Dark']].map(([v, ic, tip]) => (
              <button type="button" key={v} role="radio" aria-checked={S.theme_mode === v} className={'seg-btn' + (S.theme_mode === v ? ' on' : '')} title={tip} onClick={() => update({ theme_mode: v })}><Icon name={ic} size={18} /></button>
            ))}
          </span>
        </div>

        <div className="box">
          <div className="box-title">Configurations</div>
          {configs.map((c, i) => (
            <div className="cfg-row" key={c.path + i}>
              <span className="cfg-name" title={c.path}>{c.name}</span>
              <IconButton icon="trash" tip="Delete config" variant="danger" size={15} disabled={configs.length <= 1} onClick={() => onDeleteConfig(i)} />
            </div>
          ))}
        </div>
        <div className="two-btns">
          <button type="button" className="btn primary" onClick={onOpenConfig}>+ Open config</button>
          <button type="button" className="btn primary" onClick={onNewConfig}>+ New config</button>
        </div>

        <Sec>Button Text Alignment</Sec>
        <div className="mini-row">
          {alignCards.map(([v, cap, fa]) => (
            <MiniCard key={v} selected={S.text_anchor === v} onClick={() => update({ text_anchor: v })} caption={cap}>
              <span className="mini-stack" style={{ alignItems: fa, width: '100%', padding: '0 9px' }}>
                <span className="mini-glyph">📁</span><Line w={40} /><Line w={28} />
              </span>
            </MiniCard>
          ))}
        </div>

        <Sec>Button Layout</Sec>
        <div className="row"><span className="lbl">Columns per row:</span><Slider value={S.btn_columns} min={1} max={6} onChange={(v) => update({ btn_columns: v })} /></div>
        <div className="row"><span className="lbl">Square buttons:</span><Switch checked={S.btn_square} onChange={(v) => update({ btn_square: v })} label="Square buttons" /></div>
        <div className="row"><span className="lbl">Button height (px):</span><Slider value={S.btn_height} min={40} max={140} onChange={(v) => update({ btn_height: v })} /></div>
        <div className="muted small">Preview:</div>
        <div className="sample-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {SAMPLE_COLORS.map((c, i) => (
            <div key={c} className="sample" style={{ height: sampleH, borderColor: c, justifyContent: { w: 'flex-start', e: 'flex-end', center: 'center' }[S.text_anchor], padding: '0 8px' }}>Tool {i + 1}</div>
          ))}
        </div>

        <Sec>Topic Style / Size</Sec>
        <div className="row">
          <span className="aa" style={topicStyle}>Aa</span>
          <select className="field sel grow" value={S.topic_font} onChange={(e) => update({ topic_font: e.target.value })}>
            {FONT_STYLES.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <label className="stylebtn mini-color" title="Topic colour" style={{ background: S.topic_color, borderColor: S.topic_color }}>
            <input type="color" value={S.topic_color} onChange={(e) => update({ topic_color: e.target.value })} />
          </label>
          <button type="button" className="btn small sq" title="Reset" onClick={() => update({ topic_color: '#3a7ebf', topic_font: 'bold', topic_size: 11 })}><Icon name="reset" size={14} /></button>
        </div>
        <div className="row"><Slider value={S.topic_size} min={9} max={28} onChange={(v) => update({ topic_size: v })} /></div>

        <Sec>Mouse wheel</Sec>
        <div className="row"><span className="lbl">Scroll speed:</span><Slider value={S.scroll_speed} min={0.5} max={6} step={0.25} onChange={(v) => update({ scroll_speed: v })} format={(v) => v.toFixed(2).replace(/0$/, '') + '×'} /></div>
        <div className="muted small">How far the list moves for each notch of the mouse wheel.</div>

        <Sec>Categories</Sec>
        <div className="row"><span className="lbl">Custom order:</span><Switch checked={S.category_custom_order} onChange={(v) => update({ category_custom_order: v })} label="Custom category order" /></div>
        <div className="muted small">Off = automatic A–Z. On = use the order below (▲ ▼).</div>
        <div className="box">
          {categories.length === 0 && <div className="muted pad">No categories yet</div>}
          {categories.map((c, i) => (
            <div className="cfg-row" key={c}>
              <span className="cfg-name">{c}<span className="muted small"> ({counts[c] || 0})</span></span>
              <IconButton icon="edit" tip="Rename / merge" size={14} onClick={() => onRenameCategory(c)} />
              <IconButton icon="down" tip="Move down" size={14} disabled={!S.category_custom_order || i === categories.length - 1} onClick={() => onMoveCategory(c, 1)} />
              <IconButton icon="up" tip="Move up" size={14} disabled={!S.category_custom_order || i === 0} onClick={() => onMoveCategory(c, -1)} />
            </div>
          ))}
        </div>

        <Sec>Window 1 — main window</Sec>
        <div className="row spread">
          <span style={{ fontSize: 12 }}>Always on top</span>
          <Switch checked={!!S.win1_on_top} onChange={(v) => { update({ win1_on_top: v }); onWin1Top(v); }} label="Window 1 always on top" />
        </div>
        <div className="muted small" style={{ marginTop: 8 }}>Position &amp; size</div>
        <div className="win-box">
          <div className="muted small">This computer</div>
          <div className="pc">{pcName || '—'}</div>
          <div className={'muted small win-saved' + (winFlash ? ' ok' : '')}>
            {winFlash ? '✓ Saved for this PC'
              : windowState ? `Saved: ${windowState.w} × ${windowState.h} at (${windowState.x}, ${windowState.y})`
                : 'Nothing saved yet for this PC'}
          </div>
          <button type="button" className="btn primary wide" onClick={onSaveWindow}>Save position &amp; size for this PC</button>
          <div className="row spread" style={{ marginTop: 8 }}>
            <span style={{ fontSize: 12 }}>Save automatically when closing</span>
            <Switch checked={S.window_autosave} onChange={(v) => update({ window_autosave: v })} label="Save window automatically when closing" />
          </div>
        </div>
        <div className="muted small">Each computer remembers its own window, so one shared config can be used on several PCs.</div>

        <Sec>Window 2 — buttons bar</Sec>
        <div className="row spread">
          <span style={{ fontSize: 12 }}>Show window 2</span>
          <Switch checked={!!widgetOn} onChange={onWidget} label="Show window 2" />
        </div>
        <div className="muted small" style={{ marginTop: 6 }}>Locked to the top of the screen. Drag the ⠿ handle to slide it left or right.</div>
        <div className="row"><span className="lbl">Buttons per row:</span>
          <select className="field" style={{ flex: 1 }} value={S.widget_cols || 0} onChange={(e) => update({ widget_cols: +e.target.value })}>
            <option value={0}>All in one row</option>
            {[1, 2, 3, 4, 5, 6, 8].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="row"><span className="lbl">Button size (px):</span><Slider value={S.widget_btn || 72} min={40} max={160} onChange={(v) => onWidgetCfg({ widget_btn: v })} /></div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}><span className="lbl">Background:</span>
          <input type="color" value={/^#[0-9a-f]{6}$/i.test(S.widget_bg || '') ? S.widget_bg : '#1c1d20'} onChange={(e) => update({ widget_bg: e.target.value })} />
          <button type="button" className="btn small" onClick={() => update({ widget_bg: '' })}>Theme</button>
        </div>
        <div className="row"><span className="lbl">Background opacity (%):</span><Slider value={S.widget_alpha ?? 100} min={0} max={100} onChange={(v) => update({ widget_alpha: v })} /></div>
        <div className="row"><span className="lbl">Show:</span>
          <select className="field" style={{ flex: 1 }} value={S.widget_cat || ''} onChange={(e) => onWidgetCfg({ widget_cat: e.target.value })}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="row spread">
          <span style={{ fontSize: 12 }}>Always on top</span>
          <Switch checked={S.widget_on_top !== false} onChange={(v) => onWidgetCfg({ widget_on_top: v })} label="Window 2 always on top" />
        </div>
        <div className="muted small">A bar with only the buttons (no notes). Opacity changes the background only; buttons stay solid.</div>

        <Sec>Windows Startup</Sec>
        <div className={'muted small startup-state' + (startup ? ' on' : '')}>{startup ? '✔ Runs at Windows startup' : '⛔ Not in startup'}</div>
        <button type="button" className={'btn wide ' + (startup ? 'danger' : 'primary')} disabled={!isWindows} onClick={onToggleStartup}>
          {startup ? 'Remove from Startup' : 'Add to Startup'}
        </button>
        {!isWindows && <div className="muted small">Only available on Windows.</div>}
        <div style={{ height: 14 }} />
      </div>
    </>
  );
}
