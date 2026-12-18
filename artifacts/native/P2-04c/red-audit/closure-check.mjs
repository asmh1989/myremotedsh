// red-verifier P2-04c final lightweight read-only check of lead closure commit 97abb8b.
// Read-only for repo/HEAD; writes only this report in red-audit.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const DIR = 'artifacts/native/P2-04c';
const OUT = path.join(DIR, 'red-audit/closure-check.txt');
const CLOSURE = '97abb8b124c4ba447e1face36c07dad5f6eab41f';
const FIX = '5afa9dd85b06595b110c8af7548b9ae96daa0cdc';
const AUTHOR = '3553b9fa2ca4eb2ae15b552ad4f29ba90b98b6ee';
const FEAT = '7273ad116f701556eb863e30ee6d0744d0281494';
const BASELINE = '103eaf426c6763452defb5dd33b46403006dd138';
const HAP_SHA = 'bc15422abb36d2ce75fcbbc7d4baa15202ffc6db8ed5dbe3ffe82f37a9f0c4f7';
const HAP_SIZE = 3870127;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
const read = (p) => fs.readFileSync(p, 'utf8');
const results = [];
const notes = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const eq = (a, b, msg = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, msg = 'assertion') => { if (!v) throw new Error(msg); };
function linesMatching(text, re) { return text.split('\n').map((s, i) => ({ n: i + 1, s })).filter(x => re.test(x.s)); }
function slug(line) { return line.replace(/^##\s+/, '').trim().toLowerCase().replace(/\s/g, '-').replace(/[^\p{L}\p{N}_-]/gu, ''); }

const head = git('rev-parse', 'HEAD').trim();
const acc = read('docs/native-acceptance.md');
const caps = read('docs/native-capabilities.md');
const ws = read('docs/native-workspace.md');
const rt = read(DIR + '/README.md');
const mf = read(DIR + '/manifest.txt');
const hf = read(DIR + '/host-facts.txt');
const ls = read(DIR + '/leak-scan.txt');
const headFiles = git('ls-tree', '-r', '--name-only', 'HEAD', '--', DIR).split('\n').filter(Boolean).map(n => n.slice(DIR.length + 1)).sort();
const redHead = headFiles.filter(n => n.startsWith('red-audit/'));

// ---------------------------------------------------------------- commit / immutability
ck('closure HEAD 97abb8b: parent 5afa9dd, 01:31:59 +08, subject, 11 files +163/−89, only docs/evidence/manifest + red-audit post-fix includes; app/tests/HAP/images zero diff', () => {
  eq(head, CLOSURE);
  eq(git('rev-parse', 'HEAD^').trim(), FIX);
  eq(git('rev-parse', '5afa9dd^').trim(), AUTHOR);
  eq(git('rev-parse', '3553b9f^').trim(), '7273ad116f701556eb863e30ee6d0744d0281494');
  eq(git('rev-parse', '7273ad1^').trim(), BASELINE);
  eq(git('show', '-s', '--format=%cI', 'HEAD').trim(), '2026-12-19T01:31:59+08:00');
  eq(git('show', '-s', '--format=%s', 'HEAD').trim(), 'docs(native): close P2-04c model and reasoning picker slice');
  eq(git('diff', '--shortstat', FIX + '..HEAD').trim(), '11 files changed, 163 insertions(+), 89 deletions(-)');
  const expected = [
    'M artifacts/native/P2-04c/README.md',
    'M artifacts/native/P2-04c/leak-scan.txt',
    'M artifacts/native/P2-04c/manifest.txt',
    'M artifacts/native/P2-04c/red-audit/leak-audit.json',
    'M artifacts/native/P2-04c/red-audit/leak-audit.txt',
    'M artifacts/native/P2-04c/red-audit/recheck.mjs',
    'A artifacts/native/P2-04c/red-audit/recheck.txt',
    'M artifacts/native/P2-04c/red-audit/review.md',
    'M docs/native-acceptance.md',
    'M docs/native-capabilities.md',
    'M docs/native-workspace.md',
  ];
  eq(git('diff', '--name-status', FIX + '..HEAD').trim().split('\n').map(l => l.replace(/\t/g, ' ')).sort(), expected.sort());
  eq(git('diff', '--name-only', FIX + '..HEAD', '--', 'app', 'tests').trim(), '');
  eq(git('diff', '--name-only', FIX + '..HEAD', '--', '*.jpeg', '*.xml').trim(), '');
  const hp = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
  const hb = fs.readFileSync(hp);
  eq(sha(hb), HAP_SHA); eq(hb.length, HAP_SIZE);
  const mt = new Date(fs.statSync(hp).mtimeMs + 8 * 3600 * 1000).toISOString().replace('Z', '+08').replace('T', ' ').slice(0, 23);
  eq(mt, '2026-12-19 00:59:35.123');
  notes.push('closure commit: ' + git('show', '-s', '--format=%H %cI %s', 'HEAD').trim());
  notes.push('HEAD files=' + headFiles.length + ' (56 author + ' + redHead.length + ' red-audit + manifest)');
});

ck('worktree: no tracked modifications at check time; only untracked closure-check.mjs/.txt (this check); git diff --check clean', () => {
  const tracked = git('diff', '--name-only').trim();
  eq(tracked, '', 'tracked worktree diff before adding report');
  const st = git('status', '--porcelain=v1').trim().split('\n').filter(Boolean);
  for (const l of st) {
    if (l === '?? artifacts/native/P2-04c/red-audit/closure-check.mjs' || l === '?? artifacts/native/P2-04c/red-audit/closure-check.txt') continue;
    throw new Error('unexpected worktree state: ' + l);
  }
  git('diff', '--check');
});

// ---------------------------------------------------------------- closure manifest
const rows = [];
for (const l of mf.split('\n')) {
  const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);
  if (m) rows.push({ sha: m[1], size: +m[2], name: m[3].trim() });
}
ck('closure manifest 74 rows / 75 HEAD files = 56 author + 18 red-audit + manifest itself; header files: 74; no dup/missing/extra; every row sha256+size matches worktree and HEAD blob; 75/75 HEAD blobs == worktree', () => {
  eq(rows.length, 74);
  eq(headFiles.length, 75);
  eq(new Set(rows.map(r => r.name)).size, 74);
  eq(rows.map(r => r.name).sort(), headFiles.filter(n => n !== 'manifest.txt').sort(), 'manifest rows vs HEAD files minus manifest');
  ok(/^files:\s*74$/m.test(mf), 'manifest files header');
  eq(rows.filter(r => r.name.startsWith('red-audit/')).length, 18);
  eq(rows.filter(r => !r.name.startsWith('red-audit/')).length, 56);
  eq(redHead.length, 18);
  eq(headFiles.filter(n => !n.startsWith('red-audit/') && n !== 'manifest.txt').length, 56);
  for (const r of rows) {
    const b = fs.readFileSync(path.join(DIR, r.name));
    eq(sha(b), r.sha, 'sha ' + r.name);
    eq(b.length, r.size, 'size ' + r.name);
    const hb = execFileSync('git', ['show', 'HEAD:' + DIR + '/' + r.name], { cwd: ROOT, maxBuffer: 30 * 1024 * 1024 });
    eq(sha(hb), r.sha, 'HEAD blob sha ' + r.name);
    eq(hb.length, r.size, 'HEAD blob size ' + r.name);
  }
  for (const f of headFiles) {
    const b = fs.readFileSync(path.join(DIR, f));
    const hb = execFileSync('git', ['show', 'HEAD:' + DIR + '/' + f], { cwd: ROOT, maxBuffer: 30 * 1024 * 1024 });
    eq(sha(b), sha(hb), 'HEAD blob == worktree ' + f);
  }
  ok(/LEAD CLOSURE state/.test(mf) && /manifest.*74 rows|74 rows/.test(mf), 'manifest closure state');
  ok(/red-audit 18/.test(mf), 'manifest red-audit 18 claim');
  ok(/final record PENDING|final record/.test(mf), 'manifest final record pending');
});

ck('closure tree: 20 JPEG + 20 XML; all 55 non-JPEG files LF / 0 CR (incl. manifest, docs, red-audit); 20/20 JPEG unique; historical manifests valid', () => {
  const jpg = headFiles.filter(n => /^final-.*\.jpeg$/.test(n));
  const xml = headFiles.filter(n => /^ui-final-.*\.xml$/.test(n));
  eq(jpg.length, 20); eq(xml.length, 20);
  eq(headFiles.filter(n => !/\.jpe?g$/i.test(n)).length, 55);
  let textN = 0;
  for (const n of headFiles) {
    if (/\.jpe?g$/i.test(n)) continue;
    const b = fs.readFileSync(path.join(DIR, n));
    if (b.includes(13)) throw new Error('CR in ' + n);
    textN++;
  }
  eq(textN, 55);
  const uniq = new Set(jpg.map(n => sha(fs.readFileSync(path.join(DIR, n))))).size;
  eq(uniq, 20);
  const base = 'artifacts/native';
  const dirs = fs.readdirSync(base).filter(d => d !== 'P2-04c' && fs.existsSync(path.join(base, d, 'manifest.txt'))).sort();
  for (const d of dirs) for (const l of read(path.join(base, d, 'manifest.txt')).split(/\r?\n/)) {
    const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); if (!m) continue;
    const b = fs.readFileSync(path.join(base, d, m[3].trim()));
    if (sha(b) !== m[1] || b.length !== +m[2]) throw new Error('history bad ' + d + '/' + m[3]);
  }
  ok(dirs.length >= 12, 'history dirs');
  notes.push('history manifests valid: ' + dirs.length + ' dirs');
});

// ---------------------------------------------------------------- red-audit 18 (delivered state at closure)
ck('red-audit 18 files at closure = delivered state: recheck.txt generatedAt 17:30:38.758Z / 9/9 / MF closed; review final; leak final; all 18 covered by manifest and HEAD blobs == worktree', () => {
  const expected = [
    'composer-model-focused-red.txt', 'evidence-check.mjs', 'evidence-check.txt', 'hash-check.mjs', 'hash-check.txt',
    'host-check.mjs', 'host-check.txt', 'leak-audit.cjs', 'leak-audit.json', 'leak-audit.txt', 'logic-check.mjs', 'logic-check.txt',
    'recheck.mjs', 'recheck.txt', 'review.md', 'static-check.mjs', 'static-check.txt', 'unit-tests-red.txt',
  ].map(n => 'red-audit/' + n).sort();
  eq(redHead.sort(), expected);
  const rc = read(DIR + '/red-audit/recheck.txt');
  ok(rc.includes('generatedAt: 2026-12-18T17:30:38.758Z'), 'recheck.txt generatedAt changed');
  ok(rc.includes('checks: 9 total, 9 pass, 0 fail'), 'recheck 9/9 not intact');
  ok(rc.includes('verdict: MF-1/MF-2 CLOSED; N-L10 doc/test-only accepted; no remaining must-fix; pass (retained, slice-only).'), 'recheck verdict');
  const rv = read(DIR + '/red-audit/review.md');
  ok(rv.includes('## 结论（终稿轻量重核后）') && rv.includes('MF-1/MF-2 已关闭') && rv.includes('通过（有保留，仅切片）；未决 must-fix 0'), 'review final verdict');
  ok(rv.includes('**18 files** in `artifacts/native/P2-04c/red-audit/`'), 'review file count 18');
  const la = read(DIR + '/red-audit/leak-audit.txt');
  ok(la.includes('RESULT: pass=true') && la.includes('known-secret-hits=0'), 'leak-audit final result');
  // recheck.txt is the pre-closure record (generatedAt 17:30:38Z); its notes about missing red rows
  // reflect the state before closure manifest recalculation and are retained unchanged as history.
  if (rc.includes('red-audit files not yet in manifest')) notes.push('recheck.txt retained pre-closure historical notes (manifest now covers all 18 red files; residues expected).');
  for (const n of redHead) ok(rows.some(r => r.name === n), 'red file not in manifest: ' + n);
});

// ---------------------------------------------------------------- anchor / scope / design
ck('P2 row anchor == §4U heading GitHub-style slug; P2 five/six boxes [ ]; design rule line unchanged; docs baseline deletions only §0 overview', () => {
  const heading = acc.split('\n').find(l => l.startsWith('## 4U.'));
  const row = acc.split('\n').find(l => l.startsWith('| P2-04c |'));
  ok(heading && row, 'heading/P2 row');
  const m = row.match(/\]\(#([^)]+)\)/);
  ok(m, 'P2 row anchor'); eq(m[1], slug(heading), 'P2 row anchor vs heading slug');
  ok(heading.includes('lead 收口'), 'heading closure status');
  ok(row.includes('lead 收口'), 'P2 row closure status');
  const c = ws.split('\n');
  eq(c.filter(l => /^- \[ \] \*\*P1-0[1-5]/.test(l)).length, 5);
  eq(c.filter(l => /^- \[ \] \*\*P2-0[1-6]/.test(l)).length, 6);
  ok(!c.some(l => /^- \[x\] \*\*(P1-0[1-5]|P2-0[1-6])/.test(l)), 'P1/P2 box checked');
  const b = git('show', BASELINE + ':docs/native-workspace.md').split('\n');
  ok(b.find(l => l.includes('**安全和存储**')) === ws.split('\n').find(l => l.includes('**安全和存储**')), 'design rule changed');
  const removed = git('diff', '--unified=0', BASELINE + '..HEAD', '--', 'docs/').split('\n').filter(l => l.startsWith('-') && !l.startsWith('---'));
  eq(removed.length, 1, 'baseline docs deletions');
  ok(removed[0].startsWith('-## 0. 验收状态总览'), 'only §0 overview line replaced vs baseline');
  notes.push('P2 anchor slug: ' + slug(heading));
});

ck('closure docs consistent: README/acceptance/caps/workspace/ledger/manifest all say lead closure, red-audit 18, manifest 74 rows/75 files, final record pending, P2/P1 not complete, no default native, Web unchanged', () => {
  for (const s of ['lead 收口', 'red-audit 18', '74 rows / 75 files', '待 final record', '不计完成']) ok(rt.includes(s), 'README missing ' + s);
  for (const s of ['lead 收口', 'red-audit 18 文件', 'manifest 74 rows / 75 files', '待 final record', '不计完成']) ok(acc.includes(s), 'acceptance missing ' + s);
  ok(acc.split('\n').some(l => l.startsWith('> **P2-04c lead 收口')), 'acceptance top lead closure note');
  ok(acc.includes('### 4U.5 lead 收口 / 终稿') && acc.includes('- **lead 收口（本提交'), 'acceptance 4U.5 closure');
  ok(acc.split('\n').some(l => l.startsWith('| 2026-12-19 01:34 +08 |') && l.includes('P2-04c lead 收口')), 'acceptance closure ledger row');
  for (const s of ['lead 收口', 'red-audit 18', '74 rows/75 files', '待 final record']) ok(caps.slice(caps.indexOf('## 22.')).includes(s), 'caps §22 missing ' + s);
  const wsLine = ws.split('\n').find(l => l.includes('P2-04c/P1-05e')) || '';
  for (const s of ['lead 收口', 'red-audit 18', '74 rows/75 files', '待 final record']) ok(wsLine.includes(s), 'workspace row missing ' + s);
  ok(rt.includes('不默认 native') && rt.includes('Web 未改') && acc.includes('不默认 native') && acc.includes('Web 未改') && caps.includes('不默认 native') && caps.includes('Web 未改'), 'scope wording');
  ok(rt.includes('不勾 P2/P1-05') && acc.includes('不是 P2-04 完整') && acc.includes('不是 P1-05 完整'), 'non-completion wording');
  ok(/P2 六框\s*\/\s*P1-05 框.*`\[ \]`/.test(rt) && /P2 六框\/P1-05 框.*`\[ \]`/.test(acc), 'six/five boxes unchecked');
  // final record pending: closure SHA/stat backfill is pending, not an error; docs say via git log/本提交
  ok(rt.includes('SHA/stat 见 git log') || rt.includes('本提交'), 'closure SHA/stat pending wording');
});

ck('author leak closure claim: 19 text files / 0 high-risk / 1 pre-existing baseline; red leak final pass=true; no new secret/path claim', () => {
  ok(ls.includes('text files scanned: 19'), 'author leak text count');
  ok(ls.includes('high-risk literal hits: 0'), 'author leak 0 high-risk');
  ok(ls.includes('pre-existing baseline hits (not introduced by P2-04c): 1'), 'author leak 1 baseline');
  const la = read(DIR + '/red-audit/leak-audit.txt');
  ok(la.includes('RESULT: pass=true') && la.includes('known-secret-hits=0') && la.includes('high-risk pattern matches: 0') && la.includes('new (not present in baseline 103eaf4) path occurrences: 0'), 'red leak final result');
  ok(acc.includes('作者 leak 复跑 19 text files / 0 high-risk / 1 pre-existing baseline'), 'acceptance author leak claim');
});

// ---------------------------------------------------------------- doc-only timing finding (known; lead fixes final record)
const timing = [];
for (const [f, t] of [
  ['docs/native-acceptance.md', acc], ['artifacts/native/P2-04c/README.md', rt], ['artifacts/native/P2-04c/manifest.txt', mf],
  ['docs/native-capabilities.md', caps], ['docs/native-workspace.md', ws], ['artifacts/native/P2-04c/leak-scan.txt', ls], ['artifacts/native/P2-04c/host-facts.txt', hf],
]) {
  const hits = linesMatching(t, /(?<![\d:])01:34(?!\d)/).map(x => x.n);
  if (hits.length) timing.push({ file: f, lines: hits });
}
const timingCount = timing.reduce((a, x) => a + x.lines.length, 0);
const actualInDocs = ['docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md', DIR + '/README.md', DIR + '/manifest.txt'].filter(f => read(f).includes('01:31:59'));
const closureShaInDocs = ['docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md', DIR + '/README.md', DIR + '/manifest.txt'].filter(f => read(f).includes('97abb8b'));
const findings = [];
if (timingCount > 0) findings.push({
  id: 'D-1', severity: 'doc-only must-fix, known; lead to correct in final record',
  title: 'Closure docs state closure time 01:34 +08, but actual closure commit 97abb8b is 2026-12-19 01:31:59 +08.',
  detail: 'occurrences: ' + timing.map(x => x.file + ':' + x.lines.join(',')).join('; ') + ' (total ' + timingCount + '); actual commit time: 2026-12-19T01:31:59+08:00. Lead will correct all closure-time occurrences to 01:31:59 +08 and backfill closure SHA/stat in final record (closure docs currently say “本提交/SHA/stat 见 git log”; closure SHA present in docs: ' + JSON.stringify(closureShaInDocs) + '; 01:31:59 present in docs: ' + JSON.stringify(actualInDocs) + '). No source/HAP/device/red-audit content issue.',
});
notes.push('closure time actual 2026-12-19T01:31:59+08:00; docs 01:34 occurrences=' + timingCount + ' in ' + timing.length + ' files; closure SHA 97abb8b in docs=' + closureShaInDocs.length + '; 01:31:59 in docs=' + actualInDocs.length);
notes.push('expected after red final adds closure-check.mjs/.txt: red-audit 20, total files 77, final manifest expected 76 rows/77 files (56 author + 20 red + manifest); lead final record must recalc.');
notes.push('known doc-only D-1 plus final-record backfill (closure SHA/stat + correct date) are pending; no code/HAP/source/device/red-audit must-fix.');

const failed = results.filter(r => !r.ok);
const lines = [];
lines.push('== red-verifier P2-04c lead-closure final lightweight read-only check ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('closure HEAD: ' + CLOSURE + ' (2026-12-19T01:31:59+08:00)');
lines.push('fix parent: ' + FIX + '; author: ' + AUTHOR + '; feat: ' + FEAT + '; baseline: ' + BASELINE);
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('findings: ' + findings.length);
for (const f of findings) { lines.push('FINDING ' + f.id + ' [' + f.severity + '] - ' + f.title); lines.push('  ' + f.detail); }
for (const n of notes) lines.push('NOTE ' + n);
lines.push('verdict: ' + (failed.length === 0
  ? (findings.length === 0 ? 'CLOSURE CHECKED, PASS; no findings; no residual must-fix.' : 'CLOSURE CHECKED, PASS structurally; known doc-only timing finding D-1 to be corrected in final record; no code/HAP/source/device/red-audit must-fix; final pass after lead final record fix/backfill.')
  : 'CLOSURE CHECK FAILED; see FAIL lines above.'));
lines.push('note: red then adds closure-check.mjs/.txt and updates review/acceptance final notes; final record must recalc manifest (expected 76 rows/77 files = 56 author + 20 red + manifest).');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
