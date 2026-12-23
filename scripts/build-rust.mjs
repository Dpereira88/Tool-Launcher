// Builds the Rust edition: React UI -> rust/dist (embedded in the exe) -> rust/target/.../ToolLauncher.exe
//   node scripts/build-rust.mjs                          native build (run on Windows with Rust installed)
//   node scripts/build-rust.mjs x86_64-pc-windows-gnu    cross build from Linux/macOS (needs cargo-zigbuild + zig)
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const run = (c) => execSync(c, { stdio: 'inherit' });
run('npx vite build');
fs.rmSync('rust/dist', { recursive: true, force: true });
fs.cpSync('dist', 'rust/dist', { recursive: true });
const target = process.argv[2];
run(`cargo ${target ? 'zigbuild' : 'build'} --release --manifest-path rust/Cargo.toml${target ? ' --target ' + target : ''}`);
console.log('\nDone. Copy tool-launcher.exe (rename to ToolLauncher.exe) together with WebView2Loader.dll.');
