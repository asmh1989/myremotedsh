/**
 * Wire-evidence hygiene helpers. Nothing here logs; every helper returns a
 * JSON-safe, secret-free description of wire metadata.
 *
 * Rules used by this probe:
 *  - cookie values, launch tokens, pairing secrets and pairing codes never enter
 *    an evidence object in the first place (they live only in local variables);
 *  - response `set-cookie` / request `cookie` headers are reduced to metadata;
 *  - filesystem paths that carry the probe runtime are replaced by placeholders;
 *  - a final leak scan refuses to write evidence containing any secret value.
 */
import { createHash } from 'node:crypto'

export function truncate(text, max = 400) {
  const value = String(text ?? '')
  return value.length <= max ? value : `${value.slice(0, max)}…(${value.length} chars total)`
}

/** Hash a cookie name/value without keeping the value. Used only for equality checks. */
export function fingerprint(value) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 16)
}

/** Remove cookies from a headers object; keep every other header as a string. */
export function safeHeaders(headers) {
  const out = {}
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (name === 'set-cookie' || name === 'cookie') continue
    out[name] = Array.isArray(value) ? value.map(String) : String(value)
  }
  return out
}

/** Metadata for one Set-Cookie string; the value itself is never returned. */
export function setCookieMeta(setCookies) {
  return (setCookies ?? []).map((raw) => {
    const parts = String(raw).split(';').map((part) => part.trim())
    const pair = parts.shift() ?? ''
    const eq = pair.indexOf('=')
    const name = eq > 0 ? pair.slice(0, eq) : '<malformed>'
    const value = eq > 0 ? pair.slice(eq + 1) : ''
    const attrs = {}
    for (const part of parts) {
      const at = part.indexOf('=')
      const key = (at === -1 ? part : part.slice(0, at)).trim().toLowerCase()
      const val = at === -1 ? true : part.slice(at + 1).trim()
      attrs[key] = val
    }
    const versionMatch = /^v([123])\./.exec(value)
    return {
      name,
      valueShape: versionMatch ? `v${versionMatch[1]}.<base64url payload>.<base64url hmac>` : '<redacted>',
      valueLength: value.length,
      attributes: {
        httpOnly: attrs.httponly === true,
        secure: attrs.secure === true,
        sameSite: attrs.samesite ?? null,
        path: attrs.path ?? null,
        maxAgeSeconds: attrs['max-age'] !== undefined ? Number(attrs['max-age']) : null,
        expiresPresent: attrs.expires !== undefined,
      },
      rawAttributeNames: Object.keys(attrs).sort(),
    }
  })
}

/** First `name=value` pair of each Set-Cookie string (keep in memory only). */
export function cookiePairs(setCookies) {
  return (setCookies ?? []).map((raw) => String(raw).split(';', 1)[0]).filter((pair) => pair.includes('='))
}

/** Cookie `name=value` pairs from a Cookie request header. */
export function parseCookieHeader(header) {
  return String(header ?? '').split(';').map((part) => part.trim()).filter((part) => part.includes('='))
}

/** If `cookieHeader` contains exactly one cookie name, return its name; else a count. */
export function cookieHeaderSummary(header) {
  if (header === undefined) return { present: false }
  const pairs = parseCookieHeader(header)
  return {
    present: true,
    count: pairs.length,
    names: pairs.map((pair) => pair.slice(0, pair.indexOf('='))),
    valueLengths: pairs.map((pair) => pair.length - pair.indexOf('=') - 1),
  }
}

/** Decode the dotted Remote cookie value shape without exposing it. */
export function remoteCookieShape(cookiePair) {
  if (typeof cookiePair !== 'string') return null
  const eq = cookiePair.indexOf('=')
  if (eq <= 0) return null
  const name = cookiePair.slice(0, eq)
  const value = cookiePair.slice(eq + 1)
  const parts = value.split('.')
  if (parts.length !== 3) return { name, valueParts: parts.length, validShape: false }
  let payload
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
  } catch {
    return { name, valueParts: 3, validShape: false, payloadDecoded: false }
  }
  const keys = Object.keys(payload ?? {}).sort()
  const safePayload = {}
  for (const key of keys) {
    if (key === 'deviceId') safePayload[key] = '<uuid-shaped>'
    else if (key === 'authority') safePayload[key] = payload[key]
    else if (key === 'issuedAt' || key === 'expiresAt' || key === 'loginAt') safePayload[key] = payload[key]
    else if (key === 'version') safePayload[key] = payload[key]
    else if (typeof payload[key] === 'string' && payload[key].length >= 32) safePayload[key] = `<${payload[key].length}-char value>`
    else safePayload[key] = payload[key]
  }
  return {
    name,
    validShape: /^v[123]$/.test(parts[0]) && parts[2].length > 0,
    version: parts[0],
    payloadKeys: keys,
    payload: safePayload,
    signatureLength: parts[2].length,
    // No raw payload/signature: only its decoded, already-non-secret metadata.
  }
}

/**
 * Deep-copy a JSON value replacing literal runtime paths with placeholders.
 * `pathPairs` is an array of `[literal, placeholder]`; longest literal first.
 */
export function scrubPaths(value, pathPairs) {
  const pairs = [...pathPairs].sort((a, b) => b[0].length - a[0].length)
  const walk = (node) => {
    if (typeof node === 'string') {
      let out = node
      for (const [literal, placeholder] of pairs) {
        if (!literal) continue
        out = out.split(literal).join(placeholder)
        // Windows JSON uses doubled backslashes only after stringify; the raw
        // in-memory strings use single backslashes. Support both spellings.
        const doubled = literal.replace(/\\/g, '\\\\')
        if (doubled !== literal) out = out.split(doubled).join(placeholder)
      }
      return out
    }
    if (Array.isArray(node)) return node.map(walk)
    if (node !== null && typeof node === 'object') {
      const out = {}
      for (const [key, child] of Object.entries(node)) out[key] = walk(child)
      return out
    }
    return node
  }
  return walk(value)
}

/**
 * Throw if any registered secret text appears in the serialized evidence.
 * Secrets are compared literally; `secrets` is `[{label, value}]` with values
 * held only in memory by the caller. Never include the secret in the error.
 */
export function assertNoSecrets(text, secrets) {
  for (const { label, value } of secrets) {
    if (typeof value !== 'string' || value.length < 6) continue
    if (text.includes(value)) throw new Error(`evidence leak guard: serialized evidence contains secret "${label}"`)
    // JSON escaping turns backslashes into pairs; secrets are URL-safe here,
    // but also check the JSON-escaped form just in case.
    const escaped = JSON.stringify(value).slice(1, -1)
    if (escaped !== value && text.includes(escaped)) {
      throw new Error(`evidence leak guard: serialized evidence contains escaped secret "${label}"`)
    }
  }
  if (/(?:[?&]token=)[A-Za-z0-9_-]{20,}/.test(text)) throw new Error('evidence leak guard: serialized evidence looks like an owner launch URL')
}
