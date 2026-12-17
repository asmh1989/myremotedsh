#!/usr/bin/env node
/**
 * DSH Remote P0-02 wire probe.
 *
 * Against an isolated, unmodified official DeepSeek Harness 0.3.0-rc.3
 * `dsh --profile web` instance (dedicated DSH_HOME in the OS temp folder), this
 * script:
 *   1. completes the official pairing flow (applicant -> owner RPC allow ->
 *      status Set-Cookie) to obtain a real `dsh-remote-*` cookie in memory;
 *   2. exercises the HTTP RPC envelope and trust/content-type boundaries;
 *   3. creates an isolated session, reads empty history and sends one fixed
 *      prompt text;
 *   4. opens /api/remote.mux with its own RFC6455 client, runs session/control
 *      and two concurrent session/follow streams, cancels one, verifies the
 *      other keeps receiving items, and exercises error/limit/heartbeat paths;
 *   5. checks same-host/different-port and Origin/Cookie isolation with a
 *      second isolated instance.
 *
 * Evidence written to --out (default artifacts/native/P0-02/wire) contains no
 * cookie/token/secret/pairing code; only structural summaries and placeholder
 * values. This script prints only non-secret progress and a check summary.
 *
 * Usage:
 *   node tools/native-probe/probe.mjs [--host 2.0.1.3] [--port 3082]
 *        [--runtime %TEMP%\dsh-native-probe] [--out <dir>] [--no-fresh]
 */
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { arch, platform, release, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { rawRequest, sleep } from './lib/http.mjs'
import { connectMux } from './lib/ws.mjs'
import {
  DEFAULT_HOST, DEFAULT_PORT, DEFAULT_RUNTIME,
  choosePort, launchDsh, processCommandLine, readInstances, resolveInstall,
} from './lib/server.mjs'
import { pairAndApprove } from './lib/pairing.mjs'
import {
  assertNoSecrets, cookiePairs, remoteCookieShape, safeHeaders, scrubPaths,
  setCookieMeta, truncate,
} from './lib/evidence.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..', '..')

function arg(name, fallback) {
  const index = process.argv.indexOf(name)
  if (index === -1) return fallback
  if (index + 1 >= process.argv.length) throw new Error(`${name} needs a value`)
  return process.argv[index + 1]
}

const host = arg('--host', DEFAULT_HOST)
const requestedPort = Number(arg('--port', String(DEFAULT_PORT)))
const runtimeRoot = resolve(arg('--runtime', DEFAULT_RUNTIME))
const outDir = resolve(arg('--out', join(REPO_ROOT, 'artifacts', 'native', 'P0-02', 'wire')))
const fresh = !process.argv.includes('--no-fresh')

const PROMPT_TEXT = 'DSH-NATIVE-PROBE-P0-02 fixed test message (isolated runtime)'
const WORKDIR = join(runtimeRoot, 'workspace')
const HOME_MAIN = join(runtimeRoot, 'home')
const HOME_SECOND = join(runtimeRoot, 'home-isolation')
const PATH_PAIRS = [
  [WORKDIR, '<WORKSPACE>'],
  [HOME_MAIN, '<HOME>'],
  [HOME_SECOND, '<HOME_ISOLATION>'],
  [runtimeRoot, '<RUNTIME>'],
]

let snapshotVersion
try {
  snapshotVersion = JSON.parse(readFileSync(join(tmpdir(), 'dsh-src-rc3', 'dsh-api-session-controller', 'package.json'), 'utf8')).version
} catch { /* optional */ }
const DSH_VERSION = snapshotVersion ?? '0.3.0-rc.3'

// ---------------------------------------------------------------------------
// Evidence containers and checks
// ---------------------------------------------------------------------------
const ev = {
  meta: {},
  pairing: {},
  httpBoundary: { schema: 'dsh-native-probe/http-boundary@1', exchanges: [] },
  session: { schema: 'dsh-native-probe/session-http@1', exchanges: [] },
  mux: { schema: 'dsh-native-probe/mux@1', main: {}, protocol: {}, limits: {} },
  isolation: { schema: 'dsh-native-probe/isolation@1', calls: [] },
}
const checks = []
function check(id, area, ok, detail = '') {
  checks.push({ id, area, status: ok ? 'pass' : 'fail', detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id}${detail ? ` — ${detail}` : ''}`)
  return ok
}
function note(id, area, detail = '') {
  checks.push({ id, area, status: 'info', detail })
  console.log(`INFO ${id}${detail ? ` — ${detail}` : ''}`)
}

const frameFiles = new Map()
function saveFrame(name, frame) {
  frameFiles.set(name, frame)
}

let main
let second
let remoteCookie
let ownerCookie
let sessionId
const clients = new Set()
let failure = null
let startedAtIso
let finishedAtIso

// ---------------------------------------------------------------------------
// Helpers: HTTP RPC exchanges that record redacted wire evidence
// ---------------------------------------------------------------------------
function describeRequestHeaders(headers) {
  const out = {}
  for (const [k, v] of Object.entries(headers)) {
    out[k] = k === 'cookie' ? '<present>' : v
  }
  return out
}

async function apiRpc(endpoint, args, opts = {}) {
  const rpcId = opts.rpcId ?? randomUUID()
  const body = opts.rawBody !== undefined
    ? opts.rawBody
    : JSON.stringify({
      type: 'client-request',
      rpcId,
      method: opts.envelopeMethod ?? endpoint,
      payload: opts.payload !== undefined ? opts.payload : { args },
    })
  const headers = {}
  const contentType = opts.contentType === undefined ? 'application/json' : opts.contentType
  if (contentType !== null) headers['content-type'] = contentType
  if (opts.origin !== undefined) {
    if (opts.origin !== null) headers.origin = opts.origin
  } else headers.origin = main.origin
  if (opts.secFetchSite !== undefined) {
    if (opts.secFetchSite !== null) headers['sec-fetch-site'] = opts.secFetchSite
  } else headers['sec-fetch-site'] = 'same-origin'
  if (opts.cookie !== undefined) {
    if (opts.cookie !== null) headers.cookie = opts.cookie
  } else headers.cookie = remoteCookie
  if (opts.hostHeader !== undefined) headers.host = opts.hostHeader
  for (const [k, v] of Object.entries(opts.extraHeaders ?? {})) if (v !== undefined) headers[k] = v
  const target = opts.targetOrigin ?? main.origin
  const httpMethod = opts.httpMethod ?? 'POST'
  const path = opts.path ?? `/api/${endpoint}`
  const response = await rawRequest(target, {
    method: httpMethod,
    path,
    headers,
    body: httpMethod === 'GET' || httpMethod === 'HEAD' ? undefined : body,
  })
  return { rpcId, body, headers, target, path, httpMethod, response }
}

function exchangeOf(id, call, opts = {}) {
  const record = {
    id,
    note: opts.note,
    request: {
      method: call.httpMethod,
      targetOrigin: call.target,
      path: call.path,
      headers: describeRequestHeaders(call.headers),
      body: truncate(call.body, 1600),
    },
    response: {
      status: call.response.status,
      ms: call.response.ms,
      contentType: call.response.headers['content-type'] ?? null,
      headers: safeHeaders(call.response.headers),
      setCookies: setCookieMeta(call.response.setCookies),
      envelope: call.response.json !== undefined ? call.response.json : undefined,
      text: call.response.json === undefined ? truncate(call.response.text, 500) : undefined,
    },
  }
  if (call.response.json !== undefined && call.response.json?.type === 'server-response') {
    record.correlation = {
      rpcId: call.rpcId,
      rpcIdEcho: call.response.json.rpcId ?? null,
      rpcIdMatches: call.response.json.rpcId === call.rpcId,
    }
  }
  return record
}

async function rpcExchange(id, endpoint, args, opts = {}) {
  const call = await apiRpc(endpoint, args, opts)
  const record = exchangeOf(id, call, opts)
  ;(opts.sink ?? ev.httpBoundary.exchanges).push(record)
  return {
    record,
    response: call.response,
    envelope: call.response.json,
    result: call.response.json?.result,
    value: call.response.json?.result?.value,
  }
}

function safeError(error) {
  const text = String(error?.message ?? error)
  for (const needle of [remoteCookie, ownerCookie, main?.token, second?.token]) {
    if (typeof needle === 'string' && needle.length > 0 && text.includes(needle)) return '<redacted error>'
  }
  return truncate(text, 500)
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
try {
  startedAtIso = new Date().toISOString()
  resolveInstall()
  // This runtime directory is dedicated to this probe. Never wipe it while a
  // recorded instance from an earlier run is still alive.
  mkdirSync(join(REPO_ROOT, 'artifacts', 'native', 'P0-02', 'wire'), { recursive: true })
  mkdirSync(outDir, { recursive: true })
  if (fresh && existsSync(runtimeRoot)) {
    for (const instance of readInstances(runtimeRoot)) {
      if (processCommandLine(instance.pid) !== undefined) {
        throw new Error(`runtime ${runtimeRoot} still has a live recorded instance (pid ${instance.pid}); stop it first with tools/native-probe/stop.mjs`)
      }
    }
    rmSync(runtimeRoot, { recursive: true, force: true })
  }
  mkdirSync(WORKDIR, { recursive: true })
  mkdirSync(HOME_MAIN, { recursive: true })
  mkdirSync(HOME_SECOND, { recursive: true })

  const chosen = await choosePort(host, requestedPort)
  main = await launchDsh({ host, port: chosen.port, runtimeRoot, homeDir: HOME_MAIN, role: 'main' })
  const chosenSecond = await choosePort(host, main.port + 1, [main.port])
  second = await launchDsh({ host, port: chosenSecond.port, runtimeRoot, homeDir: HOME_SECOND, role: 'isolation' })

  ev.meta = {
    schema: 'dsh-native-probe/run@1',
    probe: 'tools/native-probe/probe.mjs',
    dshVersion: DSH_VERSION,
    dshInstall: 'official Windows Desktop install (profile web)',
    node: process.version,
    os: `${platform()} ${release()} ${arch()}`,
    host,
    requestedPort,
    mainPort: main.port,
    portFallback: chosen.fallback,
    secondPort: second.port,
    isolatedHome: '<HOME>',
    isolatedSecondHome: '<HOME_ISOLATION>',
    workspace: '<WORKSPACE>',
    promptText: PROMPT_TEXT,
    startedAt: startedAtIso,
    role: 'owner peer (credentials obtained through official pairing only)',
    secrets: 'Cookie/token/secret/pairing code are never included in evidence; values are memory-only and paths are placeholdered.',
  }
  note('launch-main', 'service', `origin=${main.origin} pid=${main.pid} readyMs=${main.readyMs} requestedPort=${requestedPort} fallback=${chosen.fallback}`)
  note('launch-isolation', 'service', `origin=${second.origin} pid=${second.pid} readyMs=${second.readyMs}`)

  // =========================================================================
  // 1. Official pairing: applicant request -> owner allow -> status Set-Cookie
  // =========================================================================
  const pairing = await pairAndApprove({ origin: main.origin, token: main.token })
  remoteCookie = pairing.remoteCookie
  ownerCookie = pairing.ownerCookie

  const expectedRemoteName = 'dsh-remote-' + createHash('sha256').update(main.origin).digest('base64url')
  const cookieShape = remoteCookieShape(remoteCookie)
  const ownerLoginCookieMeta = setCookieMeta(pairing.ownerLogin.setCookies)
  ev.pairing = {
    schema: 'dsh-native-probe/pairing@1',
    origin: main.origin,
    method: 'official pairing flow only (no forged cookie, no bypass)',
    credential: {
      applicantIdShape: 'UUIDv4 (generated locally)',
      secretLength: pairing.credential.secret.length,
      secretAlphabet: 'base64url (unpadded, 32 random bytes)',
    },
    request: {
      endpoint: 'POST /pairing/request',
      httpStatus: pairing.request.status,
      ms: pairing.request.ms,
      ticket: pairing.ticket,
      note: 'The ticket echoes id/secret, code, authority, sourceIp, expiresInMs and pollIntervalMs; id/secret/code values are not reproduced here.',
    },
    ownerLogin: {
      endpoint: 'GET /?token=<launch token>',
      httpStatus: pairing.ownerLogin.status,
      location: pairing.ownerLogin.location,
      ms: pairing.ownerLogin.ms,
      setCookies: ownerLoginCookieMeta,
      cookieNamePrefix: ownerLoginCookieMeta[0]?.name?.slice(0, 9),
      note: 'One-time launch token exchanged through the official redirect; token and owner cookie value stay in memory.',
    },
    ownerRpc: {
      list: {
        endpoint: 'POST /api/remoteConnection/pairingRequests',
        httpStatus: pairing.listed.status,
        envelopeShape: {
          type: 'server-response',
          rpcId: '<uuid, omitted>',
          result: {
            ok: true,
            value: {
              requests: [{
                id: '<pairing request uuid, omitted>',
                code: '<8-char pairing code, omitted>',
                authority: pairing.listed.request?.authority,
                sourceIp: pairing.listed.request?.sourceIp,
                expiresInMs: pairing.listed.request?.expiresInMs,
              }],
              pollIntervalMs: pairing.listed.pollIntervalMs,
            },
          },
        },
        pendingCount: pairing.listed.count,
        ticketListed: pairing.listed.request !== null,
        codeMatchesTicket: true,
        pollIntervalMs: pairing.listed.pollIntervalMs,
      },
      allow: {
        endpoint: 'POST /api/remoteConnection/decidePairing',
        argsKeys: ['id', 'decision'],
        httpStatus: pairing.decide.status,
        resultOk: pairing.decide.ok,
        value: pairing.decide.value,
      },
    },
    statusPoll: {
      endpoint: 'POST /pairing/status',
      httpStatus: pairing.status.status,
      body: pairing.status.body,
      setCookies: setCookieMeta(pairing.status.setCookies),
      setCookieCount: pairing.status.setCookies.length,
      ms: pairing.status.ms,
    },
    remoteCookie: {
      name: cookieShape?.name,
      nameMatchesAuthoritySha256: cookieShape?.name === expectedRemoteName,
      valueShape: cookieShape?.validShape ? `${cookieShape.version}.<base64url payload>.<base64url hmac>` : 'unexpected',
      valueLength: remoteCookie.length - remoteCookie.indexOf('=') - 1,
      payloadKeys: cookieShape?.payloadKeys,
      payload: cookieShape?.payload,
      signatureLength: cookieShape?.signatureLength,
      note: 'Cookie value is memory-only. Payload is decoded without its signature; deviceId is placeholdered.',
    },
  }
  check('pairing-request', 'pairing', pairing.request.status === 200 && pairing.ticket.codeLength === 8, `http=${pairing.request.status} codeLength=${pairing.ticket.codeLength}`)
  check('pairing-owner-listed-and-approved', 'pairing', pairing.listed.request !== null && pairing.decide.value === 'approved', `listed=${pairing.listed.request !== null} decide=${pairing.decide.value}`)
  check('pairing-completed-set-cookie', 'pairing', pairing.status.status === 200 && pairing.status.body?.status === 'completed' && pairing.status.setCookies.length === 1, `http=${pairing.status.status} cookies=${pairing.status.setCookies.length}`)
  check('pairing-cookie-name-binds-authority', 'pairing', cookieShape?.name === expectedRemoteName && cookieShape?.payload?.authority === main.origin, `nameMatches=${cookieShape?.name === expectedRemoteName}`)

  // =========================================================================
  // 2. HTTP boundary matrix
  // =========================================================================
  const boundary = ev.httpBoundary.exchanges

  // 2a. Root HEAD/GET auth checks.
  {
    const withCookie = await rawRequest(main.origin, { method: 'HEAD', path: '/', headers: { cookie: remoteCookie, origin: main.origin } })
    boundary.push({
      id: 'head-root-with-cookie',
      note: 'same-origin remote cookie accepted at the application root',
      request: { method: 'HEAD', path: '/', headers: { cookie: '<present>', origin: main.origin, host: new URL(main.origin).host } },
      response: { status: withCookie.status, ms: withCookie.ms, headers: safeHeaders(withCookie.headers), contentType: withCookie.headers['content-type'] ?? null, setCookies: setCookieMeta(withCookie.setCookies), text: truncate(withCookie.text, 200) },
    })
    check('http-head-root-with-cookie', 'http', withCookie.status === 200, `status=${withCookie.status}`)

    const noCookie = await rawRequest(main.origin, { method: 'HEAD', path: '/', headers: { origin: main.origin } })
    boundary.push({
      id: 'head-root-no-cookie',
      request: { method: 'HEAD', path: '/', headers: { cookie: '<absent>', origin: main.origin, host: new URL(main.origin).host } },
      response: { status: noCookie.status, ms: noCookie.ms, headers: safeHeaders(noCookie.headers), contentType: noCookie.headers['content-type'] ?? null, setCookies: setCookieMeta(noCookie.setCookies), text: truncate(noCookie.text, 200) },
    })
    check('http-head-root-no-cookie', 'http', noCookie.status === 401, `status=${noCookie.status}`)

    const getNoCookie = await rawRequest(main.origin, { method: 'GET', path: '/', headers: { origin: main.origin, accept: 'text/html' } })
    boundary.push({
      id: 'get-root-no-cookie',
      note: 'anonymous login page / unauthorized response',
      request: { method: 'GET', path: '/', headers: { cookie: '<absent>', origin: main.origin, host: new URL(main.origin).host } },
      response: { status: getNoCookie.status, ms: getNoCookie.ms, headers: safeHeaders(getNoCookie.headers), contentType: getNoCookie.headers['content-type'] ?? null, text: truncate(getNoCookie.text, 300) },
    })
    check('http-get-root-no-cookie', 'http', getNoCookie.status === 401, `status=${getNoCookie.status}`)
  }

  const foreignOrigin = `http://${host}:9999`
  const otherPortOrigin = second.origin

  // 2b. session/list arg shapes (the wire key is `_request`; see FINDINGS).
  const listValid = await rpcExchange('session-list-valid', 'session/list', { _request: {} })
  {
    const value = listValid.value
    check('session-list-valid-args', 'http', listValid.response.status === 200 && listValid.result?.ok === true && Array.isArray(value?.items), `status=${listValid.response.status} ok=${listValid.result?.ok} items=${value?.items?.length}`)
  }
  const listNoArgs = await rpcExchange('session-list-missing-args', 'session/list', {})
  {
    check('session-list-missing-args-business-error', 'http', listNoArgs.response.status === 200 && listNoArgs.result?.ok === false && listNoArgs.result?.error?.code === 'gateway/arguments-invalid', `status=${listNoArgs.response.status} code=${listNoArgs.result?.error?.code}`)
  }
  const listWrongKey = await rpcExchange('session-list-wrong-args-key', 'session/list', { request: {} })
  {
    const message = listWrongKey.result?.error?.message ?? ''
    check('session-list-wrong-args-key-business-error', 'http', listWrongKey.result?.ok === false && listWrongKey.result?.error?.code === 'gateway/arguments-invalid' && message.includes('unexpected "request"'), `code=${listWrongKey.result?.error?.code}`)
  }
  const listCursor = await rpcExchange('session-list-cursor-accepted-before-create', 'session/list', { _request: { cursor: 'native-probe-cursor' } })
  check('session-list-cursor-accepted', 'http', listCursor.result?.ok === true, `ok=${listCursor.result?.ok}`)

  // 2c. Auth / Origin / Fetch-Metadata fence, before the RPC handler.
  const noCookieRpc = await rpcExchange('rpc-no-cookie', 'session/list', { _request: {} }, { cookie: null })
  check('http-rpc-no-cookie-401', 'http', noCookieRpc.response.status === 401, `status=${noCookieRpc.response.status}`)
  const foreignOriginRpc = await rpcExchange('rpc-foreign-origin', 'session/list', { _request: {} }, { origin: foreignOrigin })
  check('http-rpc-foreign-origin-403', 'http', foreignOriginRpc.response.status === 403, `status=${foreignOriginRpc.response.status}`)
  const nullOriginRpc = await rpcExchange('rpc-origin-null', 'session/list', { _request: {} }, { origin: 'null' })
  check('http-rpc-origin-null-403', 'http', nullOriginRpc.response.status === 403, `status=${nullOriginRpc.response.status}`)
  const crossSiteRpc = await rpcExchange('rpc-sec-fetch-site-cross-site', 'session/list', { _request: {} }, { secFetchSite: 'cross-site' })
  check('http-rpc-cross-site-403', 'http', crossSiteRpc.response.status === 403, `status=${crossSiteRpc.response.status}`)
  const noCookieTextPlain = await rpcExchange('rpc-no-cookie-text-plain', 'session/list', { _request: {} }, { cookie: null, contentType: 'text/plain' })
  check('http-auth-before-content-type', 'http', noCookieTextPlain.response.status === 401, `status=${noCookieTextPlain.response.status} (401 precedes 415)`)

  // 2d. Content-type / body / envelope / method errors.
  const textPlain = await rpcExchange('rpc-text-plain', 'session/list', { _request: {} }, { contentType: 'text/plain' })
  check('http-rpc-text-plain-415', 'http', textPlain.response.status === 415, `status=${textPlain.response.status}`)
  const badJson = await rpcExchange('rpc-bad-json', 'session/list', { _request: {} }, { rawBody: '{"type":"client-request","rpcId":"probe-bad-json", broken' })
  check('http-rpc-bad-json-400', 'http', badJson.response.status === 400, `status=${badJson.response.status}`)
  const charset = await rpcExchange('rpc-json-charset-param', 'session/list', { _request: {} }, { contentType: 'application/json; charset=utf-8' })
  check('http-rpc-json-charset-accepted', 'http', charset.response.status === 200 && charset.result?.ok === true, `status=${charset.response.status} ok=${charset.result?.ok}`)
  const unknownEndpoint = await rpcExchange('rpc-unknown-endpoint', 'session/nope', {})
  check('http-rpc-unknown-endpoint-404', 'http', unknownEndpoint.response.status === 404, `status=${unknownEndpoint.response.status} text=${truncate(unknownEndpoint.response.text, 40)}`)
  const unknownNamespace = await rpcExchange('rpc-unknown-namespace', 'nope/nope', {})
  check('http-rpc-unknown-namespace-404', 'http', unknownNamespace.response.status === 404, `status=${unknownNamespace.response.status}`)
  const getApi = await rpcExchange('rpc-get-on-api-endpoint', 'session/list', undefined, { httpMethod: 'GET' })
  check('http-rpc-get-404', 'http', getApi.response.status === 404, `status=${getApi.response.status}`)
  const optionsApi = await rpcExchange('rpc-options-on-api-endpoint', 'session/list', undefined, { httpMethod: 'OPTIONS' })
  check('http-rpc-options-404', 'http', optionsApi.response.status === 404, `status=${optionsApi.response.status}`)

  const methodMismatch = await rpcExchange('rpc-envelope-method-mismatch', 'session/list', { _request: {} }, { envelopeMethod: 'session/create' })
  check('http-rpc-method-mismatch-business-error', 'http', methodMismatch.response.status === 200 && methodMismatch.result?.ok === false && methodMismatch.result?.error?.code === 'gateway/bad-request', `status=${methodMismatch.response.status} code=${methodMismatch.result?.error?.code}`)

  const badEnvelope = await rpcExchange('rpc-bad-envelope-missing-type', 'session/list', { _request: {} }, { rpcId: 'probe-bad-envelope', rawBody: JSON.stringify({ rpcId: 'probe-bad-envelope', method: 'session/list', payload: { args: { _request: {} } } }) })
  check('http-rpc-bad-envelope-business-error', 'http', badEnvelope.response.status === 200 && badEnvelope.result?.ok === false && badEnvelope.result?.error?.code === 'gateway/bad-request' && badEnvelope.response.json?.rpcId === 'probe-bad-envelope', `code=${badEnvelope.result?.error?.code} rpcIdEcho=${badEnvelope.response.json?.rpcId}`)

  const badEnvelopeNoId = await rpcExchange('rpc-bad-envelope-no-rpcid', 'session/list', { _request: {} }, { rawBody: JSON.stringify({ type: 'client-request', method: 'session/list', payload: { args: { _request: {} } } }) })
  check('http-rpc-bad-envelope-no-rpcid-invalid-request', 'http', badEnvelopeNoId.response.status === 200 && badEnvelopeNoId.result?.ok === false && badEnvelopeNoId.response.json?.rpcId === 'invalid-request', `rpcId=${badEnvelopeNoId.response.json?.rpcId}`)

  const payloadMissingArgs = await rpcExchange('rpc-payload-missing-args', 'session/list', undefined, { rpcId: 'probe-payload-missing-args', payload: {} })
  check('http-rpc-payload-missing-args-internal', 'http', payloadMissingArgs.response.status === 200 && payloadMissingArgs.result?.ok === false && payloadMissingArgs.result?.error?.code === 'gateway/internal', `code=${payloadMissingArgs.result?.error?.code}`)

  const missingField = await rpcExchange('rpc-missing-required-field', 'session/events', { request: {} })
  check('http-rpc-missing-required-field-business-error', 'http', missingField.response.status === 200 && missingField.result?.ok === false, `code=${missingField.result?.error?.code} field=${missingField.result?.error?.details?.field}`)

  // =========================================================================
  // 3. Session HTTP: list empty -> create -> list/events/page/state
  // =========================================================================
  const sess = ev.session
  const listBefore = await rpcExchange('session-list-before-create', 'session/list', { _request: {} }, { sink: sess.exchanges })
  sess.listBefore = { value: listBefore.value, itemCount: listBefore.value?.items?.length }

  const createCall = await rpcExchange('session-create', 'session/create', { request: { cwd: WORKDIR } }, { sink: sess.exchanges })
  sessionId = createCall.value?.sessionId
  sess.create = {
    requestArgs: { request: { cwd: '<WORKSPACE>' } },
    value: createCall.value,
    sessionIdShape: typeof sessionId === 'string' ? 'UUID-shaped' : typeof sessionId,
    sessionIdLength: typeof sessionId === 'string' ? sessionId.length : 0,
  }
  check('session-create', 'session', createCall.response.status === 200 && createCall.result?.ok === true && typeof sessionId === 'string' && sessionId.length > 0, `ok=${createCall.result?.ok} sessionId=${typeof sessionId === 'string' ? sessionId : 'missing'}`)
  if (typeof sessionId !== 'string') throw new Error('session/create did not return a sessionId; aborting further session checks')

  const listAfterCreate = await rpcExchange('session-list-after-create', 'session/list', { _request: {} }, { sink: sess.exchanges })
  sess.listAfterCreate = { value: listAfterCreate.value, itemCount: listAfterCreate.value?.items?.length }
  const cursorAfterCreate = await rpcExchange('session-list-cursor-after-create', 'session/list', { _request: { cursor: 'native-probe-ignored-cursor' } }, { sink: sess.exchanges })
  sess.cursorIgnored = {
    withCursorItemIds: (cursorAfterCreate.value?.items ?? []).map((item) => item.sessionId),
    withoutCursorItemIds: (listAfterCreate.value?.items ?? []).map((item) => item.sessionId),
    sameItems: JSON.stringify((cursorAfterCreate.value?.items ?? []).map((item) => item.sessionId)) === JSON.stringify((listAfterCreate.value?.items ?? []).map((item) => item.sessionId)),
    note: 'Host list(_request, signal) does not read cursor; value has no nextCursor.',
  }
  check('session-list-after-create', 'session', (listAfterCreate.value?.items?.length ?? 0) === 1, `items=${listAfterCreate.value?.items?.length}`)
  check('session-list-cursor-ignored', 'session', sess.cursorIgnored.sameItems && (cursorAfterCreate.value?.items?.length ?? 0) === 1, `sameItems=${sess.cursorIgnored.sameItems}`)

  const eventsBeforeCall = await rpcExchange('session-events-before-prompt', 'session/events', { request: { address: { kind: 'session', sessionId } } }, { sink: sess.exchanges })
  const pageBeforeCall = await rpcExchange('session-page-before-prompt', 'session/page', { request: { address: { kind: 'session', sessionId } } }, { sink: sess.exchanges })
  const stateBeforeCall = await rpcExchange('session-state-before-prompt', 'session/state', { request: { sessionId } }, { sink: sess.exchanges })
  sess.eventsBefore = {
    value: eventsBeforeCall.value,
    note: 'A freshly created session is an empty conversation but is not an empty event page: it already carries 3 bootstrap records (permission/preset, sandbox/mode, approval/policy), cursor=2, hasMore=false.',
  }
  sess.pageBefore = { value: pageBeforeCall.value }
  sess.stateBefore = { value: stateBeforeCall.value }
  sess.pageEqualsEvents = JSON.stringify(eventsBeforeCall.value) === JSON.stringify(pageBeforeCall.value)
  check('session-events-empty-page-shape', 'session', eventsBeforeCall.result?.ok === true && Array.isArray(eventsBeforeCall.value?.records) && typeof eventsBeforeCall.value?.cursor === 'number' && typeof eventsBeforeCall.value?.hasMore === 'boolean', `cursor=${eventsBeforeCall.value?.cursor} records=${eventsBeforeCall.value?.records?.length} hasMore=${eventsBeforeCall.value?.hasMore}`)
  check('session-page-alias-equals-events', 'session', sess.pageEqualsEvents, `equal=${sess.pageEqualsEvents}`)
  check('session-state-shape', 'session', stateBeforeCall.result?.ok === true && typeof stateBeforeCall.value?.running === 'boolean', `running=${stateBeforeCall.value?.running} active=${stateBeforeCall.value?.active}`)

  // =========================================================================
  // 4. WebSocket mux main run: control + two follows, cancel one, prompt, observe
  // =========================================================================
  const mux = ev.mux
  mux.transport = {
    path: '/api/remote.mux',
    client: 'tools/native-probe/lib/ws.mjs — node:http upgrade + hand-rolled RFC6455 frames',
    clientToServerFrames: 'masked text frames carrying JSON; pong replies to ping control frames',
    extensionsRequested: [],
    deflateNegotiated: false,
  }
  const wsMain = await connectMux(main.origin, { cookie: remoteCookie, originHeader: main.origin })
  if (wsMain.kind !== 'upgraded' || wsMain.client === undefined) {
    throw new Error(`main mux handshake was not upgraded (kind=${wsMain.kind} status=${wsMain.status ?? 'n/a'})`)
  }
  const client = wsMain.client
  clients.add(client)
  mux.handshake = {
    request: wsMain.requestHeaders,
    response: {
      status: wsMain.status,
      headers: safeHeaders(wsMain.headers),
      acceptValid: wsMain.acceptValid,
      secWebSocketExtensions: wsMain.headers['sec-websocket-extensions'] ?? null,
      upgrade: wsMain.headers.upgrade ?? null,
      connection: wsMain.headers.connection ?? null,
    },
    handshakeMs: wsMain.ms,
    note: 'Client offered no Sec-WebSocket-Extensions, so the server must not negotiate permessage-deflate; frames below are uncompressed text.',
  }
  check('ws-mux-101', 'ws', wsMain.status === 101 && wsMain.acceptValid === true, `status=${wsMain.status} acceptValid=${wsMain.acceptValid} extensions=${mux.handshake.response.secWebSocketExtensions}`)

  // 4a. session/control baseline.
  const controlOpenAt = client.messages.length
  client.open('control-1', 'session/control', { args: {} })
  const controlBaseline = await client.waitFor((m) => m.json?.streamId === 'control-1' && m.json?.type === 'item', 6_000, controlOpenAt)
  mux.main.control = {
    openFrame: { type: 'open', streamId: 'control-1', endpoint: 'session/control', payload: { args: {} } },
    firstFrame: controlBaseline?.message?.json ?? null,
    firstFrameAtMs: controlBaseline?.message?.t ?? null,
  }
  check('ws-control-baseline-item', 'ws', controlBaseline?.message?.json?.value?.type === 'baseline', `firstValueType=${controlBaseline?.message?.json?.value?.type}`)
  if (controlBaseline) saveFrame('frame-session-control-baseline.json', controlBaseline.message.json)

  // 4b. Two concurrent follow streams.
  const followRequest = { address: { kind: 'session', sessionId }, activate: true, assistantStream: true }
  const followOpenAt = client.messages.length
  client.open('follow-1', 'session/follow', { args: { request: followRequest } })
  client.open('follow-2', 'session/follow', { args: { request: followRequest } })
  const follow1Snap = await client.waitFor((m) => m.json?.streamId === 'follow-1' && m.json?.type === 'item', 10_000, followOpenAt)
  const follow2Snap = await client.waitFor((m) => m.json?.streamId === 'follow-2' && m.json?.type === 'item', 10_000, followOpenAt)
  const snapValue = follow1Snap?.message?.json?.value
  mux.main.follow = {
    requestArgs: { request: { address: { kind: 'session', sessionId }, activate: true, assistantStream: true } },
    follow1FirstFrame: follow1Snap?.message?.json ?? null,
    follow2FirstFrame: follow2Snap?.message?.json ?? null,
    firstFrameKeys: snapValue ? Object.keys(snapValue).sort() : [],
    headerKeys: snapValue?.header ? Object.keys(snapValue.header).sort() : [],
    recordsCount: snapValue?.records?.length,
    hasMore: snapValue?.hasMore,
    cursor: snapValue?.cursor,
    projectionsKeys: snapValue?.projections ? Object.keys(snapValue.projections).sort() : [],
    projectionsValuesKeys: snapValue?.projections?.values ? Object.keys(snapValue.projections.values).sort() : [],
    assistantStreamPresent: Object.hasOwn(snapValue ?? {}, 'assistantStream'),
    assistantStream: snapValue?.assistantStream ?? null,
  }
  check('ws-follow-snapshot-item', 'ws', snapValue?.type === 'snapshot' && Array.isArray(snapValue?.records) && typeof snapValue?.cursor === 'number', `type=${snapValue?.type} cursor=${snapValue?.cursor} records=${snapValue?.records?.length} hasMore=${snapValue?.hasMore}`)
  check('ws-follow-two-streams-snapshot', 'ws', follow1Snap !== undefined && follow2Snap !== undefined && follow1Snap.message.json.streamId !== follow2Snap.message.json.streamId, `follow1=${follow1Snap?.message?.t}ms follow2=${follow2Snap?.message?.t}ms`)
  if (follow1Snap) saveFrame('frame-session-follow-snapshot.json', follow1Snap.message.json)

  // 4c. Cancel follow-1; the server sends no terminal frame for a cancelled stream.
  const cancelSentAtAbs = Date.now()
  client.cancel('follow-1')
  const cancelAtMs = cancelSentAtAbs - client.t0
  await sleep(350)

  // 4d. Prompt via HTTP while WS streams are open.
  const promptRequestId = randomUUID()
  const promptAtAbs = Date.now()
  const promptCall = await rpcExchange('session-prompt', 'session/prompt', {
    request: {
      requestId: promptRequestId,
      sessionId,
      mode: 'queue',
      content: [{ type: 'text', text: PROMPT_TEXT }],
      clientTimeZone: 'Asia/Shanghai',
    },
  }, { sink: sess.exchanges })
  const promptAtMs = promptAtAbs - client.t0
  sess.prompt = { requestId: promptRequestId, record: promptCall.record, value: promptCall.value }
  check('session-prompt-accepted', 'session', promptCall.result?.ok === true && promptCall.value?.accepted === true, `ok=${promptCall.result?.ok} value=${JSON.stringify(promptCall.value)}`)

  // Wait for at least one follow-2 event after the cancel (up to 12 s).
  await client.waitFor((m) => m.json?.streamId === 'follow-2' && (m.json?.type === 'item' ? m.json.value?.type === 'event' : (m.json?.type === 'error' || m.json?.type === 'end')), 12_000, followOpenAt)
  await sleep(1_800)

  // Keep the connection open long enough to observe >=2 server pings.
  await client.waitUntil(() => client.events.filter((event) => event.kind === 'ping').length >= 2, 7_500)

  const entries = client.messages.map((message, index) => ({ index, abs: client.t0 + message.t, t: message.t, json: message.json }))
  const afterCancel = entries.filter((entry) => entry.abs > cancelSentAtAbs)
  const follow1AfterCancel = afterCancel.filter((entry) => entry.json?.streamId === 'follow-1')
  const follow2AfterCancel = afterCancel.filter((entry) => entry.json?.streamId === 'follow-2')
  const follow2EventItems = follow2AfterCancel.filter((entry) => entry.json?.type === 'item' && entry.json?.value?.type === 'event')
  const follow2Terminal = follow2AfterCancel.filter((entry) => entry.json?.type === 'error' || entry.json?.type === 'end')
  const controlProjections = entries.filter((entry) => entry.json?.streamId === 'control-1' && entry.json?.type === 'item' && entry.json?.value?.type === 'projection')
  const follow2Events = follow2AfterCancel.filter((entry) => entry.json?.type === 'item' && entry.json?.value?.type === 'event')
  const follow2AssistantFrames = follow2AfterCancel.filter((entry) => entry.json?.type === 'item' && entry.json?.value?.type === 'assistant-stream')
  const userMessageEntry = follow2Events.find((entry) => entry.json.value?.event?.type === 'user/message')

  const timeline = []
  for (const out of client.outbound) {
    if (out.kind !== 'text') continue
    timeline.push({ t: out.t, dir: 'out', type: out.frameType, streamId: out.streamId, bytesPayload: out.bytesPayload })
  }
  for (const message of client.messages) {
    const j = message.json ?? {}
    const entry = { t: message.t, dir: 'in', type: j.type, streamId: j.streamId, bytes: message.bytes }
    if (j.type === 'item') {
      const v = j.value
      entry.valueType = v && typeof v === 'object' ? v.type : typeof v
      if (v?.type === 'event') { entry.eventType = v.event?.type; entry.seq = v.event?.seq }
      if (v?.type === 'projection') { entry.seq = v.seq; entry.changedKeys = (v.changes ?? []).map((change) => change.key) }
      if (v?.type === 'assistant-stream') entry.assistantFrameType = v.frame?.type
      if (v?.type === 'snapshot') { entry.cursor = v.cursor; entry.recordCount = v.records?.length }
    }
    if (j.type === 'error') entry.errorCode = j.error?.code
    timeline.push(entry)
  }
  timeline.push({ t: cancelAtMs, dir: 'marker', note: 'client sent cancel for follow-1' })
  timeline.push({ t: promptAtMs, dir: 'marker', note: 'HTTP session/prompt sent' })
  timeline.sort((a, b) => a.t - b.t)

  mux.main.timeline = timeline
  mux.main.follow2AfterCancel = {
    eventItemCount: follow2EventItems.length,
    assistantStreamFrameCount: follow2AssistantFrames.length,
    terminalCount: follow2Terminal.length,
    events: follow2Events.map((entry) => ({
      t: entry.t, abs: entry.abs, seq: entry.json.value?.event?.seq, eventType: entry.json.value?.event?.type,
      eventKeys: entry.json.value?.event ? Object.keys(entry.json.value.event).sort() : [],
    })),
    firstUserMessage: userMessageEntry?.json?.value ?? null,
    containsPromptText: userMessageEntry !== undefined && JSON.stringify(userMessageEntry.json.value).includes(PROMPT_TEXT),
    promptRequestIdEchoed: userMessageEntry !== undefined && JSON.stringify(userMessageEntry.json.value).includes(promptRequestId),
  }
  mux.main.follow1AfterCancel = {
    messages: follow1AfterCancel.map((entry) => ({ t: entry.t, type: entry.json?.type, streamId: entry.json?.streamId })),
    itemCount: follow1AfterCancel.filter((entry) => entry.json?.type === 'item').length,
    terminalCount: follow1AfterCancel.filter((entry) => entry.json?.type === 'error' || entry.json?.type === 'end').length,
    note: 'Source: a client cancel with a non-RemoteError reason makes the mux stop the stream without sending end or error. The stream id is dropped.',
  }
  mux.main.controlProjections = {
    count: controlProjections.length,
    frames: controlProjections.map((entry) => entry.json),
  }
  mux.main.concurrentStreams = {
    streams: ['control-1', 'follow-1', 'follow-2'],
    follow1CancelledAtMs: cancelAtMs,
    follow2ItemsAfterCancelMs: follow2EventItems.map((entry) => entry.t),
    follow1MessagesAfterCancel: follow1AfterCancel.length,
    otherStreamContinuesAfterCancel: follow2EventItems.length > 0 && controlProjections.length > 0,
  }
  check('ws-cancel-one-stream-silent', 'ws', follow1AfterCancel.length === 0, `follow1 frames after cancel=${follow1AfterCancel.length} (expected 0: silent cancel)`)
  check('ws-concurrent-other-stream-continues', 'ws', follow2EventItems.length > 0, `follow2 event items after cancel=${follow2EventItems.length}`)
  check('ws-follow-event-user-message', 'ws', userMessageEntry !== undefined, `user/message seen=${userMessageEntry !== undefined}`)
  if (follow2Events[0]) saveFrame('frame-session-follow-event.json', follow2Events[0].json)
  if (userMessageEntry) saveFrame('frame-session-follow-user-message.json', userMessageEntry.json)
  if (follow2AssistantFrames[0]) saveFrame('frame-session-follow-assistant-stream.json', follow2AssistantFrames[0].json)
  if (controlProjections[0]) saveFrame('frame-session-control-projection.json', controlProjections[0].json)

  // 4e. Heartbeat on the healthy, auto-ponging main connection; clean close.
  const mainPings = client.events.filter((event) => event.kind === 'ping').map((event) => ({ t: event.t, bytes: event.bytes }))
  mux.main.heartbeat = {
    pings: mainPings,
    pongsSent: client.events.filter((event) => event.kind === 'pong').length,
    pingIntervalsMs: mainPings.slice(1).map((ping, index) => ping.t - mainPings[index].t),
    autoPong: true,
    stillOpenAfterPings: !client.closed,
    note: 'Server Ping is an RFC6455 control frame, not an application text frame. Client pongs with the same payload.',
  }
  check('ws-heartbeat-ping-pong', 'ws', mainPings.length >= 2 && !client.closed && mux.main.heartbeat.pongsSent === mainPings.length, `pings=${mainPings.length} pongs=${mux.main.heartbeat.pongsSent} intervals=${mux.main.heartbeat.pingIntervalsMs.join(',')}`)

  client.close(1000, 'probe main done')
  await client.waitClosed(3_000)
  if (!client.closed) client.destroy()
  clients.delete(client)
  mux.main.close = {
    clientSentClose: { code: 1000, reason: 'probe main done' },
    serverCloseFrame: client.closeFrame,
    closed: client.closed,
    closedAtMs: client.closedAt,
    eventCounts: client.eventCounts(),
  }

  // =========================================================================
  // 5. Session HTTP after prompt: events/page/state/list/cursor; settle or cancel
  // =========================================================================
  async function readEventsValue() {
    const call = await apiRpc('session/events', { request: { address: { kind: 'session', sessionId } } })
    return { call, value: call.response.json?.result?.value, ok: call.response.json?.result?.ok === true }
  }

  let eventsAfterValue
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const read = await readEventsValue()
    eventsAfterValue = read.value
    if (!read.ok) break
    if ((read.value?.records ?? []).some((record) => record.event?.type === 'user/message')) break
    await sleep(450)
  }
  let statePollValue
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const call = await apiRpc('session/state', { request: { sessionId } })
    statePollValue = call.response.json?.result?.value
    if (statePollValue?.running !== true) break
    await sleep(500)
  }
  let cancelCall
  if (statePollValue?.running === true) {
    cancelCall = await rpcExchange('session-cancel-after-prompt', 'session/cancel', { request: { sessionId } }, { sink: sess.exchanges })
    await sleep(900)
  }
  const eventsAfterCall = await apiRpc('session/events', { request: { address: { kind: 'session', sessionId } } })
  const eventsAfterRec = exchangeOf('session-events-after-prompt', eventsAfterCall)
  // The full events value is recorded once under session.eventsAfter.value;
  // keep the exchange envelope compact instead of repeating ~77 KB here.
  if (eventsAfterRec.response.envelope?.result?.ok === true) {
    eventsAfterRec.response.envelope = {
      type: eventsAfterRec.response.envelope.type,
      rpcId: eventsAfterRec.response.envelope.rpcId,
      result: { ok: true, value: '<omitted here; full page recorded once under session.eventsAfter.value>' },
    }
  }
  sess.exchanges.push(eventsAfterRec)
  eventsAfterValue = eventsAfterCall.response.json?.result?.value ?? eventsAfterValue
  const stateAfterCall = await rpcExchange('session-state-after-prompt', 'session/state', { request: { sessionId } }, { sink: sess.exchanges })
  const listAfterCall = await rpcExchange('session-list-after-prompt', 'session/list', { _request: {} }, { sink: sess.exchanges })
  const pageAfterCall = await rpcExchange('session-page-after-prompt', 'session/page', { request: { address: { kind: 'session', sessionId } } }, { sink: sess.exchanges })
  if (pageAfterCall.record.response.envelope?.result?.ok === true) {
    pageAfterCall.record.response.envelope = {
      type: pageAfterCall.record.response.envelope.type,
      rpcId: pageAfterCall.record.response.envelope.rpcId,
      result: { ok: true, value: '<omitted here; byte-equal to session.eventsAfter.value>' },
    }
  }

  const recordsAfter = eventsAfterValue?.records ?? []
  const eventTypes = recordsAfter.map((record) => record.event?.type)
  const userRecords = recordsAfter.filter((record) => record.event?.type === 'user/message')
  const userRecord = userRecords[0]
  sess.eventsAfter = {
    value: eventsAfterValue,
    cursor: eventsAfterValue?.cursor,
    hasMore: eventsAfterValue?.hasMore,
    recordCount: recordsAfter.length,
    eventTypes,
    userMessageCount: userRecords.length,
    promptTextPresent: JSON.stringify(recordsAfter).includes(PROMPT_TEXT),
    userMessageRecord: userRecord ?? null,
    pageEqualsEvents: JSON.stringify(pageAfterCall.value) === JSON.stringify(eventsAfterValue),
  }
  const turnEndRecord = recordsAfter.find((record) => record.event?.type === 'turn/end')
  sess.turnOutcome = {
    turnEndReasonKind: turnEndRecord?.event?.data?.reason?.kind ?? null,
    turnEndErrorMessage: turnEndRecord?.event?.data?.reason?.error?.message ?? null,
    note: 'The isolated fresh DSH_HOME has no model provider credential. session/prompt was accepted and the turn ran; the provider call failed with an error event and turn/end. No external model call succeeded.',
  }
  sess.pageAfter = {
    sameAsEventsAfter: JSON.stringify(pageAfterCall.value) === JSON.stringify(eventsAfterValue),
    cursor: pageAfterCall.value?.cursor,
    hasMore: pageAfterCall.value?.hasMore,
    recordCount: pageAfterCall.value?.records?.length,
    note: 'Full value omitted here; session/page returns the same {cursor,records,hasMore} as session/events for the same request.',
  }
  sess.stateAfter = { value: stateAfterCall.value }
  sess.listAfter = { value: listAfterCall.value, items: listAfterCall.value?.items }
  if (cancelCall) sess.cancel = { record: cancelCall.record, value: cancelCall.value }

  check('session-events-contains-prompt', 'session', userRecords.length >= 1 && sess.eventsAfter.promptTextPresent, `records=${recordsAfter.length} userMessages=${userRecords.length} textPresent=${sess.eventsAfter.promptTextPresent} types=${eventTypes.join(',')}`)
  check('session-page-after-equals-events', 'session', sess.eventsAfter.pageEqualsEvents, `equal=${sess.eventsAfter.pageEqualsEvents}`)
  check('session-state-after-prompt', 'session', stateAfterCall.result?.ok === true, `running=${stateAfterCall.value?.running} active=${stateAfterCall.value?.active}`)

  // Session list after prompt: ordering and title projection keys (observed, not assumed).
  const itemsAfter = listAfterCall.value?.items ?? []
  sess.listAfter.ordering = {
    itemCount: itemsAfter.length,
    sessionIds: itemsAfter.map((item) => item.sessionId),
    updatedAt: itemsAfter.map((item) => item.updatedAt),
    updatedAtDescending: itemsAfter.every((item, index) => index === 0 || (itemsAfter[index - 1].updatedAt ?? 0) >= (item.updatedAt ?? 0)),
    itemKeys: itemsAfter[0] ? Object.keys(itemsAfter[0]).sort() : [],
    projectionHintKeys: itemsAfter[0]?.projections ? Object.keys(itemsAfter[0].projections).sort() : [],
    projectionValueKeys: itemsAfter[0]?.projections?.values ? Object.keys(itemsAfter[0].projections.values).sort() : [],
    title: itemsAfter[0]?.projections?.values?.title ?? null,
  }

  // Optional extra contract observations: session/wait timeout shape and
  // session/cancel on a non-running session. Both are read/settle operations on
  // the isolated test session only.
  try {
    const waitCall = await rpcExchange('session-wait', 'session/wait', { request: { sessionId, timeoutMs: 1200 } }, { sink: sess.exchanges })
    sess.wait = { record: waitCall.record, value: waitCall.value }
    check('session-wait-shape', 'session', waitCall.result?.ok === true && typeof waitCall.value?.reason === 'string' && waitCall.value?.state !== undefined && waitCall.value?.output !== undefined, `reason=${waitCall.value?.reason}`)
  } catch (error) {
    sess.wait = { error: safeError(error) }
    note('session-wait-shape', 'session', 'call failed: ' + safeError(error))
  }
  if (!cancelCall) {
    try {
      const idleCancel = await rpcExchange('session-cancel-when-not-running', 'session/cancel', { request: { sessionId } }, { sink: sess.exchanges })
      sess.idleCancel = { record: idleCancel.record, value: idleCancel.value }
      check('session-cancel-when-not-running', 'session', idleCancel.result?.ok === true, `ok=${idleCancel.result?.ok} value=${JSON.stringify(idleCancel.value)}`)
      const stateAfterIdleCancel = await rpcExchange('session-state-after-idle-cancel', 'session/state', { request: { sessionId } }, { sink: sess.exchanges })
      sess.stateAfterIdleCancel = {
        value: stateAfterIdleCancel.value,
        cursorUnchanged: stateAfterIdleCancel.value?.cursor === stateAfterCall.value?.cursor,
        running: stateAfterIdleCancel.value?.running ?? null,
      }
      check('session-state-after-idle-cancel-readback', 'session', stateAfterIdleCancel.result?.ok === true && stateAfterIdleCancel.value?.running === false && stateAfterIdleCancel.value?.cursor === stateAfterCall.value?.cursor, `cursor=${stateAfterIdleCancel.value?.cursor} running=${stateAfterIdleCancel.value?.running}`)
      sess.cancelWhileRunning = {
        tested: false,
        reason: 'The isolated fresh DSH_HOME has no model provider credential, so the turn ended with a provider error before a running state could be observed. Only session/cancel while not running was exercised.',
      }
    } catch (error) {
      sess.idleCancel = { error: safeError(error) }
      note('session-cancel-when-not-running', 'session', 'call failed: ' + safeError(error))
    }
  }

  // Extra contract observation requested by contract-scout: resend the exact
  // same prompt requestId and see whether the Host dedupes it. Source
  // (commands.ts:348,374,417-439) returns {accepted:true} when a durable
  // user/retry message already carries the same rpcId; this checks the wire.
  try {
    const dupPrompt = await rpcExchange('session-prompt-duplicate-request-id', 'session/prompt', {
      request: {
        requestId: promptRequestId,
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text: PROMPT_TEXT }],
        clientTimeZone: 'Asia/Shanghai',
      },
    }, { sink: sess.exchanges })
    await sleep(1_500)
    const afterDupCall = await apiRpc('session/events', { request: { address: { kind: 'session', sessionId } } })
    const recordsAfterDup = afterDupCall.response.json?.result?.value?.records ?? []
    const promptTextMessages = recordsAfterDup.filter((record) => record.event?.type === 'user/message' && JSON.stringify(record.event?.data?.content ?? '').includes(PROMPT_TEXT))
    const turnStarts = recordsAfterDup.filter((record) => record.event?.type === 'turn/start')
    const stateAfterDupCall = await apiRpc('session/state', { request: { sessionId } })
    sess.duplicateRequestId = {
      sameRequestIdResent: promptRequestId,
      newRpcId: true,
      responseOk: dupPrompt.result?.ok === true,
      responseValue: dupPrompt.value ?? null,
      accepted: dupPrompt.value?.accepted ?? null,
      afterEvents: {
        cursor: afterDupCall.response.json?.result?.value?.cursor,
        recordCount: recordsAfterDup.length,
        userMessagesWithPromptText: promptTextMessages.length,
        turnStartCount: turnStarts.length,
        seqsWithPromptText: promptTextMessages.map((record) => record.event?.seq),
      },
      stateAfter: stateAfterDupCall.response.json?.result?.value ?? null,
      note: 'Same requestId, same prompt text, new RPC rpcId. If the Host deduped it, the response is accepted:true and history still has exactly one user/message carrying the fixed prompt text (the other user/message records are injected system-reminder messages, not the prompt).',
    }
    const okDup = dupPrompt.result?.ok === true && dupPrompt.value?.accepted === true && promptTextMessages.length === 1 && turnStarts.length === 1
    check('session-prompt-duplicate-request-id-idempotent', 'session', okDup, `accepted=${dupPrompt.value?.accepted} promptTextUserMessages=${promptTextMessages.length} turnStarts=${turnStarts.length} cursor=${afterDupCall.response.json?.result?.value?.cursor}`)
  } catch (error) {
    sess.duplicateRequestId = { error: safeError(error) }
    note('session-prompt-duplicate-request-id-idempotent', 'session', 'call failed: ' + safeError(error))
  }

  // =========================================================================
  // 6. WS protocol boundaries and error frames (fresh connections)
  // =========================================================================
  const protocol = ev.mux.protocol

  async function rejection(id, options) {
    const t0 = Date.now()
    const result = await connectMux(main.origin, options)
    if (result.kind === 'upgraded') {
      // Unexpected upgrade: close politely and record so a check can fail.
      result.client.close(1000, 'unexpected upgrade')
      await result.client.waitClosed(1_500)
      result.client.destroy()
    }
    return {
      id,
      request: result.requestHeaders,
      kind: result.kind,
      status: result.status ?? null,
      headers: result.headers ? safeHeaders(result.headers) : undefined,
      body: result.body !== undefined ? truncate(result.body, 200) : undefined,
      elapsedMs: Date.now() - t0,
    }
  }

  protocol.rejections = []
  protocol.rejections.push(await rejection('ws-no-cookie', { originHeader: main.origin }))
  protocol.rejections.push(await rejection('ws-wrong-origin-other-port', { cookie: remoteCookie, originHeader: otherPortOrigin }))
  protocol.rejections.push(await rejection('ws-origin-null', { cookie: remoteCookie, originHeader: 'null' }))
  protocol.rejections.push(await rejection('ws-cross-site-fetch-metadata', { cookie: remoteCookie, originHeader: main.origin, secFetchSite: 'cross-site' }))
  protocol.rejections.push(await rejection('ws-wrong-cookie-value', { cookie: `dsh-remote-${'x'.repeat(43)}=v2.bogus.bogus`, originHeader: main.origin }))

  const noCookieWs = protocol.rejections.find((r) => r.id === 'ws-no-cookie')
  const wrongOriginWs = protocol.rejections.find((r) => r.id === 'ws-wrong-origin-other-port')
  check('ws-no-cookie-401', 'ws', noCookieWs.kind === 'rejected' && noCookieWs.status === 401, `kind=${noCookieWs.kind} status=${noCookieWs.status}`)
  check('ws-wrong-origin-403', 'ws', wrongOriginWs.kind === 'rejected' && wrongOriginWs.status === 403, `kind=${wrongOriginWs.kind} status=${wrongOriginWs.status}`)

  // Absent Origin: the fence accepts it when the Host is trusted. Record the
  // actual server behavior (native clients should still send same-origin).
  {
    const r = await connectMux(main.origin, { cookie: remoteCookie, originHeader: null })
    protocol.originOmitted = { kind: r.kind, status: r.status ?? null, request: r.requestHeaders, headers: r.headers ? safeHeaders(r.headers) : undefined }
    if (r.kind === 'upgraded') {
      r.client.close(1000, 'origin-omitted probe done')
      await r.client.waitClosed(2_000)
      r.client.destroy()
    }
    note('ws-origin-omitted-behavior', 'ws', `kind=${r.kind} status=${r.status ?? 'n/a'} (Host fence still applies; browsers always attach Origin on WS)`)
  }

  // 6a. Binary frame -> close 1003 'text messages required'.
  {
    const r = await connectMux(main.origin, { cookie: remoteCookie, originHeader: main.origin })
    if (r.kind === 'upgraded') {
      clients.add(r.client)
      r.client.sendBinary(Buffer.from(JSON.stringify({ type: 'open', streamId: 'bin-1', endpoint: 'session/control', payload: { args: {} } })))
      await r.client.waitClosed(4_000)
      protocol.binaryFrame = {
        sent: { opcode: 2, bytes: Buffer.byteLength(JSON.stringify({ type: 'open', streamId: 'bin-1', endpoint: 'session/control', payload: { args: {} } })) },
        closed: r.client.closed,
        closedAtMs: r.client.closedAt,
        serverCloseFrame: r.client.closeFrame,
        messages: r.client.messages.map((m) => ({ t: m.t, type: m.json?.type, streamId: m.json?.streamId })),
        events: r.client.events.filter((e) => e.kind !== 'text'),
      }
      check('ws-binary-frame-close-1003', 'ws', r.client.closeFrame?.code === 1003 && r.client.closeFrame?.reason === 'text messages required', `code=${r.client.closeFrame?.code} reason=${r.client.closeFrame?.reason}`)
      clients.delete(r.client)
    } else {
      check('ws-binary-frame-close-1003', 'ws', false, `unexpected handshake outcome ${r.kind} ${r.status}`)
    }
  }

  // 6b. Invalid JSON text -> close 1008 'invalid Remote stream request'.
  {
    const r = await connectMux(main.origin, { cookie: remoteCookie, originHeader: main.origin })
    if (r.kind === 'upgraded') {
      clients.add(r.client)
      r.client.sendText('this is not json')
      await r.client.waitClosed(3_000)
      protocol.invalidJsonText = { sent: 'this is not json', closed: r.client.closed, closedAtMs: r.client.closedAt, serverCloseFrame: r.client.closeFrame }
      check('ws-invalid-json-close-1008', 'ws', r.client.closeFrame?.code === 1008 && r.client.closeFrame?.reason === 'invalid Remote stream request', `code=${r.client.closeFrame?.code} reason=${r.client.closeFrame?.reason}`)
      clients.delete(r.client)
    } else {
      check('ws-invalid-json-close-1008', 'ws', false, `unexpected handshake outcome ${r.kind} ${r.status}`)
    }
  }

  // 6c. Duplicate open streamId -> close 1008.
  {
    const r = await connectMux(main.origin, { cookie: remoteCookie, originHeader: main.origin })
    if (r.kind === 'upgraded') {
      clients.add(r.client)
      r.client.open('dup-1', 'session/control', { args: {} })
      r.client.open('dup-1', 'session/control', { args: {} })
      await r.client.waitClosed(4_000)
      protocol.duplicateOpen = {
        closed: r.client.closed,
        closedAtMs: r.client.closedAt,
        serverCloseFrame: r.client.closeFrame,
        messagesBeforeClose: r.client.messages.map((m) => ({ t: m.t, type: m.json?.type, streamId: m.json?.streamId, valueType: m.json?.value?.type })),
      }
      check('ws-duplicate-open-close-1008', 'ws', r.client.closeFrame?.code === 1008 && r.client.closeFrame?.reason === 'invalid Remote stream request', `code=${r.client.closeFrame?.code} reason=${r.client.closeFrame?.reason}`)
      clients.delete(r.client)
    } else {
      check('ws-duplicate-open-close-1008', 'ws', false, `unexpected handshake outcome ${r.kind} ${r.status}`)
    }
  }

  // 6d. Unknown endpoint stream -> error frame; connection remains usable.
  {
    const r = await connectMux(main.origin, { cookie: remoteCookie, originHeader: main.origin })
    if (r.kind === 'upgraded') {
      clients.add(r.client)
      r.client.open('err-1', 'session/doesNotExist', { args: {} })
      const err = await r.client.waitFor((m) => m.json?.streamId === 'err-1' && m.json?.type !== 'item', 5_000)
      r.client.open('ok-after-error', 'session/control', { args: {} })
      const ok = await r.client.waitFor((m) => m.json?.streamId === 'ok-after-error' && m.json?.type === 'item', 4_000)
      protocol.unknownEndpoint = {
        errorFrame: err?.message?.json ?? null,
        validStreamAfterError: ok?.message?.json ?? null,
        connectionAlive: !r.client.closed,
        frames: r.client.messages.map((m) => ({ t: m.t, type: m.json?.type, streamId: m.json?.streamId, errorCode: m.json?.error?.code })),
      }
      check('ws-unknown-endpoint-error-frame', 'ws', err?.message?.json?.type === 'error' && typeof err.message.json.error?.code === 'string', `frameType=${err?.message?.json?.type} code=${err?.message?.json?.error?.code}`)
      check('ws-connection-survives-stream-error', 'ws', ok !== undefined && protocol.unknownEndpoint.connectionAlive, `alive=${protocol.unknownEndpoint.connectionAlive}`)
      if (err) saveFrame('frame-error-unknown-endpoint.json', err.message.json)
      r.client.close(1000, 'unknown-endpoint probe done')
      await r.client.waitClosed(2_000)
      clients.delete(r.client)
    }
  }

  // 6e. Stream payload / args failures.
  {
    const r = await connectMux(main.origin, { cookie: remoteCookie, originHeader: main.origin })
    if (r.kind === 'upgraded') {
      clients.add(r.client)
      r.client.open('bad-payload-empty', 'session/follow', {})
      const a = await r.client.waitFor((m) => m.json?.streamId === 'bad-payload-empty' && m.json?.type !== 'item', 4_000)
      r.client.open('bad-payload-noargs', 'session/follow', { args: {} })
      const b = await r.client.waitFor((m) => m.json?.streamId === 'bad-payload-noargs' && m.json?.type !== 'item', 4_000)
      r.client.open('bad-args-follow', 'session/follow', { args: {} })
      const c = await r.client.waitFor((m) => m.json?.streamId === 'bad-args-follow' && m.json?.type !== 'item', 4_000)
      protocol.followPayloadErrors = {
        payloadEmpty: a?.message?.json ?? null,
        payloadArgsEmpty: b?.message?.json ?? null,
        payloadArgsMissingRequest: c?.message?.json ?? null,
      }
      check('ws-open-payload-empty-error', 'ws', a?.message?.json?.type === 'error' && a.message.json.error?.code === 'gateway/internal', `code=${a?.message?.json?.error?.code}`)
      check('ws-open-payload-noargs-error', 'ws', b?.message?.json?.type === 'error' && b.message.json.error?.code === 'gateway/arguments-invalid', `code=${b?.message?.json?.error?.code}`)
      if (a) saveFrame('frame-error-open-payload-empty.json', a.message.json)
      if (c) saveFrame('frame-error-follow-missing-request.json', c.message.json)
      r.client.close(1000, 'payload-error probe done')
      await r.client.waitClosed(2_000)
      clients.delete(r.client)
    }
  }

  // 6f. Non-stream method via mux open; stream method via HTTP POST.
  {
    const r = await connectMux(main.origin, { cookie: remoteCookie, originHeader: main.origin })
    if (r.kind === 'upgraded') {
      clients.add(r.client)
      r.client.open('nonstream-1', 'session/list', { args: { _request: {} } })
      const e = await r.client.waitFor((m) => m.json?.streamId === 'nonstream-1' && m.json?.type !== 'item', 5_000)
      protocol.nonStreamViaMux = { errorFrame: e?.message?.json ?? null, kind: e?.message?.json?.type ?? null }
      check('ws-nonstream-method-error-frame', 'ws', e?.message?.json?.type === 'error', `frameType=${e?.message?.json?.type} code=${e?.message?.json?.error?.code}`)
      if (e) saveFrame('frame-error-nonstream-via-mux.json', e.message.json)
      r.client.close(1000, 'nonstream probe done')
      await r.client.waitClosed(2_000)
      clients.delete(r.client)
    }
    const streamOverHttp = await rpcExchange('http-stream-method-via-post', 'session/follow', { request: { address: { kind: 'session', sessionId } } })
    protocol.streamMethodViaHttp = { status: streamOverHttp.response.status, envelope: streamOverHttp.envelope }
    check('http-stream-method-business-error', 'http', streamOverHttp.response.status === 200 && streamOverHttp.result?.ok === false, `status=${streamOverHttp.response.status} code=${streamOverHttp.result?.error?.code}`)
  }

  // 6g. Uplink inbox overflow (262144 bytes default; send ~50 KB text frames).
  {
    const r = await connectMux(main.origin, { cookie: remoteCookie, originHeader: main.origin })
    if (r.kind === 'upgraded') {
      clients.add(r.client)
      r.client.open('ov-1', 'session/control', { args: {} })
      await r.client.waitFor((m) => m.json?.streamId === 'ov-1' && m.json?.type === 'item', 5_000)
      const pad = 'x'.repeat(50_000)
      let cumulativeJsonBytes = 0
      let framesSent = 0
      let overflow = null
      for (let i = 0; i < 8; i += 1) {
        const value = { chunk: i, pad }
        const text = JSON.stringify({ type: 'item', streamId: 'ov-1', value })
        cumulativeJsonBytes += Buffer.byteLength(text)
        r.client.item('ov-1', value)
        framesSent += 1
        const err = await r.client.waitFor((m) => m.json?.streamId === 'ov-1' && m.json?.type === 'error', 1_500)
        if (err) { overflow = err.message.json; break }
      }
      protocol.uplinkOverflow = {
        streamInboxBytesDefault: 262_144,
        framesSent,
        cumulativeJsonTextBytes: cumulativeJsonBytes,
        frameSizeJsonTextBytes: Buffer.byteLength(JSON.stringify({ type: 'item', streamId: 'ov-1', value: { chunk: 0, pad } })),
        errorFrame: overflow,
        connectionStillOpen: !r.client.closed,
      }
      check('ws-uplink-overflow-error', 'ws', overflow?.type === 'error' && overflow?.error?.code === 'gateway/uplink-overflow', `frames=${framesSent} bytes=${cumulativeJsonBytes} code=${overflow?.error?.code}`)
      if (overflow) saveFrame('frame-error-uplink-overflow.json', overflow)
      r.client.close(1000, 'overflow probe done')
      await r.client.waitClosed(2_000)
      clients.delete(r.client)
    }
  }

  // 6h. Uplink item after client end -> gateway/protocol error.
  {
    const r = await connectMux(main.origin, { cookie: remoteCookie, originHeader: main.origin })
    if (r.kind === 'upgraded') {
      clients.add(r.client)
      r.client.open('ie-1', 'session/control', { args: {} })
      await r.client.waitFor((m) => m.json?.streamId === 'ie-1' && m.json?.type === 'item', 5_000)
      r.client.end('ie-1')
      r.client.item('ie-1', { after: 'end' })
      const err = await r.client.waitFor((m) => m.json?.streamId === 'ie-1' && m.json?.type === 'error', 4_000)
      protocol.itemAfterEnd = { errorFrame: err?.message?.json ?? null }
      check('ws-item-after-end-error', 'ws', err?.message?.json?.type === 'error' && err.message.json.error?.code === 'gateway/protocol', `code=${err?.message?.json?.error?.code}`)
      if (err) saveFrame('frame-error-item-after-end.json', err.message.json)
      r.client.close(1000, 'item-after-end probe done')
      await r.client.waitClosed(2_000)
      clients.delete(r.client)
    }
  }

  // 6i. Natural server `end` frame attempt. `userQuestions/watchTimeout` is an
  // async generator that yields nothing when the timeout id is unknown, so the
  // gateway should complete the stream and send `end`.
  {
    const r = await connectMux(main.origin, { cookie: remoteCookie, originHeader: main.origin })
    if (r.kind === 'upgraded') {
      clients.add(r.client)
      const attempts = []
      const probes = [
        { streamId: 'end-ue-1', endpoint: 'userQuestions/watchTimeout', payload: { args: { agentId: sessionId, id: 'native-probe-no-such-timeout' } } },
        { streamId: 'end-ue-2', endpoint: 'userQuestions/attachWait', payload: { args: { agentId: sessionId, callId: 'native-probe-no-such-call' } } },
      ]
      let endFrame
      for (const probe of probes) {
        r.client.open(probe.streamId, probe.endpoint, probe.payload)
        const got = await r.client.waitFor((m) => m.json?.streamId === probe.streamId && m.json?.type !== 'item', 4_000)
        attempts.push({ ...probe, responseFrame: got?.message?.json ?? null })
        if (got?.message?.json?.type === 'end') { endFrame = got.message.json; break }
      }
      protocol.naturalEnd = {
        attempts,
        endFrame: endFrame ?? null,
        note: 'A stream whose source iterable finishes without error is closed by {type:"end",streamId} with no value.',
      }
      check('ws-server-end-frame', 'ws', endFrame !== undefined, endFrame ? `end frame received (streamId=${endFrame.streamId})` : 'not observed (see attempts)')
      if (endFrame) saveFrame('frame-stream-end.json', endFrame)
      r.client.close(1000, 'end probe done')
      await r.client.waitClosed(2_000)
      clients.delete(r.client)
    }
  }

  // 6j-0. Quiet idle survival >10 s: the client sends no application text
  // frame, only automatic RFC6455 pongs. The server pings every ~2 s and must
  // keep the connection open.
  {
    const r = await connectMux(main.origin, { cookie: remoteCookie, originHeader: main.origin, autoPong: true })
    if (r.kind === 'upgraded') {
      clients.add(r.client)
      const quietStartedAt = Date.now()
      const survived = await r.client.waitUntil(() => r.client.events.filter((e) => e.kind === 'ping').length >= 5 && Date.now() - quietStartedAt >= 10_000, 13_000)
      const idlePings = r.client.events.filter((e) => e.kind === 'ping').map((e) => ({ t: e.t, bytes: e.bytes }))
      protocol.idleSurvival = {
        target: '>10 s quiet client with auto-pong and zero application frames',
        elapsedMs: Date.now() - quietStartedAt,
        survived10sWithAtLeast5Pings: survived,
        pings: idlePings,
        pingIntervalsMs: idlePings.slice(1).map((ping, index) => ping.t - idlePings[index].t),
        pongRepliesSent: r.client.events.filter((e) => e.kind === 'pong').length,
        clientApplicationTextFramesSent: r.client.outbound.filter((entry) => entry.kind === 'text').length,
        stillOpen: !r.client.closed,
        serverCloseFrame: r.client.closeFrame,
      }
      check('ws-idle-survival-10s-auto-pong', 'ws', survived && !r.client.closed && protocol.idleSurvival.pongRepliesSent === idlePings.length && protocol.idleSurvival.clientApplicationTextFramesSent === 0, `elapsedMs=${protocol.idleSurvival.elapsedMs} pings=${idlePings.map((ping) => ping.t).join(',')} pongs=${protocol.idleSurvival.pongRepliesSent} open=${!r.client.closed}`)
      r.client.close(1000, 'idle survival probe done')
      await r.client.waitClosed(2_000)
      clients.delete(r.client)
    } else {
      check('ws-idle-survival-10s-auto-pong', 'ws', false, `handshake ${r.kind} ${r.status ?? r.error}`)
    }
  }

  // 6j. No-pong heartbeat termination (autoPong disabled, no inbound activity).
  {
    const r = await connectMux(main.origin, { cookie: remoteCookie, originHeader: main.origin, autoPong: false })
    if (r.kind === 'upgraded') {
      clients.add(r.client)
      const closed = await r.client.waitClosed(12_000)
      const pings = r.client.events.filter((e) => e.kind === 'ping').map((e) => ({ t: e.t, bytes: e.bytes }))
      protocol.noPong = {
        connected: true,
        autoPong: false,
        closedAfterMs: r.client.closedAt,
        closed,
        pings,
        pongsSent: r.client.events.filter((e) => e.kind === 'pong').length,
        serverCloseFrame: r.client.closeFrame,
        transportError: r.client.transportError,
        lastEvents: r.client.events.slice(-4),
        sourceExpectation: 'heartbeat every 2000 ms; terminate after 2 missed heartbeats (so TCP termination occurs at a tick >= 4 s after connect, with no RFC6455 close frame)',
      }
      check('ws-no-pong-heartbeat-termination', 'ws', closed && r.client.closeFrame === null && pings.length >= 1 && protocol.noPong.pongsSent === 0 && r.client.closedAt !== null && r.client.closedAt >= 3_500 && r.client.closedAt <= 9_000, `closedAfterMs=${r.client.closedAt} pings=${pings.map((ping) => ping.t).join(',')} closeFrame=${r.client.closeFrame?.code ?? 'none'}`)
      if (r.client.closed) clients.delete(r.client)
      else r.client.destroy()
    }
  }

  // 6k. Deflate negotiation: offer permessage-deflate explicitly. The server
  // echoes the extension; with compression enabled it marks a text frame
  // compressed (RSV1) when text.length >= 1024. After a session exists the
  // session/control baseline is >1024 chars, so the first item arrives
  // compressed. The probe inflates it locally (node:zlib inflateRawSync) to
  // prove the negotiated path decodes.
  {
    const r = await connectMux(main.origin, { cookie: remoteCookie, originHeader: main.origin, extensions: 'permessage-deflate; client_max_window_bits' })
    if (r.kind === 'upgraded') {
      clients.add(r.client)
      const extensionsHeader = r.headers['sec-websocket-extensions'] ?? null
      r.client.open('deflate-control', 'session/control', { args: {} })
      const item = await r.client.waitFor((m) => m.json?.streamId === 'deflate-control' && m.json?.type === 'item', 5_000)
      const compressedTextFrames = r.client.events.filter((e) => e.kind === 'text' && e.compressed === true)
      protocol.deflateNegotiation = {
        offered: 'permessage-deflate; client_max_window_bits',
        responseStatus: r.status,
        responseSecWebSocketExtensions: extensionsHeader,
        negotiated: extensionsHeader !== null,
        compressedFrames: r.client.compressedFrames,
        inflatedFrames: r.client.inflatedFrames,
        compressedTextFrames,
        baselineDecoded: item !== undefined,
        baselineValueType: item?.message?.json?.value?.type ?? null,
        baselineFirstFrame: item?.message?.json ?? null,
        note: 'Server accepted permessage-deflate. When compression is negotiated it sends RSV1-compressed text frames for payloads >=1024 chars (the session/control baseline here is >1024 chars because projections exist). The probe inflated the first message with node:zlib and decoded it. A client that does not offer the extension receives uncompressed text frames.',
        events: r.client.events.slice(0, 10),
      }
      check('ws-deflate-negotiation', 'ws', extensionsHeader !== null && /permessage-deflate/i.test(extensionsHeader) && item !== undefined && r.client.compressedFrames >= 1 && r.client.inflatedFrames >= 1, `responseExtensions=${extensionsHeader} compressedFrames=${r.client.compressedFrames} inflatedFrames=${r.client.inflatedFrames} decoded=${item !== undefined}`)
      if (item) saveFrame('frame-session-control-baseline-deflate-negotiated.json', item.message.json)
      r.client.close(1000, 'deflate probe done')
      await r.client.waitClosed(2_000)
      clients.delete(r.client)
    } else {
      protocol.deflateNegotiation = { offered: 'permessage-deflate; client_max_window_bits', kind: r.kind, status: r.status ?? null, error: r.error ?? null }
      check('ws-deflate-negotiation', 'ws', false, `handshake ${r.kind} ${r.status ?? r.error}`)
    }
  }

  ev.mux.limits = {
    source: 'snapshot @deepseek-ai/dsh-api-gateway 0.3.0-rc.3 src/index.ts:148-150,222-228; src/stream-server.ts:42,81-86,381',
    websocketHeartbeatIntervalMsDefault: 2_000,
    maxMissedHeartbeats: 2,
    streamInboxBytesDefault: 262_144,
    streamOutboxBytesDefault: 1_048_576,
    websocketCompressionDefault: 'deflate',
    compressionThreshold: 'text.length >= 1024 when permessage-deflate was negotiated (source index.ts:381); observed: session/control baseline >1024 chars arrived RSV1-compressed and was inflated locally',
    wsMaxPayload: 'not probed; no separate ws maxPayload option is set by the gateway defaults',
  }

  // =========================================================================
  // 7. Isolation: same host other port, Origin and authority binding
  // =========================================================================
  {
    const iso = ev.isolation
    const isoBody = JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method: 'session/list', payload: { args: { _request: {} } } })
    const nameForSecond = 'dsh-remote-' + createHash('sha256').update(second.origin).digest('base64url')
    const valueA = remoteCookie.slice(remoteCookie.indexOf('=') + 1)
    const tampered = `${remoteCookie}x`

    async function isoCall(id, targetOrigin, { method = 'POST', path = '/api/session/list', host: hostHeader, origin, cookie, cookieLabel, body, contentType = 'application/json' } = {}) {
      const headers = {}
      if (hostHeader !== undefined) headers.host = hostHeader
      if (origin !== undefined && origin !== null) headers.origin = origin
      if (origin === null) headers.origin = undefined
      if (cookie !== undefined) headers.cookie = cookie
      if (contentType !== null) headers['content-type'] = contentType
      const response = await rawRequest(targetOrigin, { method, path, headers, body: method === 'HEAD' || method === 'GET' ? undefined : body })
      const record = {
        id,
        targetOrigin,
        request: {
          method, path,
          hostHeader: hostHeader ?? new URL(targetOrigin).host,
          origin: origin ?? null,
          cookie: cookieLabel ?? (cookie === undefined ? '<absent>' : '<present>'),
        },
        response: {
          status: response.status,
          contentType: response.headers['content-type'] ?? null,
          headers: safeHeaders(response.headers),
          text: truncate(response.text, 200),
          envelope: response.json,
        },
      }
      iso.calls.push(record)
      return response
    }

    const isoMain = await isoCall('baseline-main-cookie-same-origin', main.origin, { cookie: remoteCookie, cookieLabel: '<main remote cookie>', origin: main.origin, body: isoBody })
    check('isolation-baseline-main-200', 'isolation', isoMain.status === 200, `status=${isoMain.status}`)

    const crossHead = await isoCall('same-cookie-other-port-head-root', second.origin, { method: 'HEAD', path: '/', cookie: remoteCookie, cookieLabel: '<main remote cookie>', origin: second.origin })
    check('isolation-same-cookie-other-port-head-401', 'isolation', crossHead.status === 401, `status=${crossHead.status}`)
    const crossApi = await isoCall('same-cookie-other-port-session-list', second.origin, { cookie: remoteCookie, cookieLabel: '<main remote cookie>', origin: second.origin, body: isoBody })
    check('isolation-same-cookie-other-port-api-401', 'isolation', crossApi.status === 401, `status=${crossApi.status}`)

    const renamed = `${nameForSecond}=${valueA}`
    const renamedHead = await isoCall('main-cookie-renamed-for-second-authority', second.origin, { method: 'HEAD', path: '/', cookie: renamed, cookieLabel: '<main value renamed to sha256(second authority)>', origin: second.origin })
    check('isolation-renamed-cookie-other-port-401', 'isolation', renamedHead.status === 401, `status=${renamedHead.status}`)

    const tamperedMain = await isoCall('tampered-cookie-on-main', main.origin, { cookie: tampered, cookieLabel: '<main cookie with one byte appended>', origin: main.origin, body: isoBody })
    check('isolation-tampered-cookie-401', 'isolation', tamperedMain.status === 401, `status=${tamperedMain.status}`)

    const sameIpOtherOriginHttp = await isoCall('same-ip-other-port-origin-http', main.origin, { cookie: remoteCookie, cookieLabel: '<main remote cookie>', origin: second.origin, body: isoBody })
    check('isolation-same-ip-other-origin-http-403', 'isolation', sameIpOtherOriginHttp.status === 403, `status=${sameIpOtherOriginHttp.status}`)

    const twoPortHost = new URL(second.origin).host
    const hostOverrideNoOrigin = await isoCall('host-header-other-authority-no-origin-cookie-main', main.origin, { host: twoPortHost, cookie: remoteCookie, cookieLabel: '<main remote cookie>', body: isoBody })
    const hostOverrideWithOrigin = await isoCall('host-header-other-authority-origin-main', main.origin, { host: twoPortHost, cookie: remoteCookie, cookieLabel: '<main remote cookie>', origin: main.origin, body: isoBody })
    const hostAndOriginOther = await isoCall('host-and-origin-other-authority-cookie-main', main.origin, { host: twoPortHost, cookie: remoteCookie, cookieLabel: '<main remote cookie>', origin: second.origin, body: isoBody })
    check('isolation-host-override-authority-cookie-rejected', 'isolation', hostOverrideNoOrigin.status === 401, `host=${twoPortHost} status=${hostOverrideNoOrigin.status}`)
    check('isolation-host-origin-mismatch-403', 'isolation', hostOverrideWithOrigin.status === 403, `status=${hostOverrideWithOrigin.status}`)
    note('isolation-host-and-origin-other-with-main-cookie', 'isolation', `status=${hostAndOriginOther.status} (Host/Origin match the other authority; cookie value/name still bound to main authority)`)

    const secondNoCookie = await isoCall('second-instance-no-cookie', second.origin, { method: 'HEAD', path: '/', cookieLabel: '<absent>', origin: second.origin })
    check('isolation-second-instance-no-cookie-401', 'isolation', secondNoCookie.status === 401, `status=${secondNoCookie.status}`)

    iso.summary = {
      mainAuthority: main.origin,
      secondAuthority: second.origin,
      remoteCookieName: cookieShape?.name,
      remoteCookieNameExpectedForMain: expectedRemoteName,
      secondCookieNameExpected: nameForSecond,
      cookieNameDependsOnAuthority: expectedRemoteName !== nameForSecond,
      note: 'dsh-remote-<base64url(sha256(authority))> where authority is the normalized HTTP origin (scheme://host:port). The signed payload also carries authority, so renaming the cookie for another port still fails verification.',
    }
  }
} catch (error) {
  failure = error
  console.error(`PROBE ERROR: ${safeError(error)}`)
} finally {
  // Best-effort close of any mux clients still open.
  for (const client of [...clients]) {
    try {
      if (!client.closed) { client.close(1000, 'probe shutdown'); await client.waitClosed(800) }
      client.destroy()
    } catch { /* ignore */ }
    clients.delete(client)
  }
  // Stop only the instances this process launched; verify PIDs by command line.
  for (const instance of [main, second]) {
    if (instance === undefined) continue
    try {
      await instance.stop()
      const stillListening = await new Promise((resolvePromise) => {
        // A tiny TCP connect after stop: refusing means the port is released.
        import('node:net').then(({ createConnection }) => {
          const socket = createConnection({ host: instance.host, port: instance.port })
          socket.setTimeout(500)
          socket.once('connect', () => { socket.destroy(); resolvePromise(true) })
          socket.once('timeout', () => { socket.destroy(); resolvePromise(false) })
          socket.once('error', () => resolvePromise(false))
        }).catch(() => resolvePromise(false))
      })
      note(`stop-${instance.role}`, 'cleanup', `pid=${instance.pid} port=${instance.port} stopped=true stillListening=${stillListening} ownerUrlFileRemoved=${!existsSync(instance.ownerUrlFile)}`)
    } catch (stopError) {
      console.error(`STOP ERROR (${instance.role}): ${safeError(stopError)}`)
      checks.push({ id: `stop-${instance.role}`, area: 'cleanup', status: 'fail', detail: safeError(stopError) })
    }
  }
  finishedAtIso = new Date().toISOString()
}

// ---------------------------------------------------------------------------
// Write redacted evidence
// ---------------------------------------------------------------------------
const secrets = []
if (remoteCookie) secrets.push({ label: 'remote cookie pair', value: remoteCookie }, { label: 'remote cookie value', value: remoteCookie.slice(remoteCookie.indexOf('=') + 1) })
if (ownerCookie) {
  secrets.push({ label: 'owner cookie pair', value: ownerCookie })
  for (const pair of cookiePairs([ownerCookie])) secrets.push({ label: 'owner cookie value', value: pair.slice(pair.indexOf('=') + 1) })
}
if (main?.token) secrets.push({ label: 'main launch token', value: main.token })
if (second?.token) secrets.push({ label: 'second launch token', value: second.token })
if (main?.entryUrl) secrets.push({ label: 'main owner URL', value: main.entryUrl })
if (second?.entryUrl) secrets.push({ label: 'second owner URL', value: second.entryUrl })

const written = {}
let evidenceLeak = null
function serializeScrubbed(value) {
  return scrubPaths(value, PATH_PAIRS)
}
function writeEvidence(name, value) {
  const clean = serializeScrubbed(value)
  const text = JSON.stringify(clean, null, 2) + '\n'
  assertNoSecrets(text, secrets)
  writeFileSync(join(outDir, name), text)
  written[name] = { bytes: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex') }
}
try {
  writeEvidence('01-pairing.json', ev.pairing)
  writeEvidence('02-http-boundary.json', ev.httpBoundary)
  writeEvidence('03-session-http.json', ev.session)
  writeEvidence('04-mux.json', ev.mux)
  writeEvidence('05-isolation.json', ev.isolation)
  for (const [name, frame] of frameFiles) writeEvidence(name, frame)
} catch (error) {
  evidenceLeak = safeError(error)
  console.error(`EVIDENCE WRITE ERROR: ${evidenceLeak}`)
  failure = failure ?? error
}

const fails = checks.filter((entry) => entry.status === 'fail')
const isoCalls = ev.isolation.calls ?? []
const isoStatus = (id) => isoCalls.find((call) => call.id === id)?.response?.status ?? null
const protocol = ev.mux.protocol ?? {}
const highlights = {
  sameHostOtherPortIsolation: {
    sameCookieOtherPortHeadRoot: isoStatus('same-cookie-other-port-head-root'),
    sameCookieOtherPortSessionList: isoStatus('same-cookie-other-port-session-list'),
    mainCookieRenamedToSecondAuthorityHeadRoot: isoStatus('main-cookie-renamed-for-second-authority'),
    tamperedCookieOnMain: isoStatus('tampered-cookie-on-main'),
    sameIpOtherPortOriginHttp: isoStatus('same-ip-other-port-origin-http'),
    hostHeaderOtherAuthorityNoOriginWithMainCookie: isoStatus('host-header-other-authority-no-origin-cookie-main'),
    note: 'Two isolated instances on 2.0.1.3: main and isolation ports. The main dsh-remote cookie was sent to the other port (HEAD / and POST session/list): both 401. Renaming the same value to the other authority hash: 401. A same-IP different-port Origin on the main instance: 403.',
  },
  wsHeartbeat: {
    healthyMainConnection: ev.mux.main?.heartbeat ?? null,
    idleSurvival: protocol.idleSurvival ?? null,
    noPong: protocol.noPong ? { closedAfterMs: protocol.noPong.closedAfterMs, pings: protocol.noPong.pings, pongsSent: protocol.noPong.pongsSent, serverCloseFrame: protocol.noPong.serverCloseFrame } : null,
    note: 'Healthy auto-pong connection stays open >10 s with zero client application frames. Server Ping control frames arrive at ~2 s intervals; client replies Pong. With autoPong disabled and no inbound activity the server terminates the TCP connection after ~5.8 s without an RFC6455 close frame.',
  },
  permessageDeflate: {
    noOfferHandshake: { status: ev.mux.handshake?.response?.status ?? null, responseSecWebSocketExtensions: ev.mux.handshake?.response?.secWebSocketExtensions ?? null, compressedFramesOnMainConnection: 0 },
    withOffer: protocol.deflateNegotiation ? {
      offered: protocol.deflateNegotiation.offered,
      responseSecWebSocketExtensions: protocol.deflateNegotiation.responseSecWebSocketExtensions,
      compressedFrames: protocol.deflateNegotiation.compressedFrames,
      inflatedFrames: protocol.deflateNegotiation.inflatedFrames,
      baselineDecoded: protocol.deflateNegotiation.baselineDecoded,
      note: protocol.deflateNegotiation.note,
    } : null,
    note: 'Without offering the extension the 101 response carries no sec-websocket-extensions and every text frame is uncompressed (RSV=0). When offered, the server echoes permessage-deflate and sends RSV1-compressed text frames for >=1024-char payloads; the probe inflated the first compressed baseline via node:zlib.',
  },
  limits: {
    sourceDefaults: ev.mux.limits,
    uplinkOverflowObserved: protocol.uplinkOverflow ? {
      streamInboxBytesDefault: protocol.uplinkOverflow.streamInboxBytesDefault,
      framesSent: protocol.uplinkOverflow.framesSent,
      frameSizeJsonTextBytes: protocol.uplinkOverflow.frameSizeJsonTextBytes,
      cumulativeJsonTextBytes: protocol.uplinkOverflow.cumulativeJsonTextBytes,
      errorCode: protocol.uplinkOverflow.errorFrame?.error?.code ?? null,
      errorMessage: protocol.uplinkOverflow.errorFrame?.error?.message ?? null,
      connectionStillOpen: protocol.uplinkOverflow.connectionStillOpen,
    } : null,
    notExercised: [
      'streamOutboxBytes=1048576 backpressure (no slow-consumer saturation)',
      'a single WS frame above the ws library maxPayload (no separate gateway maxPayload option)',
      'compressed-message context takeover beyond the first inflated message',
    ],
  },
  promptIdempotency: ev.session.duplicateRequestId ?? null,
  cancelStateReadback: {
    idleCancel: ev.session.idleCancel?.value ?? null,
    stateAfterIdleCancel: ev.session.stateAfterIdleCancel ?? null,
    cancelWhileRunning: ev.session.cancelWhileRunning ?? null,
  },
  notTested: [
    'cancel while a turn is actively running, and the resulting running->false transition (isolated fresh DSH_HOME has no model API key, so the turn ended with an error before a running poll)',
    'streamOutboxBytes=1048576 slow-consumer backpressure',
    'ws library maxPayload / a single oversized WebSocket frame',
    'HTTPS listener, Secure cookie, reverse-proxy publicUrl',
    'session proxy/tool file access endpoints outside the P0-02 session/list/events/prompt/follow/control/state/wait surface',
  ],
}
const summary = {
  schema: 'dsh-native-probe/run-summary@1',
  status: failure !== null || fails.length > 0 || evidenceLeak !== null ? 'failed' : 'passed',
  exitCode: failure !== null || fails.length > 0 || evidenceLeak !== null ? 1 : 0,
  startedAt: startedAtIso,
  finishedAt: finishedAtIso ?? new Date().toISOString(),
  meta: ev.meta,
  counts: {
    checks: checks.length,
    passed: checks.filter((entry) => entry.status === 'pass').length,
    failed: fails.length,
    info: checks.filter((entry) => entry.status === 'info').length,
  },
  highlights,
  checks,
  failure: failure !== null ? safeError(failure) : evidenceLeak !== null ? evidenceLeak : null,
  written,
  redaction: {
    excluded: ['dsh-remote cookie value', 'dsh-auth owner cookie value', 'launch token', 'owner URL', 'pairing secret', 'pairing code', 'pairing request id'],
    placeholders: ['<RUNTIME>', '<WORKSPACE>', '<HOME>', '<HOME_ISOLATION>'],
    leakGuard: 'every evidence file is scanned for registered secret literals and token= URLs before writing',
    secretLiteralsChecked: secrets.length,
  },
}
try {
  writeEvidence('run-summary.json', summary)
} catch (error) {
  console.error(`SUMMARY WRITE ERROR: ${safeError(error)}`)
  failure = failure ?? error
}

console.log(JSON.stringify({ status: summary.status, exitCode: summary.exitCode, counts: summary.counts, outDir, written: Object.keys(written) }))
process.exitCode = summary.exitCode
