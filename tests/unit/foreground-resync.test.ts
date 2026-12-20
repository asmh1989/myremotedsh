import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  planForegroundResync,
} from '../../app/entry/src/main/ets/core/protocol/foreground-resync.ts';
import type { ForegroundResyncInput } from '../../app/entry/src/main/ets/core/protocol/foreground-resync.ts';

function input(overrides: Partial<ForegroundResyncInput> = {}): ForegroundResyncInput {
  return {
    disposed: false,
    foreground: true,
    tick: 4,
    lastTick: 3,
    phase: 'ready',
    screen: 'history',
    historySessionId: 'session-A',
    historyLoaded: true,
    listLoaded: true,
    hasSessions: true,
    writeBusy: false,
    conversationLiveState: 'live',
    workspaceFollowState: 'ready',
    resyncInFlightTick: -1,
    ...overrides,
  };
}

test('foreground resync: background ticks are consumed but do not trigger work', () => {
  const decision = planForegroundResync(input({ foreground: false }));
  assert.equal(decision.consume, true);
  assert.equal(decision.action, 'none');
  assert.equal(decision.reason, 'background');
  assert.equal(decision.reloadList, false);
  assert.equal(decision.reloadHistory, false);
  assert.equal(decision.reloadProjections, false);
  assert.equal(decision.restartConversationFollow, false);
  assert.equal(decision.restartWorkspaceFollow, false);
});

test('foreground resync: a history screen re-reads list + projections + history and re-follows once', () => {
  const decision = planForegroundResync(input());
  assert.equal(decision.consume, true);
  assert.equal(decision.action, 'history');
  assert.equal(decision.reloadList, true);
  assert.equal(decision.reloadProjections, true);
  assert.equal(decision.reloadHistory, true);
  assert.equal(decision.restartConversationFollow, true);
  assert.equal(decision.restartWorkspaceFollow, true);
});

test('foreground resync: follows the existing follow state instead of restarting a connecting socket', () => {
  const history = planForegroundResync(input({ workspaceFollowState: 'connecting' }));
  assert.equal(history.restartWorkspaceFollow, false);
  assert.equal(history.reloadHistory, true);
  assert.equal(history.restartConversationFollow, true);

  const list = planForegroundResync(input({ screen: 'list', workspaceFollowState: 'connecting' }));
  assert.equal(list.action, 'list');
  assert.equal(list.restartWorkspaceFollow, false);
  assert.equal(list.reloadList, true);
});

test('foreground resync: a list screen reloads sessions and workspace/follow without touching history', () => {
  const decision = planForegroundResync(input({ screen: 'list', historySessionId: '' }));
  assert.equal(decision.action, 'list');
  assert.equal(decision.reloadList, true);
  assert.equal(decision.reloadProjections, false);
  assert.equal(decision.reloadHistory, false);
  assert.equal(decision.restartConversationFollow, false);
  assert.equal(decision.restartWorkspaceFollow, true);
});

test('foreground resync: duplicate, disposed, in-flight and non-ready ticks never loop', () => {
  assert.deepEqual(
    [planForegroundResync(input({ tick: 3, lastTick: 3 })).consume,
      planForegroundResync(input({ tick: 3, lastTick: 3 })).action],
    [false, 'none'],
  );
  assert.equal(planForegroundResync(input({ disposed: true })).reason, 'disposed');
  assert.equal(planForegroundResync(input({ disposed: true })).action, 'none');
  assert.equal(planForegroundResync(input({ resyncInFlightTick: 4 })).reason, 'in-flight');
  assert.equal(planForegroundResync(input({ resyncInFlightTick: 4 })).action, 'none');
  assert.equal(planForegroundResync(input({ phase: 'probing' })).reason, 'phase-not-ready');
  assert.equal(planForegroundResync(input({ phase: 'probing' })).action, 'none');
});

test('foreground resync: write readbacks in flight are not raced', () => {
  for (const busy of [true]) {
    for (const screen of ['history', 'list']) {
      const decision = planForegroundResync(input({ writeBusy: busy, screen: screen }));
      assert.equal(decision.consume, true);
      assert.equal(decision.action, 'none');
      assert.equal(decision.reason, 'write-busy');
      assert.equal(decision.reloadList, false);
      assert.equal(decision.reloadHistory, false);
      assert.equal(decision.restartWorkspaceFollow, false);
    }
  }
});

test('foreground resync: an empty history id falls through, otherwise no target in check', () => {
  const listFallback = planForegroundResync(input({ historySessionId: '' }));
  assert.equal(listFallback.action, 'list');
  assert.equal(listFallback.reloadHistory, false);

  const none = planForegroundResync(input({
    screen: 'check', historySessionId: '', listLoaded: false, hasSessions: false,
  }));
  assert.equal(none.consume, true);
  assert.equal(none.action, 'none');
  assert.equal(none.reason, 'no-target');
  assert.equal(none.reloadList, false);
  assert.equal(none.reloadHistory, false);
  assert.equal(none.restartConversationFollow, false);
});

test('foreground resync: decision only carries read/re-subscribe flags (no prompt write)', () => {
  const decision = planForegroundResync(input());
  assert.deepEqual(
    Object.keys(decision).sort(),
    [
      'action',
      'consume',
      'reason',
      'reloadHistory',
      'reloadList',
      'reloadProjections',
      'restartConversationFollow',
      'restartWorkspaceFollow',
    ],
  );
  assert.equal(JSON.stringify(decision).includes('prompt'), false);
  assert.equal(JSON.stringify(decision).includes('send'), false);
});
