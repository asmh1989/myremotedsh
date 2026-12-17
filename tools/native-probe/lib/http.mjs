/**
 * Minimal raw HTTP helpers with explicit control over every request header.
 * Only Node built-ins are used (node:http / node:https).
 *
 * Nothing in this module prints. Cookie values returned here are meant to stay
 * in memory; callers must never put them into evidence.
 */
import http from 'node:http'
import https from 'node:https'

export const DEFAULT_TIMEOUT_MS = 15_000

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function transportFor(url) {
  return url.protocol === 'https:' ? https : http
}

function hostnameOf(url) {
  return url.hostname.replace(/^\[|\]$/g, '')
}

/**
 * One HTTP exchange.
 *
 * @param {string|URL} origin - `http(s)://host:port`
 * @param {{method?: string, path?: string, headers?: Record<string, string|undefined>, body?: string|Buffer, timeoutMs?: number}} options
 * @returns {Promise<{status: number, headers: Record<string, any>, setCookies: string[], text: string, json: any, ms: number}>}
 */
export function rawRequest(origin, options = {}) {
  const target = origin instanceof URL ? origin : new URL(origin)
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
    payload = Buffer.isBuffer(options.body) ? options.body : Buffer.from(String(options.body), 'utf8')
    if (headers['content-length'] === undefined) headers['content-length'] = String(payload.byteLength)
  }
  if (headers.connection === undefined) headers.connection = 'close'
  const started = Date.now()

  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) reject(error)
      else resolve(value)
    }
    const timer = setTimeout(() => {
      req.destroy(new Error(`HTTP request timed out after ${timeoutMs} ms`))
      finish(new Error(`HTTP request timed out after ${timeoutMs} ms`))
    }, timeoutMs)
    const req = transportFor(target).request({
      hostname: hostnameOf(target),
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
          ms: Date.now() - started,
        })
      })
    })
    req.on('error', (error) => finish(error))
    if (payload !== undefined) req.write(payload)
    req.end()
  })
}
