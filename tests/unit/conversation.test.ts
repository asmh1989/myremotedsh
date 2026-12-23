import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildConversation,
  conversationPlainText,
  groupConversationItems,
  mergeConversationRecords,
  processTextPreview,
  toolResultPreview,
  toolStateLabel,
} from '../../app/entry/src/main/ets/core/protocol/conversation.ts';
import { isTurnRunningFromRecords } from '../../app/entry/src/main/ets/core/composer/composer.ts';
import { extractHistoryView } from '../../app/entry/src/main/ets/core/protocol/history.ts';
import type { HistoryEntry, SessionEventRecord } from '../../app/entry/src/main/ets/core/protocol/history.ts';

function e(partial: Partial<HistoryEntry> & Pick<HistoryEntry, 'seq' | 'kind'>): HistoryEntry {
  return {
    endSeq: partial.seq,
    speaker: '',
    text: '',
    detail: '',
    tone: 'muted',
    ...partial,
  } as HistoryEntry;
}

test('conversation: user and assistant rows keep order and merge same-seq text blocks', () => {
  const model = buildConversation([
    e({ seq: 1, kind: 'user', speaker: '你', text: '你好', tone: 'user' }),
    e({ seq: 2, kind: 'assistant', speaker: 'DSH', text: '# 标题', tone: 'assistant' }),
    e({ seq: 2, kind: 'assistant', speaker: 'DSH', text: '**正文**', tone: 'assistant' }),
    e({ seq: 3, kind: 'reasoning', speaker: '思考', text: '第一步', tone: 'muted' }),
    e({ seq: 3, kind: 'reasoning', speaker: '思考', text: '第二步', tone: 'muted' }),
  ]);
  assert.deepEqual(model.items.map(i => i.kind), ['user', 'assistant', 'reasoning']);
  assert.equal(model.items[1].text, '# 标题\n\n**正文**');
  assert.equal(model.items[2].text, '第一步\n\n第二步');
  assert.equal(model.userCount, 1);
  assert.equal(model.assistantCount, 1);
  assert.equal(model.reasoningCount, 1);
  assert.notEqual(model.items[0].key, model.items[1].key);
});

test('conversation: tool call and result are paired into one card', () => {
  const model = buildConversation([
    e({ seq: 4, kind: 'user', speaker: '你', text: '读文件', tone: 'user' }),
    e({
      seq: 5, kind: 'tool-call', speaker: '工具调用 · read', text: '{"path":"a.md"}',
      detail: 'call_1', tone: 'tool',
    }),
    e({
      seq: 6, kind: 'tool-result', speaker: '工具结果 · read', text: '文件内容',
      detail: '', tone: 'tool',
    }),
    e({ seq: 7, kind: 'assistant', speaker: 'DSH', text: '读到了。', tone: 'assistant' }),
  ]);
  assert.deepEqual(model.items.map(i => i.kind), ['user', 'tool', 'assistant']);
  const tool = model.items[1].tool;
  assert.ok(tool);
  assert.equal(tool!.name, 'read');
  assert.equal(tool!.callId, 'call_1');
  assert.equal(tool!.args, '{"path":"a.md"}');
  assert.equal(tool!.result, '文件内容');
  assert.equal(tool!.hasResult, true);
  assert.equal(tool!.resultIsError, false);
  assert.equal(model.toolCount, 1);
});

test('conversation: multiple tools pair by name; failed and orphan results stay explicit', () => {
  const model = buildConversation([
    e({ seq: 10, kind: 'tool-call', speaker: '工具调用 · read', text: 'a', detail: 'c1', tone: 'tool' }),
    e({ seq: 11, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'b', detail: 'c2', tone: 'tool' }),
    e({ seq: 12, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'boom', detail: 'isError · E1', tone: 'error' }),
    e({ seq: 13, kind: 'tool-result', speaker: '工具结果 · read', text: 'ok', detail: '', tone: 'tool' }),
    e({ seq: 14, kind: 'tool-result', speaker: '工具结果', text: '孤儿结果', detail: '', tone: 'tool' }),
  ]);
  assert.deepEqual(model.items.map(i => i.kind), ['tool', 'tool', 'tool']);
  const read = model.items[0].tool!;
  assert.equal(read.name, 'read');
  assert.equal(read.result, 'ok');
  assert.equal(read.resultIsError, false);
  const pwsh = model.items[1].tool!;
  assert.equal(pwsh.name, 'pwsh');
  assert.equal(pwsh.result, 'boom');
  assert.equal(pwsh.resultIsError, true);
  assert.equal(pwsh.resultDetail, 'isError · E1');
  assert.equal(model.items[2].kind, 'tool');
  assert.equal(model.items[2].tool?.hasResult, true);
  assert.equal(model.items[2].tool?.result, '孤儿结果');
  assert.equal(model.toolCount, 3);
});

test('conversation: error, notice, unknown and future kinds remain visible', () => {
  const model = buildConversation([
    e({ seq: 20, kind: 'error', speaker: '本轮失败', text: 'no api key', detail: 'MISSING_CREDENTIAL', tone: 'error' }),
    e({ seq: 21, kind: 'notice', speaker: '本轮已停止', text: '已停止', tone: 'muted' }),
    e({ seq: 22, kind: 'unknown', speaker: '未知内容', text: '[暂不支持的内容块：foo]', tone: 'muted' }),
    e({ seq: 23, kind: 'future-shape', speaker: '将来', text: '保留可见', tone: 'muted' }),
  ]);
  assert.deepEqual(model.items.map(i => i.kind), ['error', 'notice', 'unknown', 'notice']);
  assert.equal(model.errorCount, 1);
  assert.equal(model.noticeCount, 2);
  assert.equal(model.unknownCount, 1);
  assert.equal(model.items[0].detail, 'MISSING_CREDENTIAL');
});

test('conversation: streaming tail appends, then disappears when final assistant text arrives', () => {
  const base = [
    e({ seq: 1, kind: 'user', speaker: '你', text: '写一段', tone: 'user' }),
  ];
  const live = buildConversation(base, { streamingText: '正在 **生成**', streaming: true });
  assert.equal(live.items.length, 2);
  assert.equal(live.items[1].kind, 'assistant');
  assert.equal(live.items[1].streaming, true);
  assert.equal(live.items[1].key, 'streaming');
  assert.equal(live.streaming, true);
  assert.equal(live.assistantCount, 1);

  const done = buildConversation([
    ...base,
    e({ seq: 2, kind: 'assistant', speaker: 'DSH', text: '正在 **生成** 完成。', tone: 'assistant' }),
  ], { streamingText: '正在 **生成**', streaming: true });
  assert.equal(done.items.length, 2);
  assert.equal(done.items[1].streaming, false);
  assert.equal(done.items[1].text, '正在 **生成** 完成。');
  assert.equal(done.streaming, false);
});

test('conversation: streaming tail dedupes the committed answer of this turn behind a notice', () => {
  const entries = [
    e({ seq: 1, kind: 'user', speaker: '你', text: 'q', tone: 'user' }),
    e({ seq: 2, kind: 'assistant', speaker: 'DSH', text: 'final answer', tone: 'assistant' }),
    e({ seq: 3, kind: 'notice', speaker: '提示', text: 'partial notice', tone: 'muted' }),
  ];
  const model = buildConversation(entries, { streamingText: 'final answer', streaming: true });
  assert.deepEqual(model.items.map(i => i.kind), ['user', 'assistant', 'notice']);
  assert.equal(model.items[1].text, 'final answer');
  assert.equal(model.assistantCount, 1);
  assert.equal(model.streaming, false);
});

test('conversation: empty stream does not add a ghost row', () => {
  const model = buildConversation([e({ seq: 1, kind: 'user', speaker: '你', text: 'hi', tone: 'user' })], {
    streamingText: '', streaming: true,
  });
  assert.equal(model.items.length, 1);
  assert.equal(model.streaming, false);
});

test('conversation: live reasoning tail stays separate from assistant text', () => {
  const base = [e({ seq: 1, kind: 'user', speaker: '你', text: '想一想', tone: 'user' })];
  const model = buildConversation(base, {
    streamingReasoning: '先分析一下', streamingText: '答案是 42', streaming: true,
  });
  assert.deepEqual(model.items.map(i => i.kind), ['user', 'reasoning', 'assistant']);
  assert.equal(model.items[1].key, 'streaming-reasoning');
  assert.equal(model.items[1].streaming, true);
  assert.equal(model.items[1].text, '先分析一下');
  assert.equal(model.items[2].text, '答案是 42');
  assert.equal(model.reasoningCount, 1);
  assert.equal(model.assistantCount, 1);
  // Reasoning-only phase: no ghost assistant row yet.
  const thinking = buildConversation(base, { streamingReasoning: '仍在思考', streamingText: '', streaming: true });
  assert.deepEqual(thinking.items.map(i => i.kind), ['user', 'reasoning']);
  assert.equal(thinking.assistantCount, 0);
});

test('conversation: keys are deterministic and plain-text export keeps tool details', () => {
  const entries = [
    e({ seq: 1, kind: 'user', speaker: '你', text: 'q', tone: 'user' }),
    e({ seq: 2, kind: 'tool-call', speaker: '工具调用 · read', text: '{"p":1}', detail: 'c1', tone: 'tool' }),
    e({ seq: 3, kind: 'tool-result', speaker: '工具结果 · read', text: 'res', detail: '', tone: 'tool' }),
    e({ seq: 4, kind: 'assistant', speaker: 'DSH', text: 'ans', tone: 'assistant' }),
  ];
  const a = buildConversation(entries);
  const b = buildConversation(entries);
  assert.deepEqual(a.items.map(i => i.key), b.items.map(i => i.key));
  const text = conversationPlainText(a);
  assert.match(text, /## 你\n\nq/);
  assert.match(text, /### 工具 · read/);
  assert.match(text, /"p":1/);
  assert.match(text, /res/);
  assert.match(text, /## DSH\n\nans/);
});

test('conversation: live records merge with loaded window by seq and live copy wins', () => {
  const existing = [
    { seq: 1, type: 'session/start' },
    { seq: 2, type: 'user/message' },
    { seq: 5, type: 'assistant/message' },
  ] as unknown as SessionEventRecord[];
  const incoming = [
    { seq: 5, type: 'assistant/message', time: 2 },
    { seq: 6, type: 'turn/end' },
    { seq: 2, type: 'user/message' },
  ] as unknown as SessionEventRecord[];
  const merged = mergeConversationRecords(existing, incoming);
  assert.deepEqual(merged.map(r => r.seq), [1, 2, 5, 6]);
  assert.equal(merged[2].time, 2);
  // Inputs are not mutated.
  assert.equal(existing.length, 3);
  assert.equal(incoming.length, 3);
});

test('P2-05a: tool results pair by exact toolCallId even when same-name calls finish out of order', () => {
  const model = buildConversation([
    e({
      seq: 30, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'first-command',
      detail: 'call_a', toolCallId: 'call_a', tone: 'tool',
    }),
    e({
      seq: 31, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'second-command',
      detail: 'call_b', toolCallId: 'call_b', tone: 'tool',
    }),
    e({
      seq: 32, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'result-b',
      detail: '', toolCallId: 'call_b', tone: 'tool',
    }),
    e({
      seq: 33, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'result-a',
      detail: '', toolCallId: 'call_a', tone: 'tool',
    }),
  ]);
  assert.equal(model.items.length, 2);
  const first = model.items[0].tool!;
  const second = model.items[1].tool!;
  assert.equal(first.callId, 'call_a');
  assert.equal(first.args, 'first-command');
  assert.equal(first.result, 'result-a');
  assert.equal(first.hasResult, true);
  assert.equal(first.state, 'success');
  assert.equal(second.callId, 'call_b');
  assert.equal(second.args, 'second-command');
  assert.equal(second.result, 'result-b');
  assert.equal(second.hasResult, true);
  assert.equal(second.state, 'success');
  assert.equal(model.toolCount, 2);
});

test('P2-05a: an explicit unmatched toolCallId stays an orphan result and never falls back to a same-name pending call', () => {
  const model = buildConversation([
    e({
      seq: 40, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'pending-command',
      detail: 'call_pending', toolCallId: 'call_pending', tone: 'tool',
    }),
    e({
      seq: 41, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'orphan-output',
      detail: '', toolCallId: 'call_unknown', tone: 'tool',
    }),
  ]);
  assert.equal(model.items.length, 2);
  const pending = model.items[0].tool!;
  assert.equal(pending.callId, 'call_pending');
  assert.equal(pending.hasResult, false);
  assert.equal(pending.result, '');
  assert.equal(pending.state, 'unknown');
  const orphan = model.items[1].tool!;
  assert.equal(orphan.callId, 'call_unknown');
  assert.equal(orphan.hasResult, true);
  assert.equal(orphan.result, 'orphan-output');
  assert.equal(orphan.state, 'success');
  assert.equal(orphan.args, '');
});

test('P2-05a: tool states are explicit: running while streaming, canceled after aborted notice, unknown when idle/interrupted, error on error result', () => {
  const call = e({
    seq: 50, kind: 'tool-call', speaker: '工具调用 · read', text: '{"path":"a.md"}',
    detail: 'call_50', toolCallId: 'call_50', tone: 'tool',
  });
  const streaming = buildConversation([call], { streaming: true });
  assert.equal(streaming.items[0].tool!.state, 'running');
  const idle = buildConversation([call]);
  assert.equal(idle.items[0].tool!.state, 'unknown');
  const aborted = buildConversation([
    call,
    e({ seq: 51, kind: 'notice', speaker: '本轮已停止', text: '这一轮已被停止。', detail: 'aborted', tone: 'muted' }),
  ]);
  assert.equal(aborted.items[0].tool!.state, 'canceled');
  const interrupted = buildConversation([
    call,
    e({ seq: 52, kind: 'notice', speaker: '本轮被中断', text: '电脑端在这一轮结束前断开或重启。', detail: 'interrupted', tone: 'muted' }),
  ]);
  assert.equal(interrupted.items[0].tool!.state, 'unknown');
  const failed = buildConversation([
    call,
    e({
      seq: 53, kind: 'tool-result', speaker: '工具结果 · read', text: 'boom',
      detail: 'isError · E1', toolCallId: 'call_50', tone: 'error',
    }),
  ]);
  assert.equal(failed.items[0].tool!.state, 'error');
  assert.equal(failed.items[0].tool!.hasResult, true);
  // A state change changes the row key so ForEach rebuilds the tool card.
  assert.notEqual(idle.items[0].key, failed.items[0].key);
  assert.equal(toolStateLabel('success'), '完成');
  assert.equal(toolStateLabel('error'), '失败');
  assert.equal(toolStateLabel('running'), '运行中');
  assert.equal(toolStateLabel('canceled'), '已取消');
  assert.equal(toolStateLabel('unknown'), '未知');
  assert.equal(toolStateLabel('something-else'), '未知');
});

test('P2-05 R46: Host tool/result isError · ABORTED maps to canceled (not error), keeps its result and pairs by callId', () => {
  const canceled = buildConversation([
    e({
      seq: 54, kind: 'tool-call', speaker: '工具调用 · pwsh', text: '{"command":"sleep 30"}',
      detail: 'call_aborted', toolCallId: 'call_aborted', tone: 'tool',
    }),
    e({
      seq: 55, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'Error: tool call aborted',
      detail: 'isError · ABORTED', toolCallId: 'call_aborted', tone: 'error',
    }),
  ]);
  const tool = canceled.items[0].tool!;
  assert.equal(tool.state, 'canceled');
  assert.equal(tool.resultIsError, true);
  assert.equal(tool.hasResult, true);
  assert.equal(tool.resultDetail, 'isError · ABORTED');
  assert.equal(tool.result, 'Error: tool call aborted');
  assert.equal(toolStateLabel(tool.state), '已取消');

  // Other isError codes remain the generic error state.
  const failed = buildConversation([
    e({
      seq: 56, kind: 'tool-call', speaker: '工具调用 · read', text: '{"path":"missing"}',
      detail: 'call_failed', toolCallId: 'call_failed', tone: 'tool',
    }),
    e({
      seq: 57, kind: 'tool-result', speaker: '工具结果 · read', text: 'not found',
      detail: 'isError · FS_NOT_FOUND', toolCallId: 'call_failed', tone: 'error',
    }),
  ]);
  assert.equal(failed.items[0].tool!.state, 'error');

  // Group counts use the same five-state model: an aborted call is 已取消, not 失败.
  const grouped = groupConversationItems(buildConversation([
    e({
      seq: 58, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'sleep 30',
      detail: 'call_stop', toolCallId: 'call_stop', tone: 'tool',
    }),
    e({
      seq: 59, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'Error: tool call aborted',
      detail: 'isError · ABORTED', toolCallId: 'call_stop', tone: 'error',
    }),
    e({
      seq: 60, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'hostname',
      detail: 'call_ok', toolCallId: 'call_ok', tone: 'tool',
    }),
    e({
      seq: 61, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'SUN-T1',
      detail: '', toolCallId: 'call_ok', tone: 'tool',
    }),
  ]).items);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].summary, '已取消 1 · 完成 1');
  assert.equal(grouped[0].items[0].tool!.state, 'canceled');
});

test('P2-05 R47: Host error.code survives history parsing and maps the semantic five-state vocabulary', () => {
  const cases: Array<[string, string]> = [
    ['ABORTED', 'canceled'],
    ['ABORTED_BEFORE_DISPATCH', 'canceled'],
    ['TOOL_NOT_STARTED', 'canceled'],
    ['SEARCH_ABORTED', 'canceled'],
    ['WEB_ABORTED', 'canceled'],
    ['ASK_ABORTED', 'canceled'],
    ['SESSION_QUERY_ABORTED', 'canceled'],
    ['TOOL_OUTCOME_UNKNOWN', 'unknown'],
    ['FS_ABORTED', 'unknown'],
    ['FS_NOT_FOUND', 'error'],
    ['TOOL_TIMEOUT', 'error'],
    ['E_OTHER', 'error'],
  ];
  for (const [code, expected] of cases) {
    const records = [
      {
        type: 'tool/call', seq: 1, data: { callId: 'call_' + code, name: 'pwsh', arguments: '{}' },
      },
      {
        type: 'tool/result', seq: 2,
        data: {
          message: {
            role: 'tool', toolCallId: 'call_' + code, isError: true,
            content: [{ type: 'text', text: 'result text for ' + code }],
          },
          error: { name: 'TestToolError', code: code },
        },
      },
    ] as unknown as SessionEventRecord[];
    const view = extractHistoryView(records);
    const resultEntry = view.entries.find(entry => entry.kind === 'tool-result')!;
    assert.equal(resultEntry.toolErrorCode, code);
    assert.equal(resultEntry.detail, 'isError · ' + code);
    const model = buildConversation(view.entries);
    assert.equal(model.items[0].tool!.state, expected, code);
    assert.equal(model.items[0].tool!.resultIsError, true);
    assert.equal(model.items[0].tool!.result, 'result text for ' + code);
  }
});

test('P2-05a MF-1: real turnRunning marks pending tools running when text streaming is false, and page wires composerTurnRunning into ConversationView', () => {
  const call = e({
    seq: 60, kind: 'tool-call', speaker: '工具调用 · pwsh', text: '{"command":"slow"}',
    detail: 'call_60', toolCallId: 'call_60', tone: 'tool',
  });
  const noTextStream = buildConversation([call], { streaming: false, turnRunning: true });
  assert.equal(noTextStream.items[0].tool!.state, 'running');
  const idle = buildConversation([call], { streaming: false, turnRunning: false });
  assert.equal(idle.items[0].tool!.state, 'unknown');
  assert.equal(buildConversation([call], { streaming: true }).items[0].tool!.state, 'running');
  // A turn with assistant/message followed by tool/call and no turn/end is an
  // open turn even though assistant text streaming has already stopped.
  const openTurn = [
    { seq: 1, type: 'turn/start', data: null },
    { seq: 2, type: 'user/message', data: { content: [{ type: 'text', text: 'run a tool' }], source: { kind: 'human', rpcId: 'rpc-1' } } },
    { seq: 3, type: 'step/start', data: null },
    { seq: 4, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'calling tool' }] } } },
    { seq: 5, type: 'tool/call', data: { callId: 'call_60', name: 'pwsh', arguments: '{"command":"slow"}' } },
  ] as unknown as SessionEventRecord[];
  assert.equal(isTurnRunningFromRecords(openTurn), true);
  const wired = buildConversation([call], {
    streaming: false,
    turnRunning: isTurnRunningFromRecords(openTurn),
  });
  assert.equal(wired.items[0].tool!.state, 'running');

  const root = new URL('../../app/entry/src/main/ets/', import.meta.url);
  const page = readFileSync(new URL('workspace/NativeWorkspacePage.ets', root), 'utf8');
  const view = readFileSync(new URL('components/ConversationView.ets', root), 'utf8');
  assert.match(page, /turnRunning:\s*this\.composerTurnRunning/);
  assert.match(view, /@Prop turnRunning: boolean = false;/);
  assert.match(view, /turnRunning:\s*this\.turnRunning/);
});

test('P2-05b: consecutive same-name tool cards group into an expandable summary while non-tool rows stay unchanged', () => {
  const model = buildConversation([
    e({ seq: 70, kind: 'user', speaker: '你', text: 'run two tools', tone: 'user' }),
    e({
      seq: 71, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'first',
      detail: 'c1', toolCallId: 'c1', tone: 'tool',
    }),
    e({
      seq: 72, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'ok-1',
      detail: '', toolCallId: 'c1', tone: 'tool',
    }),
    e({
      seq: 73, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'second',
      detail: 'c2', toolCallId: 'c2', tone: 'tool',
    }),
    e({
      seq: 74, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'boom',
      detail: 'isError · E1', toolCallId: 'c2', tone: 'error',
    }),
    e({ seq: 75, kind: 'assistant', speaker: 'DSH', text: 'done', tone: 'assistant' }),
    e({
      seq: 76, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'third',
      detail: 'c3', toolCallId: 'c3', tone: 'tool',
    }),
  ]);
  assert.equal(model.items.length, 5);
  assert.equal(model.toolCount, 3);
  const groups = groupConversationItems(model.items);
  assert.equal(groups.length, 4);
  assert.equal(groups[0].key, model.items[0].key);
  assert.equal(groups[0].count, 1);
  assert.equal(groups[1].count, 2);
  assert.equal(groups[1].name, 'pwsh');
  assert.equal(groups[1].summary, '失败 1 · 完成 1');
  assert.equal(groups[1].items.length, 2);
  assert.equal(groups[1].items[0].tool!.args, 'first');
  assert.equal(groups[1].items[0].tool!.result, 'ok-1');
  assert.equal(groups[1].items[1].tool!.args, 'second');
  assert.equal(groups[1].items[1].tool!.result, 'boom');
  assert.match(groups[1].key, /^toolgroup-pwsh-71-2-/);
  assert.equal(groups[2].key, model.items[3].key);
  assert.equal(groups[3].key, model.items[4].key);
  assert.equal(groups[3].count, 1);
  // State changes alter the group key (summary row rebuild) but not item keys.
  const allSuccess = buildConversation([
    e({
      seq: 80, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'a',
      detail: 'd1', toolCallId: 'd1', tone: 'tool',
    }),
    e({
      seq: 81, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'b',
      detail: 'd2', toolCallId: 'd2', tone: 'tool',
    }),
    e({
      seq: 82, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'ok-a',
      detail: '', toolCallId: 'd1', tone: 'tool',
    }),
    e({
      seq: 83, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'ok-b',
      detail: '', toolCallId: 'd2', tone: 'tool',
    }),
  ]);
  const successGroups = groupConversationItems(allSuccess.items);
  assert.equal(successGroups.length, 1);
  assert.equal(successGroups[0].count, 2);
  assert.equal(successGroups[0].summary, '完成 2');
  // Different tool names and non-tool separators break runs.
  const separated = buildConversation([
    e({ seq: 90, kind: 'tool-call', speaker: '工具调用 · read', text: 'a', detail: 'r1', toolCallId: 'r1', tone: 'tool' }),
    e({ seq: 91, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'b', detail: 'p1', toolCallId: 'p1', tone: 'tool' }),
    e({ seq: 92, kind: 'assistant', speaker: 'DSH', text: 'between', tone: 'assistant' }),
    e({ seq: 93, kind: 'tool-call', speaker: '工具调用 · read', text: 'c', detail: 'r2', toolCallId: 'r2', tone: 'tool' }),
  ]);
  assert.deepEqual(groupConversationItems(separated.items).map(g => g.count), [1, 1, 1, 1]);
  // Reasoning between same-name tools is folded into the group and comes back
  // in order on expand; trailing reasoning is NOT swallowed by a group.
  const withReasoning = buildConversation([
    e({ seq: 94, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'a', detail: 'q1', toolCallId: 'q1', tone: 'tool' }),
    e({ seq: 94, kind: 'reasoning', speaker: '思考', text: 'think between', tone: 'muted' }),
    e({ seq: 95, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'b', detail: 'q2', toolCallId: 'q2', tone: 'tool' }),
  ]);
  const folded = groupConversationItems(withReasoning.items);
  assert.equal(folded.length, 1);
  assert.equal(folded[0].count, 2);
  assert.equal(folded[0].items.length, 3);
  assert.equal(folded[0].items[1].kind, 'reasoning');
  assert.equal(folded[0].summary, '未知 2');
  const trailingReasoning = buildConversation([
    e({ seq: 96, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'a', detail: 't1', toolCallId: 't1', tone: 'tool' }),
    e({ seq: 97, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'b', detail: 't2', toolCallId: 't2', tone: 'tool' }),
    e({ seq: 97, kind: 'reasoning', speaker: '思考', text: 'after both', tone: 'muted' }),
  ]);
  const trailingGroups = groupConversationItems(trailingReasoning.items);
  assert.deepEqual(trailingGroups.map(g => g.count), [2, 1]);
  assert.equal(trailingGroups[1].key, trailingReasoning.items[2].key);
  const empty = groupConversationItems([]);
  assert.equal(empty.length, 0);
});

test('P2-05c: toolResultPreview flattens/caps completed results, labels errors, and invents nothing for pending or missing results', () => {
  const model = buildConversation([
    e({ seq: 100, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'a', detail: 'p1', tone: 'tool' }),
    e({ seq: 101, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'b', detail: 'p2', tone: 'tool' }),
    e({ seq: 102, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'c', detail: 'p3', tone: 'tool' }),
    e({ seq: 103, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'first line\n  second\tline  ', detail: '', toolCallId: 'p1', tone: 'tool' }),
    e({ seq: 104, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'boom', detail: 'isError · E1', toolCallId: 'p2', tone: 'error' }),
    e({ seq: 105, kind: 'tool-result', speaker: '工具结果 · pwsh', text: '   ', detail: '', toolCallId: 'p3', tone: 'tool' }),
  ]);
  assert.equal(model.items.length, 3);
  const ok = model.items[0].tool!;
  const err = model.items[1].tool!;
  const empty = model.items[2].tool!;
  assert.equal(toolResultPreview(ok), '结果：first line second line');
  assert.equal(toolResultPreview(err), '错误：boom');
  assert.equal(toolResultPreview(empty), '结果：（空结果）');
  assert.equal(toolResultPreview(null), '');
  // Long one-line results are capped with an ellipsis; the label is not counted.
  const longTool = buildConversation([
    e({ seq: 110, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'a', detail: 'q1', tone: 'tool' }),
    e({ seq: 111, kind: 'tool-result', speaker: '工具结果 · pwsh', text: 'A'.repeat(60) + '\n' + 'B'.repeat(60), detail: '', toolCallId: 'q1', tone: 'tool' }),
  ]).items[0].tool!;
  const longPreview = toolResultPreview(longTool, 20);
  assert.equal(longPreview, '结果：' + 'A'.repeat(20) + '…');
  assert.ok(toolResultPreview(longTool).length <= '结果：'.length + 96 + 1);
  // Pending tools with no result show no preview (no invented completion).
  const pendingTool = buildConversation([
    e({ seq: 120, kind: 'tool-call', speaker: '工具调用 · pwsh', text: 'a', detail: 'r1', tone: 'tool' }),
  ]).items[0].tool!;
  assert.equal(toolResultPreview(pendingTool), '');
  // Compact process rows: the collapsed row itself carries a one-line hint
  // (result first, args fallback); details + copy actions live in expanded mode.
  assert.equal(processTextPreview('first line\n  second\tline  '), 'first line second line');
  assert.equal(processTextPreview('ABCDEFGH', 4), 'ABCD…');
  assert.equal(processTextPreview('   '), '');
  const view = readFileSync(new URL('../../app/entry/src/main/ets/components/ConversationView.ets', import.meta.url), 'utf8');
  assert.match(view, /private toolPreview\(\): string/);
  assert.match(view, /const resultPreview: string = toolResultPreview\(tool, 72\);/);
  assert.match(view, /processTextPreview\(tool\.args, 72\)/);
  assert.match(view, /if \(this\.toolPreview\(\)\.length > 0\)/);
  assert.match(view, /if \(this\.reasoningPreview\(\)\.length > 0\)/);
  assert.match(view, /constraintSize\(\{ maxWidth: '45%' \}\)/);
  assert.match(view, /this\.toolPreview\(\)/);
  assert.match(view, /this\.reasoningPreview\(\)/);
  assert.match(view, /this\.CopyAction\('复制参数', this\.item\.tool\.args\)/);
  assert.match(view, /this\.CopyAction\('复制结果', this\.item\.tool\.result\)/);
  assert.doesNotMatch(view, /toolResultPreview\(this\.item\.tool\)\.length > 0/);
});
