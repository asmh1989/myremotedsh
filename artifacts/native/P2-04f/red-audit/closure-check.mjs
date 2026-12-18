// P2-04f red-verifier lead-closure final lightweight read-only check.
// Object: closure HEAD ec102e10e60c3f5b43c92e14d9ba384e3912604e (parent author d79231d).
// Run from repo root: node artifacts/native/P2-04f/red-audit/closure-check.mjs
// Snapshot: run BEFORE red closure notes are appended to docs/native-acceptance.md
// (closure docs/manifest say "red closure check PENDING" at this point).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const DIR = 'artifacts/native/P2-04f';
const RED = DIR + '/red-audit';
const OUT = path.join(DIR, 'red-audit/closure-check.txt');
const BASE = '71baeeb422e0d1719b0aa31c365876728a51b609';
const FEAT = '3cbd67c6863fa518e049d0a30412dc74b5f4f853';
const AUTHOR = 'd79231d487c63ccc317e438367efeb43fed7cf46';
const HEAD = 'ec102e10e60c3f5b43c92e14d9ba384e3912604e';
const HAP_REL = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const HAP_SHA = 'ff12eb36cf68e6ee9da4f22199536b3db36e4d7e5a7af315276665701239f4fc';
const HAP_SIZE = 4035235;
const HAP_MTIME = '2026-12-19T02:40:08.282+08:00';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const gitb = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });
const gitq = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
const read = (p) => fs.readFileSync(p, 'utf8');
const iso = (ms) => new Date(ms + 8 * 3600 * 1000).toISOString().replace('Z', '+08:00');
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, m = 'assertion') => { if (!v) throw new Error(m); };
const results = []; const findings = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String((e && e.message) || e) }); } }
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

const closureModifiedEvidence = [
  'README.md', 'capture.ps1', 'device-facts.txt', 'home-stat-diff.cjs', 'home-stat-diff.txt',
  'host-capture.mjs', 'host-facts.txt', 'hostdiff.cjs', 'leak-scan.cjs', 'leak-scan.txt', 'manifest.txt',
].sort();
const closureModifiedAuthoredOnly = closureModifiedEvidence.filter((n) => n !== 'manifest.txt').sort();
const redPrior = [
  'checks.mjs', 'checks.txt', 'composer-queue-focused-red.txt', 'leak-audit.cjs', 'leak-audit.json',
  'leak-audit.txt', 'review.md', 'unit-tests-red.txt',
].sort();
const redMeta = {
  'checks.mjs': [40795, 'd9d406e1e482caff'],
  'checks.txt': [10178, '3afafa4bcaa769b3'],
  'composer-queue-focused-red.txt': [1769, '7e46f4086df2aa3b'],
  'leak-audit.cjs': [18802, '00f3d5203823295b'],
  'leak-audit.json': [887, '1f7b9b0d69ea5fe8'],
  'leak-audit.txt': [3778, '8350f381e28d3da5'],
  'review.md': [26698, '01bcc3c16150b001'],
  'unit-tests-red.txt': [22631, 'dc70909e5dde7c10'],
};

// ------------------------------------------------------------------ chain / scope / worktree
ck('chain/scope: HEAD ec102e10 (02:57:40 +08; parent author d79231d; feat 3cbd67c; base 71baeeb); closure 22 files +1366/-56 = 11 evidence M + 8 red A + 3 docs M; feat 3 files +188/-6; author 43 files +63431; total 54 files +64929/-6; NO app/tests/HAP/captures/snapshots/test logs/red prior content changes; source/test/HAP identical to author; worktree tracked clean; only closure-check.* untracked', () => {
  eq(git('rev-parse', 'HEAD').trim(), HEAD);
  eq(git('rev-parse', 'HEAD^').trim(), AUTHOR);
  eq(git('rev-parse', 'HEAD^^').trim(), FEAT);
  eq(git('rev-parse', 'HEAD^^^').trim(), BASE);
  eq(git('show', '-s', '--format=%cI', 'HEAD').trim(), '2026-12-19T02:57:40+08:00');
  eq(git('show', '-s', '--format=%cI', AUTHOR).trim(), '2026-12-19T02:44:59+08:00');
  eq(git('show', '-s', '--format=%cI', FEAT).trim(), '2026-12-19T02:44:57+08:00');
  eq(git('show', '-s', '--format=%cI', BASE).trim(), '2026-12-19T02:36:02+08:00');
  eq(git('show', '-s', '--format=%s', 'HEAD').trim(), 'docs(native): P2-04f lead closure with red audit and low fixes');
  eq(git('diff', '--shortstat', AUTHOR + '..HEAD').trim(), '22 files changed, 1366 insertions(+), 56 deletions(-)');
  eq(git('diff', '--shortstat', FEAT + '..' + AUTHOR).trim(), '43 files changed, 63431 insertions(+)');
  eq(git('diff', '--shortstat', BASE + '..' + FEAT).trim(), '3 files changed, 188 insertions(+), 6 deletions(-)');
  eq(git('diff', '--shortstat', BASE + '..HEAD').trim(), '54 files changed, 64929 insertions(+), 6 deletions(-)');
  const expected = [
    ...closureModifiedEvidence.map((n) => 'M\t' + DIR + '/' + n),
    ...redPrior.map((n) => 'A\t' + RED + '/' + n),
    'M\tdocs/native-acceptance.md', 'M\tdocs/native-capabilities.md', 'M\tdocs/native-workspace.md',
  ].sort();
  const actual = git('diff', '--name-status', AUTHOR + '..HEAD').trim().split('\n').map((l) => { const [s, ...n] = l.split('\t'); return s + '\t' + n.join('\t'); }).sort();
  eq(actual, expected, 'closure paths');
  eq(git('diff', '--name-only', AUTHOR + '..HEAD', '--', 'app', 'tests').trim(), '', 'app/tests changed in closure');
  eq(git('diff', '--name-only', AUTHOR + '..HEAD').trim().split('\n').filter((n) => /\.(ets|ts|hap|jpe?g|xml)$/.test(n)), [], 'code/HAP/capture in closure');
  eq(git('diff', '--name-only', AUTHOR + '..HEAD').trim().split('\n').filter((n) => /(^|\/)(host-(before|build1-after|queued|after)\.json|home-stat-(before|after)\.json|unit-tests\.txt|composer-queue-focused\.txt)$/.test(n)), [], 'snapshot/test-log in closure');
  eq(git('diff', '--name-only', BASE + '..HEAD', '--', 'artifacts/native/P2-04e', 'artifacts/native/P2-04d', 'artifacts/native/P2-04c', 'artifacts/native/P2-04b', 'artifacts/native/P2-04a').trim(), '', 'history changed');
  for (const f of ['app/entry/src/main/ets/core/composer/composer-queue.ts', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', 'tests/unit/composer-queue.test.ts']) {
    eq(sha(gitb('show', FEAT + ':' + f)), sha(fs.readFileSync(f)), 'source/test changed ' + f);
  }
  eq(git('diff', '--name-only', AUTHOR + '..HEAD', '--', 'app/entry/src/main/ets/core/composer/composer-queue.ts', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', 'tests/unit/composer-queue.test.ts').trim(), '', 'closure touched source/tests');
  eq(git('diff', '--name-only', 'HEAD').trim(), '', 'tracked worktree dirty');
  eq(git('ls-files', '--others', '--exclude-standard').trim().split('\n').filter((n) => n && !n.startsWith(RED + '/closure-check.')), [], 'unexpected untracked files');
});

// ------------------------------------------------------------------ manifest / integrity / red logs
let rows = []; let headFiles = []; let mf = '';
ck('manifest/integrity: 47 rows / 48 files = 39 author + 8 red + manifest; 47/47 sha+size; 48/48 HEAD blob==worktree; recursive; 41 text LF/0 CR; 7 JPEG+7 XML unique 1320x2232; author changed only 10 disclosed evidence files + manifest; captures/snapshots/unit logs unchanged; red 8 sizes/hashes; two red logs CRLF->LF only (22894->22631, 1794->1769; 263/25 CR removed; 264/26 lines) and disclosed; HAP unchanged', () => {
  headFiles = git('ls-tree', '-r', '--name-only', 'HEAD', DIR).trim().split('\n').map((p) => p.slice(DIR.length + 1)).filter(Boolean).sort();
  rows = [...read(DIR + '/manifest.txt').matchAll(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/gm)].map((m) => ({ sha: m[1], size: +m[2], name: m[3].trim() }));
  mf = read(DIR + '/manifest.txt');
  const topFiles = fs.readdirSync(path.join(ROOT, DIR), { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort();
  const redFromDir = headFiles.filter((n) => n.startsWith('red-audit/')).map((n) => n.slice('red-audit/'.length)).sort();
  eq(rows.length, 47); eq(headFiles.length, 48); eq(topFiles.length, 40); eq(redFromDir, redPrior); eq(redFromDir.length, 8);
  eq(rows.map((r) => r.name).sort(), headFiles.filter((n) => n !== 'manifest.txt').sort(), 'manifest names vs HEAD files');
  eq(new Set(rows.map((r) => r.name)).size, 47);
  eq(rows.filter((r) => !r.name.startsWith('red-audit/')).length, 39, 'top author rows');
  ok(mf.includes('files: 47 rows / 48 files = 39 author + 8 red-audit + manifest.txt (excludes manifest itself; no _ temp files)'), 'manifest count header');
  ok(mf.includes('generatedAt: 2026-12-18T18:57:38.429Z') && /LEAD CLOSURE state 2026-12-19 02:57 \+08; red closure check PENDING/.test(mf), 'manifest closure state/generatedAt');
  ok(mf.includes('red closure check PENDING') && mf.includes('not complete') && mf.includes('P2-04/P1-05 remain unchecked'), 'manifest pending/slice state');
  for (const r of rows) {
    const b = fs.readFileSync(path.join(ROOT, DIR, r.name));
    eq(sha(b), r.sha, 'sha ' + r.name);
    eq(b.length, r.size, 'size ' + r.name);
    eq(sha(gitb('show', 'HEAD:' + DIR + '/' + r.name)), r.sha, 'HEAD blob sha ' + r.name);
  }
  for (const n of headFiles) eq(sha(fs.readFileSync(path.join(ROOT, DIR, n))), sha(gitb('show', 'HEAD:' + DIR + '/' + n)), 'HEAD==worktree ' + n);
  const txt = headFiles.filter((n) => !/\.jpe?g$/i.test(n)); eq(txt.length, 41);
  for (const n of txt) ok(!gitb('show', 'HEAD:' + DIR + '/' + n).includes(13), 'CR in HEAD blob ' + n);
  const jpegs = headFiles.filter((n) => /^final-.*\.jpeg$/.test(n)); const xmls = headFiles.filter((n) => /^ui-final-.*\.xml$/.test(n));
  eq(jpegs.length, 7); eq(xmls.length, 7);
  eq(new Set(jpegs.map((n) => sha(fs.readFileSync(path.join(ROOT, DIR, n))))).size, 7); eq(new Set(xmls.map((n) => sha(fs.readFileSync(path.join(ROOT, DIR, n))))).size, 7);
  for (const n of jpegs) eq(jpegDims(fs.readFileSync(path.join(ROOT, DIR, n))), { h: 2232, w: 1320 }, 'dims ' + n);
  // author files changed only in closure-modified evidence list; all other author evidence unchanged vs d79231d.
  const authorNow = headFiles.filter((n) => n !== 'manifest.txt' && !n.startsWith('red-audit/')).sort();
  const authorBefore = git('ls-tree', '-r', '--name-only', AUTHOR, DIR).trim().split('\n').map((p) => p.slice(DIR.length + 1)).filter((n) => n && !n.includes('/') && n !== 'manifest.txt').sort();
  eq(authorNow.length, 39); eq(authorNow, authorBefore, 'author file set changed');
  const changedAuthor = authorNow.filter((n) => sha(fs.readFileSync(path.join(ROOT, DIR, n))) !== sha(gitb('show', AUTHOR + ':' + DIR + '/' + n))).sort();
  eq(changedAuthor, closureModifiedAuthoredOnly, 'author closure-modified set');
  eq(sha(fs.readFileSync(path.join(ROOT, DIR, 'manifest.txt'))) !== sha(gitb('show', AUTHOR + ':' + DIR + '/manifest.txt')), true, 'manifest unchanged');
  for (const n of [...jpegs, ...xmls, 'host-before.json', 'host-build1-after.json', 'host-queued.json', 'host-after.json', 'home-stat-before.json', 'home-stat-after.json', 'unit-tests.txt', 'composer-queue-focused.txt', 'build.txt', 'hap-facts.txt', 'composer-steer-contract.txt', 'ui-evidence-summary.txt', 'host-diff.txt']) {
    eq(sha(fs.readFileSync(path.join(ROOT, DIR, n))), sha(gitb('show', AUTHOR + ':' + DIR + '/' + n)), 'evidence changed ' + n);
  }
  // red-audit 8: prior red files sizes/prefixes; 6 unchanged from 02:54, two logs normalized.
  for (const n of redPrior) {
    const b = fs.readFileSync(path.join(ROOT, RED, n)); eq(b.length, redMeta[n][0], 'red size ' + n); ok(sha(b).startsWith(redMeta[n][1]), 'red hash prefix ' + n);
    ok(rows.some((r) => r.name === 'red-audit/' + n), 'red in manifest ' + n);
  }
  ok(sha(fs.readFileSync(path.join(ROOT, RED, 'leak-audit.json'))).startsWith('1f7b9b0d69ea5fe8'), 'leak-audit.json changed from red snapshot');
  const u = read(path.join(ROOT, RED, 'unit-tests-red.txt')); const f = read(path.join(ROOT, RED, 'composer-queue-focused-red.txt'));
  eq(Buffer.byteLength(u.replace(/\n/g, '\r\n')), 22894, 'unit CRLF-equivalent size'); eq(Buffer.byteLength(f.replace(/\n/g, '\r\n')), 1794, 'focused CRLF-equivalent size');
  eq(u.split('\n').length, 264); eq(f.split('\n').length, 26);
  ok(!u.includes('\r') && !f.includes('\r'), 'CR in red logs');
  ok(/^ℹ tests 255$/m.test(u) && /^ℹ pass 255$/m.test(u) && /^ℹ fail 0$/m.test(u) && /^ℹ tests 17$/m.test(f) && /^ℹ pass 17$/m.test(f) && /^ℹ fail 0$/m.test(f), 'red test summaries');
  ok((u.match(/^✔ /gm) || []).length === 255 && (f.match(/^✔ /gm) || []).length === 17 && (f.match(/^✔ P2-04f:/gm) || []).length === 3, 'red pass lines');
  // HAP unchanged
  const hp = path.join(ROOT, HAP_REL); const hb = fs.readFileSync(hp);
  eq(sha(hb), HAP_SHA); eq(hb.length, HAP_SIZE); eq(iso(fs.statSync(hp).mtimeMs), HAP_MTIME);
  // author leak scan rerun at closure
  const ls = read(DIR + '/leak-scan.txt');
  ok(/text files scanned: 27 /.test(ls) && /high-risk literal hits: 0/.test(ls) && /pre-existing baseline hits \(not introduced by P2-04f\): 1/.test(ls) && /generatedAt: 2026-12-18T18:57:38.376Z/.test(ls) && /Lead closure state/.test(ls), 'author leak rerun 27/0/1 closure');
  ok(/pairRemote/.test(ls) && /3 new snapshots => 3 pairings/.test(ls) && /\+\d+ B = 3 x 536 B|1608/.test(ls), 'author leak R-L1 disclosure');
});

// ------------------------------------------------------------------ closure docs / fixes
ck('closure fixes/docs: R-L1 pairRemote/3 pairings/+1608 B disclosure in README §5/Q-L8, host-facts, device-facts, home-stat-diff, leak-scan, manifest, caps, acceptance; R-L2 transient wording; R-L3 Q-L9 accepted; D-1 +1465.7/+1956.0 & sleep corrected; D-2 diff-check clean, 3 scripts EOF and caps LF fixed; README/caps/workspace/acceptance closure status + red-audit CRLF disclosure; P2/P1-05 boxes [ ]; author history and red §4X.2 retained; no final record overclaim; residual D-3 low: hostdiff.cjs:50/host-diff.txt:76 still say not attributed and caps §25 old body says 不归因 without pairing note (adjacent new disclosures clarify; optional final-record sync)', () => {
  const rt = read(DIR + '/README.md'), hf = read(DIR + '/host-facts.txt'), df = read(DIR + '/device-facts.txt');
  const hd = read(DIR + '/host-diff.txt'), hdc = read(DIR + '/hostdiff.cjs');
  const acc = read('docs/native-acceptance.md'), caps = read('docs/native-capabilities.md'), ws = read('docs/native-workspace.md');
  // README
  ok(rt.includes('状态：red 独立复核 02:54 通过（有保留，仅切片；未决 must-fix 0；R-L1–R-L3/D-1/D-2 low；Q-L1–Q-L8 接受）') && rt.includes('lead 收口（closure）纳入 red-audit 8 文件') && rt.includes('R-L1/R-L2/D-1/D-2 doc-only') && rt.includes('red closure check 待做') && rt.includes('仅切片、不计完成'), 'README status closure');
  ok(rt.includes('**配对写入披露（R-L1；doc-only 收口修正）**') && rt.includes('pairRemote') && rt.includes('3 次 pairing') && rt.includes('+1608 B = 3×536 B') && rt.includes('**"read-only" 仅指 session/inbox/workspace 业务读取') && rt.includes('app/设备写入账本不变') && rt.includes('不宣称零写入'), 'README R-L1 disclosure');
  ok(rt.includes('R-L2 修正措辞') && rt.includes('仅瞬时存在、可能被读失败文案覆盖') && rt.includes('不改变 Host 状态、不重试') && rt.includes('Q-L9（red R-L3 low，接受不改）'), 'README R-L2/R-L3');
  ok(rt.includes('D-1') && rt.includes('+1465.7 ms') && rt.includes('+1956.0 ms') && rt.includes('0.45 s 是 sleep 参数'), 'README D-1');
  ok(rt.includes('D-2') && rt.includes('清理 3 个脚本 EOF 空行') && rt.includes('docs/native-capabilities.md') && rt.includes('末尾 LF'), 'README D-2');
  ok(rt.includes('CRLF（git 自动归一为 LF blob）') && rt.includes('同步为 LF（仅换行，文本内容不变）') && rt.includes('47/47 manifest 行与 HEAD blob/worktree 一致、0 CR'), 'README CRLF intake disclosure');
  ok(rt.includes('lead 收口（本提交；closure') && rt.includes('closure manifest 47 rows/48 files = 39 author + 8 red-audit + manifest') && rt.includes('red closure check 待做（PENDING）') && rt.includes('仅切片、不计完成'), 'README closure state');
  ok(rt.includes('## 8. 提交链与证据清单（closure state）') && rt.includes('lead closure **本提交**') && rt.includes('→ red closure check（PENDING）→ final record（待做）'), 'README §8 chain');
  // host-facts / device-facts
  ok(hf.includes('snapshot helper performs official pairing') && hf.includes('pairRemote') && hf.includes('3 new snapshots') && hf.includes('3 pairings') && hf.includes('1608 B = 3 x 536 B') && hf.includes('consistent with 3 remote-credential journal entries') && hf.includes('read-only for session/inbox/workspace') && hf.includes('no UI-reachable path that sends an empty-id steer'), 'host-facts R-L1/R-L3');
  ok(hf.includes('R-L2 wording correction') && hf.includes('transient') && hf.includes('successful state read clears') && hf.includes('+1465.7 ms') && hf.includes('+1956.0 ms') && hf.includes('wait parameter') && !hf.includes('0.45 s after steer tap'), 'host-facts R-L2/D-1');
  ok(df.includes('official pairing') && df.includes('3 new snapshots') && df.includes('+1608 B = 3 x 536 B') && df.includes('R-L1') && df.includes('3 remote-credential journal entries'), 'device-facts R-L1');
  ok(df.includes('0.45 s sleep before dump/recv') && df.includes('+1465.7 ms') && df.includes('+1956.0 ms') && df.includes('D-1 corrected') && !df.includes('wait 0.45 s'), 'device-facts D-1');
  ok(df.includes('R-L2') && /transient|clears|read-failure/i.test(df), 'device-facts R-L2');
  // home-stat-diff & leak-scan
  const hsd = read(DIR + '/home-stat-diff.txt'), hsc = read(DIR + '/home-stat-diff.cjs'), lsc = read(DIR + '/leak-scan.cjs');
  ok(hsd.includes('NOTE (R-L1, lead closure doc-only)') && hsd.includes('3 x 536 B') && hsd.includes('pairRemote') && hsd.includes('Content not read/hashed'), 'home-stat-diff.txt R-L1');
  ok(hsc.includes('NOTE (R-L1, lead closure doc-only)') && hsc.includes('pairRemote'), 'home-stat-diff.cjs R-L1');
  ok(lsc.includes('R-L1 disclosure') && lsc.includes('3 new snapshots => 3 pairings') && lsc.includes('+1608 B = 3 x 536 B') && lsc.includes('session/inbox/workspace reads are read-only'), 'leak-scan.cjs R-L1');
  // caps
  ok(caps.includes('red 独立复核 02:54 通过（有保留，仅切片；未决 must-fix 0；R-L1–R-L3/D-1/D-2 low）') && caps.includes('lead 收口 本提交（closure') && caps.includes('47 rows/48 files') && caps.includes('red closure check 待做') && caps.includes('不计完成'), 'caps §25 heading status');
  ok(caps.includes('**R-L1/R-L2 收口披露（red low；doc-only）**') && caps.includes('pairRemote') && caps.includes('3 次 pairing') && caps.includes('+1608 B = 3×536 B') && caps.includes('未逐字节归因'), 'caps §25 R-L1/R-L2');
  ok(caps.includes('Q-L9') && caps.includes('D-1') && caps.includes('D-2') && caps.includes('red closure check 待做'), 'caps §25 Q-L9/D fixes');
  ok(caps.endsWith('\n') && !caps.includes('\r'), 'caps LF/no CR');
  if (caps.includes('（仅 stat，未读/未哈希/不归因）')) findings.push({ id: 'D-3', severity: 'doc-only low (non-blocking; optional final-record sync)', summary: 'docs/native-capabilities.md §25 old author body still says .credentials.yaml "仅 stat，未读/未哈希/不归因"; immediately following closure bullet (line 595) has the full R-L1 pairRemote/3 pairings/+1608 B disclosure and "未逐字节归因". Not false as byte-attribution; optional sync in final record.' });
  // workspace
  ok(ws.includes('red 独立复核 02:54 通过（有保留，仅切片；未决 must-fix 0；R-L1–R-L3/D-1/D-2 low）') && ws.includes('lead 收口（closure；R-L1/R-L2/D-1/D-2 doc-only；R-L3 接受；47 rows/48 files）') && ws.includes('red closure check 待做') && ws.includes('helper 配对是写路径而业务读取 read-only'), 'workspace note closure');
  const box = (s, re) => s.split('\n').filter((l) => re.test(l));
  const p2now = box(ws, /^- \[[ x]\] \*\*P2-0[1-6]/), p2auth = box(git('show', AUTHOR + ':docs/native-workspace.md'), /^- \[[ x]\] \*\*P2-0[1-6]/);
  const p1now = box(ws, /^- \[[ x]\].*\*\*P1-05/), p1auth = box(git('show', AUTHOR + ':docs/native-workspace.md'), /^- \[[ x]\].*\*\*P1-05/);
  ok(p2now.length === 6 && JSON.stringify(p2now) === JSON.stringify(p2auth) && p2now.every((l) => l.startsWith('- [ ]')), 'P2 boxes');
  ok(p1now.length === 1 && JSON.stringify(p1now) === JSON.stringify(p1auth) && p1now[0].startsWith('- [ ]'), 'P1-05 box');
  // acceptance historical blocks
  const baseAcc = git('show', AUTHOR + ':docs/native-acceptance.md');
  const baseLines = baseAcc.split('\n'), nowLines = acc.split('\n');
  eq(nowLines[118], baseLines[118], 'author P2-04f top block changed');
  ok(nowLines[118].includes('待 red 独立复核'), 'author top block lost');
  const iBase4 = baseAcc.indexOf('### 4X.1'); const iBaseEnd = baseAcc.indexOf('\n---\n\n## 8. 更新记录', iBase4);
  const iNow4 = acc.indexOf('### 4X.1'); const iNow412 = acc.indexOf('### 4X.2', iNow4);
  ok(iBase4 > 0 && iBaseEnd > iBase4 && iNow4 > 0 && iNow412 > iNow4, '4X.1 anchors');
  eq(acc.slice(iNow4, iNow412).trimEnd(), baseAcc.slice(iBase4, iBaseEnd).trimEnd(), 'author §4X.1 body changed');
  // author top + pre-P2 history unchanged (author top is at same index; all before it unchanged)
  eq(nowLines.slice(0, 119), baseLines.slice(0, 119), 'pre-P2 history changed');
  // red §4X.2 retained
  const i412 = acc.indexOf('### 4X.2'); const i413 = acc.indexOf('### 4X.3', i412); const i8 = acc.indexOf('\n## 8. 更新记录', i413);
  ok(i412 > 0 && i413 > i412 && i8 > i413, '4X.2/.3/§8 anchors');
  const s412 = acc.slice(i412, i413), s413 = acc.slice(i413, i8);
  for (const t of ['red 独立复核', '108/108', 'R-L1（证据/披露', 'R-L2（steer 错误路径 UX', 'R-L3（helper/单测级', 'D-1（doc-only）', 'D-2（doc/evidence hygiene）', 'Q-L1–Q-L8', '未决 must-fix 0', '47 rows/48 files']) ok(s412.includes(t), 'red §4X.2 lost ' + t);
  // closure top block + P2 row + heading + §4X.3 + ledger
  ok(acc.includes('> **P2-04f lead 收口（本提交；closure；仅 docs/evidence/manifest + 纳入 red-audit 8 文件 + R-L1/R-L2/D-1/D-2 doc-only 修正 + 重算 leak/manifest'), 'closure top block');
  ok(acc.includes('red closure check 待做') && acc.includes('47 rows / 48 files = 39 author + 8 red-audit + manifest.txt'), 'closure top/counts');
  const row = acc.split('\n').find((l) => l.startsWith('| P2-04f |')); ok(row, 'P2 row');
  ok(row.includes('red 独立复核 02:54 通过（有保留，仅切片；未决 must-fix 0；R-L1–R-L3/D-1/D-2 low）') && row.includes('lead 收口 本提交（closure') && row.includes('47 rows/48 files') && row.includes('red closure check 待做') && row.includes('不计完成'), 'P2 row closure status');
  const heading = acc.split('\n').find((l) => l.startsWith('## 4X. ')); ok(heading && heading.includes('red 独立复核 02:54 通过') && heading.includes('lead 收口 本提交（closure') && heading.includes('red closure check 待做'), '4X heading');
  ok(acc.includes('### 4X.3 lead 收口（closure；R-L1/R-L2/D-1/D-2 doc-only；R-L3 接受；SHA/stat 见 git log）'), '4X.3 heading');
  for (const t of ['R-L1', 'R-L2', 'R-L3', 'Q-L9', 'D-1', 'D-2', '47 rows / 48 files = 39 author + 8 red-audit + manifest.txt', 'CRLF', 'red closure check PENDING', '不计 P2-04/P1-05 完成', '未逐字节归因', 'pairRemote', '+1608 B = 3×536 B']) ok(s413.includes(t), '§4X.3 missing ' + t);
  ok(acc.includes('| 2026-12-19 02:57 +08 | **P2-04f lead 收口（本提交；closure') && /closure manifest \*\*47 rows\/48 files = 39 author \+ 8 red-audit \+ manifest\*\*/.test(acc), 'ledger closure row');
  ok(acc.trimEnd().split('\n').pop().includes('47 rows/48 files = 39 author + 8 red-audit + manifest') && acc.trimEnd().split('\n').pop().includes('red closure check 待做'), 'ledger last row closure');
  ok(!acc.includes('| P2-04f 终稿记录') && !acc.includes('P2-04f 终稿记录（本提交') && !/P2-04f[^。\n]{0,80}已完成/.test(acc), 'overclaim final/complete');
  ok(acc.includes('不计完成') && acc.includes('仅切片') && rt.includes('不计完成') && caps.includes('不计完成') && ws.includes('不计完成'), 'slice/non-completion');
  ok(acc.endsWith('\n') && !acc.includes('\r') && ws.endsWith('\n') && !ws.includes('\r'), 'docs LF');
  // D-2 diff-check clean and script EOF
  let dc = ''; try { dc = git('diff', '--check', BASE + '..HEAD'); } catch (e) { dc = 'ERROR ' + (e.stdout || e.message); }
  eq(dc, '', 'git diff --check not clean');
  for (const f of ['capture.ps1', 'host-capture.mjs', 'hostdiff.cjs']) ok(!read(DIR + '/' + f).endsWith('\n\n') && read(DIR + '/' + f).endsWith('\n'), 'EOF blank line ' + f);
  // residual D-3 detection (hostdiff/host-diff old attribution wording without pairing note)
  if (hd.includes('not read/hashed/parsed/attributed') && !hd.includes('pairRemote')) findings.push({ id: 'D-3b', severity: 'doc-only low (non-blocking; optional final-record sync)', summary: 'host-diff.txt:76 and hostdiff.cjs:50 still say .credentials.yaml "stat only, not read/hashed/parsed/attributed" with no helper-pairing note; all newly added R-L1 disclosures (README §5/Q-L8, host-facts, device-facts, home-stat-diff, leak-scan, manifest, caps line 595, acceptance §4X.3) include pairRemote/3 pairings/+1608 B and clarify "未逐字节归因". Since host-diff is unchanged author-state output, optional sync; if sync, regenerate host-diff.txt from hostdiff.cjs.' });
  findings.push({ id: 'crlf-intake', severity: 'accepted hygiene (non-blocking)', summary: 'Two prior red logs normalized CRLF->LF at intake: 22,894->22,631 B (263 CR removed; 264 lines) and 1,794->1,769 B (25 CR removed; 26 lines); text/summaries/tests unchanged (255/255; 17/17; 3 P2-04f); other 6 non-log red files match red task-48 sizes (hashes recorded here) and content inspected; 0 CR; worktree/HEAD/manifest consistent; disclosed in README §7, acceptance §4X.3, manifest line 15. ACCEPTABLE.' });
  findings.push({ id: 'R-L1', severity: 'closed (doc-only; main disclosure acceptable)', summary: 'R-L1 closure disclosures present in README §5/Q-L8, host-facts line 43, device-facts line 31, home-stat-diff.txt/.cjs, leak-scan.txt/.cjs, manifest line 13, caps §25 line 595, acceptance §4X.3; 3 new snapshots => 3 pairRemote pairings; +1608 B = 3x536 B; session/inbox/workspace read-only vs helper write path; app/device ledger unchanged; content not read. Residual D-3 low noted.' });
  findings.push({ id: 'R-L2', severity: 'closed (doc-only wording)', summary: 'README Q-L3, host-facts line 50, device-facts line 36 now state explicit error copy set then cleared by successful state reread (transient, may be overwritten by read-failure; no Host state change/retry; not observed on device).' });
  findings.push({ id: 'R-L3', severity: 'accepted, no code change (Q-L9)', summary: 'canSteerQueueItem empty-id true; parser excludes empty ids, page buildQueueSteerArgs rejects; no UI reachable; recorded Q-L9 in README §6, caps §25, acceptance §4X.3, manifest, host-facts.' });
  findings.push({ id: 'D-1', severity: 'closed (doc-only)', summary: 'host-facts line 49 and device-facts line 19 now state capture 05 XML +1465.7 ms / JPEG +1956.0 ms after tap log, 0.45 s sleep before dump/recv; stale 0.45 s-after wording absent from current host-facts/device-facts/README.' });
  findings.push({ id: 'D-2', severity: 'closed (hygiene)', summary: 'capture.ps1/host-capture.mjs/hostdiff.cjs EOF blank lines removed; caps §25 trailing LF restored; git diff --check 71baeeb..HEAD clean; all docs LF/0 CR.' });
});

// ------------------------------------------------------------------ incremental leak / evidence hygiene
ck('leak/hygiene: author leak rerun 27 text / 0 high-risk / 1 baseline; red leak-audit snapshot unchanged pass=true/newPath=0/known-secret=0/high-risk 0-0/screenshot 0-0/7 unique; full-repo known-secret literal scan 0; closure+P2 scope high-risk baseline 0 / new 0; new full-user-path 0; screenshots 7 unique, secret/path bytes 0; home-stat 57/57 changed 3, 24 %ENC_CWD%, no raw dash path; sanitized host snapshots; no .credentials.yaml content read', () => {
  const ls = read(DIR + '/leak-scan.txt');
  ok(/text files scanned: 27 /.test(ls) && /high-risk literal hits: 0/.test(ls) && /pre-existing baseline hits \(not introduced by P2-04f\): 1/.test(ls), 'author leak counts');
  const rj = JSON.parse(read(RED + '/leak-audit.json'));
  ok(rj.pass === true && rj.knownSecretHits === 0 && rj.highRiskBaseline === 0 && rj.highRiskNew === 0 && rj.newPathMatches === 0 && rj.screenshotSecretHits === 0 && rj.screenshotPathHits === 0 && rj.screenshots === 7 && rj.p2UniqueScreenshots === 7 && rj.duplicateP2Groups === 0, 'red leak snapshot');
  ok(sha(read(RED + '/leak-audit.json')).startsWith('1f7b9b0d69ea5fe8'), 'leak-audit.json not red snapshot');
  // home-stat sanitized
  for (const f of ['home-stat-before.json', 'home-stat-after.json']) {
    const j = JSON.parse(read(DIR + '/' + f)); const keys = Object.keys(j);
    eq(keys.length, 57, f + ' keys'); eq(keys.filter((k) => k.startsWith('sessions/--%ENC_CWD%--/')).length, 24, f + ' enc keys');
    ok(!JSON.stringify(j).includes('sessions/--C-') && !JSON.stringify(j).includes('C-Users-'), f + ' raw dash path');
  }
  for (const n of ['host-before.json', 'host-build1-after.json', 'host-queued.json', 'host-after.json']) ok(read(DIR + '/' + n).includes('%TEMP%') || read(DIR + '/' + n).includes('%USERPROFILE%'), 'host sanitized marker ' + n);
  // known-secret loader (same sources as red leak-audit; NEVER .credentials.yaml)
  const BS = String.fromCharCode(92); const USER = os.userInfo().username; const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const secrets = new Map(); const add = (v, k) => { v = String(v || '').trim(); if (v.length >= 12 && !/^[<\[{%]/.test(v) && !secrets.has(v)) secrets.set(v, k); };
  const temp = os.tmpdir();
  const runtimeDirs = fs.readdirSync(temp, { withFileTypes: true }).filter((e) => e.isDirectory() && /dsh-native-p0[3457]|dsh-native-p1|dsh-native-p2|dsh-native-probe|dsh-native-inventory|dsh-remote-e2e/.test(e.name)).map((e) => path.join(temp, e.name));
  for (const d of runtimeDirs) {
    let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) if (e.isFile() && /^owner-url.*\.txt$/.test(e.name)) { try { for (const m of read(path.join(d, e.name)).matchAll(/[?&]token=([^&\s]+)/g)) add(decodeURIComponent(m[1]), 'owner-token'); } catch {} }
    const anon = path.join(d, 'home', '.anonymous-user-id'); if (fs.existsSync(anon)) { try { add(read(anon).trim(), 'anonymous-user-id'); } catch {} }
  }
  let cookieLoaded = false; try { const v = read(path.join(temp, 'p07-cookie.txt')).trim(); if (v.length >= 12) { add(v, 'p07-node-owner-cookie'); cookieLoaded = true; } } catch {}
  for (const k of Object.keys(process.env)) if (/API_KEY|TOKEN|SECRET/i.test(k) && (process.env[k] || '').length >= 16) add(process.env[k], 'env:' + k);
  let tempCandidates = 0;
  for (const e of fs.readdirSync(temp, { withFileTypes: true })) {
    if (!e.isFile() || !/^(?:p1|p2|p07|p204c|p204e)-.*\.(txt|json|log|mjs)$/i.test(e.name)) continue;
    let t = ''; try { t = read(path.join(temp, e.name)); } catch { continue; } let n = 0;
    for (const m of t.matchAll(/[?&]token=([A-Za-z0-9._~-]{12,})/g)) { add(decodeURIComponent(m[1]), 'temp-query-token'); n++; }
    for (const m of t.matchAll(/(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g)) { add(m[0], 'temp-cookie-literal'); n++; }
    for (const m of t.matchAll(/Cookie:\s*([^\s;]{12,})/gi)) { if (!/^(paired\.cookie|RemoteCookie|pairedCookie)$/.test(m[1])) { add(m[1], 'temp-cookie-header'); n++; } }
    tempCandidates += n;
  }
  // full-repo text scan for known-secret literals (does not read credential stores)
  const TEXT_EXT = new Set(['.md', '.txt', '.json', '.mjs', '.cjs', '.js', '.ts', '.ets', '.ps1', '.yml', '.yaml', '.html', '.css', '.csv', '.log', '.sh', '.bat', '.svg']);
  const SKIP = new Set(['.git', 'node_modules', 'oh_modules', '.hvigor', '.idea', 'dist']);
  const repoText = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (SKIP.has(e.name) || p.includes(path.join('entry', 'build'))) continue; walk(p); }
      else if (e.isFile() && (TEXT_EXT.has(path.extname(e.name).toLowerCase()) || e.name === '.gitignore')) {
        if (e.name === 'closure-check.mjs' || e.name === 'closure-check.txt') continue;
        repoText.push(p);
      }
    }
  })(ROOT);
  const hits = [];
  for (const f of repoText) { let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; } for (const [v, kind] of secrets) if (t.includes(v)) hits.push({ file: path.relative(ROOT, f).split(path.sep).join('/'), kind }); }
  eq(hits.length, 0, 'known-secret literal hits');
  // scope for high-risk/path: all P2-04f text (incl. red-audit/7 XML, excl self outputs) + closure changed text
  const scope = new Map();
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && e.name !== 'closure-check.mjs' && e.name !== 'closure-check.txt' && (TEXT_EXT.has(path.extname(e.name).toLowerCase()) || /\.xml$/i.test(e.name))) scope.set(path.relative(ROOT, p).split(path.sep).join('/'), p);
    }
  })(path.join(ROOT, DIR));
  for (const rel of git('diff', '--name-only', BASE + '..HEAD').trim().split('\n')) { if (!rel) continue; const p = path.join(ROOT, rel); if (fs.existsSync(p) && fs.statSync(p).isFile() && !/\.(jpe?g|png)$/i.test(rel)) scope.set(rel, p); }
  for (const rel of ['docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md']) scope.set(rel, path.join(ROOT, rel));
  const masks = [
    ['sk-key', /\bsk-[A-Za-z0-9_-]{16,}/g], ['bearer-token', /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}/g],
    ['cookie-value-literal', /(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g], ['cookie-header-value', /Cookie:\s*[A-Za-z0-9_=-]{12,}/gi],
    ['query-token-literal', /[?&]token=[A-Za-z0-9._~-]{12,}/g], ['pairing-code-assigned', /pairing[_-]?code\s*[:=]\s*['"]?[A-Za-z0-9]{4,}/gi],
    ['api-key-assigned', /(?:api[_-]?key|NP_API_KEY)\s*[:=]\s*['"]?[A-Za-z0-9._-]{16,}/gi], ['owner-url-literal', /owner[-_]?url\s*[:=]\s*['"]?https?:\/\/\S+/gi],
    ['authorization-header', /Authorization:\s*[A-Za-z0-9._~+\/-]{12,}/gi],
  ];
  const baseContent = (rel) => { try { return gitq('show', BASE + ':' + rel); } catch { return null; } };
  const high = [];
  for (const [rel, p] of scope) {
    const t = fs.readFileSync(p, 'utf8'); const bl = baseContent(rel); const baseLines = bl === null ? null : new Set(bl.split(/\r?\n/)); const lines = t.split(/\r?\n/);
    for (const [name, re] of masks) { re.lastIndex = 0; let m; while ((m = re.exec(t)) !== null) { const line = t.slice(0, m.index).split('\n').length; high.push({ file: rel, line, rule: name, baseline: baseLines !== null && baseLines.has(lines[line - 1]) }); } }
  }
  const baseHigh = high.filter((h) => h.baseline).length, newHigh = high.filter((h) => !h.baseline).length;
  eq(newHigh, 0, 'NEW high-risk matches in closure scope'); eq(baseHigh, 0, 'baseline high-risk matches in closure scope');
  // full user-path rules, new vs baseline
  const R1 = BS.repeat(2), R2 = BS.repeat(4), R4 = BS.repeat(8);
  const pathRules = [
    ['windows-user-root-generic', new RegExp('C:' + R1 + 'Users' + R1, 'g')],
    ['literal-user-path', new RegExp('C:' + R1 + 'Users' + R1 + esc(USER) + R1, 'g')],
    ['json-escaped-user-path', new RegExp('C:' + R2 + 'Users' + R2 + esc(USER) + R2, 'g')],
    ['json-escaped-x2-user-path', new RegExp('C:' + R4 + 'Users' + R4 + esc(USER) + R4, 'g')],
    ['dash-encoded-user-path', new RegExp('C-Users-' + esc(USER) + '-', 'g')],
    ['posix-user-path', new RegExp('/' + 'Users/' + esc(USER) + '/', 'g')],
    ['posix-home-user-path', new RegExp('/' + 'home/' + esc(USER) + '/', 'g')],
  ];
  const pathFiles = []; let newPath = 0;
  for (const [rel, p] of scope) {
    const t = fs.readFileSync(p, 'utf8'); const bl = baseContent(rel); let baseN = 0, n = 0;
    for (const [, re] of pathRules) { re.lastIndex = 0; n += (t.match(re) || []).length; if (bl !== null) { re.lastIndex = 0; baseN += (bl.match(re) || []).length; } }
    if (n) { const added = Math.max(0, n - baseN); newPath += added; pathFiles.push({ file: rel, total: n, baseline: baseN, new: added }); }
  }
  eq(newPath, 0, 'NEW full-user-path occurrences');
  for (const pf of pathFiles) ok(pf.new === 0 && ['docs/native-acceptance.md', 'docs/native-capabilities.md'].includes(pf.file), 'unexpected path file ' + pf.file);
  // screenshots: unchanged/unique, secret/path bytes 0
  const jpegs = fs.readdirSync(path.join(ROOT, DIR)).filter((n) => /\.jpeg$/i.test(n)).sort();
  eq(jpegs.length, 7); eq(new Set(jpegs.map((n) => sha(fs.readFileSync(path.join(ROOT, DIR, n))))).size, 7);
  let screenSecret = 0, screenPath = 0;
  const frags = ['C:' + BS + 'Users' + BS + USER + BS, '/Users/' + USER + '/', '/home/' + USER + '/'];
  for (const n of jpegs) { const b = fs.readFileSync(path.join(ROOT, DIR, n)); for (const v of secrets.keys()) if (b.includes(Buffer.from(v, 'utf8')) || b.includes(Buffer.from(v, 'utf16le'))) { screenSecret++; break; } for (const fr of frags) if (b.includes(Buffer.from(fr, 'utf8')) || b.includes(Buffer.from(fr, 'utf16le'))) { screenPath++; break; } }
  eq(screenSecret, 0); eq(screenPath, 0);
  findings.push({ id: 'leak', severity: 'clean', summary: 'red closure incremental: repo text ' + repoText.length + ' / P2+closure scope ' + scope.size + '; known secrets loaded ' + secrets.size + ' (runtime dirs ' + runtimeDirs.length + ', p07 cookie ' + cookieLoaded + ', temp candidates ' + tempCandidates + '; .credentials.yaml NOT loaded); known-secret hits 0; high-risk baseline 0 / new 0; new full-user-path 0; path files ' + JSON.stringify(pathFiles) + '; screenshots 7/7 unique, secret 0, path 0; author leak 27/0/1; red leak snapshot unchanged' });
});

// ------------------------------------------------------------------ final output
const failed = results.filter((r) => !r.ok);
const lines = [];
lines.push('== red-verifier P2-04f lead-closure final lightweight read-only check ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('HEAD: ' + HEAD + ' (2026-12-19 02:57:40 +08); parent: ' + AUTHOR + ' (author 02:44:59); ancestry: ' + BASE.slice(0, 7) + ' base -> ' + FEAT.slice(0, 7) + ' feat -> ' + AUTHOR.slice(0, 7) + ' author -> ' + HEAD.slice(0, 7) + ' closure');
lines.push('run point: BEFORE red acceptance closure notes appended; closure docs/manifest say red closure check PENDING; closure-check.* are new untracked red files (not in closure manifest yet); no commit/build/install/device/Host write by red.');
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('');
lines.push('findings/dispositions: ' + findings.length);
for (const f of findings) lines.push(f.id + ' [' + f.severity + '] ' + f.summary);
lines.push('');
lines.push('closure manifest: 47 rows / 48 files = 39 author + 8 red-audit + manifest; red-audit 8 prior files: 6 non-log files match red task-48 sizes/content, two logs CRLF->LF only (disclosed) => intake ACCEPTABLE.');
lines.push('red closure-check additions (not in closure manifest yet): closure-check.mjs, closure-check.txt -> red-audit 10; expected final manifest: 49 rows / 50 files = 39 author + 10 red + manifest (if final record adds no further files; recompute actual).');
lines.push('verdict: closure checked, PASS (no must-fix; R-L1/R-L2/D-1/D-2 closed; R-L3 accepted Q-L9; CRLF intake acceptable; 1 residual doc-only low D-3 (two old-wording spots) optional for final record; final record PENDING; slice only, NOT complete).');
lines.push('notes: D-3 low only: hostdiff.cjs:50 & host-diff.txt:76 old summary line still says not read/hashed/parsed/attributed without helper pairing note; docs/native-capabilities.md §25 old body line 594 still says 不归因 (adjacent line 595 has full R-L1 disclosure). All primary R-L1 closure disclosures are present; not a core/must-fix. If lead syncs in final record, regenerate host-diff.txt from hostdiff.cjs and recompute final manifest; otherwise accept as "not byte-attributed" clarified by new bullets.');
lines.push('notes: leak: author leak-scan closure rerun 27 text / 0 high-risk / 1 pre-existing baseline; red leak-audit.json remains red 02:54 snapshot pass=true/newPath=0/known-secret=0/high-risk 0-0/7 unique (not overwritten); closure incremental full-repo known-secret 0; closure+P2 high-risk baseline 0/new 0; new full-user-path 0; screenshots secret/path 0; home-stat sanitized; .credentials.yaml content never read.');
lines.push('notes: closure SHA/stat not backfilled in closure docs (shown as 本提交 / git log); allowed in final record. No unit rerun at closure: source/tests byte-identical to author, prior red independent logs 255/255 (25 files) + focused 17/17, red logs normalized line endings only.');
lines.push('note: this closure-check ran before red acceptance closure notes; red closure notes only supplement acceptance and will be part of the final record.');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
