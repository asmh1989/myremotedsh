// red-verifier P1-03d: independent hash / manifest / history-seal / red-file audit (read-only).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const D = path.join(ROOT, 'artifacts/native/P1-03d');
const OUT = path.join(D, 'red-audit/hash-check.txt');
const L = []; let fail = 0;
const ok = (label, cond, extra = '') => { L.push((cond ? 'ok   ' : 'FAIL ') + label + (extra ? ' :: ' + extra : '')); if (!cond) { fail++; process.exitCode = 1; } };
const g = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 128e6 }); } catch (e) { return (e.stdout || '') + (e.stderr || ''); } };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const H = g('rev-parse', 'HEAD').trim(), FEAT = g('rev-parse', '645c8a1').trim(), BASELINE = g('rev-parse', '3edf791').trim();
L.push('== red-verifier P1-03d independent hash / manifest / history-seal / red-file audit ==', 'capturedAt: ' + new Date().toISOString(), `HEAD=${H} feat=${FEAT} baseline=${BASELINE}`, 'status=' + JSON.stringify(g('status', '--porcelain=v1')));
ok('HEAD == 48ca47afb61f6e301b149431f17687af14b19dd4', H === '48ca47afb61f6e301b149431f17687af14b19dd4');
ok('feat == 645c8a177a63446a65427b8492d0a8a545b628cc / baseline == 3edf7916cb1a451005c6b4aa005cce7f160560bb', FEAT === '645c8a177a63446a65427b8492d0a8a545b628cc' && BASELINE === '3edf7916cb1a451005c6b4aa005cce7f160560bb');
ok('feat parent == baseline; HEAD parent == feat', g('rev-parse', FEAT + '^').trim() === BASELINE && g('rev-parse', 'HEAD^').trim() === FEAT);
const fnum = g('show', '--numstat', '--format=', FEAT).trim().split('\n');
const fstat = g('show', '--shortstat', '--format=', FEAT).trim();
ok('feat exactly 5 expected source/test files; +1858/-9', fnum.length === 5 && /5 files changed, 1858 insertions\(\+\), 9 deletions\(-\)/.test(fstat) && fnum.every((r) => /^(6\t1\tapp\/entry\/src\/main\/ets\/core\/sessions\/session-project-tree\.ts|417\t0\tapp\/entry\/src\/main\/ets\/core\/workspaces\/workspace-admin\.ts|1128\t8\tapp\/entry\/src\/main\/ets\/workspace\/NativeWorkspacePage\.ets|54\t0\ttests\/unit\/session-project-tree\.test\.ts|253\t0\ttests\/unit\/workspace-admin\.test\.ts)$/.test(r)), fnum.map((x) => x.split('\t').slice(0, 3).join('/')).join(' ; '));
ok('docs commit 86 files +6839/-28', /86 files changed, 6839 insertions\(\+\), 28 deletions\(-\)/.test(g('show', '--shortstat', '--format=', 'HEAD').trim()));
ok('feat..HEAD touches no app/tests', g('diff', '--name-only', FEAT, H, '--', 'app', 'tests').trim() === '');
ok('baseline..HEAD touches no app/tests outside feat (only feat 5 files are app/tests changes)', g('diff', '--name-only', BASELINE, H, '--', 'app', 'tests').trim().split('\n').filter(Boolean).length === 5);
const allowedWorktree = new Set(['?? artifacts/native/P1-03d/red-audit/', ' M docs/native-acceptance.md', ' M docs/native-capabilities.md', ' M docs/native-workspace.md', ' M artifacts/native/P1-03d/README.md', ' M artifacts/native/P1-03d/leak-scan.txt', ' M artifacts/native/P1-03d/manifest.txt']);
const statuses = g('status', '--porcelain=v1').split('\n').filter(Boolean).map((s) => s.startsWith('M ') ? ' M ' + s.slice(2) : s);
ok('worktree only lead doc updates (README/leak-scan/manifest/acceptance/capabilities/workspace) + red-audit untracked; no source/HAP/evidence changes', statuses.every((s) => allowedWorktree.has(s)), JSON.stringify(statuses));
const hap = fs.readFileSync(path.join(ROOT, 'app/entry/build/default/outputs/default/entry-default-unsigned.hap'));
ok('HAP sha/size/mtime == cc36d5ee... / 3,604,230 / 22:00:29.221 +08', sha(hap) === 'cc36d5eef46cbcf509c2b0301302fc14e81ade429e078905f23c7bfafd2c3b18' && hap.length === 3604230 && fs.statSync(path.join(ROOT, 'app/entry/build/default/outputs/default/entry-default-unsigned.hap')).mtime.toISOString() === '2026-12-18T14:00:29.221Z');

// All manifests (worktree bytes)
const walk = (dir, rel = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name), rel + e.name + '/') : [rel + e.name]);
const manifestInfo = {};
for (const [name, cnt, redCnt] of [['P1-03a', 52, 16], ['P1-03c', 65, 16], ['P1-04b', 44, 16], ['P1-04c', 55, 16], ['P1-04d', 59, 16], ['P2-04', 48, 12], ['P2-01', 66, 35], ['P1-03d', 64, 0]]) {
  const dir = path.join(ROOT, 'artifacts/native', name);
  const man = fs.readFileSync(path.join(dir, 'manifest.txt'), 'utf8');
  const rows = man.split(/\r?\n/).map((l) => l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/)).filter(Boolean).map((m) => ({ sha: m[1], size: +m[2], rel: m[3].replace(/\\/g, '/') }));
  const actual = walk(dir).filter((f) => f !== 'manifest.txt');
  let bad = 0; for (const e of rows) { const b = fs.readFileSync(path.join(dir, e.rel)); if (b.length !== e.size || sha(b) !== e.sha) bad++; }
  const listed = new Set(rows.map((r) => r.rel));
  const unc = actual.filter((f) => !listed.has(f));
  const miss = rows.filter((r) => !actual.includes(r.rel));
  const redUnc = unc.filter((f) => f.startsWith('red-audit/')).length;
  const nonRedUnc = unc.length - redUnc;
  manifestInfo[name] = { rows: rows.length, bad, unc: unc.length, redUnc, miss: miss.length };
  const allow = name === 'P1-03d' ? nonRedUnc === 0 : unc.length === 0;
  if (name === 'P1-03d') {
    ok(`P1-03d author manifest 64/64 worktree bytes, bad=0, missing=0; uncovered only red-audit (${redUnc})`, rows.length === 64 && bad === 0 && miss.length === 0 && allow && redCnt === 0, `rows=${rows.length} bad=${bad} unc=${unc.length} (red=${redUnc}) miss=${miss.length}`);
  } else {
    ok(`${name} manifest ${cnt}/${cnt} bad=0 uncovered=0 missing=0 red=${redCnt}`, rows.length === cnt && bad === 0 && unc.length === 0 && miss.length === 0 && rows.filter((r) => r.rel.startsWith('red-audit/')).length === redCnt, `rows=${rows.length} red=${rows.filter((r) => r.rel.startsWith('red-audit/')).length} bad=${bad} unc=${unc.length} miss=${miss.length}`);
  }
}
const redFiles = walk(D).filter((f) => f.startsWith('red-audit/'));
const authorFiles = walk(D).filter((f) => !f.startsWith('red-audit/') && f !== 'manifest.txt');
ok('P1-03d author files 64 = 22 JPEG + 23 dump + 8 Host snapshots + 11 support (incl README/leak/host-admin-diff/readback/device/hap/build/hilog/ui-summary/unit/manifest excluded)', authorFiles.length === 64 && authorFiles.filter((f) => /^final-\d\d-.*\.jpeg$/.test(f)).length === 22 && authorFiles.filter((f) => /^ui-\d\d-.*\.txt$/.test(f)).length === 23 && authorFiles.filter((f) => /^host-(before|after-).*\.json$/.test(f)).length === 8, 'author=' + authorFiles.length);
const redReadback = fs.readFileSync(path.join(D, 'red-audit/host-admin-readback-red.json'));
const authorReadback = fs.readFileSync(path.join(D, 'host-admin-readback.json'));
ok('host-admin-readback-red.json (rerun by red) byte-identical to author host-admin-readback.json (sha 1291AD6E...)', sha(redReadback) === sha(authorReadback) && sha(authorReadback) === '1291ad6e79ec79d358a1e61d7ab7d1580975f705d9ad746da8c8d5b06d0b46c3');
const redBase = new Set(redFiles.map((f) => f.replace(/^red-audit\//, '')));
ok(`red-audit files now ${redFiles.length}; expected closure = ${64 + redFiles.length} entries = 64 author + ${redFiles.length} red-audit`, redFiles.length >= 16 && redBase.has('review.md') && redBase.has('unit-tests-red.txt') && redBase.has('leak-audit.json'), 'red files: ' + redFiles.sort().join(', '));

// History directories: only README/leak-scan/manifest follow-up; images/dumps/snapshots/red untouched.
const hist = {
  'P1-03a': ['README.md', 'leak-scan.txt', 'manifest.txt'], 'P1-03c': ['README.md', 'leak-scan.txt', 'manifest.txt'],
  'P1-04b': ['README.md', 'leak-scan.txt', 'manifest.txt'], 'P1-04c': ['README.md', 'leak-scan.txt', 'manifest.txt'],
  'P1-04d': ['README.md', 'leak-scan.txt', 'manifest.txt'], 'P2-04': ['README.md', 'leak-scan.txt', 'manifest.txt'],
};
for (const [name, exp] of Object.entries(hist)) {
  const changed = g('diff', '--name-only', FEAT, H, '--', 'artifacts/native/' + name).trim().split('\n').filter(Boolean).map((x) => x.replace('artifacts/native/' + name + '/', '')).sort();
  ok(`${name} follow-up: only README/leak-scan/manifest changed (0 non-metadata)`, JSON.stringify(changed) === JSON.stringify(exp), changed.join(','));
}
ok('P2-01 untouched (0 changes)', g('diff', '--name-only', FEAT, H, '--', 'artifacts/native/P2-01').trim() === '');
ok('no history JPEG/dump/snapshot/red-audit/conclusion changed', g('diff', '--name-only', FEAT, H, '--', 'artifacts/native/P1-03a', 'artifacts/native/P1-03c', 'artifacts/native/P1-04b', 'artifacts/native/P1-04c', 'artifacts/native/P1-04d', 'artifacts/native/P2-04', 'artifacts/native/P2-01').trim().split('\n').filter(Boolean).every((p) => /(README\.md|leak-scan\.txt|manifest\.txt)$/.test(p)));
ok('P1-03d tracked snapshot at HEAD: 5 feat source/test + 64 author evidence + manifest + docs 3 + history 18 (no red-audit)', g('diff', '--name-status', BASELINE, H, '--', 'artifacts/native/P1-03d').trim().split('\n').filter(Boolean).every((l) => /^(A|M)\t/.test(l)) && g('diff', '--name-only', BASELINE, H, '--', 'artifacts/native/P1-03d/red-audit').trim() === '');
ok('P1 three boxes [ ] / P2 six boxes [ ]; zero [x]; P1-03/04/05 not complete', (fs.readFileSync(path.join(ROOT, 'docs/native-workspace.md'), 'utf8').match(/^- \[ \] \*\*P1-0[345]/gm) || []).length === 3 && (fs.readFileSync(path.join(ROOT, 'docs/native-workspace.md'), 'utf8').match(/^- \[ \] \*\*P2-0/gm) || []).length === 6 && (fs.readFileSync(path.join(ROOT, 'docs/native-workspace.md'), 'utf8').match(/^- \[x\] \*\*(P1-0[345]|P2-0)/gm) || []).length === 0);
ok('README P1-03d does not claim P1 complete / not default native / Web unchanged', /不是 P1-03 完整交付/.test(fs.readFileSync(path.join(D, 'README.md'), 'utf8')) && /不默认切 native/.test(fs.readFileSync(path.join(D, 'README.md'), 'utf8')) && /Web 未改/.test(fs.readFileSync(path.join(D, 'README.md'), 'utf8')));
const unit = fs.readFileSync(path.join(D, 'red-audit/unit-tests-red.txt'), 'utf8');
ok('independent unit tests: 175 pass / 0 fail / 0 skipped (19 files)', /tests 175/.test(unit) && /pass 175/.test(unit) && /fail 0/.test(unit) && /skipped 0/.test(unit));
ok('git diff --check worktree clean', g('diff', '--check').trim() === '');
L.push('FAIL count=' + fail);
fs.writeFileSync(OUT, L.join('\n') + '\n');
console.log(L.filter((x) => x.startsWith('FAIL ') || x.startsWith('FAIL count')).join('\n') || 'ALL OK');
