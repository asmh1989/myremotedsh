import test from 'node:test';
import assert from 'node:assert/strict';

import {
  planWorkspaceReorder,
  planWorkspaceReorderToIndex,
  workspaceReorderTargetIndex,
} from '../../app/entry/src/main/ets/core/workspaces/workspace-reorder.ts';
import type {
  WorkspaceReorderPlan,
  WorkspaceReorderSlot,
} from '../../app/entry/src/main/ets/core/workspaces/workspace-reorder.ts';
import {
  classifyWorkspaceReadback,
  describeWorkspaceAdminFailure,
  planWorkspaceMove,
} from '../../app/entry/src/main/ets/core/workspaces/workspace-admin.ts';
import type {
  WorkspaceAdminOp,
  WorkspaceAdminTarget,
  WorkspaceMovePlan,
} from '../../app/entry/src/main/ets/core/workspaces/workspace-admin.ts';
import type { WorkspaceProjectSummary } from '../../app/entry/src/main/ets/core/sessions/session-archive.ts';

function project(workspaceId: string, title: string = workspaceId): WorkspaceProjectSummary {
  return {
    workspaceId,
    title,
    path: `D:\\fixtures\\${workspaceId}`,
    sessionIds: [],
    createdAt: '2026-12-18T12:00:00.000Z',
    updatedAt: '2026-12-18T12:00:00.000Z',
  };
}

function projectList(ids: readonly string[]): WorkspaceProjectSummary[] {
  const out: WorkspaceProjectSummary[] = [];
  for (let i = 0; i < ids.length; i++) {
    out.push(project(ids[i]));
  }
  return out;
}

function reorderTarget(
  workspaceId: string,
  expectedOrder: readonly string[],
): WorkspaceAdminTarget {
  const op: WorkspaceAdminOp = 'reorder';
  return {
    op,
    workspaceId,
    expectedTitle: '',
    expectedPath: '',
    created: false,
    expectedOrder: expectedOrder.slice(),
  };
}

test('planWorkspaceReorder moves a later project into an earlier target slot', () => {
  const items = projectList(['a', 'b', 'c', 'd', 'e']);

  // e (index 4) takes b's slot (index 1): [a, e, b, c, d], anchor is b.
  const up: WorkspaceReorderPlan | null = planWorkspaceReorder(items, 'e', 'b');
  assert.ok(up);
  assert.deepEqual(up!.args, { request: { workspaceId: 'e', beforeWorkspaceId: 'b' } });
  assert.deepEqual(up!.expectedOrder, ['a', 'e', 'b', 'c', 'd']);
  assert.equal(up!.beforeWorkspaceId, 'b');
  assert.equal(up!.fromIndex, 4);
  assert.equal(up!.toIndex, 1);

  // d (index 3) takes a's slot (index 0): [d, a, b, c, e], anchor is a.
  const toFirst: WorkspaceReorderPlan | null = planWorkspaceReorder(items, 'd', 'a');
  assert.ok(toFirst);
  assert.deepEqual(toFirst!.args, { request: { workspaceId: 'd', beforeWorkspaceId: 'a' } });
  assert.deepEqual(toFirst!.expectedOrder, ['d', 'a', 'b', 'c', 'e']);
  assert.equal(toFirst!.beforeWorkspaceId, 'a');
  assert.equal(toFirst!.fromIndex, 3);
  assert.equal(toFirst!.toIndex, 0);
});

test('planWorkspaceReorder moves an earlier project into a later target slot', () => {
  const items = projectList(['a', 'b', 'c', 'd', 'e']);

  // a (index 0) takes c's slot (index 2): [b, c, a, d, e], anchor is d.
  const mid: WorkspaceReorderPlan | null = planWorkspaceReorder(items, 'a', 'c');
  assert.ok(mid);
  assert.deepEqual(mid!.args, { request: { workspaceId: 'a', beforeWorkspaceId: 'd' } });
  assert.deepEqual(mid!.expectedOrder, ['b', 'c', 'a', 'd', 'e']);
  assert.equal(mid!.beforeWorkspaceId, 'd');
  assert.equal(mid!.fromIndex, 0);
  assert.equal(mid!.toIndex, 2);

  // b (index 1) takes the last slot (index 4): append, no beforeWorkspaceId key.
  const toLast: WorkspaceReorderPlan | null = planWorkspaceReorder(items, 'b', 'e');
  assert.ok(toLast);
  assert.deepEqual(toLast!.args, { request: { workspaceId: 'b' } });
  assert.deepEqual(Object.keys(toLast!.args.request), ['workspaceId']);
  assert.deepEqual(toLast!.expectedOrder, ['a', 'c', 'd', 'e', 'b']);
  assert.equal(toLast!.beforeWorkspaceId, '');
  assert.equal(toLast!.fromIndex, 1);
  assert.equal(toLast!.toIndex, 4);
});

test('planWorkspaceReorder handles adjacent moves and the two-item swap', () => {
  const items = projectList(['a', 'b', 'c', 'd']);

  // Adjacent down: a takes b's slot -> [b, a, c, d], anchor c.
  const down: WorkspaceReorderPlan | null = planWorkspaceReorder(items, 'a', 'b');
  assert.deepEqual(down!.args, { request: { workspaceId: 'a', beforeWorkspaceId: 'c' } });
  assert.deepEqual(down!.expectedOrder, ['b', 'a', 'c', 'd']);
  assert.equal(down!.toIndex, 1);

  // Adjacent up: d takes c's slot -> [a, b, d, c], anchor c.
  const up: WorkspaceReorderPlan | null = planWorkspaceReorder(items, 'd', 'c');
  assert.deepEqual(up!.args, { request: { workspaceId: 'd', beforeWorkspaceId: 'c' } });
  assert.deepEqual(up!.expectedOrder, ['a', 'b', 'd', 'c']);
  assert.equal(up!.toIndex, 2);

  // Two items: moving down appends; moving up anchors on the other item.
  const two = projectList(['a', 'b']);
  const firstDown: WorkspaceReorderPlan | null = planWorkspaceReorder(two, 'a', 'b');
  assert.deepEqual(firstDown!.args, { request: { workspaceId: 'a' } });
  assert.deepEqual(firstDown!.expectedOrder, ['b', 'a']);
  assert.equal(firstDown!.beforeWorkspaceId, '');
  const secondUp: WorkspaceReorderPlan | null = planWorkspaceReorder(two, 'b', 'a');
  assert.deepEqual(secondUp!.args, { request: { workspaceId: 'b', beforeWorkspaceId: 'a' } });
  assert.deepEqual(secondUp!.expectedOrder, ['b', 'a']);
  assert.equal(secondUp!.beforeWorkspaceId, 'a');
});

test('planWorkspaceReorder rejects in-place, missing, empty and duplicate ids', () => {
  const items = projectList(['a', 'b', 'c']);

  assert.equal(planWorkspaceReorder(items, 'a', 'a'), null);
  assert.equal(planWorkspaceReorder(items, 'b', 'b'), null);
  assert.equal(planWorkspaceReorder(items, 'missing', 'b'), null);
  assert.equal(planWorkspaceReorder(items, 'a', 'missing'), null);
  assert.equal(planWorkspaceReorder(items, '', 'b'), null);
  assert.equal(planWorkspaceReorder(items, 'a', ''), null);
  assert.equal(planWorkspaceReorder([], 'a', 'b'), null);
  assert.equal(planWorkspaceReorder(projectList(['only']), 'only', 'only'), null);

  // Duplicate source id.
  assert.equal(planWorkspaceReorder(projectList(['a', 'a', 'b']), 'a', 'b'), null);
  // Duplicate target id.
  assert.equal(planWorkspaceReorder(projectList(['a', 'b', 'b']), 'a', 'b'), null);
  // Duplicate elsewhere in the list still makes the complete order ambiguous.
  assert.equal(planWorkspaceReorder(projectList(['a', 'b', 'c', 'a']), 'b', 'c'), null);
  // Empty workspaceId anywhere makes the list malformed.
  assert.equal(planWorkspaceReorder([project(''), project('a')], 'a', ''), null);
});

test('planWorkspaceReorderToIndex moves by slot index and validates the index', () => {
  const items = projectList(['a', 'b', 'c', 'd']);

  const toFirst: WorkspaceReorderPlan | null = planWorkspaceReorderToIndex(items, 'b', 0);
  assert.ok(toFirst);
  assert.deepEqual(toFirst!.args, { request: { workspaceId: 'b', beforeWorkspaceId: 'a' } });
  assert.deepEqual(toFirst!.expectedOrder, ['b', 'a', 'c', 'd']);
  assert.equal(toFirst!.beforeWorkspaceId, 'a');
  assert.equal(toFirst!.fromIndex, 1);
  assert.equal(toFirst!.toIndex, 0);

  const toLast: WorkspaceReorderPlan | null = planWorkspaceReorderToIndex(items, 'b', 3);
  assert.ok(toLast);
  assert.deepEqual(toLast!.args, { request: { workspaceId: 'b' } });
  assert.deepEqual(toLast!.expectedOrder, ['a', 'c', 'd', 'b']);
  assert.equal(toLast!.beforeWorkspaceId, '');
  assert.equal(toLast!.fromIndex, 1);
  assert.equal(toLast!.toIndex, 3);

  const toMiddle: WorkspaceReorderPlan | null = planWorkspaceReorderToIndex(items, 'a', 2);
  assert.deepEqual(toMiddle!.expectedOrder, ['b', 'c', 'a', 'd']);
  assert.deepEqual(toMiddle!.args, { request: { workspaceId: 'a', beforeWorkspaceId: 'd' } });

  // In-place / out-of-range / non-integer / non-finite index.
  assert.equal(planWorkspaceReorderToIndex(items, 'b', 1), null);
  assert.equal(planWorkspaceReorderToIndex(items, 'a', 0), null);
  assert.equal(planWorkspaceReorderToIndex(items, 'b', -1), null);
  assert.equal(planWorkspaceReorderToIndex(items, 'b', 4), null);
  assert.equal(planWorkspaceReorderToIndex(items, 'b', 1.5), null);
  assert.equal(planWorkspaceReorderToIndex(items, 'b', Number.NaN), null);
  assert.equal(planWorkspaceReorderToIndex(items, 'b', Number.POSITIVE_INFINITY), null);
  // Source validation mirrors the id-based planner.
  assert.equal(planWorkspaceReorderToIndex(items, 'missing', 0), null);
  assert.equal(planWorkspaceReorderToIndex(items, '', 0), null);
  assert.equal(planWorkspaceReorderToIndex(projectList(['a', 'a', 'b']), 'b', 0), null);
  assert.equal(planWorkspaceReorderToIndex([], 'a', 0), null);
});

test('planWorkspaceReorder is equivalent to planWorkspaceMove for every adjacent move', () => {
  for (let size = 2; size <= 6; size++) {
    const ids: string[] = [];
    for (let i = 0; i < size; i++) {
      ids.push(`p${i}`);
    }
    const items = projectList(ids);
    for (let i = 0; i < size; i++) {
      const id: string = ids[i];
      const up: WorkspaceMovePlan | null = planWorkspaceMove(items, id, 'up');
      const reorderUp: WorkspaceReorderPlan | null = i > 0
        ? planWorkspaceReorder(items, id, ids[i - 1]) : null;
      if (up === null) {
        assert.equal(reorderUp, null, `size=${size} i=${i} up`);
      } else {
        assert.ok(reorderUp, `size=${size} i=${i} up should plan`);
        assert.deepEqual(reorderUp!.args, up.args, `size=${size} i=${i} up args`);
        assert.deepEqual(reorderUp!.expectedOrder, up.expectedOrder, `size=${size} i=${i} up order`);
        assert.equal(reorderUp!.beforeWorkspaceId, up.beforeWorkspaceId, `size=${size} i=${i} up anchor`);
        assert.equal(reorderUp!.fromIndex, i);
        assert.equal(reorderUp!.toIndex, i - 1);
      }
      const down: WorkspaceMovePlan | null = planWorkspaceMove(items, id, 'down');
      const reorderDown: WorkspaceReorderPlan | null = i + 1 < size
        ? planWorkspaceReorder(items, id, ids[i + 1]) : null;
      if (down === null) {
        assert.equal(reorderDown, null, `size=${size} i=${i} down`);
      } else {
        assert.ok(reorderDown, `size=${size} i=${i} down should plan`);
        assert.deepEqual(reorderDown!.args, down.args, `size=${size} i=${i} down args`);
        assert.deepEqual(reorderDown!.expectedOrder, down.expectedOrder, `size=${size} i=${i} down order`);
        assert.equal(reorderDown!.beforeWorkspaceId, down.beforeWorkspaceId, `size=${size} i=${i} down anchor`);
        assert.equal(reorderDown!.fromIndex, i);
        assert.equal(reorderDown!.toIndex, i + 1);
      }
    }
    // Plan-to-index at the boundary is always "in place" and rejected.
    assert.equal(planWorkspaceReorderToIndex(items, ids[0], 0), null);
    assert.equal(planWorkspaceReorderToIndex(items, ids[size - 1], size - 1), null);
  }
});

test('reorder plans use fresh arrays and never mutate the input items', () => {
  const items = projectList(['b', 'alpha', 'A', 'c']);
  const snapshot: string = JSON.stringify(items);
  const plan: WorkspaceReorderPlan | null = planWorkspaceReorder(items, 'A', 'c');
  assert.ok(plan);
  assert.equal(JSON.stringify(items), snapshot);
  assert.deepEqual(plan!.expectedOrder, ['b', 'alpha', 'c', 'A']);
  // A permutation of the original ids, no more and no fewer.
  const sorted: string[] = plan!.expectedOrder.slice().sort();
  assert.deepEqual(sorted, ['A', 'alpha', 'b', 'c']);
  assert.equal(plan!.expectedOrder.length, items.length);
  assert.notEqual(plan!.expectedOrder, items as unknown);
  // The source ids order was not touched by planning a second move.
  planWorkspaceReorderToIndex(items, 'b', 2);
  assert.equal(JSON.stringify(items), snapshot);
});

test('reorder readback: verified only when the complete fresh baseline matches expectedOrder', () => {
  // Move alpha below c (from index 1 to index 3) -> [b, c, d, alpha].
  const before = projectList(['b', 'alpha', 'c', 'd']);
  const plan: WorkspaceReorderPlan | null = planWorkspaceReorder(before, 'alpha', 'd');
  assert.ok(plan);
  assert.deepEqual(plan!.expectedOrder, ['b', 'c', 'd', 'alpha']);
  const target: WorkspaceAdminTarget = reorderTarget('alpha', plan!.expectedOrder);

  const fresh = projectList(plan!.expectedOrder);
  assert.deepEqual(classifyWorkspaceReadback(fresh, target), {
    kind: 'verified', workspaceIndex: 3, workspaceCount: 4, detail: '',
  });
  assert.equal(classifyWorkspaceReadback(fresh, target).workspaceIndex, plan!.toIndex);

  // Stale baseline (old order) is an order mismatch, not verified.
  assert.deepEqual(classifyWorkspaceReadback(before, target), {
    kind: 'mismatch', workspaceIndex: 1, workspaceCount: 4, detail: 'order',
  });
  // Same length but a different permutation is still an order mismatch.
  assert.equal(classifyWorkspaceReadback(projectList(['b', 'c', 'alpha', 'd']), target).detail, 'order');
  // Expected length differs from the baseline count.
  assert.equal(classifyWorkspaceReadback(projectList(['b', 'c', 'd', 'alpha', 'extra']), target).detail, 'order');
  // A baseline that lost the moved project is `missing` (checked before order).
  assert.deepEqual(classifyWorkspaceReadback(projectList(['b', 'c', 'd']), target), {
    kind: 'missing', workspaceIndex: -1, workspaceCount: 3, detail: '',
  });
  // The moved project disappeared: missing wins over order.
  const missing = classifyWorkspaceReadback(projectList(['b', 'c', 'd']), reorderTarget('alpha', ['b', 'c', 'd']));
  assert.deepEqual(missing, { kind: 'missing', workspaceIndex: -1, workspaceCount: 3, detail: '' });
  // Empty expectedOrder can never verify a non-empty baseline.
  assert.equal(classifyWorkspaceReadback(fresh, reorderTarget('alpha', [])).detail, 'order');
});

test('reorder readback verifies an append (no anchor) and a move to the first slot', () => {
  const items = projectList(['a', 'b', 'c', 'd']);

  // c appended last: anchor omitted, expected [a, b, d, c].
  const append: WorkspaceReorderPlan | null = planWorkspaceReorder(items, 'c', 'd');
  assert.deepEqual(append!.args, { request: { workspaceId: 'c' } });
  const appendTarget: WorkspaceAdminTarget = reorderTarget('c', append!.expectedOrder);
  assert.deepEqual(classifyWorkspaceReadback(projectList(['a', 'b', 'd', 'c']), appendTarget), {
    kind: 'verified', workspaceIndex: 3, workspaceCount: 4, detail: '',
  });

  // d moved to the first slot: [d, a, b, c], anchor a.
  const first: WorkspaceReorderPlan | null = planWorkspaceReorder(items, 'd', 'a');
  assert.deepEqual(first!.args, { request: { workspaceId: 'd', beforeWorkspaceId: 'a' } });
  const firstTarget: WorkspaceAdminTarget = reorderTarget('d', first!.expectedOrder);
  assert.deepEqual(classifyWorkspaceReadback(projectList(['d', 'a', 'b', 'c']), firstTarget), {
    kind: 'verified', workspaceIndex: 0, workspaceCount: 4, detail: '',
  });
});

test('reorder labels/describe stay operator-facing and never suggest automatic retry', () => {
  const badRequest: string = describeWorkspaceAdminFailure('reorder', 'gateway/bad-request', 'x');
  assert.match(badRequest, /调整项目顺序请求被拒绝（gateway\/bad-request）/);
  assert.match(badRequest, /未自动重试/);
  const notFound: string = describeWorkspaceAdminFailure('reorder', 'workspace/not-found', 'x');
  assert.match(notFound, /未能调整项目顺序|未调整项目顺序/);
  assert.match(notFound, /未自动重试/);
  const internal: string = describeWorkspaceAdminFailure('reorder', 'gateway/internal', 'boom');
  assert.match(internal, /调整项目顺序服务异常：boom/);
  assert.match(internal, /未自动重试/);
  const generic: string = describeWorkspaceAdminFailure('reorder', 'some/error', 'detail');
  assert.match(generic, /调整项目顺序被拒绝（some\/error）：detail/);
  // Existing move labels must stay identical after adding the reorder op.
  assert.equal(
    describeWorkspaceAdminFailure('reorder', 'gateway/bad-request', 'x'),
    describeWorkspaceAdminFailure('move-up', 'gateway/bad-request', 'x'),
  );
});

test('workspaceReorderTargetIndex resolves pointer Y against measured group bands', () => {
  const slots: WorkspaceReorderSlot[] = [
    { workspaceId: 'a', top: 100, height: 60 },
    { workspaceId: 'b', top: 160, height: 120 },
    { workspaceId: 'c', top: 280, height: 40 },
  ];
  // Inside each band (bottom edge excluded, first pixel included).
  assert.equal(workspaceReorderTargetIndex(slots, 100), 0);
  assert.equal(workspaceReorderTargetIndex(slots, 159.9), 0);
  assert.equal(workspaceReorderTargetIndex(slots, 160), 1);
  assert.equal(workspaceReorderTargetIndex(slots, 279), 1);
  assert.equal(workspaceReorderTargetIndex(slots, 280), 2);
  assert.equal(workspaceReorderTargetIndex(slots, 319.9), 2);
  // Above the list clamps to the first project; below the list to the last.
  assert.equal(workspaceReorderTargetIndex(slots, 99), 0);
  assert.equal(workspaceReorderTargetIndex(slots, -50), 0);
  assert.equal(workspaceReorderTargetIndex(slots, 320), 2);
  assert.equal(workspaceReorderTargetIndex(slots, 9999), 2);
  // Gaps pick the nearest band centre.
  const gapped: WorkspaceReorderSlot[] = [
    { workspaceId: 'a', top: 0, height: 40 },
    { workspaceId: 'b', top: 60, height: 40 },
  ];
  assert.equal(workspaceReorderTargetIndex(gapped, 45), 0);
  assert.equal(workspaceReorderTargetIndex(gapped, 49), 0);
  assert.equal(workspaceReorderTargetIndex(gapped, 51), 1);
  assert.equal(workspaceReorderTargetIndex(gapped, 59), 1);
  // Degenerate inputs.
  assert.equal(workspaceReorderTargetIndex(slots, Number.NaN), -1);
  assert.equal(workspaceReorderTargetIndex(slots, Number.POSITIVE_INFINITY), -1);
  assert.equal(workspaceReorderTargetIndex([], 10), -1);
  const malformed: WorkspaceReorderSlot[] = [
    { workspaceId: '', top: 0, height: 50 },
    { workspaceId: 'bad-top', top: Number.NaN, height: 50 },
    { workspaceId: 'zero-height', top: 0, height: 0 },
    { workspaceId: 'neg-height', top: 0, height: -10 },
    { workspaceId: 'ok', top: 10, height: 30 },
  ];
  assert.equal(workspaceReorderTargetIndex(malformed, 20), 4);
  assert.equal(workspaceReorderTargetIndex(malformed, 0), 4);
  assert.equal(workspaceReorderTargetIndex(malformed, 500), 4);
  assert.equal(workspaceReorderTargetIndex([
    { workspaceId: '', top: 0, height: 50 },
    { workspaceId: 'zero-height', top: 0, height: 0 },
  ], 20), -1);
});

test('gesture hit-test -> plan -> readback chain moves a dragged project to the hovered slot', () => {
  // Simulates the sidebar flow: items in Host order, pointer over the third
  // project group, plan, then a fresh baseline in the expected order.
  const items = projectList(['a', 'b', 'c', 'd']);
  const slots: WorkspaceReorderSlot[] = [
    { workspaceId: 'a', top: 100, height: 50 },
    { workspaceId: 'b', top: 150, height: 50 },
    { workspaceId: 'c', top: 200, height: 50 },
    { workspaceId: 'd', top: 250, height: 50 },
  ];
  const draggedId: string = 'a';
  const slotIndex: number = workspaceReorderTargetIndex(slots, 225);
  assert.equal(slotIndex, 2);
  const targetId: string = slots[slotIndex].workspaceId;
  assert.equal(targetId, 'c');

  const plan: WorkspaceReorderPlan | null = planWorkspaceReorder(items, draggedId, targetId);
  assert.ok(plan);
  assert.deepEqual(plan!.expectedOrder, ['b', 'c', 'a', 'd']);
  assert.deepEqual(plan!.args, { request: { workspaceId: 'a', beforeWorkspaceId: 'd' } });
  assert.equal(plan!.fromIndex, 0);
  assert.equal(plan!.toIndex, 2);

  // Dropping on itself (or not moving) yields no write.
  const selfSlot: number = workspaceReorderTargetIndex(slots, 120);
  assert.equal(selfSlot, 0);
  assert.equal(planWorkspaceReorder(items, draggedId, slots[selfSlot].workspaceId), null);

  // A fresh follow baseline in expectedOrder verifies the write.
  const target: WorkspaceAdminTarget = reorderTarget(draggedId, plan!.expectedOrder);
  const readback = classifyWorkspaceReadback(projectList(['b', 'c', 'a', 'd']), target);
  assert.equal(readback.kind, 'verified');
  assert.equal(readback.workspaceIndex, 2);
  assert.equal(readback.workspaceCount, 4);
});
