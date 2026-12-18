// P2-04c author leak / evidence-hygiene scan (read-only; secret values never printed).
// Scope: P2-04c text evidence + docs/capabilities/workspace + changed source/tests.
// Run: node artifacts/native/P2-04c/leak-scan.cjs
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = process.cwd();
const P2 = path.join(ROOT, 'artifacts/native/P2-04c');
const OUT = path.join(P2, 'leak-scan.txt');
const EXT = new Set(['.md', '.txt', '.json', '.cjs', '.mjs', '.ts', '.ets']);
const SELF = new Set(['leak-scan.cjs', 'leak-scan.txt', 'manifest.txt']);
const files = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'red-audit') walk(p); }
    else if (e.isFile() && EXT.has(path.extname(e.name).toLowerCase()) && !SELF.has(e.name)) files.push(p);
  }
}
walk(P2);
for (const rel of [
  'docs/native-capabilities.md',
  'docs/native-workspace.md',
  'app/entry/src/main/ets/core/composer/composer-model.ts',
  'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets',
  'tests/unit/composer-model.test.ts',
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
    let body = t;
    if (name === 'local-user-profile-path') {
      body = t.split(/\r?\n/).filter((ln) => !ln.startsWith('**P0-06 未证/受限')).join('\n');
    }
    re.lastIndex = 0;
    for (const m of body.matchAll(re)) hits.push(rel + ' [' + name + '] len=' + m[0].length + ' (value not printed)');
  }
  for (const ln of t.split(/\r?\n/)) {
    if (ln.startsWith('**P0-06 未证/受限') && /[A-Za-z]:\\Users\\[^\\\s"`]+\\/.test(ln)) baseline.push(rel + ' [pre-existing P0-06 disclosure line, not introduced by P2-04c]');
  }
  for (const m of t.matchAll(/https?:\/\/[^\s"'`)<]+/g)) {
    let u = m[0];
    if (u.length > 90) u = u.slice(0, 87) + '...';
    urls.add(u);
  }
}
function jpegDims(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xFF) { i += 1; continue; }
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
const images = fs.readdirSync(P2).filter((n) => /\.jpe?g$/i.test(n)).sort();
const xmls = fs.readdirSync(P2).filter((n) => /^ui-final-.*\.xml$/i.test(n)).sort();
const imageInfo = images.map((n) => {
  const buf = fs.readFileSync(path.join(P2, n));
  const d = jpegDims(buf) || { width: 0, height: 0 };
  return { name: n, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), width: d.width, height: d.height };
});
const imageHashes = new Set(imageInfo.map((x) => x.sha256));
const allImages1320x2232 = imageInfo.every((x) => x.width === 1320 && x.height === 2232);
const otherImages = fs.readdirSync(P2).filter((n) => /\.png$/i.test(n));
const numericMismatch = images.length !== 20 || xmls.length !== 20 || !allImages1320x2232 || imageHashes.size !== images.length;
if (numericMismatch) hits.push('IMAGE_OR_XML_CHECK_FAILED images=' + images.length + ' xml=' + xmls.length + ' allDims=' + allImages1320x2232 + ' unique=' + imageHashes.size);

const lines = [];
lines.push('== P2-04c author leak / evidence-hygiene scan ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('text files scanned: ' + files.length + ' (P2-04c evidence + changed docs/sources/tests; excludes scanner output, manifest, XML dumps and red-audit)');
lines.push('images in P2-04c: ' + images.length + ' JPEG (' + images.join(', ') + '); PNG in dir: ' + otherImages.length + '; XML dumps: ' + xmls.length);
lines.push('image bytes are not text-scanned; the 20 retained JPEGs contain only mock/empty-session UI, Host model ids np/vigo-dsv41-flash, reasoning labels, one ASCII+Chinese prompt "请只回复：P2-04C 模型选择通过。" and reply "P2-04C 模型选择通过。"; no credentials/tokens.');
lines.push('image dimensions all 1320x2232: ' + allImages1320x2232 + '; unique image sha256: ' + imageHashes.size + ' of ' + images.length + ' (' + (imageHashes.size === images.length ? 'all unique' : 'DUPLICATES') + ')');
lines.push('docs/native-acceptance.md is not in the author scanner scope (it has pre-existing baseline lines); red should include it in the full repo scan.');
lines.push('host-before/after.json are sanitized snapshot helper output: fixture cwd prefixes are %TEMP%; origin http://2.0.1.2:3092; session/workspace UUIDs are non-secret; no owner URL/token/cookie/credential; app never reads the Host config/credential store; author TEMP home inventory read+hashed it in-process (sha256+size) for change detection; content never printed/parsed/copied into repo, no hash committed/retained in repo.');
lines.push('red-audit/ is red\'s independent workspace and is excluded here; it will be included unchanged in the closure manifest.');
lines.push('');
lines.push('high-risk literal hits: ' + hits.length);
for (const h of hits.slice(0, 60)) lines.push('  HIT ' + h);
lines.push('pre-existing baseline hits (not introduced by P2-04c): ' + baseline.length);
for (const b of baseline) lines.push('  BASELINE ' + b);
lines.push('');
lines.push('distinct URLs/origins in scanned text (no query-string values are expected):');
for (const u of [...urls].sort()) lines.push('  ' + u);
lines.push('');
lines.push('notes:');
lines.push('- No known runtime secret values (owner token/cookie/pairing code/deviceId) were loaded for this author scan; red should repeat its full repo scan against live runtime credential values if it can do so without printing them.');
lines.push('- `unit-tests.txt` / `composer-model-focused.txt` contain words like provider/model only in test names/identifiers; no credential value.');
lines.push('- Origin http://2.0.1.2:3092, 127.0.0.1:5555, session UUIDs, workspace UUIDs, %TEMP% cwd placeholders are expected non-secret evidence.');
lines.push('- 3 build attempts (build1 failed ArkTS compile; build2 installed intermediate with stale cached catalog default, 7 captures discarded; build3 final), 2 installs for P2-04c. Build2 HAP/screenshots are not kept as evidence.');
lines.push('- No raw RPC/mux frame transcript; device captures are hdc uitest dumps + snapshot_display JPEGs. App ledger: 2 session/selectModel calls (A High on build2; B Low on build3), 1 session/prompt (A, build3), no stop/create/rename/archive/pin/workspace write.');
lines.push('- Host config/credential store changed during the slice; app never reads it. Author TEMP home inventory read+hashed it in-process (sha256+size) for change detection; content was never printed/parsed/copied into repo and no hash was committed (temp inventory only in %TEMP%, not retained). See host-facts.txt / README MF-2 for disclosure.');
const out = lines.join('\n') + '\n';
fs.writeFileSync(OUT, out, 'utf8');
process.stdout.write(out);
process.exitCode = hits.length ? 1 : 0;
