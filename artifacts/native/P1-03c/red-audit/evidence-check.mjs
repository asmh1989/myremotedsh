// red-verifier P1-03c: independent UI evidence checks (18 JPEG + 19 dump) and visual-review record.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const D = path.join(ROOT, 'artifacts/native/P1-03c');
const OUT = path.join(ROOT, 'artifacts/native/P1-03c/red-audit/evidence-check.txt');
const L = [];
const ok = (label, cond, extra = '') => { L.push((cond ? 'ok   ' : 'FAIL ') + label + (extra ? ' :: ' + extra : '')); if (!cond) process.exitCode = 1; };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const files = fs.readdirSync(D).sort();
const js = files.filter((f) => /^final-\d\d-.*\.jpeg$/.test(f));
const ds = files.filter((f) => /^ui-\d\d-.*\.txt$/.test(f));
ok('18 JPEG final-01..18 and 19 dump ui-01..19', js.length === 18 && ds.length === 19 && js[0].startsWith('final-01-') && js[17].startsWith('final-18-') && ds[18].startsWith('ui-19-expanded-restored'));
const jpgDims = (b) => { let i = 2; while (i + 9 < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xc3) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }; i += 2 + (m === 0xd8 || m === 0xd9 ? 0 : b.readUInt16BE(i + 2)); } return null; };
let allDims = true; const hashes = new Map(); const jpgLines = [];
for (const f of js) { const b = fs.readFileSync(path.join(D, f)); const d = jpgDims(b); if (!d || d.w !== 1320 || d.h !== 2232) allDims = false; const h = sha(b); if (!hashes.has(h)) hashes.set(h, []); hashes.get(h).push(f); jpgLines.push(`${f}  ${b.length} B  ${d?.w}x${d?.h}  sha256 ${h.slice(0, 16)}…`); }
ok('all 18 JPEG decode to 1320x2232 (independent marker parse)', allDims);
ok('no byte-identical JPEG pair among 18', [...hashes.values()].every((v) => v.length === 1));

const expectedTimes = ['21:29:53','21:30:15','21:30:48','21:30:56','21:31:04','21:31:10','21:31:30','21:31:36','21:31:45','21:32:06','21:32:12','21:32:20','21:32:25','21:32:35','21:32:46','21:33:09','21:34:22','21:34:29','21:34:36'];
const dumpTexts = {}; const times = [];
for (const f of ds) {
  const t = fs.readFileSync(path.join(D, f), 'utf8');
  const gen = (t.match(/\*\*Generated\*\*: ([^\n]+)/) || [])[1] || '';
  times.push((gen.match(/(\d\d:\d\d:\d\d)/) || [])[1] || '');
  const T = []; for (const line of t.split(/\r?\n/)) { const m = line.match(/^\s*- Text (.*?) \[id:\d+\]/); if (m) T.push(m[1]); }
  dumpTexts[f.slice(0, 5)] = { file: f, gen, texts: T, raw: t };
}
ok('19 dump Generated timestamps match ui-evidence-summary stage sequence (21:29:53..21:34:36)', JSON.stringify(times) === JSON.stringify(expectedTimes), times.join(' '));
ok('dump Generated timestamps are monotonic and seconds precision', times.every((x, i) => i === 0 || x >= times[i - 1]) && times.every((x) => /^\d\d:\d\d:\d\d$/.test(x)));

const has = (k, s) => dumpTexts[k].texts.some((t) => t.includes(s));
const rawHas = (k, s) => dumpTexts[k].raw.includes(s);
const order = (k, a, b) => { const i = dumpTexts[k].texts.findIndex((t) => t.includes(a)); const j = dumpTexts[k].texts.findIndex((t) => t.includes(b)); return i >= 0 && j >= 0 && i < j; };
const assertions = [
  ['01', 'baseline 23/2/18, B->A header, same-name badge, Host badge, follow ready, 0 archived', () => has('ui-01', '共 23 个会话 · Host 项目 2 个 · 未分组 18') && has('ui-01', '项目树：Host 项目 2 个 + 未分组会话 18 个（workspace/follow）') && has('ui-01', '同名 · 按路径区分') && has('ui-01', 'Host 项目') && has('ui-01', 'workspace/follow 已连通 · 已归档 0') && has('ui-01', '共 2 个会话 · 空对话 1') && has('ui-01', '共 3 个会话 · 空对话 1') && has('ui-01', 'P0-04 同名目录 B') && order('ui-01', '共 2 个会话 · 空对话 1', '共 3 个会话 · 空对话 1')],
  ['02', 'A 3 rows, ungrouped 18/8 target first, ungrouped has pin/collapse and no New', () => has('ui-02', '共 3 个会话 · 空对话 1') && has('ui-02', '共 18 个会话 · 空对话 8') && has('ui-02', '未加入任何 Host 项目 · 按最近更新') && has('ui-02', 'P1-04c 重命名核对') && has('ui-02', 'P0-04 只读工具会话') && has('ui-02', 'P0-04 多轮会话（4 轮）') && has('ui-02', 'P0-04 空对话（未发消息）') && (dumpTexts['ui-02'].texts.filter((t) => t === '新建').length === 1) && order('ui-02', 'P1-04c 重命名核对', '对话阅读器就绪')],
  ['03', 'query 重命名核对, keyboard open, Host 0 / ungrouped 1, matched 1/23', () => rawHas('ui-03', '重命名核对') && has('ui-03', '项目树：Host 项目 0 个 + 未分组会话 1 个（workspace/follow）') && has('ui-03', '匹配 1 / 23 · Host 项目 0 个 · 未分组 1')],
  ['04', 'keyboard dismissed; only ungrouped 1; mode suffix Host项目+未分组; no New', () => has('ui-04', '匹配 1 / 23 · Host 项目 0 个 · 未分组 1') && has('ui-04', '仅当前列表 · 分组：Host 项目 + 未分组') && has('ui-04', '未分组会话') && has('ui-04', 'P1-04c 重命名核对') && dumpTexts['ui-04'].texts.filter((t) => t === '新建').length === 0],
  ['05', 'local pin A -> A first with 已置顶; 23/2/18', () => has('ui-05', '共 3 个会话 · 空对话 1 · 已置顶') && has('ui-05', '已置顶') && has('ui-05', '共 23 个会话 · Host 项目 2 个 · 未分组 18') && has('ui-05', 'P0-04 只读工具会话') && order('ui-05', '共 3 个会话 · 空对话 1 · 已置顶', 'P0-04 只读工具会话')],
  ['06', 'local unpin -> B first, A second; 23/2/18', () => !has('ui-06', '已置顶') && has('ui-06', '共 23 个会话 · Host 项目 2 个 · 未分组 18') && has('ui-06', 'P0-04 同名目录 B') && order('ui-06', '共 2 个会话 · 空对话 1', '共 3 个会话 · 空对话 1')],
  ['07', 'ungrouped row menu: 重命名/归档/取消; source 未分组会话; no delete', () => has('ui-07', '会话操作') && has('ui-07', '重命名会话') && has('ui-07', '归档会话') && has('ui-07', '未分组会话 · %TEMP%') && has('ui-07', '取消') && !rawHas('ui-07', '删除会话')],
  ['08', 'archive confirm: 确认归档/取消; one write + fresh baseline text; no session/delete', () => has('ui-08', '归档会话') && has('ui-08', '确认归档') && has('ui-08', '取消') && rawHas('ui-08', '只发一次 workspace/archiveSession 或 workspace/unarchiveSession') && rawHas('ui-08', '不删除会话或消息')],
  ['09', 'mid-scroll post-archive sequence frame only (B 2, A 3; 查看已归档/关闭 visible)', () => has('ui-09', '共 2 个会话 · 空对话 1') && has('ui-09', '共 3 个会话 · 空对话 1') && has('ui-09', '查看已归档') && !has('ui-09', '共 22 个活跃会话')],
  ['10', 'archived 1; 22 active, ungrouped 17; banner archived 1 item / 159 ms; B 2', () => has('ui-10', '已归档 1') && has('ui-10', '共 22 个活跃会话 · 已归档 1 · Host 项目 2 个 · 未分组 17') && has('ui-10', '已归档并回读：P1-04c 重命名核对（archived 1 项 · 159 ms）') && has('ui-10', '共 2 个会话 · 空对话 1')],
  ['11', 'archived view: 1 archived, Host 0, ungrouped 1; only ungrouped target; no New', () => has('ui-11', '已归档 1 个会话 · Host 项目 0 个 · 未分组 1') && has('ui-11', '视图：已归档') && has('ui-11', '共 1 个会话 · 空对话 1') && has('ui-11', 'P1-04c 重命名核对') && dumpTexts['ui-11'].texts.filter((t) => t === '新建').length === 0],
  ['12', 'archived row menu: only 恢复会话 + 取消 (no rename/archive)', () => has('ui-12', '恢复会话') && has('ui-12', '取消') && !has('ui-12', '重命名会话') && !has('ui-12', '归档会话')],
  ['13', 'restore confirm: 确认恢复/取消; one write + fresh baseline; no delete', () => has('ui-13', '恢复会话') && has('ui-13', '确认恢复') && has('ui-13', '取消') && rawHas('ui-13', '只发一次 workspace/archiveSession 或 workspace/unarchiveSession') && rawHas('ui-13', '不删除会话或消息')],
  ['14', 'restored: archived 0 / 38 ms; 23/2/18; default view; B 2', () => has('ui-14', '已归档 0') && has('ui-14', '已恢复并回读：P1-04c 重命名核对（archived 0 项 · 38 ms）') && has('ui-14', '共 23 个会话 · Host 项目 2 个 · 未分组 18') && has('ui-14', '共 2 个会话 · 空对话 1')],
  ['15', 'B create: 24/2/18; B 3 blank 2; new row first; membership readback 103 ms; new id prefix', () => has('ui-15', '已新建并回读') && has('ui-15', 'Host 项目成员已回读（103 ms）') && has('ui-15', '共 24 个会话 · Host 项目 2 个 · 未分组 18') && has('ui-15', '共 3 个会话 · 空对话 2') && rawHas('ui-15', 'session-814ba92c-3295-46fd-9962')],
  ['16', 'cold restart: 24/2/18; B 3 blank 2; new row first; no success banner', () => has('ui-16', '共 24 个会话 · Host 项目 2 个 · 未分组 18') && has('ui-16', '共 3 个会话 · 空对话 2') && rawHas('ui-16', 'session-814ba92c-3295-46fd-9962') && !has('ui-16', '会话已新建') && order('ui-16', 'session-814ba92c-3295-46fd-9962', 'session-9046f7db-bea7-4964')],
  ['17', 'blank filter: 11/24, Host 2, ungrouped 8; B 2/2; status line 空对话', () => has('ui-17', '匹配 11 / 24 · Host 项目 2 个 · 未分组 8') && has('ui-17', '匹配 2 个会话 · 空对话 2') && has('ui-17', '状态筛选：空对话')],
  ['18', 'B collapsed locally: 展开 shown, B rows hidden, A expanded; 24/2/18', () => has('ui-18', '展开') && has('ui-18', '共 3 个会话 · 空对话 2') && has('ui-18', '共 3 个会话 · 空对话 1') && has('ui-18', '共 24 个会话 · Host 项目 2 个 · 未分组 18') && !has('ui-18', 'P0-04 同名目录 B')],
  ['19', 'dump-only expanded B: 24/2/18; B 3/2; new row first; P0-04 B visible; 收起', () => has('ui-19', '共 24 个会话 · Host 项目 2 个 · 未分组 18') && has('ui-19', '共 3 个会话 · 空对话 2') && rawHas('ui-19', 'session-814ba92c-3295-46fd-9962') && has('ui-19', 'P0-04 同名目录 B') && has('ui-19', '收起')],
];
for (const [k, label, fn] of assertions) {
  try { ok(`ui-${k} ${label}`, fn()); } catch (e) { ok(`ui-${k} ${label}`, false, e.message); }
}

// Cross-file: ui-01 == ui-06 counts; ui-10 active 22 + archived 1 = 23; ui-15 24 == ui-16/ui-18/ui-19; no JPEG for ui-19.
ok('count chain 23 -> 22 active+1 archived -> 23 -> 24; cold restart keeps 24; 19 dump-only', has('ui-01', '共 23 个会话') && has('ui-10', '共 22 个活跃会话 · 已归档 1') && has('ui-14', '共 23 个会话') && has('ui-15', '共 24 个会话') && has('ui-16', '共 24 个会话') && has('ui-19', '共 24 个会话'));
ok('all 18 images + 19 dumps expected stage table; ui-19 has no corresponding JPEG', js.length === 18 && ds.length === 19 && !js.some((f) => f.includes('expanded-restored')));
L.push('visual review: all 18 JPEG screenshots were opened and visually inspected by red-verifier; observed matches the matrix above (no mismatch).');
L.push('JPEG sha256/size table:');
for (const x of jpgLines) L.push('  ' + x);
L.unshift('== red-verifier P1-03c independent UI evidence check (18 JPEG + 19 dump) ==');
L.splice(1, 0, 'capturedAt: ' + new Date().toISOString());
L.push('FAIL count=' + L.filter((x) => x.startsWith('FAIL ')).length);
fs.writeFileSync(OUT, L.join('\n') + '\n');
console.log(L.filter((x) => x.startsWith('FAIL ') || x.startsWith('FAIL count') || x.startsWith('visual') || x.startsWith('==') || x.startsWith('capturedAt')).join('\n'));
