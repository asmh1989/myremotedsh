import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRpcRequest,
  classifyHttpOutcome,
  isRetryableReadOutcome,
  isValidRpcMethod,
  parseRpcResponse,
  rpcCorrelationMatches,
  rpcPathFor,
} from '../../app/entry/src/main/ets/core/protocol/rpc.ts';
import {
  buildMuxCancel,
  buildMuxEnd,
  buildMuxItem,
  buildMuxOpen,
  isTerminalMuxFrame,
  isValidMuxEndpoint,
  parseMuxServerFrame,
} from '../../app/entry/src/main/ets/core/protocol/mux.ts';

test('builds the official client-request envelope with exact field names', () => {
  const text = buildRpcRequest('rpc-1', 'session/list', { request: {} });
  assert.deepEqual(JSON.parse(text), {
    type: 'client-request',
    rpcId: 'rpc-1',
    method: 'session/list',
    payload: { args: { request: {} } },
  });
});

test('validates canonical RPC endpoints and rejects traversal or empty segments', () => {
  assert.equal(isValidRpcMethod('session/list'), true);
  assert.equal(isValidRpcMethod('workspace/list'), true);
  assert.equal(isValidRpcMethod('pluginEvents/follow'), true);
  assert.equal(isValidRpcMethod('$events/result'), true);
  assert.equal(isValidRpcMethod(''), false);
  assert.equal(isValidRpcMethod('session/'), false);
  assert.equal(isValidRpcMethod('/session/list'), false);
  assert.equal(isValidRpcMethod('session/../workspace'), false);
  assert.equal(isValidRpcMethod('session/list?x=1'), false);
  assert.equal(rpcPathFor('session/list'), '/api/session/list');
});

test('parses a server-response success envelope', () => {
  const outcome = parseRpcResponse(JSON.stringify({
    type: 'server-response',
    rpcId: 'rpc-1',
    result: { ok: true, value: { items: [] } },
  }));
  assert.equal(outcome.ok, true);
  assert.equal(outcome.problem, '');
  assert.equal(outcome.response?.rpcId, 'rpc-1');
  assert.equal(outcome.response?.result.ok, true);
  if (outcome.response?.result.ok === true) {
    assert.deepEqual(outcome.response.result.value, { items: [] });
  }
  assert.equal(rpcCorrelationMatches(outcome, 'rpc-1'), true);
  assert.equal(rpcCorrelationMatches(outcome, 'rpc-2'), false);
});

test('accepts a success envelope with no value and a null value', () => {
  const absent = parseRpcResponse(JSON.stringify({
    type: 'server-response', rpcId: 'a', result: { ok: true },
  }));
  assert.equal(absent.ok, true);
  assert.equal(absent.response?.result.ok, true);
  if (absent.response?.result.ok === true) {
    assert.equal(absent.response.result.value, null);
  }
  const explicitNull = parseRpcResponse(JSON.stringify({
    type: 'server-response', rpcId: 'a', result: { ok: true, value: null },
  }));
  assert.equal(explicitNull.ok, true);
});

test('passes through a business failure inside HTTP 200', () => {
  const outcome = parseRpcResponse(JSON.stringify({
    type: 'server-response',
    rpcId: 'rpc-1',
    result: {
      ok: false,
      error: { code: 'gateway/bad-request', message: 'bad argument', details: { field: 'request' } },
    },
  }));
  assert.equal(outcome.ok, true);
  assert.equal(outcome.response?.result.ok, false);
  if (outcome.response?.result.ok === false) {
    assert.equal(outcome.response.result.error.code, 'gateway/bad-request');
    assert.equal(outcome.response.result.error.message, 'bad argument');
    assert.deepEqual(outcome.response.result.error.details, { field: 'request' });
  }
});

test('tolerates absent error details by normalizing to an empty object', () => {
  const outcome = parseRpcResponse(JSON.stringify({
    type: 'server-response',
    rpcId: 'rpc-1',
    result: { ok: false, error: { code: 'x/y', message: 'm' } },
  }));
  assert.equal(outcome.ok, true);
  if (outcome.response?.result.ok === false) {
    assert.deepEqual(outcome.response.result.error.details, {});
  }
});

test('rejects malformed RPC envelopes with a short, value-free problem', () => {
  const cases: string[] = [
    '',
    'not json',
    '[]',
    'null',
    JSON.stringify({ type: 'client-request', rpcId: 'a', result: { ok: true } }),
    JSON.stringify({ type: 'server-response', result: { ok: true } }),
    JSON.stringify({ type: 'server-response', rpcId: '', result: { ok: true } }),
    JSON.stringify({ type: 'server-response', rpcId: 'a' }),
    JSON.stringify({ type: 'server-response', rpcId: 'a', result: { ok: 'yes' } }),
    JSON.stringify({ type: 'server-response', rpcId: 'a', result: { ok: false } }),
    JSON.stringify({ type: 'server-response', rpcId: 'a', result: { ok: false, error: { code: '', message: 'm' } } }),
    JSON.stringify({ type: 'server-response', rpcId: 'a', result: { ok: false, error: { code: 'c', message: 'm', details: ['x'] } } }),
  ];
  for (const text of cases) {
    const outcome = parseRpcResponse(text);
    assert.equal(outcome.ok, false, text);
    assert.equal(outcome.response, null, text);
    assert.ok(outcome.problem.length > 0);
    assert.ok(!outcome.problem.includes('not json'), 'diagnostic never echoes body text');
    assert.equal(rpcCorrelationMatches(outcome, 'a'), false);
  }
});

test('classifies HTTP status outcomes without treating redirects as success', () => {
  assert.equal(classifyHttpOutcome(200), 'none');
  assert.equal(classifyHttpOutcome(204), 'none');
  assert.equal(classifyHttpOutcome(302), 'redirect');
  assert.equal(classifyHttpOutcome(401), 'unauthorized');
  assert.equal(classifyHttpOutcome(403), 'forbidden');
  assert.equal(classifyHttpOutcome(404), 'not-found');
  assert.equal(classifyHttpOutcome(405), 'method-not-allowed');
  assert.equal(classifyHttpOutcome(415), 'unsupported-media');
  assert.equal(classifyHttpOutcome(429), 'rate-limited');
  assert.equal(classifyHttpOutcome(503), 'server');
  assert.equal(classifyHttpOutcome(418), 'unexpected');
});

test('only safe reads may be retried, and never after 401/403 or redirects', () => {
  assert.equal(isRetryableReadOutcome('server', true), true);
  assert.equal(isRetryableReadOutcome('rate-limited', true), true);
  assert.equal(isRetryableReadOutcome('server', false), false);
  assert.equal(isRetryableReadOutcome('unauthorized', true), false);
  assert.equal(isRetryableReadOutcome('forbidden', true), false);
  assert.equal(isRetryableReadOutcome('redirect', true), false);
});

test('builds all four official mux client frames', () => {
  assert.deepEqual(JSON.parse(buildMuxOpen('s1', 'session/follow', { request: { sessionId: 'x' } })), {
    type: 'open',
    streamId: 's1',
    endpoint: 'session/follow',
    payload: { args: { request: { sessionId: 'x' } } },
  });
  assert.deepEqual(JSON.parse(buildMuxItem('s1', { x: 1 })), {
    type: 'item', streamId: 's1', value: { x: 1 },
  });
  assert.deepEqual(JSON.parse(buildMuxEnd('s1')), { type: 'end', streamId: 's1' });
  assert.deepEqual(JSON.parse(buildMuxCancel('s1')), { type: 'cancel', streamId: 's1' });
});

test('validates mux endpoints including the internal $events stream', () => {
  assert.equal(isValidMuxEndpoint('session/control'), true);
  assert.equal(isValidMuxEndpoint('session/follow'), true);
  assert.equal(isValidMuxEndpoint('$events'), true);
  assert.equal(isValidMuxEndpoint(''), false);
  assert.equal(isValidMuxEndpoint('a/../b'), false);
  assert.equal(isValidMuxEndpoint('a b'), false);
});

test('parses Host item/end/error frames', () => {
  const item = parseMuxServerFrame(JSON.stringify({
    type: 'item', streamId: 's1', value: { type: 'baseline', value: {} },
  }));
  assert.equal(item.ok, true);
  assert.equal(item.frame?.type, 'item');
  assert.equal(item.frame?.streamId, 's1');
  assert.equal(item.frame?.hasValue, true);
  assert.deepEqual(item.frame?.value, { type: 'baseline', value: {} });
  assert.equal(isTerminalMuxFrame(item.frame!), false);

  const itemNoValue = parseMuxServerFrame(JSON.stringify({ type: 'item', streamId: 's1' }));
  assert.equal(itemNoValue.ok, true);
  assert.equal(itemNoValue.frame?.hasValue, false);
  assert.equal(itemNoValue.frame?.value, null);

  const end = parseMuxServerFrame(JSON.stringify({ type: 'end', streamId: 's1' }));
  assert.equal(end.ok, true);
  assert.equal(isTerminalMuxFrame(end.frame!), true);

  const failure = parseMuxServerFrame(JSON.stringify({
    type: 'error',
    streamId: 's1',
    error: { code: 'gateway/internal', message: 'boom', details: { endpoint: 'session/follow' } },
  }));
  assert.equal(failure.ok, true);
  assert.equal(failure.frame?.type, 'error');
  assert.equal(failure.frame?.error?.code, 'gateway/internal');
  assert.equal(isTerminalMuxFrame(failure.frame!), true);
});

test('rejects malformed mux server frames', () => {
  const cases: string[] = [
    '',
    'oops',
    '[]',
    '{}',
    JSON.stringify({ type: 'open', streamId: 's1', endpoint: 'session/list', payload: { args: {} } }),
    JSON.stringify({ type: 'item', streamId: '' }),
    JSON.stringify({ type: 'item', streamId: 7, value: 1 }),
    JSON.stringify({ type: 'weird', streamId: 's1' }),
    JSON.stringify({ type: 'error', streamId: 's1' }),
    JSON.stringify({ type: 'error', streamId: 's1', error: { code: '', message: 'm' } }),
    JSON.stringify({ type: 'error', streamId: 's1', error: { code: 'c', message: 'm', details: [] } }),
  ];
  for (const text of cases) {
    const outcome = parseMuxServerFrame(text);
    assert.equal(outcome.ok, false, text);
    assert.equal(outcome.frame, null, text);
    assert.ok(outcome.problem.length > 0);
  }
});
