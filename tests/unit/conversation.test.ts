import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConversation,
  conversationPlainText,
  mergeConversationRecords,
} from '../../app/entry/src/main/ets/core/protocol/conversation.ts';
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
