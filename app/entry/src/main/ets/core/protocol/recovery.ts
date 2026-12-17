/**
 * P0-07 recovery primitives (pure TypeScript; Node-testable).
 *
 * Design choices (see docs/native-acceptance.md P0-07 / verification-plan §5):
 * - Backoff caps: 1, 2, 4, 8, 15, 30 s (attempt index 0..5+; 30 s repeats).
 *   Each delay is `cap * (1 - 0.2 * random)` → jitter only shortens the wait,
 *   so a delay never exceeds its 1/2/4/8/15/30 s cap (80–100 % of the cap).
 * - GenerationGate: every socket/resubscribe starts a new epoch. A frame
 *   delivered with an older epoch is rejected BEFORE any reducer can apply it.
 * - diffSequences: reconcile the pre-disconnect cursor with a fresh snapshot
 *   (and a session/events readback), computing added/missing/duplicate/lost.
 */

export const RECOVERY_BACKOFF_BASE_MS: number[] = [1000, 2000, 4000, 8000, 15000, 30000];
export const RECOVERY_BACKOFF_JITTER: number = 0.2;

/** Cap for a zero-based reconnect attempt (>= 5 stays at 30 s). */
export function backoffBaseMs(attempt: number): number {
  const index: number = attempt < 0 ? 0
    : (attempt >= RECOVERY_BACKOFF_BASE_MS.length ? RECOVERY_BACKOFF_BASE_MS.length - 1 : attempt);
  return RECOVERY_BACKOFF_BASE_MS[index];
}

/** Delay = cap * (1 - 0.2 * random[0..1]); 80–100 % of the cap, never above it. */
export function backoffDelayMs(attempt: number, randomValue: number): number {
  let r: number = randomValue;
  if (!(r >= 0)) {
    r = 0;
  }
  if (r > 1) {
    r = 1;
  }
  return Math.round(backoffBaseMs(attempt) * (1 - RECOVERY_BACKOFF_JITTER * r));
}

/** Human-readable cap label for an attempt. */
export function backoffCapLabel(attempt: number): string {
  return (backoffBaseMs(attempt) / 1000) + 's';
}

/** One scheduled reconnect attempt as recorded by the page. */
export interface RetryTick {
  attempt: number;      // zero-based
  delayMs: number;
  scheduledAt: number;  // epoch ms
  firedAt: number;      // epoch ms (0 when not yet fired)
}

/** Verify recorded ticks against the cap/jitter rule. */
export interface RetryTickCheck {
  attempt: number;
  delayMs: number;
  capMs: number;
  withinCap: boolean;
  withinJitterBand: boolean;
  waitedMs: number;
  ok: boolean;
}

export function checkRetryTicks(ticks: RetryTick[]): RetryTickCheck[] {
  const out: RetryTickCheck[] = [];
  for (let i = 0; i < ticks.length; i++) {
    const t: RetryTick = ticks[i];
    const cap: number = backoffBaseMs(t.attempt);
    const withinCap: boolean = t.delayMs <= cap;
    const withinJitterBand: boolean = t.delayMs >= Math.floor(cap * (1 - RECOVERY_BACKOFF_JITTER)) && t.delayMs > 0;
    const waited: number = t.firedAt > 0 ? t.firedAt - t.scheduledAt : -1;
    const ok: boolean = withinCap && withinJitterBand && (t.firedAt === 0 || waited >= t.delayMs - 5);
    out.push({
      attempt: t.attempt, delayMs: t.delayMs, capMs: cap,
      withinCap: withinCap, withinJitterBand: withinJitterBand,
      waitedMs: waited, ok: ok,
    });
  }
  return out;
}

/** Monotonic epoch gate: only frames tagged with the current generation pass. */
export class GenerationGate {
  private current: number = 0;
  private droppedOld: number = 0;
  private accepted: number = 0;

  currentEpoch(): number {
    return this.current;
  }

  /** Start a new socket / resubscribe / forced reconcile. */
  next(): number {
    this.current += 1;
    return this.current;
  }

  isCurrent(epoch: number): boolean {
    return epoch === this.current;
  }

  /** Returns true only for the current epoch; stale frames bump droppedOld. */
  accept(epoch: number): boolean {
    if (epoch === this.current) {
      this.accepted += 1;
      return true;
    }
    this.droppedOld += 1;
    return false;
  }

  dropped(): number {
    return this.droppedOld;
  }

  acceptedCount(): number {
    return this.accepted;
  }
}

/** REC-04 attribution helper: a frame/summary may only be applied to its own session. */
export function belongsToSession(frameSessionId: string, activeSessionId: string, epoch: number, currentEpoch: number): boolean {
  return frameSessionId.length > 0 && frameSessionId === activeSessionId && epoch === currentEpoch;
}

export interface SequenceDiff {
  beforeCursor: number;
  afterCursor: number;
  beforeCount: number;
  afterCount: number;
  expectedAdded: number;
  added: number;
  missing: number[];
  duplicate: number[];
  lost: number;
  contiguousFromZero: boolean;
  cursorMatchesLast: boolean;
  ok: boolean;
}

/**
 * Compare the sequences present before a disconnect with a fresh snapshot
 * (or full session/events readback) after reconnect. `before` and `after`
 * are sorted seq arrays; beforeCursor is the cursor already acknowledged
 * before the disconnection and afterCursor the recovered baseline cursor.
 */
export function diffSequences(before: number[], after: number[], beforeCursor: number, afterCursor: number): SequenceDiff {
  const beforeSet: Set<number> = new Set<number>();
  for (let i = 0; i < before.length; i++) {
    beforeSet.add(before[i]);
  }
  const afterSet: Set<number> = new Set<number>();
  const duplicate: number[] = [];
  for (let i = 0; i < after.length; i++) {
    if (afterSet.has(after[i])) {
      duplicate.push(after[i]);
    }
    afterSet.add(after[i]);
  }
  const missing: number[] = [];
  let added: number = 0;
  for (let i = 0; i < after.length; i++) {
    if (after[i] > beforeCursor) {
      added += 1;
    }
  }
  for (let seq = beforeCursor + 1; seq <= afterCursor; seq++) {
    if (!afterSet.has(seq)) {
      missing.push(seq);
    }
  }
  const expectedAdded: number = Math.max(0, afterCursor - beforeCursor);
  let contiguous: boolean = true;
  for (let i = 0; i < after.length; i++) {
    if (after[i] !== i) {
      contiguous = false;
      break;
    }
  }
  const cursorMatchesLast: boolean = after.length === 0 ? afterCursor === -1 : after[after.length - 1] === afterCursor;
  const lost: number = Math.max(0, expectedAdded - added);
  return {
    beforeCursor: beforeCursor, afterCursor: afterCursor,
    beforeCount: before.length, afterCount: after.length,
    expectedAdded: expectedAdded, added: added, missing: missing, duplicate: duplicate,
    lost: lost, contiguousFromZero: contiguous, cursorMatchesLast: cursorMatchesLast,
    ok: duplicate.length === 0 && missing.length === 0 && lost === 0 && contiguous && cursorMatchesLast,
  };
}

/** Count duplicate values in an array (used for per-rpcId / content duplicate checks). */
export function duplicateValues(values: string[]): string[] {
  const seen: Set<string> = new Set<string>();
  const dups: string[] = [];
  for (let i = 0; i < values.length; i++) {
    if (seen.has(values[i])) {
      if (dups.indexOf(values[i]) < 0) {
        dups.push(values[i]);
      }
    } else {
      seen.add(values[i]);
    }
  }
  return dups;
}
