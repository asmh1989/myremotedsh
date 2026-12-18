import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyControlValue,
  applyFollowValue,
  createControlState,
  createFollowState,
  markControlCancelled,
  markControlEnded,
  markControlError,
  markControlSocketLost,
  markFollowCancelled,
  markFollowEnded,
  markFollowError,
  markFollowSocketLost,
  parseFollowValue,
  utf8ByteLength,
} from '../../app/entry/src/main/ets/core/protocol/stream.ts';

let clock = 1700000000000;

function record(seq: number, type: string = 'session/created'): Object {
  const event: Record<string, Object | number | string> = {
    type: type,
    seq: seq,
    time: 1700000000000 + seq,
    data: {},
  };
  if (type === 'user/message') {
    event.surfaceOp = 'append';
    event.data = {
      message: { role: 'user', content: [{ type: 'text', text: `问题${seq}` }] },
      source: { kind: 'user' },
    };
  }
  if (type === 'assistant/message') {
    event.surfaceOp = 'append';
    event.data = {
      turn: 1,
      step: 1,
      message: { role: 'assistant', content: [{ type: 'text', text: `回答${seq}` }] },
    };
  }
  return { type: 'event', event: event };
}

function snapshot(records: Object[], cursor: number, extra: Record<string, Object> = {}): Object {
  const base: Record<string, Object> = {
    type: 'snapshot',
    header: { version: 4, id: 'session-mock', createdAt: 1700000000000, cwd: 'C:\\tmp\\a', isSeeded: false, agentPreset: 'standard' },
    cursor: cursor,
    records: records,
    hasMore: false,
    projections: { asOfSeq: cursor, values: { title: 'P0-05 Mock 流' } },
    assistantStream: { revision: 0 },
  };
  for (const key of Object.keys(extra)) {
    base[key] = extra[key];
  }
  return base;
}

test('parseFollowValue: valid follow snapshot exposes cursor/records/header/projections', () => {
  const parsed = parseFollowValue(snapshot([record(0), record(1), record(2)], 2));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.kind, 'snapshot');
  assert.ok(parsed.snapshot);
  assert.equal(parsed.snapshot!.cursor, 2);
  assert.equal(parsed.snapshot!.records.length, 3);
  assert.equal(parsed.snapshot!.hasMore, false);
  assert.equal(parsed.snapshot!.header.id, 'session-mock');
  assert.equal(parsed.snapshot!.header.version, 4);
  assert.equal(parsed.snapshot!.header.cwd, 'C:\\tmp\\a');
  assert.equal(parsed.snapshot!.title, 'P0-05 Mock 流');
  assert.equal(parsed.snapshot!.asOfSeq, 2);
  assert.equal(parsed.snapshot!.hasAssistantStream, true);
  assert.equal(parsed.snapshot!.assistantRevision, 0);
  // Empty tail snapshot is valid too (cursor may be -1 with no records).
  const empty = parseFollowValue(snapshot([], -1, { assistantStream: null, projections: null }));
  assert.equal(empty.ok, true);
  assert.equal(empty.snapshot!.records.length, 0);
  assert.equal(empty.snapshot!.hasAssistantStream, false);
  assert.equal(empty.snapshot!.asOfSeq, -1);
});

test('parseFollowValue: malformed snapshots are rejected, never guessed', () => {
  assert.equal(parseFollowValue(null).ok, false);
  assert.equal(parseFollowValue({ type: 'snapshot' }).ok, false);
  // Non-ascending seq records.
  assert.equal(parseFollowValue(snapshot([record(2), record(1)], 2)).ok, false);
  // Bad cursor / missing hasMore.
  assert.equal(parseFollowValue(snapshot([record(0)], 2, { cursor: -2 })).ok, false);
  assert.equal(parseFollowValue(snapshot([record(0)], 0, { hasMore: 'no' })).ok, false);
  // Missing / broken header.
  assert.equal(parseFollowValue(snapshot([record(0)], 0, { header: null })).ok, false);
  assert.equal(parseFollowValue(snapshot([record(0)], 0, { header: { id: 'x', version: '4', createdAt: 1 } })).ok, false);
  // Broken assistantStream baseline.
  assert.equal(parseFollowValue(snapshot([record(0)], 0, { assistantStream: { revision: 'zero' } })).ok, false);
  // Broken event record inside snapshot.
  const bad = record(0);
  (bad as Record<string, Object>).event = { type: 'user/message', seq: 0, time: 1 };
  assert.equal(parseFollowValue(snapshot([bad], 0)).ok, false);
});

test('parseFollowValue: event / assistant-stream / unknown values', () => {
  const ev = parseFollowValue(record(5, 'user/message'));
  assert.equal(ev.ok, true);
  assert.equal(ev.kind, 'event');
  assert.equal(ev.event!.seq, 5);
  assert.equal(ev.event!.type, 'user/message');
  assert.equal(ev.event!.isAppendSurface, true);
  assert.equal(parseFollowValue({ type: 'event' }).ok, false);
  assert.equal(parseFollowValue({ type: 'event', event: { type: 'x', seq: 1, time: 1 } }).ok, false);

  const start = parseFollowValue({ type: 'assistant-stream', frame: { type: 'start', attemptId: 'a:1', revision: 1, startedAfterSeq: 5, turn: 1, step: 1 } });
  assert.equal(start.ok, true);
  assert.equal(start.kind, 'assistant-stream');
  assert.equal(start.assistant!.kind, 'start');
  assert.equal(start.assistant!.revision, 1);
  const chunk = parseFollowValue({ type: 'assistant-stream', frame: { type: 'chunk', attemptId: 'a:1', revision: 2, index: 0, time: 1, chunk: { type: 'text-delta', index: 0, text: '你' } } });
  assert.equal(chunk.ok, true);
  assert.equal(chunk.assistant!.textDelta, '你');
  assert.equal(chunk.assistant!.chunkType, 'text-delta');
  const reasoning = parseFollowValue({ type: 'assistant-stream', frame: { type: 'chunk', attemptId: 'a:1', revision: 3, index: 1, chunk: { type: 'reasoning-delta', text: 'think' } } });
  assert.equal(reasoning.assistant!.chunkType, 'reasoning-delta');
  assert.equal(reasoning.assistant!.textDelta, 'think');
  const end = parseFollowValue({ type: 'assistant-stream', frame: { type: 'end', attemptId: 'a:1', revision: 4, index: 2, outcome: { kind: 'committed', eventType: 'assistant/message', seq: 9 } } });
  assert.equal(end.assistant!.kind, 'end');
  assert.equal(end.assistant!.endOutcome, 'committed');
  assert.equal(end.assistant!.endSeq, 9);
  // Missing frame / bad revision.
  assert.equal(parseFollowValue({ type: 'assistant-stream' }).ok, false);
  assert.equal(parseFollowValue({ type: 'assistant-stream', frame: { type: 'chunk', revision: '2' } }).ok, false);

  const unknown = parseFollowValue({ type: 'something-new', value: { x: 1 } });
  assert.equal(unknown.ok, true);
  assert.equal(unknown.kind, 'unknown');
});

test('follow reducer: snapshot replaces window, events append in order, duplicates/gaps counted', () => {
  let state = createFollowState();
  assert.equal(state.phase, 'opening');
  state = applyFollowValue(state, snapshot([record(0), record(1), record(2)], 2), ++clock).state;
  assert.equal(state.phase, 'live');
  assert.equal(state.cursor, 2);
  assert.equal(state.records.length, 3);
  assert.equal(state.snapshotCount, 1);
  assert.equal(state.snapshotCursor, 2);
  assert.equal(state.snapshotRecords, 3);
  assert.equal(state.headerId, 'session-mock');
  assert.equal(state.title, 'P0-05 Mock 流');
  assert.equal(state.assistantRevision, 0);

  state = applyFollowValue(state, record(3, 'user/message'), ++clock).state;
  assert.equal(state.cursor, 3);
  assert.equal(state.records.length, 4);
  assert.equal(state.appendedEvents, 1);
  assert.equal(state.eventFrames, 1);
  assert.equal(state.lastSeq, 3);

  // Duplicate seq (e.g. overlap after reconnect) is ignored and counted.
  state = applyFollowValue(state, record(3, 'user/message'), ++clock).state;
  assert.equal(state.records.length, 4);
  assert.equal(state.duplicateEvents, 1);
  assert.equal(state.appendedEvents, 1);

  // Stale older event is also a duplicate, not a rewrite.
  state = applyFollowValue(state, record(1), ++clock).state;
  assert.equal(state.records.length, 4);
  assert.equal(state.duplicateEvents, 2);

  // A gap is counted but the event is kept (a later snapshot heals the window).
  state = applyFollowValue(state, record(6, 'assistant/message'), ++clock).state;
  assert.equal(state.gapEvents, 1);
  assert.equal(state.cursor, 6);
  assert.equal(state.records.length, 5);

  // Reconnect snapshot replaces the window entirely (new generation).
  const healed = snapshot([record(0), record(1), record(2), record(3), record(4), record(5), record(6)], 6);
  state = applyFollowValue(state, healed, ++clock).state;
  assert.equal(state.snapshotCount, 2);
  assert.equal(state.records.length, 7);
  assert.equal(state.cursor, 6);
  assert.equal(state.gapEvents, 1); // historical counter, not rewritten

  // Malformed value leaves records/cursor alone and is counted.
  state = applyFollowValue(state, { type: 'snapshot', cursor: 9 }, ++clock).state;
  assert.equal(state.malformedValues, 1);
  assert.equal(state.records.length, 7);
  assert.equal(state.cursor, 6);
  // Unknown value type is tolerated and counted without touching the window.
  state = applyFollowValue(state, { type: 'future-frame', payload: { a: 1 } }, ++clock).state;
  assert.equal(state.unknownValues, 1);
  assert.equal(state.records.length, 7);
  assert.equal(state.cursor, 6);
});

test('follow reducer: assistant-stream revisions, text deltas and end outcome', () => {
  let state = createFollowState();
  state = applyFollowValue(state, snapshot([record(0)], 0), ++clock).state;
  state = applyFollowValue(state, { type: 'assistant-stream', frame: { type: 'start', attemptId: 's:1', revision: 1, startedAfterSeq: 1 } }, ++clock).state;
  state = applyFollowValue(state, { type: 'assistant-stream', frame: { type: 'chunk', attemptId: 's:1', revision: 2, index: 0, chunk: { type: 'text-delta', text: '你' } } }, ++clock).state;
  state = applyFollowValue(state, { type: 'assistant-stream', frame: { type: 'chunk', attemptId: 's:1', revision: 3, index: 1, chunk: { type: 'text-delta', text: '好' } } }, ++clock).state;
  state = applyFollowValue(state, { type: 'assistant-stream', frame: { type: 'end', attemptId: 's:1', revision: 4, index: 2, outcome: { kind: 'committed', eventType: 'assistant/message', seq: 9 } } }, ++clock).state;
  assert.equal(state.assistantFrames, 4);
  assert.equal(state.assistantStartFrames, 1);
  assert.equal(state.assistantChunkFrames, 2);
  assert.equal(state.assistantEndFrames, 1);
  assert.equal(state.assistantRevision, 4);
  assert.equal(state.assistantRevisionGaps, 0);
  assert.equal(state.textDeltaChars, 2);
  assert.equal(state.streamedText, '你好');
  assert.equal(state.assistantOutcome, 'committed@9');
  assert.equal(state.lastSeq, 9);
  // Same revision again is not an "increasing" gap (duplicate), revision 6 is.
  state = applyFollowValue(state, { type: 'assistant-stream', frame: { type: 'chunk', revision: 4, chunk: { type: 'text-delta', text: 'x' } } }, ++clock).state;
  state = applyFollowValue(state, { type: 'assistant-stream', frame: { type: 'chunk', revision: 6, chunk: { type: 'text-delta', text: '!' } } }, ++clock).state;
  assert.equal(state.assistantRevisionGaps, 1);
  assert.equal(state.assistantRevision, 6);
  assert.equal(state.streamedText, '你好x!');
  // Reasoning delta is counted through the same chunk path.
  state = applyFollowValue(state, { type: 'assistant-stream', frame: { type: 'chunk', revision: 7, chunk: { type: 'reasoning-delta', text: 'think' } } }, ++clock).state;
  assert.equal(state.textDeltaChars, 2 + 1 + 1 + 5);
  assert.equal(state.streamedText, '你好x!');
  assert.equal(state.streamedReasoning, 'think');
  // A later attempt's start clears the old tail so turns never concatenate.
  state = applyFollowValue(state, { type: 'assistant-stream', frame: { type: 'start', attemptId: 's:2', revision: 8, startedAfterSeq: 10 } }, ++clock).state;
  assert.equal(state.streamedText, '');
  assert.equal(state.streamedReasoning, '');
  state = applyFollowValue(state, { type: 'assistant-stream', frame: { type: 'chunk', attemptId: 's:2', revision: 9, index: 0, chunk: { type: 'text-delta', text: '下一轮' } } }, ++clock).state;
  assert.equal(state.streamedText, '下一轮');
});

test('follow reducer: terminal transitions are explicit and sticky', () => {
  let state = applyFollowValue(createFollowState(), snapshot([record(0)], 0), ++clock).state;
  const errored = markFollowError(state, 'session/not-found', 'missing', '{"sessionId":"x"}', ++clock);
  assert.equal(errored.phase, 'error');
  assert.equal(errored.errorCode, 'session/not-found');
  assert.equal(errored.endedBy, 'error');
  // end arriving after error does not overwrite the error.
  assert.equal(markFollowEnded(errored, ++clock).phase, 'error');
  assert.equal(markFollowCancelled(errored, ++clock).phase, 'cancelled');
  // socket-lost only affects an opening/live stream.
  assert.equal(markFollowSocketLost(errored, ++clock).phase, 'error');
  const live = applyFollowValue(createFollowState(), snapshot([record(0)], 0), ++clock).state;
  assert.equal(markFollowSocketLost(live, ++clock).phase, 'socket-lost');
  assert.equal(markFollowEnded(live, ++clock).phase, 'ended');
  assert.equal(markFollowEnded(live, ++clock).phase, 'ended');
});

test('control reducer: baseline projection count, projection changes, malformed handling', () => {
  let state = createControlState();
  assert.equal(state.phase, 'opening');
  state = applyControlValue(state, { type: 'baseline', value: { projections: { a: { asOfSeq: 1, values: {} }, b: { asOfSeq: 2, values: {} } } } }, ++clock).state;
  assert.equal(state.phase, 'live');
  assert.equal(state.baselineFrames, 1);
  assert.equal(state.baselineProjects, 2);
  state = applyControlValue(state, { type: 'projection', sessionId: 'session-x', seq: 7, changes: [{ key: 'title', val: 'T' }, { key: 'inbox', val: {} }] }, ++clock).state;
  assert.equal(state.projectionFrames, 1);
  assert.equal(state.projectionChanges, 2);
  assert.equal(state.lastKeys, 'title,inbox');
  assert.equal(state.lastSeq, 7);
  assert.equal(state.lastSessionId, 'session-x');
  const before = state.projectionFrames;
  state = applyControlValue(state, { type: 'projection', sessionId: 'session-x', seq: '7', changes: [] }, ++clock).state;
  assert.equal(state.malformedValues, 1);
  assert.equal(state.projectionFrames, before);
  state = applyControlValue(state, { type: 'what-is-this' }, ++clock).state;
  assert.equal(state.unknownValues, 1);
  state = applyControlValue(state, null, ++clock).state;
  assert.equal(state.malformedValues, 2);
  // Terminal helpers.
  assert.equal(markControlError(state, 'gateway/cancelled', 'x', ++clock).phase, 'error');
  const live2 = applyControlValue(createControlState(), { type: 'baseline', value: { projections: {} } }, ++clock).state;
  assert.equal(markControlEnded(live2, ++clock).phase, 'ended');
  assert.equal(markControlCancelled(live2, ++clock).phase, 'cancelled');
  assert.equal(markControlSocketLost(live2, ++clock).phase, 'socket-lost');
  assert.equal(markControlSocketLost(markControlCancelled(live2, ++clock), ++clock).phase, 'cancelled');
});

test('utf8ByteLength matches TextEncoder for ASCII, CJK and surrogate pairs', () => {
  const encoder = new TextEncoder();
  for (const text of ['', 'abc', '收到四', 'a你b', 'emoji 😀 end', 'x'.repeat(1000)]) {
    assert.equal(utf8ByteLength(text), encoder.encode(text).length, JSON.stringify(text.slice(0, 20)));
  }
});
