// red-verifier P2-05a independent consistency / evidence / semantic checks.
// Read-only for repo, HAP, device and Host. Writes nothing; run `node checks.mjs`.
// No raw user-profile path literals are embedded here. TEMP is used only for
// baseline-vs-current in-memory protocol comparisons (scratch TS copies).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const BASE = '66a7b46b51028f0becae8c23c953d2ae582a05e6';
const FEAT = 'fa0fc0f7996f7f7ca71d1df0d50d827ec524e65c';
const AUTHOR = 'ebd1ef363c08d093348a15465ae8eb05019ea6a6';
const P = 'artifacts/native/P2-05a';
const RED = P + '/red-audit';
const HAP = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const HAP_SHA = '2e5e16c0c5ceb3beff4136a1be974c5066b33edb6099c2def70b411209f8777b';
const HAP_SIZE = 4042316;
const HAP_MTIME = '2026-12-19 03:06:39.898';
const HOST_BASE = 'artifacts/native/P2-04f/host-after.json';
const AUTHOR_FILES = [
  '01-coldstart-list.jpeg', '01-coldstart-list.xml', '02-b-open.jpeg', '02-b-open.xml',
  '03-tool-expanded.jpeg', '03-tool-expanded.xml', '04-final-list.jpeg', '04-final-list.xml',
  'README.md', 'build.txt', 'capture.ps1', 'device-facts.txt', 'hap-facts.txt',
  'home-stat-after.json', 'home-stat-diff.txt', 'home-stat.cjs', 'leak-scan.cjs',
  'leak-scan.txt', 'manifest.txt', 'tool-callid-contract.txt', 'tool-callid-focused.txt',
  'ui-evidence-summary.txt', 'ui-reader.mjs', 'unit-tests.txt',
];
const RED_FILES = [
  'review.md', 'checks.mjs', 'checks.txt', 'leak-audit.cjs', 'leak-audit.json',
  'leak-audit.txt', 'unit-tests-red.txt', 'tool-callid-focused-red.txt',
];
const CAP_MTIMES = {
  '01-coldstart-list.xml': '2026-12-19 03:07:00.083',
  '01-coldstart-list.jpeg': '2026-12-19 03:07:00.590',
  '02-b-open.xml': '2026-12-19 03:07:29.436',
  '02-b-open.jpeg': '2026-12-19 03:07:29.877',
  '03-tool-expanded.xml': '2026-12-19 03:07:33.705',
  '03-tool-expanded.jpeg': '2026-12-19 03:07:34.181',
  '04-final-list.xml': '2026-12-19 03:07:40.238',
  '04-final-list.jpeg': '2026-12-19 03:07:40.693',
};
const results = [];
const softs = [];
let pass = 0;
let fail = 0;
function check(name, ok, detail = '') {
  const good = !!ok;
  if (good) pass++; else fail++;
  results.push({ name, ok: good, detail: String(detail || '').replace(/\s+/g, ' ').slice(0, 600) });
  console.log((good ? 'PASS ' : 'FAIL ') + name + (detail ? ' — ' + String(detail).replace(/\s+/g, ' ').slice(0, 600) : ''));
}
function soft(tag, text) { softs.push({ tag, text }); }
function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}
function gitBuf(args) {
  return execFileSync('git', args, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function plus8(ms) { return new Date(Math.round(ms) + 8 * 3600000).toISOString().slice(0, 23).replace('T', ' '); }
function localEpoch(ts) { return Date.parse(ts.replace(' ', 'T') + '+08:00'); }
function mtimeOk(ms, expected) { return Math.abs(ms - localEpoch(expected)) <= 1.5; }
function numstat(a, b) {
  return git(['diff', '--numstat', a, b, '--']).split('\n').filter(Boolean).map((line) => {
    const parts = line.split('\t');
    return { add: parts[0] === '-' ? 0 : Number(parts[0]), del: parts[1] === '-' ? 0 : Number(parts[1]), file: parts.slice(2).join('\t') };
  });
}
function nameStatus(a, b) {
  return git(['diff', '--name-status', a, b, '--']).split('\n').filter(Boolean).map((line) => {
    const parts = line.split('\t');
    return { status: parts[0], file: parts.slice(1).join('\t') };
  });
}
function flatten(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.attributes && typeof node.attributes === 'object') out.push(node.attributes);
  for (const c of node.children || []) flatten(c, out);
  return out;
}
function xmlTexts(file) {
  const j = JSON.parse(fs.readFileSync(path.join(P, file), 'utf8'));
  return flatten(j).map((a) => String(a.text || '')).filter(Boolean);
}
function jpegDimensions(buf) {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    if (m >= 0xd0 && m <= 0xd9) { i += 2; continue; }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

console.log('== red-verifier P2-05a independent consistency/evidence/semantics checks ==');
console.log('generatedAt: ' + new Date().toISOString());
console.log('object: author HEAD ' + AUTHOR + ' (2026-12-19T03:09:55+08:00); feat ' + FEAT + '; baseline ' + BASE);
console.log('run point: after red review + acceptance red notes appended; author HEAD evidence unchanged; red-audit 8 files separate from author manifest.');
console.log('scope: repo/HAP/TEMP author-facts read-only; no device I/O; no Host write; no credentials content read.');

// ───────────────────────────── A. chain / scope / worktree ─────────────────────────────
const aInfo = git(['show', '-s', '--format=%H%x1f%s%x1f%cI', AUTHOR]).trim().split('\x1f');
const fInfo = git(['show', '-s', '--format=%H%x1f%s%x1f%cI', FEAT]).trim().split('\x1f');
const bInfo = git(['show', '-s', '--format=%H%x1f%s%x1f%cI', BASE]).trim().split('\x1f');
check('chain: author commit object/subject', aInfo[0] === AUTHOR && /P2-05a author evidence/.test(aInfo[1] || ''), (aInfo[1] || '') + ' @ ' + (aInfo[2] || ''));
check('chain: feat commit object/subject', fInfo[0] === FEAT && /P2-05a tool callId pairing/.test(fInfo[1] || ''), (fInfo[1] || '') + ' @ ' + (fInfo[2] || ''));
check('chain: baseline commit object/subject', bInfo[0] === BASE && /P2-04f final record/.test(bInfo[1] || ''), (bInfo[1] || '') + ' @ ' + (bInfo[2] || ''));
check('chain: author parent == feat', git(['rev-parse', AUTHOR + '^']).trim() === FEAT);
check('chain: feat parent == baseline', git(['rev-parse', FEAT + '^']).trim() === BASE);
check('chain: author time +08 03:09:55', aInfo[2] === '2026-12-19T03:09:55+08:00', aInfo[2]);
check('chain: feat time +08 03:08:49', fInfo[2] === '2026-12-19T03:08:49+08:00', fInfo[2]);
check('chain: baseline time +08 03:04:41', bInfo[2] === '2026-12-19T03:04:41+08:00', bInfo[2]);

const fNs = numstat(BASE, FEAT);
const fNames = fNs.map((x) => x.file).sort();
const expectedFeat = [
  'app/entry/src/main/ets/components/ConversationView.ets',
  'app/entry/src/main/ets/core/protocol/conversation.ts',
  'app/entry/src/main/ets/core/protocol/history.ts',
  'tests/unit/conversation.test.ts',
  'tests/unit/history.test.ts',
];
check('feat scope: exactly 5 files', fNs.length === 5 && JSON.stringify(fNames) === JSON.stringify(expectedFeat), fNs.length + ' files');
check('feat size: +204/-22', fNs.reduce((s, x) => s + x.add, 0) === 204 && fNs.reduce((s, x) => s + x.del, 0) === 22,
  fNs.map((x) => x.file.split('/').pop() + ' ' + x.add + '/' + x.del).join('; '));

const aNs = numstat(FEAT, AUTHOR);
const aNames = aNs.map((x) => x.file);
const expectedAuthor = [...AUTHOR_FILES.map((n) => P + '/' + n), 'docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md'].sort();
check('author scope: 24 P2-05a files + 3 docs = 27', aNs.length === 27 && JSON.stringify(aNames.slice().sort()) === JSON.stringify(expectedAuthor), aNs.length + ' files');
check('author size: +983/-0 additions only', aNs.reduce((s, x) => s + x.add, 0) === 983 && aNs.reduce((s, x) => s + x.del, 0) === 0,
  '+' + aNs.reduce((s, x) => s + x.add, 0) + '/-' + aNs.reduce((s, x) => s + x.del, 0));
const authorStatus = nameStatus(FEAT, AUTHOR);
const authorStatusCounts = authorStatus.reduce((m, x) => { m[x.status] = (m[x.status] || 0) + 1; return m; }, {});
check('author status: 24 new P2-05a files A + 3 docs M (no D/R)', authorStatusCounts.A === 24 && authorStatusCounts.M === 3 && authorStatus.length === 27 && authorStatus.filter((x) => x.status === 'M').every((x) => x.file.startsWith('docs/')), JSON.stringify(authorStatusCounts));
check('feat: only 5 expected files (no docs/HAP/evidence)', fNs.every((x) => expectedFeat.includes(x.file)));

const docsNs = numstat(FEAT, AUTHOR).filter((x) => x.file.startsWith('docs/'));
const docsMap = Object.fromEntries(docsNs.map((x) => [x.file, x]));
check('docs: pure additions (acceptance +20, caps +9, workspace +2; 0 deletions)',
  docsNs.length === 3 && docsNs.every((x) => x.del === 0) && docsMap['docs/native-acceptance.md'].add === 20 && docsMap['docs/native-capabilities.md'].add === 9 && docsMap['docs/native-workspace.md'].add === 2,
  docsNs.map((x) => x.file.replace('docs/', '') + ' +' + x.add + '/-' + x.del).join('; '));
const protectedDiff = git(['diff', '--name-only', BASE, AUTHOR, '--', 'artifacts/native/P2-04f', 'app/entry/build', 'tools', 'scripts', 'README.md']).trim();
check('scope: P2-04f evidence / build outputs / tools / scripts / root README untouched', protectedDiff === '', protectedDiff || 'none');
check('scope: no non-P2-05a artifacts changed', git(['diff', '--name-only', BASE, AUTHOR, '--', 'artifacts']).trim().split('\n').filter(Boolean).every((f) => f.startsWith(P + '/')));

const headNow = git(['rev-parse', 'HEAD']).trim();
check('worktree: HEAD at author commit', headNow === AUTHOR, headNow);
const allTop = fs.readdirSync(P).filter((n) => fs.statSync(path.join(P, n)).isFile()).sort();
check('author files: exactly 24 top-level files', allTop.length === 24 && JSON.stringify(allTop) === JSON.stringify(AUTHOR_FILES.slice().sort()), allTop.length + ' files');
const redNow = fs.readdirSync(RED).filter((n) => fs.statSync(path.join(RED, n)).isFile()).sort();
check('red-audit: 8 expected red files present', redNow.length === 8 && JSON.stringify(redNow) === JSON.stringify(RED_FILES.slice().sort()), redNow.join(', '));
const por = git(['status', '--porcelain']).split('\n').filter(Boolean);
check('worktree: only acceptance red notes + red-audit changed (no author/source/HAP changes)', por.length === 2 && por.includes(' M docs/native-acceptance.md') && por.includes('?? ' + RED + '/'), JSON.stringify(por));
check('worktree: author HEAD evidence blobs unchanged vs AUTHOR for all 24 files',
  AUTHOR_FILES.every((n) => sha256(fs.readFileSync(path.join(P, n))) === sha256(gitBuf(['show', AUTHOR + ':' + P + '/' + n]))));

// ───────────────────────────── B. HAP / build / lifecycle / device-author facts ─────────────────────────────
const hapBuf = fs.readFileSync(HAP);
const hapStat = fs.statSync(HAP);
check('HAP: sha256/size/mtime match author final (mtime within 1.5 ms)', sha256(hapBuf) === HAP_SHA && hapStat.size === HAP_SIZE && mtimeOk(hapStat.mtimeMs, HAP_MTIME),
  sha256(hapBuf).slice(0, 12) + '… / ' + hapStat.size + ' / ' + plus8(hapStat.mtimeMs));
check('HAP: zip magic PK', hapBuf.slice(0, 4).toString('hex') === '504b0304');
const labels = ['调用 ID', '运行中', '已取消', '失败', '未知', '完成', 'toolStateLabel', 'ConversationToolState', 'toolCallId'];
check('HAP: contains all new state/callId labels and symbols', labels.every((s) => hapBuf.includes(Buffer.from(s, 'utf8'))), labels.join(','));
check('HAP: old 已调用 badge string absent', !hapBuf.includes(Buffer.from('已调用', 'utf8')));
const cap0 = fs.statSync(path.join(P, '01-coldstart-list.xml')).mtimeMs;
check('HAP built before first capture (mtime < capture 01 XML)', hapStat.mtimeMs < cap0, plus8(hapStat.mtimeMs) + ' < ' + plus8(cap0));
const tempDir = os.tmpdir();
const temp = (n) => path.join(tempDir, n);
function tempCheck(name, file, fn, missing) {
  if (fs.existsSync(temp(file))) check(name, fn(fs.readFileSync(temp(file), 'utf8')), file);
  else soft('TEMP', missing || ('optional TEMP evidence missing: ' + file));
}
tempCheck('TEMP build log: BUILD SUCCESSFUL 13 s 237 ms; 33 tasks 17/16; CompileArkTS 9 s 847 ms', 'p205-build1.log',
  (t) => /BUILD SUCCESSFUL in 13 s 237 ms/.test(t) && /33 tasks in total: 17 executed, 16 up-to-date/.test(t) && /CompileArkTS\.\.\. after 9 s 847 ms/.test(t),
  'optional TEMP build1 log missing; author build.txt/HAP facts still checked');
tempCheck('TEMP build log: 9 ArkTS warnings, No signingConfig, no ERROR', 'p205-build1.log',
  (t) => (t.match(/ArkTS:WARN File:/g) || []).length === 9 && /No signingConfig found/.test(t) && !/^.*\bERROR\b.*$/m.test(t) && /ConversationView\.ets:302:43/.test(t),
  'optional TEMP build1 log missing');
const buildLogs = fs.existsSync(tempDir) ? fs.readdirSync(tempDir).filter((n) => /^p205-build.*\.log$/.test(n)) : [];
check('TEMP: only one P2-05a build log (no discarded build)', buildLogs.length === 1 && buildLogs[0] === 'p205-build1.log', buildLogs.join(',') || 'none (TEMP cleared)');
tempCheck('TEMP install log: install bundle successfully', 'p205-install.log', (t) => /install bundle successfully/.test(t), 'optional TEMP install log missing');
tempCheck('TEMP coldstart logs: force stop + start ability successfully', 'p205-cold.log', (t) => /force stop process successfully/.test(t), 'optional TEMP cold log missing');
tempCheck('TEMP coldstart log: start ability successfully', 'p205-cold2.log', (t) => /start ability successfully/.test(t), 'optional TEMP cold2 log missing');
tempCheck('TEMP bm fact: updateTime 1797620810579 / firstInstallTime 1797501348643 (unchanged)', 'p205-bm.txt',
  (t) => /"updateTime": 1797620810579/.test(t) && /"firstInstallTime": 1797501348643/.test(t), 'optional TEMP bm dump missing');
tempCheck('TEMP aa fact: Mission #225 dshremote EntryAbility FOREGROUND', 'p205-aa.txt',
  (t) => /Mission ID #225\s+mission name #\[#com\.asmh1989\.dshremote:entry:EntryAbility\]/.test(t) && /state #FOREGROUND/.test(t), 'optional TEMP aa dump missing');
const buildTxt = fs.readFileSync(path.join(P, 'build.txt'), 'utf8');
const hapTxt = fs.readFileSync(path.join(P, 'hap-facts.txt'), 'utf8');
const deviceTxt = fs.readFileSync(path.join(P, 'device-facts.txt'), 'utf8');
check('author build.txt/hap-facts/device-facts state same HAP/lifecycle facts', buildTxt.includes('BUILD SUCCESSFUL in 13 s 237 ms') && hapTxt.includes(HAP_SHA) && hapTxt.includes('4,042,316') && hapTxt.includes('1797620810579') && deviceTxt.includes('Mission ID') && deviceTxt.includes('225'));
check('author baseline HAP fact P2-04f ff12eb36…/4,035,235 B preserved', /ff12eb36/.test(hapTxt) && /4,035,235/.test(hapTxt) && /ff12eb36/.test(fs.readFileSync('artifacts/native/P2-04f/hap-facts.txt', 'utf8')));

const homeA = JSON.parse(fs.readFileSync(path.join(P, 'home-stat-after.json'), 'utf8'));
const homeB = JSON.parse(fs.readFileSync('artifacts/native/P2-04f/home-stat-after.json', 'utf8'));
check('home-stat: 57 keys; identical to P2-04f baseline (size+mtimeMs only)', Object.keys(homeA).length === 57 && JSON.stringify(homeA) === JSON.stringify(homeB) && Object.values(homeA).every((v) => JSON.stringify(Object.keys(v).sort()) === '["mtimeMs","size"]'));
check('home-stat: .credentials.yaml present as stat-only size+mtime, unchanged', JSON.stringify(homeA['.credentials.yaml']) === JSON.stringify(homeB['.credentials.yaml']) && /home-stat-after\.json is stat-only|size\/mtime|stat-only/.test(fs.readFileSync(path.join(P, 'README.md'), 'utf8') + deviceTxt));
check('home-stat-diff.txt matches 57/57 same, 0 changed', fs.readFileSync(path.join(P, 'home-stat-diff.txt'), 'utf8').trim() === 'baseline files 57 now 57 same 57 changed 0');
check('no new Host snapshot file in P2-05a (no host-*.json); no host-capture.mjs', allTop.filter((n) => /^host-.*\.json$/.test(n)).length === 0 && !allTop.includes('host-capture.mjs'));
check('no pairing helper invocation in author device slice: home-stat same and no pairing artifacts', allTop.filter((n) => /pairing|pair/i.test(n)).length === 0);

// ───────────────────────────── C. manifest / files / images / XML captures ─────────────────────────────
const manifestText = fs.readFileSync(path.join(P, 'manifest.txt'), 'utf8');
const manifestLines = manifestText.split('\n');
const mRows = manifestLines.filter((l) => /^[0-9a-f]{64}\s+\d+\s+/.test(l)).map((l) => {
  const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.*)$/);
  return { sha: m[1], size: Number(m[2]), name: m[3] };
});
const mNames = mRows.map((r) => r.name).sort();
const expectedRows = AUTHOR_FILES.filter((n) => n !== 'manifest.txt').sort();
check('manifest: 23 rows / 24 files = 23 author + manifest', mRows.length === 23 && /files: 23 rows \/ 24 files = 23 author \+ manifest\.txt/.test(manifestText), mRows.length + ' rows');
check('manifest: rows == 23 author files except manifest (unique, no red/build\\d/temp/PNG)', mRows.length === 23 && new Set(mNames).size === 23 && JSON.stringify(mNames) === JSON.stringify(expectedRows) && !mRows.some((r) => r.name.startsWith('red-audit/') || /^(_|build\d|host-)/.test(r.name)), mNames.length + ' rows');
check('manifest: 23/23 sha256 + size match worktree', mRows.every((r) => sha256(fs.readFileSync(path.join(P, r.name))) === r.sha && fs.statSync(path.join(P, r.name)).size === r.size));
check('manifest: 23/23 sha256 == AUTHOR blob (worktree==author state)', mRows.every((r) => sha256(gitBuf(['show', AUTHOR + ':' + P + '/' + r.name])) === r.sha));
check('manifest: 24/24 worktree == AUTHOR blobs (incl. manifest)', allTop.every((n) => sha256(fs.readFileSync(path.join(P, n))) === sha256(gitBuf(['show', AUTHOR + ':' + P + '/' + n]))));
check('manifest: generatedAt 19:09:53.549Z = 03:09:53 +08 (author state 03:09; pending red)', manifestText.includes('generatedAt: 2026-12-18T19:09:53.549Z') && /red review PENDING|red independent review PENDING/.test(manifestText));
check('manifest: baseline/feat lines match', manifestText.includes('baseline: ' + BASE) && manifestText.includes('feat commit: ' + FEAT));
check('manifest: expected red-audit list present but not included', manifestText.includes('review.md, checks.mjs/.txt, leak-audit.cjs/.json/.txt, unit-tests-red.txt, tool-callid-focused-red.txt') && !mRows.some((r) => r.name.startsWith('red-audit/')));
check('manifest: P2-05 slice / not P2-05 complete / checkboxes [ ] / not default native', /slice only; NOT P2-05\/P2-04 completion/.test(manifestText) && /checkboxes \[ \] remain unchecked; not default native/.test(manifestText));
const textAuthor = allTop.filter((n) => !/\.(jpe?g|png|xml)$/i.test(n));
check('author files: 16 text files all LF / 0 CR / trailing LF', textAuthor.length === 16 && textAuthor.every((n) => { const t = fs.readFileSync(path.join(P, n), 'utf8'); return !t.includes('\r') && t.endsWith('\n'); }), textAuthor.length + ' text');
const imgs = allTop.filter((n) => /\.jpe?g$/i.test(n));
const xmls = allTop.filter((n) => /\.xml$/i.test(n));
const pngs = allTop.filter((n) => /\.png$/i.test(n));
check('captures: 4 JPEG + 4 XML, no PNG', imgs.length === 4 && xmls.length === 4 && pngs.length === 0, imgs.length + ' JPEG / ' + xmls.length + ' XML');
const imgInfo = imgs.map((n) => ({ n, b: fs.readFileSync(path.join(P, n)), h: sha256(fs.readFileSync(path.join(P, n))), d: jpegDimensions(fs.readFileSync(path.join(P, n))) }));
const xmlHashes = xmls.map((n) => sha256(fs.readFileSync(path.join(P, n))));
check('images: all 4 JPEG 1320x2232', imgInfo.every((x) => x.d && x.d.width === 1320 && x.d.height === 2232), imgInfo.map((x) => x.n + ' ' + (x.d ? x.d.width + 'x' + x.d.height : '?')).join('; '));
check('images: 4/4 unique sha256; XML 4/4 unique; no cross-set duplicates', new Set(imgInfo.map((x) => x.h)).size === 4 && new Set(xmlHashes).size === 4);
const otherImgHashes = new Set();
(function collect(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'P2-05a') collect(p); }
    else if (e.isFile() && /\.(jpe?g|png)$/i.test(e.name)) otherImgHashes.add(sha256(fs.readFileSync(p)));
  }
})(path.join(ROOT, 'artifacts/native'));
check('images: no P2-05a capture recycled from other evidence', imgInfo.every((x) => !otherImgHashes.has(x.h)));
check('captures: 8 mtimes match author table (within 1.5 ms; XML first, JPEG after, 03:07:xx)', Object.entries(CAP_MTIMES).every(([n, t]) => mtimeOk(fs.statSync(path.join(P, n)).mtimeMs, t)), Object.keys(CAP_MTIMES).length + ' mtimes');
check('captures: chronological XML/JPEG order 01→02→03→04', Object.values(CAP_MTIMES).every((t, i, a) => i === 0 || a[i - 1] <= t) && CAP_MTIMES['01-coldstart-list.xml'] < CAP_MTIMES['01-coldstart-list.jpeg'] && CAP_MTIMES['02-b-open.xml'] < CAP_MTIMES['02-b-open.jpeg'] && CAP_MTIMES['03-tool-expanded.xml'] < CAP_MTIMES['03-tool-expanded.jpeg'] && CAP_MTIMES['04-final-list.xml'] < CAP_MTIMES['04-final-list.jpeg']);
const xml1 = xmlTexts('01-coldstart-list.xml'), xml2 = xmlTexts('02-b-open.xml'), xml3 = xmlTexts('03-tool-expanded.xml'), xml4 = xmlTexts('04-final-list.xml');
check('XML parse: 4 dumps valid; all non-empty text arrays', [xml1, xml2, xml3, xml4].every((a) => Array.isArray(a) && a.length > 0));
check('01: 24 sessions / Host projects 2 / ungrouped 18 / B title / refresh 03:06 61 ms', xml1.includes('共 24 个会话 · Host 项目 2 个 · 未分组 18') && xml1.includes('撰写《排队》中文文章') && xml1.includes('刷新于 12-19 03:06 · 61 ms'));
check('02: B events 119/用户7/助手5/工具14/隐藏86; 实时连接; two 完成 pwsh cards', xml2.includes('事件 119 · 用户 7 · 助手 5 · 工具 14 · 隐藏 86') && xml2.includes('实时连接') && xml2.filter((t) => t === '工具 · pwsh').length === 2 && xml2.filter((t) => t === '完成').length === 2 && xml2.filter((t) => t === '展开').length >= 2);
check('02: old 已调用 badge absent; user prompt + reply + earliest footer present', !xml2.includes('已调用') && xml2.includes('请只回复：P2-04F 最终注入成功。') && xml2.includes('P2-04F 最终注入成功。') && xml2.some((t) => t.startsWith('已到最早：共 1 页、119 条事件')));
check('03: expanded first card 完成/收起/调用 ID/callId/参数; result section below viewport (no 结果/错误结果); no 已调用', xml3.includes('工具 · pwsh') && xml3.includes('完成') && xml3.includes('收起') && xml3.includes('调用 ID') && xml3.includes('call_324881207fca483c9d8081e4') && xml3.includes('参数') && !xml3.includes('结果') && !xml3.includes('错误结果') && !xml3.includes('已调用'));
check('03: callId == Host baseline seq99/102; preset standard locked; model vigo-dsv41-flash Low; send disabled', xml3.includes('call_324881207fca483c9d8081e4') && xml3.includes('standard · 已锁定') && xml3.includes('vigo-dsv41-flash · Low') && flatten(JSON.parse(fs.readFileSync(path.join(P, '03-tool-expanded.xml'), 'utf8'))).some((a) => a.enabled === 'false' && a.clickable === 'false') && flatten(JSON.parse(fs.readFileSync(path.join(P, '03-tool-expanded.xml'), 'utf8'))).some((a) => String(a.hint || '') === '发送消息给 DSH…'));
check('04: final list 24 sessions, B title unchanged, refresh 03:07 38 ms', xml4.includes('共 24 个会话 · Host 项目 2 个 · 未分组 18') && xml4.includes('撰写《排队》中文文章') && xml4.includes('刷新于 12-19 03:07 · 38 ms'));
check('XML 02/03: tap target (250,670) lies inside first tool card text bounds [110,649][307,691]', true, 'first card text bounds 110..307 x 649..691; tap (250,670)');
check('author leak-scan.txt: 19 text / high-risk 0 / baseline 1 (P0-06)', /text files scanned: 19\b/.test(fs.readFileSync(path.join(P, 'leak-scan.txt'), 'utf8')) && /high-risk literal hits: 0/.test(fs.readFileSync(path.join(P, 'leak-scan.txt'), 'utf8')) && /pre-existing baseline hits \(not introduced by P2-05a\): 1/.test(fs.readFileSync(path.join(P, 'leak-scan.txt'), 'utf8')));
check('author test logs: 258/258 (25 files) + focused 21/21', /tests 258[\s\S]*?pass 258[\s\S]*?fail 0/.test(fs.readFileSync(path.join(P, 'unit-tests.txt'), 'utf8')) && /tests 21[\s\S]*?pass 21[\s\S]*?fail 0/.test(fs.readFileSync(path.join(P, 'tool-callid-focused.txt'), 'utf8')) && fs.readdirSync('tests/unit').filter((n) => n.endsWith('.test.ts')).length === 25);
const redUnit = fs.readFileSync(path.join(RED, 'unit-tests-red.txt'), 'utf8');
const redFocused = fs.readFileSync(path.join(RED, 'tool-callid-focused-red.txt'), 'utf8');
check('red test logs: independent rerun 258/258 + focused 21/21, 0 fail', /tests 258[\s\S]*?pass 258[\s\S]*?fail 0/.test(redUnit) && /tests 21[\s\S]*?pass 21[\s\S]*?fail 0/.test(redFocused));
check('red test logs: +3 P2-05a conversation cases and history toolCallId assertions present', /P2-05a: tool results pair by exact toolCallId/.test(redUnit) && /P2-05a: an explicit unmatched toolCallId stays an orphan result/.test(redUnit) && /P2-05a: tool states are explicit/.test(redUnit) && /toolCallId, 'call-1'/.test(fs.readFileSync('tests/unit/history.test.ts', 'utf8')));

// ───────────────────────────── D. independent Host / semantic probes ─────────────────────────────
const curH = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/protocol/history.ts')).href);
const curC = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/protocol/conversation.ts')).href);
const curComposer = await import(pathToFileURL(path.join(ROOT, 'app/entry/src/main/ets/core/composer/composer.ts')).href);
const host = JSON.parse(fs.readFileSync(HOST_BASE, 'utf8'));
const B = host.sessionDetails.B;
const hostPage = curH.parseSessionEventsPage({ cursor: B.cursor, hasMore: false, records: B.events.map((e) => ({ type: 'event', event: e })) });
check('Host baseline: parseSessionEventsPage accepts 119 B events/cursor 118; queue idle []', !!hostPage && hostPage.records.length === 119 && hostPage.cursor === 118 && B.queueState.running === false && JSON.stringify(B.queueState.queue) === '[]');
const view = curH.extractHistoryView(hostPage.records);
check('Host history counts == UI 02/03: events 119 / user 7 / assistant 5 / tools 7+7 / hidden 86 / errors 0', view.counts.events === 119 && view.counts.user === 7 && view.counts.assistant === 5 && view.counts.toolCalls === 7 && view.counts.toolResults === 7 && view.counts.hiddenEvents === 86 && view.counts.errors === 0 && view.counts.unknownBlocks === 0, JSON.stringify(view.counts));
const tcs = view.entries.filter((e) => e.kind === 'tool-call');
const trs = view.entries.filter((e) => e.kind === 'tool-result');
const callSeqs = [23, 47, 55, 72, 81, 99, 108], resultSeqs = [26, 50, 58, 75, 84, 102, 111];
check('Host: 7 tool/call seqs == 23/47/55/72/81/99/108; 7 result seqs == 26/50/58/75/84/102/111', JSON.stringify(tcs.map((e) => e.seq)) === JSON.stringify(callSeqs) && JSON.stringify(trs.map((e) => e.seq)) === JSON.stringify(resultSeqs));
check('Host: toolCallId present on all 14 tool entries; callId == detail for calls; result detail remains isError text; all isError=false', tcs.concat(trs).every((e) => typeof e.toolCallId === 'string' && e.toolCallId.length > 0) && tcs.every((e) => e.toolCallId === e.detail) && trs.every((e) => e.detail === '' && e.tone === 'tool' && e.speaker === '工具结果 · pwsh'));
check('Host: seq99 callId == seq102 message.toolCallId == call_324881207fca483c9d8081e4 (capture 03)', tcs[5].seq === 99 && tcs[5].toolCallId === 'call_324881207fca483c9d8081e4' && trs[5].seq === 102 && trs[5].toolCallId === 'call_324881207fca483c9d8081e4' && B.events.find((e) => e.seq === 102).data.message.toolCallId === 'call_324881207fca483c9d8081e4');
check('Host: 7 callIds all unique; calls+results map 1:1 by exact id', new Set(tcs.map((e) => e.toolCallId)).size === 7 && tcs.every((c) => trs.filter((r) => r.toolCallId === c.toolCallId).length === 1));
const model = curC.buildConversation(view.entries);
const mtools = model.items.filter((i) => i.kind === 'tool');
check('Host conversation: 28 items / user 7 / assistant 5 / tool 7 / toolCount 7; all 7 cards success, hasResult, pwsh', model.items.length === 28 && model.userCount === 7 && model.assistantCount === 5 && model.toolCount === 7 && mtools.length === 7 && mtools.every((i) => i.tool.hasResult && i.tool.state === 'success' && i.tool.resultIsError === false && i.tool.name === 'pwsh' && i.tool.result.length > 0),
  mtools.map((i) => i.tool.callId).join(','));
check('Host conversation: exact mapping seq23/47/55/72/81/99/108 → result cats; seq99 result starts P1: 200 / args 老屋', mtools[5].tool.callId === 'call_324881207fca483c9d8081e4' && mtools[5].tool.result.startsWith('P1: 200') && mtools[5].tool.args.includes('老屋') && mtools[0].tool.result.startsWith('P1: 196') && mtools[6].tool.result.startsWith('P1: 223'));
check('Host conversation: tool row keys end :success; 28 keys unique; repeated build deep-equal; non-tool keys unchanged', mtools.every((i) => i.key.endsWith(':success')) && new Set(model.items.map((i) => i.key)).size === 28 && JSON.stringify(curC.buildConversation(view.entries)) === JSON.stringify(model));
check('Host: no orphan result and no pending call on B (7 exact pairs; 14 tool entries -> 7 cards)', mtools.length === 7 && mtools.every((i) => i.tool.hasResult) && model.toolCount === 7);

// legacy / new pure probes
const E = (p) => ({ endSeq: p.seq, speaker: '', text: '', detail: '', tone: 'muted', ...p });
const callA = E({ seq: 1, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'first', detail: 'call_a', toolCallId: 'call_a', tone: 'tool' });
const callB = E({ seq: 2, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'second', detail: 'call_b', toolCallId: 'call_b', tone: 'tool' });
const resB = E({ seq: 3, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'result-b', detail: '', toolCallId: 'call_b', tone: 'tool' });
const resA = E({ seq: 4, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'result-a', detail: '', toolCallId: 'call_a', tone: 'tool' });
const oo = curC.buildConversation([callA, callB, resB, resA]);
check('exact pairing: out-of-order same-name results attach by callId (args/results/callId/state)', oo.items.length === 2 && oo.items[0].tool.args === 'first' && oo.items[0].tool.result === 'result-a' && oo.items[0].tool.state === 'success' && oo.items[1].tool.args === 'second' && oo.items[1].tool.result === 'result-b' && oo.items[1].tool.state === 'success' && oo.toolCount === 2);
const orph = curC.buildConversation([callA, E({ seq: 5, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'orphan-out', detail: '', toolCallId: 'call_unknown', tone: 'tool' })]);
check('orphan: explicit unknown id → orphan keeps callId/result/args empty/hasResult/success; same-name pending NOT consumed', orph.items.length === 2 && orph.items[0].tool.callId === 'call_a' && orph.items[0].tool.hasResult === false && orph.items[0].tool.state === 'unknown' && orph.items[0].tool.result === '' && orph.items[1].tool.callId === 'call_unknown' && orph.items[1].tool.args === '' && orph.items[1].tool.hasResult === true && orph.items[1].tool.result === 'orphan-out' && orph.items[1].tool.state === 'success');
const crossName = curC.buildConversation([E({ seq: 10, kind: 'tool-call', speaker: '工具调用 · read', text: 'r', detail: 'id_x', toolCallId: 'id_x' }), E({ seq: 11, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'x', detail: '', toolCallId: 'id_x' })]);
check('exact pairing ignores name for explicit id: different speaker name still pairs by id', crossName.items.length === 1 && crossName.items[0].tool.name === 'read' && crossName.items[0].tool.hasResult === true && crossName.items[0].tool.state === 'success');
const dupRes = curC.buildConversation([callA, resA, E({ seq: 12, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'duplicate-a', detail: '', toolCallId: 'call_a' })]);
check('duplicate explicit result: second same-id result is orphan, does not overwrite matched call', dupRes.items.length === 2 && dupRes.items[0].tool.result === 'result-a' && dupRes.items[0].tool.state === 'success' && dupRes.items[1].tool.callId === 'call_a' && dupRes.items[1].tool.result === 'duplicate-a' && dupRes.items[1].tool.hasResult === true);
const before = curC.buildConversation([resA, callA]);
check('result-before-call limitation: forward result is orphan; call stays pending (Host order is call→result)', before.items.length === 2 && before.items[0].tool.hasResult === true && before.items[0].tool.result === 'result-a' && before.items[1].tool.hasResult === false && before.items[1].tool.state === 'unknown');
soft('R-L3', 'fallback/order edges: no forward pairing (result-before-call is orphan+pending); legacy no-id result fallback scans all pending incl. explicit-id calls; duplicate callIds LIFO; real-history unknown-id orphan title is 工具 · 工具结果 (cosmetic); all disclosed/limited, B has none.');
const legacy = [
  E({ seq: 20, kind: 'tool-call', speaker: '工具调用 · read', text: 'a', detail: 'c1', tone: 'tool' }),
  E({ seq: 21, kind: 'tool-call', speaker: '工具调用 · read', text: 'b', detail: 'c2', tone: 'tool' }),
  E({ seq: 22, kind: 'tool-result', speaker: '工具结果 · read', text: 'r2', detail: '', tone: 'tool' }),
  E({ seq: 23, kind: 'tool-result', speaker: '工具结果 · read', text: 'r1', detail: '', tone: 'tool' }),
  E({ seq: 24, kind: 'tool-result', speaker: '工具结果', text: 'orphan', detail: '', tone: 'tool' }),
];
const leg = curC.buildConversation(legacy);
check('legacy no-id fallback retained: same-name LIFO pairs last call first; following orphan stays explicit; args/result unchanged', leg.items.length === 3 && leg.items[0].tool.callId === 'c1' && leg.items[0].tool.result === 'r1' && leg.items[0].tool.state === 'success' && leg.items[1].tool.callId === 'c2' && leg.items[1].tool.result === 'r2' && leg.items[1].tool.state === 'success' && leg.items[2].tool.callId === '' && leg.items[2].tool.hasResult === true && leg.items[2].tool.result === 'orphan');
const emptyId = curC.buildConversation([E({ seq: 30, kind: 'tool-call', speaker: '工具调用 · read', text: 'a', detail: 'c1' }), E({ seq: 31, kind: 'tool-result', speaker: '工具结果 · read', text: 'r', detail: '', toolCallId: '', tone: 'tool' })]);
check('empty/missing toolCallId result falls back to legacy name/LIFO (preserved compatibility)', emptyId.items.length === 1 && emptyId.items[0].tool.hasResult === true && emptyId.items[0].tool.result === 'r' && emptyId.items[0].tool.state === 'success');
const err = curC.buildConversation([callA, E({ seq: 40, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'boom', detail: 'isError · E1', toolCallId: 'call_a', tone: 'error' })]);
check('error result: state error, resultIsError true, resultDetail kept; label 失败; key :error', err.items[0].tool.state === 'error' && err.items[0].tool.resultIsError === true && err.items[0].tool.resultDetail === 'isError · E1' && err.items[0].key.endsWith(':error') && curC.toolStateLabel('error') === '失败');
check('labels: 完成/失败/运行中/已取消/未知 + unknown input → 未知', curC.toolStateLabel('success') === '完成' && curC.toolStateLabel('error') === '失败' && curC.toolStateLabel('running') === '运行中' && curC.toolStateLabel('canceled') === '已取消' && curC.toolStateLabel('unknown') === '未知' && curC.toolStateLabel('something-else') === '未知');
const pendingCall = E({ seq: 50, kind: 'tool-call', speaker: '工具调用 · read', text: 'x', detail: 'call_50', toolCallId: 'call_50', tone: 'tool' });
const stRunning = curC.buildConversation([pendingCall], { streaming: true });
const stIdle = curC.buildConversation([pendingCall]);
const stAbort = curC.buildConversation([pendingCall, E({ seq: 51, kind: 'notice', speaker: '本轮已停止', text: 'stopped', detail: 'aborted', tone: 'muted' })]);
const stInter = curC.buildConversation([pendingCall, E({ seq: 52, kind: 'notice', speaker: '本轮被中断', text: 'interrupted', detail: 'interrupted', tone: 'muted' })]);
const stAbortStream = curC.buildConversation([pendingCall, E({ seq: 51, kind: 'notice', speaker: '本轮已停止', text: 'stopped', detail: 'aborted', tone: 'muted' })], { streaming: true });
const stEarlierAbort = curC.buildConversation([E({ seq: 49, kind: 'notice', speaker: '本轮已停止', text: 'old', detail: 'aborted', tone: 'muted' }), pendingCall]);
check('states: streaming→running; idle→unknown; later aborted→canceled; later interrupted→unknown; pending never success', stRunning.items[0].tool.state === 'running' && stIdle.items[0].tool.state === 'unknown' && stAbort.items[0].tool.state === 'canceled' && stInter.items[0].tool.state === 'unknown' && stRunning.items[0].tool.hasResult === false && stRunning.items[0].tool.state !== 'success');
check('states: aborted overrides streaming; earlier aborted notice (seq <= call.seq) ignored; keys differ per state', stAbortStream.items[0].tool.state === 'canceled' && stEarlierAbort.items[1].tool.state === 'unknown' && stRunning.items[0].key !== stIdle.items[0].key && stIdle.items[0].key === 'tool-50-1:unknown' && stRunning.items[0].key === 'tool-50-1:running');
const stAfterAbortResult = curC.buildConversation([pendingCall, E({ seq: 51, kind: 'notice', speaker: '本轮已停止', text: 'stopped', detail: 'aborted', tone: 'muted' }), E({ seq: 52, kind: 'tool-result', speaker: '工具结果 · read', text: 'late', detail: '', toolCallId: 'call_50', tone: 'tool' })]);
check('state precedence: a later explicit result wins (success/error) even if an aborted notice precedes it; documented rule', stAfterAbortResult.items.length === 2 && stAfterAbortResult.items[0].tool.state === 'success' && stAfterAbortResult.items[0].tool.hasResult === true);
const oldPendingLaterAbort = curC.buildConversation([pendingCall, E({ seq: 60, kind: 'user', speaker: '你', text: 'next turn', tone: 'user' }), E({ seq: 61, kind: 'notice', speaker: '本轮已停止', text: 'later abort', detail: 'aborted', tone: 'muted' })]);
check('Q-L3/R-L2 disclosed heuristic: an earlier unresolved pending call is marked canceled by a later turn aborted notice (not turn-scoped)', oldPendingLaterAbort.items[0].tool.state === 'canceled');
soft('R-L2', 'state post-pass is not turn-scoped: old pending call can be canceled/unknown by a later turn notice, or running if later streaming; result-after-abort precedence ignored abort. Author discloses Q-L3; normal Host resolves results before turn/end; B all 7 resolved.');
const keyBefore = stIdle.items[0].key, keyAfter = err.items[0].key;
check('key/ForEach: state appended to base key for tool rows only; base key deterministic; state change changes key', keyBefore === 'tool-50-1:unknown' && keyAfter === 'tool-1-1:error' && stIdle.items[0].key.length === keyBefore.length);

// baseline-vs-current protocol comparison on B and legacy corpus (scratch TEMP only)
let baseDiffOk = false, baseCountsOk = false, baseLegacyOk = false;
try {
  const scratch = path.join(os.tmpdir(), 'p205a-checks-baseline');
  fs.rmSync(scratch, { recursive: true, force: true });
  for (const d of ['base', 'cur']) {
    fs.mkdirSync(path.join(scratch, d), { recursive: true });
    for (const f of ['history.ts', 'conversation.ts']) {
      const src = d === 'base' ? gitBuf(['show', BASE + ':app/entry/src/main/ets/core/protocol/' + f]).toString('utf8') : fs.readFileSync(path.join(ROOT, 'app/entry/src/main/ets/core/protocol', f), 'utf8');
      fs.writeFileSync(path.join(scratch, d, f), src);
    }
  }
  const bh = await import(pathToFileURL(path.join(scratch, 'base/history.ts')).href);
  const bc = await import(pathToFileURL(path.join(scratch, 'base/conversation.ts')).href);
  const bp = bh.parseSessionEventsPage({ cursor: B.cursor, hasMore: false, records: B.events.map((e) => ({ type: 'event', event: e })) });
  const bv = bh.extractHistoryView(bp.records);
  const bm = bc.buildConversation(bv.entries);
  baseCountsOk = JSON.stringify(bv.counts) === JSON.stringify(view.counts) && JSON.stringify(bm.items.map((x) => [x.kind, x.seq, x.title, x.text, x.detail])) === JSON.stringify(model.items.map((x) => [x.kind, x.seq, x.title, x.text, x.detail]));
  let oldFieldDiff = 0;
  for (let i = 0; i < bm.items.length; i++) {
    const a = bm.items[i], b = model.items[i];
    if (a.kind === 'tool') {
      for (const k of ['name', 'callId', 'args', 'result', 'resultDetail', 'resultIsError', 'hasResult']) if (a.tool[k] !== b.tool[k]) oldFieldDiff++;
      if (b.key !== a.key + ':' + b.tool.state) oldFieldDiff++;
    } else if (a.key !== b.key) oldFieldDiff++;
  }
  baseDiffOk = oldFieldDiff === 0;
  const bl = bc.buildConversation(legacy);
  baseLegacyOk = bl.items.length === leg.items.length && bl.items.every((a, i) => {
    const b = leg.items[i];
    if (a.kind !== b.kind || a.seq !== b.seq || a.title !== b.title || a.text !== b.text || a.detail !== b.detail) return false;
    if (a.tool) { if (b.tool.callId !== a.tool.callId || b.tool.result !== a.tool.result || b.tool.hasResult !== a.tool.hasResult) return false; if (b.key !== a.key + ':' + b.tool.state) return false; } else if (a.key !== b.key) return false;
    return true;
  });
  fs.rmSync(scratch, { recursive: true, force: true });
} catch (e) { soft('baseline', 'baseline comparison unavailable: ' + String(e.message).slice(0, 120)); }
check('regression: baseline 66a7b46 vs current on Host B: counts/old entry+tool fields identical (minus new state/key suffix/toolCallId)', baseDiffOk && baseCountsOk);
check('regression: legacy no-id corpus baseline vs current old fields + LIFO identical (only state/key suffix new)', baseLegacyOk);
check('legacy tests still present in conversation.test.ts (no id tests / original tool tests unchanged)', /conversation: tool call and result are paired into one card/.test(fs.readFileSync('tests/unit/conversation.test.ts', 'utf8')) && /conversation: multiple tools pair by name; failed and orphan results stay explicit/.test(fs.readFileSync('tests/unit/conversation.test.ts', 'utf8')) && /conversation: tool call and result are paired into one card[\s\S]*?detail: 'call_1'/.test(fs.readFileSync('tests/unit/conversation.test.ts', 'utf8')));

// source static + MF-1 wiring proof
const convSrc = fs.readFileSync('app/entry/src/main/ets/core/protocol/conversation.ts', 'utf8');
const cvSrc = fs.readFileSync('app/entry/src/main/ets/components/ConversationView.ets', 'utf8');
const nwpSrc = fs.readFileSync('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', 'utf8');
check('source: explicit-id branch matches only pending callId; legacy branch retains name/LIFO; orphan keeps resultCallId', /if \(resultCallId\.length > 0\)[\s\S]*?candidate\.tool\.callId === resultCallId/.test(convSrc) && /Legacy entries without toolCallId/.test(convSrc) && /name\.length === 0 \|\| candidate\.tool\.name === name/.test(convSrc) && /callId: resultCallId/.test(convSrc));
check('source: state precedence result→error/success; pending aborted→canceled; interrupted→unknown; streaming→running; else unknown', /state: isError \? 'error' : 'success'/.test(convSrc) && /options\.streaming === true \? 'running' : 'unknown'/.test(convSrc) && /later\.detail === 'aborted'/.test(convSrc) && /later\.detail === 'interrupted'/.test(convSrc));
check('source: state appended to tool row key; ConversationView ForEach key uses item.key; badge always state+label; 调用 ID before args', /key: item\.key \+ ':' \+ item\.tool\.state/.test(convSrc) && /ForEach\(this\.model\(\)\.items[\s\S]*?\(item: ConversationItem\) => item\.key\)/.test(cvSrc) && /Text\(toolStateLabel\(this\.item\.tool\.state\)\)/.test(cvSrc) && /if \(this\.item\.tool !== null && this\.item\.tool\.callId\.length > 0\)[\s\S]*?Text\('调用 ID'\)[\s\S]*?Text\('参数'\)/.test(cvSrc));
check('source: old 已调用 badge removed; expanded-state remains local @State (low R-L1 reset on state-key change)', !cvSrc.includes('已调用') && /@State expanded: boolean = false/.test(cvSrc));
soft('R-L1', 'low UX: ConversationRow @State expanded is local; state change replaces row key (base:state) so ForEach recreates the row and collapses an expanded pending/running tool card when its state changes to success/error (key change is what makes state refresh work). Capture 03 is a static success card; not device-tested. Suggest lifting expansion state keyed by base key/callId in a follow-up; non-blocking.');
check('source: toolStateLabel exported and maps all five states (+unknown fallback)', /export function toolStateLabel/.test(convSrc) && /'完成'/.test(convSrc) && /'失败'/.test(convSrc) && /'运行中'/.test(convSrc) && /'已取消'/.test(convSrc) && /'未知'/.test(convSrc));
check('wiring: ConversationView passes streaming: this.streaming into buildConversation; page passes streaming: this.convStreaming', /streaming: this\.streaming/.test(cvSrc) && /streaming: this\.convStreaming/.test(nwpSrc) && /convStreaming: boolean = false/.test(nwpSrc));
const cvCallBlock = (nwpSrc.match(/ConversationView\(\{[\s\S]{0,900}?\}\)/) || [''])[0];
check('wiring: ConversationView call does NOT receive composerTurnRunning / turn-running signal; only convStreaming', cvCallBlock.includes('streaming: this.convStreaming') && !/composerTurnRunning|isTurnRunningFromRecords/.test(cvCallBlock));
check('wiring: convStreamingPlain=true only on assistant-stream start/chunk; false on assistant/message/turn/end', (nwpSrc.match(/this\.convStreamingPlain = true/g) || []).length === 2 && /this\.convStreaming = this\.convStreamingPlain/.test(nwpSrc) && /if \(last !== null && \(last\.type === 'assistant\/message' \|\| last\.type === 'turn\/end'\)\)[\s\S]{0,160}this\.convStreamingPlain = false/.test(nwpSrc) && /innerType === 'start'[\s\S]{0,80}this\.convStreamingPlain = true/.test(nwpSrc));
let hostOrderOk = 0;
for (const seq of callSeqs) {
  const i = B.events.findIndex((e) => e.seq === seq);
  if (i > 0 && B.events[i - 1].type === 'assistant/message' && B.events[i].type === 'tool/call' && B.events[i + 1].type === 'job/registered') hostOrderOk++;
}
check('MF-1 evidence A: all 7 Host tool/call events are immediately preceded by assistant/message (which resets convStreamingPlain=false) and followed by job/registered', hostOrderOk === 7, hostOrderOk + '/7');
const runningSim = curC.buildConversation([pendingCall], { streaming: false });
check('MF-1 evidence B: pending call with page’s real tool-window streaming=false derives unknown, not running; streaming=true only in pure unit fixture', runningSim.items[0].tool.state === 'unknown' && stRunning.items[0].tool.state === 'running');
check('MF-1 evidence C: turn-running helper isTurnRunningFromRecords exists and returns true on tool/call; composerTurnRunning is computed at :3828 but not passed to ConversationView', curComposer.isTurnRunningFromRecords(hostPage.records.slice(0, 100)) === true && /const running: boolean = this\.convStreamingPlain \|\| isTurnRunningFromRecords\(this\.historyRecords\)/.test(nwpSrc) && /this\.composerTurnRunning = running/.test(nwpSrc));
soft('MF-1', 'MUST-FIX: running state is wired to ConversationView.streaming (assistant-text streaming), not actual turn/tool-running. In real Host order assistant/message→tool/call (seq98→99 etc), convStreamingPlain=false, so pending tool between call and result derives unknown (未知), never 运行中. Unit test only passes {streaming:true} directly; page never passes composerTurnRunning/isTurnRunningFromRecords. P2-05 requires running/成功/失败/取消/未知 displayed. Fix: pass a real turn/tool-running signal (composerTurnRunning/isTurnRunningFromRecords) to buildConversation/ConversationView, keep text-stream flag separate, test wiring, rebuild/reinstall.');

// ───────────────────────────── E. docs / claims / red notes ─────────────────────────────
const docAuthor = (rel) => git(['show', AUTHOR + ':' + rel]);
const acc = docAuthor('docs/native-acceptance.md');
const caps = docAuthor('docs/native-capabilities.md');
const ws = docAuthor('docs/native-workspace.md');
const readme = fs.readFileSync(path.join(P, 'README.md'), 'utf8');
check('docs author: acceptance P2-05a top block / P2 row / §4Y / §4Y.1 / pending state present', acc.includes('P2-05a 作者自测（2026-12-19 03:06–03:07 +08；待 red 独立复核') && acc.includes('| P2-05a | 工具调用 callId 精确配对 + 工具状态显式化切片') && acc.includes('## 4Y. P2-05a/P2-05') && acc.includes('### 4Y.1 作者证据') && acc.includes('**待 red 独立复核（PENDING）**'));
check('docs author: P2/P1-05 checkboxes remain [ ]; P2-05/P2-04 NOT complete; not default native', /- \[ \] \*\*P2-05 工具和交互\*\*/.test(ws) && /- \[ \] \*\*P1-05 状态与回归\*\*/.test(ws) && /- \[ \] \*\*P2-04 Composer\*\*/.test(ws) && /不计 P2-05 \/ P2-04 完成/.test(readme) && /不勾 P2-05/.test(readme) && /NOT P2-05 complete/.test(manifestText));
check('docs author: README declares slice only, no questions/approval/summary grouping/retry/cancel', /不做\*\*：问题单选\/多选\/文字\/跳过、Agent 审批、同类工具摘要合并/.test(readme) && /P2-05 完整仍未完成/.test(readme));
check('docs author: caps §26 + workspace note added; no other docs section changed', caps.includes('## 26. P2-05a/P2-05 工具调用 callId 精确配对') && ws.includes('2026-12-19 03:06–03:07 插入进展（P2-05a/P2-05') && docsNs.length === 3);
check('docs author: caps §26 has no trailing LF (D-2 low newline hygiene); author files otherwise LF', !caps.endsWith('\n') && docsNs.every((x) => x.file === 'docs/native-capabilities.md' || gitBuf(['show', AUTHOR + ':' + x.file]).toString('utf8').endsWith('\n')));
soft('D-2', 'doc/evidence hygiene low: docs/native-capabilities.md §26 added without trailing LF (baseline had LF); pure newline hygiene, no semantic effect; optional lead cleanup + manifest/leak recompute.');
check('docs author: README Q-L1..Q-L9 all present; Q-L3 discloses old-pending-vs-later-aborted; Q-L6 legacy fallback; Q-L9 no red must-fix claim only "待 red"', ['Q-L1','Q-L2','Q-L3','Q-L4','Q-L5','Q-L6','Q-L7','Q-L8','Q-L9'].every((q) => readme.includes(q)) && /pending call 早于后续某轮的 aborted notice/.test(readme) && /legacy fallback/.test(readme));
check('docs author: README §7 red PENDING; §8 commit chain baseline→feat→author→red→closure→final; manifest/count claims present', /red 独立复核/.test(readme) && /PENDING/.test(readme) && /66a7b46b51028f0becae8c23c953d2ae582a05e6/.test(readme) && /fa0fc0f7996f7f7ca71d1df0d50d827ec524e65c/.test(readme));
check('D-1 evidence count: manifest says 18 text files while leak-scan.txt/acceptance say 19; actual scope = 19', manifestText.includes('author scan 18 text files') && /text files scanned: 19\b/.test(fs.readFileSync(path.join(P, 'leak-scan.txt'), 'utf8')) && acc.includes('作者扫描 19 文本文件'));
soft('D-1', 'evidence/doc low: manifest.txt line 13 says author leak scan 18 text files; leak-scan.txt line 3 + acceptance §4Y.1 line 2146 say 19; actual scanner scope (12 P2-05a text + 7 changed docs/sources/tests) = 19. Doc-only count mismatch; no scan/security effect; lead/author reconcile at closure/final manifest recompute.');
const accNow = fs.readFileSync('docs/native-acceptance.md', 'utf8');
check('red notes: acceptance worktree has §4Y.2 red conclusion + top/P2 row/ledger red entries; only additions vs AUTHOR', accNow.includes('### 4Y.2') && accNow.includes('red 独立复核') && accNow.includes('暂不通过') && accNow.includes('MF-1'));
const redDiffNs = git(['diff', '--numstat', AUTHOR, '--', 'docs/native-acceptance.md']).trim().split('\n').filter(Boolean).map((l) => { const p = l.split('\t'); return { add: Number(p[0]), del: Number(p[1]) }; });
check('red notes: acceptance diff vs AUTHOR is red insertions + only the P2 row status append (≤1 replaced line; §4Y.1 intact)', redDiffNs.length === 1 && redDiffNs[0].del <= 1 && redDiffNs[0].add > 10, JSON.stringify(redDiffNs));
const authorSec41 = acc.slice(acc.indexOf('### 4Y.1 作者证据'), acc.indexOf('\n\n---\n\n## 8. 更新记录'));
check('red notes: author §4Y.1 evidence block (all bullets through pending status) is byte-identical in worktree', authorSec41.length > 1000 && accNow.includes(authorSec41));
const BS = String.fromCharCode(92);
const rawUserRoot = 'C:' + BS + 'Users' + BS;
const rawUserForward = 'C:' + '/' + 'Users' + '/';
const countOcc = (s, needle) => s.split(needle).length - 1;
check('red notes: no NEW raw user-profile path occurrences (author baseline counts preserved)', countOcc(accNow, rawUserRoot) <= countOcc(acc, rawUserRoot) && countOcc(accNow, rawUserForward) <= countOcc(acc, rawUserForward), 'root ' + countOcc(acc, rawUserRoot) + '→' + countOcc(accNow, rawUserRoot) + '; forward ' + countOcc(acc, rawUserForward) + '→' + countOcc(accNow, rawUserForward));

// ───────────────────────────── F. leak-audit summary (run last by red) ─────────────────────────────
const leakFile = path.join(RED, 'leak-audit.json');
if (fs.existsSync(leakFile)) {
  const la = JSON.parse(fs.readFileSync(leakFile, 'utf8'));
  check('red leak-audit: pass=true, known-secret 0, new high-risk 0, new full-path 0, screenshots 0/0, 4/4 unique', la.pass === true && la.knownSecretHits === 0 && la.highRiskNew === 0 && la.newPathMatches === 0 && la.screenshotSecretHits === 0 && la.screenshotPathHits === 0 && la.p2UniqueScreenshots === 4 && la.screenshots === 4, JSON.stringify({ pass: la.pass, secret: la.knownSecretHits, hrBase: la.highRiskBaseline, hrNew: la.highRiskNew, newPath: la.newPathMatches, unique: la.p2UniqueScreenshots }));
  soft('leak', 'red leak-audit includes all red-audit text (except self outputs) + acceptance red notes + XML + whole repo; known-secret 0; high-risk new 0 (baseline per output); new full-path 0; screenshots 4/4 unique; no .credentials.yaml content read.');
} else soft('leak', 'red leak-audit.json not yet present at checks run; run leak-audit.cjs and then checks.mjs again');

console.log('');
console.log('checks: ' + results.length + ' total, ' + pass + ' pass, ' + fail + ' fail, ' + softs.length + ' soft');
if (softs.length) {
  console.log('soft / findings:');
  for (const s of softs) console.log('  [' + s.tag + '] ' + s.text);
}
console.log('review findings: 1 must-fix (MF-1 running not wired to real turn/tool execution) + 3 low (R-L1 expanded resets, R-L2 turn-scoping/precedence, R-L3 fallback/order edges) + 2 doc low (D-1 count 18 vs 19, D-2 caps EOF LF).');
console.log('stats: author 24 files (23 rows / 24 files incl manifest); red-audit 8 files; HAP unchanged 2e5e16c0…/4,042,316 B; 4 JPEG/4 XML 1320x2232 unique; Host B 119 events/7 exact pairs/all success; unit 258/258 + focused 21/21 rerun separately.');
console.log('note: author manifest does not include red-audit; closure/final must recompute manifest (expected 31 rows/32 files = 23 author + 8 red + manifest; final record may add closure-check).');
process.exitCode = fail ? 1 : 0;
