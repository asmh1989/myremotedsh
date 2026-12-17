import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildRoundViews,
  countUserMessagesByRpc,
  describeTurnEnd,
  summarizeRun,
  userMessageByRpc,
} from '../../app/entry/src/main/ets/core/protocol/run.ts';
import { validateSessionEventRecord } from '../../app/entry/src/main/ets/core/protocol/history.ts';
import type { SessionEventRecord } from '../../app/entry/src/main/ets/core/protocol/history.ts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

function fromRecords(file: string): SessionEventRecord[] {
  const raw = JSON.parse(readFileSync(join(repo, file), 'utf8'));
  const out: SessionEventRecord[] = [];
  for (const row of raw.records) {
    const record = validateSessionEventRecord(row);
    assert.notEqual(record, null, 'fixture record must validate');
    out.push(record as SessionEventRecord);
  }
  return out;
}

function fromSRef(): SessionEventRecord[] {
  const raw = JSON.parse(readFileSync(join(repo, 'artifacts/native/P0-05/reference/s-ref-frames.json'), 'utf8'));
  const out: SessionEventRecord[] = [];
  for (const frame of raw.followFrames) {
    if (frame.json?.type === 'item' && frame.json.value?.type === 'event') {
      const record = validateSessionEventRecord(frame.json.value);
      assert.notEqual(record, null, 'S_REF event record must validate');
      out.push(record as SessionEventRecord);
    }
  }
  return out;
}

test('summarizeRun: S_REF two completed rounds (real Host events)', () => {
  const summary = summarizeRun(fromSRef());
  assert.equal(summary.userMessages.length, 2);
  assert.equal(summary.injectedUserMessages, 3);
  assert.deepEqual(summary.userMessages.map((m) => m.text), ['请只回复：流参考一', '请只回复：流参考二']);
  assert.deepEqual(summary.assistantMessages.map((m) => m.text), ['流参考一', '流参考二']);
  assert.equal(summary.assistantMessages[0].seq, 15);
  assert.equal(summary.assistantMessages[0].toolCallBlocks, 0);
  assert.equal(summary.toolCalls.length, 0);
  assert.equal(summary.toolResults.length, 0);
  assert.equal(summary.turnStarts, 2);
  assert.deepEqual(summary.turnEnds.map(describeTurnEnd), ['completed', 'completed']);
  assert.equal(summary.turnEnds[0].seq, 17);
  assert.equal(summary.turnEnds[0].turn, 1);
});

test('summarizeRun: P0-04 S_TOOL read-only tool call/result (real Host events)', () => {
  const summary = summarizeRun(fromRecords('artifacts/native/P0-04/fixtures/tool-session-events.json'));
  assert.equal(summary.userMessages.length, 1);
  assert.equal(summary.userMessages[0].text.indexOf('notes.txt') >= 0, true);
  assert.equal(summary.assistantMessages.length, 2);
  assert.deepEqual(summary.assistantMessages.map((m) => m.toolCallBlocks), [1, 0]);
  assert.equal(summary.assistantMessages[1].text.indexOf('alpha-nonce-7f3a') >= 0, true);
  assert.equal(summary.toolCalls.length, 1);
  assert.equal(summary.toolCalls[0].seq, 17);
  assert.equal(summary.toolCalls[0].name, 'read');
  assert.equal(summary.toolCalls[0].arguments, '{"file_path":"notes.txt"}');
  assert.equal(summary.toolCalls[0].callId.length > 0, true);
  assert.equal(summary.toolResults.length, 1);
  assert.equal(summary.toolResults[0].seq, 18);
  assert.equal(summary.toolResults[0].callId, summary.toolCalls[0].callId);
  assert.equal(summary.toolResults[0].isError, false);
  assert.equal(summary.toolResults[0].text.indexOf('alpha-nonce-7f3a') >= 0, true);
  assert.deepEqual(summary.turnEnds.map(describeTurnEnd), ['completed']);
});

test('summarizeRun: user/message rpcId correlation and duplicate count', () => {
  const summary = summarizeRun(fromSRef());
  const first = summary.userMessages[0];
  const found = userMessageByRpc(summary, first.rpcId);
  assert.equal(found === null ? '' : found.seq, first.seq);
  assert.equal(countUserMessagesByRpc(summary, first.rpcId), 1);
  assert.equal(userMessageByRpc(summary, 'no-such-request-id'), null);
  assert.equal(countUserMessagesByRpc(summary, 'no-such-request-id'), 0);
  assert.equal(countUserMessagesByRpc(summary, ''), 0);
});

test('summarizeRun: aborted/error turn/end labels and injected-only users', () => {
  const mk = (seq: number, type: string, data: Object): SessionEventRecord =>
    ({ type, seq, time: 1700000000000 + seq, ignorable: false, isAppendSurface: true, isReplacementSurface: false, data });
  const records: SessionEventRecord[] = [
    mk(1, 'user/message', { content: [{ type: 'text', text: 'injected' }], source: { kind: 'context' } }),
    mk(2, 'turn/end', { turn: 2, reason: { kind: 'aborted', reason: { kind: 'user' } } }),
    mk(3, 'turn/end', { turn: 3, reason: { kind: 'error', error: { code: 'llm-deepseek/no-key', message: 'x' } } }),
    mk(4, 'turn/end', { turn: 4, reason: { kind: 'interrupted' } }),
  ];
  const summary = summarizeRun(records);
  assert.equal(summary.userMessages.length, 0);
  assert.equal(summary.injectedUserMessages, 1);
  assert.deepEqual(summary.turnEnds.map(describeTurnEnd), ['aborted/user', 'error/llm-deepseek/no-key', 'interrupted']);
  assert.equal(summary.turnEnds[1].errorCode, 'llm-deepseek/no-key');
  assert.equal(summary.turnEnds[1].errorMessage, 'x');
});

test('buildRoundViews: S_REF rounds split by next user seq', () => {
  const summary = summarizeRun(fromSRef());
  const selectors = [
    { requestId: summary.userMessages[0].rpcId, startCursor: 3 },
    { requestId: summary.userMessages[1].rpcId, startCursor: 17 },
  ];
  const views = buildRoundViews(summary, selectors);
  assert.equal(views.length, 2);
  assert.equal(views[0].userSeq, 9);
  assert.equal(views[0].duplicateCount, 1);
  assert.deepEqual(views[0].assistantMessages.map((m) => m.seq), [15]);
  assert.equal(views[0].lastAssistantText, '流参考一');
  assert.equal(views[0].turnEnd?.seq, 17);
  assert.equal(views[0].turnEnd?.kind, 'completed');
  assert.deepEqual(views[0].toolCalls, []);
  assert.equal(views[1].userSeq, 22);
  assert.deepEqual(views[1].assistantMessages.map((m) => m.seq), [23]);
  assert.equal(views[1].lastAssistantText, '流参考二');
  assert.equal(views[1].turnEnd?.seq, 25);
  // Before a user message is observed, only the start cursor separates rounds.
  const pending = buildRoundViews(summary, [
    { requestId: 'pending-request', startCursor: 25 },
  ]);
  assert.equal(pending[0].userSeq, -1);
  assert.deepEqual(pending[0].assistantMessages, []);
  assert.equal(pending[0].turnEnd, null);
});
