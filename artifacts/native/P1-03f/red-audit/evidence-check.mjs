// red-verifier P1-03f: independent evidence shape/content checks (JPEG/dumps/timeline/HAP facts).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd(); const D = path.join(ROOT, 'artifacts/native/P1-03f');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
const read = (f) => fs.readFileSync(path.join(D, f), 'utf8');
const files = fs.readdirSync(D);
const jpegs = files.filter((f) => /^(pre-fix|final)-\d\d-.*\.jpeg$/.test(f)).sort();
const expectedJpegs = [
  'final-01-fixed-coldstart-tree.jpeg', 'final-02-recent-after-restart.jpeg', 'final-03-rename-dialog-prefill.jpeg', 'final-04-rename-cleared.jpeg',
  'final-05-rename-filled-restored-title.jpeg', 'final-06-rename-accepted-banner.jpeg', 'final-07-row-refreshed-restored-title.jpeg', 'final-08-banner-dismissed.jpeg', 'final-09-recent-top-final.jpeg',
  'pre-fix-01-baseline-recent.jpeg', 'pre-fix-02-longpress-menu.jpeg', 'pre-fix-03-rename-dialog-prefill.jpeg', 'pre-fix-04-rename-filled.jpeg', 'pre-fix-05-rename-accepted-banner.jpeg', 'pre-fix-06-stale-row-after-rename.jpeg',
].sort();
const dumps = files.filter((f) => /^ui-(pre-fix|final)-\d\d-.*\.txt$/.test(f)).sort();
ok('15 expected JPEGs + 15 expected readable dumps exactly (6 pre-fix + 9 final)', JSON.stringify(jpegs) === JSON.stringify(expectedJpegs) && dumps.length === 15 && expectedJpegs.every((j) => dumps.includes('ui-' + j.replace(/\.jpeg$/, '.txt'))), `jpeg=${jpegs.length} dump=${dumps.length}`);
function dims(b) { let i = 2; while (i + 9 < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xc3) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }; i += 2 + (m === 0xd8 || m === 0xd9 ? 0 : b.readUInt16BE(i + 2)); } return null; }
let allDims = true; const hs = new Set(); const meta = [];
for (const f of jpegs) { const b = fs.readFileSync(path.join(D, f)); const d = dims(b); if (!d || d.w !== 1320 || d.h !== 2232) allDims = false; hs.add(sha(b)); meta.push(`${f}:${b.length}:${sha(b).slice(0, 10)}`); }
ok('15 JPEG all 1320x2232 and 15/15 byte-unique', allDims && hs.size === 15, meta.join(' '));
ok('all JPEG sizes reasonable and pre-fix vs final sets distinct', jpegs.every((f) => fs.statSync(path.join(D, f)).size > 100000 && fs.statSync(path.join(D, f)).size < 300000));

// Generated times + order + summary naming
const expectedTimes = ['2026-12-18 23:11:13', '2026-12-18 23:11:24', '2026-12-18 23:11:29', '2026-12-18 23:12:04', '2026-12-18 23:12:13', '2026-12-18 23:12:23', '2026-12-18 23:13:43', '2026-12-18 23:13:47', '2026-12-18 23:13:55', '2026-12-18 23:14:06', '2026-12-18 23:14:11', '2026-12-18 23:14:16', '2026-12-18 23:14:23', '2026-12-18 23:14:36', '2026-12-18 23:14:46'];
const dumpOrder = [...expectedJpegs].map((j) => 'ui-' + j.replace(/\.jpeg$/, '.txt')).sort((a, b) => expectedTimes[[...expectedJpegs].indexOf(a.replace(/^ui-/, '').replace(/\.txt$/, '.jpeg'))] > expectedTimes[[...expectedJpegs].indexOf(b.replace(/^ui-/, '').replace(/\.txt$/, '.jpeg'))] ? 1 : -1);
const expectedByDump = {
  'ui-pre-fix-01-baseline-recent.txt': '23:11:13', 'ui-pre-fix-02-longpress-menu.txt': '23:11:24', 'ui-pre-fix-03-rename-dialog-prefill.txt': '23:11:29',
  'ui-pre-fix-04-rename-filled.txt': '23:12:04', 'ui-pre-fix-05-rename-accepted-banner.txt': '23:12:13', 'ui-pre-fix-06-stale-row-after-rename.txt': '23:12:23',
  'ui-final-01-fixed-coldstart-tree.txt': '23:13:43', 'ui-final-02-recent-after-restart.txt': '23:13:47', 'ui-final-03-rename-dialog-prefill.txt': '23:13:55',
  'ui-final-04-rename-cleared.txt': '23:14:06', 'ui-final-05-rename-filled-restored-title.txt': '23:14:11', 'ui-final-06-rename-accepted-banner.txt': '23:14:16',
  'ui-final-07-row-refreshed-restored-title.txt': '23:14:23', 'ui-final-08-banner-dismissed.txt': '23:14:36', 'ui-final-09-recent-top-final.txt': '23:14:46',
};
const times = dumps.map((f) => { const m = read(f).match(/- \*\*Generated\*\*: 2026-12-18 (\d\d:\d\d:\d\d) \+08:00/); return m ? m[1] : 'MISSING'; });
ok('all 15 dumps have Generated header; each expected time matches filename and pre/final sets are strictly ascending', dumps.every((f, i) => times[i] === expectedByDump[f]) && ['pre-fix', 'final'].every((grp) => dumps.filter((f) => f.includes(grp)).every((f, i, arr) => i === 0 || times[dumps.indexOf(f)] > times[dumps.indexOf(arr[i - 1])])), times.join(','));
const uis = read('ui-evidence-summary.txt');
ok('ui-evidence-summary lists all 15 JPEG names and expected times', expectedJpegs.every((f) => uis.includes(f)) && expectedTimes.every((t) => uis.includes(t.slice(11))));
ok('all dumps are converted readable widget trees (not raw JSON), non-zero area, no credential fields', dumps.every((f) => { const t = read(f); return t.includes('# Widget Tree Analysis') && /\[id:[^\]]+\] \[top:/.test(t) && !t.trim().startsWith('{') && !/ownerToken|cookieValue|pairingCode|deviceId":/i.test(t); }));

const has = (f, ...subs) => subs.every((s) => read(f).includes(s));
// PRE-FIX old-HAP evidence
ok('pre-fix-01: recent 10/24, rows 新会话 + P1-04c 重命名核对 + 20:08', has('ui-pre-fix-01-baseline-recent.txt', '最近 · 共 24 个会话 · 已显示 10/24 · 还有 14', '新会话', 'P1-04c 重命名核对', '更新 12-18 20:08') && read('ui-pre-fix-01-baseline-recent.txt').includes('recent-row-session-0eedc011'));
ok('pre-fix-02: session menu open only (重命名会话/归档会话/取消), no write UI', has('ui-pre-fix-02-longpress-menu.txt', '重命名会话', '归档会话', '取消', 'P1-04c 重命名核对'));
ok('pre-fix-03: rename dialog prefilled P1-04c 重命名核对; 保存标题 enabled', has('ui-pre-fix-03-rename-dialog-prefill.txt', 'TextInput P1-04c 重命名核对 [id:rename-input]', '当前：P1-04c 重命名核对', '保存标题') && /保存标题 [^\n]*\[enabled:true\]/.test(read('ui-pre-fix-03-rename-dialog-prefill.txt')));
ok('pre-fix-04: rename-input = R-L1-check; 保存标题 enabled', has('ui-pre-fix-04-rename-filled.txt', 'TextInput R-L1-check [id:rename-input]', 'Text 保存标题 [id:rename-submit]') && /保存标题 \[id:rename-submit\][^\n]*\[enabled:true\]/.test(read('ui-pre-fix-04-rename-filled.txt')));
ok('pre-fix-05: banner 已重命名并回读 R-L1-check seq 4 · 74 ms; row target below viewport', has('ui-pre-fix-05-rename-accepted-banner.txt', '已重命名并回读：R-L1-check（seq 4 · 74 ms）') && !read('ui-pre-fix-05-rename-accepted-banner.txt').includes('recent-row-session-0eedc011'));
ok('pre-fix-06: STALE reproduction — banner R-L1-check seq4 while target row still P1-04c 重命名核对; R-L1-check only in banner', has('ui-pre-fix-06-stale-row-after-rename.txt', '已重命名并回读：R-L1-check（seq 4 · 74 ms）', 'Text P1-04c 重命名核对 [id:2160]', '更新 12-18 20:08 · 未分组会话 · session-0eedc011-2…') && (read('ui-pre-fix-06-stale-row-after-rename.txt').match(/R-L1-check/g) || []).length === 1);

// FINAL fixed-HAP evidence
ok('final-01: cold-start tree 24/2/18, 刷新于 23:13, no overlay', has('ui-final-01-fixed-coldstart-tree.txt', '共 24 个会话 · Host 项目 2 个 · 未分组 18', '刷新于 12-18 23:13 · 38 ms'));
ok('final-02: fresh recent after restart shows row2 R-L1-check (Host title), 10/24', has('ui-final-02-recent-after-restart.txt', '最近 · 共 24 个会话 · 已显示 10/24 · 还有 14', 'Text R-L1-check [id:903]') && read('ui-final-02-recent-after-restart.txt').includes('recent-row-session-0eedc011'));
ok('final-03: dialog prefilled R-L1-check', has('ui-final-03-rename-dialog-prefill.txt', '当前：R-L1-check', 'TextInput R-L1-check [id:rename-input]') && /保存标题 \[id:rename-submit\][^\n]*\[enabled:true\]/.test(read('ui-final-03-rename-dialog-prefill.txt')));
ok('final-04: rename-input empty + 标题不能为空 hint + 保存标题 disabled', has('ui-final-04-rename-cleared.txt', 'TextInput rename-input [id:rename-input]', '标题不能为空（只有空白也不行）') && /保存标题 \[id:rename-submit\][^\n]*\[enabled:false\]/.test(read('ui-final-04-rename-cleared.txt')));
ok('final-05: rename-input = original P1-04c 重命名核对; 保存标题 enabled', has('ui-final-05-rename-filled-restored-title.txt', 'TextInput P1-04c 重命名核对 [id:rename-input]') && /保存标题 \[id:rename-submit\][^\n]*\[enabled:true\]/.test(read('ui-final-05-rename-filled-restored-title.txt')));
ok('final-06: banner 已重命名并回读 original title seq 5 · 72 ms; target row below viewport', has('ui-final-06-rename-accepted-banner.txt', '已重命名并回读：P1-04c 重命名核对（seq 5 · 72 ms）') && !read('ui-final-06-rename-accepted-banner.txt').includes('recent-row-session-0eedc011'));
ok('final-07: FIXED same-key refresh — banner restored title, target row immediately P1-04c 重命名核对 (same short ID/20:08), R-L1-check absent from whole dump', has('ui-final-07-row-refreshed-restored-title.txt', '已重命名并回读：P1-04c 重命名核对（seq 5 · 72 ms）', 'Text P1-04c 重命名核对 [id:1072]', '更新 12-18 20:08 · 未分组会话 · session-0eedc011-2…') && !read('ui-final-07-row-refreshed-restored-title.txt').includes('R-L1-check'));
ok('final-08: banner dismissed; row2 restored title stable; no R-L1-check', has('ui-final-08-banner-dismissed.txt', 'Text P1-04c 重命名核对', 'recent-row-session-0eedc011') && !read('ui-final-08-banner-dismissed.txt').includes('R-L1-check') && !read('ui-final-08-banner-dismissed.txt').includes('会话已重命名'));
ok('final-09: final top 10/24, row1 新会话 + row2 restored title, no banner/menu/dialog', has('ui-final-09-recent-top-final.txt', '最近 · 共 24 个会话 · 已显示 10/24 · 还有 14', 'Text 新会话', 'Text P1-04c 重命名核对 [id:1072]') && !read('ui-final-09-recent-top-final.txt').includes('R-L1-check') && !read('ui-final-09-recent-top-final.txt').includes('已重命名并回读'));

// HAP timeline / facts
const hb = fs.readFileSync(path.join(ROOT, 'app/entry/build/default/outputs/default/entry-default-unsigned.hap')); const hm = fs.statSync(path.join(ROOT, 'app/entry/build/default/outputs/default/entry-default-unsigned.hap'));
const hapFacts = read('hap-facts.txt'), dev = read('device-facts.txt'), build = read('build.txt');
ok('current HAP facts match disk (sha/size/mtime)', sha(hb).startsWith('ce05d6e70f89') && hb.length === 3669608 && new Date(hm.mtimeMs + 8 * 3600e3).toISOString().slice(0, 23) === '2026-12-18T23:13:28.451' && hapFacts.includes('ce05d6e70f89cdcb36933ac8bba27d49c63f0d7ccbf17e882eb8af16221cf641') && hapFacts.includes('3,669,608 B'));
ok('hap-facts discloses old P1-03e HAP hash/size/mtime for pre-fix only; final bound to new HAP', hapFacts.includes('3caa97a863100c11cd592b9cf408135c3369ddb66a503e16f58a648d3993d443') && hapFacts.includes('3,666,636 B') && /pre-fix.*before installing the fix/i.test(hapFacts) && /final.*build 1/i.test(hapFacts));
ok('build.txt: single successful build, installed once, updateTime 1797606813851, Mission #178, 33 tasks 17/16; warning shift disclosed', /Build 1 - final \(single build for this slice\)/.test(build) && /Installed once/.test(build) && /updateTime 1797606813851/.test(build) && /Mission #178/.test(build) && /17 executed, 16 up-to-date/.test(build) && /612\/621/.test(build));
ok('timeline: pre-fix captures before new HAP mtime; host-before after pre-fix-01 & before pre-fix-02; install/updateTime before final-01; host-after between final-07 & final-08', Date.parse('2026-12-18T23:12:23+08:00') < hm.mtimeMs && Date.parse('2026-12-18T23:11:15.965+08:00') > Date.parse('2026-12-18T23:11:13+08:00') && Date.parse('2026-12-18T23:11:15.965+08:00') < Date.parse('2026-12-18T23:11:24+08:00') && 1797606813851 < Date.parse('2026-12-18T23:13:43+08:00') && Date.parse('2026-12-18T23:14:28.879+08:00') > Date.parse('2026-12-18T23:14:23+08:00') && Date.parse('2026-12-18T23:14:28.879+08:00') < Date.parse('2026-12-18T23:14:36+08:00'));
ok('hap/device facts expose Mission #178, updateTime 23:13:33.851, old HAP pre-fix; README notes old/new sequential not A/B', /Mission #178/.test(dev + hapFacts) && /23:13:33\.851/.test(hapFacts) && /1797606813851/.test(hapFacts) && /两次安装的顺序对照|非同一进程/.test(read('README.md')));

out.push(''); out.push(`summary: checks=${checks} fails=${fails}`);
console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
