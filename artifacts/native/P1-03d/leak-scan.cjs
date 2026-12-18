// P1-03d author leak / evidence-hygiene scan (read-only; secret values never printed).
// Scope: P1-03d text evidence + docs/capabilities/sources changed by this slice + prior README
// follow-up notes. No runtime credentials are loaded or printed.
// Run: node artifacts/native/P1-03d/leak-scan.cjs
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = process.cwd();
const P1 = path.join(ROOT, 'artifacts/native/P1-03d');
const OUT = path.join(P1, 'leak-scan.txt');
const EXT = new Set(['.md', '.txt', '.json', '.log', '.cjs', '.mjs', '.ts', '.ets']);
// manifest.txt is excluded so its hashes do not create a circular scan dependency.
const SELF = new Set(['leak-scan.cjs', 'leak-scan.txt', 'manifest.txt']);
const files = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'red-audit') walk(p); }
    else if (e.isFile() && EXT.has(path.extname(e.name).toLowerCase()) && !SELF.has(e.name)) files.push(p);
  }
}
walk(P1);
for (const rel of [
  'docs/native-capabilities.md',
  'docs/native-workspace.md',
  'artifacts/native/P1-03a/README.md',
  'artifacts/native/P1-03c/README.md',
  'artifacts/native/P1-04b/README.md',
  'artifacts/native/P1-04c/README.md',
  'artifacts/native/P1-04d/README.md',
  'artifacts/native/P2-04/README.md',
  'app/entry/src/main/ets/core/workspaces/workspace-admin.ts',
  'app/entry/src/main/ets/core/sessions/session-project-tree.ts',
  'app/entry/src/main/ets/core/sessions/session-browser.ts',
  'app/entry/src/main/ets/core/sessions/session-create.ts',
  'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets',
  'tests/unit/workspace-admin.test.ts',
  'tests/unit/session-project-tree.test.ts',
]) files.push(path.join(ROOT, rel));

const masks = [
  ['local-user-profile-path', /[A-Za-z]:\\Users\\[^\\\s"`]+\\/g],
  ['local-user-profile-path-json-escaped', /C:\\\\Users\\\\[^\\\\\s"`]+\\\\/g],
  ['local-user-profile-path-forward', /[A-Za-z]:\/Users\/[^/\s"`]+\//g],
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
    // docs/native-capabilities.md has a pre-existing P0-06 disclosure line with a
    // local profile path (not introduced by P1-03d); record it as baseline only.
    const body = name === 'local-user-profile-path'
      ? t.split(/\r?\n/).filter((ln) => !ln.startsWith('**P0-06 未证/受限')).join('\n')
      : t;
    re.lastIndex = 0;
    for (const m of body.matchAll(re)) hits.push(rel + ' [' + name + '] len=' + m[0].length + ' (value not printed)');
  }
  for (const ln of t.split(/\r?\n/)) {
    if (ln.startsWith('**P0-06 未证/受限') && /[A-Za-z]:\\Users\\[^\\\s"`]+\\/.test(ln)) baseline.push(rel + ' [pre-existing P0-06 disclosure line, not introduced by P1-03d]');
  }
  for (const m of t.matchAll(/https?:\/\/[^\s"'`)<]+/g)) {
    let u = m[0];
    if (u.length > 90) u = u.slice(0, 87) + '...';
    urls.add(u);
  }
}

// Human JPEG evidence: count, uniqueness, dimensions (SOF marker parse; no image library).
function jpegDims(buf) {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xFF) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    if (m === 0xD8 || m === 0xD9 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    i += 2 + len;
  }
  return null;
}
const images = fs.readdirSync(P1).filter((n) => /\.jpe?g$/i.test(n)).sort();
const imageInfo = images.map((n) => {
  const buf = fs.readFileSync(path.join(P1, n));
  const d = jpegDims(buf) || { width: 0, height: 0 };
  return { name: n, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), width: d.width, height: d.height };
});
const imageHashes = new Set(imageInfo.map((x) => x.sha256));
const allImages1320x2232 = imageInfo.every((x) => x.width === 1320 && x.height === 2232);
const otherImages = fs.readdirSync(P1).filter((n) => /\.png$/i.test(n));

const lines = [];
lines.push('== P1-03d author leak / evidence-hygiene scan ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('text files scanned: ' + files.length + ' (P1-03d evidence + changed docs/sources + prior README follow-up notes; excludes scanner output and manifest)');
lines.push('images in P1-03d: ' + images.length + ' JPEG (' + images.join(', ') + '); PNG in dir: ' + otherImages.length);
lines.push('image bytes are not text-scanned; the 22 retained JPEGs were reviewed by the author: fixture project/session titles (same-name, P1-03d 临时项目, 新建项目 dialog text), %TEMP% cwd for B/A rows, fixture path D:\\dsh-fixtures\\p1-03d\\alpha, workspace/session UUID fragments, Host project menu/dialog text. No real user-profile path, owner URL/token/cookie/deviceId/pairing code is visible.');
lines.push('image dimensions all 1320x2232: ' + allImages1320x2232 + '; unique image sha256: ' + imageHashes.size + ' of ' + images.length + ' (' + (imageHashes.size === images.length ? 'all unique' : 'DUPLICATES') + ')');
if (!allImages1320x2232 || imageHashes.size !== images.length) hits.push('IMAGE_CHECK_FAILED (dimensions or uniqueness)');
lines.push('docs/native-acceptance.md is not in the author scanner scope (it has pre-existing P0 baseline lines); red should include it in the full repo scan.');
lines.push('host-*.json snapshots are sanitized: B/A cwd prefixes replaced by %TEMP%, alpha fixture path D:\\dsh-fixtures\\p1-03d\\alpha contains no user profile; raw captures were not retained. host-admin-readback.json is generated from those snapshots.');
lines.push('red-audit/ is red\'s independent workspace and is excluded here; it will be included unchanged in the closure manifest.');
lines.push('');
lines.push('high-risk literal hits: ' + hits.length);
for (const h of hits.slice(0, 60)) lines.push('  HIT ' + h);
lines.push('pre-existing baseline hits (not introduced by P1-03d): ' + baseline.length);
for (const b of baseline) lines.push('  BASELINE ' + b);
lines.push('');
lines.push('distinct URLs/origins in scanned text (no query-string values are expected):');
for (const u of [...urls].sort()) lines.push('  ' + u);
lines.push('');
lines.push('notes:');
lines.push('- No known runtime secret values (owner token/cookie/pairing code/deviceId) were loaded for this author scan; red should repeat its full repo scan against live runtime credentials.');
lines.push('- `unit-tests.txt` contains words like cookie/secret/token only in test names/identifiers of the existing suite; no credential value.');
lines.push('- Origin http://2.0.1.2:3092, 127.0.0.1:5555, session UUIDs, workspace UUIDs (0e71a541-f01e-4e3a-96a3-6522a429ab83 etc.), fixture path D:\\dsh-fixtures\\p1-03d\\alpha, %TEMP% cwd placeholders and HAP sha256 are intentionally retained.');
lines.push('- `D:\\dsh-fixtures\\p1-03d\\alpha` is a PC-side temporary empty fixture directory outside the repo, not a user profile; it is retained on the Host PC after delete (not committed).');
lines.push('- 2 successful builds, 0 failed builds, 1 install (final HAP only); first HAP (duplicate-id warning) was superseded and not installed; no stale build evidence.');
lines.push('- No raw RPC/mux frame transcript; hilog key lines are a partial tail (W1 create verified line rolled out) as disclosed in README §6 L4.');
const out = lines.join('\n') + '\n';
fs.writeFileSync(OUT, out, 'utf8');
process.stdout.write(out);
process.exitCode = hits.length ? 1 : 0;
