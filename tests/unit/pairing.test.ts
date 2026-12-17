import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  credentialFromRandomBytes,
  parsePairingTicket,
  parsePairingStatus,
  isTerminalWireStatus,
  isRecoverableHttpStatus,
  nextRetryDelayMs,
  initialRetryPlan,
  consumeRetry,
  formatPairingCode,
  formatCountdown,
  extractRemoteCookie,
  cookieValueForWeb,
  type PairingCredential,
  type PairingTicketDto,
} from '../../app/entry/src/main/ets/core/pairing.ts';

const deterministicRandom: Uint8Array = Uint8Array.from({ length: 48 }, (_, i: number) => i);

test('generates an official-format UUIDv4 and 43-character base64url secret', () => {
  const credential = credentialFromRandomBytes(deterministicRandom);
  assert.notEqual(credential, null);
  if (credential === null) return;
  assert.match(credential.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(credential.secret, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(credential.id, '00010203-0405-4607-8809-0a0b0c0d0e0f');
  assert.equal(credential.secret, 'EBESExQVFhcYGRobHB0eHyAhIiMkJSYnKCkqKywtLi8');
  assert.equal(credentialFromRandomBytes(new Uint8Array(47)), null);
});

function validTicket(expected: PairingCredential): PairingTicketDto {
  return {
    id: expected.id,
    secret: expected.secret,
    code: 'ABCD2345',
    authority: 'http://192.168.1.8:3080',
    sourceIp: '192.168.1.9',
    expiresInMs: 300000,
    pollIntervalMs: 2000,
  };
}

test('validates and accepts a genuine-shape pairing ticket', () => {
  const credential = credentialFromRandomBytes(deterministicRandom);
  assert.notEqual(credential, null);
  if (credential === null) return;
  const ticket = parsePairingTicket(validTicket(credential), credential, 'http://192.168.1.8:3080');
  assert.notEqual(ticket, null);
  assert.equal(ticket?.code, 'ABCD2345');
  assert.equal(ticket?.pollIntervalMs, 2000);
  assert.equal(ticket?.sourceIp, '192.168.1.9');
});

test('rejects a ticket with mismatched credentials, authority, code or numbers', () => {
  const credential = credentialFromRandomBytes(deterministicRandom) as PairingCredential;
  const cases: Array<(t: PairingTicketDto) => void> = [
    t => { t.id = '00000000-0000-4000-8000-000000000000'; },
    t => { t.secret = 'A'.repeat(43); },
    t => { t.authority = 'http://attacker.example:3080'; },
    t => { t.code = 'O0I1ABCD'; },
    t => { t.code = 'ABCD234'; },
    t => { t.expiresInMs = 0; },
    t => { t.pollIntervalMs = -1; },
    t => { t.sourceIp = 42 as unknown as string; },
  ];
  for (const mutate of cases) {
    const raw = validTicket(credential);
    mutate(raw);
    assert.equal(parsePairingTicket(raw, credential, 'http://192.168.1.8:3080'), null);
  }
  assert.equal(parsePairingTicket(null, credential, 'http://192.168.1.8:3080'), null);
});

test('parses only known wire statuses and identifies terminal ones', () => {
  assert.equal(parsePairingStatus({ status: 'pending' }), 'pending');
  assert.equal(parsePairingStatus({ status: 'completed' }), 'completed');
  assert.equal(parsePairingStatus({ status: 'slow-down' }), 'slow-down');
  assert.equal(parsePairingStatus({ status: 'approved' }), null);
  assert.equal(parsePairingStatus({ status: 'what' }), null);
  assert.equal(parsePairingStatus(null), null);
  assert.equal(isTerminalWireStatus('denied'), true);
  assert.equal(isTerminalWireStatus('expired'), true);
  assert.equal(isTerminalWireStatus('pending'), false);
  assert.equal(isTerminalWireStatus('completed'), false);
});

test('matches official retry policy: 429/5xx recoverable, exponential delay capped', () => {
  assert.equal(isRecoverableHttpStatus(429), true);
  assert.equal(isRecoverableHttpStatus(500), true);
  assert.equal(isRecoverableHttpStatus(503), true);
  assert.equal(isRecoverableHttpStatus(400), false);
  assert.equal(isRecoverableHttpStatus(404), false);
  assert.equal(nextRetryDelayMs(0, 2000, 3, 10000), 2000);
  assert.equal(nextRetryDelayMs(1, 2000, 3, 10000), 4000);
  assert.equal(nextRetryDelayMs(2, 2000, 3, 10000), 8000);
  assert.equal(nextRetryDelayMs(3, 2000, 3, 10000), null);
  assert.equal(nextRetryDelayMs(2, 6000, 3, 10000), 10000);
  let plan = initialRetryPlan(2000);
  const delays: number[] = [];
  for (let i = 0; i < 3; i++) {
    const next = consumeRetry(plan);
    assert.notEqual(next, null);
    if (next === null) break;
    delays.push(next.delayMs);
    plan = next.plan;
  }
  assert.deepEqual(delays, [2000, 4000, 8000]);
  assert.equal(consumeRetry(plan), null);
});

test('formats pairing code and countdown for humans', () => {
  assert.equal(formatPairingCode('ABCD2345'), 'ABCD 2345');
  assert.equal(formatPairingCode('SHORT'), 'SHORT');
  assert.equal(formatCountdown(300000), '05:00');
  assert.equal(formatCountdown(61001), '01:02');
  assert.equal(formatCountdown(1000), '00:01');
  assert.equal(formatCountdown(0), '00:00');
  assert.equal(formatCountdown(-10), '00:00');
});

const sampleSetCookie: string =
  'dsh-remote-5Bq4c3JxS2W-J4x2m0VqM7fHk0pQ1F8g5lQxqXvD0a=abc.eyJ2ZXJzaW9uIjoyfQ.def_ghi-JKL; ' +
  'Max-Age=2592000; Path=/; Expires=Sat, 16 Jan 2027 09:00:00 GMT; HttpOnly; SameSite=Strict';

test('extracts the official Remote cookie and its persistence attributes', () => {
  const cookie = extractRemoteCookie(sampleSetCookie);
  assert.notEqual(cookie, null);
  if (cookie === null) return;
  assert.equal(cookie.name, 'dsh-remote-5Bq4c3JxS2W-J4x2m0VqM7fHk0pQ1F8g5lQxqXvD0a');
  assert.equal(cookie.pair, 'dsh-remote-5Bq4c3JxS2W-J4x2m0VqM7fHk0pQ1F8g5lQxqXvD0a=abc.eyJ2ZXJzaW9uIjoyfQ.def_ghi-JKL');
  assert.equal(cookie.maxAgeSeconds, 2592000);
  assert.equal(cookie.path, '/');
  const value = cookieValueForWeb(cookie);
  assert.match(value, /^dsh-remote-[A-Za-z0-9_-]+=[^;]+; Path=\/; Max-Age=2592000; HttpOnly; SameSite=Strict$/);
});

test('handles cookie header values without attributes and ignores unrelated cookies', () => {
  const bare = extractRemoteCookie('dsh-remote-test=abc.def.ghi');
  assert.notEqual(bare, null);
  assert.equal(bare?.pair, 'dsh-remote-test=abc.def.ghi');
  assert.equal(bare?.maxAgeSeconds, null);
  assert.equal(bare?.path, '/');
  assert.equal(extractRemoteCookie('theme=dark; session=abc'), null);
  assert.equal(extractRemoteCookie(''), null);
});
