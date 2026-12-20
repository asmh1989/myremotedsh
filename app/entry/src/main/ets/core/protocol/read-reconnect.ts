/**
 * P2-06 T4: pure read-channel auto-reconnect state machine and readback plan.
 *
 * NativeWorkspacePage owns the timers and the `$events` mux; this module owns
 * the policy so it can be tested without ArkUI:
 *  - a lost read channel (not auth-expired, not a permanent gateway refusal)
 *    schedules ONE retry timer using the existing recovery backoff
 *    (1/2/4/8/15/30 s, downward jitter only, never above the cap);
 *  - only one timer / one attempt may exist at a time;
 *  - every schedule gets a generation epoch; a timer or callback from an old
 *    epoch is rejected;
 *  - coming back to the foreground cancels the remaining wait and retries now;
 *  - a successful channel (`ready`) resets backoff and asks the page to read
 *    back sessions / workspace follow / history / projections (read-only);
 *  - auth-expired, permanent gateway refusal, explicit stop and page dispose
 *    stop the loop (no automatic retry, no automatic write replay).
 *
 * Nothing here sends prompts, cancels, mutates a history window or touches
 * drafts/composer state.
 */

import { GenerationGate, backoffDelayMs } from './recovery.ts';

export type ReadReconnectPhase = 'idle' | 'waiting' | 'connecting' | 'recovered' | 'stopped';

export interface ReadReconnectSnapshot {
  readonly phase: ReadReconnectPhase;
  /** 1-based attempt number currently waiting/in flight; 0 otherwise. */
  readonly attempt: number;
  /** Remaining backoff for a waiting timer (0 when connecting/idle). */
  readonly delayMs: number;
  readonly epoch: number;
}

export interface ReadReconnectSchedule {
  readonly token: number;
  /** 1-based attempt number shown to the user. */
  readonly attempt: number;
  readonly delayMs: number;
}

/** How long the transient "recovered" banner stays before it hides itself. */
export const READ_RECOVERED_VISIBLE_MS: number = 4000;

/**
 * `$events` gateway error codes that are permanent for this login and must not
 * be retried automatically (they are 4xx-style refusals, not a network loss).
 * Everything else (including peer-disposed / unknown transport errors) may be
 * retried with the bounded backoff.
 */
export function isRetryableRemoteEventsErrorCode(code: string): boolean {
  return code !== 'gateway/interactions-forbidden'
    && code !== 'gateway/service-unavailable'
    && code !== 'gateway/arguments-invalid';
}

/** Chinese status text for the page's reconnect banner; '' means hidden. */
export function readReconnectLabel(phase: string, attempt: number, delayMs: number): string {
  if (phase === 'waiting') {
    const seconds: number = Math.max(1, Math.ceil(delayMs / 1000));
    return `交互通道已断开，约 ${seconds} 秒后自动重试（第 ${attempt} 次）`;
  }
  if (phase === 'connecting') {
    return `正在重连交互通道…（第 ${attempt} 次）`;
  }
  if (phase === 'recovered') {
    return '交互通道已恢复，已自动重新读取会话与项目列表';
  }
  return '';
}

/**
 * One read-channel lifetime. The page calls:
 *   reset() at initial connect, onLost() when a channel failure arrives,
 *   fire(timerToken) when the timer runs, retryNow() on foreground,
 *   onSuccess() on `ready`, stop() on auth/leave/dispose, manualAttempt() for
 *   the explicit "重连交互通道" button.
 */
export class ReadReconnectMachine {
  private phase: ReadReconnectPhase = 'idle';
  /** Number of attempts already scheduled/started in this outage. */
  private attempts: number = 0;
  private currentAttempt: number = 0;
  private delayMs: number = 0;
  private timerArmed: boolean = false;
  private inFlight: boolean = false;
  private readonly gate: GenerationGate = new GenerationGate();

  snapshot(): ReadReconnectSnapshot {
    return {
      phase: this.phase,
      attempt: this.currentAttempt,
      delayMs: this.delayMs,
      epoch: this.gate.currentEpoch(),
    };
  }

  /** New channel lifetime (initial connect after the probe is ready). */
  reset(): void {
    this.gate.next();
    this.phase = 'idle';
    this.attempts = 0;
    this.currentAttempt = 0;
    this.delayMs = 0;
    this.timerArmed = false;
    this.inFlight = false;
  }

  /**
   * Explicit manual attempt from the UI. Cancels a waiting timer and runs the
   * next attempt now (it replaces the pending wait when there was one, or
   * starts the chain at attempt 1 from idle/stopped). Returns its epoch.
   */
  manualAttempt(): number {
    this.timerArmed = false;
    this.inFlight = true;
    if (this.currentAttempt === 0) {
      this.attempts += 1;
      this.currentAttempt = this.attempts;
    }
    this.delayMs = 0;
    this.phase = 'connecting';
    return this.gate.next();
  }

  /**
   * Read channel lost. `eligible=false` stops auto recovery (auth-expired /
   * permanent refusal). Otherwise schedules ONE backoff timer; when a timer is
   * already armed (or an attempt is already in flight) no second timer is
   * created and null is returned.
   */
  onLost(eligible: boolean, randomValue: number): ReadReconnectSchedule | null {
    this.inFlight = false;
    if (!eligible) {
      this.stop();
      return null;
    }
    if (this.timerArmed) {
      // A retry is already pending: never bump the attempt or create a second timer.
      return null;
    }
    const delayMs: number = backoffDelayMs(this.attempts, randomValue);
    this.attempts += 1;
    this.currentAttempt = this.attempts;
    this.delayMs = delayMs;
    this.timerArmed = true;
    this.phase = 'waiting';
    const token: number = this.gate.next();
    return { token: token, attempt: this.currentAttempt, delayMs: delayMs };
  }

  /**
   * Timer callback: returns the attempt epoch when the token is still the live
   * waiter, else 0 (stale timer from a cancelled/superseded schedule).
   */
  fire(token: number): number {
    if (!this.timerArmed || token <= 0 || token !== this.gate.currentEpoch()) {
      return 0;
    }
    this.timerArmed = false;
    this.inFlight = true;
    this.delayMs = 0;
    this.phase = 'connecting';
    return token;
  }

  /**
   * Foreground fast retry: cancel the remaining backoff and run now. Returns
   * the new attempt epoch, or 0 when there is no pending wait (an attempt is
   * already in flight / nothing to retry / not eligible).
   */
  retryNow(eligible: boolean): number {
    if (!eligible) {
      this.stop();
      return 0;
    }
    if (!this.timerArmed || this.phase !== 'waiting') {
      return 0;
    }
    this.timerArmed = false;
    this.inFlight = true;
    this.delayMs = 0;
    this.phase = 'connecting';
    return this.gate.next();
  }

  /**
   * The `$events` channel reached `ready`. Returns true when this ends a
   * waiting/connecting recovery (the page must read back state and show the
   * "recovered" banner). A first/healthy ready leaves the phase idle.
   */
  onSuccess(): boolean {
    const recovered: boolean = this.phase === 'waiting' || this.phase === 'connecting';
    this.timerArmed = false;
    this.inFlight = false;
    this.attempts = 0;
    this.currentAttempt = 0;
    this.delayMs = 0;
    this.phase = recovered ? 'recovered' : 'idle';
    this.gate.next();
    return recovered;
  }

  /** The transient "recovered" banner timed out. */
  dismissRecovered(): void {
    if (this.phase === 'recovered') {
      this.phase = 'idle';
      this.gate.next();
    }
  }

  /** Stop the loop (auth-expired/forbidden, leave, dispose, permanent error). */
  stop(): void {
    this.timerArmed = false;
    this.inFlight = false;
    this.attempts = 0;
    this.currentAttempt = 0;
    this.delayMs = 0;
    this.phase = 'stopped';
    this.gate.next();
  }
}

export interface ReadLinkWriteGuardInput {
  readonly disposed: boolean;
  /** NativeWorkspacePage.phase: only a ready page may write. */
  readonly phase: string;
  /** ReadReconnectMachine phase. */
  readonly readReconnectPhase: string;
}

/**
 * P2-06 T4 write freeze. While the read channel is lost/reconnecting, writes
 * that depend on live state (prompt send, stop, queue edits, model/preset,
 * create/rename/archive/workspace admin) must be refused at their entry point,
 * not merely hidden. Recovered/idle/stopped (non-reconnect) states do not
 * freeze; a non-ready page is always frozen.
 */
export function isReadLinkWriteFrozen(input: ReadLinkWriteGuardInput): boolean {
  if (input.disposed || input.phase !== 'ready') {
    return true;
  }
  return input.readReconnectPhase === 'waiting' || input.readReconnectPhase === 'connecting';
}

export interface ReadRecoveryReadbackInput {
  readonly phase: string;
  /** check | list | history */
  readonly screen: string;
  readonly historySessionId: string;
  /** wsFollowState: off | connecting | ready | error */
  readonly workspaceFollowState: string;
}

export interface ReadRecoveryReadbackPlan {
  readonly reloadList: boolean;
  readonly restartWorkspaceFollow: boolean;
  readonly reloadHistory: boolean;
  readonly reloadProjections: boolean;
}

/**
 * Read-only reconciliation after the `$events` channel recovers. It never
 * clears drafts/composer pending state or sends a write. Starting the
 * workspace follow is skipped while an existing follow is still connecting
 * (same rule as the foreground resync), so a recovery never doubles a WS.
 */
export function planReadRecoveryReadback(input: ReadRecoveryReadbackInput): ReadRecoveryReadbackPlan {
  if (input.phase !== 'ready') {
    return { reloadList: false, restartWorkspaceFollow: false, reloadHistory: false, reloadProjections: false };
  }
  const onHistory: boolean = input.screen === 'history' && input.historySessionId.length > 0;
  return {
    reloadList: input.screen === 'list' || onHistory,
    restartWorkspaceFollow: input.workspaceFollowState !== 'connecting',
    reloadHistory: onHistory,
    reloadProjections: onHistory,
  };
}
