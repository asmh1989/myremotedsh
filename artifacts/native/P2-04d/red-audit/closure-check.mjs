// red-verifier P2-04d lead-closure final lightweight read-only check (HEAD bd44dca; preserves existing 15 red files).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const DIR = 'artifacts/native/P2-04d';
const OUT = path.join(DIR, 'red-audit/closure-check.txt');
const BASE = '5091f3a1dc41763dcbaf3c207adf802343cfdc73';
const FEAT = 'e4cff2c799e7b6c33c642deeb3f30a2660606338';
const AUTHOR = '437a89de17eba3b346b9b93c80de19fb56aaf516';
const FIX = 'f07326c12a0d11f85cb57e653ab410be2caaece0';
const HEAD = 'bd44dca737d3e5bbde4cc7b9dbc4bbe8803fef24';
const HAP_SHA = '350adccb518e409e44d3dc85c96e130b7358872f40d84fba8c2931b7dd847950';
const HAP_SIZE = 3969243;
const HAP_MTIME = '2026-12-19 01:40:30.811';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 40 * 1024 * 1024 });
const read = (p) => fs.readFileSync(p, 'utf8');
const results = [];
const findings = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, m = 'assertion') => { if (!v) throw new Error(m); };
function jpegDims(b) { let i = 2; while (i < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; i += 2; if (m >= 0xd8 && m <= 0xd9) continue; const len = b.readUInt16BE(i); if ([0xc0, 0xc1, 0xc2, 0xc3].includes(m)) return { h: b.readUInt16BE(i + 3), w: b.readUInt16BE(i + 5) }; i += len; } return null; }
const mf = read(path.join(DIR, 'manifest.txt'));
const rows = [];
for (const l of mf.split('\n')) { const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); if (m) rows.push({ sha: m[1], size: +m[2], name: m[3].trim() }); }
const headFiles = git('ls-tree', '-r', '--name-only', 'HEAD', DIR).trim().split('\n').map(p => p.slice(DIR.length + 1)).filter(Boolean).sort();
const redDir = path.join(DIR, 'red-audit');
const redFirst = ['checks.mjs', 'checks.txt', 'composer-preset-focused-red.txt', 'leak-audit.cjs', 'leak-audit.json', 'leak-audit.txt', 'logic-check.mjs', 'logic-check.txt', 'review.md', 'unit-tests-red.txt'];
const redRecheck = ['recheck-leak.cjs', 'recheck-leak.json', 'recheck-leak.txt', 'recheck.mjs', 'recheck.txt'];
const redAll = [...redFirst, ...redRecheck].sort();
const jpegs = headFiles.filter(n => /^final-.*\.jpeg$/.test(n));
const xmls = headFiles.filter(n => /^ui-final-.*\.xml$/.test(n));

ck('chain/HEAD: bd44dca 2026-12-19 01:58:56 +08 parent f07326c; closure 11 files +609/-25 = 6 modified (README, leak-scan.txt, manifest, acceptance, caps, workspace) + 5 red recheck added; NO app/tests/HAP/jpeg/xml changes; ancestry 5091f3a→e4cff2c→437a89d→f07326c→bd44dca; HAP unchanged', () => {
  eq(git('rev-parse', 'HEAD').trim(), HEAD);
  eq(git('rev-parse', 'HEAD^').trim(), FIX);
  eq(git('rev-parse', 'HEAD^^').trim(), AUTHOR);
  eq(git('rev-parse', 'HEAD^^^').trim(), FEAT);
  eq(git('rev-parse', 'HEAD^^^^').trim(), BASE);
  eq(git('show', '-s', '--format=%cI', 'HEAD').trim(), '2026-12-19T01:58:56+08:00');
  eq(git('show', '-s', '--format=%cI', 'f07326c').trim(), '2026-12-19T01:55:09+08:00');
  eq(git('show', '-s', '--format=%cI', '437a89d').trim(), '2026-12-19T01:46:26+08:00');
  eq(git('show', '-s', '--format=%cI', 'e4cff2c').trim(), '2026-12-19T01:45:31+08:00');
  eq(git('diff', '--shortstat', FIX + '..HEAD').trim(), '11 files changed, 609 insertions(+), 25 deletions(-)');
  const expected = [
    'M\t' + DIR + '/README.md', 'M\t' + DIR + '/leak-scan.txt', 'M\t' + DIR + '/manifest.txt', 'M\tdocs/native-acceptance.md', 'M\tdocs/native-capabilities.md', 'M\tdocs/native-workspace.md',
    ...redRecheck.map(n => 'A\t' + DIR + '/red-audit/' + n),
  ].sort();
  const actual = git('diff', '--name-status', FIX + '..HEAD').trim().split('\n').map(l => { const [s, ...n] = l.split('\t'); return s + '\t' + n.join('\t'); }).sort();
  eq(actual, expected, 'closure commit paths');
  eq(git('diff', '--name-only', FIX + '..HEAD', '--', 'app', 'tests').trim(), '', 'app/tests changed');
  eq(git('diff', '--name-only', FIX + '..HEAD', '--', '*.jpeg', '*.xml', '*.ets', '*.ts').trim(), '', 'jpeg/xml/ets/ts changed');
  eq(git('diff', '--name-only', BASE + '..HEAD', '--', 'artifacts/native/P2-04c', 'artifacts/native/P2-04b', 'artifacts/native/P2-04a', 'artifacts/native/P1-04d').trim(), '', 'history changed');
  eq(git('diff', '--shortstat', BASE + '..' + FEAT).trim(), '3 files changed, 1176 insertions(+), 1 deletion(-)');
  eq(git('diff', '--shortstat', FEAT + '..' + AUTHOR).trim(), '70 files changed, 4391 insertions(+)');
  eq(git('diff', '--shortstat', AUTHOR + '..' + FIX).trim(), '25 files changed, 1249 insertions(+), 106 deletions(-)');
  const hp = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap'; const hb = fs.readFileSync(hp);
  eq(sha(hb), HAP_SHA); eq(hb.length, HAP_SIZE);
  const mt = new Date(fs.statSync(hp).mtimeMs + 8 * 3600 * 1000).toISOString().replace('Z', '+08').replace('T', ' ').slice(0, 23);
  eq(mt, HAP_MTIME);
});

ck('manifest: 81 rows / 82 files = 66 author + 15 red + manifest; 81/81 sha+size; 82/82 HEAD blob==worktree; 82/82 files present; no dup/missing; 61 text LF/0 CR; 21 JPEG/21 XML, 17 unique each, 4 expected pairs, all 1320x2232; red 15 = first-round 10 unchanged from f07326c + recheck 5 added unchanged', () => {
  eq(rows.length, 81); eq(headFiles.length, 82); eq(new Set(rows.map(r => r.name)).size, 81);
  eq(rows.map(r => r.name).sort(), headFiles.filter(n => n !== 'manifest.txt').sort());
  ok(/evidence files: 81\b/.test(mf) && /manifest total with itself 82 files/.test(mf), 'manifest header counts');
  for (const r of rows) {
    const b = fs.readFileSync(path.join(DIR, r.name)); eq(sha(b), r.sha, 'sha ' + r.name); eq(b.length, r.size, 'size ' + r.name);
    const hb = execFileSync('git', ['show', 'HEAD:' + DIR + '/' + r.name], { cwd: ROOT, maxBuffer: 30 * 1024 * 1024 }); eq(sha(hb), r.sha, 'HEAD blob ' + r.name);
  }
  for (const n of headFiles) { const wt = fs.readFileSync(path.join(DIR, n)); const hb = execFileSync('git', ['show', 'HEAD:' + DIR + '/' + n], { cwd: ROOT, maxBuffer: 30 * 1024 * 1024 }); eq(sha(wt), sha(hb), 'HEAD==worktree ' + n); }
  const headRed = git('ls-tree', '-r', '--name-only', 'HEAD', DIR + '/red-audit').trim().split('\n').map(x => x.slice((DIR + '/red-audit/').length)).sort();
  eq(headRed, redAll, 'HEAD red-audit 15');
  const wtRed = fs.readdirSync(redDir).filter(n => fs.statSync(path.join(redDir, n)).isFile()).sort();
  eq(wtRed.filter(n => !n.startsWith('closure-check.')), redAll, 'worktree prior red 15');
  for (const n of redAll) ok(rows.some(r => r.name === 'red-audit/' + n), 'red in manifest ' + n);
  for (const n of redFirst) { const hb = execFileSync('git', ['show', 'f07326c:' + DIR + '/red-audit/' + n], { cwd: ROOT, maxBuffer: 30 * 1024 * 1024 }); eq(sha(fs.readFileSync(path.join(redDir, n))), sha(hb), 'first-round unchanged ' + n); }
  for (const n of redRecheck) { ok(!git('ls-tree', '-r', '--name-only', 'f07326c', DIR + '/red-audit/' + n).trim(), 'new recheck existed in parent ' + n); eq(sha(fs.readFileSync(path.join(redDir, n))), sha(execFileSync('git', ['show', 'HEAD:' + DIR + '/red-audit/' + n], { cwd: ROOT, maxBuffer: 30 * 1024 * 1024 })), 'recheck == HEAD ' + n); }
  const textFiles = headFiles.filter(n => !/\.jpe?g$/i.test(n)); eq(textFiles.length, 61);
  for (const n of textFiles) { const b = execFileSync('git', ['show', 'HEAD:' + DIR + '/' + n], { cwd: ROOT, maxBuffer: 30 * 1024 * 1024 }); if (b.includes(13)) throw new Error('CR in ' + n); }
  eq(jpegs.length, 21); eq(xmls.length, 21);
  const jh = jpegs.map(n => sha(fs.readFileSync(path.join(DIR, n)))); const xh = xmls.map(n => sha(fs.readFileSync(path.join(DIR, n))));
  eq(new Set(jh).size, 17); eq(new Set(xh).size, 17);
  const pairs = [['final-09-a-open-locked.jpeg', 'final-12-a-after-back-closed.jpeg'], ['final-10-a-picker-locked.jpeg', 'final-11-a-locked-click-nochange.jpeg'], ['final-14-b-after-coldstart.jpeg', 'final-16-b-after-back-closed.jpeg'], ['final-18-a-after-coldstart.jpeg', 'final-20-a-after-scrim-close.jpeg']];
  for (const [a, b] of pairs) eq(sha(fs.readFileSync(path.join(DIR, a))), sha(fs.readFileSync(path.join(DIR, b))), 'pair ' + a);
  for (const n of jpegs) eq(jpegDims(fs.readFileSync(path.join(DIR, n))), { h: 2232, w: 1320 }, 'dims ' + n);
  ok(/LEAD CLOSURE state 2026-12-19 01:58 \+08/.test(mf) && /red closure check PENDING/.test(mf), 'manifest closure state');
});

ck('docs closure: anchor matches §4V heading; P2 row status/tail says red recheck 01:57 pass + lead closure + pending closure check/final record; top closure note, §4V.4 lead closure, §4V.5 lead closure + 终稿 PENDING, ledger 01:58; README/caps §23/workspace closure; no stale red 定向重核 PENDING; boxes/P2/P1-05 [ ]; design line unchanged; R-L1/F-3/leak-formula caveats preserved; no overclaim', () => {
  const acc = read('docs/native-acceptance.md'), caps = read('docs/native-capabilities.md'), ws = read('docs/native-workspace.md'), rt = read(path.join(DIR, 'README.md'));
  const acc4v = acc.slice(acc.indexOf('## 4V.'), acc.indexOf('\n## 8. 更新记录'));
  const heading = acc.split('\n').find(l => l.startsWith('## 4V.')); const row = acc.split('\n').find(l => l.startsWith('| P2-04d |'));
  ok(heading && row, 'heading/row'); const m = row.match(/\]\(#([^)]+)\)/); ok(m, 'anchor');
  const slug = (s) => s.replace(/^##\s+/, '').trim().toLowerCase().replace(/\s/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '');
  eq(m[1], slug(heading), 'P2-04d anchor slug');
  ok(heading.includes('lead 收口本提交（closure') && heading.includes('red closure check/final record PENDING'), 'heading closure state');
  ok(row.includes('lead 收口本提交（closure') && row.includes('red closure check/final record PENDING'), 'P2 row closure state');
  ok(acc.includes('> **P2-04d lead 收口（本提交；closure') && acc.includes('> **P2-04d lead 收口（本提交；closure'), 'top closure note');
  ok(/lead 收口（本提交；closure/.test(acc4v) && /§4V\.4/.test(acc), '4V.4 closure');
  const v5 = acc.slice(acc.indexOf('### 4V.5'), acc.indexOf('\n## 8. 更新记录'));
  ok(v5.includes('lead 收口（本提交；closure') && v5.includes('终稿记录（PENDING）') && v5.includes('red closure check'), '4V.5 lead closure + final pending');
  ok(acc.includes('| 2026-12-19 01:58 +08 | **P2-04d lead 收口'), 'ledger 01:58 closure row');
  ok(/lead 收口（本提交；closure/.test(rt) && /red closure check/.test(rt) && /final record PENDING/.test(rt), 'README closure state');
  ok(/lead 收口（本提交；closure/.test(caps) && /red closure check/.test(caps) && /final record PENDING/.test(caps), 'caps closure state');
  ok(ws.split('\n').some(l => l.includes('P2-04d') && /lead 收口|closure/.test(l) && /red closure check|final record PENDING/.test(l)), 'workspace closure state');
  for (const [f, t] of [['README.md', rt], ['docs/native-acceptance.md', acc], ['docs/native-capabilities.md', caps], ['docs/native-workspace.md', ws]]) { const bad = t.split('\n').filter(l => l.includes('red 定向重核 PENDING') && !/已修|作者修正|首轮|作者 fix|fix/.test(l)); eq(bad, [], f + ' stale recheck PENDING outside historical author-fix notes'); }
  for (const [f, t] of [['README.md', rt], ['docs/native-acceptance.md', acc], ['docs/native-capabilities.md', caps], ['docs/native-workspace.md', ws]]) { const bad = t.split('\n').filter(l => l.includes('red 定向重核 PENDING') && /lead 收口（本提交；closure|red closure check|2026-12-19 01:58/.test(l)); eq(bad, [], f + ' stale pending in closure note'); }
  ok(acc.includes('red 重核 01:57 通过（有保留，仅切片）') || acc4v.includes('red 定向重核（2026-12-19 01:57 +08') || row.includes('red 重核 01:57 通过（有保留，仅切片）'), 'recheck pass in docs');
  eq(ws.split('\n').find(l => l.includes('**安全和存储**')), git('show', BASE + ':docs/native-workspace.md').split('\n').find(l => l.includes('**安全和存储**')), 'design rule changed');
  const wl = ws.split('\n'); eq(wl.filter(l => /^- \[ \] \*\*P1-0[1-5]/.test(l)).length, 5); eq(wl.filter(l => /^- \[ \] \*\*P2-0[1-6]/.test(l)).length, 6); ok(!wl.some(l => /^- \[x\] \*\*(P1-0[1-5]|P2-0[1-6])/.test(l)), 'box checked');
  ok(acc4v.includes('P2 六框/P1-05 框') && acc4v.includes('`[ ]`'), 'acceptance boxes'); ok(rt.includes('P2 六框') && rt.includes('P1-05 框') && rt.includes('`[ ]`'), 'README boxes');
  ok(/R-L1/.test(acc4v) && /D-L1/.test(acc4v) && /D-L10/.test(acc4v) && /R-L1/.test(rt), 'R-L1/D-L retained');
  ok(/unique==screens|uniqueAccepted|预期重复/.test(acc4v) && /1797615732150/.test(acc4v), 'leak-formula/F-3 caveats retained in acceptance history');
  ok(/不是 P2-04 完整/.test(rt) && /不计完成/.test(rt) && /不计完成/.test(acc4v) && /不默认 native/.test(acc4v) && /Web 未改/.test(acc4v), 'scope/non-completion');
  ok(acc.includes('MF-1 关闭') && acc.includes('F-2/F-3 关闭') && /无剩余 must-fix/.test(acc) && /R-L1 low 保留/.test(acc), 'verdict/caveats');
});

ck('leak/hygiene: author leak-scan.txt = 26 text / 0 high-risk / 1 baseline; red recheck-leak.json pass=true/newPath=0/known-secret=0/screenshot 0-0; home-stat still sanitized (0 raw dash path; 24 %ENC_CWD% per file); closure docs/manifest have no raw session cwd path; red 15 files are prior hashes unchanged', () => {
  const ls = read(path.join(DIR, 'leak-scan.txt'));
  ok(/26 text|text files scanned: 26/.test(ls) && /high-risk literal hits: 0/.test(ls) && /pre-existing baseline hits.*1/.test(ls), 'author leak scan closure counts');
  const j = JSON.parse(read(path.join(redDir, 'recheck-leak.json')));
  eq([j.pass, j.newPathMatches, j.knownSecretHits, j.screenshotSecretHits, j.screenshotPathHits, j.p2UniqueScreenshots, j.duplicateP2Groups], [true, 0, 0, 0, 0, 17, 4]);
  const hb = JSON.parse(read(path.join(DIR, 'home-stat-before.json'))), ha = JSON.parse(read(path.join(DIR, 'home-stat-after.json')));
  for (const h of [hb, ha]) { const ks = Object.keys(h); eq(ks.length, 57); eq(ks.filter(k => k.startsWith('sessions/--%ENC_CWD%--/')).length, 24); eq(ks.filter(k => /^sessions\/--(?!%ENC_CWD%--)/.test(k)).length, 0); }
  const rawRe = /sessions\/--(?!%ENC_CWD%--|\.\.\.--)/;
  for (const f of ['README.md', 'leak-scan.txt', 'manifest.txt', 'home-stat-before.json', 'home-stat-after.json', 'home-stat-diff.txt']) ok(!rawRe.test(read(path.join(DIR, f))), 'raw session path in ' + f);
  for (const f of ['docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md']) ok(!rawRe.test(read(f)), 'raw session path in ' + f);
});

const failed = results.filter(r => !r.ok);
const lines = [];
lines.push('== red-verifier P2-04d lead-closure final lightweight read-only check ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('HEAD: ' + HEAD + ' (2026-12-19T01:58:56+08:00); parent: ' + FIX + '; feat: ' + FEAT + '; baseline: ' + BASE);
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('findings: ' + findings.length);
lines.push('closure manifest: 81 rows / 82 files = 66 author + 15 red + manifest; red-audit 15 (first-round 10 unchanged + recheck 5).');
lines.push('red closure-check additions (not in closure manifest yet): closure-check.mjs, closure-check.txt -> red-audit 17; expected final manifest: 83 rows / 84 files = 66 author + 17 red + manifest (if final record adds no further files).');
lines.push('note: closure SHA/stat not yet backfilled in docs (seen as "本提交/closure SHA/stat 见 git log"); backfill is allowed in final record; closure time 01:58 matches commit 01:58:56 +08; no doc-only D-1 timing mismatch found at this HEAD.');
lines.push('note: leak: closure adds only docs/manifest + 5 existing recheck files; author leak-scan closure = 26 text / 0 high-risk / 1 baseline; red recheck-leak.json remains pass=true/newPath=0/known-secret 0/screenshot 0/0; home-stat remains sanitized. (Existing recheck-leak outputs were not re-run/overwritten; no raw user path values printed.)');
lines.push('note: this closure-check ran before red acceptance closure notes were added; red notes only supplement docs and will be recomputed in final record. No commit/build/device/Host performed by red.');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
