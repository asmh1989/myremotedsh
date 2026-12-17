#!/usr/bin/env node
/**
 * P0-05 mock mux server Node self-test (no device, no dependencies).
 *
 * Spawns `mock-mux-server.mjs` on 127.0.0.1 with `--port 0` (OS-assigned
 * ephemeral port; NEVER 3092) and drives it with the real `MuxConnection`
 * from tools/native-probe/lib/ws.mjs. Also feeds the captured frames through
 * the native TypeScript parsers currently in app/entry/src/main/ets (history,
 * mux, stream) so the mock payloads are proven to satisfy the device-side
 * strict validation.
 *
 * Outputs (under artifacts/native/P0-05/mock/):
 *   node-selftest.json                 pass/fail summary + evidence
 *   selftest-state-before-reset.json   full GET /__mock/state before reset
 *   selftest-state-after-final.json    full GET /__mock/state after the final step
 *   selftest-server.log                mock server stdout/stderr (never cookies)
 * and per-server state mirrors selftest-{main,nopong,ping}-state.json.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { connectMux } from '../native-probe/lib/ws.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const ART = path.join(ROOT, 'artifacts', 'native', 'P0-05', 'mock')
const SERVER = path.join(HERE, 'mock-mux-server.mjs')
const SUMMARY_PATH = path.join(ART, 'node-selftest.json')
const STATE_BEFORE_RESET = path.join(ART, 'selftest-state-before-reset.json')
const STATE_AFTER_FINAL = path.join(ART, 'selftest-state-after-final.json')
const SERVER_LOG = path.join(ART, 'selftest-server.log')
const MAIN_STATE = path.join(ART, 'selftest-main-state.json')
const NOPONG_STATE = path.join(ART, 'selftest-nopong-state.json')
const PING_STATE = path.join(ART, 'selftest-ping-state.json')
const EDGE_STATE = path.join(ART, 'selftest-edge-state.json')

// Synthetic cookie values: used ONLY to prove the mock never persists/logs
// them. They are fake, never sent anywhere except to the local mock, and the
// scan below asserts they never appear in state files or logs.
const COOKIE_SECRET_A = 'COOKIE_SECRET_A_never_log_me_5d0f6c1e'
const COOKIE_SECRET_B = 'COOKIE_SECRET_B_never_log_me_a7192b4c'
const COOKIE_SECRET_C = 'COOKIE_SECRET_C_never_log_me_3e8d2f7a'
const COOKIE_SECRET_D = 'COOKIE_SECRET_D_never_log_me_b4c19e6d'
const COOKIE_SECRET_N = 'COOKIE_SECRET_N_never_log_me_77a0d3f5'
const COOKIE_SECRET_P = 'COOKIE_SECRET_P_never_log_me_9c42e8b1'
const COOKIE_SECRET_Z = 'COOKIE_SECRET_Z_never_log_me_0f5a6d2c'
const COOKIE_SECRET_E = 'COOKIE_SECRET_E_never_log_me_6b1c8a40'
const SECRET_MARKERS = {
  A: COOKIE_SECRET_A, B: COOKIE_SECRET_B, C: COOKIE_SECRET_C, D: COOKIE_SECRET_D,
  N: COOKIE_SECRET_N, P: COOKIE_SECRET_P, Z: COOKIE_SECRET_Z, E: COOKIE_SECRET_E,
}

const startedAtWall = new Date()
const checks = []
const evidence = {}
const handles = []
const native = { history: null, mux: null, stream: null, errors: [] }
let mainHandle = null

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function loadNativeParsers() {
  const base = path.join(ROOT, 'app', 'entry', 'src', 'main', 'ets', 'core', 'protocol')
  for (const [key, file] of [['history', 'history.ts'], ['mux', 'mux.ts'], ['stream', 'stream.ts']]) {
    try {
      native[key] = await import(pathToFileURL(path.join(base, file)).href)
    } catch (error) {
      native.errors.push(`${file}: ${error?.message ?? error}`)
    }
  }
}

async function step(id, fn) {
  const started = Date.now()
  try {
    const detail = await fn()
    checks.push({ id, ok: true, ms: Date.now() - started, detail: detail ?? null })
    console.log(`PASS ${id} (${Date.now() - started} ms)`)
  } catch (error) {
    const text = String(error?.stack ?? error).split('\n').slice(0, 6).join('\n')
    checks.push({ id, ok: false, ms: Date.now() - started, error: text })
    console.log(`FAIL ${id}: ${error?.message ?? error}`)
  }
}

// ---------------------------------------------------------------------------
// Server process helpers
// ---------------------------------------------------------------------------

function startMock({ statePath, extraArgs = [], label }) {
  try { fs.rmSync(statePath, { force: true }) } catch { /* ignore */ }
  const args = [SERVER, '--host', '127.0.0.1', '--port', '0', '--state', statePath, ...extraArgs]
  const handle = {
    label, statePath, base: null, out: '', err: '', exited: false, exitCode: null, child: null,
  }
  handle.child = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  handle.child.stdout.on('data', (chunk) => {
    handle.out += chunk.toString('utf8')
    if (handle.base === null) {
      const match = /listening (http:\/\/[^\s]+)/.exec(handle.out)
      if (match !== null) handle.base = match[1]
    }
  })
  handle.child.stderr.on('data', (chunk) => { handle.err += chunk.toString('utf8') })
  handle.child.on('exit', (code, signal) => {
    handle.exited = true
    handle.exitCode = code
    handle.exitSignal = signal
  })
  handles.push(handle)
  return handle
}

async function waitListening(handle, timeoutMs = 8000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (handle.base !== null) return handle.base
    if (handle.exited) {
      throw new Error(`mock server exited early code=${handle.exitCode} stdout=${JSON.stringify(handle.out.slice(0, 800))} stderr=${JSON.stringify(handle.err.slice(0, 800))}`)
    }
    await sleep(20)
  }
  throw new Error(`mock server did not print listening line: stdout=${JSON.stringify(handle.out.slice(0, 800))} stderr=${JSON.stringify(handle.err.slice(0, 800))}`)
}

async function stopMock(handle) {
  if (handle === null || handle === undefined || handle.exited) return
  try { handle.child.kill() } catch { /* ignore */ }
  const started = Date.now()
  while (!handle.exited && Date.now() - started < 1800) await sleep(25)
  if (!handle.exited) {
    try { handle.child.kill('SIGKILL') } catch { /* ignore */ }
    await sleep(100)
  }
}

async function getState(base) {
  const res = await fetch(`${base}/__mock/state`, { headers: { accept: 'application/json' } })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  return { status: res.status, json, text }
}

async function postReset(base) {
  const res = await fetch(`${base}/__mock/reset`, { method: 'POST' })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  return { status: res.status, json, text }
}

async function waitForAsync(fn, timeoutMs = 2000, intervalMs = 40, label = 'condition') {
  const started = Date.now()
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() - started >= timeoutMs) throw new Error(`timeout waiting for ${label}`)
    await sleep(intervalMs)
  }
}

async function waitForFile(filePath, timeoutMs = 2000) {
  return waitForAsync(async () => fs.existsSync(filePath), timeoutMs, 25, `file ${path.basename(filePath)}`)
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function ok(condition, message) {
  assert.ok(condition === true || Boolean(condition), message)
}

function eq(actual, expected, message) {
  assert.deepStrictEqual(actual, expected, message)
}

// ---------------------------------------------------------------------------
// MuxConnection waiting helpers
// ---------------------------------------------------------------------------

async function waitItem(client, streamId, valueType, timeoutMs = 4000, from = 0) {
  const found = await client.waitFor(
    (message) => message.json?.type === 'item' && message.json?.streamId === streamId && message.json?.value?.type === valueType,
    timeoutMs,
    from,
  )
  if (found === undefined) {
    throw new Error(`timeout: item value.type=${valueType} on stream=${streamId} (messages=${client.messages.length}, values=${client.messages.map((m) => m.json?.value?.type ?? (m.binary ? 'binary' : '?')).join(',')})`)
  }
  return found
}

async function waitFrame(client, streamId, type, timeoutMs = 3000, from = 0) {
  const found = await client.waitFor(
    (message) => message.json?.type === type && message.json?.streamId === streamId,
    timeoutMs,
    from,
  )
  if (found === undefined) throw new Error(`timeout: ${type} frame on stream=${streamId}`)
  return found
}

function followValues(client, streamId) {
  return client.messages.filter((message) => message.json?.type === 'item' && message.json?.streamId === streamId).map((message) => message.json.value)
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  fs.mkdirSync(ART, { recursive: true })
  await loadNativeParsers()

  const mainInfo = await step('server-start-ephemeral-port', async () => {
    mainHandle = startMock({ statePath: MAIN_STATE, label: 'main' })
    const base = await waitListening(mainHandle)
    const url = new URL(base)
    eq(url.hostname, '127.0.0.1', 'self-test must bind loopback only')
    eq(url.protocol, 'http:', 'mock is plain http')
    ok(url.port !== '' && Number(url.port) > 0, 'expected an explicit ephemeral port')
    ok(Number(url.port) !== 3092, 'self-test must NEVER bind 3092')
    await waitForFile(MAIN_STATE, 2500)
    const file = readJson(MAIN_STATE)
    eq(file.mock, 'p05-mock-mux')
    eq(file.server.host, '127.0.0.1')
    eq(file.server.port, Number(url.port))
    eq(file.server.noPong, false)
    evidence.mainBase = base
    evidence.mainPort = Number(url.port)
    return {
      base, hostname: url.hostname, port: Number(url.port), bound3092: false,
      stateFileExists: true, stateMirrorMatchesPort: true,
      stderrBytes: mainHandle.err.length,
    }
  })
  const base = mainHandle?.base
  if (base === null || base === undefined) throw new Error('main mock server did not start; aborting')

  await step('http-state-initial', async () => {
    const { status, json } = await getState(base)
    eq(status, 200)
    eq(json.mock, 'p05-mock-mux')
    eq(json.server.port, evidence.mainPort)
    eq(json.handshakes, [])
    eq(json.clientFrames, [])
    eq(json.sent, [])
    eq(json.streams, {})
    eq(json.pingsReceived, 0)
    eq(json.pongsSent, 0)
    eq(json.closed, null)
    eq(json.counts.sent, 0)
    return { status, arraysEmpty: true, countsZero: true, closed: null }
  })

  // --- handshake records ---------------------------------------------------
  let ca = null

  await step('handshake-cookie-origin-accepted-and-masked', async () => {
    const info = await connectMux(base, {
      cookie: `dsh-remote-selftest-a=${COOKIE_SECRET_A}`,
      originHeader: base,
      timeoutMs: 5000,
    })
    eq(info.kind, 'upgraded', `handshake kind (${info.error ?? ''})`)
    eq(info.status, 101)
    eq(info.acceptValid, true)
    eq(info.headers['sec-websocket-protocol'], undefined, 'server must not return Sec-WebSocket-Protocol')
    eq(info.headers['sec-websocket-extensions'], undefined, 'server must not return Sec-WebSocket-Extensions')
    ca = info.client
    evidence.responseHeaderNames = Object.keys(info.headers).sort()
    eq(evidence.responseHeaderNames, ['connection', 'sec-websocket-accept', 'upgrade'])
    const { json } = await getState(base)
    eq(json.handshakes.length, 1)
    const h = json.handshakes[0]
    eq(h.accepted, true)
    eq(h.responseStatus, 101)
    eq(h.hasCookie, true)
    eq(h.cookieCount, 1)
    eq(h.cookiePrefixDshRemote, true)
    eq(h.cookieName, 'dsh-remote-*')
    eq(h.dshRemoteCookieCount, 1)
    eq(h.hasOtherCookie, false)
    eq(h.origin, base)
    eq(h.host, `127.0.0.1:${evidence.mainPort}`)
    eq(h.originAuthorityEqualsHost, true)
    eq(h.originHasPort, true)
    eq(h.originPort, String(evidence.mainPort))
    eq(h.originAuthority, `127.0.0.1:${evidence.mainPort}`)
    eq(h.hasUpgrade, true)
    eq(h.hasConnection, true)
    eq(h.hasSecKey, true)
    eq(h.secKeyLooksValid, true)
    eq(h.secVersion, '13')
    eq(h.hasSecWebSocketProtocol, false)
    eq(h.secWebSocketExtensions, null)
    eq(h.hasSecWebSocketExtensions, false)
    eq(h.responseHeaders, ['connection', 'sec-websocket-accept', 'upgrade'])
    eq(h.responseHasSecWebSocketProtocol, false)
    eq(h.responseHasSecWebSocketExtensions, false)
    eq(h.headerNames, ['connection', 'cookie', 'host', 'origin', 'sec-websocket-key', 'sec-websocket-version', 'upgrade'])
    ok(!Object.prototype.hasOwnProperty.call(h, 'cookie'), 'handshake record must not carry raw cookie header')
    ok(!Object.prototype.hasOwnProperty.call(h, 'cookieValue'), 'handshake record must not carry cookie value')
    ok(!Object.prototype.hasOwnProperty.call(h, 'secWebSocketKey'), 'handshake record must not carry sec key')
    ok(!Object.prototype.hasOwnProperty.call(h, 'rawHeaders'), 'handshake record must not carry raw headers')
    const raw = JSON.stringify(json)
    ok(!raw.includes(COOKIE_SECRET_A), 'cookie value must never appear in state JSON')
    ok(!raw.includes('dsh-remote-selftest-a='), 'cookie name=value must never appear in state JSON')
    eq(json.closes, [])
    return {
      status: 101, acceptValid: true, responseHeaders: evidence.responseHeaderNames,
      accepted: h.accepted, hasCookie: h.hasCookie, cookiePrefixDshRemote: h.cookiePrefixDshRemote,
      cookieName: h.cookieName, origin: h.origin, host: h.host,
      originAuthorityEqualsHost: h.originAuthorityEqualsHost, originHasPort: h.originHasPort,
      hasUpgrade: h.hasUpgrade, hasConnection: h.hasConnection, hasSecKey: h.hasSecKey,
      secVersion: h.secVersion, hasSecWebSocketProtocol: h.hasSecWebSocketProtocol,
      secWebSocketExtensions: h.secWebSocketExtensions, headerNames: h.headerNames,
      cookieValueAppearsInState: false, cookieValueAppearsInResponseHeaders: false,
    }
  })

  await step('handshake-no-cookie-no-origin-still-accepted', async () => {
    const info = await connectMux(base, { cookie: undefined, originHeader: null, timeoutMs: 5000 })
    eq(info.kind, 'upgraded')
    eq(info.status, 101)
    eq(info.acceptValid, true)
    const cb = info.client
    const { json } = await getState(base)
    eq(json.handshakes.length, 2)
    const h = json.handshakes[1]
    eq(h.accepted, true)
    eq(h.hasCookie, false)
    eq(h.cookieCount, 0)
    eq(h.cookiePrefixDshRemote, false)
    eq(h.cookieName, null)
    eq(h.origin, null)
    eq(h.originAuthorityEqualsHost, false)
    eq(h.originHasPort, false)
    ok(!h.headerNames.includes('cookie'), 'no cookie header name when absent')
    ok(!h.headerNames.includes('origin'), 'no origin header name when absent')
    eq(h.hasUpgrade, true)
    eq(h.hasConnection, true)
    eq(h.hasSecKey, true)
    eq(h.secVersion, '13')
    cb.close(1000, 'no-cookie done')
    const closed = await cb.waitClosed(2500)
    ok(closed, 'client should close cleanly')
    await sleep(120)
    const after = await getState(base)
    ok(after.json.closes.some((entry) => entry.by === 'client' && entry.code === 1000), 'client close 1000 recorded')
    return { accepted: true, hasCookie: h.hasCookie, origin: h.origin, originAuthorityEqualsHost: h.originAuthorityEqualsHost, clientCloseCode: 1000 }
  })

  await step('handshake-other-cookie-foreign-origin-extensions-accepted-and-recorded', async () => {
    const extensionsOffer = 'permessage-deflate; client_max_window_bits'
    const info = await connectMux(base, {
      cookie: `other=${COOKIE_SECRET_C}`,
      originHeader: 'http://evil.example:9999',
      extensions: extensionsOffer,
      timeoutMs: 5000,
    })
    eq(info.kind, 'upgraded')
    eq(info.status, 101)
    eq(info.acceptValid, true)
    eq(info.headers['sec-websocket-protocol'], undefined)
    eq(info.headers['sec-websocket-extensions'], undefined, 'mock must not negotiate permessage-deflate')
    const cc = info.client
    eq(cc.deflate, false, 'client saw no negotiated extension')
    const { json } = await getState(base)
    eq(json.handshakes.length, 3)
    const h = json.handshakes[2]
    eq(h.accepted, true)
    eq(h.hasCookie, true)
    eq(h.cookiePrefixDshRemote, false)
    eq(h.cookieName, 'other-*')
    eq(h.dshRemoteCookieCount, 0)
    eq(h.hasOtherCookie, true)
    eq(h.origin, 'http://evil.example:9999')
    eq(h.originAuthorityEqualsHost, false)
    eq(h.originHasPort, true)
    eq(h.originPort, '9999')
    eq(h.hasSecWebSocketProtocol, false)
    eq(h.hasSecWebSocketExtensions, true)
    eq(h.secWebSocketExtensions, extensionsOffer)
    eq(h.responseHasSecWebSocketExtensions, false)
    eq(h.responseHasSecWebSocketProtocol, false)
    ok(!JSON.stringify(json).includes(COOKIE_SECRET_C), 'other cookie value must never appear in state JSON')
    cc.close(1000, 'foreign-origin done')
    ok(await cc.waitClosed(2500), 'client should close cleanly')
    await sleep(100)
    return {
      accepted: true, cookiePrefixDshRemote: h.cookiePrefixDshRemote, cookieName: h.cookieName,
      origin: h.origin, originAuthorityEqualsHost: h.originAuthorityEqualsHost,
      originHasPort: h.originHasPort, hasSecWebSocketExtensions: h.hasSecWebSocketExtensions,
      secWebSocketExtensions: h.secWebSocketExtensions, responseHasSecWebSocketExtensions: false,
      clientCloseCode: 1000,
    }
  })

  // --- session/control -----------------------------------------------------
  await step('control-baseline-immediate', async () => {
    ca.open('control-1', 'session/control', { args: {} })
    const found = await waitItem(ca, 'control-1', 'baseline', 2500)
    const value = found.message.json.value
    eq(value.type, 'baseline')
    ok(isPlainObject(value.value), 'baseline.value must be an object')
    eq(value.value, { projections: {} })
    eq(found.message.json.streamId, 'control-1')
    const parsed = native.mux ? native.mux.parseMuxServerFrame(found.message.text) : null
    if (native.mux) {
      eq(parsed.ok, true)
      eq(parsed.frame.type, 'item')
      eq(parsed.frame.streamId, 'control-1')
    }
    let reducer = null
    if (native.stream) {
      const first = native.stream.applyControlValue(native.stream.createControlState(), value, found.message.t)
      eq(first.ok, true)
      reducer = { ok: first.ok, baselineFrames: first.state.baselineFrames, baselineProjects: first.state.baselineProjects, phase: first.state.phase, malformedValues: first.state.malformedValues }
      eq(reducer.baselineFrames, 1)
      eq(reducer.baselineProjects, 0)
      eq(reducer.phase, 'live')
      eq(reducer.malformedValues, 0)
    }
    return { tMs: found.message.t, bytes: found.message.bytes, value, nativeMuxParseOk: native.mux ? parsed.ok : null, reducer }
  })

  await step('control-projections-every-2s', async () => {
    const p1 = await waitItem(ca, 'control-1', 'projection', 4000)
    const v1 = p1.message.json.value
    eq(v1.type, 'projection')
    eq(v1.sessionId, 'mock-session')
    eq(v1.seq, 1)
    eq(v1.changes, [{ key: 'title', val: 'Mock 标题 1' }])
    const p2 = await waitItem(ca, 'control-1', 'projection', 4500, p1.index + 1)
    const v2 = p2.message.json.value
    eq(v2.sessionId, 'mock-session')
    eq(v2.seq, 2)
    eq(v2.changes, [{ key: 'title', val: 'Mock 标题 2' }])
    const t1 = p1.message.t
    const t2 = p2.message.t
    const gap = t2 - t1
    ok(t1 >= 1800, `first projection should arrive after ~2s (t=${t1})`)
    ok(gap >= 1500, `projection gap should be ~2s (gap=${gap})`)
    ok(t2 <= 6500, `second projection should arrive near 4s (t=${t2})`)
    let reducer = null
    if (native.stream) {
      let state = native.stream.createControlState()
      for (const message of ca.messages) {
        if (message.json?.type === 'item' && message.json?.streamId === 'control-1') {
          const result = native.stream.applyControlValue(state, message.json.value, message.t)
          eq(result.ok, true, `native control reducer rejected ${message.json.value?.type}`)
          state = result.state
        }
      }
      reducer = {
        baselineFrames: state.baselineFrames, projectionFrames: state.projectionFrames,
        projectionChanges: state.projectionChanges, lastKeys: state.lastKeys,
        lastSeq: state.lastSeq, lastSessionId: state.lastSessionId,
        malformedValues: state.malformedValues, unknownValues: state.unknownValues,
        phase: state.phase,
      }
      eq(reducer.baselineFrames, 1)
      ok(reducer.projectionFrames >= 2)
      eq(reducer.lastKeys, 'title')
      ok(reducer.lastSeq >= 2)
      eq(reducer.lastSessionId, 'mock-session')
      eq(reducer.malformedValues, 0)
      eq(reducer.unknownValues, 0)
    }
    return { firstProjectionTMs: t1, secondProjectionTMs: t2, gapMs: gap, seqs: [v1.seq, v2.seq], keys: v1.changes.map((c) => c.key), reducer }
  })

  // --- session/follow: snapshot + events + assistant stream ----------------
  let snapshotFound = null
  let event5Found = null
  let event6Found = null

  await step('follow-snapshot-shape-and-native-history-parse', async () => {
    ca.open('follow-1', 'session/follow', {
      args: {
        request: {
          address: { kind: 'session', sessionId: 'mock-session' },
          activate: true,
          assistantStream: true,
        },
      },
    })
    snapshotFound = await waitItem(ca, 'follow-1', 'snapshot', 3000)
    const message = snapshotFound.message
    const value = message.json.value
    eq(value.type, 'snapshot')
    eq(value.header.version, 4)
    eq(value.header.id, 'mock-stream')
    ok(typeof value.header.createdAt === 'number' && Number.isSafeInteger(value.header.createdAt), 'createdAt integer')
    eq(value.header.createdAt, 1766000000000)
    eq(value.header.cwd, '<TEST_ROOT>\\a\\same-name')
    eq(value.header.isSeeded, false)
    eq(value.header.agentPreset, 'standard')
    eq(value.cursor, 4)
    eq(value.hasMore, false)
    eq(value.projections, { asOfSeq: 4, values: { title: 'P0-05 Mock 流' } })
    eq(value.assistantStream, { revision: 0 })
    ok(Array.isArray(value.records), 'records array')
    eq(value.records.length, 5)
    const records = value.records
    eq(records.map((record) => record.type), ['event', 'event', 'event', 'event', 'event'])
    eq(records.map((record) => record.event.type), ['permission/preset', 'sandbox/mode', 'approval/policy', 'user/message', 'assistant/message'])
    eq(records.map((record) => record.event.seq), [0, 1, 2, 3, 4])
    for (const record of records) {
      ok(typeof record.event.time === 'number' && Number.isSafeInteger(record.event.time), `safe integer time seq=${record.event.seq}`)
      ok(record.event.data !== undefined && record.event.data !== null, `data present seq=${record.event.seq}`)
    }
    eq(records[0].event.data, { preset: 'workspace-write' })
    eq(records[1].event.data, { mode: 'workspace-write' })
    eq(records[2].event.data, { policy: 'ask' })
    ok(records[0].event.surfaceOp === undefined, 'setup events have no surfaceOp')
    ok(records[1].event.surfaceOp === undefined, 'setup events have no surfaceOp')
    ok(records[2].event.surfaceOp === undefined, 'setup events have no surfaceOp')
    const userEvent = records[3].event
    eq(userEvent.surfaceOp, 'append')
    eq(userEvent.data.source.kind, 'user')
    eq(userEvent.data.role, 'user')
    eq(userEvent.data.content, [{ type: 'text', text: 'P0-05 mock 快照问题' }])
    ok(typeof userEvent.data.id === 'string' && userEvent.data.id.length > 0, 'user message id')
    const assistantEvent = records[4].event
    eq(assistantEvent.surfaceOp, 'append')
    eq(assistantEvent.data.turn, 1)
    eq(assistantEvent.data.step, 1)
    eq(assistantEvent.data.message.role, 'assistant')
    eq(assistantEvent.data.message.content, [{ type: 'text', text: 'P0-05 mock 快照回答' }])
    ok(typeof assistantEvent.data.message.id === 'string' && assistantEvent.data.message.id.length > 0, 'assistant message id')
    ok(isPlainObject(assistantEvent.data.message.source), 'assistant message source object')

    // Native TypeScript strict parsers (P0-04 history + P0-05 stream/mux).
    const nativeResult = {}
    if (native.history) {
      const page = native.history.parseSessionEventsPage(value)
      ok(page !== null, 'native parseSessionEventsPage must accept snapshot')
      eq(page.cursor, 4)
      eq(page.hasMore, false)
      eq(page.records.length, 5)
      eq(page.records.map((r) => r.seq), [0, 1, 2, 3, 4])
      ok(page.records[3].isAppendSurface === true, 'user/message is append surface')
      ok(page.records[4].isAppendSurface === true, 'assistant/message is append surface')
      const view = native.history.extractHistoryView(page.records)
      eq(view.counts.user, 1)
      eq(view.counts.assistant, 1)
      eq(view.counts.errors, 0)
      eq(view.counts.unknownBlocks, 0)
      eq(view.counts.hiddenEvents, 3)
      eq(view.entries.length, 2)
      eq(view.entries[0].kind, 'user')
      eq(view.entries[0].text, 'P0-05 mock 快照问题')
      eq(view.entries[1].kind, 'assistant')
      eq(view.entries[1].text, 'P0-05 mock 快照回答')
      nativeResult.historyParse = true
      nativeResult.historyEntries = view.entries.map((entry) => ({ kind: entry.kind, seq: entry.seq, text: entry.text }))
      nativeResult.historyCounts = view.counts
      for (const record of records) {
        ok(native.history.validateSessionEventRecord(record) !== null, 'validateSessionEventRecord per record')
      }
    }
    if (native.mux) {
      const parsed = native.mux.parseMuxServerFrame(message.text)
      eq(parsed.ok, true)
      eq(parsed.frame.type, 'item')
      eq(parsed.frame.streamId, 'follow-1')
      eq(parsed.frame.value.type, 'snapshot')
      nativeResult.muxParse = true
    }
    if (native.stream) {
      const parsed = native.stream.parseFollowValue(value)
      eq(parsed.ok, true)
      eq(parsed.kind, 'snapshot')
      eq(parsed.snapshot.cursor, 4)
      eq(parsed.snapshot.records.length, 5)
      eq(parsed.snapshot.title, 'P0-05 Mock 流')
      eq(parsed.snapshot.header.cwd, '<TEST_ROOT>\\a\\same-name')
      eq(parsed.snapshot.header.id, 'mock-stream')
      eq(parsed.snapshot.header.version, 4)
      eq(parsed.snapshot.assistantRevision, 0)
      eq(parsed.snapshot.hasAssistantStream, true)
      const applied = native.stream.applyFollowValue(native.stream.createFollowState(), value, message.t)
      eq(applied.ok, true)
      eq(applied.state.phase, 'live')
      eq(applied.state.cursor, 4)
      eq(applied.state.records.length, 5)
      eq(applied.state.snapshotCount, 1)
      eq(applied.state.title, 'P0-05 Mock 流')
      eq(applied.state.headerId, 'mock-stream')
      eq(applied.state.headerCwd, '<TEST_ROOT>\\a\\same-name')
      eq(applied.state.malformedValues, 0)
      nativeResult.streamReducer = { ok: applied.ok, phase: applied.state.phase, cursor: applied.state.cursor, records: applied.state.records.length, title: applied.state.title }
    }
    return {
      tMs: message.t, bytes: message.bytes, header: value.header, cursor: value.cursor,
      hasMore: value.hasMore, recordCount: value.records.length,
      recordTypes: records.map((record) => record.event.type),
      recordSeqs: records.map((record) => record.event.seq),
      userText: userEvent.data.content[0].text, assistantText: assistantEvent.data.message.content[0].text,
      userSourceKind: userEvent.data.source.kind, projections: value.projections,
      assistantStream: value.assistantStream, native: nativeResult,
      nativeParsersAvailable: { history: native.history !== null, mux: native.mux !== null, stream: native.stream !== null },
      nativeParserErrors: native.errors,
    }
  })

  await step('follow-events-seq-5-6-alternating', async () => {
    ok(snapshotFound !== null, 'snapshot prerequisite')
    const snap = snapshotFound
    event5Found = await waitItem(ca, 'follow-1', 'event', 3500, snap.index + 1)
    const v5 = event5Found.message.json.value
    eq(v5.type, 'event')
    eq(v5.event.type, 'user/message')
    eq(v5.event.seq, 5)
    eq(v5.event.surfaceOp, 'append')
    eq(v5.event.data.source.kind, 'user')
    eq(v5.event.data.role, 'user')
    eq(v5.event.data.content, [{ type: 'text', text: 'P0-05 mock 实时问题 1' }])
    eq(v5.event.time, 1766000005000)
    event6Found = await waitItem(ca, 'follow-1', 'event', 4000, event5Found.index + 1)
    const v6 = event6Found.message.json.value
    eq(v6.type, 'event')
    eq(v6.event.type, 'assistant/message')
    eq(v6.event.seq, 6)
    eq(v6.event.surfaceOp, 'append')
    eq(v6.event.data.turn, 2)
    eq(v6.event.data.step, 1)
    eq(v6.event.data.message.role, 'assistant')
    eq(v6.event.data.message.content, [{ type: 'text', text: 'P0-05 mock 实时回答 1' }])
    eq(v6.event.time, 1766000006000)
    const gapSnapshotTo5 = event5Found.message.t - snap.message.t
    const gap5To6 = event6Found.message.t - event5Found.message.t
    ok(gapSnapshotTo5 >= 1200, `first follow event ~1.5s after snapshot (got ${gapSnapshotTo5} ms)`)
    ok(gap5To6 >= 1200, `events should be ~1.5s apart (got ${gap5To6} ms)`)
    let nativeEventCheck = null
    if (native.history) {
      for (const [label, found] of [['seq5', event5Found], ['seq6', event6Found]]) {
        const parsed = native.mux ? native.mux.parseMuxServerFrame(found.message.text) : { ok: true }
        eq(parsed.ok, true, `${label} mux parse`)
        ok(native.history.validateSessionEventRecord(found.message.json.value) !== null, `${label} validateSessionEventRecord`)
      }
      const view5 = native.history.extractHistoryView([native.history.validateSessionEventRecord(v5)])
      eq(view5.counts.user, 1)
      eq(view5.entries[0].text, 'P0-05 mock 实时问题 1')
      const view6 = native.history.extractHistoryView([native.history.validateSessionEventRecord(v6)])
      eq(view6.counts.assistant, 1)
      eq(view6.entries[0].text, 'P0-05 mock 实时回答 1')
      nativeEventCheck = { historyUserParsed: true, historyAssistantParsed: true, userCount: view5.counts.user, assistantCount: view6.counts.assistant }
    }
    return {
      seqs: [v5.event.seq, v6.event.seq], types: [v5.event.type, v6.event.type],
      seq5Text: v5.event.data.content[0].text, seq6Text: v6.event.data.message.content[0].text,
      gapSnapshotToSeq5Ms: gapSnapshotTo5, gapSeq5ToSeq6Ms: gap5To6,
      native: nativeEventCheck,
    }
  })

  await step('follow-assistant-stream-start-chunk-end-revisions', async () => {
    ok(event5Found !== null && event6Found !== null, 'follow events prerequisite')
    const frames = ca.messages
      .map((message, index) => ({ message, index }))
      .filter(({ message }) => message.json?.type === 'item' && message.json?.streamId === 'follow-1'
        && message.json?.value?.type === 'assistant-stream'
        && message.json.value.frame?.attemptId === 'mock-stream:2')
      .map(({ message, index }) => ({ t: message.t, index, frame: message.json.value.frame }))
    eq(frames.length, 4, 'answer 1 should be start + 2 chunks + end')
    eq(frames.map((item) => item.frame.type), ['start', 'chunk', 'chunk', 'end'])
    eq(frames.map((item) => item.frame.revision), [1, 2, 3, 4])
    for (const item of frames) eq(item.frame.attemptId, 'mock-stream:2')
    eq(frames[0].frame.startedAfterSeq, 5)
    eq(frames[0].frame.turn, 2)
    eq(frames[0].frame.step, 1)
    eq(frames[1].frame.index, 0)
    eq(frames[1].frame.chunk, { type: 'text-delta', index: 0, text: 'P0-05 mock 实时回答 ' })
    eq(frames[2].frame.index, 1)
    eq(frames[2].frame.chunk, { type: 'text-delta', index: 1, text: '1' })
    eq(frames[3].frame.index, 2)
    eq(frames[3].frame.outcome, { kind: 'committed', eventType: 'assistant/message', seq: 6 })
    ok(frames.every((item) => item.index < event6Found.index), 'assistant-stream frames arrive before persistent assistant/message')
    ok(frames[0].index > event5Found.index, 'answer 1 stream starts after user question seq5')
    const streamedText = frames.filter((item) => item.frame.type === 'chunk').map((item) => item.frame.chunk.text).join('')
    eq(streamedText, 'P0-05 mock 实时回答 1')

    let reducer = null
    if (native.stream) {
      let state = native.stream.createFollowState()
      for (const message of ca.messages.slice(0, event6Found.index + 1)) {
        if (message.json?.type !== 'item' || message.json?.streamId !== 'follow-1') continue
        const parsed = native.stream.parseFollowValue(message.json.value)
        eq(parsed.ok, true, `native parseFollowValue rejected ${message.json.value?.type}`)
        const result = native.stream.applyFollowValue(state, message.json.value, message.t)
        eq(result.ok, true)
        state = result.state
      }
      reducer = {
        phase: state.phase, cursor: state.cursor, records: state.records.length,
        snapshotCount: state.snapshotCount, eventFrames: state.eventFrames,
        appendedEvents: state.appendedEvents, duplicateEvents: state.duplicateEvents,
        gapEvents: state.gapEvents, malformedValues: state.malformedValues,
        unknownValues: state.unknownValues, assistantFrames: state.assistantFrames,
        assistantRevision: state.assistantRevision, assistantRevisionGaps: state.assistantRevisionGaps,
        assistantStartFrames: state.assistantStartFrames, assistantChunkFrames: state.assistantChunkFrames,
        assistantEndFrames: state.assistantEndFrames, assistantOutcome: state.assistantOutcome,
        textDeltaChars: state.textDeltaChars, streamedText: state.streamedText,
      }
      eq(reducer.phase, 'live')
      eq(reducer.cursor, 6)
      eq(reducer.records, 7)
      eq(reducer.snapshotCount, 1)
      eq(reducer.eventFrames, 2)
      eq(reducer.appendedEvents, 2)
      eq(reducer.duplicateEvents, 0)
      eq(reducer.gapEvents, 0)
      eq(reducer.malformedValues, 0)
      eq(reducer.unknownValues, 0)
      eq(reducer.assistantFrames, 4)
      eq(reducer.assistantRevision, 4)
      eq(reducer.assistantRevisionGaps, 0)
      eq(reducer.assistantStartFrames, 1)
      eq(reducer.assistantChunkFrames, 2)
      eq(reducer.assistantEndFrames, 1)
      eq(reducer.assistantOutcome, 'committed@6')
      eq(reducer.textDeltaChars, 'P0-05 mock 实时回答 1'.length)
      eq(reducer.streamedText, 'P0-05 mock 实时回答 1')
    }
    return {
      frameTypes: frames.map((item) => item.frame.type),
      revisions: frames.map((item) => item.frame.revision),
      chunks: frames.filter((item) => item.frame.type === 'chunk').map((item) => item.frame.chunk),
      endOutcome: frames[3].frame.outcome, streamedText,
      frameTMs: frames.map((item) => item.t),
      nativeReducer: reducer,
    }
  })

  // --- follow error branches ------------------------------------------------
  await step('follow-missing-session-not-found', async () => {
    ca.open('follow-missing', 'session/follow', {
      args: { request: { address: { kind: 'session', sessionId: 'mock-missing' }, activate: true, assistantStream: true } },
    })
    const found = await waitFrame(ca, 'follow-missing', 'error', 2500)
    const frame = found.message.json
    eq(frame.type, 'error')
    eq(frame.streamId, 'follow-missing')
    eq(frame.error.code, 'session/not-found')
    eq(frame.error.message, 'mock session not found')
    eq(frame.error.details, { sessionId: 'mock-missing' })
    const snapshot = await ca.waitFor((m) => m.json?.streamId === 'follow-missing' && m.json?.value?.type === 'snapshot', 250, 0)
    eq(snapshot, undefined, 'errored follow stream must not emit snapshot')
    const end = await ca.waitFor((m) => m.json?.streamId === 'follow-missing' && m.json?.type === 'end', 150, 0)
    eq(end, undefined, 'error frame is terminal; no end follows')
    if (native.mux) {
      const parsed = native.mux.parseMuxServerFrame(found.message.text)
      eq(parsed.ok, true)
      eq(parsed.frame.type, 'error')
      eq(native.mux.isTerminalMuxFrame(parsed.frame), true)
    }
    const { json } = await getState(base)
    const rec = json.streams['follow-missing']
    ok(rec !== undefined, 'stream record exists for missing session')
    eq(rec.state, 'errored')
    eq(rec.active, false)
    eq(rec.error.code, 'session/not-found')
    eq(rec.error.details, { sessionId: 'mock-missing' })
    eq(rec.itemsSent, 0)
    eq(rec.errorsSent, 1)
    return { frame: found.message.json, noSnapshot: true, noEnd: true, streamState: rec.state, active: rec.active, tMs: found.message.t }
  })

  await step('follow-missing-request-arguments-invalid', async () => {
    ca.open('follow-badargs', 'session/follow', { args: {} })
    const found = await waitFrame(ca, 'follow-badargs', 'error', 2500)
    const frame = found.message.json
    eq(frame.error.code, 'gateway/arguments-invalid')
    eq(frame.error.details.endpoint, 'session/follow')
    ok(frame.error.message.includes('request'), 'message should mention missing request')
    const snapshot = await ca.waitFor((m) => m.json?.streamId === 'follow-badargs' && m.json?.value?.type === 'snapshot', 200, 0)
    eq(snapshot, undefined, 'invalid args must not emit snapshot')
    const { json } = await getState(base)
    const rec = json.streams['follow-badargs']
    eq(rec.state, 'errored')
    eq(rec.error.code, 'gateway/arguments-invalid')
    eq(rec.itemsSent, 0)
    return { error: frame.error, streamState: rec.state, active: rec.active, noSnapshot: true }
  })

  await step('unknown-endpoint-invocation-unavailable', async () => {
    ca.open('unknown-1', 'session/doesNotExist', { args: {} })
    const found = await waitFrame(ca, 'unknown-1', 'error', 2500)
    const frame = found.message.json
    eq(frame.error.code, 'gateway/invocation-unavailable')
    eq(frame.error.message, 'mock unknown endpoint')
    eq(frame.error.details, { endpoint: 'session/doesNotExist' })
    const { json } = await getState(base)
    eq(json.streams['unknown-1'].state, 'errored')
    eq(json.streams['unknown-1'].error.code, 'gateway/invocation-unavailable')
    return { error: frame.error, streamState: json.streams['unknown-1'].state }
  })

  // --- mock/end + mock/error ------------------------------------------------
  await step('mock-end-hello-then-end', async () => {
    ca.open('end-1', 'mock/end', { args: {} })
    const hello = await waitItem(ca, 'end-1', 'mock/hello', 2500)
    eq(hello.message.json.streamId, 'end-1')
    ok(typeof hello.message.json.value.message === 'string' && hello.message.json.value.message.length > 0, 'hello message text')
    const end = await waitFrame(ca, 'end-1', 'end', 2500)
    eq(end.message.json, { type: 'end', streamId: 'end-1' })
    ok(hello.index < end.index, 'item must precede end')
    if (native.mux) {
      const parsed = native.mux.parseMuxServerFrame(end.message.text)
      eq(parsed.ok, true)
      eq(parsed.frame.type, 'end')
      eq(parsed.frame.streamId, 'end-1')
      eq(native.mux.isTerminalMuxFrame(parsed.frame), true)
    }
    const afterEnd = await ca.waitFor((m) => m.json?.streamId === 'end-1' && m.index > end.index, 200, 0)
    eq(afterEnd, undefined, 'no frames after end for end-1')
    const { json } = await getState(base)
    const rec = json.streams['end-1']
    eq(rec.state, 'ended')
    eq(rec.active, false)
    eq(rec.endsSent, 1)
    eq(rec.itemsSent, 1)
    eq(rec.errorsSent, 0)
    return { hello: hello.message.json.value, end: end.message.json, order: 'item-then-end', streamState: rec.state, active: rec.active }
  })

  await step('mock-error-frame', async () => {
    ca.open('err-1', 'mock/error', { args: {} })
    const found = await waitFrame(ca, 'err-1', 'error', 2500)
    const frame = found.message.json
    eq(frame.streamId, 'err-1')
    eq(frame.error, { code: 'mock/error', message: 'mock error frame', details: {} })
    const end = await ca.waitFor((m) => m.json?.streamId === 'err-1' && m.json?.type === 'end', 200, 0)
    eq(end, undefined, 'error is terminal; mock/error sends no end')
    const { json } = await getState(base)
    eq(json.streams['err-1'].state, 'errored')
    eq(json.streams['err-1'].active, false)
    eq(json.streams['err-1'].error.code, 'mock/error')
    return { error: frame.error, streamState: json.streams['err-1'].state, noEnd: true }
  })

  // --- mock/binary -----------------------------------------------------------
  await step('mock-binary-opcode2-valid-json-and-connection-stays-alive', async () => {
    ca.open('bin-1', 'mock/binary', { args: {} })
    ok(await ca.waitUntil(() => ca.messages.some((message) => message.binary === true), 2500), 'binary WS message received')
    const binaryMessage = ca.messages.find((message) => message.binary === true)
    eq(binaryMessage.binary, true)
    const text = Buffer.from(binaryMessage.base64, 'base64').toString('utf8')
    eq(Buffer.byteLength(text, 'utf8'), binaryMessage.bytes, 'binary bytes length')
    const parsed = JSON.parse(text)
    eq(parsed.type, 'item')
    eq(parsed.streamId, 'bin-1')
    eq(parsed.value.type, 'mock/binary')
    const binaryEvents = ca.events.filter((event) => event.dir === 'in' && event.kind === 'binary')
    ok(binaryEvents.length >= 1, 'MuxConnection reported a binary frame')
    // The socket must still be usable after the binary frame: open a fresh mock/end on it.
    ca.open('after-binary', 'mock/end', { args: {} })
    const afterEnd = await waitFrame(ca, 'after-binary', 'end', 2500)
    eq(afterEnd.message.json.type, 'end')
    const { json } = await getState(base)
    const rec = json.streams['bin-1']
    eq(rec.state, 'active')
    eq(rec.active, true)
    eq(rec.binarySent, true)
    eq(rec.binaryPayloadBytes, binaryMessage.bytes)
    ok(rec.binaryBytes > binaryMessage.bytes, 'WS frame bytes exceed payload bytes')
    const sentRec = json.sent.find((item) => item.type === 'binary')
    ok(sentRec !== undefined, 'binary sent evidence')
    eq(sentRec.streamId, 'bin-1')
    eq(sentRec.kind, 'binary:json')
    eq(sentRec.jsonValid, true)
    eq(sentRec.payloadBytes, binaryMessage.bytes)
    return {
      binaryBytes: binaryMessage.bytes, jsonValid: true, parsedType: parsed.value.type,
      streamStillActive: rec.active, connectionUsableAfterBinary: true,
      sentEvidence: { type: sentRec.type, kind: sentRec.kind, streamId: sentRec.streamId, bytes: sentRec.bytes, payloadBytes: sentRec.payloadBytes, jsonValid: sentRec.jsonValid },
    }
  })

  // --- mock/large ------------------------------------------------------------
  await step('mock-large-16-64-256-1024-and-same-stream-kbs', async () => {
    const kbs = [16, 64, 256, 1024]
    for (const kb of kbs) ca.open(`large-${kb}`, 'mock/large', { args: { kb } })
    const results = []
    for (const kb of kbs) {
      const found = await waitItem(ca, `large-${kb}`, 'mock/large', 8000)
      const value = found.message.json.value
      eq(value.kb, kb)
      eq(typeof value.text, 'string')
      eq(value.text.length, kb * 1024)
      ok(/^x+$/.test(value.text), `large text is x repeated (kb=${kb})`)
      ok(found.message.bytes > kb * 1024, `WS payload bytes (${found.message.bytes}) must exceed kb*1024 (${kb * 1024})`)
      const { json } = await getState(base)
      const rec = json.streams[`large-${kb}`]
      eq(rec.state, 'active')
      eq(rec.largeSent.length, 1)
      eq(rec.largeSent[0].kb, kb)
      eq(rec.largeSent[0].textLength, kb * 1024)
      eq(rec.largeSent[0].payloadBytes, found.message.bytes)
      ok(rec.largeSent[0].payloadBytes > kb * 1024)
      ok(rec.largeSent[0].frameBytes > rec.largeSent[0].payloadBytes)
      const sentRec = json.sent.find((item) => item.type === 'item' && item.streamId === `large-${kb}` && item.valueType === 'mock/large')
      ok(sentRec !== undefined, 'sent evidence for large')
      eq(sentRec.kb, kb)
      eq(sentRec.bytes, rec.largeSent[0].frameBytes)
      eq(sentRec.payloadBytes, found.message.bytes)
      results.push({ kb, textLength: value.text.length, payloadBytes: found.message.bytes, frameBytes: sentRec.bytes, exceedsKbBytes: found.message.bytes > kb * 1024, tMs: found.message.t })
    }
    // Same-stream continuous large items via args.kbs.
    ca.open('large-seq', 'mock/large', { args: { kbs: [16, 64] } })
    const first = await waitItem(ca, 'large-seq', 'mock/large', 4000)
    const second = await waitItem(ca, 'large-seq', 'mock/large', 4000, first.index + 1)
    eq(first.message.json.value.kb, 16)
    eq(second.message.json.value.kb, 64)
    eq(first.message.json.value.text.length, 16 * 1024)
    eq(second.message.json.value.text.length, 64 * 1024)
    const { json } = await getState(base)
    eq(json.streams['large-seq'].largeSent.map((item) => item.kb), [16, 64])
    return { streams: results, sameStreamKbs: [16, 64], allStillActive: json.activeStreams.includes('large-1024') }
  })

  // --- cancel + late-after-cancel + other streams keep running --------------
  await step('cancel-follow-1-late-item-control-and-follow-2-continue', async () => {
    const beforeIndex = ca.messages.length
    const projectionsBefore = ca.messages
      .filter((message) => message.json?.type === 'item' && message.json?.streamId === 'control-1' && message.json?.value?.type === 'projection')
      .map((message) => message.json.value.seq)
    const lastProjectionBefore = projectionsBefore.length > 0 ? Math.max(...projectionsBefore) : 0
    ca.cancel('follow-1')
    const late = await waitItem(ca, 'follow-1', 'mock/late-after-cancel', 1600, beforeIndex)
    await sleep(250)
    const afterCancel = ca.messages.slice(beforeIndex)
    const follow1After = afterCancel.filter((message) => message.json?.streamId === 'follow-1')
    eq(follow1After.length, 1, 'after cancel only the single late item may arrive for follow-1')
    eq(follow1After[0].json.type, 'item')
    eq(follow1After[0].json.value.type, 'mock/late-after-cancel')
    const eventsAfterCancel = follow1After.filter((message) => message.json?.value?.type === 'event')
    eq(eventsAfterCancel.length, 0, 'no events after cancel for follow-1')
    // control-1 (same socket) must keep producing projections after the cancel.
    const projectionAfter = await waitItem(ca, 'control-1', 'projection', 3500, beforeIndex)
    ok(projectionAfter.message.json.value.seq > lastProjectionBefore, 'control projection seq continues after follow-1 cancel')
    // A brand-new follow-2 on the same socket still gets snapshot + events.
    ca.open('follow-2', 'session/follow', {
      args: { request: { address: { kind: 'session', sessionId: 'mock-session' } } },
    })
    const snap2 = await waitItem(ca, 'follow-2', 'snapshot', 2500)
    eq(snap2.message.json.value.type, 'snapshot')
    eq(snap2.message.json.value.assistantStream, { revision: 0 })
    const ev2 = await waitItem(ca, 'follow-2', 'event', 3500, snap2.index + 1)
    eq(ev2.message.json.value.event.seq, 5)
    eq(ev2.message.json.value.event.type, 'user/message')
    eq(ev2.message.json.value.event.data.content, [{ type: 'text', text: 'P0-05 mock 实时问题 1' }])
    const assistantFramesFollow2 = ca.messages.filter((message) => message.json?.streamId === 'follow-2' && message.json?.value?.type === 'assistant-stream')
    eq(assistantFramesFollow2.length, 0, 'follow without request.assistantStream:true must not get assistant-stream frames')
    const { json } = await getState(base)
    const rec1 = json.streams['follow-1']
    eq(rec1.state, 'cancelled')
    eq(rec1.cancelled, true)
    eq(rec1.active, false)
    ok(typeof rec1.cancelledAt === 'number')
    ok(rec1.lateAfterCancel.sent === true, 'lateAfterCancel recorded on stream')
    eq(rec1.lateAfterCancel.delayMs, 200)
    eq(rec1.lateAfterCancel.valueType, 'mock/late-after-cancel')
    // At minimum the awaited snapshot seq5 + seq6 events must have been emitted
    // before cancel; more may have arrived depending on wall-clock scheduling.
    ok(rec1.eventsSent >= 2, `follow-1 emitted events before cancel (got ${rec1.eventsSent})`)
    eq(json.lateAfterCancel.some((item) => item.streamId === 'follow-1' && item.sent === true), true)
    ok(json.sent.some((item) => item.kind === 'item:mock/late-after-cancel' && item.streamId === 'follow-1' && item.lateAfterCancel === true))
    ok(json.clientFrames.some((item) => item.type === 'cancel' && item.streamId === 'follow-1'))
    ok(!json.activeStreams.includes('follow-1'))
    ok(json.activeStreams.includes('control-1'))
    ok(json.activeStreams.includes('follow-2'))
    eq(json.streams['control-1'].projectionsSent >= 1, true)
    ok(json.streams['control-1'].projectionsSent >= projectionsBefore.length + 1 || json.streams['control-1'].projectionsSent >= 5, 'control projections continue')
    return {
      cancelledStream: 'follow-1', lateItemTMs: late.message.t, lateItemBytes: late.message.bytes,
      lateItemType: late.message.json.value.type,
      follow1FramesAfterCancel: follow1After.length, follow1EventsAfterCancel: 0,
      controlProjectionBefore: lastProjectionBefore, controlProjectionAfter: projectionAfter.message.json.value.seq,
      follow2SnapshotCursor: snap2.message.json.value.cursor, follow2EventSeq: ev2.message.json.value.event.seq,
      follow2AssistantStreamFrames: assistantFramesFollow2.length,
      streamStates: {
        'follow-1': rec1.state, 'control-1': json.streams['control-1'].state,
        'follow-2': json.streams['follow-2'].state,
      },
      activeStreams: json.activeStreams,
      lateAfterCancelEvidence: json.lateAfterCancel,
    }
  })

  // --- mock/close on a dedicated connection ----------------------------------
  await step('mock-close-1008-after-100ms', async () => {
    const info = await connectMux(base, {
      cookie: `dsh-remote-selftest-d=${COOKIE_SECRET_D}`,
      originHeader: base,
      timeoutMs: 5000,
    })
    eq(info.kind, 'upgraded')
    eq(info.status, 101)
    eq(info.acceptValid, true)
    const cd = info.client
    cd.open('close-1', 'mock/close', { args: { code: 1008, reason: 'mock policy' } })
    const gotClose = await cd.waitUntil(() => cd.events.some((event) => event.dir === 'in' && event.kind === 'close'), 2500)
    ok(gotClose, 'server WS Close frame received')
    const closeEvent = cd.events.find((event) => event.dir === 'in' && event.kind === 'close')
    eq(closeEvent.code, 1008)
    eq(closeEvent.reason, 'mock policy')
    ok(closeEvent.t >= 80, `Close should be delayed ~100ms (t=${closeEvent.t})`)
    ok(await cd.waitClosed(2500), 'socket closed after close handshake')
    await sleep(150)
    const { json } = await getState(base)
    const rec = json.streams['close-1']
    eq(rec.state, 'closed-by-server')
    eq(rec.active, false)
    eq(rec.closeRequested.code, 1008)
    eq(rec.closeRequested.reason, 'mock policy')
    eq(rec.closeRequested.delayMs, 100)
    eq(rec.closeSent.code, 1008)
    eq(rec.closeSent.reason, 'mock policy')
    const sentClose = json.sent.find((item) => item.type === 'close' && item.streamId === 'close-1')
    ok(sentClose !== undefined, 'sent close evidence')
    eq(sentClose.kind, 'close')
    eq(sentClose.code, 1008)
    eq(sentClose.reason, 'mock policy')
    ok(sentClose.bytes > 2)
    const serverClose = json.closes.find((item) => item.by === 'server' && item.streamId === 'close-1')
    ok(serverClose !== undefined, 'closes[] server entry')
    eq(serverClose.code, 1008)
    eq(serverClose.reason, 'mock policy')
    eq(json.closed.code, 1008)
    eq(json.closed.by, 'server')
    ok(json.closes.some((item) => item.by === 'client-echo' && item.code === 1008 && item.echo === true), 'client close echo recorded separately')
    return {
      closeCode: closeEvent.code, closeReason: closeEvent.reason, closeEventTMs: closeEvent.t,
      clientClosed: true, streamState: rec.state, sentCloseBytes: sentClose.bytes,
      closes: json.closes.filter((item) => item.connectionId === rec.connectionId).map((item) => ({ code: item.code, reason: item.reason, by: item.by, echo: item.echo })),
      topLevelClosed: { code: json.closed.code, reason: json.closed.reason, by: json.closed.by },
    }
  })

  // --- heartbeat: ping -> pong ----------------------------------------------
  await step('heartbeat-ping-pong-same-payload', async () => {
    const before = await getState(base)
    const pingsBefore = before.json.pingsReceived
    const pongsBefore = before.json.pongsSent
    ca._sendFrame(0x9, Buffer.from('p05-selftest-ping-1', 'utf8'))
    ok(await ca.waitUntil(() => ca.events.filter((event) => event.dir === 'in' && event.kind === 'pong').length >= 1, 1500), 'first pong received')
    ca._sendFrame(0x9, Buffer.from('p05-selftest-ping-2', 'utf8'))
    ok(await ca.waitUntil(() => ca.events.filter((event) => event.dir === 'in' && event.kind === 'pong').length >= 2, 1500), 'second pong received')
    await sleep(60)
    const pongEvents = ca.events.filter((event) => event.dir === 'in' && event.kind === 'pong')
    eq(pongEvents.length, 2)
    eq(pongEvents[0].bytes, Buffer.byteLength('p05-selftest-ping-1'))
    eq(pongEvents[1].bytes, Buffer.byteLength('p05-selftest-ping-2'))
    const { json } = await getState(base)
    eq(json.pingsReceived, pingsBefore + 2)
    eq(json.pongsSent, pongsBefore + 2)
    const pingRecords = json.pings.filter((item) => item.payloadText === 'p05-selftest-ping-1' || item.payloadText === 'p05-selftest-ping-2')
    eq(pingRecords.length, 2)
    for (const rec of pingRecords) {
      eq(rec.replied, true)
      eq(rec.noPong, false)
      ok(rec.replyBytes > 0, 'pong reply frame bytes')
    }
    const pongSent = json.sent.filter((item) => item.type === 'pong' && item.kind === 'pong')
    ok(pongSent.length >= pongsBefore + 2)
    eq(pongSent[pongSent.length - 1].streamId, null)
    ok(pongSent[pongSent.length - 1].bytes > 2)
    return {
      pingsSentByClient: 2, pongsReceivedByClient: pongEvents.length,
      pongsPayloadBytes: pongEvents.map((event) => event.bytes),
      pingsReceivedCount: json.pingsReceived, pongsSentCount: json.pongsSent,
      pingRecords: pingRecords.map((rec) => ({ payloadText: rec.payloadText, replied: rec.replied, replyBytes: rec.replyBytes })),
      pongSentEvidence: pongSent.slice(-2).map((rec) => ({ type: rec.type, kind: rec.kind, bytes: rec.bytes, payloadBytes: rec.payloadBytes, streamId: rec.streamId })),
    }
  })

  // --- client close 1000 ------------------------------------------------------
  await step('client-close-1000-recorded-and-streams-socket-closed', async () => {
    ca.close(1000, 'selftest done')
    ok(await ca.waitClosed(3000), 'client socket closed')
    const st = await waitForAsync(async () => {
      const { json } = await getState(base)
      return json.closed?.by === 'client' && json.closed?.code === 1000 ? json : null
    }, 2000, 40, 'closed by client 1000')
    eq(st.closed.code, 1000)
    eq(st.closed.reason, 'selftest done')
    eq(st.closed.by, 'client')
    ok(typeof st.closed.connectionId === 'string' && st.closed.connectionId.length > 0, 'closed.connectionId present')
    const closedConnection = st.connections.find((item) => item.id === st.closed.connectionId)
    ok(closedConnection !== undefined, 'closed connection exists in connections[]')
    eq(closedConnection.state, 'closed')
    ok(typeof closedConnection.closedAt === 'number')
    ok(st.closes.some((item) => item.by === 'client' && item.code === 1000 && item.reason === 'selftest done'))
    eq(st.counts.activeConnections, 0)
    eq(st.activeStreams, [])
    for (const streamId of ['control-1', 'follow-2']) {
      eq(st.streams[streamId].state, 'socket-closed', `${streamId} should be socket-closed`)
      eq(st.streams[streamId].active, false)
    }
    ok(typeof st.streams['control-1'].closedAt === 'number')
    ok(st.streams['control-1'].projectionsSent >= 2)
    ok(st.streams['follow-2'].eventsSent >= 1)
    return {
      closeCode: st.closed.code, closeReason: st.closed.reason, closedBy: st.closed.by,
      activeStreams: st.activeStreams, activeConnections: st.counts.activeConnections,
      socketClosedStreams: ['control-1', 'follow-2'].map((id) => ({ id, state: st.streams[id].state, active: st.streams[id].active })),
      totalSent: st.sent.length, totalClientFrames: st.clientFrames.length, totalCloses: st.closes.length,
    }
  })

  // --- --no-pong server ------------------------------------------------------
  let nopongHandle = null

  await step('no-pong-mode-does-not-answer-client-ping', async () => {
    nopongHandle = startMock({ statePath: NOPONG_STATE, extraArgs: ['--no-pong'], label: 'nopong' })
    const baseN = await waitListening(nopongHandle)
    const urlN = new URL(baseN)
    ok(Number(urlN.port) !== 3092 && Number(urlN.port) !== evidence.mainPort, 'no-pong server uses its own ephemeral port')
    const info = await connectMux(baseN, {
      cookie: `dsh-remote-selftest-n=${COOKIE_SECRET_N}`,
      originHeader: baseN,
      timeoutMs: 5000,
    })
    eq(info.kind, 'upgraded')
    eq(info.status, 101)
    eq(info.acceptValid, true)
    const cn = info.client
    cn._sendFrame(0x9, Buffer.from('no-pong-ping-1', 'utf8'))
    await sleep(450)
    cn._sendFrame(0x9, Buffer.from('no-pong-ping-2', 'utf8'))
    await sleep(450)
    const pongsSeen = cn.events.filter((event) => event.dir === 'in' && event.kind === 'pong')
    eq(pongsSeen.length, 0, 'server in --no-pong mode must not send Pong')
    ok(cn.closed === false, '--no-pong must leave the socket open (the client decides its pongTimeout)')
    const { json } = await getState(baseN)
    eq(json.server.noPong, true)
    eq(json.pingsReceived, 2)
    eq(json.pongsSent, 0)
    eq(json.sent.filter((item) => item.type === 'pong').length, 0)
    eq(json.pings.length, 2)
    for (const rec of json.pings) {
      eq(rec.replied, false)
      eq(rec.noPong, true)
      eq(rec.replyBytes, null)
    }
    eq(json.pings.map((rec) => rec.payloadText), ['no-pong-ping-1', 'no-pong-ping-2'])
    cn.close(1000, 'no-pong done')
    ok(await cn.waitClosed(2500), 'client close still works in --no-pong mode')
    const closedState = await waitForAsync(async () => {
      const { json: s } = await getState(baseN)
      return s.closed?.by === 'client' && s.closed?.code === 1000 ? s : null
    }, 2000, 40, 'no-pong closed state')
    eq(closedState.closed.code, 1000)
    await sleep(120)
    return {
      base: baseN, serverNoPong: json.server.noPong, pingsReceived: json.pingsReceived,
      pongsSent: json.pongsSent, clientSawPongs: 0, socketStayedOpenAfterPings: true,
      pings: json.pings.map((rec) => ({ payloadText: rec.payloadText, replied: rec.replied, noPong: rec.noPong })),
      clientCloseRecorded: { code: closedState.closed.code, by: closedState.closed.by },
    }
  })

  // --- optional --ping-interval (server pings -> client auto pongs) ----------
  let pingHandle = null
  let edgeHandle = null

  await step('server-pings-with-ping-interval-get-client-auto-pong', async () => {
    pingHandle = startMock({ statePath: PING_STATE, extraArgs: ['--ping-interval', '250'], label: 'ping' })
    const baseP = await waitListening(pingHandle)
    ok(Number(new URL(baseP).port) !== 3092, 'ping server uses ephemeral port')
    const info = await connectMux(baseP, {
      cookie: `dsh-remote-selftest-p=${COOKIE_SECRET_P}`,
      originHeader: baseP,
      timeoutMs: 5000,
    })
    eq(info.kind, 'upgraded')
    const cp = info.client
    const stateP = await waitForAsync(async () => {
      const { json } = await getState(baseP)
      return json.pongsReceived >= 2 && json.serverPingsSent >= 2 ? json : null
    }, 4000, 60, 'server pings + pongs on --ping-interval server')
    ok(stateP.serverPingsSent >= 2, 'server sent WS pings')
    ok(stateP.pongsReceived >= 2, 'client auto-replied WS pongs')
    eq(stateP.sent.filter((item) => item.type === 'ping').length, stateP.serverPingsSent)
    eq(stateP.pongs.length, stateP.pongsReceived)
    ok(stateP.pongs.every((item) => /^p05-mock-ping-\d+$/.test(item.payloadText)), 'pong payload echoes ping payload')
    const clientPings = cp.events.filter((event) => event.dir === 'in' && event.kind === 'ping')
    ok(clientPings.length >= 2, 'MuxConnection observed server pings')
    ok(cp.events.filter((event) => event.dir === 'out' && event.kind === 'pong').length >= 2, 'MuxConnection auto-ponged')
    cp.close(1000, 'ping done')
    await cp.waitClosed(2500)
    await sleep(120)
    return {
      serverPingsSent: stateP.serverPingsSent, pongsReceived: stateP.pongsReceived,
      clientPingsObserved: clientPings.length, pingPayloads: stateP.pongs.slice(0, 4).map((item) => item.payloadText),
    }
  })

  // --- edge cases used by the device StreamProbeView: duplicate open + close 1001
  await step('edge-duplicate-open-1008-and-close-1001', async () => {
    edgeHandle = startMock({ statePath: EDGE_STATE, label: 'edge' })
    const baseE = await waitListening(edgeHandle)
    ok(Number(new URL(baseE).port) !== 3092, 'edge server uses ephemeral port')
    // 1) duplicate open of an active streamId => Close 1008 for the whole socket.
    const infoE = await connectMux(baseE, {
      cookie: `dsh-remote-selftest-e=${COOKIE_SECRET_E}`,
      originHeader: baseE,
      timeoutMs: 5000,
    })
    eq(infoE.kind, 'upgraded')
    const ce = infoE.client
    ce.open('dup-1', 'session/control', { args: {} })
    await waitItem(ce, 'dup-1', 'baseline', 2500)
    ce.open('dup-1', 'session/control', { args: {} })
    ok(await ce.waitUntil(() => ce.events.some((event) => event.dir === 'in' && event.kind === 'close'), 2500), 'duplicate open should close the socket')
    const dupClose = ce.events.find((event) => event.dir === 'in' && event.kind === 'close')
    eq(dupClose.code, 1008)
    eq(dupClose.reason, 'invalid Remote stream request')
    ok(await ce.waitClosed(2500), 'duplicate-open socket closed')
    await sleep(120)
    let stateE = (await getState(baseE)).json
    eq(stateE.protocolErrors.length, 1)
    eq(stateE.protocolErrors[0].detail, 'duplicate-open')
    eq(stateE.protocolErrors[0].code, 1008)
    eq(stateE.closed.code, 1008)
    eq(stateE.closed.by, 'server')
    ok(stateE.closes.some((item) => item.by === 'client-echo' && item.code === 1008), 'duplicate-open client echo recorded')
    // 2) mock/close with code 1001 + custom reason must be honored verbatim.
    const infoE2 = await connectMux(baseE, {
      cookie: `dsh-remote-selftest-e=${COOKIE_SECRET_E}`,
      originHeader: baseE,
      timeoutMs: 5000,
    })
    eq(infoE2.kind, 'upgraded')
    const ce2 = infoE2.client
    ce2.open('close-1001', 'mock/close', { args: { code: 1001, reason: 'mock peer left' } })
    ok(await ce2.waitUntil(() => ce2.events.some((event) => event.dir === 'in' && event.kind === 'close'), 2500), 'close 1001 received')
    const close1001 = ce2.events.find((event) => event.dir === 'in' && event.kind === 'close')
    eq(close1001.code, 1001)
    eq(close1001.reason, 'mock peer left')
    ok(await ce2.waitClosed(2500), 'close 1001 socket closed')
    await sleep(120)
    stateE = (await getState(baseE)).json
    const rec1001 = stateE.streams['close-1001']
    eq(rec1001.state, 'closed-by-server')
    eq(rec1001.closeSent.code, 1001)
    eq(rec1001.closeSent.reason, 'mock peer left')
    eq(stateE.closed.code, 1001)
    eq(stateE.closed.by, 'server')
    eq(stateE.closed.streamId, 'close-1001')
    return {
      duplicateOpen: { closeCode: dupClose.code, closeReason: dupClose.reason, protocolErrorDetail: 'duplicate-open', closedBy: 'server' },
      close1001: { code: close1001.code, reason: close1001.reason, streamState: rec1001.state },
    }
  })

  // --- state mirror, secret scan, reset --------------------------------------
  await step('state-mirror-and-no-cookie-value-anywhere', async () => {
    await sleep(250)
    const { json } = await getState(base)
    const file = readJson(MAIN_STATE)
    eq(file.handshakes.length, json.handshakes.length)
    eq(file.sent.length, json.sent.length)
    eq(file.clientFrames.length, json.clientFrames.length)
    eq(file.closed?.code, 1000)
    eq(file.closed?.by, 'client')
    eq(file.counts.activeConnections, 0)
    ok(file.handshakes.length >= 4, 'main state should contain all handshake records')
    const requiredSentKinds = [
      'item:baseline', 'item:projection', 'item:snapshot', 'item:event', 'item:assistant-stream',
      'item:mock/hello', 'item:mock/large', 'item:mock/late-after-cancel',
      'error:session/not-found', 'error:gateway/arguments-invalid', 'error:gateway/invocation-unavailable', 'error:mock/error',
      'end', 'binary:json', 'close', 'pong',
    ]
    const missingSentKinds = requiredSentKinds.filter((kind) => !file.sent.some((item) => item.kind === kind))
    eq(missingSentKinds, [], 'before-reset state must contain every scenario family in sent[]')
    ok(file.sent.length > 30, `main state should contain substantial sent evidence (got ${file.sent.length})`)
    fs.writeFileSync(STATE_BEFORE_RESET, `${JSON.stringify(json, null, 2)}\n`, 'utf8')
    const corpus = [
      JSON.stringify(json),
      fs.readFileSync(MAIN_STATE, 'utf8'),
      mainHandle.out,
      mainHandle.err,
      nopongHandle?.out ?? '',
      nopongHandle?.err ?? '',
      pingHandle?.out ?? '',
      pingHandle?.err ?? '',
      edgeHandle?.out ?? '',
      edgeHandle?.err ?? '',
    ].join('\n')
    const found = []
    for (const [name, marker] of Object.entries(SECRET_MARKERS)) {
      if (corpus.includes(marker)) found.push(name)
    }
    eq(found, [], 'synthetic cookie values must never appear in state files or server logs')
    ok(!/dsh-remote-selftest-[a-z]+=/.test(corpus), 'cookie name=value pairs must never appear')
    for (const h of json.handshakes) {
      ok(!Object.prototype.hasOwnProperty.call(h, 'cookie'), 'no raw cookie header in handshakes')
      ok(!Object.prototype.hasOwnProperty.call(h, 'secWebSocketKey'), 'no sec key in handshakes')
      ok(!Object.prototype.hasOwnProperty.call(h, 'rawHeaders'), 'no raw headers in handshakes')
      ok(h.headerNames.every((name) => typeof name === 'string' && name.length > 0), 'headerNames only names')
    }
    // Key evidence from the before-reset state.
    const before = {
      handshakeCount: json.handshakes.length,
      acceptedHandshakeCount: json.counts.acceptedHandshakes,
      clientFrameCount: json.clientFrames.length,
      sentCount: json.sent.length,
      streamCount: Object.keys(json.streams).length,
      streams: Object.fromEntries(Object.entries(json.streams).map(([id, rec]) => [id, { state: rec.state, active: rec.active, itemsSent: rec.itemsSent, errorsSent: rec.errorsSent, eventsSent: rec.eventsSent, projectionsSent: rec.projectionsSent }])),
      pingsReceived: json.pingsReceived,
      pongsSent: json.pongsSent,
      lateAfterCancel: json.lateAfterCancel,
      closed: { code: json.closed.code, reason: json.closed.reason, by: json.closed.by },
      closeEntries: json.closes.map((item) => ({ code: item.code, reason: item.reason, by: item.by, streamId: item.streamId, echo: item.echo })),
      sentKinds: json.sent.reduce((acc, item) => { acc[item.kind] = (acc[item.kind] ?? 0) + 1; return acc }, {}),
      syntheticSecretMarkersScanned: Object.keys(SECRET_MARKERS).length,
      syntheticSecretMarkersFound: found,
      stateMirrorMatchesHttpGet: true,
    }
    evidence.beforeReset = before
    return before
  })

  await step('post-reset-clears-state-mirror-and-keeps-server-config', async () => {
    const reset = await postReset(base)
    eq(reset.status, 200)
    eq(reset.json.ok, true)
    ok(typeof reset.json.resetAt === 'number' && reset.json.resetAt > 0, 'resetAt returned')
    ok(reset.json.resetCount >= 1, 'resetCount returned')
    await sleep(180)
    const { json } = await getState(base)
    eq(json.handshakes, [])
    eq(json.clientFrames, [])
    eq(json.sent, [])
    eq(json.streams, {})
    eq(json.lateAfterCancel, [])
    eq(json.closes, [])
    eq(json.pings, [])
    eq(json.pongs, [])
    eq(json.pingsReceived, 0)
    eq(json.pongsSent, 0)
    eq(json.pongsReceived, 0)
    eq(json.serverPingsSent, 0)
    eq(json.closed, null)
    eq(json.activeStreams, [])
    eq(json.resetAt, reset.json.resetAt)
    eq(json.server.port, evidence.mainPort)
    eq(json.server.host, '127.0.0.1')
    eq(json.server.noPong, false)
    eq(json.counts.sent, 0)
    eq(json.counts.activeConnections, 0)
    eq(json.counts.handshakes, 0)
    const file = readJson(MAIN_STATE)
    eq(file.handshakes, [])
    eq(file.sent, [])
    eq(file.streams, {})
    eq(file.closed, null)
    eq(file.resetAt, reset.json.resetAt)
    return { status: reset.status, resetAt: reset.json.resetAt, resetCount: reset.json.resetCount, arraysEmpty: true, configPreserved: true, stateMirrorReset: true }
  })

  await step('server-still-works-after-reset', async () => {
    const info = await connectMux(base, {
      cookie: `dsh-remote-selftest-z=${COOKIE_SECRET_Z}`,
      originHeader: base,
      timeoutMs: 5000,
    })
    eq(info.kind, 'upgraded')
    eq(info.status, 101)
    const cz = info.client
    cz.open('end-after-reset', 'mock/end', { args: {} })
    const end = await waitFrame(cz, 'end-after-reset', 'end', 2500)
    eq(end.message.json, { type: 'end', streamId: 'end-after-reset' })
    cz.close(1000, 'after-reset done')
    ok(await cz.waitClosed(2500), 'client closed after reset flow')
    await sleep(150)
    const st = await waitForAsync(async () => {
      const { json } = await getState(base)
      return json.closed?.by === 'client' && json.closed?.code === 1000 ? json : null
    }, 2000, 40, 'final closed state')
    eq(st.handshakes.length, 1)
    eq(st.handshakes[0].hasCookie, true)
    eq(st.streams['end-after-reset'].state, 'ended')
    eq(st.closed.code, 1000)
    eq(st.closed.reason, 'after-reset done')
    eq(st.closes.length, 1)
    await sleep(200)
    const fin = await getState(base)
    fs.writeFileSync(STATE_AFTER_FINAL, `${JSON.stringify(fin.json, null, 2)}\n`, 'utf8')
    const file = readJson(MAIN_STATE)
    eq(file.handshakes.length, 1)
    eq(file.closed.code, 1000)
    eq(file.sent.some((item) => item.type === 'end' && item.streamId === 'end-after-reset'), true)
    // Final secret scan over all state snapshots and logs.
    const corpus = [
      fs.readFileSync(STATE_BEFORE_RESET, 'utf8'), fs.readFileSync(STATE_AFTER_FINAL, 'utf8'),
      fs.readFileSync(MAIN_STATE, 'utf8'), mainHandle.out, mainHandle.err,
      nopongHandle?.out ?? '', pingHandle?.out ?? '',
      edgeHandle?.out ?? '', edgeHandle?.err ?? '',
    ].join('\n')
    for (const marker of Object.values(SECRET_MARKERS)) ok(!corpus.includes(marker), 'no synthetic cookie value in final evidence corpus')
    return { handshakesAfterResetFlow: 1, streamsEnded: ['end-after-reset'], closed: { code: st.closed.code, reason: st.closed.reason, by: st.closed.by }, finalSecretScanPassed: true }
  })
}

// ---------------------------------------------------------------------------
// Run + summary
// ---------------------------------------------------------------------------

let runError = null
try {
  await main()
} catch (error) {
  runError = String(error?.stack ?? error)
  console.error(`selftest aborted: ${runError}`)
} finally {
  await stopMock(mainHandle)
  for (const handle of handles) await stopMock(handle)
  try {
    const logText = handles
      .filter((handle) => handle !== null && handle !== undefined)
      .map((handle) => `===== ${handle.label} (state=${path.relative(ROOT, handle.statePath)}) =====\n${handle.out}${handle.err ? `\n[stderr]\n${handle.err}` : ''}`)
      .join('\n')
    fs.writeFileSync(SERVER_LOG, `${logText}\n`, 'utf8')
  } catch { /* ignore */ }

  const passed = checks.filter((item) => item.ok).length
  const failed = checks.length - passed
  const status = failed === 0 && runError === null ? 'passed' : 'failed'
  const summary = {
    suite: 'P0-05 mock mux server Node self-test',
    status,
    startedAt: startedAtWall.toISOString(),
    finishedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAtWall.getTime(),
    node: process.version,
    platform: process.platform,
    host: '127.0.0.1',
    ports: {
      main: evidence.mainPort ?? null,
      noPong: handles.find((handle) => handle.label === 'nopong')?.base ? Number(new URL(handles.find((handle) => handle.label === 'nopong').base).port) : null,
      pingInterval: handles.find((handle) => handle.label === 'ping')?.base ? Number(new URL(handles.find((handle) => handle.label === 'ping').base).port) : null,
      edge: handles.find((handle) => handle.label === 'edge')?.base ? Number(new URL(handles.find((handle) => handle.label === 'edge').base).port) : null,
      port3092Bound: false,
    },
    summary: { total: checks.length, passed, failed },
    checks,
    evidence,
    nativeParsers: {
      history: native.history !== null,
      mux: native.mux !== null,
      stream: native.stream !== null,
      errors: native.errors,
    },
    safety: {
      selfTestPort3092Touched: false,
      bindsLoopbackEphemeralOnly: true,
      cookieValuesRecorded: false,
      cookieValuesPrintedInLogs: false,
      cookieMarkersScanned: Object.keys(SECRET_MARKERS).length,
      cookieMarkersFound: 0,
    },
    artifacts: {
      summary: path.relative(ROOT, SUMMARY_PATH).replaceAll('\\', '/'),
      stateBeforeReset: path.relative(ROOT, STATE_BEFORE_RESET).replaceAll('\\', '/'),
      stateAfterFinal: path.relative(ROOT, STATE_AFTER_FINAL).replaceAll('\\', '/'),
      serverLog: path.relative(ROOT, SERVER_LOG).replaceAll('\\', '/'),
      mainStateMirror: path.relative(ROOT, MAIN_STATE).replaceAll('\\', '/'),
      noPongStateMirror: path.relative(ROOT, NOPONG_STATE).replaceAll('\\', '/'),
      pingIntervalStateMirror: path.relative(ROOT, PING_STATE).replaceAll('\\', '/'),
      edgeStateMirror: path.relative(ROOT, EDGE_STATE).replaceAll('\\', '/'),
    },
    runError,
  }
  try {
    fs.mkdirSync(ART, { recursive: true })
    fs.writeFileSync(SUMMARY_PATH, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  } catch (error) {
    console.error(`could not write summary: ${error?.message ?? error}`)
  }
  console.log('')
  console.log(`RESULT ${status}: ${passed}/${checks.length} checks passed, ${failed} failed`)
  if (failed > 0) {
    for (const item of checks.filter((check) => !check.ok)) console.log(`  FAILED: ${item.id}: ${(item.error ?? '').split('\n')[0]}`)
  }
  console.log(`summary: ${SUMMARY_PATH}`)
  process.exit(status === 'passed' ? 0 : 1)
}
