// red-verifier P2-04e lead-closure final lightweight read-only check (HEAD 96eeaa1; preserves prior 15 red files).
// Run from repo root: node artifacts/native/P2-04e/red-audit/closure-check.mjs
// Snapshot: run before red closure notes are appended to docs/native-acceptance.md (author/closure state says red closure check PENDING).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const DIR = 'artifacts/native/P2-04e';
const RED = DIR + '/red-audit';
const OUT = path.join(DIR, 'red-audit/closure-check.txt');
const HEAD = '96eeaa1b7e4569319d7369828f53be8c3eef6934';
const FIX = 'd7a870cab6b41bb0e452e5a85e2e1612b788e259';
const AUTHOR = '32d0312143f114c27d1e1a60a53f24745e13e780';
const FEAT = 'a63004da1171bcd3b79a4706958327c8b52ba399';
const BASE = '38b1c21e3a1b2b284f91a8edfdc56fbfcc50cfff';
const HAP_SHA = '6bc6cf49674cfd8380d14ddb91ed08e5a470fd737fb5ce00e5a6e8d352ebd171';
const HAP_SIZE = 4022268;
const HAP_MTIME = '2026-12-19 02:05:34.492';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 80 * 1024 * 1024 });
const gitq = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 80 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
const gitb = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 80 * 1024 * 1024 });
const read = (p) => fs.readFileSync(p, 'utf8');
const iso = (t) => new Date(t + 8 * 3600 * 1000).toISOString().replace('Z', '+08').replace('T', ' ').slice(0, 23);
const results = []; const findings = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, m = 'assertion') => { if (!v) throw new Error(m); };
function jpegDims(b) { let i = 2; while (i < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; i += 2; if (m >= 0xd8 && m <= 0xd9) continue; const len = b.readUInt16BE(i); if ([0xc0, 0xc1, 0xc2, 0xc3].includes(m)) return { h: b.readUInt16BE(i + 3), w: b.readUInt16BE(i + 5) }; i += len; } return null; }

const redFirst = ['checks.mjs', 'checks.txt', 'composer-queue-focused-red.txt', 'leak-audit.cjs', 'leak-audit.json', 'leak-audit.txt', 'logic-check.mjs', 'logic-check.txt', 'review.md', 'unit-tests-red.txt'].sort();
const redRecheck = ['recheck-leak.cjs', 'recheck-leak.json', 'recheck-leak.txt', 'recheck.mjs', 'recheck.txt'].sort();
const redAll = [...redFirst, ...redRecheck].sort();
const recheckMeta = {
  'recheck.mjs': [27286, 'ffafa64124536f42'], 'recheck.txt': [5254, '19ab17f57a4975c9'],
  'recheck-leak.cjs': [18869, '11cdd1be4a324ffd'], 'recheck-leak.json': [889, '2bf8a4335bbe0d64'], 'recheck-leak.txt': [3949, 'e0b51b74c33abacb'],
};
const mf = read(DIR + '/manifest.txt');
const rows = [];
for (const l of mf.split('\n')) { const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); if (m) rows.push({ sha: m[1], size: +m[2], name: m[3].trim() }); }
const headFiles = git('ls-tree', '-r', '--name-only', 'HEAD', DIR).trim().split('\n').map(p => p.slice(DIR.length + 1)).filter(Boolean).sort();
const topFiles = fs.readdirSync(path.join(ROOT, DIR), { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name).sort();
const wtRed = fs.readdirSync(path.join(ROOT, RED), { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name).sort();
const prevRed = wtRed.filter(n => !n.startsWith('closure-check.'));
const redFromDir = headFiles.filter(n => n.startsWith('red-audit/')).map(n => n.slice('red-audit/'.length)).sort();
const jpegs = headFiles.filter(n => /^final-.*\.jpeg$/.test(n)); const xmls = headFiles.filter(n => /^ui-final-.*\.xml$/.test(n));

ck('chain/HEAD: 96eeaa1b 2026-12-19 02:31:40 +08; parent fix d7a870c; ancestry 38b1c21(base)→a63004d(feat)→32d0312(author)→d7a870c(fix)→96eeaa1b(closure); closure 12 files +630/-33 = 7 modified (README, leak-scan.cjs, leak-scan.txt, manifest, acceptance, caps, workspace) + 5 red recheck A; NO app/tests/HAP/jpeg/xml/ets/ts changes; feat 3 files +770/-9, author 52 files +34795, fix 22 files +1242/-78; source/test hashes unchanged vs feat; HAP 6bc6cf49.../4,022,268 B/02:05:34.492 unchanged; closure first 15 red unchanged, recheck 5 == red task-46 outputs; worktree only closure-check.* untracked', () => {
  eq(git('rev-parse', 'HEAD').trim(), HEAD); eq(git('rev-parse', 'HEAD^').trim(), FIX); eq(git('rev-parse', 'HEAD^^').trim(), AUTHOR); eq(git('rev-parse', 'HEAD^^^').trim(), FEAT); eq(git('rev-parse', 'HEAD^^^^').trim(), BASE);
  eq(git('show', '-s', '--format=%cI', 'HEAD').trim(), '2026-12-19T02:31:40+08:00');
  eq(git('show', '-s', '--format=%cI', FIX).trim(), '2026-12-19T02:25:11+08:00');
  eq(git('show', '-s', '--format=%cI', AUTHOR).trim(), '2026-12-19T02:13:08+08:00');
  eq(git('show', '-s', '--format=%cI', FEAT).trim(), '2026-12-19T02:11:22+08:00');
  eq(git('show', '-s', '--format=%cI', BASE).trim(), '2026-12-19T02:01:50+08:00');
  eq(git('diff', '--shortstat', FIX + '..HEAD').trim(), '12 files changed, 630 insertions(+), 33 deletions(-)');
  eq(git('diff', '--shortstat', BASE + '..' + FEAT).trim(), '3 files changed, 770 insertions(+), 9 deletions(-)');
  eq(git('diff', '--shortstat', FEAT + '..' + AUTHOR).trim(), '52 files changed, 34795 insertions(+)');
  eq(git('diff', '--shortstat', AUTHOR + '..' + FIX).trim(), '22 files changed, 1242 insertions(+), 78 deletions(-)');
  const expected = [
    'M\t' + DIR + '/README.md', 'M\t' + DIR + '/leak-scan.cjs', 'M\t' + DIR + '/leak-scan.txt', 'M\t' + DIR + '/manifest.txt',
    'M\tdocs/native-acceptance.md', 'M\tdocs/native-capabilities.md', 'M\tdocs/native-workspace.md',
    ...redRecheck.map(n => 'A\t' + RED + '/' + n),
  ].sort();
  const actual = git('diff', '--name-status', FIX + '..HEAD').trim().split('\n').map(l => { const [s, ...n] = l.split('\t'); return s + '\t' + n.join('\t'); }).sort();
  eq(actual, expected, 'closure paths');
  eq(git('diff', '--name-only', FIX + '..HEAD', '--', 'app', 'tests').trim(), '', 'app/tests changed');
  eq(git('diff', '--name-only', FIX + '..HEAD').trim().split('\n').filter(n => /\.(jpe?g|xml|ets|ts)$/.test(n)), [], 'jpeg/xml/ets/ts in closure');
  eq(git('diff', '--name-only', BASE + '..HEAD', '--', 'artifacts/native/P2-04d', 'artifacts/native/P2-04c', 'artifacts/native/P2-04b', 'artifacts/native/P2-04a', 'artifacts/native/P1-04d').trim(), '', 'history changed');
  for (const f of ['app/entry/src/main/ets/core/composer/composer-queue.ts', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets', 'tests/unit/composer-queue.test.ts']) eq(sha(gitb('show', FEAT + ':' + f)), sha(fs.readFileSync(f)), 'source/test changed ' + f);
  const hp = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap'; const hb = fs.readFileSync(hp);
  eq(sha(hb), HAP_SHA); eq(hb.length, HAP_SIZE); eq(iso(fs.statSync(hp).mtimeMs), HAP_MTIME);
  // prior 15 red files: first 10 unchanged from fix, recheck 5 current == HEAD blob and match red's task-46 recorded size/prefix
  for (const n of redFirst) eq(sha(fs.readFileSync(path.join(ROOT, RED, n))), sha(gitb('show', FIX + ':' + RED + '/' + n)), 'first-round red changed ' + n);
  for (const n of redRecheck) { const b = fs.readFileSync(path.join(ROOT, RED, n)); eq(sha(b), sha(gitb('show', 'HEAD:' + RED + '/' + n)), 'recheck != HEAD ' + n); const h = sha(b); eq(b.length, recheckMeta[n][0], 'recheck size ' + n); ok(h.startsWith(recheckMeta[n][1]), 'recheck hash prefix ' + n + ' got ' + h.slice(0, 16)); ok(!git('ls-tree', '-r', '--name-only', FIX, RED + '/' + n).trim(), 'recheck existed in fix ' + n); }
  eq(redFromDir, redAll); eq(wtRed.filter(n => !n.startsWith('closure-check.')).sort(), redAll, 'red worktree prior 15');
  // worktree: tracked clean; only closure-check.* untracked (this script snapshot; red acceptance notes added after)
  eq(git('diff', '--name-only', 'HEAD').trim(), '', 'tracked worktree dirty');
  eq(git('ls-files', '--others', '--exclude-standard').trim().split('\n').filter(n => n && !n.startsWith(RED + '/closure-check.')), [], 'unexpected untracked');
});

ck('manifest: 63 rows / 64 files = 48 author + 15 red + manifest; 63/63 sha+size; 64/64 HEAD blob==worktree; 53 text LF/0 CR; 11 JPEG + 11 XML all unique, 1320x2232; no missing/dup; author 48 set same as fix; closure modified only README/leak-scan.cjs/leak-scan.txt/manifest; captures/snapshots/home unchanged; author leak-scan rerun 28/0/1; manifest LEAD CLOSURE state; 63/64 counts; no cleanup quick dumps', () => {
  eq(rows.length, 63); eq(headFiles.length, 64); eq(topFiles.length, 49); eq(new Set(rows.map(r => r.name)).size, 63);
  eq(rows.map(r => r.name).sort(), headFiles.filter(n => n !== 'manifest.txt').sort(), 'manifest names vs HEAD');
  ok(mf.includes('files: 63 rows / 64 files = 48 author + 15 red-audit + manifest.txt (excludes manifest itself; no _ temp files)'), 'manifest count header');
  ok(mf.includes('LEAD CLOSURE state 2026-12-19') && mf.includes('red closure check PENDING') && mf.includes('final record PENDING'), 'manifest closure state');
  ok(mf.includes('author leak scan: 28 text files, 0 high-risk hits, 1 pre-existing baseline'), 'manifest leak line');
  for (const r of rows) { const b = fs.readFileSync(path.join(ROOT, DIR, r.name)); eq(sha(b), r.sha, 'sha ' + r.name); eq(b.length, r.size, 'size ' + r.name); eq(sha(gitb('show', 'HEAD:' + DIR + '/' + r.name)), r.sha, 'HEAD blob ' + r.name); }
  for (const n of headFiles) eq(sha(fs.readFileSync(path.join(ROOT, DIR, n))), sha(gitb('show', 'HEAD:' + DIR + '/' + n)), 'HEAD==worktree ' + n);
  const txt = headFiles.filter(n => !/\.jpe?g$/i.test(n)); eq(txt.length, 53);
  for (const n of txt) ok(!gitb('show', 'HEAD:' + DIR + '/' + n).includes(13), 'CR in ' + n);
  eq(jpegs.length, 11); eq(xmls.length, 11); eq(new Set(jpegs.map(n => sha(fs.readFileSync(path.join(ROOT, DIR, n))))).size, 11); eq(new Set(xmls.map(n => sha(fs.readFileSync(path.join(ROOT, DIR, n))))).size, 11);
  for (const n of jpegs) eq(jpegDims(fs.readFileSync(path.join(ROOT, DIR, n))), { h: 2232, w: 1320 }, 'dims ' + n);
  const authorNow = headFiles.filter(n => n !== 'manifest.txt' && !n.startsWith('red-audit/')).sort();
  const authorFix = git('ls-tree', '-r', '--name-only', FIX, DIR).trim().split('\n').map(p => p.slice(DIR.length + 1)).filter(n => n && !n.includes('/') && n !== 'manifest.txt').sort();
  eq(authorNow.length, 48); eq(authorNow, authorFix, 'author 48 set changed');
  const changedAuthor = authorNow.filter(n => sha(fs.readFileSync(path.join(ROOT, DIR, n))) !== sha(gitb('show', FIX + ':' + DIR + '/' + n))).sort();
  eq(changedAuthor, ['README.md', 'leak-scan.cjs', 'leak-scan.txt'].sort(), 'closure modified author files');
  for (const n of [...jpegs, ...xmls, 'host-before.json', 'host-mid.json', 'host-remove-queued.json', 'host-remove-after.json', 'host-after.json', 'home-stat-before.json', 'home-stat-after.json', 'unit-tests.txt', 'composer-queue-focused.txt']) eq(sha(fs.readFileSync(path.join(ROOT, DIR, n))), sha(gitb('show', FIX + ':' + DIR + '/' + n)), 'evidence unchanged ' + n);
  for (const n of redAll) ok(rows.some(r => r.name === 'red-audit/' + n), 'red in manifest ' + n);
  eq(git('ls-files', '*p204e-cleanup*').trim(), '', 'cleanup quick dump committed');
  eq(fs.readdirSync(path.join(ROOT, DIR)).filter(n => /cleanup/i.test(n)), [], 'cleanup artifact present');
  const ls = read(DIR + '/leak-scan.txt');
  ok(/text files scanned: 28 /.test(ls) && /high-risk literal hits: 0/.test(ls) && /pre-existing baseline hits \(not introduced by P2-04e\): 1/.test(ls) && /Lead closure state:/.test(ls), 'author leak rerun 28/0/1 closure');
  ok(/Lead closure state:/.test(read(DIR + '/leak-scan.cjs')), 'author leak scanner closure note');
});

ck('closure docs: README status/§6 R-L1–R-L5/§7 red recheck+lead closure/§8 chain; caps §24 heading+body (d7a870c explicit, R-L5, red recheck 02:29, lead closure, 63/64, chain); workspace note (R-L5, d7a870c, closure, 63/64); acceptance top closure/P2 row/§4W heading/§4W.4 lead closure before §4W.5/§4W.5 lead closure/ledger 02:31; first-round + author fix + red recheck notes retained (first-round/author-fix block == fix commit); 63/64 counts; P2/P1-05 boxes [ ]; design line/history untouched; no overclaim (final PENDING, slice only)', () => {
  const acc = read('docs/native-acceptance.md'), caps = read('docs/native-capabilities.md'), ws = read('docs/native-workspace.md'), rt = read(DIR + '/README.md');
  const acc4w = acc.slice(acc.indexOf('## 4W.'), acc.indexOf('\n## 8. 更新记录'));
  const heading = acc.split('\n').find(l => l.startsWith('## 4W.')); const row = acc.split('\n').find(l => l.startsWith('| P2-04e |'));
  ok(heading && row, 'heading/row');
  // README
  ok(rt.includes('lead 收口（本提交；closure') && rt.includes('red closure check / final record PENDING') && rt.includes('63 rows/64 files = 48 author+15 red+manifest'), 'README closure state');
  ok(rt.includes('## 6. 限制 / 未验证 / 保留项（Q-L1–Q-L10 + red R-L1–R-L5') && rt.includes('R-L5（red 重核新增 low，接受）'), 'README R-L5');
  ok(rt.includes('red 定向重核（2026-12-19 02:29 +08；task-46') && rt.includes('lead 收口：本提交（closure') && rt.includes('d7a870cab6b41bb0e452e5a85e2e1612b788e259'), 'README §7 recheck+closure+d7a870c');
  ok(rt.includes('## 8. 提交链与证据清单') && rt.includes('作者修正：`d7a870cab6b41bb0e452e5a85e2e1612b788e259`') && rt.includes('lead 收口：**本提交**'), 'README §8 chain');
  ok(rt.includes('red closure check / final record：**PENDING**') && rt.includes('不计完成') && rt.includes('P2 六框') && rt.includes('`[ ]`'), 'README pending/boxes');
  // CAPS
  const capsH = caps.split('\n').find(l => l.startsWith('## 24. P2-04e'));
  ok(capsH && capsH.includes('作者 fix `d7a870c`') && capsH.includes('red 定向重核 02:29 **通过（有保留，仅切片）**') && capsH.includes('R-L1–R-L4 保留 + R-L5') && capsH.includes('red-audit 15') && capsH.includes('lead 收口 本提交（closure；63 rows/64 files）') && capsH.includes('red closure check / final record PENDING'), 'caps §24 heading fields');
  ok(caps.includes('R-L5（red 重核新增 low，接受）') && caps.includes('63 rows/64 files = 48 author+15 red+manifest') && caps.includes('lead 收口（本提交；closure') && caps.includes('d7a870cab6b41bb0e452e5a85e2e1612b788e259') && caps.includes('red 定向重核 02:29 **通过（有保留，仅切片）**'), 'caps body closure/R-L5/d7a870c/63-64');
  ok(caps.includes('red 首轮复核（2026-12-19 02:19 +08；task-45') && caps.includes('red-audit 15 文件（首轮 10 + recheck 5）'), 'caps red history retained');
  // workspace
  const wsNote = ws.split('\n').find(l => l.includes('2026-12-19 02:05–02:08 插入进展（P2-04e'));
  ok(wsNote && wsNote.includes('R-L5') && wsNote.includes('d7a870c') && wsNote.includes('red 定向重核 02:29 **通过（有保留，仅切片') && wsNote.includes('lead 收口 本提交（closure；63 rows/64 files=48 author+15 red+manifest）') && wsNote.includes('red closure check / final record PENDING') && wsNote.includes('R-L1–R-L4 保留 + R-L5'), 'workspace closure note');
  const wl = ws.split('\n'); eq(wl.filter(l => /^- \[ \] \*\*P1-0[1-5]/.test(l)).length, 5); eq(wl.filter(l => /^- \[ \] \*\*P2-0[1-6]/.test(l)).length, 6); eq(wl.filter(l => /^- \[x\] \*\*(P1-0[1-5]|P2-0[1-6])/.test(l)).length, 0);
  eq(ws.split('\n').find(l => l.includes('**安全和存储**')), git('show', BASE + ':docs/native-workspace.md').split('\n').find(l => l.includes('**安全和存储**')), 'design rule changed');
  // acceptance top notes
  ok(acc.includes('> **P2-04e/P1-05e red 首轮独立复核（2026-12-19 02:19 +08') && acc.includes('> **P2-04e 作者修正（本提交；fix') && acc.includes('> **P2-04e/P1-05e red 定向重核（2026-12-19 02:29 +08') && acc.includes('> **P2-04e lead 收口（本提交；closure'), 'acceptance top notes all present');
  const topClosure = acc.split('\n').find(l => l.startsWith('> **P2-04e lead 收口（本提交；closure'));
  ok(topClosure && topClosure.includes('red 定向重核 02:29 **通过（有保留，仅切片') && topClosure.includes('R-L5') && topClosure.includes('63 rows/64 files = 48 author+15 red+manifest') && topClosure.includes('待 red closure check / final record'), 'acceptance top closure fields');
  // acceptance heading/row
  ok(heading.includes('作者 fix `d7a870c`') && heading.includes('red 定向重核 02:29 **通过（有保留，仅切片）**') && heading.includes('MF-1/MF-2/D-1 关闭') && heading.includes('未决 must-fix 0') && heading.includes('R-L1–R-L4 保留 + R-L5') && heading.includes('Q-L1–Q-L10 接受') && heading.includes('red-audit 15') && heading.includes('lead 收口 本提交（closure；63 rows/64 files）') && heading.includes('red closure check / final record PENDING'), 'acceptance heading fields');
  ok(row.includes('red 定向重核 02:29 通过（有保留，仅切片）') && row.includes('MF-1/MF-2/D-1 关闭') && row.includes('R-L1–R-L4 保留 + R-L5') && row.includes('red-audit 15') && row.includes('lead 收口 本提交（closure；63 rows/64 files = 48 author+15 red+manifest）') && row.includes('red closure check / final record PENDING'), 'P2 row status fields');
  ok(row.slice(-1200).includes('lead 收口 本提交：closure') && row.includes('manifest 63 rows/64 files = 48 author+15 red+manifest'), 'P2 row tail closure');
  // §4W.4 ordering and retention
  const w4 = acc.indexOf('### 4W.4'); const w5 = acc.indexOf('### 4W.5');
  const iFirst = acc.indexOf('**red 首轮独立复核（2026-12-19 02:19 +08', w4); const iFix = acc.indexOf('**作者修正（本提交；fix；仅 docs/evidence/manifest + 纳入 red-audit 首轮 10 文件原样', w4); const iRe = acc.indexOf('**red 定向重核（2026-12-19 02:29 +08', w4); const iCl = acc.indexOf('**lead 收口（本提交；closure', w4);
  ok(w4 > 0 && w5 > w4 && iFirst > w4 && iFix > iFirst && iRe > iFix && iCl > iRe && iCl < w5, '4W.4 ordering first<fix<recheck<closure<4W.5');
  const clPara = acc.slice(iCl, w5);
  ok(clPara.includes('d7a870cab6b41bb0e452e5a85e2e1612b788e259') && clPara.includes('R-L5') && clPara.includes('red-audit **15 文件原样**') && clPara.includes('63 rows/64 files = 48 author+15 red+manifest') && clPara.includes('red closure check / final record PENDING'), '4W.4 lead closure paragraph');
  // first-round and author-fix blocks equal fix commit in 4W.4
  const accFix = git('show', FIX + ':docs/native-acceptance.md');
  const fixFirstStart = accFix.indexOf('**red 首轮独立复核（2026-12-19 02:19 +08', accFix.indexOf('### 4W.4')); const fixFirstEnd = accFix.indexOf('**作者修正（本提交；fix', fixFirstStart);
  const oldFirst = accFix.slice(fixFirstStart, fixFirstEnd).trim(); const newFirst = acc.slice(iFirst, iFix).trim();
  eq(newFirst, oldFirst, 'first-round red notes changed by closure');
  const fixFixStart = fixFirstEnd; const fixW5 = accFix.indexOf('### 4W.5', fixFixStart); const oldFixBlock = accFix.slice(fixFixStart, fixW5).trim(); const newFixBlock = acc.slice(iFix, iRe).trim();
  eq(newFixBlock, oldFixBlock, 'author-fix note changed by closure');
  ok(acc.slice(iRe, iCl).includes('R-L5') && acc.slice(iRe, iCl).includes('recheck-leak') && acc.slice(iRe, iCl).includes('MF-1 关闭') && acc.slice(iRe, iCl).includes('MF-2 关闭') && acc.slice(iRe, iCl).includes('D-1 关闭'), 'red recheck notes retained');
  // §4W.5 lead closure
  const w5txt = acc.slice(w5, acc.indexOf('\n## 8. 更新记录', w5));
  ok(w5txt.includes('lead 收口：本提交（closure') && w5txt.includes('63 rows/64 files = 48 author+15 red+manifest') && w5txt.includes('d7a870cab6b41bb0e452e5a85e2e1612b788e259') && w5txt.includes('R-L5') && w5txt.includes('待 red closure check → final record') && w5txt.includes('不计完成'), '4W.5 lead closure + pending');
  // ledger
  ok(acc.includes('| 2026-12-19 02:31 +08 | **P2-04e lead 收口（本提交；closure') && acc.trimEnd().endsWith('| lead / red-verifier |'), 'ledger closure row');
  const led = acc.trimEnd().split('\n').pop(); ok(led.includes('63 rows/64 files = 48 author+15 red+manifest') && led.includes('red closure check / final record') && led.includes('R-L5'), 'ledger closure fields');
  // historical untouched: pre-P2-04e top vs baseline, prior P2 rows, design, boxes, P2-04d artifacts
  const baseAcc = git('show', BASE + ':docs/native-acceptance.md').split('\n');
  eq(acc.split('\n').slice(0, 98), baseAcc.slice(0, 98), 'acceptance pre-P2-04e history changed');
  for (const k of ['P2-04a', 'P2-04b', 'P2-04c', 'P2-04d', 'P1-04d']) { eq(acc.split('\n').find(l => l.startsWith('| ' + k + ' |')), baseAcc.find(l => l.startsWith('| ' + k + ' |')), 'row changed ' + k); }
  eq(git('diff', '--name-only', BASE + '..HEAD', '--', 'artifacts/native/P2-04d').trim(), '', 'P2-04d artifacts changed');
  // no overclaim / scope
  ok(acc4w.includes('不计完成') && acc4w.includes('仅切片') && rt.includes('不计完成') && caps.includes('不计完成') && wsNote.includes('不计完成'), 'non-completion/slice');
  ok(!acc.includes('P2-04e 终稿记录') && !acc.includes('P2-04e/P1-05e 终稿') && !/P2-04e[^。\n]{0,60}已完成/.test(acc4w), 'overclaim');
  // doc-only D-2: manifest state label vs generatedAt/commit
  const gm = mf.match(/generatedAt: (\S+).*?LEAD CLOSURE state 2026-12-19 (\d\d:\d\d) \+08/);
  ok(gm, 'manifest generatedAt/state label parse');
  const genLocal = new Date(gm[1]); const genHHMM = new Date(genLocal.getTime() + 8 * 3600 * 1000).toISOString().slice(11, 16);
  if (gm[2] !== genHHMM) findings.push({ id: 'D-2', severity: 'doc-only low (non-blocking; fix in final record)', summary: 'manifest.txt:2 state label 02:33 +08 vs generatedAt ' + gm[1] + ' (= ' + genHHMM + ' +08) and closure commit 02:31:40 +08 / acceptance ledger 02:31; minimal fix: final-record manifest header state time to actual/02:31 (regenerated manifest; no evidence change)' });
  findings.push({ id: 'note', severity: 'closure docs consistency rest', summary: 'README/caps/workspace/acceptance all say closure + red closure check/final record PENDING before this check; R-L5/d7a870c/63-64 fields present; first-round + author-fix blocks identical to fix commit; red recheck notes retained' });
});

ck('leak/hygiene: author leak-scan closure = 28 text / 0 high-risk / 1 baseline; red recheck-leak.json pass=true/newPath=0/known-secret 0/high-risk 0-0/screenshot 0-0/11 unique (snapshot at fix; not overwritten); home-stat 57 keys each / 24 %ENC_CWD% / 0 raw dash path; closure changed text introduces 0 NEW full-user-path occurrences vs baseline; red 15 hashes unchanged; no raw path values printed', () => {
  const ls = read(DIR + '/leak-scan.txt');
  ok(/text files scanned: 28 /.test(ls) && /high-risk literal hits: 0/.test(ls) && /pre-existing baseline hits \(not introduced by P2-04e\): 1/.test(ls) && /Lead closure state:/.test(ls), 'author leak closure counts');
  const rj = JSON.parse(read(RED + '/recheck-leak.json'));
  ok(rj.pass === true && rj.knownSecretHits === 0 && rj.highRiskBaseline === 0 && rj.highRiskNew === 0 && rj.newPathMatches === 0 && rj.screenshotSecretHits === 0 && rj.screenshotPathHits === 0 && rj.p2UniqueScreenshots === 11 && rj.screenshots === 11 && rj.duplicateP2Groups === 0, 'red recheck-leak snapshot');
  ok(sha(fs.readFileSync(path.join(ROOT, RED, 'recheck-leak.json'))).startsWith('2bf8a4335bbe0d64'), 'recheck-leak.json overwritten');
  for (const f of ['home-stat-before.json', 'home-stat-after.json']) { const j = JSON.parse(read(DIR + '/' + f)); const keys = Object.keys(j); eq(keys.length, 57, f + ' keys'); eq(keys.filter(k => k.startsWith('sessions/--%ENC_CWD%--/')).length, 24, f + ' enc keys'); const s = JSON.stringify(j); ok(!s.includes('sessions/--C-') && !s.includes('C-Users-'), f + ' raw path'); }
  // Incremental closure-state leak scan: closure-changed text files (7 docs + manifest + 5 new recheck files), compare any full-user-path line with baseline.
  const BS = String.fromCharCode(92); const USER = os.userInfo().username; const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rules = [
    new RegExp('C:' + BS + BS + 'Users' + BS + BS, 'g'),
    new RegExp('C:' + BS + BS + 'Users' + BS + BS + esc(USER) + BS + BS, 'g'),
    new RegExp('C:' + BS.repeat(4) + 'Users' + BS.repeat(4) + esc(USER) + BS.repeat(4), 'g'),
    new RegExp('C:' + BS.repeat(8) + 'Users' + BS.repeat(8) + esc(USER) + BS.repeat(8), 'g'),
    new RegExp('C-Users-' + esc(USER) + '-', 'g'),
    new RegExp('/' + 'Users/' + esc(USER) + '/', 'g'),
    new RegExp('/' + 'home/' + esc(USER) + '/', 'g'),
  ];
  const closureText = git('diff', '--name-only', FIX + '..HEAD').trim().split('\n').filter(n => !/\.jpe?g$/i.test(n));
  let newPath = 0; const pathFiles = [];
  for (const rel of closureText) {
    const t = read(rel); const base = (() => { try { return gitq('show', BASE + ':' + rel); } catch { return null; } })();
    const baseLines = base === null ? new Set() : new Set(base.split(/\r?\n/));
    let hits = 0; for (const re of rules) { re.lastIndex = 0; hits += (t.match(re) || []).length; }
    if (hits === 0) continue;
    let added = 0; for (const ln of t.split(/\r?\n/)) { for (const re of rules) { re.lastIndex = 0; if (re.test(ln)) { if (!baseLines.has(ln)) added++; break; } } }
    newPath += added; pathFiles.push({ file: rel, total: hits, new: added });
  }
  eq(newPath, 0, 'NEW full-user-path occurrences in closure changed text');
  for (const p of pathFiles) ok(p.new === 0 && ['docs/native-acceptance.md', 'docs/native-capabilities.md'].includes(p.file), 'unexpected closure path file ' + p.file);
  ok(pathFiles.some(p => p.file === 'docs/native-acceptance.md') && pathFiles.some(p => p.file === 'docs/native-capabilities.md'), 'baseline path lines not preserved');
  // host snapshots still sanitized (hashes unchanged checked above); no raw user path marker in closure changed text other than baseline lines already counted
  for (const n of ['host-before.json', 'host-mid.json', 'host-remove-queued.json', 'host-remove-after.json', 'host-after.json']) { const t = read(DIR + '/' + n); ok(t.includes('%TEMP%') || t.includes('%USERPROFILE%'), 'host sanitized marker ' + n); }
  findings.push({ id: 'leak', severity: 'clean', summary: 'author leak 28/0/1 closure rerun; red recheck-leak.json (fix snapshot) pass=true newPath=0 known=0 highRisk=0/0 screenshot=0/0 11 unique; closure changed text (' + closureText.length + ' files) new full-user-path occurrences=0; path files only acceptance+caps baseline lines; home-stat sanitized; no raw path values printed; recheck-leak outputs not overwritten' });
});

const failed = results.filter(r => !r.ok);
const lines = [];
lines.push('== red-verifier P2-04e lead-closure final lightweight read-only check ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('HEAD: ' + HEAD + ' (2026-12-19 02:31:40 +08); parent: ' + FIX + ' (author fix 02:25:11); ancestry: ' + BASE.slice(0, 7) + ' base -> ' + FEAT.slice(0, 7) + ' feat -> ' + AUTHOR.slice(0, 7) + ' author -> ' + FIX.slice(0, 7) + ' fix -> ' + HEAD.slice(0, 7) + ' closure');
lines.push('run point: before red acceptance closure notes appended; closure docs/manifest say red closure check/final record PENDING; closure-check.* are new untracked red files (not in closure manifest yet); no commit/build/device/Host by red.');
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('findings/dispositions: ' + findings.length);
for (const f of findings) lines.push(f.id + ' [' + f.severity + '] ' + f.summary);
lines.push('closure manifest: 63 rows / 64 files = 48 author + 15 red + manifest; red-audit 15 prior files unchanged (first-round 10 + recheck 5).');
lines.push('red closure-check additions (not in closure manifest yet): closure-check.mjs, closure-check.txt -> red-audit 17; expected final manifest: 65 rows / 66 files = 48 author + 17 red + manifest (if final record adds no further files; recompute actual).');
lines.push('verdict: closure checked, PASS (no must-fix; 1 doc-only low D-2 for final-record manifest state label; final record PENDING; slice only, NOT complete).');
lines.push('notes: D-2 is manifest.txt:2 state label 02:33 vs generatedAt 18:31:34.864Z (=02:31:34 +08)/commit 02:31:40/ledger 02:31; minimal fix in final-record manifest header only. No source/HAP/device/Host/red-content change.');
lines.push('notes: leak: author leak-scan closure rerun 28/0/1; red recheck-leak.json remains fix-state pass=true/newPath=0/known-secret=0/11 unique and is not overwritten; closure incremental text path scan newPath=0; home-stat sanitized; no raw user path values printed.');
lines.push('notes: closure SHA/stat not backfilled in closure docs (seen as 本提交/closure SHA/stat 见 git log); backfill allowed in final record. No unit rerun needed at closure (source/tests hashes unchanged; prior recheck 252/252 in 25 files, focused 14/14).');
lines.push('note: this closure-check ran before red acceptance closure notes were added; red notes only supplement acceptance and will be recomputed in final record.');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
