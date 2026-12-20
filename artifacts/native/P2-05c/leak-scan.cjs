// P2-05c author leak / evidence-hygiene scan (read-only; secret values never printed).
// Scope: P2-05c text evidence + changed docs (incl docs/native-acceptance.md)/sources/tests. Run: node artifacts/native/P2-05c/leak-scan.cjs
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = process.cwd();
const P2 = path.join(ROOT, 'artifacts/native/P2-05c');
const OUT = path.join(P2, 'leak-scan.txt');
const EXT = new Set(['.md', '.txt', '.json', '.cjs', '.mjs', '.ts', '.ets']);
const SELF = new Set(['leak-scan.cjs', 'leak-scan.txt', 'manifest.txt']);
const cp = require('child_process');
const BASELINE = '3d6cb5b4ce868f956e8be28b5c3cde88490545d6';
const PATH_MASKS = new Set(['local-user-profile-path', 'local-user-profile-path-json-escaped', 'local-user-profile-path-forward', 'dash-encoded-user-profile-path', 'appdata-path']);
let baselineAcceptance = new Set();
try {
  baselineAcceptance = new Set(cp.execFileSync('git', ['show', BASELINE + ':docs/native-acceptance.md'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).split(/\r?\n/));
} catch (e) {
  process.stderr.write('baseline read failed; refusing to scan acceptance without baseline comparison\n');
  process.exit(2);
}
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
  'docs/native-acceptance.md',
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
const baselineCounts = {};
const urls = new Set();
for (const f of files) {
  let t;
  try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  const rel = path.relative(ROOT, f).replace(/\\/g, '/');
  const isAcceptance = rel === 'docs/native-acceptance.md';
  const linesArr = t.split(/\r?\n/);
  const acceptanceBaselineLineSet = new Set(isAcceptance ? linesArr.filter((ln) => {
    if (!baselineAcceptance.has(ln)) return false;
    for (const [name, re] of masks) {
      if (!PATH_MASKS.has(name)) continue;
      re.lastIndex = 0;
      if (re.test(ln)) return true;
    }
    return false;
  }) : []);
  for (const [name, re] of masks) {
    let body = t;
    if (name === 'local-user-profile-path') {
      body = linesArr.filter((ln) => !ln.startsWith('**P0-06 未证/受限')).join('\n');
    }
    if (isAcceptance && PATH_MASKS.has(name)) {
      body = linesArr.filter((ln) => !acceptanceBaselineLineSet.has(ln)).join('\n');
    }
    re.lastIndex = 0;
    for (const m of body.matchAll(re)) hits.push(rel + ' [' + name + '] len=' + m[0].length + ' (value not printed)');
  }
  for (const ln of linesArr) {
    if (ln.startsWith('**P0-06 未证/受限') && /[A-Za-z]:\\Users\\[^\\\s"`]+\\/.test(ln)) {
      baseline.push(rel + ' [pre-existing P0-06 disclosure line, not introduced by P2-05c]');
      baselineCounts[rel] = (baselineCounts[rel] || 0) + 1;
    }
  }
  if (isAcceptance) {
    for (const ln of acceptanceBaselineLineSet) {
      baseline.push(rel + ' [pre-existing baseline acceptance line, verbatim in ' + BASELINE.slice(0, 7) + '; not introduced by P2-05c]');
      baselineCounts[rel] = (baselineCounts[rel] || 0) + 1;
    }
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
const numericMismatch = images.length !== 6 || xmls.length !== 6 || !allImages1320x2232 || imageHashes.size !== 6 || dups.length !== 0;
if (numericMismatch) hits.push('IMAGE_OR_XML_CHECK_FAILED images=' + images.length + ' xml=' + xmls.length + ' allDims=' + allImages1320x2232 + ' unique=' + imageHashes.size);

const lines = [];
lines.push('== P2-05c author leak / evidence-hygiene scan ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('text files scanned: ' + files.length + ' (P2-05c evidence + changed docs incl docs/native-acceptance.md / sources / tests; excludes scanner output, manifest, XML dumps and red-audit)');
lines.push('images in P2-05c: ' + images.length + ' JPEG; PNG in dir: ' + otherImages.length + '; XML dumps: ' + xmls.length);
lines.push('image bytes are not text-scanned; 6 build1 JPEGs show session B list/open, two completed pwsh tool cards, expanded tool card with callId call_324881207fca483c9d8081e4, and list after back; model vigo-dsv41-flash / preset standard; no credentials/tokens');
lines.push('image dimensions all 1320x2232: ' + allImages1320x2232 + '; unique image sha256: ' + imageHashes.size + ' of ' + images.length + '; duplicates found: ' + (dups.length ? dups.map((g) => g.join('=')).join('; ') : 'none'));
lines.push('docs/native-acceptance.md is included in the author scanner scope (closure D-3). Path-mask hits on lines verbatim from baseline ' + BASELINE.slice(0, 7) + ' are reported as pre-existing baseline lines; any line not verbatim in baseline is scanned normally.');
lines.push('no new Host snapshot, no host-capture.mjs / pairRemote invocation, no credential content read, no content hash of any home file; home-stat-after.json is stat-only name/size/mtime: 57 files vs P2-05b baseline, 52 same / 5 changed (0 added / 0 removed; see home-stat-diff.txt).');
lines.push('red-audit/ is red\'s independent workspace and is excluded here; it will be included unchanged in the closure/final manifest.');
lines.push('');
lines.push('high-risk literal hits: ' + hits.length);
for (const h of hits.slice(0, 60)) lines.push('  HIT ' + h);
lines.push('pre-existing baseline hits (not introduced by P2-05c): ' + baseline.length);
lines.push('baseline breakdown by file: ' + Object.entries(baselineCounts).map(([k, v]) => k + ' ' + v).join('; '));
for (const b of baseline) lines.push('  BASELINE ' + b);
lines.push('');
lines.push('distinct URLs/origins in scanned text (no query-string values are expected):');
for (const u of [...urls].sort()) lines.push('  ' + u);
lines.push('');
lines.push('notes:');
lines.push('- P2-05c author-only slice: tool result one-line preview on collapsed cards + copy result/参数 actions + expanded copy actions; view/pure helper/test only; ConversationRow behavior/state/pairing/model unchanged; no RPC/Host write by app; no prompt/Toggle/draft; no new Host snapshot/pairing.');
lines.push('- 1 build / 1 install / 1 cold start: build1 08:19:08.518 HAP af70419d... / 4,075,363 B; BUILD SUCCESSFUL 11 s 320 ms; CompileArkTS 7 s 812 ms; 9 pre-existing warnings incl ConversationView.ets:318:43 + No signingConfig; no ERROR; install 08:19:14.198-08:19:14.990 (updateTime 1797725954312 = 08:19:14.312; firstInstallTime unchanged); coldstart 08:19:15.347-08:19:16.036 Mission #35 (emulator restarted; mission numbering reset).');
lines.push('- Environment was restarted after ~15h gap: emulator dsh_remote_api26 restarted on existing instance; Host was not listening on 2.0.1.2:3092; lead restarted the same isolated runtime %TEMP%\\dsh-native-p04 via tools/e2e/start-dsh-web.mjs at ~08:17:52 (same host/port/runtime; owner-url not read/printed; app pairing persisted; list 24/2/18). This is a Host restart disclosure, not claiming prior Host uptime.');
lines.push('- Host/home side effects: opening/relaunching sessions added hidden restore metadata. B UI shows 事件 120 / 用户 7 / 助手 5 / 工具 14 / 隐藏 87 (P2-05b baseline 119/86); A log +81 B, B log +82 B, projcache mtime changes, profiles/web/cordis.yml mtime 08:17:52 size same; `.credentials.yaml` stat unchanged and content never read/hashed. home-stat-after.json (57 files; stat only) vs P2-05b baseline: 52 same, 5 changed (see home-stat-diff.txt); not claiming zero Host writes / zero home changes.');
lines.push('- 6 captures (all build1; 6 JPEG + 6 XML; 1320x2232; 6/6 unique): 01 list (refresh 12-20 08:19 · 39 ms; 24 sessions), 02 B open (events 120/7/5/14/87; 第 1 页 · 48 ms; group summary 工具 · pwsh ×2 完成 2 展开), 03 group expanded (two result previews with 复制结果; 结果：... [stderr] InvalidOper…), 04 copy result toast 已复制结果, 05 first child expanded (调用 ID call_324881207fca483c9d8081e4; 参数; 复制参数; result/复制结果 below viewport), 06 back list (refresh 12-20 08:19 · 38 ms). Clipboard content was not independently pasted/read; toast proves the copy handler ran.');
lines.push('- Tap times not logged; XML/JPEG mtimes are after ordered actions: 01 08:19:22.342/23.108; 02 25.962/26.777; 03 33.419/34.251; 04 38.928/39.738; 05 44.334/45.105; 06 54.292/54.984 (+08). Device actions only cold start, open B (645,1953), expand group (250,966), copy result (1116,1191), expand first child (250,1105), back (189,359). No prompt/steer/stop/remove/edit/rename/model/preset/workspace/Toggle/draft/Asset Store; A not tapped.');
lines.push('- Known limits: preview is one line max 96 body chars, whitespace-flattened, error labeled 错误：, empty result （空结果）, pending/no-result shows nothing; full result still below args in expanded card (long args push it below viewport); clipboard content not independently verified; preview state updates only on rebuild (tool key includes state); no new device evidence for error preview (unit only); no live pending preview; P2-05/P2-04 full still incomplete; slice only.');
lines.push('- No credentials/tokens/pairing code or secret values in evidence; no known runtime secret values loaded for author scan; red should repeat full-repo scan.');
const out = lines.join('\n') + '\n';
fs.writeFileSync(OUT, out, 'utf8');
process.stdout.write(out);
process.exitCode = hits.length ? 1 : 0;
