#!/usr/bin/env node
/**
 * MF-2 host-truth helper for the isolated native Host (no npm dependencies).
 *
 *   node tools/native-p206/mf2-truth.mjs create --runtime <dir> --title <title> [--cwd <dir>] [--out <file>]
 *   node tools/native-p206/mf2-truth.mjs snapshot --runtime <dir> --session <id> [--marker <text>] [--out <file>]
 *
 * It reads the owner URL only into memory, logs in for a short-lived cookie,
 * and calls only the official RPC surface. It never prints or writes the token,
 * cookie, prompt bodies, tool outputs or model text. `snapshot` reports event
 * counts, and for `user/message` records only seq, rpcId, length and SHA-256
 * (plus whether the optional marker appears). The evidence is a count of
 * human messages, not a screenshot or a total event count.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const [command, ...rest] = process.argv.slice(2)

function flag(name, fallback) {
  const index = rest.indexOf(name)
  if (index === -1) return fallback
  if (index + 1 >= rest.length) throw new Error(`${name} needs a value`)
  return rest[index + 1]
}
function required(name) {
  const value = flag(name)
  if (!value) throw new Error(`missing ${name}`)
  return value
}
function fail(message) {
  console.error('mf2-truth: ' + message)
  process.exit(2)
}

if (command === '--help' || command === '-h' || !command) {
  console.log('usage:')
  console.log('  mf2-truth.mjs create --runtime <dir> --title <title> [--cwd <dir>] [--out <file>]')
  console.log('  mf2-truth.mjs snapshot --runtime <dir> --session <id> [--marker <text>] [--out <file>]')
  process.exit(0)
}
if (command !== 'create' && command !== 'snapshot') fail('unknown command')

const runtime = resolve(flag('--runtime', join(tmpdir(), 'dsh-native-p205')))
const ownerUrlFile = flag('--owner-url-file', join(runtime, 'owner-url.txt'))
const ownerUrl = new URL(readFileSync(ownerUrlFile, 'utf8').trim())
const token = ownerUrl.searchParams.get('token')
if (!token) fail('owner URL has no token')
const origin = ownerUrl.origin

const login = await fetch(`${origin}/?token=${encodeURIComponent(token)}`, {
  redirect: 'manual',
  headers: { accept: 'text/html', 'sec-fetch-site': 'none' },
})
const loginCookies = login.headers.getSetCookie().map((value) => value.split(';')[0])
if (login.status !== 303 || loginCookies.length === 0) fail(`owner login failed (HTTP ${login.status})`)
const ownerCookie = loginCookies.join('; ')

async function ownerRpc(method, payloadArgs) {
  const response = await fetch(`${origin}/api/${method}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin,
      'sec-fetch-site': 'same-origin',
      cookie: ownerCookie,
    },
    body: JSON.stringify({
      type: 'client-request',
      rpcId: crypto.randomUUID(),
      method,
      payload: { args: payloadArgs },
    }),
  })
  const text = await response.text()
  if (response.status !== 200) fail(`${method} HTTP ${response.status}`)
  const envelope = JSON.parse(text)
  if (envelope.result?.ok !== true) fail(`${method} RPC failed`)
  return envelope.result.value
}

function textOfContent(content) {
  if (!Array.isArray(content)) return ''
  let out = ''
  for (const part of content) {
    if (part && part.type === 'text' && typeof part.text === 'string') out += part.text
  }
  return out
}

function summarize(marker) {
  const records = Array.isArray(events?.records) ? events.records : []
  const types = {}
  const human = []
  for (const record of records) {
    const event = record?.event && typeof record.event === 'object' ? record.event : record
    const type = typeof event?.type === 'string' ? event.type : '(unknown)'
    types[type] = (types[type] || 0) + 1
    if (type !== 'user/message') continue
    const data = event.data && typeof event.data === 'object' ? event.data : {}
    const source = data.source && typeof data.source === 'object' ? data.source : {}
    if (source.kind !== 'user') continue
    const text = textOfContent(data.content)
    const entry = {
      seq: event.seq,
      rpcId: typeof source.rpcId === 'string' ? source.rpcId : null,
      chars: text.length,
      sha256: createHash('sha256').update(text).digest('hex'),
    }
    if (marker !== undefined) entry.marker = marker.length > 0 && text === marker
    human.push(entry)
  }
  const byRpcId = {}
  for (const entry of human) {
    const key = entry.rpcId === null ? '(none)' : entry.rpcId
    byRpcId[key] = (byRpcId[key] || 0) + 1
  }
  const summary = {
    origin,
    sessionId: sessionId,
    cursor: typeof events?.cursor === 'number' ? events.cursor : null,
    recordCount: records.length,
    hasMore: events?.hasMore === true,
    eventTypes: types,
    humanMessageCount: human.length,
    humanByRpcId: byRpcId,
    human,
  }
  if (marker !== undefined) {
    summary.markerSha256 = createHash('sha256').update(marker).digest('hex')
    summary.markerHumanCount = human.filter((entry) => entry.marker).length
  }
  return summary
}

function writeOut(doc) {
  const out = flag('--out')
  const text = JSON.stringify(doc, null, 2) + '\n'
  if (out) {
    mkdirSync(dirname(resolve(out)), { recursive: true })
    writeFileSync(resolve(out), text, 'utf8')
  }
  console.log(text)
}

let sessionId
let events
if (command === 'create') {
  const title = required('--title')
  const cwd = resolve(flag('--cwd', join(runtime, 'workspace')))
  const created = await ownerRpc('session/create', { request: { cwd } })
  sessionId = created?.sessionId
  if (typeof sessionId !== 'string' || sessionId.length === 0) fail('session/create returned no sessionId')
  await ownerRpc('session/rename', { request: { sessionId, title } })
  events = await ownerRpc('session/events', {
    request: { address: { kind: 'session', sessionId }, maxMessages: 1000 },
  })
  writeOut({ ...summarize(undefined), title })
} else {
  sessionId = required('--session')
  const marker = flag('--marker')
  events = await ownerRpc('session/events', {
    request: { address: { kind: 'session', sessionId }, maxMessages: 1000 },
  })
  writeOut(summarize(marker))
}
