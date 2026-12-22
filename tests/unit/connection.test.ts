import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ConnectionEpoch,
  WORKSPACE_MODE_NATIVE,
  WORKSPACE_MODE_WEB,
  canRetryPhase,
  describeConnectionPhase,
  makeSessionIdentity,
  parseWorkspaceMode,
} from '../../app/entry/src/main/ets/core/connection/session-context.ts';
import type { ConnectionPhase } from '../../app/entry/src/main/ets/core/connection/session-context.ts';
import {
  CREDENTIAL_ALIAS_PREFIX,
  credentialAliasFor,
  isHttpOrigin,
  isRemoteCookieName,
  isRemoteCookieValue,
} from '../../app/entry/src/main/ets/core/connection/credential.ts';

test('native is the default; legacy web value is tolerated for migration only', () => {
  assert.equal(parseWorkspaceMode(undefined), WORKSPACE_MODE_NATIVE);
  assert.equal(parseWorkspaceMode(''), WORKSPACE_MODE_NATIVE);
  assert.equal(parseWorkspaceMode('web'), WORKSPACE_MODE_WEB);
  assert.equal(parseWorkspaceMode('native'), WORKSPACE_MODE_NATIVE);
  assert.equal(parseWorkspaceMode('NATIVE'), WORKSPACE_MODE_NATIVE);
  assert.equal(parseWorkspaceMode('anything-else'), WORKSPACE_MODE_NATIVE);
});

test('ConnectionEpoch only accepts the latest non-zero generation', () => {
  const epoch = new ConnectionEpoch();
  assert.equal(epoch.current(), 0);
  assert.equal(epoch.isCurrent(0), false);
  const first = epoch.next();
  assert.equal(first, 1);
  assert.equal(epoch.isCurrent(first), true);
  const second = epoch.next();
  assert.equal(second, 2);
  assert.equal(epoch.isCurrent(first), false);
  assert.equal(epoch.isCurrent(second), true);
  assert.equal(epoch.current(), 2);
});

test('session identity carries origin, authority, login tag and generation only', () => {
  const identity = makeSessionIdentity('http://2.0.1.3:3082', '2.0.1.3:3082', 'login-1', 3);
  assert.deepEqual(identity, {
    origin: 'http://2.0.1.3:3082',
    authority: '2.0.1.3:3082',
    loginTag: 'login-1',
    generation: 3,
  });
  assert.equal(Object.keys(identity).includes('cookie'), false);
});

test('connection phase copy distinguishes 401 re-pair from 403 no-loop', () => {
  assert.match(describeConnectionPhase('unauthorized'), /重新配对/);
  assert.match(describeConnectionPhase('forbidden'), /信任/);
  assert.equal(describeConnectionPhase('forbidden').includes('重新配对'), false);
  assert.equal(describeConnectionPhase('protocol-error').includes('Web'), false);
});

test('only transient read phases are retryable', () => {
  const retryable: ConnectionPhase[] = ['idle', 'network-error', 'server-error', 'rate-limited'];
  const terminal: ConnectionPhase[] = [
    'probing', 'ready', 'unauthorized', 'forbidden', 'not-found', 'bad-media', 'protocol-error',
  ];
  for (const phase of retryable) {
    assert.equal(canRetryPhase(phase), true, phase);
  }
  for (const phase of terminal) {
    assert.equal(canRetryPhase(phase), false, phase);
  }
});

test('credential alias is fixed-length and isolates host+port origins', () => {
  const a = credentialAliasFor('http://2.0.1.3:3090');
  const b = credentialAliasFor('http://2.0.1.3:3091');
  const same = credentialAliasFor('http://2.0.1.3:3090');
  assert.equal(a, same);
  assert.notEqual(a, b);
  assert.ok(a.startsWith(CREDENTIAL_ALIAS_PREFIX));
  assert.equal(a.length, CREDENTIAL_ALIAS_PREFIX.length + 16);
  assert.ok(a.length <= 256);
  assert.equal(credentialAliasFor('http://[::1]:3080').length, a.length);
  assert.equal(credentialAliasFor('http://' + 'a'.repeat(250) + ':3080').length, a.length);
  assert.equal(a.includes('2.0.1.3'), false, 'alias does not embed the raw origin');
});

test('http origin validation rejects paths, queries and non-http schemes', () => {
  assert.equal(isHttpOrigin('http://2.0.1.3:3090'), true);
  assert.equal(isHttpOrigin('http://dsh.local:3080'), true);
  assert.equal(isHttpOrigin('https://2.0.1.3:3090'), false);
  assert.equal(isHttpOrigin('http://2.0.1.3:3090/'), false);
  assert.equal(isHttpOrigin('http://2.0.1.3:3090/api'), false);
  assert.equal(isHttpOrigin('http://2.0.1.3:3090?x=1'), false);
  assert.equal(isHttpOrigin('http://user@2.0.1.3:3090'), false);
  assert.equal(isHttpOrigin('http://'), false);
  assert.equal(isHttpOrigin(''), false);
});

test('remote cookie name and value shapes accept official formats and bound length', () => {
  assert.equal(isRemoteCookieName('dsh-remote-AbC_12-x'), true);
  assert.equal(isRemoteCookieName('dsh-auth-abc'), false);
  assert.equal(isRemoteCookieName('dsh-remote-'), false);
  assert.equal(isRemoteCookieName('dsh-remote-a b'), false);
  const v2 = 'v2.' + 'A'.repeat(280) + '.' + 'B'.repeat(43);
  assert.equal(isRemoteCookieValue(v2), true);
  const v3Long = 'v3.' + 'C'.repeat(740) + '.' + 'D'.repeat(43);
  assert.equal(isRemoteCookieValue(v3Long), true);
  assert.equal(isRemoteCookieValue('short'), false);
  assert.equal(isRemoteCookieValue('v2.' + 'A'.repeat(1100)), false);
  assert.equal(isRemoteCookieValue('v2.bad value'), false);
});
