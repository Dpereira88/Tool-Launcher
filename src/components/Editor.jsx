import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon, IconButton, ComboBox, Line, MiniCard, Slider, Switch } from './ui.jsx';
import { IconView, Tile, timerView } from './Tile.jsx';
import { NoteTile, NOTE_MODES, NOTE_BUTTONS, NOTE_OPTS } from './NoteTile.jsx';
import { programIcon, cleanPath, contrastText, defaultGlyph } from '../lib/util.js';

const DEFAULT_BAR = '#3a7ebf';

const initForm = (t) => ({
  note_opts: { ...NOTE_OPTS, ...(t?.note_opts || {}) }, kind: t?.kind === 'note' ? 'note' : t?.kind === 'timer' ? 'timer' : 'button', timer_min: t?.timer_min ?? 25, extra: t?.extra ?? '', note_mode: t?.note_mode || 'tasks',
  pos_id: t?.pos_id ?? '', name: t?.name ?? '', path: t?.path ?? '',
  icon: t?.icon ?? '', icon_mode: t?.icon_mode || 'text',
  span: Math.max(1, parseInt(t?.span, 10) || (t?.wide ? 2 : 1)), height: Math.max(0, parseInt(t?.height, 10) || 0),
  color: t ? (t.color ?? '') : DEFAULT_BAR, btn_color: t?.btn_color ?? '', text_color: t?.text_color ?? '', icon_color: t?.icon_color ?? '',
  invert: !!t?.invert, icon_size: +t?.icon_size || 0, text_size: +t?.text_size || 0,
  bar_width: +t?.bar_width || 22, bar_height: +t?.bar_height || 3,
});

function StyleColor({ label, value, fallback, onChange }) {
  return (
    <label className="stylebtn" style={value ? { background: value, color: contrastText(value), borderColor: value } : undefined}>
      {label}
      <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : fallback} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

const Field = ({ label, children, right }) => (
  <div className="fld">
    <div className="fld-head"><span className="muted small">{label}</span>{right}</div>
    {children}
  </div>
);

export default function Editor({ tool, cat, categories, S, onSave, onDelete, onClose, pickIcon, dialog }) {
  const [form, setForm] = useState(() => initForm(tool));
  const [category, setCategory] = useState(cat || '');
  const [id, setId] = useState(tool?._id || null);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const pathRef = useRef(null);
  const nameRef = useRef(null);

  // path box: 3 lines, growing to 4
  useLayoutEffect(() => {
    const el = pathRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const line = 18;
    el.style.height = Math.max(3 * line + 14, Math.min(el.scrollHeight, 4 * line + 14)) + 'px';
  }, [form.path]);

  // name box: 2 lines, growing to 4 while you type more lines (Enter = new line)
  useLayoutEffect(() => {
    const el = nameRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.max(2 * 18 + 14, Math.min(el.scrollHeight, 4 * 18 + 14)) + 'px';
  }, [form.name]);

  const browseFile = async () => {
    const cur = form.path;
    const f = await window.api.pickFile({ title: 'Select file', defaultPath: /^[a-z]:[\\/]/i.test(cur) || cur.startsWith('\\\\') ? cur : undefined });
    if (f) set({ path: f });
  };
  const browseFolder = async () => {
    const cur = form.path;
    const f = await window.api.pickFolder({ title: 'Select folder', defaultPath: /^[a-z]:[\\/]/i.test(cur) ? cur : undefined });
    if (f) set({ path: f });
  };
  const focusUrl = () => {
    const el = pathRef.current;
    if (!form.path) { set({ path: 'https://' }); setTimeout(() => { el?.focus(); el?.setSelectionRange(8, 8); }, 0); } else { el?.focus(); el?.select(); }
  };

  const doSave = async (close) => {
    const name = form.name.trim();
    const path = cleanPath(form.path);
    const isNote = form.kind !== 'button';
    if (form.kind === 'button' ? (!name || !path) : (form.kind === 'timer' && !name)) { setErr('Name and Path / URL are required.'); return; }
    setErr('');
    const newId = await onSave({ ...form, wide: form.span > 1, name, path: isNote ? '' : path, extra: form.kind === 'button' ? String(form.extra || '').split(/\r?\n/).map(cleanPath).filter(Boolean).join('\n') : '', timer_min: Math.max(0.1, parseFloat(form.timer_min) || 25), pos_id: String(form.pos_id).trim() || '999' }, category.trim(), id);
    if (close) { onClose(); return; }
    setId(newId); setSaved(true); setTimeout(() => setSaved(false), 1200);
  };
  const doDelete = async () => {
    if (!id) return;
    if (await dialog.confirm(`Delete “${form.name || 'this tool'}”?`, { title: 'Delete tool', okText: 'Delete', danger: true })) { await onDelete(id); onClose(); }
  };
  const openPicker = async () => {
    const r = await pickIcon(form.icon, form.path);
    if (r !== null && r !== undefined) set({ icon: r });
  };

  // live preview
  const draft = useMemo(() => ({ ...form, name: form.name.trim() || 'Tool name', path: form.path }), [form]);
  const cols = Math.max(1, S.btn_columns | 0);
  const span = Math.min(form.span, cols);
  const gap = 6;
  const cellW = Math.max(56, Math.min(118, Math.floor((252 - gap * (span - 1)) / span)));
  const autoH = Math.min(90, S.btn_square && cols > 1 ? Math.min(S.btn_height, cellW) : S.btn_height);
  const h = form.height > 0 ? Math.min(form.height, 120) : autoH; // preview is capped so the footer stays small
  const horizontal = span > 1 || cols === 1;
  const tileW = cols === 1 ? 240 : cellW * span + gap * (span - 1);

  const catOptions = [{ value: '', label: '(no category)' }, ...categories.map((c) => ({ value: c, label: c }))];
  const glyph = form.icon || (form.kind === 'note' ? '📝' : form.kind === 'timer' ? '⏱️' : programIcon({ path: form.path }));
  const resetColors = () => set({ btn_color: '', text_color: '', icon_color: '', color: DEFAULT_BAR, invert: false });

  const showCards = [['text', 'Text only'], ['icon', 'Icon only'], ['both', 'Icon + Text']];
  return (
    <>
      <div className="sb-head">
        <span className="sb-title">Tool Editor</span>
        <span className="sb-actions">
          {id && <IconButton icon="trash" tip="Delete tool" variant="danger" onClick={doDelete} />}
          <IconButton icon="x" tip="Close" onClick={onClose} />
        </span>
      </div>
      <div className="sb-body">
        <Field label="Type">
          <div className="two-btns" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <button type="button" className={'btn' + (form.kind === 'button' ? ' primary' : '')} onClick={() => set({ kind: 'button' })}>Button</button>
            <button type="button" className={'btn' + (form.kind === 'note' ? ' primary' : '')} onClick={() => set({ kind: 'note', span: Math.max(2, form.span) })}>📝 Note</button>
            <button type="button" className={'btn' + (form.kind === 'timer' ? ' primary' : '')} onClick={() => set({ kind: 'timer' })}>⏱ Timer</button>
          </div>
        </Field>
        {form.kind === 'note' && (
          <Field label="Note type">
            <div className="two-btns">
              {NOTE_MODES.map(([v, cap]) => <button key={v} type="button" className={'btn small' + (form.note_mode === v ? ' primary' : '')} onClick={() => set({ note_mode: v })}>{cap}</button>)}
            </div>
            {form.note_mode === 'tasks' && (
              <>
                <div className="muted small" style={{ marginTop: 8 }}>Buttons shown on each task:</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                  {NOTE_BUTTONS.map(([k, cap]) => (
                    <button key={k} type="button" className={'btn small' + (form.note_opts[k] ? ' primary' : '')}
                      onClick={() => set({ note_opts: { ...form.note_opts, [k]: !form.note_opts[k] } })}>{form.note_opts[k] ? '✓ ' : ''}{cap.replace(/^✓ /, '')}</button>
                  ))}
                </div>
              </>
            )}
            <div className="muted small">Type inside the note on the main screen. A task alarm is a time (HH:MM): when it passes, it rings and the time is cleared.</div>
          </Field>
        )}
        <Field label="Position number"><input className="field" inputMode="numeric" placeholder="e.g. 1" value={form.pos_id} onChange={(e) => set({ pos_id: e.target.value })} /></Field>
        <Field label="Category  (optional)"><ComboBox value={category} options={catOptions} onChange={setCategory} /></Field>
        <Field label={form.kind === 'note' ? 'Note title  (optional)' : 'Tool Name  (Enter = new line)'}><textarea ref={nameRef} className="field" rows={2} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        {form.kind === 'button' && <>
        <Field label="Path / URL" right={(
          <span className="path-btns">
            <button type="button" className="btn tiny" title="Choose a file" onClick={browseFile}>File</button>
            <button type="button" className="btn tiny" title="Choose a folder" onClick={browseFolder}>Folder</button>
            <button type="button" className="btn tiny" title="Web address: type or paste it" onClick={focusUrl}>URL</button>
          </span>
        )}>
          <textarea ref={pathRef} className="field path" rows={3} spellCheck={false} value={form.path}
            onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
            onChange={(e) => { let v = e.target.value.replace(/[\r\n]+/g, ''); if (/^\s*["“”].*["“”]\s*$/.test(v)) v = cleanPath(v); set({ path: v }); }} />
        </Field>
        <Field label="Also open  (optional, one per line)">
          <textarea className="field path" rows={2} spellCheck={false} placeholder={'C:\\other\\app.exe\nhttps://…'} value={form.extra}
            onChange={(e) => set({ extra: e.target.value })} />
          <div className="muted small">Click the button once = opens the path above and everything listed here.</div>
        </Field>
        </>}
        {form.kind === 'timer' && (
          <Field label="Countdown (minutes)">
            <input className="field" inputMode="decimal" value={form.timer_min} onChange={(e) => set({ timer_min: e.target.value.replace(/[^0-9.]/g, '') })} />
            <div className="muted small">Click the button to start, click again to stop. It rings when the time is up.</div>
          </Field>
        )}

        <div className="sb-sec">Icon / Emoji{form.kind === 'note' ? '' : ' / Show'}</div>
        <div className="icon-row">
          <span className="icon-prev"><IconView glyph={glyph} path={cleanPath(form.path)} px={24} color={form.icon_color || 'var(--text)'} tint={form.icon_color || null} /></span>
          <button type="button" className="btn primary grow" onClick={openPicker}>🎨 Icon</button>
          <button type="button" className="btn" onClick={() => set({ icon: '' })}>✕ Clear</button>
        </div>
        {form.kind === 'button' && <div className="mini-row">
          {showCards.map(([v, cap]) => (
            <MiniCard key={v} selected={form.icon_mode === v} onClick={() => set({ icon_mode: v })} caption={cap}>
              <span className="mini-stack">
                {(v === 'icon' || v === 'both') && <IconView glyph={glyph} path={cleanPath(form.path)} px={v === 'icon' ? 20 : 16} color="var(--text)" />}
                {v === 'text' && <><Line w={38} /><Line w={26} /></>}
                {v === 'both' && <Line w={28} />}
              </span>
            </MiniCard>
          ))}
        </div>}
        <div className="mini-row">
          <MiniCard w={118} h={52} selected={form.span > 1} onClick={() => set({ span: Math.max(2, form.span) })} caption="Wide 2x1">
            <span className="mini-h"><IconView glyph={glyph} path={cleanPath(form.path)} px={16} color="var(--text)" /><span className="mini-stack"><Line w={36} /><Line w={24} /></span></span>
          </MiniCard>
          <MiniCard w={56} h={56} selected={form.span === 1} onClick={() => set({ span: 1 })} caption="Square 1x1">
            <span className="mini-stack"><IconView glyph={glyph} path={cleanPath(form.path)} px={16} color="var(--text)" /><Line w={28} /></span>
          </MiniCard>
        </div>

        <div className="size-box">
          <div className="muted small">Size of this {form.kind === 'note' ? 'note' : 'button'} only</div>
          <div className="row"><span className="lbl">Width (columns):</span><Slider value={form.span} min={1} max={Math.max(2, cols)} onChange={(v) => set({ span: v })} format={(v) => v + '×'} /></div>
          <div className="row"><span className="lbl">Height (px):</span><Slider value={form.height} min={0} max={200} onChange={(v) => set({ height: v === 0 ? 0 : Math.max(40, v) })} format={(v) => (v === 0 ? 'auto' : v)} /></div>
        </div>

        <div className="sb-sec">Style</div>
        <div className="style-row">
          <StyleColor label="Button" value={form.btn_color} fallback="#32343b" onChange={(v) => set({ btn_color: v })} />
          <StyleColor label="Text" value={form.text_color} fallback="#ffffff" onChange={(v) => set({ text_color: v })} />
          <StyleColor label="Icon" value={form.icon_color} fallback="#ffffff" onChange={(v) => set({ icon_color: v })} />
          <StyleColor label="Bar" value={form.color} fallback={DEFAULT_BAR} onChange={(v) => set({ color: v })} />
          <button type="button" className="btn small sq" title="Reset colours" onClick={resetColors}><Icon name="reset" size={14} /></button>
        </div>
        <div className="row"><span className="lbl">Invert colors:</span><Switch checked={form.invert} onChange={(v) => set({ invert: v })} label="Invert colors" /></div>
        <div className="row"><span className="lbl">Icon size:</span><Slider value={form.icon_size} min={0} max={48} onChange={(v) => set({ icon_size: v })} format={(v) => (v === 0 ? 'auto' : v)} /></div>
        <div className="row"><span className="lbl">Text size:</span><Slider value={form.text_size} min={0} max={28} onChange={(v) => set({ text_size: v })} format={(v) => (v === 0 ? 'auto' : v)} /></div>
        <div className="row"><span className="lbl">Bar width:</span><Slider value={form.bar_width} min={4} max={120} onChange={(v) => set({ bar_width: v })} /></div>
        <div className="row"><span className="lbl">Bar height:</span><Slider value={form.bar_height} min={1} max={10} onChange={(v) => set({ bar_height: v })} /></div>
      </div>
      <div className="sb-foot">
        <div className="muted small">Live preview</div>
        <div className="preview-holder"><div style={{ width: tileW }}>{form.kind === 'note' ? <NoteTile fixedH={!!(S.btn_square && S.btn_columns > 1)} tool={{ ...draft, ...(tool ? { note_text: tool.note_text, note_tasks: tool.note_tasks } : {}) }} h={h} span={span} preview /> : <Tile tool={form.kind === 'timer' ? timerView(draft) : draft} h={h} span={span} cellW={tileW} horizontal={horizontal} S={S} preview />}</div></div>
        {err && <div className="err">{err}</div>}
        <div className="foot-btns">
          <button type="button" className="btn" onClick={() => doSave(false)}><Icon name={saved ? 'check' : 'save'} size={16} /> {saved ? 'Saved' : 'Save'}</button>
          <button type="button" className="btn primary" onClick={() => doSave(true)}><Icon name="save" size={16} /> Save &amp; Close</button>
        </div>
      </div>
    </>
  );
}
