import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

// ───────────── SVG icons (Lucide-style, 24 grid) ─────────────
const PATHS = {
  monitor: <><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></>,
  moon: <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />,
  save: <><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><path d="M7 3v4a1 1 0 0 0 1 1h7" /></>,
  x: <path d="M18 6 6 18M6 6l12 12" />,
  trash: <><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M10 11v6M14 11v6" /></>,
  up: <path d="m18 15-6-6-6 6" />,
  down: <path d="m6 9 6 6 6-6" />,
  edit: <><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /><path d="m15 5 4 4" /></>,
  plus: <path d="M5 12h14M12 5v14" />,
  power: <><path d="M12 2v10" /><path d="M18.4 6.6a9 9 0 1 1-12.77.04" /></>,
  lock: <><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></>,
  search: <><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></>,
  check: <path d="M20 6 9 17l-5-5" />,
  reset: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></>,
  settings: <><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></>,
};
export function Icon({ name, size = 18, className = '', style }) {
  return (
    <svg className={'svg ' + className} style={style} width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

export function IconButton({ icon, tip, onClick, variant = '', size = 18, disabled, className = '', ...rest }) {
  return (
    <button type="button" className={`ibtn ${variant} ${className}`} title={tip} aria-label={tip} onClick={onClick} disabled={disabled} {...rest}>
      <Icon name={icon} size={size} />
    </button>
  );
}

// ───────────── form controls ─────────────
export function Switch({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={!!checked} aria-label={label} className={'switch' + (checked ? ' on' : '')} onClick={() => onChange(!checked)}>
      <span className="knob" />
    </button>
  );
}

export function Slider({ value, min, max, step = 1, onChange, format, width }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="slider-row" style={width ? { width } : undefined}>
      <input type="range" className="slider" min={min} max={max} step={step} value={value}
        style={{ '--pct': pct + '%' }} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="slider-val">{format ? format(value) : value}</span>
    </div>
  );
}

// small clickable example "card" (Show / size / alignment pickers)
export function MiniCard({ selected, onClick, w = 74, h = 56, caption, children, align = 'center' }) {
  return (
    <div className="mini-wrap">
      <button type="button" className={'mini' + (selected ? ' sel' : '')} style={{ width: w, height: h, alignItems: align === 'start' ? 'flex-start' : align === 'end' ? 'flex-end' : 'center' }} onClick={onClick}>
        {children}
      </button>
      <span className="mini-cap" onClick={onClick} style={{ cursor: 'pointer' }}>{caption}</span>
    </div>
  );
}
export const Line = ({ w = 30 }) => <span className="mini-line" style={{ width: w }} />;

// editable dropdown: shows ALL options when opened
export function ComboBox({ value, options, onChange, placeholder }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  return (
    <div className="combo" ref={ref}>
      <input className="field" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      <button type="button" className="combo-btn" tabIndex={-1} onClick={() => setOpen((o) => !o)} aria-label="Show all"><Icon name="down" size={16} /></button>
      {open && (
        <div className="combo-list">
          {options.map((o) => (
            <button type="button" key={o.value + '|' + o.label} className={'combo-item' + (o.value === value ? ' sel' : '')}
              onClick={() => { onChange(o.value); setOpen(false); }}>{o.label}</button>
          ))}
          {!options.length && <div className="combo-empty">No categories yet</div>}
        </div>
      )}
    </div>
  );
}

// ───────────── modal dialogs (confirm / alert / prompt) ─────────────
const DialogCtx = createContext(null);
export const useDialog = () => useContext(DialogCtx);

function DialogView({ dlg, close }) {
  const [text, setText] = useState(dlg.initial || '');
  const inputRef = useRef(null);
  useEffect(() => { if (dlg.kind === 'prompt') inputRef.current?.select(); }, [dlg]);
  const ok = () => close(dlg.kind === 'prompt' ? text : true);
  const cancel = () => close(dlg.kind === 'prompt' ? null : false);
  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') cancel(); if (e.key === 'Enter' && dlg.kind !== 'prompt') ok(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) cancel(); }}>
      <div className="dialog" role="dialog" aria-modal="true">
        {dlg.title && <div className="dialog-title">{dlg.title}</div>}
        <div className="dialog-msg">{dlg.message}</div>
        {dlg.kind === 'prompt' && (
          <input ref={inputRef} className="field" value={text} autoFocus onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') ok(); }} />
        )}
        <div className="dialog-actions">
          {dlg.kind !== 'alert' && <button type="button" className="btn" onClick={cancel}>{dlg.cancelText || 'Cancel'}</button>}
          <button type="button" className={'btn ' + (dlg.danger ? 'danger' : 'primary')} onClick={ok}>{dlg.okText || 'OK'}</button>
        </div>
      </div>
    </div>
  );
}

export function DialogProvider({ children }) {
  const [dlg, setDlg] = useState(null);
  const api = useMemo(() => ({
    confirm: (message, opts = {}) => new Promise((res) => setDlg({ kind: 'confirm', message, ...opts, res })),
    alert: (message, opts = {}) => new Promise((res) => setDlg({ kind: 'alert', message, ...opts, res })),
    prompt: (message, initial = '', opts = {}) => new Promise((res) => setDlg({ kind: 'prompt', message, initial, ...opts, res })),
  }), []);
  const close = useCallback((v) => { const d = dlg; setDlg(null); d?.res(v); }, [dlg]);
  return (
    <DialogCtx.Provider value={api}>
      {children}
      {dlg && <DialogView dlg={dlg} close={close} />}
    </DialogCtx.Provider>
  );
}

// ───────────── context menu / popup menu ─────────────
export function ContextMenu({ x, y, items, onClose, openUp = false }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: x, top: y, ready: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let left = Math.min(x, window.innerWidth - r.width - 6);
    let top = openUp ? y - r.height - 6 : y;
    top = Math.max(6, Math.min(top, window.innerHeight - r.height - 6));
    setPos({ left: Math.max(6, left), top, ready: true });
  }, [x, y, openUp]);
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', h, true);
    window.addEventListener('keydown', k);
    window.addEventListener('blur', onClose);
    return () => { document.removeEventListener('mousedown', h, true); window.removeEventListener('keydown', k); window.removeEventListener('blur', onClose); };
  }, [onClose]);
  return (
    <div className="ctxmenu" ref={ref} style={{ left: pos.left, top: pos.top, visibility: pos.ready ? 'visible' : 'hidden' }} role="menu">
      {items.map((it, i) => (it === 'sep'
        ? <div key={i} className="ctx-sep" />
        : (
          <button type="button" key={i} className={'ctx-item' + (it.danger ? ' danger' : '')} role="menuitem"
            onClick={() => { onClose(); setTimeout(it.onClick, 0); }}>
            {it.icon && <span className="ctx-ico">{it.icon}</span>}{it.label}
          </button>
        )))}
    </div>
  );
}
