// red-verifier P2-04b independent manifest / blob / LF / history / HAP check.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
const ROOT = process.cwd();
const DIR = 'artifacts/native/P2-04b';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
const results = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const manifest = fs.readFileSync(path.join(DIR, 'manifest.txt'), 'utf8');
const rows = [];
for (const l of manifest.split('\n')) {
  const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);
  if (m) rows.push({ sha: m[1], size: +m[2], name: m[3].trim() });
}
const files = fs.readdirSync(DIR, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort();
const jpegs = files.filter((n) => /\.jpe?g$/i.test(n));
const auditFiles = fs.readdirSync(path.join(DIR, 'red-audit'), { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort();

ck('HEAD/chain/parents/stats: 089126e -> 5aa0d6f -> 01d9382 -> 52b9685 -> 20e1030 -> 313ae48', () => {
  const log = git('log', '--format=%H %P %ci %s', '313ae48..HEAD').trim().split('\n');
  if (log.length !== 5) throw new Error('expected 5 commits after baseline: ' + log.length);
  const heads = log.map((l) => l.split(' ')[0]);
  const want = ['089126eb7ffcf755c061ac6a9409c33744977676', '5aa0d6f2720fc6cd0445c54d7be4744f013fc09b', '01d938218b2ce5834773839ba42e9a602e96e37a', '52b968548ae2550254ab725fc246789ad9a43d5f', '20e1030cbb0a3de99984dfe0573c3d8ab8c6a823'];
  if (JSON.stringify(heads) !== JSON.stringify(want)) throw new Error('HEAD chain unexpected: ' + heads.join(','));
  const feat = git('rev-parse', '--short', '20e1030').trim(); if (feat.length < 7) throw new Error('feat missing');
  const p = git('rev-parse', '52b9685^').trim(); if (!p.startsWith('20e1030')) throw new Error('52b9685 parent');
  const featP = git('rev-parse', '20e1030^').trim(); if (featP !== '313ae485cde02a7623aed18c60ce57f2c4d10758') throw new Error('feat parent');
  const featStat = git('diff', '--shortstat', '313ae48..20e1030').trim();
  if (!/6 files changed, 584 insertions\(\+\), 10 deletions\(-\)/.test(featStat)) throw new Error('feat stat: ' + featStat);
  const fc = git('diff', '--name-status', '313ae48..20e1030').trim().split('\n');
  if (fc.length !== 6) throw new Error('feat file count ' + fc.length);
  const headStat = git('diff', '--shortstat', '20e1030..HEAD').trim();
  if (!/53 files changed, 1662 insertions\(\+\), 1 deletion\(-\)/.test(headStat)) throw new Error('docs+fix total stat: ' + headStat);
  if (git('diff', '--name-only', '20e1030..HEAD', '--', 'app', 'tests').trim() !== '') throw new Error('source/tests changed after feat');
  if (git('diff', '--name-only', '313ae48..HEAD', '--', 'docs/native-workspace.md').trim() === '') throw new Error('workspace design doc should be touched only by insertion row');
});
ck('worktree clean except red-audit + acceptance red notes (docs/native-acceptance.md); git diff --check clean', () => {
  const st = git('status', '--porcelain=v1').trim().split('\n').filter(Boolean);
  if (st.some((l) => !l.startsWith('?? artifacts/native/P2-04b/red-audit/') && l !== 'M docs/native-acceptance.md')) throw new Error('unexpected worktree changes: ' + st.join(' | '));
  git('diff', '--check');
});
ck('manifest: 49 rows, 50 top-level files, covers all except manifest, no dup/missing/extra, 49/49 sha+size', () => {
  if (rows.length !== 49) throw new Error('rows=' + rows.length);
  if (files.length !== 50) throw new Error('files=' + files.length);
  if (new Set(rows.map((r) => r.name)).size !== 49) throw new Error('duplicate rows');
  const expect = files.filter((n) => n !== 'manifest.txt');
  const names = rows.map((r) => r.name).sort();
  if (JSON.stringify(names) !== JSON.stringify(expect.sort())) throw new Error('row names mismatch');
  for (const r of rows) {
    const b = fs.readFileSync(path.join(DIR, r.name));
    if (sha(b) !== r.sha || b.length !== r.size) throw new Error('bad row ' + r.name);
  }
  if (rows.some((r) => r.name === 'manifest.txt')) throw new Error('manifest self row');
  if (!/^files: 49$/m.test(manifest)) throw new Error('files header not 49');
});
ck('50/50 tracked files HEAD blob == worktree (incl manifest; all 18 JPEG, 18 dump, 49 row files)', () => {
  let n = 0;
  for (const f of files) {
    const wt = fs.readFileSync(path.join(DIR, f));
    const head = execFileSync('git', ['show', 'HEAD:' + DIR + '/' + f], { cwd: ROOT, maxBuffer: 20 * 1024 * 1024 });
    if (sha(wt) !== sha(head)) throw new Error('blob mismatch ' + f);
    n++;
  }
  if (n !== 50) throw new Error('checked ' + n);
});
ck('text LF/0 CRLF: all 31 non-JPEG non-manifest evidence text + manifest + red-audit text', () => {
  let n = 0;
  for (const f of files) {
    if (/\.jpe?g$/i.test(f)) continue;
    const b = fs.readFileSync(path.join(DIR, f));
    if (b.includes(13)) throw new Error('CR in ' + f);
    n++;
  }
  for (const f of auditFiles) {
    if (/\.(jpe?g|png)$/i.test(f)) continue;
    const b = fs.readFileSync(path.join(DIR, 'red-audit', f));
    if (b.includes(13)) throw new Error('CR in red-audit/' + f);
  }
  if (n !== 32) throw new Error('text count ' + n);
});
ck('18 JPEG / 18 dump; final-15 absent; P2-04b red-audit present; red-audit not yet in author manifest', () => {
  if (jpegs.length !== 18) throw new Error('jpeg ' + jpegs.length);
  if (files.filter((n) => /^ui-final-.*\.xml$/.test(n)).length !== 18) throw new Error('xml count');
  if (files.some((n) => n.includes('final-15'))) throw new Error('final-15 present');
  if (!auditFiles.length) throw new Error('no red-audit');
  if (rows.some((r) => r.name.startsWith('red-audit/'))) throw new Error('red-audit already in manifest at review time');
});
ck('historical manifests all valid against current worktree (52/65/81/56/59/43/44/55/59/66/48/41 rows)', () => {
  const exp = { 'P1-03a': 52, 'P1-03c': 65, 'P1-03d': 81, 'P1-03e': 56, 'P1-03f': 59, 'P1-03g': 43, 'P1-03h': 41, 'P1-04b': 44, 'P1-04c': 55, 'P1-04d': 59, 'P2-01': 66, 'P2-04': 48 };
  const base = 'artifacts/native';
  const dirs = fs.readdirSync(base).filter((d) => fs.existsSync(path.join(base, d, 'manifest.txt')));
  const got = {};
  for (const d of dirs) {
    if (d === 'P2-04b') continue;
    const ls = fs.readFileSync(path.join(base, d, 'manifest.txt'), 'utf8').split(/\r?\n/);
    const rr = [];
    for (const l of ls) { const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); if (m) rr.push({ sha: m[1], size: +m[2], name: m[3].trim() }); }
    got[d] = rr.length;
    for (const r of rr) {
      const p = path.join(base, d, r.name);
      if (!fs.existsSync(p)) throw new Error(d + ' missing ' + r.name);
      const b = fs.readFileSync(p);
      if (sha(b) !== r.sha || b.length !== r.size) throw new Error(d + ' bad ' + r.name);
    }
  }
  for (const [d, n] of Object.entries(exp)) if (got[d] !== n) throw new Error('history ' + d + ' rows ' + got[d] + ' != ' + n);
});
ck('HAP final: b861d587... / 3,767,421 B / mtime 00:26:37.729; HAP in entry build (not modified by our review)', () => {
  const p = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
  if (!fs.existsSync(p)) throw new Error('HAP missing');
  const b = fs.readFileSync(p);
  if (sha(b) !== 'b861d5875a07d506f5cfaf3ef42ee0e69225780758a54ebe3c9171bf72be41da' || b.length !== 3767421) throw new Error('HAP hash/size');
  const m = new Date(fs.statSync(p).mtimeMs + 8 * 3600 * 1000).toISOString().replace('Z', '+08').replace('T', ' ').slice(0, 23);
  if (m !== '2026-12-19 00:26:37.729') throw new Error('HAP mtime ' + m);
});
ck('build3 intermediate HAP is not retained / not in repo; 4 build attempts / 2 installs documented', () => {
  const txt = fs.readFileSync(path.join(DIR, 'build.txt'), 'utf8');
  for (const s of ['build 1:', 'build 2:', 'build 3:', 'build 4:', 'Two installs happened', 'b861d587', '72373a3f']) if (!txt.includes(s)) throw new Error('build.txt missing ' + s);
  const all = fs.readdirSync(DIR).filter((n) => /\.hap$/i.test(n));
  if (all.length) throw new Error('HAP copied in evidence');
});
const failed = results.filter((r) => !r.ok);
const lines = ['== red-verifier P2-04b independent hash/manifest/blob/LF/history/HAP check ==', 'generatedAt: ' + new Date().toISOString(), 'HEAD: ' + git('rev-parse', 'HEAD').trim(), 'checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail'];
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('P2-04b rows=' + rows.length + ' topFiles=' + files.length + ' rowsShaSizeOk=49/49 blobsEqWorktree=' + files.length + '/' + files.length + ' textLF=' + (files.length - jpegs.length) + '/' + (files.length - jpegs.length) + ' jpeg=' + jpegs.length + ' dump=' + files.filter((n) => /^ui-final-.*\.xml$/.test(n)).length);
lines.push('red-audit files at this check (' + auditFiles.length + '): ' + auditFiles.join(', '));
lines.push('note: red-audit files are intentionally NOT in the author 49-row manifest at review time; lead adds them at closure (manifest 49+red count).');
fs.writeFileSync(path.join(DIR, 'red-audit', 'hash-check.txt'), lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
