import React from 'react';
import { IconView } from './Tile.jsx';

export const NOTE_MODES = [['text', 'Text'], ['multi', 'Multitext'], ['tasks', 'Tasks + alarms']];
// which buttons each task row shows (chosen per note in the Tool Editor)
export const NOTE_BUTTONS = [['done', '✓ Done tick'], ['time', '🕐 Alarm time'], ['inmin', '⏱ Ring in…'], ['open', '📂 Open file'], ['repeat', '↻ Repeat'], ['del', '× Remove']];
export const NOTE_OPTS = { done: true, time: true, inmin: false, open: false, repeat: false, del: true };
export const emptyTasks = () => [1, 2, 3, 4].map(() => ({ t: '', a: '' }));
export const pad2 = (n) => String(n).padStart(2, '0');
export const hhmm = (d = new Date()) => pad2(d.getHours()) + ':' + pad2(d.getMinutes());

// next moment HH:MM happens (today, or tomorrow when it has already passed) -> epoch ms
export function dueTs(v) {
  if (!v) return 0;
  const [h, m] = v.split(':').map(Number);
  const d = new Date(); d.setHours(h, m, 0, 0);
  if (d.getTime() + 60000 <= Date.now()) d.setDate(d.getDate() + 1);
  return d.getTime();
}
// is this task's alarm due? (older notes only have HH:MM, no timestamp; z = a snooze of a repeating task)
export const isDue = (k, now = hhmm(), nowTs = Date.now()) => !k.d && ((k.z > 0 && k.z <= nowTs) || (!!k.a && (k.ts ? k.ts <= nowTs : k.a <= now)));
// when a repeating task (daily / weekdays) rings again
export function nextRepeat(k) {
  const d = new Date(k.ts || dueTs(k.a));
  do { d.setDate(d.getDate() + 1); } while (d.getTime() <= Date.now() || (k.r === 'weekdays' && (d.getDay() === 0 || d.getDay() === 6)));
  return d.getTime();
}
// compact 24h time field: type 9, 930, 9:30 or 09:30 (normalised on Enter / leaving the field); the clock opens the picker
function TimeField({ value, onCommit, disabled, title }) {
  const pick = React.useRef(null);
  const norm = (raw) => {
    const t = String(raw).trim();
    if (!t) return '';
    const m = t.match(/^(\d{1,2})(?:[:.h]?(\d{2}))?$/);
    if (!m) return null;
    const h = +m[1], mi = m[2] ? +m[2] : 0;
    return h > 23 || mi > 59 ? null : pad2(h) + ':' + pad2(mi);
  };
  return (
    <span className="note-tf" title={title}>
      <input key={value} className="note-ttxt" defaultValue={value} placeholder="--:--" maxLength={5} disabled={disabled} inputMode="numeric"
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        onBlur={(e) => { const v = norm(e.target.value); if (v === null) { e.target.value = value; } else if (v !== value) onCommit(v); }} />
      <button type="button" className="note-clk" tabIndex={-1} disabled={disabled} title="Pick a time"
        onClick={() => { const el = pick.current; try { el.showPicker ? el.showPicker() : el.focus(); } catch (err) { el.focus(); } }}>🕐</button>
      <input ref={pick} type="time" className="note-tpick" tabIndex={-1} value={value} onChange={(e) => onCommit(e.target.value)} />
    </span>
  );
}
const IN_MIN = [5, 10, 15, 30, 60, 120];

// Sticky-note "button": text, multi-line text, or tasks that each have an alarm (HH:MM).
// Same look settings as a normal button: colours, invert, text size, icon, bar, width (1x1 / 2x1 ...), height.
export function NoteTile({ tool, h, span = 1, preview = false, draggable = false, dragProps = {}, onClick, onContextMenu, onChange, onPick, selected = false, fixedH = false }) {
  const mode = tool.note_mode || 'tasks';
  const opts = { ...NOTE_OPTS, ...(tool.note_opts || {}) };
  const tasks = Array.isArray(tool.note_tasks) ? tool.note_tasks : emptyTasks();
  let bg = (tool.btn_color || '').trim() || '#fff3a3';
  let ink = (tool.text_color || '').trim() || '#3b3300';
  if (tool.invert) [bg, ink] = [ink, bg];
  const tsz = parseInt(tool.text_size, 10) || 0;
  const isz = parseInt(tool.icon_size, 10) || 0;
  const iconCol = (tool.icon_color || '').trim();
  const barCol = (tool.color || '').trim();
  const barW = Math.max(4, parseInt(tool.bar_width, 10) || 22) * Math.max(2, span);
  const barH = Math.max(1, parseInt(tool.bar_height, 10) || 3);
  const narrow = span < 2;
  const ro = preview;
  const setTask = (i, patch) => onChange?.({ note_tasks: tasks.map((k, j) => (j === i ? { ...k, ...patch } : k)) });
  const customH = parseInt(tool.height, 10) > 0;
  const style = {
    '--n-bg': bg, '--n-ink': ink, '--n-fs': (tsz || 13) + 'px',
    gridColumn: undefined,
    height: (customH || fixedH) && h > 0 ? h : undefined,
    minHeight: preview ? 0 : (fixedH || customH ? 0 : narrow ? 110 : 96),
  };
  const title = String(tool.name || '').split('\n')[0];
  const showIcon = true;   // notes always show their icon (default 📝) next to the title
  const showTitle = true;
  return (
    <div className={'note-tile' + (narrow ? ' narrow' : '') + (selected ? ' selected' : '')} style={style} onContextMenu={onContextMenu}>
      <div className="note-head" {...dragProps} onClick={onClick} title="Drag to reorder · right-click for menu">
        {showIcon && <IconView glyph={tool.icon || '📝'} path="" px={Math.min(isz || 16, 28)} color={iconCol || ink} tint={iconCol || null} />}
        {showTitle && <span className="note-title">{title || 'Note'}</span>}
      </div>
      {barCol && <span className="note-bar" style={{ width: barW, maxWidth: '90%', height: barH, background: barCol }} />}
      {mode === 'text' && (
        <input className="note-in" readOnly={ro} placeholder="Short note…" value={tool.note_text || ''}
          onChange={(e) => onChange?.({ note_text: e.target.value })} />
      )}
      {mode === 'multi' && (
        <textarea className="note-ta" readOnly={ro} placeholder="Write anything…" value={tool.note_text || ''}
          onChange={(e) => onChange?.({ note_text: e.target.value })} />
      )}
      {mode === 'tasks' && (
        <div className="note-tasks">
          {tasks.map((k, i) => (
            <div className={'note-row' + (k.d ? ' done' : '')} key={i}>
              {opts.done && <input type="checkbox" className="note-chk" disabled={ro} checked={!!k.d} title="Done"
                onChange={(e) => setTask(i, e.target.checked ? { d: true, a: '' } : { d: false })} />}
              <input className="note-in" readOnly={ro} placeholder={'Task ' + (i + 1)} value={k.t}
                onChange={(e) => setTask(i, { t: e.target.value })} />
              {opts.inmin && (
                <select className="note-min" disabled={ro} value="" title="Ring in… (minutes from now)" onChange={(e) => { const n = +e.target.value; if (n) { const ts = Date.now() + n * 60000; setTask(i, { a: hhmm(new Date(ts)), ts, d: false }); } }}>
                  <option value="">⏱</option>
                  {IN_MIN.map((n) => <option key={n} value={n}>{n < 60 ? n + ' min' : n / 60 + ' h'}</option>)}
                </select>
              )}
              {opts.repeat && <button type="button" className={'note-rep' + (k.r ? ' on' : '')} title={k.r === 'daily' ? 'Repeats every day (click: weekdays)' : k.r === 'weekdays' ? 'Repeats Mon–Fri (click: no repeat)' : 'Repeat: off (click: every day)'}
                onClick={() => setTask(i, { r: k.r === 'daily' ? 'weekdays' : k.r === 'weekdays' ? '' : 'daily' })}>{k.r === 'weekdays' ? '↻5' : '↻'}</button>}
              {opts.open && <button type="button" className={'note-open' + (k.o ? ' on' : '')} title={k.o ? 'Opens when it rings: ' + k.o : 'Open a file / folder / link when it rings'} onClick={() => onPick?.(i)}>📂</button>}
              {opts.time && <TimeField value={k.a} disabled={ro} title={k.ts && new Date(k.ts).toDateString() !== new Date().toDateString() ? 'Rings tomorrow' : 'Alarm time (24h) - clears after it rings'}
                onCommit={(v) => setTask(i, v ? { a: v, ts: dueTs(v) } : { a: '', ts: 0 })} />}
              {opts.time && k.ts > 0 && new Date(k.ts).toDateString() !== new Date().toDateString() && <span className="note-tm" title="Rings tomorrow">+1d</span>}
              {opts.del && !narrow && <button type="button" className="note-x" title="Remove" onClick={() => onChange?.({ note_tasks: tasks.filter((_, j) => j !== i) })}>×</button>}
            </div>
          ))}
          {!ro && <button type="button" className="note-add" onClick={() => onChange?.({ note_tasks: [...tasks, { t: '', a: '' }] })}>+ task</button>}
        </div>
      )}
    </div>
  );
}

// short beeps when an alarm rings
export function beep() {
  try {
    const c = new (window.AudioContext || window.webkitAudioContext)();
    let n = 0;
    const b = () => {
      if (n++ >= 4) { c.close(); return; }
      const o = c.createOscillator(); o.frequency.value = 880; o.connect(c.destination); o.start();
      setTimeout(() => { o.stop(); setTimeout(b, 150); }, 220);
    };
    b();
  } catch (e) { /* no audio */ }
}
