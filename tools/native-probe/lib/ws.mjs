/**
 * A tiny RFC 6455 text-frame WebSocket client for the DSH Remote mux.
 *
 * Why not Node's global WebSocket: the WHATWG API offers no way to set a
 * Cookie or Origin header, which is exactly what this probe must control.
 * This client uses `node:http`'s `upgrade` event for the handshake and
 * implements masking, frame parsing, ping/pong and close locally. It does not
 * request any extension and does not support compressed frames: the server
 * only uses permessage-deflate if the client offers it.
 *
 * No logging happens here. Cookie values are only written to the socket.
 */
import http from 'node:http'
import https from 'node:https'
import { createHash, randomBytes } from 'node:crypto'
import { constants as zlibConstants, inflateRawSync } from 'node:zlib'
import { sleep } from './http.mjs'

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
const MAX_BUFFERED_FRAME = 16 * 1024 * 1024

function encodeClientFrame(opcode, payload) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(payload ?? '', 'utf8')
  const length = data.length
  let header
  if (length < 126) {
    header = Buffer.alloc(2)
    header[1] = 0x80 | length
  } else if (length < 65536) {
    header = Buffer.alloc(4)
    header[1] = 0x80 | 126
    header.writeUInt16BE(length, 2)
  } else {
    header = Buffer.alloc(10)
    header[1] = 0x80 | 127
    header.writeBigUInt64BE(BigInt(length), 2)
  }
  header[0] = 0x80 | opcode
  const mask = randomBytes(4)
  const masked = Buffer.allocUnsafe(length)
  for (let i = 0; i < length; i += 1) masked[i] = data[i] ^ mask[i & 3]
  return Buffer.concat([header, mask, masked])
}

/**
 * A live logical mux socket. `t` fields are milliseconds since connect.
 */
export class MuxConnection {
  /**
   * @param {import('node:stream').Duplex} socket
   * @param {Buffer|undefined} head - bytes already read after the HTTP upgrade
   * @param {{autoPong?: boolean}} options
   */
  constructor(socket, head, options = {}) {
    this.socket = socket
    this.autoPong = options.autoPong !== false
    this.deflate = options.deflate === true
    this.t0 = Date.now()
    this.events = []
    this.messages = []
    this.outbound = []
    this.buffer = Buffer.alloc(0)
    this.fragments = []
    this.fragmentOpcode = 0
    this.fragmentCompressed = false
    this.compressedFrames = 0
    this.inflatedFrames = 0
    this.closed = false
    this.closedAt = null
    this.closeFrame = null
    this.transportError = null
    this.closeSent = false
    this.protocolError = null
    this._lastPing = null

    socket.on('data', (chunk) => this._onData(chunk))
    socket.on('error', (error) => {
      this.transportError = error.code ?? error.message
      this.events.push({ dir: 'in', kind: 'transport-error', t: this._now(), code: this.transportError })
    })
    socket.on('close', () => {
      this.closed = true
      this.closedAt = this._now()
      this.events.push({ dir: 'in', kind: 'transport-close', t: this.closedAt })
    })
    if (head !== undefined && head.length > 0) this._onData(head)
  }

  _now() {
    return Date.now() - this.t0
  }

  _recordOutbound(kind, bytes, extra = {}) {
    this.outbound.push({ t: this._now(), kind, bytes, ...extra })
  }

  _sendFrame(opcode, payload, { record = true, extra = {} } = {}) {
    if (this.socket.destroyed) return
    const frame = encodeClientFrame(opcode, payload)
    this.socket.write(frame)
    if (record) this._recordOutbound(opcode === 0x1 ? 'text' : opcode === 0x8 ? 'close' : opcode === 0x9 ? 'ping' : opcode === 0xa ? 'pong' : 'binary', frame.length, extra)
  }

  sendText(text, extra = {}) {
    this._sendFrame(0x1, Buffer.from(text, 'utf8'), { extra })
  }

  sendBinary(buffer) {
    this._sendFrame(0x2, Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer), { extra: { bytesPayload: Buffer.byteLength(buffer) } })
  }

  sendJson(value, extra = {}) {
    const text = JSON.stringify(value)
    this.sendText(text, { streamId: value?.streamId, frameType: value?.type, bytesPayload: Buffer.byteLength(text), ...extra })
  }

  open(streamId, endpoint, payload) {
    this.sendJson({ type: 'open', streamId, endpoint, payload })
  }

  cancel(streamId) {
    this.sendJson({ type: 'cancel', streamId })
  }

  end(streamId) {
    this.sendJson({ type: 'end', streamId })
  }

  item(streamId, value) {
    this.sendJson({ type: 'item', streamId, value })
  }

  /** Send a masked WebSocket close frame (the server should echo and end TCP). */
  close(code = 1000, reason = '') {
    if (this.closeSent || this.socket.destroyed) return
    this.closeSent = true
    const reasonBytes = Buffer.from(reason, 'utf8')
    const payload = Buffer.alloc(2 + reasonBytes.length)
    payload.writeUInt16BE(code, 0)
    reasonBytes.copy(payload, 2)
    this._sendFrame(0x8, payload)
  }

  destroy() {
    try { this.socket.destroy() } catch { /* ignore */ }
  }

  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk])
    for (;;) {
      if (this.buffer.length < 2) return
      const b0 = this.buffer[0]
      const b1 = this.buffer[1]
      const fin = (b0 & 0x80) !== 0
      const rsv = b0 & 0x70
      const opcode = b0 & 0x0f
      const masked = (b1 & 0x80) !== 0
      let length = b1 & 0x7f
      let offset = 2
      if (length === 126) {
        if (this.buffer.length < 4) return
        length = this.buffer.readUInt16BE(2)
        offset = 4
      } else if (length === 127) {
        if (this.buffer.length < 10) return
        const big = this.buffer.readBigUInt64BE(2)
        if (big > BigInt(MAX_BUFFERED_FRAME)) {
          this.protocolError = 'server frame exceeds local probe buffer limit'
          this.destroy()
          return
        }
        length = Number(big)
        offset = 10
      }
      if (length > MAX_BUFFERED_FRAME) {
        this.protocolError = 'server frame exceeds local probe buffer limit'
        this.destroy()
        return
      }
      let maskKey
      if (masked) {
        if (this.buffer.length < offset + 4) return
        maskKey = this.buffer.subarray(offset, offset + 4)
        offset += 4
      }
      if (this.buffer.length < offset + length) return
      const payload = Buffer.from(this.buffer.subarray(offset, offset + length))
      if (masked) for (let i = 0; i < length; i += 1) payload[i] ^= maskKey[i & 3]
      this.buffer = this.buffer.subarray(offset + length)
      this._onFrame({ fin, rsv, opcode, payload })
    }
  }

  _onFrame({ fin, rsv, opcode, payload }) {
    const t = this._now()
    const isDataOpcode = opcode === 0x1 || opcode === 0x2 || opcode === 0x0
    // permessage-deflate sets RSV1 on the first frame of a compressed message.
    const compressed = rsv === 0x40 && this.deflate && isDataOpcode
    if (rsv !== 0 && !compressed) {
      this.protocolError = `RSV bits set (${rsv}) without a negotiated extension`
      this.events.push({ dir: 'in', kind: 'protocol-error', t, detail: this.protocolError })
      this.destroy()
      return
    }
    // Control frames (0x8 close, 0x9 ping, 0xA pong) are never fragmented.
    if (opcode === 0x9) {
      this._lastPing = t
      this.events.push({ dir: 'in', kind: 'ping', t, bytes: payload.length })
      if (this.autoPong) {
        this._sendFrame(0xa, payload)
        this.events.push({ dir: 'out', kind: 'pong', t: this._now(), bytes: payload.length })
      }
      return
    }
    if (opcode === 0xa) {
      this.events.push({ dir: 'in', kind: 'pong', t, bytes: payload.length })
      return
    }
    if (opcode === 0x8) {
      let code = null
      let reason = ''
      if (payload.length >= 2) {
        code = payload.readUInt16BE(0)
        reason = payload.subarray(2).toString('utf8')
      }
      this.closeFrame = { code, reason, t }
      this.events.push({ dir: 'in', kind: 'close', t, code, reason, bytes: payload.length })
      if (!this.closeSent) {
        this.closeSent = true
        this._sendFrame(0x8, payload, { extra: { echo: true } })
      }
      try { this.socket.end() } catch { /* ignore */ }
      return
    }
    if (opcode === 0x1 || opcode === 0x2) {
      if (!fin) {
        this.fragments = [payload]
        this.fragmentOpcode = opcode
        this.fragmentCompressed = compressed
        return
      }
      this._deliver(opcode, this._maybeInflate(payload, compressed, t), t, compressed)
      return
    }
    if (opcode === 0x0) {
      if (this.fragmentOpcode === 0) {
        this.protocolError = 'continuation frame without an open fragmented message'
        this.destroy()
        return
      }
      this.fragments.push(payload)
      if (!fin) return
      const whole = Buffer.concat(this.fragments)
      const originalOpcode = this.fragmentOpcode
      const wasCompressed = this.fragmentCompressed
      this.fragments = []
      this.fragmentOpcode = 0
      this.fragmentCompressed = false
      this._deliver(originalOpcode, this._maybeInflate(whole, wasCompressed, t), t, wasCompressed)
      return
    }
    this.events.push({ dir: 'in', kind: 'unknown-opcode', t, opcode, bytes: payload.length })
  }

  _maybeInflate(payload, compressed, t) {
    if (!compressed) return payload
    this.compressedFrames += 1
    try {
      // RFC 7692 strips the 4-byte 00 00 ff ff sync-flush tail and does not
      // finish the DEFLATE stream. Node's sync inflater needs finishFlush
      // Z_SYNC_FLUSH for that shape. This is sufficient for the first message
      // of a context-takeover connection (used only by the negotiation probe
      // to read one control baseline frame).
      const inflated = inflateRawSync(payload, { finishFlush: zlibConstants.Z_SYNC_FLUSH })
      this.inflatedFrames += 1
      this.events.push({ dir: 'in', kind: 'compressed-frame', t, compressedBytes: payload.length, inflatedBytes: inflated.length })
      return inflated
    } catch (error) {
      this.protocolError = `permessage-deflate inflate failed: ${error.code ?? error.message}`
      this.events.push({ dir: 'in', kind: 'protocol-error', t, detail: this.protocolError })
      this.destroy()
      return Buffer.alloc(0)
    }
  }

  _deliver(opcode, payload, t, compressed = false) {
    if (opcode === 0x2) {
      this.events.push({ dir: 'in', kind: 'binary', t, bytes: payload.length })
      this.messages.push({ t, binary: true, bytes: payload.length, base64: payload.toString('base64') })
      return
    }
    const text = payload.toString('utf8')
    let json
    let parseError = null
    try { json = JSON.parse(text) } catch (error) { parseError = String(error?.message ?? error) }
    const message = { t, bytes: payload.length, text, json, parseError, compressed }
    this.messages.push(message)
    this.events.push({
      dir: 'in', kind: 'text', t, bytes: payload.length, compressed,
      frameType: json && typeof json === 'object' ? json.type : undefined,
      streamId: json && typeof json === 'object' ? json.streamId : undefined,
    })
  }

  /** Text frames whose parsed JSON passes `predicate`, searching from `from`. */
  async waitFor(predicate, timeoutMs = 5_000, from = 0) {
    const started = Date.now()
    for (;;) {
      for (let i = from; i < this.messages.length; i += 1) {
        const message = this.messages[i]
        if (message.json !== undefined && predicate(message, i)) return { message, index: i }
      }
      if (Date.now() - started >= timeoutMs) return undefined
      await sleep(15)
    }
  }

  async waitUntil(condition, timeoutMs = 5_000) {
    const started = Date.now()
    for (;;) {
      if (condition()) return true
      if (Date.now() - started >= timeoutMs) return false
      await sleep(15)
    }
  }

  async waitClosed(timeoutMs = 12_000) {
    const started = Date.now()
    while (!this.closed && Date.now() - started < timeoutMs) await sleep(20)
    return this.closed
  }

  /** Application text frames addressed to one logical stream. */
  streamMessages(streamId, from = 0) {
    return this.messages.filter((message, index) => index >= from && message.json?.streamId === streamId)
  }

  eventCounts() {
    const counts = {}
    for (const event of this.events) {
      const key = `${event.dir}:${event.kind}`
      counts[key] = (counts[key] ?? 0) + 1
    }
    return counts
  }

  pingSummary() {
    const pings = this.events.filter((event) => event.kind === 'ping')
    const pongs = this.events.filter((event) => event.kind === 'pong')
    return {
      pings: pings.map((event) => ({ t: event.t, bytes: event.bytes })),
      pongsSent: pongs.length,
    }
  }
}

/**
 * Perform the HTTP Upgrade handshake for GET /api/remote.mux.
 *
 * @param {string|URL} origin
 * @param {{path?: string, cookie?: string, originHeader?: string|null, autoPong?: boolean, timeoutMs?: number, secFetchSite?: string, extensions?: string}} options
 * @returns {Promise<{kind: 'upgraded'|'rejected'|'error', status?: number, headers?: Record<string, any>, body?: string, error?: string, ms: number, requestHeaders: Record<string, string|null>, acceptValid?: boolean, client?: MuxConnection}>}
 */
export function connectMux(origin, options = {}) {
  const target = origin instanceof URL ? origin : new URL(origin)
  const path = options.path ?? '/api/remote.mux'
  const timeoutMs = options.timeoutMs ?? 8_000
  const key = randomBytes(16).toString('base64')
  const originHeader = options.originHeader === undefined ? target.origin : options.originHeader
  const headers = {
    host: target.host,
    connection: 'Upgrade',
    upgrade: 'websocket',
    'sec-websocket-version': '13',
    'sec-websocket-key': key,
  }
  if (originHeader !== null) headers.origin = originHeader
  if (options.cookie !== undefined) headers.cookie = options.cookie
  if (options.secFetchSite !== undefined) headers['sec-fetch-site'] = options.secFetchSite
  if (options.extensions !== undefined) headers['sec-websocket-extensions'] = options.extensions

  const requestHeaders = {
    host: target.host,
    path,
    origin: originHeader,
    'sec-fetch-site': options.secFetchSite ?? null,
    connection: 'Upgrade',
    upgrade: 'websocket',
    'sec-websocket-version': '13',
    'sec-websocket-key': '<client random 16 bytes, base64, not logged>',
    'sec-websocket-extensions': options.extensions ?? null,
    cookie: options.cookie === undefined ? '<absent>' : '<present>',
  }
  const transport = target.protocol === 'https:' ? https : http
  const started = Date.now()
  return new Promise((resolve) => {
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ ms: Date.now() - started, requestHeaders, ...value })
    }
    const req = transport.request({
      hostname: target.hostname.replace(/^\[|\]$/g, ''),
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      method: 'GET',
      path,
      headers,
      agent: false,
    })
    const timer = setTimeout(() => {
      req.destroy()
      finish({ kind: 'error', error: `handshake timed out after ${timeoutMs} ms` })
    }, timeoutMs)
    req.on('upgrade', (res, socket, head) => {
      const expected = createHash('sha1').update(`${key}${WS_GUID}`).digest('base64')
      const accept = res.headers['sec-websocket-accept']
      const acceptValid = typeof accept === 'string' && accept === expected
      const negotiatedDeflate = /permessage-deflate/i.test(String(res.headers['sec-websocket-extensions'] ?? ''))
      const client = new MuxConnection(socket, head, {
        autoPong: options.autoPong,
        deflate: (options.inflate ?? (options.extensions !== undefined)) && negotiatedDeflate,
      })
      finish({ kind: 'upgraded', status: res.statusCode ?? 101, headers: res.headers, acceptValid, client })
    })
    req.on('response', (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('error', (error) => finish({ kind: 'error', error: error.code ?? error.message }))
      res.on('end', () => {
        try { req.destroy() } catch { /* ignore */ }
        finish({
          kind: 'rejected', status: res.statusCode ?? 0, headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        })
      })
    })
    req.on('error', (error) => finish({ kind: 'error', error: error.code ?? error.message }))
    req.end()
  })
}
