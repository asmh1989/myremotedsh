// P2-05b red-verifier independent read-only review checks.
// Object: author v1 d58427c (03:44:38 +08) / feat 3b95e74 (03:42:20) / baseline P2-05a final f39bef3.
// Run from repo root: node artifacts/native/P2-05b/red-audit/checks.mjs
// Read-only for repo/HAP/TEMP; no device I/O; no Host write; no .credentials.yaml content read.
// Writes only its own checks.txt (LF). Run point: BEFORE acceptance red notes (author docs still say
// red PENDING); red-audit/ is the only untracked path. Known-secret/path byte audit is separate leak-audit.cjs.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { extractHistoryView } from '../../../../app/entry/src/main/ets/core/protocol/history.ts';
import {
  buildConversation,
  conversationPlainText,
  groupConversationItems,
  toolStateLabel,
} from '../../../../app/entry/src/main/ets/core/protocol/conversation.ts';

const ROOT = process.cwd();
const P2 = 'artifacts/native/P2-05b';
const RED = P2 + '/red-audit';
const OUT = path.join(RED, 'checks.txt');
const BASELINE = 'f39bef3e00f4fe335d1c7b4fe676705c57c016ab';
const FEAT = '3b95e74d20032b30be72336244fc7971f2268ed2';
const AUTHOR = 'd58427c6a969847a9b51de07c676bee68da22bcf';
const HAP_REL = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const HAP_SHA = 'f34676a660c06fdee50993481f5ddcdf81757c0bcb974cc9351d401cbb0f0386';
const HAP_SIZE = 4067229;
const HAP_MTIME = '2026-12-19T03:41:47.280+08:00';
const HAP1_SHA = '821ac2ccdaf1442788dfbaa9f7d4670a0f7b49a48a5777ddf98ed4f2ee547a71';
const HAP1_SIZE = 4066683;
const BASE_HAP = '00ae79daf5fa4c43f597ed843cfee55ffabafcb37e53c6b2557d1159c71d480c';
const HOST_BASE = 'artifacts/native/P2-04f/host-after.json';
const CAP = {
  '01-coldstart-list.xml': { t: '2026-12-19 03:41:54.584', size: 84411, sha: '9371e207cc9c954f' },
  '01-coldstart-list.jpeg': { t: '2026-12-19 03:41:55.042', size: 202001, sha: '1e915770a4e8cd58' },
  '02-b-open.xml': { t: '2026-12-19 03:41:57.548', size: 84992, sha: '1fc78a253b2cb8aa' },
  '02-b-open.jpeg': { t: '2026-12-19 03:41:58.002', size: 146351, sha: '76f4e88e856cc324' },
  '03-group-expanded.xml': { t: '2026-12-19 03:42:02.294', size: 96205, sha: 'c165e39f7e801f75' },
  '03-group-expanded.jpeg': { t: '2026-12-19 03:42:02.750', size: 145322, sha: '35b4130deb7c39a1' },
  '04-card-expanded.xml': { t: '2026-12-19 03:42:07.275', size: 94535, sha: '635ab2a1e2214e92' },
  '04-card-expanded.jpeg': { t: '2026-12-19 03:42:07.760', size: 202432, sha: '2249e3c7e5188a72' },
  '05-final-list.xml': { t: '2026-12-19 03:42:10.177', size: 84535, sha: 'de272134c87f5ccf' },
  '05-final-list.jpeg': { t: '2026-12-19 03:42:10.652', size: 201934, sha: '5efbf8bc2b69bb9b' },
};
const ASSISTANT_TOOL = { seq: 0, endSeq: 0, kind: 'notice', speaker: '', text: '', detail: '', tone: 'muted' };
const results = [];
const softFindings = [];
function ck(name, fn) {
  try { fn(); results.push({ name, ok: true }); }
  catch (e) { results.push({ name, ok: false, error: String((e && e.message) || e) }); }
}
function soft(id, summary) { softFindings.push({ id, summary }); }
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const gitb = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });
const read = (p) => fs.readFileSync(p, 'utf8');
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, m = 'assertion') => { if (!v) throw new Error(m); };
const localEpoch = (ts) => Date.parse(ts.replace(' ', 'T') + '+08:00');
const mtimeOk = (ms, expected) => Math.abs(ms - localEpoch(expected)) <= 1.5;
const temp = (n) => path.join(os.tmpdir(), n);
const entry = (o) => Object.assign({}, ASSISTANT_TOOL, o);
const pendingCall = (seq, name = 'pwsh', id = 'c' + seq, args = 'a') => entry({ seq, kind: 'tool-call', speaker: '工具调用 · ' + name, text: args, detail: id, toolCallId: id, tone: 'tool' });
const result = (seq, id, text = 'ok', err = false, name = 'pwsh') => entry({ seq, kind: 'tool-result', speaker: '工具结果 · ' + name, text, detail: err ? 'isError · E' : '', toolCallId: id, tone: err ? 'error' : 'tool' });
function jpegDims(b) {
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i += 1; continue; }
    const m = b[i + 1];
    if ([0xc0, 0xc1, 0xc2, 0xc3].includes(m)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
    if (m === 0xd8 || m === 0xd9 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}
function flatten(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.attributes) out.push(node.attributes);
  for (const c of node.children || []) flatten(c, out);
  return out;
}
function xmlNodes(file) { return flatten(JSON.parse(read(path.join(P2, file)))); }
function xmlTexts(file) { return xmlNodes(file).map((a) => String(a.text || '')).filter(Boolean); }
function nodeByText(file, text) { return xmlNodes(file).filter((a) => String(a.text || '') === text); }
function bounds(a) { const m = String(a.bounds || '').match(/^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/); return m ? { x1: +m[1], y1: +m[2], x2: +m[3], y2: +m[4], cx: (+m[1] + +m[3]) / 2, cy: (+m[2] + +m[4]) / 2 } : null; }
function near(v, target, tol = 3) { return Math.abs(v - target) <= tol; }
const readme = read(path.join(P2, 'README.md'));
const contract = read(path.join(P2, 'tool-group-contract.txt'));
const buildTxt = read(path.join(P2, 'build.txt'));
const hapFacts = read(path.join(P2, 'hap-facts.txt'));
const deviceFacts = read(path.join(P2, 'device-facts.txt'));
const uiSummary = read(path.join(P2, 'ui-evidence-summary.txt'));
const manifest = read(path.join(P2, 'manifest.txt'));
const leakTxt = read(path.join(P2, 'leak-scan.txt'));
const acc = read('docs/native-acceptance.md');
const caps = read('docs/native-capabilities.md');
const ws = read('docs/native-workspace.md');
const featDiff = git('show', '--format=', FEAT);
const featAdded = featDiff.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1));
const convSrc = read('app/entry/src/main/ets/core/protocol/conversation.ts');
const viewSrc = read('app/entry/src/main/ets/components/ConversationView.ets');

// ================================================================ 1. commit chain / scope / worktree
ck('chain/scope: HEAD d58427c (03:44:38; 29 files +950 = 26 new P2-05b A + 3 docs M) <- feat 3b95e74 (03:42:20; 3 files +282/-3: conversation.ts, ConversationView.ets, conversation.test.ts) <- P2-05a final f39bef3 (03:39:46); docs pure additions +16/+8/+1; P2-05a artifacts unchanged; no other artifact/source/test/HAP changes', () => {
  eq(git('rev-parse', 'HEAD').trim(), AUTHOR);
  eq(git('rev-parse', 'HEAD^').trim(), FEAT);
  eq(git('rev-parse', FEAT + '^').trim(), BASELINE);
  eq(git('show', '-s', '--format=%cI', AUTHOR).trim(), '2026-12-19T03:44:38+08:00');
  eq(git('show', '-s', '--format=%s', AUTHOR).trim(), 'docs(native): P2-05b author evidence for grouped tool summaries');
  eq(git('show', '-s', '--format=%cI', FEAT).trim(), '2026-12-19T03:42:20+08:00');
  eq(git('show', '-s', '--format=%s', FEAT).trim(), 'feat(native): P2-05b group consecutive same-name tool cards');
  eq(git('show', '-s', '--format=%cI', BASELINE).trim(), '2026-12-19T03:39:46+08:00');
  eq(git('show', '-s', '--format=%s', BASELINE).trim(), 'docs(native): P2-05a final record and closure references');
  eq(git('show', '--shortstat', '--format=', FEAT).trim(), '3 files changed, 282 insertions(+), 3 deletions(-)');
  eq(git('show', '--shortstat', '--format=', AUTHOR).trim(), '29 files changed, 950 insertions(+)');
  eq(git('diff', '--name-only', BASELINE + '..' + FEAT).trim().split('\n').sort(), ['app/entry/src/main/ets/components/ConversationView.ets', 'app/entry/src/main/ets/core/protocol/conversation.ts', 'tests/unit/conversation.test.ts'].sort(), 'feat files');
  eq(git('diff', '--name-status', FEAT + '..' + AUTHOR).trim().split('\n').reduce((a, l) => { const k = l[0]; a[k] = (a[k] || 0) + 1; return a; }, {}), { A: 26, M: 3 }, 'author status types');
  const authorFiles = git('diff', '--name-only', FEAT + '..' + AUTHOR).trim().split('\n');
  eq(authorFiles.filter((n) => n.startsWith(P2 + '/')).length, 26, 'P2-05b author files');
  eq(authorFiles.filter((n) => n.startsWith('docs/')).sort(), ['docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md'], 'docs changed');
  eq(git('diff', '--numstat', FEAT + '..' + AUTHOR, '--', 'docs').trim().split('\n').map((l) => l.replace(/\t/g, ' ')).sort(), ['1 0 docs/native-workspace.md', '16 0 docs/native-acceptance.md', '8 0 docs/native-capabilities.md'], 'docs numstat');
  eq(git('diff', '--name-only', BASELINE + '..' + AUTHOR, '--', 'artifacts/native/P2-05a').trim(), '', 'P2-05a artifacts changed');
  eq(git('diff', '--name-only', BASELINE + '..' + AUTHOR).trim().split('\n').filter((n) => n.startsWith('artifacts/native/') && !n.startsWith(P2 + '/')).length, 0, 'other artifact dirs changed');
  eq(git('diff', '--name-only', BASELINE + '..' + AUTHOR, '--', 'app', 'tests').trim().split('\n').sort(), ['app/entry/src/main/ets/components/ConversationView.ets', 'app/entry/src/main/ets/core/protocol/conversation.ts', 'tests/unit/conversation.test.ts'], 'source/tests changed');
  eq(git('diff', '--check', BASELINE + '..' + AUTHOR).trim(), '', 'author diff-check');
  eq(git('diff', '--name-only', 'HEAD').trim(), '', 'tracked dirty files at red checks run point');
  const st = git('status', '--porcelain').split('\n').filter(Boolean);
  ok(st.length === 1 && st[0] === '?? ' + RED + '/', 'worktree at checks run point should only have untracked red-audit: ' + JSON.stringify(st));
  ok(!git('ls-tree', '-r', '--name-only', 'HEAD', P2 + '/red-audit').trim(), 'red-audit not committed in author');
});

// ================================================================ 2. author manifest / integrity / captures
ck('manifest/integrity: 25 rows / 26 files (excl manifest); 25/25 sha256+size and HEAD blob match; 16 text LF/0 CR; 5 JPEG+5 XML 1320x2232, 5/5 unique/mtime/hash; manifest AUTHOR v1/25-26; manifest text-count 18 vs actual/leak/README 19 = D-1 doc low', () => {
  const rows = [...manifest.matchAll(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/gm)].map((m) => ({ sha: m[1], size: +m[2], name: m[3].trim() }));
  const head = git('ls-tree', '-r', '--name-only', 'HEAD', P2).trim().split('\n').map((p) => p.slice(P2.length + 1)).filter(Boolean).sort();
  eq(rows.length, 25, 'manifest rows'); eq(head.length, 26, 'HEAD P2-05b files');
  eq(rows.map((r) => r.name).sort(), head.filter((n) => n !== 'manifest.txt').sort(), 'row names vs HEAD minus manifest');
  eq(head.filter((n) => /\.jpeg$/i.test(n)).length, 5, 'JPEG count'); eq(head.filter((n) => /\.xml$/i.test(n)).length, 5, 'XML count');
  const textNames = head.filter((n) => !/\.(jpe?g|png|xml)$/i.test(n));
  eq(textNames.length, 16, 'text count');
  eq(textNames.filter((n) => fs.readFileSync(path.join(P2, n), 'utf8').includes('\r')).length, 0, 'CR in text');
  eq(textNames.filter((n) => fs.readFileSync(path.join(P2, n)).at(-1) === 10).length, 16, 'EOF LF in 16 text');
  for (const r of rows) {
    const b = fs.readFileSync(path.join(P2, r.name));
    eq(b.length, r.size, 'size ' + r.name); eq(sha(b), r.sha, 'sha ' + r.name);
    eq(sha(gitb('show', 'HEAD:' + P2 + '/' + r.name)), r.sha, 'HEAD blob ' + r.name);
    eq(sha(fs.readFileSync(path.join(P2, r.name))), r.sha, 'worktree==HEAD ' + r.name);
  }
  eq(sha(fs.readFileSync(path.join(P2, 'manifest.txt'))), sha(gitb('show', 'HEAD:' + P2 + '/manifest.txt')), 'manifest worktree==HEAD');
  ok(/generatedAt: 2026-12-18T19:44:38\.301Z \(AUTHOR v1 state/.test(manifest) && /red independent review PENDING/.test(manifest) && /25 rows \/ 26 files/.test(manifest), 'manifest header');
  for (const n of Object.keys(CAP)) {
    const b = fs.readFileSync(path.join(P2, n)); const c = CAP[n];
    eq(b.length, c.size, 'capture size ' + n); ok(sha(b).startsWith(c.sha), 'capture sha ' + n);
    ok(mtimeOk(fs.statSync(path.join(P2, n)).mtimeMs, c.t), 'capture mtime ' + n);
    if (/\.jpeg$/i.test(n)) eq(jpegDims(b), { w: 1320, h: 2232 }, 'dims ' + n);
  }
  eq(new Set(Object.keys(CAP).filter((n) => /\.jpeg$/.test(n)).map((n) => sha(fs.readFileSync(path.join(P2, n))))).size, 5, 'JPEG unique');
  eq(new Set(Object.keys(CAP).filter((n) => /\.xml$/.test(n)).map((n) => sha(fs.readFileSync(path.join(P2, n))))).size, 5, 'XML unique');
  // author leak scope actual = 12 P2 text (excl self/manifest, EXT excludes .ps1) + 7 changed docs/sources/tests = 19
  const EXT = new Set(['.md', '.txt', '.json', '.cjs', '.mjs', '.ts', '.ets']); const SELF = new Set(['leak-scan.cjs', 'leak-scan.txt', 'manifest.txt']);
  const p2Scan = fs.readdirSync(P2).filter((n) => fs.statSync(path.join(P2, n)).isFile() && EXT.has(path.extname(n)) && !SELF.has(n)).length;
  eq(p2Scan, 12, 'P2 author scanner text files'); eq(p2Scan + 7, 19, 'author scanner total');
  eq((leakTxt.match(/text files scanned: (\d+)/) || [])[1], '19', 'leak-scan text count');
  ok(/author 扫描 \*\*19 文本\*\*/.test(readme) || /19 文本/.test(readme), 'README 19 text');
  ok(/leak\/hygiene: author scan 18 text files/.test(manifest), 'D-1 expected manifest 18 claim');
  soft('D-1', 'doc/evidence low: P2-05b manifest.txt line 14 says "author scan 18 text files", but actual author scanner scope = 19 (12 P2 text excl scanner-output/manifest + 7 changed docs/sources/tests; leak-scan.txt line 3 = 19; README line 35 = 19). Doc-only count mismatch; no leak/security effect; fix manifest in author v2/closure/final.');
});

// ================================================================ 3. HAP / build / install / coldstart / build1 disclosure
ck('HAP/build/device: HAP build2 f34676a6…/4,067,229 B/03:41:47.280 unchanged; build2 log 9 s 712 ms + CompileArkTS 6 s 475 ms + 33 tasks 17/16 + 9 warnings incl ConversationView.ets:317:43 + No signingConfig + no ERROR; build1 11 s 819 ms/8 s 664 ms log/install1/bm1/Mission #227 retained in TEMP; install2 updateTime 1797622910497 + coldstart2 Mission #228; current read-only HDC checked separately; no rebuild after captures', () => {
  const hb = fs.readFileSync(HAP_REL); const hs = fs.statSync(HAP_REL);
  eq(sha(hb), HAP_SHA, 'HAP sha'); eq(hs.size, HAP_SIZE, 'HAP size'); ok(Math.abs(hs.mtimeMs - Date.parse(HAP_MTIME)) <= 1.5, 'HAP mtime');
  eq(hb.slice(0, 4).toString('hex'), '504b0304', 'HAP zip'); ok(HAP_SHA !== BASE_HAP && HAP_SHA !== HAP1_SHA, 'HAP distinct from baseline/build1');
  for (const s of ['groupConversationItems', 'toolgroup-', 'ToolGroupRow', '运行中', '已取消', '失败', '未知']) ok(hb.includes(Buffer.from(s, 'utf8')), 'HAP string ' + s);
  ok(!hb.includes(Buffer.from('已调用', 'utf8')), 'HAP old badge string present');
  const b1 = read(temp('p205b-build1.log')); const b2 = read(temp('p205b-build2.log'));
  ok(/BUILD SUCCESSFUL in 9 s 712 ms/.test(b2) && /CompileArkTS\.\.\. after 6 s 475 ms/.test(b2) && /33 tasks in total: 17 executed, 16 up-to-date/.test(b2), 'build2 log facts');
  eq((b2.match(/ArkTS:WARN File:/g) || []).length, 9, 'build2 ArkTS warnings');
  ok(/ConversationView\.ets:317:43/.test(b2) && /No signingConfig found/.test(b2) && !/\bERROR\b/.test(b2), 'build2 warning/error');
  ok(/BUILD SUCCESSFUL in 11 s 819 ms/.test(b1) && /CompileArkTS\.\.\. after 8 s 664 ms/.test(b1) && /33 tasks in total: 17 executed, 16 up-to-date/.test(b1), 'build1 log facts');
  eq((b1.match(/ArkTS:WARN File:/g) || []).length, 9, 'build1 warnings'); ok(/ConversationView\.ets:317:43/.test(b1) && !/\bERROR\b/.test(b1), 'build1 cv/no error');
  eq(fs.readdirSync(os.tmpdir()).filter((n) => /^p205b-build.*\.log$/.test(n)).sort(), ['p205b-build1.log', 'p205b-build2.log'], 'only 2 build logs');
  ok(/install bundle successfully/.test(read(temp('p205b-install.log'))) && /install bundle successfully/.test(read(temp('p205b-install2.log'))), 'install logs');
  const bm1 = read(temp('p205b-bm.txt')), bm2 = read(temp('p205b-bm2.txt'));
  ok(/"updateTime": 1797622871835/.test(bm1) && /"updateTime": 1797622910497/.test(bm2) && /"firstInstallTime": 1797501348643/.test(bm2), 'bm updateTime/firstInstall');
  ok(/Mission ID #227\s+mission name #\[#com\.asmh1989\.dshremote:entry:EntryAbility\]/.test(read(temp('p205b-aa.txt'))), 'aa1 Mission #227');
  ok(/Mission ID #228\s+mission name #\[#com\.asmh1989\.dshremote:entry:EntryAbility\]/.test(read(temp('p205b-aa2.txt'))), 'aa2 Mission #228');
  ok(/force stop process successfully/.test(read(temp('p205b-cold.log'))) && /start ability successfully/.test(read(temp('p205b-cold2.log'))) && /force stop process successfully/.test(read(temp('p205b-cold3.log'))) && /start ability successfully/.test(read(temp('p205b-cold4.log'))), '2 cold starts');
  eq(fs.readdirSync(os.tmpdir()).filter((n) => /^p205b-(install|cold|bm|aa).*$/.test(n)).sort(), ['p205b-aa.txt', 'p205b-aa2.txt', 'p205b-bm.txt', 'p205b-bm2.txt', 'p205b-cold.log', 'p205b-cold2.log', 'p205b-cold3.log', 'p205b-cold4.log', 'p205b-install.log', 'p205b-install2.log'], 'only 2 install/cold/bm/aa sets');
  ok(/build1 .*NOT final/.test(buildTxt) && /build2 \(FINAL\)/.test(buildTxt) && /2 builds \/ 2 installs \/ 2 cold starts/.test(buildTxt), 'build.txt disclosure');
  ok(/821ac2cc/.test(hapFacts) && /821ac2cc/.test(manifest) && /build1/.test(readme) && /不保留为最终证据/.test(readme), 'build1 disclosure in docs');
  eq(HAP1_SIZE, 4066683, 'build1 reported size constant'); ok(/^821ac2cc/.test(HAP1_SHA), 'build1 reported hash constant');
  soft('build1', 'build1 disclosure adequate: TEMP build1 log/install1/bm1/Mission #227 confirm build1 build+install+read-only open; build1 HAP itself is superseded/not retained (no file), so hash 821ac2cc.../size 4,066,683/03:41:08.509 is taken from author report; docs disclose non-final/no Host write; no retained build1 captures; accepted as non-blocking evidence limitation.');
});

// ================================================================ 4. captures: real build2 UI, text, order, coordinates, page-time D-3
ck('captures/UI: 5 XML all hostWindowId 228 (build2 Mission #228); 01 03:41·124ms/24 sessions; 02 events119/user7/assistant5/tool14/hidden86 + 思考过程@809 + 工具·pwsh×2@966 + 完成2@438,966 + 展开@1209,966 + no standalone second pwsh/no 已调用; 03 收起 + original order tool@1105/reasoning@1238/tool@1371 + parent reasoning@809 + 4401字; 04 callId call_32488…@108,1212 + 参数@108,1275 + child 收起 + group still expanded; 05 03:42·53ms/24 sessions; page-time actual 63ms vs docs 67ms = D-3 doc/evidence low', () => {
  for (const f of Object.keys(CAP).filter((n) => /\.xml$/.test(n))) {
    const ns = xmlNodes(f); ok(ns.some((a) => a.hostWindowId === '228'), 'hostWindowId 228 ' + f);
    ok(!/[A-Za-z]:\\Users\\/.test(read(path.join(P2, f))), 'raw user path in XML ' + f);
    ok(!/已调用/.test(xmlTexts(f).join('\n')), 'old badge in XML ' + f);
  }
  const x1 = xmlTexts('01-coldstart-list.xml'), x2 = xmlTexts('02-b-open.xml'), x3 = xmlTexts('03-group-expanded.xml'), x4 = xmlTexts('04-card-expanded.xml'), x5 = xmlTexts('05-final-list.xml');
  ok(x1.includes('刷新于 12-19 03:41 · 124 ms') && x1.includes('共 24 个会话 · Host 项目 2 个 · 未分组 18') && x1.includes('撰写《排队》中文文章') && x1.includes('P2-04C 模型选择通过'), '01 list facts');
  ok(x5.includes('刷新于 12-19 03:42 · 53 ms') && x5.includes('共 24 个会话 · Host 项目 2 个 · 未分组 18') && x5.includes('撰写《排队》中文文章'), '05 list facts');
  ok(x2.includes('事件 119 · 用户 7 · 助手 5 · 工具 14 · 隐藏 86') && x2.includes('第 1 页 · 63 ms') && x2.includes('已到最早：共 1 页、119 条事件（隐藏 86 条控制/上下文事件）。'), '02 header/footer facts');
  ok(x2.includes('工具 · pwsh ×2') && x2.includes('完成 2') && x2.includes('展开') && x2.includes('思考过程') && x2.includes('· 6652 字') && x2.includes('请只回复：P2-04F 最终注入成功。') && x2.includes('P2-04F 最终注入成功。'), '02 group/text facts');
  ok(!x2.includes('工具 · pwsh'), '02 standalone child card visible at bottom');
  const n2s = nodeByText('02-b-open.xml', '工具 · pwsh ×2')[0], n2c = nodeByText('02-b-open.xml', '完成 2')[0], n2e = nodeByText('02-b-open.xml', '展开').filter((n) => near(bounds(n).cy, 966))[0], n2p = nodeByText('02-b-open.xml', '思考过程')[0];
  ok(near(bounds(n2s).cx, 235) && near(bounds(n2s).cy, 966) && near(bounds(n2c).cx, 438) && near(bounds(n2c).cy, 966) && n2e && near(bounds(n2e).cx, 1209) && near(bounds(n2p).cy, 809), '02 coordinates');
  ok(x3.includes('第 1 页 · 63 ms') && x3.includes('收起') && x3.includes('工具 · pwsh ×2') && x3.includes('完成 2') && x3.includes('· 4401 字'), '03 summary facts');
  const t3 = nodeByText('03-group-expanded.xml', '工具 · pwsh').sort((a, b) => bounds(a).cy - bounds(b).cy);
  eq(t3.length, 2, '03 tool child count'); ok(near(bounds(t3[0]).cy, 1105) && near(bounds(t3[1]).cy, 1371), '03 tool child y'); ok(near(bounds(t3[0]).cx, 233), '03 tool child x');
  const r3 = nodeByText('03-group-expanded.xml', '思考过程').sort((a, b) => bounds(a).cy - bounds(b).cy);
  eq(r3.length, 2, '03 reasoning count'); ok(near(bounds(r3[0]).cy, 809) && near(bounds(r3[1]).cy, 1238), '03 reasoning y');
  ok(x4.includes('第 1 页 · 63 ms') && x4.includes('调用 ID') && x4.includes('call_324881207fca483c9d8081e4') && x4.includes('参数') && x4.includes('收起') && x4.includes('工具 · pwsh ×2'), '04 facts');
  const n4call = nodeByText('04-card-expanded.xml', 'call_324881207fca483c9d8081e4')[0], n4p = nodeByText('04-card-expanded.xml', '参数')[0], n4t = nodeByText('04-card-expanded.xml', '工具 · pwsh')[0];
  ok(near(bounds(n4call).x1, 108) && near(bounds(n4call).y1, 1212) && near(bounds(n4p).x1, 108) && near(bounds(n4p).y1, 1275), '04 callId/parameter coords');
  ok(n4t && near(bounds(n4t).cy, 1105), '04 first child still at y1105');
  // D-3: actual page latency is 63 ms in 02/03/04; docs say 67 ms in 6 places
  const docFiles = ['artifacts/native/P2-05b/README.md', 'artifacts/native/P2-05b/device-facts.txt', 'artifacts/native/P2-05b/ui-evidence-summary.txt', 'artifacts/native/P2-05b/manifest.txt', 'docs/native-acceptance.md', 'docs/native-workspace.md'];
  const bad = docFiles.filter((f) => /67 ms/.test(read(f)));
  eq(bad.length, 6, 'D-3 docs with 67 ms'); ok(!docFiles.some((f) => /63 ms/.test(read(f))), 'docs already 63 ms');
  soft('D-3', 'doc/evidence low (must fix before closure/final): 02/03/04 XML actually show "第 1 页 · 63 ms"; six docs say "第 1 页 · 67 ms" (P2-05b README line 25, device-facts line 14, ui-evidence-summary line 11, manifest line 11, acceptance §4Z.1 line 2243, workspace line 117). Likely stale non-retained build1 value; build2 XML all 63 ms. Fix all 6 to 63 ms; refresh values 124/53 ms are correct; no code/HAP change.');
});

// ================================================================ 5. Host baseline / home / no Host write / B full-model reconstruction
ck('Host/home: B 119 events; 7 pwsh calls seq23/47/55/72/81/99/108 + 7 results 26/50/58/75/84/102/111 all isError=false; seq99/102 same callId call_324881207fca483c9d8081e4 = 04; no new Host snapshot/host-capture/pairing; home values 57/57 equal P2-04f, stat-only, .credentials.yaml stat only; full B model (surfaceOp normalized) = entries35: user7/assistant5/reasoning9/toolCalls7/toolResults7/hidden86; items28: user7/assistant5/reasoning9/tool7; groups22: 3×count2 groups [tool47,reasoning54,tool55], [72,80,81], [99,107,108] + single tool23; earlier groups above viewport not in captures and not disclosed = D-2 low', () => {
  const host = JSON.parse(read(HOST_BASE)); const B = host.sessionDetails.B; const ev = B.events;
  eq(ev.length, 119, 'B events');
  const calls = ev.filter((e) => e.type === 'tool/call'), results = ev.filter((e) => e.type === 'tool/result');
  eq(calls.map((c) => c.seq), [23, 47, 55, 72, 81, 99, 108], 'call seqs'); eq(results.map((r) => r.seq), [26, 50, 58, 75, 84, 102, 111], 'result seqs');
  ok(calls.every((c) => c.data.name === 'pwsh') && results.every((r) => r.data.message.isError === false), 'all pwsh/all success');
  eq(calls.map((c) => c.data.callId), results.map((r) => r.data.message.toolCallId), 'callIds pair in order');
  const id = 'call_324881207fca483c9d8081e4'; ok(calls.find((c) => c.seq === 99).data.callId === id && results.find((r) => r.seq === 102).data.message.toolCallId === id, 'seq99/102 callId');
  const p2files = fs.readdirSync(P2).filter((n) => fs.statSync(path.join(P2, n)).isFile());
  ok(!p2files.some((n) => /^host-.*\.json$|host-capture|pairing|pair-.*json/i.test(n)), 'host/pairing artifact in P2-05b');
  eq(git('diff', '--name-only', BASELINE + '..' + AUTHOR).trim().split('\n').filter((n) => /host-capture|pairRemote|host-.*json|\/pair/i.test(n)), [], 'host/pairing path in author commit');
  const home = JSON.parse(read(path.join(P2, 'home-stat-after.json'))), homeBase = JSON.parse(read('artifacts/native/P2-04f/home-stat-after.json'));
  eq(Object.keys(home).length, 57, 'home keys'); eq(JSON.stringify(home), JSON.stringify(homeBase), 'home values 57/57');
  ok(Object.values(home).every((v) => JSON.stringify(Object.keys(v).sort()) === '["mtimeMs","size"]'), 'home stat-only'); ok(!JSON.stringify(home).includes('C:' + String.fromCharCode(92) + 'Users'), 'home raw path');
  eq(read(path.join(P2, 'home-stat-diff.txt')).trim(), 'baseline files 57 now 57 same 57 changed 0', 'home diff');
  eq(sha(fs.readFileSync(path.join(P2, 'home-stat-after.json'))), '5e86e6e21e88354a6ced33e4f0482f1ceca698f5e60f86d3e7c74c8e557264f7', 'home same file as P2-05a stat snapshot');
  // normalize host events with surfaceOp to actual SessionEventRecord shape used by app
  const norm = ev.map((e) => ({ type: e.type, seq: e.seq, time: e.time, ignorable: e.ignorable === true, isAppendSurface: e.surfaceOp === 'append', isReplacementSurface: !!(e.surfaceOp && typeof e.surfaceOp === 'object'), data: e.data ?? null }));
  const view = extractHistoryView(norm); eq(view.counts, { events: 119, user: 7, assistant: 5, reasoning: 9, toolCalls: 7, toolResults: 7, errors: 0, notices: 0, unknownBlocks: 0, hiddenEvents: 86 }, 'B history counts'); eq(view.entries.length, 35, 'B entries');
  const model = buildConversation(view.entries); eq(model.items.length, 28, 'B model items'); eq([model.userCount, model.assistantCount, model.reasoningCount, model.toolCount, model.noticeCount, model.errorCount, model.unknownCount], [7, 5, 9, 7, 0, 0, 0], 'B model counts');
  eq(model.items.filter((i) => i.kind === 'tool').map((i) => i.seq), [23, 47, 55, 72, 81, 99, 108], 'B tool item seqs');
  const gs = groupConversationItems(model.items); eq(gs.length, 22, 'B group count');
  eq(gs.flatMap((g) => g.items).length, 28, 'B grouped items coverage'); eq(new Set(gs.flatMap((g) => g.items.map((i) => i.key))).size, 28, 'B grouped item keys unique');
  eq(gs.map((g) => g.key).length, new Set(gs.map((g) => g.key)).size, 'B group keys unique');
  for (const g of gs) if (g.count === 1) { ok(g.key === g.items[0].key, 'B non-group key exact ' + g.key); ok(g.items.length === 1, 'B non-group item count'); }
  const multi = gs.filter((g) => g.count > 1);
  eq(multi.map((g) => ({ seq: g.items[0].seq, count: g.count, summary: g.summary, items: g.items.map((i) => i.kind + ':' + i.seq) })), [
    { seq: 47, count: 2, summary: '完成 2', items: ['tool:47', 'reasoning:54', 'tool:55'] },
    { seq: 72, count: 2, summary: '完成 2', items: ['tool:72', 'reasoning:80', 'tool:81'] },
    { seq: 99, count: 2, summary: '完成 2', items: ['tool:99', 'reasoning:107', 'tool:108'] },
  ], 'B multi groups');
  ok(gs.filter((g) => g.count === 1 && g.name === 'pwsh').length === 1 && gs.find((g) => g.count === 1 && g.name === 'pwsh').items[0].seq === 23, 'B single tool 23');
  ok(multi.every((g) => g.key.startsWith('toolgroup-pwsh-') && /-2-3-0,0,0,0,2$/.test(g.key)), 'B group key shape');
  // D-2 disclosure: docs only mention bottom 2 pwsh; full B has 3 multi groups; only bottom (99/107/108) is visible in captures
  ok(/仅 B 底部 2 张 pwsh/.test(readme) && /设备仅 B 底部 2 张 pwsh/.test(acc) && /设备仅 B 底部 2 张 pwsh/.test(caps) && /device only B two bottom pwsh cards/.test(manifest) && /Device evidence covers B's two bottom/.test(contract), 'D-2 expected docs bottom-only wording');
  ok(!/3 组|三组|3 个同型|3 个 group|three groups/i.test(readme + contract + acc.slice(acc.indexOf('## 4Z.'), acc.lastIndexOf('## 8.')) + caps.slice(caps.indexOf('### 27.1'))), 'docs already disclose 3 groups');
  soft('D-2', 'evidence-scope disclosure low: full B model (normalized surfaceOp) has 3 same-name tool runs of 2 each — [tool47, reasoning54, tool55], [tool72, reasoning80, tool81], [tool99, reasoning107, tool108] — plus single tool23; 5 captures only show the bottom [99,107,108] group (earlier groups are above viewport; XML is visible-nodes only). Author docs say "仅 B 底部 2 张 pwsh" / "B 底部两张", accurate for captured bottom but do not disclose the 2 earlier groups exist on full B page and are untested/unphotographed on device. Code/unit/device bottom group correct; clarify docs in v2/closure/final and optionally capture earlier group; no code/HAP change required.');
});

// ================================================================ 6. source / view / semantics / static
ck('source/semantics: feat only 3 files; conversation.ts additions only after toolStateLabel (buildConversation/model/keys/toolCount unchanged); ConversationView additions only import/groups()/main ForEach/ToolGroupRow (ConversationRow unchanged); ToolGroupRow @State expanded=false, header 工具·name×count + summary + 展开/收起, onClick toggles, expanded ForEach group.items -> ConversationRow keyed item.key; no RPC/new deps; HAP warning line 317:43 = existing showToast line; grouping pure/no mutation', () => {
  eq(git('diff', '--numstat', BASELINE + '..' + FEAT).trim().split('\n').map((l) => l.replace(/\t/g, ' ')).sort(), ['73 3 app/entry/src/main/ets/components/ConversationView.ets', '109 0 app/entry/src/main/ets/core/protocol/conversation.ts', '100 0 tests/unit/conversation.test.ts'].sort(), 'numstat');
  eq(git('diff', '--numstat', BASELINE + '..' + FEAT).trim().split('\n').reduce((s, l) => { const [a, d] = l.split('\t').map(Number); s.a += a; s.d += d; return s; }, { a: 0, d: 0 }), { a: 282, d: 3 }, 'feat total');
  // conversation.ts: all hunks after line 366 (additions only); buildConversation region unchanged
  const cd = git('diff', '--unified=0', BASELINE + '..' + FEAT, '--', 'app/entry/src/main/ets/core/protocol/conversation.ts');
  ok(!/^-[^-]/m.test(cd), 'conversation.ts has deletions'); const ch = [...cd.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => ({ old: +m[1], oldLen: m[2] ? +m[2] : 1 })); ok(ch.length === 1 && ch[0].old >= 366, 'conversation.ts hunk position'); ok(cd.includes('+export interface ConversationToolGroup') && cd.includes('+export function groupConversationItems'), 'conversation exports');
  // View diff: deletions only import-line replacement; hunks positions; ConversationRow body not removed/modified
  const vd = git('diff', '--unified=0', BASELINE + '..' + FEAT, '--', 'app/entry/src/main/ets/components/ConversationView.ets');
  const dels = vd.split('\n').filter((l) => l.startsWith('-') && !l.startsWith('---')); eq(dels.length, 3, 'view deletion count'); ok(dels.some((l) => /ForEach\(this\.model\(\)\.items/.test(l)) && dels.some((l) => /ConversationRow\(\{ item: item \}\)/.test(l)) && dels.some((l) => /item\.key\)/.test(l)), 'view deleted lines are only old main ForEach');
  const vh = [...vd.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => ({ old: +m[1], new: +m[3] })); ok(vh.length === 6 && vh.every((h) => [5, 6, 15, 73, 210, 568].includes(h.old)), 'view hunks outside ConversationRow: ' + JSON.stringify(vh));
  ok(!/^-\s*struct ConversationRow|^-\s*@Component\s*$/m.test(vd), 'ConversationRow removed');
  eq((read(path.join(P2, 'README.md')).match(/ConversationRow/g) || []).length > 0, true, 'README mentions ConversationRow');
  for (const s of ['private groups(): ConversationToolGroup[] { return groupConversationItems(this.model().items); }', 'ForEach(this.groups(), (group: ConversationToolGroup) => {', 'if (group.count > 1) {', 'ToolGroupRow({ group: group })', 'ConversationRow({ item: group.items[0] })', '}, (group: ConversationToolGroup) => group.key)']) ok(viewSrc.includes(s) || viewSrc.replace(/\s+/g, ' ').includes(s.replace(/\s+/g, ' ')), 'view main pattern: ' + s.slice(0, 60));
  ok(viewSrc.includes('@Component\nstruct ToolGroupRow') && /@Prop\s+group:\s+ConversationToolGroup/.test(viewSrc) && /@State\s+expanded:\s+boolean\s*=\s*false;/.test(viewSrc), '@Prop group/@State expanded=false');
  ok(/Text\('工具 · ' \+ this\.group\.name \+ ' ×' \+ this\.group\.count\)/.test(viewSrc) && /Text\(this\.group\.summary\)/.test(viewSrc) && /this\.expanded \? '收起' : '展开'/.test(viewSrc), 'header strings');
  ok(/\.onClick\(\(\) => \{\s*this\.expanded = !this\.expanded;\s*\}\)/.test(viewSrc), 'header toggle onClick');
  ok(/if \(this\.expanded\) \{[\s\S]{0,500}ForEach\(this\.group\.items, \(item: ConversationItem\) => \{[\s\S]{0,100}ConversationRow\(\{ item: item \}\)[\s\S]{0,100}\}, \(item: ConversationItem\) => item\.key\)/.test(viewSrc), 'expanded child ForEach/key');
  const addAll = featAdded.join('\n');
  ok(!/\bfetch\s*\(|XMLHttpRequest|pairRemote|host-capture|session\/prompt|updateQueue|session\/updateQueue|\brpc\b/i.test(addAll), 'new network/write/RPC in feat added lines');
  ok(!/^\s*import .*from .*(services|rpc|host|network)/m.test(addAll), 'new service import in feat');
  ok(fs.readFileSync('app/entry/src/main/ets/components/ConversationView.ets', 'utf8').includes('this.getUIContext().getPromptAction().showToast'), 'view still has showToast');
  ok(read('tests/unit/conversation.test.ts').includes("test('P2-05b: consecutive same-name tool cards group into an expandable summary while non-tool rows stay unchanged'"), 'new test name');
  const baseTestCount = (git('show', BASELINE + ':tests/unit/conversation.test.ts').match(/^test\(/gm) || []).length;
  const nowTestCount = (read('tests/unit/conversation.test.ts').match(/^test\(/gm) || []).length;
  eq(nowTestCount - baseTestCount, 1, 'one new test in conversation.test.ts');
});

// ================================================================ 7. independent semantic probes
ck('semantics probes: leading reasoning before group stays separate; 1/2 consecutive reasoning folded (count=tools, items include reasoning); trailing reasoning after single/group not swallowed (single rows keep item.key); group+trailing reasoning+other-name -> group + reasoning + single; same-name after assistant -> separate groups; cross-name -> separate groups; empty -> []; all five states summary fixed order 运行中1·失败1·已取消1·未知1·完成2; pending turnRunning -> 运行中2; idle -> 未知2; state transition group key changes; non-group keys exact; input not mutated; plainText unchanged; group.items original order', () => {
  const run = (entries, opts) => { const m = buildConversation(entries, opts); return { m, g: groupConversationItems(m.items) }; };
  let r = run([entry({ seq: 1, kind: 'reasoning', speaker: '思考', text: 'lead' }), pendingCall(2), pendingCall(3), result(4, 'c2'), result(5, 'c3')]);
  eq(r.g.map((g) => ({ c: g.count, n: g.name, s: g.summary, k: g.key, items: g.items.map((i) => i.kind + ':' + i.seq) })), [{ c: 1, n: '', s: '', k: r.m.items[0].key, items: ['reasoning:1'] }, { c: 2, n: 'pwsh', s: '完成 2', k: r.g[1].key, items: ['tool:2', 'tool:3'] }], 'leading reasoning');
  ok(r.g[1].items.every((it) => r.m.items.includes(it)), 'group items are original item refs');
  r = run([pendingCall(10), entry({ seq: 11, kind: 'reasoning', speaker: '思考', text: 'r1' }), entry({ seq: 12, kind: 'reasoning', speaker: '思考', text: 'r2' }), pendingCall(13), result(14, 'c10'), result(15, 'c13')]);
  eq(r.g.map((g) => ({ c: g.count, s: g.summary, items: g.items.map((i) => i.kind + ':' + i.seq) })), [{ c: 2, s: '完成 2', items: ['tool:10', 'reasoning:11', 'reasoning:12', 'tool:13'] }], 'two reasoning folded');
  r = run([pendingCall(20), entry({ seq: 21, kind: 'reasoning', speaker: '思考', text: 'tail' })]);
  eq(r.g.map((g) => ({ c: g.count, k: g.key, items: g.items.map((i) => i.kind + ':' + i.seq), keyExact: g.count === 1 ? g.key === g.items[0].key : null })), [{ c: 1, k: r.m.items[0].key, items: ['tool:20'], keyExact: true }, { c: 1, k: r.m.items[1].key, items: ['reasoning:21'], keyExact: true }], 'single trailing');
  r = run([pendingCall(30), pendingCall(31), result(32, 'c30'), result(33, 'c31'), entry({ seq: 34, kind: 'reasoning', speaker: '思考', text: 't1' }), entry({ seq: 35, kind: 'reasoning', speaker: '思考', text: 't2' })]);
  eq(r.g.map((g) => ({ c: g.count, s: g.summary, items: g.items.map((i) => i.kind + ':' + i.seq) })), [{ c: 2, s: '完成 2', items: ['tool:30', 'tool:31'] }, { c: 1, s: '', items: ['reasoning:34'] }, { c: 1, s: '', items: ['reasoning:35'] }], 'group trailing 2');
  eq([r.g[1].key, r.g[2].key], [r.m.items[2].key, r.m.items[3].key], 'trailing keys exact');
  r = run([pendingCall(40), pendingCall(41), entry({ seq: 42, kind: 'reasoning', speaker: '思考', text: 'between' }), pendingCall(43, 'read', 'r43')]);
  eq(r.g.map((g) => ({ c: g.count, n: g.name, items: g.items.map((i) => i.kind + ':' + i.seq) })), [{ c: 2, n: 'pwsh', items: ['tool:40', 'tool:41'] }, { c: 1, n: '', items: ['reasoning:42'] }, { c: 1, n: 'read', items: ['tool:43'] }], 'trailing before other-name');
  eq([r.g[1].key, r.g[2].key], [r.m.items[2].key, r.m.items[3].key], 'group+trailing keys exact');
  r = run([pendingCall(50), pendingCall(51), entry({ seq: 52, kind: 'assistant', speaker: 'DSH', text: 'mid', tone: 'assistant' }), pendingCall(53), pendingCall(54)]);
  eq(r.g.map((g) => ({ c: g.count, items: g.items.map((i) => i.kind + ':' + i.seq) })), [{ c: 2, items: ['tool:50', 'tool:51'] }, { c: 1, items: ['assistant:52'] }, { c: 2, items: ['tool:53', 'tool:54'] }], 'same-name after assistant');
  ok(r.g[0].key !== r.g[2].key, 'separated group keys distinct');
  r = run([pendingCall(60, 'a', 'a1'), pendingCall(61, 'a', 'a2'), pendingCall(62, 'b', 'b1'), pendingCall(63, 'b', 'b2')]);
  eq(r.g.map((g) => ({ c: g.count, n: g.name, s: g.summary })), [{ c: 2, n: 'a', s: '未知 2' }, { c: 2, n: 'b', s: '未知 2' }], 'cross-name pairs');
  eq(groupConversationItems([]), [], 'empty');
  // direct items all 5 states
  const mk = (i, state, name = 'pwsh') => ({ key: 'tool-' + i + '-' + i + ':' + state, kind: 'tool', seq: i, endSeq: i, title: name, text: '', detail: '', tone: 'tool', streaming: false, tool: { name, callId: 'c' + i, args: '', result: '', resultDetail: '', resultIsError: false, hasResult: true, state } });
  const direct = [mk(1, 'running'), mk(2, 'error'), mk(3, 'canceled'), mk(4, 'unknown'), mk(5, 'success'), mk(6, 'success')];
  const dg = groupConversationItems(direct);
  eq(dg.map((g) => ({ c: g.count, s: g.summary, k: g.key })), [{ c: 6, s: '运行中 1 · 失败 1 · 已取消 1 · 未知 1 · 完成 2', k: 'toolgroup-pwsh-1-6-6-1,1,1,1,2' }], 'all five states fixed order');
  eq(toolStateLabel('running') + '|' + toolStateLabel('error') + '|' + toolStateLabel('canceled') + '|' + toolStateLabel('unknown') + '|' + toolStateLabel('success'), '运行中|失败|已取消|未知|完成', 'five labels');
  r = run([pendingCall(80), pendingCall(81)], { turnRunning: true }); eq(r.g.map((g) => g.summary), ['运行中 2'], 'pending running summary');
  r = run([pendingCall(80), pendingCall(81)], {}); eq(r.g.map((g) => g.summary), ['未知 2'], 'pending idle summary');
  const gRun = run([pendingCall(80), pendingCall(81)], { turnRunning: true }).g[0];
  const gDone = run([pendingCall(80), pendingCall(81), result(82, 'c80')], { turnRunning: true }).g[0];
  // exact actual transition summary: one success, one running (still pending with turnRunning)
  eq(gDone.summary, '运行中 1 · 完成 1', 'transition summary running+success'); ok(gRun.key !== gDone.key, 'transition key differs');
  // no mutation + plain text unchanged + model unchanged
  const before = JSON.stringify(direct); const pt = conversationPlainText(run([pendingCall(1), pendingCall(2), result(3, 'c1'), result(4, 'c2')]).m);
  const m = run([pendingCall(1), pendingCall(2), result(3, 'c1'), result(4, 'c2')]); const ptBefore = conversationPlainText(m.m); const modelJson = JSON.stringify(m.m); groupConversationItems(m.m.items); groupConversationItems(m.m.items);
  eq(conversationPlainText(m.m), ptBefore, 'plainText unchanged'); eq(JSON.stringify(m.m), modelJson, 'model unchanged'); eq(JSON.stringify(direct), before, 'direct input unchanged'); eq(pt, ptBefore, 'plain text stable');
  eq(groupConversationItems(m.m.items).map((g) => g.key), groupConversationItems(m.m.items).map((g) => g.key), 'group keys stable');
});

// ================================================================ 8. tests
ck('tests: independent rerun 260/260 (25 files, 0 fail) and focused 23/23 (0 fail); author unit-tests.txt / tool-group-focused.txt unchanged from author and match; +1 P2-05b test; author log 260/23', () => {
  const files = fs.readdirSync('tests/unit').filter((n) => n.endsWith('.test.ts')).sort().map((n) => 'tests/unit/' + n);
  const run = (args) => { const r = spawnSync(process.execPath, ['--test', ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); const m = (r.stdout + r.stderr).match(/tests (\d+)[\s\S]*?pass (\d+)[\s\S]*?fail (\d+)/); return { status: r.status, tests: m ? +m[1] : -1, pass: m ? +m[2] : -1, fail: m ? +m[3] : -1 }; };
  eq(files.length, 25, 'test files'); const all = run(files), foc = run(['tests/unit/conversation.test.ts', 'tests/unit/history.test.ts']);
  eq([all.status, all.tests, all.pass, all.fail], [0, 260, 260, 0], 'all tests'); eq([foc.status, foc.tests, foc.pass, foc.fail], [0, 23, 23, 0], 'focused tests');
  ok(/tests 260[\s\S]*?pass 260[\s\S]*?fail 0/.test(read(path.join(P2, 'unit-tests.txt'))), 'author unit log 260');
  ok(/tests 23[\s\S]*?pass 23[\s\S]*?fail 0/.test(read(path.join(P2, 'tool-group-focused.txt'))), 'author focused log 23');
});

// ================================================================ 9. docs / state / low items / test gaps
ck('docs/state: README author v1/red PENDING/slice only; contract 33 lines + limitations; caps §27.1 + workspace note + acceptance §4Z.1/P2-05b row/author ledger; P2/P1-05/P2-04 boxes [ ]; P2-05/P2-04 NOT complete; not default native; P2-05a final f39bef3 unchanged; build1 disclosure present; lows R-L1–R-L4 disclosed; no P2-05b closure/final; author scanner count 19 vs manifest 18 (D-1); page-time 67 vs 63 (D-3); full-B 3 groups not disclosed (D-2)', () => {
  ok(/状态（author v1；2026-12-19 03:43 \+08；待 red 独立复核；仅切片；不计完成）/.test(readme) && /待 red 独立复核/.test(readme) && /不计 P2-05 完整 \/ P2-04 完成/.test(readme) && /P2\/P1-05 复选框保持 `\[ \]`/.test(readme) && /不默认 native/.test(readme), 'README author/pending/state');
  ok(/^## 1\. 实现/m.test(readme) && /^## 6\. 已知低项/m.test(readme) && /^## 7\. 提交链/m.test(readme) && /^## 8\. 证据文件/m.test(readme) && /作者 25 文件 \+ manifest/.test(readme), 'README sections/count');
  eq(contract.trimEnd().split('\n').length, 33, 'contract line count'); ok(/Only consecutive\/near-consecutive same-name tools within a run are grouped/.test(contract) && /Folded reasoning is hidden until expand/.test(contract) && /Group expanded state is lost when group state changes/.test(contract), 'contract limitations');
  ok(/R-L1 同族/.test(readme) && /折叠 reasoning/.test(readme) && /设备覆盖/.test(readme) && /build1 为作者设计迭代/.test(readme), 'README low disclosures');
  ok(caps.includes('### 27.1 P2-05b 连续同类工具调用摘要合并') && caps.includes('**author v1 待 red 独立复核；无 closure/final**') && caps.includes('P2/P1-05 框保持 `[ ]`') && caps.includes('仅切片、不计完成'), 'caps §27.1');
  ok(ws.includes('2026-12-19 03:41–03:42 插入进展（P2-05b/P2-05') && ws.includes('author v1 待 red 独立复核；无 closure/final；') && ws.includes('P2/P1-05 框 `[ ]`') && ws.includes('不默认 native'), 'workspace note');
  ok(acc.includes('## 4Z. P2-05b/P2-05 连续同类工具调用摘要合并') && acc.includes('### 4Z.1 作者证据（author v1；feat `3b95e74`；待 red）') && acc.includes('| P2-05b | 连续同类工具调用摘要合并（可展开；P2-05 切片；实验预览；不勾 P2-05） |') && acc.includes('| 2026-12-19 03:44 +08 | **P2-05b/P2-05 连续同类工具调用摘要合并（可展开）作者证据（author v1；待 red 独立复核'), 'acceptance P2-05b author blocks');
  ok(acc.slice(acc.indexOf('## 4Z.'), acc.lastIndexOf('## 8.')).includes('已知低项/限制（待 red 独立核）') && acc.slice(acc.indexOf('## 4Z.'), acc.lastIndexOf('## 8.')).includes('build1 为作者设计迭代不保留'), 'acceptance §4Z lows/build1');
  ok(/- \[ \] \*\*P2-05 工具和交互\*\*/.test(ws) && /- \[ \] \*\*P1-05 状态与回归\*\*/.test(ws) && /- \[ \] \*\*P2-04 Composer\*\*/.test(ws), 'P2/P1-05/P2-04 boxes remain [ ]');
  ok(!/P2-05b[^\n]{0,100}(lead closure `[0-9a-f]{7,}|closure checked|final record（本提交)/.test(acc + readme + caps + ws) && !/P2-05b 已收口|P2-05b 最终|P2-05b.*已关闭/.test(acc + readme + caps + ws), 'P2-05b closure/final claimed');
  ok(acc.includes('author v1；待 red 独立复核；不计完成') && acc.includes('P2-05 完整（问题/审批/跨名分组等）/P2-04 完整/P1-05/P2-06 未完成'), 'acceptance pending/slice');
  ok(!/^### 27\.[2-9]/m.test(caps), 'no P2-05b closure/final section in caps');
  ok(/build1 .*非最终|build1.*NOT final/i.test(buildTxt + readme) && /01\/02.*不保留/.test(readme + deviceFacts) && /2 builds \/ 2 installs \/ 2 cold starts/.test(readme), 'build1 disclosure');
  // red-audit not in author manifest; no closure/final yet
  ok(!/red-audit/.test(manifest.split('== P2-05b/P2-05')[0]) || /red-audit/.test(manifest), 'manifest exists');
  ok(!manifest.includes('red-audit/checks.mjs') && !manifest.includes('red-audit/review.md'), 'red-audit not in author manifest');
  // R-L5/R-L6/R-L7 soft probes
  const child = (seq, state) => ({ key: 'tool-' + seq + '-' + seq + (state ? ':' + state : ''), kind: 'tool', seq, endSeq: seq, title: 'pwsh', text: '', detail: '', tone: 'tool', streaming: false, tool: { name: 'pwsh', callId: 'c' + seq, args: '', result: '', resultDetail: '', resultIsError: false, hasResult: true, state: state || 'success' } });
  // duplicate-seq adversarial: two groups of same name, same first.seq and same counts/length
  const adv = buildConversation([
    entry({ seq: 700, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'a', detail: 'x1', toolCallId: 'x1', tone: 'tool' }),
    entry({ seq: 701, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'b', detail: 'x2', toolCallId: 'x2', tone: 'tool' }),
    entry({ seq: 702, kind: 'assistant', speaker: 'DSH', text: 'sep', tone: 'assistant' }),
    entry({ seq: 700, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'c', detail: 'x3', toolCallId: 'x3', tone: 'tool' }),
    entry({ seq: 703, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'd', detail: 'x4', toolCallId: 'x4', tone: 'tool' }),
  ]);
  const advg = groupConversationItems(adv.items); const advMulti = advg.filter((g) => g.count > 1);
  eq(advMulti.length, 2, 'adversarial duplicate-seq groups'); eq(advMulti[0].key, advMulti[1].key, 'duplicate-seq key collision reproduced');
  soft('R-L5', 'low/robustness (not app-reachable): group key uses first.seq, not first.key; with unique record seq (extractHistoryView/mergeConversationRecords app path, verified B) keys are unique, but direct buildConversation with two tool runs sharing a duplicate seq can produce two identical multi-group keys (our adversarial probe: toolgroup-pwsh-700-2-2-0,0,0,2,0 twice). HistoryEntry[] contract does not enforce tool-seq uniqueness; existing tests reuse seq for tool+reasoning. Harden by keying on first.key and/or add duplicate-seq test; no B/device impact; low accepted.');
  const weird = groupConversationItems([child(1, 'success'), child(2, 'weird')]);
  eq(weird[0].summary, '完成 2', 'unexpected-state fallback summary'); eq(toolStateLabel('weird'), '未知', 'unexpected-state label');
  soft('R-L6', 'low/defensive: toolGroupStateCounts uses else -> 完成 for any state outside running/error/canceled/unknown (i.e. success and unexpected strings), while toolStateLabel falls back to 未知. All five typed ConversationToolState values are counted/labelled correctly (independent all-five test), so no reachable path from buildConversation; only out-of-union JS/adversarial state gives summary 完成 vs label 未知. Optional explicit success check + unknown fallback; low.');
  soft('R-L7', 'test sufficiency: +1 author test covers core (success+error order/args/results/callIds/key prefix; all-success; different names & assistant separator; reasoning folded; trailing reasoning; empty; non-group keys). Gaps: all-five-state summary order, running/canceled summary, leading/multiple reasoning, same-name multi-segments separated by assistant, trailing reasoning after single tool, duplicate-seq key collision, unexpected-state fallback. Our independent probes cover these and pass except R-L5/R-L6; recommend extending unit test in author v2 (optional, not must-fix).');
  soft('R-L1', 'accepted low: group expanded state is ToolGroupRow local @State; group key includes state counts, so group state change (running->success etc) rebuilds ToolGroupRow collapsed; child card expanded state local + state-key rebuild (P2-05a R-L1 family); static 02/03/04 unaffected; no persistence across navigation.');
  soft('R-L2', 'accepted design/low: intermediate reasoning folded into the group is hidden while collapsed and restored in original order on expand (03 shows 工具·pwsh@1105, 思考过程@1238, 工具·pwsh@1371; parent reasoning@809 stays outside); disclosed in README/contract; no content lost.');
  soft('R-L3', 'accepted scope: only consecutive/near-consecutive same-name runs; different name or any non-reasoning row breaks; trailing reasoning not swallowed; no cross-name/global per-turn grouping, duration/retry/cancel/group copy; P2-05 full not done; slice only.');
  soft('R-L4', 'accepted device-coverage limitation: 5 captures cover only all-success bottom group (完成 2); mixed error/canceled/unknown/running summaries, cross-name/separator/trailing reasoning, live pending group, failure injection are unit/probe-only; no Host write/failure injection; slice coverage limitation accepted. Note full-B earlier 2 groups not captured = D-2.');
  soft('mixed-state-layout', 'residual untested UI: all-five-state summary string can be long; only all-success 完成 2 badge is device-captured; mixed-state header width/wrap not device-tested. No code defect shown; note as slice UI coverage limitation.');
  // D-1 / D-2 / D-3 must be present in findings
  ok(softFindings.some((f) => f.id === 'D-1') && softFindings.some((f) => f.id === 'D-2') && softFindings.some((f) => f.id === 'D-3'), 'D findings present');
});

// ================================================================ 10. author leak / evidence hygiene
ck('leak/author: author leak-scan 19 text / high-risk 0 / baseline 1 (P0-06); 5 JPEG/5 XML all 1320x2232 5/5 unique, no PNG; leak-scan excludes XML and says red should full-repo scan; author scope no known-secret load; actual 19 matches leak-scan/README, manifest 18 = D-1; 5 captions no raw path; no raw path in P2-05b XML; images 5 unique; independent red leak-audit.cjs performed separately (known-secret/high-risk/path/screenshots)', () => {
  ok(/text files scanned: 19\b/.test(leakTxt) && /high-risk literal hits: 0/.test(leakTxt) && /pre-existing baseline hits \(not introduced by P2-05b\): 1/.test(leakTxt), 'author leak counts');
  ok(/image dimensions all 1320x2232: true; unique image sha256: 5 of 5; duplicates found: none/.test(leakTxt) && /images in P2-05b: 5 JPEG; PNG in dir: 0; XML dumps: 5/.test(leakTxt), 'author image facts');
  ok(/docs\/native-acceptance\.md is not in the author scanner scope/.test(leakTxt) && /No known runtime secret values/.test(leakTxt), 'author scanner limits disclosed');
  ok(!fs.readdirSync(P2).some((n) => /\.png$/i.test(n)), 'no PNG in P2-05b');
  for (const f of Object.keys(CAP).filter((n) => /\.xml$/.test(n))) ok(!/C:\\Users\\|C-Users-|AppData\\Local/.test(read(path.join(P2, f))), 'raw path in capture XML ' + f);
  for (const f of Object.keys(CAP).filter((n) => /\.jpeg$/.test(n))) { const b = fs.readFileSync(path.join(P2, f)); ok(!b.includes(Buffer.from('C:' + String.fromCharCode(92) + 'Users' + String.fromCharCode(92))), 'raw path in JPEG ' + f); }
});

// ================================================================ final output
const failed = results.filter((r) => !r.ok);
const lines = [];
lines.push('== red-verifier P2-05b independent consistency / semantics / evidence checks ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('object: author HEAD ' + AUTHOR + ' (2026-12-19T03:44:38+08:00); feat ' + FEAT + ' (03:42:20); baseline P2-05a final ' + BASELINE + ' (03:39:46)');
lines.push('run point: BEFORE acceptance red notes (author docs still say red independent review PENDING); tracked worktree clean; only untracked `' + RED + '/` red files; independent leak-audit.cjs runs separately after notes.');
lines.push('scope: repo/HAP/TEMP author-facts + Host P2-04f baseline read-only; no device I/O in this script (read-only HDC bm/aa checked separately by red: updateTime 1797622910497 / Mission #228); no Host write; no .credentials.yaml content read.');
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail, ' + softFindings.length + ' soft');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('');
lines.push('soft findings / dispositions: ' + softFindings.length);
for (const f of softFindings) lines.push('  [' + f.id + '] ' + f.summary);
lines.push('');
lines.push('review findings: 0 must-fix; 3 doc/evidence low (D-1 manifest text 18 vs actual/leak/README 19; D-2 full B has 3 multi groups but docs/captures only cover bottom one; D-3 page latency docs 67 ms vs actual XML 63 ms) + lows R-L1–R-L7 accepted/disclosed (expanded local/collapse, folded reasoning hidden, consecutive-only scope, all-success device coverage, key uniqueness relies on unique tool seq, unexpected-state fallback else->完成 vs label 未知, test gaps).');
lines.push('stats: author 26 files = 25 rows / 26 files incl manifest; 16 text LF/0 CR; 5 JPEG+5 XML 1320x2232 5/5 unique; HAP build2 f34676a6…/4,067,229 B/03:41:47.280; build1 821ac2cc…/4,066,683 B superseded/disclosed; 2 builds/2 installs/2 cold starts; Host B 119 events/7 pwsh pairs success/seq99-102 callId; full B model 28 items -> 22 groups (3×count2 + single 23); independent tests 260/260 + focused 23/23; author leak 19/0/1.');
lines.push('note: author manifest does not include red-audit; after red review + 8 red-audit files, lead should recompute manifest at closure/final (expected 33 rows/34 files = 25 author + 8 red + manifest) and fix D-1/D-2/D-3 docs (no HAP rebuild needed); output docs still say red PENDING until author v2/closure/final.');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
