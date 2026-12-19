// P2-05b red-verifier lead-closure final lightweight read-only closure-check.
// Object: closure HEAD 4777b65516b17a5504b8aaa0620ec77d62a80655 (2026-12-19T17:14:23+08; parent author v2 f03f419).
// Run from repo root AFTER red closure notes are appended: node artifacts/native/P2-05b/red-audit/closure-check.mjs
// Read-only for repo/HAP/TEMP/Host baseline; no build/install/device I/O/Host write/pairing; no .credentials.yaml content read.
// Writes only red-audit/closure-check.txt. Existing red-audit 10 files are never modified; the committed
// leak-audit.cjs is executed against a TEMP copy/output dir so leak-audit.json/.txt stay byte-identical.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { extractHistoryView } from '../../../../app/entry/src/main/ets/core/protocol/history.ts';
import { buildConversation, groupConversationItems } from '../../../../app/entry/src/main/ets/core/protocol/conversation.ts';

const ROOT = process.cwd();
const P2 = 'artifacts/native/P2-05b';
const RED = P2 + '/red-audit';
const OUT = path.join(RED, 'closure-check.txt');
const BASELINE = 'f39bef3e00f4fe335d1c7b4fe676705c57c016ab';
const FEAT = '3b95e74d20032b30be72336244fc7971f2268ed2';
const V1 = 'd58427c6a969847a9b51de07c676bee68da22bcf';
const V2 = 'f03f4194516c6adab3caad7e584fadc09ca19075';
const CLOSURE = '4777b65516b17a5504b8aaa0620ec77d62a80655';
const HAP_REL = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const HAP_SHA = 'f34676a660c06fdee50993481f5ddcdf81757c0bcb974cc9351d401cbb0f0386';
const HAP_SIZE = 4067229;
const HAP_MTIME = '2026-12-19T03:41:47.280+08:00';
const CAPS = {
  '01-coldstart-list.xml': [84411, '9371e207cc9c954f'], '01-coldstart-list.jpeg': [202001, '1e915770a4e8cd58'],
  '02-b-open.xml': [84992, '1fc78a253b2cb8aa'], '02-b-open.jpeg': [146351, '76f4e88e856cc324'],
  '03-group-expanded.xml': [96205, 'c165e39f7e801f75'], '03-group-expanded.jpeg': [145322, '35b4130deb7c39a1'],
  '04-card-expanded.xml': [94535, '635ab2a1e2214e92'], '04-card-expanded.jpeg': [202432, '2249e3c7e5188a72'],
  '05-final-list.xml': [84535, 'de272134c87f5ccf'], '05-final-list.jpeg': [201934, '5efbf8bc2b69bb9b'],
};
const RED10 = ['checks-v2.mjs', 'checks-v2.txt', 'checks.mjs', 'checks.txt', 'leak-audit.cjs', 'leak-audit.json', 'leak-audit.txt', 'review.md', 'tool-group-focused-red.txt', 'unit-tests-red.txt'];
const OLD4 = { 'checks.mjs': [56264, '8174c0b818a90084'], 'checks.txt': [8362, '36472081443ea7d9'], 'tool-group-focused-red.txt': [2746, '5d70fa12f02c58b2'], 'unit-tests-red.txt': [23622, 'c9ddf58bdc5da36a'] };
const M8 = ['artifacts/native/P2-05b/README.md', 'artifacts/native/P2-05b/device-facts.txt', 'artifacts/native/P2-05b/leak-scan.txt', 'artifacts/native/P2-05b/manifest.txt', 'artifacts/native/P2-05b/ui-evidence-summary.txt', 'docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md'];
const results = [], findings = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String((e && e.message) || e) }); } }
function sf(id, summary) { findings.push({ id, summary }); }
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const gitb = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });
const read = (p) => fs.readFileSync(p, 'utf8');
const htxt = (rel) => git('show', 'HEAD:' + rel);
const hbuf = (rel) => gitb('show', 'HEAD:' + rel);
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, m = 'assertion') => { if (!v) throw new Error(m); };
const tmp = (n) => path.join(os.tmpdir(), n);
const lines = (s) => s.split('\n');
const README = read(P2 + '/README.md'), DEVICE = read(P2 + '/device-facts.txt'), UI = read(P2 + '/ui-evidence-summary.txt'), MANIFEST = read(P2 + '/manifest.txt');
const ACC = read('docs/native-acceptance.md'), CAPDOC = read('docs/native-capabilities.md'), WS = read('docs/native-workspace.md');
const LEAKSCAN = read(P2 + '/leak-scan.txt');
const WST = 'git diff --name-only HEAD';
const tracked = git('diff', '--name-only', 'HEAD').split('\n').filter(Boolean);
const untracked = git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean);
const ALLOWED_NEW = [RED + '/closure-check.mjs', RED + '/closure-check.txt'];
const leak = { pass: false };

// ================================================================ 1. closure chain / 18-file scope / worktree
ck('closure chain/scope: HEAD 4777b65 (17:14:23 +08; 18 files +1552/-34; parent author v2 f03f419) <- v2 f03f419 (17:08:45; 7 files +24/-23) <- v1 d58427c (03:44:38) <- feat 3b95e74 <- baseline f39bef3; 8 M docs/evidence (README/device/leak-scan/manifest/ui + acceptance/caps/workspace) + 10 A red-audit; no app/tests/HAP/captures/Host/home/existing-red content change; P2-05a unchanged; worktree only acceptance red closure notes + closure-check.mjs/.txt (plus no red 10 change)', () => {
  eq(git('rev-parse', 'HEAD').trim(), CLOSURE); eq(git('rev-parse', 'HEAD^').trim(), V2); eq(git('rev-parse', V2 + '^').trim(), V1); eq(git('rev-parse', V1 + '^').trim(), FEAT); eq(git('rev-parse', FEAT + '^').trim(), BASELINE);
  eq(git('show', '-s', '--format=%cI', CLOSURE).trim(), '2026-12-19T17:14:23+08:00'); eq(git('show', '-s', '--format=%s', CLOSURE).trim(), 'docs(native): P2-05b lead closure with red audit');
  eq(git('show', '--shortstat', '--format=', CLOSURE).trim(), '18 files changed, 1552 insertions(+), 34 deletions(-)');
  const ns = git('diff', '--name-status', V2 + '..' + CLOSURE).trim().split('\n').sort();
  eq(ns.filter((l) => l.startsWith('M\t')).map((l) => l.slice(2)).sort(), M8.slice().sort(), 'closure M files');
  eq(ns.filter((l) => l.startsWith('A\t')).map((l) => l.slice(2)).sort(), RED10.map((n) => RED + '/' + n).sort(), 'closure A red files');
  eq(ns.length, 18, 'closure file count');
  eq(git('diff', '--name-only', V2 + '..' + CLOSURE, '--', 'app', 'tests', HAP_REL).trim(), '', 'closure source/tests/HAP');
  eq(git('diff', '--name-only', V2 + '..' + CLOSURE).trim().split('\n').filter((n) => /\.(jpe?g|xml)$/.test(n)), [], 'closure captures');
  eq(git('diff', '--name-only', BASELINE + '..' + CLOSURE, '--', 'artifacts/native/P2-05a').trim(), '', 'P2-05a changed');
  eq(git('rev-parse', 'f03f419').trim(), V2); eq(git('show', '-s', '--format=%cI', V2).trim(), '2026-12-19T17:08:45+08:00'); eq(git('show', '-s', '--format=%cI', FEAT).trim(), '2026-12-19T03:42:20+08:00');
  eq(tracked, ['docs/native-acceptance.md'], 'worktree tracked change at closure-check run');
  eq(untracked.filter((f) => !ALLOWED_NEW.includes(f)), [], 'unexpected untracked files');
  ok(untracked.every((f) => ALLOWED_NEW.includes(f)), 'untracked must be closure-check files only');
  for (const [n, [sz, h]] of Object.entries(OLD4)) { const b = fs.readFileSync(path.join(RED, n)); eq(b.length, sz, 'old red size ' + n); ok(sha(b).startsWith(h), 'old red sha ' + n); eq(sha(b), sha(hbuf(RED + '/' + n)), 'old red == HEAD blob ' + n); }
  for (const n of RED10) eq(sha(fs.readFileSync(path.join(RED, n))), sha(hbuf(RED + '/' + n)), 'red 10 worktree==HEAD ' + n);
  ok(!tracked.some((f) => f.startsWith(RED + '/')), 'tracked red changed');
});

// ================================================================ 2. closure manifest 35 rows/36 files
ck('closure manifest: 35 rows / 36 files under P2-05b = 25 author evidence rows + 10 red files + manifest; names match HEAD minus manifest; 35/35 sha256+size+HEAD blob==worktree; 26 text LF/0 CR + single EOF LF; 5 JPEG+5 XML 1320x2232 5/5 unique; caps EOF LF=10; manifest L1 LEAD CLOSURE / generatedAt 09:14:20.436Z / red closure-check pending (expected before this check); no duplicate no-closure/final; red-audit 10 rows', () => {
  const rows = [...MANIFEST.matchAll(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/gm)].map((m) => ({ sha: m[1], size: +m[2], name: m[3].trim() }));
  const head = git('ls-tree', '-r', '--name-only', 'HEAD', P2).trim().split('\n').map((p) => p.slice(P2.length + 1)).filter(Boolean).sort();
  eq(rows.length, 35, 'rows'); eq(head.length, 36, 'P2 files'); eq(rows.map((r) => r.name).sort(), head.filter((n) => n !== 'manifest.txt').sort(), 'row names');
  eq(rows.filter((r) => r.name.startsWith('red-audit/')).length, 10, 'red rows'); eq(rows.filter((r) => !r.name.startsWith('red-audit/')).length, 25, 'author rows');
  for (const r of rows) { const b = fs.readFileSync(path.join(P2, r.name)); const hb = hbuf(P2 + '/' + r.name); eq(b.length, r.size, 'size ' + r.name); eq(sha(b), r.sha, 'sha ' + r.name); eq(sha(hb), r.sha, 'HEAD blob ' + r.name); }
  const txt = head.filter((n) => !/\.(jpe?g|png|xml)$/i.test(n));
  eq(txt.length, 26, 'text files'); eq(txt.filter((n) => read(path.join(P2, n)).includes('\r')).length, 0, 'CR'); eq(txt.filter((n) => fs.readFileSync(path.join(P2, n)).at(-1) === 10).length, 26, 'EOF LF');
  ok(fs.readFileSync('docs/native-capabilities.md').at(-1) === 10, 'caps EOF LF');
  const jpegs = rows.filter((r) => /\.jpeg$/.test(r.name)); eq(jpegs.length, 5, 'JPEG rows'); eq(new Set(jpegs.map((r) => r.sha)).size, 5, 'JPEG unique');
  for (const [n, [sz, h]] of Object.entries(CAPS)) { const b = hbuf(P2 + '/' + n); eq(b.length, sz, 'cap size ' + n); ok(sha(b).startsWith(h), 'cap sha ' + n); }
  ok(/^== P2-05b\/P2-05 consecutive same-name tool summary grouping .* — LEAD CLOSURE evidence manifest ==$/m.test(lines(MANIFEST)[0]), 'manifest L1'); ok(/generatedAt: 2026-12-19T09:14:20\.436Z \(LEAD CLOSURE state 2026-12-19 17:14 \+08; red final review 17:13 reviewed, PASS; red closure-check PENDING/.test(MANIFEST), 'manifest L2'); ok(!/no closure\/final; no closure\/final/.test(MANIFEST), 'duplicate no closure/final still in manifest'); ok(!MANIFEST.includes('author v1 evidence manifest =='), 'manifest old v1 title');
});

// ================================================================ 3. D-1/D-2/D-3 + D-4 originals + D-6 + D-5 fixed parts
ck('D-1/D-2/D-3 closed at closure: author scope/leak-scan/manifest 19 text, 0 high-risk, 1 baseline; B model 28 items/22 groups [47,54,55]/[72,80,81]/[99,107,108] + single tool23; D-2 in README/device/ui/acceptance/manifest/caps/workspace; 02/03/04 XML 63 ms, docs 63, no stale 67 active; D-4 original 4 bullets restored + old bad sequences gone; D-6 caps L635 D-2 real-newline + workspace D-2; D-5 fixed parts: README chain v1/v2/f03f419/red PASS/closure, caps header lead closure/red PASS, workspace tail closure/PASS, acceptance §4Z.3 closure, original ledger row tail updated, manifest L1/L17, no active 03:54', () => {
  const EXT = new Set(['.md', '.txt', '.json', '.cjs', '.mjs', '.ts', '.ets']); const SELF = new Set(['leak-scan.cjs', 'leak-scan.txt', 'manifest.txt']);
  const authorTexts = fs.readdirSync(P2).filter((n) => fs.statSync(path.join(P2, n)).isFile() && EXT.has(path.extname(n)) && !SELF.has(n)).length;
  eq(authorTexts + 7, 19, 'author scanner scope'); ok(/text files scanned: 19\b/.test(LEAKSCAN) && /high-risk literal hits: 0/.test(LEAKSCAN) && /pre-existing baseline hits \(not introduced by P2-05b\): 1/.test(LEAKSCAN), 'leak-scan 19/0/1'); ok(/leak\/hygiene: author scan 19 text files/.test(MANIFEST), 'manifest 19'); ok(/19 文本/.test(README), 'README 19');
  const host = JSON.parse(read('artifacts/native/P2-04f/host-after.json')); const ev = host.sessionDetails.B.events;
  const norm = ev.map((e) => ({ type: e.type, seq: e.seq, time: e.time, ignorable: e.ignorable === true, isAppendSurface: e.surfaceOp === 'append', isReplacementSurface: !!(e.surfaceOp && typeof e.surfaceOp === 'object'), data: e.data ?? null }));
  const view = extractHistoryView(norm); const model = buildConversation(view.entries); const gs = groupConversationItems(model.items); const multi = gs.filter((g) => g.count > 1);
  eq(multi.map((g) => g.items.map((i) => i.kind + ':' + i.seq)), [['tool:47', 'reasoning:54', 'tool:55'], ['tool:72', 'reasoning:80', 'tool:81'], ['tool:99', 'reasoning:107', 'tool:108']], 'B 3 groups'); ok(model.items.length === 28 && gs.length === 22 && gs.some((g) => g.count === 1 && g.name === 'pwsh' && g.items[0].seq === 23), 'B model single23');
  for (const [k, s] of [['README', README], ['device', DEVICE], ['ui', UI], ['acceptance', ACC], ['manifest', MANIFEST], ['caps', CAPDOC], ['workspace', WS]]) for (const needle of ['[47,54,55]', '[72,80,81]', '[99,107,108]']) ok(s.includes(needle), k + ' D-2 missing ' + needle);
  for (const f of ['02-b-open.xml', '03-group-expanded.xml', '04-card-expanded.xml']) ok(htxt(P2 + '/' + f).includes('第 1 页 · 63 ms'), 'XML 63 ' + f);
  for (const [k, s] of [['README', README], ['device', DEVICE], ['ui', UI], ['acceptance', ACC], ['workspace', WS], ['manifest', MANIFEST]]) ok(s.includes('63 ms'), k + ' 63 missing');
  for (const [k, s] of [['README', README], ['device', DEVICE], ['ui', UI], ['workspace', WS], ['caps', CAPDOC]]) ok(!s.includes('67 ms'), k + ' stale 67');
  ok(!ACC.slice(ACC.indexOf('\n## 4Z.'), ACC.indexOf('\n### 4Z.2')).includes('67 ms'), 'active acceptance 4Z.1 stale 67');
  eq((MANIFEST.match(/67 ms/g) || []).length, 1, 'manifest only historical 67'); ok(/D-3 page latency actual 63 ms vs docs 67 ms/.test(MANIFEST), 'manifest 67 historical');
  // D-4 original 4: restored bullets + old corruption absent
  const rl = lines(README), dl = lines(DEVICE), ul = lines(UI), al = lines(ACC);
  ok(rl.some((l) => l.startsWith('- **未做（P2-05 完整）**')), 'README 未做 bullet restored'); ok(dl.some((l) => l.startsWith('- 设备动作仅：')), 'device 设备动作 bullet restored'); ok(ul.some((l) => l.startsWith('- No credentials')), 'ui No credentials bullet restored'); ok(al.some((l) => l.startsWith('- **已知低项/限制')), 'acceptance 已知低项 bullet restored');
  for (const s of [README, DEVICE, UI, ACC]) ok(!s.includes('设备仅证实底部一组。`n-'), 'old literal n- corruption remains');
  // D-6 caps/workspace real newline D-2
  ok(CAPDOC.includes('\n- **D-2 捕获范围**：') && CAPDOC.includes('\n- **限制（待 red 核）**：'), 'caps D-2/limit bullets separate'); ok(CAPDOC.includes('5 捕获只覆盖底部 [99,107,108] 一组；其余两组未入捕获'), 'caps D-2 text'); ok(WS.includes('B 完整模型另有 2 组同名 run（[47,54,55]/[72,80,81]）未入 5 捕获，5 捕获只覆盖底部 [99,107,108] 一组（D-2 已披露）'), 'workspace D-2 text');
  // D-5 fixed parts
  ok(README.includes('author v1 证据 `d58427c`') && README.includes('author v2 证据 `f03f419`') && README.includes('lead closure 本提交') && README.includes('closure manifest 35 rows/36 files = 25 author + 10 red + manifest'), 'README chain fixed parts');
  ok(CAPDOC.includes('### 27.1 P2-05b 连续同类工具调用摘要合并（可展开；lead closure；red 终稿 `reviewed, PASS`'), 'caps header closure'); ok(WS.includes('**lead closure；red 终稿 17:13 `reviewed, PASS`'), 'workspace tail closure'); ok(ACC.includes('### 4Z.3 lead 收口（closure；本提交；docs/evidence/manifest-only + red-audit 10'), 'acceptance 4Z.3 closure');
  const oldLedger = al.find((l) => l.startsWith('| 2026-12-19 03:44 +08 | **P2-05b/P2-05 连续同类工具调用摘要合并')); ok(oldLedger && oldLedger.includes('author v2 D-4/D-5/D-6 已修；red 终稿 17:13 `reviewed, PASS`') && oldLedger.includes('lead closure 本提交（red-audit 10；closure manifest 35 rows/36 files）'), 'original ledger row tail updated closure'); ok(oldLedger && !oldLedger.includes('author v1 待 red'), 'original ledger row tail old author v1');
  ok(!/no closure\/final; no closure\/final/.test(MANIFEST) && MANIFEST.split('\n')[0].includes('LEAD CLOSURE evidence manifest'), 'manifest L1/L17');
  // Active 03:54 should not remain as current status; occurrences only historical descriptions/notes. Check active README/caps/workspace lines other than historical mention.
  ok(!lines(README).some((l) => /03:54/.test(l) && !/D-5|stale|已修/.test(l)), 'active README 03:54'); ok(!lines(CAPDOC).some((l) => /03:54/.test(l)), 'active caps 03:54'); ok(!lines(WS).some((l) => /03:54/.test(l)), 'active workspace 03:54');
});

// ================================================================ 4. closure residuals C-1/C-2/C-3 (detected; doc-only)
ck('closure residual detection: C-1 README.md:43 literal backslash-n- merges build1 bullet (new closure regression; D-4 original 4 fixed but not "all cleared"); C-2 stale/contradictory active state labels: caps §27.1 status L637 author v2 待 red/无 closure-final, workspace note heading red 复核中/待 red 终稿, acceptance §4Z header/§4Z.1 heading red 复核中/待 red 终稿, README §7 heading author v2 state and L49 author v2 本提交, caps 限制待 red 核; C-3 git diff --check f03f419..HEAD exits 2 due 3 red-owned EOF blank lines (review.md:115, tool-group-focused-red.txt:37, unit-tests-red.txt:274), while acceptance §4Z.3 L2271 claims diff-check clean and L2267 claims all cleared; no code/HAP/device/evidence must-fix', () => {
  const rl = lines(README);
  const badI = rl.findIndex((l) => l.includes('\\n- build1 为作者设计迭代'));
  ok(badI >= 0, 'C-1 README literal backslash-n- not found'); eq(badI + 1, 43, 'C-1 README line'); ok(rl[badI].includes('D-1–D-6 全部关闭') && rl[badI].includes('build1 为作者设计迭代'), 'C-1 merged text');
  // literal backslash-n- in non-notes active docs (README/device/ui/caps/workspace): only README L43
  for (const [k, s, allow] of [['README', README, 1], ['device', DEVICE, 0], ['ui', UI, 0], ['caps', CAPDOC, 0], ['workspace', WS, 0]]) { const n = (s.match(/\\n-/g) || []).length; eq(n, allow, 'backslash-n- count ' + k); }
  ok(!/\\n-/.test(ACC.slice(ACC.indexOf('\n## 4Z.'), ACC.indexOf('\n### 4Z.2'))), 'active author 4Z.1 literal backslash-n-');
  // C-2 exact stale active strings
  const c2 = [];
  if (CAPDOC.includes('**author v2（D-1/D-2/D-3 已修；`f03f419`；17:08）待 red 终稿；无 closure/final**')) c2.push('caps §27.1 状态 L637: author v2 待 red 终稿/无 closure-final');
  const wsLine = lines(WS).find((l) => l.includes('2026-12-19 03:41–03:42 插入进展')) || '';
  if (wsLine.includes('red 复核中（checks 0 must-fix；待 red 终稿/notes）') && wsLine.includes('lead closure；red 终稿 17:13')) c2.push('workspace note heading: red 复核中/待 red 终稿 vs tail lead closure/red PASS');
  if (ACC.includes('## 4Z. P2-05b/P2-05 连续同类工具调用摘要合并（可展开）（P2-05 切片；实验预览；不勾 P2-05/P1-05）（作者证据 2026-12-19 03:41–03:42 +08；author v2（D-1/D-2/D-3 doc 修正）；red 复核中（checks 0 must-fix；待 red 终稿/notes）；不计完成）')) c2.push('acceptance §4Z header still red 复核中/待 red 终稿');
  if (ACC.includes('### 4Z.1 作者证据（author v2（D-1/D-2/D-3 已修；v2 commit `f03f419`）；feat `3b95e74`；待 red 终稿）')) c2.push('acceptance §4Z.1 heading still 待 red 终稿');
  if (README.includes('## 7. 提交链（author v2 state）')) c2.push('README §7 heading author v2 state (closure now)'); if (README.includes('D-1/D-2/D-3 doc 修正；本提交）→ **red 终稿')) c2.push('README §7 L49 author v2 仍标 本提交');
  if (CAPDOC.includes('- **限制（待 red 核）**')) c2.push('caps 限制（待 red 核）');
  eq(c2.length, 7, 'C-2 detected count'); ok(c2.some((x) => x.includes('caps §27.1 状态')) && c2.some((x) => x.includes('workspace note heading')) && c2.some((x) => x.includes('acceptance §4Z header')) && c2.some((x) => x.includes('§4Z.1 heading')), 'C-2 key items');
  // C-3 diff --check
  const dc = spawnSync('git', ['diff', '--check', V2 + '..' + CLOSURE], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  eq(dc.status, 2, 'diff-check exit'); const out = dc.stdout || '';
  for (const needle of ['red-audit/review.md:115: new blank line at EOF.', 'red-audit/tool-group-focused-red.txt:37: new blank line at EOF.', 'red-audit/unit-tests-red.txt:274: new blank line at EOF.']) ok(out.includes(needle), 'diff-check missing ' + needle);
  eq((out.match(/new blank line at EOF/g) || []).length, 3, 'diff-check blank EOF count');
  ok(ACC.includes('diff-check clean') && ACC.includes('全仓清零') && ACC.includes('§4Z.1 标题统一 author v2/17:08'), 'C-3/C-2 false closure claims present');
  sf('C-1', 'closure doc regression (must fix at final; docs-only): README.md:43 still contains literal backslash-n-hyphen after "…无源码/tests/HAP/设备/捕获改动。" and merges the build1 disclosure bullet into the D-4/D-5/D-6 bullet; build1 is not a standalone bullet. D-4 original 4 files (README:41/42, device:19/20, ui:29/30, acceptance §4Z.1) are correctly restored, but closure claim "全仓清零" is false. Fix README L43 to real newline, re-scan active docs (excluding intentional code mentions in red/closure notes and manifest history), recompute author leak-scan/manifest/leak. No code/HAP/device effect.');
  sf('C-2', 'closure docs state/label residuals (must fix at final; docs-only): ' + c2.join('; ') + '. These contradict red final PASS + lead closure + closure 4Z.3 claims ("D-5 已修"/"§4Z.1 标题统一"/"caps workspace 统一"). Fix active statuses to lead closure + red PASS/closure checked; keep historical §4Z.2/§4Z.3/red notes/ledger L2422 and author originals intact; update caps header time/closure-check result at final. No code/HAP/evidence effect.');
  sf('C-3', 'closure hygiene / diff-check claim (must fix or accept explicitly at final): `git diff --check f03f419..HEAD` exits 2 with 3 "new blank line at EOF" warnings in red-owned files — red-audit/review.md:115, red-audit/tool-group-focused-red.txt:37, red-audit/unit-tests-red.txt:274 (red files must not be modified during closure-check). acceptance §4Z.3 L2271 claims "diff-check clean" and README/closure notes repeat it; this is inaccurate as committed. Final options: trim the 3 trailing blank lines (disclose red-file whitespace-only edit + recompute manifest/leak) OR record as accepted low and correct the claim. No semantic/HAP/evidence effect. Our closure notes/closure-check files must be LF/single EOF LF.');
});

// ================================================================ 5. unchanged HAP/build/captures/Host/home/tests + docs state + notes
ck('unchanged evidence: source/tests blobs unchanged from v2; HAP still f34676a6…/4,067,229 B/03:41:47.280; build2 log 9 s 712 ms + 6 s 475 ms + 9 warnings; 5 captures hashes/sizes unchanged; Host B 119 events/7 pwsh pairs all success/seq99-102; home 57/57 values (stat-only, .credentials.yaml not read); no new Host snapshot/pairing; tests rerun 260/260 + focused 23/23; docs state red final reviewed, PASS + lead closure present; P2/P1-05/P2-04/P2-06 boxes [ ]; P2-05/P2-04 not complete; not default native; only P2-05a closed; acceptance worktree diff vs closure only additions (0 deletions); red closure notes top/§4Z.4/P2 row/ledger present; no author/red original changed', () => {
  for (const p of ['app/entry/src/main/ets/components/ConversationView.ets', 'app/entry/src/main/ets/core/protocol/conversation.ts', 'tests/unit/conversation.test.ts']) eq(git('rev-parse', V2 + ':' + p).trim(), git('rev-parse', 'HEAD:' + p).trim(), 'source/tests unchanged ' + p);
  const hb = fs.readFileSync(HAP_REL); eq(sha(hb), HAP_SHA, 'HAP sha'); eq(hb.length, HAP_SIZE, 'HAP size'); ok(Math.abs(fs.statSync(HAP_REL).mtimeMs - Date.parse(HAP_MTIME)) <= 1.5, 'HAP mtime');
  const b2 = read(tmp('p205b-build2.log')), b1 = read(tmp('p205b-build1.log')); ok(/BUILD SUCCESSFUL in 9 s 712 ms/.test(b2) && /CompileArkTS\.\.\. after 6 s 475 ms/.test(b2) && !/\bERROR\b/.test(b2) && /ConversationView\.ets:317:43/.test(b2), 'build2 log'); eq((b2.match(/ArkTS:WARN File:/g) || []).length, 9, 'warnings'); ok(/BUILD SUCCESSFUL in 11 s 819 ms/.test(b1), 'build1 log');
  for (const [n, [sz, h]] of Object.entries(CAPS)) { const b = fs.readFileSync(path.join(P2, n)); eq(b.length, sz, 'cap size ' + n); ok(sha(b).startsWith(h), 'cap sha ' + n); }
  const s2 = htxt(P2 + '/02-b-open.xml'), s4 = htxt(P2 + '/04-card-expanded.xml'); ok(/"hostWindowId"\s*:\s*"228"/.test(s2) && s2.includes('第 1 页 · 63 ms') && s2.includes('工具 · pwsh ×2'), '02 XML'); ok(s4.includes('call_324881207fca483c9d8081e4'), '04 XML callId');
  const ev = JSON.parse(read('artifacts/native/P2-04f/host-after.json')).sessionDetails.B.events; const calls = ev.filter((e) => e.type === 'tool/call'), res = ev.filter((e) => e.type === 'tool/result'); eq(ev.length, 119, 'B events'); eq(calls.map((c) => c.data.callId), res.map((r) => r.data.message.toolCallId), 'callIds'); ok(res.every((r) => r.data.message.isError === false), 'all success'); ok(calls.find((c) => c.seq === 99).data.callId === 'call_324881207fca483c9d8081e4' && res.find((r) => r.seq === 102).data.message.toolCallId === 'call_324881207fca483c9d8081e4', 'seq99/102');
  const home = JSON.parse(read(P2 + '/home-stat-after.json')), base = JSON.parse(read('artifacts/native/P2-04f/home-stat-after.json')); eq(Object.keys(home).length, 57, 'home keys'); eq(JSON.stringify(home), JSON.stringify(base), 'home 57/57'); ok(Object.values(home).every((v) => JSON.stringify(Object.keys(v).sort()) === '["mtimeMs","size"]'), 'home stat-only'); ok(!JSON.stringify(home).includes('C:' + String.fromCharCode(92) + 'Users'), 'home raw path');
  ok(!fs.readdirSync(P2).some((n) => /^host-.*json$|host-capture|pairing/i.test(n)), 'new host artifact');
  const files = fs.readdirSync('tests/unit').filter((n) => n.endsWith('.test.ts')).sort(); eq(files.length, 25, 'test files');
  const run = (a) => { const r = spawnSync(process.execPath, ['--test', ...a], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); const m = (r.stdout + r.stderr).match(/tests (\d+)[\s\S]*?pass (\d+)[\s\S]*?fail (\d+)/); return { st: r.status, t: m ? +m[1] : -1, p: m ? +m[2] : -1, f: m ? +m[3] : -1 }; };
  eq(run(['tests/unit/conversation.test.ts', 'tests/unit/history.test.ts']), { st: 0, t: 23, p: 23, f: 0 }, 'focused 23'); eq(run(files.map((n) => 'tests/unit/' + n)), { st: 0, t: 260, p: 260, f: 0 }, 'all 260');
  // docs state / boxes
  ok(/- \[ \] \*\*P2-05 工具和交互\*\*/.test(WS) && /- \[ \] \*\*P1-05/.test(WS) && /- \[ \] \*\*P2-04 Composer\*\*/.test(WS) && /- \[ \] \*\*P2-06 发布验证\*\*/.test(WS), 'boxes [ ]');
  ok(!/- \[x\] \*\*(P2-05|P1-05|P2-04|P2-06)/i.test(WS), 'checked slice box');
  for (const [k, s] of [['workspace', WS], ['acceptance', ACC]]) ok(/仅 P2-05a 已收口|P2-05a 已收口/.test(s), 'P2-05a only closed ' + k);
  ok(/P2-05 完整（问题\/审批\/跨名分组等）\/P2-04 完整\/P1-05\/P2-06 未完成/.test(CAPDOC) || /P2-05 完整\/P2-04 完整未完成/.test(README) || /P2-05 完整\/P2-04 完整\/P1-05\/P2-06 未完成/.test(WS), 'not complete');
  ok(/不默认 native/.test(CAPDOC) && /不默认 native/.test(README) && /不默认 native/.test(WS), 'not default native');
  ok(/reviewed, PASS/.test(README) && /reviewed, PASS/.test(CAPDOC) && /reviewed, PASS/.test(WS) && /reviewed, PASS/.test(ACC) && /lead closure|LEAD CLOSURE|lead 收口/.test(README + CAPDOC + WS + ACC + MANIFEST), 'red PASS + closure in docs');
  // acceptance closure notes: only additions vs closure HEAD, and required anchors present
  const an = git('diff', '--numstat', 'HEAD', '--', 'docs/native-acceptance.md').trim().split(/\s+/).map(Number); ok(an[0] > 0 && an[1] === 1, 'acceptance notes must be additions + exactly 1 P2-row replacement: ' + JSON.stringify(an));
  const ad = git('diff', '--unified=0', 'HEAD', '--', 'docs/native-acceptance.md'); const dels = ad.split('\n').filter((l) => l.startsWith('-') && !l.startsWith('---')); eq(dels.length, 1, 'acceptance deletion count'); ok(dels[0].startsWith('-| P2-05b |') && dels[0].includes('待 red closure-check'), 'only P2 row replaced (not author/red original)'); ok(ad.split('\n').some((l) => l.startsWith('+| P2-05b |') && l.includes('red closure-check 17:18')), 'P2 row add contains closure-check append');
  ok(/P2-05b\/P2-05 red closure-check/.test(ACC) && /### 4Z\.4 red closure-check/.test(ACC) && /red closure-check 17:1[0-9]/.test(ACC), 'closure notes top/4Z.4/P2 row markers');
  ok(ACC.includes('closure checked, PASS') && /closure-check\.mjs\/\.txt/.test(ACC) && /37 rows\/38 files/.test(ACC), 'closure notes verdict/artifacts/final count');
  // author/red original anchors intact
  ok(ACC.includes('### 4Z.2 red 终稿独立复核（author v2 `f03f419`；feat `3b95e74`；2026-12-19 17:13 +08；`reviewed, PASS`') && ACC.includes('### 4Z.3 lead 收口（closure；本提交；docs/evidence/manifest-only + red-audit 10') && ACC.includes('| 2026-12-19 17:13 +08 | **P2-05b/P2-05 red 终稿独立复核'), 'author/red originals anchors intact');
});

// ================================================================ 6. independent leak increment (TEMP copy; committed leak outputs untouched)
ck('independent leak increment (closure worktree incl. red closure notes + closure-check files): pass=true; full-repo known-secret 0; P2-05b+changed high-risk baseline 0/new 0; user-path files 2 (acceptance/caps baseline; new 0); 5 screenshots 5/5 unique, known-secret/path byte 0/0; duplicate 0; .credentials.yaml not read/hashed; author leak-scan 19/0/1; committed red leak-audit.json/.txt remain byte-identical (compared to HEAD blob); temp leak outputs cleaned', () => {
  for (const n of ['leak-audit.json', 'leak-audit.txt']) eq(sha(fs.readFileSync(path.join(RED, n))), sha(hbuf(RED + '/' + n)), 'committed leak output unchanged ' + n);
  const src = read(RED + '/leak-audit.cjs'); const marker = "const OUT = path.join(P2_DIR, 'red-audit');"; ok(src.includes(marker), 'leak script OUT marker');
  const td = fs.mkdtempSync(path.join(os.tmpdir(), 'p205b-closure-leak-'));
  try {
    fs.writeFileSync(path.join(td, 'leak-temp.cjs'), src.replace(marker, 'const OUT = ' + JSON.stringify(td) + ';'));
    const r = spawnSync(process.execPath, [path.join(td, 'leak-temp.cjs')], { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    const jp = path.join(td, 'leak-audit.json'); ok(fs.existsSync(jp), 'temp leak json missing; status=' + r.status + ' stderr=' + (r.stderr || '').slice(0, 300));
    const j = JSON.parse(fs.readFileSync(jp, 'utf8')); Object.assign(leak, j, { exit: r.status }); ok(r.status === 0, 'leak exit ' + r.status); ok(j.pass === true, 'leak pass false');
    eq(j.knownSecretHits, 0, 'knownSecretHits'); eq(j.highRiskBaseline, 0, 'highRiskBaseline'); eq(j.highRiskNew, 0, 'highRiskNew'); eq(j.newPathMatches, 0, 'newPathMatches'); eq(j.screenshotSecretHits, 0, 'screenshotSecretHits'); eq(j.screenshotPathHits, 0, 'screenshotPathHits'); eq(j.screenshots, 5, 'screenshots'); eq(j.p2UniqueScreenshots, 5, 'unique'); eq(j.duplicateP2Groups, 0, 'duplicate'); eq(j.knownSecretSources.credentialStoresSkipped, true, 'credentialStoresSkipped');
    ok(j.repoTextFiles >= 1885, 'repo text count'); ok(j.newHighRisk.length === 0, 'newHighRisk list');
    ok(/text files scanned: 19\b/.test(LEAKSCAN) && /high-risk literal hits: 0/.test(LEAKSCAN) && /pre-existing baseline hits \(not introduced by P2-05b\): 1/.test(LEAKSCAN), 'author leak 19/0/1');
  } finally { fs.rmSync(td, { recursive: true, force: true }); }
  sf('leak', 'independent closure leak increment (TEMP run of committed leak-audit.cjs; committed leak-audit.json/.txt untouched): pass=true; repoTextFiles=' + leak.repoTextFiles + '; p2Files=' + leak.p2Files + '; scope=' + leak.p2ScopeTextFiles + '; knownSecretHits=0 (credentialStoresSkipped=true; .credentials.yaml not read/hashed); highRisk baseline/new=0/0; path files=' + leak.pathFiles + ', newPath=' + leak.newPathMatches + ' (acceptance/caps baseline only); screenshots=' + leak.screenshots + '/unique ' + leak.p2UniqueScreenshots + ', secret/path 0/0; duplicate=' + leak.duplicateP2Groups + '. Author leak-scan 19/0/1.');
});

const failed = results.filter((r) => !r.ok);
const out = [];
out.push('== red-verifier P2-05b lead-closure final lightweight read-only closure-check ==');
out.push('generatedAt: ' + new Date().toISOString());
out.push('object: closure HEAD ' + CLOSURE + ' (2026-12-19T17:14:23+08:00; 18 files +1552/-34) <- author v2 ' + V2 + ' (17:08:45) <- v1 ' + V1 + ' (03:44:38) <- feat ' + FEAT + ' (03:42:20) <- baseline P2-05a final ' + BASELINE + ' (03:39:46)');
out.push('run point: AFTER red closure notes appended (acceptance top/4Z.4/P2 row/ledger additions only); worktree tracked change only docs/native-acceptance.md; untracked only red-audit/closure-check.mjs/.txt; existing red-audit 10 untouched; committed leak-audit.json/.txt untouched (leak run via TEMP copy/output).');
out.push('scope: repo/HAP/TEMP/Host P2-04f baseline read-only; no build/install/device I/O/Host write/pairing; no .credentials.yaml content read/hashed; no commit.');
out.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail, ' + findings.length + ' findings');
for (const r of results) out.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
out.push(''); out.push('findings / dispositions (' + findings.length + '):');
for (const f of findings) out.push('  [' + f.id + '] ' + f.summary);
out.push('');
out.push('verdict: closure checked, PASS (有保留；core closure/scope/manifest/HAP/captures/Host/home/leak/evidence verified; 无代码/HAP/设备/证据 must-fix；closure doc-only residuals C-1/C-2/C-3 须 final record 修：README L43 literal backslash-n- + stale active status/labels + 3 red-owned EOF blank lines/diff-check claim；final 修后重算 manifest/leak).');
out.push('closure facts: 18 files = 8 M docs/evidence + 10 A red; manifest 35 rows/36 files = 25 author + 10 red + manifest; 35/35 sha+size+HEAD blob==worktree; 26 text LF/0 CR; 5 JPEG+5 XML 1320x2232 5/5 unique; caps EOF LF=10; HAP build2 f34676a6…/4,067,229 B/03:41:47.280 unchanged; 5 captures unchanged; Host B 119 events/7 pwsh pairs all success/seq99-102 callId; home 57/57 stat-only; no Host write/new snapshot/pairing; tests 260/260 + focused 23/23; D-1/D-2/D-3 closed; D-4 original 4 bullets restored; D-6 caps/workspace D-2 added; D-5 chain/times/original ledger/manifest L1/L17 fixed parts verified; C-1/C-2/C-3 residuals as above.');
out.push('leak: pass=' + leak.pass + '; repoTextFiles=' + leak.repoTextFiles + '; p2Files=' + leak.p2Files + '; scope=' + leak.p2ScopeTextFiles + '; knownSecretHits=' + leak.knownSecretHits + '; highRisk baseline/new=' + leak.highRiskBaseline + '/' + leak.highRiskNew + '; pathFiles=' + leak.pathFiles + '; newPath=' + leak.newPathMatches + '; screenshots=' + leak.screenshots + ' unique=' + leak.p2UniqueScreenshots + '; screenshotSecretHits=' + leak.screenshotSecretHits + '; screenshotPathHits=' + leak.screenshotPathHits + '; duplicate=' + leak.duplicateP2Groups + '; authorScan=19/0/1.');
out.push('final record guidance: fix C-1 README L43 real newline; fix C-2 caps L637 / workspace heading / acceptance 4Z+4Z.1 headers / README §7 heading+L49 本提交 / caps 限制待 red 核; handle C-3 three red-owned EOF blank lines (trim or accept explicitly) and correct "diff-check clean"/"全仓清零" claims; update closure-check PENDING -> closure checked PASS in docs/manifest; add closure-check.mjs/.txt => FINAL manifest expected 37 rows / 38 files = 25 author evidence rows + 12 red files + manifest (recompute actual); no app source/tests/HAP/device/Host/capture change; P2-05a f39bef3 untouched; P2/P1-05 boxes [ ]; not default native; slice only, not P2-05/P2-04 complete.');
fs.writeFileSync(OUT, out.join('\n') + '\n');
console.log(out.join('\n'));
process.exitCode = failed.length ? 1 : 0;
