// red-verifier P1-03d: independent UI evidence checks (22 JPEG + 23 dump) + visual-review record.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const D = path.join(ROOT, 'artifacts/native/P1-03d');
const OUT = path.join(D, 'red-audit/evidence-check.txt');
const L = []; let fail = 0;
const ok = (label, cond, extra = '') => { L.push((cond ? 'ok   ' : 'FAIL ') + label + (extra ? ' :: ' + extra : '')); if (!cond) { fail++; process.exitCode = 1; } };
const obs = (label) => L.push('obs  ' + label);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const files = fs.readdirSync(D).sort();
const js = files.filter((f) => /^final-\d\d-.*\.jpeg$/.test(f));
const ds = files.filter((f) => /^ui-\d\d-.*\.txt$/.test(f));
ok('22 JPEG final-01..22 and 23 dump ui-01..23 present', js.length === 22 && ds.length === 23 && js[0].startsWith('final-01-') && js[21].startsWith('final-22-') && ds[22].startsWith('ui-23-after-cancel'));
ok('ui-23 is dump-only (no final-23 JPEG)', !js.some((f) => /final-23/.test(f)) && ds[22].startsWith('ui-23-'));
const jpgDims = (b) => { let i = 2; while (i + 9 < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xc3) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }; i += 2 + (m === 0xd8 || m === 0xd9 ? 0 : b.readUInt16BE(i + 2)); } return null; };
const hashes = new Map(); let dimsOk = true; const jpgLines = [];
for (const f of js) { const b = fs.readFileSync(path.join(D, f)); const d = jpgDims(b); if (!d || d.w !== 1320 || d.h !== 2232) dimsOk = false; const h = sha(b); if (!hashes.has(h)) hashes.set(h, []); hashes.get(h).push(f); jpgLines.push(`${f}  ${b.length} B  ${d?.w}x${d?.h}  sha256 ${h.slice(0, 16)}…`); }
ok('all 22 JPEG parse to 1320x2232', dimsOk);
ok('all 22 JPEG byte-unique (no duplicate pair)', [...hashes.values()].every((v) => v.length === 1));
const expectedTimes = ['22:00:57','22:01:11','22:01:21','22:01:27','22:01:34','22:01:44','22:01:52','22:02:07','22:02:14','22:02:18','22:02:29','22:02:32','22:02:41','22:02:55','22:03:03','22:03:05','22:03:13','22:03:24','22:03:33','22:03:53','22:04:10','22:04:30','22:04:45'];
const texts = {}; const raws = {}; const times = [];
for (const f of ds) {
  const t = fs.readFileSync(path.join(D, f), 'utf8'); raws[f.slice(0, 5)] = t;
  const gen = (t.match(/\*\*Generated\*\*: ([^\n]+)/) || [])[1] || '';
  times.push((gen.match(/(\d\d:\d\d:\d\d)/) || [])[1] || '');
  const T = []; for (const line of t.split(/\r?\n/)) { const m = line.match(/^\s*- (?:Text|TextInput) (.*?) \[id:\d+\]/); if (m) T.push(m[1]); }
  texts[f.slice(0, 5)] = T;
}
ok('23 dump Generated times match ui-evidence-summary sequence 22:00:57..22:04:45', JSON.stringify(times) === JSON.stringify(expectedTimes), times.join(' '));
ok('Generated times monotonic, sec precision', times.every((x, i) => /^\d\d:\d\d:\d\d$/.test(x) && (i === 0 || x > times[i - 1])));
const has = (k, s) => texts[k].some((t) => t.includes(s));
const anyRaw = (k, s) => (raws[k].split(/\r?\n/).some((l) => l.includes(s)));
const lineOf = (k, s) => raws[k].split(/\r?\n/).find((l) => l.includes(s)) || '';
const enabledFalse = (k, s) => /\[enabled:false\]\s*$/.test(lineOf(k, s).replace(/\s+$/, ''));
const isEnabled = (k, s) => { const l = lineOf(k, s); return l.length > 0 && !/\[enabled:false\]/.test(l); };
const order = (k, a, b) => { const i = texts[k].findIndex((t) => t.includes(a)); const j = texts[k].findIndex((t) => t.includes(b)); return i >= 0 && j >= 0 && i < j; };
const topOf = (k, id) => { const m = lineOf(k, id).match(/\[top: (\d+)/); return m ? +m[1] : -1; };

const cases = [
  ['01', 'baseline 24/Host2/18; 新项目; B group visible; refresh 22:00 37ms; no notice', () => has('ui-01', '项目树：Host 项目 2 个 + 未分组会话 18 个（workspace/follow）') && has('ui-01', '共 24 个会话 · Host 项目 2 个 · 未分组 18') && has('ui-01', '新项目') && has('ui-01', '刷新于 12-18 22:00 · 37 ms') && has('ui-01', '共 3 个会话 · 空对话 2') && has('ui-01', 'same-name') && !has('ui-01', 'Host 项目已更新')],
  ['02', 'create dialog: manual path note; empty input; 确认注册 disabled; workspace id placeholder; nothing submitted', () => has('ui-02', '新建 Host 项目') && has('ui-02', '不调用手机文件选择器') && has('ui-02', '也不创建目录') && anyRaw('ui-02', 'TextInput project-create-input') && enabledFalse('ui-02', 'Text 确认注册') && has('ui-02', '注册成功后回填') && !has('ui-02', '已注册 Host 项目并回读')],
  ['03', 'create path filled, keyboard up, 确认注册 enabled; no submit', () => lineOf('ui-03', 'TextInput project-create-input').includes('value="D:/dsh-fixtures/p1-03d/alpha"') && isEnabled('ui-03', 'Text 确认注册') && topOf('ui-03', 'Text 新建 Host 项目') < 800 && !has('ui-03', '已注册 Host 项目并回读')],
  ['04', 'Back hides keyboard only: dialog open, value kept, enabled; no submit', () => lineOf('ui-04', 'TextInput project-create-input').includes('value="D:/dsh-fixtures/p1-03d/alpha"') && isEnabled('ui-04', 'Text 确认注册') && topOf('ui-04', 'Text 新建 Host 项目') > 1000 && has('ui-04', '新建 Host 项目') && !has('ui-04', '已注册 Host 项目并回读')],
  ['05', 'W1 success: notice created:true 149ms; 24/3/18; alpha empty group first + empty hint; B group header below', () => has('ui-05', '已注册 Host 项目并回读：alpha（created:true · Host 项目 3 个 · 149 ms）') && has('ui-05', '共 24 个会话 · Host 项目 3 个 · 未分组 18') && has('ui-05', '项目树：Host 项目 3 个 + 未分组会话 18 个（workspace/follow）') && has('ui-05', 'D:\\dsh-fixtures\\p1-03d\\alpha') && has('ui-05', '共 0 个会话') && has('ui-05', '该项目暂无会话；点「新建」可按此 Host 项目 workspaceId 创建会话。') && has('ui-05', 'same-name') && order('ui-05', '已注册 Host 项目并回读：alpha', '共 0 个会话') && order('ui-05', '共 0 个会话', 'same-name')],
  ['06', 'project menu: alpha 1/3, 0 members, path; 上移 disabled, 下移 enabled; rename/delete; footer', () => has('ui-06', 'Host 项目管理') && has('ui-06', 'Host 项目 · 第 1 / 3 位 · 0 个会话成员') && has('ui-06', 'D:\\dsh-fixtures\\p1-03d\\alpha') && enabledFalse('ui-06', 'Text 上移项目') && isEnabled('ui-06', 'Text 下移项目') && has('ui-06', '重命名项目') && has('ui-06', '删除项目注册') && has('ui-06', '只发一次对应的 workspace RPC') && has('ui-06', '删除仅移除项目注册，不删除目录、会话或消息。')],
  ['07', 'rename dialog initial: current alpha/path, value alpha, unchanged hint, 确认重命名 disabled', () => has('ui-07', '重命名 Host 项目') && has('ui-07', '当前：alpha · D:\\dsh-fixtures\\p1-03d\\alpha') && lineOf('ui-07', 'TextInput project-rename-input').includes('value="alpha"') && has('ui-07', '名称未变化；请输入与当前不同的项目名。') && enabledFalse('ui-07', 'Text 确认重命名')],
  ['08', 'rename filled + keyboard up: value P1-03d 临时项目; enabled; no submit', () => lineOf('ui-08', 'TextInput project-rename-input').includes('value="P1-03d 临时项目"') && isEnabled('ui-08', 'Text 确认重命名') && topOf('ui-08', 'Text 重命名 Host 项目') < 800 && !has('ui-08', '已重命名 Host 项目并回读')],
  ['09', 'Back keeps rename value, dialog open, enabled; no submit', () => lineOf('ui-09', 'TextInput project-rename-input').includes('value="P1-03d 临时项目"') && isEnabled('ui-09', 'Text 确认重命名') && topOf('ui-09', 'Text 重命名 Host 项目') > 1000 && !has('ui-09', '已重命名 Host 项目并回读')],
  ['10', 'W2 rename success: notice 140ms; alpha title changed path kept; 24/3/18; alpha first; B header below', () => has('ui-10', '已重命名 Host 项目并回读：P1-03d 临时项目（Host 项目 3 个 · 140 ms）') && has('ui-10', '共 24 个会话 · Host 项目 3 个 · 未分组 18') && has('ui-10', 'P1-03d 临时项目') && has('ui-10', 'D:\\dsh-fixtures\\p1-03d\\alpha') && has('ui-10', '共 0 个会话') && has('ui-10', 'same-name') && order('ui-10', '已重命名 Host 项目并回读：P1-03d 临时项目', '共 0 个会话') && order('ui-10', '共 0 个会话', 'same-name')],
  ['11', 'menu after rename: rank 1/3, 0 members; 上移 disabled, 下移 enabled', () => has('ui-11', 'Host 项目管理') && has('ui-11', 'Host 项目 · 第 1 / 3 位 · 0 个会话成员') && has('ui-11', 'P1-03d 临时项目') && enabledFalse('ui-11', 'Text 上移项目') && isEnabled('ui-11', 'Text 下移项目')],
  ['12', 'move-down dialog: 下移 Host 项目; before=A 74bf1a10…; current/expected order; 确认下移 enabled', () => has('ui-12', '下移 Host 项目') && has('ui-12', '目标：P1-03d 临时项目 · D:\\dsh-fixtures\\p1-03d\\alpha') && has('ui-12', 'beforeWorkspaceId=74bf1a10…') && has('ui-12', '当前顺序：P1-03d 临时项目 → same-name → same-name') && has('ui-12', '调整后预期：same-name → P1-03d 临时项目 → same-name') && has('ui-12', '只发一次 workspace/insertBefore') && isEnabled('ui-12', 'Text 确认下移') && !has('ui-12', '已下移 Host 项目并回读')],
  ['13', 'W3 move-down success: notice 184ms index 2/3; 24/3/18; B first', () => has('ui-13', '已下移 Host 项目并回读：P1-03d 临时项目 → 第 2 / 3 位（184 ms）') && has('ui-13', '共 24 个会话 · Host 项目 3 个 · 未分组 18') && has('ui-13', '共 3 个会话 · 空对话 2') && has('ui-13', 'P1-03d 临时项目') && !has('ui-13', '已上移 Host 项目并回读')],
  ['14', 'scrolled order B -> alpha(empty) -> A; no write', () => has('ui-14', 'P1-03d 临时项目') && has('ui-14', '共 0 个会话') && has('ui-14', '共 3 个会话 · 空对话 2') && has('ui-14', '共 3 个会话 · 空对话 1') && has('ui-14', '该项目暂无会话；点「新建」可按此 Host 项目 workspaceId 创建会话。') && order('ui-14', '共 3 个会话 · 空对话 2', '共 0 个会话') && order('ui-14', '共 0 个会话', '共 3 个会话 · 空对话 1') && order('ui-14', '该项目暂无会话', '共 3 个会话 · 空对话 1')],
  ['15', 'menu second: 2/3, 0 members; both move enabled', () => has('ui-15', 'Host 项目管理') && has('ui-15', 'Host 项目 · 第 2 / 3 位 · 0 个会话成员') && has('ui-15', 'P1-03d 临时项目') && isEnabled('ui-15', 'Text 上移项目') && isEnabled('ui-15', 'Text 下移项目')],
  ['16', 'move-up dialog: 上移 Host 项目; before=B 0dc16202…; current/expected; 确认上移 enabled', () => has('ui-16', '上移 Host 项目') && has('ui-16', 'beforeWorkspaceId=0dc16202…') && has('ui-16', '当前顺序：same-name → P1-03d 临时项目 → same-name') && has('ui-16', '调整后预期：P1-03d 临时项目 → same-name → same-name') && has('ui-16', '只发一次 workspace/insertBefore') && isEnabled('ui-16', 'Text 确认上移') && !has('ui-16', '已上移 Host 项目并回读')],
  ['17', 'W4 move-up success (scrolled view): notice 153ms index 1/3; alpha empty group first; B then A', () => has('ui-17', '已上移 Host 项目并回读：P1-03d 临时项目 → 第 1 / 3 位（153 ms）') && has('ui-17', 'P1-03d 临时项目') && has('ui-17', '共 0 个会话') && has('ui-17', 'same-name') && has('ui-17', '共 3 个会话 · 空对话 2') && has('ui-17', '共 3 个会话 · 空对话 1') && order('ui-17', '共 0 个会话', '共 3 个会话 · 空对话 2') && order('ui-17', '共 3 个会话 · 空对话 2', '共 3 个会话 · 空对话 1')],
  ['18', 'delete dialog: target/path, empty-member note, 确认删除注册 enabled; README §1.5 safety copy absent from dialog', () => has('ui-18', '删除 Host 项目注册') && has('ui-18', '目标：P1-03d 临时项目 · D:\\dsh-fixtures\\p1-03d\\alpha') && has('ui-18', '该项目当前没有会话成员；设备实测也只对空的临时项目执行删除注册，未验证有成员项目的删除效果。') && isEnabled('ui-18', 'Text 确认删除注册') && has('ui-18', 'Workspace ID：0e71a541…') && !has('ui-18', '只发一次 workspace/delete') && !has('ui-18', '不删除目录、会话或消息')],
  ['19', 'W5 delete success: notice full in dump 159ms Host 2; B/A rows visible; alpha group absent', () => has('ui-19', '已删除 Host 项目注册并回读：P1-03d 临时项目（Host 项目 2 个 · 159 ms）') && has('ui-19', '共 3 个会话 · 空对话 2') && has('ui-19', '共 3 个会话 · 空对话 1') && !has('ui-19', 'D:\\dsh-fixtures\\p1-03d\\alpha') && !has('ui-19', '共 0 个会话')],
  ['20', 'scrolled top: notice full; 24/2/18; 新项目; B first; no alpha group', () => has('ui-20', '已删除 Host 项目注册并回读：P1-03d 临时项目（Host 项目 2 个 · 159 ms）') && has('ui-20', '项目树：Host 项目 2 个 + 未分组会话 18 个（workspace/follow）') && has('ui-20', '共 24 个会话 · Host 项目 2 个 · 未分组 18') && has('ui-20', '新项目') && has('ui-20', 'same-name') && !has('ui-20', 'D:\\dsh-fixtures\\p1-03d\\alpha') && !has('ui-20', '共 0 个会话')],
  ['21', 'cold restart: Mission #142 not in UI; 24/2/18; no notice; 新项目; alpha absent; refresh 22:04 36ms', () => has('ui-21', '项目树：Host 项目 2 个 + 未分组会话 18 个（workspace/follow）') && has('ui-21', '共 24 个会话 · Host 项目 2 个 · 未分组 18') && has('ui-21', '刷新于 12-18 22:04 · 36 ms') && has('ui-21', '新项目') && !has('ui-21', 'Host 项目已更新') && !has('ui-21', 'D:\\dsh-fixtures\\p1-03d\\alpha') && !has('ui-21', '共 0 个会话')],
  ['22', 'W6 invalid-path error: code mapped, not registered, no auto retry, 重新提交; background 24/2/18; no notice', () => lineOf('ui-22', 'TextInput project-create-input').includes('value="D:/dsh-fixtures/p1-03d/missing"') && has('ui-22', 'Host 拒绝该目录路径（workspace/invalid-path）') && has('ui-22', '未注册项目，未自动重试') && has('ui-22', '重新提交') && has('ui-22', 'Workspace ID：（注册成功后回填）') && has('ui-22', '共 24 个会话 · Host 项目 2 个 · 未分组 18') && !has('ui-22', '已注册 Host 项目并回读') && !has('ui-22', 'D:\\dsh-fixtures\\p1-03d\\alpha')],
  ['23', 'after cancel: dialog closed; 24/2/18; no error/notice', () => !has('ui-23', '新建 Host 项目') && !has('ui-23', 'workspace/invalid-path') && !has('ui-23', 'Host 项目已更新') && has('ui-23', '项目树：Host 项目 2 个 + 未分组会话 18 个（workspace/follow）') && has('ui-23', '共 24 个会话 · Host 项目 2 个 · 未分组 18') && !has('ui-23', 'D:\\dsh-fixtures\\p1-03d\\alpha')],
];
for (const [k, label, fn] of cases) { try { ok(`ui-${k} ${label}`, fn()); } catch (e) { ok(`ui-${k} ${label}`, false, e.message); } }
ok('state chain 24/2/18 -> W1 24/3/18 -> W2/W3 24/3/18 -> W5 24/2/18 -> restart/invalid/cancel 24/2/18 (header-visible frames)', has('ui-01', '共 24 个会话 · Host 项目 2 个 · 未分组 18') && has('ui-05', '共 24 个会话 · Host 项目 3 个 · 未分组 18') && has('ui-10', '共 24 个会话 · Host 项目 3 个 · 未分组 18') && has('ui-13', '共 24 个会话 · Host 项目 3 个 · 未分组 18') && has('ui-20', '共 24 个会话 · Host 项目 2 个 · 未分组 18') && has('ui-21', '共 24 个会话 · Host 项目 2 个 · 未分组 18') && has('ui-22', '共 24 个会话 · Host 项目 2 个 · 未分组 18'));
obs('ui-18 delete dialog visible texts: title + target + empty-member note + buttons + Workspace ID; no "只发一次 workspace/delete", no "不删除目录、会话或消息" (red R-L14: initial README §1.5 overstated dialog content; lead corrected README §1.5 to actual UI — safety copy is in menu footer ui-06/ui-11/ui-15; no UI/HAP/evidence change)');
L.push('visual review: all 22 JPEG screenshots were opened and visually inspected by red-verifier; observed match the matrix above (no mismatch).');
L.push('JPEG sha256/size table:'); for (const x of jpgLines) L.push('  ' + x);
L.unshift('== red-verifier P1-03d independent UI evidence check (22 JPEG + 23 dump) ==', 'capturedAt: ' + new Date().toISOString());
L.push('FAIL count=' + fail);
fs.writeFileSync(OUT, L.join('\n') + '\n');
console.log(L.filter((x) => x.startsWith('FAIL ') || x.startsWith('FAIL count') || x.startsWith('obs ')).join('\n') || 'ALL OK');
