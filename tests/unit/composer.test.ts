import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPOSER_MAX_HEIGHT_VP,
  COMPOSER_MIN_HEIGHT_VP,
  buildCancelArgs,
  buildPromptArgs,
  canSendDraft,
  classifyPromptOutcome,
  composerHeightVp,
  getSessionDraft,
  isAcceptedValue,
  isBlankDraft,
  isTurnRunningFromRecords,
  latestTurnEndKind,
  setSessionDraft,
  userMessageHasRpcId,
} from '../../app/entry/src/main/ets/core/composer/composer.ts';
import type { SessionEventRecord } from '../../app/entry/src/main/ets/core/protocol/history.ts';

function record(type: string, seq: number, data: Object | null): SessionEventRecord {
  return {
    type: type,
    seq: seq,
    time: 1797590000000 + seq,
    ignorable: false,
    isAppendSurface: false,
    isReplacementSurface: false,
    data: data,
  };
}

function userRecord(seq: number, rpcId: string, kind: string = 'user'): SessionEventRecord {
  return record('user/message', seq, {
    source: { kind: kind, rpcId: rpcId },
    content: [{ type: 'text', text: 'hello' }],
  });
}

test('composer: per-session drafts update, isolate and clear immutably', () => {
  const initial: [] = [];
  const a = setSessionDraft(initial, 'sess-a', 'first draft');
  assert.equal(initial.length, 0, 'input array is not mutated');
  assert.equal(getSessionDraft(a, 'sess-a'), 'first draft');
  assert.equal(getSessionDraft(a, 'sess-b'), '');

  const b = setSessionDraft(a, 'sess-b', '多行\n草稿');
  assert.equal(getSessionDraft(b, 'sess-a'), 'first draft');
  assert.equal(getSessionDraft(b, 'sess-b'), '多行\n草稿');
  assert.equal(a.length, 1, 'previous array remains untouched');

  const updated = setSessionDraft(b, 'sess-a', 'edited A');
  assert.equal(getSessionDraft(updated, 'sess-a'), 'edited A');
  assert.equal(updated.length, 2);

  const cleared = setSessionDraft(updated, 'sess-a', '');
  assert.equal(getSessionDraft(cleared, 'sess-a'), '');
  assert.equal(getSessionDraft(cleared, 'sess-b'), '多行\n草稿');
  assert.equal(cleared.length, 1);

  const whitespace = setSessionDraft(cleared, 'sess-c', '   ');
  assert.equal(getSessionDraft(whitespace, 'sess-c'), '   ', 'exact draft text is preserved');
  assert.equal(isBlankDraft('  \n\t '), true);
  assert.equal(isBlankDraft('  x '), false);
});

test('composer: input height grows per wrapped/explicit line and caps', () => {
  assert.equal(composerHeightVp(''), COMPOSER_MIN_HEIGHT_VP);
  assert.equal(composerHeightVp('hello'), 48);
  assert.equal(composerHeightVp('a\nb'), 68);
  assert.equal(composerHeightVp('a\nb\nc\n'), 108);
  assert.equal(composerHeightVp('x'.repeat(41)), 48, '41 Latin units fit the first line');
  assert.equal(composerHeightVp('x'.repeat(43)), 68, '43 Latin units wrap once');
  assert.equal(composerHeightVp('中'.repeat(22)), 68, '22 wide units wrap once');
  assert.equal(composerHeightVp('中'.repeat(21)), 48, '21 wide units fit');
  const capped = composerHeightVp('line\n'.repeat(30));
  assert.equal(capped, COMPOSER_MAX_HEIGHT_VP);
  assert.ok(composerHeightVp('x'.repeat(5000)) === COMPOSER_MAX_HEIGHT_VP);
});

test('composer: prompt/cancel request builders match P0-06 wire shapes', () => {
  const args = buildPromptArgs('req-1', 'sess-1', 'line 1\nline 2');
  assert.deepEqual(args, {
    request: {
      requestId: 'req-1',
      sessionId: 'sess-1',
      mode: 'queue',
      content: [{ type: 'text', text: 'line 1\nline 2' }],
      clientTimeZone: 'Asia/Shanghai',
    },
  });
  const custom = buildPromptArgs('req-2', 'sess-2', 'x', 'UTC');
  assert.equal(custom.request.clientTimeZone, 'UTC');
  assert.equal(custom.request.requestId, 'req-2');
  assert.deepEqual(buildCancelArgs('sess-9'), { request: { sessionId: 'sess-9' } });
});

test('composer: accepted flag is strict', () => {
  assert.equal(isAcceptedValue({ accepted: true }), true);
  assert.equal(isAcceptedValue({ accepted: false }), false);
  assert.equal(isAcceptedValue({}), false);
  assert.equal(isAcceptedValue(null), false);
  assert.equal(isAcceptedValue({ accepted: 1 } as Object), false);
});

test('composer: prompt outcomes are conservative and never clear on uncertainty', () => {
  assert.deepEqual(classifyPromptOutcome(true, false, 'ready', true),
    { phase: 'accepted', clearDraft: true });
  assert.deepEqual(classifyPromptOutcome(true, false, 'ready', false),
    { phase: 'uncertain', clearDraft: false }, '200 without accepted:true is uncertain');

  for (const phase of ['unauthorized', 'forbidden', 'not-found', 'bad-media', 'rate-limited']) {
    assert.deepEqual(classifyPromptOutcome(false, false, phase, false),
      { phase: 'failed', clearDraft: false }, phase + ' is a pre-execution rejection');
  }
  assert.deepEqual(classifyPromptOutcome(false, true, 'protocol-error', false),
    { phase: 'failed', clearDraft: false }, 'business error is a definite rejection');

  for (const phase of ['transport', 'protocol-error', 'ready', 'idle']) {
    assert.deepEqual(classifyPromptOutcome(false, false, phase, false),
      { phase: 'uncertain', clearDraft: false }, phase + ' keeps the draft and is uncertain');
  }
});

  test('composer: send guard blocks blank, in-flight/accepted-awaiting-follow, and every uncertain/unconfirmed draft', () => {
  assert.equal(canSendDraft('', 'idle', ''), false);
  assert.equal(canSendDraft(' \n\t ', 'idle', ''), false);
  assert.equal(canSendDraft('hello', 'idle', ''), true);
  assert.equal(canSendDraft('hello', 'posting', 'hello'), false);
    assert.equal(canSendDraft('hello', 'accepted', 'hello'), false,
      'accepted waits until the Host user/message is observed before another send');
  assert.equal(canSendDraft('hello', 'failed', 'hello'), true, 'manual retry after definite failure');
  assert.equal(canSendDraft('hello', 'uncertain', 'hello'), false, 'never resend the uncertain text');
  assert.equal(canSendDraft('hello!', 'uncertain', 'hello'), false, 'editing is not acceptance evidence');
  assert.equal(canSendDraft('hello!', 'unconfirmed', 'hello'), false, 'restored guard blocks any text');
});

test('composer: open turn vs completed snapshot and hidden control events', () => {
  assert.equal(isTurnRunningFromRecords([]), false);

  const completed = [
    record('turn/start', 1, null),
    userRecord(2, 'rpc-done'),
    record('step/start', 3, null),
    record('assistant/message', 4, { message: { content: [{ type: 'text', text: 'ok' }] } }),
    record('turn/end', 5, { reason: { kind: 'completed' } }),
  ];
  assert.equal(isTurnRunningFromRecords(completed), false);
  assert.equal(latestTurnEndKind(completed), 'completed');

  const completedWithHiddenTail = [
    ...completed,
    record('permission/preset', 6, null),
    record('session/end-seed', 7, null),
  ];
  assert.equal(isTurnRunningFromRecords(completedWithHiddenTail), false,
    'hidden control events after turn/end do not reopen a turn');

  assert.equal(isTurnRunningFromRecords([
    ...completed,
    record('turn/start', 8, null),
    userRecord(9, 'rpc-open'),
    record('step/start', 10, null),
  ]), true, 'new user/message without a following turn/end is an open turn');

  assert.equal(isTurnRunningFromRecords([userRecord(1, 'rpc-only')]), true);
  assert.equal(isTurnRunningFromRecords([record('turn/start', 1, null)]), true,
    'turn/start before the user/message event still opens the turn');
  assert.equal(isTurnRunningFromRecords([
    userRecord(1, 'rpc-injected', 'runtime-context'),
    record('session/end-seed', 2, null),
  ]), false, 'injected user/message is not a human turn');
  assert.equal(isTurnRunningFromRecords([
    record('turn/start', 1, null),
    userRecord(2, 'rpc-a'),
    record('step/end', 3, null),
    record('assistant/message', 4, { message: { content: [] } }),
  ]), true, 'assistant message without turn/end is still open');
});

test('composer: rpcId reconciliation only trusts a human user/message', () => {
  const records = [
    userRecord(1, 'rpc-old'),
    record('turn/end', 2, { reason: { kind: 'completed' } }),
    userRecord(3, 'rpc-target'),
    userRecord(4, 'rpc-target', 'runtime-context'),
  ];
  assert.equal(userMessageHasRpcId(records, 'rpc-target'), true);
  assert.equal(userMessageHasRpcId(records, 'rpc-old'), true);
  assert.equal(userMessageHasRpcId(records, 'rpc-other'), false);
  assert.equal(userMessageHasRpcId(records, ''), false);
  assert.equal(userMessageHasRpcId([
    userRecord(1, 'rpc-only-injection', 'runtime-context'),
    record('session/end-seed', 2, null),
  ], 'rpc-only-injection'), false, 'a runtime injection cannot confirm a human prompt');
  assert.equal(userMessageHasRpcId([record('session/end-seed', 1, null)], 'rpc-any'), false);
});

test('composer: abort/error turn-end kinds are read from the newest turn/end only', () => {
  const aborted = [
    userRecord(1, 'rpc-abort'),
    record('turn/end', 2, { reason: { kind: 'aborted' } }),
    record('turn/end', 3, { reason: { kind: 'completed' } }),
  ];
  assert.equal(latestTurnEndKind(aborted), 'completed');
  assert.equal(latestTurnEndKind([
    record('turn/end', 1, { reason: { kind: 'error' } }),
  ]), 'error');
  assert.equal(latestTurnEndKind([userRecord(1, 'rpc-none')]), '');
  assert.equal(latestTurnEndKind([record('turn/end', 1, null)]), '');
});
