import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyComposerQueueRemovals,
  drainComposerQueueRemovals,
  forgetAllComposerMemory,
  forgetComposerMemory,
  forgetComposerQueueRemoval,
  recallComposerQueueRemovals,
  recordComposerQueueRemoval,
  registerComposerQueueRemovalListener,
  reportComposerQueueRemoval,
  unregisterComposerQueueRemovalListener,
} from '../../app/entry/src/main/ets/core/composer/composer-memory.ts';
import type {
  ComposerQueueRemoval,
  ComposerQueueRemovalApplication,
} from '../../app/entry/src/main/ets/core/composer/composer-memory.ts';
import {
  beginSend,
  composerStateFor,
  emptyComposerPendingMap,
  markSendOutcome,
  rehydrateComposerPendingForMount,
} from '../../app/entry/src/main/ets/core/composer/composer-pending.ts';
import type {
  ComposerPendingMap,
} from '../../app/entry/src/main/ets/core/composer/composer-pending.ts';
import { queueRemoveReceiptConfirmsAccepted } from '../../app/entry/src/main/ets/core/composer/composer-queue.ts';

const UNSAFE: string = '发送结果待确认：未确认前不会重发。';

function acceptedGuard(sessionId: string, rpcId: string, queued: boolean): ComposerPendingMap {
  let pending: ComposerPendingMap = beginSend(
    emptyComposerPendingMap(), sessionId, rpcId, 'text for ' + sessionId, queued, 'v-' + rpcId);
  pending = markSendOutcome(pending, sessionId, rpcId, 1, 'accepted');
  return rehydrateComposerPendingForMount(pending, UNSAFE);
}

test('MF-2 D2 receipt gate: only outcome.ok plus explicit accepted:true can reach the ledger', () => {
  let removals: ComposerQueueRemoval[] = [];
  if (queueRemoveReceiptConfirmsAccepted(false, { accepted: true })) {
    removals = recordComposerQueueRemoval(removals, 's', 'rpc');
  }
  if (queueRemoveReceiptConfirmsAccepted(true, { accepted: false })) {
    removals = recordComposerQueueRemoval(removals, 's', 'rpc');
  }
  if (queueRemoveReceiptConfirmsAccepted(true, {})) {
    removals = recordComposerQueueRemoval(removals, 's', 'rpc');
  }
  assert.equal(removals.length, 0, 'failed, rejected and malformed receipts never record');
  assert.equal(queueRemoveReceiptConfirmsAccepted(true, { accepted: true }), true);
  assert.equal(recordComposerQueueRemoval([], 's', '').length, 0,
    'an accepted receipt with an empty rpcId is still rejected');
});

test('MF-2 D2 ledger: record rejects empty identity, deduplicates exact confirmations and forget removes only that pair', () => {
  const empty: ComposerQueueRemoval[] = [];
  assert.equal(recordComposerQueueRemoval(empty, '', 'rpc'), empty);
  assert.equal(recordComposerQueueRemoval(empty, 's', ''), empty);
  const one: ComposerQueueRemoval[] = recordComposerQueueRemoval(empty, 's', 'rpc');
  assert.deepEqual(one, [{ sessionId: 's', rpcId: 'rpc' }]);
  assert.equal(recordComposerQueueRemoval(one, 's', 'rpc'), one,
    'an exact duplicate confirmation is idempotent');
  const two: ComposerQueueRemoval[] = recordComposerQueueRemoval(one, 's2', 'rpc');
  assert.equal(two.length, 2);
  assert.equal(recordComposerQueueRemoval(two, 's', 'rpc'), two);
  assert.equal(one.length, 1, 'record returns a copy and never mutates its input');
  assert.equal(forgetComposerQueueRemoval(two, 's', 'wrong-rpc'), two);
  const remaining: ComposerQueueRemoval[] = forgetComposerQueueRemoval(two, 's', 'rpc');
  assert.deepEqual(remaining, [{ sessionId: 's2', rpcId: 'rpc' }],
    'forget removes only the exact session/rpcId pair');
});

test('MF-2 D2 ledger: apply releases only the durable exact rpcId, ignores the queued guess and is idempotent', () => {
  let pending: ComposerPendingMap = acceptedGuard('s', 'rpc-a', false);
  assert.equal(composerStateFor(pending, 's').phase, 'unconfirmed');
  assert.equal(composerStateFor(pending, 's').queued, false);

  const wrongRpc: ComposerQueueRemoval[] = [{ sessionId: 's', rpcId: 'rpc-other' }];
  const noMatch: ComposerQueueRemovalApplication =
    applyComposerQueueRemovals(pending, wrongRpc);
  assert.equal(noMatch.pending, pending, 'a wrong rpcId leaves the map untouched');
  assert.equal(noMatch.applied.length, 0);
  assert.deepEqual(noMatch.remaining, wrongRpc);

  const wrongSession: ComposerQueueRemoval[] = [{ sessionId: 'other', rpcId: 'rpc-a' }];
  const noSessionMatch = applyComposerQueueRemovals(pending, wrongSession);
  assert.equal(noSessionMatch.pending, pending);
  assert.equal(noSessionMatch.applied.length, 0);
  assert.deepEqual(noSessionMatch.remaining, wrongSession);

  const exact: ComposerQueueRemoval[] = [{ sessionId: 's', rpcId: 'rpc-a' }];
  const applied = applyComposerQueueRemovals(pending, exact);
  assert.equal(applied.applied.length, 1);
  assert.equal(applied.remaining.length, 0);
  assert.equal(composerStateFor(applied.pending, 's').phase, 'idle');
  assert.equal(composerStateFor(applied.pending, 's').attempt, 1,
    'the released attempt is the current pending attempt; its counter stays monotonic');
  assert.equal(composerStateFor(pending, 's').phase, 'unconfirmed',
    'the pure apply leaves its input map untouched');

  const again = applyComposerQueueRemovals(applied.pending, exact);
  assert.equal(again.pending, applied.pending, 'applying the same confirmation again changes nothing');
  assert.equal(again.applied.length, 0);
  assert.equal(again.remaining.length, 1,
    'an unmatched confirmation stays for a later page/load rather than claiming a release');

  const queued: ComposerPendingMap = acceptedGuard('q', 'rpc-q', true);
  assert.equal(composerStateFor(queued, 'q').queued, true);
  const queuedApplied = applyComposerQueueRemovals(
    queued, [{ sessionId: 'q', rpcId: 'rpc-q' }]);
  assert.equal(queuedApplied.applied.length, 1,
    'a true local queued guess is also released by the exact confirmed rpcId');
  assert.equal(composerStateFor(queuedApplied.pending, 'q').phase, 'idle');
});

test('MF-2 D2 bridge: an active listener applies a reported removal once; login scope and forget stay isolated', () => {
  forgetAllComposerMemory();
  const login: string = 'login-d2-bridge-a';
  const otherLogin: string = 'login-d2-bridge-b';
  reportComposerQueueRemoval(login, '', 'rpc-a');
  reportComposerQueueRemoval(login, 's', '');
  assert.equal(recallComposerQueueRemovals(login).length, 0,
    'empty session or rpc identity is rejected before recording');
  let pagePending: ComposerPendingMap = acceptedGuard('s', 'rpc-a', false);
  let listenerCalls: number = 0;
  let appliedCount: number = 0;
  const listenerId: number = registerComposerQueueRemovalListener(
    login, (sessionId: string, rpcId: string): boolean => {
      listenerCalls += 1;
      const result = applyComposerQueueRemovals(pagePending, [{ sessionId, rpcId }]);
      if (result.applied.length === 0) {
        return false;
      }
      pagePending = result.pending;
      appliedCount += 1;
      return true;
    });
  assert.ok(listenerId > 0);

  reportComposerQueueRemoval(otherLogin, 's', 'rpc-a');
  assert.equal(listenerCalls, 0, 'another login listener must not see this report');
  assert.equal(recallComposerQueueRemovals(login).length, 0);
  assert.deepEqual(recallComposerQueueRemovals(otherLogin), [{ sessionId: 's', rpcId: 'rpc-a' }]);

  reportComposerQueueRemoval(login, 's', 'rpc-a');
  assert.equal(listenerCalls, 1);
  assert.equal(appliedCount, 1);
  assert.equal(composerStateFor(pagePending, 's').phase, 'idle');
  assert.equal(recallComposerQueueRemovals(login).length, 0,
    'the applied confirmation is consumed so a later drain cannot repeat the side effect');
  drainComposerQueueRemovals(login);
  assert.equal(listenerCalls, 1);
  assert.equal(appliedCount, 1);

  unregisterComposerQueueRemovalListener(login, listenerId);
  reportComposerQueueRemoval(login, 's', 'rpc-a');
  assert.equal(listenerCalls, 1, 'an unregistered listener is not called');
  assert.equal(recallComposerQueueRemovals(login).length, 1);

  forgetComposerMemory(login);
  forgetComposerMemory(otherLogin);
  assert.equal(recallComposerQueueRemovals(login).length, 0,
    'logout forget clears the pending confirmed-removal ledger');
  assert.equal(recallComposerQueueRemovals(otherLogin).length, 0);
  assert.equal(registerComposerQueueRemovalListener(
    login, (sessionId: string, rpcId: string): boolean => true), 0,
    'a forgotten login can no longer register a listener');
  reportComposerQueueRemoval(login, 's', 'rpc-a');
  assert.equal(recallComposerQueueRemovals(login).length, 0,
    'a late report for a forgotten login is rejected');
  forgetAllComposerMemory();
});

test('MF-2 D2 bridge: a removal recorded with no matching page is applied by the later listener drain', () => {
  forgetAllComposerMemory();
  const login: string = 'login-d2-bridge-restore';
  reportComposerQueueRemoval(login, 's', 'rpc-r');
  assert.deepEqual(recallComposerQueueRemovals(login), [{ sessionId: 's', rpcId: 'rpc-r' }]);

  let pagePending: ComposerPendingMap = emptyComposerPendingMap();
  let listenerCalls: number = 0;
  const id: number = registerComposerQueueRemovalListener(
    login, (sessionId: string, rpcId: string): boolean => {
      listenerCalls += 1;
      const result = applyComposerQueueRemovals(pagePending, [{ sessionId, rpcId }]);
      if (result.applied.length === 0) {
        return false;
      }
      pagePending = result.pending;
      return true;
    });
  assert.ok(id > 0);
  assert.equal(listenerCalls, 0, 'registration alone does not deliver before the page drains');
  drainComposerQueueRemovals(login);
  assert.equal(listenerCalls, 1);
  assert.equal(composerStateFor(pagePending, 's').phase, 'idle');
  assert.equal(recallComposerQueueRemovals(login).length, 1,
    'a listener with no matching pending leaves the confirmation pending');

  pagePending = acceptedGuard('s', 'rpc-r', false);
  drainComposerQueueRemovals(login);
  assert.equal(listenerCalls, 2);
  assert.equal(composerStateFor(pagePending, 's').phase, 'idle');
  assert.equal(recallComposerQueueRemovals(login).length, 0,
    'the next sync applies and consumes the remembered confirmation');
  unregisterComposerQueueRemovalListener(login, id);
  forgetAllComposerMemory();
});

test('MF-2 D2 live fallback: a live page with no guard yet records the receipt; the later vault-restored guard releases once', () => {
  forgetAllComposerMemory();
  const login: string = 'login-d2-live-fallback';
  let pagePending: ComposerPendingMap = emptyComposerPendingMap();
  let listenerCalls: number = 0;
  let appliedCount: number = 0;
  const id: number = registerComposerQueueRemovalListener(
    login, (sessionId: string, rpcId: string): boolean => {
      listenerCalls += 1;
      const result = applyComposerQueueRemovals(pagePending, [{ sessionId, rpcId }]);
      if (result.applied.length === 0) {
        return false;
      }
      pagePending = result.pending;
      appliedCount += 1;
      return true;
    });
  assert.ok(id > 0);

  // Cold start: the live page accepted the removal before the opt-in vault
  // load restored the durable guard. The page helper models apply -> false.
  const premature = applyComposerQueueRemovals(
    pagePending, [{ sessionId: 's', rpcId: 'rpc-live' }]);
  assert.equal(premature.applied.length, 0);
  // Fallback report: the active listener also sees no guard and returns false;
  // the verified receipt stays in the ledger for the later drain.
  reportComposerQueueRemoval(login, 's', 'rpc-live');
  assert.equal(listenerCalls, 1);
  assert.equal(appliedCount, 0);
  assert.equal(composerStateFor(pagePending, 's').phase, 'idle');
  assert.deepEqual(recallComposerQueueRemovals(login), [{ sessionId: 's', rpcId: 'rpc-live' }]);

  // The vault load later restores the guard as unconfirmed; the next drain
  // releases it and consumes the ledger entry.
  pagePending = acceptedGuard('s', 'rpc-live', false);
  drainComposerQueueRemovals(login);
  assert.equal(listenerCalls, 2);
  assert.equal(appliedCount, 1);
  assert.equal(composerStateFor(pagePending, 's').phase, 'idle');
  assert.equal(recallComposerQueueRemovals(login).length, 0);

  // Control for the true helper path: a successful direct live release needs
  // no report, so it neither notifies the listener again nor leaves a ledger entry.
  pagePending = acceptedGuard('s', 'rpc-true', false);
  const live = applyComposerQueueRemovals(pagePending, [{ sessionId: 's', rpcId: 'rpc-true' }]);
  assert.equal(live.applied.length, 1);
  pagePending = live.pending;
  assert.equal(listenerCalls, 2);
  assert.equal(recallComposerQueueRemovals(login).length, 0);
  unregisterComposerQueueRemovalListener(login, id);
  forgetAllComposerMemory();
});

test('MF-2 D2 bridge: the newest listener that actually releases consumes the entry and an older listener does not double-release', () => {
  forgetAllComposerMemory();
  const login: string = 'login-d2-bridge-overlap';
  let olderPending: ComposerPendingMap = acceptedGuard('s', 'rpc-d', false);
  let newerPending: ComposerPendingMap = acceptedGuard('s', 'rpc-d', false);
  let olderCalls: number = 0;
  let newerCalls: number = 0;
  registerComposerQueueRemovalListener(login, (sessionId: string, rpcId: string): boolean => {
    olderCalls += 1;
    const result = applyComposerQueueRemovals(olderPending, [{ sessionId, rpcId }]);
    if (result.applied.length === 0) {
      return false;
    }
    olderPending = result.pending;
    return true;
  });
  registerComposerQueueRemovalListener(login, (sessionId: string, rpcId: string): boolean => {
    newerCalls += 1;
    const result = applyComposerQueueRemovals(newerPending, [{ sessionId, rpcId }]);
    if (result.applied.length === 0) {
      return false;
    }
    newerPending = result.pending;
    return true;
  });
  reportComposerQueueRemoval(login, 's', 'rpc-d');
  assert.equal(newerCalls, 1, 'the newest registration is offered the confirmation first');
  assert.equal(olderCalls, 0, 'a consumed confirmation is not also delivered to the older listener');
  assert.equal(composerStateFor(newerPending, 's').phase, 'idle');
  assert.equal(composerStateFor(olderPending, 's').phase, 'unconfirmed',
    'the single active page release is not duplicated on a second page map');
  assert.equal(recallComposerQueueRemovals(login).length, 0);
  forgetAllComposerMemory();
});
