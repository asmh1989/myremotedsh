import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEndpoint, isUsableEndpoint } from '../../app/entry/src/main/ets/core/endpoint.ts';

test('accepts the IP:port form shown in the product copy', () => {
  const result = normalizeEndpoint(' 192.168.1.8:3080 ');
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.endpoint, {
    origin: 'http://192.168.1.8:3080',
    host: '192.168.1.8',
    port: 3080,
    authority: '192.168.1.8:3080',
    input: '192.168.1.8:3080',
  });
  assert.equal(isUsableEndpoint(result.endpoint), true);
});

test('accepts http://, a trailing slash, hostnames and uppercase hosts', () => {
  const result = normalizeEndpoint('HTTP://My-PC.Local:3080/');
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.endpoint.origin, 'http://my-pc.local:3080');
  assert.equal(result.endpoint.authority, 'my-pc.local:3080');
});

test('canonicalizes default HTTP port 80 the same way WHATWG URL.origin does', () => {
  const result = normalizeEndpoint('http://192.168.1.8:80');
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.endpoint.origin, 'http://192.168.1.8');
  assert.equal(result.endpoint.authority, '192.168.1.8');
});

test('rejects an empty value', () => {
  const result = normalizeEndpoint('   ');
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.code, 'empty');
});

test('rejects non-HTTP schemes instead of silently downgrading', () => {
  for (const raw of ['https://192.168.1.8:3080', 'ws://192.168.1.8:3080', 'ftp://host:21']) {
    const result = normalizeEndpoint(raw);
    assert.equal(result.ok, false, raw);
    if (result.ok) continue;
    assert.equal(result.code, 'unsupported-scheme', raw);
  }
});

test('requires an explicit, valid port', () => {
  for (const [raw, code] of [
    ['192.168.1.8', 'invalid-format'],
    ['192.168.1.8:', 'invalid-port'],
    ['192.168.1.8:0', 'invalid-port'],
    ['192.168.1.8:65536', 'invalid-port'],
    ['192.168.1.8:abc', 'invalid-port'],
    ['192.168.1.8:03080', 'invalid-port'],
  ] as const) {
    const result = normalizeEndpoint(raw);
    assert.equal(result.ok, false, raw);
    if (result.ok) continue;
    assert.equal(result.code, code, raw);
  }
});

test('rejects loopback and wildcard addresses that a phone cannot use', () => {
  for (const raw of ['127.0.0.1:3080', '127.8.9.10:3080', 'localhost:3080', 'foo.localhost:3080']) {
    const result = normalizeEndpoint(raw);
    assert.equal(result.ok, false, raw);
    if (result.ok) continue;
    assert.equal(result.code, 'loopback', raw);
  }
  const wildcard = normalizeEndpoint('0.0.0.0:3080');
  assert.equal(wildcard.ok, false);
  if (wildcard.ok) return;
  assert.equal(wildcard.code, 'wildcard');
});

test('rejects malformed IPv4, IPv6 and hostnames in v1', () => {
  for (const raw of ['999.1.1.1:3080', '192.168.1:3080', '192.168.01.1:3080', '[fe80::1]:3080', 'bad_host:3080', '-bad.example:3080']) {
    const result = normalizeEndpoint(raw);
    assert.equal(result.ok, false, raw);
    if (result.ok) continue;
    assert.ok(result.code === 'invalid-host' || result.code === 'invalid-format', `${raw} -> ${result.code}`);
  }
});

test('rejects paths, query strings, fragments, userinfo and internal whitespace', () => {
  for (const raw of ['192.168.1.8:3080/ui', '192.168.1.8:3080?x=1', '192.168.1.8:3080#x', 'u@192.168.1.8:3080', '192.168.1.8 :3080']) {
    const result = normalizeEndpoint(raw);
    assert.equal(result.ok, false, raw);
  }
});
