import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  beginSend,
  beginStop,
  canBeginStop,
  canSendForSession,
  clearStopFeedback,
  composerStateFor,
  emptyComposerPendingMap,
  markCancelAccepted,
  markCancelFailure,
  markDraftEdited,
  markSendOutcome,
  onTurnEnded,
  reconcileSentRpcId,
  rehydrateComposerPendingForMount,
  releaseQueuedSend,
} from '../../app/entry/src/main/ets/core/composer/composer-pending.ts';
import {
  canSendDraft,
  classifyPromptOutcome,
  latestTurnEndKind,
  latestTurnEndSeq,
  userMessageHasRpcId,
} from '../../app/entry/src/main/ets/core/composer/composer.ts';
import type {
  ComposerPendingMap,
  ComposerSessionPending,
} from '../../app/entry/src/main/ets/core/composer/composer-pending.ts';
import type { ComposerSendPhase } from '../../app/entry/src/main/ets/core/composer/composer.ts';
import type { SessionEventRecord } from '../../app/entry/src/main/ets/core/protocol/history.ts';

function userRecord(seq: number, rpcId: string): SessionEventRecord {
  return {
    type: 'user/message',
    seq: seq,
    time: 1,
    ignorable: false,
    isAppendSurface: false,
    isReplacementSurface: false,
    data: { source: { kind: 'user', rpcId: rpcId }, content: [{ type: 'text', text: 'hello' }] },
  };
}

function turnEndRecord(seq: number, kind: string): SessionEventRecord {
  return {
    type: 'turn/end',
    seq: seq,
    time: 1,
    ignorable: false,
    isAppendSurface: false,
    isReplacementSurface: false,
    data: { reason: { kind: kind } },
  };
}

test('composer-pending: empty map reads idle per session without inserting', () => {
  const empty: ComposerPendingMap = emptyComposerPendingMap();
  assert.deepEqual(empty, []);
  const a: ComposerSessionPending = composerStateFor(empty, 'sess-a');
  assert.equal(a.sessionId, 'sess-a');
  assert.equal(a.phase, 'idle');
  assert.equal(a.requestId, '');
  assert.equal(a.sentText, '');
  assert.equal(a.attempt, 0);
  assert.equal(a.error, '');
  assert.equal(a.stopState, 'idle');
  assert.equal(a.stopAttempt, 0);
  assert.equal(a.cancelAccepted, false);
  assert.equal(a.stopNote, '');
  assert.equal(a.stopError, '');
  assert.equal(a.stopBaselineSeq, -1);
  assert.equal(empty.length, 0, 'lookup never inserts');
  assert.equal(composerStateFor(empty, 'sess-b').attempt, 0);
  assert.notEqual(composerStateFor(empty, 'sess-a'), composerStateFor(empty, 'sess-a'));

  assert.equal(canSendForSession(a, 'hello'), true);
  assert.equal(canSendForSession(a, '  \n\t '), false);
  assert.equal(beginSend(empty, '', 'req-1', 'hi'), empty);
  assert.equal(beginSend(empty, 'sess-a', '', 'hi'), empty);
  assert.equal(beginSend(empty, 'sess-a', 'req-1', '   '), empty);
  assert.equal(empty.length, 0, 'rejected guards never insert an entry');
});

test('composer-pending: canSendForSession keeps canSendDraft semantics for every phase', () => {
  const base: ComposerSessionPending = composerStateFor(emptyComposerPendingMap(), 'sess-a');
  const phases: ComposerSendPhase[] = ['idle', 'posting', 'accepted', 'failed', 'uncertain', 'unconfirmed'];
  const texts: string[] = ['', '  \n ', 'same', 'edited'];
  for (const phase of phases) {
    const state: ComposerSessionPending = {
      ...base,
      phase: phase,
      requestId: 'req-1',
      sentText: 'same',
      attempt: 1,
    };
    for (const text of texts) {
      assert.equal(
        canSendForSession(state, text),
        canSendDraft(text, phase, 'same'),
        `phase ${phase} text ${JSON.stringify(text)}`,
      );
    }
  }
});

test('composer-pending: A posting stays posting after switching to B and back, blocking resend', () => {
  const empty: ComposerPendingMap = emptyComposerPendingMap();
  const sent: ComposerPendingMap = beginSend(empty, 'sess-a', 'req-a-1', 'hello A');
  assert.notEqual(sent, empty);
  assert.equal(empty.length, 0, 'input map is not mutated');
  assert.equal(sent.length, 1);
  const a: ComposerSessionPending = composerStateFor(sent, 'sess-a');
  assert.equal(a.phase, 'posting');
  assert.equal(a.requestId, 'req-a-1');
  assert.equal(a.sentText, 'hello A');
  assert.equal(a.attempt, 1);
  assert.equal(a.error, '');

  // "Switch to B and back" is only a read of another key; nothing resets A.
  const b: ComposerSessionPending = composerStateFor(sent, 'sess-b');
  assert.equal(b.phase, 'idle');
  assert.equal(canSendForSession(b, 'hello A'), true, 'B has its own independent draft guard');
  const backA: ComposerSessionPending = composerStateFor(sent, 'sess-a');
  assert.equal(backA.phase, 'posting');
  assert.equal(backA.requestId, 'req-a-1');
  assert.equal(canSendForSession(backA, 'hello A'), false);
  assert.equal(canSendForSession(backA, 'anything else'), false, 'posting blocks every text');
  assert.equal(beginSend(sent, 'sess-a', 'req-a-2', 'hello A'), sent, 'beginSend is a no-op while posting');
  assert.equal(beginSend(sent, 'sess-a', 'req-a-2', 'anything else'), sent);
  assert.equal(composerStateFor(sent, 'sess-a').attempt, 1);
  assert.equal(composerStateFor(sent, 'sess-a').requestId, 'req-a-1');
});

test('composer-pending: A accepted stays blocked across switching and edits until rpcId reconcile', () => {
  let map: ComposerPendingMap = beginSend(emptyComposerPendingMap(), 'sess-a', 'req-a-1', 'accepted text');
  const accepted = classifyPromptOutcome(true, false, 'none', true);
  assert.equal(accepted.phase, 'accepted');
  map = markSendOutcome(map, 'sess-a', 'req-a-1', 1, accepted.phase, 'ignored on accepted');
  const a: ComposerSessionPending = composerStateFor(map, 'sess-a');
  assert.equal(a.phase, 'accepted');
  assert.equal(a.error, '', 'accepted clears the error');
  assert.equal(a.attempt, 1, 'accepted keeps the attempt for late-receipt rejection');
  assert.equal(canSendForSession(a, 'accepted text'), false);
  assert.equal(canSendForSession(a, 'another text'), false, 'accepted blocks every text until reconcile');
  assert.equal(beginSend(map, 'sess-a', 'req-a-2', 'accepted text'), map);
  assert.equal(beginSend(map, 'sess-a', 'req-a-2', 'another text'), map);

  // Accepted is NOT released by editing, by a stop flow, or by turn/end.
  assert.equal(markDraftEdited(map, 'sess-a', 'edited after accept'), map, 'editing never unlocks accepted');
  let withStop: ComposerPendingMap = beginStop(map, 'sess-a', 4, true);
  withStop = markCancelAccepted(withStop, 'sess-a', 1);
  withStop = onTurnEnded(withStop, 'sess-a', 5, 'aborted');
  assert.equal(composerStateFor(withStop, 'sess-a').stopState, 'idle');
  assert.equal(composerStateFor(withStop, 'sess-a').phase, 'accepted', 'turn/end never releases accepted');
  assert.equal(canSendForSession(composerStateFor(withStop, 'sess-a'), 'accepted text'), false);

  // Only the exact persisted rpcId for the right session releases it.
  assert.equal(reconcileSentRpcId(withStop, 'sess-a', 'other-rpc'), withStop);
  assert.equal(reconcileSentRpcId(withStop, 'sess-a', ''), withStop);
  assert.equal(reconcileSentRpcId(withStop, 'sess-b', 'req-a-1'), withStop);
  const reconciled: ComposerPendingMap = reconcileSentRpcId(withStop, 'sess-a', 'req-a-1');
  assert.notEqual(reconciled, withStop);
  const after: ComposerSessionPending = composerStateFor(reconciled, 'sess-a');
  assert.equal(after.phase, 'idle');
  assert.equal(after.requestId, '');
  assert.equal(after.sentText, '');
  assert.equal(after.error, '');
  assert.equal(after.attempt, 1);
  assert.equal(after.stopState, 'idle', 'send reconcile does not touch stop truth');
  assert.equal(after.stopNote, '本轮已停止（Host turn/end: aborted）。');
  assert.equal(canSendForSession(after, 'accepted text'), true);

  // A late receipt for the reconciled attempt can never resurrect or alter it.
  assert.equal(markSendOutcome(reconciled, 'sess-a', 'req-a-1', 1, 'failed', 'late'), reconciled);
  assert.equal(markSendOutcome(reconciled, 'sess-a', 'req-a-1', 1, 'accepted'), reconciled);
  const next: ComposerPendingMap = beginSend(reconciled, 'sess-a', 'req-a-2', 'new message');
  assert.equal(composerStateFor(next, 'sess-a').attempt, 2, 'attempt stays monotonic after reconcile');
  const reconciledAgain: ComposerPendingMap = reconcileSentRpcId(withStop, 'sess-a', 'req-a-1');
  assert.deepEqual(reconciledAgain, reconciled, 'reconciling the same rpcId yields the same state');
});

test('composer-pending: late outcomes for an older requestId/attempt or another session are ignored', () => {
  let map: ComposerPendingMap = beginSend(emptyComposerPendingMap(), 'sess-a', 'req-a-1', 'first');
  map = markSendOutcome(map, 'sess-a', 'req-a-1', 1, 'uncertain', 'timeout');
  assert.equal(composerStateFor(map, 'sess-a').phase, 'uncertain');

  // Editing does not unlock an uncertain attempt. Only positive rpcId
  // reconciliation releases it; attempt 2 then must ignore attempt 1 receipts.
  assert.equal(markDraftEdited(map, 'sess-a', 'second'), map);
  map = reconcileSentRpcId(map, 'sess-a', 'req-a-1');
  assert.equal(composerStateFor(map, 'sess-a').phase, 'idle');
  map = beginSend(map, 'sess-a', 'req-a-2', 'second');
  const posting: ComposerPendingMap = map;
  assert.equal(composerStateFor(posting, 'sess-a').attempt, 2);
  assert.equal(markSendOutcome(posting, 'sess-a', 'req-a-1', 1, 'failed', 'late old requestId'), posting);
  assert.equal(markSendOutcome(posting, 'sess-a', 'req-a-2', 1, 'failed', 'late old attempt'), posting);
  assert.equal(markSendOutcome(posting, 'sess-a', 'req-a-1', 2, 'accepted'), posting);
  assert.equal(markSendOutcome(posting, 'sess-b', 'req-a-2', 2, 'failed', 'wrong session'), posting);
  assert.equal(composerStateFor(posting, 'sess-a').phase, 'posting', 'none of the stale receipts changed A');
  assert.equal(composerStateFor(posting, 'sess-a').attempt, 2);
  assert.equal(composerStateFor(posting, 'sess-b').phase, 'idle', 'no state was invented for B');

  // A's late outcome arriving while B is the visible session applies to A only.
  let both: ComposerPendingMap = beginSend(posting, 'sess-b', 'req-b-1', 'B draft');
  both = markSendOutcome(both, 'sess-a', 'req-a-2', 2, 'accepted');
  assert.equal(composerStateFor(both, 'sess-a').phase, 'accepted');
  assert.equal(composerStateFor(both, 'sess-b').phase, 'posting');
  assert.equal(composerStateFor(both, 'sess-b').requestId, 'req-b-1');

  // Accepted is terminal: a duplicate or late failure cannot downgrade it.
  assert.equal(markSendOutcome(both, 'sess-a', 'req-a-2', 2, 'uncertain', 'late downgrade'), both);
  assert.equal(markSendOutcome(both, 'sess-a', 'req-a-2', 2, 'failed', 'late downgrade'), both);
  assert.equal(markSendOutcome(both, 'sess-a', 'req-a-2', 2, 'accepted'), both);
  assert.equal(composerStateFor(both, 'sess-a').phase, 'accepted');
});

test('composer-pending: uncertain blocks all text and editing never unlocks; failed keeps draft and retries', () => {
  let map: ComposerPendingMap = beginSend(emptyComposerPendingMap(), 'sess-a', 'req-u', 'same text');
  map = markSendOutcome(map, 'sess-a', 'req-u', 1, 'uncertain', '发送结果未知：timeout');
  const u: ComposerSessionPending = composerStateFor(map, 'sess-a');
  assert.equal(u.phase, 'uncertain');
  assert.equal(u.sentText, 'same text', 'uncertain keeps the sent text for its draft guard');
  assert.equal(u.requestId, 'req-u', 'uncertain keeps the rpcId for reconciliation');
  assert.equal(u.error, '发送结果未知：timeout');
  assert.equal(canSendForSession(u, 'same text'), false);
  assert.equal(beginSend(map, 'sess-a', 'req-u2', 'same text'), map, 'uncertain same text cannot be resent');
  assert.equal(canSendForSession(u, 'same text!'), false,
    'editing text is not proof the old request was not accepted');
  assert.equal(markDraftEdited(map, 'sess-a', 'same text'), map, 'echoing the same text never unlocks');
  assert.equal(markDraftEdited(map, 'sess-b', 'same text'), map, 'editing another session is ignored');
  const edited: ComposerPendingMap = markDraftEdited(map, 'sess-a', 'edited text');
  assert.equal(edited, map, 'even a differently edited text cannot unlock uncertain');
  assert.equal(beginSend(map, 'sess-a', 'req-u2', 'same text edited'), map);

  // Reconciling the uncertain send's rpcId also resolves it without resending.
  const reconciled: ComposerPendingMap = reconcileSentRpcId(map, 'sess-a', 'req-u');
  assert.equal(composerStateFor(reconciled, 'sess-a').phase, 'idle');
  assert.equal(composerStateFor(reconciled, 'sess-a').error, '');
  assert.equal(canSendForSession(composerStateFor(reconciled, 'sess-a'), 'same text'), true);
  const next: ComposerPendingMap = beginSend(reconciled, 'sess-a', 'req-u3', 'same text edited');
  assert.equal(composerStateFor(next, 'sess-a').phase, 'posting');
  assert.equal(composerStateFor(next, 'sess-a').attempt, 2);
  assert.equal(composerStateFor(next, 'sess-a').sentText, 'same text edited');
  assert.equal(composerStateFor(next, 'sess-a').error, '');

  // failed: draft (sentText) and rpcId are preserved; same-text explicit retry is allowed.
  let failed: ComposerPendingMap = beginSend(emptyComposerPendingMap(), 'sess-a', 'req-f1', 'keep me');
  failed = markSendOutcome(failed, 'sess-a', 'req-f1', 1, 'failed', '发送失败：bad');
  const fs: ComposerSessionPending = composerStateFor(failed, 'sess-a');
  assert.equal(fs.phase, 'failed');
  assert.equal(fs.sentText, 'keep me');
  assert.equal(fs.requestId, 'req-f1');
  assert.equal(fs.error, '发送失败：bad');
  assert.equal(canSendForSession(fs, 'keep me'), true, 'failed allows an explicit same-text retry');
  assert.equal(markDraftEdited(failed, 'sess-a', 'keep me'), failed, 'same-text edit keeps the failed state');
  const retried: ComposerPendingMap = beginSend(failed, 'sess-a', 'req-f2', 'keep me');
  const rs: ComposerSessionPending = composerStateFor(retried, 'sess-a');
  assert.equal(rs.phase, 'posting');
  assert.equal(rs.attempt, 2);
  assert.equal(rs.sentText, 'keep me');
  assert.equal(rs.requestId, 'req-f2');
  assert.equal(rs.error, '');
  const editedFailed: ComposerPendingMap = markDraftEdited(failed, 'sess-a', 'changed');
  assert.equal(composerStateFor(editedFailed, 'sess-a').phase, 'idle');
  assert.equal(canSendForSession(composerStateFor(editedFailed, 'sess-a'), 'changed'), true);
  assert.equal(canSendForSession(fs, '   '), false, 'blank is never sendable even after failed');
});

test('composer-pending: accepted stop stays wait-end across switching/refresh until a fresh turn/end', () => {
  let map: ComposerPendingMap = beginStop(emptyComposerPendingMap(), 'sess-a', 10, true);
  let a: ComposerSessionPending = composerStateFor(map, 'sess-a');
  assert.equal(a.stopState, 'requesting');
  assert.equal(a.stopAttempt, 1);
  assert.equal(a.cancelAccepted, false);
  assert.equal(a.stopNote, '正在请求停止本轮…');
  assert.equal(a.stopError, '');
  assert.equal(a.stopBaselineSeq, 10);
  assert.equal(canBeginStop(a, true), false, 'requesting blocks another stop tap');
  assert.equal(beginStop(map, 'sess-a', 11, true), map, 'double tap while requesting is a no-op');

  map = markCancelAccepted(map, 'sess-a', 1);
  a = composerStateFor(map, 'sess-a');
  assert.equal(a.stopState, 'wait-end');
  assert.equal(a.cancelAccepted, true);
  assert.equal(a.stopNote, '停止已受理，等待本轮结束…');
  assert.equal(a.stopAttempt, 1);
  assert.equal(canBeginStop(a, true), false, 'wait-end blocks another stop');
  assert.equal(beginStop(map, 'sess-a', 12, true), map);
  assert.equal(markCancelAccepted(map, 'sess-a', 1), map, 'duplicate accepted is idempotent');
  assert.equal(markCancelAccepted(map, 'sess-a', 0), map, 'old stopAttempt is ignored');
  assert.equal(markCancelFailure(map, 'sess-a', 1, 'failed', 'late failure'), map, 'accepted is never downgraded');
  assert.equal(markCancelFailure(map, 'sess-a', 1, 'uncertain', 'late unsure'), map);

  // Switching to B and re-opening A only reads state. A reload that replays an
  // old turn/end (seq <= baseline) cannot confirm the stop.
  assert.equal(composerStateFor(map, 'sess-b').stopState, 'idle');
  assert.equal(onTurnEnded(map, 'sess-a', 10, 'completed'), map, 'turn/end at baseline is stale');
  assert.equal(onTurnEnded(map, 'sess-a', 9, 'aborted'), map, 'older turn/end is stale');
  assert.equal(composerStateFor(map, 'sess-a').stopState, 'wait-end');

  // B has its own independent stop attempt while A waits.
  let both: ComposerPendingMap = beginStop(map, 'sess-b', 20, true);
  assert.equal(composerStateFor(both, 'sess-a').stopState, 'wait-end', 'starting B stop leaves A alone');
  assert.equal(composerStateFor(both, 'sess-b').stopState, 'requesting');
  assert.equal(composerStateFor(both, 'sess-b').stopAttempt, 1, 'stopAttempt is per session');
  both = markCancelAccepted(both, 'sess-b', 1);
  assert.equal(composerStateFor(both, 'sess-b').stopState, 'wait-end');

  // A repeated A attempt-1 receipt cannot alter B's state (same attempt number).
  const aAgain: ComposerPendingMap = markCancelAccepted(both, 'sess-a', 1);
  assert.equal(aAgain, both, 'duplicate A receipt is a no-op');
  assert.equal(composerStateFor(aAgain, 'sess-b').stopState, 'wait-end');

  // B's turn/end clears B only; A remains waiting.
  const bEnded: ComposerPendingMap = onTurnEnded(both, 'sess-b', 21, 'aborted');
  assert.notEqual(bEnded, both);
  assert.equal(composerStateFor(bEnded, 'sess-b').stopState, 'idle');
  assert.equal(composerStateFor(bEnded, 'sess-b').stopNote, '本轮已停止（Host turn/end: aborted）。');
  assert.equal(composerStateFor(bEnded, 'sess-a').stopState, 'wait-end', 'B turn/end must not confirm A stop');
  assert.equal(composerStateFor(bEnded, 'sess-a').cancelAccepted, true);

  // The real A turn/end clears A and writes the note from the real reason.
  const aEnded: ComposerPendingMap = onTurnEnded(bEnded, 'sess-a', 11, 'aborted');
  assert.notEqual(aEnded, bEnded);
  const done: ComposerSessionPending = composerStateFor(aEnded, 'sess-a');
  assert.equal(done.stopState, 'idle');
  assert.equal(done.cancelAccepted, false);
  assert.equal(done.stopError, '');
  assert.equal(done.stopNote, '本轮已停止（Host turn/end: aborted）。');
  assert.equal(done.stopAttempt, 1, 'stopAttempt stays monotonic after settle');
  assert.equal(onTurnEnded(aEnded, 'sess-a', 11, 'aborted'), aEnded, 'duplicate turn/end is idempotent');
  assert.equal(onTurnEnded(aEnded, 'sess-a', 12, 'completed'), aEnded, 'idle stop keeps its note');
});

test('composer-pending: an old session cancel callback never touches the other session stop', () => {
  let map: ComposerPendingMap = beginStop(emptyComposerPendingMap(), 'sess-a', 10, true);
  map = beginStop(map, 'sess-b', 20, true);
  assert.equal(composerStateFor(map, 'sess-a').stopState, 'requesting');
  assert.equal(composerStateFor(map, 'sess-b').stopState, 'requesting');

  // A's accepted receipt arrives after the user has moved to (and stopped) B.
  const afterA: ComposerPendingMap = markCancelAccepted(map, 'sess-a', 1);
  assert.equal(composerStateFor(afterA, 'sess-a').stopState, 'wait-end');
  assert.equal(composerStateFor(afterA, 'sess-b').stopState, 'requesting', 'A receipt must not accept B stop');
  assert.equal(composerStateFor(afterA, 'sess-b').cancelAccepted, false);
  // A's failure callback is likewise confined to A.
  const afterAFail: ComposerPendingMap = markCancelFailure(map, 'sess-a', 1, 'failed', 'x');
  assert.equal(composerStateFor(afterAFail, 'sess-b').stopState, 'requesting');
  assert.equal(composerStateFor(afterAFail, 'sess-a').stopState, 'failed');
  // B's own attempt 1 acceptance still works (attempt numbers overlap across sessions).
  const afterB: ComposerPendingMap = markCancelAccepted(map, 'sess-b', 1);
  assert.equal(composerStateFor(afterB, 'sess-b').stopState, 'wait-end');
  assert.equal(composerStateFor(afterB, 'sess-a').stopState, 'requesting');
});

test('composer-pending: turn/end notes distinguish aborted, other and unknown reasons', () => {
  let completed: ComposerPendingMap = beginStop(emptyComposerPendingMap(), 'sess-a', 1, true);
  completed = markCancelAccepted(completed, 'sess-a', 1);
  completed = onTurnEnded(completed, 'sess-a', 2, 'completed');
  assert.equal(composerStateFor(completed, 'sess-a').stopNote, '本轮已结束（Host turn/end: completed）。');

  let unknown: ComposerPendingMap = beginStop(emptyComposerPendingMap(), 'sess-a', 1, true);
  unknown = markCancelAccepted(unknown, 'sess-a', 1);
  unknown = onTurnEnded(unknown, 'sess-a', 2);
  assert.equal(composerStateFor(unknown, 'sess-a').stopNote, '本轮已结束（Host turn/end: 未知原因）。');
});

test('composer-pending: cancel failure/unsure keeps conservative stop state and retry supersedes it', () => {
  const requesting: ComposerPendingMap = beginStop(emptyComposerPendingMap(), 'sess-a', 50, true);

  const failed: ComposerPendingMap = markCancelFailure(requesting, 'sess-a', 1, 'failed', 'session/not-found');
  assert.notEqual(failed, requesting);
  const fs: ComposerSessionPending = composerStateFor(failed, 'sess-a');
  assert.equal(fs.stopState, 'failed', 'a definite failure is not optimistically idle');
  assert.equal(fs.cancelAccepted, false);
  assert.equal(fs.stopNote, '');
  assert.match(fs.stopError, /^停止失败：session\/not-found/);
  assert.match(fs.stopError, /本轮可能仍在运行/);
  assert.match(fs.stopError, /可稍后重试/);
  assert.equal(canBeginStop(fs, true), true, 'definite failure allows an explicit retry');
  assert.equal(canBeginStop(fs, false), false);
  assert.equal(beginStop(failed, 'sess-a', 51, false), failed, 'not running -> no stop');
  assert.equal(markCancelFailure(failed, 'sess-a', 1, 'failed', 'again'), failed, 'duplicate failure callback is idempotent');

  // Retry gets stopAttempt 2; late attempt-1 callbacks cannot touch it.
  let retry: ComposerPendingMap = beginStop(failed, 'sess-a', 51, true);
  const rs: ComposerSessionPending = composerStateFor(retry, 'sess-a');
  assert.equal(rs.stopState, 'requesting');
  assert.equal(rs.stopAttempt, 2);
  assert.equal(rs.stopError, '');
  assert.equal(rs.stopNote, '正在请求停止本轮…');
  assert.equal(rs.stopBaselineSeq, 51, 'retry captures a fresh baseline');
  assert.equal(markCancelAccepted(retry, 'sess-a', 1), retry, 'late accepted from attempt 1 ignored');
  assert.equal(markCancelFailure(retry, 'sess-a', 1, 'failed', 'late old failure'), retry);
  assert.equal(markCancelAccepted(retry, 'sess-b', 2), retry, 'wrong session ignored');
  retry = markCancelAccepted(retry, 'sess-a', 2);
  assert.equal(composerStateFor(retry, 'sess-a').stopState, 'wait-end');

  // Unsure receipt: neither idle nor accepted, still not optimistic; explicit retry allowed.
  const unsure: ComposerPendingMap = markCancelFailure(requesting, 'sess-a', 1, 'uncertain', 'RPC 异常（回执不确定）');
  const us: ComposerSessionPending = composerStateFor(unsure, 'sess-a');
  assert.notEqual(unsure, requesting);
  assert.equal(us.stopState, 'uncertain');
  assert.equal(us.cancelAccepted, false);
  assert.equal(us.stopNote, '');
  assert.match(us.stopError, /^停止结果未知：/);
  assert.match(us.stopError, /本轮可能仍在运行/);
  assert.equal(canBeginStop(us, true), true);
  assert.equal(beginStop(unsure, 'sess-a', 52, true).length, 1);
  assert.equal(composerStateFor(beginStop(unsure, 'sess-a', 52, true), 'sess-a').stopState, 'requesting');
  assert.equal(composerStateFor(beginStop(unsure, 'sess-a', 52, true), 'sess-a').stopAttempt, 2);

  // Real turn/end also resolves failed/unsure stops; stale ones still cannot.
  const failedEnded: ComposerPendingMap = onTurnEnded(failed, 'sess-a', 51, 'completed');
  assert.equal(composerStateFor(failedEnded, 'sess-a').stopState, 'idle');
  assert.equal(composerStateFor(failedEnded, 'sess-a').stopNote, '本轮已结束（Host turn/end: completed）。');
  assert.equal(composerStateFor(failedEnded, 'sess-a').stopError, '');
  const unsureEnded: ComposerPendingMap = onTurnEnded(unsure, 'sess-a', 51, 'completed');
  assert.equal(composerStateFor(unsureEnded, 'sess-a').stopState, 'idle');
  assert.equal(composerStateFor(unsureEnded, 'sess-a').stopError, '');
  assert.equal(onTurnEnded(failed, 'sess-a', 50, 'completed'), failed, 'stale turn/end cannot clear failed');
  assert.equal(onTurnEnded(unsure, 'sess-a', 50, 'completed'), unsure, 'stale turn/end cannot clear unsure');
});

test('composer-pending: turn/end while cancel is in flight ends the stop; late receipts are ignored', () => {
  const map: ComposerPendingMap = beginStop(emptyComposerPendingMap(), 'sess-a', 5, true);
  assert.equal(composerStateFor(map, 'sess-a').stopState, 'requesting');
  const ended: ComposerPendingMap = onTurnEnded(map, 'sess-a', 6, 'aborted');
  const es: ComposerSessionPending = composerStateFor(ended, 'sess-a');
  assert.equal(es.stopState, 'idle');
  assert.equal(es.cancelAccepted, false);
  assert.equal(es.stopNote, '本轮已停止（Host turn/end: aborted）。');
  assert.equal(markCancelAccepted(ended, 'sess-a', 1), ended, 'late accepted after turn/end is ignored');
  assert.equal(markCancelFailure(ended, 'sess-a', 1, 'uncertain', 'late failure after turn/end'), ended);
  assert.equal(onTurnEnded(ended, 'sess-a', 7, 'completed'), ended, 'repeated turn/end is a no-op while idle');
});

test('composer-pending: send transitions never clear a wait-end stop; clearStopFeedback only clears banners', () => {
  let map: ComposerPendingMap = beginStop(emptyComposerPendingMap(), 'sess-a', 30, true);
  map = markCancelAccepted(map, 'sess-a', 1);

  const sending: ComposerPendingMap = beginSend(map, 'sess-a', 'req-a-1', 'queued while stopping');
  assert.notEqual(sending, map);
  assert.equal(composerStateFor(sending, 'sess-a').phase, 'posting');
  assert.equal(composerStateFor(sending, 'sess-a').stopState, 'wait-end', 'beginSend leaves stop pending alone');
  assert.equal(composerStateFor(sending, 'sess-a').cancelAccepted, true);
  assert.equal(composerStateFor(sending, 'sess-a').stopNote, '停止已受理，等待本轮结束…');

  const accepted: ComposerPendingMap = markSendOutcome(sending, 'sess-a', 'req-a-1', 1, 'accepted');
  assert.equal(composerStateFor(accepted, 'sess-a').stopState, 'wait-end');
  const reconciled: ComposerPendingMap = reconcileSentRpcId(accepted, 'sess-a', 'req-a-1');
  assert.equal(composerStateFor(reconciled, 'sess-a').phase, 'idle');
  assert.equal(composerStateFor(reconciled, 'sess-a').stopState, 'wait-end');

  const cleared: ComposerPendingMap = clearStopFeedback(reconciled, 'sess-a');
  assert.notEqual(cleared, reconciled);
  const cs: ComposerSessionPending = composerStateFor(cleared, 'sess-a');
  assert.equal(cs.stopNote, '');
  assert.equal(cs.stopError, '');
  assert.equal(cs.stopState, 'wait-end', 'clearing the banner does not clear the accepted stop');
  assert.equal(cs.cancelAccepted, true);
  assert.equal(cs.stopAttempt, 1);
  assert.equal(cs.stopBaselineSeq, 30);
  assert.equal(clearStopFeedback(cleared, 'sess-a'), cleared, 'nothing to clear is a no-op');
  assert.equal(clearStopFeedback(cleared, 'sess-b'), cleared, 'unknown session is not inserted');
  assert.equal(clearStopFeedback(cleared, 'sess-b').length, 1);

  const ended: ComposerPendingMap = onTurnEnded(cleared, 'sess-a', 31, 'aborted');
  assert.equal(composerStateFor(ended, 'sess-a').stopState, 'idle');
  assert.equal(composerStateFor(ended, 'sess-a').stopNote, '本轮已停止（Host turn/end: aborted）。');

  const edited: ComposerPendingMap = markDraftEdited(sending, 'sess-a', 'typing');
  assert.equal(composerStateFor(edited, 'sess-a').stopState, 'wait-end');
  assert.equal(composerStateFor(edited, 'sess-a').phase, 'posting', 'editing cannot unlock posting');
});

test('composer-pending: helpers never mutate the input map, isolate sessions and keep entries unique', () => {
  let map: ComposerPendingMap = beginSend(emptyComposerPendingMap(), 'sess-a', 'req-a', 'A text');
  map = beginSend(map, 'sess-b', 'req-b', 'B text');
  map = beginStop(map, 'sess-a', 7, true);
  assert.equal(map.length, 2);
  const before: string = JSON.stringify(map);
  const aBefore: ComposerSessionPending = composerStateFor(map, 'sess-a');
  const bBefore: ComposerSessionPending = composerStateFor(map, 'sess-b');
  assert.equal(composerStateFor(map, 'sess-a'), aBefore, 'lookup returns the stored entry');

  const accepted: ComposerPendingMap = markCancelAccepted(map, 'sess-a', 1);
  const failed: ComposerPendingMap = markCancelFailure(map, 'sess-a', 1, 'failed', 'x');
  const ended: ComposerPendingMap = onTurnEnded(map, 'sess-a', 8, 'aborted');
  const feedback: ComposerPendingMap = clearStopFeedback(map, 'sess-a');
  const outcome: ComposerPendingMap = markSendOutcome(map, 'sess-a', 'req-a', 1, 'uncertain', 'err');
  for (const next of [accepted, failed, ended, feedback, outcome]) {
    assert.notEqual(next, map, 'a real transition returns a new map');
    assert.equal(next.length, 2);
    assert.equal(JSON.stringify(map), before, 'the input map and its entries are never mutated');
    assert.equal(next[1], bBefore, 'the untouched B entry keeps its identity');
    assert.equal(composerStateFor(next, 'sess-b').phase, 'posting');
    assert.equal(composerStateFor(next, 'sess-b').stopState, 'idle');
    assert.equal(composerStateFor(next, 'sess-a').attempt, 1);
  }
  assert.equal(composerStateFor(accepted, 'sess-a').stopState, 'wait-end');
  assert.equal(composerStateFor(failed, 'sess-a').stopState, 'failed');
  assert.equal(composerStateFor(ended, 'sess-a').stopState, 'idle');
  assert.equal(composerStateFor(feedback, 'sess-a').stopState, 'requesting');
  assert.equal(composerStateFor(outcome, 'sess-a').phase, 'uncertain');
  assert.equal(composerStateFor(outcome, 'sess-a').stopState, 'requesting', 'send outcome leaves stop alone');

  // Per-session send outcomes are isolated in both directions.
  const aAccepted: ComposerPendingMap = markSendOutcome(map, 'sess-a', 'req-a', 1, 'accepted');
  const bFailed: ComposerPendingMap = markSendOutcome(map, 'sess-b', 'req-b', 1, 'failed', 'B failed');
  assert.equal(composerStateFor(aAccepted, 'sess-a').phase, 'accepted');
  assert.equal(composerStateFor(aAccepted, 'sess-b').phase, 'posting');
  assert.equal(composerStateFor(bFailed, 'sess-b').phase, 'failed');
  assert.equal(composerStateFor(bFailed, 'sess-a').phase, 'posting');
  assert.equal(aAccepted[1], bBefore, 'only A was rewritten');
  assert.equal(bFailed[0], aBefore, 'only B was rewritten');

  // Guard-only calls are identity no-ops and do not insert entries.
  const empty: ComposerPendingMap = emptyComposerPendingMap();
  assert.equal(beginSend(aAccepted, 'sess-a', 'req-a-2', 'blocked while accepted'), aAccepted);
  assert.equal(beginStop(bFailed, 'sess-b', 0, false), bFailed, 'stop while not running is a no-op');
  assert.equal(composerStateFor(empty, 'sess-a').attempt, 0);
  assert.equal(empty.length, 0);
});

test('composer-pending: rpcId reconcile requires the persisted user/message carrying that exact rpcId', () => {
  let map: ComposerPendingMap = beginSend(emptyComposerPendingMap(), 'sess-a', 'req-a', 'hello');
  map = markSendOutcome(map, 'sess-a', 'req-a', 1, 'accepted');
  const unrelated: SessionEventRecord = userRecord(1, 'other-rpc');
  assert.equal(userMessageHasRpcId([unrelated], 'req-a'), false, 'a different rpcId must not release accepted');
  assert.equal(map.length, 1);
  assert.equal(latestTurnEndKind([unrelated]), '', 'no turn/end record in this window');
  assert.equal(onTurnEnded(map, 'sess-a', 99, 'completed'), map, 'no stop pending -> unchanged');
  assert.equal(composerStateFor(map, 'sess-a').phase, 'accepted');

  const persisted: SessionEventRecord = userRecord(2, 'req-a');
  assert.equal(userMessageHasRpcId([unrelated, persisted], 'req-a'), true);
  const reconciled: ComposerPendingMap = reconcileSentRpcId(map, 'sess-a', 'req-a');
  assert.equal(composerStateFor(reconciled, 'sess-a').phase, 'idle');
  assert.equal(canSendForSession(composerStateFor(reconciled, 'sess-a'), 'hello'), true);
});

test('composer-pending: only a confirmed explicit queue removal releases a queued send; accepted stays locked', () => {
  let map: ComposerPendingMap = beginSend(emptyComposerPendingMap(), 'sess-a', 'req-q1', 'queued one', true);
  assert.equal(composerStateFor(map, 'sess-a').phase, 'posting');
  assert.equal(composerStateFor(map, 'sess-a').queued, true, 'mode=queue is recorded per attempt');
  assert.equal(composerStateFor(map, 'sess-a').attempt, 1);
  map = markSendOutcome(map, 'sess-a', 'req-q1', 1, 'accepted');
  assert.equal(composerStateFor(map, 'sess-a').phase, 'accepted');
  assert.equal(composerStateFor(map, 'sess-a').queued, true);

  // Stale tokens/sessions cannot release the queued attempt.
  assert.equal(releaseQueuedSend(map, 'sess-a', 'other', 1), map);
  assert.equal(releaseQueuedSend(map, 'sess-a', 'req-q1', 2), map);
  assert.equal(releaseQueuedSend(map, 'sess-b', 'req-q1', 1), map);
  assert.equal(releaseQueuedSend(map, 'sess-a', 'req-q1', 1).length, 1);

  // MF-2 F2: queued=false is only the page's local composerTurnRunning guess
  // (prompt args always use mode:'queue', so the Host may have enqueued it).
  // A Host-confirmed removal of this exact requestId releases the durable
  // attempt even with that flag false; stale sessions/rpcIds/attempts still
  // cannot release it.
  let normal: ComposerPendingMap = beginSend(emptyComposerPendingMap(), 'sess-a', 'req-n1', 'normal');
  assert.equal(composerStateFor(normal, 'sess-a').queued, false);
  normal = markSendOutcome(normal, 'sess-a', 'req-n1', 1, 'accepted');
  assert.equal(releaseQueuedSend(normal, 'sess-a', 'other', 1), normal);
  assert.equal(releaseQueuedSend(normal, 'sess-a', 'req-n1', 2), normal);
  assert.equal(releaseQueuedSend(normal, 'sess-b', 'req-n1', 1), normal);
  const normalReleased: ComposerPendingMap = releaseQueuedSend(normal, 'sess-a', 'req-n1', 1);
  assert.equal(composerStateFor(normalReleased, 'sess-a').phase, 'idle');
  assert.equal(canSendForSession(composerStateFor(normalReleased, 'sess-a'), 'normal'), true);

  // The page calls this reducer only after Host confirms removal of this item.
  const released: ComposerPendingMap = releaseQueuedSend(map, 'sess-a', 'req-q1', 1);
  assert.notEqual(released, map);
  const a: ComposerSessionPending = composerStateFor(released, 'sess-a');
  assert.equal(a.phase, 'idle');
  assert.equal(a.requestId, '');
  assert.equal(a.sentText, '');
  assert.equal(a.queued, false);
  assert.equal(a.error, '');
  assert.equal(a.attempt, 1, 'attempt stays monotonic');
  assert.equal(canSendForSession(a, 'queued two'), true, 'after confirmed removal another prompt can be sent');
  assert.equal(releaseQueuedSend(released, 'sess-a', 'req-q1', 1), released, 'second release is a no-op');
  assert.equal(markSendOutcome(released, 'sess-a', 'req-q1', 1, 'failed', 'late'), released);

  // A new queued attempt bumps attempt; its stale predecessor cannot release it.
  let retry: ComposerPendingMap = beginSend(released, 'sess-a', 'req-q2', 'queued two', true);
  assert.equal(composerStateFor(retry, 'sess-a').attempt, 2);
  assert.equal(releaseQueuedSend(retry, 'sess-a', 'req-q1', 1), retry);
  assert.equal(releaseQueuedSend(retry, 'sess-a', 'req-q2', 3), retry);
  retry = markSendOutcome(retry, 'sess-a', 'req-q1', 1, 'accepted');
  assert.equal(releaseQueuedSend(retry, 'sess-a', 'req-q1', 1), retry);
  // A confirmed removal may arrive before the original HTTP receipt: the
  // exact queued posting attempt is still definitively removed.
  const removedWhilePosting: ComposerPendingMap = releaseQueuedSend(retry, 'sess-a', 'req-q2', 2);
  assert.notEqual(removedWhilePosting, retry);
  assert.equal(composerStateFor(removedWhilePosting, 'sess-a').phase, 'idle');

  // queued survives an uncertain edit; only reconciliation/release turns it idle.
  let unsure: ComposerPendingMap = beginSend(emptyComposerPendingMap(), 'sess-a', 'req-q3', 'queued text', true);
  unsure = markSendOutcome(unsure, 'sess-a', 'req-q3', 1, 'uncertain', 'err');
  assert.equal(composerStateFor(unsure, 'sess-a').queued, true);
  assert.equal(canSendForSession(composerStateFor(unsure, 'sess-a'), 'queued text'), false);
  const edited: ComposerPendingMap = markDraftEdited(unsure, 'sess-a', 'queued text changed');
  assert.equal(edited, unsure, 'uncertain queued attempt cannot be unlocked by an edit');
  assert.equal(composerStateFor(edited, 'sess-a').phase, 'uncertain');
  assert.equal(composerStateFor(edited, 'sess-a').queued, true);
  assert.equal(releaseQueuedSend(edited, 'sess-a', 'req-q3', 1).length, 1);
  assert.equal(composerStateFor(releaseQueuedSend(edited, 'sess-a', 'req-q3', 1), 'sess-a').phase, 'idle');

  // After remount/cold start the attempt is unconfirmed, not accepted; a
  // Host-confirmed removal of the same queue item must still release it.
  const cold: ComposerPendingMap = rehydrateComposerPendingForMount(map, 'awaiting');
  assert.equal(composerStateFor(cold, 'sess-a').phase, 'unconfirmed');
  assert.equal(composerStateFor(cold, 'sess-a').queued, true);
  assert.equal(composerStateFor(releaseQueuedSend(cold, 'sess-a', 'req-q1', 1), 'sess-a').phase, 'idle');

  // The queue release never touches stop pending state.
  let withStop: ComposerPendingMap = beginStop(map, 'sess-a', 5, true);
  assert.equal(composerStateFor(withStop, 'sess-a').stopState, 'requesting');
  const releasedStop: ComposerPendingMap = releaseQueuedSend(withStop, 'sess-a', 'req-q1', 1);
  assert.equal(composerStateFor(releasedStop, 'sess-a').phase, 'idle');
  assert.equal(composerStateFor(releasedStop, 'sess-a').stopState, 'requesting');
  assert.equal(composerStateFor(releasedStop, 'sess-a').cancelAccepted, false);
});

test('composer: latestTurnEndSeq reports only the newest turn/end seq (stale snapshot evidence)', () => {
  const records: SessionEventRecord[] = [
    userRecord(1, 'req-a'),
    turnEndRecord(2, 'aborted'),
    userRecord(3, 'req-b'),
    userRecord(4, 'req-c'),
  ];
  assert.equal(latestTurnEndSeq(records), 2);
  assert.equal(latestTurnEndKind(records), 'aborted');
  const endedTwice: SessionEventRecord[] = [turnEndRecord(5, 'completed'), turnEndRecord(9, 'error')];
  assert.equal(latestTurnEndSeq(endedTwice), 9);
  assert.equal(latestTurnEndSeq([]), -1);
  assert.equal(latestTurnEndSeq([userRecord(1, 'req-a'), userRecord(2, 'req-b')]), -1);
  // Only a seq greater than the stop baseline confirms a stop.
  let map: ComposerPendingMap = beginStop(emptyComposerPendingMap(), 'sess-a', 4, true);
  map = markCancelAccepted(map, 'sess-a', 1);
  assert.equal(onTurnEnded(map, 'sess-a', latestTurnEndSeq(records), 'aborted'), map,
    'turn/end at seq 2 <= baseline 4 is stale and cannot clear a wait-end stop');
  const cleared: ComposerPendingMap = onTurnEnded(map, 'sess-a', 9, 'error');
  assert.equal(composerStateFor(cleared, 'sess-a').stopState, 'idle');
  assert.equal(composerStateFor(cleared, 'sess-a').stopNote, '本轮已结束（Host turn/end: error）。');
});
