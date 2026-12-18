import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyWorkspaceFollowFrame,
  archiveEndpointFor,
  buildArchiveSessionArgs,
  classifyArchiveReadback,
  describeArchiveFailure,
  emptyWorkspaceFollowState,
  parseArchiveValue,
  partitionSessionsByArchived,
} from '../../app/entry/src/main/ets/core/sessions/session-archive.ts';
import type {
  WorkspaceFollowState,
  WorkspaceProjectSummary,
} from '../../app/entry/src/main/ets/core/sessions/session-archive.ts';
import type { SessionSummary } from '../../app/entry/src/main/ets/core/protocol/session.ts';

function summary(overrides: Partial<SessionSummary> & { sessionId: string }): SessionSummary {
  return {
    updatedAt: 1000,
    running: false,
    blank: true,
    agentAvailable: false,
    cwd: 'C:\\fixtures\\project-a',
    parentSessionId: '',
    origin: '',
    title: '',
    lastPromptAt: null,
    projectionsKind: '',
    formatStatus: '',
    ...overrides,
  };
}

function project(workspaceId: string, title: string, sessionIds: string[]): WorkspaceProjectSummary {
  return {
    workspaceId,
    path: 'C:\\fixtures\\' + title,
    title,
    sessionIds,
    createdAt: '2026-12-17T14:00:00.000Z',
    updatedAt: '2026-12-17T14:00:00.000Z',
  };
}

function baseline(archived: string[] = [], pinned: string[] = []): Object {
  return {
    type: 'baseline',
    value: {
      items: [
        { workspaceId: 'ws-b', path: 'C:\\fixtures\\b', title: 'same-name', sessionIds: ['s-b1', 's-b2'], createdAt: 't0', updatedAt: 't1' },
        { workspaceId: 'ws-a', path: 'C:\\fixtures\\a', title: 'same-name', sessionIds: ['s-a1'], createdAt: 't0', updatedAt: 't1' },
      ],
      archivedSessionIds: archived,
      pinnedSessionIds: pinned,
    },
  };
}

test('archive args are exactly {request:{sessionId}} and endpoint matches desired state', () => {
  const args = buildArchiveSessionArgs('  session-target  ');
  assert.deepEqual(args, { request: { sessionId: 'session-target' } });
  assert.equal(JSON.stringify(args), '{"request":{"sessionId":"session-target"}}');
  assert.equal(Object.keys(args).length, 1);
  assert.equal(Object.keys(args.request).length, 1);
  assert.equal(archiveEndpointFor(true), 'workspace/archiveSession');
  assert.equal(archiveEndpointFor(false), 'workspace/unarchiveSession');
});

test('accepted archive value is strict: only a string array in archivedSessionIds', () => {
  assert.deepEqual(parseArchiveValue({ archivedSessionIds: ['s1', 's2'] }), ['s1', 's2']);
  assert.deepEqual(parseArchiveValue({ archivedSessionIds: [], extra: 1 }), []);
  assert.equal(parseArchiveValue(null), null);
  assert.equal(parseArchiveValue({}), null);
  assert.equal(parseArchiveValue({ archivedSessionIds: 's1' }), null);
  assert.equal(parseArchiveValue({ archivedSessionIds: [1] }), null);
  assert.equal(parseArchiveValue({ archivedSessionIds: [''] }), null);
  assert.equal(parseArchiveValue({ value: { archivedSessionIds: ['s1'] } }), null);
});

test('workspace/follow baseline validates items + archived/pinned and is read-only over inputs', () => {
  const raw = baseline(['s-a1'], ['s-b2']) as {
    type: string;
    value: { items: Object[]; archivedSessionIds: string[]; pinnedSessionIds: string[] };
  };
  const applied = applyWorkspaceFollowFrame(raw, emptyWorkspaceFollowState());
  assert.equal(applied.ok, true);
  assert.equal(applied.kind, 'baseline');
  assert.equal(applied.state.items.length, 2);
  assert.equal(applied.state.items[0].title, 'same-name');
  assert.deepEqual(applied.state.items[0].sessionIds, ['s-b1', 's-b2']);
  assert.deepEqual(applied.state.archivedSessionIds, ['s-a1']);
  assert.deepEqual(applied.state.pinnedSessionIds, ['s-b2']);
  raw.value.archivedSessionIds.push('mutated');
  assert.deepEqual(applied.state.archivedSessionIds, ['s-a1']);
});

test('malformed baseline frames are rejected and keep the previous state', () => {
  const prev: WorkspaceFollowState = { items: [project('ws-a', 'same-name', ['s-a1'])], archivedSessionIds: ['old'], pinnedSessionIds: [] };
  for (const bad of [
    null,
    { type: 'baseline' },
    { type: 'baseline', value: { items: 'nope', archivedSessionIds: [], pinnedSessionIds: [] } },
    { type: 'baseline', value: { items: [], archivedSessionIds: 'nope', pinnedSessionIds: [] } },
    { type: 'baseline', value: { items: [], archivedSessionIds: [], pinnedSessionIds: [''] } },
    { type: 'baseline', value: { items: [{ workspaceId: 'w', path: '/p', title: 't', sessionIds: ['ok', 3] }], archivedSessionIds: [], pinnedSessionIds: [] } },
    { type: 'baseline', value: { items: [{ workspaceId: '', path: '/p', title: 't', sessionIds: [] }], archivedSessionIds: [], pinnedSessionIds: [] } },
    { type: 'archived', archivedSessionIds: ['ok', ''] },
  ]) {
    const applied = applyWorkspaceFollowFrame(bad, prev);
    assert.equal(applied.ok, false);
    assert.equal(applied.kind, 'invalid');
    assert.deepEqual(applied.state, prev);
    assert.ok(applied.error.length > 0);
  }
});

test('replace resets archived/pinned; upsert/remove/order only touch items', () => {
  const start = applyWorkspaceFollowFrame(baseline(['s-a1'], ['s-b2']), emptyWorkspaceFollowState()).state;
  const replaced = applyWorkspaceFollowFrame(baseline([], []), start);
  assert.equal(replaced.ok, true);
  assert.equal(replaced.kind, 'baseline');
  assert.deepEqual(replaced.state.archivedSessionIds, []);
  assert.deepEqual(replaced.state.pinnedSessionIds, []);

  const up = applyWorkspaceFollowFrame({ type: 'upsert', workspace: { workspaceId: 'ws-c', path: 'C:\\fixtures\\c', title: 'new', sessionIds: ['s-c1'] } }, replaced.state);
  assert.equal(up.ok, true);
  assert.equal(up.state.items.length, 3);
  const up2 = applyWorkspaceFollowFrame({ type: 'upsert', workspace: { workspaceId: 'ws-a', path: 'C:\\fixtures\\a2', title: 'renamed', sessionIds: ['s-a1'] } }, up.state);
  assert.equal(up2.state.items.length, 3);
  assert.equal(up2.state.items.find((it) => it.workspaceId === 'ws-a')?.title, 'renamed');

  const rm = applyWorkspaceFollowFrame({ type: 'remove', workspaceId: 'ws-c' }, up2.state);
  assert.equal(rm.ok, true);
  assert.equal(rm.state.items.length, 2);

  const ord = applyWorkspaceFollowFrame({ type: 'order', workspaceIds: ['ws-a', 'ws-b'] }, rm.state);
  assert.equal(ord.ok, true);
  assert.deepEqual(ord.state.items.map((it) => it.workspaceId), ['ws-a', 'ws-b']);
  assert.deepEqual(ord.state.archivedSessionIds, []);
  assert.deepEqual(ord.state.pinnedSessionIds, []);
  assert.deepEqual(rm.state.archivedSessionIds, []);
  assert.notDeepEqual(rm.state.archivedSessionIds, start.archivedSessionIds);
});

test('incremental archived/pinned frames update only their set (direct or nested value)', () => {
  const start = applyWorkspaceFollowFrame(baseline([], ['s-b2']), emptyWorkspaceFollowState()).state;
  const arc = applyWorkspaceFollowFrame({ type: 'archived', archivedSessionIds: ['s-a1', 's-b1'] }, start);
  assert.equal(arc.ok, true);
  assert.equal(arc.kind, 'archived');
  assert.deepEqual(arc.state.archivedSessionIds, ['s-a1', 's-b1']);
  assert.deepEqual(arc.state.pinnedSessionIds, ['s-b2']);
  assert.equal(arc.state.items.length, 2);
  const nested = applyWorkspaceFollowFrame({ type: 'archived', value: { archivedSessionIds: ['s-b1'] } }, arc.state);
  assert.equal(nested.ok, true);
  assert.deepEqual(nested.state.archivedSessionIds, ['s-b1']);
  const pinned = applyWorkspaceFollowFrame({ type: 'pinned', pinnedSessionIds: [] }, nested.state);
  assert.equal(pinned.ok, true);
  assert.deepEqual(pinned.state.archivedSessionIds, ['s-b1']);
  assert.deepEqual(pinned.state.pinnedSessionIds, []);
});

test('unknown future frame types are ignored, not treated as errors', () => {
  const prev = emptyWorkspaceFollowState();
  const applied = applyWorkspaceFollowFrame({ type: 'someFutureThing', payload: 1 }, prev);
  assert.equal(applied.ok, true);
  assert.equal(applied.kind, 'ignored');
  assert.deepEqual(applied.state, prev);
});

test('readback verification requires target membership equal to desired state', () => {
  const state: WorkspaceFollowState = { items: [], archivedSessionIds: ['s1', 's2'], pinnedSessionIds: [] };
  assert.equal(classifyArchiveReadback(state, 's1', true).kind, 'verified');
  assert.equal(classifyArchiveReadback(state, 's1', true).archivedCount, 2);
  assert.equal(classifyArchiveReadback(state, 's3', true).kind, 'not-archived');
  assert.equal(classifyArchiveReadback(state, 's1', false).kind, 'still-archived');
  assert.equal(classifyArchiveReadback(state, 's3', false).kind, 'verified');
  assert.equal(classifyArchiveReadback(state, 's1', true, false).kind, 'missing');
  assert.equal(classifyArchiveReadback(state, '', true).kind, 'missing');
});

test('archive failure mapping says not auto-retried and bounds detail', () => {
  const long = 'x'.repeat(300);
  const archived = describeArchiveFailure('gateway/internal', long, true);
  assert.ok(archived.includes('归档'));
  assert.ok(archived.includes('未自动重试'));
  assert.ok(archived.length < 220);
  const notFound = describeArchiveFailure('session/not-found', '', false);
  assert.ok(notFound.includes('恢复'));
  assert.ok(notFound.includes('未自动重试'));
  assert.ok(describeArchiveFailure('gateway/bad-request', '', true).includes('bad-request'));
  assert.ok(describeArchiveFailure('workspace/whatever', 'detail', false).includes('workspace/whatever'));
  assert.ok(describeArchiveFailure('', 'oops', true).includes('归档失败'));
  assert.ok(describeArchiveFailure('', 'oops', true).includes('未自动重试'));
});

test('partition hides archived rows from the default pool and keeps them for the archived view', () => {
  const rows = [
    summary({ sessionId: 's1', title: 'one' }),
    summary({ sessionId: 's2', title: 'two', blank: false }),
    summary({ sessionId: 's3', title: 'three' }),
  ];
  const part = partitionSessionsByArchived(rows, ['s2', 's-missing']);
  assert.deepEqual(part.active.map((r) => r.sessionId), ['s1', 's3']);
  assert.deepEqual(part.archived.map((r) => r.sessionId), ['s2']);
  assert.equal(part.archivedCount, 1);
  const none = partitionSessionsByArchived(rows, []);
  assert.equal(none.active.length, 3);
  assert.equal(none.archived.length, 0);
});
