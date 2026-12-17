#!/usr/bin/env node
/**
 * Minimal owner-side helper for a running official DSH web test instance.
 *
 * It reads the owner launch URL printed by `dsh web` from a file, exchanges
 * the one-time-than-reusable launch token for an owner cookie in memory (the
 * token and cookie are never printed or written anywhere), lists pending
 * pairing requests, or approves/denies one matching a displayed code or id.
 *
 *   node owner-cli.mjs --owner-url-file <path> list
 *   node owner-cli.mjs --owner-url-file <path> approve 12345678
 *   node owner-cli.mjs --owner-url-file <path> approve "1234 5678"
 *   node owner-cli.mjs --owner-url-file <path> deny 12345678
 *   node owner-cli.mjs --owner-url-file <path> list --json
 *
 * `--owner-url-file` may also come from env DSH_OWNER_URL_FILE. The file can
 * contain the printed `dsh web: http://.../?token=...` line or just the URL.
 * The URL is a bearer credential: keep it out of logs and commits.
 *
 * Zero third-party dependencies.
 */
import { resolve } from 'node:path'
import {
  SECRET_PATTERN,
  UUID_PATTERN,
  loginOwner,
  ownerRpc,
  parseSetCookie,
} from './lib/pairing.mjs'
import { readEntryUrlFromFile } from './lib/server.mjs'

const LIST = 'remoteConnection/pairingRequests'
const DECIDE = 'remoteConnection/decidePairing'

function usage() {
  console.log(`dsh owner helper — list and decide pending Remote pairing requests

Usage:
  node owner-cli.mjs --owner-url-file <file> list [--json]
  node owner-cli.mjs --owner-url-file <file> approve <code|id> [--json]
  node owner-cli.mjs --owner-url-file <file> deny <code|id> [--json]

Options:
  --owner-url-file <file>   file with the running "dsh web: http://.../?token=..." URL (or DSH_OWNER_URL_FILE)
  --base <origin>           expected origin; defaults to the owner URL's origin (validated if given)
  --json                    machine-readable output (still never prints token/cookie/secret)
  --help                    show this help

Code may be written as 12345678 or "1234 5678" (case-insensitive). A UUID is treated as a request id.
Only owner RPCs are used. The launch token and owner cookie stay in memory; they are never logged.`)
}

function parse(argv) {
  const options = { ownerUrlFile: process.env.DSH_OWNER_URL_FILE, base: undefined, json: false, command: undefined, target: undefined, help: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--owner-url-file') { options.ownerUrlFile = argv[++i]; if (!options.ownerUrlFile) throw new Error('--owner-url-file needs a path') }
    else if (arg === '--base') { options.base = argv[++i]; if (!options.base) throw new Error('--base needs an origin') }
    else if (arg === '--json') options.json = true
    else if (arg === '--help' || arg === '-h') options.help = true
    else if (arg.startsWith('--')) throw new Error(`unknown option ${JSON.stringify(arg)}`)
    else if (options.command === undefined) options.command = arg
    else if (options.target === undefined) options.target = arg
    else options.target += ' ' + arg
  }
  return options
}

function fmtExpiry(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return 'expired'
  const total = Math.ceil(ms / 1000)
  return `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, '0')}s`
}

function displayCode(code) {
  return typeof code === 'string' && code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : String(code ?? '')
}

function normalizeCode(value) {
  return String(value).replace(/[\s-]+/g, '').toUpperCase()
}

function findTarget(requests, target) {
  const raw = String(target ?? '').trim()
  const byId = UUID_PATTERN.test(raw)
  const matches = byId
    ? requests.filter((row) => row.id === raw)
    : requests.filter((row) => row.code === normalizeCode(raw))
  return { byId, matches }
}

async function ownerSession(options) {
  if (!options.ownerUrlFile) throw new Error('missing --owner-url-file (or DSH_OWNER_URL_FILE)')
  const entry = readEntryUrlFromFile(resolve(options.ownerUrlFile))
  const token = entry.searchParams.get('token')
  if (!SECRET_PATTERN.test(token ?? '')) throw new Error('owner URL does not contain a valid 43-char launch token')
  if (options.base !== undefined && new URL(options.base).origin !== entry.origin) {
    throw new Error(`owner URL origin ${entry.origin} does not match --base ${options.base}`)
  }
  const origin = entry.origin
  const login = await loginOwner(origin, token)
  if (login.status !== 303) {
    throw new Error(`owner token exchange returned HTTP ${login.status} — the launch token is stale (has the server restarted?)`)
  }
  const cookie = login.setCookies.map((item) => parseSetCookie(item)).find((item) => item?.name.startsWith('dsh-auth-'))
  if (!cookie) throw new Error('owner token exchange did not return a dsh-auth-* cookie')
  return { origin, cookie: `${cookie.name}=${cookie.value}` }
}

async function fetchPending(session) {
  const response = await ownerRpc(session.origin, session.cookie, LIST, {})
  if (response.status !== 200) throw new Error(`pairingRequests returned HTTP ${response.status}${response.text ? ` (${response.text})` : ''}`)
  if (response.result?.ok !== true) throw new Error(`pairingRequests failed: ${JSON.stringify(response.result?.error?.code ?? response.result)}`)
  return response.result.value
}

async function main() {
  let options
  try { options = parse(process.argv.slice(2)) } catch (error) { console.error(`owner-cli: ${error.message}`); return 2 }
  if (options.help || options.command === undefined) { usage(); return options.help ? 0 : 2 }
  const command = options.command
  if (!['list', 'approve', 'deny'].includes(command)) { console.error(`owner-cli: unknown command ${JSON.stringify(command)} (expected list, approve, deny)`); return 2 }
  if ((command === 'approve' || command === 'deny') && options.target === undefined) { console.error(`owner-cli: ${command} needs a code or request UUID`); return 2 }

  let session
  try {
    session = await ownerSession(options)
  } catch (error) {
    console.error(`owner-cli: ${error.message}`)
    return 1
  }

  try {
    const value = await fetchPending(session)
    const requests = value.requests ?? []
    if (command === 'list') {
      if (options.json) {
        console.log(JSON.stringify({ origin: session.origin, pollIntervalMs: value.pollIntervalMs, pending: requests.map((row) => ({ id: row.id, code: row.code, displayCode: displayCode(row.code), sourceIp: row.sourceIp, authority: row.authority, expiresInMs: row.expiresInMs })) }, null, 2))
        return 0
      }
      console.log(`origin: ${session.origin}  pending: ${requests.length}  owner refresh: ${value.pollIntervalMs} ms`)
      if (requests.length === 0) {
        console.log('(no pending pairing requests)')
        return 0
      }
      console.log('CODE       SOURCE IP             EXPIRES   ID')
      for (const row of requests) {
        console.log(`${displayCode(row.code).padEnd(10)} ${String(row.sourceIp ?? 'unknown').padEnd(20)} ${fmtExpiry(row.expiresInMs).padEnd(9)} ${row.id}`)
      }
      console.log('\nApprove: node owner-cli.mjs --owner-url-file <file> approve "<CODE>"')
      return 0
    }

    const target = options.target
    const { byId, matches } = findTarget(requests, target)
    if (matches.length === 0) {
      const shown = byId ? `request id ${target}` : `code ${displayCode(normalizeCode(target))}`
      console.error(`owner-cli: no pending pairing request matches ${shown}`)
      if (!options.json && requests.length > 0) console.error(`pending codes: ${requests.map((row) => displayCode(row.code)).join(', ')}`)
      return 1
    }
    if (matches.length > 1) {
      console.error(`owner-cli: ${matches.length} pending requests match; disambiguate with a request UUID: ${matches.map((row) => row.id).join(', ')}`)
      return 1
    }
    const row = matches[0]
    if (!options.json) console.log(`target: code ${displayCode(row.code)}  sourceIp ${row.sourceIp ?? 'unknown'}  authority ${row.authority}  expires ${fmtExpiry(row.expiresInMs)}`)
    const decision = command === 'approve' ? 'allow' : 'deny'
    const response = await ownerRpc(session.origin, session.cookie, DECIDE, { id: row.id, decision })
    if (response.status !== 200) throw new Error(`decidePairing returned HTTP ${response.status}${response.text ? ` (${response.text})` : ''}`)
    if (response.result?.ok !== true) throw new Error(`decidePairing failed: ${JSON.stringify(response.result?.error?.code ?? response.result)}`)
    const outcome = response.result.value
    if (options.json) {
      console.log(JSON.stringify({ action: decision, code: displayCode(row.code), sourceIp: row.sourceIp, authority: row.authority, outcome }))
    } else {
      console.log(`decidePairing(${decision}) -> ${outcome}`)
    }
    const expected = decision === 'allow' ? 'approved' : 'denied'
    if (outcome !== expected) {
      console.error(`owner-cli: expected ${expected}, got ${outcome} (the request may have been denied/cancelled/collected concurrently)`)
      return 1
    }
    return 0
  } catch (error) {
    console.error(`owner-cli: ${error.message}`)
    return 1
  }
}

process.exitCode = await main()
