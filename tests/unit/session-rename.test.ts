import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildSessionRenameArgs,
  canSubmitRename,
  classifyRenameReadback,
  describeRenameFailure,
  parseSessionRenameValue,
  validateRenameDraft,
} from '../../app/entry/src/main/ets/core/sessions/session-rename.ts';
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

test('rename args contain exactly sessionId and the trimmed proposed title', () => {
  const args = buildSessionRenameArgs('session-new', '  P1-04c 核对标题  ');
  assert.deepEqual(args, { request: { sessionId: 'session-new', title: 'P1-04c 核对标题' } });
  assert.equal(JSON.stringify(args), '{"request":{"sessionId":"session-new","title":"P1-04c 核对标题"}}');
  assert.equal(Object.keys(args).length, 1);
  assert.equal(Object.keys(args.request).length, 2);
});

test('rename args keep internal whitespace for the Host to normalize and never add extra fields', () => {
  const args = buildSessionRenameArgs('session-new', '  alpha   beta\tgamma ');
  assert.deepEqual(args.request, { sessionId: 'session-new', title: 'alpha   beta\tgamma' });
  assert.deepEqual(Object.keys(args.request).sort(), ['sessionId', 'title']);
});

test('empty and whitespace-only drafts are rejected before any RPC', () => {
  for (const raw of ['', ' ', '\t\n  ', '　　']) {
    assert.equal(canSubmitRename(raw), false);
    assert.match(validateRenameDraft(raw), /至少|不能|输入/);
  }
  assert.equal(validateRenameDraft('  P1-04c 核对标题  '), '');
  assert.equal(canSubmitRename('  P1-04c 核对标题  '), true);
});

test('rename value parser accepts the accepted title snapshot and seq zero', () => {
  assert.deepEqual(parseSessionRenameValue({ title: 'P1-04c 核对标题', seq: 3 }), {
    title: 'P1-04c 核对标题',
    seq: 3,
  });
  assert.deepEqual(parseSessionRenameValue({ title: 'x', seq: 0, extra: 'ignored' }), { title: 'x', seq: 0 });
});

test('rename value parser rejects malformed values without inventing an accepted title', () => {
  assert.equal(parseSessionRenameValue(null), null);
  assert.equal(parseSessionRenameValue({}), null);
  assert.equal(parseSessionRenameValue({ title: '', seq: 3 }), null);
  assert.equal(parseSessionRenameValue({ title: '   ', seq: 3 }), null);
  assert.equal(parseSessionRenameValue({ title: 42, seq: 3 }), null);
  assert.equal(parseSessionRenameValue({ title: 'ok' }), null);
  assert.equal(parseSessionRenameValue({ title: 'ok', seq: -1 }), null);
  assert.equal(parseSessionRenameValue({ title: 'ok', seq: 1.5 }), null);
  assert.equal(parseSessionRenameValue({ title: 'ok', seq: '3' }), null);
});

test('readback is verified only when the fresh list row carries the accepted title', () => {
  const renamed = summary({
    sessionId: 'session-new',
    title: 'P1-04c 核对标题',
    blank: true,
    updatedAt: 5000,
  });
  const other = summary({ sessionId: 'session-other', title: '别的会话' });
  const result = classifyRenameReadback([renamed, other], 'session-new', 'P1-04c 核对标题');
  assert.equal(result.kind, 'verified');
  assert.equal(result.item?.sessionId, 'session-new');
  assert.equal(result.actualTitle, 'P1-04c 核对标题');
});

test('readback flags a stale or different title as title-mismatch and never verified', () => {
  const stale = summary({ sessionId: 'session-new', title: '' });
  const result = classifyRenameReadback([stale], 'session-new', 'P1-04c 核对标题');
  assert.equal(result.kind, 'title-mismatch');
  assert.equal(result.actualTitle, '');
  assert.equal(result.item?.sessionId, 'session-new');

  const different = summary({ sessionId: 'session-new', title: '另一个标题' });
  assert.equal(classifyRenameReadback([different], 'session-new', 'P1-04c 核对标题').kind, 'title-mismatch');
});

test('readback treats a missing session id as missing rather than success', () => {
  const sessions = [summary({ sessionId: 'session-other', title: 'P1-04c 核对标题' })];
  const result = classifyRenameReadback(sessions, 'session-new', 'P1-04c 核对标题');
  assert.equal(result.kind, 'missing');
  assert.equal(result.item, null);
  assert.equal(result.actualTitle, '');
  assert.equal(classifyRenameReadback([], 'session-new', 'P1-04c 核对标题').kind, 'missing');
});

test('title-invalid maps to a visible-character hint and never says success', () => {
  const text = describeRenameFailure('session/title-invalid', 'session title must contain visible characters');
  assert.match(text, /标题无效/);
  assert.match(text, /可见字符/);
  assert.match(text, /未自动重试/);
  assert.doesNotMatch(text, /成功|已重命名/);
});

test('not-found and bad-request rejections have specific messages, no auto retry claim', () => {
  assert.match(describeRenameFailure('session/not-found', ''), /会话不存在|不可见/);
  assert.match(describeRenameFailure('gateway/bad-request', ''), /bad-request/);
  for (const code of ['session/not-found', 'gateway/bad-request', 'gateway/internal', 'weird/code', '']) {
    assert.match(describeRenameFailure(code, 'detail'), /未自动重试/);
  }
});

test('generic failure messages include a bounded server detail and code, without credentials', () => {
  const huge = 'x'.repeat(500);
  const text = describeRenameFailure('gateway/internal', huge);
  assert.match(text, /Host 重命名服务异常/);
  assert.match(text, /未自动重试/);
  assert.ok(text.length < 180);
  assert.match(describeRenameFailure('weird/code', '  detail here  '), /weird\/code/);
  assert.match(describeRenameFailure('weird/code', '  detail here  '), /detail here/);
});
