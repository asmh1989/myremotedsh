#!/usr/bin/env node
/**
 * P2-05 deterministic interaction E2E client (zero npm dependencies).
 *
 * Mode A (default, Node-only, no device):
 *   - redeems the isolated Host's one-time owner URL into an in-memory owner cookie
 *     (the URL/token/cookie are NEVER printed or written by this script),
 *   - creates a live root session with session/create in this isolated DSH_HOME,
 *   - opens WS `/api/remote.mux` and the `$events` endpoint on one primary stream,
 *     plus (by default) a second observer `$events` stream,
 *   - asks the test plugin (loopback control API) to trigger synthetic fixtures,
 *     strictly validates ready/emit/waterfall/cancel shapes,
 *   - answers ONLY through `$events/result`: approval is hard-coded to rejection;
 *     question answers cover single-select, multi-select, custom text, and skip,
 *   - verifies the plugin's settled outcome equals what was sent, and verifies that
 *     the observer gets the Host `cancel` frame once the primary answer settles.
 *
 * Mode B (`--manual`, for the lead's device-app UI test):
 *   - does NOT open a remote.mux stream and does NOT auto-answer,
 *   - triggers a fixture and waits for the paired device app's owner client to
 *     answer; the trigger outcome is read from the plugin's control API,
 *   - approval must settle as rejected; question answers are shape-checked only
 *     (the tester chooses the labels/text/skip on the device).
 *
 * Usage:
 *   node tools/native-p205/e2e-client.mjs [--runtime <dir>] [--timeout-ms 15000]
 *       [--rounds approval,question-select,question-text-skip] [--no-observer]
 *   node tools/native-p205/e2e-client.mjs --manual --rounds approval --timeout-ms 180000
 *   node tools/native-p205/e2e-client.mjs --manual --rounds timed,deadline --timeout-ms 180000
 *
 * `--rounds` names: approval, approval-minimal, question (alias of question-select),
 * question-select, question-text-skip, question-freeform, timed, deadline.
 * `timed` is a real askTimed(wait.timed, 8s) probe (answer inside 8s or timeout ->
 * {pending:true,callId}); `deadline` is a real ask(timeoutMs:8000) probe
 * (answer/hold, or Host ASK_TIMED_OUT). Neither is a tool call, so no continued
 * projection exists for them.
 */
import http from 'node:http'
import https from 'node:https'
import { mkdirSync, readFileSync, existsSync } from 'node:fs'
import { randomBytes, randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const argv = process.argv.slice(2)
function arg(name, fallback) {
  const index = argv.indexOf(name)
  if (index === -1) return fallback
  if (index + 1 >= argv.length) throw new Error(`${name} needs a value`)
  return argv[index + 1]
}
function hasFlag(name) { return argv.includes(name) }

if (hasFlag('--help') || hasFlag('-h')) {
  console.log('Usage: node tools/native-p205/e2e-client.mjs [--runtime <dir>] [--owner-url-file <path>]')
  console.log('       [--control-port <n>] [--timeout-ms <ms>] [--no-observer] [--manual]')
  console.log('       [--manual-pre-trigger-ms <ms>]')
  console.log('       [--rounds approval,question-select,question-text-skip]')
  console.log('Rounds: approval | approval-minimal | question | question-select | question-text-skip | question-freeform | timed | deadline')
  console.log('Read tools/native-p205/README.md. Secrets (owner URL/token/cookie) are never printed.')
  process.exit(0)
}

const runtime = resolve(arg('--runtime', join(tmpdir(), 'dsh-native-p205')))
const ownerUrlFile = arg('--owner-url-file', join(runtime, 'owner-url.txt'))
const manual = hasFlag('--manual')
const noObserver = hasFlag('--no-observer')
const timeoutMs = Number(arg('--timeout-ms', manual ? '180000' : '15000'))
const manualPreTriggerMs = Number(arg('--manual-pre-trigger-ms', '0'))
const roundsArg = arg('--rounds', 'approval,question-select,question-text-skip')
const workspaceDir = join(runtime, 'workspace')
if (!Number.isFinite(timeoutMs) || timeoutMs < 1000) throw new Error('--timeout-ms must be a number >= 1000')
if (!Number.isFinite(manualPreTriggerMs) || manualPreTriggerMs < 0) throw new Error('--manual-pre-trigger-ms must be a number >= 0')

let controlPort = arg('--control-port')
if (controlPort === undefined) {
  try {
    controlPort = JSON.parse(readFileSync(join(runtime, 'control.json'), 'utf8')).port
  } catch {
    fail('cannot read control.json in the runtime directory; was start-host.mjs run for this --runtime?')
  }
}
controlPort = Number(controlPort)
if (!Number.isInteger(controlPort) || controlPort < 1 || controlPort > 65535) fail('invalid control port')

// Secrets live only in these in-memory variables. Never log/print them.
let ownerToken = ''
let ownerCookie = ''
let origin = ''

function fail(message) {
  console.error('p205 e2e: ' + message)
  process.exit(1)
}

function delay(ms) { return new Promise((resolveDelay) => setTimeout(resolveDelay, ms)) }

function safeNetworkDetail(error) {
  if (error && typeof error === 'object') {
    const cause = error.cause && typeof error.cause === 'object' ? error.cause : undefined
    return String(cause?.code ?? error.code ?? error.name ?? 'network error')
  }
  return 'network error'
}

// ---------------------------------------------------------------------------
// Small strict-shape helpers
// ---------------------------------------------------------------------------

function isRecord(value) { return typeof value === 'object' && value !== null && !Array.isArray(value) }
function own(object, key) { return Object.prototype.hasOwnProperty.call(object, key) }
function isNonEmptyString(value) { return typeof value === 'string' && value.length > 0 }

function assertExactKeys(value, keys, path) {
  if (!isRecord(value)) throw new Error(`${path} must be a plain object`)
  const actual = Object.keys(value)
  const missing = keys.filter((key) => !own(value, key))
  const extra = actual.filter((key) => !keys.includes(key))
  if (missing.length > 0 || extra.length > 0) {
    throw new Error(`${path}: exact keys required; missing=[${missing.join(',')}] extra=[${extra.join(',')}]`)
  }
}
function assertKeysWithin(value, allowed, path) {
  if (!isRecord(value)) throw new Error(`${path} must be a plain object`)
  const extra = Object.keys(value).filter((key) => !allowed.includes(key))
  if (extra.length > 0) throw new Error(`${path}: unexpected own key(s): ${extra.join(',')}`)
}
function assertNonEmptyString(value, path) {
  if (!isNonEmptyString(value)) throw new Error(`${path} must be a non-empty string`)
}
function assertJsonSafe(value, path, depth = 0) {
  if (depth > 100) throw new Error(`${path} is nested too deeply`)
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`${path} must be a finite number`)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertJsonSafe(item, `${path}[${index}]`, depth + 1))
    return
  }
  if (isRecord(value)) {
    for (const [key, item] of Object.entries(value)) assertJsonSafe(item, `${path}.${key}`, depth + 1)
    return
  }
  throw new Error(`${path} is not JSON-safe`)
}
function isLocalizedStrings(value, path) {
  if (!isRecord(value)) throw new Error(`${path} must be an object`)
  if (!isNonEmptyString(value.en)) throw new Error(`${path}.en must be a non-empty string`)
  for (const [key, item] of Object.entries(value)) {
    if (typeof item !== 'string') throw new Error(`${path}.${key} must be a string`)
  }
}
function assertUniqueQuestionIds(questions, path) {
  const ids = new Set()
  questions.forEach((question, index) => {
    if (ids.has(question.id)) throw new Error(`${path}[${index}].id is duplicated`)
    ids.add(question.id)
  })
}

// Strict validators for the rc.3/rc.4 `$events` value union.
function validateReady(value) {
  assertExactKeys(value, ['type', 'clientId', 'host'], 'ready')
  assertNonEmptyString(value.clientId, 'ready.clientId')
  assertExactKeys(value.host, ['home'], 'ready.host')
  if (typeof value.host.home !== 'string') throw new Error('ready.host.home must be a string')
  // Deliberately NOT logged or copied into any summary.
}

function validateEmit(value) {
  assertExactKeys(value, ['type', 'event', 'args'], 'emit')
  assertNonEmptyString(value.event, 'emit.event')
  if (!Array.isArray(value.args)) throw new Error('emit.args must be an array')
  assertJsonSafe(value.args, 'emit.args')
}

function validateCancel(value) {
  assertExactKeys(value, ['type', 'eventId'], 'cancel')
  assertNonEmptyString(value.eventId, 'cancel.eventId')
}

function validateApprovalRequest(request) {
  assertKeysWithin(request, ['toolName', 'callId', 'reason', 'displayReason'], 'approval/request.request')
  assertNonEmptyString(request.toolName, 'approval/request.request.toolName')
  if (own(request, 'callId')) assertNonEmptyString(request.callId, 'approval/request.request.callId')
  if (own(request, 'reason')) {
    if (typeof request.reason !== 'string') throw new Error('approval/request.request.reason must be a string')
  }
  if (own(request, 'displayReason')) isLocalizedStrings(request.displayReason, 'approval/request.request.displayReason')
}

function validateOptions(question, path) {
  if (!own(question, 'options')) return
  if (!Array.isArray(question.options)) throw new Error(`${path}.options must be an array`)
  question.options.forEach((option, index) => {
    assertKeysWithin(option, ['label', 'description'], `${path}.options[${index}]`)
    assertNonEmptyString(option.label, `${path}.options[${index}].label`)
    if (own(option, 'description') && typeof option.description !== 'string') {
      throw new Error(`${path}.options[${index}].description must be a string`)
    }
  })
}

function validateIntent(intent, question, path) {
  if (!isRecord(intent)) throw new Error(`${path} must be an object`)
  if (intent.kind === 'approval') {
    assertKeysWithin(intent, ['kind', 'approve', 'reject', 'remember', 'subject', 'display'], path)
    assertNonEmptyString(intent.approve, `${path}.approve`)
    assertNonEmptyString(intent.reject, `${path}.reject`)
    if (own(intent, 'remember')) {
      assertExactKeys(intent.remember, ['approve', 'reject'], `${path}.remember`)
      assertNonEmptyString(intent.remember.approve, `${path}.remember.approve`)
      assertNonEmptyString(intent.remember.reject, `${path}.remember.reject`)
    }
  } else if (intent.kind === 'plan-review') {
    assertKeysWithin(intent, ['kind', 'approve', 'callId'], path)
    assertNonEmptyString(intent.approve, `${path}.approve`)
  } else {
    throw new Error(`${path}.kind must be approval or plan-review`)
  }
  if (typeof question.detail !== 'string') throw new Error(`${path} requires question.detail`)
}

function validateQuestionItem(question, index) {
  const path = `user-questions/request.request.questions[${index}]`
  assertKeysWithin(question, ['id', 'question', 'detail', 'header', 'options', 'multiSelect', 'intent'], path)
  assertNonEmptyString(question.id, `${path}.id`)
  assertNonEmptyString(question.question, `${path}.question`)
  if (own(question, 'detail') && typeof question.detail !== 'string') throw new Error(`${path}.detail must be a string`)
  if (own(question, 'header') && typeof question.header !== 'string') throw new Error(`${path}.header must be a string`)
  if (own(question, 'multiSelect') && typeof question.multiSelect !== 'boolean') {
    throw new Error(`${path}.multiSelect must be a boolean`)
  }
  validateOptions(question, path)
  if (own(question, 'intent')) validateIntent(question.intent, question, `${path}.intent`)
}

function validateQuestionRequest(request) {
  assertKeysWithin(request, ['questions', 'wait', 'timeout'], 'user-questions/request.request')
  if (!Array.isArray(request.questions) || request.questions.length === 0) {
    throw new Error('user-questions/request.request.questions must be a non-empty array')
  }
  request.questions.forEach(validateQuestionItem)
  assertUniqueQuestionIds(request.questions, 'user-questions/request.request.questions')
  if (own(request, 'wait') && own(request, 'timeout')) throw new Error('request.wait and request.timeout are mutually exclusive')
  if (own(request, 'wait')) {
    assertKeysWithin(request.wait, ['callId', 'timed'], 'user-questions/request.request.wait')
    assertNonEmptyString(request.wait.callId, 'user-questions/request.request.wait.callId')
    if (own(request.wait, 'timed') && typeof request.wait.timed !== 'boolean') throw new Error('wait.timed must be a boolean')
  }
  if (own(request, 'timeout')) {
    assertExactKeys(request.timeout, ['id'], 'user-questions/request.request.timeout')
    assertNonEmptyString(request.timeout.id, 'user-questions/request.request.timeout.id')
  }
}

function validateWaterfall(value) {
  assertExactKeys(value, ['type', 'event', 'eventId', 'agentId', 'request'], 'waterfall')
  assertNonEmptyString(value.eventId, 'waterfall.eventId')
  assertNonEmptyString(value.agentId, 'waterfall.agentId')
  if (!isRecord(value.request)) throw new Error('waterfall.request must be a plain object')
  if (own(value.request, 'agent') || own(value.request, 'signal')) {
    throw new Error('waterfall.request must not carry agent or signal')
  }
  assertJsonSafe(value.request, 'waterfall.request')
  if (value.event === 'approval/request') validateApprovalRequest(value.request)
  else if (value.event === 'user-questions/request') validateQuestionRequest(value.request)
  else throw new Error(`waterfall.event ${String(value.event)} is not a supported interaction event`)
}

// ---------------------------------------------------------------------------
// Minimal RFC 6455 client (Cookie/Origin headers, masking, ping/pong, fragments)
// ---------------------------------------------------------------------------

const MAX_MESSAGE_BYTES = 8 * 1024 * 1024

class WsConnection {
  constructor(url, headers) {
    this.url = url
    this.headers = headers
    this.socket = undefined
    this.buffer = Buffer.alloc(0)
    this.fragments = []
    this.fragmentOpcode = 0
    this.closed = false
    this.closeNotified = false
    this.protocolFailed = false
    this.intentionalClose = false
    this.closeCode = undefined
    this.onText = undefined
    this.onClose = undefined
    this.onError = undefined
  }

  connect() {
    return new Promise((resolveConnect, rejectConnect) => {
      let settled = false
      const url = new URL(this.url)
      const transport = url.protocol === 'wss:' ? https : http
      const request = transport.request({
        hostname: url.hostname,
        port: url.port || (url.protocol === 'wss:' ? 443 : 80),
        path: url.pathname + url.search,
        method: 'GET',
        headers: {
          ...this.headers,
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Version': '13',
          'Sec-WebSocket-Key': randomBytes(16).toString('base64'),
        },
        timeout: 8000,
      })
      const rejectOnce = (message) => {
        if (settled) return
        settled = true
        try { request.destroy() } catch { /* ignore */ }
        rejectConnect(new Error(message))
      }
      request.on('upgrade', (_response, socket, head) => {
        if (settled) { socket.destroy(); return }
        settled = true
        this.socket = socket
        socket.setNoDelay?.(true)
        socket.on('data', (chunk) => this._onData(chunk))
        socket.on('error', (error) => this._onSocketError(error))
        socket.on('close', () => this._onSocketClose())
        if (head && head.length > 0) this._onData(head)
        resolveConnect()
      })
      request.on('response', (response) => {
        response.resume()
        rejectOnce(`WebSocket upgrade rejected with HTTP ${response.statusCode}`)
      })
      request.on('timeout', () => rejectOnce('WebSocket connect timed out'))
      request.on('error', (error) => rejectOnce(`WebSocket connect error (${safeNetworkDetail(error)})`))
      request.end()
    })
  }

  _onSocketError(error) {
    if (this.closeNotified) return
    if (!this.intentionalClose) this.onError?.(new Error(`WebSocket error (${safeNetworkDetail(error)})`))
  }

  _onSocketClose() {
    if (this.closeNotified) return
    this.closeNotified = true
    this.closed = true
    this.onClose?.({ intentional: this.intentionalClose, code: this.closeCode })
  }

  _protocolError(message) {
    if (this.protocolFailed) return
    this.protocolFailed = true
    this.onError?.(new Error(`WebSocket protocol error: ${message}`))
    try { this.socket?.destroy() } catch { /* ignore */ }
  }

  sendFrame(opcode, payload) {
    if (!this.socket || this.socket.destroyed) throw new Error('WebSocket is not open')
    let header
    if (payload.length < 126) {
      header = Buffer.from([0x80 | opcode, 0x80 | payload.length])
    } else if (payload.length < 65536) {
      header = Buffer.alloc(4)
      header[0] = 0x80 | opcode
      header[1] = 0x80 | 126
      header.writeUInt16BE(payload.length, 2)
    } else {
      header = Buffer.alloc(10)
      header[0] = 0x80 | opcode
      header[1] = 0x80 | 127
      header.writeBigUInt64BE(BigInt(payload.length), 2)
    }
    const mask = randomBytes(4)
    const masked = Buffer.allocUnsafe(payload.length)
    for (let index = 0; index < payload.length; index += 1) masked[index] = payload[index] ^ mask[index % 4]
    this.socket.write(Buffer.concat([header, mask, masked]))
  }

  sendJson(value) { this.sendFrame(0x1, Buffer.from(JSON.stringify(value), 'utf8')) }

  close() {
    if (this.intentionalClose) return
    this.intentionalClose = true
    try { this.sendFrame(0x8, Buffer.from([0x03, 0xe8])) } catch { /* already closed */ }
    try { this.socket?.end() } catch { /* ignore */ }
    setTimeout(() => { try { this.socket?.destroy() } catch { /* ignore */ } }, 250).unref?.()
  }

  _onData(chunk) {
    if (this.protocolFailed) return
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk])
    try {
      for (;;) {
        if (this.buffer.length < 2) break
        const b0 = this.buffer[0]
        const b1 = this.buffer[1]
        const fin = (b0 & 0x80) !== 0
        const opcode = b0 & 0x0f
        const masked = (b1 & 0x80) !== 0
        let length = b1 & 0x7f
        let offset = 2
        if (length === 126) {
          if (this.buffer.length < 4) break
          length = this.buffer.readUInt16BE(2)
          offset = 4
        } else if (length === 127) {
          if (this.buffer.length < 10) break
          const big = this.buffer.readBigUInt64BE(2)
          if (big > BigInt(MAX_MESSAGE_BYTES)) throw new Error('frame too large')
          length = Number(big)
          offset = 10
        }
        let mask
        if (masked) {
          if (this.buffer.length < offset + 4) break
          mask = this.buffer.subarray(offset, offset + 4)
          offset += 4
        }
        if (this.buffer.length < offset + length) break
        const payload = Buffer.from(this.buffer.subarray(offset, offset + length))
        this.buffer = this.buffer.subarray(offset + length)
        if (masked) for (let index = 0; index < payload.length; index += 1) payload[index] ^= mask[index % 4]
        this._frame(fin, opcode, payload)
      }
    } catch (error) {
      this._protocolError(error instanceof Error ? error.message : 'invalid frame')
    }
  }

  _frame(fin, opcode, payload) {
    if (opcode === 0x8) {
      this.closeCode = payload.length >= 2 ? payload.readUInt16BE(0) : 1005
      try { this.sendFrame(0x8, payload.subarray(0, 2)) } catch { /* ignore */ }
      try { this.socket?.end() } catch { /* ignore */ }
      return
    }
    if (opcode === 0x9) { this.sendFrame(0xa, payload); return }
    if (opcode === 0xa) return
    if (opcode === 0x1) {
      if (this.fragmentOpcode !== 0) throw new Error('unexpected text frame during fragmentation')
      if (fin) this._deliver(payload)
      else { this.fragments = [payload]; this.fragmentOpcode = 1 }
      return
    }
    if (opcode === 0x0) {
      if (this.fragmentOpcode === 0) throw new Error('unexpected continuation frame')
      this.fragments.push(payload)
      if (!fin) return
      const data = Buffer.concat(this.fragments)
      this.fragments = []
      this.fragmentOpcode = 0
      this._deliver(data)
      return
    }
    throw new Error(`unexpected WebSocket opcode ${opcode}`)
  }

  _deliver(payload) {
    if (payload.length > MAX_MESSAGE_BYTES) throw new Error('message too large')
    this.onText?.(payload.toString('utf8'))
  }
}

// ---------------------------------------------------------------------------
// `$events` stream wrapper
// ---------------------------------------------------------------------------

const liveStreams = new Set()

class EventStream {
  constructor(label, muxUrl, headers) {
    this.label = label
    this.muxUrl = muxUrl
    this.headers = headers
    this.streamId = 'p205-events-' + randomUUID()
    this.ready = false
    this.clientId = undefined
    this.queue = []
    this.waiter = undefined
    this.finalError = undefined
    this.closing = false
    this.emitCount = 0
    this.waterfallCount = 0
    this.cancelCount = 0
    this.ws = undefined
  }

  async open() {
    const ws = new WsConnection(this.muxUrl, this.headers)
    this.ws = ws
    ws.onText = (text) => this._onText(text)
    ws.onError = (error) => this._fail(error)
    ws.onClose = (info) => {
      if (!this.closing) this._fail(new Error(`${this.label}: $events WebSocket closed unexpectedly (code ${info.code ?? 'unknown'})`))
    }
    await ws.connect()
    ws.sendJson({ type: 'open', streamId: this.streamId, endpoint: '$events', payload: { args: {} } })
    liveStreams.add(this)
    await this.waitFor((frame) => frame.type === 'ready', 'ready', timeoutMs)
    return this
  }

  _onText(text) {
    if (this.finalError) return
    let frame
    try { frame = JSON.parse(text) } catch { this._fail(new Error(`${this.label}: mux frame is not JSON`)); return }
    try { this._onMuxFrame(frame) } catch (error) {
      this._fail(new Error(`${this.label}: ${error instanceof Error ? error.message : 'protocol error'}`))
    }
  }

  _onMuxFrame(frame) {
    if (!isRecord(frame)) throw new Error('mux frame must be an object')
    if (frame.streamId !== this.streamId) throw new Error('mux frame has an unexpected streamId')
    if (frame.type === 'item') {
      assertExactKeys(frame, ['type', 'streamId', 'value'], `${this.label} mux item`)
      this._onValue(frame.value)
      return
    }
    if (frame.type === 'error') {
      assertExactKeys(frame, ['type', 'streamId', 'error'], `${this.label} mux error`)
      assertExactKeys(frame.error, ['code', 'message', 'details'], `${this.label} mux error.error`)
      assertNonEmptyString(frame.error.code, 'mux error.code')
      if (typeof frame.error.message !== 'string') throw new Error('mux error.message must be a string')
      throw new Error(`$events stream error ${frame.error.code}: ${frame.error.message.slice(0, 240)}`)
    }
    if (frame.type === 'end') {
      assertExactKeys(frame, ['type', 'streamId'], `${this.label} mux end`)
      throw new Error('$events stream ended unexpectedly')
    }
    throw new Error(`unexpected mux frame type ${String(frame.type)}`)
  }

  _onValue(value) {
    if (!isRecord(value) || typeof value.type !== 'string') throw new Error('$events value must be an object with a string type')
    if (value.type === 'ready') {
      if (this.ready) throw new Error('duplicate ready frame')
      validateReady(value)
      this.ready = true
      this.clientId = value.clientId
      this._push({ type: 'ready' })
      return
    }
    if (!this.ready) throw new Error(`${value.type} frame received before ready`)
    if (value.type === 'emit') {
      validateEmit(value)
      this.emitCount += 1
      return
    }
    if (value.type === 'waterfall') {
      validateWaterfall(value)
      this.waterfallCount += 1
      this._push({ type: 'waterfall', event: value.event, eventId: value.eventId, agentId: value.agentId, request: value.request })
      return
    }
    if (value.type === 'cancel') {
      validateCancel(value)
      this.cancelCount += 1
      this._push({ type: 'cancel', eventId: value.eventId })
      return
    }
    throw new Error(`unknown $events value type ${value.type}`)
  }

  _fail(error) {
    if (this.finalError) return
    this.finalError = error
    const waiter = this.waiter
    if (waiter) {
      this.waiter = undefined
      clearTimeout(waiter.timer)
      waiter.reject(error)
    }
    try { this.ws?.close() } catch { /* ignore */ }
  }

  _push(frame) {
    const waiter = this.waiter
    if (waiter && waiter.predicate(frame)) {
      this.waiter = undefined
      clearTimeout(waiter.timer)
      waiter.resolve(frame)
      return
    }
    this.queue.push(frame)
  }

  waitFor(predicate, label, waitMs = timeoutMs) {
    if (this.finalError) return Promise.reject(this.finalError)
    const index = this.queue.findIndex(predicate)
    if (index !== -1) return Promise.resolve(this.queue.splice(index, 1)[0])
    if (this.waiter) return Promise.reject(new Error(`${this.label}: overlapping waits are not supported`))
    return new Promise((resolveWait, rejectWait) => {
      const timer = setTimeout(() => {
        if (this.waiter?.timer === timer) {
          this.waiter = undefined
          rejectWait(new Error(`${this.label}: timed out after ${waitMs}ms waiting for ${label}`))
        }
      }, waitMs)
      this.waiter = {
        predicate,
        timer,
        resolve: (frame) => resolveWait(frame),
        reject: (error) => rejectWait(error),
      }
    })
  }

  close() {
    this.closing = true
    try { this.ws?.close() } catch { /* ignore */ }
  }
}

// ---------------------------------------------------------------------------
// Owner login + RPC + loopback plugin control
// ---------------------------------------------------------------------------

function loadOwnerUrl() {
  if (!existsSync(ownerUrlFile)) fail('owner-url file is missing; run start-host.mjs for this --runtime (do not print/share the URL)')
  let parsed
  try { parsed = new URL(readFileSync(ownerUrlFile, 'utf8').trim()) } catch { fail('owner-url file is not a valid URL') }
  ownerToken = parsed.searchParams.get('token') ?? ''
  if (!ownerToken) fail('owner-url file has no token')
  origin = parsed.origin
}

async function login() {
  let response
  try {
    response = await fetch(`${origin}/?token=${encodeURIComponent(ownerToken)}`, {
      redirect: 'manual',
      headers: { accept: 'text/html', 'sec-fetch-site': 'none' },
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    fail(`owner login request failed (${safeNetworkDetail(error)})`)
  }
  const cookies = response.headers.getSetCookie().map((value) => value.split(';')[0]).filter(Boolean)
  if (response.status !== 303 || cookies.length === 0) fail(`owner login failed with HTTP ${response.status}`)
  ownerCookie = cookies.join('; ')
}

function formatRpcError(error) {
  if (!isRecord(error)) return 'unknown RPC error'
  const code = typeof error.code === 'string' ? error.code : 'error'
  const message = typeof error.message === 'string' ? error.message.slice(0, 320) : ''
  return message ? `${code}: ${message}` : code
}

async function ownerRpc(method, args) {
  const rpcId = randomUUID()
  let response
  try {
    response = await fetch(`${origin}/api/${method}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin,
        'sec-fetch-site': 'same-origin',
        cookie: ownerCookie,
      },
      body: JSON.stringify({ type: 'client-request', rpcId, method, payload: { args } }),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    throw new Error(`${method}: RPC transport failed (${safeNetworkDetail(error)})`)
  }
  const text = await response.text()
  if (response.status !== 200) throw new Error(`${method}: HTTP ${response.status}`)
  let envelope
  try { envelope = JSON.parse(text) } catch { throw new Error(`${method}: response is not JSON`) }
  if (!isRecord(envelope) || envelope.type !== 'server-response' || envelope.rpcId !== rpcId) {
    throw new Error(`${method}: unexpected RPC response envelope`)
  }
  if (envelope.result?.ok !== true) throw new Error(`${method} RPC failed: ${formatRpcError(envelope.result?.error)}`)
  return envelope.result.value
}

async function controlCall(path, options = {}) {
  let response
  try {
    response = await fetch(`http://127.0.0.1:${controlPort}${path}`, {
      ...options,
      signal: AbortSignal.timeout(Math.min(Math.max(timeoutMs, 5000), 30000)),
    })
  } catch (error) {
    const wrapped = new Error(`plugin control request failed (${safeNetworkDetail(error)})`)
    wrapped.network = true
    throw wrapped
  }
  const text = await response.text()
  let data
  try { data = JSON.parse(text) } catch { throw new Error(`plugin control ${path} returned non-JSON (HTTP ${response.status})`) }
  return { status: response.status, data }
}

async function waitForHealth() {
  const deadline = Date.now() + Math.min(timeoutMs, 20000)
  let lastError
  while (Date.now() < deadline) {
    try {
      const { status, data } = await controlCall('/health')
      if (status === 200 && data?.ok === true && data.plugin === 'p205-test-trigger') return data
      lastError = new Error(`plugin health returned HTTP ${status}`)
    } catch (error) {
      lastError = error
    }
    await delay(250)
  }
  throw new Error(`test plugin control server not reachable on 127.0.0.1:${controlPort} (${lastError instanceof Error ? lastError.message : 'no health'})`)
}

async function postTrigger(kind, agentId, variant) {
  const deadline = Date.now() + 5000
  for (;;) {
    const { status, data } = await controlCall('/trigger', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind, agentId, variant }),
    })
    if (status === 202 && data?.ok === true && data.trigger?.id) return data.trigger
    if (status === 409 && Date.now() < deadline) { await delay(150); continue }
    throw new Error(`plugin trigger rejected: ${data?.error?.code ?? `HTTP ${status}`}${data?.error?.message ? ` (${data.error.message})` : ''}`)
  }
}

async function waitForTrigger(triggerId, waitMs = timeoutMs) {
  const deadline = Date.now() + waitMs
  let lastError
  for (;;) {
    try {
      const { status, data } = await controlCall('/status')
      if (status !== 200 || data?.ok !== true || !Array.isArray(data.triggers)) {
        lastError = new Error(`plugin status returned HTTP ${status}`)
      } else {
        const record = data.triggers.find((candidate) => candidate.id === triggerId)
        if (!record) lastError = new Error('plugin does not know the trigger id')
        else if (record.phase === 'settled' || record.phase === 'error') return record
      }
    } catch (error) {
      lastError = error
    }
    if (Date.now() >= deadline) {
      throw new Error(`timed out after ${waitMs}ms waiting for trigger ${triggerId.slice(0, 8)} to settle (${lastError instanceof Error ? lastError.message : 'pending'})`)
    }
    await delay(120)
  }
}

async function createSession() {
  mkdirSync(workspaceDir, { recursive: true })
  const value = await ownerRpc('session/create', { request: { cwd: workspaceDir } })
  if (!isRecord(value) || !isNonEmptyString(value.sessionId)) throw new Error('session/create returned no sessionId')
  return value.sessionId
}

// ---------------------------------------------------------------------------
// Rounds: fixture-specific assertions and deterministic answers
// ---------------------------------------------------------------------------

const APPROVAL_TOOL = 'p205.safe-approval-probe'
const ROUNDS = {
  approval: { kind: 'approval', variant: 'full', event: 'approval/request', plan: 'reject' },
  'approval-minimal': { kind: 'approval', variant: 'minimal', event: 'approval/request', plan: 'reject' },
  question: { kind: 'question', variant: 'mixed', event: 'user-questions/request', plan: 'select' },
  'question-select': { kind: 'question', variant: 'mixed', event: 'user-questions/request', plan: 'select' },
  'question-text-skip': { kind: 'question', variant: 'mixed', event: 'user-questions/request', plan: 'text-skip' },
  'question-freeform': { kind: 'question', variant: 'freeform', event: 'user-questions/request', plan: 'freeform' },
  timed: { kind: 'question', variant: 'timed', event: 'user-questions/request', plan: 'single-option' },
  deadline: { kind: 'question', variant: 'deadline', event: 'user-questions/request', plan: 'single-option' },
}

function parseRounds() {
  const names = roundsArg.split(',').map((name) => name.trim()).filter(Boolean)
  if (names.length === 0) throw new Error('--rounds selected no rounds')
  return names.map((name) => {
    const definition = ROUNDS[name]
    if (!definition) throw new Error(`unknown round "${name}" (see --help)`)
    return { name, ...definition }
  })
}

const MIXED_LABELS = [['P2-05 Option A', 'P2-05 Option B'], ['P2-05 Multi A', 'P2-05 Multi B', 'P2-05 Multi C']]
const FREEFORM_LABELS = [[], ['P2-05 Skip A', 'P2-05 Skip B']]
const TIMED_LABELS = ['P2-05 Timed A', 'P2-05 Timed B']
const DEADLINE_LABELS = ['P2-05 Deadline A', 'P2-05 Deadline B']

function labelsOf(question) {
  return Array.isArray(question.options) ? question.options.map((option) => option.label) : []
}

function assertQuestionFixture(round, request) {
  if (round.variant === 'timed' || round.variant === 'deadline') {
    const timed = round.variant === 'timed'
    const expectedId = timed ? 'p205-timed' : 'p205-deadline'
    const expectedLabels = timed ? TIMED_LABELS : DEADLINE_LABELS
    if (!Array.isArray(request.questions) || request.questions.length !== 1) {
      throw new Error('the timed/deadline fixture must contain exactly 1 question')
    }
    const question = request.questions[0]
    if (question.id !== expectedId) throw new Error('unexpected timed/deadline question id')
    const labels = labelsOf(question)
    if (labels.length !== expectedLabels.length || labels.some((label, index) => label !== expectedLabels[index])) {
      throw new Error('unexpected option labels at the timed/deadline question')
    }
    if (timed) {
      if (!isRecord(request.wait) || request.wait.timed !== true) throw new Error('timed fixture must carry wait.timed:true')
      if (typeof request.wait.callId !== 'string' || !request.wait.callId.startsWith('p205-timed-')) {
        throw new Error('timed fixture wait.callId prefix mismatch')
      }
      if (own(request, 'timeout')) throw new Error('timed fixture must not also carry timeout')
    } else {
      if (!isRecord(request.timeout) || typeof request.timeout.id !== 'string' || request.timeout.id.length === 0) {
        throw new Error('deadline fixture must carry timeout:{id}')
      }
      if (own(request, 'wait')) throw new Error('deadline fixture must not also carry wait')
    }
    return
  }
  if (own(request, 'wait') || own(request, 'timeout')) throw new Error('the P2-05 question fixture must be a blocking (no wait/timeout) request')
  const expected = round.variant === 'freeform'
    ? { ids: ['p205-text', 'p205-skip'], labels: FREEFORM_LABELS, multi: [false, false] }
    : { ids: ['p205-single', 'p205-multi'], labels: MIXED_LABELS, multi: [false, true] }
  const questions = request.questions
  if (!Array.isArray(questions) || questions.length !== 2) throw new Error('the P2-05 question fixture must contain exactly 2 questions')
  for (let index = 0; index < 2; index += 1) {
    const question = questions[index]
    if (question.id !== expected.ids[index]) throw new Error(`unexpected question id at index ${index}`)
    if ((question.multiSelect === true) !== expected.multi[index]) throw new Error(`unexpected multiSelect at question ${question.id}`)
    const labels = labelsOf(question)
    if (labels.length !== expected.labels[index].length || labels.some((label, labelIndex) => label !== expected.labels[index][labelIndex])) {
      throw new Error(`unexpected option labels at question ${question.id}`)
    }
  }
}

function assertApprovalFixture(round, request) {
  if (request.toolName !== APPROVAL_TOOL) throw new Error('unexpected approval probe toolName')
  if (round.variant === 'minimal') {
    assertExactKeys(request, ['toolName'], 'minimal approval request (fixture)')
    return
  }
  assertExactKeys(request, ['toolName', 'callId', 'reason', 'displayReason'], 'full approval request (fixture)')
  if (!request.callId.startsWith('p205-call-')) throw new Error('approval fixture callId prefix mismatch')
  if (!request.displayReason.zh?.includes('P2-05') || !request.displayReason.en?.includes('P2-05')) {
    throw new Error('approval fixture displayReason is missing P2-05 text')
  }
}

function answerFor(plan, request) {
  const questions = request.questions
  if (plan === 'single-option') {
    const question = questions[0]
    return { answers: [{ id: question.id, selected: [question.options[0].label] }] }
  }
  if (plan === 'select') {
    return {
      answers: [
        { id: questions[0].id, selected: [questions[0].options[0].label] },
        {
          id: questions[1].id,
          selected: [questions[1].options[0].label, questions[1].options[2].label],
          custom: 'P2-05 custom note from e2e-client',
        },
      ],
    }
  }
  if (plan === 'text-skip') {
    return {
      answers: [
        { id: questions[0].id, selected: [], custom: 'P2-05 typed answer from e2e-client' },
        { id: questions[1].id, selected: [] },
      ],
    }
  }
  if (plan === 'freeform') {
    return {
      answers: [
        { id: questions[0].id, selected: [], custom: 'P2-05 freeform text from e2e-client' },
        { id: questions[1].id, selected: [] },
      ],
    }
  }
  throw new Error(`no deterministic answer plan for ${plan}`)
}

function deepEqual(left, right) {
  if (left === right) return true
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, index) => deepEqual(item, right[index]))
  }
  if (isRecord(left) && isRecord(right)) {
    const leftKeys = Object.keys(left)
    const rightKeys = Object.keys(right)
    return leftKeys.length === rightKeys.length
      && leftKeys.every((key) => own(right, key) && deepEqual(left[key], right[key]))
  }
  return false
}

/** Manual-mode structural validation of whatever answer the device UI submitted. */
function validateManualAnswer(variant, answer) {
  const expected = variant === 'freeform'
    ? { ids: ['p205-text', 'p205-skip'], labels: FREEFORM_LABELS }
    : (variant === 'timed' || variant === 'deadline')
      ? {
          ids: [variant === 'timed' ? 'p205-timed' : 'p205-deadline'],
          labels: [variant === 'timed' ? TIMED_LABELS : DEADLINE_LABELS],
        }
      : { ids: ['p205-single', 'p205-multi'], labels: MIXED_LABELS }
  if (!isRecord(answer)) throw new Error('answer must be an object')
  assertExactKeys(answer, ['answers'], 'answer')
  if (!Array.isArray(answer.answers) || answer.answers.length !== expected.ids.length) {
    throw new Error(`answer.answers must have exactly ${expected.ids.length} items`)
  }
  const seen = new Set()
  for (const [index, item] of answer.answers.entries()) {
    assertKeysWithin(item, ['id', 'selected', 'custom'], `answer.answers[${index}]`)
    if (!expected.ids.includes(item.id)) throw new Error(`answer.answers[${index}].id is not a fixture question id`)
    if (seen.has(item.id)) throw new Error(`answer.answers[${index}].id is duplicated`)
    seen.add(item.id)
    const questionIndex = expected.ids.indexOf(item.id)
    if (!Array.isArray(item.selected) || item.selected.some((label) => typeof label !== 'string')) {
      throw new Error(`answer.answers[${index}].selected must be an array of strings`)
    }
    for (const label of item.selected) {
      if (!expected.labels[questionIndex].includes(label)) throw new Error(`answer selected label is not offered by question ${item.id}`)
    }
    if (expected.labels[questionIndex].length === 0 && item.selected.length !== 0) {
      throw new Error(`freeform question ${item.id} must not select labels`)
    }
    if (own(item, 'custom')) {
      if (typeof item.custom !== 'string' || item.custom.trim().length === 0) throw new Error(`answer.answers[${index}].custom must be a non-empty string when present`)
    }
    if (item.selected.length === 0 && !own(item, 'custom')) { /* skip: valid */ }
  }
  return {
    answerCount: answer.answers.length,
    ids: answer.answers.map((item) => item.id),
    selectedCounts: answer.answers.map((item) => item.selected.length),
    customPresent: answer.answers.map((item) => own(item, 'custom')),
  }
}

function shortId(value) { return typeof value === 'string' ? value.slice(0, 8) : '' }

/** askTimed timed out: the real Host returns {pending:true, callId}. */
function isTimedPendingOutcome(round, record) {
  if (round.variant !== 'timed' || record.phase !== 'settled' || !isRecord(record.outcome)) return false
  const outcome = record.outcome
  return Object.keys(outcome).sort().join(',') === 'callId,pending'
    && outcome.pending === true
    && typeof outcome.callId === 'string'
    && outcome.callId.startsWith('p205-timed-')
}

/** The blocking ask(timeoutMs) rejected after its Host deadline. */
function isDeadlineTimeoutRecord(round, record) {
  return round.variant === 'deadline' && record.phase === 'error'
    && isRecord(record.error) && record.error.code === 'ASK_TIMED_OUT'
}

// ---------------------------------------------------------------------------
// Modes
// ---------------------------------------------------------------------------

async function runAuto(rounds) {
  const wsBase = origin.replace(/^http/i, (scheme) => (scheme.toLowerCase() === 'https' ? 'wss' : 'ws'))
  const muxUrl = `${wsBase}/api/remote.mux`
  const headers = { Cookie: ownerCookie, Origin: origin, 'Sec-Fetch-Site': 'same-origin' }

  const primary = new EventStream('primary', muxUrl, headers)
  await primary.open()
  let observer
  if (!noObserver) {
    observer = new EventStream('observer', muxUrl, headers)
    await observer.open()
  }

  const sessionId = await createSession()
  await delay(250)
  const stale = primary.queue.some((frame) => frame.type === 'waterfall')
    || (observer !== undefined && observer.queue.some((frame) => frame.type === 'waterfall'))
  if (stale) throw new Error('a pending waterfall was replayed before any trigger; this Host has unresolved interaction state — stop it and start a fresh runtime')

  const summaries = []
  for (const round of rounds) {
    const trigger = await postTrigger(round.kind, sessionId, round.variant)
    const waterfall = await primary.waitFor((frame) => frame.type === 'waterfall' && frame.event === round.event, `${round.event} waterfall`, timeoutMs)
    if (waterfall.agentId !== sessionId) throw new Error(`${round.name}: waterfall.agentId does not match the session created by this run`)
    if (round.kind === 'approval') assertApprovalFixture(round, waterfall.request)
    else assertQuestionFixture(round, waterfall.request)

    let observerWaterfall
    if (observer !== undefined) {
      observerWaterfall = await observer.waitFor((frame) => frame.type === 'waterfall' && frame.event === round.event, `observer ${round.event} waterfall`, timeoutMs)
      if (observerWaterfall.eventId !== waterfall.eventId) throw new Error(`${round.name}: observer saw a different eventId`)
      if (!deepEqual(observerWaterfall.request, waterfall.request)) throw new Error(`${round.name}: observer saw a different request`)
    }

    // The ONLY approval answer this tool can construct: rejection.
    const outcome = round.kind === 'approval'
      ? { kind: 'result', value: 'rejected' }
      : { kind: 'result', value: answerFor(round.plan, waterfall.request) }

    const rpcValue = await ownerRpc('$events/result', {
      clientId: primary.clientId,
      eventId: waterfall.eventId,
      outcome,
    })
    if (rpcValue !== undefined) throw new Error(`${round.name}: $events/result returned an unexpected value (expected ok:true without value)`)

    const record = await waitForTrigger(trigger.id, timeoutMs)
    if (record.phase !== 'settled') {
      throw new Error(`${round.name}: trigger ${shortId(trigger.id)} ended in phase ${record.phase}: ${record.error?.name ?? 'Error'} ${record.error?.message ?? ''}`.trim())
    }
    if (round.kind === 'approval') {
      if (record.outcome !== 'rejected') throw new Error(`${round.name}: synthetic approval settled with an unexpected outcome (expected rejected)`)
    } else if (!deepEqual(record.outcome, outcome.value)) {
      throw new Error(`${round.name}: plugin settled with a different question answer than the one sent`)
    }

    let cancelObserved = false
    if (observer !== undefined) {
      // Host removes the answering client's delivery before settling, so the
      // primary gets no cancel frame for its own answer; the still-delivered
      // observer is the client that proves the Host cancel broadcast.
      await observer.waitFor((frame) => frame.type === 'cancel' && frame.eventId === waterfall.eventId, 'observer cancel frame', timeoutMs)
      cancelObserved = true
    }

    summaries.push({
      round: round.name,
      event: round.event,
      eventIdPrefix: shortId(waterfall.eventId),
      requestKeys: Object.keys(waterfall.request),
      agentMatched: true,
      observerSawSameWaterfall: observer !== undefined,
      resultAccepted: true,
      pluginPhase: record.phase,
      ...(round.kind === 'approval' ? { approvalSent: 'rejected', pluginOutcome: record.outcome } : { answer: outcome.value }),
      observerCancelFrame: cancelObserved,
      elapsedMs: record.elapsedMs,
    })
    console.error(`[p205] PASS ${round.name}: ${round.event} -> ${round.kind === 'approval' ? 'rejected' : 'structured answers'}${cancelObserved ? '; observer cancel observed' : ''}`)
  }

  return {
    ok: true,
    mode: 'auto',
    origin,
    sessionIdPrefix: shortId(sessionId),
    stream: { readyFirst: true, clientIdIsNonEmpty: primary.clientId.length > 0, emitFramesIgnored: primary.emitCount },
    observerCancelVerified: observer !== undefined,
    rounds: summaries,
  }
}

async function runManual(rounds) {
  const sessionId = await createSession()
  if (manualPreTriggerMs > 0) {
    // A short-lived timed question (8s) would otherwise leave no time to open
    // the newly created session in the device app. Announce the id, wait for
    // the operator to open it, then fire the trigger.
    console.error(`[p205] MANUAL opened session=${sessionId}; waiting ${manualPreTriggerMs}ms before trigger`)
    await delay(manualPreTriggerMs)
  }
  const summaries = []
  for (const round of rounds) {
    const trigger = await postTrigger(round.kind, sessionId, round.variant)
    console.error(`[p205] MANUAL waiting for the device app to answer ${round.name}; or for its 8s Host deadline (trigger ${shortId(trigger.id)}); wait timeout ${timeoutMs}ms`)
    const record = await waitForTrigger(trigger.id, timeoutMs)
    if (isTimedPendingOutcome(round, record)) {
      summaries.push({
        round: round.name, event: round.event, pluginPhase: record.phase,
        timedOut: true, elapsedMs: record.elapsedMs,
        note: 'askTimed deadline reached without a device answer; Host returned {pending:true, callId} (not an answer)',
      })
      console.error(`[p205] PASS ${round.name}: timed wait expired into Host pending outcome`)
      continue
    }
    if (isDeadlineTimeoutRecord(round, record)) {
      summaries.push({
        round: round.name, event: round.event, pluginPhase: record.phase,
        deadlineExpired: true, errorCode: record.error.code, elapsedMs: record.elapsedMs,
        note: 'blocking ask(timeoutMs) rejected ASK_TIMED_OUT after 8s (not an answer; device sent no $events/result)',
      })
      console.error(`[p205] PASS ${round.name}: Host blocking deadline expired with ASK_TIMED_OUT`)
      continue
    }
    if (record.phase !== 'settled') {
      throw new Error(`${round.name}: trigger ended in phase ${record.phase}: ${record.error?.name ?? 'Error'} ${record.error?.message ?? ''}`.trim())
    }
    if (round.kind === 'approval') {
      if (record.outcome !== 'rejected') throw new Error(`${round.name}: approval settled as ${JSON.stringify(record.outcome)} instead of rejected; the safety probe expects a rejection`)
      summaries.push({ round: round.name, event: round.event, pluginPhase: record.phase, approvalOutcome: record.outcome, elapsedMs: record.elapsedMs })
      console.error(`[p205] PASS ${round.name}: device rejection reached the Host waterfall`)
    } else {
      const checked = validateManualAnswer(round.variant, record.outcome)
      summaries.push({ round: round.name, event: round.event, pluginPhase: record.phase, answerShape: checked, elapsedMs: record.elapsedMs })
      console.error(`[p205] PASS ${round.name}: device answer reached the Host (shape valid; custom text not printed)`)
    }
  }
  return {
    ok: true,
    mode: 'manual',
    origin,
    sessionIdPrefix: shortId(sessionId),
    note: 'manual mode does not open $events; wire-frame checks are performed by the device app, this script verifies the plugin-settled Host outcome',
    rounds: summaries,
  }
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

async function main() {
  if (!existsSync(join(runtime, 'server.pid'))) fail(`runtime ${runtime} has no server.pid; start the isolated Host first`)
  const rounds = parseRounds()
  loadOwnerUrl()
  await login()
  const health = await waitForHealth()
  console.error(`[p205] plugin ${health.plugin} ready; origin=${origin}; mode=${manual ? 'manual' : 'auto'}; rounds=${rounds.map((round) => round.name).join(',')}`)
  let summary
  try {
    summary = manual ? await runManual(rounds) : await runAuto(rounds)
  } finally {
    for (const stream of liveStreams) stream.close()
  }
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  for (const stream of liveStreams) stream.close()
  const message = error instanceof Error ? error.message : 'unknown error'
  console.error('p205 e2e FAILED: ' + message)
  process.exitCode = 1
})
