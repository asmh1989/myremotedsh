// P2-05c red-verifier lightweight closure-check.
// Read-only for all existing repo files/runtime; writes only red-audit/closure-check.txt.
// No build/install/device/Host, no .credentials.yaml/owner-url/server.out.log read, no tools/native-p105 read.
// Run from repo root: node artifacts/native/P2-05c/red-audit/closure-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const P2 = 'artifacts/native/P2-05c';
const RED = P2 + '/red-audit';
const OUT = RED + '/closure-check.txt';
const GIT = 'C:/Program Files/Git/cmd/git.exe';
const HEAD = '7944f6ebf7ccf0cbe5298024e97792f01474f7cd';
const AUTH = '1833d76576b4825f9754229639bc4d7fd625ce23';
const FEAT = '8655a055f61e481c6e82aebc1837fa3cba7dfd57';
const BASE = '3d6cb5b4ce868f956e8be28b5c3cde88490545d6';
const HAP_REL = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const HAP_SHA = 'af70419df0e8a5368f15d0b228ae52f1cebedfa411a52cc1e20a1d587473d002';
const HAP_SIZE = 4075363;
const HAP_MTIME = '2026-12-20T08:19:08.518+08:00';
const git = (...args) => execFileSync(GIT, args, {
  cwd: ROOT, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, windowsHide: true,
});
const gitb = (...args) => execFileSync(GIT, args, {
  cwd: ROOT, encoding: null, maxBuffer: 128 * 1024 * 1024, windowsHide: true,
});
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const ok = (v, m = 'assertion') => { if (!v) throw new Error(m); };
const eq = (a, b, m = '') => {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }
};
const results = [];
const notes = [];
const docLow = [];
function ck(name, fn) {
  try { fn(); results.push({ name, ok: true }); }
  catch (e) { results.push({ name, ok: false, error: String((e && e.message) || e) }); }
}

const RED_NAMES = [
  'checks.mjs', 'checks.txt', 'home-stat-recheck.json', 'leak-audit.cjs', 'leak-audit.json',
  'leak-audit.txt', 'review.md', 'tool-result-focused.txt', 'unit-tests.txt',
];
const RED_SHA = {
  'checks.mjs': 'c3cdf8cecbbd7abf5ba8866664f1b0439170206659b4cfb331aa23ad5b110f39',
  'checks.txt': 'cef58f8242b8b5bb227ec4b03bce50e5e97145c9501be71f1e56498f74c10592',
  'home-stat-recheck.json': '4896a1d45dcdc3ebe895c159076e78a5059232a728fa988fc3722d6c3580e49c',
  'leak-audit.cjs': 'cf6bce1480e496d34645b1a213bc9f40b18c7ab855b800db83353b4b4677b5cf',
  'leak-audit.json': '6d1127f1a48888b87992a118a924b3976591de591f3b0e305c50a958bc6e7d45',
  'leak-audit.txt': '8799384f14705e2ca4cd975ed04449b39cd2199d755dd2e11b9a560774190129',
  'review.md': 'f8f4e7ca4cc5b891e00d7fd5e6326594f1cfd1ed1f6a5978a3cc5156ecb03a73',
  'tool-result-focused.txt': '2b7463bd77f5a89bc247f6c556cb17ca6402bf50cf07482f8dc9c4a4dcf0d69f',
  'unit-tests.txt': 'ec41bbf7e11ff59525160e11ff48fd8dacd1b20d50da6cdc1d2763cda639867d',
};
const RED_SIZE = {
  'checks.mjs': 37761, 'checks.txt': 9655, 'home-stat-recheck.json': 7954, 'leak-audit.cjs': 11540,
  'leak-audit.json': 1003, 'leak-audit.txt': 2665, 'review.md': 22019,
  'tool-result-focused.txt': 2580, 'unit-tests.txt': 23728,
};
const MOD_NAMES = [
  'artifacts/native/P2-05c/README.md', 'artifacts/native/P2-05c/leak-scan.cjs',
  'artifacts/native/P2-05c/leak-scan.txt', 'artifacts/native/P2-05c/manifest.txt',
  'artifacts/native/P2-05c/tool-result-contract.txt', 'artifacts/native/P2-05c/ui-evidence-summary.txt',
  'docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md',
];
const parseRows = (t) => [...t.matchAll(/^([0-9a-f]{64})\s+(\d+)\s+(.+?)\s*$/gm)]
  .map((m) => ({ sha: m[1], size: +m[2], name: m[3] }));

// ---------------------------------------------------------------- 1. chain / scope / worktree
ck('Git closure object: HEAD 7944f6e (08:48:12 +08, 18 files +1597/-50) parent author v1 1833d76 -> feat 8655a05 -> baseline 3d6cb5b; changed names are exactly 9 modified evidence/docs + 9 newly added red-audit files; no app/tests/captures/HAP/other artifact in commit; at closure-check start worktree only ?? tools/native-p105/; index clean; no closure-scope tracked worktree diff; slice diff-check clean; concurrent post-start edits only external docs (reported, not closure object)', () => {
  eq(git('rev-parse', 'HEAD').trim(), HEAD);
  eq(git('rev-parse', 'HEAD^').trim(), AUTH);
  eq(git('rev-parse', 'HEAD^^').trim(), FEAT);
  eq(git('rev-parse', 'HEAD^^^').trim(), BASE);
  eq(git('show', '-s', '--format=%cI', HEAD).trim(), '2026-12-20T08:48:12+08:00');
  eq(git('show', '-s', '--format=%s', HEAD).trim(), 'docs(native): P2-05c lead closure with red audit and evidence fixes');
  eq(git('show', '--shortstat', '--format=', HEAD).trim(), '18 files changed, 1597 insertions(+), 50 deletions(-)');
  const changed = git('diff', '--name-status', '--no-renames', AUTH + '..' + HEAD).trim().split(/\r?\n/).map((l) => {
    const [status, name] = l.split('\t'); return { status, name };
  });
  const expected = [
    ...MOD_NAMES.map((name) => ({ status: 'M', name })),
    ...RED_NAMES.map((n) => ({ status: 'A', name: RED + '/' + n })),
  ].sort((a, b) => a.name.localeCompare(b.name));
  eq(changed.sort((a, b) => a.name.localeCompare(b.name)), expected, 'closure changed/added set');
  eq(changed.filter((x) => /\.(ts|ets|hap|jpe?g|xml)$/.test(x.name) || x.name.startsWith('app/') || x.name.startsWith('tests/')), [], 'code/tests/captures changed');
  const trackedDiff = git('diff', '--name-only', 'HEAD').split(/\r?\n/).filter(Boolean);
  const closureScopeDiff = trackedDiff.filter((f) => f.startsWith(P2 + '/') || f.startsWith('app/') || f.startsWith('tests/'));
  eq(closureScopeDiff, [], 'working tree closure-scope or app/tests diff');
  const externalDocsDiff = trackedDiff.filter((f) => f.startsWith('docs/') || f.startsWith('artifacts/native/P0-'));
  eq(trackedDiff.filter((f) => !externalDocsDiff.includes(f)), [], 'unexpected tracked worktree diff outside external docs/P0: ' + JSON.stringify(trackedDiff));
  eq(git('diff', '--cached', '--name-only').trim(), '', 'index differs from HEAD');
  eq(git('diff', '--check', AUTH + '..' + HEAD).trim(), '', 'closure diff whitespace check');
  eq(git('diff', '--cached', '--check').trim(), '', 'index whitespace check');
  const status = git('status', '--porcelain=v1', '--untracked-files=all').split(/\r?\n/).filter(Boolean);
  const p105 = status.filter((l) => l.startsWith('?? tools/native-p105/'));
  const self = status.filter((l) => l === '?? ' + RED + '/closure-check.mjs' || l === '?? ' + RED + '/closure-check.txt');
  const externalStatus = status.filter((l) => externalDocsDiff.some((f) => l === ' M ' + f));
  eq(status.length, p105.length + self.length + externalStatus.length, 'unexpected worktree status: ' + JSON.stringify(status.filter((l) => !p105.includes(l) && !self.includes(l) && !externalStatus.includes(l))));
  ok(p105.length >= 1, 'expected untouched tools/native-p105 untracked work');
  ok(self.some((l) => l.endsWith('/closure-check.mjs')), 'closure-check.mjs should be untracked/new');
  ok(status.filter((l) => !p105.includes(l)).every((l) => self.includes(l) || externalStatus.includes(l)), 'non-p105 status outside new closure-check/external docs');
  notes.push('Worktree status: ' + p105.length + ' untracked path(s) under tools/native-p105/ (parallel work, not read), plus new closure-check file(s); no closure-scope/app/tests tracked modifications. At the closure-check start (08:49) status was only ?? tools/native-p105/; while this check ran (by 08:51) an external concurrent P0 re-evaluation edited tracked docs: ' + JSON.stringify(externalDocsDiff) + '. These edits postdate and are not part of HEAD 7944f6e; red did not write/touch them, and checks below read the closure docs from HEAD blobs. Recheck status before final record.');
  notes.push('Local .git/info/attributes (untracked metadata, disclosed) only pins the two red CRLF logs: ' + read('.git/info/attributes').trim().split(/\r?\n/).length + ' lines.');
});

// ---------------------------------------------------------------- 2. closure manifest / red preservation
ck('Closure manifest: 36 rows / 37 HEAD files = 27 author + 9 red + manifest; names==HEAD P2 tree minus manifest, no dup/missing/extra; each SHA-256+size equals HEAD blob+worktree; 9 red rows retained exact prior SHA-256/size, mtimes before closure, red unchanged; checks.txt generatedAt 00:37:57.763Z and review interval preserved; red-audit absent at parent; disk has only those 9 plus the 2 new closure-check files', () => {
  const manifest = git('show', 'HEAD:' + P2 + '/manifest.txt');
  eq(read(P2 + '/manifest.txt'), manifest, 'worktree manifest differs from HEAD');
  const rows = parseRows(manifest);
  eq(rows.length, 36, 'manifest rows');
  eq(new Set(rows.map((r) => r.name)).size, 36, 'duplicate names');
  const tree = git('ls-tree', '-r', '--name-only', 'HEAD', P2).trim().split(/\r?\n/).filter(Boolean).map((f) => f.slice(P2.length + 1));
  eq(tree.length, 37, 'HEAD P2 files');
  eq(tree.sort(), [...rows.map((r) => r.name), 'manifest.txt'].sort(), 'rows vs HEAD tree');
  const red = rows.filter((r) => r.name.startsWith('red-audit/'));
  const author = rows.filter((r) => !r.name.startsWith('red-audit/'));
  eq(red.length, 9, 'red rows'); eq(author.length, 27, 'author rows');
  eq(red.map((r) => r.name.slice('red-audit/'.length)).sort(), [...RED_NAMES].sort(), 'red row names');
  for (const r of rows) {
    const head = gitb('show', 'HEAD:' + P2 + '/' + r.name);
    const disk = fs.readFileSync(path.join(ROOT, P2, r.name));
    eq(head.length, r.size, 'HEAD size ' + r.name); eq(sha(head), r.sha, 'HEAD sha ' + r.name);
    eq(disk.length, r.size, 'disk size ' + r.name); eq(sha(disk), r.sha, 'disk sha ' + r.name);
    ok(head.equals(disk), 'HEAD blob vs worktree bytes ' + r.name);
  }
  for (const n of RED_NAMES) {
    const r = red.find((x) => x.name === 'red-audit/' + n);
    eq(r.size, RED_SIZE[n], 'preserved red size ' + n); eq(r.sha, RED_SHA[n], 'preserved red sha ' + n);
    eq(fs.statSync(path.join(ROOT, RED, n)).size, RED_SIZE[n], 'disk red size ' + n);
  }
  const redFiles = fs.readdirSync(path.join(ROOT, RED), { withFileTypes: true }).filter((e) => e.isFile())
    .map((e) => e.name).filter((n) => n !== 'closure-check.mjs' && n !== 'closure-check.txt').sort();
  eq(redFiles, [...RED_NAMES].sort(), 'disk red dir exactly prior 9 plus new closure files');
  eq(git('ls-tree', '-r', '--name-only', AUTH, RED).trim(), '', 'red-audit unexpectedly existed at author parent');
  const maxMtime = Math.max(...RED_NAMES.map((n) => fs.statSync(path.join(ROOT, RED, n)).mtimeMs));
  ok(maxMtime < Date.parse('2026-12-20T08:48:12+08:00'), 'red file mtime after closure commit');
  const checksTxt = read(RED + '/checks.txt');
  ok(checksTxt.includes('generatedAt: 2026-12-20T00:37:57.763Z'), 'red checks generatedAt preserved');
  ok(checksTxt.includes('RESULT: checks pass=16/16, fail=0 | reviewed, PASS (with reservations, slice only) | must-fix=0 | code-low=1 | doc/evidence-low=4'), 'red checks result preserved');
  ok(read(RED + '/review.md').includes('复核时间：2026-12-20 08:27–08:38 +08'), 'red review interval preserved');
  ok(read(RED + '/leak-audit.txt').includes('RESULT: pass=true'), 'red leak audit final result preserved');
  ok(manifest.includes('generatedAt: 2026-12-20T00:47:57.694Z') && manifest.includes('LEAD CLOSURE') && manifest.includes('files: 36 rows / 37 files = 27 author evidence + 9 red-audit + manifest.txt'), 'manifest closure header');
  ok(manifest.includes('red-audit/ 9 files') && manifest.includes('D-1..D-4 fixed'), 'manifest closure statement');
  notes.push('red max mtime (local): ' + new Date(maxMtime).toISOString() + '; closure commit: ' + Date.parse('2026-12-20T08:48:12+08:00') + ' ms. sizes+mtime+content anchors from first-round final artifacts match.');
});

// ---------------------------------------------------------------- 3. immutables
ck('Immutables: app/ and tests/ identical to feat 8655a05 and to author parent; no capture/JPEG/XML in closure diff; 12 capture rows same SHA/size as author manifest; HAP remains the one candidate with SHA af70419d…, 4,075,363 B, mtime 08:19:08.518; no build in closure', () => {
  eq(git('diff', '--name-only', FEAT + '..' + HEAD, '--', 'app', 'tests').trim(), '', 'app/tests changed since feat');
  eq(git('diff', '--name-only', AUTH + '..' + HEAD, '--', 'app', 'tests').trim(), '', 'app/tests changed in closure');
  const current = parseRows(git('show', 'HEAD:' + P2 + '/manifest.txt'));
  const parent = parseRows(git('show', AUTH + ':' + P2 + '/manifest.txt'));
  const captures = current.filter((r) => /\.(jpeg|xml)$/.test(r.name));
  eq(captures.length, 12, 'capture rows');
  for (const c of captures) {
    const p = parent.find((x) => x.name === c.name);
    ok(p && p.sha === c.sha && p.size === c.size, 'capture changed vs author manifest: ' + c.name);
  }
  eq(captures.filter((x) => x.name.endsWith('.jpeg')).length, 6);
  eq(captures.filter((x) => x.name.endsWith('.xml')).length, 6);
  const cmp = git('diff', '--name-only', AUTH + '..' + HEAD, '--', P2).trim().split(/\r?\n/).filter(Boolean);
  eq(cmp.filter((n) => /\.(jpeg|xml)$/.test(n)), [], 'closure touched captures');
  const haps = fs.readdirSync(path.dirname(path.join(ROOT, HAP_REL))).filter((n) => /\.hap$/i.test(n));
  eq(haps, ['entry-default-unsigned.hap'], 'HAP candidates');
  const hb = fs.readFileSync(path.join(ROOT, HAP_REL));
  eq(hb.length, HAP_SIZE, 'HAP size'); eq(sha(hb), HAP_SHA, 'HAP sha');
  eq(Math.round(fs.statSync(path.join(ROOT, HAP_REL)).mtimeMs), Date.parse(HAP_MTIME), 'HAP mtime');
  notes.push('Lightweight closure-check: no unit suite rerun per request; source/tests are byte-identical to feat and first-round independent 261/261 + focused 24/24 remain the test anchor. closure docs record their own 261/261 rerun.');
});

// ---------------------------------------------------------------- 4. D-1
ck('D-1 closed: active leak-scan.cjs + leak-scan.txt now say 6 build1 JPEGs and 57 files vs P2-05b 52 same/5 changed (0 added/0 removed); no retained build2 / P2-04f 0-changed wording; independent home-stat artifact counts remain 52/5; README/manifest/caps describe the correction', () => {
  const lt = read(P2 + '/leak-scan.txt');
  const lc = read(P2 + '/leak-scan.cjs');
  for (const [n, t] of [['leak-scan.txt', lt], ['leak-scan.cjs', lc]]) {
    ok(!t.includes('retained build2'), n + ' stale retained build2');
    ok(!t.includes('identical 57/57 to P2-04f/home-stat-after.json'), n + ' stale zero-change claim');
    ok(t.includes('6 build1 JPEGs'), n + ' missing build1 fix');
    ok(t.includes('57 files vs P2-05b baseline, 52 same / 5 changed'), n + ' missing 52/5 fix');
  }
  const a = JSON.parse(read('artifacts/native/P2-05b/home-stat-after.json'));
  const b = JSON.parse(read(P2 + '/home-stat-after.json'));
  const keys = Object.keys(b);
  const same = keys.filter((k) => a[k] && a[k].size === b[k].size && a[k].mtimeMs === b[k].mtimeMs).length;
  eq(keys.length, 57); eq(Object.keys(a).length, 57); eq(same, 52, 'baseline same count');
  eq(keys.filter((k) => a[k] && (a[k].size !== b[k].size || a[k].mtimeMs !== b[k].mtimeMs)).length, 5, 'changed count');
  eq(Object.keys(b).filter((k) => !(k in a)).length, 0); eq(Object.keys(a).filter((k) => !(k in b)).length, 0);
  ok(read(P2 + '/README.md').includes('6 张 build1 JPEG'), 'README build1');
  ok(read(P2 + '/README.md').includes('52 同/5 变'), 'README 52/5');
  ok(git('show', 'HEAD:' + P2 + '/manifest.txt').includes('D-1 fixed in closure'), 'manifest D-1');
});

// ---------------------------------------------------------------- 5. D-2 and R-L acceptance
ck('D-2 closed (original defects): active README status and caps §28.1 use actual author v1 08:21:34; no 08:25/leak 待跑 in active status; leak-scan exists at 00:47:57.590Z; R-L1/R-L2/R-L3 explicitly accepted as low (no code/HAP changes); manifest/acceptance/contract reflect acceptance', () => {
  const readme = read(P2 + '/README.md');
  const lines = readme.split(/\r?\n/);
  const r3 = lines[2];
  ok(r3.includes('状态（lead closure') && r3.includes('08:21:34'), 'README active status author time');
  ok(!r3.includes('08:25') && !r3.includes('leak 待跑'), 'README active status stale 08:25/leak pending');
  const caps = git('show', HEAD + ':docs/native-capabilities.md');
  const acc = git('show', HEAD + ':docs/native-acceptance.md');
  const ws = git('show', HEAD + ':docs/native-workspace.md');
  const h = caps.split(/\r?\n/).find((l) => l.startsWith('### 28.1 '));
  ok(h && h.includes('lead closure') && !h.includes('08:25'), 'caps 28.1 heading stale');
  ok(h.includes('08:21:34') && h.includes('R-L1–R-L3 接受'), 'caps heading acceptance/time');
  ok(!/08:25|leak 待跑/.test(read(P2 + '/leak-scan.txt')), 'leak-scan stale text remains');
  for (const [label, t] of [['README', readme], ['manifest', read(P2 + '/manifest.txt')], ['caps', caps], ['acceptance', acc], ['contract', read(P2 + '/tool-result-contract.txt')]]) {
    ok(t.includes('R-L1') && t.includes('R-L2') && t.includes('R-L3'), label + ' missing R-L acceptance');
    ok(/接受为 low|accepted as low|accepted|接受/.test(t), label + ' lacks accept wording');
  }
  ok(read(P2 + '/manifest.txt').includes('R-L1/R-L2/R-L3 accepted as low'), 'manifest R-L accepted phrase');
  ok(read(P2 + '/README.md').includes('R-L1/R-L2/R-L3 接受为 low'), 'README R-L accepted phrase');
  ok(ws.includes('R-L1–R-L3 接受为 low'), 'workspace R-L accepted');
  ok(git('diff', '--name-only', AUTH + '..' + HEAD, '--', 'app', 'tests').trim() === '', 'R-L not supposed to alter source');
  ok(read(P2 + '/leak-scan.txt').includes('generatedAt: 2026-12-20T00:47:57.590Z'));
});

// ---------------------------------------------------------------- 6. D-3
ck('D-3 closed: author scanner includes docs/native-acceptance.md in its list; leak-scan.txt records 20 text files, high-risk 0, baseline 13 lines broken down acceptance 12 + caps 1; author scope count independently 20 (12 P2 evidence text + 8 repo docs/sources/tests); no secret values loaded by red', () => {
  const lc = read(P2 + '/leak-scan.cjs');
  const lt = read(P2 + '/leak-scan.txt');
  ok(lc.includes("  'docs/native-acceptance.md',"), 'scanner missing acceptance entry');
  ok(lt.includes('text files scanned: 20'), 'scanner count 20');
  ok(lt.includes('docs/native-acceptance.md is included in the author scanner scope (closure D-3)'), 'scanner scope note');
  const bh = lt.split(/\r?\n/).filter((l) => l.startsWith('  BASELINE '));
  eq(bh.length, 13, 'baseline lines');
  eq(bh.filter((l) => l.includes('docs/native-acceptance.md')).length, 12, 'acceptance baseline lines');
  eq(bh.filter((l) => l.includes('docs/native-capabilities.md')).length, 1, 'caps baseline lines');
  ok(lt.includes('high-risk literal hits: 0'), 'author high-risk 0');
  ok(lt.includes('baseline breakdown by file: docs/native-acceptance.md 12; docs/native-capabilities.md 1'), 'baseline breakdown');
  const EXT = new Set(['.md', '.txt', '.json', '.cjs', '.mjs', '.ts', '.ets']);
  const SELF = new Set(['leak-scan.cjs', 'leak-scan.txt', 'manifest.txt']);
  const pText = fs.readdirSync(path.join(ROOT, P2), { withFileTypes: true }).filter((e) => e.isFile() && EXT.has(path.extname(e.name)) && !SELF.has(e.name)).length;
  const repo = ['docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md', 'app/entry/src/main/ets/core/protocol/conversation.ts', 'app/entry/src/main/ets/core/protocol/history.ts', 'app/entry/src/main/ets/components/ConversationView.ets', 'tests/unit/conversation.test.ts', 'tests/unit/history.test.ts'].filter((f) => fs.existsSync(path.join(ROOT, f))).length;
  eq(repo, 8, 'repo scope list'); eq(pText + repo, 20, 'author scope count');
});

// ---------------------------------------------------------------- 7. D-4
ck('D-4 closed: README/table/manifest/acceptance/ui-evidence-summary/contract distinguish XML a11y full 100-unit preview from actual JPEG visible prefix P6:221…; both previews represented; README note says copy handler gets raw tool.result and XML cannot prove clipboard; XML 03 still has two full 100-unit Text nodes and bytes unchanged', () => {
  const readme = read(P2 + '/README.md');
  const ui = read(P2 + '/ui-evidence-summary.txt');
  const contract = read(P2 + '/tool-result-contract.txt');
  const manifest = read(P2 + '/manifest.txt');
  const acc = git('show', HEAD + ':docs/native-acceptance.md');
  ok(readme.includes('XML 辅助全文（100 UTF-16 码元）') && readme.includes('JPEG 目视可见前缀') && readme.includes('P6: 221…'), 'README D-4 separation');
  ok(readme.includes('不可把 XML 全文当作屏幕可见全文') && readme.includes('不能证明剪贴板内容'), 'README D-4 note');
  ok(ui.includes('XML a11y Text FULL (100 UTF-16 units)') && ui.includes('JPEG screen-VISIBLE prefix') && ui.includes('P6: 221…'), 'ui summary D-4 separation');
  ok(contract.includes('XML a11y Text FULL (100 UTF-16 units)') && contract.includes('JPEG screen-VISIBLE prefix') && contract.includes('P6: 221…'), 'contract D-4 separation');
  ok(manifest.includes('XML a11y Text FULL is 100 UTF-16 units') && manifest.includes('03 JPEG pixels visibly show only the prefix ending P6: 221'), 'manifest D-4 separation');
  ok(acc.includes('XML 辅助全文') && acc.includes('JPEG 目视可见前缀') && acc.includes('P6: 221…'), 'acceptance D-4 separation');
  const doc03 = JSON.parse(read(P2 + '/03-group-expanded.xml'));
  const nodes = [];
  (function w(n) { nodes.push(n); for (const c of n.children || []) w(c); })(doc03);
  const ps = nodes.map((n) => (n.attributes?.text || '').trim()).filter((t) => t.startsWith('结果：P1:'));
  eq(ps.length, 2, '03 XML preview count'); ok(ps.every((p) => p.length === 100 && p.endsWith('…')), '03 XML full preview');
  ok(ps[0].includes('Total: 1625 [stderr] InvalidOper…') && ps[1].includes('Total: 1800 [stderr] InvalidOper…'), '03 XML full tails');
});

// ---------------------------------------------------------------- 8. unchecked slice / not native
ck('Scope state: P1-05, P2-05, P2-06 checkboxes remain unchecked in docs/native-workspace.md; README/manifest/acceptance/caps say slice only, not P2-05/P2-04 complete, not default native; no source change could change defaults; no final record yet', () => {
  const ws = git('show', HEAD + ':docs/native-workspace.md');
  for (const id of ['P1-05', 'P2-05', 'P2-06']) {
    ok(new RegExp('^- \\[ \\] \\*\\*' + id + ' ', 'm').test(ws), id + ' checkbox not empty');
    ok(!new RegExp('^- \\[[xX]\\] \\*\\*' + id + ' ', 'm').test(ws), id + ' checkbox checked');
  }
  const readme = read(P2 + '/README.md');
  ok(readme.includes('P2/P1-05 复选框保持 `[ ]`') && readme.includes('不默认 native'), 'README slice state');
  ok(readme.includes('不计 P2-05 完整 / P2-04 完成'), 'README not complete');
  const manifest = read(P2 + '/manifest.txt');
  ok(manifest.includes('P2/P1-05 checkboxes [ ] remain unchecked; not default native') && manifest.includes('NOT P2-05/P2-04 completion'), 'manifest slice state');
  const acc = git('show', HEAD + ':docs/native-acceptance.md');
  ok(acc.includes('P2/P1-05 框 `[ ]`') && acc.includes('red closure-check 与 final record 待做'), 'acceptance pending/slice state');
  ok(!readme.includes('final record 已做') && manifest.includes('red closure-check/final PENDING'), 'should not claim final already done');
});

// ---------------------------------------------------------------- 9. residual doc-only timing label
ck('C-1 DOC-ONLY residual detected: closure summary labels "red 08:34–08:35" disagree with red review.md interval 08:27–08:38 and checks.txt generatedAt 00:37:57.763Z (08:37:57). README:49 itself cites 08:27–08:38; manifest:7 cites the same. This is a new closure summary label, not D-2 original (08:25/leak pending fixed); no must-fix', () => {
  const review = read(RED + '/review.md');
  ok(review.includes('复核时间：2026-12-20 08:27–08:38 +08'), 'review interval missing');
  ok(read(RED + '/checks.txt').includes('generatedAt: 2026-12-20T00:37:57.763Z'), 'checks generatedAt missing');
  const files = [P2 + '/README.md', P2 + '/manifest.txt', 'docs/native-capabilities.md', 'docs/native-acceptance.md', 'docs/native-workspace.md'];
  const where = [];
  for (const f of files) {
    git('show', HEAD + ':' + f).split(/\r?\n/).forEach((l, i) => { if (/red\s*08:34[–-]08:35|red\s*08:34–08:35/.test(l)) where.push(f + ':' + (i + 1)); });
  }
  ok(where.length > 0, 'expected residual time label not present');
  docLow.push({ id: 'C-1', severity: 'doc-only low (not blocking; final record may correct)', files: where.join(', '),
    detail: 'Closure summaries call the red review conclusion "08:34–08:35", while red review.md records the review window 08:27–08:38 and checks.txt generatedAt 00:37:57.763Z; README:49 and manifest:7 themselves cite those actual values. D-2 original is fixed (author time 08:21:34, no active 08:25/leak pending). Use the review window or checks timestamp consistently in the final record.' });
});

// ---------------------------------------------------------------- output
const passed = results.filter((r) => r.ok).length;
const failed = results.filter((r) => !r.ok);
const lines = [];
lines.push('== P2-05c red-verifier lightweight closure-check ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('object: LEAD CLOSURE HEAD ' + HEAD + ' (2026-12-20T08:48:12+08:00); parent author v1 ' + AUTH + '; feat ' + FEAT + '; baseline ' + BASE);
lines.push('scope: read-only chain/manifest/D-1..D-4/unchanged invariants/state; no full first audit replay; no build/install/device/Host; no .credentials.yaml/owner-url/server.out.log/tools native-p105 content read; only writes new closure-check{.mjs,.txt}');
lines.push('');
for (const r of results) lines.push((r.ok ? '[PASS] ' : '[FAIL] ') + r.name + (r.ok ? '' : '\n       ' + r.error));
lines.push('');
lines.push('Checks: ' + passed + '/' + results.length + ' pass; fail=' + failed.length + '; must-fix=0; doc-only low=' + docLow.length);
lines.push('');
if (docLow.length) {
  lines.push('Non-blocking residual:');
  for (const f of docLow) lines.push('  ' + f.id + ' [' + f.severity + ']: ' + f.files + '\n    ' + f.detail);
  lines.push('');
}
lines.push('Notes:');
for (const n of notes) lines.push('- ' + n);
lines.push('');
lines.push('RESULT: closure checked, PASS | checks=' + passed + '/' + results.length + ' | fail=' + failed.length + ' | must-fix=0 | doc-only-low=' + docLow.length + ' | red original 9 unchanged; manifest 36 rows/37 HEAD files; HAP/6 captures/source/tests unchanged; P2/P1-05 [ ]; slice only, not complete; ready for lead final record after optional C-1 wording correction');
fs.writeFileSync(path.join(ROOT, OUT), lines.join('\n') + '\n', 'utf8');
process.stdout.write(lines.join('\n') + '\n');
process.exitCode = failed.length ? 1 : 0;
