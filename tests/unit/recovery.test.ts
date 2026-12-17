import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GenerationGate,
  RECOVERY_BACKOFF_BASE_MS,
  backoffBaseMs,
  backoffCapLabel,
  backoffDelayMs,
  belongsToSession,
  checkRetryTicks,
  diffSequences,
  duplicateValues,
} from '../../app/entry/src/main/ets/core/protocol/recovery.ts';

test('recovery backoff caps: 1/2/4/8/15/30s then 30s; jitter only shortens within 80–100%', () => {
  assert.deepEqual(RECOVERY_BACKOFF_BASE_MS, [1000, 2000, 4000, 8000, 15000, 30000]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 12].map((n) => backoffBaseMs(n)), [1000, 2000, 4000, 8000, 15000, 30000, 30000, 30000]);
  for (let attempt = 0; attempt <= 8; attempt++) {
    const cap = backoffBaseMs(attempt);
    for (const r of [0, 0.25, 0.5, 0.75, 1]) {
      const d = backoffDelayMs(attempt, r);
      assert.ok(d <= cap, `attempt ${attempt} r=${r} delay ${d} must not exceed cap ${cap}`);
      assert.ok(d >= Math.floor(cap * 0.8), `attempt ${attempt} r=${r} delay ${d} must be >= 80% of cap ${cap}`);
    }
    assert.equal(backoffDelayMs(attempt, 0), cap);
    assert.equal(backoffDelayMs(attempt, 1), Math.round(cap * 0.8));
  }
  assert.equal(backoffCapLabel(0), '1s');
  assert.equal(backoffCapLabel(5), '30s');
  // clamped random values
  assert.equal(backoffDelayMs(0, -5), 1000);
  assert.equal(backoffDelayMs(0, 99), 800);
});

test('recovery retry tick checker accepts a full 1/2/4/8/15/30s sequence and flags violations', () => {
  const ticks = [
    { attempt: 0, delayMs: 900, scheduledAt: 10000, firedAt: 10910 },
    { attempt: 1, delayMs: 1700, scheduledAt: 10910, firedAt: 12620 },
    { attempt: 2, delayMs: 3500, scheduledAt: 12620, firedAt: 16130 },
    { attempt: 3, delayMs: 7000, scheduledAt: 16130, firedAt: 23140 },
    { attempt: 4, delayMs: 13000, scheduledAt: 23140, firedAt: 36150 },
    { attempt: 5, delayMs: 28000, scheduledAt: 36150, firedAt: 64160 },
    { attempt: 6, delayMs: 25000, scheduledAt: 64160, firedAt: 89170 },
  ];
  const checks = checkRetryTicks(ticks);
  assert.equal(checks.length, 7);
  assert.ok(checks.every((c) => c.ok), JSON.stringify(checks));
  assert.deepEqual(checks.map((c) => c.capMs), [1000, 2000, 4000, 8000, 15000, 30000, 30000]);
  assert.ok(checks.every((c) => c.withinCap && c.withinJitterBand));
  // over cap and too-short delays are flagged
  const bad = checkRetryTicks([
    { attempt: 0, delayMs: 1500, scheduledAt: 0, firedAt: 1500 }, // > 1s cap
    { attempt: 2, delayMs: 100, scheduledAt: 0, firedAt: 100 }, // < 80% of 4s
    { attempt: 1, delayMs: 2000, scheduledAt: 1000, firedAt: 2500 }, // fired 500ms early
  ]);
  assert.equal(bad[0].ok, false);
  assert.equal(bad[0].withinCap, false);
  assert.equal(bad[1].ok, false);
  assert.equal(bad[1].withinJitterBand, false);
  assert.equal(bad[2].ok, false);
  assert.equal(bad[2].waitedMs, 1500);
});

test('GenerationGate: new epoch rejects stale frames before any reducer and counts drops', () => {
  const gate = new GenerationGate();
  assert.equal(gate.currentEpoch(), 0);
  const e1 = gate.next();
  assert.equal(e1, 1);
  assert.equal(gate.accept(e1), true);
  assert.equal(gate.accept(e1), true);
  const e2 = gate.next();
  assert.equal(e2, 2);
  assert.equal(gate.isCurrent(e1), false);
  assert.equal(gate.isCurrent(e2), true);
  // delayed old-generation frame arrives after reconnect → rejected
  assert.equal(gate.accept(e1), false);
  assert.equal(gate.dropped(), 1);
  assert.equal(gate.acceptedCount(), 2);
  assert.equal(gate.accept(e2), true);
  assert.equal(gate.acceptedCount(), 3);
  assert.equal(gate.accept(e1), false);
  assert.equal(gate.accept(0), false);
  assert.equal(gate.dropped(), 3);
  assert.equal(gate.currentEpoch(), 2);
});

test('REC-04 attribution: only frames for the active session and current epoch pass', () => {
  assert.equal(belongsToSession('session-a', 'session-a', 2, 2), true);
  assert.equal(belongsToSession('session-a', 'session-b', 2, 2), false);
  assert.equal(belongsToSession('session-a', 'session-a', 1, 2), false);
  assert.equal(belongsToSession('', 'session-a', 2, 2), false);
});

test('diffSequences: reconnect snapshot adds all missing events, no duplicates/loss', () => {
  const before = Array.from({ length: 20 }, (_, i) => i); // cursor 19
  const after = Array.from({ length: 28 }, (_, i) => i); // cursor 27
  const d = diffSequences(before, after, 19, 27);
  assert.equal(d.expectedAdded, 8);
  assert.equal(d.added, 8);
  assert.deepEqual(d.missing, []);
  assert.deepEqual(d.duplicate, []);
  assert.equal(d.lost, 0);
  assert.equal(d.contiguousFromZero, true);
  assert.equal(d.cursorMatchesLast, true);
  assert.equal(d.ok, true);
  // empty → first snapshot (cursor 2, records [0,1,2])
  const d0 = diffSequences([], [0, 1, 2], -1, 2);
  assert.equal(d0.expectedAdded, 3);
  assert.equal(d0.added, 3);
  assert.equal(d0.ok, true);
});

test('diffSequences: detects missing seq, duplicate seq, cursor mismatch and loss', () => {
  const before = [0, 1, 2, 3, 4]; // cursor 4
  const after = [0, 1, 2, 4, 4, 5]; // delta seq 5 present, seq 6 missing, seq 4 duplicated
  const d = diffSequences(before, after, 4, 6);
  assert.deepEqual(d.missing, [6]); // only the post-disconnect delta (5..6) is checked here
  assert.deepEqual(d.duplicate, [4]);
  assert.equal(d.added, 1); // only seq 5 is > beforeCursor (seq 4 is duplicated but not "added")
  assert.equal(d.expectedAdded, 2);
  assert.equal(d.lost, 1); // one of delta 5..6 is missing
  assert.equal(d.contiguousFromZero, false);
  assert.equal(d.cursorMatchesLast, false);
  assert.equal(d.ok, false);
  assert.deepEqual(duplicateValues(['a', 'b', 'a', 'c', 'b', 'a']), ['a', 'b']);
  assert.deepEqual(duplicateValues(['a', 'b', 'c']), []);
});
