import { _electron as electron } from 'playwright-core';
import fs from 'fs'; import os from 'os'; import path from 'path';
export async function launch(extraEnv = {}, seed = null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-'));
  if (seed) seed(dir);
  const app = await electron.launch({ args: ['--no-sandbox', '--disable-gpu', '.'], cwd: path.resolve('.'), env: { ...process.env, TOOL_LAUNCHER_DATA_DIR: dir, ...extraEnv } });
  const page = await app.firstWindow();
  const logs = [];
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await page.waitForLoadState('domcontentloaded');
  return { app, page, dir, logs };
}
export const shot = (page, name) => page.screenshot({ path: `test/out/${name}.png` });
fs.mkdirSync('test/out', { recursive: true });
