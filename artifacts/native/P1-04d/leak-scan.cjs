// P1-04d author leak / evidence-hygiene scan (read-only; secret values never printed).
// Scope: P1-04d text evidence + docs/sources changed by this slice. No runtime
// credentials are loaded or printed. Run: node artifacts/native/P1-04d/leak-scan.cjs
const fs = require('fs');
const path = require('path');
const ROOT = process.cwd();
const P1 = path.join(ROOT, 'artifacts/native/P1-04d');
const OUT = path.join(P1, 'leak-scan.txt');
const EXT = new Set(['.md', '.txt', '.json', '.log', '.cjs', '.mjs', '.ts', '.ets']);
// manifest.txt is excluded so its hashes of README/leak-scan do not create a
// circular scan dependency; manifest itself carries no secrets.
const SELF = new Set(['leak-scan.cjs', 'leak-scan.txt', 'manifest.txt']);
const files = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    // red-audit is red's independent workspace (covered by red's full-repo
    // scan and listed in the closure manifest, but not part of this author
    // scanner's text scope).
    if (e.isDirectory()) { if (e.name !== 'red-audit') walk(p); }
    else if (e.isFile() && EXT.has(path.extname(e.name).toLowerCase()) && !SELF.has(e.name)) files.push(p);
  }
}
walk(P1);
for (const rel of [
  'docs/native-capabilities.md',
  'docs/native-workspace.md',
  'artifacts/native/P2-04/README.md',
  'artifacts/native/P1-03a/README.md',
  'artifacts/native/P1-04b/README.md',
  'artifacts/native/P1-04c/README.md',
  'app/entry/src/main/ets/core/sessions/session-archive.ts',
  'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets',
  'tests/unit/session-archive.test.ts',
]) files.push(path.join(ROOT, rel));

const masks = [
  ['local-user-profile-path', /[A-Za-z]:\\Users\\[^\\\s"`]+\\/g],
  ['local-user-profile-path-json-escaped', /C:\\\\Users\\\\[^\\\\\s"`]+\\\\/g],
  ['appdata-path', /AppData\\Local\\/g],
  ['sk-key', /\bsk-[A-Za-z0-9_-]{16,}/g],
  ['bearer-token', /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}/g],
  ['cookie-value-literal', /(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g],
  ['cookie-header-value', /Cookie:\s*[A-Za-z0-9_=-]{12,}/gi],
  ['query-token-literal', /[?&]token=[A-Za-z0-9._~-]{12,}/g],
  ['pairing-code-assigned', /pairing[_-]?code\s*[:=]\s*['"]?[A-Za-z0-9]{4,}/gi],
  ['api-key-assigned', /(?:api[_-]?key|NP_API_KEY)\s*[:=]\s*['"]?[A-Za-z0-9._-]{16,}/gi],
  ['owner-url-literal', /owner[-_]?url\s*[:=]\s*['"]?https?:\/\/\S+/gi],
  ['literal-owner-url-with-token', /https?:\/\/[^\s"'`)]+[?&](?:token|code)=[A-Za-z0-9._~-]{8,}/gi],
  ['device-id-assigned', /device[-_]?id\s*[:=]\s*['"]?[A-Za-z0-9-]{16,}/gi],
];
const hits = [];
const baseline = [];
const urls = new Set();
for (const f of files) {
  let t;
  try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  const rel = path.relative(ROOT, f).replace(/\\/g, '/');
  for (const [name, re] of masks) {
    // docs/native-capabilities.md line with the pre-existing P0-06 disclosure
    // (already present before this slice) is not introduced by P1-04d.
    const body = name === 'local-user-profile-path'
      ? t.split(/\r?\n/).filter((ln) => !ln.startsWith('**P0-06 未证/受限')).join('\n')
      : t;
    re.lastIndex = 0;
    for (const m of body.matchAll(re)) hits.push(rel + ' [' + name + '] len=' + m[0].length + ' (value not printed)');
  }
  for (const ln of t.split(/\r?\n/)) {
    if (ln.startsWith('**P0-06 未证/受限') && /[A-Za-z]:\\Users\\[^\\\s"`]+\\/.test(ln)) baseline.push(rel + ' [pre-existing P0-06 disclosure line, not introduced by P1-04d]');
  }
  for (const m of t.matchAll(/https?:\/\/[^\s"'`)<]+/g)) {
    let u = m[0];
    if (u.length > 90) u = u.slice(0, 87) + '...';
    urls.add(u);
  }
}
const images = fs.readdirSync(P1).filter((n) => /\.(jpe?g|png)$/i.test(n));
const lines = [];
lines.push('== P1-04d author leak / evidence-hygiene scan ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('text files scanned: ' + files.length + ' (P1-04d evidence + changed docs/sources; excludes scanner output and manifest)');
lines.push('images in P1-04d: ' + images.length + ' (' + images.sort().join(', ') + ')');
lines.push('image bytes are not text-scanned; all 13 retained screenshots were manually reviewed: only fixture session titles/paths, session UUIDs, the seeded %TEMP% cwd, the archived target row, localhost/2.0.1.2 origin, and the final HAP build/test facts are shown.');
lines.push('docs/native-acceptance.md is not in the author scanner scope (it has pre-existing P0 baseline lines); red should include it in the full repo scan.');
lines.push('');
lines.push('high-risk literal hits: ' + hits.length);
for (const h of hits.slice(0, 60)) lines.push('  HIT ' + h);
lines.push('pre-existing baseline hits (not introduced by P1-04d): ' + baseline.length);
for (const b of baseline) lines.push('  BASELINE ' + b);
lines.push('');
lines.push('distinct URLs/origins in scanned text (no query-string values are expected):');
for (const u of [...urls].sort()) lines.push('  ' + u);
lines.push('');
lines.push('notes:');
lines.push('- No known runtime secret values (owner token/cookie/pairing code/deviceId) were loaded for this author scan; red should repeat its full repo scan against live runtime credentials.');
lines.push('- `unit-tests.txt` contains the words "cookie"/"secret"/"token" only in test names/identifiers; no credential value.');
lines.push('- Origin http://2.0.1.2:3092, session UUIDs, request rpcIds and HAP sha256 are intentionally retained.');
lines.push('- `host-list-before.json`, `host-list-archived.json` and `host-list-after.json` are sanitized copies (23 rows each): all cwd prefixes were replaced with %TEMP%; the raw captures containing the local user path are not retained. This scanner cannot prove absence of secrets in image bytes; red should byte-scan images and the full repo.');
lines.push('- Two P1-04d candidate HAPs were built; the first d3ee0b07... was rejected on first launch (workspace/follow args double-wrap) before any write and no screenshot/dump was retained; only the final HAP 98d7a7ba... has evidence. P1-03a / P2-04 / P1-04b / P1-04c historical evidence remains frozen and is not in this scanner directory (their README later-status lines are included above).');
const out = lines.join('\n') + '\n';
fs.writeFileSync(OUT, out, 'utf8');
process.stdout.write(out);
process.exitCode = hits.length ? 1 : 0;
