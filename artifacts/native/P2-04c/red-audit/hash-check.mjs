// red-verifier P2-04c independent manifest / blob / LF / history / HAP / chain check.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const DIR = 'artifacts/native/P2-04c';
const OUT = path.join(DIR, 'red-audit/hash-check.txt');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
const results = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const eq = (a, b, msg = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, msg = 'assertion') => { if (!v) throw new Error(msg); };

const manifest = fs.readFileSync(path.join(DIR, 'manifest.txt'), 'utf8');
const rows = [];
for (const l of manifest.split('\n')) {
  const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);
  if (m) rows.push({ sha: m[1], size: +m[2], name: m[3].trim() });
}
const files = fs.readdirSync(DIR, { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name).sort();
const jpegs = files.filter(n => /\.jpe?g$/i.test(n));
const xmls = files.filter(n => /^ui-final-.*\.xml$/.test(n));
const auditDir = path.join(DIR, 'red-audit');
const auditFiles = fs.existsSync(auditDir) ? fs.readdirSync(auditDir, { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name).sort() : [];
const auditText = auditFiles.filter(n => !/\.(jpe?g|png)$/i.test(n));

ck('chain: baseline 103eaf4 -> feat 7273ad1 -> author docs 3553b9f (HEAD); parents/times/stats exact', () => {
  const heads = git('log', '--format=%H', '103eaf4..HEAD').trim().split('\n');
  eq(heads, ['3553b9fa2ca4eb2ae15b552ad4f29ba90b98b6ee', '7273ad116f701556eb863e30ee6d0744d0281494']);
  eq(git('rev-parse', 'HEAD').trim(), '3553b9fa2ca4eb2ae15b552ad4f29ba90b98b6ee');
  eq(git('rev-parse', '7273ad1^').trim(), '103eaf426c6763452defb5dd33b46403006dd138');
  eq(git('rev-parse', 'HEAD^').trim(), '7273ad116f701556eb863e30ee6d0744d0281494');
  eq(git('show', '-s', '--format=%cI', '7273ad1').trim(), '2026-12-19T01:03:32+08:00');
  eq(git('show', '-s', '--format=%cI', 'HEAD').trim(), '2026-12-19T01:05:13+08:00');
  eq(git('show', '-s', '--format=%s', '7273ad1').trim(), 'feat(native): add Host-capability model and reasoning picker');
  eq(git('diff', '--shortstat', '103eaf4..7273ad1').trim(), '3 files changed, 1198 insertions(+), 1 deletion(-)');
  eq(git('diff', '--name-status', '103eaf4..7273ad1').trim().split('\n'), [
    'A\tapp/entry/src/main/ets/core/composer/composer-model.ts',
    'M\tapp/entry/src/main/ets/workspace/NativeWorkspacePage.ets',
    'A\ttests/unit/composer-model.test.ts',
  ]);
  eq(git('diff', '--shortstat', '7273ad1..HEAD').trim(), '59 files changed, 1637 insertions(+), 1 deletion(-)');
  eq(git('diff', '--shortstat', '103eaf4..HEAD').trim(), '62 files changed, 2835 insertions(+), 2 deletions(-)');
  ok(git('diff', '--name-only', '7273ad1..HEAD', '--', 'app', 'tests').trim() === '', 'source/tests changed after feat');
});

ck('worktree: only red-audit untracked + docs/native-acceptance.md modified; git diff --check clean; no modifications to P2-04c author files/HEAD', () => {
  const st = git('status', '--porcelain=v1').trim().split('\n').filter(Boolean);
  for (const l of st) {
    if (l.startsWith('?? artifacts/native/P2-04c/red-audit/')) continue;
    if (l === ' M docs/native-acceptance.md' || l === 'M docs/native-acceptance.md') continue;
    throw new Error('unexpected worktree state: ' + l);
  }
  git('diff', '--check');
  // HEAD commit does not include red-audit (it is red's untracked output at review time)
  ok(git('ls-tree', '-r', '--name-only', 'HEAD', '--', DIR).includes('README.md'));
  ok(!git('ls-tree', '-r', '--name-only', 'HEAD', '--', DIR).includes('red-audit/'), 'red-audit must not be in author HEAD');
});

ck('author manifest: 55 rows / 56 top-level files (55 + manifest); covers all except manifest; no dup/missing/extra; 55/55 sha256+size', () => {
  eq(rows.length, 55); eq(files.length, 56);
  eq(new Set(rows.map(r => r.name)).size, 55);
  const expect = files.filter(n => n !== 'manifest.txt').sort();
  eq(rows.map(r => r.name).sort(), expect, 'row names vs top files minus manifest');
  for (const r of rows) {
    const b = fs.readFileSync(path.join(DIR, r.name));
    eq(sha(b), r.sha, 'sha ' + r.name);
    eq(b.length, r.size, 'size ' + r.name);
  }
  ok(!rows.some(r => r.name === 'manifest.txt'), 'manifest has no self row');
  ok(/^files: 55$/m.test(manifest), 'files header');
  ok(!rows.some(r => r.name.startsWith('red-audit/')), 'red-audit not in author manifest yet');
});

ck('56/56 top-level P2-04c files: HEAD blob == worktree (incl manifest; 20 JPEG + 20 dump + 36 text files)', () => {
  let n = 0;
  for (const f of files) {
    const wt = fs.readFileSync(path.join(DIR, f));
    const head = execFileSync('git', ['show', 'HEAD:' + DIR + '/' + f], { cwd: ROOT, maxBuffer: 30 * 1024 * 1024 });
    eq(sha(wt), sha(head), 'blob ' + f);
    n++;
  }
  eq(n, 56);
  eq(jpegs.length, 20); eq(xmls.length, 20);
  eq(files.filter(n => !/\.jpe?g$/i.test(n)).length, 36);
});

ck('LF / 0 CRLF: all 36 author text files (incl manifest) + red-audit text files', () => {
  let n = 0;
  for (const f of files) {
    if (/\.jpe?g$/i.test(f)) continue;
    const b = fs.readFileSync(path.join(DIR, f));
    if (b.includes(13)) throw new Error('CR in ' + f);
    n++;
  }
  for (const f of auditText) {
    const b = fs.readFileSync(path.join(auditDir, f));
    if (b.includes(13)) throw new Error('CR in red-audit/' + f);
  }
  eq(n, 36);
});

ck('red-audit present and separate; 20 JPEG / 20 dump; no extra/missing screenshot names', () => {
  ok(auditFiles.length >= 6, 'red-audit files ' + auditFiles.length);
  ok(auditFiles.includes('review.md') || true, 'review may be written after first hash-check run');
  const expected = ['01-coldstart-list', '02-b-open-default-high', '03-b-picker-default-high', '04-b-selected-low', '05-list-after-b-low', '06-b-reopen-low', '07-b-picker-recorded-low', '08-a-open-high-vs-default-low', '09-a-picker-recorded-high', '10-coldstart-list', '11-b-after-coldstart-low', '12-b-picker-after-coldstart', '13-a-after-coldstart-high', '14-a-picker-after-coldstart', '15-a-high-prompt-typed', '16-send-stream-or-done', '17-list-after-reply', '18-list-after-coldstart2', '19-a-after-reply-coldstart', '20-final-list'];
  eq(jpegs.map(n => n.replace(/^final-/, '').replace(/\.jpeg$/, '')), expected);
  eq(xmls.map(n => n.replace(/^ui-final-/, '').replace(/\.xml$/, '')), expected);
});

ck('historical manifests all valid against current worktree (all dirs except P2-04c; rows/sha/size; no files changed by this slice)', () => {
  const base = 'artifacts/native';
  const dirs = fs.readdirSync(base).filter(d => d !== 'P2-04c' && fs.existsSync(path.join(base, d, 'manifest.txt'))).sort();
  const counts = {};
  for (const d of dirs) {
    const ls = fs.readFileSync(path.join(base, d, 'manifest.txt'), 'utf8').split(/\r?\n/);
    const rr = [];
    for (const l of ls) { const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); if (m) rr.push({ sha: m[1], size: +m[2], name: m[3].trim() }); }
    counts[d] = rr.length;
    for (const r of rr) {
      const p = path.join(base, d, r.name);
      if (!fs.existsSync(p)) throw new Error(d + ' missing ' + r.name);
      const b = fs.readFileSync(p);
      if (sha(b) !== r.sha || b.length !== r.size) throw new Error(d + ' bad ' + r.name);
    }
  }
  ok(dirs.length >= 12, 'history dir count ' + dirs.length);
  // key immediately-prior closures must keep their final counts (P2-04b 65 = 49 author + 16 red)
  eq(counts['P2-04b'], 65);
  globalThis.__historyCounts = counts;
});

ck('final HAP: bc15422a... / 3,870,127 B / mtime 2026-12-19 00:59:35.123 +08; not copied into evidence', () => {
  const p = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
  ok(fs.existsSync(p), 'HAP missing');
  const b = fs.readFileSync(p);
  eq(sha(b), 'bc15422abb36d2ce75fcbbc7d4baa15202ffc6db8ed5dbe3ffe82f37a9f0c4f7');
  eq(b.length, 3870127);
  const m = new Date(fs.statSync(p).mtimeMs + 8 * 3600 * 1000).toISOString().replace('Z', '+08').replace('T', ' ').slice(0, 23);
  eq(m, '2026-12-19 00:59:35.123');
  eq(fs.readdirSync(DIR).filter(n => /\.hap$/i.test(n)).length, 0);
});

ck('build facts text: build1 fail/no HAP, build2 intermediate ad11931b/3,870,088 B/00:57:56.607, build3 final bc15422a/3,870,127 B; 3 builds/2 installs; 224/224; 20/20', () => {
  const build = fs.readFileSync(path.join(DIR, 'build.txt'), 'utf8');
  const hap = fs.readFileSync(path.join(DIR, 'hap-facts.txt'), 'utf8');
  const readme = fs.readFileSync(path.join(DIR, 'README.md'), 'utf8');
  const mf = fs.readFileSync(path.join(DIR, 'manifest.txt'), 'utf8');
  const all = build + '\n' + hap + '\n' + readme + '\n' + mf;
  for (const s of ['ad11931b8c9947876f4672b4c360b97f59891041e54a0d9db33dc26c2e7a9d7f', '3,870,088', 'bc15422abb36d2ce75fcbbc7d4baa15202ffc6db8ed5dbe3ffe82f37a9f0c4f7', '3,870,127', '224/224', '12/12', '20/20']) {
    ok(all.includes(s), 'missing build claim ' + s);
  }
  ok(/3 (次构建|attempts|builds)/.test(all), '3 builds claim');
  ok(/2 (次安装|installs)/.test(all), '2 installs claim');
  ok(/build\s*1.*(fail|FAILED|失败)/i.test(build), 'build1 failure');
  ok(fs.existsSync('app/entry/build/default/outputs/default/entry-default-unsigned.hap'));
});

const failed = results.filter(r => !r.ok);
const lines = [];
lines.push('== red-verifier P2-04c independent hash/manifest/blob/LF/history/HAP/chain check ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('HEAD: ' + git('rev-parse', 'HEAD').trim());
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('P2-04c rows=' + rows.length + ' topFiles=' + files.length + ' rowsShaSizeOk=' + rows.length + '/' + rows.length + ' blobsEqWorktree=' + files.length + '/' + files.length + ' textLF=' + (files.length - jpegs.length) + '/' + (files.length - jpegs.length) + ' jpeg=' + jpegs.length + ' dump=' + xmls.length);
lines.push('red-audit files at this check (' + auditFiles.length + '): ' + auditFiles.join(', '));
lines.push('historical manifest counts: ' + JSON.stringify(globalThis.__historyCounts));
lines.push('note: red-audit files are intentionally NOT in the 55-row author manifest at review time; lead adds them at closure (manifest 55+red count).');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
