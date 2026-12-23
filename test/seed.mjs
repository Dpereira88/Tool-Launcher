import fs from 'fs'; import path from 'path';
export function seedOld(dir) {
  const home = process.env.HOME || '/root';
  const t = (name, p, extra = {}) => ({ name, path: p, pos_id: '1', color: '#3a7ebf', btn_color: '', text_color: '', icon_color: '', invert: false, icon_size: 0, text_size: 0, bar_width: 22, bar_height: 3, icon: '', icon_mode: 'both', wide: false, ...extra });
  // OLD format: category -> subcategory -> tools (with _cat/_sub tags, like the Python app wrote them)
  const ra7 = {
    GENERAL: {
      Folder: [t('GEN7', home, { pos_id: '1', icon: '📁', _cat: 'GENERAL', _sub: 'Folder' }), t('GEN7 SFP', home, { pos_id: '2', icon: '@auto', _cat: 'GENERAL', _sub: 'Folder' }), t('Config XML', '/tmp/config.xml', { pos_id: '3', icon: '@vsauto', _cat: 'GENERAL', _sub: 'Folder' })],
      Print: [t('Printer PRN File', '/tmp/a.prn', { pos_id: '1', icon: '@lx:printer', color: '#2e9e5b', _cat: 'GENERAL', _sub: 'Print' })],
    },
    Programs: { Scripts: [
      t('FPY dashboard', '/tmp/main_web.py', { pos_id: '1', icon: '@vsauto', icon_mode: 'both', _cat: 'Programs', _sub: 'Scripts' }),
      t('MES Suite APP (wide tile)', 'C:\\Tools\\mes.exe', { pos_id: '2', icon: '@vs:docker', wide: true, color: '#b53030', _cat: 'Programs', _sub: 'Scripts' }),
      t('Inverted', 'https://google.pt', { pos_id: '3', icon: '🌐', invert: true, _cat: 'Programs', _sub: 'Scripts' }),
      t('Custom colours', '/tmp/x.json', { pos_id: '4', icon: '@lx:folder-music', btn_color: '#2a2f45', text_color: '#ffd166', icon_color: '#ff7f50', color: '#06d6a0', _cat: 'Programs', _sub: 'Scripts' }),
      t('Symbol (MDL2)', '/tmp/s', { pos_id: '5', icon: '\uE713', icon_mode: 'icon', _cat: 'Programs', _sub: 'Scripts' }),
      t('Text only', '/tmp/t.txt', { pos_id: '6', icon: '😀', icon_mode: 'text', _cat: 'Programs', _sub: 'Scripts' }),
    ] },
  };
  fs.writeFileSync(path.join(dir, 'RA7.json'), JSON.stringify(ra7, null, 4));
  fs.writeFileSync(path.join(dir, 'Outros.json'), JSON.stringify({ Misc: { '': [t('Notes', '/tmp/notes.md', { icon: '@vsauto' })] } }, null, 4));
  fs.writeFileSync(path.join(dir, 'app_config.json'), JSON.stringify({
    configs_list: [{ name: 'RA7', path: path.join(dir, 'RA7.json') }, { name: 'Outros', path: path.join(dir, 'Outros.json') }],
    settings: { font_size: 13, text_anchor: 'center', topic_color: '#3a7ebf', topic_font: 'bold', btn_columns: 3, btn_square: true, btn_height: 72, theme_mode: 'dark', layout_version: 2, subtopic_color: '', subtopic_font: 'italic' },
    window_state: { w: 450, h: 760, x: 400, y: 20 },
  }, null, 4));
}
