import fs from 'fs';
import { launch, shot } from './lib.mjs';
import { seedOld } from './seed.mjs';
let { app, page, dir, logs } = await launch({}, seedOld);
const rd = (f) => JSON.parse(fs.readFileSync(dir + '/' + f, 'utf8'));
const order = (cat) => rd('RA7.json')[cat][''].map((t) => t.name + '#' + t.pos_id);
await page.waitForSelector('.tile', { timeout: 15000 }); await page.waitForTimeout(800);
// ── drag & drop reorder inside a category ──
console.log('GENERAL before:', order('GENERAL'));
await page.dragAndDrop('.tile:has-text("Config XML")', '.tile:has-text("GEN7"):not(:has-text("SFP"))', { steps: 8 }); await page.waitForTimeout(500);
console.log('GENERAL after drag:', order('GENERAL'));
// ── context menu ──
await page.click('.tile:has-text("GEN7 SFP")', { button: 'right' }); await page.waitForTimeout(400); await shot(page, '13_context_menu');
console.log('menu items:', await page.locator('.ctx-item').allTextContents());
await page.click('.ctx-item:has-text("Duplicate")'); await page.waitForTimeout(500);
console.log('after duplicate, tiles named GEN7 SFP*:', await page.locator('.tile:has-text("GEN7 SFP")').count());
// ── collapse a category + search ──
await page.click('.topic:has-text("PROGRAMS")'); await page.waitForTimeout(300);
console.log('tiles after collapsing PROGRAMS:', await page.locator('.tile').count());
await page.click('.topic:has-text("PROGRAMS")');
await page.fill('.searchbar input', 'inv'); await page.waitForTimeout(300);
console.log('search "inv":', await page.locator('.tile-name').allTextContents()); await page.fill('.searchbar input', '');
// ── config switch ──
await page.selectOption('.cfg-select', 'Outros'); await page.waitForTimeout(500);
console.log('Outros tiles:', await page.locator('.tile-name').allTextContents());
await page.selectOption('.cfg-select', 'RA7'); await page.waitForTimeout(400);
// ── categories: custom order, move, rename, merge ──
await page.click('button[aria-label="Settings"]'); await page.waitForTimeout(500);
const sb = page.locator('.sb-body');
await sb.locator('.row:has-text("Custom order") .switch').scrollIntoViewIfNeeded();
await sb.locator('.row:has-text("Custom order") .switch').click(); await page.waitForTimeout(300);
await sb.locator('.cfg-row:has-text("Programs") button[aria-label="Move up"]').click(); await page.waitForTimeout(400);
console.log('topics after move up:', await page.locator('.topic').allTextContents());
page.once('dialog', () => {});
await sb.locator('.cfg-row:has-text("Programs") button[aria-label="Rename / merge"]').click(); await page.waitForTimeout(300);
await page.fill('.dialog input', 'Apps'); await page.click('.dialog .btn.primary'); await page.waitForTimeout(500);
console.log('topics after rename Programs->Apps:', await page.locator('.topic').allTextContents(), '| file cats:', Object.keys(rd('RA7.json')));
await sb.locator('.cfg-row:has-text("Apps") button[aria-label="Rename / merge"]').click(); await page.waitForTimeout(300);
await page.fill('.dialog input', 'GENERAL'); await page.click('.dialog .btn.primary'); await page.waitForTimeout(300);
console.log('merge dialog:', (await page.locator('.dialog-msg').textContent()).replace(/\n/g, ' | '));
await shot(page, '14_merge_dialog');
await page.click('.dialog .btn.primary'); await page.waitForTimeout(500);
console.log('after merge cats:', Object.keys(rd('RA7.json')), '| GENERAL pos ids:', order('GENERAL').map((x) => x.split('#')[1]).join(','));
await shot(page, '15_categories');
// ── settings persistence: change columns, scroll speed ──
await sb.locator('.row:has-text("Columns per row") input').fill('2'); await sb.locator('.row:has-text("Scroll speed") input').fill('4'); await page.waitForTimeout(600);
console.log('cols/speed saved:', rd('app_config.json').settings.btn_columns, rd('app_config.json').settings.scroll_speed, '| order saved:', JSON.stringify(rd('app_config.json').settings.category_order));
await app.close();
// ── restart: everything restored ──
({ app, page, logs } = await (async () => { const { _electron: e } = await import('playwright-core'); const a = await e.launch({ args: ['--no-sandbox', '--disable-gpu', '.'], env: { ...process.env, TOOL_LAUNCHER_DATA_DIR: dir } }); const p = await a.firstWindow(); const l = []; p.on('console', (m) => l.push(m.text())); p.on('pageerror', (er) => l.push('ERR ' + er.message)); return { app: a, page: p, logs: l }; })());
await page.waitForSelector('.tile'); await page.waitForTimeout(800);
const b = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
console.log('after restart: columns =', await page.evaluate(() => getComputedStyle(document.querySelector('.grid')).gridTemplateColumns.split(' ').length), '| window', b.width, 'x', b.height, '| topics:', await page.locator('.topic').allTextContents());
// ── wheel speed ──
await page.setViewportSize?.({ width: 450, height: 400 });
const sp = async () => { await page.evaluate(() => { document.querySelector('.scroller').scrollTop = 0; }); await page.mouse.move(200, 300); await page.mouse.wheel(0, 100); await page.waitForTimeout(150); return page.evaluate(() => document.querySelector('.scroller').scrollTop); };
console.log('scrollTop after one 100px wheel notch at speed 4:', await sp());
// ── power / lock on non-Windows -> message dialog ──
await page.click('.pill:has-text("Lock")'); await page.waitForTimeout(400);
console.log('lock dialog:', (await page.locator('.dialog-msg').textContent()));
await page.click('.dialog .btn.primary');
console.log('logs:', logs.filter((l) => /ERR|error/i.test(l)));
await app.close();
