import fs from 'fs'; import path from 'path';
import { launch, shot } from './lib.mjs';
// many tools -> real scrolling; check the wheel multiplier
const seed = (dir) => {
  const tools = Array.from({ length: 60 }, (_, i) => ({ name: 'Tool ' + (i + 1), path: '/tmp/t' + i + '.py', pos_id: String(i + 1), icon: '@vsauto', icon_mode: 'both', color: '#3a7ebf' }));
  fs.writeFileSync(path.join(dir, 'Big.json'), JSON.stringify({ Many: { '': tools } }));
  fs.writeFileSync(path.join(dir, 'app_config.json'), JSON.stringify({ configs_list: [{ name: 'Big', path: path.join(dir, 'Big.json') }], settings: { btn_columns: 2, scroll_speed: 1 } }));
};
const { app, page, dir, logs } = await launch({}, seed);
await page.waitForSelector('.tile'); await page.waitForTimeout(800);
const notch = async () => { await page.evaluate(() => { document.querySelector('.scroller').scrollTop = 0; }); await page.mouse.move(200, 300); await page.mouse.wheel(0, 100); await page.waitForTimeout(200); return page.evaluate(() => document.querySelector('.scroller').scrollTop); };
console.log('speed 1 ->', await notch(), 'px per notch');
await page.click('button[aria-label="Settings"]'); await page.waitForTimeout(400);
await page.locator('.row:has-text("Scroll speed") input').fill('3'); await page.waitForTimeout(300);
await page.mouse.move(500, 300);
const notch2 = async () => { await page.evaluate(() => { document.querySelector('.scroller').scrollTop = 0; }); await page.mouse.move(520, 300); await page.mouse.wheel(0, 100); await page.waitForTimeout(200); return page.evaluate(() => document.querySelector('.scroller').scrollTop); };
console.log('speed 3 ->', await notch2(), 'px per notch');
await page.locator('.row:has-text("Scroll speed") input').fill('0.5'); await page.waitForTimeout(300);
console.log('speed 0.5 ->', await notch2(), 'px per notch');
// duplicate ordering
await page.click('button[aria-label="Settings"]');
await page.click('.tile:has-text("Tool 3")', { button: 'right' }); await page.click('.ctx-item:has-text("Duplicate")'); await page.waitForTimeout(400);
const names = JSON.parse(fs.readFileSync(dir + '/Big.json', 'utf8')).Many[''].slice(0, 6).map((t) => t.name + '#' + t.pos_id);
console.log('after duplicating Tool 3:', names);
await shot(page, '16_many_tools');
console.log('logs:', logs.filter((l) => /ERR|rror/.test(l)));
await app.close();
