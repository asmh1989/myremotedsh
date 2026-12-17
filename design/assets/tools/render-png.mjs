/**
 * Rasterize SVG sources to PNG with the local Microsoft Edge (headless).
 * Usage: node design/assets/tools/render-png.mjs [filterRegex]
 * If a filter is given, only jobs whose output path contains it are rendered.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.resolve(HERE, '..');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const filter = process.argv[2] ? new RegExp(process.argv[2]) : null;

/** width / height are CSS pixels of the SVG artboard; scale multiplies pixels. */
export const jobs = [
  { svg: 'app-icon/app-icon.svg', png: 'app-icon/app-icon-1024.png', width: 1024, height: 1024, scale: 1 },
  { svg: 'app-icon/app-icon-background.svg', png: 'app-icon/app-icon-background.png', width: 1024, height: 1024, scale: 1 },
  { svg: 'app-icon/app-icon-foreground.svg', png: 'app-icon/app-icon-foreground.png', width: 1024, height: 1024, scale: 1, transparent: true },
  { svg: 'app-icon/start-window-icon.svg', png: 'app-icon/start-window-icon.png', width: 256, height: 256, scale: 1, transparent: true },
  { svg: 'splash/splash-light.svg', png: 'splash/splash-light.png', width: 390, height: 844, scale: 3 },
  { svg: 'splash/splash-dark.svg', png: 'splash/splash-dark.png', width: 390, height: 844, scale: 3 },
  { svg: 'icons/icon-sheet-light.svg', png: 'icons/icon-sheet-light.png', width: 1048, height: 628, scale: 1 },
  { svg: 'icons/icon-sheet-dark.svg', png: 'icons/icon-sheet-dark.png', width: 1048, height: 628, scale: 1 },
  { svg: 'brand/brand-mark-light.svg', png: 'brand/brand-mark-light.png', width: 240, height: 240, scale: 2, transparent: true },
  { svg: 'brand/brand-mark-dark.svg', png: 'brand/brand-mark-dark.png', width: 240, height: 240, scale: 2, transparent: true },
  // Mockups (filled after build-mockups.mjs runs; missing files are skipped).
  { svg: 'mockups/home-light.svg', png: 'mockups/home-light.png', width: 390, height: 844, scale: 2 },
  { svg: 'mockups/home-dark.svg', png: 'mockups/home-dark.png', width: 390, height: 844, scale: 2 },
  { svg: 'mockups/waiting-light.svg', png: 'mockups/waiting-light.png', width: 390, height: 844, scale: 2 },
  { svg: 'mockups/waiting-dark.svg', png: 'mockups/waiting-dark.png', width: 390, height: 844, scale: 2 },
  { svg: 'mockups/approved-light.svg', png: 'mockups/approved-light.png', width: 390, height: 844, scale: 2 },
  { svg: 'mockups/approved-dark.svg', png: 'mockups/approved-dark.png', width: 390, height: 844, scale: 2 },
  { svg: 'mockups/home-recent-light.svg', png: 'mockups/home-recent-light.png', width: 390, height: 844, scale: 2 },
  { svg: 'mockups/session-light.svg', png: 'mockups/session-light.png', width: 390, height: 844, scale: 2 },
  { svg: 'mockups/settings-light.svg', png: 'mockups/settings-light.png', width: 390, height: 844, scale: 2 },
  { svg: 'mockups/settings-dark.svg', png: 'mockups/settings-dark.png', width: 390, height: 844, scale: 2 },
  { svg: 'mockups/expired-light.svg', png: 'mockups/expired-light.png', width: 390, height: 844, scale: 2 },
  { svg: 'backgrounds/bg-mesh-light.svg', png: 'backgrounds/bg-mesh-light.png', width: 390, height: 844, scale: 3 },
  { svg: 'backgrounds/bg-mesh-dark.svg', png: 'backgrounds/bg-mesh-dark.png', width: 390, height: 844, scale: 3 },
  { html: 'overview/key-screens-light.html', png: 'overview/key-screens-light.png', width: 1330, height: 1220, scale: 1.5 },
  { html: 'overview/key-screens-dark.html', png: 'overview/key-screens-dark.png', width: 1330, height: 1220, scale: 1.5 },
  { html: 'overview/secondary-screens-light.html', png: 'overview/secondary-screens-light.png', width: 1384, height: 1000, scale: 1.5 },
];

function render(job, index) {
  const rel = job.html || job.svg;
  const src = path.join(ASSETS, rel);
  const out = path.join(ASSETS, job.png);
  if (!fs.existsSync(src)) return { skipped: true };
  fs.mkdirSync(path.dirname(out), { recursive: true });
  try { fs.rmSync(out, { force: true }); } catch { /* ignore */ }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-edge-'));
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-sandbox',
    '--no-first-run', '--disable-extensions', '--disable-background-networking',
    `--user-data-dir=${profile}`,
    `--force-device-scale-factor=${job.scale || 1}`,
    `--window-size=${job.width},${job.height}`,
    `--virtual-time-budget=2500`,
    ...(job.transparent ? ['--default-background-color=00000000'] : []),
    `--screenshot=${out}`,
    pathToFileURL(src).href,
  ];
  const r = spawnSync(EDGE, args, { timeout: 45000, encoding: 'utf8' });
  // Edge may return from the launcher before the screenshot is flushed.
  const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  const deadline = Date.now() + 20000;
  let last = -1;
  let stable = 0;
  while (Date.now() < deadline) {
    if (fs.existsSync(out)) {
      const sz = fs.statSync(out).size;
      if (sz > 100 && sz === last) { stable++; if (stable >= 2) break; } else { stable = 0; }
      last = sz;
    }
    sleep(300);
  }
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 2 }); } catch { /* best effort */ }
  const ok = fs.existsSync(out) && fs.statSync(out).size > 100;
  return { skipped: false, ok, status: r.status, size: ok ? fs.statSync(out).size : 0 };
}

const selected = jobs.filter((j) => !filter || filter.test(j.png) || filter.test(j.svg || '') || filter.test(j.html || ''));
let done = 0;
let failed = 0;
for (let i = 0; i < selected.length; i++) {
  const j = selected[i];
  const r = render(j, i);
  if (r.skipped) { console.log(`- skip (missing source): ${j.svg || j.html}`); continue; }
  if (r.ok) { done++; console.log(`✓ ${j.png} (${Math.round(r.size / 1024)} KB)`); }
  else { failed++; console.log(`✗ ${j.png} status=${r.status}`); }
}
console.log(`\nrendered ${done}/${selected.length}${failed ? `, failed ${failed}` : ''}`);
if (failed) process.exitCode = 1;
