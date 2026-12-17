/**
 * Wire helpers for the anonymous pairing endpoints, the owner Remote RPCs,
 * and the Remote browser cookie. No third-party modules are used.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { request } from './http.mjs'

export const PAIRING_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
export const PAIRING_CODE_PATTERN = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/
export const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * Generate the applicant-held credential the same way the anonymous browser
 * page does: a version-4 UUID plus 32 random bytes encoded as unpadded
 * base64url (43 characters).
 */
export function newCredential() {
  return {
    id: randomUUID(),
    secret: randomBytes(32).toString('base64url'),
  }
}

/** The only body shape every pairing endpoint accepts (strict; no extra keys). */
export function pairingBody(credential) {
  return JSON.stringify({ id: credential.id, secret: credential.secret })
}

/** Cookie name Remote derives from the normalized listener origin. */
export function remoteCookieName(authority) {
  return 'dsh-remote-' + createHash('sha256').update(authority).digest('base64url')
}

/**
 * Cookie name the Token provider derives. Its HTTP audience is the bare
 * `url.host` authority; an HTTPS listener hashes the full origin instead.
 */
export function tokenCookieName(authority) {
  return 'dsh-auth-' + createHash('sha256').update(authority).digest('base64url')
}

/** First `name=value` pair of a Set-Cookie string, or undefined. */
export function cookiePair(setCookie) {
  if (typeof setCookie !== 'string' || setCookie.length === 0) return undefined
  const at = setCookie.indexOf(';')
  return at === -1 ? setCookie : setCookie.slice(0, at)
}

/** All `name=value` pairs from Set-Cookie strings, joined for a Cookie header. */
export function cookieHeader(setCookies) {
  const pairs = (setCookies ?? []).map(cookiePair).filter(Boolean)
  return pairs.length === 0 ? undefined : pairs.join('; ')
}

/** Split one Set-Cookie into its value and trimmed attributes. */
export function parseSetCookie(setCookie) {
  if (typeof setCookie !== 'string') return undefined
  const parts = setCookie.split(';').map((part) => part.trim())
  const pair = parts.shift() ?? ''
  const at = pair.indexOf('=')
  if (at <= 0) return undefined
  return {
    name: pair.slice(0, at),
    value: pair.slice(at + 1),
    attributes: parts,
  }
}

/**
 * Decode the unencrypted payload of a Remote cookie without verifying its
 * HMAC. The probe only reports payload metadata, never the raw cookie.
 *
 * @param {string} cookieHeaderValue - one `name=value` pair or a full Cookie header
 */
export function decodeRemoteCookie(cookieHeaderValue) {
  const name = cookieHeaderValue.split('=', 1)[0]
  const value = cookieHeaderValue.slice(cookieHeaderValue.indexOf('=') + 1).trim()
  const parts = value.split('.')
  if (parts.length !== 3) throw new Error('remote cookie value does not have three dot-separated parts')
  const [version, payloadPart, signature] = parts
  if (!/^v[123]$/.test(version)) throw new Error('unexpected remote cookie version prefix')
  let payload
  try {
    payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'))
  } catch {
    throw new Error('remote cookie payload is not base64url JSON')
  }
  return { name, version, payload, signatureLength: signature.length }
}

/**
 * POST one of the three anonymous pairing operations. The defaults model the
 * same-origin browser `fetch` from the login page: JSON content type, matching
 * Origin, and Sec-Fetch-Site: same-origin.
 */
export async function pairingPost(base, operation, credential, options = {}) {
  if (!['request', 'status', 'cancel'].includes(operation)) throw new Error(`unknown pairing operation: ${operation}`)
  const headers = {
    'content-type': 'application/json',
    origin: new URL(base).origin,
    'sec-fetch-site': 'same-origin',
    ...options.headers,
  }
  return request(base, {
    method: 'POST',
    path: `/pairing/${operation}`,
    headers,
    body: options.body ?? pairingBody(credential),
    timeoutMs: options.timeoutMs,
  })
}

/**
 * Call one owner RemoteCollection RPC through Connection's shared `/api`
 * transport. `endpoint` is the full method name such as
 * `remoteConnection/pairingRequests`.
 */
export async function ownerRpc(base, ownerCookie, endpoint, args = {}, options = {}) {
  const origin = new URL(base).origin
  const body = JSON.stringify({
    type: 'client-request',
    rpcId: randomUUID(),
    method: endpoint,
    payload: { args },
  })
  const headers = {
    'content-type': 'application/json',
    origin,
    'sec-fetch-site': 'same-origin',
    cookie: ownerCookie,
    ...options.headers,
  }
  if (headers.cookie === undefined) delete headers.cookie
  const response = await request(base, {
    method: 'POST',
    path: `/api/${endpoint}`,
    headers,
    body,
    timeoutMs: options.timeoutMs,
  })
  let envelope
  try { envelope = JSON.parse(response.text) } catch { envelope = undefined }
  return {
    status: response.status,
    envelope,
    result: envelope?.result,
    text: response.status === 200 ? undefined : response.text.slice(0, 200),
  }
}

/**
 * Redeem the one launch token printed by `dsh web` for a browser owner Cookie.
 * Mirrors a top-level browser navigation: GET `/?token=...`, no Origin, and
 * `Sec-Fetch-Site: none`. A successful exchange is a 303 to `./` with Set-Cookie.
 *
 * The token never appears in thrown errors.
 */
export async function loginOwner(base, token) {
  if (!SECRET_PATTERN.test(token ?? '')) throw new Error('owner launch token has an unexpected format')
  const response = await request(base, {
    method: 'GET',
    path: `/?token=${encodeURIComponent(token)}`,
    headers: {
      accept: 'text/html',
      'sec-fetch-site': 'none',
    },
  })
  return {
    status: response.status,
    location: response.headers.location,
    setCookies: response.setCookies,
    cookie: cookieHeader(response.setCookies),
  }
}

/**
 * A compact, secret-free summary of a JSON response body for assertion
 * messages and the evidence report. Ticket codes, ids, secrets, and cookies
 * are deliberately not included.
 */
export function publicSummary(response) {
  const body = response?.json
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const out = {}
    for (const key of ['status', 'ok']) if (key in body) out[key] = body[key]
    if (body.error && typeof body.error === 'object' && typeof body.error.code === 'string') out.errorCode = body.error.code
    return out
  }
  return typeof response?.text === 'string' ? response.text.slice(0, 80) : undefined
}
