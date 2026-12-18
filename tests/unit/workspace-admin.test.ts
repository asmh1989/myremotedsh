import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildWorkspaceCreateArgs,
  buildWorkspaceDeleteArgs,
  buildWorkspaceInsertBeforeArgs,
  buildWorkspaceRenameArgs,
  canOpenWorkspaceCreate,
  classifyWorkspaceReadback,
  describeWorkspaceAdminFailure,
  parseWorkspaceCreateValue,
  parseWorkspaceDeleteValue,
  parseWorkspaceOrderValue,
  parseWorkspaceValue,
  planWorkspaceMove,
  workspaceCreatePathInputError,
  workspaceRenameInputCheck,
  workspaceTreeIsOfficial,
} from '../../app/entry/src/main/ets/core/workspaces/workspace-admin.ts';
import type {
  WorkspaceAdminTarget,
  WorkspaceAdminOp,
  WorkspaceCreateEntryState,
} from '../../app/entry/src/main/ets/core/workspaces/workspace-admin.ts';
import type { WorkspaceProjectSummary } from '../../app/entry/src/main/ets/core/sessions/session-archive.ts';

function project(workspaceId: string, title: string, path: string, sessionIds: string[] = []): WorkspaceProjectSummary {
  return {
    workspaceId,
    title,
    path,
    sessionIds,
    createdAt: '2026-12-18T12:00:00.000Z',
    updatedAt: '2026-12-18T12:00:00.000Z',
  };
}

function target(overrides: Partial<WorkspaceAdminTarget> & { op: WorkspaceAdminOp; workspaceId: string }): WorkspaceAdminTarget {
  return {
    expectedTitle: '',
    expectedPath: '',
    created: false,
    expectedOrder: [],
    ...overrides,
  };
}

test('buildWorkspaceCreateArgs trims path and emits exactly {request:{path}}', () => {
  const args = buildWorkspaceCreateArgs('  D:\\dsh-fixtures\\p1-03d\\alpha  ');
  assert.deepEqual(args, { request: { path: 'D:\\dsh-fixtures\\p1-03d\\alpha' } });
  assert.deepEqual(Object.keys(args), ['request']);
  assert.deepEqual(Object.keys(args.request), ['path']);
});

test('buildWorkspaceRenameArgs trims title and keeps workspaceId exact', () => {
  const args = buildWorkspaceRenameArgs('ws-1', '  P1-03d 临时项目  ');
  assert.deepEqual(args, { request: { workspaceId: 'ws-1', title: 'P1-03d 临时项目' } });
  assert.deepEqual(Object.keys(args.request), ['workspaceId', 'title']);
});

test('buildWorkspaceDeleteArgs and insertBefore args shapes', () => {
  assert.deepEqual(buildWorkspaceDeleteArgs('ws-1'), { request: { workspaceId: 'ws-1' } });
  const before = buildWorkspaceInsertBeforeArgs('ws-1', 'ws-anchor');
  assert.deepEqual(before, { request: { workspaceId: 'ws-1', beforeWorkspaceId: 'ws-anchor' } });
  assert.deepEqual(Object.keys(before.request), ['workspaceId', 'beforeWorkspaceId']);
  const append = buildWorkspaceInsertBeforeArgs('ws-1');
  assert.deepEqual(append, { request: { workspaceId: 'ws-1' } });
  assert.deepEqual(Object.keys(append.request), ['workspaceId']);
  assert.deepEqual(buildWorkspaceInsertBeforeArgs('ws-1', ''), { request: { workspaceId: 'ws-1' } });
});

test('create/rename input pre-checks', () => {
  assert.match(workspaceCreatePathInputError('   '), /不能为空/);
  assert.equal(workspaceCreatePathInputError('D:\\fixtures\\alpha'), '');

  assert.deepEqual(workspaceRenameInputCheck('   ', 'alpha', []), {
    title: '', error: '项目名不能为空（只有空白也不行）。', unchanged: false,
  });
  assert.equal(workspaceRenameInputCheck(' alpha ', 'alpha', ['other']).unchanged, true);
  const dup = workspaceRenameInputCheck(' same-name ', 'alpha', ['same-name', 'other']);
  assert.equal(dup.unchanged, false);
  assert.match(dup.error, /workspace\/name-conflict/);
  const ok = workspaceRenameInputCheck(' P1-03d 临时项目 ', 'alpha', ['same-name']);
  assert.deepEqual(ok, { title: 'P1-03d 临时项目', error: '', unchanged: false });
});

test('planWorkspaceMove up/down computes insertBefore anchor and expected complete order', () => {
  const items = [project('alpha', 'alpha', 'D:\\fixtures\\alpha'), project('B', 'B', 'D:\\fixtures\\b'), project('A', 'A', 'D:\\fixtures\\a')];

  // alpha is first: cannot move up; moving down lands before A (index 2 originally -> anchor ids[2]).
  assert.equal(planWorkspaceMove(items, 'alpha', 'up'), null);
  const down = planWorkspaceMove(items, 'alpha', 'down');
  assert.ok(down);
  assert.deepEqual(down!.args, { request: { workspaceId: 'alpha', beforeWorkspaceId: 'A' } });
  assert.deepEqual(down!.expectedOrder, ['B', 'alpha', 'A']);
  assert.equal(down!.beforeWorkspaceId, 'A');

  const moved = [project('B', 'B', 'D:\\fixtures\\b'), project('alpha', 'alpha', 'D:\\fixtures\\alpha'), project('A', 'A', 'D:\\fixtures\\a')];
  // middle up -> before B; middle down -> before? next is A at last -> append (no beforeWorkspaceId).
  const up = planWorkspaceMove(moved, 'alpha', 'up');
  assert.ok(up);
  assert.deepEqual(up!.args, { request: { workspaceId: 'alpha', beforeWorkspaceId: 'B' } });
  assert.deepEqual(up!.expectedOrder, ['alpha', 'B', 'A']);
  const downLast = planWorkspaceMove(moved, 'alpha', 'down');
  assert.ok(downLast);
  assert.deepEqual(downLast!.args, { request: { workspaceId: 'alpha' } });
  assert.deepEqual(downLast!.expectedOrder, ['B', 'A', 'alpha']);
  assert.equal(downLast!.beforeWorkspaceId, '');
});

test('planWorkspaceMove for last item up and generic four-project move down', () => {
  const items = [project('a', 'a', 'D:\\a'), project('b', 'b', 'D:\\b'), project('c', 'c', 'D:\\c'), project('d', 'd', 'D:\\d')];
  assert.equal(planWorkspaceMove(items, 'd', 'down'), null);
  const up = planWorkspaceMove(items, 'd', 'up');
  assert.deepEqual(up!.args, { request: { workspaceId: 'd', beforeWorkspaceId: 'c' } });
  assert.deepEqual(up!.expectedOrder, ['a', 'b', 'd', 'c']);
  const down = planWorkspaceMove(items, 'b', 'down');
  assert.deepEqual(down!.args, { request: { workspaceId: 'b', beforeWorkspaceId: 'd' } });
  assert.deepEqual(down!.expectedOrder, ['a', 'c', 'b', 'd']);
});

test('planWorkspaceMove rejects unknown/duplicate/empty/single/unknown direction', () => {
  const items = [project('a', 'a', 'D:\\a'), project('a', 'dup', 'D:\\a2'), project('b', 'b', 'D:\\b')];
  assert.equal(planWorkspaceMove(items, 'a', 'down'), null);
  assert.equal(planWorkspaceMove(items, 'missing', 'down'), null);
  assert.equal(planWorkspaceMove(items, '', 'down'), null);
  assert.equal(planWorkspaceMove([project('only', 'only', 'D:\\only')], 'only', 'down'), null);
  assert.equal(planWorkspaceMove([project('only', 'only', 'D:\\only')], 'only', 'up'), null);
  assert.equal(planWorkspaceMove([project('a', 'a', 'D:\\a'), project('b', 'b', 'D:\\b')], 'a', 'left'), null);
});

test('parseWorkspaceCreateValue accepts created true/false and validates workspace', () => {
  const raw = {
    workspace: { workspaceId: 'alpha', title: 'alpha', path: 'D:\\fixtures\\alpha', sessionIds: [], createdAt: 'c', updatedAt: 'u' },
    created: true,
  };
  const parsed = parseWorkspaceCreateValue(raw);
  assert.ok(parsed);
  assert.equal(parsed!.created, true);
  assert.equal(parsed!.workspace.workspaceId, 'alpha');
  assert.deepEqual(parsed!.workspace.sessionIds, []);
  assert.equal(parseWorkspaceCreateValue({ ...raw, created: false })!.created, false);
  assert.equal(parseWorkspaceCreateValue({ ...raw, created: 'true' }), null);
  assert.equal(parseWorkspaceCreateValue({ workspace: raw.workspace }), null);
  assert.equal(parseWorkspaceCreateValue({ ...raw, workspace: { ...raw.workspace, workspaceId: '' } }), null);
  assert.equal(parseWorkspaceCreateValue({ ...raw, workspace: { ...raw.workspace, title: '' } }), null);
  assert.equal(parseWorkspaceCreateValue({ ...raw, workspace: { ...raw.workspace, sessionIds: ['x', 3] } }), null);
  assert.equal(parseWorkspaceCreateValue(null), null);
  assert.equal(parseWorkspaceCreateValue([]), null);
});

test('parseWorkspaceValue for rename requires workspace object and returns copy', () => {
  const workspace = { workspaceId: 'alpha', title: 'renamed', path: 'D:\\fixtures\\alpha', sessionIds: ['s1'] };
  const parsed = parseWorkspaceValue({ workspace });
  assert.deepEqual(parsed, {
    workspaceId: 'alpha', title: 'renamed', path: 'D:\\fixtures\\alpha', sessionIds: ['s1'], createdAt: '', updatedAt: '',
  });
  assert.notEqual(parsed!.sessionIds, workspace.sessionIds);
  assert.equal(parseWorkspaceValue({}), null);
  assert.equal(parseWorkspaceValue({ workspace: { ...workspace, path: 1 } }), null);
  assert.equal(parseWorkspaceValue('x'), null);
});

test('parseWorkspaceDeleteValue accepts only {deleted:true}', () => {
  assert.equal(parseWorkspaceDeleteValue({ deleted: true }), true);
  assert.equal(parseWorkspaceDeleteValue({ deleted: false }), false);
  assert.equal(parseWorkspaceDeleteValue({ deleted: 1 }), false);
  assert.equal(parseWorkspaceDeleteValue({}), false);
  assert.equal(parseWorkspaceDeleteValue(null), false);
});

test('parseWorkspaceOrderValue requires non-empty unique non-empty string ids', () => {
  assert.deepEqual(parseWorkspaceOrderValue({ workspaceIds: ['B', 'alpha', 'A'] }), ['B', 'alpha', 'A']);
  assert.equal(parseWorkspaceOrderValue({ workspaceIds: [] }), null);
  assert.equal(parseWorkspaceOrderValue({ workspaceIds: ['B', 'B'] }), null);
  assert.equal(parseWorkspaceOrderValue({ workspaceIds: ['B', ''] }), null);
  assert.equal(parseWorkspaceOrderValue({ workspaceIds: ['B', 2] }), null);
  assert.equal(parseWorkspaceOrderValue({ workspaceIds: 'B' }), null);
  assert.equal(parseWorkspaceOrderValue({}), null);
  assert.equal(parseWorkspaceOrderValue(null), null);
});

test('classifyWorkspaceReadback: create verified only when first, title and path match', () => {
  const alpha = project('alpha', 'alpha', 'D:\\fixtures\\alpha');
  const created = target({ op: 'create', workspaceId: 'alpha', expectedTitle: 'alpha', expectedPath: 'D:\\fixtures\\alpha', created: true });
  const ok = classifyWorkspaceReadback([alpha, project('B', 'B', 'D:\\b')], created);
  assert.deepEqual(ok, { kind: 'verified', workspaceIndex: 0, workspaceCount: 2, detail: '' });

  const notFirst = classifyWorkspaceReadback([project('B', 'B', 'D:\\b'), alpha], created);
  assert.deepEqual(notFirst, { kind: 'mismatch', workspaceIndex: 1, workspaceCount: 2, detail: 'order' });

  const wrongTitle = classifyWorkspaceReadback([project('alpha', 'other', 'D:\\fixtures\\alpha')], created);
  assert.deepEqual(wrongTitle, { kind: 'mismatch', workspaceIndex: 0, workspaceCount: 1, detail: 'title' });

  const wrongPath = classifyWorkspaceReadback([project('alpha', 'alpha', 'D:\\elsewhere')], created);
  assert.deepEqual(wrongPath, { kind: 'mismatch', workspaceIndex: 0, workspaceCount: 1, detail: 'path' });

  const missing = classifyWorkspaceReadback([project('B', 'B', 'D:\\b')], created);
  assert.deepEqual(missing, { kind: 'missing', workspaceIndex: -1, workspaceCount: 1, detail: '' });

  // Idempotent create (created:false) may land anywhere / does not require first.
  const existing = target({ op: 'create', workspaceId: 'B', expectedTitle: 'B', expectedPath: 'D:\\b', created: false });
  assert.equal(classifyWorkspaceReadback([alpha, project('B', 'B', 'D:\\b')], existing).kind, 'verified');
});

test('classifyWorkspaceReadback: rename checks title/path and missing', () => {
  const items = [project('alpha', 'P1-03d 临时项目', 'D:\\fixtures\\alpha'), project('B', 'B', 'D:\\b')];
  const t = target({ op: 'rename', workspaceId: 'alpha', expectedTitle: 'P1-03d 临时项目', expectedPath: 'D:\\fixtures\\alpha' });
  assert.deepEqual(classifyWorkspaceReadback(items, t), { kind: 'verified', workspaceIndex: 0, workspaceCount: 2, detail: '' });
  assert.equal(classifyWorkspaceReadback([project('alpha', 'alpha', 'D:\\fixtures\\alpha')], t).detail, 'title');
  assert.equal(classifyWorkspaceReadback([project('alpha', 'P1-03d 临时项目', 'D:\\other')], t).detail, 'path');
  assert.equal(classifyWorkspaceReadback([project('B', 'B', 'D:\\b')], t).kind, 'missing');
});

test('classifyWorkspaceReadback: delete verified only when id absent', () => {
  const t = target({ op: 'delete', workspaceId: 'alpha' });
  assert.deepEqual(classifyWorkspaceReadback([project('B', 'B', 'D:\\b'), project('A', 'A', 'D:\\a')], t), {
    kind: 'verified', workspaceIndex: -1, workspaceCount: 2, detail: '',
  });
  assert.deepEqual(classifyWorkspaceReadback([project('B', 'B', 'D:\\b'), project('alpha', 'alpha', 'D:\\alpha')], t), {
    kind: 'mismatch', workspaceIndex: 1, workspaceCount: 2, detail: 'still-present',
  });
});

test('classifyWorkspaceReadback: move compares complete order against expected order', () => {
  const t = target({ op: 'move-down', workspaceId: 'alpha', expectedOrder: ['B', 'alpha', 'A'] });
  const ok = classifyWorkspaceReadback([project('B', 'B', 'D:\\b'), project('alpha', 'alpha', 'D:\\alpha'), project('A', 'A', 'D:\\a')], t);
  assert.deepEqual(ok, { kind: 'verified', workspaceIndex: 1, workspaceCount: 3, detail: '' });
  const bad = classifyWorkspaceReadback([project('alpha', 'alpha', 'D:\\alpha'), project('B', 'B', 'D:\\b'), project('A', 'A', 'D:\\a')], t);
  assert.deepEqual(bad, { kind: 'mismatch', workspaceIndex: 0, workspaceCount: 3, detail: 'order' });
  const short = classifyWorkspaceReadback([project('alpha', 'alpha', 'D:\\alpha'), project('B', 'B', 'D:\\b')], t);
  assert.equal(short.detail, 'order');
  const up = target({ op: 'move-up', workspaceId: 'alpha', expectedOrder: ['alpha', 'B', 'A'] });
  assert.equal(classifyWorkspaceReadback([project('alpha', 'alpha', 'D:\\alpha'), project('B', 'B', 'D:\\b'), project('A', 'A', 'D:\\a')], up).kind, 'verified');
  const missing = classifyWorkspaceReadback([project('B', 'B', 'D:\\b'), project('A', 'A', 'D:\\a')], up);
  assert.equal(missing.kind, 'missing');
});

test('describeWorkspaceAdminFailure maps contract errors and never suggests auto retry', () => {
  assert.match(describeWorkspaceAdminFailure('create', 'workspace/invalid-path', 'x'), /workspace\/invalid-path.*未注册项目，未自动重试/);
  assert.match(describeWorkspaceAdminFailure('rename', 'workspace/name-conflict', 'x'), /workspace\/name-conflict.*未更改项目，未自动重试/);
  assert.match(describeWorkspaceAdminFailure('delete', 'workspace/not-found', 'x'), /workspace\/not-found.*未自动重试/);
  assert.match(describeWorkspaceAdminFailure('move-up', 'gateway/bad-request', 'x'), /调整项目顺序请求被拒绝/);
  assert.match(describeWorkspaceAdminFailure('create', 'gateway/internal', 'boom'), /服务异常：boom.*未自动重试/);
  assert.match(describeWorkspaceAdminFailure('rename', 'some/error', 'detail'), /some\/error）：detail/);
  assert.match(describeWorkspaceAdminFailure('delete', '', ''), /失败；未自动重试/);
});

test('helpers do not mutate inputs', () => {
  const items = [project('B', 'B', 'D:\\b'), project('alpha', 'alpha', 'D:\\alpha'), project('A', 'A', 'D:\\a')];
  const snapshot = JSON.stringify(items);
  planWorkspaceMove(items, 'alpha', 'down');
  classifyWorkspaceReadback(items, target({ op: 'move-down', workspaceId: 'alpha', expectedOrder: ['B', 'A', 'alpha'] }));
  assert.equal(JSON.stringify(items), snapshot);
});

function createEntryState(overrides: Partial<WorkspaceCreateEntryState> = {}): WorkspaceCreateEntryState {
  return {
    disposed: false,
    wsFollowState: 'ready',
    showArchived: false,
    createBusy: false,
    renameBusy: false,
    renameOpen: false,
    sessionMenuOpen: false,
    archiveBusy: false,
    archiveOpen: false,
    projectMenuOpen: false,
    projectAdminBusy: false,
    projectAdminOpen: false,
    ...overrides,
  };
}

test('P1-03h: ready workspace/follow baseline is the official tree even with zero projects', () => {
  assert.equal(workspaceTreeIsOfficial('ready'), true);
  for (const state of ['off', 'connecting', 'error', 'disconnected', '']) {
    assert.equal(workspaceTreeIsOfficial(state), false, state);
  }
  // The page no longer consults wsItems.length here; a ready, empty baseline
  // is the exact 0-project state that must keep the official tree + 新项目.
  assert.equal(canOpenWorkspaceCreate(createEntryState()), true);
});

test('P1-03h: project create entry is closed until the workspace baseline is ready', () => {
  for (const state of ['off', 'connecting', 'error']) {
    assert.equal(canOpenWorkspaceCreate(createEntryState({ wsFollowState: state })), false, state);
  }
  assert.equal(canOpenWorkspaceCreate(createEntryState({ disposed: true })), false);
  assert.equal(canOpenWorkspaceCreate(createEntryState({ showArchived: true })), false);
});

test('P1-03h: any open dialog/busy write/menu still blocks the project create entry', () => {
  const guards: (keyof WorkspaceCreateEntryState)[] = [
    'createBusy', 'renameBusy', 'renameOpen', 'sessionMenuOpen', 'archiveBusy',
    'archiveOpen', 'projectMenuOpen', 'projectAdminBusy', 'projectAdminOpen',
  ];
  for (const guard of guards) {
    assert.equal(canOpenWorkspaceCreate(createEntryState({ [guard]: true })), false, guard);
  }
});

test('P1-03h: first workspace/create readback verifies at index 0 and rejects a later index', () => {
  const created = project('first', 'dsh-fixture', 'D:\\dsh-fixture');
  const target: WorkspaceAdminTarget = {
    op: 'create',
    workspaceId: 'first',
    expectedTitle: 'dsh-fixture',
    expectedPath: 'D:\\dsh-fixture',
    expectedOrder: [],
    created: true,
  };
  const verified = classifyWorkspaceReadback([created], target);
  assert.equal(verified.kind, 'verified');
  assert.equal(verified.workspaceCount, 1);
  assert.equal(verified.workspaceIndex, 0);
  const later = classifyWorkspaceReadback([project('other', 'other', 'D:\\other'), created], target);
  assert.equal(later.kind, 'mismatch');
  assert.equal(later.detail, 'order');
});
