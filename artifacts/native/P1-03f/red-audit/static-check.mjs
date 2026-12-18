// red-verifier P1-03f: independent read-only commit/scope/static/docs checks.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd(); const D = path.join(ROOT, 'artifacts/native/P1-03f');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
const gitBuf = (...args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
const finding = (s) => out.push('DOC-FINDING ' + s);

const head = git('rev-parse', 'HEAD'), feat = git('rev-parse', '826105d'), base = git('rev-parse', '9d0fcff');
ok('HEAD=f267118 -> feat=826105d -> baseline=9d0fcff; commit times 23:17:03 / 23:14:51 +08', head === 'f267118f16ae814b81d2f7a82ec4c01000c259c5' && feat === '826105d05759383d6d32d662acb7a20a0205eaee' && base === '9d0fcff2696c6a434879593de71145323883e956' && git('show', '-s', '--format=%ci', 'HEAD').startsWith('2026-12-18 23:17:03') && git('show', '-s', '--format=%ci', '826105d').startsWith('2026-12-18 23:14:51'));
ok('feat 3 files +116/-1 with expected numstat', git('show', '--shortstat', '--format=', '826105d') === '3 files changed, 116 insertions(+), 1 deletion(-)' && git('diff', '--numstat', '9d0fcff..826105d').trim() === ['36\t0\tapp/entry/src/main/ets/core/sessions/session-recent.ts', '19\t1\tapp/entry/src/main/ets/workspace/NativeWorkspacePage.ets', '61\t0\ttests/unit/session-recent.test.ts'].join('\n'));
ok('docs/evidence 47 files +3273/-1', git('show', '--shortstat', '--format=', 'HEAD') === '47 files changed, 3273 insertions(+), 1 deletion(-)');
const docNames = git('diff', '--name-only', '826105d..HEAD').split(/\r?\n/).filter(Boolean);
ok('docs commit = 44 P1-03f files + 3 docs', docNames.length === 47 && docNames.filter((f) => f.startsWith('artifacts/native/P1-03f/')).length === 44 && ['docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md'].every((f) => docNames.includes(f)));
ok('closure scope: no source/tests/HAP/web/history changed after feat', git('diff', '--name-only', '826105d..HEAD', '--', 'app', 'tests', 'web', 'artifacts/native/P1-03e', 'artifacts/native/P1-03d', 'artifacts/native/P1-03a', 'artifacts/native/P1-03c', 'artifacts/native/P1-04b', 'artifacts/native/P1-04c', 'artifacts/native/P1-04d', 'artifacts/native/P2-04', 'artifacts/native/P2-01').trim() === '');
ok('baseline..HEAD = feat 3 + docs 47 = 50 paths; app/tests only 3 expected feat paths', (() => { const f = git('diff', '--name-only', '9d0fcff..HEAD').split(/\r?\n/).filter(Boolean); const a = f.filter((x) => x.startsWith('app/') || x.startsWith('tests/')); return f.length === 50 && a.length === 3 && a.includes('app/entry/src/main/ets/core/sessions/session-recent.ts') && a.includes('app/entry/src/main/ets/workspace/NativeWorkspacePage.ets') && a.includes('tests/unit/session-recent.test.ts'); })());
const st = git('status', '--porcelain=v1');
ok('tracked worktree clean; only red-audit untracked expected during red write', st === '?? artifacts/native/P1-03f/red-audit/' || st === '', JSON.stringify(st));
ok('git diff --check clean', (() => { try { execFileSync('git', ['diff', '--check'], { cwd: ROOT, stdio: 'pipe' }); return true; } catch { return false; } })());

// HAP current state
const H = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
const hb = fs.readFileSync(path.join(ROOT, H)); const stt = fs.statSync(path.join(ROOT, H));
ok('current HAP = ce05d6e7... / 3,669,608 B / mtime 23:13:28.451 +08', sha(hb) === 'ce05d6e70f89cdcb36933ac8bba27d49c63f0d7ccbf17e882eb8af16221cf641' && hb.length === 3669608 && new Date(stt.mtimeMs + 8 * 3600e3).toISOString().slice(0, 23) === '2026-12-18T23:13:28.451', `${sha(hb).slice(0, 12)} ${hb.length} ${new Date(stt.mtimeMs + 8 * 3600e3).toISOString()}`);
ok('updateTime 1797606813851 = 23:13:33.851 +08', new Date(1797606813851 + 8 * 3600e3).toISOString().slice(0, 23) === '2026-12-18T23:13:33.851');
ok('HAP not tracked/changed in feat/docs scope (scope checks above); old HAP is P1-03e hash in hap-facts', fs.readFileSync(path.join(D, 'hap-facts.txt'), 'utf8').includes('3caa97a863100c11cd592b9cf408135c3369ddb66a503e16f58a648d3993d443') && fs.readFileSync(path.join(D, 'hap-facts.txt'), 'utf8').includes('3,666,636 B'));

// boxes / limits / native / web
const ws = fs.readFileSync(path.join(ROOT, 'docs/native-workspace.md'), 'utf8');
ok('P1 three boxes [ ] and P2 six boxes [ ] with no [x]', (ws.match(/^- \[ \] \*\*P1-0[345]/gm) || []).length === 3 && (ws.match(/^- \[ \] \*\*P2-0/gm) || []).length === 6 && !/^- \[x\] \*\*(P1-0[345]|P2-0)/m.test(ws));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const rdm = read('artifacts/native/P1-03f/README.md'), acc = read('docs/native-acceptance.md'), cap = read('docs/native-capabilities.md'), dev = read('artifacts/native/P1-03f/device-facts.txt'), uis = read('artifacts/native/P1-03f/ui-evidence-summary.txt');
ok('README/acceptance state slice-only only, not full P1-05, MF-1 unfixed, no default native, Web unchanged', [/非 P1-05 完整|不是 P1-05 完整/.test(rdm), /P1-03d MF-1.*仍未修/.test(rdm), /不默认 native/.test(rdm), /Web 未改/.test(rdm), /不是 P1-05 完整/.test(acc), /P1-03d MF-1.*仍未修/.test(acc), /不默认 native/.test(acc), /Web 未改/.test(acc)].every(Boolean));
ok('author manifest header says 43 author + 0 red; manifest 43 rows; 44 P1-03f files incl manifest', /43 author files \+ 0 red-audit files = 43 entries/.test(read('artifacts/native/P1-03f/manifest.txt')) && /^files: 43$/m.test(read('artifacts/native/P1-03f/manifest.txt')) && fs.readdirSync(D).filter((n) => n !== 'red-audit').length === 44);
ok('README/acceptance mention 15 JPEG / 15 dump, 192/192, 2 rename writes, projectionsAsOfSeq 3->5, pre-fix-06 vs final-07', /15 张|15 JPEG/.test(rdm) && /15 份可读 dump|15 dump/.test(rdm) && /192\/192/.test(rdm) && /projectionsAsOfSeq/.test(rdm) && /pre-fix-06/.test(rdm) && /final-07/.test(rdm) && /192\/192/.test(acc) && /projectionsAsOfSeq/.test(acc));
ok('acceptance §4Q author state still待 red, red backfill not yet present; §4Q.6 not written by red', /### 4Q\.5 red 独立复核（待做）/.test(acc) && /### 4Q\.6 lead 收口 \/ 终稿（待做）/.test(acc));

// explicit doc findings
if (/证据清单 `manifest\.txt`：作者 41 项/.test(rdm)) finding('README §9 line 89 says "作者 41 项"; actual author manifest is 43 rows (43 entries, 44 files incl manifest; 43 author + 0 red). Stale copied count from P1-03e; final record should change to 43 and refresh the manifest hash.');
if (/结果回填 §4Q\.5\/§4Q\.6 与本节/.test(rdm)) finding('README §7 line 72 says red will fill §4Q.5/§4Q.6; task-32 scope writes only §4Q.5 (red backfill), lead writes §4Q.6. Wording-only, not evidence.');
if (!/raw.*RPC|RPC.*raw|原始.*RPC|无原始 RPC|mux.*帧|帧日志/.test(rdm + '\n' + dev)) finding('P1-03f README §6/device-facts do not explicitly restate the inherited evidence limit that no raw RPC/mux or raw uitest JSON is committed (only converted dumps; README §2 mentions raw dump not committed and §4 raw build/test logs in %TEMP%); write ledger relies on host before/after + banners seq 4/5 + projectionsAsOfSeq 3→5. Recommend final closure disclose; not an evidence defect.');
out.push(''); out.push(`summary: checks=${checks} fails=${fails}; docFindings=${out.filter((l) => l.startsWith('DOC-FINDING')).length}`);
console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
