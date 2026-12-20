/**
 * P1-05 foreground resync decision (pure TypeScript; Node-testable).
 *
 * EntryAbility already publishes two AppStorage values:
 * - appForegroundTick: increments in BOTH onForeground and onBackground
 * - appForeground: true on foreground, false on background
 *
 * NativeWorkspacePage mirrors the tick with @StorageProp + @Watch, reads the
 * boolean from AppStorage, and asks this helper what read-only work to run.
 * The helper has no send/retry operation: foreground recovery only re-reads
 * sessions/projections/history and re-subscribes follow; it never re-sends a
 * prompt and never clears a draft.
 */

export type ForegroundResyncAction = 'none' | 'list' | 'history';

export interface ForegroundResyncInput {
  readonly disposed: boolean;
  readonly foreground: boolean;
  readonly tick: number;
  /** Last tick already consumed by the page (including background ticks). */
  readonly lastTick: number;
  /** NativeWorkspacePage.phase; only a ready page owns resumable reads. */
  readonly phase: string;
  /** check | list | history */
  readonly screen: string;
  readonly historySessionId: string;
  readonly historyLoaded: boolean;
  readonly listLoaded: boolean;
  readonly hasSessions: boolean;
  /** A create/rename/archive/project write readback is in flight. */
  readonly writeBusy: boolean;
  /** convLiveState: off | connecting | live | lost | error */
  readonly conversationLiveState: string;
  /** wsFollowState: off | connecting | ready | error */
  readonly workspaceFollowState: string;
  /** Tick for which a resync was already dispatched, or -1. */
  readonly resyncInFlightTick: number;
}

export interface ForegroundResyncDecision {
  readonly consume: boolean;
  readonly action: ForegroundResyncAction;
  readonly reloadList: boolean;
  readonly reloadProjections: boolean;
  readonly reloadHistory: boolean;
  readonly restartWorkspaceFollow: boolean;
  /** loadHistory() restarts session/follow once the fresh events page lands. */
  readonly restartConversationFollow: boolean;
  readonly reason: string;
}

function decision(
  consume: boolean,
  action: ForegroundResyncAction,
  reason: string,
  reloadList: boolean = false,
  reloadProjections: boolean = false,
  reloadHistory: boolean = false,
  restartWorkspaceFollow: boolean = false,
  restartConversationFollow: boolean = false,
): ForegroundResyncDecision {
  return {
    consume: consume,
    action: action,
    reloadList: reloadList,
    reloadProjections: reloadProjections,
    reloadHistory: reloadHistory,
    restartWorkspaceFollow: restartWorkspaceFollow,
    restartConversationFollow: restartConversationFollow,
    reason: reason,
  };
}

export function planForegroundResync(input: ForegroundResyncInput): ForegroundResyncDecision {
  if (input.tick === input.lastTick) {
    return decision(false, 'none', 'same-tick');
  }
  if (input.disposed) {
    return decision(true, 'none', 'disposed');
  }
  if (!input.foreground) {
    // onBackground also increments the shared tick: consume it without work.
    return decision(true, 'none', 'background');
  }
  if (input.tick === input.resyncInFlightTick) {
    return decision(true, 'none', 'in-flight');
  }
  if (input.phase !== 'ready') {
    return decision(true, 'none', 'phase-not-ready');
  }
  if (input.writeBusy) {
    // A write already has its own readback in flight; do not race it.
    return decision(true, 'none', 'write-busy');
  }
  if (input.screen === 'history' && input.historySessionId.length > 0) {
    return decision(
      true,
      'history',
      'foreground-history',
      true,
      true,
      true,
      input.workspaceFollowState !== 'connecting',
      true,
    );
  }
  if (input.screen === 'list' || input.listLoaded || input.hasSessions) {
    return decision(
      true,
      'list',
      'foreground-list',
      true,
      false,
      false,
      input.workspaceFollowState !== 'connecting',
      false,
    );
  }
  return decision(true, 'none', 'no-target');
}
