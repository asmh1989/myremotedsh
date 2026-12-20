// OPEN-54 performance follow-up benchmark: repeated unmatched emphasis openers.
//   node bench-open54.mjs before.txt [path-to-markdown-module.ts]
// Default module is the repo markdown.ts. Pure functions only, no device/network.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import fs from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));
const modulePath = process.argv[3]
  ? path.resolve(process.argv[3])
  : path.join(here, '..', '..', '..', '..', 'app', 'entry', 'src', 'main', 'ets', 'core', 'markdown', 'markdown.ts');
const mod = await import(pathToFileURL(modulePath).href);
const lines = [];
lines.push('== OPEN-54 v2 unmatched-opener benchmark ==');
lines.push('module: ' + modulePath);
lines.push('source pattern: "*.ts ".repeat(n)  (no valid closer; streaming parse path uses parseInline(text, true))');
lines.push('columns: n tokens | chars | rounds | median ms | min ms | styled spans | text preserved');
for (const n of [2000, 4000, 8000, 16000]) {
  const src = '*.ts '.repeat(n);
  const rounds = n <= 4000 ? 3 : (n <= 8000 ? 2 : 1);
  let spans = mod.parseInline(src, true);
  let styled = spans.filter((s) => s.bold || s.italic || s.strike).length;
  let textOk = spans.map((s) => s.text).join('') === src;
  const times = [];
  for (let k = 0; k < rounds; k++) {
    const t0 = performance.now();
    spans = mod.parseInline(src, true);
    times.push(performance.now() - t0);
    if (spans.map((s) => s.text).join('') !== src || spans.some((s) => s.bold || s.italic || s.strike)) {
      textOk = false;
    }
  }
  times.sort((a, b) => a - b);
  lines.push(`${n} | ${src.length} | ${rounds} | ${times[Math.floor(times.length / 2)].toFixed(3)} | ${times[0].toFixed(3)} | ${styled} | ${textOk}`);
}
const out = lines.join('\n') + '\n';
const target = process.argv[2];
if (target) {
  fs.writeFileSync(path.resolve(here, target), out, 'utf8');
} else {
  process.stdout.write(out);
}
