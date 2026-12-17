/**
 * Pure helpers for the official DSH remote pairing protocol.
 *
 * Wire reference (DSH 0.3.0-rc.3, client-remote-connection):
 *   POST /pairing/request  { id, secret } -> ticket
 *   POST /pairing/status   { id, secret } -> { status } (+ Set-Cookie on completed)
 *   POST /pairing/cancel   { id, secret } -> { status }
 *
 * Nothing in this file talks to the network. The pairing service owns HTTP,
 * timers and Web cookie injection; this module validates the wire values and
 * computes protocol deadlines/delays so it can be tested independently.
 */

export const PAIRING_REQUEST_PATH: string = '/pairing/request';
export const PAIRING_STATUS_PATH: string = '/pairing/status';
export const PAIRING_CANCEL_PATH: string = '/pairing/cancel';

export const PAIRING_REQUEST_TIMEOUT_MS: number = 10000;
export const PAIRING_MAX_RETRIES: number = 3;
export const PAIRING_RETRY_MAX_DELAY_MS: number = 10000;
export const PAIRING_DEFAULT_POLL_MS: number = 2000;
export const PAIRING_DEFAULT_TTL_MS: number = 300000;

const UUID_PATTERN: RegExp = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SECRET_PATTERN: RegExp = /^[A-Za-z0-9_-]{43}$/;
const CODE_PATTERN: RegExp = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/;
const COOKIE_PATTERN: RegExp = /dsh-remote-[A-Za-z0-9_-]+=[A-Za-z0-9._~-]+/g;

export type PairingWireStatus =
  | 'pending'
  | 'denied'
  | 'cancelled'
  | 'expired'
  | 'slow-down'
  | 'completed'
  | 'unavailable';

export interface PairingCredential {
  readonly id: string;
  readonly secret: string;
}

export interface PairingTicket extends PairingCredential {
  readonly code: string;
  /** Listener-protocol origin the ticket was created for. */
  readonly authority: string;
  readonly sourceIp: string | null;
  readonly expiresInMs: number;
  readonly pollIntervalMs: number;
}

/** Loose DTO mirroring JSON.parse output; validate before trusting. */
export interface PairingTicketDto {
  id?: string;
  secret?: string;
  code?: string;
  authority?: string;
  sourceIp?: string | null;
  expiresInMs?: number;
  pollIntervalMs?: number;
}

export interface PairingStatusDto {
  status?: string;
}

export interface RemoteCookie {
  readonly name: string;
  readonly value: string;
  /** `name=value`, suitable for the Cookie header or WebCookieManager. */
  readonly pair: string;
  readonly path: string;
  readonly maxAgeSeconds: number | null;
}

function isPositiveInteger(value: number | undefined): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function base64UrlEncode(bytes: Uint8Array): string {
  const alphabet: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let output: string = '';
  let index: number = 0;
  while (index + 2 < bytes.length) {
    const triple: number = (bytes[index] << 16) | (bytes[index + 1] << 8) | bytes[index + 2];
    output += alphabet[(triple >>> 18) & 63];
    output += alphabet[(triple >>> 12) & 63];
    output += alphabet[(triple >>> 6) & 63];
    output += alphabet[triple & 63];
    index += 3;
  }
  const remaining: number = bytes.length - index;
  if (remaining === 1) {
    const first: number = bytes[index];
    output += alphabet[(first >>> 2) & 63];
    output += alphabet[(first << 4) & 63];
  } else if (remaining === 2) {
    const first: number = bytes[index];
    const second: number = bytes[index + 1];
    output += alphabet[(first >>> 2) & 63];
    output += alphabet[((first << 4) | (second >>> 4)) & 63];
    output += alphabet[(second << 2) & 63];
  }
  return output;
}

/**
 * Mirror the official browser's credential generation: 16 random bytes form a
 * UUIDv4, the next 32 random bytes form an unpadded base64url secret (43
 * characters). Callers must supply at least 48 cryptographically random bytes.
 */
export function credentialFromRandomBytes(random: Uint8Array): PairingCredential | null {
  if (random.length < 48) {
    return null;
  }
  const idBytes: Uint8Array = random.slice(0, 16);
  idBytes[6] = (idBytes[6] & 0x0f) | 0x40;
  idBytes[8] = (idBytes[8] & 0x3f) | 0x80;
  let hex: string = '';
  for (let index = 0; index < idBytes.length; index++) {
    hex += idBytes[index].toString(16).padStart(2, '0');
  }
  const id: string = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const secret: string = base64UrlEncode(random.slice(16, 48));
  if (!UUID_PATTERN.test(id) || !SECRET_PATTERN.test(secret)) {
    return null;
  }
  return { id, secret };
}

/** Validate the private ticket returned by `/pairing/request`. */
export function parsePairingTicket(
  raw: PairingTicketDto | null,
  expected: PairingCredential,
  expectedAuthority: string,
): PairingTicket | null {
  if (raw === null || typeof raw !== 'object') {
    return null;
  }
  if (raw.id !== expected.id || raw.secret !== expected.secret) {
    return null;
  }
  if (typeof raw.code !== 'string' || !CODE_PATTERN.test(raw.code)) {
    return null;
  }
  if (typeof raw.authority !== 'string' || raw.authority.length === 0) {
    return null;
  }
  if (raw.authority.toLowerCase() !== expectedAuthority.toLowerCase()) {
    return null;
  }
  if (raw.sourceIp !== null && typeof raw.sourceIp !== 'string') {
    return null;
  }
  if (!isPositiveInteger(raw.expiresInMs) || !isPositiveInteger(raw.pollIntervalMs)) {
    return null;
  }
  return {
    id: raw.id,
    secret: raw.secret,
    code: raw.code,
    authority: raw.authority,
    sourceIp: raw.sourceIp === null ? null : raw.sourceIp,
    expiresInMs: raw.expiresInMs as number,
    pollIntervalMs: raw.pollIntervalMs as number,
  };
}

export function parsePairingStatus(raw: PairingStatusDto | null): PairingWireStatus | null {
  if (raw === null || typeof raw !== 'object' || typeof raw.status !== 'string') {
    return null;
  }
  switch (raw.status) {
    case 'pending':
    case 'denied':
    case 'cancelled':
    case 'expired':
    case 'slow-down':
    case 'completed':
    case 'unavailable':
      return raw.status;
    default:
      return null;
  }
}

export function isTerminalWireStatus(status: PairingWireStatus): boolean {
  return status === 'denied' || status === 'cancelled' || status === 'expired';
}

/** Official client retries 429, 5xx and transport failures; other 4xx stop. */
export function isRecoverableHttpStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * Exponential retry delay after `failures` failed attempts. Returns null once
 * the retry budget is exhausted. Matches the official client's formula:
 * min(retryMaxDelayMs, pollIntervalMs * 2^failures).
 */
export function nextRetryDelayMs(
  failures: number,
  pollIntervalMs: number,
  maxRetries: number,
  retryMaxDelayMs: number,
): number | null {
  if (failures >= maxRetries) {
    return null;
  }
  const safePoll: number = Math.max(1, pollIntervalMs);
  const safeMax: number = Math.max(safePoll, retryMaxDelayMs);
  return Math.min(safeMax, safePoll * Math.pow(2, failures));
}

export function formatPairingCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code;
}

/** Countdown shown on the native waiting screen, rounded up like the web UI. */
export function formatCountdown(remainingMs: number): string {
  const seconds: number = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes: number = Math.floor(seconds / 60);
  const rest: number = seconds % 60;
  return `${minutes.toString().padStart(2, '0')}:${rest.toString().padStart(2, '0')}`;
}

/**
 * Extract the official Remote cookie from a Set-Cookie value (or a raw
 * `cookies` header string). Only the cookie name is matched, never an
 * applicant-supplied secret or display code.
 */
export function extractRemoteCookie(raw: string): RemoteCookie | null {
  if (raw.length === 0) {
    return null;
  }
  COOKIE_PATTERN.lastIndex = 0;
  const match: RegExpExecArray | null = COOKIE_PATTERN.exec(raw);
  if (match === null) {
    return null;
  }
  const pair: string = match[0];
  const equals: number = pair.indexOf('=');
  if (equals <= 0) {
    return null;
  }
  const name: string = pair.slice(0, equals);
  const value: string = pair.slice(equals + 1);
  const tail: string = raw.slice(match.index + pair.length);
  const maxAgeMatch: RegExpExecArray | null = /(?:^|;)\s*Max-Age=(\d+)/i.exec(tail);
  const pathMatch: RegExpExecArray | null = /(?:^|;)\s*Path=([^;\s,]+)/i.exec(tail);
  const maxAgeSeconds: number | null = maxAgeMatch === null ? null : Number(maxAgeMatch[1]);
  const path: string = pathMatch === null ? '/' : pathMatch[1];
  return {
    name,
    value,
    pair,
    path,
    maxAgeSeconds: maxAgeSeconds !== null && Number.isSafeInteger(maxAgeSeconds) && maxAgeSeconds > 0
      ? maxAgeSeconds : null,
  };
}

/**
 * Build the cookie value handed to ArkWeb's WebCookieManager. The session
 * cookie is HttpOnly on the wire; the native layer is allowed to set it while
 * page JavaScript must not read it.
 */
export function cookieValueForWeb(cookie: RemoteCookie, includeHttpOnly: boolean = true): string {
  let value: string = `${cookie.pair}; Path=${cookie.path}`;
  if (cookie.maxAgeSeconds !== null) {
    value += `; Max-Age=${cookie.maxAgeSeconds}`;
  }
  if (includeHttpOnly) {
    value += '; HttpOnly';
  }
  value += '; SameSite=Strict';
  return value;
}

/** Coarse recovery budget for transient pairing failures. */
export interface RetryPlan {
  readonly failures: number;
  readonly maxRetries: number;
  readonly pollIntervalMs: number;
  readonly retryMaxDelayMs: number;
}

export function initialRetryPlan(pollIntervalMs: number = PAIRING_DEFAULT_POLL_MS): RetryPlan {
  return {
    failures: 0,
    maxRetries: PAIRING_MAX_RETRIES,
    pollIntervalMs: Math.max(1, pollIntervalMs),
    retryMaxDelayMs: PAIRING_RETRY_MAX_DELAY_MS,
  };
}

/** Return a plan for one more retry, or null when the budget is spent. */
export function consumeRetry(plan: RetryPlan): { readonly delayMs: number; readonly plan: RetryPlan } | null {
  const delayMs: number | null = nextRetryDelayMs(
    plan.failures, plan.pollIntervalMs, plan.maxRetries, plan.retryMaxDelayMs,
  );
  if (delayMs === null) {
    return null;
  }
  return {
    delayMs,
    plan: {
      failures: plan.failures + 1,
      maxRetries: plan.maxRetries,
      pollIntervalMs: plan.pollIntervalMs,
      retryMaxDelayMs: plan.retryMaxDelayMs,
    },
  };
}
