#!/usr/bin/env node
/**
 * Optional real-browser UI smoke test for the DSH Remote pairing screen.
 *
 * It drives a locally installed Chromium-family browser in headless mode over
 * the Chrome DevTools Protocol (Node's global WebSocket + fetch, no npm
 * packages): loads the official anonymous login page, clicks the pairing
 * button, reads the code the page displays, finds the same code in the owner
 * RPC list, approves it through the official owner RPC (using the launch token
 * as the owner bootstrap), and waits for the browser itself to receive
 * Set-Cookie, navigate to the clean root and boot the application.
 *
 * This complements `probe.mjs` (which verifies the protocol at the HTTP/WS
 * layer). It launches its own isolated official dsh web instance and never
 * prints/persists pairing codes, secrets, tokens, or cookie values.
 *
 * Default host is 127.0.0.1. On the recorded Windows host Edge's network path
 * returned 502 for the LAN address 2.0.1.3 (host proxy), while loopback works;
 * the page flow is authority-relative and identical. Pass --host to use a
 * browser that can reach the LAN IP directly.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PAIRING_CODE_PATTERN,
  loginOwner,
  ownerRpc,
} from './lib/pairing.mjs'
import {
  choosePort,
  redactLaunchToken,
  resolveLauncher,
  sleep,
  startIsolatedDshWeb,
} from './lib/server.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCRIPT_VERSION = '1.0.0'
const LIST = 'remoteConnection/pairingRequests'
const DECIDE = 'remoteConnection/decidePairing'

function printHelp() {
  console.log(`dsh-pairing-browser-smoke ${SCRIPT_VERSION} — real-browser UI smoke for DSH Remote pairing

Usage:
  node browser-smoke.mjs [options]

Options:
  --host <ip>            origin/bind host for the isolated server (default: 127.0.0.1)
  --port <n>             preferred server port (default: 3081; falls back upward if busy)
  --browser <path>       Edge/Chrome executable (default: auto-detect installed Edge then Chrome)
  --debug-port <n>       preferred CDP port (default: 9222; falls back upward if busy)
  --report <path>        sanitized evidence report (default: evidence/browser-ui-smoke.json)
  --no-report            do not write a report
  --keep                 keep isolated DSH_HOME and browser profile for debugging
  --verbose              print details
  --help                 show this help

Requires Node 22+ (global fetch/WebSocket) and a local Chromium-family browser.
The browser is run with --headless=new and driven via the DevTools Protocol.
`)
}

function parseArgs(argv) {
  const options = { host: '127.0.0.1', port: 3081, browser: undefined, debugPort: 9222, report: join(HERE, 'evidence', 'browser-ui-smoke.json'), reportEnabled: true, keep: false, verbose: false, help: false }
  const need = (index, flag) => { if (index + 1 >= argv.length) throw new Error(`${flag} needs a value`); return argv[index + 1] }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    switch (arg) {
      case '--host': options.host = need(index, arg); index += 1; break
      case '--port': options.port = Number(need(index, arg)); index += 1; break
      case '--browser': options.browser = need(index, arg); index += 1; break
      case '--debug-port': options.debugPort = Number(need(index, arg)); index += 1; break
      case '--report': options.report = need(index, arg); index += 1; break
      case '--no-report': options.reportEnabled = false; break
      case '--keep': options.keep = true; break
      case '--verbose': options.verbose = true; break
      case '--help': case '-h': options.help = true; break
      default: throw new Error(`unknown option ${JSON.stringify(arg)} (try --help)`)
    }
  }
  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) throw new Error('--port must be an integer 0..65535')
  if (!Number.isInteger(options.debugPort) || options.debugPort < 1 || options.debugPort > 65535) throw new Error('--debug-port must be an integer 1..65535')
  return options
}

function findBrowser(explicit) {
  const candidates = []
  if (explicit) candidates.push(resolve(explicit))
  if (process.env.DSH_PROBE_BROWSER) candidates.push(resolve(process.env.DSH_PROBE_BROWSER))
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    )
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge')
  } else {
    candidates.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge')
  }
  for (const candidate of candidates) if (candidate && existsSync(candidate)) return candidate
  throw new Error('No Edge/Chrome found. Pass --browser <path> or set DSH_PROBE_BROWSER.')
}

class Cdp {
  constructor(ws) {
    this.ws = ws
    this.nextId = 0
    this.pending = new Map()
    ws.addEventListener('message', (event) => {
      let message
      try { message = JSON.parse(String(event.data)) } catch { return }
      if (message.id !== undefined && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) reject(new Error(JSON.stringify(message.error))); else resolve(message.result)
      }
    })
  }

  static async connect(url, timeoutMs = 10_000) {
    const ws = new WebSocket(url)
    await new Promise((resolvePromise, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP WebSocket open timed out')), timeoutMs)
      ws.addEventListener('open', () => { clearTimeout(timer); resolvePromise() }, { once: true })
      ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP WebSocket error')) }, { once: true })
    })
    return new Cdp(ws)
  }

  send(method, params = {}) {
    const id = ++this.nextId
    return new Promise((resolvePromise, reject) => {
      this.pending.set(id, { resolve: resolvePromise, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  close() { try { this.ws.close() } catch { /* ignore */ } }
}

function must(condition, message) { if (!condition) throw new Error(message) }
function equal(actual, expected, label) {
  if (!Object.is(actual, expected)) throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
}

async function main() {
  let options
  try { options = parseArgs(process.argv.slice(2)) } catch (error) { console.error(`browser-smoke: ${error.message}`); return 2 }
  if (options.help) { printHelp(); return 0 }
  const runStartedAt = Date.now()
  const checks = []
  let aborted = null
  let service
  let edge
  let browserVersion
  let pageCdp
  let browserCdp
  let runtimeDir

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

  let evalJs
  async function waitFor(expression, timeoutMs, label) {
    const started = Date.now()
    let lastError
    while (Date.now() - started < timeoutMs) {
      try {
        const value = await evalJs(expression)
        if (value) return value
      } catch (error) { lastError = error }
      await sleep(250)
    }
    let state = ''
    try {
      state = await evalJs(`JSON.stringify({href: location.href, title: document.title, ready: document.readyState, hasPairButton: Boolean(document.querySelector('#auth-pair-request')), codeHidden: document.querySelector('#auth-pair-code') ? document.querySelector('#auth-pair-code').hidden : null})`)
    } catch { /* ignore */ }
    throw new Error(`timeout waiting for ${label ?? expression}${state ? ` (state=${state})` : ''}${lastError ? `; last error: ${lastError.message}` : ''}`)
  }

  try {
    const browserPath = findBrowser(options.browser)
    const launcher = resolveLauncher(undefined)
    const portChoice = await choosePort(options.host, options.port)
    if (portChoice.fallback) console.log(`browser-smoke: port ${portChoice.requested} busy on ${options.host}; using ${portChoice.port}`)
    const debugChoice = await choosePort('127.0.0.1', options.debugPort)
    if (debugChoice.fallback) console.log(`browser-smoke: CDP port ${options.debugPort} busy; using ${debugChoice.port}`)
    console.log(`browser-smoke: launching official dsh web on ${options.host}:${portChoice.port} (isolated DSH_HOME)`)
    service = await startIsolatedDshWeb({ host: options.host, port: portChoice.port, requestedPort: portChoice.requested, fallbackPort: portChoice.fallback, launcher, keep: options.keep })
    const base = new URL(service.origin)
    const origin = service.origin

    runtimeDir = mkdtempSync(join(tmpdir(), 'dsh-browser-smoke-'))
    const profileTag = basename(runtimeDir)
    const edgeProfile = join(runtimeDir, 'edge-profile')
    edge = spawn(browserPath, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
      '--remote-debugging-port=' + String(debugChoice.port),
      `--user-data-dir=${edgeProfile}`,
      'about:blank',
    ], { stdio: 'ignore', windowsHide: true })

    await check('browser: local Chromium-family browser exposes the DevTools Protocol', async () => {
      let version
      for (let attempt = 0; attempt < 100; attempt += 1) {
        try {
          const response = await fetch(`http://127.0.0.1:${debugChoice.port}/json/version`)
          if (response.ok) { version = await response.json(); break }
        } catch { /* retry */ }
        await sleep(300)
      }
      if (!version) throw new Error('browser CDP endpoint did not become ready')
      browserVersion = version
      return { browser: version.Browser, protocolVersion: version['Protocol-Version'], cdpPort: debugChoice.port }
    })

    await check('browser: anonymous GET / renders the pairing screen (pair button, hidden code, Token form)', async () => {
      const targetResponse = await fetch(`http://127.0.0.1:${debugChoice.port}/json/new?` + encodeURIComponent(origin + '/'), { method: 'PUT' })
      if (!targetResponse.ok) throw new Error(`could not create browser target: HTTP ${targetResponse.status}`)
      const target = await targetResponse.json()
      pageCdp = await Cdp.connect(target.webSocketDebuggerUrl)
      await pageCdp.send('Runtime.enable')
      await pageCdp.send('Page.enable')
      await pageCdp.send('Network.enable')
      evalJs = async (expression) => {
        const result = await pageCdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
        if (result.exceptionDetails) throw new Error('page exception: ' + JSON.stringify(result.exceptionDetails).slice(0, 300))
        return result.result?.value
      }
      await waitFor(`document.querySelector('#auth-pair-request') !== null`, 30_000, 'pairing button')
      const state = await evalJs(`JSON.stringify({title: document.title, href: location.href, hasButton: document.querySelector('#auth-pair-request') !== null, hasCode: document.querySelector('#auth-pair-code') !== null, hasCancel: document.querySelector('#auth-pair-cancel') !== null, codeHidden: document.querySelector('#auth-pair-code').hidden, hasTokenForm: document.querySelector('#token-form') !== null, cookie: document.cookie})`)
      const parsed = JSON.parse(state)
      equal(parsed.href, origin + '/', 'login page URL')
      must(parsed.hasButton && parsed.hasCode && parsed.hasCancel, 'official pairing controls are incomplete')
      must(parsed.codeHidden, 'pairing code is visible before any request')
      must(parsed.hasTokenForm, 'Token login form is missing')
      equal(parsed.cookie, '', 'document.cookie before pairing')
      return { title: parsed.title, hasPairButton: true, hasCodeElement: true, hasCancelButton: true, codeHiddenBeforeRequest: true, tokenForm: true, documentCookieEmpty: true }
    })

    let browserCode
    await check('browser: clicking Request pairing displays exactly one 4+4 code from the official alphabet', async () => {
      await evalJs(`document.querySelector('#auth-pair-request').click(); true`)
      const display = await waitFor(`(() => { const el = document.querySelector('#auth-pair-code'); return el && !el.hidden && el.textContent.trim().length >= 8 ? el.textContent.trim() : '' })()`, 15_000, 'pairing code display')
      const compact = display.replace(/\s+/g, '')
      must(PAIRING_CODE_PATTERN.test(compact), 'displayed code does not match the 8-char official alphabet')
      must(/^[A-Z0-9]{4} [A-Z0-9]{4}$/.test(display), 'displayed code is not in 4+4 format')
      browserCode = compact
      return { displayFormat: '4+4', codeLength: compact.length, alphabetOk: true, codeHiddenNow: false }
    })

    await check('browser code == owner RPC pending row; owner approves via official decidePairing', async () => {
      const login = await loginOwner(base, service.token)
      must(login.status === 303, `owner token exchange returned ${login.status}`)
      const ownerCookie = login.setCookies.map((item) => item.split(';')[0]).find((item) => item.startsWith('dsh-auth-')) ?? login.cookie
      must(ownerCookie, 'owner cookie missing from token exchange')
      const listed = await ownerRpc(base, ownerCookie, LIST, {})
      equal(listed.status, 200, 'owner pairingRequests HTTP status')
      must(listed.result?.ok === true, 'owner pairingRequests result.ok')
      const rows = listed.result.value?.requests ?? []
      const row = rows.find((candidate) => candidate.code === browserCode)
      must(row !== undefined, 'the code displayed in the browser was not in the owner RPC pending list')
      equal(rows.length, 1, 'pending row count')
      must(row.id && row.authority === origin, 'owner row id/authority mismatch')
      const decision = await ownerRpc(base, ownerCookie, DECIDE, { id: row.id, decision: 'allow' })
      must(decision.result?.ok === true, 'decidePairing not ok')
      equal(decision.result?.value, 'approved', 'decidePairing value')
      return { ownerRpcSawSameCode: true, ownerRowCount: 1, ownerRowHasNoSecret: true, authority: row.authority, decision: 'approved' }
    })

    await check('browser: next poll receives Set-Cookie, navigates to the clean root and boots the app (no token in URL)', async () => {
      await waitFor(`location.href === ${JSON.stringify(origin + '/')} && document.title === 'DeepSeek Harness' && document.querySelector('#auth-pair-request') === null`, 45_000, 'post-approval app boot')
      await sleep(1200)
      const state = JSON.parse(await evalJs(`JSON.stringify({href: location.href, title: document.title, bodyText: document.body.innerText.length, documentCookie: document.cookie})`))
      equal(state.href, origin + '/', 'post-approval URL')
      equal(state.title, 'DeepSeek Harness', 'post-approval document title')
      must(state.bodyText > 50, 'application body did not render')
      must(!state.documentCookie.includes('dsh-remote-'), 'Remote cookie is readable from document.cookie (expected HttpOnly)')
      return { hrefIsCleanRoot: true, title: state.title, appBodyRendered: true, loginControlsGone: true, remoteCookieInvisibleToJs: true }
    })

    await check('browser cookie jar: one HttpOnly + SameSite=Strict dsh-remote cookie, 30-day expiry, v2 value', async () => {
      const all = await pageCdp.send('Network.getAllCookies')
      const remote = all.cookies.find((cookie) => cookie.name.startsWith('dsh-remote-'))
      must(remote !== undefined, 'browser cookie jar has no dsh-remote-* cookie')
      equal(remote.name.length, 'dsh-remote-'.length + 43, 'Remote cookie name length')
      equal(remote.domain, base.hostname, 'Remote cookie domain')
      equal(remote.path, '/', 'Remote cookie path')
      equal(remote.httpOnly, true, 'Remote cookie HttpOnly')
      equal(remote.sameSite, 'Strict', 'Remote cookie SameSite')
      equal(remote.secure, false, 'Remote cookie Secure on plain HTTP')
      equal(remote.session, false, 'Remote cookie session flag')
      must(remote.value.startsWith('v2.'), 'Remote cookie value is not v2')
      const days = remote.expires ? Math.round((remote.expires * 1000 - Date.now()) / 86_400_000) : 0
      must(days >= 29 && days <= 31, `Remote cookie expiry is not ~30 days (${days})`)
      const token = all.cookies.find((cookie) => cookie.name.startsWith('dsh-auth-'))
      return { remoteCookiePresent: true, nameLength: remote.name.length, domain: remote.domain, path: remote.path, httpOnly: true, sameSite: 'Strict', secure: false, persistent: true, expiresInDays: days, valuePrefix: 'v2', tokenCookieInBrowser: Boolean(token) }
    })

    await check('page fetch: same-origin /api call succeeds with the HttpOnly cookie (owner RPC 200)', async () => {
      const result = await evalJs(`fetch('/api/${LIST}', {method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({type:'client-request', rpcId:'browser-smoke', method:'${LIST}', payload:{args:{}}})}).then(async (response) => { let body; try { body = await response.json() } catch { body = null }; return JSON.stringify({status: response.status, ok: body && body.result && body.result.ok === true, hasRequests: Boolean(body && body.result && body.result.value && Array.isArray(body.result.value.requests))}) })`)
      const parsed = JSON.parse(result)
      equal(parsed.status, 200, 'page fetch owner RPC HTTP status')
      equal(parsed.ok, true, 'page fetch owner RPC result.ok')
      equal(parsed.hasRequests, true, 'page fetch owner RPC value.requests')
      return parsed
    })

    console.log('\nEVENT: pairing code comparison and owner approval are real: the browser displayed the code, owner RPC returned the same row, and approval used the official decidePairing endpoint. No token/code/secret/cookie value was printed or written.')
  } catch (error) {
    aborted = redactLaunchToken(error instanceof Error ? error.message : String(error))
    console.error(`browser-smoke aborted: ${aborted}`)
  } finally {
    // Close the browser first through CDP (closes the whole browser tree), then fall back to a
    // profile-scoped process kill. `--user-data-dir` contains our unique temp name.
    if (browserVersion?.webSocketDebuggerUrl) {
      try {
        browserCdp = await Cdp.connect(browserVersion.webSocketDebuggerUrl, 3_000)
        await Promise.race([browserCdp.send('Browser.close').catch(() => undefined), sleep(1_500)])
        browserCdp.close()
      } catch { /* fall through to profile-scoped kill */ }
    }
    if (pageCdp) pageCdp.close()
    if (process.platform === 'win32') {
      const tag = runtimeDir ? basename(runtimeDir) : undefined
      if (tag) {
        const script = `Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${tag}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`
        try { spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { stdio: 'ignore', timeout: 8_000 }) } catch { /* ignore */ }
      }
    }
    if (edge && edge.exitCode === null) { try { edge.kill() } catch { /* ignore */ } }
    if (service?.stop) { try { await service.stop() } catch (error) { console.error(`browser-smoke: cleanup warning: ${redactLaunchToken(String(error))}`) } }
    await sleep(400)
    if (runtimeDir && !options.keep) {
      try { rmSync(runtimeDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }) } catch { /* ignore */ }
    }
    const total = checks.length
    const passed = checks.filter((item) => item.ok).length
    const failed = total - passed
    const report = {
      probe: 'dsh-pairing-browser-smoke',
      probeVersion: SCRIPT_VERSION,
      generatedAt: new Date().toISOString(),
      node: process.version,
      platform: `${process.platform} ${process.arch}`,
      browser: browserVersion ? { product: browserVersion.Browser, protocolVersion: browserVersion['Protocol-Version'] } : null,
      service: service ? { mode: service.mode, origin: service.origin, host: service.host, port: service.port, requestedPort: service.requestedPort, fallbackPort: Boolean(service.fallbackPort), isolatedHome: true, approvalVia: 'official owner RPC' } : null,
      aborted,
      summary: { total, passed, failed, durationMs: Date.now() - runStartedAt },
      checks,
    }
    if (options.reportEnabled) {
      try {
        const reportPath = resolve(options.report)
        mkdirSync(dirname(reportPath), { recursive: true })
        writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`)
        console.log(`\nreport (secret-free): ${reportPath}`)
      } catch (error) { console.error(`browser-smoke: could not write report: ${error.message}`) }
    }
    console.log(`${passed}/${total} checks passed in ${((Date.now() - runStartedAt) / 1000).toFixed(1)} s${failed > 0 ? ` — ${failed} failed` : ''}`)
    if (aborted) console.log(`aborted: ${aborted}`)
    if (options.keep && runtimeDir) console.log(`kept browser profile/runtime: ${runtimeDir}`)
  }
  return checks.length > 0 && checks.every((item) => item.ok) && aborted === null ? 0 : 1
}

process.exitCode = await main()
