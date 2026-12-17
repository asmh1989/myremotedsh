#!/usr/bin/env node
/**
 * P0-05 主机侧 prompt 助手（真实 Host，隔离实例 3092 / runtime %TEMP%\dsh-native-p04）
 * ---------------------------------------------------------------------------
 * 用途：设备已订阅 S_STREAM（session/follow）时，从主机侧用官方 Remote RPC
 * 发一条 prompt（模拟“电脑端”发消息），并可 `--wait-complete` 轮询回读本轮
 * turn/end、user/message、assistant/message（文本 sha）与耗时。
 *
 * 只使用 Node 内置模块 + tools/native-probe/lib/{http,pairing,evidence}.mjs。
 * 每次运行走一次官方配对（owner-url 只从 runtime 目录读，只在内存；不打印、
 * 不写盘），随后 `<origin>/api/session/prompt`。
 *
 * 绝不自动重发：一次 CLI 调用只 POST 一次 session/prompt；即使 transport error，
 * 也只做只读回读（--wait-complete 时）来确认是否已被接受，绝不第二次 POST。
 *
 * 用法：
 *   node tools/native-p05/prompt.mjs --list-sessions
 *   node tools/native-p05/prompt.mjs --session <sessionId> --text "请只回复：流参考一"
 *   node tools/native-p05/prompt.mjs --session <sessionId> --text "..." --wait-complete \
 *        [--mode queue] [--out <json>] [--timeout 60000] [--poll-ms 500]
 *
 *   --session <id>      目标 sessionId（可用 --list-sessions 查询，不要用标题猜测）
 *   --text <text>       prompt 文本
 *   --mode <queue|steer> 默认 queue
 *   --out <json>        结果 JSON 路径；默认 %TEMP%\dsh-native-p05\prompt-<requestId>.json
 *   --no-out            不写结果 JSON 文件
 *   --wait-complete     轮询 session/events + session/state 直到本轮 turn/end 且 idle，或超时
 *   --timeout <ms>      等待超时，默认 60000
 *   --poll-ms <ms>      轮询间隔，默认 500
 *   --list-sessions     只读 session/list（不发 prompt）
 *   --runtime <dir>     runtime 目录（owner-url.txt 所在），默认 %TEMP%\dsh-native-p04
 *   --origin <url>      可选；给出时必须等于 owner-url 的 origin
 *
 * stdout 是一行 JSON：
 *   prompt: {accepted, requestId, sessionId, textLength, promptRpcId, out, waitComplete, completed, turnEndKind, elapsedMs}
 *   --list-sessions: {origin, count, sessions:[{sessionId,title,cwd,blank,running,updatedAt,updatedAtIso,...}]}
 * 进度/错误信息只写 stderr。
 *
 * 退出码：0 = accepted（且 --wait-complete 时本轮 completed）；2 = 未 accepted/基线失败；
 *         3 = 已 accepted 但 --wait-complete 超时；1 = 参数/配对/传输等致命错误。
 *
 * 同时导出可复用函数（reference.mjs 复用同一套配对/RPC/等待逻辑）。
 */
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { rawRequest, sleep } from '../native-probe/lib/http.mjs'
import { pairAndApprove } from '../native-probe/lib/pairing.mjs'
import { assertNoSecrets } from '../native-probe/lib/evidence.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = resolve(HERE, '..', '..')
export const DEFAULT_RUNTIME = join(tmpdir(), 'dsh-native-p04')
export const SCHEMA = 'dsh-native-p05/prompt@1'
export const DEFAULT_TIMEOUT_MS = 60_000
export const DEFAULT_POLL_MS = 500
export const DEFAULT_TIME_ZONE = 'Asia/Shanghai'

const USAGE = `P0-05 主机侧 prompt 助手（DSH Remote）
usage:
  node tools/native-p05/prompt.mjs --list-sessions [--runtime <dir>]
  node tools/native-p05/prompt.mjs --session <sessionId> --text <text> [--mode queue|steer]
       [--wait-complete] [--timeout <ms>] [--poll-ms <ms>] [--out <json>] [--no-out]
       [--runtime <dir>] [--origin <url>]
`

// ---------------------------------------------------------------------------
// Small pure helpers
// ---------------------------------------------------------------------------
export const sha256 = (data) => createHash('sha256').update(data).digest('hex')
export const sha256Text = (text) => sha256(Buffer.from(String(text), 'utf8'))
export const nowIso = () => new Date().toISOString()
export const isoFromMs = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null)
export const clip = (text, max = 300) => {
  const value = String(text ?? '')
  return value.length <= max ? value : `${value.slice(0, max)}…(${value.length} chars)`
}

export function countBy(items) {
  const out = {}
  for (const item of items) out[item] = (out[item] ?? 0) + 1
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)))
}

/** Join the text blocks of a message content array (reasoning/tool blocks ignored). */
export function joinTextBlocks(content) {
  if (!Array.isArray(content)) return ''
  return content
    .filter((block) => block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('')
}

/** Keep secrets in memory for the final leak guard; never serialize this list. */
export function trackSecret(secrets, label, value) {
  if (typeof value !== 'string' || value.length < 6) return
  if (secrets.some((entry) => entry.value === value)) return
  secrets.push({ label, value })
}

// ---------------------------------------------------------------------------
// Official pairing (owner-url read into memory only)
// ---------------------------------------------------------------------------
export function readOwnerInfo(runtime = DEFAULT_RUNTIME) {
  const ownerFile = join(runtime, 'owner-url.txt')
  if (!existsSync(ownerFile)) throw new Error(`owner-url.txt not found in runtime dir: ${runtime}`)
  const ownerUrl = readFileSync(ownerFile, 'utf8').trim()
  let parsed
  try {
    parsed = new URL(ownerUrl)
  } catch {
    throw new Error('owner-url.txt is not a URL')
  }
  const token = parsed.searchParams.get('token')
  if (!token) throw new Error('owner-url.txt carries no token')
  return {
    ownerFile,
    ownerUrl, // secret: memory only
    token, // secret: memory only
    origin: parsed.origin,
    mtimeMs: statSync(ownerFile).mtimeMs,
  }
}

/**
 * Complete the official pairing flow and return a real `dsh-remote-*` cookie.
 * The cookie / token / pairing secret are added to `secrets` for leak checks and
 * are never logged or written to evidence.
 */
export async function pairRemote({ runtime = DEFAULT_RUNTIME, origin: expectedOrigin, secrets = [] } = {}) {
  const owner = readOwnerInfo(runtime)
  if (expectedOrigin !== undefined) {
    const normalized = String(expectedOrigin).replace(/\/+$/, '')
    if (normalized !== owner.origin) throw new Error('owner-url origin does not match --origin')
  }
  trackSecret(secrets, 'owner-url', owner.ownerUrl)
  trackSecret(secrets, 'owner-token', owner.token)
  const paired = await pairAndApprove({ origin: owner.origin, token: owner.token })
  trackSecret(secrets, 'remote-cookie', paired.remoteCookie)
  trackSecret(secrets, 'remote-cookie-value', paired.remoteCookie.slice(paired.remoteCookie.indexOf('=') + 1))
  if (paired.ownerCookie) {
    trackSecret(secrets, 'owner-cookie', paired.ownerCookie)
    for (const pair of paired.ownerCookie.split('; ')) {
      if (pair.includes('=')) trackSecret(secrets, 'owner-cookie-value', pair.slice(pair.indexOf('=') + 1))
    }
  }
  if (paired.credential?.secret) trackSecret(secrets, 'pairing-secret', paired.credential.secret)
  if (paired.pairingCode) trackSecret(secrets, 'pairing-code', paired.pairingCode)
  return {
    origin: owner.origin,
    cookie: paired.remoteCookie, // secret: memory only
    cookieNameLength: paired.remoteCookieName.length,
    ownerUrlMtimeIso: isoFromMs(owner.mtimeMs),
    pairedAt: nowIso(),
  }
}

// ---------------------------------------------------------------------------
// Official Remote RPC over HTTP (same-origin envelope)
// ---------------------------------------------------------------------------
export function createRpcClient(origin, cookie) {
  const calls = []
  return {
    origin,
    cookie, // secret: memory only
    calls,
    async call(endpoint, args, { timeoutMs = 30_000, note } = {}) {
      const rpcId = randomUUID()
      const started = Date.now()
      let res
      try {
        res = await rawRequest(origin, {
          method: 'POST',
          path: `/api/${endpoint}`,
          timeoutMs,
          headers: {
            'content-type': 'application/json',
            origin,
            'sec-fetch-site': 'same-origin',
            cookie,
          },
          body: JSON.stringify({ type: 'client-request', rpcId, method: endpoint, payload: { args } }),
        })
      } catch (error) {
        const failure = {
          endpoint,
          rpcId,
          ms: Date.now() - started,
          transportError: clip(String(error?.message ?? error), 300),
          ...(note ? { note } : {}),
        }
        calls.push(failure)
        throw error
      }
      const envelope = res.json
      const ok = envelope?.result?.ok === true
      const value = envelope?.result?.value
      const error = envelope?.result?.ok === false ? envelope.result.error : undefined
      const ms = Date.now() - started
      calls.push({
        endpoint,
        rpcId,
        httpStatus: res.status,
        ok,
        ms,
        ...(error ? { error: { code: error.code ?? null, message: clip(error.message ?? '', 300), details: error.details ?? null } } : {}),
        ...(note ? { note } : {}),
      })
      return { status: res.status, httpStatus: res.status, ok, value, error, envelope, rpcId, ms }
    },
  }
}

export const getEvents = (client, sessionId, extra = {}) => client.call('session/events', {
  request: { address: { kind: 'session', sessionId }, ...extra },
}, { note: 'session/events readback' })

export const getState = (client, sessionId) => client.call('session/state', { request: { sessionId } }, { note: 'session/state readback' })

export function listSessions(client) {
  return client.call('session/list', { _request: {} }, { note: 'session/list readback' })
}

export function sessionSummary(item) {
  const projections = item?.projections
  const values = projections && typeof projections === 'object' ? projections.values : undefined
  const title = item?.title ?? item?.titleProjection ?? values?.title ?? null
  return {
    sessionId: item?.sessionId ?? null,
    title,
    cwd: item?.cwd ?? null,
    blank: item?.blank ?? item?.sessionListMetadata?.blank ?? values?.sessionListMetadata?.blank ?? null,
    running: item?.running ?? null,
    agentAvailable: item?.agentAvailable ?? null,
    formatStatus: item?.formatStatus ?? null,
    projectionsKind: projections?.kind ?? item?.projectionsKind ?? null,
    projectionsAsOfSeq: projections?.asOfSeq ?? item?.projectionsAsOfSeq ?? null,
    updatedAt: item?.updatedAt ?? null,
    updatedAtIso: isoFromMs(item?.updatedAt),
  }
}

export function describeRpcError(result) {
  if (!result) return { code: null, message: null }
  if (result.error) {
    return { code: result.error.code ?? null, message: clip(result.error.message ?? '', 400), details: result.error.details ?? null }
  }
  return null
}

// ---------------------------------------------------------------------------
// Event summarisers
// ---------------------------------------------------------------------------
export function summarizeTurnEnd(event) {
  const reason = event?.data?.reason
  const out = {
    seq: event?.seq ?? null,
    time: event?.time ?? null,
    timeIso: isoFromMs(event?.time),
    turn: event?.data?.turn ?? null,
    kind: reason?.kind ?? null,
  }
  if (reason?.kind === 'error') {
    out.errorCode = reason.error?.code ?? null
    out.errorMessage = clip(reason.error?.message ?? '', 400)
  }
  if (reason?.kind === 'aborted') out.aborted = clip(JSON.stringify(reason.reason ?? null), 300)
  return out
}

export function summarizeUserMessage(event) {
  const text = joinTextBlocks(event?.data?.content)
  return {
    seq: event?.seq ?? null,
    time: event?.time ?? null,
    messageId: event?.data?.id ?? null,
    sourceKind: event?.data?.source?.kind ?? null,
    sourceRpcId: event?.data?.source?.rpcId ?? null,
    text,
    textChars: text.length,
    textSha256: sha256Text(text),
  }
}

export function summarizeAssistantMessage(event) {
  const message = event?.data?.message
  const text = joinTextBlocks(message?.content)
  return {
    seq: event?.seq ?? null,
    time: event?.time ?? null,
    messageId: message?.id ?? null,
    turn: event?.data?.turn ?? null,
    step: event?.data?.step ?? null,
    surfaceOp: event?.surfaceOp ?? null,
    interrupted: event?.data?.interrupted === true,
    text,
    textChars: text.length,
    textSha256: sha256Text(text),
  }
}

// ---------------------------------------------------------------------------
// Prompt + optional wait for this turn's completion
// ---------------------------------------------------------------------------
/**
 * Send exactly one session/prompt and (optionally) wait for ITS turn/end.
 *
 * Attribution of the new events:
 *   new events = events with seq > baselineCursor (read before the POST);
 *   our user/message = new user/message whose data.source.rpcId === requestId;
 *   our turn/end = the first new turn/end after that user/message (if the
 *   rpcId-echo user/message is missing, the first new turn/end after baseline).
 * No automatic retry on any outcome.
 */
export async function promptAndWait(client, opts) {
  const {
    sessionId,
    text,
    mode = 'queue',
    waitComplete = false,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    pollMs = DEFAULT_POLL_MS,
    clientTimeZone = DEFAULT_TIME_ZONE,
    requestId = randomUUID(),
    log = () => {},
  } = opts
  if (typeof sessionId !== 'string' || sessionId.length === 0) throw new Error('--session is required')
  if (typeof text !== 'string' || text.length === 0) throw new Error('--text is required')
  if (!['queue', 'steer'].includes(mode)) throw new Error('--mode must be queue or steer')

  const startedAt = Date.now()
  const result = {
    schema: SCHEMA,
    generatedAt: null,
    origin: client.origin,
    sessionId,
    mode,
    requestId,
    text,
    textLength: text.length,
    textSha256: sha256Text(text),
    baselineCursor: null,
    baselineEventCount: null,
    stateBefore: null,
    prompt: null,
    promptRpcId: null,
    accepted: false,
    waitComplete: false,
    completed: false,
    timedOut: false,
    attribution: null,
    userMessageSeq: null,
    userMessage: null,
    assistantMessageSeq: null,
    assistantMessageSeqs: [],
    assistantMessages: [],
    assistantTextSha256: null,
    assistantTextJoinedSha256: null,
    turnEndKind: null,
    turnEnd: null,
    elapsedMs: null,
    observedAfterMs: null,
    polls: 0,
    newEventCount: null,
    newEventTypes: null,
    newEventSeqRange: null,
    stateAfter: null,
    idle: null,
    eventReadback: null,
    error: null,
    notes: [],
  }

  // --- Baseline before POST (read-only). Fail closed: if the baseline cannot be
  // read we do NOT send the prompt (no reliable way to attribute the turn).
  const baseline = await getEvents(client, sessionId, { maxMessages: 1000 })
  if (baseline.ok !== true || !Array.isArray(baseline.value?.records)) {
    result.error = { stage: 'baseline', httpStatus: baseline.status, ...(describeRpcError(baseline) ?? {}) }
    result.generatedAt = nowIso()
    result.elapsedMs = Date.now() - startedAt
    return result
  }
  const baselineCursor = baseline.value.cursor
  result.baselineCursor = baselineCursor
  result.baselineEventCount = baseline.value.records.length
  try {
    const stateRead = await getState(client, sessionId)
    if (stateRead.ok) result.stateBefore = stateRead.value
  } catch { /* optional */ }

  // --- The one and only POST of session/prompt for this invocation.
  const promptRequest = {
    requestId,
    sessionId,
    mode,
    content: [{ type: 'text', text }],
    clientTimeZone,
  }
  const promptSentAt = Date.now()
  let response = null
  let transportError = null
  try {
    response = await client.call('session/prompt', { request: promptRequest }, { timeoutMs: 30_000, note: 'session/prompt (single POST, never retried)' })
  } catch (error) {
    transportError = clip(String(error?.message ?? error), 300)
  }
  const accepted = response !== null && response.ok === true && response.value?.accepted === true
  result.accepted = accepted
  result.promptRpcId = response?.rpcId ?? null
  result.prompt = {
    rpcId: response?.rpcId ?? null,
    httpStatus: response?.status ?? null,
    ok: response?.ok ?? false,
    accepted,
    value: response?.value ?? null,
    ms: response ? response.ms : null,
    error: response ? describeRpcError(response) : null,
    ...(transportError === null ? {} : { transportError, ambiguous: true, retried: false }),
    request: promptRequest,
    sentAt: isoFromMs(promptSentAt),
  }
  const postMs = Date.now() - startedAt
  log(`prompt POST: accepted=${accepted} http=${response?.status ?? 'n/a'} rpcId=${response?.rpcId ?? 'n/a'} after ${postMs}ms${transportError ? ` transportError=${transportError}` : ''}`)

  const shouldWait = waitComplete === true && (accepted || transportError !== null)
  if (!shouldWait) {
    result.generatedAt = nowIso()
    result.elapsedMs = Date.now() - startedAt
    result.observedAfterMs = result.elapsedMs
    if (transportError !== null) result.notes.push('transport error on session/prompt: outcome ambiguous; NOT retried; run without --wait-complete did not read back')
    return result
  }

  result.waitComplete = true
  const deadline = startedAt + timeoutMs
  let lastEvents = null
  let lastState = null
  let turnEndEvent = null
  let detectedAfterMs = null
  for (;;) {
    result.polls += 1
    try {
      const read = await getEvents(client, sessionId, { maxMessages: 1000 })
      if (read.ok && Array.isArray(read.value?.records)) {
        lastEvents = read.value
        const newEvents = lastEvents.records.map((entry) => entry.event ?? entry).filter((event) => event.seq > baselineCursor)
        const userEvent = newEvents.find((event) => event.type === 'user/message' && event.data?.source?.rpcId === requestId) ?? null
        const ends = newEvents.filter((event) => event.type === 'turn/end')
        const end = userEvent ? ends.find((event) => event.seq > userEvent.seq) ?? null : ends[0] ?? null
        if (end && turnEndEvent === null) {
          turnEndEvent = end
          detectedAfterMs = Date.now() - startedAt
        }
      }
    } catch (error) {
      result.notes.push(`events poll ${result.polls} failed: ${clip(String(error?.message ?? error), 160)}`)
    }
    try {
      const stateRead = await getState(client, sessionId)
      if (stateRead.ok) lastState = stateRead.value
    } catch (error) {
      result.notes.push(`state poll ${result.polls} failed: ${clip(String(error?.message ?? error), 160)}`)
    }
    if (turnEndEvent !== null && lastState?.running !== true) break
    if (Date.now() >= deadline) break
    await sleep(Math.min(pollMs, Math.max(0, deadline - Date.now())))
  }

  // One final readback after the loop (still read-only; never a second prompt).
  try {
    const finalRead = await getEvents(client, sessionId, { maxMessages: 1000 })
    if (finalRead.ok && Array.isArray(finalRead.value?.records)) lastEvents = finalRead.value
  } catch { /* keep previous read */ }
  try {
    const finalState = await getState(client, sessionId)
    if (finalState.ok) lastState = finalState.value
  } catch { /* keep previous read */ }

  const observedAfterMs = Date.now() - startedAt
  if (lastEvents) {
    const newEvents = lastEvents.records.map((entry) => entry.event ?? entry).filter((event) => event.seq > baselineCursor)
    const userEvent = newEvents.find((event) => event.type === 'user/message' && event.data?.source?.rpcId === requestId) ?? null
    const ends = newEvents.filter((event) => event.type === 'turn/end')
    const end = turnEndEvent ?? (userEvent ? ends.find((event) => event.seq > userEvent.seq) ?? null : ends[0] ?? null)
    const lowerBound = userEvent?.seq ?? baselineCursor
    const upperBound = end?.seq ?? Number.POSITIVE_INFINITY
    const assistantEvents = newEvents.filter((event) => event.type === 'assistant/message' && event.seq >= lowerBound && event.seq <= upperBound)
    result.userMessage = userEvent ? summarizeUserMessage(userEvent) : null
    result.userMessageSeq = userEvent?.seq ?? null
    result.assistantMessages = assistantEvents.map(summarizeAssistantMessage)
    result.assistantMessageSeq = result.assistantMessages[0]?.seq ?? null
    result.assistantMessageSeqs = result.assistantMessages.map((message) => message.seq)
    result.assistantTextSha256 = result.assistantMessages.length === 1 ? result.assistantMessages[0].textSha256 : null
    result.assistantTextJoinedSha256 = sha256Text(result.assistantMessages.map((message) => message.text).join(''))
    result.turnEnd = end ? summarizeTurnEnd(end) : null
    result.turnEndKind = result.turnEnd?.kind ?? null
    result.attribution = userEvent
      ? 'user/message.data.source.rpcId === requestId; turn/end after it'
      : 'user/message with requestId not found; first new turn/end after baseline'
    result.newEventCount = newEvents.length
    result.newEventTypes = countBy(newEvents.map((event) => event.type))
    result.newEventSeqRange = newEvents.length > 0 ? [newEvents[0].seq, newEvents[newEvents.length - 1].seq] : null
    result.eventReadback = {
      cursor: lastEvents.cursor ?? null,
      recordCount: lastEvents.records.length,
      hasMore: lastEvents.hasMore ?? null,
    }
  }
  result.stateAfter = lastState
  result.idle = lastState === null ? null : lastState.running !== true
  result.completed = turnEndEvent !== null
  result.timedOut = !result.completed
  result.observedAfterMs = result.completed && detectedAfterMs !== null ? detectedAfterMs : observedAfterMs
  result.elapsedMs = observedAfterMs
  result.generatedAt = nowIso()
  if (result.completed && result.idle !== true) {
    result.notes.push('turn/end observed but session/state.running was not false before the timeout/deadline')
  }
  if (!result.completed) result.notes.push(`no turn/end observed within ${timeoutMs}ms; NOT retried`)
  log(`prompt wait: completed=${result.completed} turn/end=${result.turnEndKind} userSeq=${result.userMessageSeq} assistantSeq=${result.assistantMessageSeq} after ${result.observedAfterMs}ms polls=${result.polls}`)
  return result
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
export function parseCliArgs(argv) {
  const opts = {
    runtime: DEFAULT_RUNTIME,
    origin: undefined,
    session: undefined,
    text: undefined,
    mode: 'queue',
    out: undefined,
    noOut: false,
    waitComplete: false,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    pollMs: DEFAULT_POLL_MS,
    listSessions: false,
    help: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${arg} needs a value`)
      i += 1
      return argv[i]
    }
    if (arg === '--runtime') opts.runtime = resolve(next())
    else if (arg === '--origin') opts.origin = next().replace(/\/+$/, '')
    else if (arg === '--session') opts.session = next()
    else if (arg === '--text') opts.text = next()
    else if (arg === '--mode') opts.mode = next()
    else if (arg === '--out') opts.out = resolve(next())
    else if (arg === '--no-out') opts.noOut = true
    else if (arg === '--wait-complete') opts.waitComplete = true
    else if (arg === '--timeout') opts.timeoutMs = Number(next())
    else if (arg === '--poll-ms') opts.pollMs = Number(next())
    else if (arg === '--list-sessions') opts.listSessions = true
    else if (arg === '--help' || arg === '-h') opts.help = true
    else throw new Error(`unknown argument: ${arg}`)
  }
  if (!Number.isFinite(opts.timeoutMs) || opts.timeoutMs <= 0) throw new Error('--timeout must be a positive number of ms')
  if (!Number.isFinite(opts.pollMs) || opts.pollMs < 50) throw new Error('--poll-ms must be a number >= 50')
  return opts
}

async function runListSessions(opts) {
  const secrets = []
  const paired = await pairRemote({ runtime: opts.runtime, origin: opts.origin, secrets })
  const client = createRpcClient(paired.origin, paired.cookie)
  const list = await listSessions(client)
  if (list.ok !== true || !Array.isArray(list.value?.items)) {
    throw new Error(`session/list failed: HTTP ${list.status} ${JSON.stringify(describeRpcError(list))}`)
  }
  const sessions = list.value.items.map(sessionSummary)
  const payload = { origin: paired.origin, count: sessions.length, sessions }
  const serialized = JSON.stringify(payload)
  assertNoSecrets(serialized, secrets)
  console.log(serialized)
  return 0
}

async function runPromptCli(opts) {
  if (typeof opts.session !== 'string' || opts.session.length === 0) throw new Error('--session <sessionId> is required (or use --list-sessions)')
  if (typeof opts.text !== 'string' || opts.text.length === 0) throw new Error('--text <text> is required')
  const secrets = []
  const paired = await pairRemote({ runtime: opts.runtime, origin: opts.origin, secrets })
  const client = createRpcClient(paired.origin, paired.cookie)
  const result = await promptAndWait(client, {
    sessionId: opts.session,
    text: opts.text,
    mode: opts.mode,
    waitComplete: opts.waitComplete,
    timeoutMs: opts.timeoutMs,
    pollMs: opts.pollMs,
    log: (message) => console.error(`[prompt] ${message}`),
  })

  let outPath = null
  if (opts.noOut !== true) {
    outPath = opts.out ?? join(tmpdir(), 'dsh-native-p05', `prompt-${result.requestId}.json`)
    mkdirSync(dirname(outPath), { recursive: true })
    const serialized = `${JSON.stringify(result, null, 2)}\n`
    assertNoSecrets(serialized, secrets)
    writeFileSync(outPath, serialized, 'utf8')
  }

  const receipt = {
    accepted: result.accepted,
    requestId: result.requestId,
    sessionId: result.sessionId,
    textLength: result.textLength,
    promptRpcId: result.promptRpcId,
    out: outPath,
    waitComplete: result.waitComplete,
    completed: result.completed,
    turnEndKind: result.turnEndKind,
    elapsedMs: result.elapsedMs,
  }
  console.log(JSON.stringify(receipt))
  if (result.error) {
    console.error(`[prompt] failed at ${result.error.stage}: ${result.error.code ?? ''} ${result.error.message ?? ''}`.trim())
    return 2
  }
  if (!result.waitComplete) return result.accepted ? 0 : 2
  if (result.completed) return 0
  return result.accepted || result.prompt?.transportError ? 3 : 2
}

async function main() {
  let opts
  try {
    opts = parseCliArgs(process.argv.slice(2))
  } catch (error) {
    console.error(`[prompt] ${String(error?.message ?? error)}`)
    console.error(USAGE)
    process.exitCode = 1
    return
  }
  if (opts.help) {
    process.stdout.write(USAGE)
    return
  }
  try {
    process.exitCode = opts.listSessions ? await runListSessions(opts) : await runPromptCli(opts)
  } catch (error) {
    console.error(`[prompt] ERROR: ${String(error?.message ?? error)}`)
    process.exitCode = 1
  }
}

const invokedDirectly = process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url
if (invokedDirectly) await main()
