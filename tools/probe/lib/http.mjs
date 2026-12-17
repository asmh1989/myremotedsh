/**
 * Minimal raw HTTP and WebSocket-handshake clients for the pairing probe.
 * Built only on Node's `node:http` / `node:https` so the exact Host, Origin,
 * Cookie, and Sec-Fetch-Site headers sent by a browser can be reproduced.
 */
import http from 'node:http'
import https from 'node:https'
import { randomBytes } from 'node:crypto'

export const DEFAULT_TIMEOUT_MS = 15_000

/** Normalize a base origin/path into a URL without a trailing slash surprise. */
export function toUrl(base) {
  const url = base instanceof URL ? new URL(base.href) : new URL(String(base))
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') {
    // The probe targets a directly served origin. Keep only http(s) origin.
    return new URL(url.origin)
  }
  return url
}

function nodeHostname(url) {
  // URL.hostname keeps IPv6 brackets; node:http wants the bare address.
  return url.hostname.replace(/^\[|\]$/g, '')
}

/**
 * Perform one HTTP exchange with explicit control over every header.
 *
 * @param {string|URL} base - `http(s)://host:port` of the DSH web listener.
 * @param {{method?: string, path?: string, headers?: Record<string, string|undefined>, body?: string|Buffer|Uint8Array, timeoutMs?: number}} [options]
 * @returns {Promise<{status: number, headers: Record<string, any>, setCookies: string[], text: string, json: unknown}>}
 */
export function request(base, options = {}) {
  const target = toUrl(base)
  const transport = target.protocol === 'https:' ? https : http
  const method = options.method ?? 'GET'
  const path = options.path ?? '/'
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const headers = {}
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    if (value !== undefined) headers[name.toLowerCase()] = value
  }
  if (headers.host === undefined) headers.host = target.host
  let payload
  if (options.body !== undefined) {
    payload = typeof options.body === 'string'
      ? Buffer.from(options.body, 'utf8')
      : Buffer.isBuffer(options.body) ? options.body : Buffer.from(options.body)
    if (headers['content-length'] === undefined) headers['content-length'] = String(payload.byteLength)
  }
  if (headers.connection === undefined) headers.connection = 'close'

  return new Promise((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      req.destroy(new Error(`request timed out after ${timeoutMs} ms`))
    }, timeoutMs)
    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) reject(error)
      else resolve(value)
    }
    const req = transport.request({
      hostname: nodeHostname(target),
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      method,
      path,
      headers,
      agent: false,
    }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('error', (error) => finish(error))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8')
        let json
        try { json = JSON.parse(text) } catch { json = undefined }
        finish(null, {
          status: res.statusCode ?? 0,
          headers: res.headers,
          setCookies: Array.isArray(res.headers['set-cookie']) ? res.headers['set-cookie'] : [],
          text,
          json,
        })
      })
    })
    req.on('error', (error) => finish(error))
    if (payload !== undefined) req.write(payload)
    req.end()
  })
}

/**
 * Open a raw HTTP Upgrade request and report whether the server answered 101.
 * Does not send WebSocket frames or wait for application traffic. The socket
 * is destroyed as soon as the handshake outcome is known.
 *
 * @param {string|URL} base
 * @param {{cookie?: string, origin?: string|null, host?: string, path?: string, timeoutMs?: number}} [options]
 * @returns {Promise<{upgraded: boolean, status?: number, headers?: Record<string, any>, secWebSocketAccept?: boolean, body?: string, error?: string}>}
 */
export function wsHandshake(base, options = {}) {
  const target = toUrl(base)
  const transport = target.protocol === 'https:' ? https : http
  const timeoutMs = options.timeoutMs ?? 5_000
  const headers = {
    host: options.host ?? target.host,
    connection: 'Upgrade',
    upgrade: 'websocket',
    'sec-websocket-version': '13',
    'sec-websocket-key': randomBytes(16).toString('base64'),
  }
  if (options.origin !== null) headers.origin = options.origin ?? target.origin
  if (options.cookie) headers.cookie = options.cookie

  return new Promise((resolve) => {
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(value)
    }
    const req = transport.request({
      hostname: nodeHostname(target),
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      method: 'GET',
      path: options.path ?? '/api/remote.mux',
      headers,
      agent: false,
    })
    req.on('upgrade', (res, socket) => {
      const result = {
        upgraded: true,
        status: res.statusCode,
        headers: res.headers,
        secWebSocketAccept: Boolean(res.headers['sec-websocket-accept']),
      }
      socket.destroy()
      finish(result)
    })
    req.on('response', (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => finish({
        upgraded: false,
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8').slice(0, 200),
      }))
      res.on('error', (error) => finish({ upgraded: false, error: error.code ?? error.message }))
    })
    req.on('error', (error) => finish({ upgraded: false, error: error.code ?? error.message }))
    const timer = setTimeout(() => {
      req.destroy()
      finish({ upgraded: false, error: 'timeout' })
    }, timeoutMs)
    req.end()
  })
}
