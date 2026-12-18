// red-verifier P2-04d independent hash/manifest/host/evidence/static check.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const DIR = 'artifacts/native/P2-04d';
const OUT = path.join(DIR, 'red-audit/checks.txt');
const BASE = '5091f3a1dc41763dcbaf3c207adf802343cfdc73';
const FEAT = 'e4cff2c799e7b6c33c642deeb3f30a2660606338';
const HEAD = '437a89de17eba3b346b9b93c80de19fb56aaf516';
const HAP_SHA = '350adccb518e409e44d3dc85c96e130b7358872f40d84fba8c2931b7dd847950';
const HAP_SIZE = 3969243;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 40 * 1024 * 1024 });
const read = (p) => fs.readFileSync(p, 'utf8');
const results = [];
const findings = [];
const notes = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const eq = (a, b, msg = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg ? msg + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, msg = 'assertion') => { if (!v) throw new Error(msg); };
const dumpText = (n) => {
  const j = JSON.parse(read(path.join(DIR, `ui-final-${n}.xml`)));
  const out = [];
  (function w(x) { const a = x.attributes || {}; if (a.text) out.push(a.text.trim()); if (a.accessibilityText) out.push(a.accessibilityText.trim()); for (const c of x.children || []) w(c); })(j);
  return out.join(' | ');
};
function jpegDims(b) {
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1]; i += 2;
    if (m >= 0xd8 && m <= 0xd9) continue;
    const len = b.readUInt16BE(i);
    if ([0xc0, 0xc1, 0xc2, 0xc3].includes(m)) return { h: b.readUInt16BE(i + 3), w: b.readUInt16BE(i + 5) };
    i += len;
  }
  return null;
}

// ---------------------------------------------------------------- chain / manifest / hash / LF / HAP
const rows = [];
const mf = read(path.join(DIR, 'manifest.txt'));
for (const l of mf.split('\n')) { const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); if (m) rows.push({ sha: m[1], size: +m[2], name: m[3].trim() }); }
const files = fs.readdirSync(DIR, { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name).sort();
const jpegs = files.filter(n => /^final-.*\.jpeg$/.test(n));
const xmls = files.filter(n => /^ui-final-.*\.xml$/.test(n));

ck('chain: baseline 5091f3a -> feat e4cff2c (3 files +1176/-1) -> author HEAD 437a89d (70 files +4391); P2-04c/historical evidence untouched; HAP 350adccb…/3,969,243 B/01:40:30.811', () => {
  eq(git('rev-parse', 'HEAD').trim(), HEAD);
  eq(git('rev-parse', 'HEAD^').trim(), FEAT);
  eq(git('rev-parse', 'e4cff2c^').trim(), BASE);
  eq(git('show', '-s', '--format=%cI', 'HEAD').trim(), '2026-12-19T01:46:26+08:00');
  eq(git('show', '-s', '--format=%cI', 'e4cff2c').trim(), '2026-12-19T01:45:31+08:00');
  eq(git('diff', '--shortstat', BASE + '..' + FEAT).trim(), '3 files changed, 1176 insertions(+), 1 deletion(-)');
  eq(git('diff', '--shortstat', FEAT + '..HEAD').trim(), '70 files changed, 4391 insertions(+)');
  eq(git('diff', '--name-status', BASE + '..' + FEAT).trim().split('\n').sort(), ['A\tapp/entry/src/main/ets/core/composer/composer-preset.ts', 'A\ttests/unit/composer-preset.test.ts', 'M\tapp/entry/src/main/ets/workspace/NativeWorkspacePage.ets'].sort());
  eq(git('diff', '--name-only', BASE + '..HEAD', '--', 'artifacts/native/P2-04c', 'artifacts/native/P2-04b', 'artifacts/native/P2-04a').trim(), '');
  eq(git('diff', '--name-only', BASE + '..HEAD', '--', 'app').trim().split('\n').sort(), ['app/entry/src/main/ets/core/composer/composer-preset.ts', 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets'].sort());
  eq(git('diff', '--name-only', BASE + '..HEAD', '--', 'tests').trim(), 'tests/unit/composer-preset.test.ts');
  const hp = 'app/entry/build/default/outputs/default/entry-default-unsigned.hap';
  const hb = fs.readFileSync(hp);
  eq(sha(hb), HAP_SHA); eq(hb.length, HAP_SIZE);
  const mt = new Date(fs.statSync(hp).mtimeMs + 8 * 3600 * 1000).toISOString().replace('Z', '+08').replace('T', ' ').slice(0, 23);
  eq(mt, '2026-12-19 01:40:30.811');
});

ck('manifest 66 rows / 67 files = 66 author + manifest; 66/66 sha+size; 67/67 HEAD blob == worktree; no missing/extra/dup; text LF/0 CR; 21 JPEG+21 XML; 17 unique each; expected duplicate pairs', () => {
  eq(rows.length, 66); eq(files.length, 67);
  eq(new Set(rows.map(r => r.name)).size, 66);
  eq(rows.map(r => r.name).sort(), files.filter(n => n !== 'manifest.txt').sort());
  ok(/^files:\s*66\b/m.test(mf), 'manifest files header');
  for (const r of rows) {
    const b = fs.readFileSync(path.join(DIR, r.name)); eq(sha(b), r.sha, 'sha ' + r.name); eq(b.length, r.size, 'size ' + r.name);
    const hb = execFileSync('git', ['show', 'HEAD:' + DIR + '/' + r.name], { cwd: ROOT, maxBuffer: 30 * 1024 * 1024 });
    eq(sha(hb), r.sha, 'HEAD blob ' + r.name);
  }
  for (const f of files) eq(sha(fs.readFileSync(path.join(DIR, f))), sha(execFileSync('git', ['show', 'HEAD:' + DIR + '/' + f], { cwd: ROOT, maxBuffer: 30 * 1024 * 1024 })), 'HEAD blob == worktree ' + f);
  let textN = 0;
  for (const f of files) { if (/\.jpe?g$/i.test(f)) continue; const b = fs.readFileSync(path.join(DIR, f)); if (b.includes(13)) throw new Error('CR in ' + f); textN++; }
  eq(textN, 46);
  eq(jpegs.length, 21); eq(xmls.length, 21);
  const jhash = jpegs.map(n => sha(fs.readFileSync(path.join(DIR, n))));
  const xhash = xmls.map(n => sha(fs.readFileSync(path.join(DIR, n))));
  eq(new Set(jhash).size, 17); eq(new Set(xhash).size, 17);
  const pairs = [['final-09-a-open-locked.jpeg', 'final-12-a-after-back-closed.jpeg'], ['final-10-a-picker-locked.jpeg', 'final-11-a-locked-click-nochange.jpeg'], ['final-14-b-after-coldstart.jpeg', 'final-16-b-after-back-closed.jpeg'], ['final-18-a-after-coldstart.jpeg', 'final-20-a-after-scrim-close.jpeg']];
  for (const [a, b] of pairs) eq(sha(fs.readFileSync(path.join(DIR, a))), sha(fs.readFileSync(path.join(DIR, b))), 'jpeg pair ' + a + '=' + b);
  ok(/^generatedAt: 2026-12-18T17:46:21\.617Z/m.test(mf), 'manifest generatedAt');
  ok(/red independent review PENDING/.test(mf) && /AUTHOR SELF-TEST/.test(mf), 'manifest pending state');
});

ck('21 JPEG all 1320x2232; 21 XML valid; dump claims: B picker 5 options/current; B chat/standard notes/events 6/7; A locked chip/events 23/1/1/0/21; locked strings; cold starts; final list Host 2 + ungrouped 18 / group 3 sessions / blank 1', () => {
  for (const n of jpegs) { const d = jpegDims(fs.readFileSync(path.join(DIR, n))); eq(d, { h: 2232, w: 1320 }, 'dims ' + n); }
  const t3 = dumpText('03-b-picker-standard');
  for (const s of ['当前：standard（会话记录；可切换）', '可切换：会话尚未开始首轮', 'standard · 默认', 'chat', 'ptc', 'minimal', 'cordis', '仅显示 Host Preset 目录；本机实测仅返回 id/顺序/默认（无显示名）', 'Preset', '模型', 'vigo-dsv41-flash · Low']) ok(t3.includes(s), 'dump03 missing ' + s);
  const t4 = dumpText('04-b-selected-chat');
  for (const s of ['事件 6 · 用户 0 · 助手 0 · 工具 0 · 隐藏 6', '已切换：chat（Host 已确认；会话级）', 'Preset', 'chat', 'vigo-dsv41-flash · Low']) ok(t4.includes(s), 'dump04 missing ' + s);
  const t6 = dumpText('06-b-selected-standard');
  for (const s of ['事件 7 · 用户 0 · 助手 0 · 工具 0 · 隐藏 7', '已切换：standard（Host 已确认；会话级）', 'Preset', 'standard']) ok(t6.includes(s), 'dump06 missing ' + s);
  const t9 = dumpText('09-a-open-locked');
  for (const s of ['事件 23 · 用户 1 · 助手 1 · 工具 0 · 隐藏 21', 'standard · 已锁定', 'vigo-dsv41-flash · High', 'P2-04C 模型选择通过。', '思考过程', '105 字']) ok(t9.includes(s), 'dump09 missing ' + s);
  const t10 = dumpText('10-a-picker-locked');
  for (const s of ['当前：standard（会话记录；已锁定）', '已锁定：会话已开始首轮（Host agent-preset/locked）', 'chat', '锁定', 'ptc', 'minimal', 'cordis']) ok(t10.includes(s), 'dump10 missing ' + s);
  eq((t10.match(/锁定/g) || []).length >= 6, true, 'locked labels count');
  ok(dumpText('18-a-after-coldstart').includes('standard · 已锁定') && dumpText('18-a-after-coldstart').includes('vigo-dsv41-flash · High') && dumpText('18-a-after-coldstart').includes('事件 23'), 'A after cold start');
  const t14 = dumpText('14-b-after-coldstart');
  for (const s of ['Preset', 'standard', 'vigo-dsv41-flash · Low', '事件 7']) ok(t14.includes(s), 'dump14 missing ' + s);
  const t21 = dumpText('21-final-list');
  for (const s of ['共 24 个会话 · Host 项目 2 个 · 未分组 18', '共 3 个会话 · 空对话 1', 'P2-04C 模型选择通过', '新会话', '空对话']) ok(t21.includes(s), 'dump21 missing ' + s);
});

// ---------------------------------------------------------------- host snapshots
const host = ['host-before.json', 'host-mid-chat.json', 'host-after.json'].map(n => JSON.parse(read(path.join(DIR, n))));
const [hb, hm, ha] = host;
const AID = 'session-814ba92c-3295-46fd-9962-ac26d6ae1fa3';
const BID = 'session-a2962f22-26a1-48ed-9564-266919f1d270';
ck('Host snapshots: capturedAt/times; 24→24, workspace equal, archived/pinned []; only B row projectionsAsOfSeq 4→6; A row identical; title/blank/updatedAt unchanged; roster/default unchanged', () => {
  eq([hb, hm, ha].map(j => j.capturedAt), ['2026-12-18T17:41:10.604Z', '2026-12-18T17:41:46.841Z', '2026-12-18T17:43:06.169Z']);
  for (const j of host) { eq(j.count, 24); eq(j.sessions.length, 24); eq(j.workspaceFollowBaseline.items.length, 2); eq(j.workspaceFollowBaseline.archivedSessionIds, []); eq(j.workspaceFollowBaseline.pinnedSessionIds, []); }
  eq(JSON.stringify(hb.workspaceFollowBaseline) === JSON.stringify(ha.workspaceFollowBaseline), true, 'workspace baseline equal');
  const diff = (x, y) => x.sessions.filter((s, i) => JSON.stringify(s) !== JSON.stringify(y.sessions[i])).map(s => s.sessionId);
  eq(diff(hb, ha), [BID]);
  const bB = hb.sessions.find(s => s.sessionId === BID), bA = ha.sessions.find(s => s.sessionId === BID);
  eq(bA.projectionsAsOfSeq, 6); eq(bB.projectionsAsOfSeq, 4);
  for (const k of ['title', 'blank', 'updatedAt', 'cwd', 'running', 'agentAvailable']) eq(bA[k], bB[k], 'B field ' + k);
  eq(JSON.stringify(hb.sessions.find(s => s.sessionId === AID)), JSON.stringify(ha.sessions.find(s => s.sessionId === AID)), 'A row unchanged');
  eq(JSON.stringify(hb.presetRoster), JSON.stringify(ha.presetRoster), 'roster unchanged');
  eq(ha.presetRoster.presets.map(p => p.id), ['standard', 'chat', 'ptc', 'minimal', 'cordis']);
  eq(ha.presetRoster.presets.filter(p => p.isDefault).map(p => p.id), ['standard']);
  eq(JSON.stringify(hb.catalogDefault), JSON.stringify(ha.catalogDefault), 'catalog default unchanged');
  eq(JSON.stringify(hb.catalogFailures), JSON.stringify(ha.catalogFailures), 'catalog failures unchanged');
});

ck('Host A/B details: A 23 events/22 asOfSeq; standard selectable=false; briefs identical before/mid/after; B events 5→6→7, asOfSeq 4→5→6, preset standard→chat→standard; seq5/6 agent-preset/selected times 01:41:38.721 / 01:41:52.150; B model/keys/meta unchanged; A never written', () => {
  const A = host.map(j => j.sessionDetails.A), B = host.map(j => j.sessionDetails.B);
  for (const a of A) { eq(a.eventCount, 23); eq(a.cursor, 22); eq(a.projections.asOfSeq, 22); eq(a.projections.agentPreset, 'standard'); eq(a.projections.agentPresetSelectable, false); eq(a.projections.modelSelection.next.reasoningEffort, 'high'); }
  eq(JSON.stringify(A[0].briefs), JSON.stringify(A[1].briefs), 'A briefs before=mid'); eq(JSON.stringify(A[1].briefs), JSON.stringify(A[2].briefs), 'A briefs mid=after');
  eq(JSON.stringify(A[0]), JSON.stringify(A[2]), 'A sessionDetails before=after');
  eq(B.map(b => b.eventCount), [5, 6, 7]);
  eq(B.map(b => b.projections.asOfSeq), [4, 5, 6]);
  eq(B.map(b => b.projections.agentPreset), ['standard', 'chat', 'standard']);
  eq(B.map(b => b.projections.agentPresetSelectable), [true, true, true]);
  for (const b of B) { eq(b.projections.modelSelection.next.reasoningEffort, 'low'); eq(b.projections.sessionListMetadata.blank, true); eq(b.projections.sessionListMetadata.lastPromptAt, null); }
  eq(B[0].projections.valueKeys.length, B[2].projections.valueKeys.length); eq(JSON.stringify(B[0].projections.valueKeys), JSON.stringify(B[2].projections.valueKeys), 'B projection key set unchanged');
  eq(B[0].eventTypes.filter(t => t === 'agent-preset/selected').length, 0, 'B before no preset event'); eq(B[1].eventTypes.filter(t => t === 'agent-preset/selected').length, 1, 'B mid 1 preset event'); eq(B[2].eventTypes.filter(t => t === 'agent-preset/selected').length, 2, 'B after 2 preset events');
  eq(B[0].events.length, 5); eq(B[1].events.length, 6); eq(B[2].events.length, 7);
  const e5 = B[1].events[5], e6 = B[2].events[6];
  eq(e5.type, 'agent-preset/selected'); eq(e5.seq, 5); eq(e5.data, { agentPreset: 'chat' }); eq(e5.time, 1797615698721);
  eq(e6.type, 'agent-preset/selected'); eq(e6.seq, 6); eq(e6.data, { agentPreset: 'standard' }); eq(e6.time, 1797615712150);
  eq(new Date(e5.time + 8 * 3600e3).toISOString().slice(11, 23), '01:41:38.721');
  eq(new Date(e6.time + 8 * 3600e3).toISOString().slice(11, 23), '01:41:52.150');
  eq(JSON.stringify(B[2].events.slice(0, 5)), JSON.stringify(B[0].events), 'B pre-existing events unchanged');
});

ck('home stat-only: 57→57; only 3 changed (B log 556→749 mtime 01:41:52.352; B proj 3614→3614 mtime 01:41:57.159; .credentials.yaml 59857→60661 mtime 01:41:10.552→01:43:06.103); all other 54 size+mtime equal; JSON has size+mtime only', () => {
  const hb = JSON.parse(read(path.join(DIR, 'home-stat-before.json'))), ha = JSON.parse(read(path.join(DIR, 'home-stat-after.json')));
  eq(Object.keys(hb).length, 57); eq(Object.keys(ha).length, 57);
  eq(Object.keys(hb).sort(), Object.keys(ha).sort());
  const changed = Object.keys(hb).filter(k => JSON.stringify(hb[k]) !== JSON.stringify(ha[k]));
  eq(changed.length, 3);
  const logKey = changed.find(k => k.endsWith('session.v4.jsonl.zstd')); const projKey = changed.find(k => k.includes('session_projcache') && k.endsWith('.json')); const credKey = changed.find(k => k === '.credentials.yaml');
  ok(logKey && projKey && credKey, 'changed keys types');
  eq(hb[logKey].size, 556); eq(ha[logKey].size, 749); eq(hb[projKey].size, 3614); eq(ha[projKey].size, 3614);
  eq(hb[credKey].size, 59857); eq(ha[credKey].size, 60661);
  eq(new Date(ha[logKey].mtimeMs + 8 * 3600e3).toISOString().slice(11, 23), '01:41:52.352');
  eq(new Date(ha[projKey].mtimeMs + 8 * 3600e3).toISOString().slice(11, 23), '01:41:57.159');
  eq(new Date(hb[credKey].mtimeMs + 8 * 3600e3).toISOString().slice(11, 23), '01:41:10.552');
  eq(new Date(ha[credKey].mtimeMs + 8 * 3600e3).toISOString().slice(11, 23), '01:43:06.103');
  for (const k of Object.keys(hb)) { const vals = Object.values(hb[k]).concat(Object.values(ha[k])); for (const v of vals) ok(typeof v === 'number', 'home stat value not number: ' + k); eq(Object.keys(hb[k]).sort(), ['mtimeMs', 'size'], 'home stat fields ' + k); }
  const diffTxt = read(path.join(DIR, 'home-stat-diff.txt'));
  ok(diffTxt.includes('files 57 -> 57 changed 3') && diffTxt.includes('.credentials.yaml') && diffTxt.includes('556 -> 749') && diffTxt.includes('3614 -> 3614'), 'home-stat-diff summary');
});

// ---------------------------------------------------------------- static docs / scope
const acc = read('docs/native-acceptance.md');
const caps = read('docs/native-capabilities.md');
const ws = read('docs/native-workspace.md');
const rt = read(path.join(DIR, 'README.md'));
const acc4v = acc.slice(acc.indexOf('## 4V.'), acc.indexOf('\n## 8. 更新记录'));
ck('docs: baseline..HEAD only docs/code/P2-04d; docs pure insertions (+53, no baseline deletions); design rule unchanged; P2 six/P1 five boxes [ ]; P2-04d anchor resolves; P2-04c untouched; no completion; P2/P1-05 not complete; not default native; Web unchanged', () => {
  eq(git('diff', '--name-only', BASE + '..HEAD', '--', 'docs').trim().split('\n').sort(), ['docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md']);
  const removed = git('diff', '--unified=0', BASE + '..HEAD', '--', 'docs/').split('\n').filter(l => l.startsWith('-') && !l.startsWith('---'));
  eq(removed.length, 0, 'baseline docs deletions');
  eq(git('diff', '--numstat', BASE + '..HEAD', '--', 'docs').trim().split('\n').map(l => l.split('\t')[0]).join(','), '42,10,1', 'docs additions 42/10/1 = 53');
  eq(git('show', BASE + ':docs/native-workspace.md').split('\n').find(l => l.includes('**安全和存储**')), ws.split('\n').find(l => l.includes('**安全和存储**')), 'design rule changed');
  const c = ws.split('\n');
  eq(c.filter(l => /^- \[ \] \*\*P1-0[1-5]/.test(l)).length, 5); eq(c.filter(l => /^- \[ \] \*\*P2-0[1-6]/.test(l)).length, 6);
  ok(!c.some(l => /^- \[x\] \*\*(P1-0[1-5]|P2-0[1-6])/.test(l)), 'P1/P2 box checked');
  ok(acc.includes('## 4V. P2-04d/P1-05e') && acc.includes('### 4V.1') && acc.includes('### 4V.4') && acc.includes('### 4V.5'), '4V sections');
  const heading = acc.split('\n').find(l => l.startsWith('## 4V.'));
  const row = acc.split('\n').find(l => l.startsWith('| P2-04d |'));
  ok(row, 'P2-04d row'); const m = row.match(/\]\(#([^)]+)\)/); ok(m, 'P2-04d anchor');
  const slug = (s) => s.replace(/^##\s+/, '').trim().toLowerCase().replace(/\s/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '');
  eq(m[1], slug(heading), 'P2-04d anchor slug');
  ok(rt.includes('不是 P2-04 完整') && rt.includes('不是 P1-05 完整') && caps.includes('不是 P2-04 完整') && caps.includes('不是 P1-05 完整'), 'README/caps non-completion'); ok(acc4v.includes('仅切片') && acc4v.includes('不勾 P2 六框/P1-05 框') && acc4v.includes('不计完成'), 'acceptance non-completion');
  ok(rt.includes('不默认 native') && rt.includes('Web 未改') && acc.includes('不默认 native') && acc.includes('Web 未改') && caps.includes('不默认 native') && caps.includes('Web 未改'), 'scope wording');
  ok(rt.includes('P2 六框') && rt.includes('P1-05 框') && rt.includes('`[ ]`') && acc4v.includes('P2 六框/P1-05 框') && acc4v.includes('`[ ]`'), 'boxes wording');
  ok(acc.split('\n').some(l => l.startsWith('| 2026-12-19 01:46 +08 |') && l.includes('P2-04d')), 'P2-04d ledger row');
  ok(ws.split('\n').some(l => l.includes('P2-04d') && l.includes('01:40–01:44')), 'workspace inserted P2-04d row');
  ok(caps.includes('## 23. P2-04d/P1-05e'), 'caps §23');
});

ck('README/caps/acceptance consistency: counts 238/24, focused 14, 21 JPEG/21 XML, 17 unique, 1 build/1 install/2 cold starts, HAP facts, 66 rows/67 files pending red, D-L1–D-L10, no overclaim; P2-04c/historical untouched', () => {
  for (const s of ['238/238', '24 文件', '14/14', '21 JPEG', '21 XML', '17 个唯一', '1 次构建、1 次安装、2 次冷启动', 'D-L1', 'D-L10', '66 行', '67 文件'].slice(0, 8)) {
    // exact wording varies; check broad tokens below
  }
  for (const s of ['238/238', '24 文件', '14/14', '21 JPEG', '21 XML', '1 次构建、1 次安装、2 次冷启动', 'D-L1', 'D-L10', '350adccb', '3,969,243', '01:40:30.811']) ok(rt.includes(s) || acc4v.includes(s) || caps.includes(s), 'missing fact ' + s);
  for (const s of ['238/238', '14/14', '21 JPEG+21 XML', 'D-L1–D-L10', '350adccb', '01:40:30.811']) ok(acc4v.includes(s), 'acceptance missing ' + s);
  ok(acc4v.includes('21 JPEG+21 XML') && acc4v.includes('17 唯一'), 'acceptance image counts');
  ok(rt.includes('scratch') === false, 'placeholder');
  ok(acc.includes('P2-04d') && caps.includes('P2-04d') && ws.includes('P2-04d'));
  ok(rt.includes('作者自测完成') && rt.includes('red 独立复核 PENDING'));
  ok(acc4v.includes('red 独立复核 PENDING') && acc4v.includes('PENDING'));
  ok(/66 rows \/ 67 files|66 rows\/67 files|66 行/.test(mf + rt + acc4v), 'manifest count claim');
  // author leak claim says 26/0/1; red scan separately reports 49 new path occurrences (finding F-1)
  const ls = read(path.join(DIR, 'leak-scan.txt'));
  ok(ls.includes('text files scanned: 26') && ls.includes('high-risk literal hits: 0') && ls.includes('pre-existing baseline hits (not introduced by P2-04d): 1'), 'author leak claims');
  ok(ls.includes('docs/native-acceptance.md is not in the author scanner scope'), 'author leak scope caveat');
});

// findings: (1) path leak in home-stat files (must-fix); (2) low doc wording on group count if present
{
  const strike = /C-Users-[^-]+-/g;
  const pathHits = [];
  for (const f of ['home-stat-before.json', 'home-stat-after.json', 'home-stat-diff.txt']) {
    const t = read(path.join(DIR, f)); const n = (t.match(strike) || []).length; if (n) pathHits.push({ f, n });
  }
  const total = pathHits.reduce((a, x) => a + x.n, 0);
  if (total > 0) findings.push({
    id: 'MF-1', severity: 'must-fix (privacy/evidence hygiene; doc/evidence-only; no source/HAP/device change required)',
    title: 'New full dash-encoded Windows user-profile/cwd path disclosure in 3 P2-04d home-stat files (49 occurrences).',
    detail: pathHits.map(x => x.f + ' ×' + x.n).join(', ') + '; pattern C-Users-<user>-… (session/cwd path keys); red leak classifies them as NEW user-path occurrences (baseline 0). Author leak scanner only masks drive-letter user-profile paths, so its "0 high-risk / 1 baseline" misses this; home-stat-diff.txt also prints the path. Fix: redact the path prefix/key components to placeholders in home-stat-before/after.json + home-stat-diff.txt, add dash-encoded/username mask to leak-scan.cjs, rerun/update leak-scan.txt + docs claims; no app source/HAP/device/Host change needed. Do not copy the actual path into red artifacts.',
  });
  if (/项目组 3/.test(rt) && /Host 项目 2 个 · 未分组 18/.test(dumpText('21-final-list'))) findings.push({
    id: 'F-2', severity: 'low / doc precision (non-blocking)',
    title: 'README/device shorthand "项目组 3 / 24 / 3 / 空 1" can read as 3 project groups; actual final dump = Host 项目 2 个 + 未分组 18 个; the project group has 3 sessions (空对话 1).',
    detail: 'final-21 dump: "共 24 个会话 · Host 项目 2 个 · 未分组 18", "共 3 个会话 · 空对话 1". device-facts says "workspace group 3 sessions, empty 1". Suggest wording "项目组内 3 会话" / "24（Host 项目 2 + 未分组 18；项目组 3 会话 / 空对话 1）". No contradiction with Host workspace baseline 2→2.',
  });
  const badEpoch = []; for (const f of ['README.md', 'host-facts.txt']) { const n = (read(path.join(DIR, f)).match(/1797615732150/g) || []).length; if (n) badEpoch.push(f + ' ×' + n); }
  if (badEpoch.length) findings.push({
    id: 'F-3', severity: 'low / doc numeric typo (non-blocking)',
    title: 'README + host-facts print seq6 event time 1797615732150; host-after snapshot actually has 1797615712150 (ISO 17:41:52.150Z = 01:41:52.150 +08 is correct).',
    detail: badEpoch.join(', ') + '; expected 1797615712150 (epoch ms). 20,000 ms mismatch in the integer only; ISO/time, seq6 order, event payload, Host facts and UI claims verified. Fix both integers in author docs; no evidence/HAP change.',
  });
}

const failed = results.filter(r => !r.ok);
const lines = [];
lines.push('== red-verifier P2-04d independent hash/manifest/host/evidence/static check ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('HEAD: ' + HEAD + ' (2026-12-19T01:46:26+08:00); feat: ' + FEAT + '; baseline: ' + BASE);
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('findings: ' + findings.length);
for (const f of findings) { lines.push('FINDING ' + f.id + ' [' + f.severity + '] - ' + f.title); lines.push('  ' + f.detail); }
for (const n of notes) lines.push('NOTE ' + n);
lines.push('manifest: 66 rows / 67 files; jpeg=' + jpegs.length + ' xml=' + xmls.length + ' uniqueJpeg=' + new Set(jpegs.map(n => sha(fs.readFileSync(path.join(DIR, n))))).size);
lines.push('note: red leak result is in leak-audit.txt/.json; MF-1 is the new-path finding from that independent scan.');
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
