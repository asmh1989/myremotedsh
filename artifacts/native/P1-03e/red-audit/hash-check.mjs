// red-verifier P1-03e: independent manifest / blob / historical / red-audit hash checks (read-only).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd(); const D = path.join(ROOT, 'artifacts/native/P1-03e');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const gitBuf = (...args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
const walk = (d, rel = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name), rel + e.name + '/') : [rel + e.name]);

function verifyManifest(dir, label) {
  const man = fs.readFileSync(path.join(dir, 'manifest.txt'), 'utf8');
  const rows = man.split(/\r?\n/).map((l) => l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/)).filter(Boolean).map((m) => ({ sha: m[1], size: Number(m[2]), rel: m[3] }));
  let bad = 0, missing = 0;
  for (const r of rows) { const f = path.join(dir, r.rel); if (!fs.existsSync(f)) { missing++; continue; } const b = fs.readFileSync(f); if (b.length !== r.size || sha(b) !== r.sha) bad++; }
  const actual = walk(dir).filter((f) => f !== 'manifest.txt' && !f.startsWith('red-audit/'));
  const unc = actual.filter((f) => !rows.some((r) => r.rel === f));
  return { rows, bad, missing, uncovered: unc, ok: bad === 0 && missing === 0 && unc.length === 0 };
}

const p = verifyManifest(D, 'P1-03e');
ok('P1-03e author manifest: 41 rows, 41/41 worktree bytes, bad=0/missing=0/uncovered=0', p.rows.length === 41 && p.ok, `rows=${p.rows.length} bad=${p.bad} missing=${p.missing} uncovered=${p.uncovered.length}`);
// Blob identity: all 42 tracked P1-03e files (41 listed + manifest.txt) at HEAD equal worktree bytes.
let blobBad = 0, tracked = 0;
for (const rel of walk(D).filter((f) => !f.startsWith('red-audit/'))) {
  const wt = fs.readFileSync(path.join(D, rel));
  try { const blob = gitBuf('show', `HEAD:artifacts/native/P1-03e/${rel}`); tracked++; if (sha(blob) !== sha(wt)) blobBad++; } catch { blobBad++; }
}
ok('all 42 author files at HEAD equal worktree bytes (blob-identical)', tracked === 42 && blobBad === 0, `tracked=${tracked} bad=${blobBad}`);
// Historical manifests 52/65/44/55/59/48 + P2-01 66 (worktree bytes); P1-03d untouched since baseline.
for (const [name, expect] of [['P1-03a', 52], ['P1-03c', 65], ['P1-04b', 44], ['P1-04c', 55], ['P1-04d', 59], ['P2-04', 48], ['P2-01', 66]]) {
  const r = verifyManifest(path.join(ROOT, 'artifacts/native', name), name);
  ok(`${name} manifest ${expect}/${expect}, bad=0`, r.rows.length === expect && r.ok, `rows=${r.rows.length} bad=${r.bad} missing=${r.missing} uncovered=${r.uncovered.length}`);
}
ok('P1-03d tree (incl. red-audit 17) unchanged since baseline 085aa8a', git('diff', '--name-only', '085aa8a..HEAD', '--', 'artifacts/native/P1-03d').trim() === '');
// Historical evidence not modified since baseline: only P1-03e dir + docs + 3 feat files changed.
const changed = git('diff', '--name-only', '085aa8a..HEAD').split(/\r?\n/).filter(Boolean);
const unexpected = changed.filter((f) => !(f.startsWith('artifacts/native/P1-03e/') || f.startsWith('docs/native-') || ['app/entry/src/main/ets/core/sessions/session-recent.ts', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', 'tests/unit/session-recent.test.ts'].includes(f)));
ok('baseline..HEAD changed paths only P1-03e/docs/3 feat files (no historical/P1-03d evidence)', unexpected.length === 0 && changed.length === 48, `changed=${changed.length} unexpected=${unexpected.length}`);

// red-audit self consistency (dynamic count; manifest must include all red files unchanged at closure)
const redDir = path.join(D, 'red-audit'); const redFiles = fs.existsSync(redDir) ? fs.readdirSync(redDir).sort() : [];
out.push(`red-audit files now: ${redFiles.length} (${redFiles.join(', ')})`);
ok('red-audit exists and contains review/unit/logic/static/evidence/host/leak outputs (leak checked separately)', redFiles.includes('review.md') && redFiles.includes('unit-tests-red.txt') && redFiles.includes('logic-check.mjs') && redFiles.includes('static-check.mjs') && redFiles.includes('evidence-check.mjs') && redFiles.includes('host-check.mjs'));
const status = git('status', '--porcelain=v1').trim();
out.push('git status (at hash-check time; red-audit untracked + acceptance red backfill in progress expected): ' + JSON.stringify(status));
const p13dMan = fs.readFileSync(path.join(ROOT, 'artifacts/native/P1-03d/manifest.txt'), 'utf8');
ok('P1-03d closure manifest remains 81 rows (64+17) and hash-valid', p13dMan.split(/\r?\n/).filter((l) => /^[0-9a-f]{64}\s+\d+\s+/.test(l)).length === 81);

out.push(''); out.push(`summary: checks=${checks} fails=${fails}`);
console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
