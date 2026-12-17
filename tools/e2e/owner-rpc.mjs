#!/usr/bin/env node
/**
 * Owner-side helper for the device E2E test.
 *
 * Redeems the official one-time launch token for an owner Cookie, then uses
 * the same owner Remote RPC the DSH Web settings page uses to list and decide
 * pairing requests. Tokens, cookies and pairing secrets are never printed.
 *
 * Usage:
 *   node tools/e2e/owner-rpc.mjs list [--owner-url-file <path>]
 *   node tools/e2e/owner-rpc.mjs allow --code <8 chars> [--owner-url-file <path>]
 *   node tools/e2e/owner-rpc.mjs deny --code <8 chars> [--owner-url-file <path>]
 *   node tools/e2e/owner-rpc.mjs allow --id <id> [--owner-url-file <path>]
 */
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const command = args[0] ?? 'list';
function flag(name) {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  return args[index + 1];
}
const ownerUrlFile = flag('--owner-url-file') ?? join(tmpdir(), 'dsh-remote-e2e', 'owner-url.txt');
const ownerUrl = new URL(readFileSync(ownerUrlFile, 'utf8').trim());
const token = ownerUrl.searchParams.get('token');
if (!token) throw new Error('owner-url.txt does not contain a token');
const origin = ownerUrl.origin;

const login = await fetch(`${origin}/?token=${encodeURIComponent(token)}`, {
  redirect: 'manual',
  headers: { accept: 'text/html', 'sec-fetch-site': 'none' },
});
const loginCookies = login.headers.getSetCookie().map((value) => value.split(';')[0]);
if (login.status !== 303 || loginCookies.length === 0) {
  throw new Error(`owner login failed with HTTP ${login.status}`);
}
const ownerCookie = loginCookies.join('; ');

async function ownerRpc(method, payloadArgs) {
  const response = await fetch(`${origin}/api/${method}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin,
      'sec-fetch-site': 'same-origin',
      cookie: ownerCookie,
    },
    body: JSON.stringify({
      type: 'client-request',
      rpcId: crypto.randomUUID(),
      method,
      payload: { args: payloadArgs },
    }),
  });
  const text = await response.text();
  if (response.status !== 200) {
    throw new Error(`${method} failed with HTTP ${response.status}`);
  }
  const envelope = JSON.parse(text);
  if (envelope.result?.ok !== true) {
    throw new Error(`${method} RPC failed: ${JSON.stringify(envelope.result?.error ?? envelope.error)}`);
  }
  return envelope.result.value;
}

if (command === 'list') {
  const value = await ownerRpc('remoteConnection/pairingRequests', {});
  const requests = value.requests ?? [];
  console.log(JSON.stringify({
    origin,
    pollIntervalMs: value.pollIntervalMs,
    count: requests.length,
    requests: requests.map((request) => ({
      id: request.id,
      code: request.code,
      authority: request.authority,
      sourceIp: request.sourceIp,
      expiresInMs: request.expiresInMs,
    })),
  }, null, 2));
} else if (command === 'allow' || command === 'deny') {
  const value = await ownerRpc('remoteConnection/pairingRequests', {});
  const requests = value.requests ?? [];
  const code = flag('--code')?.toUpperCase();
  const id = flag('--id');
  const target = requests.find((request) => (id && request.id === id) || (code && request.code === code));
  if (!target) {
    console.error(`no pending request matches ${id ? `id=${id}` : `code=${code ?? '(missing --code)'}`}`);
    process.exit(2);
  }
  if (code && target.code !== code) {
    console.error('code mismatch');
    process.exit(2);
  }
  const decision = command === 'allow' ? 'allow' : 'deny';
  const result = await ownerRpc('remoteConnection/decidePairing', { id: target.id, decision });
  console.log(JSON.stringify({
    decision,
    result,
    matchedCode: target.code,
    authority: target.authority,
  }));
} else {
  console.error('usage: owner-rpc.mjs list | allow --code <code> | deny --code <code>');
  process.exit(2);
}
