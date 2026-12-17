#!/usr/bin/env node
/**
 * P0-05 same-origin mock DSH Remote mux server (RFC 6455, zero third-party deps).
 *
 * Purpose: after the real DSH instance on 2.0.1.3:3092 is stopped, occupy the
 * same origin/port with a deterministic stand-in so the HarmonyOS device client
 * can be exercised against the exact `/api/remote.mux` wire contract:
 *   - handshake headers (Cookie / Origin / extensions) recorded WITHOUT values,
 *   - session/control baseline + periodic projection,
 *   - session/follow snapshot + events + opt-in assistant-stream frames,
 *   - error / end / binary / large / close / cancel+late / heartbeat scenarios.
 *
 * Safety properties:
 *   - NEVER logs or stores a Cookie value, Sec-WebSocket-Key, owner token or URL.
 *     Only presence/prefix/mask and the non-secret Origin/Host are recorded.
 *   - Accepts ANY Cookie (or none) and ANY Origin: the mock is not an auth
 *     boundary; `handshakes[]` records what the client actually sent.
 *   - The Node self-test binds 127.0.0.1 on an ephemeral port (never 3092).
 *
 * Run `node tools/native-p05/mock-mux-server.mjs --help` or read MOCK.md.
 * Everything is a single file using only node:http, node:crypto, node:fs,
 * node:path, node:url and node:util. Handshake + frame codec are hand-written.
 */
import http from 'node:http'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
const MUX_PATH = '/api/remote.mux'
const STATE_PATH = '/__mock/state'
const RESET_PATH = '/__mock/reset'
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..')
const DEFAULT_STATE_PATH = path.join(REPO_ROOT, 'artifacts', 'native', 'P0-05', 'mock', 'mock-state.json')

/** Deterministic clock used in snapshot/event payloads (so tests can assert exact values). */
const MOCK_BASE_TIME = 1766000000000
const MOCK_CREATED_AT = MOCK_BASE_TIME
const MOCK_SESSION_ID = 'mock-session'
const MOCK_STREAM_ID = 'mock-stream'
const MOCK_TITLE = 'P0-05 Mock 流'
const MOCK_CWD = '<TEST_ROOT>\\a\\same-name'

const CONTROL_INTERVAL_MS = 2000
const FOLLOW_INTERVAL_MS = 1500
const LATE_AFTER_CANCEL_MS = 200
const CLOSE_DELAY_MS = 100
const SERVER_CLOSE_GRACE_MS = 800
const MAX_CLIENT_FRAME_BYTES = 16 * 1024 * 1024

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const HELP = `P0-05 mock DSH Remote mux server (RFC 6455, no dependencies)

Usage:
  node tools/native-p05/mock-mux-server.mjs [options]

Options:
  --host <ip>            bind address (default: 2.0.1.3)
  --port <n>             TCP port (default: 3092). Self-tests must pass another port / 0.
  --state <file>         JSON state mirror file (default: artifacts/native/P0-05/mock/mock-state.json)
  --no-pong              do NOT answer WebSocket Ping with Pong (client pongTimeout test)
  --no-late-after-cancel do not send the 200 ms late item after a stream cancel
  --ping-interval <ms>   also send server->client WS Ping every N ms (default: 0 = off)
  --quiet                suppress per-event logs (startup lines are always printed)
  -h, --help             show this help

HTTP:
  GET  /api/remote.mux   WebSocket upgrade only (101). No subprotocol / extensions negotiated.
  GET  /__mock/state     current in-memory state as JSON
  POST /__mock/reset     clear state, timers and WS connections (no close frame guarantee)
  GET  /__mock/health    liveness probe

Scenarios: open stream with endpoint session/control | session/follow |
mock/end | mock/error | mock/binary | mock/large | mock/close.
See tools/native-p05/MOCK.md for the complete endpoint/args -> behavior table.
`

function usageError(message) {
  console.error(`[mock-mux] ${message}`)
  console.error(HELP)
  process.exit(2)
}

let cliValues
try {
  cliValues = parseArgs({
    options: {
      host: { type: 'string', default: '2.0.1.3' },
      port: { type: 'string', default: '3092' },
      state: { type: 'string', default: DEFAULT_STATE_PATH },
      'no-pong': { type: 'boolean', default: false },
      'no-late-after-cancel': { type: 'boolean', default: false },
      'ping-interval': { type: 'string', default: '0' },
      quiet: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
    allowPositionals: false,
    strict: true,
  }).values
} catch (error) {
  usageError(String(error?.message ?? error))
}
if (cliValues.help) {
  console.log(HELP)
  process.exit(0)
}

const requestedPort = Number(cliValues.port)
if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) {
  usageError(`invalid --port ${JSON.stringify(cliValues.port)} (expected integer 0..65535)`)
}
const pingIntervalMs = Number(cliValues['ping-interval'])
if (!Number.isFinite(pingIntervalMs) || pingIntervalMs < 0 || Math.floor(pingIntervalMs) !== pingIntervalMs) {
  usageError(`invalid --ping-interval ${JSON.stringify(cliValues['ping-interval'])} (expected integer ms >= 0)`)
}

const runtime = {
  host: cliValues.host,
  requestedPort,
  port: requestedPort,
  statePath: path.resolve(process.cwd(), cliValues.state),
  noPong: cliValues['no-pong'] === true,
  lateAfterCancel: cliValues['no-late-after-cancel'] !== true,
  pingIntervalMs,
  quiet: cliValues.quiet === true,
  startedAt: Date.now(),
  resetCount: 0,
}

function out(line) {
  try { console.log(line) } catch { /* ignore */ }
}
function log(line) {
  if (runtime.quiet) return
  out(`[mock-mux] ${line}`)
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

function freshState(resetAt) {
  return {
    mock: 'p05-mock-mux',
    version: 1,
    startedAt: runtime.startedAt,
    resetAt: resetAt ?? null,
    now: Date.now(),
    server: {
      host: runtime.host,
      port: runtime.port,
      requestedPort: runtime.requestedPort,
      stateFile: runtime.statePath,
      noPong: runtime.noPong,
      lateAfterCancelMs: runtime.lateAfterCancel ? LATE_AFTER_CANCEL_MS : 0,
      pingIntervalMs: runtime.pingIntervalMs,
      pid: process.pid,
      node: process.version,
      resetCount: runtime.resetCount,
    },
    // Required evidence arrays / maps (never contain Cookie values or secrets).
    handshakes: [],
    clientFrames: [],
    sent: [],
    streams: {},
    // Convenience / diagnostics.
    streamHistory: [],
    connections: [],
    activeStreams: [],
    pings: [],
    pongs: [],
    closes: [],
    lateAfterCancel: [],
    clientBinaryFrames: [],
    protocolErrors: [],
    pingsReceived: 0,
    pongsSent: 0,
    serverPingsSent: 0,
    pongsReceived: 0,
    closed: null,
    counts: {},
  }
}

let state = freshState(null)
let generation = 0
let seqCounters = {}
function nextId(name) {
  const next = (seqCounters[name] ?? 0) + 1
  seqCounters[name] = next
  return next
}

/** Runtime stream handlers by streamId. Never serialized. */
const activeStreams = new Map()
/** Live upgraded connections. Never serialized. */
const connections = new Set()
/** Pending "late item after cancel" timers. Never serialized. */
const lateTimers = new Set()

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function refreshDerived() {
  const liveConnections = [...connections].filter((conn) => conn.generation === generation && !conn.closed)
  state.server = {
    host: runtime.host,
    port: runtime.port,
    requestedPort: runtime.requestedPort,
    stateFile: runtime.statePath,
    noPong: runtime.noPong,
    lateAfterCancelMs: runtime.lateAfterCancel ? LATE_AFTER_CANCEL_MS : 0,
    pingIntervalMs: runtime.pingIntervalMs,
    pid: process.pid,
    node: process.version,
    resetCount: runtime.resetCount,
  }
  state.activeStreams = Object.values(state.streams).filter((item) => item.active === true).map((item) => item.streamId)
  const sent = state.sent
  const frames = state.clientFrames
  state.counts = {
    handshakes: state.handshakes.length,
    acceptedHandshakes: state.handshakes.filter((item) => item.accepted === true).length,
    connections: state.connections.length,
    activeConnections: liveConnections.length,
    activeStreams: state.activeStreams.length,
    streams: Object.keys(state.streams).length,
    clientFrames: frames.length,
    clientOpens: frames.filter((item) => item.type === 'open').length,
    clientCancels: frames.filter((item) => item.type === 'cancel').length,
    clientUplinkItems: frames.filter((item) => item.type === 'item').length,
    clientUplinkEnds: frames.filter((item) => item.type === 'end').length,
    clientBinaryFrames: state.clientBinaryFrames.length,
    sent: sent.length,
    itemsSent: sent.filter((item) => item.type === 'item').length,
    errorsSent: sent.filter((item) => item.type === 'error').length,
    endsSent: sent.filter((item) => item.type === 'end').length,
    binarySent: sent.filter((item) => item.type === 'binary').length,
    closeFramesSent: sent.filter((item) => item.type === 'close').length,
    pingsSent: sent.filter((item) => item.type === 'ping').length,
    pongsSent: state.pongsSent,
    pingsReceived: state.pingsReceived,
    serverPingsSent: state.serverPingsSent,
    pongsReceived: state.pongsReceived,
    lateAfterCancelSent: state.lateAfterCancel.filter((item) => item.sent === true).length,
    protocolErrors: state.protocolErrors.length,
    closes: state.closes.length,
  }
  state.now = Date.now()
}

let persistTimer = null
let persistErrorLogged = false
function writeStateFileNow() {
  refreshDerived()
  try {
    fs.mkdirSync(path.dirname(runtime.statePath), { recursive: true })
    const tmp = `${runtime.statePath}.tmp-${process.pid}`
    fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
    fs.renameSync(tmp, runtime.statePath)
  } catch (error) {
    if (!persistErrorLogged) {
      persistErrorLogged = true
      out(`[mock-mux] state file write failed: ${error?.message ?? error}`)
    }
  }
}
function persistSoon() {
  if (persistTimer !== null) return
  persistTimer = setTimeout(() => {
    persistTimer = null
    writeStateFileNow()
  }, 20)
  persistTimer.unref?.()
}
function flushState() {
  if (persistTimer !== null) {
    clearTimeout(persistTimer)
    persistTimer = null
  }
  writeStateFileNow()
}

// ---------------------------------------------------------------------------
// RFC 6455 framing (server -> client unmasked, client -> server masked)
// ---------------------------------------------------------------------------

function encodeServerFrame(opcode, payload) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(payload ?? '', 'utf8')
  const length = data.length
  let header
  if (length < 126) {
    header = Buffer.alloc(2)
    header[1] = length
  } else if (length < 65536) {
    header = Buffer.alloc(4)
    header[1] = 126
    header.writeUInt16BE(length, 2)
  } else {
    header = Buffer.alloc(10)
    header[1] = 127
    header.writeBigUInt64BE(BigInt(length), 2)
  }
  header[0] = 0x80 | opcode
  return Buffer.concat([header, data])
}

function opcodeName(opcode) {
  if (opcode === 0x1) return 'text'
  if (opcode === 0x2) return 'binary'
  if (opcode === 0x8) return 'close'
  if (opcode === 0x9) return 'ping'
  if (opcode === 0xa) return 'pong'
  return `opcode-${opcode}`
}

/**
 * Write one server frame, append the evidence record to state.sent and return it.
 * `meta` supplies type/kind plus optional evidence fields (valueType, kb, ...).
 */
function sendWSFrame(conn, opcode, payloadBuf, meta = {}) {
  if (conn.closed || conn.socket.destroyed) return null
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(payloadBuf ?? '', 'utf8')
  const frame = encodeServerFrame(opcode, payload)
  let writeError = null
  try {
    conn.socket.write(frame)
  } catch (error) {
    writeError = error?.code ?? error?.message ?? 'write-error'
    try { conn.socket.destroy() } catch { /* ignore */ }
  }
  const ts = Date.now()
  const rec = {
    seq: nextId('sent'),
    ts,
    t: ts - conn.t0,
    connectionId: conn.id,
    streamId: meta.streamId ?? null,
    type: meta.type ?? opcodeName(opcode),
    kind: meta.kind ?? opcodeName(opcode),
    bytes: frame.length,
    payloadBytes: payload.length,
    ...meta,
  }
  // Required fields must never be clobbered by ...meta.
  rec.seq = rec.seq
  rec.ts = ts
  rec.connectionId = conn.id
  rec.streamId = meta.streamId ?? null
  rec.type = meta.type ?? opcodeName(opcode)
  rec.kind = meta.kind ?? opcodeName(opcode)
  rec.bytes = frame.length
  rec.payloadBytes = payload.length
  if (writeError !== null) rec.error = writeError
  state.sent.push(rec)
  persistSoon()
  return rec
}

/** Send one JSON text frame (`item` / `error` / `end`). */
function sendJsonFrame(conn, object, meta = {}) {
  const text = JSON.stringify(object)
  const payload = Buffer.from(text, 'utf8')
  const jsonType = object?.type ?? 'unknown'
  let kind = meta.kind
  if (kind === undefined) {
    if (jsonType === 'item') kind = `item:${object?.value?.type ?? 'unknown'}`
    else if (jsonType === 'error') kind = `error:${object?.error?.code ?? 'unknown'}`
    else kind = jsonType
  }
  return sendWSFrame(conn, 0x1, payload, {
    ...meta,
    type: jsonType,
    kind,
    valueType: jsonType === 'item' ? (object?.value?.type ?? null) : null,
    jsonBytes: payload.length,
  })
}

// ---------------------------------------------------------------------------
// Connections / close / heartbeat helpers
// ---------------------------------------------------------------------------

function stopPingTimer(conn) {
  if (conn.pingTimer === null) return
  clearInterval(conn.pingTimer)
  conn.pingTimer = null
}

function clearConnTimers(conn) {
  stopPingTimer(conn)
  if (conn.closeTimer !== null) {
    clearTimeout(conn.closeTimer)
    conn.closeTimer = null
  }
  if (conn.destroyTimer !== null) {
    clearTimeout(conn.destroyTimer)
    conn.destroyTimer = null
  }
}

function scheduleDestroy(conn, ms) {
  if (conn.destroyTimer !== null) clearTimeout(conn.destroyTimer)
  conn.destroyTimer = setTimeout(() => {
    conn.destroyTimer = null
    try { conn.socket.destroy() } catch { /* ignore */ }
  }, ms)
  conn.destroyTimer.unref?.()
  return conn.destroyTimer
}

function recordClosed(conn, { code = null, reason = '', by, streamId = null, echo = false, ts = Date.now() }) {
  const entry = {
    seq: nextId('closed'),
    ts,
    t: ts - conn.t0,
    connectionId: conn.id,
    code: typeof code === 'number' && Number.isFinite(code) ? code : null,
    reason: String(reason ?? ''),
    by,
    streamId,
    echo: echo === true,
  }
  state.closes.push(entry)
  if (!echo) {
    state.closed = entry
    conn.closeRecorded = true
  }
  log(`closed conn=${conn.id} code=${entry.code} reason=${JSON.stringify(entry.reason)} by=${by}${echo ? ' (echo)' : ''}`)
  persistSoon()
  return entry
}

/** Send a WS Close frame. Marks conn.closeSent so it is only ever sent once. */
function sendCloseFrame(conn, code, reason, { by = 'server', streamId = null, echo = false } = {}) {
  if (conn.closeSent || conn.closed || conn.socket.destroyed) return null
  conn.closeSent = true
  stopPingTimer(conn)
  const reasonBuf = Buffer.from(String(reason ?? ''), 'utf8').subarray(0, 123)
  let payload = Buffer.alloc(0)
  if (typeof code === 'number' && Number.isFinite(code)) {
    payload = Buffer.alloc(2 + reasonBuf.length)
    payload.writeUInt16BE(code & 0xffff, 0)
    for (let i = 0; i < reasonBuf.length; i += 1) payload[2 + i] = reasonBuf[i]
  }
  return sendWSFrame(conn, 0x8, payload, {
    type: 'close',
    kind: 'close',
    streamId,
    code: typeof code === 'number' && Number.isFinite(code) ? code : null,
    reason: reasonBuf.toString('utf8'),
    by,
    echo,
  })
}

/** Handshake a client-initiated Close: echo it back and end TCP. */
function handleClientClose(conn, payload) {
  conn.closeReceived = true
  let code = null
  let reason = ''
  if (payload.length >= 2) {
    code = payload.readUInt16BE(0)
    reason = payload.subarray(2).toString('utf8')
  }
  if (conn.closeSent) {
    // We initiated a close (mock/close or protocol error); this is the peer echo.
    recordClosed(conn, { code, reason, by: 'client-echo', echo: true })
  } else {
    sendCloseFrame(conn, code, reason, { by: 'server-echo', echo: true })
    recordClosed(conn, { code, reason, by: 'client' })
  }
  if (conn.closeTimer !== null) {
    clearTimeout(conn.closeTimer)
    conn.closeTimer = null
  }
  try { conn.socket.end() } catch { /* ignore */ }
  scheduleDestroy(conn, 400)
}

function handleClientPing(conn, payload, frameBytes) {
  const ts = Date.now()
  const rec = {
    seq: nextId('ping'),
    ts,
    t: ts - conn.t0,
    connectionId: conn.id,
    bytes: payload.length,
    frameBytes,
    payloadText: payload.subarray(0, 96).toString('utf8'),
    replied: false,
    noPong: runtime.noPong,
    replyBytes: null,
  }
  state.pings.push(rec)
  state.pingsReceived += 1
  if (!runtime.noPong) {
    const reply = sendWSFrame(conn, 0xa, payload, {
      type: 'pong',
      kind: 'pong',
      streamId: null,
      replyToPingSeq: rec.seq,
    })
    if (reply !== null) {
      rec.replied = true
      rec.replyBytes = reply.bytes
      state.pongsSent += 1
    }
  }
  log(`ping conn=${conn.id} bytes=${payload.length} -> ${runtime.noPong ? 'NO PONG (--no-pong)' : `pong bytes=${rec.replyBytes ?? 0}`}`)
  persistSoon()
}

function handleClientPong(conn, payload) {
  const ts = Date.now()
  state.pongsReceived += 1
  state.pongs.push({
    seq: nextId('pong'),
    ts,
    t: ts - conn.t0,
    connectionId: conn.id,
    bytes: payload.length,
    payloadText: payload.subarray(0, 96).toString('utf8'),
  })
  log(`pong received conn=${conn.id} bytes=${payload.length}`)
  persistSoon()
}

function startPingTimer(conn) {
  if (runtime.pingIntervalMs <= 0) return
  let n = 0
  conn.pingTimer = setInterval(() => {
    if (conn.closed || conn.socket.destroyed || conn.closeSent) return
    if (conn.generation !== generation) return
    n += 1
    const payload = Buffer.from(`p05-mock-ping-${n}`, 'utf8')
    const rec = sendWSFrame(conn, 0x9, payload, { type: 'ping', kind: 'ping', serverPingSeq: n })
    if (rec !== null) {
      state.serverPingsSent += 1
      persistSoon()
    }
  }, runtime.pingIntervalMs)
  conn.pingTimer.unref?.()
}

// ---------------------------------------------------------------------------
// Incoming frame parser / dispatcher
// ---------------------------------------------------------------------------

function onSocketData(conn, chunk) {
  if (conn.closed || conn.generation !== generation) return
  conn.buffer = conn.buffer.length === 0 ? chunk : Buffer.concat([conn.buffer, chunk])
  for (;;) {
    if (conn.closed) return
    const buf = conn.buffer
    if (buf.length < 2) return
    const b0 = buf[0]
    const b1 = buf[1]
    const fin = (b0 & 0x80) !== 0
    const rsv = b0 & 0x70
    const opcode = b0 & 0x0f
    const masked = (b1 & 0x80) !== 0
    let length = b1 & 0x7f
    let offset = 2
    if (rsv !== 0) {
      protocolFail(conn, 1002, 'protocol error', 'rsv-bits-without-extension')
      return
    }
    if (length === 126) {
      if (buf.length < 4) return
      length = buf.readUInt16BE(2)
      offset = 4
    } else if (length === 127) {
      if (buf.length < 10) return
      const big = buf.readBigUInt64BE(2)
      if (big > BigInt(MAX_CLIENT_FRAME_BYTES)) {
        protocolFail(conn, 1009, 'message too big', 'client-frame-too-large')
        return
      }
      length = Number(big)
      offset = 10
    }
    if (length > MAX_CLIENT_FRAME_BYTES) {
      protocolFail(conn, 1009, 'message too big', 'client-frame-too-large')
      return
    }
    let maskKey = null
    if (masked) {
      if (buf.length < offset + 4) return
      maskKey = buf.subarray(offset, offset + 4)
      offset += 4
    }
    if (buf.length < offset + length) return
    let payload = Buffer.from(buf.subarray(offset, offset + length))
    if (masked) {
      for (let i = 0; i < length; i += 1) payload[i] ^= maskKey[i & 3]
    }
    const frameBytes = offset + length
    conn.buffer = buf.subarray(frameBytes)

    // Control frames may interleave with fragmented data messages.
    if (opcode === 0x8) { handleClientClose(conn, payload); return }
    if (opcode === 0x9) { handleClientPing(conn, payload, frameBytes); continue }
    if (opcode === 0xa) { handleClientPong(conn, payload); continue }
    if (opcode === 0x1 || opcode === 0x2) {
      if (!fin) {
        if (conn.fragments !== null) {
          protocolFail(conn, 1002, 'protocol error', 'nested-fragmented-message')
          return
        }
        conn.fragments = { opcode, chunks: [payload], bytes: length, frameBytes }
        continue
      }
      dispatchDataMessage(conn, opcode, payload, length, frameBytes, masked)
      continue
    }
    if (opcode === 0x0) {
      if (conn.fragments === null) {
        protocolFail(conn, 1002, 'protocol error', 'continuation-without-start')
        return
      }
      conn.fragments.chunks.push(payload)
      conn.fragments.bytes += length
      conn.fragments.frameBytes += frameBytes
      if (conn.fragments.bytes > MAX_CLIENT_FRAME_BYTES) {
        protocolFail(conn, 1009, 'message too big', 'client-message-too-large')
        return
      }
      if (!fin) continue
      const whole = Buffer.concat(conn.fragments.chunks)
      const startedOpcode = conn.fragments.opcode
      const totalBytes = conn.fragments.bytes
      const totalFrames = conn.fragments.frameBytes
      conn.fragments = null
      dispatchDataMessage(conn, startedOpcode, whole, totalBytes, totalFrames, masked)
      continue
    }
    protocolFail(conn, 1002, 'protocol error', `unsupported-opcode-${opcode}`)
    return
  }
}

function dispatchDataMessage(conn, opcode, payload, payloadBytes, frameBytes, masked) {
  if (opcode === 0x2) {
    const rec = {
      seq: nextId('clientBinary'),
      ts: Date.now(),
      connectionId: conn.id,
      bytes: payloadBytes,
      frameBytes,
      masked: masked === true,
      payloadText: payload.subarray(0, 96).toString('utf8'),
    }
    rec.t = rec.ts - conn.t0
    state.clientBinaryFrames.push(rec)
    persistSoon()
    log(`client binary frame conn=${conn.id} bytes=${payloadBytes}: closing 1003 (text messages required)`)
    if (!conn.closeSent) {
      sendCloseFrame(conn, 1003, 'text messages required', { by: 'server' })
      recordClosed(conn, { code: 1003, reason: 'text messages required', by: 'server' })
      conn.closeTimer = setTimeout(() => {
        conn.closeTimer = null
        try { conn.socket.end() } catch { /* ignore */ }
        scheduleDestroy(conn, 200)
      }, SERVER_CLOSE_GRACE_MS)
      conn.closeTimer.unref?.()
    }
    return
  }
  const text = payload.toString('utf8')
  handleClientText(conn, text, payloadBytes, frameBytes, masked)
}

function protocolFail(conn, code, reason, detail) {
  state.protocolErrors.push({
    seq: nextId('protocolError'),
    ts: Date.now(),
    connectionId: conn.id,
    code,
    reason,
    detail: detail ?? null,
  })
  log(`protocol error conn=${conn.id} code=${code} reason=${JSON.stringify(reason)} detail=${detail ?? ''}`)
  if (!conn.closeSent) {
    sendCloseFrame(conn, code, reason, { by: 'server' })
    recordClosed(conn, { code, reason, by: 'server' })
    conn.closeTimer = setTimeout(() => {
      conn.closeTimer = null
      try { conn.socket.end() } catch { /* ignore */ }
      scheduleDestroy(conn, 200)
    }, SERVER_CLOSE_GRACE_WAIT_MS)
    conn.closeTimer.unref?.()
  }
  persistSoon()
}

const SERVER_CLOSE_GRACE_WAIT_MS = 800

// ---------------------------------------------------------------------------
// Client JSON frames: open / cancel / end / item
// ---------------------------------------------------------------------------

function extractArgs(msg) {
  const payload = msg.payload
  if (!isPlainObject(payload)) return { args: undefined, directPayload: false }
  if (Object.prototype.hasOwnProperty.call(payload, 'args')) return { args: payload.args, directPayload: false }
  // Tolerance for hand-written probes: mock/* accepts its args directly in payload.
  if (typeof msg.endpoint === 'string' && msg.endpoint.startsWith('mock/')) return { args: payload, directPayload: true }
  return { args: undefined, directPayload: false }
}

function summarizeArgs(endpoint, args) {
  const a = isPlainObject(args) ? args : {}
  if (endpoint === 'session/follow') {
    const request = isPlainObject(a.request) ? a.request : null
    const address = request !== null && isPlainObject(request.address) ? request.address : null
    return {
      hasRequest: request !== null,
      sessionId: address !== null && typeof address.sessionId === 'string' ? address.sessionId : null,
      addressKind: address !== null && typeof address.kind === 'string' ? address.kind : null,
      activate: request !== null && request.activate === true,
      assistantStream: request !== null && request.assistantStream === true,
    }
  }
  if (endpoint === 'mock/large') {
    return {
      kb: typeof a.kb === 'number' ? a.kb : null,
      kbs: Array.isArray(a.kbs) ? a.kbs.filter((item) => typeof item === 'number') : null,
    }
  }
  if (endpoint === 'mock/close') {
    return {
      code: typeof a.code === 'number' ? a.code : null,
      reason: typeof a.reason === 'string' ? a.reason : null,
    }
  }
  return { keys: Object.keys(a).sort() }
}

function handleClientText(conn, text, payloadBytes, frameBytes, masked) {
  let msg
  try {
    msg = JSON.parse(text)
  } catch {
    protocolFail(conn, 1008, 'invalid Remote stream request', 'invalid-json')
    return
  }
  const ts = Date.now()
  const type = isPlainObject(msg) && typeof msg.type === 'string' ? msg.type : 'invalid'
  const streamId = isPlainObject(msg) && typeof msg.streamId === 'string' && msg.streamId.length > 0 ? msg.streamId : null
  const knownEndpoint = streamId !== null ? (state.streams[streamId]?.endpoint ?? null) : null
  const frameRec = {
    seq: nextId('clientFrame'),
    ts,
    t: ts - conn.t0,
    connectionId: conn.id,
    type,
    streamId,
    endpoint: type === 'open' && isPlainObject(msg) && typeof msg.endpoint === 'string' ? msg.endpoint : knownEndpoint,
    bytes: payloadBytes,
    frameBytes,
    masked: masked === true,
  }
  if (kindOfFrame(type) === false) {
    frameRec.note = 'unexpected-frame-type'
    state.clientFrames.push(frameRec)
    persistSoon()
    protocolFail(conn, 1008, 'invalid Remote stream request', `unexpected-frame-type:${type}`)
    return
  }
  if (streamId === null) {
    frameRec.note = 'missing-or-invalid-streamId'
    state.clientFrames.push(frameRec)
    persistSoon()
    protocolFail(conn, 1008, 'invalid Remote stream request', 'missing-streamId')
    return
  }
  if (type === 'open') {
    if (typeof msg.endpoint !== 'string' || msg.endpoint.length === 0) {
      frameRec.note = 'missing-or-invalid-endpoint'
      state.clientFrames.push(frameRec)
      persistSoon()
      protocolFail(conn, 1008, 'invalid Remote stream request', 'missing-endpoint')
      return
    }
    const extracted = extractArgs(msg)
    if (isPlainObject(extracted.args)) frameRec.argsSummary = summarizeArgs(msg.endpoint, extracted.args)
    frameRec.endpoint = msg.endpoint
  } else if (type === 'item') {
    frameRec.valueType = isPlainObject(msg.value) && typeof msg.value.type === 'string' ? msg.value.type : (msg.value === undefined ? null : typeof msg.value)
    frameRec.hasValue = Object.prototype.hasOwnProperty.call(msg, 'value')
  }
  state.clientFrames.push(frameRec)
  persistSoon()
  log(`client ${type} conn=${conn.id} stream=${streamId}${type === 'open' ? ` endpoint=${msg.endpoint}` : ''} bytes=${payloadBytes}`)

  // Stream-specific mutation (wrap so a bug cannot crash the process; reply gateway/internal).
  try {
    if (type === 'open') handleOpen(conn, msg, frameRec)
    else if (type === 'cancel') handleCancel(conn, streamId)
    else if (type === 'end') handleUplinkEnd(conn, streamId)
    else if (type === 'item') handleUplinkItem(conn, streamId, msg)
  } catch (error) {
    log(`handler error: ${error?.stack ?? error}`)
    state.protocolErrors.push({
      seq: nextId('protocolError'),
      ts: Date.now(),
      connectionId: conn.id,
      code: 1011,
      reason: 'handler-error',
      detail: String(error?.message ?? error),
    })
    protocolFail(conn, 1011, 'Remote stream failure could not be delivered', 'handler-error')
  }
}

function kindOfFrame(type) {
  return type === 'open' || type === 'cancel' || type === 'end' || type === 'item'
}

// ---------------------------------------------------------------------------
// Stream records / send helpers
// ---------------------------------------------------------------------------

function newStreamRecord(conn, streamId, endpoint, args) {
  const ts = Date.now()
  return {
    streamId,
    endpoint,
    connectionId: conn.id,
    openedAt: ts,
    t: ts - conn.t0,
    state: 'opening',
    active: true,
    cancelled: false,
    cancelledAt: null,
    endedAt: null,
    erroredAt: null,
    closedAt: null,
    argsSummary: summarizeArgs(endpoint, args),
    itemsSent: 0,
    errorsSent: 0,
    endsSent: 0,
    sentBytes: 0,
    snapshot: null,
    eventsSent: 0,
    lastEventSeq: null,
    assistantStreamEnabled: false,
    assistantStreamFrames: 0,
    assistantRevision: null,
    baselineSent: false,
    projectionsSent: 0,
    lastProjectionSeq: null,
    largeSent: [],
    binarySent: false,
    binaryBytes: null,
    binaryPayloadBytes: null,
    closeRequested: null,
    closeSent: null,
    lateAfterCancel: null,
    uplinkItems: 0,
    uplinkEnds: 0,
    error: null,
    cancelAfterTerminal: false,
  }
}

function clearStreamTimers(entry) {
  for (const timer of entry.timers) {
    clearInterval(timer)
    clearTimeout(timer)
  }
  entry.timers.clear()
}

function addStreamTimer(entry, timer) {
  entry.timers.add(timer)
  return timer
}

/** Remove a stream from the active set without cancelling; leaves its terminal state alone. */
function detachStream(entry, terminalState) {
  clearStreamTimers(entry)
  const rec = entry.record
  rec.active = false
  rec.state = terminalState
  rec.closedAt = Date.now()
  activeStreams.delete(rec.streamId)
  entry.conn.streams.delete(rec.streamId)
}

function emitItem(entry, value, meta = {}) {
  const rec = sendJsonFrame(entry.conn, { type: 'item', streamId: entry.record.streamId, value }, {
    streamId: entry.record.streamId,
    ...meta,
  })
  if (rec !== null) {
    entry.record.itemsSent += 1
    entry.record.sentBytes += rec.bytes
  }
  return rec
}

function emitErrorFrame(entry, error, meta = {}) {
  const rec = sendJsonFrame(entry.conn, { type: 'error', streamId: entry.record.streamId, error }, {
    streamId: entry.record.streamId,
    ...meta,
  })
  if (rec !== null) {
    entry.record.errorsSent += 1
    entry.record.sentBytes += rec.bytes
    entry.record.error = { code: error.code, message: error.message, details: error.details ?? {} }
  }
  return rec
}

function emitEndFrame(entry) {
  const rec = sendJsonFrame(entry.conn, { type: 'end', streamId: entry.record.streamId }, {
    streamId: entry.record.streamId,
    kind: 'end',
  })
  if (rec !== null) {
    entry.record.endsSent += 1
    entry.record.sentBytes += rec.bytes
  }
  return rec
}

/** Terminal error for one logical stream: send `error`, no `end`, keep the socket. */
function failStream(entry, error, meta = {}) {
  emitErrorFrame(entry, error, meta)
  entry.record.erroredAt = Date.now()
  detachStream(entry, 'errored')
  persistSoon()
}

// ---------------------------------------------------------------------------
// Scenario data: snapshot / events / assistant stream
// ---------------------------------------------------------------------------

function userMessageRecord(seq, text) {
  return {
    type: 'event',
    event: {
      type: 'user/message',
      seq,
      time: MOCK_BASE_TIME + seq * 1000,
      data: {
        id: `mock-user-${seq}`,
        role: 'user',
        content: [{ type: 'text', text }],
        source: { kind: 'user', rpcId: `mock-rpc-${seq}`, clientTimeZone: 'Asia/Shanghai' },
      },
      surfaceOp: 'append',
    },
  }
}

function assistantMessageRecord(seq, text, turn) {
  return {
    type: 'event',
    event: {
      type: 'assistant/message',
      seq,
      time: MOCK_BASE_TIME + seq * 1000,
      data: {
        turn,
        step: 1,
        message: {
          id: `mock-assistant-${seq}`,
          role: 'assistant',
          content: [{ type: 'text', text }],
          source: { kind: 'model', provider: 'mock', model: 'mock-model' },
        },
        stream: [],
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      },
      surfaceOp: 'append',
    },
  }
}

function buildSnapshotRecords() {
  return [
    { type: 'event', event: { type: 'permission/preset', seq: 0, time: MOCK_BASE_TIME, data: { preset: 'workspace-write' } } },
    { type: 'event', event: { type: 'sandbox/mode', seq: 1, time: MOCK_BASE_TIME + 1000, data: { mode: 'workspace-write' } } },
    { type: 'event', event: { type: 'approval/policy', seq: 2, time: MOCK_BASE_TIME + 2000, data: { policy: 'ask' } } },
    userMessageRecord(3, 'P0-05 mock 快照问题'),
    assistantMessageRecord(4, 'P0-05 mock 快照回答', 1),
  ]
}

function buildSnapshot() {
  return {
    type: 'snapshot',
    header: {
      version: 4,
      id: MOCK_STREAM_ID,
      createdAt: MOCK_CREATED_AT,
      cwd: MOCK_CWD,
      isSeeded: false,
      agentPreset: 'standard',
    },
    cursor: 4,
    records: buildSnapshotRecords(),
    hasMore: false,
    projections: { asOfSeq: 4, values: { title: MOCK_TITLE } },
    assistantStream: { revision: 0 },
  }
}

// ---------------------------------------------------------------------------
// Scenario handlers
// ---------------------------------------------------------------------------

function handleOpen(conn, msg, frameRec) {
  const streamId = msg.streamId
  const endpoint = msg.endpoint
  if (activeStreams.has(streamId)) {
    protocolFail(conn, 1008, 'invalid Remote stream request', 'duplicate-open')
    return
  }
  const extracted = extractArgs(msg)
  let args = extracted.args
  const previous = state.streams[streamId]
  if (previous !== undefined) {
    state.streamHistory.push({ ...previous, archivedAt: Date.now(), archivedReason: 'streamId-reused' })
  }
  const record = newStreamRecord(conn, streamId, endpoint, args)
  state.streams[streamId] = record
  const entry = { conn, record, timers: new Set(), cancelled: false, args: isPlainObject(args) ? args : {} }
  activeStreams.set(streamId, entry)
  conn.streams.add(streamId)
  record.state = 'active'

  if (endpoint === 'session/control') {
    startControlScenario(entry)
    persistSoon()
    return
  }
  if (endpoint === 'session/follow') {
    startFollowScenario(entry, args)
    persistSoon()
    return
  }
  if (endpoint === 'mock/end') {
    const hello = emitItem(entry, {
      type: 'mock/hello',
      message: 'P0-05 mock hello',
      streamId,
      time: MOCK_BASE_TIME,
    }, { kind: 'item:mock/hello' })
    record.endsSent = 0
    emitEndFrame(entry)
    if (hello === null) record.endsSent = 0
    record.endedAt = Date.now()
    detachStream(entry, 'ended')
    persistSoon()
    return
  }
  if (endpoint === 'mock/error') {
    failStream(entry, { code: 'mock/error', message: 'mock error frame', details: {} })
    return
  }
  if (endpoint === 'mock/binary') {
    startBinaryScenario(entry)
    persistSoon()
    return
  }
  if (endpoint === 'mock/large') {
    startLargeScenario(entry, entry.args)
    persistSoon()
    return
  }
  if (endpoint === 'mock/close') {
    startCloseScenario(entry, entry.args)
    persistSoon()
    return
  }

  failStream(entry, {
    code: 'gateway/invocation-unavailable',
    message: 'mock unknown endpoint',
    details: { endpoint },
  })
}

// --- session/control -------------------------------------------------------

function startControlScenario(entry) {
  const record = entry.record
  const baseline = emitItem(entry, { type: 'baseline', value: { projections: {} } }, {
    kind: 'item:baseline',
  })
  record.baselineSent = baseline !== null
  let n = 0
  const timer = setInterval(() => {
    if (entry.cancelled || record.state !== 'active' || entry.conn.closed) return
    if (entry.conn.generation !== generation) return
    n += 1
    const value = {
      type: 'projection',
      sessionId: MOCK_SESSION_ID,
      seq: n,
      changes: [{ key: 'title', val: `Mock 标题 ${n}` }],
    }
    const rec = emitItem(entry, value, {
      kind: 'item:projection',
      projectionSeq: n,
      valueType: 'projection',
    })
    if (rec !== null) {
      record.projectionsSent += 1
      record.lastProjectionSeq = n
      log(`control projection stream=${record.streamId} seq=${n} bytes=${rec.bytes}`)
    }
    persistSoon()
  }, CONTROL_INTERVAL_MS)
  addStreamTimer(entry, timer)
  log(`control baseline stream=${record.streamId} bytes=${baseline?.bytes ?? 0}; next projection in ${CONTROL_INTERVAL_MS} ms`)
}

// --- session/follow --------------------------------------------------------

function validateFollowArgs(args) {
  const endpoint = 'session/follow'
  if (!isPlainObject(args) || !Object.prototype.hasOwnProperty.call(args, 'request') || args.request === undefined || args.request === null) {
    return {
      ok: false,
      error: {
        code: 'gateway/arguments-invalid',
        message: 'typert gateway: session/follow: args fields do not match the descriptor: missing "request"',
        details: { endpoint },
      },
    }
  }
  if (!isPlainObject(args.request)) {
    return {
      ok: false,
      error: {
        code: 'gateway/arguments-invalid',
        message: 'typert gateway: session/follow: args.request must be a plain object',
        details: { endpoint },
      },
    }
  }
  const address = args.request.address
  if (!isPlainObject(address) || typeof address.sessionId !== 'string' || address.sessionId.length === 0) {
    return {
      ok: false,
      error: {
        code: 'gateway/arguments-invalid',
        message: 'typert gateway: session/follow: args.request.address.sessionId is required',
        details: { endpoint },
      },
    }
  }
  return { ok: true, request: args.request, sessionId: address.sessionId }
}

function startFollowScenario(entry, args) {
  const record = entry.record
  const validated = validateFollowArgs(args)
  if (!validated.ok) {
    failStream(entry, validated.error, { kind: `error:${validated.error.code}` })
    return
  }
  const sessionId = validated.sessionId
  if (sessionId === 'mock-missing') {
    failStream(entry, {
      code: 'session/not-found',
      message: 'mock session not found',
      details: { sessionId },
    }, { kind: 'error:session/not-found' })
    return
  }
  const request = validated.request
  const assistantEnabled = request.assistantStream === true
  record.assistantStreamEnabled = assistantEnabled

  const snapshot = buildSnapshot()
  const snapRec = emitItem(entry, snapshot, {
    kind: 'item:snapshot',
    valueType: 'snapshot',
  })
  record.snapshot = {
    cursor: snapshot.cursor,
    records: snapshot.records.length,
    recordSeqs: snapshot.records.map((item) => item.event.seq),
    hasMore: snapshot.hasMore,
    headerVersion: snapshot.header.version,
    title: snapshot.projections.values.title,
    assistantStream: snapshot.assistantStream,
    bytes: snapRec?.bytes ?? null,
  }

  let nextSeq = 5
  let assistantRevision = 0

  const emitAssistantFrame = (frame) => {
    assistantRevision += 1
    const withRevision = { ...frame, revision: assistantRevision }
    const rec = emitItem(entry, { type: 'assistant-stream', frame: withRevision }, {
      kind: 'item:assistant-stream',
      assistantRevision,
      assistantFrameType: frame.type,
      attemptId: frame.attemptId,
    })
    if (rec !== null) {
      record.assistantStreamFrames += 1
      record.assistantRevision = assistantRevision
    }
    return rec
  }

  const emitEventRecord = (recordObject) => {
    const rec = emitItem(entry, recordObject, {
      kind: 'item:event',
      eventType: recordObject.event.type,
      eventSeq: recordObject.event.seq,
    })
    if (rec !== null) {
      record.eventsSent += 1
      record.lastEventSeq = recordObject.event.seq
    }
    return rec
  }

  const timer = setInterval(() => {
    if (entry.cancelled || record.state !== 'active' || entry.conn.closed) return
    if (entry.conn.generation !== generation) return
    const seq = nextSeq
    nextSeq += 1
    if (seq % 2 === 1) {
      const questionNo = (seq - 3) / 2
      const rec = emitEventRecord(userMessageRecord(seq, `P0-05 mock 实时问题 ${questionNo}`))
      log(`follow event stream=${record.streamId} seq=${seq} type=user/message bytes=${rec?.bytes ?? 0}`)
    } else {
      const answerNo = (seq - 4) / 2
      const turn = Math.floor((seq - 3) / 2) + 1
      const text = `P0-05 mock 实时回答 ${answerNo}`
      const attemptId = `${MOCK_STREAM_ID}:${turn}`
      if (assistantEnabled) {
        emitAssistantFrame({ type: 'start', attemptId, startedAfterSeq: seq - 1, turn, step: 1 })
        const prefix = text.slice(0, -1)
        const suffix = text.slice(-1)
        emitAssistantFrame({
          type: 'chunk', attemptId, index: 0, time: MOCK_BASE_TIME + seq * 1000 + 1,
          chunk: { type: 'text-delta', index: 0, text: prefix },
        })
        emitAssistantFrame({
          type: 'chunk', attemptId, index: 1, time: MOCK_BASE_TIME + seq * 1000 + 2,
          chunk: { type: 'text-delta', index: 1, text: suffix },
        })
        emitAssistantFrame({
          type: 'end', attemptId, index: 2,
          outcome: { kind: 'committed', eventType: 'assistant/message', seq },
        })
      }
      const rec = emitEventRecord(assistantMessageRecord(seq, text, turn))
      log(`follow event stream=${record.streamId} seq=${seq} type=assistant/message turn=${turn} assistantStream=${assistantEnabled} bytes=${rec?.bytes ?? 0}`)
    }
    persistSoon()
  }, FOLLOW_INTERVAL_MS)
  addStreamTimer(entry, timer)
  log(`follow stream=${record.streamId} session=${sessionId} snapshot records=${snapshot.records.length} cursor=${snapshot.cursor}; assistantStream frames=${assistantEnabled}; next event in ${FOLLOW_INTERVAL_MS} ms`)
}

// --- mock/binary -----------------------------------------------------------

function startBinaryScenario(entry) {
  const record = entry.record
  const value = {
    type: 'mock/binary',
    marker: 'P0-05 mock binary WS frame (opcode 2, valid JSON bytes)',
    streamId: record.streamId,
  }
  const text = JSON.stringify({ type: 'item', streamId: record.streamId, value })
  let jsonValid = false
  try { jsonValid = JSON.parse(text) !== null } catch { jsonValid = false }
  const payload = Buffer.from(text, 'utf8')
  const rec = sendWSFrame(entry.conn, 0x2, payload, {
    type: 'binary',
    kind: 'binary:json',
    streamId: record.streamId,
    valueType: 'mock/binary',
    jsonValid,
    jsonBytes: payload.length,
  })
  if (rec !== null) {
    record.binarySent = true
    record.binaryBytes = rec.bytes
    record.binaryPayloadBytes = payload.length
    record.sentBytes += rec.bytes
  }
  log(`binary frame stream=${record.streamId} opcode=2 jsonValid=${jsonValid} payloadBytes=${payload.length} frameBytes=${rec?.bytes ?? 0}; stream stays active`)
}

// --- mock/large ------------------------------------------------------------

function normalizeKbs(args) {
  let raw
  if (Array.isArray(args.kbs) && args.kbs.length > 0) raw = args.kbs
  else if (args.kb === undefined) raw = [16]
  else raw = [args.kb]
  const kbs = []
  for (const item of raw) {
    const value = typeof item === 'number' ? item : Number(item)
    if (!Number.isFinite(value) || value <= 0 || value > 16384) return null
    kbs.push(value)
  }
  return kbs.length > 0 ? kbs : null
}

function startLargeScenario(entry, args) {
  const record = entry.record
  const kbs = normalizeKbs(isPlainObject(args) ? args : {})
  if (kbs === null) {
    failStream(entry, {
      code: 'gateway/arguments-invalid',
      message: 'mock/large requires numeric args.kb or args.kbs[] in 1..16384',
      details: { endpoint: 'mock/large' },
    })
    return
  }
  for (const kb of kbs) {
    const textLength = Math.floor(kb * 1024)
    const text = 'x'.repeat(textLength)
    const rec = emitItem(entry, { type: 'mock/large', kb, text }, {
      kind: 'item:mock/large',
      kb,
      textLength,
    })
    if (rec === null) break
    record.largeSent.push({
      kb,
      textLength,
      payloadBytes: rec.payloadBytes,
      frameBytes: rec.bytes,
      ts: rec.ts,
      jsonBytes: rec.jsonBytes ?? rec.payloadBytes,
    })
    log(`large item stream=${record.streamId} kb=${kb} textLength=${textLength} payloadBytes=${rec.payloadBytes} frameBytes=${rec.bytes} (>${kb * 1024} B: ${rec.payloadBytes > kb * 1024})`)
  }
}

// --- mock/close ------------------------------------------------------------

function startCloseScenario(entry, args) {
  const record = entry.record
  const a = isPlainObject(args) ? args : {}
  let code = Number.isInteger(a.code) ? a.code : 1008
  // Valid close codes per RFC 6455 (1000-1003, 1007-1011, 3000-4999).
  if (!((code >= 1000 && code <= 1003) || (code >= 1007 && code <= 1011) || (code >= 3000 && code <= 4999))) code = 1008
  const reason = typeof a.reason === 'string' ? a.reason : 'mock policy'
  record.closeRequested = { code, reason, delayMs: CLOSE_DELAY_MS, requestedAt: Date.now() }
  const timer = setTimeout(() => {
    clearStreamTimers(entry)
    if (entry.cancelled || record.state !== 'active') return
    if (entry.conn.generation !== generation || entry.conn.closed) return
    const sentFrame = sendCloseFrame(entry.conn, code, reason, {
      by: 'server',
      streamId: record.streamId,
    })
    if (sentFrame === null) return
    record.closeSent = { code, reason, ts: sentFrame.ts, bytes: sentFrame.bytes, delayMs: CLOSE_DELAY_MS }
    record.active = false
    record.state = 'closed-by-server'
    record.closedAt = sentFrame.ts
    activeStreams.delete(record.streamId)
    entry.conn.streams.delete(record.streamId)
    recordClosed(entry.conn, { code, reason, by: 'server', streamId: record.streamId, ts: sentFrame.ts })
    if (entry.conn.closeTimer !== null) clearTimeout(entry.conn.closeTimer)
    entry.conn.closeTimer = setTimeout(() => {
      entry.conn.closeTimer = null
      try { entry.conn.socket.end() } catch { /* ignore */ }
      scheduleDestroy(entry.conn, 200)
    }, SERVER_CLOSE_GRACE_MS)
    entry.conn.closeTimer.unref?.()
    log(`mock/close stream=${record.streamId} sent WS Close code=${code} reason=${JSON.stringify(reason)} after ${CLOSE_DELAY_MS} ms`)
    persistSoon()
  }, CLOSE_DELAY_MS)
  addStreamTimer(entry, timer)
}

// --- cancel / uplink -------------------------------------------------------

function scheduleLateAfterCancel(entry) {
  const record = entry.record
  const conn = entry.conn
  if (!runtime.lateAfterCancel) {
    record.lateAfterCancel = { scheduled: false, sent: false, reason: 'disabled-by-flag', delayMs: 0 }
    return
  }
  const timer = setTimeout(() => {
    lateTimers.delete(timer)
    const ts = Date.now()
    if (conn.generation !== generation || conn.closed || conn.socket.destroyed) {
      record.lateAfterCancel = {
        scheduled: true, sent: false, reason: 'connection-closed', delayMs: LATE_AFTER_CANCEL_MS, ts,
      }
      state.lateAfterCancel.push({
        streamId: record.streamId, connectionId: conn.id, sent: false, reason: 'connection-closed',
        delayMs: LATE_AFTER_CANCEL_MS, ts,
      })
      persistSoon()
      return
    }
    const value = {
      type: 'mock/late-after-cancel',
      streamId: record.streamId,
      note: 'client must ignore an item for a cancelled/unknown streamId',
      afterCancelMs: LATE_AFTER_CANCEL_MS,
    }
    const rec = sendJsonFrame(conn, { type: 'item', streamId: record.streamId, value }, {
      streamId: record.streamId,
      kind: 'item:mock/late-after-cancel',
      valueType: 'mock/late-after-cancel',
      lateAfterCancel: true,
    })
    record.lateAfterCancel = {
      scheduled: true,
      sent: rec !== null,
      ts: rec?.ts ?? ts,
      bytes: rec?.bytes ?? null,
      delayMs: LATE_AFTER_CANCEL_MS,
      valueType: 'mock/late-after-cancel',
    }
    state.lateAfterCancel.push({
      streamId: record.streamId,
      connectionId: conn.id,
      sent: rec !== null,
      ts: rec?.ts ?? ts,
      bytes: rec?.bytes ?? null,
      delayMs: LATE_AFTER_CANCEL_MS,
      valueType: 'mock/late-after-cancel',
    })
    log(`late-after-cancel stream=${record.streamId} sent=${rec !== null} bytes=${rec?.bytes ?? 0}`)
    persistSoon()
  }, LATE_AFTER_CANCEL_MS)
  timer.unref?.()
  lateTimers.add(timer)
}

function cancelStream(entry) {
  clearStreamTimers(entry)
  entry.cancelled = true
  const record = entry.record
  record.cancelled = true
  record.cancelledAt = Date.now()
  record.active = false
  record.state = 'cancelled'
  activeStreams.delete(record.streamId)
  entry.conn.streams.delete(record.streamId)
  log(`cancel stream=${record.streamId} (${record.endpoint}); active=false; late item scheduled in ${runtime.lateAfterCancel ? LATE_AFTER_CANCEL_MS : 0} ms`)
  persistSoon()
  scheduleLateAfterCancel(entry)
}

function handleCancel(conn, streamId) {
  const entry = activeStreams.get(streamId)
  if (entry !== undefined && entry.conn === conn) {
    cancelStream(entry)
    return
  }
  const record = state.streams[streamId]
  if (record !== undefined) {
    record.cancelAfterTerminal = true
    log(`cancel stream=${streamId} ignored: stream already ${record.state}`)
  } else {
    log(`cancel stream=${streamId} ignored: unknown streamId`)
  }
  persistSoon()
}

function handleUplinkItem(conn, streamId, msg) {
  const entry = activeStreams.get(streamId)
  const record = state.streams[streamId]
  if (record !== undefined) {
    record.uplinkItems += 1
    if (record.state === 'cancelled') record.uplinkItemsAfterCancel = (record.uplinkItemsAfterCancel ?? 0) + 1
  }
  log(`uplink item conn=${conn.id} stream=${streamId} (logged only; mock has no uplink consumer)`)
  persistSoon()
}

function handleUplinkEnd(conn, streamId) {
  const record = state.streams[streamId]
  if (record !== undefined) {
    record.uplinkEnds += 1
    if (record.state === 'cancelled') record.uplinkEndsAfterCancel = (record.uplinkEndsAfterCancel ?? 0) + 1
  }
  log(`uplink end conn=${conn.id} stream=${streamId} (logged only; stream keeps producing)`)
  persistSoon()
}

// ---------------------------------------------------------------------------
// Upgrade / handshake
// ---------------------------------------------------------------------------

function safeOriginDetails(origin, host) {
  const result = {
    origin: origin ?? null,
    originScheme: null,
    originAuthority: null,
    originPort: null,
    originHasPort: false,
    originAuthorityEqualsHost: false,
    originHostName: null,
  }
  if (typeof origin !== 'string' || origin.length === 0) return result
  const match = /^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#]*)/.exec(origin)
  if (match === null) return result
  result.originScheme = match[1].toLowerCase()
  result.originAuthority = match[2]
  const portMatch = /:(\d+)$/.exec(match[2])
  if (portMatch !== null) {
    result.originHasPort = true
    result.originPort = portMatch[1]
  }
  result.originAuthorityEqualsHost = typeof host === 'string' && host.length > 0
    && match[2].toLowerCase() === host.toLowerCase()
  try {
    result.originHostName = new URL(origin).hostname
  } catch { /* ignore */ }
  return result
}

/**
 * Build the handshake evidence record. This is the ONLY place request headers
 * are inspected; no raw header values are copied except the non-secret Origin,
 * Host and optional Sec-WebSocket-Extensions offer. Cookie values, cookie
 * names, Sec-WebSocket-Key and authorization data never enter the record.
 */
function describeHandshake(req, { ts, connectionId, secKey }) {
  const headers = req.headers ?? {}
  const headerNames = Object.keys(headers).sort()
  const cookieRaw = typeof headers.cookie === 'string' ? headers.cookie : ''
  const cookiePairs = cookieRaw.split(';').map((part) => part.trim()).filter((part) => part.length > 0)
  const cookieNames = cookiePairs.map((pair) => {
    const eq = pair.indexOf('=')
    return (eq >= 0 ? pair.slice(0, eq) : pair).trim()
  })
  const dshRemoteNames = cookieNames.filter((name) => name.startsWith('dsh-remote-'))
  const otherNames = cookieNames.filter((name) => !name.startsWith('dsh-remote-'))
  const hasCookie = cookieRaw.length > 0
  const origin = typeof headers.origin === 'string' ? headers.origin : null
  const host = typeof headers.host === 'string' ? headers.host : null
  const originDetails = safeOriginDetails(origin, host)
  const upgrade = typeof headers.upgrade === 'string' ? headers.upgrade.toLowerCase() : ''
  const connection = typeof headers.connection === 'string' ? headers.connection.toLowerCase() : ''
  const secVersion = typeof headers['sec-websocket-version'] === 'string' ? headers['sec-websocket-version'] : null
  const extensions = typeof headers['sec-websocket-extensions'] === 'string' ? headers['sec-websocket-extensions'] : null
  const hasProtocol = headers['sec-websocket-protocol'] !== undefined
  const safeKey = typeof secKey === 'string' ? secKey : ''
  let secKeyLooksValid = false
  try { secKeyLooksValid = Buffer.from(safeKey, 'base64').length === 16 } catch { secKeyLooksValid = false }

  return {
    id: `hs-${nextId('handshake')}`,
    ts,
    t: ts - runtime.startedAt,
    connectionId,
    remoteAddress: req.socket?.remoteAddress ?? null,
    method: typeof req.method === 'string' ? req.method : null,
    path: MUX_PATH,
    accepted: false,
    rejection: null,
    responseStatus: null,
    // --- Cookie: presence / prefix / mask ONLY (no values, no raw header) ---
    hasCookie,
    cookieCount: cookiePairs.length,
    cookiePrefixDshRemote: dshRemoteNames.length > 0,
    cookieName: dshRemoteNames.length > 0 ? 'dsh-remote-*' : (hasCookie ? 'other-*' : null),
    dshRemoteCookieCount: dshRemoteNames.length,
    hasOtherCookie: otherNames.length > 0,
    // --- Origin / Host (non-secret raw values, as requested) ---
    origin,
    host,
    originScheme: originDetails.originScheme,
    originAuthority: originDetails.originAuthority,
    originPort: originDetails.originPort,
    originHasPort: originDetails.originHasPort,
    originAuthorityEqualsHost: originDetails.originAuthorityEqualsHost,
    originHostName: originDetails.originHostName,
    // --- WebSocket request headers (presence/flags only) ---
    hasUpgrade: upgrade.includes('websocket'),
    hasConnection: connection.split(',').map((part) => part.trim()).includes('upgrade'),
    hasSecKey: safeKey.length > 0,
    secKeyLooksValid,
    secVersion,
    hasSecWebSocketProtocol: hasProtocol,
    hasSecWebSocketExtensions: extensions !== null,
    secWebSocketExtensions: extensions,
    headerNames,
    // --- Response evidence ---
    responseHeaders: null,
    responseHasSecWebSocketProtocol: false,
    responseHasSecWebSocketExtensions: false,
    responseSecWebSocketAccept: null,
  }
}

function rejectUpgrade(socket, status, statusText, body) {
  try {
    const payload = Buffer.from(body ?? '', 'utf8')
    socket.write(`HTTP/1.1 ${status} ${statusText}\r\nConnection: close\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: ${payload.length}\r\n\r\n`)
    socket.write(payload)
    socket.end()
  } catch { /* ignore */ }
  setTimeout(() => { try { socket.destroy() } catch { /* ignore */ } }, 100).unref?.()
}

function onUpgrade(req, socket, head) {
  let pathname = ''
  try { pathname = new URL(req.url ?? '/', 'http://mock.invalid').pathname } catch { pathname = '' }
  if (pathname !== MUX_PATH) {
    rejectUpgrade(socket, 404, 'Not Found', JSON.stringify({ ok: false, error: 'not-found', path: pathname }))
    return
  }
  let connectionId = 'conn-0'
  try {
    const ts = Date.now()
    connectionId = `conn-${nextId('conn')}`
    const secKey = typeof req.headers['sec-websocket-key'] === 'string' ? req.headers['sec-websocket-key'] : ''
    const record = describeHandshake(req, { ts, connectionId, secKey })
    const rejectionReasons = []
    if (req.method !== 'GET') rejectionReasons.push('method-not-get')
    if (!record.hasUpgrade) rejectionReasons.push('missing-upgrade-websocket')
    if (!record.hasConnection) rejectionReasons.push('missing-connection-upgrade')
    if (!record.hasSecKey) rejectionReasons.push('missing-sec-websocket-key')
    if (record.secVersion !== '13') rejectionReasons.push('sec-websocket-version-not-13')
    record.accepted = rejectionReasons.length === 0
    record.rejection = rejectionReasons.length > 0 ? rejectionReasons.join(',') : null
    record.responseStatus = record.accepted ? 101 : 400
    state.handshakes.push(record)
    persistSoon()
    if (!record.accepted) {
      log(`handshake REJECTED conn=${connectionId} reasons=${rejectionReasons.join(',')}`)
      rejectUpgrade(socket, 400, 'Bad Request', JSON.stringify({ ok: false, error: 'mock handshake rejected', reasons: rejectionReasons }))
      return
    }
    // Accept ANY Cookie / Origin: the mock is not an auth boundary. Cookie and
    // Origin presence are recorded above for evidence only.
    const accept = createHash('sha1').update(`${secKey}${WS_GUID}`).digest('base64')
    const responseLines = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '',
      '',
    ]
    socket.write(responseLines.join('\r\n'))
    record.responseHeaders = ['connection', 'sec-websocket-accept', 'upgrade']
    record.responseHasSecWebSocketProtocol = false
    record.responseHasSecWebSocketExtensions = false
    record.responseSecWebSocketAccept = accept
    log(`handshake accepted conn=${connectionId} hasCookie=${record.hasCookie} cookiePrefixDshRemote=${record.cookiePrefixDshRemote} cookieName=${record.cookieName} origin=${record.origin ?? 'null'} sameAuthority=${record.originAuthorityEqualsHost} originHasPort=${record.originHasPort} extensions=${record.secWebSocketExtensions ?? 'null'} headers=${headerNamesForLog(record.headerNames)}`)

    const conn = {
      id: connectionId,
      generation,
      socket,
      t0: ts,
      buffer: Buffer.alloc(0),
      fragments: null,
      closed: false,
      closeSent: false,
      closeReceived: false,
      closeRecorded: false,
      closeTimer: null,
      destroyTimer: null,
      pingTimer: null,
      streams: new Set(),
      summary: {
        id: connectionId,
        generation,
        ts,
        remoteAddress: req.socket?.remoteAddress ?? null,
        state: 'open',
        closedAt: null,
        closeCode: null,
        closeReason: null,
      },
    }
    connections.add(conn)
    state.connections.push(conn.summary)
    try {
      socket.setNoDelay?.(true)
      socket.setKeepAlive?.(true, 30000)
    } catch { /* ignore */ }
    socket.on('data', (chunk) => onSocketData(conn, chunk))
    socket.on('error', (error) => {
      log(`socket error conn=${conn.id} code=${error?.code ?? 'unknown'}`)
    })
    socket.on('close', () => onSocketClose(conn))
    socket.on('end', () => { /* close event follows */ })
    startPingTimer(conn)
    persistSoon()
    if (head !== undefined && head.length > 0) onSocketData(conn, head)
  } catch (error) {
    log(`upgrade error: ${error?.stack ?? error}`)
    try { socket.destroy() } catch { /* ignore */ }
  }
}

function headerNamesForLog(names) {
  // Header names only; never any value.
  return names.join(',')
}

function onSocketClose(conn) {
  if (conn.closed === true) {
    connections.delete(conn)
    return
  }
  conn.closed = true
  clearConnTimers(conn)
  connections.delete(conn)
  if (conn.generation !== generation) return
  const ts = Date.now()
  conn.summary.state = 'closed'
  conn.summary.closedAt = ts
  for (const streamId of [...conn.streams]) {
    const entry = activeStreams.get(streamId)
    if (entry !== undefined && entry.conn === conn) {
      clearStreamTimers(entry)
      entry.record.active = false
      entry.record.state = 'socket-closed'
      entry.record.closedAt = ts
      activeStreams.delete(streamId)
    } else {
      const record = state.streams[streamId]
      if (record !== undefined && record.active === true) {
        record.active = false
        record.state = 'socket-closed'
        record.closedAt = ts
      }
    }
  }
  conn.streams.clear()
  if (!conn.closeRecorded) {
    recordClosed(conn, { code: null, reason: '', by: 'transport', ts })
  }
  log(`socket closed conn=${conn.id}; active streams cleaned`)
  persistSoon()
}

// ---------------------------------------------------------------------------
// Reset
// ---------------------------------------------------------------------------

function resetAll(reason) {
  generation += 1
  seqCounters = {}
  for (const conn of [...connections]) {
    clearConnTimers(conn)
    conn.closeSent = true
    conn.closeRecorded = true
    for (const streamId of [...conn.streams]) {
      const entry = activeStreams.get(streamId)
      if (entry !== undefined) clearStreamTimers(entry)
    }
    conn.streams.clear()
    try {
      const payload = Buffer.alloc(2 + Buffer.byteLength('mock reset', 'utf8'))
      payload.writeUInt16BE(1000, 0)
      payload.write('mock reset', 2, 'utf8')
      conn.socket.write(encodeServerFrame(0x8, payload))
      conn.socket.end()
    } catch { /* ignore */ }
    setTimeout(() => { try { conn.socket.destroy() } catch { /* ignore */ } }, 200).unref?.()
  }
  connections.clear()
  activeStreams.clear()
  for (const timer of [...lateTimers]) clearTimeout(timer)
  lateTimers.clear()
  runtime.resetCount += 1
  const resetAt = Date.now()
  state = freshState(resetAt)
  log(`reset (${reason}) resetCount=${runtime.resetCount}`)
  flushState()
  return { ok: true, resetAt, resetCount: runtime.resetCount }
}

// ---------------------------------------------------------------------------
// HTTP server
// ---------------------------------------------------------------------------

function respondJson(res, status, value) {
  const body = Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8')
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

const server = http.createServer((req, res) => {
  let pathname = ''
  try { pathname = new URL(req.url ?? '/', 'http://mock.invalid').pathname } catch { pathname = '' }
  if (req.method === 'GET' && pathname === STATE_PATH) {
    req.resume()
    refreshDerived()
    respondJson(res, 200, state)
    return
  }
  if (req.method === 'POST' && pathname === RESET_PATH) {
    req.resume()
    const result = resetAll('http')
    respondJson(res, 200, result)
    return
  }
  if (req.method === 'GET' && pathname === '/__mock/health') {
    req.resume()
    respondJson(res, 200, { ok: true, mock: 'p05-mock-mux', pid: process.pid, port: runtime.port })
    return
  }
  if (pathname === MUX_PATH) {
    req.resume()
    respondJson(res, 426, {
      ok: false,
      error: 'upgrade-required',
      message: 'GET /api/remote.mux is a WebSocket endpoint; send Upgrade: websocket + Sec-WebSocket-Key',
    })
    return
  }
  req.resume()
  respondJson(res, 404, { ok: false, error: 'not-found', method: req.method, path: pathname })
})

server.on('upgrade', onUpgrade)
server.on('clientError', (error, socket) => {
  try { socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n') } catch { /* ignore */ }
})
server.on('error', (error) => {
  const code = error?.code ?? 'unknown'
  if (code === 'EADDRINUSE') {
    out(`[mock-mux] cannot bind ${runtime.host}:${runtime.requestedPort}: address already in use.`)
    out('[mock-mux] If DSH is still listening on 3092, do NOT kill it from here; use another port for self-tests.')
  } else {
    out(`[mock-mux] server error: ${code} ${error?.message ?? ''}`)
  }
  process.exit(1)
})

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

let shuttingDown = false
function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  out(`[mock-mux] ${signal}: shutting down`)
  for (const conn of [...connections]) {
    clearConnTimers(conn)
    for (const streamId of [...conn.streams]) {
      const entry = activeStreams.get(streamId)
      if (entry !== undefined) clearStreamTimers(entry)
    }
    conn.streams.clear()
    try { conn.socket.destroy() } catch { /* ignore */ }
  }
  connections.clear()
  activeStreams.clear()
  for (const timer of [...lateTimers]) clearTimeout(timer)
  lateTimers.clear()
  if (persistTimer !== null) {
    clearTimeout(persistTimer)
    persistTimer = null
  }
  try { flushState() } catch { /* ignore */ }
  try { server.close() } catch { /* ignore */ }
  setTimeout(() => process.exit(0), 40)
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGHUP', () => shutdown('SIGHUP'))
process.on('uncaughtException', (error) => {
  out(`[mock-mux] uncaughtException: ${error?.stack ?? error}`)
  try { flushState() } catch { /* ignore */ }
  process.exit(1)
})
process.on('unhandledRejection', (error) => {
  out(`[mock-mux] unhandledRejection: ${error?.stack ?? error}`)
  try { flushState() } catch { /* ignore */ }
  process.exit(1)
})

function formatListenHost(host) {
  return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
}

server.listen(requestedPort, runtime.host, () => {
  const address = server.address()
  runtime.port = address !== null && typeof address === 'object' ? address.port : requestedPort
  refreshDerived()
  out(`[mock-mux] listening http://${formatListenHost(runtime.host)}:${runtime.port}`)
  out(`[mock-mux] P0-05 mock mux ready | ws: GET ${MUX_PATH} | state: GET ${STATE_PATH} | reset: POST ${RESET_PATH}`)
  out(`[mock-mux] state file: ${runtime.statePath}`)
  out(`[mock-mux] heartbeat: replyPong=${runtime.noPong ? 'NO (--no-pong)' : 'yes'} pingIntervalMs=${runtime.pingIntervalMs} lateAfterCancelMs=${runtime.lateAfterCancel ? LATE_AFTER_CANCEL_MS : 0} host=${runtime.host} port=${runtime.port}`)
  out(`[mock-mux] never logs Cookie values or Sec-WebSocket-Key; accepts any Cookie/Origin by design.`)
  flushState()
})
