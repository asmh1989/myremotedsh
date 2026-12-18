// red-verifier P2-04d targeted RECHECK after author fix f07326c (read-only; preserves first-round files).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const DIR = 'artifacts/native/P2-04d';
const OUT = path.join(DIR, 'red-audit/recheck.txt');
const BASE = '5091f3a1dc41763dcbaf3c207adf802343cfdc73';
const FEAT = 'e4cff2c799e7b6c33c642deeb3f30a2660606338';
const PARENT = '437a89de17eba3b346b9b93c80de19fb56aaf516';
const HEAD = 'f07326c12a0d11f85cb57e653ab410be2caaece0';
const HAP_SHA = '350adccb518e409e44d3dc85c96e130b7358872f40d84fba8c2931b7dd847950';
const HAP_SIZE = 3969243;
const HAP_MTIME = '2026-12-19 01:40:30.811';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 40 * 1024 * 1024 });
const read = (p) => fs.readFileSync(p, 'utf8');
const results = [];
const findings = [];
const notes = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const eq = (a, b, msg = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, msg = 'assertion') => { if (!v) throw new Error(msg); };
function jpegDims(b) { let i = 2; while (i < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; i += 2; if (m >= 0xd8 && m <= 0xd9) continue; const len = b.readUInt16BE(i); if ([0xc0, 0xc1, 0xc2, 0xc3].includes(m)) return { h: b.readUInt16BE(i + 3), w: b.readUInt16BE(i + 5) }; i += len; } return null; }
const mf = read(path.join(DIR, 'manifest.txt'));
const rows = [];
for (const l of mf.split('\n')) { const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); if (m) rows.push({ sha: m[1], size: +m[2], name: m[3].trim() }); }
const headFiles = git('ls-tree', '-r', '--name-only', 'HEAD', DIR).trim().split('\n').map(p => p.slice(DIR.length + 1)).filter(Boolean).sort();
const workRootFiles = fs.readdirSync(DIR, { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name);
const redDir = path.join(DIR, 'red-audit');
const redWork = fs.readdirSync(redDir).filter(n => fs.statSync(path.join(redDir, n)).isFile()).sort();
const firstRoundNames = ['checks.mjs', 'checks.txt', 'composer-preset-focused-red.txt', 'leak-audit.cjs', 'leak-audit.json', 'leak-audit.txt', 'logic-check.mjs', 'logic-check.txt', 'review.md', 'unit-tests-red.txt'];
const jpegs = headFiles.filter(n => /^final-.*\.jpeg$/.test(n));
const xmls = headFiles.filter(n => /^ui-final-.*\.xml$/.test(n));

ck('chain/HEAD: HEAD f07326c (2026-12-19 01:55:09 +08) parent 437a89d; fix 25 files +1249/-106; 12 author evidence+manifest, 3 docs, 10 red-audit added; NO app/tests/HAP/jpeg/xml changes; HAP 350adccb…/3,969,243 B/01:40:30.811', () => {
  eq(git('rev-parse', 'HEAD').trim(), HEAD);
  eq(git('rev-parse', 'HEAD^').trim(), PARENT);
  eq(git('rev-parse', 'e4cff2c^').trim(), BASE);
  eq(git('show', '-s', '--format=%cI', 'HEAD').trim(), '2026-12-19T01:55:09+08:00');
  eq(git('show', '-s', '--format=%cI', '437a89d').trim(), '2026-12-19T01:46:26+08:00');
  eq(git('show', '-s', '--format=%cI', 'e4cff2c').trim(), '2026-12-19T01:45:31+08:00');
  eq(git('diff', '--shortstat', PARENT + '..HEAD').trim(), '25 files changed, 1249 insertions(+), 106 deletions(-)');
  const ns = git('diff', '--name-status', PARENT + '..HEAD').trim().split('\n').map(l => { const [st, ...n] = l.split('\t'); return { st, n: n.join('\t') }; });
  eq(ns.length, 25);
  const expected = [
    'M\tartifacts/native/P2-04d/README.md', 'M\tartifacts/native/P2-04d/device-facts.txt', 'M\tartifacts/native/P2-04d/home-stat-after.json', 'M\tartifacts/native/P2-04d/home-stat-before.json', 'M\tartifacts/native/P2-04d/home-stat-diff.cjs', 'M\tartifacts/native/P2-04d/home-stat-diff.txt', 'M\tartifacts/native/P2-04d/home-stat.cjs', 'M\tartifacts/native/P2-04d/host-facts.txt', 'M\tartifacts/native/P2-04d/leak-scan.cjs', 'M\tartifacts/native/P2-04d/leak-scan.txt', 'M\tartifacts/native/P2-04d/manifest.txt', 'M\tartifacts/native/P2-04d/ui-evidence-summary.txt', 'M\tdocs/native-acceptance.md', 'M\tdocs/native-capabilities.md', 'M\tdocs/native-workspace.md',
    ...firstRoundNames.map(n => 'A\t' + DIR + '/red-audit/' + n),
  ].sort();
  eq(ns.map(x => x.st + '\t' + x.n).sort(), expected.sort(), 'fix commit paths');
  eq(git('diff', '--name-only', PARENT + '..HEAD', '--', 'app', 'tests').trim(), '', 'no app/tests changes');
  eq(git('diff', '--name-only', PARENT + '..HEAD', '--', '*.jpeg', '*.xml', '*.ets', '*.ts').trim(), '', 'no jpeg/xml/ets/ts changes');
  eq(git('diff', '--name-only', BASE + '..HEAD', '--', 'artifacts/native/P2-04c', 'artifacts/native/P2-04b', 'artifacts/native/P2-04a', 'artifacts/native/P1-04d').trim(), '', 'history untouched');
  const hp = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap'; const hb = fs.readFileSync(hp);
  eq(sha(hb), HAP_SHA); eq(hb.length, HAP_SIZE);
  const mt = new Date(fs.statSync(hp).mtimeMs + 8 * 3600 * 1000).toISOString().replace('Z', '+08').replace('T', ' ').slice(0, 23);
  eq(mt, HAP_MTIME);
});

ck('manifest/HEAD: 76 rows/77 files = 66 author + 10 red + manifest; 76/76 sha+size; HEAD blobs==worktree; first-round 10 red files present and untouched-by-recheck; 56 text LF/0 CR; 21 JPEG+21 XML, 17 unique each, 4 expected pairs, all dims; red recheck additions untracked/not in manifest yet', () => {
  eq(rows.length, 76); eq(headFiles.length, 77); eq(new Set(rows.map(r => r.name)).size, 76);
  eq(rows.map(r => r.name).sort(), headFiles.filter(n => n !== 'manifest.txt').sort());
  ok(/evidence files: 76\b/m.test(mf) && /manifest total with itself 77 files/.test(mf), 'manifest header 76 evidence/77 total');
  for (const r of rows) {
    const b = fs.readFileSync(path.join(DIR, r.name)); eq(sha(b), r.sha, 'sha ' + r.name); eq(b.length, r.size, 'size ' + r.name);
    const hb = execFileSync('git', ['show', 'HEAD:' + DIR + '/' + r.name], { cwd: ROOT, maxBuffer: 30 * 1024 * 1024 });
    eq(sha(hb), r.sha, 'HEAD blob ' + r.name);
    const wb = fs.readFileSync(path.join(DIR, r.name)); eq(sha(wb), r.sha, 'worktree blob ' + r.name);
  }
  for (const n of firstRoundNames) { ok(headFiles.includes('red-audit/' + n), 'first-round in HEAD ' + n); ok(fs.existsSync(path.join(redDir, n)), 'first-round in worktree ' + n); }
  eq(redWork.filter(n => firstRoundNames.includes(n)).sort(), [...firstRoundNames].sort(), 'first-round 10 names intact');
  const textN = headFiles.filter(n => !/\.jpe?g$/i.test(n)).length;
  eq(textN, 56);
  for (const n of headFiles) { if (/\.jpe?g$/i.test(n)) continue; const b = execFileSync('git', ['show', 'HEAD:' + DIR + '/' + n], { cwd: ROOT, maxBuffer: 30 * 1024 * 1024 }); if (b.includes(13)) throw new Error('CR in HEAD ' + n); }
  eq(jpegs.length, 21); eq(xmls.length, 21);
  const jhash = jpegs.map(n => sha(fs.readFileSync(path.join(DIR, n))));
  const xhash = xmls.map(n => sha(fs.readFileSync(path.join(DIR, n))));
  eq(new Set(jhash).size, 17); eq(new Set(xhash).size, 17);
  const pairs = [['final-09-a-open-locked.jpeg', 'final-12-a-after-back-closed.jpeg'], ['final-10-a-picker-locked.jpeg', 'final-11-a-locked-click-nochange.jpeg'], ['final-14-b-after-coldstart.jpeg', 'final-16-b-after-back-closed.jpeg'], ['final-18-a-after-coldstart.jpeg', 'final-20-a-after-scrim-close.jpeg']];
  for (const [a, b] of pairs) eq(sha(fs.readFileSync(path.join(DIR, a))), sha(fs.readFileSync(path.join(DIR, b))), 'pair ' + a);
  for (const n of jpegs) { const d = jpegDims(fs.readFileSync(path.join(DIR, n))); eq(d, { h: 2232, w: 1320 }, 'dims ' + n); }
  ok(/AUTHOR FIX state/.test(mf) && /red recheck PENDING/.test(mf) && /76 rows \/ 77 files/.test(mf), 'manifest fix state');
  notes.push('red-audit worktree currently has first-round 10 + recheck additions: ' + redWork.filter(n => !firstRoundNames.includes(n)).join(', '));
});

ck('MF-1 fixed: 57 keys each; 24 keys per file sanitized to sessions/--%ENC_CWD%--/ (no raw sessions/--C-...); 0 raw dash path in 3 files; session UUIDs/names/size/mtime preserved; diff 3 changed; source+diff sanitizers + leak-scan dash mask; author 26/0/1 + initial-miss disclosure', () => {
  const hb = JSON.parse(read(path.join(DIR, 'home-stat-before.json'))), ha = JSON.parse(read(path.join(DIR, 'home-stat-after.json')));
  eq(Object.keys(hb).length, 57); eq(Object.keys(ha).length, 57); eq(Object.keys(hb).sort(), Object.keys(ha).sort());
  const keys = Object.keys(hb);
  eq(keys.filter(k => k.startsWith('sessions/--%ENC_CWD%--/')).length, 24, 'placeholder session keys');
  eq(keys.filter(k => /^sessions\/--(?!%ENC_CWD%--)/.test(k)).length, 0, 'raw session cwd keys');
  for (const k of keys) { const vals = [...Object.values(hb[k]), ...Object.values(ha[k])]; for (const v of vals) eq(typeof v, 'number', 'non-numeric home stat'); eq(Object.keys(hb[k]).sort(), ['mtimeMs', 'size']); }
  const opened = keys.filter(k => k.startsWith('sessions/--%ENC_CWD%--/'));
  ok(opened.some(k => k.includes('session-a2962f22-26a1-48ed-9564-266919f1d270')), 'B session preserved');
  eq(new Set(opened.map(k => k.match(/session-[0-9a-f-]+/)?.[0]).filter(Boolean)).size, 24, '24 session UUIDs preserved');
  const changed = keys.filter(k => JSON.stringify(hb[k]) !== JSON.stringify(ha[k])); eq(changed.length, 3);
  const logKey = changed.find(k => k.endsWith('session.v4.jsonl.zstd')), projKey = changed.find(k => k.includes('session_projcache')), credKey = changed.find(k => k === '.credentials.yaml');
  ok(logKey && projKey && credKey, 'changed types'); eq(hb[logKey].size, 556); eq(ha[logKey].size, 749); eq(hb[projKey].size, 3614); eq(ha[projKey].size, 3614); eq(hb[credKey].size, 59857); eq(ha[credKey].size, 60661);
  const diffTxt = read(path.join(DIR, 'home-stat-diff.txt'));
  ok(diffTxt.includes('sessions/--%ENC_CWD%--/session-a2962f22-26a1-48ed-9564-266919f1d270/session.v4.jsonl.zstd') && diffTxt.includes('files 57 -> 57 changed 3'), 'diff placeholder/summary');
  const rawRe = /sessions\/--(?!%ENC_CWD%--)/;
  for (const f of ['home-stat-before.json', 'home-stat-after.json', 'home-stat-diff.txt']) ok(!rawRe.test(read(path.join(DIR, f))), 'raw session cwd left in ' + f);
  const hsc = read(path.join(DIR, 'home-stat.cjs')), hdc = read(path.join(DIR, 'home-stat-diff.cjs')), lsc = read(path.join(DIR, 'leak-scan.cjs'));
  for (const f of ['home-stat.cjs', 'home-stat-diff.cjs']) ok(read(path.join(DIR, f)).includes('%ENC_CWD%'), 'sanitizer missing ' + f);
  ok(/dash|C-Users|dash-encoded|encoded-user/i.test(lsc), 'leak-scan dash mask not evident');
  ok(hsc.includes('%ENC_CWD%') && hdc.includes('%ENC_CWD%'), 'sanitizers');
  const ls = read(path.join(DIR, 'leak-scan.txt'));
  ok(/text files scanned: 26|26 text/i.test(ls), 'author text count 26'); ok(ls.includes('high-risk literal hits: 0'), 'author high-risk 0'); ok(/pre-existing baseline hits.*1|baseline.*1/i.test(ls), 'author baseline 1');
  ok(/49|dash|漏报|miss/i.test(ls), 'author leak-scan discloses initial miss');
  const authorFiles = fs.readdirSync(DIR).filter(n => fs.statSync(path.join(DIR, n)).isFile() && /\.(md|txt)$/.test(n));
  let disclosure = 0; for (const f of authorFiles) { const t = read(path.join(DIR, f)); if (/49|dash-encoded/i.test(t)) disclosure++; }
  ok(disclosure >= 2, 'initial 49-path miss disclosure in author docs');
  const acc = read('docs/native-acceptance.md'); const caps = read('docs/native-capabilities.md');
  ok(/49/.test(acc) && /49/.test(caps), 'acceptance/caps initial miss mention');
});

ck('F-2 fixed: author README/device-facts/ui-evidence-summary/host-facts carry "Host projects 2 + ungrouped 18; project group 3 sessions / blank 1"; no ambiguous old "项目组 3"; workspace 2→2 still', () => {
  const fsx = ['README.md', 'device-facts.txt', 'ui-evidence-summary.txt', 'host-facts.txt'].map(f => [f, read(path.join(DIR, f))]);
  for (const [f, t] of fsx) { ok(/Host 项目 2|Host projects 2/.test(t), f + ' Host 2'); ok(/未分组 18|ungrouped 18/.test(t), f + ' ungrouped 18'); ok(/3 会话|3 sessions|group 3/.test(t), f + ' group 3 sessions'); ok(/空对话 1|blank 1|空 1/.test(t), f + ' blank 1'); }
  for (const [f, t] of fsx) ok(!/(?:24\s*\/\s*)?项目组 3\s*\/|24 \/ 项目组 3/.test(t), f + ' ambiguous old group wording remains');
  for (const [f, t] of fsx) ok(!/24\s*会话\s*\/\s*项目组 3\s*\//.test(t), f + ' old list shorthand remains');
  const hb = JSON.parse(read(path.join(DIR, 'host-before.json'))), ha = JSON.parse(read(path.join(DIR, 'host-after.json')));
  eq(hb.workspaceFollowBaseline.items.length, 2); eq(ha.workspaceFollowBaseline.items.length, 2); eq(JSON.stringify(hb.workspaceFollowBaseline), JSON.stringify(ha.workspaceFollowBaseline));
});

ck('F-3 fixed: README/host-facts seq6 = 1797615712150 (=01:41:52.150); author evidence no stale 1797615732150; host-after event actual 1797615712150; host data unchanged from first round', () => {
  const ha = JSON.parse(read(path.join(DIR, 'host-after.json')));
  eq(ha.sessionDetails.B.events[6].time, 1797615712150); eq(new Date(ha.sessionDetails.B.events[6].time + 8 * 3600e3).toISOString().slice(11, 23), '01:41:52.150');
  for (const f of ['README.md', 'host-facts.txt']) { const t = read(path.join(DIR, f)); ok(t.includes('1797615712150'), f + ' lacks corrected epoch'); if (f === 'host-facts.txt') ok(!t.includes('1797615732150'), f + ' still has stale epoch'); else ok(t.split('\n').filter(l => l.includes('1797615732150')).every(l => /原 `|typo|F-3（low，已修）/.test(l)), 'README stale epoch only historical quote'); }
  const stale = [];
  for (const f of fs.readdirSync(DIR)) { if (f === 'red-audit') continue; const p = path.join(DIR, f); if (!fs.statSync(p).isFile()) continue; if (!/\.(md|txt|json|mjs|cjs|js|ts|ets|ps1|yml|yaml)$/i.test(f)) continue; for (const l of read(p).split('\n')) { if (l.includes('1797615732150') && !/原 `|typo|伪|旧|首轮|must-fix|F-3（low，已修）/.test(l)) stale.push(f + ': ' + l.slice(0, 120)); } }
  eq(stale, [], 'stale epoch non-historical in author evidence');
  ok(read(path.join(DIR, 'README.md')).split('\n').filter(l => l.includes('1797615732150')).every(l => /原 `|typo|F-3（low，已修）/.test(l)), 'README old epoch only explicit historical typo quote');
  ok(!read(path.join(DIR, 'host-facts.txt')).includes('1797615732150'), 'host-facts stale epoch');
});

ck('docs fix-state: anchor matches updated §4V heading; P2/P1-05 boxes [ ]; design rule line unchanged; README §7/§8, caps §23, workspace updated; fix 01:55 matches 01:55:09; D-L1–D-L10/R-L1 retained; no completion/overclaim; first-round 10 red files unchanged in HEAD manifest', () => {
  const acc = read('docs/native-acceptance.md'), acc4v = acc.slice(acc.indexOf('## 4V.'), acc.indexOf('\n## 8. 更新记录'));
  const caps = read('docs/native-capabilities.md'), ws = read('docs/native-workspace.md'), rt = read(path.join(DIR, 'README.md'));
  const heading = acc.split('\n').find(l => l.startsWith('## 4V.'));
  const row = acc.split('\n').find(l => l.startsWith('| P2-04d |'));
  ok(row && heading, 'row/heading');
  const m = row.match(/\]\(#([^)]+)\)/); ok(m, 'anchor missing');
  const slug = (s) => s.replace(/^##\s+/, '').trim().toLowerCase().replace(/\s/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '');
  eq(m[1], slug(heading), 'P2-04d anchor slug');
  ok(heading.includes('red 重核 PENDING') && heading.includes('作者修正本提交') && row.includes('red 定向重核 PENDING'), 'author fix pending state');
  ok(rt.includes('red 定向重核 PENDING') && acc.includes('red 定向重核 PENDING'), 'pending state docs');
  eq(ws.split('\n').find(l => l.includes('**安全和存储**')), git('show', BASE + ':docs/native-workspace.md').split('\n').find(l => l.includes('**安全和存储**')), 'design rule changed');
  const wl = ws.split('\n'); eq(wl.filter(l => /^- \[ \] \*\*P1-0[1-5]/.test(l)).length, 5); eq(wl.filter(l => /^- \[ \] \*\*P2-0[1-6]/.test(l)).length, 6);
  ok(!wl.some(l => /^- \[x\] \*\*(P1-0[1-5]|P2-0[1-6])/.test(l)), 'box checked');
  ok(acc4v.includes('P2 六框/P1-05 框') && acc4v.includes('`[ ]`'), 'acceptance boxes');
  ok(rt.includes('P2 六框') && rt.includes('P1-05 框') && rt.includes('`[ ]`'), 'README boxes');
  ok(/01:55/.test(acc) && /01:55/.test(mf), 'fix time in acceptance/manifest');
  ok(acc.includes('| 2026-12-19 01:55 +08 |') && acc.includes('P2-04d 作者修正'), 'ledger fix row');
  ok(caps.includes('## 23. P2-04d') && /作者修正本提交|作者修正/.test(caps) && caps.includes('%ENC_CWD%') && caps.includes('red 定向重核 PENDING'), 'caps §23 fix state');
  ok(ws.split('\n').some(l => l.includes('P2-04d') && /作者修正本提交/.test(l) && l.includes('%ENC_CWD%') && l.includes('red 定向重核 PENDING')), 'workspace fix note');
  ok(/作者修正（本提交；fix/.test(rt) && rt.includes('%ENC_CWD%') && rt.includes('red 定向重核 PENDING'), 'README fix state');
  ok(/R-L1/.test(rt) && /D-L1/.test(rt) && /D-L10/.test(rt) && /D-L1/.test(acc) && /D-L10/.test(acc), 'R-L1/D-L retained');
  ok(/不是 P2-04 完整/.test(rt) && /不计完成/.test(rt) && /不计完成/.test(acc4v) && /不默认 native/.test(acc4v) && /Web 未改/.test(acc4v), 'scope/non-completion');
  ok(!/已通过|final pass|P2-04 完成|P1-05 完成/.test(acc4v.replace(/不计完成|不是 P2-04 完整|不勾/g, '')), 'no completion overclaim');
  ok(acc.includes('red 首轮 01:50') && acc.includes('MF-1 已修') && /F-2/.test(acc) && /F-3/.test(acc), 'author fix notes');
});

ck('tests: independent rerun after fix (no source/tests changes) 238/238 in 24 files, focused 14/14', () => {
  const tf = fs.readdirSync('tests/unit').filter(n => n.endsWith('.test.ts')).map(n => 'tests/unit/' + n);
  const out = execFileSync(process.execPath, ['--test', ...tf], { cwd: ROOT, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  ok(/ℹ tests 238/.test(out) && /ℹ pass 238/.test(out) && /ℹ fail 0/.test(out), 'full test count');
  const fo = execFileSync(process.execPath, ['--test', 'tests/unit/composer-preset.test.ts'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  ok(/ℹ tests 14/.test(fo) && /ℹ pass 14/.test(fo) && /ℹ fail 0/.test(fo), 'focused test count');
  notes.push('independent test rerun: 238/238 (24 files), focused 14/14, exit 0; no test log overwritten (first-round logs untouched).');
});

const failed = results.filter(r => !r.ok);
const lines = [];
lines.push('== red-verifier P2-04d targeted RECHECK (author fix f07326c; read-only; first-round files preserved) ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('HEAD: ' + HEAD + ' (2026-12-19T01:55:09+08:00); parent: ' + PARENT + '; feat: ' + FEAT + '; baseline: ' + BASE);
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('findings: ' + findings.length);
for (const f of findings) lines.push('FINDING ' + JSON.stringify(f));
for (const n of notes) lines.push('NOTE ' + n);
lines.push('red-audit first-round 10 names: ' + firstRoundNames.join(', '));
lines.push('red-audit worktree additions (recheck): ' + redWork.filter(n => !firstRoundNames.includes(n)).join(', '));
lines.push('leak recheck result is in recheck-leak.txt/.json (recheck-leak.cjs; first-round leak-audit.* preserved).');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
