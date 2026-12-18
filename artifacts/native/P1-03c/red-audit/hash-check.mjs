// red-verifier P1-03c: read-only commit / HAP / manifest / history-seal audit.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'artifacts/native/P1-03c/red-audit/hash-check.txt');
const D = path.join(ROOT, 'artifacts/native/P1-03c');
const g = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const L = [];
const ok = (label, cond, extra = '') => { L.push((cond ? 'ok   ' : 'FAIL ') + label + (extra ? ' :: ' + extra : '')); if (!cond) process.exitCode = 1; };

const head = g('rev-parse', 'HEAD').trim();
const feat = g('rev-parse', 'HEAD^').trim();
const base = g('rev-parse', 'HEAD^^').trim();
ok('HEAD == 668cd66523a5a65a6bb45ae3e24c9c55832479f7', head === '668cd66523a5a65a6bb45ae3e24c9c55832479f7', head);
ok('feat == 3f5fdbdd08c5dd12b353b9620b9bd8ee8108f47d', feat === '3f5fdbdd08c5dd12b353b9620b9bd8ee8108f47d', feat);
ok('baseline == bd513723750623063ed6cc16f0b5087fe8f5a085', base === 'bd513723750623063ed6cc16f0b5087fe8f5a085', base);
const st = g('status', '--porcelain=v1').trimEnd();
ok('worktree expected only red-audit + acceptance backfill', st === '' || st === '?? artifacts/native/P1-03c/red-audit/' || (st.includes('M docs/native-acceptance.md') && st.includes('?? artifacts/native/P1-03c/red-audit/')), JSON.stringify(st));
ok('git diff --check base..HEAD', g('diff', '--check', base, head).trim() === '');

const featStat = g('diff', '--shortstat', base, feat).trim();
const docsStat = g('diff', '--shortstat', feat, head).trim();
ok('feat 6 files +736/-17', featStat === '6 files changed, 736 insertions(+), 17 deletions(-)', featStat);
ok('docs 68 files +3846/-24', docsStat === '68 files changed, 3846 insertions(+), 24 deletions(-)', docsStat);
const featFiles = g('diff', '--name-status', base, feat).trim().split('\n').sort();
ok('feat exactly 6 expected source/test files', featFiles.length === 6 && featFiles.join('|') === [
  'M\tapp/entry/src/main/ets/core/sessions/session-browser.ts',
  'M\tapp/entry/src/main/ets/core/sessions/session-create.ts',
  'A\tapp/entry/src/main/ets/core/sessions/session-project-tree.ts',
  'M\tapp/entry/src/main/ets/workspace/NativeWorkspacePage.ets',
  'M\ttests/unit/session-create.test.ts',
  'A\ttests/unit/session-project-tree.test.ts',
].sort().join('|'), featFiles.join(' ; '));
ok('docs commit does not touch app/tests', g('diff', '--name-only', feat, head, '--', 'app', 'tests').trim() === '');
ok('HEAD..worktree does not touch app/tests', g('diff', '--name-only', '--', 'app', 'tests').trim() === '');
const numstat = g('diff', '--numstat', base, feat).trim().split('\n');
ok('numstat source matches task (333/232/3/12-2/145-15/11)', numstat.includes('333\t0\tapp/entry/src/main/ets/core/sessions/session-project-tree.ts') && numstat.includes('232\t0\ttests/unit/session-project-tree.test.ts') && numstat.includes('3\t0\tapp/entry/src/main/ets/core/sessions/session-browser.ts') && numstat.includes('12\t2\tapp/entry/src/main/ets/core/sessions/session-create.ts') && numstat.includes('145\t15\tapp/entry/src/main/ets/workspace/NativeWorkspacePage.ets') && numstat.includes('11\t0\ttests/unit/session-create.test.ts'));

const lines = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').split('\n').length - (fs.readFileSync(f, 'utf8').endsWith('\n') ? 1 : 0);
ok('line counts: project-tree 333, test 232, browser 349, create 99, page 4778', lines('app/entry/src/main/ets/core/sessions/session-project-tree.ts') === 333 && lines('tests/unit/session-project-tree.test.ts') === 232 && lines('app/entry/src/main/ets/core/sessions/session-browser.ts') === 349 && lines('app/entry/src/main/ets/core/sessions/session-create.ts') === 99 && lines('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets') === 4778);

const hapPath = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const hb = fs.readFileSync(hapPath);
const hst = fs.statSync(hapPath);
const hapSha = sha(hb);
ok('HAP sha/size/mtime == 737c3006... / 3,439,366 / 21:29:28.857 +08', hapSha === '737c3006ff1adc7f809a24f8b71b0486a687e77b42314bbdc0baf0d75f6621c9' && hb.length === 3439366 && hst.mtime.toISOString() === '2026-12-18T13:29:28.857Z', `${hapSha} ${hb.length} ${hst.mtime.toISOString()}`);

const manifests = [['P1-03a', 52, 16], ['P1-04b', 44, 16], ['P1-04c', 55, 16], ['P1-04d', 59, 16], ['P2-04', 48, 12], ['P2-01', 66, 35], ['P1-03c', 49, 0]];
const manifestRows = {};
for (const [name, cnt, redCnt] of manifests) {
  const dir = path.join(ROOT, 'artifacts/native', name);
  const man = fs.readFileSync(path.join(dir, 'manifest.txt'), 'utf8');
  const rows = man.split(/\r?\n/).map((l) => l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/)).filter(Boolean).map((m) => ({ sha: m[1], size: +m[2], rel: m[3].replace(/\\/g, '/') }));
  let bad = 0; for (const e of rows) { const b = fs.readFileSync(path.join(dir, e.rel)); if (b.length !== e.size || sha(b) !== e.sha) bad++; }
  const red = rows.filter((e) => e.rel.startsWith('red-audit/')).length;
  const walk = (d, rel = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name), rel + e.name + '/') : [rel + e.name]);
  const actual = walk(dir).filter((f) => f !== 'manifest.txt');
  const listed = new Set(rows.map((e) => e.rel));
  const uncovered = actual.filter((f) => !listed.has(f));
  const missing = [...listed].filter((f) => !actual.includes(f));
  const redUncovered = uncovered.filter((f) => f.startsWith('red-audit/')).length;
  const nonRedUncovered = uncovered.length - redUncovered;
  manifestRows[name] = { cnt, rows: rows.length, red, bad, uncovered: uncovered.length, missing: missing.length };
  const allowed = name === 'P1-03c' ? nonRedUncovered === 0 && redUncovered === redUncovered : uncovered.length === 0;
  ok(`${name} manifest ${cnt}/${cnt} bad=0 missing=0 red=${redCnt}${name === 'P1-03c' ? ' (red-audit uncovered pending lead closure)' : ' uncovered=0'}`, rows.length === cnt && red === redCnt && bad === 0 && allowed && missing.length === 0, `rows=${rows.length} red=${red} bad=${bad} unc=${uncovered.length} (red=${redUncovered}) miss=${missing.length}`);
}
const redDir = path.join(D, 'red-audit');
const redFiles = fs.existsSync(redDir) ? fs.readdirSync(redDir).sort() : [];
ok('P1-03c author manifest remains 49/49 (red not yet incorporated; lead expected 49 + red files = 65)', manifestRows['P1-03c'].rows === 49 && redFiles.length > 0, `red files now=${redFiles.length}, expected closure=65`);
ok('P1-03c author files 49 + 18 JPEG + 19 dump', fs.readdirSync(D).filter((f) => /^final-.*\.jpeg$/.test(f)).length === 18 && fs.readdirSync(D).filter((f) => /^ui-\d.*\.txt$/.test(f)).length === 19);

for (const d of ['P1-03a', 'P1-04b', 'P1-04c', 'P1-04d', 'P2-04', 'P2-01']) {
  const n = g('diff', '--name-only', base, head, '--', 'artifacts/native/' + d).trim();
  const files = n ? n.split('\n') : [];
  const bad = files.filter((f) => !/\/(README\.md|leak-scan\.txt|manifest\.txt)$/.test(f));
  ok(`${d} history: only README/leak-scan/manifest changed (0 non-metadata)`, bad.length === 0, `changed=${files.length}`);
}
const pc = g('diff', '--name-only', base, head, '--', 'artifacts/native/P1-03c').trim().split('\n').filter(Boolean);
ok('P1-03c tracked changes only 49 author + 3 docs + history metadata (no P1-03c red at HEAD)', !pc.some((f) => f.includes('/red-audit/')), `tracked changed=${pc.length}`);
const W = fs.readFileSync('docs/native-workspace.md', 'utf8');
ok('P1 three boxes + P2 six boxes remain unchecked', ['P1-03', 'P1-04', 'P1-05'].every((k) => new RegExp('^- \\[ \\] \\*\\*' + k, 'm').test(W)) && (W.match(/^- \[ \] \*\*P2-0/gm) || []).length === 6 && !/^- \[x\] \*\*(P1-0[345]|P2-0)/m.test(W));
ok('no P1/P2 completion declarations for P1-03/04/05 in P1-03c README', /不是 P1-03 完整|P1 三框 `\[ \]`|P1 三框 `\[ \]`、P2 六框/.test(fs.readFileSync('artifacts/native/P1-03c/README.md', 'utf8')));

L.unshift('== red-verifier P1-03c independent hash / manifest / history-seal audit ==');
L.splice(1, 0, 'capturedAt: ' + new Date().toISOString());
L.splice(2, 0, `HEAD=${head} feat=${feat} baseline=${base}`);
L.splice(3, 0, 'status=' + JSON.stringify(st));
L.push('FAIL count=' + L.filter((x) => x.startsWith('FAIL ')).length);
fs.writeFileSync(OUT, L.join('\n') + '\n');
console.log(L.join('\n'));
