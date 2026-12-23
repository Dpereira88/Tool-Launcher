import fs from 'fs'; import path from 'path';
import { launch, shot } from '../lib.mjs';
import { seedOld } from '../seed.mjs';
const rs = fs.readFileSync('rust/src/main.rs', 'utf8');
const bridge = /BRIDGE_JS: &str = r#"([\s\S]*?)"#;/.exec(rs)[1];
const preload = path.resolve('test/rust-bridge/preload.generated.cjs');
fs.writeFileSync(preload, fs.readFileSync('test/rust-bridge/preload.template.cjs', 'utf8').replace('__BRIDGE_JS__', JSON.stringify(bridge)));
const { app, page, dir, logs } = await launch({ TL_TEST_PRELOAD: preload }, seedOld);
await page.waitForSelector('.tile', { timeout: 15000 }); await page.waitForTimeout(800);
console.log('bridge present:', await page.evaluate(() => typeof window.api.init + '/' + typeof window.ipc.postMessage + '/' + typeof window.__tlResolve));
console.log('tiles via Rust bridge:', await page.locator('.tile').count(), '| topics:', await page.locator('.topic').allTextContents());
// round trips of different commands
const r = await page.evaluate(async () => ({
  info: await window.api.pathInfo('/tmp'), noInfo: await window.api.pathInfo(''), startup: await window.api.getStartup(),
  read: (await window.api.readConfig('/nope.json')).notFound, lock: (await window.api.lock()).ok, theme: typeof (await window.api.setTheme('dark')),
  bad: await window.api.nonexistent?.().catch((e) => 'x'),
}));
console.log('round trips:', JSON.stringify(r));
// editor + save through the bridge
await page.click('button[aria-label="Add tool"]'); await page.waitForTimeout(400);
await page.fill('.combo input', 'Bridge'); await page.fill('.fld:has-text("Tool Name") textarea', 'Via bridge'); await page.fill('textarea.path', 'https://example.com');
await page.click('button:has-text("Save & Close")'); await page.waitForTimeout(500);
const saved = JSON.parse(fs.readFileSync(dir + '/RA7.json', 'utf8'));
console.log('saved through bridge:', JSON.stringify(saved.Bridge?.[''].map((t) => t.name + '=' + t.path)));
await page.click('button[aria-label="Settings"]'); await page.waitForTimeout(400); await page.click('button[title="Light"]'); await page.waitForTimeout(400);
console.log('theme after click:', await page.evaluate(() => document.documentElement.dataset.theme), '| saved mode:', JSON.parse(fs.readFileSync(dir + '/app_config.json', 'utf8')).settings.theme_mode);
console.log('errors:', logs.filter((l) => /error/i.test(l)));
await app.close();
