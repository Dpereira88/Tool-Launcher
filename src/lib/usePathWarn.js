import { useEffect, useState } from 'react';
import { cleanPath } from './util.js';

// Is the program / file / folder / network path behind a button available on THIS pc?
// Re-checked every minute (a USB drive or VPN can come and go). Only the Windows host can check; elsewhere nothing is flagged.
const cache = new Map(); // path -> { t, r }
async function check(p) {
  const hit = cache.get(p);
  if (hit && Date.now() - hit.t < 30000) return hit.r;
  const r = (await window.api.pathCheck?.(p)) || { ok: true };
  cache.set(p, { t: Date.now(), r });
  return r;
}

export function usePathWarn(items) {
  const [warn, setWarn] = useState({});
  const sig = items.filter((t) => t.kind !== 'note' && t.kind !== 'timer').map((t) => t._id + '|' + (t.path || '') + '|' + (t.extra || '')).join('\n');
  useEffect(() => {
    if (!window.api.pathCheck) return undefined;
    let alive = true;
    const run = async () => {
      const out = {};
      await Promise.all(items.map(async (t) => {
        if (t.kind === 'note' || t.kind === 'timer') return;
        const list = [t.path, ...String(t.extra || '').split(/\r?\n/)].map(cleanPath).filter(Boolean);
        const bad = [];
        await Promise.all(list.map(async (p) => { const r = await check(p); if (!r.ok) bad.push({ p, reason: r.reason }); }));
        if (bad.length) out[t._id] = bad;
      }));
      if (alive) setWarn((prev) => (JSON.stringify(prev) === JSON.stringify(out) ? prev : out));
    };
    run();
    const iv = setInterval(run, 60000);
    return () => { alive = false; clearInterval(iv); };
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  return warn;
}

export const warnText = (bad) => (bad || []).map((b) => (b.reason === 'unreachable' ? 'Not reachable (network / drive offline): ' : 'Not found on this PC: ') + b.p).join('\n');
