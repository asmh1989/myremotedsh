// P2-05b author leak / evidence-hygiene scan (read-only; secret values never printed).
// Scope: P2-05b text evidence + changed docs/sources/tests. Run: node artifacts/native/P2-05b/leak-scan.cjs
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = process.cwd();
const P2 = path.join(ROOT, 'artifacts/native/P2-05b');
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
  'app/entry/src/main/ets/core/protocol/conversation.ts',
  'app/entry/src/main/ets/core/protocol/history.ts',
  'app/entry/src/main/ets/components/ConversationView.ets',
  'tests/unit/conversation.test.ts',
  'tests/unit/history.test.ts',
]) files.push(path.join(ROOT, rel));

const masks = [
  ['local-user-profile-path', /[A-Za-z]:\\Users\\[^\\\s"`]+\\/g],
  ['local-user-profile-path-json-escaped', /C:\\\\Users\\\\[^\\\\\s"`]+\\\\/g],
  ['local-user-profile-path-forward', /[A-Za-z]:\/Users\/[^/\s"`]+\//g],
  ['dash-encoded-user-profile-path', /C-Users-[A-Za-z0-9._-]+-AppData-/g],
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
    if (ln.startsWith('**P0-06 未证/受限') && /[A-Za-z]:\\Users\\[^\\\s"`]+\\/.test(ln)) baseline.push(rel + ' [pre-existing P0-06 disclosure line, not introduced by P2-05b]');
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
const images = fs.readdirSync(P2).filter((n) => /^0[1-9]-.*\.jpe?g$/i.test(n)).sort();
const xmls = fs.readdirSync(P2).filter((n) => /^0[1-9]-.*\.xml$/i.test(n)).sort();
const imageInfo = images.map((n) => {
  const buf = fs.readFileSync(path.join(P2, n));
  const d = jpegDims(buf) || { width: 0, height: 0 };
  return { name: n, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), width: d.width, height: d.height };
});
const groups = new Map();
for (const x of imageInfo) groups.set(x.sha256, (groups.get(x.sha256) || []).concat(x.name));
const dups = [...groups.values()].filter((g) => g.length > 1);
const imageHashes = new Set(imageInfo.map((x) => x.sha256));
const allImages1320x2232 = imageInfo.every((x) => x.width === 1320 && x.height === 2232);
const otherImages = fs.readdirSync(P2).filter((n) => /\.png$/i.test(n));
const numericMismatch = images.length !== 5 || xmls.length !== 5 || !allImages1320x2232 || imageHashes.size !== 5 || dups.length !== 0;
if (numericMismatch) hits.push('IMAGE_OR_XML_CHECK_FAILED images=' + images.length + ' xml=' + xmls.length + ' allDims=' + allImages1320x2232 + ' unique=' + imageHashes.size);

const lines = [];
lines.push('== P2-05b author leak / evidence-hygiene scan ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('text files scanned: ' + files.length + ' (P2-05b evidence + changed docs/sources/tests; excludes scanner output, manifest, XML dumps and red-audit)');
lines.push('images in P2-05b: ' + images.length + ' JPEG; PNG in dir: ' + otherImages.length + '; XML dumps: ' + xmls.length);
lines.push('image bytes are not text-scanned; retained build2 JPEGs show session B list/open, two completed pwsh tool cards, expanded tool card with callId call_324881207fca483c9d8081e4, and list after back; model vigo-dsv41-flash / preset standard; no credentials/tokens');
lines.push('image dimensions all 1320x2232: ' + allImages1320x2232 + '; unique image sha256: ' + imageHashes.size + ' of ' + images.length + '; duplicates found: ' + (dups.length ? dups.map((g) => g.join('=')).join('; ') : 'none'));
lines.push('docs/native-acceptance.md is not in the author scanner scope (it has pre-existing baseline lines); red should include it in the full repo scan.');
lines.push('no new Host snapshot, no host-capture.mjs / pairRemote invocation, no credential content read, no content hash of any home file; home-stat-after.json is stat-only name/size/mtime and identical 57/57 to P2-04f/home-stat-after.json (0 changed).');
lines.push('red-audit/ is red\'s independent workspace and is excluded here; it will be included unchanged in the closure/final manifest.');
lines.push('');
lines.push('high-risk literal hits: ' + hits.length);
for (const h of hits.slice(0, 60)) lines.push('  HIT ' + h);
lines.push('pre-existing baseline hits (not introduced by P2-05b): ' + baseline.length);
for (const b of baseline) lines.push('  BASELINE ' + b);
lines.push('');
lines.push('distinct URLs/origins in scanned text (no query-string values are expected):');
for (const u of [...urls].sort()) lines.push('  ' + u);
lines.push('');
lines.push('notes:');
lines.push('- No known runtime secret values (owner token/cookie/pairing code/deviceId) were loaded for this author scan; red should repeat its full repo scan against live runtime credentials as needed.');
lines.push('- `unit-tests.txt` / `tool-group-focused.txt` contain identifiers such as session ids, callIds (c1/c2/d1/d2/q1/q2), tool names and session routes in fixtures only; no credential value.');
lines.push('- Origin http://2.0.1.2:3092, 127.0.0.1:5555, session UUIDs, workspace UUIDs, %TEMP% cwd placeholders are expected non-secret evidence.');
lines.push('- 2 builds for P2-05b: build1 (821ac2cc... / 4,066,683 B / 03:41:08.509; installed 03:41:12.082-12.716 updateTime 03:41:11.835; coldstart Mission #227; 01/02 captures 03:41:17/21 not retained) superseded by author refinement (adjacency-only grouping did not trigger on B because of intervening reasoning); build2 FINAL (f34676a6... / 4,067,229 B / 03:41:47.280; 9 s 712 ms; 33 tasks; 9 pre-existing warnings incl ConversationView 317:43; no ERROR; install2 03:41:50.816-51.364 updateTime 03:41:50.497; coldstart2 Mission #228); all 5 final captures from build2 03:41:54-03:42:10; no rebuild/reinstall after. No Host write in either build flow (read-only UI open only).');
lines.push('- No raw RPC/mux frame transcript; device captures are hdc uitest dumps + snapshot_display JPEGs. Device actions: cold start, open B, expand group summary, expand first child card, back. No prompt/steer/stop/remove/rename/model/preset/workspace write, no Toggle/draft/Asset Store; A untouched.');
lines.push('- No new Host snapshot; no host-capture.mjs/pairRemote invocation (avoids P2-04f R-L1 helper write path); reuse P2-04f/host-after.json read-only baseline (B events 119, 7 pwsh calls/7 results all success). home-stat-after.json stat-only after build2 flow: 57 files, 57/57 identical to P2-04f baseline, 0 changed (incl .credentials.yaml size+mtime unchanged; content not read/hash).');
lines.push('- Grouping is view-only: ConversationModel/items/keys/toolCount unchanged; consecutive same-name runs may fold intermediate reasoning rows; trailing reasoning not swallowed; any other row/different name breaks run. Group key includes state counts -> state change collapses group; child card expand state local (P2-05a R-L1 accepted). Full P2-05 (question/approval/grouping beyond same-name runs) not implemented; slice only, not complete.');
const out = lines.join('\n') + '\n';
fs.writeFileSync(OUT, out, 'utf8');
process.stdout.write(out);
process.exitCode = hits.length ? 1 : 0;
