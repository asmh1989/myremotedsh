/**
 * P1-05 reading anchors (pure TypeScript; ArkTS-compatible; Node-testable).
 *
 * A reading anchor is the first visible conversation row plus how many vp of
 * that row are above the viewport top. ConversationView persists one anchor
 * per session in NativeWorkspacePage and re-applies it with
 * ListScroller.scrollToIndex(..., { extraOffset }) after a reload, an older
 * page prepend, or a viewport/font-size change.
 *
 * Invariants:
 * - An absent anchor means "default entry at the bottom with auto-follow on".
 * - Stored anchors are only created while the reader is NOT following the
 *   bottom; reaching the bottom clears the anchor again.
 * - A missing row key never guesses a message: normal restore falls back to
 *   the bottom. Older-page compensation keeps the reader near the old index
 *   (or leaves the viewport untouched) and never jumps to the bottom.
 */

export interface ReadingAnchor {
  /** Stable ConversationToolGroup row key (derived from ConversationItem.key / seq). */
  readonly key: string;
  /**
   * Vertical vp of that row's top relative to the content-start baseline:
   * positive = the row is clipped above the viewport top, negative = the row
   * starts below it (for example a load-older button sits above it), 0 = level.
   */
  readonly offset: number;
  /** Row index when the anchor was captured; only an older-page compensation hint. */
  readonly index: number;
  /**
   * Optional deep anchor for rows much taller than the viewport (for example
   * one assistant message containing a huge Markdown table). `offset` alone
   * is a vp distance into that row and stops naming the same text after a
   * font-scale reflow. `blockIndex` is the anchored Markdown block (the same
   * order as the message's parseMarkdown blocks) and `blockFraction` is how
   * far into that block the viewport top sits (0..1). -1 means not captured.
   */
  readonly blockIndex: number;
  readonly blockFraction: number;
}

export interface ReadingAnchorStoreEntry {
  readonly sessionId: string;
  readonly anchor: ReadingAnchor;
}

export type ReadingAnchorRestoreKind = 'key' | 'index' | 'bottom' | 'none';

export interface ReadingAnchorRestorePlan {
  readonly kind: ReadingAnchorRestoreKind;
  /** Row index to align, or -1 when kind is none. */
  readonly index: number;
  /** vp to scroll past the start-aligned row (positive = toward the bottom). */
  readonly offset: number;
  /** Whether the reader should resume following new content at the bottom. */
  readonly autoFollow: boolean;
}

export const READING_ANCHOR_MAX_SESSIONS: number = 64;

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

/** Non-finite offsets collapse to 0; signed values keep sub-vp precision. */
export function normalizeReadingAnchorOffset(offset: number): number {
  if (!Number.isFinite(offset)) {
    return 0;
  }
  return Math.round(offset * 100) / 100;
}

/**
 * Returns null for an empty key so a blank row can never become an anchor.
 * blockIndex < 0 (the default) keeps the ordinary row-level anchor only.
 */
export function makeReadingAnchor(
  key: string,
  offset: number,
  index: number,
  blockIndex: number = -1,
  blockFraction: number = 0,
): ReadingAnchor | null {
  if (key.length === 0) {
    return null;
  }
  const safeIndex: number = Number.isFinite(index) && index >= 0 ? Math.floor(index) : -1;
  const safeBlock: number = Number.isFinite(blockIndex) && blockIndex >= 0 ? Math.floor(blockIndex) : -1;
  return {
    key: key,
    offset: normalizeReadingAnchorOffset(offset),
    index: safeIndex,
    blockIndex: safeBlock,
    blockFraction: safeBlock < 0 ? 0 : Math.round(clampNumber(blockFraction, 0, 1) * 10000) / 10000,
  };
}

export function sameReadingAnchor(a: ReadingAnchor | null, b: ReadingAnchor | null): boolean {
  if (a === null || b === null) {
    return a === b;
  }
  return a.key === b.key && a.index === b.index
    && Math.abs(a.offset - b.offset) < 0.05
    && a.blockIndex === b.blockIndex
    && Math.abs(a.blockFraction - b.blockFraction) < 0.001;
}

export function getSessionReadingAnchor(
  store: ReadingAnchorStoreEntry[],
  sessionId: string,
): ReadingAnchor | null {
  if (sessionId.length === 0) {
    return null;
  }
  for (let i = 0; i < store.length; i++) {
    if (store[i].sessionId === sessionId) {
      return store[i].anchor;
    }
  }
  return null;
}

/**
 * Immutable per-session upsert. A null anchor removes the entry (the next
 * open falls back to the bottom); the most recently written session stays
 * last and old entries are evicted beyond READING_ANCHOR_MAX_SESSIONS.
 */
export function setSessionReadingAnchor(
  store: ReadingAnchorStoreEntry[],
  sessionId: string,
  anchor: ReadingAnchor | null,
): ReadingAnchorStoreEntry[] {
  if (sessionId.length === 0) {
    return store;
  }
  const next: ReadingAnchorStoreEntry[] = [];
  for (let i = 0; i < store.length; i++) {
    if (store[i].sessionId !== sessionId) {
      next.push(store[i]);
    }
  }
  if (anchor === null || anchor.key.length === 0) {
    return next;
  }
  next.push({
    sessionId: sessionId,
    anchor: {
      key: anchor.key,
      offset: normalizeReadingAnchorOffset(anchor.offset),
      index: anchor.index,
      blockIndex: anchor.blockIndex,
      blockFraction: anchor.blockFraction,
    },
  });
  while (next.length > READING_ANCHOR_MAX_SESSIONS) {
    next.shift();
  }
  return next;
}

/**
 * Restore on mount. No saved anchor => initial default bottom + auto-follow.
 * A missing key => safe bottom fallback (a removed/replaced row must never
 * throw or leave the list pointing at an unrelated message).
 */
export function planReadingAnchorRestore(
  keys: string[],
  anchor: ReadingAnchor | null,
): ReadingAnchorRestorePlan {
  const count: number = keys.length;
  if (count === 0) {
    return { kind: 'none', index: -1, offset: 0, autoFollow: anchor === null };
  }
  if (anchor === null || anchor.key.length === 0) {
    return { kind: 'bottom', index: count - 1, offset: 0, autoFollow: true };
  }
  const at: number = keys.indexOf(anchor.key);
  if (at < 0) {
    return { kind: 'bottom', index: count - 1, offset: 0, autoFollow: true };
  }
  return {
    kind: 'key',
    index: at,
    offset: normalizeReadingAnchorOffset(anchor.offset),
    autoFollow: false,
  };
}

export type ReadingResumeKind = 'bottom' | 'key' | 'pending';

export interface ReadingResumePlan {
  readonly kind: ReadingResumeKind;
  /** Row index for kind 'key', or the last row for kind 'bottom'; -1 otherwise. */
  readonly index: number;
  /** vp to scroll past the start-aligned row (kind 'key' only). */
  readonly offset: number;
}

/**
 * P1-05 foreground-resync resume (a full history reload while the live
 * ConversationView may still be mounted). The list content is replaced under
 * the same view instance, so the viewport can fall back to its top even though
 * auto-follow / the reader's anchor were intact. Resume from the reading intent
 * that was active before the reload:
 * - auto-follow (the reader was at the bottom) always wins -> bottom. A stale
 *   anchor left while auto-following must never drag the reader upward.
 * - a pinned anchor present in the freshly reloaded window -> that key+offset.
 * - a pinned anchor whose key is not in the (usually newest-only first) window
 *   -> 'pending': the existing bounded pendingAnchor path waits for the widened
 *   follow snapshot and never guesses top or bottom.
 */
export function planReadingResume(
  keys: string[],
  anchor: ReadingAnchor | null,
  autoFollow: boolean,
): ReadingResumePlan {
  if (autoFollow || anchor === null || anchor.key.length === 0) {
    return { kind: 'bottom', index: keys.length - 1, offset: 0 };
  }
  const restore: ReadingAnchorRestorePlan = planReadingAnchorRestore(keys, anchor);
  if (restore.kind === 'key') {
    return { kind: 'key', index: restore.index, offset: restore.offset };
  }
  return { kind: 'pending', index: -1, offset: 0 };
}

/**
 * Re-derive the vp offset of a deep anchor after its row has been laid out
 * again at a different font scale (or after a reload). `blockTopInRow` is the
 * vp distance from the row top to the anchored block's top and `blockHeight`
 * is the block's current measured height. With the block geometry the flat
 * old offset is replaced by "same block + same fraction into that block",
 * which is stable when a huge single-message row reflows far from its top.
 * Returns null when there is no usable deep anchor/geometry (caller keeps the
 * ordinary row-level offset).
 */
export function planReadingBlockOffset(
  anchor: ReadingAnchor,
  blockTopInRow: number,
  blockHeight: number,
  startOffsetVp: number,
): number | null {
  if (anchor.blockIndex < 0 || !Number.isFinite(blockTopInRow)
    || !Number.isFinite(blockHeight) || blockHeight <= 0 || !Number.isFinite(startOffsetVp)) {
    return null;
  }
  const fraction: number = clampNumber(anchor.blockFraction, 0, 1);
  return normalizeReadingAnchorOffset(blockTopInRow + fraction * blockHeight + startOffsetVp);
}

/**
 * Older-page prepend compensation: the same key is now at a larger index.
 * Align it with the saved relative offset and keep auto-follow off. If the
 * key disappeared, shift the old index by the number of inserted rows; if
 * that is impossible, leave the viewport untouched (`none`) - never bottom.
 */
export function planReadingAnchorPrepend(
  previousKeys: string[],
  nextKeys: string[],
  anchor: ReadingAnchor | null,
): ReadingAnchorRestorePlan {
  if (nextKeys.length === 0 || anchor === null || anchor.key.length === 0) {
    return { kind: 'none', index: -1, offset: 0, autoFollow: false };
  }
  const at: number = nextKeys.indexOf(anchor.key);
  if (at >= 0) {
    return {
      kind: 'key',
      index: at,
      offset: normalizeReadingAnchorOffset(anchor.offset),
      autoFollow: false,
    };
  }
  const added: number = nextKeys.length - previousKeys.length;
  if (anchor.index >= 0 && added >= 0) {
    const shifted: number = clampNumber(anchor.index + added, 0, nextKeys.length - 1);
    if (Number.isFinite(shifted)) {
      return {
        kind: 'index',
        index: Math.floor(shifted),
        offset: normalizeReadingAnchorOffset(anchor.offset),
        autoFollow: false,
      };
    }
  }
  return { kind: 'none', index: -1, offset: 0, autoFollow: false };
}
