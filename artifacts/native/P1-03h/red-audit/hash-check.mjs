// red-verifier P1-03h: independent manifest/worktree/HEAD-blob/history/LF checks.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const ROOT = process.cwd(), D = path.join(ROOT, 'artifacts/native/P1-03h');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
const rowsOf = (mf) => fs.readFileSync(mf, 'utf8').split(/\r?\n/).filter((l) => /^[0-9a-f]{64}\s+\d+\s+\S/.test(l.trim())).map((l) => { const m = l.trim().match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); return { sha: m[1], size: Number(m[2]), name: m[3] }; });
const verifyRows = (dir) => { const mf = path.join(dir, 'manifest.txt'); const rows = rowsOf(mf); let bad = 0, missing = 0; for (const r of rows) { const p = path.join(dir, r.name); if (!fs.existsSync(p)) { missing++; continue; } const b = fs.readFileSync(p); if (sha(b) !== r.sha || b.length !== r.size) bad++; } return { rows, bad, missing, total: fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).length }; };
out.push('== red-verifier P1-03h independent manifest / blob / LF checks ==');
const a = verifyRows(D);
const authorFiles = fs.readdirSync(D, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
ok('author manifest: 25 rows, 26 files on disk (incl manifest), names cover exactly all non-manifest author files (manifest itself excluded), worktree sha/size 25/25, no dups/missing', a.rows.length === 25 && new Set(a.rows.map((r) => r.name)).size === 25 && a.total === 26 && a.bad === 0 && a.missing === 0 && JSON.stringify(a.rows.map((r) => r.name).sort()) === JSON.stringify(authorFiles.filter((n) => n !== 'manifest.txt').sort()), JSON.stringify({ rows: a.rows.length, bad: a.bad, missing: a.missing, disk: a.total }));
const headBlob = (rel) => { try { return sha(execFileSync('git', ['cat-file', 'blob', `HEAD:${rel}`], { cwd: ROOT, encoding: null })); } catch { return null; } };
const blobBad = []; for (const f of authorFiles) { const rel = `artifacts/native/P1-03h/${f}`; const hb = headBlob(rel); if (hb === null || hb !== sha(fs.readFileSync(path.join(D, f)))) blobBad.push(f); }
ok('author 26/26 files (25 rows + manifest) exist at HEAD and HEAD blob sha == worktree sha', blobBad.length === 0, JSON.stringify(blobBad));
const docsUnchanged = ['docs/native-capabilities.md', 'docs/native-workspace.md'];
const docsBad = docsUnchanged.filter((f) => headBlob(f) !== sha(fs.readFileSync(path.join(ROOT, f))));
const accDiff = execFileSync('git', ['diff', '--numstat', '--', 'docs/native-acceptance.md'], { cwd: ROOT, encoding: 'utf8' }).trim();
ok('docs/native-capabilities.md + native-workspace.md unchanged from author HEAD; only docs/native-acceptance.md modified for red backfill; status only red-audit + acceptance edit', docsBad.length === 0 && /^\d+\s+\d+\s+docs\/native-acceptance\.md$/m.test(accDiff) && git('status', '--porcelain=v1').trim().split(/\r?\n/).filter(Boolean).every((l) => l.includes('red-audit') || l.trim().startsWith('M docs/native-acceptance.md')), JSON.stringify({ docsBad, accDiff }));
const textFiles = authorFiles.filter((f) => !f.endsWith('.jpeg'));
const crlf = textFiles.filter((f) => fs.readFileSync(path.join(D, f)).includes(Buffer.from('\r\n')));
ok(`author text files ${textFiles.length}/${authorFiles.length} (JPEG excluded) all LF / 0 CRLF`, crlf.length === 0, JSON.stringify(crlf));
const countAll = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? countAll(path.join(dir, e.name)) : 1), 0);
const hist = ['P1-03a', 'P1-03c', 'P1-03d', 'P1-03e', 'P1-03f', 'P1-03g', 'P1-04b', 'P1-04c', 'P1-04d', 'P2-01', 'P2-04'];
const hres = [];
for (const h of hist) { const dir = path.join(ROOT, 'artifacts/native', h); const v = verifyRows(dir); hres.push({ h, rows: v.rows.length, bad: v.bad, missing: v.missing, files: countAll(dir) }); }
ok('history manifests all worktree-valid (0 bad/0 missing): ' + hist.join('/') + '; P1-03g 43 rows/44 files intact; P1-03f 59 rows', hres.every((r) => r.bad === 0 && r.missing === 0) && hres.find((r) => r.h === 'P1-03g').rows === 43 && hres.find((r) => r.h === 'P1-03f').rows === 59 && hres.find((r) => r.h === 'P1-03g').files === 44, hres.map((r) => `${r.h}:${r.rows}/${r.files}`).join(' '));
// P1-03g historical author manifest ends at 43 and historical closure chain intact; count HEAD blobs of P1-03g 44 all worktree
const gdir = path.join(ROOT, 'artifacts/native/P1-03g'); const gfiles = fs.readdirSync(gdir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name); const gbad = gfiles.filter((f) => { const hb = headBlob(`artifacts/native/P1-03g/${f}`); return hb === null || hb !== sha(fs.readFileSync(path.join(gdir, f))); });
ok('P1-03g 44/44 files HEAD blob == worktree (prior closure untouched)', countAll(gdir) === 44 && gbad.length === 0, JSON.stringify({ disk: countAll(gdir), bad: gbad }));
out.push(''); out.push(`summary: checks=${checks} fails=${fails}`); console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
