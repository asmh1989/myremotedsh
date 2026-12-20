/**
 * P2-06 T10: pure cookie-consistency rules for the official Web workspace.
 *
 * The WebView cookie jar is only a cache of whatever the last page request
 * persisted; it is never the source of truth. `credentialStore.load(origin)`
 * is. Before every Web navigation we compare the same-origin cookie header
 * returned by `WebCookieManager.fetchCookieSync(origin + '/')` against that
 * stored credential:
 *   - no credential for this exact origin -> `expired` (never navigate);
 *   - the jar holds exactly this origin's stored `dsh-remote-*` name/value ->
 *     `reuse` (no needless re-injection);
 *   - missing, stale or duplicate value -> `inject` the stored credential
 *     with `configCookieSync` before the first document request.
 *
 * Only one origin's header is ever inspected. Cookie values are never logged,
 * returned in UI state or embedded in error messages.
 */

import { isHttpOrigin, isRemoteCookieName, isRemoteCookieValue } from './credential.ts';

export type WorkspaceCookieAction = 'reuse' | 'inject' | 'expired';

/** The minimum credential shape needed for a same-origin cookie comparison. */
export interface WorkspaceCookieIdentity {
  readonly origin: string;
  readonly name: string;
  readonly value: string;
}

export interface WorkspaceCookiePair {
  readonly name: string;
  readonly value: string;
}

/** One origin-scoped `Cookie` header as returned by fetchCookieSync. */
export interface OriginCookieHeader {
  readonly origin: string;
  readonly header: string;
}

/** Parse a single `Cookie` header into name/value pairs (tolerant, never throws). */
export function parseWorkspaceCookieHeader(header: string): WorkspaceCookiePair[] {
  const pairs: WorkspaceCookiePair[] = [];
  if (typeof header !== 'string' || header.length === 0) {
    return pairs;
  }
  const parts: string[] = header.split(';');
  for (let index = 0; index < parts.length; index++) {
    const part: string = parts[index].trim();
    const equals: number = part.indexOf('=');
    if (equals <= 0) {
      continue;
    }
    const name: string = part.slice(0, equals).trim();
    const value: string = part.slice(equals + 1).trim();
    if (name.length === 0) {
      continue;
    }
    pairs.push({ name: name, value: value });
  }
  return pairs;
}

/**
 * True only when the header contains this origin's remote cookie name with
 * exactly the stored value. A same-name pair with another value, or no pair
 * at all, means the jar must be re-injected. Remote cookies with other names
 * (other authorities) are not this origin's credential and are ignored here.
 */
export function workspaceCookieMatchesStored(
  header: string,
  credential: WorkspaceCookieIdentity,
): boolean {
  const pairs: WorkspaceCookiePair[] = parseWorkspaceCookieHeader(header);
  let matched: number = 0;
  for (let index = 0; index < pairs.length; index++) {
    if (pairs[index].name !== credential.name) {
      continue;
    }
    if (pairs[index].value !== credential.value) {
      return false;
    }
    matched += 1;
  }
  return matched > 0;
}

/**
 * Decide how to navigate for one origin using only the cookie header fetched
 * for that exact origin. Never returns or logs cookie material.
 */
export function decideWorkspaceCookie(
  origin: string,
  credential: WorkspaceCookieIdentity | null,
  existingHeader: string,
): WorkspaceCookieAction {
  if (!isHttpOrigin(origin) || credential === null || credential.origin !== origin) {
    return 'expired';
  }
  if (!isRemoteCookieName(credential.name) || !isRemoteCookieValue(credential.value)) {
    return 'expired';
  }
  return workspaceCookieMatchesStored(existingHeader, credential) ? 'reuse' : 'inject';
}

/**
 * Pure view over an origin-keyed jar: only the entry whose origin equals the
 * target origin is consulted, so a matching cookie stored under another
 * origin (other port, other host) can never authorize reuse here.
 */
export function decideWorkspaceCookieFromJar(
  origin: string,
  credential: WorkspaceCookieIdentity | null,
  jar: ReadonlyArray<OriginCookieHeader>,
): WorkspaceCookieAction {
  let header: string = '';
  for (let index = 0; index < jar.length; index++) {
    if (jar[index].origin !== origin) {
      continue;
    }
    const part: string = jar[index].header.trim();
    if (part.length === 0) {
      continue;
    }
    header = header.length === 0 ? part : `${header}; ${part}`;
  }
  return decideWorkspaceCookie(origin, credential, header);
}
