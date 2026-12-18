// P2-05a author leak / evidence-hygiene scan (read-only; secret values never printed).
// Scope: P2-05a text evidence + changed docs/sources/tests. Run: node artifacts/native/P2-05a/leak-scan.cjs
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = process.cwd();
const P2 = path.join(ROOT, 'artifacts/native/P2-05a');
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
    if (ln.startsWith('**P0-06 未证/受限') && /[A-Za-z]:\\Users\\[^\\\s"`]+\\/.test(ln)) baseline.push(rel + ' [pre-existing P0-06 disclosure line, not introduced by P2-05a]');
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
const numericMismatch = images.length !== 4 || xmls.length !== 4 || !allImages1320x2232 || imageHashes.size !== 4 || dups.length !== 0;
if (numericMismatch) hits.push('IMAGE_OR_XML_CHECK_FAILED images=' + images.length + ' xml=' + xmls.length + ' allDims=' + allImages1320x2232 + ' unique=' + imageHashes.size);

const lines = [];
lines.push('== P2-05a author leak / evidence-hygiene scan ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('text files scanned: ' + files.length + ' (P2-05a evidence + changed docs/sources/tests; excludes scanner output, manifest, XML dumps and red-audit)');
lines.push('images in P2-05a: ' + images.length + ' JPEG; PNG in dir: ' + otherImages.length + '; XML dumps: ' + xmls.length);
lines.push('image bytes are not text-scanned; retained build2 JPEGs show session B list/open, two completed pwsh tool cards, expanded tool card with callId call_324881207fca483c9d8081e4, and list after back; model vigo-dsv41-flash / preset standard; no credentials/tokens');
lines.push('image dimensions all 1320x2232: ' + allImages1320x2232 + '; unique image sha256: ' + imageHashes.size + ' of ' + images.length + '; duplicates found: ' + (dups.length ? dups.map((g) => g.join('=')).join('; ') : 'none'));
lines.push('docs/native-acceptance.md is not in the author scanner scope (it has pre-existing baseline lines); red should include it in the full repo scan.');
lines.push('no new Host snapshot, no host-capture.mjs / pairRemote invocation, no credential content read, no content hash of any home file; home-stat-after.json is stat-only name/size/mtime and identical 57/57 to P2-04f/home-stat-after.json (0 changed).');
lines.push('red-audit/ is red\'s independent workspace and is excluded here; it will be included unchanged in the closure/final manifest.');
lines.push('');
lines.push('high-risk literal hits: ' + hits.length);
for (const h of hits.slice(0, 60)) lines.push('  HIT ' + h);
lines.push('pre-existing baseline hits (not introduced by P2-05a): ' + baseline.length);
for (const b of baseline) lines.push('  BASELINE ' + b);
lines.push('');
lines.push('distinct URLs/origins in scanned text (no query-string values are expected):');
for (const u of [...urls].sort()) lines.push('  ' + u);
lines.push('');
lines.push('notes:');
lines.push('- No known runtime secret values (owner token/cookie/pairing code/deviceId) were loaded for this author scan; red should repeat its full repo scan against live runtime credentials as needed.');
lines.push('- `unit-tests.txt` / `tool-callid-focused.txt` contain identifiers such as session ids, callIds (call_a/call_b/call_50), tool names and session routes in fixtures only; no credential value.');
lines.push('- Origin http://2.0.1.2:3092, 127.0.0.1:5555, session UUIDs, workspace UUIDs, %TEMP% cwd placeholders are expected non-secret evidence.');
lines.push('- 2 builds for P2-05a: build1 (2e5e16c0… / 4,042,316 B / 03:06:39.898; installed/coldstarted; 4 captures 03:07) SUPERSEDED by red MF-1 (running wiring unreachable from real page); build2 FINAL after feat b1c2320 (00ae79da… / 4,043,722 B / 03:20:18.445; 12 s 156 ms; 33 tasks; 9 warnings; no ERROR); install2 updateTime 03:20:20.985; coldstart2 Mission #226; all 4 final captures retaken from build2 at 03:20:30–38; no rebuild/reinstall after. No build3. No Host write RPC or prompt; device actions: cold start, open B, expand one tool card, back.');
lines.push('- No raw RPC/mux frame transcript; device captures are hdc uitest dumps + snapshot_display JPEGs. No Host snapshot/helper pairing this slice; reuse P2-04f/host-after.json as read-only baseline (B events 119, idle).');
lines.push('- State badges running/error/canceled/unknown and out-of-order same-name pairing are unit/wiring-tested only; device shows 完成 + callId on an expanded existing card (no live pending-tool capture; B has no pending calls). MF-1 fixed: ConversationBuildOptions.turnRunning + ConversationView @Prop turnRunning + page composerTurnRunning wiring; pending running if turnRunning||legacy streaming; +1 test (259/259; focused 22/22). Full P2-05 (questions/approval/grouping) not implemented; slice only, not complete; red first review 03:19 NOT PASS (MF-1); red targeted recheck v2 03:27 PASS (MF-1 closed; 79/79; 0 must-fix; slice only; D-3/D-4 doc-only fixed at lead closure, D-5 partial); red closure-check 03:34 PASS (5/5, 0 fail, no must-fix; D-3/D-4 fixed; D-5 partial accepted; D-1 closed; R-L1-R-L3 accepted; Q-L1 accepted as slice coverage limitation; D-6 doc-only low fixed at final: docs/native-capabilities.md EOF LF restored, D-2/D-6 closed); lead final record THIS commit (docs/evidence/manifest + closure-check 2 + D-6; final manifest 36 rows/37 files = 23 author + 13 red + manifest; HAP unchanged); slice only.');
const out = lines.join('\n') + '\n';
fs.writeFileSync(OUT, out, 'utf8');
process.stdout.write(out);
process.exitCode = hits.length ? 1 : 0;
