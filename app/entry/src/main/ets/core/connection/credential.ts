/**
 * Pure credential-key and cookie-shape rules (no platform APIs).
 *
 * Credentials are stored per exact normalized origin (scheme + host + port).
 * The Asset Store alias is a fixed-length hash of that origin; the full origin
 * is kept in the record's local metadata and compared exactly on load, so two
 * ports on the same host never share a credential.
 */

export const CREDENTIAL_ALIAS_PREFIX: string = 'dsh.remote.v1|';
export const ORIGIN_MAX_CHARS: number = 300;
export const COOKIE_VALUE_MAX_CHARS: number = 1024;

function hash32(input: string, seed: number): string {
  let hash: number = seed >>> 0;
  for (let index = 0; index < input.length; index++) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** Normalized http origins this client accepts (no path, query or fragment). */
export function isHttpOrigin(origin: string): boolean {
  if (typeof origin !== 'string' || !origin.startsWith('http://')) {
    return false;
  }
  if (origin.length <= 7 || origin.length > ORIGIN_MAX_CHARS) {
    return false;
  }
  const authorityAndMore: string = origin.slice('http://'.length);
  return authorityAndMore.length > 0
    && !authorityAndMore.includes('/') && !authorityAndMore.includes('?')
    && !authorityAndMore.includes('#') && !authorityAndMore.includes('@')
    && !authorityAndMore.includes(' ');
}

/** Official Remote cookie names only (`dsh-remote-<authority-derived id>`). */
export function isRemoteCookieName(name: string): boolean {
  if (typeof name !== 'string' || !name.startsWith('dsh-remote-') || name.length <= 11 || name.length > 128) {
    return false;
  }
  for (let index = 11; index < name.length; index++) {
    const code: number = name.charCodeAt(index);
    const ok: boolean = (code >= 48 && code <= 57) || (code >= 65 && code <= 90)
      || (code >= 97 && code <= 122) || code === 95 || code === 45;
    if (!ok) {
      return false;
    }
  }
  return true;
}

/**
 * Cookie value shape: URL-safe base64url/dot token. v2 values are ~290 bytes,
 * v3 values for long hostnames can approach 750; the store limit is 1024.
 */
export function isRemoteCookieValue(value: string): boolean {
  if (typeof value !== 'string' || value.length < 8 || value.length > COOKIE_VALUE_MAX_CHARS) {
    return false;
  }
  for (let index = 0; index < value.length; index++) {
    const code: number = value.charCodeAt(index);
    const ok: boolean = (code >= 48 && code <= 57) || (code >= 65 && code <= 90)
      || (code >= 97 && code <= 122) || code === 46 || code === 95 || code === 126 || code === 45;
    if (!ok) {
      return false;
    }
  }
  return true;
}

/** Stable, short, unencrypted lookup key for one origin (never a cookie value). */
export function credentialAliasFor(origin: string): string {
  return `${CREDENTIAL_ALIAS_PREFIX}${hash32(origin, 0x811c9dc5)}${hash32(origin, 0x9e3779b9)}`;
}
