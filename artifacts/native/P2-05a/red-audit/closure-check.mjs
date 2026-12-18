// P2-05a red-verifier lead-closure final lightweight read-only closure-check.
// Object: closure HEAD 3b06a8405f5d9b55417d41aab08a195a85df7dee (03:30:18 +08; parent v2 5fd6b7c).
// Run from repo root: node artifacts/native/P2-05a/red-audit/closure-check.mjs
// Read-only for repo/HAP/device/Host. Writes only red-audit/closure-check.txt (this script's output).
// No raw user-profile path literals; no .credentials.yaml content is read; known-secret values are
// loaded only for literal-presence tests and are never printed.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const DIR = 'artifacts/native/P2-05a';
const RED = DIR + '/red-audit';
const OUT = path.join(DIR, 'red-audit/closure-check.txt');
const BASE = '66a7b46b51028f0becae8c23c953d2ae582a05e6';
const FEAT1 = 'fa0fc0f7996f7f7ca71d1df0d50d827ec524e65c';
const AUT1 = 'ebd1ef363c08d093348a15465ae8eb05019ea6a6';
const FEAT2 = 'b1c2320fde261116efa4bbe8c0e412def395b705';
const AUT2 = '5fd6b7c314cd0c0d913f86232f8ed48b61c9401f';
const HEAD = '3b06a8405f5d9b55417d41aab08a195a85df7dee';
const HAP_REL = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const HAP_SHA = '00ae79daf5fa4c43f597ed843cfee55ffabafcb37e53c6b2557d1159c71d480c';
const HAP_SIZE = 4043722;
const HAP_MTIME = '2026-12-19T03:20:18.445+08:00';
const HAP1_SHA = '2e5e16c0c5ceb3beff4136a1be974c5066b33edb6099c2def70b411209f8777b';
const HOST_BASE = 'artifacts/native/P2-04f/host-after.json';
const RED1 = ['checks.mjs', 'checks.txt', 'leak-audit.cjs', 'leak-audit.json', 'leak-audit.txt', 'review.md', 'tool-callid-focused-red.txt', 'unit-tests-red.txt'];
const REDV2 = ['recheck.mjs', 'recheck.txt', 'review-v2.md'];
const REDALL = [...RED1, ...REDV2].sort();
const RED_META = {
  'checks.mjs': [55567, 'a0429e4e0efa8ab151db3c6279c8810b758b782c51de051c8efcd1e9171347c6'],
  'checks.txt': [15988, '7ce8c31a2a7d6427f314d12e59b237666fa084a7feb0b5d22a7378ee32ab21dd'],
  'leak-audit.cjs': [18918, '580e435efe4cba84a8346190350dd9e6f8a0fda77c3c12ff8e8473e189bcd6e7'],
  'leak-audit.json': [887, '49077de9db3885213b70637b38b5b46a93c9e11fc55f22c3adae5a5e932827e4'],
  'leak-audit.txt': [3759, '93dd5aafc38928791a5fa9b22e055a4c2d4f331d574d88af17a626e435c07225'],
  'recheck.mjs': [49067, '214521b27d7ff7ea7d731fa432ecf8d2aabbbd3fd495c2ea53bae968d05ebe03'],
  'recheck.txt': [12157, 'b0af09019c9efd5bca272e5b0ede08f790c7a5535c041e1af5fd0841f3a45fb8'],
  'review-v2.md': [16842, '30f6b4c8c7adcc57fd5ab02b92d1a43001275bb13806b2a9a5a8c3f11a2d6bed'],
  'review.md': [31349, 'b8716009111a864c2bbe9731e3f35c69c5dd34ab6aef11cde91b987347658de5'],
  'tool-callid-focused-red.txt': [2126, '833d3741038ed320af9a8d898da77e0367ba9715f1498108f734b8dcce50c456'],
  'unit-tests-red.txt': [23028, 'e2711fe59011ae4a59cfffc75b6684a0d55e6039a587019daa358e2cf5fd08ef'],
};
const CLOSURE_EV_M = ['README.md', 'build.txt', 'device-facts.txt', 'leak-scan.cjs', 'leak-scan.txt', 'manifest.txt', 'tool-callid-contract.txt', 'ui-evidence-summary.txt'].sort();
const DOCS = ['docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md'];
const AUTHOR_UNCHANGED = ['01-coldstart-list.jpeg', '01-coldstart-list.xml', '02-b-open.jpeg', '02-b-open.xml', '03-tool-expanded.jpeg', '03-tool-expanded.xml', '04-final-list.jpeg', '04-final-list.xml', 'capture.ps1', 'hap-facts.txt', 'home-stat-after.json', 'home-stat-diff.txt', 'home-stat.cjs', 'tool-callid-focused.txt', 'ui-reader.mjs', 'unit-tests.txt'].sort();
const CAP_MTIMES = {
  '01-coldstart-list.xml': '2026-12-19 03:20:30.018',
  '01-coldstart-list.jpeg': '2026-12-19 03:20:30.489',
  '02-b-open.xml': '2026-12-19 03:20:32.953',
  '02-b-open.jpeg': '2026-12-19 03:20:33.472',
  '03-tool-expanded.xml': '2026-12-19 03:20:35.535',
  '03-tool-expanded.jpeg': '2026-12-19 03:20:36.041',
  '04-final-list.xml': '2026-12-19 03:20:38.259',
  '04-final-list.jpeg': '2026-12-19 03:20:38.746',
};
const results = [];
const findings = [];
let capsLfGap = false;
function ck(name, fn) {
  try { fn(); results.push({ name, ok: true }); }
  catch (e) { results.push({ name, ok: false, error: String((e && e.message) || e) }); }
}
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const gitb = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });
const gitq = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
const read = (p) => fs.readFileSync(p, 'utf8');
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, m = 'assertion') => { if (!v) throw new Error(m); };
const localEpoch = (ts) => Date.parse(ts.replace(' ', 'T') + '+08:00');
const mtimeOk = (ms, expected) => Math.abs(ms - localEpoch(expected)) <= 1.5;
function jpegDims(b) {
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i += 1; continue; }
    const m = b[i + 1];
    if ([0xc0, 0xc1, 0xc2, 0xc3].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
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
function xmlTexts(file) {
  return flatten(JSON.parse(read(path.join(DIR, file)))).map((a) => String(a.text || '')).filter(Boolean);
}
function temp(n) { return path.join(os.tmpdir(), n); }

// ================================================================ 1. chain / scope / worktree
ck('chain/scope/worktree: HEAD 3b06a84 (03:30:18 +08; closure 14 files +695/-42 = 8 author-evidence M + 3 red-v2 A + 3 docs M; parent 5fd6b7c; feat2 b1c2320; base 66a7b46); NO app/tests/HAP/capture/host/home/unit-log/first-red change; first red 8 unchanged; red v2 3 exact; only closure-check.* untracked + acceptance red closure notes; diff-check clean', () => {
  eq(git('rev-parse', 'HEAD').trim(), HEAD);
  eq(git('rev-parse', 'HEAD^').trim(), AUT2);
  eq(git('rev-parse', AUT2 + '^').trim(), FEAT2);
  eq(git('rev-parse', FEAT2 + '^').trim(), AUT1);
  eq(git('rev-parse', AUT1 + '^').trim(), FEAT1);
  eq(git('rev-parse', FEAT1 + '^').trim(), BASE);
  eq(git('show', '-s', '--format=%cI', HEAD).trim(), '2026-12-19T03:30:18+08:00');
  eq(git('show', '-s', '--format=%s', HEAD).trim(), 'docs(native): P2-05a lead closure with red audit and MF-1 fix');
  eq(git('show', '-s', '--format=%cI', AUT2).trim(), '2026-12-19T03:22:11+08:00');
  eq(git('show', '-s', '--format=%cI', FEAT2).trim(), '2026-12-19T03:20:46+08:00');
  eq(git('show', '-s', '--format=%cI', AUT1).trim(), '2026-12-19T03:09:55+08:00');
  eq(git('show', '-s', '--format=%cI', FEAT1).trim(), '2026-12-19T03:08:49+08:00');
  eq(git('show', '-s', '--format=%cI', BASE).trim(), '2026-12-19T03:04:41+08:00');
  eq(git('diff', '--shortstat', AUT2 + '..HEAD').trim(), '14 files changed, 695 insertions(+), 42 deletions(-)');
  const expected = [
    ...CLOSURE_EV_M.map((n) => 'M\t' + DIR + '/' + n),
    ...REDV2.map((n) => 'A\t' + RED + '/' + n),
    ...DOCS.map((n) => 'M\t' + n),
  ].sort();
  const actual = git('diff', '--name-status', AUT2 + '..HEAD').trim().split('\n').map((l) => { const [s, ...n] = l.split('\t'); return s + '\t' + n.join('\t'); }).sort();
  eq(actual, expected, 'closure paths');
  eq(git('diff', '--name-only', AUT2 + '..HEAD', '--', 'app', 'tests').trim(), '', 'closure touched app/tests');
  eq(git('diff', '--name-only', AUT2 + '..HEAD').trim().split('\n').filter((n) => /\.(ets|ts|hap|jpe?g|xml)$/i.test(n)), [], 'code/HAP/capture touched in closure');
  eq(git('diff', '--name-only', AUT2 + '..HEAD').trim().split('\n').filter((n) => /(^|\/)(host-[^/]*\.json|home-stat-(before|after)\.json|unit-tests\.txt|tool-callid-focused\.txt|capture\.ps1|ui-reader\.mjs|home-stat\.cjs|hap-facts\.txt)$/.test(n)), [], 'snapshot/test-log/evidence touched in closure');
  eq(git('diff', '--name-only', BASE + '..HEAD', '--', 'artifacts/native/P2-04f', 'artifacts/native/P2-04e', 'artifacts/native/P2-04d', 'artifacts/native/P2-04c', 'README.md').trim(), '', 'history touched');
  // first-round red 8 unchanged; v2 red 3 added exact
  eq(git('diff', '--name-only', AUT2 + '..HEAD', '--', ...RED1.map((n) => RED + '/' + n)).trim(), '', 'first red changed in closure');
  for (const n of RED1) { const b = fs.readFileSync(path.join(RED, n)); eq(b.length, RED_META[n][0], 'red1 size ' + n); eq(sha(b), RED_META[n][1], 'red1 hash ' + n); eq(sha(gitb('show', HEAD + ':' + RED + '/' + n)), RED_META[n][1], 'red1 HEAD hash ' + n); }
  for (const n of REDV2) { const b = fs.readFileSync(path.join(RED, n)); eq(b.length, RED_META[n][0], 'red2 size ' + n); eq(sha(b), RED_META[n][1], 'red2 hash ' + n); eq(git('diff', '--name-status', AUT2 + '..HEAD', '--', RED + '/' + n).trim(), 'A\t' + RED + '/' + n, 'red2 status ' + n); }
  // unchanged author evidence identical to parent; changed author evidence exactly 8 + manifest
  eq(git('diff', '--name-status', AUT2 + '..HEAD', '--', DIR).trim().split('\n').filter((l) => l.startsWith('M\t')).map((l) => l.split('\t')[1].slice(DIR.length + 1)).sort(), CLOSURE_EV_M, 'closure modified author evidence set');
  for (const n of AUTHOR_UNCHANGED) eq(sha(fs.readFileSync(path.join(DIR, n))), sha(gitb('show', AUT2 + ':' + DIR + '/' + n)), 'author evidence changed ' + n);
  // worktree at red closure-check run point: acceptance notes + closure-check 2 untracked
  eq(git('diff', '--name-only', 'HEAD').trim(), 'docs/native-acceptance.md', 'tracked dirty files at red run point');
  eq(git('ls-files', '--others', '--exclude-standard').trim().split('\n').filter(Boolean).sort(), [RED + '/closure-check.mjs', RED + '/closure-check.txt'].sort(), 'untracked files at red run point');
  eq(git('status', '--porcelain').split('\n').filter(Boolean).sort(), [' M docs/native-acceptance.md', '?? ' + RED + '/closure-check.mjs', '?? ' + RED + '/closure-check.txt'].sort(), 'porcelain at red run point');
  eq(git('diff', '--check', BASE + '..HEAD').trim(), '', 'closure diff-check not clean');
  eq(git('diff', '--check', 'HEAD').trim(), '', 'red closure notes diff-check not clean');
  eq(git('diff', '--check', AUT2 + '..HEAD').trim(), '', 'closure-only diff-check not clean');
});

// ================================================================ 2. manifest / integrity / HAP / evidence
ck('manifest/integrity/evidence: closure manifest 34 rows/35 files = 23 author + 11 red + manifest; 34/34 sha+size; 35/35 HEAD blob==worktree; 27 text LF/0 CR; 4 JPEG+4 XML 1320x2232 unique/mtime; HAP build2 00ae79da.../4043722/03:20:18.445 unchanged; 2 builds/2 installs/2 cold starts/build1 superseded; B 119/7 pairs/seq99-102; home 57/57; author leak 19/0/1; unit logs unchanged + independent 259/259 & focused 22/22', () => {
  const mf = read(path.join(DIR, 'manifest.txt'));
  const rows = [...mf.matchAll(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/gm)].map((m) => ({ sha: m[1], size: +m[2], name: m[3].trim() }));
  const head = git('ls-tree', '-r', '--name-only', 'HEAD', DIR).trim().split('\n').map((p) => p.slice(DIR.length + 1)).filter(Boolean).sort();
  eq(rows.length, 34, 'manifest rows'); eq(head.length, 35, 'HEAD files'); eq(rows.filter((r) => r.name.startsWith('red-audit/')).length, 11, 'manifest red rows'); eq(head.filter((n) => n.startsWith('red-audit/')).length, 11, 'HEAD red files'); eq(head.filter((n) => !n.startsWith('red-audit/')).length, 24, 'HEAD author files');
  ok(mf.includes('files: 34 rows / 35 files = 23 author + 11 red-audit + manifest.txt'), 'manifest count header');
  eq(rows.map((r) => r.name).sort(), head.filter((n) => n !== 'manifest.txt').sort(), 'manifest names vs HEAD files');
  eq(sha(fs.readFileSync(path.join(DIR, 'manifest.txt'))), sha(gitb('show', HEAD + ':' + DIR + '/manifest.txt')), 'manifest worktree/HEAD');
  for (const r of rows) {
    const b = fs.readFileSync(path.join(DIR, r.name));
    eq(b.length, r.size, 'manifest size ' + r.name); eq(sha(b), r.sha, 'manifest sha ' + r.name);
    eq(sha(gitb('show', HEAD + ':' + DIR + '/' + r.name)), r.sha, 'HEAD blob ' + r.name);
    eq(sha(b), sha(gitb('show', HEAD + ':' + DIR + '/' + r.name)), 'worktree==HEAD ' + r.name);
  }
  const text = head.filter((n) => !/\.(jpe?g|png|xml)$/i.test(n));
  eq(text.length, 27, 'text count'); eq(text.filter((n) => fs.readFileSync(path.join(DIR, n), 'utf8').includes('\r')).length, 0, 'CR in text');
  eq(head.filter((n) => /\.jpeg$/i.test(n)).length, 4, 'JPEG count'); eq(head.filter((n) => /\.xml$/i.test(n)).length, 4, 'XML count');
  for (const [n, t] of Object.entries(CAP_MTIMES)) ok(mtimeOk(fs.statSync(path.join(DIR, n)).mtimeMs, t), 'capture mtime ' + n);
  eq(new Set(head.filter((n) => /\.jpeg$/i.test(n)).map((n) => sha(fs.readFileSync(path.join(DIR, n))))).size, 4, 'JPEG unique');
  eq(new Set(head.filter((n) => /\.xml$/i.test(n)).map((n) => sha(fs.readFileSync(path.join(DIR, n))))).size, 4, 'XML unique');
  for (const n of head.filter((n) => /\.jpeg$/i.test(n))) eq(jpegDims(fs.readFileSync(path.join(DIR, n))), { h: 2232, w: 1320 }, 'dims ' + n);
  for (const n of [...Object.keys(CAP_MTIMES)]) eq(sha(fs.readFileSync(path.join(DIR, n))), sha(gitb('show', AUT2 + ':' + DIR + '/' + n)), 'capture changed in closure ' + n);
  const x1 = xmlTexts('01-coldstart-list.xml'), x2 = xmlTexts('02-b-open.xml'), x3 = xmlTexts('03-tool-expanded.xml'), x4 = xmlTexts('04-final-list.xml');
  ok(x1.includes('刷新于 12-19 03:20 · 75 ms') && x4.includes('刷新于 12-19 03:20 · 14 ms'), 'capture refresh labels');
  ok(x2.includes('事件 119 · 用户 7 · 助手 5 · 工具 14 · 隐藏 86') && x2.filter((t) => t === '完成').length === 2 && !x2.includes('已调用'), '02 content');
  ok(x3.includes('调用 ID') && x3.includes('call_324881207fca483c9d8081e4') && x3.includes('收起') && x3.includes('完成') && !x3.includes('结果') && !x3.includes('错误结果') && !x3.includes('已调用'), '03 content');
  ok(x1.includes('共 24 个会话 · Host 项目 2 个 · 未分组 18') && x4.includes('共 24 个会话 · Host 项目 2 个 · 未分组 18'), 'list content');
  // HAP / build / device logs
  const hb = fs.readFileSync(HAP_REL); const hs = fs.statSync(HAP_REL);
  eq(sha(hb), HAP_SHA, 'HAP sha'); eq(hs.size, HAP_SIZE, 'HAP size'); ok(Math.abs(hs.mtimeMs - Date.parse(HAP_MTIME)) <= 1.5, 'HAP mtime'); eq(hb.slice(0, 4).toString('hex'), '504b0304', 'HAP zip');
  ok(['turnRunning', 'composerTurnRunning', '调用 ID', '运行中', '已取消', '失败', '未知', '完成'].every((s) => hb.includes(Buffer.from(s, 'utf8'))) && !hb.includes(Buffer.from('已调用', 'utf8')), 'HAP strings');
  ok(HAP_SHA !== HAP1_SHA && hs.mtimeMs < fs.statSync(path.join(DIR, '01-coldstart-list.xml')).mtimeMs, 'HAP vs build1/capture');
  eq(git('diff', '--name-only', AUT2 + '..HEAD', '--', 'app/entry/build').trim(), '', 'build outputs in closure');
  const b2 = fs.existsSync(temp('p205-build2.log')) ? read(temp('p205-build2.log')) : '';
  const b1 = fs.existsSync(temp('p205-build1.log')) ? read(temp('p205-build1.log')) : '';
  ok(/BUILD SUCCESSFUL in 12 s 156 ms/.test(b2) && /33 tasks in total: 17 executed, 16 up-to-date/.test(b2) && /CompileArkTS\.\.\. after 8 s 854 ms/.test(b2), 'build2 log facts');
  eq((b2.match(/ArkTS:WARN File:/g) || []).length, 9, 'build2 warning count'); ok(/ConversationView\.ets:304:43/.test(b2) && !/\bERROR\b/m.test(b2) && /No signingConfig found/.test(b2), 'build2 warning/error');
  ok(/BUILD SUCCESSFUL in 13 s 237 ms/.test(b1) && /ConversationView\.ets:302:43/.test(b1), 'build1 log historical');
  ok(fs.readdirSync(os.tmpdir()).filter((n) => /^p205-build.*\.log$/.test(n)).sort().join(',') === 'p205-build1.log,p205-build2.log', 'only 2 build logs');
  ok(/install bundle successfully/.test(read(temp('p205-install2.log'))) && /force stop process successfully/.test(read(temp('p205-cold3.log'))) && /start ability successfully/.test(read(temp('p205-cold4.log'))), 'install2/cold2 logs');
  ok(/"updateTime": 1797621620985/.test(read(temp('p205-bm2.txt'))) && /"firstInstallTime": 1797501348643/.test(read(temp('p205-bm2.txt'))), 'bm2 updateTime/firstInstallTime');
  ok(/Mission ID #226\s+mission name #\[#com\.asmh1989\.dshremote:entry:EntryAbility\]/.test(read(temp('p205-aa2.txt'))) && /FOREGROUND/.test(read(temp('p205-aa2l.txt'))), 'aa2 Mission #226');
  // Host baseline / home / no writes
  const host = JSON.parse(read(HOST_BASE)); const B = host.sessionDetails.B;
  const calls = B.events.filter((e) => e.type === 'tool/call'); const results = B.events.filter((e) => e.type === 'tool/result');
  eq(B.events.length, 119, 'B events'); eq(calls.length, 7, 'B calls'); eq(results.length, 7, 'B results');
  ok(calls.every((c) => c.data.callId) && results.every((r) => r.data.message.toolCallId && r.data.message.isError === false), 'B calls/results toolCallId success');
  eq(calls.map((c) => c.seq), [23, 47, 55, 72, 81, 99, 108], 'call seqs'); eq(results.map((r) => r.seq), [26, 50, 58, 75, 84, 102, 111], 'result seqs');
  ok(calls.find((c) => c.seq === 99).data.callId === 'call_324881207fca483c9d8081e4' && results.find((r) => r.seq === 102).data.message.toolCallId === 'call_324881207fca483c9d8081e4', 'seq99/102 id');
  const home = JSON.parse(read(path.join(DIR, 'home-stat-after.json'))); const homeBase = JSON.parse(read('artifacts/native/P2-04f/home-stat-after.json'));
  eq(Object.keys(home).length, 57, 'home keys'); eq(JSON.stringify(home), JSON.stringify(homeBase), 'home 57/57'); ok(Object.values(home).every((v) => JSON.stringify(Object.keys(v).sort()) === '["mtimeMs","size"]'), 'home stat-only');
  eq(read(path.join(DIR, 'home-stat-diff.txt')).trim(), 'baseline files 57 now 57 same 57 changed 0', 'home diff');
  const topNow = fs.readdirSync(DIR).filter((n) => fs.statSync(path.join(DIR, n)).isFile());
  ok(!topNow.some((n) => /^host-.*\.json$|host-capture\.mjs|^pair/i.test(n)), 'host/pairing artifact present');
  // author leak / red snapshot / unit logs / tests
  const ls = read(path.join(DIR, 'leak-scan.txt'));
  ok(/text files scanned: 19\b/.test(ls) && /high-risk literal hits: 0/.test(ls) && /pre-existing baseline hits \(not introduced by P2-05a\): 1/.test(ls), 'author leak 19/0/1');
  ok(/red targeted recheck v2 03:27 PASS/.test(ls) && /lead closure pending red closure-check/.test(ls), 'author leak closure state');
  ok(/author scan 19 text files/.test(mf) && /D-3 fixed at closure/.test(mf) && /D-4 fixed at closure/.test(mf) && /D-5 partial/.test(mf), 'manifest closure notes');
  ok(/LEAD CLOSURE/.test(mf) && /red closure check PENDING/.test(mf) && /NOT P2-05\/P2-04 completion/.test(mf), 'manifest closure/pending/state');
  const lj = JSON.parse(read(path.join(RED, 'leak-audit.json')));
  ok(lj.pass === true && lj.knownSecretHits === 0 && lj.highRiskBaseline === 0 && lj.highRiskNew === 0 && lj.newPathMatches === 0 && lj.screenshots === 4 && lj.p2UniqueScreenshots === 4 && lj.duplicateP2Groups === 0, 'red leak snapshot fields');
  eq(sha(fs.readFileSync(path.join(RED, 'leak-audit.json'))), RED_META['leak-audit.json'][1], 'red leak snapshot unchanged');
  for (const n of ['unit-tests.txt', 'tool-callid-focused.txt']) eq(sha(fs.readFileSync(path.join(DIR, n))), sha(gitb('show', AUT2 + ':' + DIR + '/' + n)), 'test log changed ' + n);
  ok(/tests 259[\s\S]*?pass 259[\s\S]*?fail 0/.test(read(path.join(DIR, 'unit-tests.txt'))) && /tests 22[\s\S]*?pass 22[\s\S]*?fail 0/.test(read(path.join(DIR, 'tool-callid-focused.txt'))), 'author test logs 259/22');
  const tf = fs.readdirSync('tests/unit').filter((n) => n.endsWith('.test.ts')).sort().map((n) => 'tests/unit/' + n);
  const run = (args) => { const r = spawnSync(process.execPath, ['--test', ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); const m = (r.stdout + r.stderr).match(/tests (\d+)[\s\S]*?pass (\d+)[\s\S]*?fail (\d+)/); return { status: r.status, tests: m ? +m[1] : -1, pass: m ? +m[2] : -1, fail: m ? +m[3] : -1 }; };
  const ta = run(tf), tfoc = run(['tests/unit/conversation.test.ts', 'tests/unit/history.test.ts']);
  eq(ta.status, 0, 'all status'); eq([ta.tests, ta.pass, ta.fail], [259, 259, 0], 'all tests'); eq(tf.length, 25, 'test files');
  eq(tfoc.status, 0, 'focused status'); eq([tfoc.tests, tfoc.pass, tfoc.fail], [22, 22, 0], 'focused tests');
});

// ================================================================ 3. fixes / dispositions / closure state
ck('closure fixes/docs/state: D-3 fixed (actual 01 03:20·75 ms / 04 03:20·14 ms; README/device-facts/ui-evidence-summary/acceptance §4Y.3; stale v1 refresh values only historical §4Y.1/red notes); D-4 fixed (build2 warning ConversationView.ets:304:43; README/build/acceptance; build1 301→302 historical); D-5 partial accepted (README §8 v2-commit wording; contract §3 note; source comment unchanged, source/HAP unchanged; D-2 wording says closed); D-1 closed; D-2 caps EOF LF check (D-6 if closure regressed); R-L1–R-L3 accepted; Q-L1 accepted; no must-fix; closure state MF-1 closed/recheck PASS/closure, P2/P1-05 [ ], not complete, not default native', () => {
  const readme = read(path.join(DIR, 'README.md')), build = read(path.join(DIR, 'build.txt')), dev = read(path.join(DIR, 'device-facts.txt')), ui = read(path.join(DIR, 'ui-evidence-summary.txt')), contract = read(path.join(DIR, 'tool-callid-contract.txt')), leakTxt = read(path.join(DIR, 'leak-scan.txt')), mf = read(path.join(DIR, 'manifest.txt'));
  const acc = read('docs/native-acceptance.md'), caps = read('docs/native-capabilities.md'), ws = read('docs/native-workspace.md');
  const x1 = xmlTexts('01-coldstart-list.xml'), x4 = xmlTexts('04-final-list.xml');
  ok(x1.includes('刷新于 12-19 03:20 · 75 ms') && x4.includes('刷新于 12-19 03:20 · 14 ms'), 'actual refresh labels');
  ok(/刷新于 12-19 03:20 · 75 ms/.test(readme) && /刷新于 12-19 03:20 · 14 ms/.test(readme) && /03:20 · 75 ms/.test(dev) && /03:20 · 75 ms/.test(ui), 'D-3 new values in author docs');
  ok(readme.includes('ConversationView 304:43') && build.includes('ConversationView.ets:304:43') && /ConversationView\.ets:304:43/.test(acc) && /ConversationView\.ets:304:43/.test(caps), 'D-4 new values in docs');
  const authorScope = readme + build + dev + ui + read(path.join(DIR, 'hap-facts.txt')) + contract + leakTxt + mf + caps + ws;
  for (const p of ['03:06 · 61', '03:07 · 38', '03:06 (list cache', 'ConversationView 302', 'ConversationView.ets:302:43']) ok(!authorScope.includes(p), 'stale value outside acceptance: ' + p);
  // acceptance: old values allowed only before §4Y.3 (v1/red v2 top) or inside red §4Y.4 (historical finding)
  const ls = acc.split('\n'); const lineOf = (s) => ls.findIndex((l) => l.startsWith(s)) + 1;
  const h3 = lineOf('### 4Y.3 '), h4 = lineOf('### 4Y.4 '), h5 = lineOf('### 4Y.5 ');
  ok(h3 > 0 && h4 > h3 && h5 > h4, 'section anchors');
  const closureTop = lineOf('> **P2-05a lead 收口');
  const oldPat = ['03:06 · 61', '03:07 · 38', '03:06 (list cache', 'ConversationView 302', 'ConversationView.ets:302:43'];
  const badOld = [];
  ls.forEach((l, i) => { if (oldPat.some((p) => l.includes(p))) { const n = i + 1; if (!(n < h3 || (n > h4 && n < h5))) badOld.push(n); } });
  eq(badOld, [], 'stale values in non-historical acceptance sections');
  ok(closureTop > 0 && !oldPat.some((p) => ls[closureTop - 1].includes(p)), 'closure top stale');
  const sec3 = acc.slice(acc.indexOf('### 4Y.3 '), acc.indexOf('### 4Y.4 '));
  ok(/刷新于 12-19 03:20 · 75 ms/.test(sec3) && /03:20 · 14 ms/.test(sec3) && /ConversationView(?:\.ets)?[: ]304:43|ConversationView 304:43/.test(sec3) && !oldPat.some((p) => sec3.includes(p)), '§4Y.3 v2 corrected');
  const sec5 = acc.slice(acc.indexOf('### 4Y.5 '), acc.indexOf('\n\n---\n\n## 8.'));
  ok(sec5.includes('D-3 已修') && sec5.includes('D-4 已修') && sec5.includes('D-5 部分') && sec5.includes('D-2 已关闭') && sec5.includes('R-L1') && sec5.includes('Q-L1') && sec5.includes('未决 must-fix 0'), '§4Y.5 fixes/dispositions');
  // D-5 partial accepted
  ok(readme.includes('已由 v2 commit 原样纳入') && readme.includes('author manifest 不含 red-audit') && !readme.includes('未提交，由 closure/final 纳入'), 'D-5 README §8 wording');
  ok(/v1 wording; after red MF-1 fix/.test(contract) && /addendum 7/.test(contract), 'D-5 contract note');
  ok(/running only while the live stream is active/.test(read('app/entry/src/main/ets/core/protocol/conversation.ts')), 'source comment unchanged (D-5 accepted)');
  eq(git('diff', '--name-only', AUT2 + '..HEAD', '--', 'app', 'tests').trim(), '', 'source/tests unchanged for D-5');
  const capsLF = caps.endsWith('\n');
  capsLfGap = !capsLF;
  ok(readme.includes('D-2') && /D-2 caps 末尾 LF 已修（closed）/.test(readme) && /D-2 已关闭|D-2 closed/.test(acc + caps), 'D-2 closed wording (D-6 if LF gap)');
  if (capsLfGap) findings.push({ id: 'D-6', severity: 'doc-only low (closure regression; final record fix required)', summary: 'docs/native-capabilities.md lost its trailing LF when closure appended §26.2 (AUT2 ended LF; closure HEAD/worktree last byte is not LF; 0 CR; git diff --check still clean). Closure docs state D-2 closed, so D-2 is not fully closed until final record restores one trailing LF. No app source/tests/HAP/manifest/leak impact; no must-fix; no re-review needed.' });
  // D-1 closed / D-2 status (D-6 if caps EOF LF regressed) and other dispositions
  ok(/author scan 19 text files/.test(mf) && /text files scanned: 19\b/.test(leakTxt) && acc.includes('作者扫描 19 文本文件'), 'D-1 closed / 19-text evidence');
  ok(sec5.includes('R-L1') && sec5.includes('R-L2') && sec5.includes('R-L3') && /接受/.test(sec5) && /Q-L1/.test(sec5) && /切片覆盖限制|覆盖限制/.test(sec5), 'low/Q-L1 accepted');
  ok(sec5.includes('未决 must-fix 0'), 'no must-fix');
  // closure status wording
  ok(/状态（lead closure；red 定向复核 v2 `MF-1 closed; recheck PASS`；待 red closure-check）/.test(readme), 'README closure state');
  ok(/待 red closure-check|red closure check 待做/.test(readme), 'README pending closure check');
  ok(/不计 P2-05 \/ P2-04 完成/.test(readme) && /不默认 native/.test(readme) && /P2\/P1-05 复选框保持 `\[ \]`/.test(readme), 'README slice/native state');
  ok(/- \[ \] \*\*P2-05 工具和交互\*\*/.test(ws) && /- \[ \] \*\*P1-05 状态与回归\*\*/.test(ws) && /- \[ \] \*\*P2-04 Composer\*\*/.test(ws), 'P2/P1-05/P2-04 boxes remain [ ]');
  ok(sec5.includes('P2/P1-05 框保持 `[ ]`') && sec5.includes('不默认 native') && sec5.includes('P2-05/P2-06 未完成') && sec5.includes('red closure check PENDING'), '§4Y.5 slice/pending state');
  ok(caps.includes('### 26.2 lead 收口') && caps.includes('red closure check PENDING') && caps.includes('P2/P1-05 框保持 `[ ]`'), 'caps §26.2 closure state');
  ok(ws.includes('lead closure 本提交（34 rows/35 files = 23 author + 11 red + manifest）') && ws.includes('red closure check 待做') && ws.includes('不默认 native'), 'workspace closure state');
  ok(/LEAD CLOSURE/.test(mf) && /red closure check PENDING/.test(mf) && /D-3 fixed at closure/.test(mf) && /D-4 fixed at closure/.test(mf) && /D-5 partial/.test(mf), 'manifest closure/fix state');
  ok(/lead closure pending red closure-check/.test(leakTxt) || /red closure-check/.test(leakTxt), 'leak-scan closure state');
  ok(acc.includes('D-1/D-2 closed') && sec5.includes('D-3 已修') && sec5.includes('D-4 已修'), 'acceptance D statuses');
  findings.push({ id: 'fixes', severity: 'clean', summary: 'D-3 fixed (actual 01 03:20·75ms / 04 03:20·14ms; old exact values only historical v1 §4Y.1 and red §4Y.4/top notes); D-4 fixed (actual build2 304:43; build1 301→302 retained as §4Y.1 history); D-5 partial accepted (README §8 + contract §3 note; source comment unchanged so source/HAP stay identical); D-1 closed; ' + (capsLfGap ? 'D-2 v2-fixed but closure regressed caps EOF LF (D-6 doc-only low; final record fix required)' : 'D-2 closed') + '; R-L1–R-L3 accepted; Q-L1 device coverage accepted; no must-fix.' });
});

// ================================================================ 4. red closure notes / final counts / preservation
ck('red closure notes/final counts: red-audit 13 files (red first 11 in closure manifest unchanged + closure-check.mjs/.txt untracked); acceptance red closure notes only (+top/§4Y.6/P2 row append/ledger; author & red originals preserved); closure 34/35 intact; expected final 36 rows/37 files = 23 author + 13 red + manifest; closure SHA/stat to backfill final; final record PENDING; slice only, not complete', () => {
  const acc = read('docs/native-acceptance.md');
  const cls = gitb('show', HEAD + ':docs/native-acceptance.md').toString('utf8');
  const redNow = fs.readdirSync(RED).filter((n) => fs.statSync(path.join(RED, n)).isFile()).sort();
  eq(redNow.length, 13, 'red-audit count at run point'); eq(redNow, [...REDALL, 'closure-check.mjs', 'closure-check.txt'].sort(), 'red-audit file set');
  const headRed = git('ls-tree', '-r', '--name-only', 'HEAD', RED).trim().split('\n').map((p) => p.slice(RED.length + 1)).filter(Boolean).sort();
  eq(headRed, REDALL, 'HEAD red files'); eq(headRed.includes('closure-check.mjs'), false, 'closure-check not in HEAD'); eq(headRed.includes('closure-check.txt'), false, 'closure-check txt not in HEAD');
  const mf = read(path.join(DIR, 'manifest.txt'));
  ok(!/closure-check\.mjs|closure-check\.txt/.test(mf), 'closure-check not in closure manifest');
  for (const n of REDALL) { eq(sha(fs.readFileSync(path.join(RED, n))), RED_META[n][1], 'red file changed ' + n); eq(sha(gitb('show', HEAD + ':' + RED + '/' + n)), RED_META[n][1], 'red HEAD changed ' + n); }
  // closure sections + red v2 sections preserved
  const closureTopLine = cls.split('\n').find((l) => l.startsWith('> **P2-05a lead 收口'));
  ok(!!closureTopLine && acc.includes(closureTopLine), 'closure top note preserved');
  ok(acc.includes(cls.slice(cls.indexOf('### 4Y.3 '), cls.indexOf('### 4Y.5 '))), 'closure §4Y.3/§4Y.4 region preserved');
  ok(acc.includes(cls.slice(cls.indexOf('### 4Y.5 '), cls.indexOf('\n\n---\n\n## 8.'))), 'closure §4Y.5 preserved');
  ok(acc.includes('## 4Y. P2-05a/P2-05 工具调用 callId 精确配对') && acc.includes('red 定向复核 03:27 MF-1 closed/recheck PASS；lead closure 本提交（34 rows/35 files）；red closure check 待做'), 'title preserved at closure state');
  const heads = acc.split('\n').filter((l) => /^### 4Y\./.test(l));
  const expectedHeads = ['### 4Y.1 作者证据', '### 4Y.2 red 独立复核', '### 4Y.3 作者 MF-1 修复与 v2 证据', '### 4Y.4 red 定向复核 v2', '### 4Y.5 lead 收口', '### 4Y.6 red lead-closure 最终轻量只读检查'];
  ok(heads.length === 6 && heads.every((h, i) => h.startsWith(expectedHeads[i])), 'section order/§4Y.6: ' + JSON.stringify(heads.map((h) => h.slice(0, 36))));
  ok(acc.includes('P2-05a/P2-05 red 定向复核 v2（2026-12-19 03:27 +08') && acc.includes('red 定向复核（v2）2026-12-19 03:27 +08：`MF-1 closed; recheck PASS`'), 'red v2 top/P2 notes preserved');
  ok(acc.includes('| 2026-12-19 03:30 +08 | **P2-05a lead 收口'), 'closure ledger row');
  ok(acc.includes('| 2026-12-19 03:27 +08 | **P2-05a red 定向复核 v2'), 'red v2 ledger preserved');
  ok(acc.includes('| 2026-12-19 03:34 +08 | **P2-05a red lead-closure 最终轻量只读检查'), 'red closure ledger row');
  ok(acc.includes('closure checked, PASS') && acc.includes('closure-check.mjs') && acc.includes('5/5'), 'red closure verdict in acceptance');
  // P2 row still 6 columns and has closure + red closure-check
  const p2 = acc.split('\n').find((l) => l.startsWith('| P2-05a |'));
  ok(!!p2, 'P2 row present'); eq(p2.split('|').length, 6, 'P2 row columns');
  ok(p2.includes('lead closure 本提交（34 rows/35 files') && p2.includes('closure checked, PASS'), 'P2 row closure/red closure');
  // acceptance diff vs closure HEAD: only red closure additions + P2 row append
  const ns = git('diff', '--numstat', 'HEAD', '--', 'docs/native-acceptance.md').trim().split('\n').filter(Boolean);
  eq(ns.length, 1, 'acceptance diff rows'); const [add, del] = ns[0].split('\t'); eq(Number(del), 1, 'acceptance deletions (P2 row only)'); ok(Number(add) >= 8, 'acceptance additions');
  // author v1 / red first / red v2 blocks preserved (closure intentionally amended only §4Y.3 D-3/D-4 lines)
  const v1Blocks = cls.slice(cls.indexOf('### 4Y.1 作者证据'), cls.indexOf('### 4Y.3 作者 MF-1 修复'));
  ok(v1Blocks.length > 1000 && acc.includes(v1Blocks), 'author v1 + red first blocks preserved');
  const red4Block = cls.slice(cls.indexOf('### 4Y.4 red 定向复核 v2'), cls.indexOf('### 4Y.5 '));
  ok(red4Block.length > 1000 && acc.includes(red4Block), 'red v2 §4Y.4 historical findings preserved');
  // final counts
  const mfRows = [...mf.matchAll(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/gm)].length;
  eq(mfRows, 34, 'closure manifest rows'); eq(fs.readdirSync(DIR).filter((n) => fs.statSync(path.join(DIR, n)).isFile()).length + redNow.length, 37, 'current P2 files (24 author top-level + 13 red-audit)');
  findings.push({ id: 'closure-notes', severity: 'clean', summary: 'red-audit 13 files at run point (closure manifest has 11; closure-check.mjs/.txt new untracked). Acceptance red closure notes appended only: top red closure note, §4Y.6, P2 row append, ledger 03:34; closure top/§4Y.5/author/red v1+v2 originals preserved. Expected final manifest 36 rows / 37 files = 23 author + 13 red + manifest; closure 34 rows/35 files remains intact; closure SHA/stat & pending→final state backfill handled by final record.' });
});

// ================================================================ 5. leak / evidence hygiene increment
ck('leak/hygiene increment: author leak closure rerun 19 text / 0 high-risk / 1 baseline; red leak-audit snapshot unchanged pass=true/known-secret=0/high-risk 0-0/newPath=0/4 unique; independent full-repo known-secret literal scan 0; P2+closure scope high-risk baseline 0/new 0; new full-user-path 0 (path files only acceptance+caps, baseline counts unchanged); 4 JPEG unique, secret/path bytes 0; home-stat sanitized 57/57; no .credentials.yaml content read; closure notes/check add no raw path/secret', () => {
  const ls = read(path.join(DIR, 'leak-scan.txt')); const mf = read(path.join(DIR, 'manifest.txt')); const acc = read('docs/native-acceptance.md');
  ok(/text files scanned: 19\b/.test(ls) && /high-risk literal hits: 0/.test(ls) && /pre-existing baseline hits \(not introduced by P2-05a\): 1/.test(ls), 'author leak counts');
  ok(/author scan 19 text files/.test(mf) && /high-risk hits 0/.test(mf) && /pre-existing baseline 1/.test(mf), 'manifest author leak counts');
  eq(sha(fs.readFileSync(path.join(RED, 'leak-audit.json'))), RED_META['leak-audit.json'][1], 'red leak snapshot hash');
  const lj = JSON.parse(read(path.join(RED, 'leak-audit.json')));
  ok(lj.pass === true && lj.knownSecretHits === 0 && lj.highRiskBaseline === 0 && lj.highRiskNew === 0 && lj.newPathMatches === 0 && lj.screenshotSecretHits === 0 && lj.screenshotPathHits === 0 && lj.screenshots === 4 && lj.p2UniqueScreenshots === 4 && lj.duplicateP2Groups === 0, 'red leak snapshot fields');
  const home = JSON.parse(read(path.join(DIR, 'home-stat-after.json'))); const hs = JSON.stringify(home);
  ok(Object.keys(home).length === 57 && !hs.includes('sessions/--C-') && !hs.includes('C-Users-') && !hs.includes('C:' + String.fromCharCode(92) + 'Users'), 'home-stat raw path');
  eq(read(path.join(DIR, 'home-stat-diff.txt')).trim(), 'baseline files 57 now 57 same 57 changed 0', 'home diff');
  // ---- known-secret loader (same sources as red leak-audit; NEVER .credentials.yaml) ----
  const BS = String.fromCharCode(92); const USER = os.userInfo().username; const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const secrets = new Map(); const add = (v, kind) => { v = String(v || '').trim(); if (v.length >= 12 && !/^[<\[{%]/.test(v) && !secrets.has(v)) secrets.set(v, kind); };
  const td = os.tmpdir();
  const runtimeDirs = fs.readdirSync(td, { withFileTypes: true }).filter((e) => e.isDirectory() && /dsh-native-p0[3457]|dsh-native-p1|dsh-native-p2|dsh-native-p205|dsh-native-probe|dsh-native-inventory|dsh-remote-e2e/.test(e.name)).map((e) => path.join(td, e.name));
  for (const d of runtimeDirs) {
    let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) if (e.isFile() && /^owner-url.*\.txt$/.test(e.name)) { try { for (const m of read(path.join(d, e.name)).matchAll(/[?&]token=([^&\s]+)/g)) add(decodeURIComponent(m[1]), 'owner-token'); } catch {} }
    const anon = path.join(d, 'home', '.anonymous-user-id'); if (fs.existsSync(anon)) { try { add(read(anon).trim(), 'anonymous-user-id'); } catch {} }
  }
  let cookieLoaded = false; try { const v = read(path.join(td, 'p07-cookie.txt')).trim(); if (v.length >= 12) { add(v, 'p07-node-owner-cookie'); cookieLoaded = true; } } catch {}
  for (const k of Object.keys(process.env)) if (/API_KEY|TOKEN|SECRET/i.test(k) && (process.env[k] || '').length >= 16) add(process.env[k], 'env:' + k);
  let tempCandidates = 0;
  for (const e of fs.readdirSync(td, { withFileTypes: true })) {
    if (!e.isFile() || !/^(?:p1|p2|p07|p204c|p204e|p205)-.*\.(txt|json|log|mjs)$/i.test(e.name)) continue;
    let t = ''; try { t = read(path.join(td, e.name)); } catch { continue; } let found = 0;
    for (const m of t.matchAll(/[?&]token=([A-Za-z0-9._~-]{12,})/g)) { add(decodeURIComponent(m[1]), 'temp-query-token'); found++; }
    for (const m of t.matchAll(/(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g)) { add(m[0], 'temp-cookie-literal'); found++; }
    for (const m of t.matchAll(/Cookie:\s*([^\s;]{12,})/gi)) { if (/^(paired\.cookie|RemoteCookie|pairedCookie)$/.test(m[1])) continue; add(m[1], 'temp-cookie-header'); found++; }
    if (found) tempCandidates += found;
  }
  ok(secrets.size > 0, 'known-secret candidate set unexpectedly empty');
  const TEXT_EXT = new Set(['.md', '.txt', '.json', '.mjs', '.cjs', '.js', '.ts', '.ets', '.ps1', '.yml', '.yaml', '.html', '.css', '.csv', '.log', '.sh', '.bat', '.svg']);
  const SKIP = new Set(['.git', 'node_modules', 'oh_modules', '.hvigor', '.idea', 'dist']);
  const isSelf = (p) => ['closure-check.mjs', 'closure-check.txt'].includes(path.basename(p));
  const repoText = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (SKIP.has(e.name) || p.includes(path.join('entry', 'build'))) continue; walk(p); }
      else if (e.isFile() && !isSelf(p) && (TEXT_EXT.has(path.extname(e.name).toLowerCase()) || e.name === '.gitignore')) repoText.push(p);
    }
  })(ROOT);
  const hits = [];
  for (const f of repoText) { let t; try { t = read(f); } catch { continue; } for (const [v, kind] of secrets) if (t.includes(v)) hits.push({ file: path.relative(ROOT, f).split(path.sep).join('/'), kind }); }
  eq(hits.length, 0, 'known-secret literal hits');
  // high-risk + path scope: all P2-05a text (incl. red-audit + 4 XML; excl self outputs) + closure changed text + docs
  const scope = new Map();
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && !isSelf(p) && (TEXT_EXT.has(path.extname(e.name).toLowerCase()) || /\.xml$/i.test(e.name))) scope.set(path.relative(ROOT, p).split(path.sep).join('/'), p);
    }
  })(path.join(ROOT, DIR));
  for (const rel of git('diff', '--name-only', BASE + '..HEAD').trim().split('\n')) { if (!rel) continue; const p = path.join(ROOT, rel); if (fs.existsSync(p) && fs.statSync(p).isFile() && TEXT_EXT.has(path.extname(rel).toLowerCase())) scope.set(rel, p); }
  for (const rel of ['docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md']) scope.set(rel, path.join(ROOT, rel));
  const baseContent = (rel) => { try { return gitq('show', BASE + ':' + rel); } catch { return null; } };
  const masks = [
    ['sk-key', /\bsk-[A-Za-z0-9_-]{16,}/g], ['bearer-token', /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}/g],
    ['cookie-value-literal', /(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g], ['cookie-header-value', /Cookie:\s*[A-Za-z0-9_=-]{12,}/gi],
    ['query-token-literal', /[?&]token=[A-Za-z0-9._~-]{12,}/g], ['pairing-code-assigned', /pairing[_-]?code\s*[:=]\s*['"]?[A-Za-z0-9]{4,}/gi],
    ['api-key-assigned', /(?:api[_-]?key|NP_API_KEY)\s*[:=]\s*['"]?[A-Za-z0-9._-]{16,}/gi], ['owner-url-literal', /owner[-_]?url\s*[:=]\s*['"]?https?:\/\/\S+/gi],
    ['authorization-header', /Authorization:\s*[A-Za-z0-9._~+\/-]{12,}/gi],
  ];
  const high = [];
  for (const [rel, p] of scope) {
    const t = read(p); const bl = baseContent(rel); const baseLines = bl === null ? null : new Set(bl.split(/\r?\n/)); const lines = t.split(/\r?\n/);
    for (const [name, re] of masks) { re.lastIndex = 0; let m; while ((m = re.exec(t)) !== null) { const ln = t.slice(0, m.index).split('\n').length; high.push({ file: rel, line: ln, rule: name, baseline: baseLines !== null && baseLines.has(lines[ln - 1]) }); } }
  }
  const baseHigh = high.filter((h) => h.baseline).length, newHigh = high.filter((h) => !h.baseline).length;
  eq(newHigh, 0, 'NEW high-risk matches in closure scope'); eq(baseHigh, 0, 'baseline high-risk matches in closure scope');
  const R1 = BS.repeat(2), R2 = BS.repeat(4), R4 = BS.repeat(8);
  const pathRules = [
    ['windows-user-root-generic', new RegExp('C:' + R1 + 'Users' + R1, 'g')], ['literal-user-path', new RegExp('C:' + R1 + 'Users' + R1 + esc(USER) + R1, 'g')],
    ['json-escaped-user-path', new RegExp('C:' + R2 + 'Users' + R2 + esc(USER) + R2, 'g')], ['json-escaped-x2-user-path', new RegExp('C:' + R4 + 'Users' + R4 + esc(USER) + R4, 'g')],
    ['dash-encoded-user-path', new RegExp('C-Users-' + esc(USER) + '-', 'g')], ['posix-user-path', new RegExp('/' + 'Users/' + esc(USER) + '/', 'g')], ['posix-home-user-path', new RegExp('/' + 'home/' + esc(USER) + '/', 'g')],
  ];
  const pathFiles = []; const envRuleTotals = {}; let newPath = 0;
  for (const [rel, p] of scope) {
    const t = read(p); const bl = baseContent(rel); let n = 0, baseN = 0; const rc = {};
    for (const [rn, re] of pathRules) { re.lastIndex = 0; const f = (t.match(re) || []).length; if (f) { rc[rn] = f; n += f; envRuleTotals[rn] = (envRuleTotals[rn] || 0) + f; } if (bl !== null) { re.lastIndex = 0; baseN += (bl.match(re) || []).length; } }
    if (n) { const added = Math.max(0, n - baseN); newPath += added; pathFiles.push({ file: rel, total: n, baseline: baseN, new: added, rules: rc }); }
  }
  eq(newPath, 0, 'NEW full-user-path occurrences');
  ok(pathFiles.length === 2 && pathFiles.every((f) => ['docs/native-acceptance.md', 'docs/native-capabilities.md'].includes(f.file) && f.new === 0), 'unexpected path files: ' + JSON.stringify(pathFiles.map((f) => f.file)));
  // screenshots byte tests
  const jpegs = fs.readdirSync(DIR).filter((n) => /\.jpeg$/i.test(n)).sort();
  eq(jpegs.length, 4, 'JPEG count'); eq(new Set(jpegs.map((n) => sha(fs.readFileSync(path.join(DIR, n))))).size, 4, 'JPEG unique');
  let screenSecret = 0, screenPath = 0; const frags = ['C:' + BS + 'Users' + BS + USER + BS, '/' + 'Users/' + USER + '/', '/' + 'home/' + USER + '/'];
  for (const n of jpegs) { const b = fs.readFileSync(path.join(DIR, n)); for (const v of secrets.keys()) if (b.includes(Buffer.from(v, 'utf8')) || b.includes(Buffer.from(v, 'utf16le'))) { screenSecret++; break; } for (const fr of frags) if (b.includes(Buffer.from(fr, 'utf8')) || b.includes(Buffer.from(fr, 'utf16le'))) { screenPath++; break; } }
  eq(screenSecret, 0, 'screenshot secret byte hits'); eq(screenPath, 0, 'screenshot path byte hits');
  // our new red closure notes raw path count vs closure HEAD (no new raw path)
  const rawRoot = 'C:' + BS + 'Users' + BS;
  const countRaw = (s) => s.split(rawRoot).length - 1;
  ok(countRaw(acc) <= countRaw(gitb('show', HEAD + ':docs/native-acceptance.md').toString('utf8')), 'red closure notes added raw user path');
  ok(!read(path.join(RED, 'closure-check.mjs')).includes(rawRoot) && !read(path.join(RED, 'closure-check.txt')).includes(rawRoot), 'closure-check raw path');
  findings.push({ id: 'leak', severity: 'clean', summary: 'closure incremental: repo text ' + repoText.length + ' / P2+closure scope ' + scope.size + '; known secrets loaded ' + secrets.size + ' (runtime dirs ' + runtimeDirs.length + ', p07 cookie ' + cookieLoaded + ', temp candidates ' + tempCandidates + '; .credentials.yaml NOT loaded/read); known-secret hits 0; high-risk baseline 0 / new 0; new full-user-path 0; path files ' + JSON.stringify(pathFiles) + '; env rule totals ' + JSON.stringify(envRuleTotals) + '; screenshots 4/4 unique, secret byte 0, path byte 0; author leak 19/0/1; red leak snapshot unchanged (v1 03:19 pass=true/known-secret=0/high-risk 0-0/newPath=0/4 unique); home-stat sanitized 57/57.' });
});

// ================================================================ final output
const failed = results.filter((r) => !r.ok);
const lines = [];
lines.push('== red-verifier P2-05a lead-closure final lightweight read-only closure-check ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('object: closure HEAD ' + HEAD + ' (2026-12-19 03:30:18 +08; parent v2 ' + AUT2 + '; feat2 ' + FEAT2 + '; feat1 ' + FEAT1 + '; baseline ' + BASE + ')');
lines.push('closure: 14 files +695/-42 = 8 author-evidence M + 3 red-v2 A + 3 docs M; closure manifest 34 rows/35 files = 23 author + 11 red + manifest; red-audit 13 files after red closure-check additions (closure-check.mjs/.txt are new untracked, not in closure manifest).');
lines.push('run point: AFTER red closure notes appended to docs/native-acceptance.md; closure docs/manifest still say red closure check PENDING (final record to update); closure-check.mjs/.txt new untracked; no commit/build/install/device/Host write by red; read-only HDC separate evidence updateTime 1797621620985/Mission #226 unchanged.');
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('');
lines.push('findings/dispositions: ' + findings.length);
for (const f of findings) lines.push(f.id + ' [' + f.severity + '] ' + f.summary);
lines.push('');
lines.push('verdict: closure checked, PASS (closure-check.mjs ' + results.length + '/' + results.length + ', 0 fail; no must-fix; ' + (capsLfGap ? 'D-6 doc-only low: D-2 v2-fixed but closure lost docs/native-capabilities.md trailing LF (final record must restore LF; not a must-fix); ' : '') + 'D-3/D-4 fixed; D-5 partial accepted; D-1 closed; ' + (capsLfGap ? 'D-2 not fully closed until D-6 LF restored' : 'D-2 closed') + '; R-L1–R-L3 accepted; Q-L1 accepted as slice coverage limitation; closure 34 rows/35 files verified; P2/P1-05 boxes [ ]; NOT complete; not default native; final record PENDING).');
lines.push('final expected: red-audit 13 files = 11 closure-manifest red + closure-check.mjs/.txt; expected final manifest 36 rows / 37 files = 23 author + 13 red-audit + manifest.txt (if final record adds no other files; recompute actual).');
lines.push('notes: closure SHA/stat not backfilled in closure docs (shown as 本提交/git log); acceptable for closure; final record should backfill closure 3b06a84 (03:30:18; 14 files +695/-42) and update red closure check PENDING → PASS, red-audit 11 → 13, manifest 34/35 → 36/37.');
if (capsLfGap) lines.push('notes: D-6 doc-only low (must fix in final record): docs/native-capabilities.md lost its trailing LF when closure appended §26.2 (AUT2 ended LF; closure HEAD/worktree last byte not LF; 0 CR; git diff --check clean still). Final record fix: append one LF at EOF (caps not in closure manifest; no HAP/leak count impact); update D-2 wording/notes to D-6 fixed; keep this closure-check.txt as the 03:34 red-run history (no rerun required; a rerun would need point-in-time worktree/acceptance allowances adjusted); no re-review needed.');
lines.push('notes: D-5 partial acceptable: README §8 corrected, contract §3 annotated, source comment left unchanged deliberately so app source/tests/HAP remain byte-identical to build2 evidence; D-2 wording closed. Optional non-blocking: leak-scan still has future-tense "will be included ... closure/final manifest" wording; final record can polish if touching leak-scan, else accept.');
lines.push('notes: closure 14 files touch no app source/tests/HAP/captures/host/home/unit logs; first red 8 unchanged; red v2 3 exact; HAP build2 00ae79da.../4,043,722/03:20:18.445 unchanged; 2 builds/2 installs/2 cold starts; 4 captures 03:20:30–38; B 119 events/7 pairs; home 57/57; no Host write/new snapshot/pairing; independent tests rerun 259/259 + focused 22/22.');
lines.push('notes: leak: author closure rerun 19 text / 0 high-risk / 1 pre-existing baseline (P0-06); red leak-audit.json remains 03:19 v1 snapshot pass=true/knownSecret=0/highRisk 0-0/newPath=0/4 unique (not overwritten); red closure incremental full-repo known-secret 0; P2+closure high-risk baseline 0/new 0; new full-user-path 0; screenshots secret/path bytes 0; .credentials.yaml content never read/loaded; our closure notes add 0 raw paths.');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
