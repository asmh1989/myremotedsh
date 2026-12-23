/**
 * Pure planner for long-press drag reordering of Host projects.
 *
 * The sidebar drag gesture asks "put `from` into the slot currently occupied by
 * `target`" (drop-on-item = take the target's slot; the other projects close
 * the gap). The Host write is the same durable mutation used by the existing
 * up/down actions: one `workspace/insertBefore` with the id that follows the
 * moved project in the NEW order as `beforeWorkspaceId`; when the project lands
 * last the anchor is omitted (append).
 *
 * No RPC, UI state or optimistic mutation lives here. `expectedOrder` is the
 * complete resulting order and is what the fresh `workspace/follow` baseline is
 * verified against (`classifyWorkspaceReadback` with op `'reorder'`).
 *
 * Gesture wiring (see the task message for the full ArkUI skeleton):
 *  - long-press ~450ms on the project title Row enters drag state (no write);
 *  - pan updates resolve the Host project group under the pointer (window-vp)
 *    and call `planWorkspaceReorder(items, fromId, targetId)`;
 *  - release sends `plan.args` once through the existing project-admin write +
 *    readback pipeline; cancel / drop-on-self / no target writes nothing.
 */
import type { WorkspaceProjectSummary } from '../sessions/session-archive';
import { buildWorkspaceInsertBeforeArgs } from './workspace-admin.ts';
import type { WorkspaceInsertBeforeArgs } from './workspace-admin.ts';

export interface WorkspaceReorderPlan {
  /** Exactly one `workspace/insertBefore` request payload. */
  readonly args: WorkspaceInsertBeforeArgs;
  /** Complete project id order after the move (same length as `items`). */
  readonly expectedOrder: string[];
  /** Anchor id (the id right after the moved project), or '' when appending. */
  readonly beforeWorkspaceId: string;
  /** Current index of the moved project. */
  readonly fromIndex: number;
  /** Target slot index; equals the moved project's index in `expectedOrder`. */
  readonly toIndex: number;
}

/**
 * One measured project-group band in the sidebar (window-global vp, top edge +
 * height). The caller records it from the group Column's layout; scrolling
 * must refresh it (see the gesture notes).
 */
export interface WorkspaceReorderSlot {
  readonly workspaceId: string;
  readonly top: number;
  readonly height: number;
}

/**
 * Every project id must be a non-empty unique string: a plan over duplicate ids
 * cannot be read back unambiguously and is rejected as a malformed list.
 */
function uniqueWorkspaceIds(items: readonly WorkspaceProjectSummary[]): string[] | null {
  const ids: string[] = [];
  const seen: Set<string> = new Set();
  for (let i = 0; i < items.length; i++) {
    const id: string = items[i].workspaceId;
    if (typeof id !== 'string' || id.length === 0 || seen.has(id)) {
      return null;
    }
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/**
 * Plan a move of `fromWorkspaceId` into the slot at `targetIndex`.
 *
 * `targetIndex` is an index in the CURRENT (pre-move) item order, so for
 * [A,B,C,D]: from=A to index 2 yields [B,C,A,D] (A takes C's current slot),
 * and from=D to index 1 yields [A,D,B,C] (D takes B's current slot).
 * A missing/empty/duplicate source, a malformed list, a non-integer or
 * out-of-range target index, and an in-place move (targetIndex === fromIndex)
 * all return null. Inputs are never mutated; the returned arrays are fresh.
 */
export function planWorkspaceReorderToIndex(
  items: readonly WorkspaceProjectSummary[],
  fromWorkspaceId: string,
  targetIndex: number,
): WorkspaceReorderPlan | null {
  const ids: string[] | null = uniqueWorkspaceIds(items);
  if (ids === null) {
    return null;
  }
  if (typeof fromWorkspaceId !== 'string' || fromWorkspaceId.length === 0) {
    return null;
  }
  const fromIndex: number = ids.indexOf(fromWorkspaceId);
  if (fromIndex < 0) {
    return null;
  }
  if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex >= ids.length) {
    return null;
  }
  if (targetIndex === fromIndex) {
    return null;
  }
  const without: string[] = [];
  for (let i = 0; i < ids.length; i++) {
    if (i !== fromIndex) {
      without.push(ids[i]);
    }
  }
  const expectedOrder: string[] = [];
  for (let i = 0; i < targetIndex; i++) {
    expectedOrder.push(without[i]);
  }
  expectedOrder.push(fromWorkspaceId);
  for (let i = targetIndex; i < without.length; i++) {
    expectedOrder.push(without[i]);
  }
  const beforeWorkspaceId: string = targetIndex + 1 < expectedOrder.length ? expectedOrder[targetIndex + 1] : '';
  return {
    args: buildWorkspaceInsertBeforeArgs(
      fromWorkspaceId,
      beforeWorkspaceId.length > 0 ? beforeWorkspaceId : undefined,
    ),
    expectedOrder: expectedOrder,
    beforeWorkspaceId: beforeWorkspaceId,
    fromIndex: fromIndex,
    toIndex: targetIndex,
  };
}

/**
 * Plan a move of `fromWorkspaceId` into the current slot of `targetWorkspaceId`.
 * Both ids must exist exactly once, have non-empty ids, and differ; otherwise
 * (missing/duplicate/same position) the result is null. Delegates the actual
 * slice/anchor computation to `planWorkspaceReorderToIndex`.
 */
export function planWorkspaceReorder(
  items: readonly WorkspaceProjectSummary[],
  fromWorkspaceId: string,
  targetWorkspaceId: string,
): WorkspaceReorderPlan | null {
  const ids: string[] | null = uniqueWorkspaceIds(items);
  if (ids === null) {
    return null;
  }
  if (typeof fromWorkspaceId !== 'string' || fromWorkspaceId.length === 0) {
    return null;
  }
  if (typeof targetWorkspaceId !== 'string' || targetWorkspaceId.length === 0) {
    return null;
  }
  const fromIndex: number = ids.indexOf(fromWorkspaceId);
  const targetIndex: number = ids.indexOf(targetWorkspaceId);
  if (fromIndex < 0 || targetIndex < 0 || fromIndex === targetIndex) {
    return null;
  }
  return planWorkspaceReorderToIndex(items, fromWorkspaceId, targetIndex);
}

/**
 * Resolve the project-group band containing `pointerY` (window-global vp).
 * Slots are expected in visual top-to-bottom order (host projects only).
 * Pointers above the first band clamp to the first slot and pointers below
 * the last band clamp to the last slot, so dragging past either edge still
 * targets the first/last project. Pointers in a gap pick the nearest band
 * centre. Malformed slots (empty id, non-finite top, non-positive height) are
 * ignored; a non-finite pointer or no usable slots returns -1.
 *
 * The gesture may call this on every pan update and then
 * `planWorkspaceReorder(items, fromId, slots[index].workspaceId)`.
 */
export function workspaceReorderTargetIndex(
  slots: readonly WorkspaceReorderSlot[],
  pointerY: number,
): number {
  if (!Number.isFinite(pointerY)) {
    return -1;
  }
  let first: number = -1;
  let last: number = -1;
  let nearest: number = -1;
  let nearestDistance: number = Number.POSITIVE_INFINITY;
  for (let i = 0; i < slots.length; i++) {
    const slot: WorkspaceReorderSlot = slots[i];
    if (typeof slot.workspaceId !== 'string' || slot.workspaceId.length === 0) {
      continue;
    }
    if (!Number.isFinite(slot.top) || !Number.isFinite(slot.height) || slot.height <= 0) {
      continue;
    }
    const bottom: number = slot.top + slot.height;
    if (first < 0) {
      first = i;
    }
    last = i;
    if (pointerY >= slot.top && pointerY < bottom) {
      return i;
    }
    const center: number = slot.top + slot.height / 2;
    const distance: number = Math.abs(pointerY - center);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = i;
    }
  }
  if (first < 0) {
    return -1;
  }
  if (pointerY < slots[first].top) {
    return first;
  }
  if (pointerY >= slots[last].top + slots[last].height) {
    return last;
  }
  return nearest;
}
