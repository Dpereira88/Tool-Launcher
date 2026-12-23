import fs from 'fs'; import path from 'path';
import { launch, shot } from './lib.mjs';
const seed = (dir) => {
  const t = (name, extra = {}) => ({ name, path: 'https://example.com', pos_id: '1', color: '#3a7ebf', icon: '🌐', icon_mode: 'both', ...extra });
  const tools = [
    t('T&R - Radar Gen7 Platform (RAVII)', { pos_id: '1' }),
    t('T&R - Radar Gen7\nPlatform (RAVII)', { pos_id: '2' }),
    t('T&R - Radar Gen7\nPlatform (RAVII)', { pos_id: '3', wide: true }),
    t('T&R - Radar Gen7 Platform (RAVII)', { pos_id: '4', wide: true }),
    t('Two\nLines\nThree', { pos_id: '5', icon_mode: 'text' }),
  ];
  fs.writeFileSync(path.join(dir, 'N.json'), JSON.stringify({ Names: { '': tools } }));
  fs.writeFileSync(path.join(dir, 'app_config.json'), JSON.stringify({ configs_list: [{ name: 'N', path: path.join(dir, 'N.json') }], settings: { btn_columns: 2, btn_height: 80, btn_square: false } }));
};
const { app, page, dir, logs } = await launch({}, seed);
await page.waitForSelector('.tile'); await page.waitForTimeout(800);
await shot(page, '17_multiline');
const texts = await page.locator('.tile-name').evaluateAll((els) => els.map((e) => ({ t: e.textContent.replace(/\n/g, '⏎'), h: Math.round(e.getBoundingClientRect().height), ws: getComputedStyle(e).whiteSpace })));
console.log(JSON.stringify(texts));
// search ignores the line break
await page.fill('.searchbar input', 'gen7 platform'); await page.waitForTimeout(300);
console.log('search "gen7 platform" ->', await page.locator('.tile').count(), 'tiles (4 expected)'); await page.fill('.searchbar input', '');
// typing Enter in the editor creates a line break, and it is saved
await page.click('button[aria-label="Add tool"]'); await page.waitForTimeout(400);
const ta = page.locator('.fld:has-text("Tool Name") textarea');
await ta.click(); await ta.type('Line one'); await page.keyboard.press('Enter'); await ta.type('Line two');
await page.fill('textarea.path', 'https://x.y'); await page.waitForTimeout(300); await shot(page, '18_editor_newline');
console.log('live preview text:', JSON.stringify(await page.locator('.preview-holder .tile-name').textContent()));
await page.click('button:has-text("Save & Close")'); await page.waitForTimeout(500);
const saved = JSON.parse(fs.readFileSync(dir + '/N.json', 'utf8'));
console.log('saved name:', JSON.stringify(Object.values(saved).flatMap((c) => c['']).map((t) => t.name).filter((n) => n.startsWith('Line'))));
console.log('errors:', logs.filter((l) => /error/i.test(l)));
await app.close();
