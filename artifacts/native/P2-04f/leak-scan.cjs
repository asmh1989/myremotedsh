// P2-04f author leak / evidence-hygiene scan (read-only; secret values never printed).
// Scope: P2-04f text evidence + docs/capabilities/workspace + changed source/tests.
// Run: node artifacts/native/P2-04f/leak-scan.cjs
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = process.cwd();
const P2 = path.join(ROOT, 'artifacts/native/P2-04f');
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
  'app/entry/src/main/ets/core/composer/composer-queue.ts',
  'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets',
  'tests/unit/composer-queue.test.ts',
]) files.push(path.join(ROOT, rel));

const masks = [
  ['local-user-profile-path', /[A-Za-z]:\\Users\\[^\\\s"`]+\\/g],
  ['local-user-profile-path-json-escaped', /C:\\\\Users\\\\[^\\\\\s"`]+\\\\/g],
  ['local-user-profile-path-forward', /[A-Za-z]:\/Users\/[^/\s"`]+\//g],
  // Dash-encoded cwd directory names under sessions/--C-Users-<user>-AppData-...--/.
  // Added after red MF-1 found these in the first home-stat inventory; the
  // retained inventory now uses sessions/--%ENC_CWD%--/ placeholders.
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
    if (ln.startsWith('**P0-06 未证/受限') && /[A-Za-z]:\\Users\\[^\\\s"`]+\\/.test(ln)) baseline.push(rel + ' [pre-existing P0-06 disclosure line, not introduced by P2-04f]');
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
const images = fs.readdirSync(P2).filter((n) => /^final-.*\.jpe?g$/i.test(n)).sort();
const xmls = fs.readdirSync(P2).filter((n) => /^ui-final-.*\.xml$/i.test(n)).sort();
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
const numericMismatch = images.length !== 7 || xmls.length !== 7 || !allImages1320x2232 || imageHashes.size !== 7 || dups.length !== 0;
if (numericMismatch) hits.push('IMAGE_OR_XML_CHECK_FAILED images=' + images.length + ' xml=' + xmls.length + ' allDims=' + allImages1320x2232 + ' unique=' + imageHashes.size);

const lines = [];
lines.push('== P2-04f author leak / evidence-hygiene scan ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('text files scanned: ' + files.length + ' (P2-04f evidence + changed docs/sources/tests; excludes scanner output, manifest, XML dumps and red-audit)');
lines.push('images in P2-04f: ' + images.length + ' JPEG; PNG in dir: ' + otherImages.length + '; XML dumps: ' + xmls.length);
lines.push('image bytes are not text-scanned; the retained JPEGs show session B with prompt #1/#2, the queued prompt preview, the steered prompt state, and the steered reply, plus Host model id and preset id; no credentials/tokens. Build1 discarded-test temp captures are not included in evidence.');
lines.push('image dimensions all 1320x2232: ' + allImages1320x2232 + '; unique image sha256: ' + imageHashes.size + ' of ' + images.length + '; expected no-change duplicate pairs: none (7/7 unique); found: ' + (dups.length ? dups.map((g) => g.join(' = ')).join('; ') : 'none'));
lines.push('docs/native-acceptance.md is not in the author scanner scope (it has pre-existing baseline lines); red should include it in the full repo scan.');
lines.push('host-before/build1-after/queued/after.json are sanitized snapshot helper output: host-before is a byte-identical copy of P2-04e/host-after.json (02:08:11.239 +08, before any P2-04f Host write); fixture cwd prefixes are %TEMP%/%USERPROFILE%; origin http://2.0.1.2:3092; session/workspace UUIDs are non-secret; no owner URL/token/cookie/credential. B events are full (64->92->101->119) and include generated Chinese article text and Host system-reminder context whose raw user paths were scrubbed to %TEMP%/%USERPROFILE%; A detail is briefs only. App never reads the Host config/credential store. R-L1 disclosure: host-capture.mjs calls official pairRemote for each new snapshot; 3 new snapshots => 3 pairings (host-before was copied => 0); pairing may/historically does write a remote-credential journal to .credentials.yaml (+1608 B = 3 x 536 B, mtime consistent); helper pairing is a write path, session/inbox/workspace reads are read-only; credential content not read.');
lines.push('P2-04f home inventory is stat-only (relative name, size, mtimeMs): NO file content read, NO content hashes computed/committed for .credentials.yaml or any other home file. Dash-encoded cwd segments in sessions/--...--/ keys are replaced by the %ENC_CWD% placeholder (session UUIDs, file names, sizes and mtimes preserved). Changed vs P2-04e final: B log 94129->174503 B, B projcache 30252->30916 B, .credentials.yaml 62671->64279 B (stat-only; +1608 B = 3 x 536 B consistent with 3 host-capture helper pairings per R-L1; not app/device writes; see host-facts.txt).');
lines.push('red-audit/ is red\'s independent workspace and is excluded here; it will be included unchanged in the closure/final manifest.');
lines.push('');
lines.push('high-risk literal hits: ' + hits.length);
for (const h of hits.slice(0, 60)) lines.push('  HIT ' + h);
lines.push('pre-existing baseline hits (not introduced by P2-04f): ' + baseline.length);
for (const b of baseline) lines.push('  BASELINE ' + b);
lines.push('');
lines.push('distinct URLs/origins in scanned text (no query-string values are expected):');
for (const u of [...urls].sort()) lines.push('  ' + u);
lines.push('');
lines.push('notes:');
lines.push('- No known runtime secret values (owner token/cookie/pairing code/deviceId) were loaded for this author scan; red should repeat its full repo scan against live runtime credentials as needed.');
lines.push('- `unit-tests.txt` / `composer-queue-focused.txt` contain identifiers such as session/state, session/updateQueue, agentPresets/list, session ids in fixtures only; no credential value.');
lines.push('- Origin http://2.0.1.2:3092, 127.0.0.1:5555, session UUIDs, workspace UUIDs, %TEMP% cwd placeholders are expected non-secret evidence.');
lines.push('- 2 build attempts for P2-04f: build1 succeeded (initial steer UI; stale ForEach key meant queued->steering row did not re-render; discarded; 1 install + 1 cold start + build1 test writes disclosed) and build2 succeeded (final HAP; placement key fix; 1 install + 1 cold start; all 7 evidence captures). No failed build.');
lines.push('- No raw RPC/mux frame transcript; device captures are hdc uitest dumps + snapshot_display JPEGs. App write ledger across build1 test + final-HAP test: 4 x session/prompt all mode=queue (build1 #1 fa577c3e... + queued #2 c0fe66d6...; final #1 e8f2b8b2... + queued #2 22200dc6...), 2 x session/updateQueue {kind:steer} (build1 item 31191803...; final item 7f17b3a7...); 0 remove in this slice; 0 session/cancel, prompt mode=steer, edit, selectModel, agentPresets/select, session/create/rename/archive/pin/workspace writes. No automatic retry. Each steered item became user/message exactly once in the SAME running turn, in a later model step.');
lines.push('- Host credential store stat changed during the slice; content not read/hashed in P2-04f (stat only). See host-facts.txt / README for R-L1 disclosure: 3 new snapshots => 3 official pairRemote helper pairings; +1608 B = 3 x 536 B consistent with 3 remote-credential journal entries; session/inbox/workspace reads read-only, helper pairing is a write path, app/device ledger unchanged (4 prompt + 2 steer); do not claim zero data write: B log/projcache changed (64->92->119 events across build1+final tests).');
lines.push('- Lead closure state (R-L1/R-L2/D-1/D-2 doc-only fixes; R-L3 accepted; no source/HAP/device changes): explicit steer error copy is set then immediately cleared by a successful state re-read (R-L2 wording); canSteerQueueItem empty-id helper true but parser/page reject (R-L3); capture 05 XML mtime is +1465.7 ms after tap log, 0.45 s was sleep (D-1); EOF blank lines and capabilities trailing LF fixed (D-2). Leak scan rerun at closure; red-audit 8 files are red\'s independent workspace and will be included unchanged in closure/final manifest; not a substitute for red full-repo scan.');
const out = lines.join('\n') + '\n';
fs.writeFileSync(OUT, out, 'utf8');
process.stdout.write(out);
process.exitCode = hits.length ? 1 : 0;
