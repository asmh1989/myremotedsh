#!/usr/bin/env node
/**
 * Live end-to-end probe for the official DSH Remote pairing protocol.
 *
 * Default mode launches an isolated official `dsh --profile web` against a
 * freshly created temporary DSH_HOME, binds a concrete LAN address (or --host),
 * accesses the origin as a phone would (Host = LAN-IP authority), approves one
 * real pairing request with the official owner Remote RPC, collects the real
 * Set-Cookie, and verifies root-page and WebSocket admission with that cookie.
 *
 * All wire traffic goes through the real Host. No cookies are forged, no
 * official checks are bypassed, and no token/secret/cookie is printed,
 * reported, or written into this repository.
 *
 * Node 22+ (tested on Node 24); zero third-party dependencies.
 */
import { isIP } from 'node:net'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { request, wsHandshake } from './lib/http.mjs'
import {
  PAIRING_CODE_PATTERN,
  SECRET_PATTERN,
  UUID_PATTERN,
  cookieHeader,
  cookiePair,
  decodeRemoteCookie,
  loginOwner,
  newCredential,
  ownerRpc,
  pairingPost,
  parseSetCookie,
  publicSummary,
  remoteCookieName,
  tokenCookieName,
} from './lib/pairing.mjs'
import {
  DEFAULT_PORT,
  choosePort,
  detectLanHost,
  readEntryUrlFromFile,
  redactLaunchToken,
  resolveLauncher,
  sleep,
  startIsolatedDshWeb,
} from './lib/server.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCRIPT_VERSION = '1.0.0'
const DAY_MS = 86_400_000
const EXPECTED_COOKIE_MAX_AGE_DAYS = 30
const EXPECTED_POLL_INTERVAL_MS = 2_000
const EXPECTED_REQUEST_TTL_MS = 300_000
const OWNER_RPC = {
  list: 'remoteConnection/pairingRequests',
  decide: 'remoteConnection/decidePairing',
}

function printHelp() {
  console.log(`dsh-pairing-probe ${SCRIPT_VERSION} — live verification of DSH Remote browser pairing

Usage:
  node probe.mjs [options]

Options:
  --host <ip>               concrete local IPv4/IPv6 address for the DSH listener
                            (default: auto-detected non-internal IPv4, e.g. 2.0.1.3)
  --port <n>                preferred port; 0 lets DSH pick (default: ${DEFAULT_PORT}; falls back upward if busy)
  --home <dir>              explicit DSH_HOME for the isolated server (default: fresh temp dir)
  --dsh-cmd <path>          official dsh.cmd (or DeepSeek Harness.exe) to launch
  --attach <origin>         use an already-running dsh web instead of launching one;
                            requires --owner-url-file
  --owner-url-file <path>   file containing the running server's printed
                            "dsh web: http://.../?token=..." entry URL (or just the URL)
  --with-expiry             also wait out the default 300 s pairing TTL and verify expiry (~5 min)
  --report <path>           sanitized evidence report path (default: evidence/last-run.json)
  --no-report               do not write an evidence report
  --keep                    keep the isolated temp DSH_HOME and sanitized server logs
  --verbose                 print per-check details
  --help                    show this help

The probe never prints or persists the launch token, pairing secrets, pairing
codes, or cookie values. Server logs are stored only in the temp runtime dir
and have the launch token redacted.

Examples:
  node probe.mjs --host 2.0.1.3 --port 3080
  node probe.mjs --host 2.0.1.3 --port 3080 --with-expiry
  node probe.mjs --attach http://2.0.1.3:3080 --owner-url-file C:\\temp\\owner-url.txt
`)
}

function parseArgs(argv) {
  const options = {
    host: undefined,
    port: DEFAULT_PORT,
    home: undefined,
    dshCmd: undefined,
    attach: undefined,
    ownerUrlFile: undefined,
    withExpiry: false,
    report: join(HERE, 'evidence', 'last-run.json'),
    reportEnabled: true,
    keep: false,
    verbose: false,
    help: false,
  }
  const need = (index, flag) => {
    if (index + 1 >= argv.length) throw new Error(`${flag} needs a value`)
    return argv[index + 1]
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    switch (arg) {
      case '--host': options.host = need(index, arg); index += 1; break
      case '--port': {
        const raw = need(index, arg); index += 1
        if (!/^\d+$/.test(raw) || Number(raw) > 65535) throw new Error(`--port must be an integer 0..65535, got ${JSON.stringify(raw)}`)
        options.port = Number(raw)
        break
      }
      case '--home': options.home = need(index, arg); index += 1; break
      case '--dsh-cmd': options.dshCmd = need(index, arg); index += 1; break
      case '--attach': options.attach = need(index, arg); index += 1; break
      case '--owner-url-file': options.ownerUrlFile = need(index, arg); index += 1; break
      case '--with-expiry': options.withExpiry = true; break
      case '--report': options.report = need(index, arg); index += 1; break
      case '--no-report': options.reportEnabled = false; break
      case '--keep': options.keep = true; break
      case '--verbose': options.verbose = true; break
      case '--help': case '-h': options.help = true; break
      default: throw new Error(`unknown option ${JSON.stringify(arg)} (try --help)`)
    }
  }
  return options
}

function must(condition, message) {
  if (!condition) throw new Error(message)
}

function equal(actual, expected, label) {
  if (!Object.is(actual, expected)) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}

function expectStatus(response, expected, what) {
  if (response.status !== expected) {
    throw new Error(`${what}: expected HTTP ${expected}, got HTTP ${response.status} ${JSON.stringify(publicSummary(response))}`)
  }
}

function bodyStatus(response) {
  return response.json && typeof response.json === 'object' ? response.json.status : undefined
}

function cookieAttr(attributes, name) {
  return attributes.find((attribute) => attribute === name || attribute.startsWith(`${name}=`))
}

function assertSessionCookieAttributes(setCookie, expectedName, { secure = false } = {}) {
  const parsed = parseSetCookie(setCookie)
  must(parsed !== undefined, 'Set-Cookie could not be parsed')
  equal(parsed.name, expectedName, 'cookie name')
  must(parsed.value.length > 20, 'cookie value is unexpectedly short')
  const attributes = parsed.attributes
  equal(cookieAttr(attributes, 'Max-Age'), `Max-Age=${EXPECTED_COOKIE_MAX_AGE_DAYS * 86400}`, 'Max-Age')
  equal(cookieAttr(attributes, 'Path'), 'Path=/', 'Path')
  must(cookieAttr(attributes, 'HttpOnly') === 'HttpOnly', 'cookie is missing HttpOnly')
  must(cookieAttr(attributes, 'SameSite') === 'SameSite=Strict', 'cookie is missing SameSite=Strict')
  const expires = cookieAttr(attributes, 'Expires')
  must(expires !== undefined, 'cookie is missing Expires')
  must(cookieAttr(attributes, 'Secure') === 'Secure' || !secure, 'cookie is missing Secure on an HTTPS scenario')
  return { parsed, expires }
}

async function main() {
  let options
  try { options = parseArgs(process.argv.slice(2)) } catch (error) {
    console.error(`probe: ${error.message}`)
    return 2
  }
  if (options.help) { printHelp(); return 0 }

  const runStartedAt = Date.now()
  const checks = []
  let aborted = null
  let service = undefined
  let origin
  let base
  let ownerToken
  let ownerCookie
  let lastCreateAt = 0
  let ticketA
  let tA = 0
  let lastPollAtA = 0
  let remoteV2
  let decodedV2
  const credA = newCredential()
  const credB = newCredential()
  const credC = newCredential()
  const credD = newCredential()
  const credE = newCredential()

  async function check(name, fn) {
    const startedAt = Date.now()
    try {
      const details = await fn()
      checks.push({ name, ok: true, durationMs: Date.now() - startedAt, ...(details === undefined ? {} : { details }) })
      console.log(`PASS  ${name}`)
      if (options.verbose && details !== undefined) console.log(`      ${JSON.stringify(details)}`)
    } catch (error) {
      const message = String(error instanceof Error ? error.message : error).slice(0, 800)
      checks.push({ name, ok: false, durationMs: Date.now() - startedAt, error: message })
      console.log(`FAIL  ${name}\n      ${message}`)
    }
  }

  async function sleepUntil(timestamp, label) {
    const wait = timestamp - Date.now()
    if (wait <= 0) return
    if (label) console.log(`      … ${label}: waiting ${(wait / 1000).toFixed(1)} s`)
    await sleep(wait)
  }

  async function postRaw(headers, body = '{}') {
    return request(base, {
      method: 'POST',
      path: '/pairing/request',
      headers: { 'content-type': 'application/json', origin, 'sec-fetch-site': 'same-origin', ...headers },
      body,
    })
  }

  async function createTicket(credential, headers = {}) {
    await sleepUntil(lastCreateAt + 1_150)
    const startedAt = Date.now()
    const response = await pairingPost(base, 'request', credential, { headers })
    if (response.status === 200) lastCreateAt = startedAt
    return { response, startedAt, ticket: response.json }
  }

  try {
    // ---------------------------------------------------------------- service
    if (options.attach) {
      let attached
      try { attached = new URL(options.attach) } catch { throw new Error('--attach must be an http(s) origin URL') }
      if (!/^https?:$/.test(attached.protocol) || attached.pathname !== '/' || attached.search !== '') {
        throw new Error('--attach must be a bare http(s) origin such as http://2.0.1.3:3080')
      }
      if (!options.ownerUrlFile) throw new Error('--attach requires --owner-url-file to authenticate as the owner')
      const entry = readEntryUrlFromFile(options.ownerUrlFile)
      if (entry.origin !== attached.origin) {
        throw new Error(`owner URL origin ${entry.origin} does not match attach origin ${attached.origin} (tickets/cookies are authority-bound)`)
      }
      ownerToken = entry.searchParams.get('token')
      service = {
        mode: 'attached',
        origin: attached.origin,
        host: attached.hostname.replace(/^\[|\]$/g, ''),
        port: Number(attached.port || (attached.protocol === 'https:' ? 443 : 80)),
        requestedPort: Number(attached.port || 80),
        fallbackPort: false,
        launcher: null,
        stop: async () => {},
      }
    } else {
      let host = options.host
      if (!host) {
        const detected = detectLanHost()
        host = detected.address
        console.log(`probe: auto-detected --host ${host} (${detected.name}); pass --host to choose another interface`)
      }
      if (!isIP(host)) throw new Error(`--host must be a concrete IP literal, got ${JSON.stringify(host)}`)
      const launcher = resolveLauncher(options.dshCmd)
      const portChoice = await choosePort(host, options.port)
      if (portChoice.fallback) {
        console.log(`probe: port ${portChoice.requested} is busy on ${host}; using ${portChoice.port} instead`)
      }
      console.log(`probe: launching official dsh web on ${host}:${portChoice.port} with an isolated DSH_HOME`)
      service = await startIsolatedDshWeb({
        host,
        port: portChoice.port,
        requestedPort: portChoice.requested,
        fallbackPort: portChoice.fallback,
        launcher,
        home: options.home,
        keep: options.keep,
      })
      ownerToken = service.token
    }
    origin = service.origin
    base = new URL(origin)

    // -------------------------------------------------------- start & identity
    await check('service: official dsh web is reachable at the chosen LAN-IP authority', async () => {
      must(service.mode === 'launched' || service.mode === 'attached', 'service was not initialized')
      must(base.protocol === 'http:', 'this probe covers the plain-HTTP listener path; HTTPS Secure attributes are source-reviewed only')
      must(SECRET_PATTERN.test(ownerToken ?? ''), 'no 43-char launch token was captured (owner bootstrap impossible)')
      return {
        mode: service.mode,
        authority: origin,
        host: service.host,
        port: service.port,
        requestedPort: service.requestedPort,
        fallbackPort: service.fallbackPort,
        isolatedHome: service.mode === 'launched',
      }
    })

    await check('anonymous root: GET / is a 401 HTML login page with <dsh-device-pairing> and ./pairing/client.js', async () => {
      const page = await request(base, { path: '/', headers: { 'sec-fetch-site': 'none', accept: 'text/html' } })
      expectStatus(page, 401, 'unauthenticated GET /')
      must(String(page.headers['content-type']).startsWith('text/html'), 'unauthenticated GET / is not HTML')
      must(page.text.includes('<dsh-device-pairing>'), 'login document is missing <dsh-device-pairing>')
      must(page.text.includes('./pairing/client.js'), 'login document is missing ./pairing/client.js')
      const csp = String(page.headers['content-security-policy'] ?? '')
      must(csp.includes("frame-ancestors 'none'") && csp.includes("connect-src 'self'"), 'login page CSP is missing expected fences')
      equal(page.headers['cache-control'], 'no-store', 'login page Cache-Control')
      equal(page.headers['referrer-policy'], 'no-referrer', 'login page Referrer-Policy')
      const script = await request(base, { path: '/pairing/client.js' })
      expectStatus(script, 200, 'GET /pairing/client.js')
      must(String(script.headers['content-type']).startsWith('text/javascript'), 'pairing/client.js content type')
      must(script.text.includes('dsh-device-pairing'), 'pairing/client.js does not define dsh-device-pairing')
      return {
        pageStatus: page.status,
        htmlBytes: page.text.length,
        hasDevicePairingElement: true,
        hasPairingScript: true,
        clientJsStatus: script.status,
        clientJsBytes: script.text.length,
        cspFrameAncestorsNone: true,
      }
    })

    await check('anonymous root: ?login=qr renders the same anonymous login document with HTTP 200', async () => {
      const qr = await request(base, { path: '/?login=qr', headers: { accept: 'text/html' } })
      expectStatus(qr, 200, 'GET /?login=qr')
      must(String(qr.headers['content-type']).startsWith('text/html'), 'QR login document is not HTML')
      must(qr.text.includes('<dsh-device-pairing>'), 'QR login document is missing the pairing element')
      return { status: qr.status, hasDevicePairingElement: true }
    })

    await check('Host/Origin fence: foreign Host, foreign/null Origin, wrong port and cross-site metadata get 403 forbidden', async () => {
      const cases = [
        ['foreign Host header on GET /', await request(base, { path: '/', headers: { host: `evil.example:${service.port}` } })],
        ['foreign Origin on POST /pairing/request', await postRaw({ origin: 'http://evil.example' })],
        ['Origin: null', await postRaw({ origin: 'null' })],
        ['same Host with a different Origin port', await postRaw({ origin: `${base.protocol}//${base.hostname}:${service.port + 1}` })],
        ['Sec-Fetch-Site: cross-site even with matching Origin', await postRaw({ 'sec-fetch-site': 'cross-site' })],
      ]
      const results = []
      for (const [name, response] of cases) {
        expectStatus(response, 403, name)
        must(response.text.includes('forbidden'), `${name}: expected plain 'forbidden' body`)
        results.push({ case: name, status: response.status })
      }
      return { cases: results }
    })

    await check('owner bootstrap: launch token GET ?token=... -> 303 ./ + HttpOnly SameSite=Strict dsh-auth cookie; root becomes 200', async () => {
      const login = await loginOwner(base, ownerToken)
      expectStatus(login, 303, 'GET /?token=...')
      equal(login.location, './', 'owner token redirect Location')
      // Token's HTTP cookie audience is the bare Host authority (`url.host`);
      // an HTTPS listener hashes its full origin. Remote always hashes the origin.
      const expectedName = tokenCookieName(base.protocol === 'https:' ? origin : base.host)
      const matching = login.setCookies.find((item) => parseSetCookie(item)?.name === expectedName)
      must(matching !== undefined, 'token exchange did not set the authority-bound dsh-auth-* cookie')
      const { parsed } = assertSessionCookieAttributes(matching, expectedName, { secure: false })
      must(parsed.value.length > 20, 'owner cookie value is unexpectedly short')
      ownerCookie = `${parsed.name}=${parsed.value}`
      const root = await request(base, { path: '/', headers: { cookie: ownerCookie, 'sec-fetch-site': 'same-origin', accept: 'text/html' } })
      expectStatus(root, 200, 'GET / with owner cookie')
      must(String(root.headers['content-type']).startsWith('text/html') && root.text.includes('<title>DeepSeek Harness</title>'), 'authenticated GET / did not return the application index')
      const bad = await request(base, { path: `/?token=${'A'.repeat(43)}`, headers: { accept: 'text/html' } })
      expectStatus(bad, 401, 'GET / with a wrong launch token')
      must(bad.setCookies.length === 0, 'a wrong launch token still produced a cookie')
      return {
        tokenExchangeStatus: 303,
        redirect: './',
        cookieNameMatchesAuthorityHash: true,
        httpOnly: true,
        sameSite: 'Strict',
        maxAgeSeconds: EXPECTED_COOKIE_MAX_AGE_DAYS * 86400,
        rootWithCookieStatus: 200,
        rootBytes: root.text.length,
        wrongTokenStatus: 401,
      }
    })

    await check('owner RPC: no cookie is 401, foreign Origin is 403, authenticated pairingRequests is empty with 2000 ms refresh', async () => {
      const anon = await ownerRpc(base, undefined, OWNER_RPC.list, {})
      expectStatus(anon, 401, 'pairingRequests without cookie')
      must(anon.text === 'unauthorized', 'unauthenticated /api response is not plain unauthorized')
      const evil = await ownerRpc(base, ownerCookie, OWNER_RPC.list, {}, { headers: { origin: 'http://evil.example' } })
      expectStatus(evil, 403, 'pairingRequests with foreign Origin')
      const listed = await ownerRpc(base, ownerCookie, OWNER_RPC.list, {})
      expectStatus(listed, 200, 'owner pairingRequests')
      must(listed.result?.ok === true, 'pairingRequests result.ok is not true')
      must(Array.isArray(listed.result.value?.requests), 'pairingRequests value.requests is not an array')
      equal(listed.result.value.requests.length, 0, 'pending pairing requests before creation')
      equal(listed.result.value.pollIntervalMs, EXPECTED_POLL_INTERVAL_MS, 'owner list pollIntervalMs')
      return { unauthenticatedStatus: 401, foreignOriginStatus: 403, resultOk: true, pendingCount: 0, pollIntervalMs: EXPECTED_POLL_INTERVAL_MS }
    })

    await check('anonymous validation: wrong method/content-type/schema -> 400/405/413 with JSON {"status":"invalid"}', async () => {
      const results = []
      const add = (name, response, status, extra = {}) => {
        expectStatus(response, status, name)
        equal(bodyStatus(response), 'invalid', `${name} status body`)
        results.push({ case: name, status: response.status, ...extra })
      }
      const getRequest = await request(base, { path: '/pairing/request' })
      add('GET /pairing/request', getRequest, 405)
      equal(getRequest.headers.allow, 'POST', '405 Allow header')
      add('text/plain content type', await postRaw({ 'content-type': 'text/plain' }, '{}'), 400)
      add('malformed JSON', await pairingPost(base, 'request', null, { body: '{' }), 400)
      add('extra body field', await postRaw({}, JSON.stringify({ id: newCredential().id, secret: newCredential().secret, extra: 1 })), 400)
      add('secret with 42 characters', await postRaw({}, JSON.stringify({ id: newCredential().id, secret: 'x'.repeat(42) })), 400)
      const oversized = await postRaw({}, JSON.stringify({ id: newCredential().id, secret: newCredential().secret, pad: 'p'.repeat(1100) }))
      add('body larger than 1024 bytes', oversized, 413)
      must(String(oversized.headers.connection ?? '').toLowerCase().includes('close'), '413 response did not close the connection')
      return { cases: results, tooLargeClosesConnection: true }
    })

    await check('anonymous status/cancel for unknown credentials answer 200 {"status":"expired"} without Set-Cookie', async () => {
      const unknown = newCredential()
      const status = await pairingPost(base, 'status', unknown)
      expectStatus(status, 200, 'status for unknown credential')
      equal(bodyStatus(status), 'expired', 'unknown credential status')
      must(status.setCookies.length === 0, 'unknown credential status issued a cookie')
      const cancel = await pairingPost(base, 'cancel', unknown)
      expectStatus(cancel, 200, 'cancel for unknown credential')
      equal(bodyStatus(cancel), 'expired', 'unknown credential cancel status')
      must(cancel.setCookies.length === 0, 'unknown credential cancel issued a cookie')
      return { status: 'expired', cancel: 'expired', setCookies: 0 }
    })

    // ------------------------------------------------------- create A + cadence
    await check('pairing/request: ticket echoes applicant UUIDv4 + 43-char secret, adds 8-char code, authority, observed source IP and timings', async () => {
      const created = await createTicket(credA, { 'x-forwarded-for': '203.0.113.7', forwarded: 'for=198.51.100.9' })
      tA = created.startedAt
      ticketA = created.ticket
      const response = created.response
      expectStatus(response, 200, 'POST /pairing/request')
      must(ticketA && typeof ticketA === 'object', 'ticket response is not a JSON object')
      equal(JSON.stringify(Object.keys(ticketA).sort()), JSON.stringify(['authority', 'code', 'expiresInMs', 'id', 'pollIntervalMs', 'secret', 'sourceIp']), 'ticket keys')
      equal(ticketA.id, credA.id, 'ticket.id echo')
      equal(ticketA.secret, credA.secret, 'ticket.secret echo')
      must(UUID_PATTERN.test(credA.id), 'generated id is not a UUIDv4')
      must(SECRET_PATTERN.test(credA.secret), 'generated secret is not 43 base64url characters')
      must(PAIRING_CODE_PATTERN.test(ticketA.code), 'server pairing code does not match the 8-char unambiguous alphabet')
      equal(ticketA.authority, origin, 'ticket.authority')
      equal(ticketA.pollIntervalMs, EXPECTED_POLL_INTERVAL_MS, 'ticket.pollIntervalMs')
      must(Number.isSafeInteger(ticketA.expiresInMs) && ticketA.expiresInMs > EXPECTED_REQUEST_TTL_MS - 15_000 && ticketA.expiresInMs <= EXPECTED_REQUEST_TTL_MS, 'ticket.expiresInMs is outside the expected 300 s window')
      must(isIP(ticketA.sourceIp) !== 0, 'ticket.sourceIp is not an IP address')
      must(ticketA.sourceIp !== '203.0.113.7' && ticketA.sourceIp !== '198.51.100.9', 'X-Forwarded-For/Forwarded influenced sourceIp')
      must(String(response.headers['content-type']).startsWith('application/json'), 'ticket Content-Type is not JSON')
      equal(response.headers['cache-control'], 'no-store', 'ticket Cache-Control')
      return {
        ticketKeys: Object.keys(ticketA).sort(),
        uuidV4: true,
        secretLength: credA.secret.length,
        codeLength: ticketA.code.length,
        codeAlphabetMatches: true,
        authority: ticketA.authority,
        sourceIpIgnoredForwardedHeaders: true,
        pollIntervalMs: ticketA.pollIntervalMs,
        expiresInMs: ticketA.expiresInMs,
      }
    })

    await check('poll cadence: first status immediately after creation is HTTP 429 {"status":"slow-down"} with no cookie', async () => {
      must(Date.now() - tA < ticketA.pollIntervalMs, 'probe took longer than the poll interval before this check')
      const early = await pairingPost(base, 'status', credA)
      expectStatus(early, 429, 'immediate pairing/status')
      equal(bodyStatus(early), 'slow-down', 'immediate status body')
      must(early.setCookies.length === 0, 'slow-down response issued a cookie')
      return { status: early.status, value: 'slow-down', setCookies: 0 }
    })

    await check('creation cadence: a fresh id within 1 s is 429 busy, duplicate credentials are idempotent, a conflicting secret is 429 busy', async () => {
      const freshEarly = await pairingPost(base, 'request', newCredential())
      expectStatus(freshEarly, 429, 'fresh pairing/request inside requestIntervalMs')
      equal(bodyStatus(freshEarly), 'busy', 'early fresh request body')
      const duplicate = await pairingPost(base, 'request', credA, { headers: { 'content-type': 'application/json; charset=utf-8' } })
      expectStatus(duplicate, 200, 'duplicate pairing/request with charset content type')
      equal(duplicate.json?.id, credA.id, 'duplicate ticket id')
      equal(duplicate.json?.code, ticketA.code, 'duplicate ticket code')
      must(duplicate.json?.expiresInMs <= ticketA.expiresInMs, 'duplicate request extended the ticket expiry')
      const conflict = await pairingPost(base, 'request', { id: credA.id, secret: newCredential().secret })
      expectStatus(conflict, 429, 'same id with a different secret')
      equal(bodyStatus(conflict), 'busy', 'conflicting credential body')
      const withoutOrigin = await pairingPost(base, 'request', credA, { headers: { origin: undefined } })
      expectStatus(withoutOrigin, 200, 'duplicate pairing/request without Origin (Host-bound non-browser request)')
      equal(withoutOrigin.json?.code, ticketA.code, 'no-Origin duplicate code')
      const httpsOrigin = origin.replace(/^http:/, 'https:')
      const schemeAgnostic = await pairingPost(base, 'request', credA, { headers: { origin: httpsOrigin } })
      expectStatus(schemeAgnostic, 200, 'duplicate pairing/request with https Origin on http Host (TLS-proxy origin fence)')
      equal(schemeAgnostic.json?.code, ticketA.code, 'https-Origin duplicate code')
      return {
        freshIdInsideWindow: 429,
        duplicateWithCharset: 200,
        duplicateSameCode: true,
        duplicateDidNotExtendExpiry: true,
        conflictingSecret: 429,
        noOriginAcceptedByHostOnlyFence: true,
        httpsOriginAcceptedByFence: true,
      }
    })

    await check('credential binding: wrong secret and a different accepted Host authority both return 200 {"status":"expired"} without cookie', async () => {
      const wrongSecret = await pairingPost(base, 'status', { id: credA.id, secret: newCredential().secret })
      expectStatus(wrongSecret, 200, 'status with wrong secret')
      equal(bodyStatus(wrongSecret), 'expired', 'wrong secret status')
      must(wrongSecret.setCookies.length === 0, 'wrong secret issued a cookie')
      const alternateHost = `127.0.0.1:${service.port}`
      const wrongAuthority = await request(base, {
        method: 'POST',
        path: '/pairing/status',
        headers: {
          'content-type': 'application/json',
          host: alternateHost,
          origin: `http://${alternateHost}`,
          'sec-fetch-site': 'same-origin',
        },
        body: JSON.stringify({ id: credA.id, secret: credA.secret }),
      })
      expectStatus(wrongAuthority, 200, 'status under alternate accepted Host authority')
      equal(bodyStatus(wrongAuthority), 'expired', 'alternate-authority status')
      must(wrongAuthority.setCookies.length === 0, 'alternate-authority status issued a cookie')
      return { wrongSecret: 'expired', alternateAuthority: alternateHost, alternateAuthorityStatus: 'expired' }
    })

    // ------------------------------------------------------------ owner approve
    await check('owner list: pairingRequests shows exactly the same id, code, authority and sourceIp with a live expiry', async () => {
      const listed = await ownerRpc(base, ownerCookie, OWNER_RPC.list, {})
      expectStatus(listed, 200, 'owner pairingRequests after create')
      const rows = listed.result?.value?.requests
      must(Array.isArray(rows) && rows.length === 1, `expected exactly one pending row, got ${Array.isArray(rows) ? rows.length : 'non-array'}`)
      const row = rows[0]
      equal(JSON.stringify(Object.keys(row).sort()), JSON.stringify(['authority', 'code', 'expiresInMs', 'id', 'sourceIp']), 'pending row keys (no secret)')
      equal(row.id, credA.id, 'owner row id')
      equal(row.code, ticketA.code, 'owner row code')
      equal(row.authority, origin, 'owner row authority')
      equal(row.sourceIp, ticketA.sourceIp, 'owner row sourceIp')
      must(Number.isSafeInteger(row.expiresInMs) && row.expiresInMs > 0, 'owner row expiry is not live')
      return {
        pendingCount: rows.length,
        ownerRowKeys: Object.keys(row).sort(),
        sameCodeAsApplicant: true,
        sameAuthority: true,
        sameSourceIp: true,
        pendingRowHasNoSecret: true,
        pollIntervalMs: listed.result?.value?.pollIntervalMs,
      }
    })

    await check('approval: decidePairing allow commits once, clears the pending list, and a retry with deny keeps the first decision', async () => {
      const allow = await ownerRpc(base, ownerCookie, OWNER_RPC.decide, { id: credA.id, decision: 'allow' })
      expectStatus(allow, 200, 'decidePairing allow')
      must(allow.result?.ok === true, 'decidePairing allow not ok')
      equal(allow.result.value, 'approved', 'decidePairing allow value')
      const retryDeny = await ownerRpc(base, ownerCookie, OWNER_RPC.decide, { id: credA.id, decision: 'deny' })
      expectStatus(retryDeny, 200, 'decidePairing retry')
      equal(retryDeny.result?.value, 'approved', 'first decision retained')
      const listed = await ownerRpc(base, ownerCookie, OWNER_RPC.list, {})
      equal(listed.result?.value?.requests?.length, 0, 'pending count after approval')
      return { decision: 'approved', firstDecisionRetained: true, pendingCountAfterApproval: 0 }
    })

    // ----------------------------------------------------------- cookie delivery
    await check('cookie delivery: status after pollIntervalMs -> 200 completed with one v2 Set-Cookie bound to the authority (30 days)', async () => {
      await sleepUntil(tA + ticketA.pollIntervalMs + 350, 'poll window')
      const status = await pairingPost(base, 'status', credA)
      expectStatus(status, 200, 'approved pairing/status')
      equal(JSON.stringify(Object.keys(status.json ?? {}).sort()), JSON.stringify(['status']), 'completed body keys (cookie is not in the body)')
      equal(bodyStatus(status), 'completed', 'completed status')
      equal(status.setCookies.length, 1, 'Set-Cookie count on completed status')
      const setCookie = status.setCookies[0]
      const { parsed } = assertSessionCookieAttributes(setCookie, remoteCookieName(origin), { secure: false })
      remoteV2 = `${parsed.name}=${parsed.value}`
      decodedV2 = decodeRemoteCookie(remoteV2)
      equal(decodedV2.version, 'v2', 'Remote cookie version prefix')
      equal(decodedV2.payload.version, 2, 'Remote cookie payload version')
      equal(decodedV2.payload.authority, origin, 'Remote cookie payload authority')
      equal(decodedV2.signatureLength, 43, 'Remote cookie signature length')
      must(UUID_PATTERN.test(decodedV2.payload.deviceId ?? ''), 'Remote cookie payload deviceId is not a UUID')
      must(typeof decodedV2.payload.deviceKind === 'string', 'Remote cookie payload deviceKind is missing')
      equal(decodedV2.payload.expiresAt - decodedV2.payload.issuedAt, EXPECTED_COOKIE_MAX_AGE_DAYS * DAY_MS, 'Remote cookie lifetime ms')
      must(decodedV2.payload.issuedAt <= Date.now() + 1000, 'Remote cookie issuedAt is in the future')
      const expiresAttr = cookieAttr(parseSetCookie(setCookie).attributes, 'Expires')
      const expiresMs = Date.parse(expiresAttr.slice('Expires='.length))
      must(Math.abs(expiresMs - decodedV2.payload.expiresAt) < 2000, 'Set-Cookie Expires does not match the signed payload expiry')
      lastPollAtA = Date.now()
      return {
        setCookies: 1,
        cookieNameMatchesAuthorityHash: true,
        version: 'v2',
        payloadKeys: Object.keys(decodedV2.payload).sort(),
        attributeNames: parseSetCookie(setCookie).attributes.map((attribute) => attribute.split('=')[0]),
        lifetimeDays: EXPECTED_COOKIE_MAX_AGE_DAYS,
        authorityBound: true,
        secure: false,
      }
    })

    await check('cookie access: root GET/HEAD are 200; no cookie is 401; same cookie with another Host authority is 401; RPC accepts pairing cookie', async () => {
      const root = await request(base, { path: '/', headers: { cookie: remoteV2, 'sec-fetch-site': 'same-origin', accept: 'text/html' } })
      expectStatus(root, 200, 'GET / with Remote pairing cookie')
      must(String(root.headers['content-type']).startsWith('text/html') && root.text.includes('<title>DeepSeek Harness</title>'), 'Remote cookie did not open the application index')
      const head = await request(base, { method: 'HEAD', path: '/', headers: { cookie: remoteV2 } })
      expectStatus(head, 200, 'HEAD / with Remote pairing cookie')
      const anonymous = await request(base, { path: '/', headers: { accept: 'text/html' } })
      expectStatus(anonymous, 401, 'GET / without cookie after pairing')
      const alternateHost = `127.0.0.1:${service.port}`
      const otherAuthority = await request(base, {
        path: '/',
        headers: { host: alternateHost, origin: `http://${alternateHost}`, 'sec-fetch-site': 'same-origin', cookie: remoteV2, accept: 'text/html' },
      })
      expectStatus(otherAuthority, 401, 'GET / with Remote cookie under another Host authority')
      const rpc = await ownerRpc(base, remoteV2, OWNER_RPC.list, {})
      expectStatus(rpc, 200, 'pairingRequests with Remote pairing cookie')
      must(rpc.result?.ok === true, 'Remote cookie did not obtain an owner RPC response')
      return { root: 200, head: 200, anonymousRoot: 401, otherAuthorityRoot: 401, ownerRpcWithPairingCookie: 200 }
    })

    await check('WebSocket /api/remote.mux: cookie + same Origin upgrades 101; no cookie is 401; foreign Origin is 403', async () => {
      const ok = await wsHandshake(base, { cookie: remoteV2, origin })
      must(ok.upgraded === true, `authenticated WebSocket did not upgrade (${JSON.stringify(ok)})`)
      equal(ok.status, 101, 'WebSocket status')
      equal(ok.secWebSocketAccept, true, 'WebSocket Sec-WebSocket-Accept present')
      const anonymous = await wsHandshake(base, { origin })
      must(anonymous.upgraded === false, 'unauthenticated WebSocket upgraded')
      equal(anonymous.status, 401, 'unauthenticated WebSocket status')
      must(anonymous.body === 'unauthorized', 'unauthenticated WebSocket body is not unauthorized')
      const foreign = await wsHandshake(base, { cookie: remoteV2, origin: 'http://evil.example' })
      must(foreign.upgraded === false, 'foreign-Origin WebSocket upgraded')
      equal(foreign.status, 403, 'foreign-Origin WebSocket status')
      must(foreign.body === 'forbidden', 'foreign-Origin WebSocket body is not forbidden')
      return { authenticatedUpgrade: 101, secWebSocketAccept: true, noCookie: 401, foreignOrigin: 403 }
    })

    await check('completed re-delivery: immediate poll 429 slow-down; cancel returns the same cookie; a later status returns the same cookie', async () => {
      must(Date.now() - lastPollAtA < ticketA.pollIntervalMs, 'probe took longer than the poll interval before re-delivery check')
      const slow = await pairingPost(base, 'status', credA)
      expectStatus(slow, 429, 'immediate status after completed')
      equal(bodyStatus(slow), 'slow-down', 'post-completion rapid poll')
      must(slow.setCookies.length === 0, 'slow-down after completion issued a cookie')
      const cancel = await pairingPost(base, 'cancel', credA)
      expectStatus(cancel, 200, 'cancel after completed')
      equal(bodyStatus(cancel), 'completed', 'cancel after completed status')
      equal(cancel.setCookies.length, 1, 'cancel after completed Set-Cookie count')
      equal(cookiePair(cancel.setCookies[0]), remoteV2, 'cancel after completed returned the same cookie')
      await sleepUntil(Date.now() + ticketA.pollIntervalMs + 350)
      const later = await pairingPost(base, 'status', credA)
      expectStatus(later, 200, 'status re-delivery after interval')
      equal(bodyStatus(later), 'completed', 'status re-delivery body')
      equal(later.setCookies.length, 1, 'status re-delivery Set-Cookie count')
      equal(cookiePair(later.setCookies[0]), remoteV2, 'status re-delivery returned the same cookie')
      return { rapidPollAfterCompleted: 429, cancelAfterCompleted: 'completed', sameCookieOnCancel: true, laterStatus: 'completed', sameCookieOnLaterStatus: true }
    })

    await check('owner RPC validation: bad decision -> gateway/input-invalid; missing/extra args -> gateway/arguments-invalid; unknown id -> unavailable; unknown endpoint -> 404', async () => {
      const invalid = await ownerRpc(base, ownerCookie, OWNER_RPC.decide, { id: credA.id, decision: 'maybe' })
      expectStatus(invalid, 200, 'decidePairing invalid decision HTTP')
      equal(invalid.result?.ok, false, 'invalid decision result.ok')
      equal(invalid.result?.error?.code, 'gateway/input-invalid', 'invalid decision error code')
      const missing = await ownerRpc(base, ownerCookie, OWNER_RPC.decide, { id: credA.id })
      equal(missing.result?.error?.code, 'gateway/arguments-invalid', 'missing decision error code')
      const extra = await ownerRpc(base, ownerCookie, OWNER_RPC.decide, { id: credA.id, decision: 'allow', signal: 'x' })
      equal(extra.result?.error?.code, 'gateway/arguments-invalid', 'extra signal arg error code')
      const unknownId = await ownerRpc(base, ownerCookie, OWNER_RPC.decide, { id: newCredential().id, decision: 'allow' })
      equal(unknownId.result?.ok, true, 'unknown id result.ok')
      equal(unknownId.result?.value, 'unavailable', 'unknown id decision value')
      const unknownEndpoint = await ownerRpc(base, ownerCookie, 'remoteConnection/nope', {})
      expectStatus(unknownEndpoint, 404, 'unknown RPC endpoint')
      must(unknownEndpoint.text === 'not found', 'unknown RPC endpoint body is not not found')
      return { invalidDecision: 'gateway/input-invalid', missingArg: 'gateway/arguments-invalid', extraArg: 'gateway/arguments-invalid', unknownId: 'unavailable', unknownEndpoint: 404 }
    })

    // -------------------------------------------------------------- deny flow
    await check('deny flow: fresh ticket listed, denied, first decision retained, pending list cleared; status/cancel return denied without a cookie', async () => {
      const created = await createTicket(credB)
      const tB = created.startedAt
      expectStatus(created.response, 200, 'create B')
      const wrongAuthority = await request(base, {
        method: 'POST', path: '/pairing/status',
        headers: { 'content-type': 'application/json', host: `127.0.0.1:${service.port}`, origin: `http://127.0.0.1:${service.port}`, 'sec-fetch-site': 'same-origin' },
        body: JSON.stringify({ id: credB.id, secret: credB.secret }),
      })
      expectStatus(wrongAuthority, 200, 'B status under alternate authority')
      equal(bodyStatus(wrongAuthority), 'expired', 'B alternate-authority status')
      const listed = await ownerRpc(base, ownerCookie, OWNER_RPC.list, {})
      const rowB = listed.result?.value?.requests?.find((row) => row.id === credB.id)
      must(rowB !== undefined, 'B is not in the owner pending list')
      equal(rowB.code, created.ticket.code, 'B owner row code')
      const deny = await ownerRpc(base, ownerCookie, OWNER_RPC.decide, { id: credB.id, decision: 'deny' })
      equal(deny.result?.value, 'denied', 'B decision')
      const retryAllow = await ownerRpc(base, ownerCookie, OWNER_RPC.decide, { id: credB.id, decision: 'allow' })
      equal(retryAllow.result?.value, 'denied', 'B first decision retained')
      const after = await ownerRpc(base, ownerCookie, OWNER_RPC.list, {})
      equal(after.result?.value?.requests?.length, 0, 'pending count after deny')
      await sleepUntil(tB + created.ticket.pollIntervalMs + 350)
      const denied = await pairingPost(base, 'status', credB)
      expectStatus(denied, 200, 'status for denied B')
      equal(bodyStatus(denied), 'denied', 'denied B status')
      must(denied.setCookies.length === 0, 'denied status issued a cookie')
      const cancelled = await pairingPost(base, 'cancel', credB)
      expectStatus(cancelled, 200, 'cancel after denied B')
      equal(bodyStatus(cancelled), 'denied', 'cancel after denied leaves denied')
      must(cancelled.setCookies.length === 0, 'cancel after denied issued a cookie')
      return { ownerListed: true, decision: 'denied', firstDecisionRetained: true, listCleared: true, status: 'denied', cancelAfterDenied: 'denied', setCookies: 0 }
    })

    // ------------------------------------------------------------ cancel flow
    await check('cancel flow: cancel is idempotent, removes the pending row, makes decide unavailable, and status later reports cancelled without cookie', async () => {
      const created = await createTicket(credC)
      const tC = created.startedAt
      expectStatus(created.response, 200, 'create C')
      const first = await pairingPost(base, 'cancel', credC)
      const cancelAt = Date.now()
      expectStatus(first, 200, 'cancel C')
      equal(bodyStatus(first), 'cancelled', 'cancel C body')
      must(first.setCookies.length === 0, 'cancel C issued a cookie')
      const second = await pairingPost(base, 'cancel', credC)
      equal(bodyStatus(second), 'cancelled', 'second cancel C body')
      const decide = await ownerRpc(base, ownerCookie, OWNER_RPC.decide, { id: credC.id, decision: 'allow' })
      equal(decide.result?.value, 'unavailable', 'decide after cancellation')
      const listed = await ownerRpc(base, ownerCookie, OWNER_RPC.list, {})
      equal(listed.result?.value?.requests?.length, 0, 'pending count after cancel C')
      await sleepUntil(cancelAt + created.ticket.pollIntervalMs + 350)
      const status = await pairingPost(base, 'status', credC)
      expectStatus(status, 200, 'status for cancelled C')
      equal(bodyStatus(status), 'cancelled', 'cancelled C status')
      must(status.setCookies.length === 0, 'cancelled C status issued a cookie')
      return { cancel: 'cancelled', repeatedCancel: 'cancelled', decideAfterCancel: 'unavailable', pendingCleared: true, statusLater: 'cancelled', setCookies: 0, tC }
    })

    // ------------------------------------------- approval withdrawn before pickup
    await check('approval is withdrawable before collection: approve -> cancel returns cancelled, decide returns unavailable, status stays cancelled without cookie', async () => {
      const created = await createTicket(credD)
      expectStatus(created.response, 200, 'create D')
      const listed = await ownerRpc(base, ownerCookie, OWNER_RPC.list, {})
      must(listed.result?.value?.requests?.some((row) => row.id === credD.id), 'D is not in the owner pending list')
      const allow = await ownerRpc(base, ownerCookie, OWNER_RPC.decide, { id: credD.id, decision: 'allow' })
      equal(allow.result?.value, 'approved', 'D approval')
      const cancel = await pairingPost(base, 'cancel', credD)
      const cancelAt = Date.now()
      expectStatus(cancel, 200, 'cancel approved-but-uncollected D')
      equal(bodyStatus(cancel), 'cancelled', 'cancel approved D body')
      must(cancel.setCookies.length === 0, 'cancel approved D issued a cookie')
      const decide = await ownerRpc(base, ownerCookie, OWNER_RPC.decide, { id: credD.id, decision: 'allow' })
      equal(decide.result?.value, 'unavailable', 'decide after withdrawing approval')
      const after = await ownerRpc(base, ownerCookie, OWNER_RPC.list, {})
      equal(after.result?.value?.requests?.length, 0, 'pending count after D cancel')
      await sleepUntil(cancelAt + created.ticket.pollIntervalMs + 350)
      const status = await pairingPost(base, 'status', credD)
      expectStatus(status, 200, 'status for withdrawn D')
      equal(bodyStatus(status), 'cancelled', 'withdrawn D status')
      must(status.setCookies.length === 0, 'withdrawn D issued a cookie')
      return { approval: 'approved', cancelBeforePickup: 'cancelled', decideAfterCancel: 'unavailable', statusLater: 'cancelled', setCookies: 0 }
    })

    // --------------------------------------------------------- v3 cookie renewal
    await check('renewal: collecting a new approval while presenting the v2 cookie yields a v3 cookie that preserves identity/loginAt and extends expiry', async () => {
      const created = await createTicket(credE)
      expectStatus(created.response, 200, 'create E')
      const allow = await ownerRpc(base, ownerCookie, OWNER_RPC.decide, { id: credE.id, decision: 'allow' })
      equal(allow.result?.value, 'approved', 'E approval')
      await sleepUntil(created.startedAt + created.ticket.pollIntervalMs + 350)
      const status = await pairingPost(base, 'status', credE, { headers: { cookie: remoteV2 } })
      expectStatus(status, 200, 'status E with existing v2 cookie')
      equal(bodyStatus(status), 'completed', 'E completed status')
      equal(status.setCookies.length, 1, 'E Set-Cookie count')
      const setCookie = status.setCookies[0]
      const { parsed } = assertSessionCookieAttributes(setCookie, remoteCookieName(origin), { secure: false })
      const remoteV3 = `${parsed.name}=${parsed.value}`
      const decodedV3 = decodeRemoteCookie(remoteV3)
      equal(decodedV3.version, 'v3', 'renewed cookie prefix')
      equal(decodedV3.payload.version, 3, 'renewed cookie payload version')
      equal(decodedV3.payload.authority, origin, 'renewed cookie authority')
      equal(decodedV3.payload.loginAt, decodedV2.payload.issuedAt, 'renewed loginAt equals original issuedAt')
      equal(decodedV3.payload.deviceId, decodedV2.payload.deviceId, 'renewed deviceId')
      equal(decodedV3.payload.loginKey.length, 43, 'renewed loginKey length')
      equal(decodedV3.payload.expiresAt - decodedV3.payload.issuedAt, EXPECTED_COOKIE_MAX_AGE_DAYS * DAY_MS, 'renewed lifetime ms')
      must(decodedV3.payload.expiresAt > decodedV2.payload.expiresAt, 'renewal did not extend the absolute expiry')
      const v3Root = await request(base, { path: '/', headers: { cookie: remoteV3, 'sec-fetch-site': 'same-origin', accept: 'text/html' } })
      expectStatus(v3Root, 200, 'GET / with renewed v3 cookie')
      const v2Root = await request(base, { path: '/', headers: { cookie: remoteV2, 'sec-fetch-site': 'same-origin', accept: 'text/html' } })
      expectStatus(v2Root, 200, 'GET / with old v2 cookie')
      const rpc = await ownerRpc(base, remoteV3, OWNER_RPC.list, {})
      expectStatus(rpc, 200, 'owner RPC with renewed v3 cookie')
      return {
        version: 'v3',
        payloadKeys: Object.keys(decodedV3.payload).sort(),
        loginAtPreserved: true,
        deviceIdPreserved: true,
        loginKeyLength: decodedV3.payload.loginKey.length,
        lifetimeDays: EXPECTED_COOKIE_MAX_AGE_DAYS,
        expiryExtended: true,
        oldV2StillValid: true,
        v3Root: 200,
      }
    })

    // ------------------------------------------------------------ optional expiry
    if (options.withExpiry) {
      await check('expiry: after the default 300 s TTL, status is expired, the owner list drops it, decide is unavailable, cancel is expired, and the same credential can be re-created', async () => {
        const credZ = newCredential()
        const created = await createTicket(credZ)
        expectStatus(created.response, 200, 'create Z')
        const tZ = created.startedAt
        const before = await ownerRpc(base, ownerCookie, OWNER_RPC.list, {})
        must(before.result?.value?.requests?.some((row) => row.id === credZ.id), 'Z is not pending right after creation')
        const waitUntil = tZ + created.ticket.expiresInMs + 1_500
        console.log(`      … waiting ${((waitUntil - Date.now()) / 1000).toFixed(1)} s for the default 300 s pairing TTL (--with-expiry)`)
        await sleepUntil(waitUntil)
        const status = await pairingPost(base, 'status', credZ)
        expectStatus(status, 200, 'status after TTL')
        equal(bodyStatus(status), 'expired', 'expired ticket status')
        must(status.setCookies.length === 0, 'expired status issued a cookie')
        const after = await ownerRpc(base, ownerCookie, OWNER_RPC.list, {})
        must(!after.result?.value?.requests?.some((row) => row.id === credZ.id), 'expired ticket is still listed')
        const decide = await ownerRpc(base, ownerCookie, OWNER_RPC.decide, { id: credZ.id, decision: 'allow' })
        equal(decide.result?.value, 'unavailable', 'decide after expiry')
        const cancel = await pairingPost(base, 'cancel', credZ)
        expectStatus(cancel, 200, 'cancel after expiry')
        equal(bodyStatus(cancel), 'expired', 'cancel after expiry status')
        must(cancel.setCookies.length === 0, 'cancel after expiry issued a cookie')
        const recreated = await pairingPost(base, 'request', credZ)
        expectStatus(recreated, 200, 're-create same credential after expiry')
        must(PAIRING_CODE_PATTERN.test(recreated.json?.code ?? ''), 're-created ticket has no valid code')
        const cleanup = await pairingPost(base, 'cancel', credZ)
        equal(bodyStatus(cleanup), 'cancelled', 'cleanup cancel of re-created ticket')
        return {
          waitedMs: Date.now() - tZ,
          statusAfterTtl: 'expired',
          setCookies: 0,
          removedFromOwnerList: true,
          decideAfterExpiry: 'unavailable',
          cancelAfterExpiry: 'expired',
          recreated: 200,
          codeChanged: recreated.json?.code !== created.ticket.code,
          pendingRowHadNoSecret: true,
        }
      })
    }

    console.log('\nEVENT: ownership approval itself was performed through the official owner Remote RPC (`remoteConnection/decidePairing`) using the owner session obtained from the official launch token; no UI or protocol check was bypassed.')
  } catch (error) {
    aborted = redactLaunchToken(error instanceof Error ? error.message : String(error))
    console.error(`probe aborted: ${aborted}`)
  } finally {
    if (service?.stop) {
      try { await service.stop() } catch (error) { console.error(`probe: cleanup warning: ${redactLaunchToken(String(error))}`) }
    }
    const total = checks.length
    const passed = checks.filter((item) => item.ok).length
    const failed = total - passed
    const durationMs = Date.now() - runStartedAt
    const report = {
      probe: 'dsh-pairing-probe',
      probeVersion: SCRIPT_VERSION,
      generatedAt: new Date().toISOString(),
      node: process.version,
      platform: `${process.platform} ${process.arch}`,
      service: service ? {
        mode: service.mode,
        origin: service.origin,
        host: service.host,
        port: service.port,
        requestedPort: service.requestedPort,
        fallbackPort: Boolean(service.fallbackPort),
        isolatedHome: service.mode === 'launched',
        launcher: service.launcher ?? null,
      } : null,
      flags: { withExpiry: options.withExpiry, attach: options.attach ? origin : null },
      aborted,
      summary: { total, passed, failed, durationMs },
      checks,
    }
    if (options.reportEnabled) {
      try {
        const reportPath = resolve(options.report)
        mkdirSync(dirname(reportPath), { recursive: true })
        writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`)
        console.log(`\nreport (secret-free): ${reportPath}`)
      } catch (error) {
        console.error(`probe: could not write report: ${error.message}`)
      }
    }
    console.log(`${passed}/${total} checks passed in ${(durationMs / 1000).toFixed(1)} s${failed > 0 ? ` — ${failed} failed` : ''}`)
    if (failed > 0) console.log(`failed: ${checks.filter((item) => !item.ok).map((item) => item.name).join(' | ')}`)
    if (aborted) console.log(`aborted: ${aborted}`)
    if (service?.mode === 'launched' && options.keep) console.log(`kept isolated DSH_HOME: ${service.home} (sanitized logs in ${service.runtime})`)
  }
  return checks.length > 0 && checks.every((item) => item.ok) && aborted === null ? 0 : 1
}

process.exitCode = await main()
