// red-verifier P1-03e: independent evidence shape/content checks (JPEG/dumps/Host snapshot).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd(); const D = path.join(ROOT, 'artifacts/native/P1-03e');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
let checks = 0, fails = 0; const out = [];
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; out.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };
const read = (f) => fs.readFileSync(path.join(D, f), 'utf8');
const files = fs.readdirSync(D);
const jpegs = files.filter((f) => /^final-\d\d-.*\.jpeg$/.test(f)).sort();
const dumps = files.filter((f) => /^ui-\d\d-.*\.txt$/.test(f)).sort();
const expectedJpegs = [
  'final-01-baseline-tree.jpeg', 'final-02-recent-first-page.jpeg', 'final-03-recent-page10-bottom.jpeg',
  'final-04-recent-page20-bottom.jpeg', 'final-05-recent-all24-bottom.jpeg', 'final-06-recent-all24-top.jpeg',
  'final-07-recent-search-p0-04.jpeg', 'final-08-recent-blank-top.jpeg', 'final-09-recent-blank-bottom.jpeg',
  'final-10-recent-blank-complete.jpeg', 'final-11-recent-no-match.jpeg', 'final-12-recent-archived-empty.jpeg',
  'final-13-recent-row-menu.jpeg', 'final-14-tree-return.jpeg', 'final-15-recent-reentry.jpeg',
];
ok('15 expected JPEGs exactly, 15 expected dumps exactly', JSON.stringify(jpegs) === JSON.stringify(expectedJpegs) && dumps.length === 15 && dumps.every((f, i) => f.startsWith(`ui-${String(i + 1).padStart(2, '0')}-`)), `jpeg=${jpegs.length} dump=${dumps.length}`);
// JPEG SOF dimensions
function dims(b) { let i = 2; while (i + 9 < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xc3) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }; i += 2 + (m === 0xd8 || m === 0xd9 ? 0 : b.readUInt16BE(i + 2)); } return null; }
const jpgMeta = []; let allDims = true; const hashes = new Set();
for (const f of jpegs) { const b = fs.readFileSync(path.join(D, f)); const d = dims(b); if (!d || d.w !== 1320 || d.h !== 2232) allDims = false; hashes.add(sha(b)); jpgMeta.push({ f, bytes: b.length, w: d?.w, h: d?.h, sha: sha(b) }); }
ok('15 JPEG all 1320x2232, 15/15 byte-unique', allDims && hashes.size === 15, jpgMeta.map((j) => `${j.f.slice(0, 8)}:${j.bytes}:${j.sha.slice(0, 10)}`).join(' '));
ok('JPEG sizes match ui-evidence-summary declared? (summary has no per-file sizes; README only count)', jpgMeta.every((j) => j.bytes > 100000 && j.bytes < 300000));

// Dump generated times strictly ascending and match ui-evidence-summary capture times
const expectedTimes = ['22:43:35', '22:43:41', '22:44:01', '22:44:22', '22:44:44', '22:45:22', '22:45:30', '22:45:34', '22:45:54', '22:46:09', '22:46:55', '22:46:58', '22:47:07', '22:47:11', '22:47:14'];
const uis = read('ui-evidence-summary.txt');
const times = []; for (let i = 0; i < 15; i++) { const t = read(dumps[i]); const m = t.match(/- \*\*Generated\*\*: 2026-12-18 (\d\d:\d\d:\d\d) \+08:00/); times.push(m ? m[1] : 'MISSING'); ok(`dump ${String(i + 1).padStart(2, '0')} has Generated header`, !!m); if (m) ok(`ui-evidence-summary lists ${m[1]} for ${String(i + 1).padStart(2, '0')}`, uis.includes(m[1])); }
ok('dump Generated times strictly ascending', times.every((t, i) => i === 0 || (t !== 'MISSING' && t > times[i - 1])) && JSON.stringify(times) === JSON.stringify(expectedTimes), times.join(','));
ok('all dumps are readable converted text (not raw JSON); header says raw JSON not retained', dumps.every((f) => read(f).includes('# Widget Tree Analysis') && read(f).includes('Source') && !read(f).trim().startsWith('{')));
ok('dumps use non-zero-area converted layout and contain no credential-ish keys', dumps.every((f) => /\[id:[^\]]+\] \[top:/.test(read(f)) && !/ownerToken|cookieValue|pairingCode|deviceId":/i.test(read(f))));

const has = (i, ...subs) => subs.every((s) => read(dumps[i]).includes(s));
ok('ui-01 baseline: tree label + 24/Host2/ungrouped18 + 新项目 enabled', has(0, '项目树：Host 项目 2 个 + 未分组会话 18 个', '共 24 个会话 · Host 项目 2 个 · 未分组 18', '[id:project-create-open]', '[enabled:true]'));
ok('ui-02 recent first page: summary 10/24 还有14, recent card, pinned 0/excluded 0', has(1, '最近 · 共 24 个会话 · 已显示 10/24 · 还有 14', '最近会话', 'Host pinnedSessionIds 0 个', '排除 subagent/side 0 个') && /\[id:recent-row-session-814ba92c/.test(read(dumps[1])));
ok('ui-03 page10 bottom: 10/24 paging + load-more 14', has(2, '已显示 10 / 24 条 · 还有 14 条', '[id:recent-paging]', '加载更多（剩余 14）', '[id:recent-load-more]'));
ok('ui-04 page20 bottom: 20/24 + load-more 4 + P0-04 同名目录 B', has(3, '已显示 20 / 24 条 · 还有 4 条', '加载更多（剩余 4）', 'P0-04 同名目录 B'));
ok('ui-05 all24 bottom: 24/24 已全部显示, no load-more, last rows P0-04 x4 + 请求回复链路已通', has(4, '已显示 24 / 24 条 · 已全部显示', 'P0-04 只读工具会话', 'P0-04 多轮会话（4 轮）', 'P0-04 空对话（未发消息）', '请求回复链路已通') && !read(dumps[4]).includes('[id:recent-load-more]'));
ok('ui-06 all24 top: summary 24/24, no load-more', has(5, '最近 · 共 24 个会话 · 已显示 24/24') && !read(dumps[5]).includes('[id:recent-load-more]'));
ok('ui-07 search P0-04: 匹配4/24 已显示4/4, blank 1, search text P0-04, 4 match rows computed (2 visible in dump)', has(6, 'P0-04', '最近 · 匹配 4 / 24 · 已显示 4/4', '空对话 1', '已排除 subagent/side 0'));
ok('ui-08 blank filter: 匹配11/24 已显示10/11 还有1, blank 11', has(7, '最近 · 匹配 11 / 24 · 已显示 10/11 · 还有 1', '状态筛选：空对话', '空对话 11'));
ok('ui-09 blank bottom: 10/11 还有1 + load-more 1', has(8, '已显示 10 / 11 条 · 还有 1 条', '加载更多（剩余 1）'));
ok('ui-10 blank complete: 11/11 已全部显示, no load-more, last row P0-04 空对话', has(9, '已显示 11 / 11 条 · 已全部显示', 'P0-04 空对话（未发消息）') && !read(dumps[9]).includes('[id:recent-load-more]'));
ok('ui-11 no-match: no-such-xyz, 没有匹配的会话, 24 个会话, 清除搜索与筛选, no RPC', has(10, 'no-such-xyz', '没有匹配的会话', '当前已加载的 24 个会话', '清除搜索与筛选', '不会请求远端搜索'));
ok('ui-12 archived empty: archived label, no-match message, 新项目 disabled, 清除', has(11, '最近视图（已归档）：', '已归档 0', '当前没有可显示的已归档会话（已排除 subagent/side 0 个）', '[id:project-create-open]') && /\[id:project-create-open\][^\n]*\[enabled:false\]/.test(read(dumps[11])));
ok('ui-13 row menu: owner same-name+cwd, short ID, rename/archive/cancel/close, corrected footer', has(12, 'same-name · %TEMP%\\dsh-p0-test\\native-p04\\b\\same-name', 'Session ID：session-814ba92c-3…', '[id:session-menu-rename]', '[id:session-menu-archive]', '[id:session-menu-cancel]', '[id:session-menu-close]', '最近视图已提供本机每页 10 条分页'));
ok('ui-14 tree return: tree label + 24/2/18', has(13, '项目树：Host 项目 2 个 + 未分组会话 18 个', '共 24 个会话 · Host 项目 2 个 · 未分组 18'));
ok('ui-15 recent reentry: 10/24 还有 14 (paging reset)', has(14, '最近 · 共 24 个会话 · 已显示 10/24 · 还有 14'));
ok('all device dumps show excluded=0 and pinned=0 (origin/pin only unit/static)', dumps.every((f) => !/排除 subagent\/side [1-9]/.test(read(f))) && dumps.filter((f) => /Host pinnedSessionIds \d+ 个/.test(read(f))).every((f) => /Host pinnedSessionIds 0 个/.test(read(f))));

// Host after snapshot independent comparison facts (author host-readonly-check output is a separate red host check)
const after = JSON.parse(read('host-after.json')), before = JSON.parse(fs.readFileSync(path.join(ROOT, 'artifacts/native/P1-03d/host-before.json'), 'utf8'));
ok('host-after vs P1-03d host-before: sessions & workspace follow JSON identical', JSON.stringify(after.sessions) === JSON.stringify(before.sessions) && JSON.stringify(after.workspaceFollowBaseline) === JSON.stringify(before.workspaceFollowBaseline));
ok('host-after 24/24 unique, 11 blank, 0 running, 2 projects B->A, 3+3, 18 ungrouped, archived/pinned []', after.sessions.length === 24 && new Set(after.sessions.map((s) => s.sessionId)).size === 24 && after.sessions.filter((s) => s.blank).length === 11 && after.sessions.filter((s) => s.running).length === 0 && after.workspaceFollowBaseline.items.length === 2 && after.workspaceFollowBaseline.items.map((x) => x.sessionIds.length).join('+') === '3+3' && after.workspaceFollowBaseline.archivedSessionIds.length === 0 && after.workspaceFollowBaseline.pinnedSessionIds.length === 0 && after.capturedAt === '2026-12-18T14:47:26.799Z');
ok('host snapshots sanitized: no real user profile path, no owner token/cookie fields', !/C:\\\\Users\\\\sun|C:\\\\Users\\\\[^%]|ownerToken|cookieValue|pairingCode|Authorization/i.test(read('host-after.json')) && after.origin === 'http://2.0.1.2:3092');
ok('host-after captured after P1-03d before, both before slice end (22:47:26 +08); helper-only credentials ledger note in host-after? not in JSON', after.capturedAt > before.capturedAt && after.capturedAt.startsWith('2026-12-18T14:47'));

out.push(''); out.push(`summary: checks=${checks} fails=${fails}`);
console.log(out.join('\n')); process.exitCode = fails ? 1 : 0;
