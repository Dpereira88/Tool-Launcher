// Rust bridge script + React: the Settings "Save position & size" button (command saveWindowState)
import fs from 'fs'; import path from 'path'; import os from 'os';
import { _electron as electron } from 'playwright-core';
const rs = fs.readFileSync('rust/src/main.rs', 'utf8');
const bridge = /BRIDGE_JS: &str = r#"([\s\S]*?)"#;/.exec(rs)[1];
const preload = path.resolve('test/rust-bridge/preload.generated.cjs');
fs.writeFileSync(preload, fs.readFileSync('test/rust-bridge/preload.template.cjs', 'utf8').replace('__BRIDGE_JS__', JSON.stringify(bridge)));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-rb-'));
fs.writeFileSync(path.join(dir, 'T.json'), JSON.stringify({ A: { '': [{ name: 'One', path: '/tmp/one', pos_id: '1' }] } }));
fs.writeFileSync(path.join(dir, 'app_config.json'), JSON.stringify({ configs_list: [{ name: 'T', path: path.join(dir, 'T.json') }], settings: {} }));
const app = await electron.launch({ args: ['--no-sandbox', '--disable-gpu', '.'], env: { ...process.env, TOOL_LAUNCHER_DATA_DIR: dir, TOOL_LAUNCHER_PCNAME: 'RUST-PC', TL_TEST_PRELOAD: preload } });
const page = await app.firstWindow(); await page.waitForSelector('.tile'); await page.waitForTimeout(600);
await page.click('button[aria-label="Settings"]'); await page.waitForTimeout(500);
console.log('PC name through the Rust bridge:', await page.locator('.win-box .pc').textContent());
await page.click('button:has-text("Save position")'); await page.waitForTimeout(600);
const cfg = JSON.parse(fs.readFileSync(dir + '/app_config.json', 'utf8'));
console.log('button result:', await page.locator('.win-saved').textContent(), '| file entry:', JSON.stringify(Object.keys(cfg.window_states || {})));
await app.close();
