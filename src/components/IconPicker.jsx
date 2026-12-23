import React, { useEffect, useState } from 'react';
import groups from '../data/icon-groups.json';
import { IconView } from './Tile.jsx';
import { Icon } from './ui.jsx';
import { LX_ICONS, SYSTEM_TYPES, VS_FILES, VS_FOLDERS, isToken, tokenLabel } from '../lib/icons.js';
import { defaultGlyph } from '../lib/util.js';

const TAB_SYSTEM = 'system', TAB_VS = 'vs', TAB_LX = 'lx';
const EMOJI_TABS = Object.keys(groups).filter((g) => g !== 'Windows');
const TABS = [
  { id: TAB_SYSTEM, label: '🖥️ System icons', wide: true },
  { id: TAB_VS, label: '🧩 File types (VS Code)', wide: true },
  { id: TAB_LX, label: '🐧 Linux icons', wide: true },
  ...EMOJI_TABS.map((g) => ({ id: g, label: g })),
];

function Cell({ token, label, selected, size, path, onPick, onDouble }) {
  return (
    <button type="button" className={'cell' + (selected ? ' sel' : '')} onClick={() => onPick(token)} onDoubleClick={() => onDouble(token)} title={label || token}>
      <span className="cell-ico" style={{ height: size + 8 }}>
        <IconView glyph={token} path={path} px={size + 4} color="var(--text)" />
      </span>
      {label && <span className="cell-cap">{label}</span>}
    </button>
  );
}

const Section = ({ children }) => <div className="pk-section">{children}</div>;

export default function IconPicker({ value, path, onClose }) {
  const [sel, setSel] = useState(value || '');
  const [tab, setTab] = useState(TAB_SYSTEM);
  const [q, setQ] = useState('');
  const [size, setSize] = useState(28);
  const query = q.trim().toLowerCase();
  const match = (label, keys = '') => !query || (label + ' ' + keys).toLowerCase().includes(query);

  const ok = () => onClose(sel);
  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') onClose(null); if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') ok(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });
  const pick = (t) => setSel(t);
  const pickDouble = (t) => onClose(t);
  const fromFile = async () => {
    const f = await window.api.pickFile({ title: 'Choose a file, program or shortcut \u2013 its icon will be used' });
    if (f) setSel('@file:' + f);
  };

  const sizeCl = (n) => Math.max(16, Math.min(48, n));
  const cellProps = { size, path, onPick: pick, onDouble: pickDouble };
  const glyphCell = (g) => (
    <button type="button" key={g} className={'cell glyph-cell' + (sel === g ? ' sel' : '')} onClick={() => pick(g)} onDoubleClick={() => pickDouble(g)}>
      <IconView glyph={g} path="" px={size} color="var(--text)" />
    </button>
  );


  let body;
  if (tab === TAB_SYSTEM) {
    const types = SYSTEM_TYPES.filter(([, l]) => match(l));
    body = (
      <>
        <Section>ICON OF THE PATH</Section>
        <div className="cells">
          {match('auto tool path') && <Cell token="@auto" label={'Auto\n(tool path)'} selected={sel === '@auto'} {...cellProps} />}
          {sel.startsWith('@file:') && <Cell token={sel} label={sel.slice(6).split(/[\\/]/).pop()} selected {...cellProps} />}
        </div>
        <div className="pk-row"><button type="button" className="btn small" onClick={fromFile}>Icon from a file…</button><span className="pk-note">Uses the real Windows icon of any file, program or shortcut.</span></div>
        <Section>WINDOWS FILE TYPES</Section>
        <div className="cells">{types.map(([t, l]) => <Cell key={t} token={t} label={l} selected={sel === t} {...cellProps} />)}</div>
        <Section>SINGLE-COLOUR SYMBOLS (Segoe MDL2 – follow the Icon colour)</Section>
        <div className="cells glyphs">{(query ? [] : groups.Windows).map(glyphCell)}</div>
        {query && <div className="pk-note pad">Symbols have no names – clear the search to see them.</div>}
      </>
    );
  } else if (tab === TAB_VS) {
    const files = VS_FILES.filter((i) => match(i.label, i.keys));
    const folders = VS_FOLDERS.filter((i) => match(i.label, i.keys));
    body = (
      <>
        <Section>FILE TYPES</Section>
        <div className="cells">
          {match('auto extension') && <Cell token="@vsauto" label={'Auto\n(by extension)'} selected={sel === '@vsauto'} {...cellProps} />}
          {files.map((i) => <Cell key={i.name} token={'@vs:' + i.name} label={i.label} selected={sel === '@vs:' + i.name} {...cellProps} />)}
        </div>
        <Section>FOLDERS</Section>
        <div className="cells">{folders.map((i) => <Cell key={i.name} token={'@vs:' + i.name} label={i.label} selected={sel === '@vs:' + i.name} {...cellProps} />)}</div>
      </>
    );
  } else if (tab === TAB_LX) {
    body = (
      <div className="cells">
        {LX_ICONS.filter((i) => match(i.label)).map((i) => <Cell key={i.name} token={'@lx:' + i.name} label={i.label} selected={sel === '@lx:' + i.name} {...cellProps} />)}
      </div>
    );
  } else {
    body = <div className="cells glyphs">{(groups[tab] || []).map(glyphCell)}</div>;
  }

  const note = {
    [TAB_SYSTEM]: 'Real Windows icons keep their own colours. Pick an Icon colour in the editor to recolour them.',
    [TAB_VS]: 'File-type icons like VS Code (Material Icon Theme, MIT). \u2018Auto\u2019 picks one from the path\u2019s extension or folder name.',
    [TAB_LX]: 'Modern Linux icons (Papirus theme, GPL-3.0). Pick an Icon colour in the editor to recolour them.',
  }[tab];

  const selName = isToken(sel) ? tokenLabel(sel) : sel ? 'Symbol / emoji' : 'Automatic icon (from the tool\u2019s path)';
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(null); }}>
      <div className="picker" role="dialog" aria-modal="true" aria-label="Pick icon">
        <div className="pk-search">
          <div className="search-box"><Icon name="search" size={16} /><input autoFocus placeholder="Search icons…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <span className="pk-size-l">Size</span>
          <button type="button" className="btn small sq" onClick={() => setSize(sizeCl(size - 4))} aria-label="Smaller">−</button>
          <span className="pk-size">{size}</span>
          <button type="button" className="btn small sq" onClick={() => setSize(sizeCl(size + 4))} aria-label="Bigger">+</button>
        </div>
        <div className="pk-selected">
          <span className="pk-prev">{sel ? <IconView glyph={sel} path={path} px={40} color="var(--text)" /> : <IconView glyph={defaultGlyph({ path })} path="" px={36} color="var(--muted)" />}</span>
          <div className="pk-seltxt"><div className="muted small">Selected icon</div><div className="pk-selname">{selName}</div></div>
          <button type="button" className="btn small" onClick={() => setSel('')}>✕ Clear</button>
        </div>
        <div className="chips">
          {TABS.map((t) => (
            <button type="button" key={t.id} className={'chip' + (tab === t.id ? ' on' : '') + (t.wide ? ' wide' : '')} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        {note && <div className="pk-note pad">{note}</div>}
        <div className="pk-body" style={{ '--cell': size + 56 + 'px' }}>{body}</div>
        <div className="pk-actions">
          <button type="button" className="btn" onClick={() => onClose(null)}>Cancel</button>
          <button type="button" className="btn primary" onClick={ok}>✔ OK</button>
        </div>
      </div>
    </div>
  );
}
