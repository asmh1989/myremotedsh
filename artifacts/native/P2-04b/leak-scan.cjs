// P2-04b author leak / evidence-hygiene scan (read-only; secret values never printed).
// Scope: P2-04b text evidence + docs/capabilities/sources/tests changed by this slice.
// Run: node artifacts/native/P2-04b/leak-scan.cjs
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = process.cwd();
const P2 = path.join(ROOT, 'artifacts/native/P2-04b');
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
  'app/entry/src/main/ets/core/composer/composer-drafts.ts',
  'app/entry/src/main/ets/services/ComposerDraftStore.ets',
  'app/entry/src/main/ets/services/AppPreferences.ets',
  'app/entry/src/main/ets/pages/Index.ets',
  'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets',
  'tests/unit/composer-drafts.test.ts',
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
    // local profile path (not introduced by P2-04b); record it as baseline only.
    let body = t;
    if (name === 'local-user-profile-path') {
      body = t.split(/\r?\n/).filter((ln) => !ln.startsWith('**P0-06 未证/受限')).join('\n');
    } else if (name === 'cookie-header-value' && rel === 'app/entry/src/main/ets/pages/Index.ets') {
      // Pre-existing function signatures (`cookie: RemoteCookie, cookieValue: ...`) match the
      // broad header pattern; they are not literal cookie values and exist unchanged at HEAD.
      const lines = t.split(/\r?\n/);
      for (const ln of lines) {
        if (/Cookie:\s*[A-Za-z0-9_=-]{12,}/i.test(ln) && ln.includes('cookie: RemoteCookie')) baseline.push(rel + ': ' + ln.trim().slice(0, 100) + ' [pre-existing function signature, not a literal cookie; in HEAD]');
      }
      body = lines.filter((ln) => !(ln.includes('cookie: RemoteCookie'))).join('\n');
    }
    re.lastIndex = 0;
    for (const m of body.matchAll(re)) hits.push(rel + ' [' + name + '] len=' + m[0].length + ' (value not printed)');
  }
  for (const ln of t.split(/\r?\n/)) {
    if (ln.startsWith('**P0-06 未证/受限') && /[A-Za-z]:\\Users\\[^\\\s"`]+\\/.test(ln)) baseline.push(rel + ' [pre-existing P0-06 disclosure line, not introduced by P2-04b]');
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
const imageInfo = images.map((n) => {
  const buf = fs.readFileSync(path.join(P2, n));
  const d = jpegDims(buf) || { width: 0, height: 0 };
  return { name: n, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), width: d.width, height: d.height };
});
const imageHashes = new Set(imageInfo.map((x) => x.sha256));
const allImages1320x2232 = imageInfo.every((x) => x.width === 1320 && x.height === 2232);
const otherImages = fs.readdirSync(P2).filter((n) => /\.png$/i.test(n));

const lines = [];
lines.push('== P2-04b author leak / evidence-hygiene scan ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('text files scanned: ' + files.length + ' (P2-04b evidence + changed docs/sources/tests; excludes scanner output and manifest)');
lines.push('images in P2-04b: ' + images.length + ' JPEG (' + images.join(', ') + '); PNG in dir: ' + otherImages.length);
lines.push('image bytes are not text-scanned; the 18 retained JPEGs (final-01..14, final-16..19; final-15 duplicate removed) contain only ASCII test drafts DRAFT-A-persist-01 / DRAFT-B-persist-02 / DRAFT-OFF-no-persist; author viewed key JPEGs 03/04/09/11 + read all 18 dumps; red should view all 18 JPEGs; UI dumps scanned as text.');
lines.push('image dimensions all 1320x2232: ' + allImages1320x2232 + '; unique image sha256: ' + imageHashes.size + ' of ' + images.length + ' (' + (imageHashes.size === images.length ? 'all unique' : 'DUPLICATE') + ')');
if (!allImages1320x2232 || imageHashes.size !== images.length) hits.push('IMAGE_CHECK_FAILED (dimensions or uniqueness)');
lines.push('docs/native-acceptance.md is not in the author scanner scope (it has pre-existing P0 baseline lines); red should include it in the full repo scan.');
lines.push('host-original-before/after.json are sanitized snapshot helper output: fixture cwd prefixes are %TEMP%; origin http://2.0.1.2:3092; session/workspace UUIDs are non-secret; no owner URL/token/cookie/pairing code/deviceId.');
lines.push('red-audit/ is red\'s independent workspace and is excluded here; it will be included unchanged in the closure manifest.');
lines.push('');
lines.push('high-risk literal hits: ' + hits.length);
for (const h of hits.slice(0, 60)) lines.push('  HIT ' + h);
lines.push('pre-existing baseline hits (not introduced by P2-04b): ' + baseline.length);
for (const b of baseline) lines.push('  BASELINE ' + b);
lines.push('');
lines.push('distinct URLs/origins in scanned text (no query-string values are expected):');
for (const u of [...urls].sort()) lines.push('  ' + u);
lines.push('');
lines.push('notes:');
lines.push('- No known runtime secret values (owner token/cookie/pairing code/deviceId) were loaded for this author scan; red should repeat its full repo scan against live runtime credential values if available.');
lines.push('- `unit-tests.txt` contains words like secret/token only in test names/identifiers of the existing/new suite; no credential value.');
lines.push('- Origin http://2.0.1.2:3092, 127.0.0.1:5555, session UUIDs, workspace UUIDs, %TEMP% cwd placeholders are expected non-secret evidence.');
lines.push('- 4 build attempts (build1 superseded before install, build2 failed compile, build3 installed intermediate experiment, build4 final), 2 installs for P2-04b (build3 72373a3f... then final build4 b861d587...); prior P1-03h HAP bd393e05... was replaced; all 18 final captures are on the final build 4 HAP.');
lines.push('- No raw RPC/mux frame transcript; device captures are hdc uitest dumps + snapshot_display JPEGs. Author ledger: no app-issued write RPC (no send/stop/create/rename/archive/workspace write). ALL Host persistent/runtime-warm side effects occurred in the discarded build3 intermediate experiment window (installed 00:20:54.346, cold start 00:20:56.425, opened/followed A/B 00:21:14-00:21:42; plain Preferences defaults-on variant, never committed; its unused Preferences store may remain; final code never reads it), NOT in final build4: A session/end-seed meta append (00:21:14.183; 351->431 B; 4->5 records), A projcache mtime 00:21:14.201, B cache mtime 00:21:42.017 (content same as backup); final build4 (updateTime 00:26:44.388, cold start 00:26:46.670) opened A/B/cleared/cold-started 3 times with NO new Host file changes (A log still 431 B/5 records). No human/assistant message added; workspace/archived/pinned equal. Badge fact: in final-01/08/14/19 A/B rows show only 空对话 and never 冷会话; the sole 冷会话 node in all 18 dumps is third row P0-04 同名目录 B [1038,2129][1164,2148] (never opened). Final build4 drafts go to Asset Store Kit only after explicit opt-in; the opt-in boolean is the only new AppPreferences field.');
const out = lines.join('\n') + '\n';
fs.writeFileSync(OUT, out, 'utf8');
process.stdout.write(out);
process.exitCode = hits.length ? 1 : 0;
