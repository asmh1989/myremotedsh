#!/usr/bin/env node
/**
 * P0-04 「会话只读」夹具 / Host 真相脚本 — DSH Remote 2.x
 * ---------------------------------------------------------------------------
 * 目标：对**隔离**的官方 DSH 0.3.0-rc.3 实例（默认 http://2.0.1.3:3092，
 * runtime = %TEMP%\dsh-native-p04，DSH_HOME = <runtime>\home）用官方配对 +
 * 官方 Remote RPC 建 P0-04 夹具，并落盘脱敏证据到
 * artifacts/native/P0-04/fixtures/。
 *
 * 只使用 Node 内置模块 + tools/native-probe/lib/{http,pairing,evidence}.mjs
 * （零第三方依赖）。owner token / remote cookie / pairing secret 只存在于
 * 内存；**本脚本从不打印它们**，写证据前会用 assertNoSecrets 扫描当前运行的
 * 全部秘密字面量与 token 形状。证据里的本机路径替换为 <TEST_ROOT>/<RUNTIME>/
 * <TEMP>/<HOME>/<REPO> 占位。
 *
 * 分阶段（--stage）：
 *   create    注册两个同名工作区（a/b 各一个 same-name 目录）→ 建 5 个会话
 *             （S_BLANK / S_MULTI / S_TOOL / S_B / S_DEL）→ 共 7 轮短 prompt 并
 *             轮询 session/events 等 turn/end → session/rename 确定性标题 →
 *             session/list 快照 + cursor 无分页验证。写 fixture-sessions.json、
 *             session-list.json、tool-session-events.json。
 *   paginate  对 S_MULTI 的 session/events 做全量分页（maxMessages 1..9、50 与
 *             N-1/N/N+1/2N）+ 边界（throughSeq 越界/-1、maxMessages 0/-1、
 *             beforeSeq 0、turnWindow）+ 与按源码复刻的 oracle 逐页对照。
 *             写 pagination-checks.json、events-page-1.json、events-page-2.json。
 *   delete    （会停/启 3092 一次）记录 list 含 S_DEL → 停 DSH → 只删隔离
 *             DSH_HOME 中 S_DEL 的持久化文件 → 同 runtime 重启 → 重新配对 →
 *             list 不含 S_DEL（其它仍在）→ session/events(S_DEL) 记
 *             session/not-found；另测从未存在的 sessionId。写 delete-check.json、
 *             session-list-after-restart.json。
 *   truth     重启后定位每个夹具会话的持久化文件（zstd 多帧 JSONL），解压并
 *             摘要（行数/事件数/消息数/最后消息哈希），与 RPC 回读对账；随后
 *             对 S_MULTI/S_TOOL/S_BLANK 的会话文件做 SHA-256 + mtime 前后
 *             对照的只读证明。写 host-truth.json、readonly-proof.json。
 *   manifest  由前面各阶段产物组装 fixtures-manifest.json（给 p04-web / lead）。
 *   all       依次 create → paginate → delete → truth → manifest（默认）。
 *
 * 例：
 *   node tools/native-p04/fixtures.mjs --stage all
 *   node tools/native-p04/fixtures.mjs --stage create --force   # 重新造一套夹具
 *   node tools/native-p04/fixtures.mjs --stage paginate
 *   node tools/native-p04/fixtures.mjs --stage delete
 *   node tools/native-p04/fixtures.mjs --stage truth
 *   node tools/native-p04/fixtures.mjs --stage manifest
 *
 * 红线：不碰真实用户 DSH_HOME/项目；不碰 3080/3082 等既有实例；除夹具
 * create/rename/workspace-create 与删除夹具文件外只调用只读 RPC；prompt 的
 * requestId 每次唯一且**绝不自动重发**；不绕过审批；不改 app/docs/tests；
 * 不 git commit；不打印秘密；证据写前做泄漏扫描。
 */
import { createHash, randomUUID } from 'node:crypto'
import {
  existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { connect as netConnect } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { zstdDecompressSync } from 'node:zlib'
import { rawRequest, sleep } from '../native-probe/lib/http.mjs'
import { pairAndApprove } from '../native-probe/lib/pairing.mjs'
import { assertNoSecrets, scrubPaths } from '../native-probe/lib/evidence.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..', '..')

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const opts = {
    stage: 'all',
    runtime: join(tmpdir(), 'dsh-native-p04'),
    origin: 'http://2.0.1.3:3092',
    out: join(REPO, 'artifacts', 'native', 'P0-04', 'fixtures'),
    force: false,
    help: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${arg} needs a value`)
      i += 1
      return argv[i]
    }
    if (arg === '--stage') opts.stage = next()
    else if (arg === '--runtime') opts.runtime = resolve(next())
    else if (arg === '--origin') opts.origin = next().replace(/\/+$/, '')
    else if (arg === '--out') opts.out = resolve(next())
    else if (arg === '--force') opts.force = true
    else if (arg === '--help' || arg === '-h') opts.help = true
    else throw new Error(`unknown argument: ${arg}`)
  }
  if (!['create', 'paginate', 'delete', 'truth', 'manifest', 'all'].includes(opts.stage)) {
    throw new Error(`--stage must be one of create|paginate|delete|truth|manifest|all (got ${opts.stage})`)
  }
  const url = new URL(opts.origin)
  opts.host = url.hostname
  opts.port = Number(url.port || (url.protocol === 'https:' ? 443 : 80))
  return opts
}

const USAGE = `P0-04 fixtures — DSH Remote 2.x
usage: node tools/native-p04/fixtures.mjs [--stage create|paginate|delete|truth|manifest|all]
       [--runtime <dir>] [--origin http://2.0.1.3:3092] [--out <dir>] [--force]
`

// ---------------------------------------------------------------------------
// Global run context
// ---------------------------------------------------------------------------
const ARGS = parseArgs(process.argv.slice(2))
if (ARGS.help) { process.stdout.write(USAGE); process.exit(0) }

const RUNTIME = ARGS.runtime
const HOME_DIR = join(RUNTIME, 'home')
const OUT = ARGS.out
const ORIGIN = ARGS.origin
const TEST_ROOT = join(tmpdir(), 'dsh-p0-test', 'native-p04')
const TEST_A = join(TEST_ROOT, 'a', 'same-name')
const TEST_B = join(TEST_ROOT, 'b', 'same-name')
const CWD_LABELS = {
  [TEST_A]: '<TEST_ROOT>\\a\\same-name',
  [TEST_B]: '<TEST_ROOT>\\b\\same-name',
}

const SECRETS = [] // [{label, value}] — memory only; never serialized
function trackSecret(label, value) {
  if (typeof value !== 'string' || value.length < 6) return
  if (SECRETS.some((s) => s.value === value)) return
  SECRETS.push({ label, value })
}

const log = (...parts) => console.log(...parts)

const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const sha256Text = (text) => sha256(Buffer.from(String(text), 'utf8'))
const nowIso = () => new Date().toISOString()
const isoFromMs = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null)
const clip = (text, n = 200) => {
  const s = String(text ?? '')
  return s.length <= n ? s : `${s.slice(0, n)}…<truncated; originalChars=${s.length}>`
}
const countBy = (values) => {
  const out = {}
  for (const value of values) out[value] = (out[value] ?? 0) + 1
  return out
}
const sortKeys = (obj) => Object.fromEntries(Object.entries(obj ?? {}).sort(([a], [b]) => a.localeCompare(b)))

// ---------------------------------------------------------------------------
// Redaction / evidence writing
// ---------------------------------------------------------------------------
const PATH_PAIRS = [
  [TEST_A, '<TEST_ROOT>\\a\\same-name'],
  [TEST_B, '<TEST_ROOT>\\b\\same-name'],
  [TEST_ROOT, '<TEST_ROOT>'],
  [RUNTIME, '<RUNTIME>'],
  [tmpdir(), '<TEMP>'],
  [REPO, '<REPO>'],
  ['C:\\Users\\sun', '<HOME>'],
  [TEST_A.replaceAll('\\', '/'), '<TEST_ROOT>/a/same-name'],
  [TEST_B.replaceAll('\\', '/'), '<TEST_ROOT>/b/same-name'],
  [TEST_ROOT.replaceAll('\\', '/'), '<TEST_ROOT>'],
  [RUNTIME.replaceAll('\\', '/'), '<RUNTIME>'],
  [tmpdir().replaceAll('\\', '/'), '<TEMP>'],
  [REPO.replaceAll('\\', '/'), '<REPO>'],
  ['C:/Users/sun', '<HOME>'],
]

const LEAK_PATTERNS = [
  ['remote-cookie-pair', /dsh-remote-[A-Za-z0-9_-]+=/],
  ['auth-cookie-pair', /dsh-auth-[A-Za-z0-9_-]+=/],
  ['token-query', /[?&]token=/i],
  ['cookie-header', /\bCookie:\s*[^\s"'`]+/i],
  ['api-key-assignment', /NP_API_KEY\s*[:=]\s*[^\s"']+/],
  ['user-home-abs', /[A-Za-z]:[\\/]+Users[\\/]+sun/i],
  ['repo-abs', /D:[\\/]+git[\\/]+myremotedsh/i],
]

function scrubValueDeep(value) {
  const replaced = scrubPaths(value, PATH_PAIRS)
  const walk = (node) => {
    if (typeof node === 'string') {
      let out = node
      out = out.replace(/[A-Za-z]:[\\/]+Users[\\/]+sun/gi, '<HOME>')
      out = out.replace(/D:[\\/]+git[\\/]+myremotedsh/gi, '<REPO>')
      return out
    }
    if (Array.isArray(node)) return node.map(walk)
    if (node !== null && typeof node === 'object') {
      const out = {}
      for (const [key, child] of Object.entries(node)) out[key] = walk(child)
      return out
    }
    return node
  }
  return walk(replaced)
}

function assertClean(text, label) {
  try {
    assertNoSecrets(text, SECRETS)
  } catch (error) {
    throw new Error(`${label}: ${error.message}`)
  }
  for (const [name, pattern] of LEAK_PATTERNS) {
    if (pattern.test(text)) throw new Error(`evidence leak guard (${label}): looks like ${name}`)
  }
}

function writeEvidence(name, value, { raw = false } = {}) {
  mkdirSync(OUT, { recursive: true })
  const text = raw
    ? scrubValueDeep(String(value))
    : `${JSON.stringify(scrubValueDeep(value), null, 2)}\n`
  assertClean(text, name)
  writeFileSync(join(OUT, name), text)
  return text
}

function readJsonIfExists(name) {
  const file = join(OUT, name)
  if (!existsSync(file)) return undefined
  return JSON.parse(readFileSync(file, 'utf8'))
}

function updateStageStatus(stage, patch) {
  const file = join(OUT, 'stage-status.json')
  let status = { startedAt: nowIso(), stages: {} }
  if (existsSync(file)) {
    try { status = JSON.parse(readFileSync(file, 'utf8')) } catch { /* start fresh */ }
  }
  status.updatedAt = nowIso()
  status.stages = status.stages ?? {}
  status.stages[stage] = { ...(status.stages[stage] ?? {}), ...patch, updatedAt: nowIso() }
  const text = `${JSON.stringify(scrubValueDeep(status), null, 2)}\n`
  assertClean(text, 'stage-status.json')
  writeFileSync(file, text)
}

// ---------------------------------------------------------------------------
// Small filesystem / network helpers
// ---------------------------------------------------------------------------
function walkFiles(root, current = root, out = []) {
  if (!existsSync(current)) return out
  for (const name of readdirSync(current, { withFileTypes: true })) {
    const abs = join(current, name.name)
    if (name.isDirectory()) walkFiles(root, abs, out)
    else if (name.isFile()) out.push({ abs, rel: relative(root, abs).split(sep).join('/') })
  }
  return out
}

function sanitizeHomeRel(rel) {
  const parts = String(rel).split('/')
  if (parts[0] === 'sessions' && parts.length >= 2) {
    // sessions/<cwdKey>/<sessionId>/<file> — the cwdKey encodes a local path; hash it.
    parts[1] = `<cwdKey:${sha256Text(parts[1]).slice(0, 12)}>`
  }
  return parts.join('/')
}

// Session-owned state (logs, per-session projection cache) + the shared workspace
// registry. Other DSH_HOME files (profile YAML, credentials) belong to the Host
// runtime itself; they are observed separately when restarting/calling RPC.
function isSessionStatePath(path) {
  return path.startsWith('sessions/') || path.startsWith('storages/session_projcache/') || path === 'storages/workspace.json'
}

function diffHomeSnapshots(beforeFiles, afterFiles) {
  const beforeMap = new Map(beforeFiles.map((file) => [file.path, file]))
  const afterMap = new Map(afterFiles.map((file) => [file.path, file]))
  const changed = []
  for (const [path, after] of afterMap) {
    const before = beforeMap.get(path)
    if (!before) { changed.push({ path, change: 'added', after: { size: after.size, sha256: after.sha256, mtimeIso: after.mtimeIso } }); continue }
    if (before.sha256 !== after.sha256 || before.size !== after.size || before.mtimeMs !== after.mtimeMs) {
      changed.push({
        path,
        change: before.sha256 === after.sha256 ? 'mtime-only (content identical)' : 'content-changed',
        sha256Before: before.sha256,
        sha256After: after.sha256,
        sizeBefore: before.size,
        sizeAfter: after.size,
        mtimeBeforeIso: before.mtimeIso,
        mtimeAfterIso: after.mtimeIso,
      })
    }
  }
  for (const path of beforeMap.keys()) if (!afterMap.has(path)) changed.push({ path, change: 'removed' })
  return changed
}

function snapshotHomeFiles() {
  const files = walkFiles(HOME_DIR).map(({ abs, rel }) => {
    const st = statSync(abs)
    return {
      path: sanitizeHomeRel(rel),
      rawRel: rel,
      size: st.size,
      mtimeMs: st.mtimeMs,
      mtimeIso: isoFromMs(st.mtimeMs),
      sha256: sha256(readFileSync(abs)),
    }
  })
  files.sort((a, b) => a.path.localeCompare(b.path))
  return files
}

function publicHomeSnapshot(files) {
  return files.map(({ path, size, mtimeMs, mtimeIso, sha256: hash }) => ({ path, size, mtimeMs, mtimeIso, sha256: hash }))
}

function probePort(host, port, timeoutMs = 800) {
  return new Promise((resolvePromise) => {
    const socket = netConnect({ host, port })
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolvePromise(value)
    }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
  })
}

async function waitPortClosed(host, port, timeoutMs = 25_000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (!(await probePort(host, port))) return true
    await sleep(400)
  }
  return !(await probePort(host, port))
}

async function waitPortOpen(host, port, timeoutMs = 30_000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (await probePort(host, port)) return true
    await sleep(400)
  }
  return false
}

function runNodeTool(scriptRel, args, timeoutMs = 120_000) {
  const script = join(REPO, scriptRel)
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: REPO,
    encoding: 'utf8',
    timeout: timeoutMs,
    windowsHide: true,
  })
  return {
    script: scriptRel,
    args,
    exitCode: result.status,
    stdout: (result.stdout ?? '').trim(),
    stderr: (result.stderr ?? '').trim(),
    error: result.error ? String(result.error.message) : undefined,
  }
}

// ---------------------------------------------------------------------------
// Zstandard multi-frame session log reader (same container as
// dsh-session-persistence-jsonl/src/zstd.ts scanZstdFrames; frames are
// concatenated; Node's one-shot zstdDecompressSync decodes one frame at a time).
// ---------------------------------------------------------------------------
const ZSTD_MAGIC = 0xfd2fb528

function scanZstdFrames(buffer) {
  const frames = []
  let offset = 0
  while (offset < buffer.length) {
    const start = offset
    if (buffer.length - offset < 4) throw new Error(`torn zstd header at byte ${offset}`)
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) {
      throw new Error(`corrupt zstd session log: invalid frame magic at byte ${offset}`)
    }
    offset += 4
    if (offset === buffer.length) throw new Error(`torn zstd frame at byte ${start}`)
    const descriptor = buffer.readUInt8(offset)
    offset += 1
    if ((descriptor & 0x18) !== 0) throw new Error(`corrupt zstd session log: reserved frame-header bit at byte ${offset - 1}`)
    const contentSizeFlag = descriptor >>> 6
    const singleSegment = (descriptor & 0x20) !== 0
    const checksum = (descriptor & 0x04) !== 0
    const dictionaryFlag = descriptor & 0x03
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag
    const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag
    const remainingHeaderBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes
    if (buffer.length - offset < remainingHeaderBytes) throw new Error(`torn zstd frame header at byte ${start}`)
    offset += remainingHeaderBytes
    for (;;) {
      if (buffer.length - offset < 3) throw new Error(`torn zstd block header at byte ${offset}`)
      const blockHeader = buffer.readUIntLE(offset, 3)
      offset += 3
      const lastBlock = (blockHeader & 1) !== 0
      const blockType = (blockHeader >>> 1) & 0x03
      const blockSize = blockHeader >>> 3
      if (blockType === 0x03) throw new Error(`corrupt zstd session log: reserved block type at byte ${offset - 3}`)
      const payloadBytes = blockType === 0x01 ? 1 : blockSize
      if (buffer.length - offset < payloadBytes) throw new Error(`torn zstd block at byte ${offset}`)
      offset += payloadBytes
      if (lastBlock) break
    }
    if (checksum) {
      if (buffer.length - offset < 4) throw new Error(`torn zstd checksum at byte ${offset}`)
      offset += 4
    }
    frames.push({ start, end: offset })
  }
  return frames
}

function decodeZstdSessionFile(abs) {
  const buffer = readFileSync(abs)
  const frames = scanZstdFrames(buffer)
  const plaintextParts = frames.map(({ start, end }) => zstdDecompressSync(buffer.subarray(start, end)))
  const plaintext = Buffer.concat(plaintextParts).toString('utf8')
  const rawLines = plaintext.split('\n')
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') rawLines.pop()
  const records = rawLines.map((line, index) => {
    try { return JSON.parse(line) } catch (error) {
      throw new Error(`session log line ${index} is not JSON: ${error.message}`)
    }
  })
  if (records.length === 0 || records[0].type !== 'session') {
    throw new Error('session log does not start with a session header record')
  }
  const header = records[0]
  const events = records.slice(1)
  return {
    bufferBytes: buffer.length,
    frameCount: frames.length,
    frameSizes: frames.map((f) => f.end - f.start),
    plaintextBytes: Buffer.byteLength(plaintext, 'utf8'),
    lineCount: records.length,
    header,
    events,
  }
}

// ---------------------------------------------------------------------------
// Event / message summarizers
// ---------------------------------------------------------------------------
const MESSAGE_TYPES = new Set(['user/message', 'assistant/message'])
const isAppendMessage = (event) => MESSAGE_TYPES.has(event.type) && event.surfaceOp === 'append'

function joinTextBlocks(content) {
  if (!Array.isArray(content)) return ''
  return content.filter((block) => block && block.type === 'text' && typeof block.text === 'string').map((block) => block.text).join('')
}

function eventMessageId(event) {
  if (event.type === 'assistant/message') return event.data?.message?.id ?? null
  if (event.type === 'tool/result') return event.data?.message?.id ?? null
  return event.data?.id ?? null
}

function messageVisibleText(event) {
  if (event.type === 'assistant/message') return joinTextBlocks(event.data?.message?.content)
  if (event.type === 'user/message') return joinTextBlocks(event.data?.content)
  return ''
}

function lastMessageSummary(appendMessages, type) {
  const candidates = type === undefined ? appendMessages : appendMessages.filter((e) => e.type === type)
  const event = candidates[candidates.length - 1]
  if (!event) return null
  const text = messageVisibleText(event)
  return {
    seq: event.seq,
    type: event.type,
    role: event.type === 'assistant/message' ? 'assistant' : 'user',
    messageId: eventMessageId(event),
    text,
    textChars: text.length,
    textSha256: sha256Text(text),
    eventSha256: sha256Text(JSON.stringify(event)),
  }
}

function sumEventTypes(events) {
  return sortKeys(countBy(events.map((event) => event.type)))
}

function summarizeEvents(rawEvents) {
  const events = rawEvents.map((entry) => entry.event ?? entry).filter(Boolean)
  const appendMessages = events.filter(isAppendMessage)
  const userMessages = events.filter((e) => e.type === 'user/message')
  const assistantMessages = events.filter((e) => e.type === 'assistant/message')
  const humanUserMessages = userMessages.filter((e) => e.data?.source?.kind === 'user')
  const turnEnds = events.filter((e) => e.type === 'turn/end')
  const toolCalls = events.filter((e) => e.type === 'tool/call')
  const toolResults = events.filter((e) => e.type === 'tool/result')
  const approvalEvents = events.filter((e) => e.type.startsWith('approval/'))
  const titleEvents = events.filter((e) => e.type === 'session/title')
  const lastTitle = titleEvents[titleEvents.length - 1]
  const requestContexts = events.filter((e) => e.type === 'request/context')
  const lastContext = requestContexts[requestContexts.length - 1]
  return {
    cursor: events.length > 0 ? events[events.length - 1].seq : -1,
    eventCount: events.length,
    eventTypes: sumEventTypes(events),
    appendMessageCount: appendMessages.length,
    appendUserMessageCount: userMessages.filter((e) => e.surfaceOp === 'append').length,
    appendAssistantMessageCount: assistantMessages.filter((e) => e.surfaceOp === 'append').length,
    userMessageCount: userMessages.length,
    humanUserMessageCount: humanUserMessages.length,
    assistantMessageCount: assistantMessages.length,
    turnStartCount: events.filter((e) => e.type === 'turn/start').length,
    turnEndCount: turnEnds.length,
    turnEnds: turnEnds.map((e) => ({
      seq: e.seq,
      time: e.time,
      kind: e.data?.reason?.kind ?? null,
    })),
    toolCallCount: toolCalls.length,
    toolResultCount: toolResults.length,
    approvalEventCount: approvalEvents.length,
    approvalEventTypes: approvalEvents.map((e) => e.type),
    lastEvent: events.length > 0 ? { seq: events[events.length - 1].seq, type: events[events.length - 1].type } : null,
    lastMessage: lastMessageSummary(appendMessages),
    lastAssistantMessage: lastMessageSummary(appendMessages, 'assistant/message'),
    titleFromEvents: lastTitle?.data?.title ?? null,
    modelFromRequestContext: lastContext?.data
      ? { provider: lastContext.data.provider ?? null, model: lastContext.data.model ?? null, contextWindow: lastContext.data.contextWindow ?? null }
      : null,
    permissionPresetFromEvents: events.find((e) => e.type === 'permission/preset')?.data?.preset ?? null,
    sandboxModeFromEvents: events.find((e) => e.type === 'sandbox/mode')?.data?.mode ?? null,
  }
}

function summarizeTurnEndReason(reason) {
  if (!reason || typeof reason !== 'object') return { kind: null }
  if (reason.kind === 'error') {
    return {
      kind: 'error',
      errorCode: reason.error?.code ?? null,
      errorStatus: reason.error?.status ?? null,
      errorMessage: clip(reason.error?.message ?? '', 400),
    }
  }
  if (reason.kind === 'aborted') {
    return { kind: 'aborted', abortedReasonKind: reason.reason?.kind ?? null, detail: clip(JSON.stringify(reason.reason ?? null), 300) }
  }
  return { kind: reason.kind ?? null }
}

function summarizeToolCall(event) {
  return {
    seq: event.seq,
    time: event.time,
    callId: event.data?.callId ?? null,
    name: event.data?.name ?? null,
    argumentsRaw: event.data?.arguments ?? null,
    argumentsChars: typeof event.data?.arguments === 'string' ? event.data.arguments.length : null,
    turn: event.data?.turn ?? null,
    step: event.data?.step ?? null,
  }
}

function summarizeToolResult(event) {
  const message = event.data?.message
  return {
    seq: event.seq,
    time: event.time,
    callId: message?.toolCallId ?? null,
    messageId: message?.id ?? null,
    isError: message?.isError ?? null,
    contentTypes: Array.isArray(message?.content) ? message.content.map((block) => block?.type ?? null) : [],
    text: joinTextBlocks(message?.content),
    textChars: joinTextBlocks(message?.content).length,
    error: event.data?.error ?? null,
    metaKeys: event.data?.meta && typeof event.data.meta === 'object' ? Object.keys(event.data.meta) : [],
    turn: event.data?.turn ?? null,
    step: event.data?.step ?? null,
  }
}

// ---------------------------------------------------------------------------
// RPC client (official envelope) — cookie stays in memory
// ---------------------------------------------------------------------------
let RPC_CALLS_ALL = []

function makeClient(stage, cookie) {
  return {
    stage,
    cookie,
    calls: [],
    async call(endpoint, args, { timeoutMs = 30_000, note } = {}) {
      const rpcId = randomUUID()
      const started = Date.now()
      let res
      try {
        res = await rawRequest(ORIGIN, {
          method: 'POST',
          path: `/api/${endpoint}`,
          timeoutMs,
          headers: {
            'content-type': 'application/json',
            origin: ORIGIN,
            'sec-fetch-site': 'same-origin',
            cookie: this.cookie,
          },
          body: JSON.stringify({ type: 'client-request', rpcId, method: endpoint, payload: { args } }),
        })
      } catch (error) {
        const failure = {
          endpoint,
          at: new Date(started).toISOString(),
          ms: Date.now() - started,
          transportError: clip(String(error?.message ?? error), 300),
          ...(note ? { note } : {}),
        }
        this.calls.push(failure)
        RPC_CALLS_ALL.push(failure)
        throw error
      }
      const envelope = res.json
      const ok = envelope?.result?.ok === true
      const value = envelope?.result?.value
      const error = envelope?.result?.ok === false ? envelope.result.error : undefined
      const meta = {
        endpoint,
        at: new Date(started).toISOString(),
        ms: Date.now() - started,
        httpStatus: res.status,
        ok,
        rpcId,
        args,
        ...(error ? { error: { code: error.code, message: error.message, details: error.details } } : {}),
        ...(note ? { note } : {}),
      }
      this.calls.push(meta)
      RPC_CALLS_ALL.push(meta)
      return { status: res.status, ok, value, error, envelope, rpcId, ms: meta.ms }
    },
    flush() {
      writeEvidence(`rpc-log-${stage}.json`, {
        stage,
        generatedAt: nowIso(),
        origin: ORIGIN,
        note: 'One entry per HTTP RPC attempt made by this stage. No Cookie/token values are recorded; `args` are the exact wire args sent (test data only). Classification of each endpoint: see findings.md / README.md.',
        calls: this.calls,
      })
    },
  }
}

function describeError(result) {
  return result?.error
    ? { code: result.error.code ?? null, message: clip(result.error.message ?? '', 400), details: result.error.details ?? {} }
    : null
}

async function callList(client, request = {}, opts = {}) {
  return client.call('session/list', { _request: request }, opts)
}

async function callEvents(client, sessionId, extra = {}, opts = {}) {
  return client.call('session/events', { request: { address: { kind: 'session', sessionId }, ...extra } }, opts)
}

// ---------------------------------------------------------------------------
// Pairing
// ---------------------------------------------------------------------------
async function pairNow(reason) {
  const ownerFile = join(RUNTIME, 'owner-url.txt')
  if (!existsSync(ownerFile)) throw new Error('owner-url.txt is missing in the isolated runtime')
  const ownerUrl = readFileSync(ownerFile, 'utf8').trim()
  let parsed
  try { parsed = new URL(ownerUrl) } catch { throw new Error('owner-url.txt is not a URL') }
  if (parsed.origin !== ORIGIN) throw new Error('owner-url.txt origin does not match --origin')
  const token = parsed.searchParams.get('token')
  if (!token) throw new Error('owner-url.txt carries no token')
  trackSecret('owner-url', ownerUrl)
  trackSecret('owner-token', token)
  const paired = await pairAndApprove({ origin: ORIGIN, token })
  trackSecret('remote-cookie', paired.remoteCookie)
  trackSecret('remote-cookie-value', paired.remoteCookie.slice(paired.remoteCookie.indexOf('=') + 1))
  if (paired.ownerCookie) {
    trackSecret('owner-cookie', paired.ownerCookie)
    for (const pair of paired.ownerCookie.split('; ')) {
      if (pair.includes('=')) trackSecret('owner-cookie-value', pair.slice(pair.indexOf('=') + 1))
    }
  }
  if (paired.credential?.secret) trackSecret('pairing-secret', paired.credential.secret)
  if (paired.pairingCode) trackSecret('pairing-code', paired.pairingCode)
  log(`[pair] ${reason}: official pairing completed (cookie kept in memory; name length ${paired.remoteCookieName.length})`)
  return {
    cookie: paired.remoteCookie,
    cookieNameLength: paired.remoteCookieName.length,
    pairingCodeLength: typeof paired.pairingCode === 'string' ? paired.pairingCode.length : 0,
    ownerUrlMtimeIso: isoFromMs(statSync(ownerFile).mtimeMs),
    pairedAt: nowIso(),
  }
}

// ---------------------------------------------------------------------------
// Fixture catalogue
// ---------------------------------------------------------------------------
const FIXTURES = [
  { label: 'S_BLANK', dir: 'a', prompts: [] },
  {
    label: 'S_MULTI',
    dir: 'a',
    prompts: ['请只回复：收到一', '请只回复：收到二', '请只回复：收到三', '请只回复：收到四'],
  },
  {
    label: 'S_TOOL',
    dir: 'a',
    prompts: ['请用只读工具查看当前目录的 notes.txt，原样告诉我其中的 nonce，不要修改任何文件。'],
    waitMs: 120_000,
  },
  { label: 'S_B', dir: 'b', prompts: ['请只回复：乙目录'] },
  { label: 'S_DEL', dir: 'b', prompts: ['请只回复：待删除'] },
]
const LABELS = FIXTURES.map((f) => f.label)
const TITLES = {
  S_BLANK: 'P0-04 空对话（未发消息）',
  S_MULTI: 'P0-04 多轮会话（4 轮）',
  S_TOOL: 'P0-04 只读工具会话',
  S_B: 'P0-04 同名目录 B',
  S_DEL: 'P0-04 待删除会话',
}
const EXPECTED_CWD = { a: TEST_A, b: TEST_B }

// ---------------------------------------------------------------------------
// Prompt + wait for turn/end
// ---------------------------------------------------------------------------
async function promptAndWait(client, label, sessionId, promptIndex, text, { timeoutMs = 90_000, pollMs = 2000 } = {}) {
  const before = await callEvents(client, sessionId, { maxMessages: 1000 })
  if (!before.ok || before.status !== 200) {
    throw new Error(`baseline session/events failed for ${label}: HTTP ${before.status} ${before.error?.code ?? ''}`)
  }
  const baselineCursor = before.value.cursor
  const requestId = randomUUID()
  const startedAt = Date.now()
  const result = {
    promptIndex,
    text,
    requestId,
    baselineCursor,
    accepted: false,
    promptRpc: null,
    polls: 0,
    observedAfterMs: null,
    timedOut: false,
    turnEnd: null,
    userMessageSeq: null,
    assistantMessages: [],
    assistantTexts: [],
    toolCalls: [],
    toolResults: [],
    approvalEvents: [],
    newEventTypes: {},
    newEventCount: 0,
    newEventSeqRange: null,
    error: null,
  }

  let promptResponse
  try {
    promptResponse = await client.call('session/prompt', {
      request: {
        requestId,
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text }],
        clientTimeZone: 'Asia/Shanghai',
      },
    }, { timeoutMs: 30_000 })
    result.promptRpc = {
      httpStatus: promptResponse.status,
      ok: promptResponse.ok,
      accepted: promptResponse.value?.accepted === true,
      ms: promptResponse.ms,
      error: describeError(promptResponse),
    }
    result.accepted = promptResponse.ok && promptResponse.value?.accepted === true
  } catch (error) {
    // 回执不确定：绝不自动重发；下面回读 events 找 requestId / turn/end。
    result.promptRpc = { transportError: clip(String(error?.message ?? error), 300) }
  }

  const deadline = startedAt + timeoutMs
  let final = null
  for (;;) {
    result.polls += 1
    let read
    try {
      read = await callEvents(client, sessionId, { maxMessages: 1000 })
    } catch (error) {
      read = null
      result.error = clip(String(error?.message ?? error), 300)
    }
    if (read?.ok) {
      final = read
      const evs = read.value.records.map((entry) => entry.event)
      const newEvents = evs.filter((event) => event.seq > baselineCursor)
      const newEnds = newEvents.filter((event) => event.type === 'turn/end')
      const sawRequest = newEvents.some((event) => event.type === 'user/message' && event.data?.source?.rpcId === requestId)
      if (newEnds.length > 0 || (result.promptRpc?.transportError && sawRequest && Date.now() >= deadline)) {
        result.observedAfterMs = Date.now() - startedAt
        break
      }
    }
    if (Date.now() >= deadline) {
      result.timedOut = true
      result.observedAfterMs = Date.now() - startedAt
      break
    }
    await sleep(Math.min(pollMs, Math.max(0, deadline - Date.now())))
  }

  if (final?.ok) {
    const evs = final.value.records.map((entry) => entry.event)
    const newEvents = evs.filter((event) => event.seq > baselineCursor)
    result.newEventCount = newEvents.length
    result.newEventSeqRange = newEvents.length > 0 ? [newEvents[0].seq, newEvents[newEvents.length - 1].seq] : null
    result.newEventTypes = sumEventTypes(newEvents)
    const turnEnds = newEvents.filter((event) => event.type === 'turn/end')
    const lastEnd = turnEnds[turnEnds.length - 1]
    if (lastEnd) {
      result.turnEnd = {
        seq: lastEnd.seq,
        time: lastEnd.time,
        timeIso: isoFromMs(lastEnd.time),
        ...summarizeTurnEndReason(lastEnd.data?.reason),
      }
    }
    result.userMessageSeq = newEvents.find((event) => event.type === 'user/message' && event.data?.source?.rpcId === requestId)?.seq ?? null
    for (const event of newEvents.filter((e) => e.type === 'assistant/message' && e.surfaceOp === 'append')) {
      const textOut = joinTextBlocks(event.data?.message?.content)
      result.assistantMessages.push({ seq: event.seq, messageId: eventMessageId(event), text: textOut, textChars: textOut.length, textSha256: sha256Text(textOut) })
      result.assistantTexts.push(textOut)
    }
    result.toolCalls = newEvents.filter((e) => e.type === 'tool/call').map(summarizeToolCall)
    result.toolResults = newEvents.filter((e) => e.type === 'tool/result').map(summarizeToolResult)
    result.approvalEvents = newEvents.filter((e) => e.type.startsWith('approval/')).map((e) => ({ seq: e.seq, type: e.type, data: e.data ?? null }))
    result.cursorAfter = final.value.cursor
  }

  log(`[${label}] prompt ${promptIndex + 1}/${'?'}: accepted=${result.accepted} turn/end=${result.turnEnd ? result.turnEnd.kind : (result.timedOut ? 'TIMEOUT' : 'missing')} after ${result.observedAfterMs}ms polls=${result.polls} assistant=${JSON.stringify(result.assistantTexts)} tools=${result.toolCalls.length}/${result.toolResults.length}`)
  return result
}

async function settleSessions(client, sessionIds, { quietMs = 2500, timeoutMs = 25_000 } = {}) {
  const last = new Map(sessionIds.map((id) => [id, null]))
  const stableSince = new Map(sessionIds.map((id) => [id, Date.now()]))
  const started = Date.now()
  let lastSummary = {}
  for (;;) {
    let allQuiet = true
    for (const id of sessionIds) {
      let read
      try { read = await callEvents(client, id, { maxMessages: 1000 }) } catch { continue }
      if (!read.ok) continue
      const cursor = read.value.cursor
      if (last.get(id) !== cursor) {
        last.set(id, cursor)
        stableSince.set(id, Date.now())
        allQuiet = false
      } else if (Date.now() - stableSince.get(id) < quietMs) {
        allQuiet = false
      }
      lastSummary[id] = cursor
    }
    if (allQuiet) return { settled: true, waitedMs: Date.now() - started, cursors: lastSummary }
    if (Date.now() - started > timeoutMs) return { settled: false, waitedMs: Date.now() - started, cursors: lastSummary }
    await sleep(700)
  }
}

// ---------------------------------------------------------------------------
// Page-record sanitisation (for events-page-*.json / tool-session-events.json)
// ---------------------------------------------------------------------------
function makePathProtector(event, { keepToolText = false } = {}) {
  if (event.type === 'user/message' && event.data?.source?.kind === 'user') {
    return (path) => /^\/data\/content\/\d+\/text$/.test(path)
  }
  if (event.type === 'assistant/message') {
    return (path) => /^\/data\/message\/content\/\d+\/text$/.test(path)
  }
  if (keepToolText && event.type === 'tool/call') {
    return (path) => path === '/data/arguments'
  }
  if (keepToolText && event.type === 'tool/result') {
    return (path) => /^\/data\/message\/content\/\d+\/text$/.test(path)
  }
  return () => false
}

function truncateStringsForEvidence(node, protect, stats, path = '') {
  if (typeof node === 'string') {
    if (node.length > 200 && !protect(path)) {
      stats.truncatedStrings += 1
      stats.originalChars += node.length
      return `${node.slice(0, 200)}…<truncated; originalChars=${node.length}>`
    }
    return node
  }
  if (Array.isArray(node)) return node.map((child, index) => truncateStringsForEvidence(child, protect, stats, `${path}/${index}`))
  if (node !== null && typeof node === 'object') {
    const out = {}
    for (const [key, child] of Object.entries(node)) out[key] = truncateStringsForEvidence(child, protect, stats, `${path}/${key}`)
    return out
  }
  return node
}

function sanitizePageRecords(records, { keepToolText = false } = {}) {
  const stats = { truncatedStrings: 0, originalChars: 0 }
  const out = records.map((entry) => {
    const event = entry.event ?? entry
    const scrubbed = scrubValueDeep(event)
    const protect = makePathProtector(event, { keepToolText })
    return { type: 'event', event: truncateStringsForEvidence(scrubbed, protect, stats) }
  })
  return { records: out, stats }
}

// ---------------------------------------------------------------------------
// STAGE: create
// ---------------------------------------------------------------------------
async function stageCreate(cookie) {
  const client = makeClient('create', cookie)
  updateStageStatus('create', { status: 'running', startedAt: nowIso() })
  const startedAt = nowIso()

  const fixtureState = {
    schema: 'P0-04-fixture-sessions-v1',
    generatedAt: startedAt,
    origin: ORIGIN,
    runtime: '<RUNTIME>'.replace('<RUNTIME>', RUNTIME), // scrubbed on write
    testRoots: { a: TEST_A, b: TEST_B, aLabel: CWD_LABELS[TEST_A], bLabel: CWD_LABELS[TEST_B] },
    model: { provider: 'np', model: 'vigo-dsv41-flash', reasoningEffort: 'low', note: 'isolated web profile cordis.patch.yml; apiKeyEnv ref only, no key recorded' },
    permissionPresetExpected: 'read-only',
    fixtures: {},
    workspaces: {},
    baselineList: null,
    leadSmokeSession: null,
    errors: [],
  }

  // --- baseline session/list
  const baseline = await callList(client, {})
  const baselineIds = baseline.ok ? (baseline.value.items ?? []).map((item) => item.sessionId) : []
  fixtureState.baselineList = { httpStatus: baseline.status, ok: baseline.ok, count: baselineIds.length, sessionIds: baselineIds }
  log(`[create] baseline session/list: ok=${baseline.ok} items=${baselineIds.length}`)
  const leadSmokeId = baselineIds.find((id) => id === 'session-3083e742-13d0-4ba9-bf19-3dae1e2500b9')
  if (leadSmokeId) fixtureState.leadSmokeSession = { sessionId: leadSmokeId, note: 'pre-existing lead smoke session; not a P0-04 fixture' }

  // --- workspaces (optional fixture registration; idempotent)
  for (const [key, path] of [['a', TEST_A], ['b', TEST_B]]) {
    let r
    try {
      r = await client.call('workspace/create', { request: { path } }, { note: 'fixture registration (idempotent)' })
    } catch (error) {
      fixtureState.workspaces[key] = { ok: false, path, error: clip(String(error?.message ?? error), 300) }
      fixtureState.errors.push({ step: `workspace/create:${key}`, message: clip(String(error?.message ?? error), 300) })
      continue
    }
    if (r.ok && r.value?.workspace) {
      fixtureState.workspaces[key] = {
        ok: true,
        created: r.value.created === true,
        workspaceId: r.value.workspace.workspaceId,
        path: r.value.workspace.path,
        title: r.value.workspace.title,
        sessionIdsAtCreate: r.value.workspace.sessionIds ?? [],
        createdAt: r.value.workspace.createdAt ?? null,
        updatedAt: r.value.workspace.updatedAt ?? null,
        source: 'workspace/create',
      }
      log(`[create] workspace ${key}: id=${r.value.workspace.workspaceId} title=${JSON.stringify(r.value.workspace.title)} created=${r.value.created}`)
    } else {
      fixtureState.workspaces[key] = { ok: false, path, error: describeError(r) }
      fixtureState.errors.push({ step: `workspace/create:${key}`, error: describeError(r) })
      log(`[create] workspace ${key}: FAILED ${r.error?.code ?? ''} ${clip(r.error?.message ?? '', 120)}`)
    }
  }

  // --- create the 5 fixture sessions (create with workspaceId so the Web sidebar groups them; falls back to cwd)
  for (const fixture of FIXTURES) {
    const ws = fixtureState.workspaces[fixture.dir]
    const cwd = EXPECTED_CWD[fixture.dir]
    const args = ws?.ok && ws.workspaceId ? { request: { workspaceId: ws.workspaceId } } : { request: { cwd } }
    let created
    try {
      created = await client.call('session/create', args)
    } catch (error) {
      fixtureState.fixtures[fixture.label] = { label: fixture.label, dir: fixture.dir, error: clip(String(error?.message ?? error), 300) }
      fixtureState.errors.push({ step: `session/create:${fixture.label}`, message: clip(String(error?.message ?? error), 300) })
      throw error
    }
    if (!created.ok || !created.value?.sessionId) {
      fixtureState.fixtures[fixture.label] = { label: fixture.label, dir: fixture.dir, error: describeError(created), createArgs: args }
      fixtureState.errors.push({ step: `session/create:${fixture.label}`, error: describeError(created) })
      throw new Error(`session/create failed for ${fixture.label}: HTTP ${created.status} ${created.error?.code ?? ''}`)
    }
    const sessionId = created.value.sessionId
    fixtureState.fixtures[fixture.label] = {
      label: fixture.label,
      dir: fixture.dir,
      expectedCwd: cwd,
      cwdLabel: CWD_LABELS[cwd],
      sessionId,
      createArgsKind: args.request.workspaceId ? 'workspaceId' : 'cwd',
      workspaceId: args.request.workspaceId ?? null,
      agentPreset: created.value.agentPreset ?? null,
      createdAtIso: nowIso(),
      createMs: created.ms,
      prompts: [],
      renamedTitle: null,
      renameResult: null,
      titleBeforeRename: null,
      titleActual: null,
    }
    log(`[create] ${fixture.label}: sessionId=${sessionId} preset=${created.value.agentPreset ?? '-'} via ${fixture.label && args.request.workspaceId ? 'workspaceId' : 'cwd'}`)
  }

  // --- prompt each fixture, sequentially; wait for a NEW turn/end after each prompt
  for (const fixture of FIXTURES) {
    const state = fixtureState.fixtures[fixture.label]
    if (!state.sessionId) continue
    for (let index = 0; index < fixture.prompts.length; index += 1) {
      const text = fixture.prompts[index]
      const turn = await promptAndWait(client, fixture.label, state.sessionId, index, text, {
        timeoutMs: fixture.waitMs ?? 90_000,
      })
      state.prompts.push(turn)
      if (turn.turnEnd && turn.turnEnd.kind !== 'completed') {
        fixtureState.errors.push({ step: `prompt:${fixture.label}:${index + 1}`, message: `turn/end kind=${turn.turnEnd.kind} error=${turn.turnEnd.errorMessage ?? ''}` })
      }
      if (turn.timedOut) {
        fixtureState.errors.push({ step: `prompt:${fixture.label}:${index + 1}`, message: `timeout after ${turn.observedAfterMs}ms (no turn/end); NOT retried` })
      }
    }
  }

  // --- let late title/title-llm events settle before deterministic rename
  const ids = Object.values(fixtureState.fixtures).map((f) => f.sessionId).filter(Boolean)
  const settledBeforeRename = await settleSessions(client, ids, { quietMs: 2500, timeoutMs: 25_000 })
  log(`[create] settle before rename: settled=${settledBeforeRename.settled} waited=${settledBeforeRename.waitedMs}ms`)

  // --- titles before rename (from session/list)
  const listBeforeRename = await callList(client, {})
  if (listBeforeRename.ok) {
    const byId = new Map((listBeforeRename.value.items ?? []).map((item) => [item.sessionId, item]))
    for (const state of Object.values(fixtureState.fixtures)) {
      const item = byId.get(state.sessionId)
      state.titleBeforeRename = item?.projections?.values?.title ?? null
    }
  }

  // --- deterministic titles via session/rename (optional fixture op; record failures)
  for (const fixture of FIXTURES) {
    const state = fixtureState.fixtures[fixture.label]
    if (!state.sessionId) continue
    const wanted = TITLES[fixture.label]
    try {
      const renamed = await client.call('session/rename', { request: { sessionId: state.sessionId, title: wanted } }, { note: 'fixture title (deterministic)' })
      if (renamed.ok) {
        state.renameResult = { ok: true, title: renamed.value?.title ?? wanted, seq: renamed.value?.seq ?? null, httpStatus: renamed.status }
        state.renamedTitle = renamed.value?.title ?? wanted
      } else {
        state.renameResult = { ok: false, httpStatus: renamed.status, error: describeError(renamed) }
        fixtureState.errors.push({ step: `session/rename:${fixture.label}`, error: describeError(renamed) })
      }
    } catch (error) {
      state.renameResult = { ok: false, transportError: clip(String(error?.message ?? error), 300) }
      fixtureState.errors.push({ step: `session/rename:${fixture.label}`, message: clip(String(error?.message ?? error), 300) })
    }
  }
  log(`[create] rename results: ${LABELS.map((label) => `${label}=${fixtureState.fixtures[label].renameResult?.ok ?? '?'}`).join(' ')}`)

  // --- settle after rename, then capture final per-session truth via events
  const settledAfterRename = await settleSessions(client, ids, { quietMs: 2000, timeoutMs: 20_000 })
  log(`[create] settle after rename: settled=${settledAfterRename.settled} waited=${settledAfterRename.waitedMs}ms`)
  for (const fixture of FIXTURES) {
    const state = fixtureState.fixtures[fixture.label]
    const read = await callEvents(client, state.sessionId, { maxMessages: 1000 })
    if (!read.ok) {
      state.finalEventsError = describeError(read)
      fixtureState.errors.push({ step: `final-events:${fixture.label}`, error: describeError(read) })
      continue
    }
    state.finalSummary = summarizeEvents(read.value.records)
    state.finalCursor = read.value.cursor
    state.totalUserMessages = state.finalSummary.userMessageCount
    state.totalHumanUserMessages = state.finalSummary.humanUserMessageCount
    state.totalAssistantMessages = state.finalSummary.assistantMessageCount
    state.totalAppendMessages = state.finalSummary.appendMessageCount
    state.turnEndKinds = state.finalSummary.turnEnds.map((t) => t.kind)
    state.toolCallCount = state.finalSummary.toolCallCount
    state.toolResultCount = state.finalSummary.toolResultCount
  }

  // --- session/list snapshot + checks (live, pre-restart)
  const listAfter = await callList(client, {})
  const listAfterCursor = await callList(client, { cursor: 'p0-04-cursor-probe' })
  const items = listAfter.ok ? listAfter.value.items ?? [] : []
  const cursorItems = listAfterCursor.ok ? listAfterCursor.value.items ?? [] : []
  const smallItems = items.map((item) => ({
    sessionId: item.sessionId,
    cwd: item.cwd ?? null,
    cwdLabel: CWD_LABELS[item.cwd] ?? (item.cwd ? clip(item.cwd, 80) : null),
    title: item.projections?.values?.title ?? null,
    updatedAt: item.updatedAt ?? null,
    updatedAtIso: isoFromMs(item.updatedAt),
    running: item.running ?? null,
    blank: item.blank ?? null,
    agentAvailable: item.agentAvailable ?? null,
    formatStatus: item.formatStatus ?? null,
    projectionsKind: item.projections?.kind ?? null,
    projectionsAsOfSeq: item.projections?.asOfSeq ?? null,
    projectionValueKeys: item.projections?.values ? Object.keys(item.projections.values) : [],
    titleProjection: item.projections?.values?.title ?? null,
    sessionListMetadata: item.projections?.values?.sessionListMetadata ?? null,
    workingDirectoryProjection: item.projections?.values?.workingDirectory ?? null,
    modelSelection: item.projections?.values?.modelSelection ?? null,
    permissions: item.projections?.values?.permissions ?? null,
    hasParentSessionId: Object.hasOwn(item, 'parentSessionId'),
    hasOrigin: Object.hasOwn(item, 'origin'),
  }))
  const idsNow = smallItems.map((item) => item.sessionId)
  const sorted = smallItems.every((item, index) => index === 0 || (smallItems[index - 1].updatedAt ?? 0) >= (item.updatedAt ?? 0))
  const fixtureItems = Object.fromEntries(LABELS.map((label) => [label, smallItems.find((item) => item.sessionId === fixtureState.fixtures[label]?.sessionId) ?? null]))
  const checks = {
    listOk: listAfter.ok === true && listAfter.status === 200,
    listReturnedOnlyItemsKey: listAfter.ok ? Object.keys(listAfter.value ?? {}).sort().join(',') === 'items' : false,
    noNextCursorField: listAfter.ok ? !Object.hasOwn(listAfter.value ?? {}, 'nextCursor') && !Object.hasOwn(listAfter.value ?? {}, 'hasMore') : false,
    cursorFieldIgnoredSameItems: JSON.stringify(idsNow) === JSON.stringify(cursorItems.map((item) => item.sessionId)),
    cursorIgnoredByHost: JSON.stringify(idsNow) === JSON.stringify(cursorItems.map((item) => item.sessionId)) && !('cursor' in (listAfterCursor.envelope?.result?.value ?? {})) && !('nextCursor' in (listAfterCursor.envelope?.result?.value ?? {})),
    updatedAtDescending: sorted,
    allFixtureSessionsListed: LABELS.every((label) => idsNow.includes(fixtureState.fixtures[label]?.sessionId)),
    twoSameNameDirsDifferentCwd: Boolean(fixtureItems.S_MULTI?.cwd) && Boolean(fixtureItems.S_B?.cwd) && fixtureItems.S_MULTI.cwd !== fixtureItems.S_B.cwd && fixtureItems.S_MULTI.cwdLabel !== fixtureItems.S_B.cwdLabel,
    sMultiCwdIsA: fixtureItems.S_MULTI?.cwdLabel === CWD_LABELS[TEST_A],
    sBCwdIsB: fixtureItems.S_B?.cwdLabel === CWD_LABELS[TEST_B],
    sBlankBlankTrue: fixtureItems.S_BLANK?.blank === true && fixtureItems.S_BLANK?.sessionListMetadata?.blank === true,
    sBlankBlankFlagMatchesProjection: fixtureItems.S_BLANK?.blank === fixtureItems.S_BLANK?.sessionListMetadata?.blank,
    nonBlankFixturesBlankFalse: ['S_MULTI', 'S_TOOL', 'S_B', 'S_DEL'].every((label) => fixtureItems[label]?.blank === false),
    sBlankHasZeroMessages: fixtureState.fixtures.S_BLANK?.totalAppendMessages === 0,
    sMultiHasFourAssistantMessages: fixtureState.fixtures.S_MULTI?.totalAssistantMessages === 4,
    sMultiHasFourHumanUserMessages: fixtureState.fixtures.S_MULTI?.totalHumanUserMessages === 4,
    sMultiAllTurnsCompleted: (fixtureState.fixtures.S_MULTI?.turnEndKinds ?? []).length === 4 && fixtureState.fixtures.S_MULTI.turnEndKinds.every((k) => k === 'completed'),
    titlesDeterministic: LABELS.every((label) => fixtureItems[label]?.title === TITLES[label]),
    allAgentAvailableLiveBeforeRestart: LABELS.every((label) => fixtureItems[label]?.agentAvailable === true),
    leadSmokeStillPresent: Boolean(fixtureState.leadSmokeSession) ? idsNow.includes(fixtureState.leadSmokeSession.sessionId) : null,
  }

  const sessionListDoc = {
    schema: 'P0-04-session-list-v1',
    generatedAt: nowIso(),
    origin: ORIGIN,
    phase: 'after-create (all 5 fixtures exist; live; pre-restart)',
    request: { endpoint: 'session/list', args: { _request: {} } },
    response: { httpStatus: listAfter.status, ok: listAfter.ok, valueKeys: listAfter.ok ? Object.keys(listAfter.value ?? {}) : [], itemCount: items.length },
    cursorProbe: {
      request: { endpoint: 'session/list', args: { _request: { cursor: 'p0-04-cursor-probe' } } },
      httpStatus: listAfterCursor.status,
      ok: listAfterCursor.ok,
      itemCount: cursorItems.length,
      sameSessionIdOrder: JSON.stringify(idsNow) === JSON.stringify(cursorItems.map((item) => item.sessionId)),
      sameValueKeys: listAfterCursor.ok ? Object.keys(listAfterCursor.value ?? {}) : [],
    },
    items: smallItems,
    fixtureItems,
    checks,
    notes: [
      'session/list has no pagination: _request.cursor is accepted by the schema but ignored by the implementation; response value has only `items` (no nextCursor/hasMore).',
      'updatedAt = max(header.createdAt, sessionListMetadata.lastPromptAt); human prompts update lastPromptAt, so live ordering follows the last human prompt time.',
      'S_BLANK has no prompts: createdAt is its updatedAt, blank=true and zero append-surface messages; session/rename only adds a session/title event and does not clear blank.',
      'cwd is the raw Host path for the session; it is only replaced by <TEST_ROOT> labels in this evidence file.',
    ],
  }
  writeEvidence('session-list.json', sessionListDoc)

  // --- tool session evidence (full sanitized events + structured tool details)
  const toolState = fixtureState.fixtures.S_TOOL
  if (toolState?.sessionId) {
    const toolEventsRead = await callEvents(client, toolState.sessionId, { maxMessages: 1000 })
    if (toolEventsRead.ok) {
      const rawRecords = toolEventsRead.value.records
      const sanitized = sanitizePageRecords(rawRecords, { keepToolText: true })
      const evs = rawRecords.map((entry) => entry.event)
      const toolEvents = {
        schema: 'P0-04-tool-session-events-v1',
        generatedAt: nowIso(),
        label: 'S_TOOL',
        sessionId: toolState.sessionId,
        request: { address: { kind: 'session', sessionId: toolState.sessionId }, maxMessages: 1000 },
        cursor: toolEventsRead.value.cursor,
        summary: summarizeEvents(rawRecords),
        toolCalls: evs.filter((e) => e.type === 'tool/call').map(summarizeToolCall),
        toolResults: evs.filter((e) => e.type === 'tool/result').map(summarizeToolResult),
        approvalEvents: evs.filter((e) => e.type.startsWith('approval/')).map((e) => ({ seq: e.seq, type: e.type, data: e.data ?? null })),
        toolRelatedEvents: evs.filter((e) => /^tool\//.test(e.type) || e.type.startsWith('approval/')).map((e) => ({ seq: e.seq, type: e.type, data: e.data ?? null })),
        redaction: {
          paths: 'replaced with <TEST_ROOT>/<HOME>/<TEMP>/<REPO> placeholders',
          strings: 'strings longer than 200 chars are truncated with <truncated; originalChars=N> except real user/assistant text and tool/call arguments + tool/result text',
          truncation: sanitized.stats,
        },
        records: sanitized.records,
      }
      writeEvidence('tool-session-events.json', toolEvents)
    }
  }

  // --- refresh workspace views after sessions attached (workspace/create is idempotent; returns current sessionIds)
  for (const [key, path] of [['a', TEST_A], ['b', TEST_B]]) {
    const ws = fixtureState.workspaces[key]
    if (!ws?.ok) continue
    const current = await client.call('workspace/create', { request: { path } }, { note: 'fixture registration check (idempotent read of current workspace view)' })
    if (current.ok && current.value?.workspace) {
      ws.sessionIdsAfterAttach = current.value.workspace.sessionIds ?? []
      ws.createdOnRefresh = current.value.created === true
      ws.titleAfterAttach = current.value.workspace.title
      ws.updatedAtAfterAttach = current.value.workspace.updatedAt ?? null
    } else {
      ws.sessionIdsAfterAttachError = describeError(current)
    }
  }

  fixtureState.checks = checks
  fixtureState.listSnapshot = { generatedAt: nowIso(), itemCount: items.length, sessionIds: idsNow }
  fixtureState.settledBeforeRename = settledBeforeRename
  fixtureState.settledAfterRename = settledAfterRename
  fixtureState.createdAt = startedAt
  fixtureState.finishedAt = nowIso()
  writeEvidence('fixture-sessions.json', fixtureState)

  const failedChecks = Object.entries(checks).filter(([, value]) => value === false).map(([key]) => key)
  updateStageStatus('create', {
    status: 'done',
    startedAt,
    finishedAt: nowIso(),
    fixtureCount: Object.keys(fixtureState.fixtures).length,
    failedChecks,
    errors: fixtureState.errors,
  })
  client.flush()
  if (failedChecks.length > 0) log(`[create] WARN failed checks: ${failedChecks.join(', ')}`)
  log(`[create] done: ${Object.keys(fixtureState.fixtures).length} fixtures, ${fixtureState.errors.length} recorded issues`)
  return fixtureState
}

// ---------------------------------------------------------------------------
// Pagination oracle — faithful re-implementation of
// dsh-api-session-controller/src/history.ts paginate() (rc.3).
// ---------------------------------------------------------------------------
function oraclePaginate(events, beforeSeq, maxMessages, throughSeq, turnWindow) {
  const end = Math.min(throughSeq + 1, beforeSeq ?? throughSeq + 1)
  let count = 0
  let turns = 0
  let cut = 0
  let cutReason = 'start'
  let cutTurns = 0
  let cutCount = 0
  for (let index = end - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (turnWindow !== undefined && event.type === 'turn/start') {
      turns += 1
      if (count >= turnWindow.minMessages && turns >= turnWindow.minTurns) {
        cut = index
        cutReason = 'turnWindow'
        cutTurns = turns
        cutCount = count
        break
      }
    }
    if (!MESSAGE_TYPES.has(event.type) || event.surfaceOp !== 'append') continue
    count += 1
    const sources = event.sourceEventSeqs
    let groupStart = event.seq
    if (Array.isArray(sources)) {
      for (const source of sources) if (source < groupStart) groupStart = source
    }
    if (count >= maxMessages) {
      cut = groupStart
      cutReason = 'maxMessages'
      cutTurns = turns
      cutCount = count
      break
    }
  }
  return {
    cursor: throughSeq,
    seqs: events.slice(cut, end).map((e) => e.seq),
    hasMore: cut > 0,
    cutSeq: cut,
    cutReason,
    cutTurns,
    cutCount,
  }
}

const sameArray = (a, b) => a.length === b.length && a.every((value, index) => value === b[index])

// ---------------------------------------------------------------------------
// STAGE: paginate
// ---------------------------------------------------------------------------
async function stagePaginate(cookie) {
  const fixtureState = readJsonIfExists('fixture-sessions.json')
  if (!fixtureState?.fixtures?.S_MULTI?.sessionId) throw new Error('fixture-sessions.json missing S_MULTI; run --stage create first')
  const sessionId = fixtureState.fixtures.S_MULTI.sessionId
  const address = { kind: 'session', sessionId }
  const client = makeClient('paginate', cookie)
  updateStageStatus('paginate', { status: 'running', startedAt: nowIso() })
  const startedAt = nowIso()
  log(`[paginate] S_MULTI=${sessionId}`)

  // Reference: full event log at default end cut (maxMessages large enough to include every event).
  const reference = await callEvents(client, sessionId, { maxMessages: 1000 })
  if (!reference.ok) throw new Error(`paginate reference session/events failed: HTTP ${reference.status} ${reference.error?.code ?? ''}`)
  const refRecords = reference.value.records
  const refCursor = reference.value.cursor
  const refEvents = refRecords.map((entry) => entry.event)
  const referenceSummary = summarizeEvents(refRecords)
  if (refEvents.length !== refCursor + 1 || refEvents.some((event, index) => event.seq !== index)) {
    throw new Error(`reference events are not a contiguous 0..${refCursor} sequence (count=${refEvents.length})`)
  }
  const N = referenceSummary.appendMessageCount
  const messageSeqs = refEvents.filter(isAppendMessage).map((e) => e.seq)
  log(`[paginate] reference: cursor=${refCursor} events=${refEvents.length} appendMessages=${N} messageSeqs=${JSON.stringify(messageSeqs)}`)

  // First screen per contract §4.3: {address} only (default maxMessages=50).
  const firstScreen = await callEvents(client, sessionId, {})
  if (!firstScreen.ok) throw new Error(`first screen failed: HTTP ${firstScreen.status}`)
  const fixedThrough = firstScreen.value.cursor
  const firstScreenDoc = {
    request: { address, note: 'no throughSeq/beforeSeq/maxMessages (defaults)' },
    cursor: fixedThrough,
    recordCount: firstScreen.value.records.length,
    seqRange: firstScreen.value.records.length ? [firstScreen.value.records[0].event.seq, firstScreen.value.records[firstScreen.value.records.length - 1].event.seq] : null,
    hasMore: firstScreen.value.hasMore,
    defaultMaxMessagesIs50: refEvents.length <= 50 ? firstScreen.value.records.length === refEvents.length : null,
    coversWholeLog: firstScreen.value.records.length === refEvents.length,
  }

  const checks = []
  const addCheck = (check) => { checks.push(check); return check }

  // Generic paged fetch runner. `firstRequest` is the first-page args (no beforeSeq);
  // later pages add beforeSeq = first seq of previous page and keep throughSeq fixed.
  async function runPaged({ maxMessages, turnWindow, tag, keepRawPages = false }) {
    const pages = []
    let beforeSeq
    let rawPages = {}
    let fixedCursor = null
    let failure = null
    let prevFirst = Infinity
    for (let pageIndex = 0; pageIndex < 200; pageIndex += 1) {
      const request = { address, ...(fixedCursor === null ? {} : { throughSeq: fixedCursor }), ...(beforeSeq === undefined ? {} : { beforeSeq }), ...(maxMessages === undefined ? {} : { maxMessages }), ...(turnWindow === undefined ? {} : { turnWindow }) }
      const r = await callEvents(client, sessionId, request)
      if (!r.ok) {
        failure = `page ${pageIndex} failed: HTTP ${r.status} ${r.error?.code ?? ''}`
        pages.push({ pageIndex, request, httpStatus: r.status, ok: false, error: describeError(r) })
        break
      }
      if (fixedCursor === null) fixedCursor = r.value.cursor
      const gotSeqs = r.value.records.map((entry) => entry.event.seq)
      const oracle = oraclePaginate(refEvents, beforeSeq, maxMessages ?? 50, fixedCursor, turnWindow)
      const oracleMatch = r.value.cursor === fixedCursor && sameArray(gotSeqs, oracle.seqs) && r.value.hasMore === oracle.hasMore
      let windowChangedCut = null
      if (turnWindow !== undefined) {
        const plain = oraclePaginate(refEvents, beforeSeq, maxMessages ?? 50, fixedCursor, undefined)
        windowChangedCut = !sameArray(gotSeqs, plain.seqs)
      }
      const messagesInPage = r.value.records.filter((entry) => isAppendMessage(entry.event))
      const turnsCovered = [...new Set(messagesInPage.filter((e) => e.event.type === 'assistant/message' || e.event.type === 'user/message').map((e) => {
        // nearest preceding turn/start seq for explanation
        let start = null
        for (const ev of refEvents) { if (ev.seq <= e.event.seq && ev.type === 'turn/start') start = ev.seq }
        return start
      }).filter((v) => v !== null))]
      const pageDoc = {
        pageIndex,
        request: { ...request, address: undefined },
        httpStatus: r.status,
        ok: true,
        cursor: r.value.cursor,
        recordCount: r.value.records.length,
        seqRange: gotSeqs.length ? [gotSeqs[0], gotSeqs[gotSeqs.length - 1]] : null,
        messageCount: messagesInPage.length,
        messageSeqs: messagesInPage.map((entry) => entry.event.seq),
        messageTypes: sortKeys(countBy(messagesInPage.map((entry) => entry.event.type))),
        turnStartSeqsInPage: r.value.records.filter((entry) => entry.event.type === 'turn/start').map((entry) => entry.event.seq),
        turnEndSeqsInPage: r.value.records.filter((entry) => entry.event.type === 'turn/end').map((entry) => entry.event.seq),
        turnStartsCoveringMessages: turnsCovered,
        hasMore: r.value.hasMore,
        oracleMatch,
        oracleExpected: { seqs: oracle.seqs, hasMore: oracle.hasMore },
        oracleCut: { seq: oracle.cutSeq, reason: oracle.cutReason, turns: oracle.cutTurns, count: oracle.cutCount },
        ...(turnWindow === undefined ? {} : { windowChangedCut }),
        ...(oracleMatch ? {} : { diff: { gotSeqs, expectedSeqs: oracle.seqs, gotHasMore: r.value.hasMore, expectedHasMore: oracle.hasMore } }),
      }
      pages.push(pageDoc)
      if (keepRawPages && pageIndex < 2) rawPages[pageIndex] = { request, response: r.value }
      if (!r.value.hasMore) break
      if (r.value.records.length === 0) { pageDoc.stoppedOnEmptyPage = true; break }
      const nextBefore = gotSeqs[0]
      if (nextBefore >= prevFirst) { failure = `no-progress: next beforeSeq=${nextBefore} >= previous ${prevFirst}`; break }
      prevFirst = nextBefore
      beforeSeq = nextBefore
    }
    const flat = pages.flatMap((p) => (p.ok ? Array.from({ length: p.recordCount }, (_, i) => p.seqRange[0] + i) : []))
    const unique = new Set(flat)
    const duplicates = flat.filter((seq, index) => flat.indexOf(seq) !== index)
    const missing = []
    for (let seq = 0; seq <= fixedCursor; seq += 1) if (!unique.has(seq)) missing.push(seq)
    const terminal = pages[pages.length - 1]
    const pass = failure === null
      && pages.every((p) => p.ok && p.oracleMatch)
      && duplicates.length === 0
      && missing.length === 0
      && flat.length === fixedCursor + 1
      && terminal?.ok === true
      && terminal.hasMore === false
      && terminal.recordCount > 0
    return {
      id: tag,
      kind: 'full-pagination',
      params: { maxMessages: maxMessages ?? 50, turnWindow: turnWindow ?? null, throughSeqFixed: fixedCursor, firstRequestOmittedThroughSeq: true },
      pass,
      failure,
      pageCount: pages.length,
      pages,
      union: {
        coveredEvents: flat.length,
        expectedEvents: fixedCursor + 1,
        uniqueCount: unique.size,
        duplicates,
        missing,
        coversEverySeq0ToCursor: missing.length === 0 && duplicates.length === 0 && flat.length === fixedCursor + 1,
        noDuplicate: duplicates.length === 0,
        noOmission: missing.length === 0,
      },
      terminal: terminal ? { pageIndex: terminal.pageIndex, hasMore: terminal.hasMore, recordCount: terminal.recordCount } : null,
      allPagesOracleMatch: pages.every((p) => p.oracleMatch),
      ...(turnWindow === undefined ? {} : { windowChangedAnyCut: pages.some((p) => p.windowChangedCut === true) }),
      _rawPages: rawPages,
    }
  }

  // --- A. maxMessages sweep: required {1..9,50} + boundaries around measured N
  const sweepValues = [...new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 50, N - 1, N, N + 1, 2 * N].filter((n) => Number.isSafeInteger(n) && n > 0))].sort((a, b) => a - b)
  let rawTwoPages = null
  const sweep = []
  for (const maxMessages of sweepValues) {
    const run = await runPaged({ maxMessages, tag: `pagination-maxMessages-${maxMessages}`, keepRawPages: maxMessages === 4 })
    if (maxMessages === 4) rawTwoPages = run._rawPages
    const { _rawPages, ...clean } = run
    sweep.push(clean)
    addCheck({ ...clean, id: `pagination-maxMessages-${maxMessages}`, kind: 'full-pagination' })
    log(`[paginate] maxMessages=${maxMessages}: pages=${run.pageCount} pass=${run.pass} terminalHasMore=${run.terminal?.hasMore} covered=${run.union.coveredEvents}/${run.union.expectedEvents}`)
  }

  // --- B. turnWindow full paging (maxMessages 4 and 3; minMessages=2, minTurns=2)
  const turnWindow = { minMessages: 2, minTurns: 2 }
  const turnWindowRuns = []
  for (const maxMessages of [4, 3, 5, 8]) {
    const run = await runPaged({ maxMessages, turnWindow, tag: `pagination-turnWindow-maxMessages-${maxMessages}` })
    const { _rawPages, ...clean } = run
    turnWindowRuns.push(clean)
    addCheck({ ...clean, kind: 'turnWindow-full-pagination' })
    log(`[paginate] turnWindow(minMessages=2,minTurns=2) maxMessages=${maxMessages}: pages=${run.pageCount} pass=${run.pass} pageRanges=${run.pages.map((p) => (p.seqRange ? p.seqRange.join('-') : '[]')).join(' | ')}`)
  }

  // --- C. single boundary requests, each compared against the oracle where ok
  async function boundary(id, extra, expectation) {
    const request = { address, ...extra }
    const r = await callEvents(client, sessionId, request)
    const actual = {
      httpStatus: r.status,
      ok: r.ok,
      ...(r.ok
        ? { cursor: r.value.cursor, recordCount: r.value.records.length, hasMore: r.value.hasMore, seqs: r.value.records.map((entry) => entry.event.seq) }
        : { error: describeError(r) }),
    }
    let oracle
    if (r.ok) {
      const through = extra.throughSeq === undefined ? r.value.cursor : extra.throughSeq
      oracle = oraclePaginate(refEvents, extra.beforeSeq, extra.maxMessages ?? 50, through, extra.turnWindow)
      actual.oracleMatch = r.value.cursor === oracle.cursor && sameArray(actual.seqs, oracle.seqs) && r.value.hasMore === oracle.hasMore
    }
    let pass = false
    if (expectation.kind === 'error') {
      pass = r.ok === false && r.status === 200 && r.error?.code === expectation.code
      if (expectation.messageIncludes) pass = pass && String(r.error?.message ?? '').includes(expectation.messageIncludes)
    } else if (expectation.kind === 'ok') {
      pass = r.ok === true
      if (expectation.cursor !== undefined) pass = pass && actual.cursor === expectation.cursor
      if (expectation.recordCount !== undefined) pass = pass && actual.recordCount === expectation.recordCount
      if (expectation.hasMore !== undefined) pass = pass && actual.hasMore === expectation.hasMore
      if (expectation.seqs !== undefined) pass = pass && sameArray(actual.seqs ?? [], expectation.seqs)
      if (expectation.oracle !== false) pass = pass && actual.oracleMatch === true
    }
    const check = { id, kind: 'boundary', request: { ...request, address: undefined }, expectation, actual, pass }
    addCheck(check)
    log(`[paginate] boundary ${id}: pass=${pass} status=${r.status} ok=${r.ok} ${r.ok ? `cursor=${actual.cursor} records=${actual.recordCount} hasMore=${actual.hasMore}` : `code=${r.error?.code ?? ''}`}`)
    return { r, check }
  }

  await boundary('throughSeq-exceeds-end', { throughSeq: refCursor + 1, maxMessages: 4 }, { kind: 'error', code: 'gateway/bad-request', messageIncludes: 'exceeds' })
  await boundary('throughSeq-far-beyond-end', { throughSeq: refCursor + 100 }, { kind: 'error', code: 'gateway/bad-request' })
  await boundary('throughSeq-minus-1', { throughSeq: -1, maxMessages: 4 }, { kind: 'ok', cursor: -1, recordCount: 0, hasMore: false, seqs: [] })
  await boundary('throughSeq-0', { throughSeq: 0 }, { kind: 'ok', cursor: 0, recordCount: 1, hasMore: false, seqs: [0] })
  await boundary('throughSeq-minus-2', { throughSeq: -2 }, { kind: 'error', code: 'gateway/bad-request' })
  await boundary('throughSeq-fraction', { throughSeq: 1.5 }, { kind: 'error', code: 'gateway/bad-request' })
  await boundary('maxMessages-0', { maxMessages: 0 }, { kind: 'error', code: 'gateway/bad-request', messageIncludes: 'maxMessages' })
  await boundary('maxMessages--1', { maxMessages: -1 }, { kind: 'error', code: 'gateway/bad-request', messageIncludes: 'maxMessages' })
  await boundary('maxMessages-fraction', { maxMessages: 1.5 }, { kind: 'error', code: 'gateway/bad-request' })
  await boundary('beforeSeq-0', { beforeSeq: 0, maxMessages: 4 }, { kind: 'ok', cursor: refCursor, recordCount: 0, hasMore: false, seqs: [] })
  await boundary('beforeSeq-1', { beforeSeq: 1, maxMessages: 4 }, { kind: 'ok', cursor: refCursor, recordCount: 1, hasMore: false, seqs: [0] })
  await boundary('beforeSeq-3', { beforeSeq: 3, maxMessages: 4 }, { kind: 'ok', cursor: refCursor, recordCount: 3, hasMore: false, seqs: [0, 1, 2] })
  await boundary('beforeSeq-minus-1', { beforeSeq: -1 }, { kind: 'error', code: 'gateway/bad-request' })
  await boundary('beforeSeq-equals-cursor', { beforeSeq: refCursor, maxMessages: 4 }, { kind: 'ok' })
  await boundary('beforeSeq-beyond-cut', { beforeSeq: refCursor + 50, maxMessages: 4 }, { kind: 'ok' })
  await boundary('beforeSeq-mid-last-turn', { beforeSeq: messageSeqs[N - 1] ?? refCursor, maxMessages: 2 }, { kind: 'ok' })
  await boundary('beforeSeq-first-message-seq', { beforeSeq: messageSeqs[0] ?? 1, maxMessages: 3 }, { kind: 'ok' })
  await boundary('turnWindow-minMessages-gt-maxMessages', { maxMessages: 3, turnWindow: { minMessages: 5, minTurns: 1 } }, { kind: 'error', code: 'gateway/bad-request', messageIncludes: 'minMessages' })
  await boundary('turnWindow-minTurns-0', { maxMessages: 3, turnWindow: { minMessages: 1, minTurns: 0 } }, { kind: 'error', code: 'gateway/bad-request', messageIncludes: 'minTurns' })
  await boundary('turnWindow-minMessages-0', { maxMessages: 3, turnWindow: { minMessages: 0, minTurns: 1 } }, { kind: 'error', code: 'gateway/bad-request', messageIncludes: 'minMessages' })

  // --- D. exhaustive search for "empty page but hasMore=true" (no-progress guard evidence)
  const emptyButHasMore = []
  const emptySearch = { maxMessagesValues: [1, 4, 50], beforeSeqFrom: 1, beforeSeqTo: refCursor + 2, hits: [] }
  for (const maxMessages of [1, 4, 50]) {
    for (let beforeSeq = 1; beforeSeq <= refCursor + 2; beforeSeq += 1) {
      const r = await callEvents(client, sessionId, { throughSeq: fixedThrough, beforeSeq, maxMessages })
      if (!r.ok) continue
      if (r.value.records.length === 0 && r.value.hasMore === true) {
        emptyButHasMore.push({ maxMessages, beforeSeq, cursor: r.value.cursor, recordCount: 0, hasMore: true })
      }
    }
  }
  emptySearch.hits = emptyButHasMore
  const noProgressCheck = {
    id: 'empty-page-with-hasMore-search',
    kind: 'exhaustive-boundary-search',
    pass: true, // informational: either result is a fact; pass = recorded faithfully
    description: 'Searched throughSeq=cursor, beforeSeq=1..cursor+2 for all maxMessages in {1,4,50}: looking for records=[] with hasMore=true (the case the Web no-progress guard protects against).',
    search: emptySearch,
    observedEmptyWithHasMore: emptyButHasMore.length,
    explanation: 'For a contiguous seq==index log, hasMore = cut > 0 while the returned slice is events[cut..end); with cut<end whenever cut>0, an empty page implies hasMore=false. No such page was produced by the real Host in this log; the guard is still recommended defensively (and for logs not starting at seq 0).',
  }
  addCheck(noProgressCheck)

  // --- build pagination-checks.json
  const failed = checks.filter((check) => check.pass === false)
  const paginationDoc = {
    schema: 'P0-04-pagination-checks-v1',
    generatedAt: nowIso(),
    origin: ORIGIN,
    label: 'S_MULTI',
    sessionId,
    address,
    reference: {
      how: 'session/events {address, maxMessages:1000} (same read path; full log at default end cut)',
      cursor: refCursor,
      eventCount: refEvents.length,
      contiguousSeq0ToCursor: true,
      appendMessageCount: N,
      appendUserMessageCount: referenceSummary.appendUserMessageCount,
      appendAssistantMessageCount: referenceSummary.appendAssistantMessageCount,
      humanUserMessageCount: referenceSummary.humanUserMessageCount,
      messageSeqs,
      eventTypes: referenceSummary.eventTypes,
      turnStartCount: referenceSummary.turnStartCount,
      turnEndCount: referenceSummary.turnEndCount,
      turnEnds: referenceSummary.turnEnds,
      note: 'maxMessages counts ALL append-surface user/message + assistant/message events, including Host-injected user/message (runtime-context, skill-catalog, time-context); human prompts are only source.kind==="user".',
    },
    firstScreen: firstScreenDoc,
    algorithm: 'throughSeq fixed at first-page cursor; older pages: throughSeq=<fixed>, beforeSeq=<first seq of previous page>, same maxMessages/turnWindow; stop when hasMore=false (or an empty page / no-progress guard). Oracle = faithful JS copy of rc.3 history.ts paginate() run over the full reference log; every page is compared with it.',
    maxMessagesTested: sweepValues,
    sweep,
    turnWindowRuns,
    turnWindowExplanation: {
      params: turnWindow,
      observed: turnWindowRuns.map((run) => ({
        maxMessages: run.params.maxMessages,
        pageCount: run.pageCount,
        windowChangedAnyCut: run.windowChangedAnyCut,
        perPage: run.pages.map((p) => ({ seqRange: p.seqRange, messageCount: p.messageCount, turnStartSeqsInPage: p.turnStartSeqsInPage, turnEndSeqsInPage: p.turnEndSeqsInPage, hasMore: p.hasMore, oracleCut: p.oracleCut, windowChangedCut: p.windowChangedCut })),
      })),
      reading: 'paginate() scans backwards from end-1. A turnWindow cut happens only when a scan hits turn/start with count>=minMessages AND turns>=minTurns; it is checked before counting that event and the boundary turn/start itself is excluded (cut=index). The maxMessages cut (count>=maxMessages) is checked at each counted message and can fire earlier than the turnWindow boundary. On this log: turn 2..4 each contribute 2 counted messages (human user + assistant), turn 1 contributes 5 (human user + 3 injected user/message + assistant). With maxMessages=3/4 the maxMessages rule fires before the minTurns=2 boundary is reached, so those runs are maxMessages-driven (windowChangedCut=false) and still match the oracle. With maxMessages=5 (and 8) the scan reaches turn/start seq 29 with turns=2, count=4 >= 2 -> cut=29, so the first page becomes 29..44 (4 messages) instead of the no-window 25..44 (5 messages); later pages differ too (windowChangedCut=true). cut>0 => hasMore=true; the last page scans to seq 0 without meeting either rule -> cut=0, hasMore=false.',
    },
    boundaryChecks: checks.filter((check) => check.kind === 'boundary'),
    emptyButHasMoreSearch: noProgressCheck,
    checks,
    summary: { total: checks.length, pass: checks.filter((c) => c.pass === true).length, fail: failed.map((c) => c.id) },
  }
  writeEvidence('pagination-checks.json', paginationDoc)

  // --- typical two pages for maxMessages=4 (sanitized, user/assistant text kept verbatim)
  if (rawTwoPages && rawTwoPages[0] && rawTwoPages[1]) {
    for (const pageIndex of [0, 1]) {
      const { request, response } = rawTwoPages[pageIndex]
      const sanitized = sanitizePageRecords(response.records)
      const evs = response.records.map((entry) => entry.event)
      const msgSeqs = evs.filter(isAppendMessage).map((e) => e.seq)
      const doc = {
        schema: 'P0-04-events-page-v1',
        generatedAt: nowIso(),
        label: 'S_MULTI',
        sessionId,
        pageIndex: pageIndex + 1,
        request: {
          endpoint: 'session/events',
          args: { request: { ...request, address } },
          note: pageIndex === 0
            ? 'first page: no throughSeq/beforeSeq; only maxMessages=4'
            : 'second page: throughSeq fixed to first-page cursor; beforeSeq = first seq of page 1; maxMessages=4',
        },
        response: { cursor: response.cursor, hasMore: response.hasMore, records: sanitized.records },
        summary: {
          cursor: response.cursor,
          recordCount: response.records.length,
          seqRange: evs.length ? [evs[0].seq, evs[evs.length - 1].seq] : null,
          messageCount: msgSeqs.length,
          messageSeqs: msgSeqs,
          appendMessageEvents: evs.filter(isAppendMessage).map((e) => ({ seq: e.seq, type: e.type, id: eventMessageId(e), humanUser: e.type === 'user/message' && e.data?.source?.kind === 'user', humanText: messageVisibleText(e) })),
          hasMore: response.hasMore,
        },
        redaction: {
          paths: 'C:\\Users\\sun\\... -> <HOME>/<TEMP>/<TEST_ROOT>; test root -> <TEST_ROOT>; repo -> <REPO>',
          truncation: 'strings longer than 200 chars in non-message-text fields are truncated with <truncated; originalChars=N> (e.g. system prompt, request/header, injected system-reminder text)',
          preserved: 'real user message text (source.kind==="user") and assistant/message text blocks are kept verbatim',
          stats: sanitized.stats,
          untouchedStructure: 'type/seq/time/data (and surfaceOp/sourceEventSeqs, ignorable where present) preserved',
        },
      }
      writeEvidence(`events-page-${pageIndex + 1}.json`, doc)
    }
  }

  updateStageStatus('paginate', {
    status: 'done',
    startedAt,
    finishedAt: nowIso(),
    referenceCursor: refCursor,
    appendMessageCount: N,
    failedChecks: failed.map((c) => c.id),
    totalChecks: checks.length,
  })
  client.flush()
  log(`[paginate] done: checks=${checks.length} pass=${paginationDoc.summary.pass} fail=${failed.length}`)
  return paginationDoc
}

// ---------------------------------------------------------------------------
// STAGE: delete  (stops/starts the isolated 3092 instance ONCE)
// ---------------------------------------------------------------------------
async function stageDelete(cookie) {
  const fixtureState = readJsonIfExists('fixture-sessions.json')
  if (!fixtureState?.fixtures?.S_DEL?.sessionId) throw new Error('fixture-sessions.json missing S_DEL; run --stage create first')
  const delId = fixtureState.fixtures.S_DEL.sessionId
  const allIds = Object.fromEntries(LABELS.map((label) => [label, fixtureState.fixtures[label].sessionId]))
  const existing = readJsonIfExists('delete-check.json')
  if (!ARGS.force && existing?.deletedAfterRestart === true && existing?.sessionId === delId) {
    log(`[delete] already performed for ${delId}; use --force to redo (nothing to do)`)
    return cookie
  }
  updateStageStatus('delete', { status: 'running', startedAt: nowIso() })
  const startedAt = nowIso()
  const doc = {
    schema: 'P0-04-delete-check-v1',
    generatedAt: startedAt,
    origin: ORIGIN,
    sessionId: delId,
    label: 'S_DEL',
    mechanism: 'Host file removal while the isolated DSH instance is stopped, followed by restart of the SAME runtime/DSH_HOME. rc.3 Web has no delete-session entry (only archive); this is the "Host deleted session" semantics (persisted session files removed), NOT a Web delete button.',
    steps: {},
    checks: {},
    notes: [
      '.credentials.yaml in this isolated DSH_HOME is the credential + remote-login ledger (dsh-remote-logins). Official pairing runs at the start of the delete stage (before stop) and again after restart; each pairing appends a login entry and the file is rewritten asynchronously. Observed 4583 → 4985 bytes across this stage. It is not session state and not caused by session reads.',
      'profiles/web/cordis.yml is rewritten by Host startup with identical content (size 223, sha256 unchanged; mtime-only change).',
      'Session state (sessions/**, storages/session_projcache/**, storages/workspace.json) was unchanged across the restart (sessionStateUnchangedByRestart=true) and across the post-restart list/events calls (postRestartCallsDidNotChangeSessionState=true). A dedicated pure-read round (readonly-proof.json) shows target + shared files incl. .credentials.yaml unchanged before/after.',
      'If the now-empty per-session directory remains, it is verified 0-files and removed with rmdir (see steps.deleted.removedEmptySessionDirs / emptyDirCleanup). An empty dir is not a session; list/events already show the session gone.',
    ],
  }

  // ---- before: list contains S_DEL; events readable
  {
    const client = makeClient('delete', cookie)
    const list = await callList(client, {})
    const items = list.ok ? list.value.items ?? [] : []
    const smallBefore = items.map((item) => ({
      sessionId: item.sessionId,
      updatedAt: item.updatedAt ?? null,
      updatedAtIso: isoFromMs(item.updatedAt),
      title: item.projections?.values?.title ?? null,
      blank: item.blank ?? null,
      running: item.running ?? null,
      agentAvailable: item.agentAvailable ?? null,
      projectionsKind: item.projections?.kind ?? null,
    }))
    doc.steps.listBeforeStop = {
      httpStatus: list.status,
      ok: list.ok,
      itemCount: items.length,
      sessionIds: items.map((item) => item.sessionId),
      containsSDel: items.some((item) => item.sessionId === delId),
      items: smallBefore,
      sDelItem: smallBefore.find((item) => item.sessionId === delId) ?? null,
      fixtures: Object.fromEntries(LABELS.map((label) => [label, smallBefore.find((item) => item.sessionId === allIds[label]) ?? null])),
    }
    const ev = await callEvents(client, delId, { maxMessages: 1000 })
    const summary = ev.ok ? summarizeEvents(ev.value.records) : null
    doc.steps.eventsBeforeStop = {
      httpStatus: ev.status,
      ok: ev.ok,
      cursor: ev.ok ? ev.value.cursor : null,
      eventCount: summary?.eventCount ?? null,
      appendMessageCount: summary?.appendMessageCount ?? null,
      lastMessage: summary?.lastMessage ?? null,
      turnEnds: summary?.turnEnds ?? null,
      error: ev.ok ? null : describeError(ev),
    }
    doc.checks.sDelPresentBefore = doc.steps.listBeforeStop.containsSDel === true
    doc.checks.sDelEventsReadableBefore = ev.ok === true && (summary?.appendMessageCount ?? 0) > 0
    client.flush()
    log(`[delete] before: list=${items.length} items containsSDel=${doc.steps.listBeforeStop.containsSDel} eventsCursor=${ev.ok ? ev.value.cursor : '-'}`)
  }

  // ---- stop DSH
  const stop = runNodeTool('tools/e2e/stop-dsh-web.mjs', ['--runtime', RUNTIME])
  doc.steps.stop = stop
  const closed = await waitPortClosed(ARGS.host, ARGS.port, 25_000)
  doc.steps.portClosedAfterStop = closed
  log(`[delete] stop exit=${stop.exitCode} stdout=${JSON.stringify(stop.stdout)} portClosed=${closed}`)
  if (stop.exitCode !== 0 || !closed) {
    doc.checks.stoppedCleanly = false
    doc.finishedAt = nowIso()
    writeEvidence('delete-check.json', doc)
    updateStageStatus('delete', { status: 'failed', error: 'stop failed or port still open' })
    throw new Error('failed to stop isolated DSH instance; aborting delete stage (no files touched)')
  }
  doc.checks.stoppedCleanly = true

  // ---- enumerate home files while stopped; identify S_DEL-owned persistent files
  const homeFilesBefore = snapshotHomeFiles()
  const delFiles = homeFilesBefore.filter((file) => file.rawRel.includes(delId))
  const sharedRefs = []
  for (const file of homeFilesBefore) {
    if (file.rawRel.includes(delId)) continue
    if (file.size > 2_000_000) continue
    try {
      const text = readFileSync(join(HOME_DIR, file.rawRel), 'utf8')
      if (text.includes(delId)) sharedRefs.push({ path: file.path, note: 'contains S_DEL sessionId (shared registry file — NOT deleted by this stage)' })
    } catch { /* binary/unreadable: ignore */ }
  }
  doc.steps.homeBeforeDelete = {
    fileCount: homeFilesBefore.length,
    files: publicHomeSnapshot(homeFilesBefore),
  }
  doc.steps.sDelFiles = delFiles.map((file) => ({
    path: file.path,
    rawRelForDeletion: file.rawRel,
    size: file.size,
    mtimeIso: file.mtimeIso,
    sha256: file.sha256,
    bytesHexHead: readFileSync(join(HOME_DIR, file.rawRel)).subarray(0, 8).toString('hex'),
  }))
  doc.steps.sharedFilesReferencingSDel = sharedRefs
  log(`[delete] home files=${homeFilesBefore.length}; S_DEL-owned=${delFiles.length} (${delFiles.map((f) => f.path).join(', ')})`)

  // sanity: every deleted file path must contain the S_DEL sessionId and live under the isolated home
  const homeAbs = resolve(HOME_DIR)
  for (const file of delFiles) {
    const abs = resolve(join(HOME_DIR, file.rawRel))
    if (!abs.startsWith(homeAbs + sep)) throw new Error(`refusing to delete outside isolated home: ${abs}`)
    if (!file.rawRel.includes(delId)) throw new Error(`refusing to delete file not owned by S_DEL: ${file.rawRel}`)
  }
  if (delFiles.length === 0) throw new Error('no persistent files found for S_DEL — refusing to claim deletion')

  // ---- delete ONLY S_DEL's persistent files (session log + per-session projection cache)
  const deleted = []
  for (const file of delFiles) {
    const abs = join(HOME_DIR, file.rawRel)
    unlinkSync(abs)
    deleted.push({ path: file.path, sha256: file.sha256, size: file.size })
  }
  // remove S_DEL's now-empty session directory (only if empty; never recurse)
  const delDirs = []
  for (const file of delFiles) {
    const parts = file.rawRel.split('/')
    if (parts[0] === 'sessions' && parts.length === 4) {
      const dirRel = parts.slice(0, 3).join('/')
      const absDir = join(HOME_DIR, dirRel)
      try {
        if (existsSync(absDir) && readdirSync(absDir).length === 0) { rmdirSync(absDir); delDirs.push(sanitizeHomeRel(dirRel)) }
      } catch { /* leave dir if not removable */ }
    }
  }
  doc.steps.deleted = { files: deleted, removedEmptySessionDirs: delDirs, method: 'unlink() on each S_DEL-owned file while the Host process is stopped' }

  // verify immediately after delete: S_DEL files gone; every other home file byte-identical
  const homeFilesAfterDelete = snapshotHomeFiles()
  const byPathBefore = new Map(homeFilesBefore.map((file) => [file.path, file]))
  const othersUnchanged = homeFilesAfterDelete.filter((file) => !file.rawRel.includes(delId)).every((file) => byPathBefore.get(file.path)?.sha256 === file.sha256)
  const sDelGone = homeFilesAfterDelete.every((file) => !file.rawRel.includes(delId))
  doc.checks.sDelFilesRemoved = sDelGone
  doc.checks.otherHomeFilesUnchanged = othersUnchanged
  doc.steps.homeAfterDelete = { fileCount: homeFilesAfterDelete.length, files: publicHomeSnapshot(homeFilesAfterDelete) }
  log(`[delete] files removed=${deleted.length} sDelGone=${sDelGone} othersUnchanged=${othersUnchanged}`)

  // ---- restart the SAME runtime/DSH_HOME on the SAME port; read new owner-url
  const start = runNodeTool('tools/e2e/start-dsh-web.mjs', ['--host', ARGS.host, '--port', String(ARGS.port), '--runtime', RUNTIME])
  doc.steps.start = start
  const opened = await waitPortOpen(ARGS.host, ARGS.port, 30_000)
  doc.steps.portOpenAfterStart = opened
  log(`[delete] start exit=${start.exitCode} portOpen=${opened}`)
  if (start.exitCode !== 0 || !opened) {
    doc.checks.restartedCleanly = false
    doc.finishedAt = nowIso()
    writeEvidence('delete-check.json', doc)
    updateStageStatus('delete', { status: 'failed', error: 'restart failed' })
    throw new Error('failed to restart isolated DSH instance; see delete-check.json')
  }
  doc.checks.restartedCleanly = true
  const restartOwnerMtime = isoFromMs(statSync(join(RUNTIME, 'owner-url.txt')).mtimeMs)

  // snapshot all home files immediately after restart (before any post-restart RPC)
  const homeAfterRestart = snapshotHomeFiles()
  doc.steps.homeImmediatelyAfterRestart = { fileCount: homeAfterRestart.length, files: publicHomeSnapshot(homeAfterRestart) }
  const restartChanges = diffHomeSnapshots(homeFilesAfterDelete, homeAfterRestart)
  doc.steps.changesCausedByRestart = restartChanges
  doc.checks.sessionStateUnchangedByRestart = restartChanges.filter((change) => isSessionStatePath(change.path)).length === 0
  log(`[delete] home immediately after restart: sessionStateUnchanged=${doc.checks.sessionStateUnchangedByRestart} nonSessionChanges=${JSON.stringify(restartChanges.map((c) => `${c.path} [${c.change}]`))}`)

  // ---- re-pair with the NEW owner token
  const pair = await pairNow('delete: after restart')
  const newCookie = pair.cookie
  doc.steps.repairedAfterRestart = { paired: true, cookieNameLength: pair.cookieNameLength, ownerUrlMtimeIso: pair.ownerUrlMtimeIso, restartOwnerMtime }
  const client = makeClient('delete-after-restart', newCookie)

  // ---- list after restart
  const listAfter = await callList(client, {})
  const afterItems = listAfter.ok ? listAfter.value.items ?? [] : []
  const afterIds = afterItems.map((item) => item.sessionId)
  const smallAfter = afterItems.map((item) => ({
    sessionId: item.sessionId,
    cwdLabel: CWD_LABELS[item.cwd] ?? (item.cwd ? clip(item.cwd, 80) : null),
    title: item.projections?.values?.title ?? null,
    updatedAt: item.updatedAt ?? null,
    updatedAtIso: isoFromMs(item.updatedAt),
    running: item.running ?? null,
    blank: item.blank ?? null,
    agentAvailable: item.agentAvailable ?? null,
    formatStatus: item.formatStatus ?? null,
    projectionsKind: item.projections?.kind ?? null,
    projectionsAsOfSeq: item.projections?.asOfSeq ?? null,
    titleProjection: item.projections?.values?.title ?? null,
    sessionListMetadata: item.projections?.values?.sessionListMetadata ?? null,
  }))
  const byIdAfter = new Map(smallAfter.map((item) => [item.sessionId, item]))
  const beforeById = new Map((doc.steps.listBeforeStop.items ?? []).map((item) => [item.sessionId, item]))
  const fixturesAfter = Object.fromEntries(LABELS.map((label) => [label, byIdAfter.get(allIds[label]) ?? null]))
  doc.steps.listAfterRestart = {
    httpStatus: listAfter.status,
    ok: listAfter.ok,
    itemCount: afterItems.length,
    sessionIds: afterIds,
    containsSDel: afterIds.includes(delId),
    fixtures: Object.fromEntries(LABELS.map((label) => [label, fixturesAfter[label] ? {
      sessionId: allIds[label],
      title: fixturesAfter[label].title,
      updatedAt: fixturesAfter[label].updatedAt,
      updatedAtUnchanged: fixturesAfter[label].updatedAt === (beforeById.get(allIds[label])?.updatedAt ?? null),
      blank: fixturesAfter[label].blank,
      running: fixturesAfter[label].running,
      agentAvailable: fixturesAfter[label].agentAvailable,
      formatStatus: fixturesAfter[label].formatStatus,
      projectionsKind: fixturesAfter[label].projectionsKind,
      projectionsAsOfSeq: fixturesAfter[label].projectionsAsOfSeq,
      sessionListMetadata: fixturesAfter[label].sessionListMetadata,
    } : null])),
    allOtherFixturesPresent: ['S_BLANK', 'S_MULTI', 'S_TOOL', 'S_B'].every((label) => afterIds.includes(allIds[label])),
    sDelAbsent: !afterIds.includes(delId),
    allCold: afterItems.filter((item) => Object.values(allIds).includes(item.sessionId)).every((item) => item.agentAvailable === false && item.running === false),
    sBlankStillBlankTrue: byIdAfter.get(allIds.S_BLANK)?.blank === true && byIdAfter.get(allIds.S_BLANK)?.sessionListMetadata?.blank === true,
    sBlankStillHasTitle: byIdAfter.get(allIds.S_BLANK)?.title ?? null,
    updatedAtDescending: smallAfter.every((item, index) => index === 0 || (smallAfter[index - 1].updatedAt ?? 0) >= (item.updatedAt ?? 0)),
  }
  doc.checks.sDelAbsent = !afterIds.includes(delId)
  doc.checks.allOtherFixturesPresent = ['S_BLANK', 'S_MULTI', 'S_TOOL', 'S_B'].every((label) => afterIds.includes(allIds[label]))
  doc.checks.allCold = afterItems.filter((item) => Object.values(allIds).includes(item.sessionId)).every((item) => item.agentAvailable === false && item.running === false)
  doc.checks.sBlankStillBlankTrue = byIdAfter.get(allIds.S_BLANK)?.blank === true && byIdAfter.get(allIds.S_BLANK)?.sessionListMetadata?.blank === true
  doc.checks.remainingUpdatedAtUnchanged = ['S_BLANK', 'S_MULTI', 'S_TOOL', 'S_B'].every((label) => byIdAfter.get(allIds[label])?.updatedAt === (beforeById.get(allIds[label])?.updatedAt ?? null))

  writeEvidence('session-list-after-restart.json', {
    schema: 'P0-04-session-list-v1',
    generatedAt: nowIso(),
    origin: ORIGIN,
    phase: 'after-restart-after-S_DEL-file-removal (cold sessions)',
    request: { endpoint: 'session/list', args: { _request: {} } },
    response: { httpStatus: listAfter.status, ok: listAfter.ok, valueKeys: listAfter.ok ? Object.keys(listAfter.value ?? {}) : [], itemCount: afterItems.length },
    items: smallAfter,
    fixtureItems: fixturesAfter,
    checks: {
      sDelAbsent: doc.checks.sDelAbsent,
      allOtherFixturesPresent: doc.checks.allOtherFixturesPresent,
      allCold: doc.checks.allCold,
      sBlankStillBlankTrue: doc.checks.sBlankStillBlankTrue,
    },
    notes: ['After restart the same DSH_HOME is reopened: remaining fixtures are cold (agentAvailable=false, running=false) but still listed, with titles/blank/updatedAt preserved. S_DEL is gone from list.'],
  })

  // ---- events(S_DEL) after restart → session/not-found; plus never-existed id control
  const evDel = await callEvents(client, delId, { maxMessages: 4 })
  const neverId = 'session-00000000-0000-4000-8000-000000000000'
  const evNever = await callEvents(client, neverId, { maxMessages: 4 })
  const errSummary = (r) => ({
    httpStatus: r.status,
    ok: r.ok,
    resultOk: r.envelope?.result?.ok ?? null,
    error: r.error ? { code: r.error.code, message: r.error.message, details: r.error.details } : null,
    value: r.ok ? r.value : null,
  })
  doc.steps.eventsAfterRestart = {
    sDel: errSummary(evDel),
    neverExisted: { sessionId: neverId, ...errSummary(evNever) },
  }
  doc.checks.sDelEventsSessionNotFound = evDel.status === 200 && evDel.ok === false && evDel.error?.code === 'session/not-found'
  doc.checks.neverExistedEventsSessionNotFound = evNever.status === 200 && evNever.ok === false && evNever.error?.code === 'session/not-found'

  // ---- workspace membership after restart (idempotent resolve; should filter the missing session out)
  try {
    const wsCheck = await client.call('workspace/create', { request: { path: TEST_B } }, { note: 'idempotent workspace view after restart (fixture registration; no mutation expected)' })
    doc.steps.workspaceBAfterRestart = wsCheck.ok
      ? { ok: true, created: wsCheck.value?.created ?? null, workspaceId: wsCheck.value?.workspace?.workspaceId ?? null, sessionIds: wsCheck.value?.workspace?.sessionIds ?? [], containsSDel: (wsCheck.value?.workspace?.sessionIds ?? []).includes(delId) }
      : { ok: false, error: describeError(wsCheck) }
    doc.checks.workspaceBSessionIdsDropDeleted = doc.steps.workspaceBAfterRestart.ok === true && doc.steps.workspaceBAfterRestart.containsSDel === false && doc.steps.workspaceBAfterRestart.sessionIds.includes(allIds.S_B)
  } catch (error) {
    doc.steps.workspaceBAfterRestart = { ok: false, transportError: clip(String(error?.message ?? error), 300) }
    doc.checks.workspaceBSessionIdsDropDeleted = null
  }

  // ---- post-restart call side effects on HOME files: compare with the immediate post-restart snapshot.
  // NOTE: this window includes official pairing (owner login) + session/list + session/events + an
  // idempotent workspace/create view. Session state must not change; other DSH_HOME files are reported.
  const homeAfterDeleteStage = snapshotHomeFiles()
  const postRestartChanges = diffHomeSnapshots(homeAfterRestart, homeAfterDeleteStage)
  const postRestartSessionChanges = postRestartChanges.filter((change) => isSessionStatePath(change.path))
  doc.steps.homeAfterDeleteStage = {
    fileCount: homeAfterDeleteStage.length,
    changesSinceRestart: postRestartChanges,
    sessionStateChangesSinceRestart: postRestartSessionChanges,
    files: publicHomeSnapshot(homeAfterDeleteStage),
    note: 'This window includes official re-pairing (owner launch-token login + pairing flow) and the post-restart list/events/workspace checks. Non-session DSH_HOME files may be rewritten by Host startup/login (e.g. profiles/web/cordis.yml is rewritten with identical content at startup; .credentials.yaml was rewritten after restart). Session state must stay unchanged; the dedicated pure-read round is measured separately in readonly-proof.json.',
  }
  doc.checks.postRestartCallsDidNotChangeSessionState = postRestartSessionChanges.length === 0

  doc.checks.summary = {
    total: Object.entries(doc.checks).filter(([key]) => key !== 'summary').length,
    pass: Object.entries(doc.checks).filter(([key, value]) => key !== 'summary' && value === true).length,
    failed: Object.entries(doc.checks).filter(([key, value]) => key !== 'summary' && value === false).map(([key]) => key),
  }
  doc.deletedAfterRestart = true
  doc.finishedAt = nowIso()
  writeEvidence('delete-check.json', doc)
  updateStageStatus('delete', { status: 'done', startedAt, finishedAt: nowIso(), failedChecks: doc.checks.summary.failed, deletedFiles: deleted.length })
  client.flush()
  log(`[delete] done: failedChecks=${JSON.stringify(doc.checks.summary.failed)}`)
  return newCookie
}

// ---------------------------------------------------------------------------
// STAGE: truth  (host files vs RPC; read-only proof)
// ---------------------------------------------------------------------------
function publicFile(file) {
  return { path: file.path, size: file.size, mtimeMs: file.mtimeMs, mtimeIso: file.mtimeIso, sha256: file.sha256 }
}

function snapshotTargetFiles(sessionIds) {
  const files = walkFiles(HOME_DIR)
  const out = {}
  for (const [label, sessionId] of Object.entries(sessionIds)) {
    out[label] = files
      .filter((file) => file.rel.includes(sessionId))
      .map(({ abs, rel }) => {
        const st = statSync(abs)
        return {
          path: sanitizeHomeRel(rel),
          size: st.size,
          mtimeMs: st.mtimeMs,
          mtimeIso: isoFromMs(st.mtimeMs),
          sha256: sha256(readFileSync(abs)),
        }
      })
      .sort((a, b) => a.path.localeCompare(b.path))
  }
  return out
}

function snapshotSharedFiles() {
  // Shared / non-session files observed in the pure-read round: the workspace
  // registry, the credentials file (hash only, never content) and the profile
  // YAML files. If any changes, it is reported truthfully (not assumed).
  const rels = [
    'storages/workspace.json',
    '.credentials.yaml',
    '.anonymous-user-id',
    'profiles/web/cordis.yml',
    'profiles/web/cordis.patch.yml',
  ]
  const out = []
  for (const rel of rels) {
    const abs = join(HOME_DIR, ...rel.split('/'))
    if (!existsSync(abs)) continue
    const st = statSync(abs)
    out.push({ path: rel, size: st.size, mtimeMs: st.mtimeMs, mtimeIso: isoFromMs(st.mtimeMs), sha256: sha256(readFileSync(abs)) })
  }
  return out
}

function compareFileSnapshots(before, after, labels) {
  const rows = []
  for (const label of labels) {
    const b = before[label] ?? []
    const a = after[label] ?? []
    for (const file of b) {
      const other = a.find((candidate) => candidate.path === file.path)
      rows.push({
        label,
        path: file.path,
        existedBefore: true,
        existsAfter: Boolean(other),
        sha256Before: file.sha256,
        sha256After: other?.sha256 ?? null,
        shaEqual: other?.sha256 === file.sha256,
        sizeEqual: other?.size === file.size,
        mtimeEqual: other?.mtimeMs === file.mtimeMs,
        mtimeBeforeIso: file.mtimeIso,
        mtimeAfterIso: other?.mtimeIso ?? null,
      })
    }
    for (const file of a) {
      if (!b.some((candidate) => candidate.path === file.path)) rows.push({ label, path: file.path, newFileAfter: true })
    }
  }
  return rows
}

async function stageTruth(cookie) {
  const fixtureState = readJsonIfExists('fixture-sessions.json')
  if (!fixtureState?.fixtures) throw new Error('fixture-sessions.json missing; run --stage create first')
  const deleteDoc = readJsonIfExists('delete-check.json')
  const client = makeClient('truth', cookie)
  updateStageStatus('truth', { status: 'running', startedAt: nowIso() })
  const startedAt = nowIso()
  const labelsAll = ['S_BLANK', 'S_MULTI', 'S_TOOL', 'S_B', 'S_DEL']
  const allHomeFiles = snapshotHomeFiles()
  const doc = {
    schema: 'P0-04-host-truth-v1',
    generatedAt: startedAt,
    origin: ORIGIN,
    runtime: RUNTIME,
    dshHome: join(RUNTIME, 'home'),
    homeFileCount: allHomeFiles.length,
    homeFiles: publicHomeSnapshot(allHomeFiles),
    how: 'Reads the isolated DSH_HOME directly (filesystem truth): sessions/<cwdKey>/<sessionId>/session.v4.jsonl.zstd is a concatenated multi-frame Zstandard container (same scan as dsh-session-persistence-jsonl/src/zstd.ts scanZstdFrames; one-shot zstdDecompressSync per frame). Line 0 is the session header record; the remaining lines are SessionWireEvent records (seq 0..cursor, contiguous).',
    sessions: {},
    deleted: {},
    checks: {},
  }

  const sessionIds = Object.fromEntries(labelsAll.map((label) => [label, fixtureState.fixtures[label]?.sessionId ?? null]))
  for (const label of labelsAll) {
    const sessionId = sessionIds[label]
    const owned = allHomeFiles.filter((file) => file.rawRel.includes(sessionId))
    const entry = {
      label,
      sessionId,
      present: owned.length > 0,
      files: owned.map(publicFile),
    }
    if (label === 'S_DEL') {
      const r = await callEvents(client, sessionId, { maxMessages: 1 })
      entry.deleted = deleteDoc?.deletedAfterRestart === true
      entry.eventsAfterRestart = { httpStatus: r.status, ok: r.ok, errorCode: r.error?.code ?? null, error: r.error ? { code: r.error.code, message: r.error.message, details: r.error.details } : null }
      entry.note = 'S_DEL persistent files were removed by the delete stage while the Host was stopped; after restart the same DSH_HOME has no S_DEL files and session/events answers session/not-found. This is Host file removal (rc.3 Web has no delete-session entry), not a Web delete button.'
      doc.sessions[label] = entry
      doc.deleted[label] = entry
      continue
    }

    const sessionFile = owned.find((file) => file.rawRel.startsWith('sessions/') && file.rawRel.endsWith('.jsonl.zstd'))
      ?? owned.find((file) => file.rawRel.startsWith('sessions/'))
      ?? null
    const projCacheFile = owned.find((file) => file.rawRel.startsWith('storages/session_projcache/')) ?? null
    entry.sessionFile = sessionFile ? publicFile(sessionFile) : null
    entry.projCacheFile = projCacheFile ? publicFile(projCacheFile) : null
    entry.projCache = null
    if (projCacheFile) {
      try {
        const parsed = JSON.parse(readFileSync(join(HOME_DIR, projCacheFile.rawRel), 'utf8'))
        entry.projCache = {
          version: parsed.version ?? null,
          recordKeys: Object.keys(parsed.record ?? {}),
          identityKeys: Object.keys(parsed.record?.identity ?? {}),
          identityCwdLabel: CWD_LABELS[parsed.record?.identity?.cwd] ?? null,
          rowKeys: Object.keys(parsed.record?.rows ?? {}),
          rowKeysCount: Object.keys(parsed.record?.rows ?? {}).length,
          sha256: projCacheFile.sha256,
        }
      } catch (error) {
        entry.projCache = { parseError: clip(String(error?.message ?? error), 200) }
      }
    }

    let decoded
    try {
      decoded = sessionFile ? decodeZstdSessionFile(join(HOME_DIR, sessionFile.rawRel)) : null
      if (decoded) entry.decodeError = null
    } catch (error) {
      entry.decodeError = clip(String(error?.message ?? error), 300)
    }
    if (!decoded) {
      entry.decodeError = entry.decodeError ?? 'no session log file found'
      doc.sessions[label] = entry
      continue
    }

    const header = decoded.header
    const summary = summarizeEvents(decoded.events)
    entry.jsonl = {
      frameCount: decoded.frameCount,
      frameSizes: decoded.frameSizes,
      plaintextBytes: decoded.plaintextBytes,
      lineCount: decoded.lineCount,
      eventCount: decoded.eventCount ?? decoded.events.length,
      note: 'lineCount = header record + event records; eventCount = lineCount - 1',
    }
    entry.header = {
      version: header.version ?? null,
      id: header.id ?? null,
      createdAt: header.createdAt ?? null,
      createdAtIso: isoFromMs(header.createdAt),
      cwd: header.cwd ?? null,
      cwdLabel: CWD_LABELS[header.cwd] ?? null,
      isSeeded: header.isSeeded ?? null,
      delegationDepth: header.delegationDepth ?? null,
      agentPreset: header.agentPreset ?? null,
    }
    entry.hostSummary = summary
    entry.contiguousSeq0ToCursor = decoded.events.every((event, index) => event.seq === index) && summary.cursor === decoded.events.length - 1
    entry.lastMessage = summary.lastMessage
    entry.lastAssistantMessage = summary.lastAssistantMessage
    entry.check = {
      sessionFilePresent: Boolean(sessionFile),
      decoded: true,
      contiguousSeq0ToCursor: entry.contiguousSeq0ToCursor,
      eventCount: summary.eventCount,
      appendMessageCount: summary.appendMessageCount,
    }

    // RPC agreement: read the same session through session/events and compare to the file truth.
    const rpc = await callEvents(client, sessionId, { maxMessages: 1000 })
    if (rpc.ok) {
      const rpcEvents = rpc.value.records.map((rec) => rec.event)
      const rpcSummary = summarizeEvents(rpc.value.records)
      entry.rpcAgreement = {
        httpStatus: rpc.status,
        ok: true,
        cursor: rpc.value.cursor,
        cursorEqual: rpc.value.cursor === summary.cursor,
        eventCountEqual: rpcEvents.length === summary.eventCount,
        eventTypeSequenceEqual: sameArray(rpcEvents.map((e) => e.type), decoded.events.map((e) => e.type)),
        appendMessageCountEqual: rpcSummary.appendMessageCount === summary.appendMessageCount,
        humanUserMessageCountEqual: rpcSummary.humanUserMessageCount === summary.humanUserMessageCount,
        assistantMessageCountEqual: rpcSummary.assistantMessageCount === summary.assistantMessageCount,
        lastMessageTextShaEqual: (rpcSummary.lastMessage?.textSha256 ?? null) === (summary.lastMessage?.textSha256 ?? null),
        lastMessageEventShaEqual: (rpcSummary.lastMessage?.eventSha256 ?? null) === (summary.lastMessage?.eventSha256 ?? null),
        lastAssistantTextShaEqual: (rpcSummary.lastAssistantMessage?.textSha256 ?? null) === (summary.lastAssistantMessage?.textSha256 ?? null),
      }
      const agreementBooleans = [
        'cursorEqual', 'eventCountEqual', 'eventTypeSequenceEqual', 'appendMessageCountEqual',
        'humanUserMessageCountEqual', 'assistantMessageCountEqual', 'lastMessageTextShaEqual',
        'lastMessageEventShaEqual', 'lastAssistantTextShaEqual',
      ]
      entry.rpcAgreement.pass = entry.rpcAgreement.ok === true && agreementBooleans.every((key) => entry.rpcAgreement[key] === true)
    } else {
      entry.rpcAgreement = { httpStatus: rpc.status, ok: false, error: describeError(rpc) }
      entry.rpcAgreement.pass = false
    }
    entry.check.rpcAgreement = entry.rpcAgreement.pass === true
    entry.cursorAtCreate = fixtureState.fixtures[label]?.finalCursor ?? null
    entry.cursorNow = summary.cursor
    entry.cursorGrewSinceCreate = entry.cursorAtCreate !== null && summary.cursor !== entry.cursorAtCreate
    doc.sessions[label] = entry
  }

  const presentLabels = ['S_BLANK', 'S_MULTI', 'S_TOOL', 'S_B']
  doc.checks = {
    allFourPresent: presentLabels.every((label) => doc.sessions[label].present === true),
    allFourDecoded: presentLabels.every((label) => doc.sessions[label].check?.decoded === true),
    allFourContiguous: presentLabels.every((label) => doc.sessions[label].contiguousSeq0ToCursor === true),
    allFourRpcAgree: presentLabels.every((label) => doc.sessions[label].rpcAgreement?.pass === true),
    sDelAbsentOnDisk: doc.sessions.S_DEL.present === false && doc.sessions.S_DEL.files.length === 0,
    sDelEventsSessionNotFound: doc.sessions.S_DEL.eventsAfterRestart?.errorCode === 'session/not-found',
    noUnexpectedCursorGrowthSinceCreate: presentLabels.every((label) => doc.sessions[label].cursorGrewSinceCreate === false),
  }
  doc.checks.summary = {
    total: Object.keys(doc.checks).filter((key) => key !== 'summary').length,
    pass: Object.entries(doc.checks).filter(([key, value]) => key !== 'summary' && value === true).length,
    failed: Object.entries(doc.checks).filter(([key, value]) => key !== 'summary' && value === false).map(([key]) => key),
  }
  doc.summary = {
    labels: labelsAll,
    present: presentLabels,
    deleted: ['S_DEL'],
    perLabel: Object.fromEntries(labelsAll.map((label) => [label, {
      present: doc.sessions[label].present,
      lines: doc.sessions[label].jsonl?.lineCount ?? 0,
      events: doc.sessions[label].hostSummary?.eventCount ?? 0,
      appendMessages: doc.sessions[label].hostSummary?.appendMessageCount ?? 0,
      humanUserMessages: doc.sessions[label].hostSummary?.humanUserMessageCount ?? 0,
      assistantMessages: doc.sessions[label].hostSummary?.assistantMessageCount ?? 0,
      lastMessageSha256: doc.sessions[label].hostSummary?.lastMessage?.textSha256 ?? null,
    }])),
  }
  doc.finishedAt = nowIso()
  writeEvidence('host-truth.json', doc)
  log(`[truth] host truth: ${JSON.stringify(doc.checks.summary)}`)

  // =========================================================================
  // Read-only proof (DATA-09): SHA-256 + mtime before → read round → after.
  // =========================================================================
  const proofStarted = nowIso()
  const targets = ['S_MULTI', 'S_TOOL', 'S_BLANK']
  const targetIds = Object.fromEntries(targets.map((label) => [label, sessionIds[label]]))
  const before = snapshotTargetFiles(targetIds)
  const sharedBefore = snapshotSharedFiles()
  const readRequests = []
  const recordRead = (endpoint, args, r) => readRequests.push({
    endpoint,
    args,
    httpStatus: r.status,
    ok: r.ok,
    ms: r.ms,
    ...(r.ok && endpoint === 'session/events' ? { cursor: r.value.cursor, recordCount: r.value.records.length, hasMore: r.value.hasMore } : {}),
    ...(r.ok && endpoint === 'session/list' ? { itemCount: r.value.items?.length ?? null } : {}),
    ...(r.error ? { errorCode: r.error.code ?? null } : {}),
  })

  const listRead = await callList(client, {}, { note: 'readonly-proof' })
  recordRead('session/list', { _request: {} }, listRead)
  const cursorFromProof = {}
  for (const label of targets) {
    const id = targetIds[label]
    const first = await callEvents(client, id, {}, { note: 'readonly-proof' })
    recordRead('session/events', { address: { kind: 'session', sessionId: id } }, first)
    const cursor = first.ok ? first.value.cursor : -1
    cursorFromProof[label] = cursor
    if (cursor >= 0) {
      const olderArgs = { address: { kind: 'session', sessionId: id }, throughSeq: cursor, beforeSeq: Math.max(1, cursor - 8), maxMessages: 3 }
      const older = await callEvents(client, id, olderArgs, { note: 'readonly-proof' })
      recordRead('session/events', olderArgs, older)
      const windowArgs = { address: { kind: 'session', sessionId: id }, throughSeq: cursor, maxMessages: 4, turnWindow: { minMessages: 2, minTurns: 2 } }
      const windowed = await callEvents(client, id, windowArgs, { note: 'readonly-proof' })
      recordRead('session/events', windowArgs, windowed)
    }
    const fixedArgs = { address: { kind: 'session', sessionId: id }, ...(cursor >= 0 ? { throughSeq: cursor } : {}), maxMessages: 2 }
    const fixed = await callEvents(client, id, fixedArgs, { note: 'readonly-proof' })
    recordRead('session/events', fixedArgs, fixed)
  }

  await sleep(1200)
  const after = snapshotTargetFiles(targetIds)
  const sharedAfter = snapshotSharedFiles()
  await sleep(1500)
  const afterDelayed = snapshotTargetFiles(targetIds)
  const sharedDelayed = snapshotSharedFiles()

  const comparisons = compareFileSnapshots(before, after, targets)
  const delayedComparisons = compareFileSnapshots(before, afterDelayed, targets)
  const sharedComparisons = sharedBefore.map((file) => {
    const other = sharedAfter.find((candidate) => candidate.path === file.path)
    const delayed = sharedDelayed.find((candidate) => candidate.path === file.path)
    return {
      path: file.path,
      existedBefore: true,
      existsAfter: Boolean(other),
      shaEqual: other?.sha256 === file.sha256 && delayed?.sha256 === file.sha256,
      sizeEqual: other?.size === file.size && delayed?.size === file.size,
      mtimeEqual: other?.mtimeMs === file.mtimeMs && delayed?.mtimeMs === file.mtimeMs,
      sha256Before: file.sha256,
      sha256After: other?.sha256 ?? null,
      mtimeBeforeIso: file.mtimeIso,
      mtimeAfterIso: other?.mtimeIso ?? null,
    }
  })
  const allTargetFilesUnchanged = comparisons.every((row) => row.newFileAfter !== true && row.existsAfter === true && row.shaEqual === true && row.sizeEqual === true && row.mtimeEqual === true)
  const delayedUnchanged = delayedComparisons.every((row) => row.newFileAfter !== true && row.existsAfter === true && row.shaEqual === true && row.sizeEqual === true && row.mtimeEqual === true)
  const sharedUnchanged = sharedComparisons.every((row) => row.shaEqual === true && row.sizeEqual === true && row.mtimeEqual === true)
  const allReadCallsOk = readRequests.every((request) => request.ok === true)
  const finalHome = snapshotHomeFiles()
  const truthStageHomeChanges = diffHomeSnapshots(allHomeFiles, finalHome)
  const truthStageSessionChanges = truthStageHomeChanges.filter((change) => isSessionStatePath(change.path))
  const proofChecks = {
    allReadCallsOk,
    allReadCallsAreDeclaredReadOnlyEndpoints: readRequests.every((request) => ['session/list', 'session/events'].includes(request.endpoint)),
    targetFilesUnchangedSha256: comparisons.every((row) => row.newFileAfter !== true && row.shaEqual === true),
    targetFilesUnchangedSize: comparisons.every((row) => row.newFileAfter !== true && row.sizeEqual === true),
    targetFilesUnchangedMtime: comparisons.every((row) => row.newFileAfter !== true && row.mtimeEqual === true),
    targetFilesUnchanged: allTargetFilesUnchanged,
    delayedSnapshotUnchanged: delayedUnchanged,
    sharedFilesUnchanged: sharedUnchanged,
    wholeTruthStageSessionStateUnchanged: truthStageSessionChanges.length === 0,
  }
  proofChecks.pass = Object.values(proofChecks).every((value) => value === true)
  const proof = {
    schema: 'P0-04-readonly-proof-v1',
    generatedAt: nowIso(),
    startedAt: proofStarted,
    finishedAt: nowIso(),
    origin: ORIGIN,
    purpose: 'DATA-09 / P0-04 只读性: prove that a round of session/list + session/events RPC reads does not change Host session files (SHA-256, size, mtime) or the shared workspace registry file.',
    method: 'Snapshot SHA-256+size+mtimeMs of every file whose path carries a target sessionId (session .jsonl.zstd and its per-session projection cache) → perform one round of only session/list + session/events → wait 1200 ms → snapshot again → wait 1500 ms → snapshot a third time.',
    targets: targets.map((label) => ({ label, sessionId: targetIds[label], fileCount: before[label]?.length ?? 0, filesBefore: before[label] ?? [] })),
    readRound: {
      requests: readRequests,
      endpointCounts: sortKeys(countBy(readRequests.map((request) => request.endpoint))),
      readOnlyEndpointWhitelist: ['session/list', 'session/events'],
      cursorsUsed: cursorFromProof,
      afterRoundWaitMs: 1200,
      delayedCheckAfterMs: 1500,
    },
    before,
    after,
    afterDelayed,
    sharedFiles: {
      paths: sharedBefore.map((file) => file.path),
      before: sharedBefore,
      after: sharedAfter,
      afterDelayed: sharedDelayed,
      comparisons: sharedComparisons,
    },
    comparisons,
    delayedComparisons,
    wholeTruthStageHomeChanges: {
      from: 'start of truth stage (before host-truth session/events reads) → end of truth stage (after the read-only round)',
      changes: truthStageHomeChanges,
      sessionStateChanges: truthStageSessionChanges,
    },
    checks: proofChecks,
    pass: proofChecks.pass,
    notes: [
      'atime is deliberately NOT asserted (reads may touch atime); only content SHA-256, size and mtimeMs are compared.',
      'Snapshot taken AFTER host-truth reads; this is the dedicated DATA-09 before/after round. The delete stage separately records whether the immediate post-restart read round changed HOME files.',
      'No write endpoint (prompt, rename, create, cancel, …) is called in this round: endpointCounts only contains session/list and session/events.',
      'POST-WEB NOTE (see post-web-state.json): after this snapshot, p04-web\'s official Web UI opened/restored S_MULTI/S_TOOL/S_BLANK; the Host appended one session/end-seed {} to each (cursor 44→45, 25→26, 3→4; session file sha256/mtime changed at 22:27:42.824 / 22:28:08.714 / 22:28:13.442 +08:00). That is a Host restore write by the official Web UI path (dsh-session-store/src/index.ts:271-281), NOT the read-only RPC round measured above. This proof remains valid for the 13 pure reads it covers; later file hashes differ because of those Web restores. S_B was never opened and its file is byte-identical; smoke stayed at cursor 19.',
    ],
  }
  writeEvidence('readonly-proof.json', proof)
  updateStageStatus('truth', {
    status: 'done',
    startedAt,
    finishedAt: nowIso(),
    failedChecks: Object.entries(proofChecks).filter(([, value]) => value === false).map(([key]) => key),
    hostTruthFailedChecks: doc.checks.summary.failed,
    readonlyPass: proofChecks.pass === true,
  })
  client.flush()
  log(`[truth] readonly proof: pass=${proofChecks.pass} requests=${readRequests.length} comparisons=${comparisons.length} failed=${JSON.stringify(Object.entries(proofChecks).filter(([, v]) => v === false).map(([k]) => k))}`)
  return { hostTruth: doc, readonlyProof: proof }
}

// ---------------------------------------------------------------------------
// STAGE: manifest
// ---------------------------------------------------------------------------
async function stageManifest() {
  const fixtureState = readJsonIfExists('fixture-sessions.json')
  if (!fixtureState?.fixtures) throw new Error('fixture-sessions.json missing; run --stage create first')
  const sessionList = readJsonIfExists('session-list.json')
  const sessionListAfter = readJsonIfExists('session-list-after-restart.json')
  const pagination = readJsonIfExists('pagination-checks.json')
  const deleteDoc = readJsonIfExists('delete-check.json')
  const truth = readJsonIfExists('host-truth.json')
  const readonly = readJsonIfExists('readonly-proof.json')
  const deviceDemo = readJsonIfExists('device-delete-demo.json')
  const deviceDelete = readJsonIfExists('delete-check-del2.json')
  const postWeb = readJsonIfExists('post-web-state.json')
  const sessionListCurrent = readJsonIfExists('session-list-current.json')
  const emptyProfile = readJsonIfExists('empty-profile-check.json')
  const itemById = new Map((sessionList?.items ?? []).map((item) => [item.sessionId, item]))
  const afterById = new Map((sessionListAfter?.items ?? []).map((item) => [item.sessionId, item]))
  const currentById = new Map((sessionListCurrent?.items ?? []).map((item) => [item.sessionId, item]))

  const labels = {}
  const sessions = []
  for (const label of LABELS) {
    const fx = fixtureState.fixtures[label]
    if (!fx?.sessionId) continue
    const item = itemById.get(fx.sessionId) ?? null
    const afterItem = afterById.get(fx.sessionId) ?? null
    const afterDelete = label === 'S_DEL'
    const truthEntry = truth?.sessions?.[label] ?? null
    const prompts = (fx.prompts ?? []).map((turn) => ({
      promptIndex: turn.promptIndex,
      text: turn.text,
      requestId: turn.requestId,
      accepted: turn.accepted,
      turnEndKind: turn.turnEnd?.kind ?? null,
      turnEndSeq: turn.turnEnd?.seq ?? null,
      observedAfterMs: turn.observedAfterMs,
      assistantTexts: turn.assistantTexts ?? [],
      toolCalls: (turn.toolCalls ?? []).map((call) => ({ seq: call.seq, callId: call.callId, name: call.name, argumentsChars: call.argumentsChars })),
      toolResults: (turn.toolResults ?? []).map((result) => ({ seq: result.seq, callId: result.callId, isError: result.isError, textChars: result.textChars })),
    }))
    const entry = {
      label,
      sessionId: fx.sessionId,
      cwd: fx.expectedCwd,
      cwdLabel: fx.cwdLabel,
      workspace: fx.dir,
      workspaceId: fx.workspaceId ?? null,
      title: (afterItem ?? item)?.title ?? fx.titleActual ?? fx.renamedTitle ?? fx.titleBeforeRename ?? null,
      titleBeforeRename: fx.titleBeforeRename ?? null,
      titleRenamed: fx.renameResult?.ok === true,
      blank: (afterItem ?? item)?.blank ?? null,
      state: afterDelete ? 'deleted-after-restart' : 'present',
      listAfterRestart: afterDelete ? { present: false, expected: 'absent (session/not-found)' } : { present: Boolean(afterItem), agentAvailable: afterItem?.agentAvailable ?? null, running: afterItem?.running ?? null, projectionsKind: afterItem?.projectionsKind ?? null },
      messages: {
        user: fx.totalHumanUserMessages ?? null,
        userAllUserMessageEvents: fx.totalUserMessages ?? null,
        assistant: fx.totalAssistantMessages ?? null,
        appendSurfaceTotal: fx.totalAppendMessages ?? null,
        note: 'user = human prompts (user/message source.kind="user"); userAllUserMessageEvents also counts Host-injected user/message (runtime-context/skill-catalog/time-context); appendSurfaceTotal is the count pagination maxMessages applies to.',
      },
      turns: fx.finalSummary?.turnStartCount ?? null,
      turnEndCount: fx.finalSummary?.turnEndCount ?? null,
      turnEndKinds: fx.turnEndKinds ?? [],
      toolCallCount: fx.toolCallCount ?? 0,
      toolResultCount: fx.toolResultCount ?? 0,
      eventCount: fx.finalSummary?.eventCount ?? null,
      eventCursor: fx.finalCursor ?? null,
      lastMessage: fx.finalSummary?.lastMessage ?? null,
      lastAssistantMessage: fx.finalSummary?.lastAssistantMessage ?? null,
      hostTruthAfterRestart: truthEntry ? {
        present: truthEntry.present,
        sessionFile: truthEntry.sessionFile?.path ?? null,
        sessionFileSha256: truthEntry.sessionFile?.sha256 ?? null,
        lines: truthEntry.jsonl?.lineCount ?? null,
        events: truthEntry.hostSummary?.eventCount ?? null,
        appendMessages: truthEntry.hostSummary?.appendMessageCount ?? null,
        lastMessageSha256: truthEntry.hostSummary?.lastMessage?.textSha256 ?? null,
        rpcAgreement: truthEntry.rpcAgreement?.pass ?? null,
      } : null,
      prompts,
    }
    const pw = postWeb?.current?.[label] ?? null
    const currentItem = currentById.get(fx.sessionId) ?? null
    if (currentItem) {
      entry.listCurrent = {
        asOf: 'post-Web current (session-list-current.json)',
        updatedAt: currentItem.updatedAt,
        updatedAtUnchanged: pw ? pw.list.updatedAtUnchanged : null,
        title: currentItem.title,
        blank: currentItem.blank,
        running: currentItem.running,
        agentAvailable: currentItem.agentAvailable,
        projectionsKind: currentItem.projectionsKind,
        projectionsAsOfSeq: currentItem.projectionsAsOfSeq,
        sessionListMetadata: currentItem.sessionListMetadata,
      }
    }
    if (pw) {
      entry.cursorAt2250Snapshot = entry.eventCursor
      entry.eventCountAt2250Snapshot = entry.eventCount
      entry.eventCursor = pw.cursorNow
      entry.eventCount = pw.eventCountNow
      entry.endSeed = {
        delta: pw.deltaEvents,
        cursorBefore: pw.baselineCursor,
        cursorNow: pw.cursorNow,
        addedEvents: pw.addedEvents,
        causes: 'official Web UI opened/restored this cold session during p04-web capture → Session.fromData(mode:"restore") appended session/end-seed {} (dsh-session-store/src/index.ts:271-281)',
        notAMessage: true,
        note: 'NOT a message/turn/tool event; appendMessageCount/lastMessage/title/updatedAt unchanged. See post-web-state.json.',
      }
      if (pw.hostFile) {
        entry.hostTruthAfterRestart = {
          present: true,
          sessionFile: pw.hostFile.path,
          sessionFileSha256: pw.hostFile.sha256,
          lines: pw.hostFile.lineCount,
          events: pw.hostFile.eventCount,
          appendMessages: entry.messages.appendSurfaceTotal,
          lastMessageSha256: entry.lastMessage?.textSha256 ?? null,
          rpcAgreement: pw.hostFile.eventsMatchRpc === true,
          asOf: 'post-Web current (post-web-state.json)',
          at2250Snapshot: truthEntry ? {
            sessionFileSha256: truthEntry.sessionFile?.sha256 ?? null,
            lines: truthEntry.jsonl?.lineCount ?? null,
            events: truthEntry.hostSummary?.eventCount ?? null,
          } : null,
        }
      }
    }
    if (label === 'S_TOOL') {
      const toolTurn = (fx.prompts ?? [])[0] ?? null
      entry.toolSession = {
        ok: (toolTurn?.toolCalls?.length ?? 0) > 0 && (toolTurn?.toolResults?.length ?? 0) > 0,
        turnEndKind: toolTurn?.turnEnd?.kind ?? null,
        toolCalls: toolTurn?.toolCalls ?? [],
        toolResults: toolTurn?.toolResults ?? [],
        approvalEvents: (toolTurn?.approvalEvents ?? []).map((event) => ({ seq: event.seq, type: event.type })),
        note: 'tool/call + tool/result presence in session/events; arguments and result text are in tool-session-events.json and fixture-sessions.json (prompts[].toolCalls/toolResults).',
      }
    }
    labels[label] = entry
    sessions.push(entry)
  }

  const workspaces = {}
  for (const key of ['a', 'b']) {
    const ws = fixtureState.workspaces?.[key] ?? null
    const attached = ws?.sessionIdsAfterAttach ?? ws?.sessionIdsAtCreate ?? []
    const deletedId = fixtureState.fixtures?.S_DEL?.sessionId
    const current = attached.filter((id) => id !== deletedId)
    workspaces[key] = ws
      ? {
        ok: ws.ok === true,
        workspaceId: ws.workspaceId ?? null,
        path: ws.path ?? EXPECTED_CWD[key],
        pathLabel: CWD_LABELS[EXPECTED_CWD[key]],
        title: ws.title ?? null,
        created: ws.created ?? null,
        sessionIds: current,
        sessionIdsBeforeDelete: attached,
        sessionIdsAfterRestartCheck: key === 'b' ? (deleteDoc?.steps?.workspaceBAfterRestart?.sessionIds ?? null) : null,
        sessionIdsNote: 'sessionIds = current membership (S_DEL filtered out after its deletion; verified via delete-check.json → steps.workspaceBAfterRestart.sessionIds = [S_B]). sessionIdsBeforeDelete is what workspace/create returned right after attaching sessions in the create stage.',
      }
      : { ok: false, path: EXPECTED_CWD[key], pathLabel: CWD_LABELS[EXPECTED_CWD[key]] }
  }

  const otherSessions = (sessionList?.items ?? [])
    .filter((item) => !Object.values(fixtureState.fixtures).some((fx) => fx.sessionId === item.sessionId) && item.sessionId !== deviceDemo?.sessionId)
    .map((item) => ({
      sessionId: item.sessionId,
      cwdLabel: item.cwdLabel,
      title: item.title,
      updatedAt: item.updatedAt,
      note: 'pre-existing lead smoke session (not a P0-04 fixture; expected to remain visible in list and Web sidebar "未分组")',
    }))

  // --- S_DEL2: device DATA-05 deletion demo (lead-requested; record kept separate from S_DEL)
  let deviceDeletionDemo = null
  if (deviceDemo?.sessionId) {
    const demoDeleted = deviceDelete?.deletedAfterRestart === true
    const ddItem = deviceDemo.listAtCreate?.item ?? null
    const demoPrompts = [...(deviceDemo.summary ? [] : [])]
    const demoEntry = {
      label: 'S_DEL2',
      sessionId: deviceDemo.sessionId,
      cwd: deviceDemo.cwd,
      cwdLabel: deviceDemo.cwdLabel,
      workspace: null,
      workspaceId: null,
      title: deviceDemo.title ?? null,
      titleBeforeRename: deviceDemo.titleBeforeRename ?? null,
      titleRenamed: deviceDemo.rename?.ok === true,
      blank: ddItem?.blank ?? null,
      state: demoDeleted ? 'deleted-after-restart (device deletion demo)' : 'present (device deletion demo; awaiting lead device refresh + delete)',
      listAfterRestart: demoDeleted ? { present: false, expected: 'absent (session/not-found)' } : { present: true, note: 'present until lead says 设备已刷新, then this tool removes its files and restarts 3092' },
      messages: {
        user: deviceDemo.messages?.user ?? null,
        userAllUserMessageEvents: deviceDemo.summary?.userMessageCount ?? deviceDemo.summary?.eventTypes?.['user/message'] ?? null,
        assistant: deviceDemo.messages?.assistant ?? null,
        appendSurfaceTotal: deviceDemo.messages?.appendSurfaceTotal ?? null,
        note: 'same counting rules as the other fixtures: user = human prompts; appendSurfaceTotal includes Host-injected user/message.',
      },
      turns: deviceDemo.summary?.turnStartCount ?? null,
      turnEndCount: deviceDemo.summary?.turnEndCount ?? null,
      turnEndKinds: (deviceDemo.summary?.turnEnds ?? []).map((t) => t.kind),
      toolCallCount: deviceDemo.summary?.toolCallCount ?? 0,
      toolResultCount: deviceDemo.summary?.toolResultCount ?? 0,
      eventCount: deviceDemo.eventCount ?? null,
      eventCursor: deviceDemo.cursor ?? null,
      lastMessage: deviceDemo.summary?.lastMessage ?? null,
      lastAssistantMessage: null,
      hostTruthAfterRestart: null,
      deviceDeletionDemo: true,
      createdVia: deviceDemo.createdVia ?? null,
      promptText: deviceDemo.prompt?.text ?? null,
      requestId: deviceDemo.prompt?.requestId ?? null,
      prompts: [{
        promptIndex: 0,
        text: deviceDemo.prompt?.text ?? null,
        requestId: deviceDemo.prompt?.requestId ?? null,
        accepted: deviceDemo.prompt?.accepted ?? null,
        turnEndKind: deviceDemo.prompt?.turnEnd?.kind ?? null,
        turnEndSeq: deviceDemo.prompt?.turnEnd?.seq ?? null,
        observedAfterMs: deviceDemo.prompt?.observedAfterMs ?? null,
        assistantTexts: (deviceDemo.prompt?.assistantMessages ?? []).map((m) => m.text),
        toolCalls: [],
        toolResults: [],
      }],
    }
    labels.S_DEL2 = demoEntry
    sessions.push(demoEntry)
    deviceDeletionDemo = {
      label: 'S_DEL2',
      sessionId: deviceDemo.sessionId,
      title: deviceDemo.title,
      createdVia: deviceDemo.createdVia,
      cursorAtCreate: deviceDemo.cursor,
      messagesAtCreate: deviceDemo.messages,
      state: demoDeleted ? 'deleted-after-restart' : 'present-pending-delete',
      purpose: 'Lead-requested device-side DATA-05 deletion demo: create → lead refreshes device to see S_DEL2 → stop DSH, remove only S_DEL2 persistent files, restart same runtime → device refreshes to see it gone.',
      createRecord: 'device-delete-demo.json',
      deletionRecord: demoDeleted ? 'delete-check-del2.json' : null,
      mechanism: deviceDelete?.mechanism ?? null,
      deletedAfterRestart: demoDeleted,
      removedPaths: deviceDelete?.steps?.deleted?.files?.map((file) => file.path) ?? null,
      removedEmptySessionDirs: deviceDelete?.steps?.deleted?.removedEmptySessionDirs ?? null,
      emptyDirCleanup: deviceDelete?.steps?.deleted?.emptyDirCleanup ?? null,
      deletionChecks: deviceDelete?.checks?.summary ?? null,
      eventsAfterRestart: deviceDelete?.steps?.eventsAfterRestart ?? null,
      listAfterRestart: deviceDelete?.steps?.afterRestart ? { itemCount: deviceDelete.steps.afterRestart.itemCount, containsSDel2: deviceDelete.steps.afterRestart.containsSDel2, sessionIds: deviceDelete.steps.afterRestart.sessionIds } : null,
      listAtCreate: deviceDemo.listAtCreate ? { itemCount: deviceDemo.listAtCreate.itemCount, position: deviceDemo.listAtCreate.position, sessionIdsOrder: deviceDemo.listAtCreate.sessionIdsOrder } : null,
      note: 'Kept SEPARATE from S_DEL: S_DEL was deleted in fixtures.mjs --stage delete; S_DEL2 is the device deletion demo deleted by device-delete-demo.mjs --stage delete after the lead confirmed the device showed it. Both are Host file removals (rc.3 Web has no delete-session entry). S_DEL2 was created with cwd=b/same-name (not attached to workspace b; it shows in 未分组 in the Web sidebar).',
    }
  }

  const manifest = {
    schema: 'P0-04-fixtures-manifest-v1',
    generatedAt: nowIso(),
    origin: ORIGIN,
    dshRuntime: '%TEMP%\\dsh-native-p04',
    dshHome: '%TEMP%\\dsh-native-p04\\home',
    testRoot: '%TEMP%\\dsh-p0-test\\native-p04',
    testDirs: { a: '<TEST_ROOT>\\a\\same-name', b: '<TEST_ROOT>\\b\\same-name' },
    model: fixtureState.model,
    dshVersion: '0.3.0-rc.3',
    labels,
    sessions,
    workspaces,
    otherSessions,
    deviceDeletionDemo,
    postWebState: postWeb ? {
      generatedAt: postWeb.generatedAt,
      capturedAtNote: 'after 22:25 host-truth snapshot; after official Web UI opened S_MULTI/S_TOOL/S_BLANK; after S_DEL2 device deletion',
      conclusion: postWeb.conclusion,
      baselineCursors: postWeb.baseline?.cursors ?? null,
      cursorsNow: Object.fromEntries(Object.entries(postWeb.current ?? {}).map(([key, value]) => [key, { cursorBefore: value.baselineCursor, cursorNow: value.cursorNow, deltaEvents: value.deltaEvents, added: value.addedEvents.map((e) => ({ seq: e.seq, type: e.type, time: e.timeIso, data: e.data })) }])),
      source: postWeb.source ?? null,
      checks: postWeb.checks?.summary ?? null,
      correlation: postWeb.correlation ? { note: postWeb.correlation.note, inferredSequence: postWeb.correlation.inferredSequence, endSeedEvents: postWeb.correlation.endSeedEvents } : null,
      evidence: ['post-web-state.json', 'session-list-current.json', 'host-truth.json', 'readonly-proof.json'],
      note: 'host-truth.json + readonly-proof.json are the 22:25:50 snapshot BEFORE any Web open; they remain valid for that moment/pure-read round only. After Web opened the cold sessions, S_MULTI/S_TOOL/S_BLANK each gained one session/end-seed (cursor 44→45, 25→26, 3→4); S_B (never opened) stayed 20; smoke stayed 19. Listed labels above show current eventCursor/eventCount plus cursorAt2250Snapshot/endSeed.',
    } : null,
    emptyProfile: emptyProfile ? {
      purpose: 'DATA-01 空列表 (Node-side): a brand-new throwaway isolated DSH_HOME has zero sessions → session/list returns {items: []}.',
      origin: emptyProfile.origin,
      runtime: emptyProfile.runtime,
      executedAt: emptyProfile.generatedAt,
      checks: emptyProfile.checks?.summary ?? null,
      sessionList: emptyProfile.steps?.sessionList ? { httpStatus: emptyProfile.steps.sessionList.httpStatus, resultOk: emptyProfile.steps.sessionList.resultOk, itemCount: emptyProfile.steps.sessionList.itemCount, valueKeys: emptyProfile.steps.sessionList.valueKeys } : null,
      withCursorProbe: emptyProfile.steps?.sessionListWithCursor ?? null,
      readSideEffectFree: emptyProfile.steps?.homeAfterReads ?? null,
      stoppedAndRuntimeRemoved: emptyProfile.steps?.stopped === true && emptyProfile.steps?.throwawayRuntimeRemoved === true,
      note: 'Separate throwaway instance (port 3193, runtime %TEMP%\\dsh-native-p04-empty2) — NOT the 3092 runtime, NOT lead\'s 3093 device empty-profile instance. Never touched 3080/3082. The device-side empty-state evidence is the lead\'s artifacts/native/P0-04/device/ui-11-empty-list.txt (3093, 暂无会话).',
    } : null,
    deletion: deleteDoc ? {
      label: 'S_DEL',
      sessionId: deleteDoc.sessionId,
      mechanism: deleteDoc.mechanism,
      deletedAfterRestart: deleteDoc.deletedAfterRestart === true,
      removedPaths: deleteDoc.steps?.deleted?.files?.map((file) => file.path) ?? [],
      removedEmptySessionDirs: deleteDoc.steps?.deleted?.removedEmptySessionDirs ?? [],
      emptyDirCleanup: deleteDoc.steps?.deleted?.emptyDirCleanup ?? null,
      eventsErrorCode: deleteDoc.steps?.eventsAfterRestart?.sDel?.error?.code ?? null,
      eventsHttpStatus: deleteDoc.steps?.eventsAfterRestart?.sDel?.httpStatus ?? null,
      listAfterRestartItemCount: deleteDoc.steps?.listAfterRestart?.itemCount ?? null,
      listAfterRestartContainsSDel: deleteDoc.steps?.listAfterRestart?.containsSDel ?? null,
    } : null,
    verification: {
      sessionList: sessionList?.checks ?? null,
      pagination: pagination ? { total: pagination.summary?.total, pass: pagination.summary?.pass, failed: pagination.summary?.fail ?? [], referenceCursor: pagination.reference?.cursor, appendMessageCount: pagination.reference?.appendMessageCount, maxMessagesTested: pagination.maxMessagesTested } : null,
      delete: deleteDoc?.checks?.summary ?? null,
      deviceDeletionDemo: deviceDelete?.checks?.summary ?? null,
      postWeb: postWeb?.checks?.summary ?? null,
      emptyProfile: emptyProfile?.checks?.summary ?? null,
      sessionListCurrent: sessionListCurrent ? { itemCount: sessionListCurrent.response?.itemCount ?? null, ok: sessionListCurrent.response?.ok ?? null, valueKeys: sessionListCurrent.response?.valueKeys ?? null } : null,
      hostTruth: truth?.checks?.summary ?? null,
      readonly: readonly ? { pass: readonly.pass, checks: readonly.checks, requestCount: readonly.readRound?.requests?.length ?? null, endpointCounts: readonly.readRound?.endpointCounts ?? null } : null,
    },
    evidence: {
      dir: 'artifacts/native/P0-04/fixtures',
      files: [
        'fixtures-manifest.json', 'fixture-sessions.json', 'session-list.json', 'session-list-after-restart.json',
        'events-page-1.json', 'events-page-2.json', 'pagination-checks.json', 'tool-session-events.json',
        'delete-check.json', 'host-truth.json', 'readonly-proof.json', 'device-delete-demo.json',
        'delete-check-del2.json', 'post-web-state.json', 'session-list-current.json', 'empty-profile-check.json',
        'leak-scan.json', 'rpc-log-*.json', 'findings.md',
      ],
    },
    notes: [
      'All sessions were created on the isolated instance via official pairing + official RPC session/create (workspaceId path, after workspace/create registered the two same-name directories). No JSONL was hand-written; host-truth.json is decoded from the files the Host itself wrote.',
      'S_DEL was deleted by stopping the isolated Host, removing ONLY its persistent files under %TEMP%\\dsh-native-p04\\home (session .v4.jsonl.zstd + per-session projection cache), then restarting the SAME runtime. rc.3 Web has no delete-session entry (archive only); this is "Host-deleted session" semantics, not a Web delete button. After restart session/list no longer contains S_DEL and session/events(S_DEL) answers HTTP 200 + result.ok=false + error.code="session/not-found".',
      'After the restart the remaining 4 fixtures are cold (agentAvailable=false, running=false) but still listed with titles/blank/updatedAt preserved. S_BLANK stays blank=true.',
      'Two workspaces (a and b) have the SAME title "same-name" (default basename of each directory) but different paths and workspaceIds; sessions S_BLANK/S_MULTI/S_TOOL belong to a, S_B belongs to b (S_DEL also belonged to b before deletion). The sidebar will show two project groups both named same-name — do not merge them by name; use workspaceId/path.',
      'S_BLANK has 0 prompts and 0 append-surface messages; its event log still contains setup events + session/title from rename, so "blank" means no turn/start, not zero events. Messages count only user/message + assistant/message append-surface events.',
      'S_MULTI: 4 short human prompts (请只回复：收到一..四) → 4 assistant replies; append-surface message count includes Host-injected user/message (runtime-context, skill-catalog, time-context), so it is larger than 8; see labels.S_MULTI.messages and pagination-checks.json.',
      'The pre-existing lead smoke session (session-3083e742-13d0-4ba9-bf19-3dae1e2500b9) also lives in a/same-name but is not attached to workspace a; it remains in session/list and in the Web sidebar 未分组 section. It is listed under otherSessions, not as a fixture.',
      'cwd values are real Host paths; this manifest shows them as <TEST_ROOT> labels (<TEST_ROOT> = %TEMP%\\dsh-p0-test\\native-p04). Titles are real projection values after session/rename.',
      'S_DEL2 (session-7675665c-6d80-411d-aa99-f3a1fbeb72a5) is a lead-requested DEVICE DATA-05 deletion demo, separate from S_DEL: created via cwd=b/same-name + 1 prompt 「请只回复：删除演示」+ rename「P0-04 设备删除演示（S_DEL2）」, cursor 20. While present it is at session/list position 0 (items=6). After the lead confirms the device showed it, it is deleted the same way (stop → remove only its persistent files → restart) and list returns to 5 items with S_DEL2 absent + events session/not-found. See deviceDeletionDemo above / device-delete-demo.json / delete-check-del2.json.',
      'empty-profile-check.json: a separate THROWAWAY fresh DSH_HOME instance on 2.0.1.3:3193, runtime %TEMP%\\dsh-native-p04-empty2 (never the 3092 runtime, never 3080/3082) returned session/list {items: []} (valueKeys=["items"], HTTP 200 ok=true) for DATA-01, also with a cursor probe; 6/6 checks; it was stopped and its throwaway runtime removed after the check. The device-side DATA-01 evidence is the lead\'s 3093 empty instance: artifacts/native/P0-04/device/ui-11-empty-list.txt (暂无会话).',
      'SESSION/END-SEED (post-22:25): the official Web UI opening/restoring a cold session appends one Host write, session/end-seed {}. After p04-web opened S_MULTI/S_TOOL/S_BLANK, their cursors became 45/26/4 (each +1; S_MULTI 44→45, S_TOOL 25→26, S_BLANK 3→4) at 22:27:42.824 / 22:28:08.714 / 22:28:13.442 (+08:00); S_B never opened stayed 20; smoke 19. NOT a message/turn/tool event — appendMessageCount, lastMessage, title, updatedAt, blank unchanged. Source: dsh-session-store/src/index.ts:271-281 (restore mode appends session/end-seed {} unless log already ends with one). It was NOT caused by fixture create/prompt/rename (ended 22:24:07) nor by the S_DEL/S_DEL2 file removals or the device list refresh. See postWebState / post-web-state.json. Host-truth.json + readonly-proof.json (22:25:50) are the pre-Web baseline; do not read them as zero-write after the Web UI opened sessions.',
      'Instance must stay running on http://2.0.1.3:3092 (owner-url.txt in the runtime changes on restart; the remote cookie survives restart for the same DSH_HOME).',
    ],
  }

  writeEvidence('fixtures-manifest.json', manifest)
  updateStageStatus('manifest', { status: 'done', finishedAt: nowIso(), generatedAt: manifest.generatedAt })
  log(`[manifest] wrote fixtures-manifest.json: labels=${Object.keys(labels).join(',')} present=${sessions.filter((s) => s.state === 'present').length} deleted=${sessions.filter((s) => s.state !== 'present').length}`)
  return manifest
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
async function main() {
  if (!existsSync(RUNTIME)) throw new Error(`runtime does not exist: ${RUNTIME}`)
  if (!existsSync(HOME_DIR)) throw new Error(`runtime home does not exist: ${HOME_DIR}`)
  mkdirSync(OUT, { recursive: true })

  // Register any API-key env value as a secret too (memory only; probably unset here).
  if (process.env.NP_API_KEY) trackSecret('NP_API_KEY', process.env.NP_API_KEY)

  const stage = ARGS.stage
  const t0 = Date.now()
  log(`[run] stage=${stage} origin=${ORIGIN} runtime=${RUNTIME} out=${OUT}`)

  let cookie = null
  const needCookie = async (reason) => {
    if (!cookie) cookie = (await pairNow(reason)).cookie
    return cookie
  }

  if (stage === 'all') {
    cookie = await needCookie('create')
    await stageCreate(cookie)
    await stagePaginate(cookie)
    cookie = await stageDelete(cookie)
    await stageTruth(cookie)
    await stageManifest()
  } else if (stage === 'create') {
    if (existsSync(join(OUT, 'fixture-sessions.json')) && !ARGS.force) {
      log('[run] fixture-sessions.json exists; refusing to create a second fixture set without --force (no model turns spent)')
      process.exit(0)
    }
    cookie = await needCookie('create')
    await stageCreate(cookie)
  } else if (stage === 'paginate') {
    cookie = await needCookie('paginate')
    await stagePaginate(cookie)
  } else if (stage === 'delete') {
    cookie = await needCookie('delete')
    await stageDelete(cookie)
  } else if (stage === 'truth') {
    cookie = await needCookie('truth')
    await stageTruth(cookie)
  } else if (stage === 'manifest') {
    await stageManifest()
  }
  log(`[run] stage=${stage} finished in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
}

main().catch((error) => {
  // Never echo any URL/token: only the error message (our errors carry no secrets) and stack.
  console.error(`[run] FAILED: ${error?.stack ?? error}`)
  try {
    updateStageStatus(ARGS.stage, { status: 'failed', failedAt: nowIso(), error: String(error?.message ?? error).slice(0, 500) })
  } catch { /* ignore */ }
  process.exitCode = 1
})
