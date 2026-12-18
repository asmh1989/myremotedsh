import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildSessionCreateArgs,
  buildWorkspaceSessionCreateArgs,
  classifyCreateReadback,
  findSessionById,
  parseSessionCreateValue,
  shortSessionId,
} from '../../app/entry/src/main/ets/core/sessions/session-create.ts';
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

test('create args contain exactly the cwd request shape (no workspaceId or idempotency key)', () => {
  const cwd = 'C:\\fixtures\\project-a';
  const args = buildSessionCreateArgs(cwd);
  assert.deepEqual(args, { request: { cwd } });
  assert.equal(JSON.stringify(args), '{"request":{"cwd":"C:\\\\fixtures\\\\project-a"}}');
  assert.equal(Object.keys(args).length, 1);
  assert.equal(Object.keys(args.request).length, 1);
});

test('P1-03c workspace create args contain exactly workspaceId (no cwd, mutually exclusive)', () => {
  const workspaceId = '0dc16202-9c2b-4968-8b92-f829ab296e62';
  const args = buildWorkspaceSessionCreateArgs(workspaceId);
  assert.deepEqual(args, { request: { workspaceId } });
  assert.equal(JSON.stringify(args), '{"request":{"workspaceId":"0dc16202-9c2b-4968-8b92-f829ab296e62"}}');
  assert.equal(Object.keys(args).length, 1);
  assert.deepEqual(Object.keys(args.request), ['workspaceId']);
  assert.equal('cwd' in args.request, false);
});

test('create value parser accepts a non-empty sessionId and optional preset', () => {
  assert.deepEqual(parseSessionCreateValue({ sessionId: 'session-new-1', agentPreset: 'default' }), {
    sessionId: 'session-new-1',
    agentPreset: 'default',
  });
  assert.deepEqual(parseSessionCreateValue({ sessionId: 'session-new-2' }), {
    sessionId: 'session-new-2',
    agentPreset: '',
  });
});

test('create value parser rejects malformed or missing response values without inventing an id', () => {
  assert.equal(parseSessionCreateValue(null), null);
  assert.equal(parseSessionCreateValue({}), null);
  assert.equal(parseSessionCreateValue({ sessionId: '' }), null);
  assert.equal(parseSessionCreateValue({ sessionId: 42 }), null);
  assert.equal(parseSessionCreateValue({ ok: true }), null);
});

test('readback verification requires the created id to be present with the requested cwd', () => {
  const created = summary({ sessionId: 'session-new', cwd: 'C:\\fixtures\\project-a', updatedAt: 5000 });
  const other = summary({ sessionId: 'session-old', cwd: 'C:\\fixtures\\project-a', updatedAt: 4000 });
  const sessions = [created, other];

  const verified = classifyCreateReadback(sessions, 'session-new', 'C:\\fixtures\\project-a');
  assert.equal(verified.kind, 'verified');
  assert.equal(verified.item?.sessionId, 'session-new');
  assert.equal(findSessionById(sessions, 'session-new')?.updatedAt, 5000);
});

test('readback flags a cwd mismatch and never reports verified', () => {
  const wrongProject = summary({ sessionId: 'session-new', cwd: 'C:\\fixtures\\project-b', updatedAt: 5000 });
  const result = classifyCreateReadback([wrongProject], 'session-new', 'C:\\fixtures\\project-a');
  assert.equal(result.kind, 'cwd-mismatch');
  assert.equal(result.item?.cwd, 'C:\\fixtures\\project-b');
});

test('readback treats a missing response id as missing rather than success', () => {
  const sessions = [summary({ sessionId: 'session-other', cwd: 'C:\\fixtures\\project-a' })];
  const result = classifyCreateReadback(sessions, 'session-new', 'C:\\fixtures\\project-a');
  assert.equal(result.kind, 'missing');
  assert.equal(result.item, null);
  assert.equal(classifyCreateReadback([], 'session-new', 'C:\\fixtures\\project-a').kind, 'missing');
});

test('shortSessionId keeps short ids and truncates long ids for display only', () => {
  assert.equal(shortSessionId('session-abc'), 'session-abc');
  assert.equal(shortSessionId('session-1234567890-abcdef'), 'session-1234567890…');
});
