// red-verifier P1-03f: independent author manifest / HEAD blob / history hash checks.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd(); const D = path.join(ROOT, 'artifacts/native/P1-03f');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const gitBuf = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
const walk = (d, rel = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name), rel + e.name + '/') : [rel + e.name]);
function verifyManifest(dir) {
  const rows = fs.readFileSync(path.join(dir, 'manifest.txt'), 'utf8').split(/\r?\n/).map((l) => l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/)).filter(Boolean).map((m) => ({ sha: m[1], size: +m[2], rel: m[3] }));
  let bad = 0, missing = 0; for (const r of rows) { const f = path.join(dir, r.rel); if (!fs.existsSync(f)) { missing++; continue; } const b = fs.readFileSync(f); if (b.length !== r.size || sha(b) !== r.sha) bad++; }
  const actual = walk(dir).filter((f) => f !== 'manifest.txt' && !f.startsWith('red-audit/'));
  const unc = actual.filter((f) => !rows.some((r) => r.rel === f));
  return { rows, bad, missing, uncovered: unc.length };
}
const m = verifyManifest(D);
ok('P1-03f author manifest: 43 rows, 43/43 worktree sha256/size, bad 0/missing 0/uncovered 0', m.rows.length === 43 && m.bad === 0 && m.missing === 0 && m.uncovered === 0, `rows=${m.rows.length} bad=${m.bad} missing=${m.missing} uncovered=${m.uncovered}`);
const dirAuthor = walk(D).filter((f) => !f.startsWith('red-audit/'));
ok('44 author files in dir (43 listed + manifest.txt); manifest excludes itself', dirAuthor.length === 44 && dirAuthor.includes('manifest.txt') && !m.rows.some((r) => r.rel === 'manifest.txt'));
let tracked = 0, blobBad = [];
for (const rel of dirAuthor) { const wt = fs.readFileSync(path.join(D, rel)); try { const blob = gitBuf('show', `HEAD:artifacts/native/P1-03f/${rel}`); tracked++; if (sha(blob) !== sha(wt)) blobBad.push(rel); } catch { blobBad.push(rel); } }
ok('44 author files at HEAD equal worktree bytes (blob-identical, no CRLF discrepancy)', tracked === 44 && blobBad.length === 0, `tracked=${tracked} bad=${blobBad.length} ${blobBad.join(',')}`);
for (const [name, expect] of [['P1-03a', 52], ['P1-03c', 65], ['P1-04b', 44], ['P1-04c', 55], ['P1-04d', 59], ['P2-04', 48], ['P2-01', 66], ['P1-03e', 56]]) {
  const r = verifyManifest(path.join(ROOT, 'artifacts/native', name));
  ok(`${name} manifest ${expect}/${expect}, bad 0`, r.rows.length === expect && r.bad === 0 && r.missing === 0 && r.uncovered === 0, `rows=${r.rows.length} bad=${r.bad} uncovered=${r.uncovered}`);
}
ok('P1-03e tree (incl. red-audit 15) unchanged since baseline 9d0fcff', git('diff', '--name-only', '9d0fcff..HEAD', '--', 'artifacts/native/P1-03e').trim() === '');
const changed = git('diff', '--name-only', '9d0fcff..HEAD').split(/\r?\n/).filter(Boolean);
const unexpected = changed.filter((f) => !(f.startsWith('artifacts/native/P1-03f/') || f.startsWith('docs/native-') || ['app/entry/src/main/ets/core/sessions/session-recent.ts', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', 'tests/unit/session-recent.test.ts'].includes(f)));
ok('baseline..HEAD changed paths = 50 (43 P1-03f dir + docs 3 + feat 3 +?); unexpected 0', unexpected.length === 0 && changed.length === 50, `changed=${changed.length} unexpected=${unexpected.length}`);
const redDir = path.join(D, 'red-audit'); const redFiles = fs.existsSync(redDir) ? fs.readdirSync(redDir).sort() : [];
out.push(`red-audit files now (${redFiles.length}): ${redFiles.join(', ')}`);
out.push(`expected closure manifest = 43 author + ${redFiles.length} red = ${43 + redFiles.length} entries (manifest.txt itself not a row)`);
out.push('git status (at hash-check time; red-audit untracked + acceptance backfill expected): ' + JSON.stringify(git('status', '--porcelain=v1').trim()));
out.push(''); out.push(`summary: checks=${checks} fails=${fails}`);
console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
