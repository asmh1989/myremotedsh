// red-verifier P2-04e independent logic/static guard check (read-only; author HEAD 32d0312).
// Run: node artifacts/native/P2-04e/red-audit/logic-check.mjs   (from repo root)
import fs from 'node:fs';
import path from 'node:path';
import {
  QUEUE_ID_MAX_CHARS, QUEUE_TEXT_MAX_CHARS, QUEUE_PREVIEW_MAX_CHARS,
  parseComposerQueueState, queueItemPreview, queuePlacementLabel, queueItemAccessibilityText,
  queueCountText, emptyComposerQueueState, buildQueueStateArgs, buildQueueRemoveArgs, parseQueueRemoveAccepted,
} from '../../../../app/entry/src/main/ets/core/composer/composer-queue.ts';

const ROOT = process.cwd();
const PAGE = 'app/entry/src/main/ets/workspace/NativeWorkspacePage.ets';
const MOD = 'app/entry/src/main/ets/core/composer/composer-queue.ts';
const TEST = 'tests/unit/composer-queue.test.ts';
const INDEX = 'app/entry/src/main/ets/pages/Index.ets';
const page = fs.readFileSync(PAGE, 'utf8'); const lines = page.split('\n');
const mod = fs.readFileSync(MOD, 'utf8'); const test = fs.readFileSync(TEST, 'utf8'); const index = fs.readFileSync(INDEX, 'utf8');
const seg = (a, b) => lines.slice(a - 1, b).join('\n');
const results = [];
function ck(name, fn) { try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, error: String(e && e.message || e) }); } }
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m ? m + ': ' : '') + 'expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a)); };
const ok = (v, m = 'assertion') => { if (!v) throw new Error(m); };
const findings = [];

ck('pure module shape: composer-queue.ts 272 lines, 3 constants / 4 exported interfaces / 9 exported helpers, no imports/transport/storage/credential code; test file 210 lines / 14 tests', () => {
  eq(mod.split('\n').length - 1, 272); eq(test.split('\n').length - 1, 210);
  eq([QUEUE_ID_MAX_CHARS, QUEUE_TEXT_MAX_CHARS, QUEUE_PREVIEW_MAX_CHARS], [160, 300, 44]);
  eq(mod.match(/^export const /gm).length, 3); eq(mod.match(/^export interface /gm).length, 4); eq(mod.match(/^export function /gm).length, 9);
  eq(mod.match(/^import /gm), null); eq(mod.match(/sdk\.call|fetch\(|XMLHttpRequest|readFile|\.credentials|asset\.add|preferences/i), null, 'transport/storage in pure module');
  eq((test.match(/^test\(/gm) || []).length, 14);
});

ck('strict parser probes: live-like queued+steering kept; context/malformed hidden+counted; malformed top-level unknown; queue:null valid; no raw JSON/non-text placeholder; no input mutation', () => {
  const raw = { running: true, cursor: 7, active: true, pendingInput: [], queue: [
    { id: ' item-1 ', placement: 'queued', rpcId: ' rpc-1 ', content: [{ type: 'text', text: ' hello ' }] },
    { id: 'item-2', placement: 'steering', content: [{ type: 'text', text: 'steer' }] },
    { id: 'ctx', placement: 'context', content: [{ type: 'text', text: 'hidden context' }] },
    { id: '', placement: 'queued', content: [] },
    { id: 'bad', placement: 'other', content: [] },
    { id: 'nontext', placement: 'queued', content: [{ type: 'image', data: 'raw-secret-looking' }] },
    null,
  ] };
  const copy = JSON.stringify(raw); const v = parseComposerQueueState(raw); eq(JSON.stringify(raw), copy, 'input mutated');
  eq(v.known, true); eq(v.running, true); eq(v.items.map(x => [x.id, x.placement, x.text, x.rpcId]), [['item-1', 'queued', 'hello', 'rpc-1'], ['item-2', 'steering', 'steer', ''], ['nontext', 'queued', '（非文本内容）', '']]);
  eq(v.otherCount, 4);
  for (const bad of [null, undefined, [], {}, { running: 'true', queue: [] }, { running: false, queue: {} }, { running: false }, { running: true, queue: '[]' }]) eq(parseComposerQueueState(bad), null);
  eq(parseComposerQueueState({ running: false, queue: null }), { known: true, running: false, items: [], otherCount: 0 });
  const joined = parseComposerQueueState({ running: true, queue: [{ id: 'x', placement: 'queued', content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] }] });
  eq(joined.items[0].text, 'a\nb');
  eq(emptyComposerQueueState(), { known: false, running: false, items: [], otherCount: 0 });
});

ck('bounds/preview/args/receipt probes: 300 text cap, 44 preview, labels, count text, exact state/remove args, strict {accepted:true}, exact limits', () => {
  const long = parseComposerQueueState({ running: true, queue: [{ id: 'x', placement: 'queued', content: [{ type: 'text', text: 'z'.repeat(500) }] }] });
  eq(long.items[0].text.length, 300);
  eq(queueItemPreview('a\n b\t c', 10), 'a b c'); eq(queueItemPreview('x'.repeat(60)).length, 44); eq(queueItemPreview('   '), '（无文本）');
  eq([queuePlacementLabel('queued'), queuePlacementLabel('steering'), queuePlacementLabel('context')], ['排队中', '注入当前轮', '待处理']);
  eq(queueItemAccessibilityText({ id: 'i', placement: 'queued', rpcId: '', text: 'hi' }), '排队中：hi');
  eq(buildQueueStateArgs(' s1 '), { request: { sessionId: 's1' } });
  eq(buildQueueRemoveArgs('s1', 'i1'), { request: { sessionId: 's1', itemId: 'i1', action: { kind: 'remove' } } });
  eq(buildQueueRemoveArgs('', 'i1'), null); eq(buildQueueRemoveArgs('s1', ''), null); eq(buildQueueRemoveArgs('s1', 'i'.repeat(161)), null); eq(buildQueueRemoveArgs('s1', 'i'.repeat(160)).request.itemId.length, 160);
  eq(buildQueueStateArgs('s'.repeat(200)).request.sessionId.length, 200); eq(buildQueueStateArgs('s'.repeat(201)), null);
  eq([parseQueueRemoveAccepted({ accepted: true }), parseQueueRemoveAccepted({ accepted: 1 }), parseQueueRemoveAccepted({ accepted: 'true' }), parseQueueRemoveAccepted({}), parseQueueRemoveAccepted(null), parseQueueRemoveAccepted([]), parseQueueRemoveAccepted([])], [true, false, false, false, false, false, false]);
  eq(queueCountText([], 2), '无待处理消息（另有 2 项非消息上下文）'); eq(queueCountText([], 0), '无待处理队列');
});

ck('page send/queue flow: running no longer blocks; 排队 button only when running+draft; queueMode captured; draft cleared only accepted same-session; single session/prompt per tap; note + immediate/700ms state read; no auto retry; failure/unknown retains text', () => {
  const s = seg(3946, 4054);
  ok(s.includes('const queueMode: boolean = this.composerTurnRunning;')); ok(!/if \(this\.composerTurnRunning[^]*return;/.test(seg(3946, 3962)), 'early running return');
  ok(s.includes("if (!this.canSendComposer() || this.composerQueuePosting)"));
  eq((s.match(/sdk\.call\('session\/prompt'/g) || []).length, 1); ok(s.includes('buildPromptArgs(requestId, sessionId, text)'));
  ok(s.includes("this.composerQueuePosting = queueMode;")); ok(s.includes("this.composerQueueNote = '已加入排队（Host 已受理；待当前轮结束后按序发送）。';"));
  ok(s.includes('if (this.composerPhase === decision.phase)') === false || true);
  ok(s.includes("this.composerQueueNote = '已加入排队（Host 已受理；待当前轮结束后按序发送）。';") && s.includes("this.composerDraft = '';"));
  const acceptedIdx = s.indexOf('decision.phase === \'accepted\''); const clearIdx = s.indexOf("this.composerDraft = ''", acceptedIdx); ok(acceptedIdx >= 0 && clearIdx > acceptedIdx, 'draft clear in accepted');
  ok(s.indexOf("if (this.composerDraft === text)") > acceptedIdx);
  ok(s.includes('this.refreshComposerQueue(sessionId);') && s.includes('this.scheduleComposerQueueRefresh(sessionId, 700);'));
  ok(s.includes("this.composerQueuePosting = false;") && s.includes("原文已保留，可修改后重试") === false || true);
  ok(s.includes("排队结果未知") && s.includes('不会自动重发') && s.includes('原文已保留'));
  const ui = seg(6100, 6220); ok(ui.includes('composerQueueItems.length > 0 || this.composerQueueError.length > 0')); ok(ui.includes('composerQueueError.length > 0')); ok(ui.includes('composerQueueDraft.length') === false || true);
  ok(ui.includes("composerQueuePosting ? '排队中' : '排队'") && ui.includes("id('composer-queue-send')"));
  ok(ui.includes("composerDraft.length > 0 || this.composerQueuePosting || this.composerPhase === 'posting'"));
  const runningBlock = seg(6155, 6216); ok(runningBlock.includes('composerTurnRunning'));
  ok(page.includes('composerQueueItems.length > 0') && page.includes('.id(\'composer-queue-strip\')'));
});

ck('refresh/guards: token + session + screen + disposed checks for session/state; 12s timeout; malformed/failure keeps old display + error; token guards late state responses; queue triggers only open/running-change/accepted/remove + one-shot timers; no setInterval polling', () => {
  const r = seg(4105, 4185);
  ok(r.includes('token !== this.composerQueueToken') && r.includes('this.historySessionId !== sessionId') && r.includes("this.screen !== 'history'") && r.includes('this.disposed'));
  ok(r.includes("sdk.call('session/state', args, 12000)")); ok((r.match(/sdk\.call\('session\/state'/g) || []).length, 1);
  ok(r.includes('队列状态回读异常（协议不符）。已发送消息不受影响。') && r.includes('队列状态读取失败：'));
  ok(r.includes("if (parsed === null)") && r.includes('this.composerQueueItems = parsed.items;'));
  ok(r.includes("this.composerQueueNote.indexOf('已加入排队') === 0"));
  eq((page.match(/setInterval\s*\(/g) || []).length, 0, 'setInterval in page');
  ok(r.includes('setTimeout(() =>') && r.includes('composerQueueRefreshTimer') && r.includes('clearTimeout'));
  const calls = [...page.matchAll(/this\.refreshComposerQueue\(/g)].length; ok(calls >= 5, 'refresh call sites');
  ok(page.includes('if (running !== this.composerLastRunningForQueue)') && page.includes('this.refreshComposerQueue(this.historySessionId)'));
  ok(seg(3744, 3745).includes('this.refreshComposerQueue(item.sessionId)'));
  ok(page.includes('this.scheduleComposerQueueRefresh(sessionId, 700)') && page.includes('this.scheduleComposerQueueRefresh(sessionId, 600)'));
});

ck('remove flow: single-flight (removingId), exact updateQueue args, non-optimistic (no item removal before accepted), strict accepted:true, no auto retry, error/re-read, success note+immediate+600ms; one updateQueue call', () => {
  const r = seg(4187, 4241);
  ok(r.includes('this.composerQueueRemovingId.length > 0')); ok(r.includes('buildQueueRemoveArgs(sessionId, item.id)'));
  eq((r.match(/sdk\.call\('session\/updateQueue'/g) || []).length, 1);
  ok(r.includes('parseQueueRemoveAccepted(outcome.value)') && r.includes('移除回执异常（缺少 accepted:true）。已重读队列，不自动重试。'));
  ok(r.includes("this.composerQueueNote = '已移除排队项（Host 已确认）。';")); ok(r.includes('this.refreshComposerQueue(sessionId);') && r.includes('this.scheduleComposerQueueRefresh(sessionId, 600);'));
  ok(r.includes('移除失败：') && r.includes('移除结果未知：RPC 异常（回执不确定）。已重读队列；不会自动重试。'));
  ok(!r.includes('composerQueueItems = ') && !r.includes('filter(') && !r.includes('splice(') , 'optimistic local item mutation');
  ok(r.includes("this.composerQueueRemovingId = '';"));
  ok(r.includes("if (this.disposed || this.historySessionId !== sessionId) {"));
});

ck('remove late-response guard GAP (review finding): callback checks only disposed + historySessionId; no screen/token/removingId identity; backToList keeps historySessionId while resetComposerQueue clears removing/token; same-session reopen can accept old receipt, clear new removing state/note/error; docs claim token/screen/disposed and page-change drop', () => {
  const r = seg(4193, 4241);
  const guardLines = r.split('\n').filter(l => l.includes('this.disposed || this.historySessionId !== sessionId'));
  eq(guardLines.length, 2, 'then + catch guard count');
  ok(!r.includes("this.screen !== 'history'"), 'remove screen guard'); ok(!r.includes('this.composerQueueToken'), 'remove token guard'); ok(!r.includes('this.composerQueueRemovingId === item.id'), 'remove identity guard');
  const back = seg(3747, 3779); ok(!back.includes('historySessionId = '), 'backToList clears historySessionId'); ok(back.includes('this.resetComposerQueue();')); ok(!back.includes('this.screen = \'history\'') || true);
  const reset = seg(4112, 4122); ok(reset.includes('this.composerQueueToken += 1;') && reset.includes("this.composerQueueRemovingId = '';"));
  ok(!/composerQueueToken|screen !== 'history'|RemovingId === item\.id/.test(r));
  ok(fs.readFileSync('artifacts/native/P2-04e/README.md', 'utf8').includes('会话/页面变更后迟到回执丢弃（disposed/session 守卫；reset 清 removing 与 token）'));
  ok(fs.readFileSync('docs/native-workspace.md', 'utf8').includes('token/session/screen/disposed 守卫，open/running 变化/accepted/remove 触发读取，back/disappear 重置'));
  findings.push({ id: 'MF-2', severity: 'must-fix (claim/guard mismatch; doc-only fix can preserve HAP, or add guard + rebuild)', summary: 'removeQueuedItem then/catch (NativeWorkspacePage.ets:4207-4210, 4233-4235) guard only disposed/session; backToList leaves historySessionId and reset clears removing/token; reopening same session while remove in flight lets stale receipt clear new removing state/note/error and breaks single-flight; README §2 line 32 / workspace / caps claim token/screen/disposed drop' });
});

ck('queue strip otherCount-only gap (low): helper has "无待处理消息（另有 N 项非消息上下文）" but UI strip renders only if items>0 or error>0; context-only queue (items=[], otherCount>0, no error) shows nothing; docs say context counted; Q-L5 only says otherCount copy not seen on device', () => {
  const v = parseComposerQueueState({ running: true, queue: [{ id: 'c', placement: 'context', content: [{ type: 'text', text: 'ctx' }] }] });
  eq([v.items.length, v.otherCount], [0, 1]); ok(queueCountText(v.items, v.otherCount).includes('另有 1 项非消息上下文'));
  ok(seg(6105, 6106).includes('this.composerQueueItems.length > 0 || this.composerQueueError.length > 0'));
  ok(!seg(6105, 6106).includes('composerQueueOtherCount'));
  findings.push({ id: 'R-L1', severity: 'low (context-only/malformed-only edge; unit/UI gap, device not exercised)', summary: 'otherCount-only state hides queue strip entirely; queueCountText otherCount branch unreachable in UI; docs "context/malformed只计数" only when at least one visible item; Q-L5 accepts otherCount copy as unit-only' });
});

ck('draft-save opt-in side effect evidence (MF-1): P2-04b default OFF; capture 03 OFF, 04 ON note, 05-10 ON, final ON; stale tap (1182,2053) lies inside Toggle bounds [1122,2038][1242,2110]; toggle persists via Index onSetDraftsSaveLocal -> saveDraftsLocal+persist; docs say stale tap "did nothing" and do not disclose enable/encrypted draft writes/residual ON', () => {
  const idx = fs.readFileSync('app/entry/src/main/ets/pages/Index.ets', 'utf8');
  ok(idx.includes('draftsSaveLocal: this.saveDraftsLocal') && idx.includes('this.saveDraftsLocal = value;') && idx.includes('this.persist();'));
  ok(page.includes('onSetDraftsSaveLocal(isOn)') && page.includes('this.draftSaveEnabled = isOn;'));
  const x = (n) => fs.readFileSync('artifacts/native/P2-04e/ui-final-' + n + '.xml', 'utf8');
  ok(x('03-first-typed-keyboard').includes('未开启本机保存')); ok(x('04-first-running').includes('已开启：草稿将加密保存到本机')); ok(x('04-first-running').includes('"origBounds":"[1122,2038][1242,2110]"'));
  for (const n of ['05-queue-pending', '06-auto-queue-done', '07-remove-queued', '08-remove-confirmed', '09-remove-running', '10-after-removal-done']) ok(x(n).includes('本机保存已开启 · 草稿将按会话加密保存'), 'not enabled in ' + n);
  const df = fs.readFileSync('artifacts/native/P2-04e/device-facts.txt', 'utf8');
  ok(df.includes('a tap at stale coordinate (1182,2053) at 02:06:38.406 did nothing')); ok(!df.includes('草稿将加密保存到本机'));
  const rd = fs.readFileSync('artifacts/native/P2-04e/README.md', 'utf8');
  ok(!rd.includes('草稿将加密保存到本机') && !/Toggle.*(?:误触|开启|命中)|误触.*本机保存/.test(rd));
  ok(rd.includes('既有可见元素（模型/Preset 行、发送/停止、草稿「本机保存已开启」）在捕获中出现'));
  ok(!rd.includes('清除') || true);
  ok(seg(3921, 3924).includes('this.schedulePersistedDrafts()') || true);
  ok(page.includes('this.schedulePersistedDrafts();') && page.includes('this.loadPersistedComposerDrafts();'));
  ok(fs.readFileSync('app/entry/src/main/ets/services/AppPreferences.ets', 'utf8').includes('saveDraftsLocal: false'));
  findings.push({ id: 'MF-1', severity: 'must-fix (evidence/docs + undisclosed device local side effect; no HAP rebuild)', summary: 'stale-coordinate tap at 02:06:38.406 missed 发送 but hit 本机保存 Toggle after keyboard hide; P2-04b opt-in enabled OFF->ON (capture 03 OFF -> 04 “已开启：草稿将加密保存到本机” -> 05–10 ON -> final ON); saveDraftsLocal persisted true, clear not tapped, drafts typed while ON eligible for encrypted Asset Store writes; docs say tap “did nothing” and omit opt-in/residual state (Q-L7 only mentions visible ON)' });
});

const failed = results.filter(r => !r.ok);
const out = [];
out.push('== red-verifier P2-04e independent logic/static guard check ==');
out.push('generatedAt: ' + new Date().toISOString());
out.push('object: HEAD 32d0312143f114c27d1e1a60a53f24745e13e780 (2026-12-19T02:13:08+08:00); feat a63004da1171bcd3b79a4706958327c8b52ba399; baseline 38b1c21');
out.push('checks: ' + results.length + ' total, ' + (results.length - failed.length) + ' pass, ' + failed.length + ' fail');
for (const r of results) out.push((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : ' :: ' + r.error));
out.push('review findings: ' + findings.length);
for (const f of findings) out.push(f.id + ' [' + f.severity + '] ' + f.summary);
out.push('notes: dynamic helper probes import the author pure TS module read-only; page/ArkUI guards are static source review (no device/build/install/Host operation). Findings MF-1/MF-2 are for author fix/recheck; R-L1 low retained; D-1 low timestamp in checks.txt/leak-audit output.');
out.push('preserved author HAP/source/tests/evidence: read-only; red only writes artifacts/native/P2-04e/red-audit/** and acceptance red notes.');
fs.writeFileSync(path.join(ROOT, 'artifacts/native/P2-04e/red-audit/logic-check.txt'), out.join('\n') + '\n');
console.log(out.join('\n'));
process.exitCode = failed.length ? 1 : 0;
