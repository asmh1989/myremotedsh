// red-verifier P2-04e independent consistency / evidence / hygiene checks (read-only; author HEAD 32d0312).
// Run: node artifacts/native/P2-04e/red-audit/checks.mjs   (from repo root)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const DIR = 'artifacts/native/P2-04e';
const RED = DIR + '/red-audit';
const OUT = path.join(RED, 'checks.txt');
const BASE = '38b1c21e3a1b2b284f91a8edfdc56fbfcc50cfff';
const FEAT = 'a63004da1171bcd3b79a4706958327c8b52ba399';
const HEAD = '32d0312143f114c27d1e1a60a53f24745e13e780';
const HAP_SHA = '6bc6cf49674cfd8380d14ddb91ed08e5a470fd737fb5ce00e5a6e8d352ebd171';
const HAP_SIZE = 4022268;
const HAP_MTIME = '2026-12-19 02:05:34.492';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
const read = (p) => fs.readFileSync(p, 'utf8');
const gitBytes = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 60 * 1024 * 1024 });
const iso = (t) => new Date(t + 8 * 3600 * 1000).toISOString().replace('Z', '+08').replace('T', ' ').slice(0, 23);
const results = []; const findings = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, m = 'assertion') => { if (!v) throw new Error(m); };
const text = (p) => read(path.join(ROOT, p));

const mf = read(path.join(ROOT, DIR, 'manifest.txt'));
const rows = [];
for (const l of mf.split('\n')) { const m = l.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/); if (m) rows.push({ sha: m[1], size: +m[2], name: m[3].trim() }); }
const authorFiles = fs.readdirSync(path.join(ROOT, DIR), { withFileTypes: true }).filter(e => e.isFile() && e.name !== 'manifest.txt').map(e => e.name).sort();
const allDirFiles = [...authorFiles, 'manifest.txt'].sort();
const jpegs = authorFiles.filter(n => /^final-.*\.jpeg$/.test(n));
const xmls = authorFiles.filter(n => /^ui-final-.*\.xml$/.test(n));
const redFiles = fs.readdirSync(path.join(ROOT, RED), { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name).sort();
const hostNames = ['host-before.json', 'host-mid.json', 'host-remove-queued.json', 'host-remove-after.json', 'host-after.json'];
const J = hostNames.map(n => JSON.parse(read(path.join(ROOT, DIR, n))));
const A = J[0].sessionDetails.A.sessionId;
const B = J[0].sessionDetails.B.sessionId;
const BEN = J[4].sessionDetails.B.events;
const T = (seq) => BEN.find(e => e.seq === seq);

ck('chain/stat/HAP: HEAD 32d0312 02:13:08 +08 parent feat a63004d 02:11:22 +08, baseline 38b1c21; feat 3 files +770/-9 (composer-queue.ts new, NativeWorkspacePage.ets, composer-queue.test.ts); author docs/evidence 52 files +34795; total 55 files +35565/-9; no app/tests change in author commit; P2-04d/history untouched; HAP 6bc6cf49.../4,022,268 B/02:05:34.492 +08 unchanged', () => {
  eq(git('rev-parse', 'HEAD').trim(), HEAD); eq(git('rev-parse', 'HEAD^').trim(), FEAT); eq(git('rev-parse', 'HEAD^^').trim(), BASE);
  eq(git('show', '-s', '--format=%cI', 'HEAD').trim(), '2026-12-19T02:13:08+08:00');
  eq(git('show', '-s', '--format=%cI', FEAT).trim(), '2026-12-19T02:11:22+08:00');
  eq(git('show', '-s', '--format=%cI', BASE).trim(), '2026-12-19T02:01:50+08:00');
  eq(git('diff', '--shortstat', BASE + '..' + FEAT).trim(), '3 files changed, 770 insertions(+), 9 deletions(-)');
  eq(git('diff', '--name-status', BASE + '..' + FEAT).trim().split('\n').sort(), ['A\tapp/entry/src/main/ets/core/composer/composer-queue.ts', 'A\ttests/unit/composer-queue.test.ts', 'M\tapp/entry/src/main/ets/workspace/NativeWorkspacePage.ets'].sort());
  const authorNames = git('diff', '--name-only', FEAT + '..HEAD').trim().split('\n').filter(Boolean);
  eq(authorNames.length, 52); eq(git('diff', '--shortstat', FEAT + '..HEAD').trim(), '52 files changed, 34795 insertions(+)');
  eq(git('diff', '--name-only', FEAT + '..HEAD', '--', 'app', 'tests').trim(), '', 'author app/tests changes');
  eq(git('diff', '--shortstat', BASE + '..HEAD').trim(), '55 files changed, 35565 insertions(+), 9 deletions(-)');
  ok(authorNames.every(n => n.startsWith(DIR + '/') || ['docs/native-acceptance.md', 'docs/native-capabilities.md', 'docs/native-workspace.md'].includes(n)), 'author commit outside evidence/docs');
  eq(git('diff', '--name-only', BASE + '..HEAD', '--', 'artifacts/native/P2-04d', 'artifacts/native/P2-04c', 'artifacts/native/P2-04b').trim(), '', 'history changed');
  eq(git('diff', '--name-only', BASE + '..HEAD', '--', 'app', 'tests').trim(), 'app/entry/src/main/ets/core/composer/composer-queue.ts\napp/entry/src/main/ets/workspace/NativeWorkspacePage.ets\ntests/unit/composer-queue.test.ts', 'source/test files changed');
  eq(git('diff', '--name-only', BASE + '..HEAD', '--', 'app', 'tests').trim().split('\n').length, 3);
  const hb = fs.readFileSync('app/entry/build/default/outputs/default/entry-default-unsigned.hap');
  eq(sha(hb), HAP_SHA); eq(hb.length, HAP_SIZE); eq(iso(fs.statSync('app/entry/build/default/outputs/default/entry-default-unsigned.hap').mtimeMs), HAP_MTIME);
  eq(git('status', '--porcelain=v1', '--', 'app', 'tests', DIR + '/manifest.txt').trim(), '', 'tracked author artifacts dirty');
});

ck('manifest: 48 rows / 49 files = 48 author + manifest; 48/48 sha+size, HEAD blob==worktree; 38 text LF/0 CR; 11 JPEG + 11 XML all unique, all 1320x2232; red-audit currently separate (not in author manifest); author leak-scan 28/0/1; home-stat 57 keys each, 24 %ENC_CWD%, 0 raw session path, 3 changed; capture 01/11 mtimes .319/.632', () => {
  eq(rows.length, 48); eq(authorFiles.length, 48); eq(allDirFiles.length, 49); eq(new Set(rows.map(r => r.name)).size, 48);
  eq(rows.map(r => r.name).sort(), authorFiles);
  ok(/files: 48 \(author evidence files; excludes manifest\.txt itself and red-audit\)/.test(mf), 'manifest file-count header');
  ok(/red independent review PENDING/.test(mf) && /AUTHOR SELF-TEST \+ DOCS\/EVIDENCE/.test(mf), 'manifest state');
  for (const r of rows) {
    const b = fs.readFileSync(path.join(ROOT, DIR, r.name)); eq(sha(b), r.sha, 'sha ' + r.name); eq(b.length, r.size, 'size ' + r.name);
    eq(sha(gitBytes('show', 'HEAD:' + DIR + '/' + r.name)), r.sha, 'HEAD blob ' + r.name);
  }
  for (const n of allDirFiles) { const wt = sha(fs.readFileSync(path.join(ROOT, DIR, n))); eq(wt, sha(gitBytes('show', 'HEAD:' + DIR + '/' + n)), 'HEAD==worktree ' + n); }
  const txt = allDirFiles.filter(n => !/\.jpe?g$/i.test(n)); eq(txt.length, 38);
  for (const n of txt) ok(!fs.readFileSync(path.join(ROOT, DIR, n)).includes(13), 'CR in ' + n);
  eq(jpegs.length, 11); eq(xmls.length, 11);
  eq(new Set(jpegs.map(n => sha(fs.readFileSync(path.join(ROOT, DIR, n))))).size, 11); eq(new Set(xmls.map(n => sha(fs.readFileSync(path.join(ROOT, DIR, n))))).size, 11);
  function dims(b) { let i = 2; while (i < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; i += 2; if (m >= 0xd8 && m <= 0xd9) continue; const len = b.readUInt16BE(i); if ([0xc0, 0xc1, 0xc2, 0xc3].includes(m)) return b.readUInt16BE(i + 5) + 'x' + b.readUInt16BE(i + 3); i += len; } return null; }
  for (const n of jpegs) eq(dims(fs.readFileSync(path.join(ROOT, DIR, n))), '1320x2232', 'dims ' + n);
  eq(iso(fs.statSync(path.join(ROOT, DIR, 'final-01-coldstart-list.jpeg')).mtimeMs), '2026-12-19 02:06:07.319');
  eq(iso(fs.statSync(path.join(ROOT, DIR, 'final-11-final-list.jpeg')).mtimeMs), '2026-12-19 02:08:14.632');
  const ls = text(DIR + '/leak-scan.txt');
  ok(/text files scanned: 28 /.test(ls) && /high-risk literal hits: 0/.test(ls) && /pre-existing baseline hits \(not introduced by P2-04e\): 1/.test(ls), 'author leak counts');
  const h0 = JSON.parse(text(DIR + '/home-stat-before.json')); const h1 = JSON.parse(text(DIR + '/home-stat-after.json'));
  eq(Object.keys(h0).length, 57); eq(Object.keys(h1).length, 57); eq(Object.keys(h0), Object.keys(h1));
  eq(Object.keys(h0).filter(k => k.startsWith('sessions/--%ENC_CWD%--/')).length, 24);
  eq(Object.keys(h0).filter(k => /^sessions\/--(?!%ENC_CWD%--)/.test(k)).length, 0);
  const changed = Object.keys(h0).filter(k => JSON.stringify(h0[k]) !== JSON.stringify(h1[k]));
  eq(changed.length, 3);
  ok(changed.includes('.credentials.yaml')); eq(h0['.credentials.yaml'].size, 61063); eq(h1['.credentials.yaml'].size, 62671); eq(h0['.credentials.yaml'].mtimeMs, 1797617149305); eq(h1['.credentials.yaml'].mtimeMs, 1797617291186);
  const bl = changed.find(k => k.includes('session.v4.jsonl.zstd')); const bp = changed.find(k => k.includes('session_projcache'));
  ok(bl && bp, 'B data files changed'); eq(h0[bl].size, 749); eq(h1[bl].size, 94129); eq(h0[bp].size, 3614); eq(h1[bp].size, 30252);
});

ck('host facts: 5 snapshots parse; 24 sessions; A row+detail byte-identical all five; workspace baseline/roster/catalog default equal; only B row changes (title/blank/selectable/model lastUsed/asOfSeq/updatedAt); B events 7/40/53/54/64, asOf 6/39/52/53/63; turn 1/2/3 completed (seq 32/39/63); #2 seq29->34->36 same rpc once->37->39; #4 seq45->53 canceled, never user/assistant/turn4; 3 visible user msgs; host-mid idle queue[] events40; remove-queued running queue=[item], remove-after running queue=[]; title seq19/21 auto; 5 snapshots sanitized (no raw user path / no C-slash user path)', () => {
  eq(J.map(j => j.capturedAt), ['2026-12-18T18:05:49.358Z', '2026-12-18T18:07:02.573Z', '2026-12-18T18:07:32.651Z', '2026-12-18T18:07:37.961Z', '2026-12-18T18:08:11.239Z']);
  eq(J.map(j => j.sessions.length), [24, 24, 24, 24, 24]);
  eq(J.map(j => j.sanitized), [true, true, true, true, true]);
  const A0row = JSON.stringify(J[0].sessions.find(s => s.sessionId === A)); const A0det = JSON.stringify(J[0].sessionDetails.A);
  for (let i = 0; i < 5; i++) { eq(JSON.stringify(J[i].sessions.find(s => s.sessionId === A)), A0row, 'A row ' + i); eq(JSON.stringify(J[i].sessionDetails.A), A0det, 'A detail ' + i); }
  for (let i = 1; i < 5; i++) { eq(JSON.stringify(J[i].workspaceFollowBaseline), JSON.stringify(J[0].workspaceFollowBaseline), 'ws ' + i); eq(JSON.stringify(J[i].presetRoster), JSON.stringify(J[0].presetRoster), 'roster ' + i); eq(JSON.stringify(J[i].catalogDefault), JSON.stringify(J[0].catalogDefault), 'catalog ' + i); eq(JSON.stringify(J[i].catalogFailures), '[]', 'failures ' + i); }
  eq(J.map(j => j.workspaceFollowBaseline.items.length), [2, 2, 2, 2, 2]);
  eq(J[0].sessionDetails.A.eventCount, 23); eq(J[0].sessionDetails.A.projections?.projectionsAsOfSeq ?? J[0].sessionDetails.A.queueState?.cursor, 22);
  const bRows = J.map(j => j.sessions.find(s => s.sessionId === B));
  eq(bRows.map((r, i) => [r.title, r.blank, J[i].sessionDetails.B.projections.agentPresetSelectable, r.projectionsAsOfSeq]), [[null, true, true, 6], ['撰写《排队》中文文章', false, false, 39], ['撰写《排队》中文文章', false, false, 52], ['撰写《排队》中文文章', false, false, 53], ['撰写《排队》中文文章', false, false, 63]]);
  eq(bRows[0].updatedAt, 1797521656169); eq(bRows[4].updatedAt, 1797617238566);
  eq(J.map(j => { const d = j.sessionDetails.B; return [d.eventCount, d.cursor, d.queueState.cursor, d.queueState.running, d.queueState.queue.length]; }), [[7, 6, 6, false, 0], [40, 39, 39, false, 0], [53, 52, 52, true, 1], [54, 53, 53, true, 0], [64, 63, 63, false, 0]]);
  eq(J[0].sessionDetails.B.projections.agentPreset, 'standard'); eq(J[4].sessionDetails.B.projections.agentPreset, 'standard');
  eq(J[0].sessionDetails.B.projections.modelSelection, { lastUsed: null, next: { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'low' } });
  eq(J[4].sessionDetails.B.projections.modelSelection.lastUsed, { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'low' });
  eq(J[2].sessionDetails.B.queueState.queue, [{ id: '5c723f9d-a153-42c5-9713-1d9c09123956', placement: 'queued', rpcId: 'c71adb47-5819-4e59-b38b-b22b2b55fea4', content: [{ type: 'text', text: '请只回复：这条消息应被移除。' }] }]);
  eq(J[3].sessionDetails.B.queueState.queue, []);
  eq(J.map(j => j.sessionDetails.B.events ? j.sessionDetails.B.events.length : j.sessionDetails.B.eventCount), [7, 40, 53, 54, 64]);
  eq(BEN.length, 64); eq(BEN.map(e => e.seq).join(','), Array.from({ length: 64 }, (_, i) => i).join(','));
  eq(BEN.filter(e => e.type === 'turn/start').map(e => [e.seq, e.data.turn]), [[8, 1], [33, 2], [41, 3]]);
  eq(BEN.filter(e => e.type === 'turn/end').map(e => [e.seq, e.data.turn, e.data.reason.kind]), [[32, 1, 'completed'], [39, 2, 'completed'], [63, 3, 'completed']]);
  eq(T(29).time, 1797617217787); eq(T(34).time, 1797617220342); eq(T(36).time, 1797617220372); eq(T(37).time, 1797617220566); eq(T(39).time, 1797617220567); eq(T(45).time, 1797617245209); eq(T(53).time, 1797617253201);
  const i29 = T(29).data.inserted[0]; eq(i29.id, 'b79028f7-6b15-46ff-8d45-1a2dbcf0776d'); eq(i29.source.rpcId, '04a43e74-8935-44a9-aacc-ba8d2863a782'); eq(i29.content[0].text, '请只回复：P2-04E 排队成功。');
  eq([T(34).data.removedCount, T(34).data.inserted.length, T(34).data.target], [1, 0, 'next-turn']);
  const um36 = BEN.filter(e => e.type === 'user/message' && JSON.stringify(e.data).includes('P2-04E 排队成功')); eq(um36.map(e => e.seq), [36]); eq(um36[0].data.id, i29.id); eq(um36[0].data.source.rpcId, i29.source.rpcId);
  const am37 = BEN.filter(e => e.type === 'assistant/message' && JSON.stringify(e.data).includes('P2-04E 排队成功')); eq(am37.map(e => e.seq), [37]); eq(am37[0].data.message.content[0].text, 'P2-04E 排队成功。');
  eq([T(53).data.target, T(53).data.start, T(53).data.removedCount, T(53).data.inserted, T(53).data.outcome], ['next-turn', 0, 1, [], 'canceled']);
  eq(BEN.filter(e => JSON.stringify(e.data).includes('这条消息应被移除')).map(e => e.seq + ':' + e.type), ['45:agent/inbox/spliced']);
  eq(BEN.filter(e => e.type === 'user/message' && e.data.source?.kind === 'user').map(e => e.seq), [12, 36, 44]);
  eq(BEN.filter(e => e.type === 'assistant/message').length, 6);
  eq(BEN.filter(e => e.type === 'turn/end').length, 3);
  eq(BEN.filter(e => e.type === 'session/title').map(e => [e.seq, e.data.title, e.data.source.kind]), [[19, '请写一篇约 1000 字的中文文章', 'fallback'], [21, '撰写《排队》中文文章', 'provider']]);
  eq(T(19).time, 1797617205219); eq(T(21).time, 1797617206088);
  // No raw user path in host snapshots or evidence docs; placeholders only (no actual username printed).
  const user = os.userInfo().username; const badPath = new RegExp('C:' + String.fromCharCode(92) + '+Users' + String.fromCharCode(92) + '+' + user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  for (const n of hostNames) { const raw = text(DIR + '/' + n); ok(!badPath.test(raw), 'user path in ' + n); }
  for (const n of [DIR + '/README.md', DIR + '/host-facts.txt', DIR + '/device-facts.txt', DIR + '/ui-evidence-summary.txt', 'docs/native-acceptance.md']) ok(!badPath.test(text(n)), 'user path in ' + n);
});

ck('UI evidence docs: 11 captures key strings/events/counts (02/04/05/06/07/08/09/10/11) match XML; removed prompt preview only in 07, never in final conversation; capture 04 shows draft-save ON "已开启：草稿将加密保存到本机" while 03 shows OFF "未开启本机保存" and 05-10 show "本机保存已开启" -> hidden toggle enable side effect; README/device-facts do not disclose it and device-facts says stale tap did nothing', () => {
  const X = (n) => text(DIR + '/ui-final-' + n + '.xml');
  ok(X('02-b-open').includes('事件 7 · 用户 0 · 助手 0 · 工具 0 · 隐藏 7') && X('02-b-open').includes('此会话还没有消息'));
  ok(X('03-first-typed-keyboard').includes('80 字') && X('03-first-typed-keyboard').includes('未开启本机保存') && X('03-first-typed-keyboard').includes('请写一篇约 1000 字的中文文章'));
  ok(X('04-first-running').includes('事件 22 · 用户 1 · 助手 0 · 工具 0 · 隐藏 21') && X('04-first-running').includes('· 469 字') && X('04-first-running').includes('停止'));
  ok(X('04-first-running').includes('已开启：草稿将加密保存到本机'));
  ok(X('05-queue-pending').includes('事件 30 · 用户 1 · 助手 0 · 工具 2 · 隐藏 26') && X('05-queue-pending').includes('已加入排队（Host 已受理；待当前轮结束后按序发送）。') && X('05-queue-pending').includes('待处理队列 · 1 条') && X('05-queue-pending').includes('排队中') && X('05-queue-pending').includes('请只回复：P2-04E 排队成功。') && X('05-queue-pending').includes('移除') && X('05-queue-pending').includes('本机保存已开启 · 草稿将按会话加密保存'));
  ok(X('06-auto-queue-done').includes('事件 40 · 用户 2 · 助手 2 · 工具 2 · 隐藏 33') && X('06-auto-queue-done').includes('P2-04E 排队成功。') && X('06-auto-queue-done').includes('发送'));
  ok(!X('06-auto-queue-done').includes('composer-queue-strip'));
  ok(X('07-remove-queued').includes('事件 46 · 用户 3 · 助手 2 · 工具 2 · 隐藏 38') && X('07-remove-queued').includes('待处理队列 · 1 条') && X('07-remove-queued').includes('请只回复：这条消息应被移除。') && X('07-remove-queued').includes('移除'));
  ok(X('08-remove-confirmed').includes('事件 54 · 用户 3 · 助手 2 · 工具 4 · 隐藏 43') && X('08-remove-confirmed').includes('已移除排队项（Host 已确认）。') && X('08-remove-confirmed').includes('停止'));
  ok(!X('08-remove-confirmed').includes('composer-queue-strip'));
  ok(X('09-remove-running').includes('事件 61 · 用户 3 · 助手 2 · 工具 6 · 隐藏 47') && X('09-remove-running').includes('已移除排队项（Host 已确认）。'));
  ok(X('10-after-removal-done').includes('事件 64 · 用户 3 · 助手 3 · 工具 6 · 隐藏 49') && X('10-after-removal-done').includes('发送') && X('10-after-removal-done').includes('本机保存已开启 · 草稿将按会话加密保存'));
  ok(!X('10-after-removal-done').includes('这条消息应被移除'));
  ok(X('11-final-list').includes('撰写《排队》中文文章') && X('11-final-list').includes('P2-04C 模型选择通过'));
  // capture 04 stale-tap target: Toggle bounds after keyboard hidden; tap (1182,2053) lies inside.
  ok(X('04-first-running').includes('"origBounds":"[1122,2038][1242,2110]"'), 'capture 04 Toggle bounds');
  const df = text(DIR + '/device-facts.txt');
  ok(df.includes('a tap at stale coordinate (1182,2053) at 02:06:38.406 did nothing'), 'device-facts stale-tap claim');
  ok(!/草稿将加密保存|本机保存已开启|Toggle/.test(df), 'device-facts mentions draft-save side effect?');
  ok(text(DIR + '/README.md').includes('既有可见元素（模型/Preset 行、发送/停止、草稿「本机保存已开启」）在捕获中出现'), 'README Q-L7 element mention');
  ok(!/草稿将加密保存到本机|stale.*Toggle|过时.*Toggle|开关.*已开启/.test(text(DIR + '/README.md')), 'README discloses accidental toggle?');
  findings.push({ id: 'MF-1', severity: 'must-fix (evidence/docs + undisclosed device local side effect; no HAP rebuild)', summary: 'stale tap (1182,2053) at 02:06:38.406 hit 本机保存 Toggle, not "did nothing"; P2-04b opt-in OFF->ON, capture 04 "已开启…", 05–10 "本机保存已开启…", final still ON; docs omit/disclaim it' });
  findings.push({ id: 'D-1', severity: 'doc-only low', summary: 'capture 01/11 "mtime" .409/.701 in README §3/device-facts/hap-facts conflate capture-log times with actual file mtimes .319/.632 (README §4/UI summary/actual mtimes .319/.632); other .590/.964/.622/.340 are <=1ms rounding' });
});

const failed = results.filter(r => !r.ok);
const lines = [];
lines.push('== red-verifier P2-04e independent consistency/evidence checks ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('object: HEAD ' + HEAD + ' (2026-12-19T02:13:08+08:00); parent feat ' + FEAT + '; baseline ' + BASE);
lines.push('run point: after red review + acceptance red notes appended; author HEAD evidence unchanged; red-audit 10 files separate from author manifest.');
lines.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) lines.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
lines.push('review findings: ' + findings.length);
for (const f of findings) lines.push(f.id + ' [' + f.severity + '] ' + f.summary);
lines.push('stats: author files 48 + manifest = 49; manifest 48 rows; red-audit currently ' + redFiles.length + ' files (' + redFiles.join(', ') + '); screenshots 11 JPEG / 11 XML / 11 unique; text 38 LF/0 CR; HAP unchanged; 5 Host snapshots; 252/252 + focused 14/14 unit rerun separately.');
lines.push('leak: red full scan in leak-audit.txt/json (separate); baseline docs acceptance path occurrences 21 + caps 1; author scanner excludes docs/native-acceptance.md, red scan includes it and reports newPath=0.');
lines.push('note: red notes/audit files are not in the author manifest; final record should recompute manifest, sha/size and generatedAt including all red-audit files.');
fs.writeFileSync(path.join(ROOT, OUT), lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
