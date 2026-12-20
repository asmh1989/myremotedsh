import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  READING_ANCHOR_MAX_SESSIONS,
  getSessionReadingAnchor,
  makeReadingAnchor,
  normalizeReadingAnchorOffset,
  planReadingAnchorPrepend,
  planReadingAnchorRestore,
  planReadingBlockOffset,
  planReadingResume,
  sameReadingAnchor,
  setSessionReadingAnchor,
} from '../../app/entry/src/main/ets/core/protocol/reading-anchor.ts';
import type { ReadingAnchor, ReadingAnchorStoreEntry } from '../../app/entry/src/main/ets/core/protocol/reading-anchor.ts';

const ROW_KEYS: string[] = ['user-1-1', 'assistant-2-2', 'toolgroup-read-3-2-2-0,0,0,0,2', 'assistant-6-3'];

test('reading anchor: no saved anchor opens at the default bottom with auto-follow', () => {
  const plan = planReadingAnchorRestore(ROW_KEYS, null);
  assert.equal(plan.kind, 'bottom');
  assert.equal(plan.index, ROW_KEYS.length - 1);
  assert.equal(plan.offset, 0);
  assert.equal(plan.autoFollow, true);

  const empty = planReadingAnchorRestore([], null);
  assert.equal(empty.kind, 'none');
  assert.equal(empty.index, -1);
  assert.equal(empty.autoFollow, true);
});

test('reading anchor: save and restore first-visible key plus relative offset', () => {
  const anchor = makeReadingAnchor('assistant-2-2', 18.456, 1);
  assert.ok(anchor !== null);
  assert.equal(anchor.key, 'assistant-2-2');
  assert.equal(anchor.offset, 18.46);
  assert.equal(anchor.index, 1);

  // Existing anchors are recalled per session and survive a later save of another session.
  let store: ReadingAnchorStoreEntry[] = [];
  store = setSessionReadingAnchor(store, 'session-A', anchor);
  store = setSessionReadingAnchor(store, 'session-B', makeReadingAnchor('user-1-1', 0, 0));
  assert.deepEqual(getSessionReadingAnchor(store, 'session-A'), anchor);
  assert.equal(getSessionReadingAnchor(store, 'session-B')?.key, 'user-1-1');
  assert.equal(getSessionReadingAnchor(store, 'session-unknown'), null);
  assert.equal(getSessionReadingAnchor(store, ''), null);

  // Overwriting one session leaves the other untouched and does not mutate the input array.
  const before = store;
  const next = setSessionReadingAnchor(store, 'session-A', makeReadingAnchor('assistant-6-3', 4, 3));
  assert.equal(store, before);
  assert.equal(before.length, 2);
  assert.equal(getSessionReadingAnchor(next, 'session-B')?.key, 'user-1-1');
  assert.equal(getSessionReadingAnchor(next, 'session-A')?.key, 'assistant-6-3');

  // A null anchor clears that session only (next open defaults to the bottom).
  const cleared = setSessionReadingAnchor(next, 'session-A', null);
  assert.equal(getSessionReadingAnchor(cleared, 'session-A'), null);
  assert.equal(getSessionReadingAnchor(cleared, 'session-B')?.key, 'user-1-1');
  assert.equal(next.length, 2);
});

test('reading anchor: store is bounded and keeps the most recently written sessions', () => {
  let store: ReadingAnchorStoreEntry[] = [];
  for (let i = 0; i < READING_ANCHOR_MAX_SESSIONS + 5; i++) {
    store = setSessionReadingAnchor(store, 'session-' + i, makeReadingAnchor('row-' + i, i, 0));
  }
  assert.equal(store.length, READING_ANCHOR_MAX_SESSIONS);
  assert.equal(getSessionReadingAnchor(store, 'session-0'), null);
  assert.equal(getSessionReadingAnchor(store, 'session-4'), null);
  assert.equal(getSessionReadingAnchor(store, 'session-5')?.key, 'row-5');
  assert.equal(getSessionReadingAnchor(store, 'session-' + (READING_ANCHOR_MAX_SESSIONS + 4))?.key,
    'row-' + (READING_ANCHOR_MAX_SESSIONS + 4));
});

test('reading anchor: offset normalization keeps a signed vp offset and rejects non-finite values', () => {
  assert.equal(normalizeReadingAnchorOffset(-12), -12);
  assert.equal(normalizeReadingAnchorOffset(0), 0);
  assert.equal(normalizeReadingAnchorOffset(Number.NaN), 0);
  assert.equal(normalizeReadingAnchorOffset(Number.POSITIVE_INFINITY), 0);
  assert.equal(normalizeReadingAnchorOffset(10.129), 10.13);
  assert.equal(makeReadingAnchor('', 10, 0), null);
  assert.equal(makeReadingAnchor('row', 10, -3)?.index, -1);
  assert.equal(makeReadingAnchor('row', 10, 2.9)?.index, 2);
});

test('reading anchor: restore finds the same key at its new index and never forces auto-follow', () => {
  const anchor = makeReadingAnchor('assistant-2-2', 12, 1) as ReadingAnchor;
  const plan = planReadingAnchorRestore(['notice-0-0'].concat(ROW_KEYS), anchor);
  assert.equal(plan.kind, 'key');
  assert.equal(plan.index, 2);
  assert.equal(plan.offset, 12);
  assert.equal(plan.autoFollow, false);

  // A message sitting below a boundary row keeps its signed offset too.
  const below = planReadingAnchorRestore(ROW_KEYS, makeReadingAnchor('assistant-2-2', -18, 1) as ReadingAnchor);
  assert.equal(below.kind, 'key');
  assert.equal(below.offset, -18);

  // Replacing the same key at the same index is also stable.
  const same = planReadingAnchorRestore(ROW_KEYS, anchor);
  assert.equal(same.kind, 'key');
  assert.equal(same.index, 1);
});

test('reading anchor: a deleted or unknown key safely falls back to the bottom', () => {
  const missing = makeReadingAnchor('deleted-row', 20, 2) as ReadingAnchor;
  const plan = planReadingAnchorRestore(ROW_KEYS, missing);
  assert.equal(plan.kind, 'bottom');
  assert.equal(plan.index, ROW_KEYS.length - 1);
  assert.equal(plan.offset, 0);
  assert.equal(plan.autoFollow, true);

  // Empty keys cannot be restored either.
  const blank = planReadingAnchorRestore(ROW_KEYS, { key: '', offset: 20, index: 0 });
  assert.equal(blank.kind, 'bottom');
  assert.equal(blank.autoFollow, true);
});

test('reading anchor: older-page prepend keeps the old first-visible row and offset', () => {
  const previous = ['m3-3', 'm4-4', 'm5-5'];
  const next = ['m0-0', 'm1-1', 'm2-2', 'm3-3', 'm4-4', 'm5-5'];
  const anchor = makeReadingAnchor('m4-4', 14.5, 1) as ReadingAnchor;
  const plan = planReadingAnchorPrepend(previous, next, anchor);
  assert.equal(plan.kind, 'key');
  assert.equal(plan.index, 4);
  assert.equal(plan.offset, 14.5);
  assert.equal(plan.autoFollow, false);

  // No rows may be skipped that would move the reader to the top or bottom.
  const shifted = planReadingAnchorPrepend(previous, next, makeReadingAnchor('m3-3', 3, 0) as ReadingAnchor);
  assert.equal(shifted.kind, 'key');
  assert.equal(shifted.index, 3);
});

test('reading anchor: prepend with a vanished key shifts the old index and never jumps to bottom', () => {
  const previous = ['m3-3', 'm4-4', 'm5-5'];
  const next = ['m0-0', 'm1-1', 'm2-2', 'm3-3', 'm5-5'];
  const anchor = makeReadingAnchor('m4-4', 9, 1) as ReadingAnchor;
  const plan = planReadingAnchorPrepend(previous, next, anchor);
  assert.equal(plan.kind, 'index');
  assert.equal(plan.index, 3); // 1 + (5 - 3)
  assert.equal(plan.offset, 9);
  assert.equal(plan.autoFollow, false);

  // Out-of-range index is clamped into the new list; it is still not a bottom plan.
  const clamped = planReadingAnchorPrepend(['a'], ['x', 'y'], makeReadingAnchor('gone', 0, 99) as ReadingAnchor);
  assert.equal(clamped.kind, 'index');
  assert.equal(clamped.index, 1);
  assert.notEqual(clamped.kind, 'bottom');

  // No anchor / no next rows => no scroll instruction at all (stay put).
  assert.equal(planReadingAnchorPrepend(previous, next, null).kind, 'none');
  assert.equal(planReadingAnchorPrepend(previous, [], anchor).kind, 'none');
});

test('reading anchor equality ignores sub-hundredth jitter but notices key/index changes', () => {
  const a = makeReadingAnchor('row', 10, 2);
  const b = makeReadingAnchor('row', 10.01, 2);
  const c = makeReadingAnchor('row', 10, 3);
  assert.equal(sameReadingAnchor(a, b), true);
  assert.equal(sameReadingAnchor(a, c), false);
  assert.equal(sameReadingAnchor(null, null), true);
  assert.equal(sameReadingAnchor(a, null), false);
});

test('reading anchor: foreground reload keeps auto-follow at the bottom even with a stale anchor', () => {
  const stale = makeReadingAnchor(ROW_KEYS[0], 0, 0) as ReadingAnchor;
  const bottom = planReadingResume(ROW_KEYS, stale, true);
  assert.equal(bottom.kind, 'bottom');
  assert.equal(bottom.index, ROW_KEYS.length - 1);
  assert.equal(bottom.offset, 0);

  // No pinned anchor: default bottom is unchanged by the reload.
  assert.equal(planReadingResume(ROW_KEYS, null, false).kind, 'bottom');
  assert.equal(planReadingResume(ROW_KEYS, null, true).kind, 'bottom');
});

test('reading anchor: foreground reload restores a pinned anchor present in the reloaded window', () => {
  const anchor = makeReadingAnchor('assistant-2-2', 18.456, 1) as ReadingAnchor;
  const plan = planReadingResume(ROW_KEYS, anchor, false);
  assert.equal(plan.kind, 'key');
  assert.equal(plan.index, 1);
  assert.equal(plan.offset, 18.46);

  // Even if the anchor is present, auto-follow at the bottom wins.
  assert.equal(planReadingResume(ROW_KEYS, anchor, true).kind, 'bottom');
});

test('reading anchor: foreground reload missing key becomes pending, never top or bottom', () => {
  // First page after reload may only hold the newest rows; the anchored row is
  // older and arrives with the widened follow snapshot.
  const anchor = makeReadingAnchor('assistant-2-2', 18, 1) as ReadingAnchor;
  const newestOnly = ['assistant-6-3', 'assistant-7-4'];
  const pending = planReadingResume(newestOnly, anchor, false);
  assert.equal(pending.kind, 'pending');
  assert.equal(pending.index, -1);
  assert.equal(pending.offset, 0);
  assert.notEqual(pending.kind, 'bottom');
  assert.notEqual(pending.kind, 'key');

  // Once the follow snapshot widens the window, the same anchor is restored.
  const widened = planReadingResume(ROW_KEYS, anchor, false);
  assert.equal(widened.kind, 'key');
  assert.equal(widened.index, 1);
  assert.equal(widened.offset, 18);

  // A pinned anchor with no rows at all is pending as well (no bottom guess).
  assert.equal(planReadingResume([], anchor, false).kind, 'pending');
});

test('reading anchor: deep block fields round-trip through the store and equality', () => {
  const deep = makeReadingAnchor('assistant-big', 563.3, 7, 2, 0.13756) as ReadingAnchor;
  assert.equal(deep.blockIndex, 2);
  assert.equal(deep.blockFraction, 0.1376);

  const shallow = makeReadingAnchor('assistant-2-2', 12, 1) as ReadingAnchor;
  assert.equal(shallow.blockIndex, -1);
  assert.equal(shallow.blockFraction, 0);

  // The fraction is clamped and a negative block index clears the deep part.
  assert.equal((makeReadingAnchor('k', 0, 0, 0, 2) as ReadingAnchor).blockFraction, 1);
  const cleared = makeReadingAnchor('k', 0, 0, -3, 0.5) as ReadingAnchor;
  assert.equal(cleared.blockIndex, -1);
  assert.equal(cleared.blockFraction, 0);

  const store: ReadingAnchorStoreEntry[] = setSessionReadingAnchor([], 'session-big', deep);
  const stored = getSessionReadingAnchor(store, 'session-big') as ReadingAnchor;
  assert.equal(stored.blockIndex, 2);
  assert.equal(stored.blockFraction, 0.1376);
  assert.equal(sameReadingAnchor(deep, stored), true);
  assert.equal(sameReadingAnchor(deep, makeReadingAnchor('assistant-big', 563.3, 7, 2, 0.2)), false);
  assert.equal(sameReadingAnchor(deep, makeReadingAnchor('assistant-big', 563.3, 7, 3, 0.1376)), false);
});

test('reading anchor: block geometry re-derives the offset after a font reflow (old vp distance would name an earlier block)', () => {
  // Scale 1.0: the anchor was 563.3vp into one huge assistant row, inside its
  // third Markdown block (a table): block top 420vp in the row, height 1001vp.
  const anchor = makeReadingAnchor('assistant-big', 563.3, 7, 2, 0.137) as ReadingAnchor;
  const before = planReadingBlockOffset(anchor, 420, 1001, 6) as number;
  assert.ok(before !== null);
  assert.ok(Math.abs(before - (420 + 0.137 * 1001 + 6)) < 0.01);

  // Scale 1.45: that block now starts at 569.3vp in the row and is 1208vp
  // high. Reusing the old 563.3vp offset would put the viewport in the code
  // block above (the device's a0 land); re-deriving from the block band keeps
  // the same fraction inside the same table block.
  const after = planReadingBlockOffset(anchor, 569.3, 1208, 6) as number;
  assert.ok(after !== null);
  assert.ok(Math.abs(after - (569.3 + 0.137 * 1208 + 6)) < 0.01);
  assert.ok(after > anchor.offset + 100);
  assert.ok(Math.abs((after - 6 - 569.3) / 1208 - 0.137) < 0.0001);

  // No usable geometry or no deep part: caller keeps the ordinary offset.
  assert.equal(planReadingBlockOffset(anchor, 569.3, 0, 6), null);
  assert.equal(planReadingBlockOffset(anchor, Number.NaN, 1208, 6), null);
  assert.equal(planReadingBlockOffset(anchor, 569.3, 1208, Number.NaN), null);
  const shallow = makeReadingAnchor('assistant-2-2', 12, 1) as ReadingAnchor;
  assert.equal(planReadingBlockOffset(shallow, 420, 1001, 6), null);
});
