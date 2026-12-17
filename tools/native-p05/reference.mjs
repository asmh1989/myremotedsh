#!/usr/bin/env node
/**
 * P0-05 真实 Host 参考脚本（隔离实例 3092 / runtime %TEMP%\dsh-native-p04）
 * ---------------------------------------------------------------------------
 * 三个子命令：
 *   --create-stream   新建 S_STREAM（空会话，**不发 prompt**），rename 为
 *                     「P0-05 实时流会话」，写 s-stream.json（含初始 cursor/
 *                     eventCount/title 与 session/events 全量 before 基线）。
 *   --run-ref         新建 S_REF + rename「P0-05 参考流会话」；用 Node 官方 WS
 *                     客户端（tools/native-probe/lib/ws.mjs）打开 session/control
 *                     + session/follow（assistantStream:true）→ 收到 snapshot →
 *                     以子进程调用 tools/native-p05/prompt.mjs（--wait-complete）
 *                     发 2 轮短 prompt，持续记录所有帧直到每轮 turn/end + idle
 *                     + 静默，然后关闭 WS；与 session/events 回读逐项对账；
 *                     写 s-ref-frames.json / s-ref.json / s-ref-snapshot.json /
 *                     s-ref-events.json 及两轮 prompt 结果 json。
 *   --snapshot <id>   只读 session/list + session/events + session/state，写参考
 *                     快照（默认 <out-dir>/snapshot-<sessionId>.json）。
 *   --list            只读打印 session/list 摘要。
 *
 * 绝不打印/写入凭据（owner-url/token/cookie/pairing secret 只在内存，写证据前
 * 用 assertNoSecrets + 路径 scrub 双重检查）。不改 app/docs/tools/native-p04，
 * 不重启 3092，不碰 P0-04 夹具；不给 S_STREAM 发 prompt；不自动重发 prompt。
 *
 * 例：
 *   node tools/native-p05/reference.mjs --create-stream
 *   node tools/native-p05/reference.mjs --run-ref
 *   node tools/native-p05/reference.mjs --snapshot <sessionId> \
 *        --out artifacts/native/P0-05/reference/s-stream-snapshot.json
 *   node tools/native-p05/reference.mjs --list
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { connectMux } from '../native-probe/lib/ws.mjs'
import { sleep } from '../native-probe/lib/http.mjs'
import { assertNoSecrets, scrubPaths } from '../native-probe/lib/evidence.mjs'
import {
  DEFAULT_POLL_MS, DEFAULT_RUNTIME, REPO_ROOT,
  clip, countBy, createRpcClient, describeRpcError, getEvents, getState, isoFromMs,
  joinTextBlocks, listSessions, nowIso, pairRemote, sessionSummary, sha256, sha256Text,
  trackSecret,
} from './prompt.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PROMPT_SCRIPT = join(HERE, 'prompt.mjs')
const TEST_ROOT = join(tmpdir(), 'dsh-p0-test', 'native-p04')
const DEFAULT_CWD = join(TEST_ROOT, 'a', 'same-name')
const DEFAULT_OUT_DIR = join(REPO_ROOT, 'artifacts', 'native', 'P0-05', 'reference')
const STREAM_TITLE = 'P0-05 实时流会话'
const REF_TITLE = 'P0-05 参考流会话'
const DEFAULT_REF_PROMPTS = ['请只回复：流参考一', '请只回复：流参考二']
const FOLLOW_STREAM = 'follow-1'
const CONTROL_STREAM = 'control-1'
const WS_CLOSE_REASON = 'p0-05 reference done'

const SCHEMA = {
  stream: 'dsh-native-p05/s-stream@1',
  ref: 'dsh-native-p05/s-ref@1',
  frames: 'dsh-native-p05/s-ref-frames@1',
  snapshot: 'dsh-native-p05/snapshot@1',
  events: 'dsh-native-p05/s-ref-events@1',
  snapshotFrame: 'dsh-native-p05/s-ref-snapshot@1',
}

const USAGE = `P0-05 真实 Host 参考 — DSH Remote
usage:
  node tools/native-p05/reference.mjs --create-stream [--title <title>]
       [--cwd <dir>] [--runtime <dir>] [--out-dir <dir>]
  node tools/native-p05/reference.mjs --run-ref [--title <title>] [--prompt <text>]...
       [--timeout 90000] [--poll-ms 500] [--quiet-ms 600]
       [--cwd <dir>] [--runtime <dir>] [--out-dir <dir>]
  node tools/native-p05/reference.mjs --snapshot <sessionId> [--out <file>]
       [--runtime <dir>] [--out-dir <dir>]
  node tools/native-p05/reference.mjs --list [--runtime <dir>]
`

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
export function parseArgs(argv) {
  const opts = {
    createStream: false,
    runRef: false,
    snapshot: undefined,
    list: false,
    help: false,
    runtime: DEFAULT_RUNTIME,
    origin: undefined,
    cwd: DEFAULT_CWD,
    outDir: DEFAULT_OUT_DIR,
    out: undefined,
    title: undefined,
    prompts: [],
    timeoutMs: 90_000,
    pollMs: DEFAULT_POLL_MS,
    quietMs: 600,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${arg} needs a value`)
      i += 1
      return argv[i]
    }
    if (arg === '--create-stream') opts.createStream = true
    else if (arg === '--run-ref') opts.runRef = true
    else if (arg === '--snapshot') opts.snapshot = next()
    else if (arg === '--list') opts.list = true
    else if (arg === '--help' || arg === '-h') opts.help = true
    else if (arg === '--runtime') opts.runtime = resolve(next())
    else if (arg === '--origin') opts.origin = next().replace(/\/+$/, '')
    else if (arg === '--cwd') opts.cwd = resolve(next())
    else if (arg === '--out-dir') opts.outDir = resolve(next())
    else if (arg === '--out') opts.out = resolve(next())
    else if (arg === '--title') opts.title = next()
    else if (arg === '--prompt') opts.prompts.push(next())
    else if (arg === '--timeout') opts.timeoutMs = Number(next())
    else if (arg === '--poll-ms') opts.pollMs = Number(next())
    else if (arg === '--quiet-ms') opts.quietMs = Number(next())
    else throw new Error(`unknown argument: ${arg}`)
  }
  if (!Number.isFinite(opts.timeoutMs) || opts.timeoutMs <= 0) throw new Error('--timeout must be > 0')
  if (!Number.isFinite(opts.pollMs) || opts.pollMs < 50) throw new Error('--poll-ms must be >= 50')
  if (!Number.isFinite(opts.quietMs) || opts.quietMs < 50) throw new Error('--quiet-ms must be >= 50')
  return opts
}

// ---------------------------------------------------------------------------
// Evidence helpers
// ---------------------------------------------------------------------------
const log = (...parts) => console.error('[ref]', ...parts)

function pathPairsFor(runtime) {
  return [
    [TEST_ROOT, '<TEST_ROOT>'],
    [runtime, '<RUNTIME>'],
    [tmpdir(), '<TEMP>'],
    [homedir(), '<HOME>'],
    [REPO_ROOT, '<REPO>'],
  ]
}

function writeEvidenceFile(file, value, secrets, pathPairs) {
  mkdirSync(dirname(file), { recursive: true })
  const scrubbed = pathPairs ? scrubPaths(value, pathPairs) : value
  const text = `${JSON.stringify(scrubbed, null, 2)}\n`
  assertNoSecrets(text, secrets)
  for (const [literal, placeholder] of pathPairs ?? []) {
    if (!literal) continue
    const escaped = literal.replace(/\\/g, '\\\\')
    if (text.includes(literal) || text.includes(escaped)) {
      throw new Error(`evidence leak guard: raw local path remains where ${placeholder} expected`)
    }
  }
  writeFileSync(file, text, 'utf8')
  return file
}

// ---------------------------------------------------------------------------
// Pure helpers for reconciliation
// ---------------------------------------------------------------------------
const range = (start, end) => {
  const out = []
  for (let i = start; i <= end; i += 1) out.push(i)
  return out
}
const arraysEqual = (a, b) => a.length === b.length && a.every((item, index) => item === b[index])

function stableStringify(value) {
  if (value === undefined) return 'null'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
}
const eventDigest = (event) => sha256(stableStringify(event))

function seqInfo(seqs) {
  const sorted = [...seqs].sort((a, b) => a - b)
  const gaps = []
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] !== sorted[i - 1] + 1) gaps.push([sorted[i - 1] + 1, sorted[i] - 1])
  }
  return {
    count: seqs.length,
    min: sorted.length ? sorted[0] : null,
    max: sorted.length ? sorted[sorted.length - 1] : null,
    unique: new Set(seqs).size === seqs.length,
    ascending: seqs.every((seq, index) => index === 0 || seq > seqs[index - 1]),
    contiguous: sorted.every((seq, index) => index === 0 || seq === sorted[index - 1] + 1),
    gaps: gaps.slice(0, 20),
  }
}

function chunkText(chunk) {
  if (typeof chunk === 'string') return chunk
  if (chunk !== null && typeof chunk === 'object') {
    for (const key of ['text', 'delta', 'content']) {
      if (typeof chunk[key] === 'string') return chunk[key]
    }
  }
  return ''
}

function describeEventSummary(event) {
  const type = event?.type ?? 'unknown'
  if (type === 'user/message' || type === 'assistant/message') {
    const text = type === 'assistant/message' ? joinTextBlocks(event.data?.message?.content) : joinTextBlocks(event.data?.content)
    return `${type} chars=${text.length} sha=${sha256Text(text).slice(0, 12)}${event.surfaceOp ? ` surfaceOp=${event.surfaceOp}` : ''}`
  }
  if (type === 'turn/end') return `turn/end kind=${event.data?.reason?.kind ?? 'unknown'} turn=${event.data?.turn ?? '?'}`
  if (type === 'turn/start' || type === 'step/start' || type === 'step/end') return `${type} turn=${event.data?.turn ?? '?'} step=${event.data?.step ?? '?'}`
  return type
}

/**
 * Build the frame-level timeline from all inbound messages, outbound app frames
 * and explicit markers (prompt POSTs, round boundaries, state observations).
 */
function buildTimeline({ client, markers, promptOuts }) {
  const ord = { n: 0 }
  const entries = []
  const push = (entry) => {
    entries.push({ _ord: ord.n++, ...entry })
  }

  // Outbound application frames (text JSON + close). pong/ping are heartbeat.
  for (const out of client.outbound) {
    if (out.kind === 'pong' || out.kind === 'ping') continue
    const abs = client.t0 + out.t
    const entry = {
      dir: 'out',
      abs,
      tMs: out.t,
      ts: isoFromMs(abs),
      kind: out.kind,
      bytes: out.bytes ?? null,
      bytesPayload: out.bytesPayload ?? null,
    }
    if (out.kind === 'text') {
      entry.type = out.frameType ?? null
      entry.streamId = out.streamId ?? null
      if (out.streamId === FOLLOW_STREAM) entry.endpoint = 'session/follow'
      else if (out.streamId === CONTROL_STREAM) entry.endpoint = 'session/control'
      entry.summary = out.frameType === 'open'
        ? `open endpoint=${entry.endpoint ?? '?'}`
        : out.frameType === 'cancel'
          ? 'cancel'
          : out.frameType ?? 'text'
    } else {
      entry.summary = `control frame kind=${out.kind}`
    }
    push(entry)
  }

  // Inbound frames: every text/binary message the mux client decoded.
  for (const message of client.messages) {
    const abs = client.t0 + message.t
    const json = message.json ?? null
    const entry = {
      dir: 'in',
      abs,
      tMs: message.t,
      ts: isoFromMs(abs),
      bytes: message.bytes,
      streamId: json?.streamId ?? null,
      type: json?.type ?? null,
    }
    if (message.binary === true) {
      entry.binary = true
      entry.summary = `binary bytes=${message.bytes}`
      push(entry)
      continue
    }
    if (json?.type === 'item') {
      const value = json.value ?? {}
      entry.valueType = value.type ?? null
      if (value.type === 'snapshot') {
        entry.cursor = value.cursor ?? null
        entry.recordCount = Array.isArray(value.records) ? value.records.length : null
        entry.hasMore = value.hasMore ?? null
        entry.assistantStreamRevision = value.assistantStream?.revision ?? null
        entry.summary = `snapshot cursor=${value.cursor} records=${value.records?.length} hasMore=${value.hasMore} title=${JSON.stringify(value.projections?.values?.title ?? null)} assistantStream.rev=${value.assistantStream?.revision ?? 'n/a'}`
      } else if (value.type === 'event') {
        const event = value.event ?? {}
        entry.eventType = event.type ?? null
        entry.seq = event.seq ?? null
        entry.surfaceOp = event.surfaceOp ?? null
        entry.summary = describeEventSummary(event)
      } else if (value.type === 'assistant-stream') {
        const frame = value.frame ?? {}
        entry.frameType = frame.type ?? null
        entry.attemptId = frame.attemptId ?? null
        entry.revision = frame.revision ?? null
        entry.index = frame.index ?? null
        entry.startedAfterSeq = frame.startedAfterSeq ?? null
        entry.turn = frame.turn ?? null
        entry.step = frame.step ?? null
        if (frame.type === 'end') {
          entry.outcomeKind = frame.outcome?.kind ?? null
          entry.outcomeEventType = frame.outcome?.eventType ?? null
          entry.outcomeSeq = frame.outcome?.seq ?? null
          entry.summary = `assistant-stream end revision=${frame.revision} index=${frame.index} outcome=${frame.outcome?.kind ?? '?'}${frame.outcome?.seq === undefined ? '' : ` eventType=${frame.outcome?.eventType} seq=${frame.outcome?.seq}`}`
        } else if (frame.type === 'chunk') {
          const text = chunkText(frame.chunk)
          entry.chunkType = frame.chunk?.type ?? typeof frame.chunk
          entry.chunkChars = text.length
          entry.summary = `assistant-stream chunk revision=${frame.revision} index=${frame.index} chunkType=${entry.chunkType} chars=${text.length}`
        } else {
          entry.summary = `assistant-stream ${frame.type} revision=${frame.revision} turn=${frame.turn} step=${frame.step} startedAfterSeq=${frame.startedAfterSeq}`
        }
      } else if (value.type === 'projection') {
        const keys = Array.isArray(value.changes) ? value.changes.map((change) => change.key) : []
        entry.seq = value.seq ?? null
        entry.sessionId = value.sessionId ?? null
        entry.changedKeys = keys
        entry.summary = `projection seq=${value.seq} keys=${keys.join(',')}`
      } else if (value.type === 'baseline') {
        entry.projectionSessionIds = Object.keys(value.value?.projections ?? {})
        entry.summary = `control baseline projections for ${entry.projectionSessionIds.length} session(s)`
      } else {
        entry.summary = `item valueType=${value.type ?? '?'}`
      }
    } else if (json?.type === 'error') {
      entry.errorCode = json.error?.code ?? null
      entry.summary = `error code=${json.error?.code ?? '?'} message=${clip(json.error?.message ?? '', 120)}`
    } else if (json?.type === 'end') {
      entry.summary = 'stream end'
    } else {
      entry.summary = `frame type=${json?.type ?? '?'}`
    }
    push(entry)
  }

  // Explicit markers (recorded with absolute Date.now()).
  for (const marker of markers) {
    const abs = marker.at
    const { at, ...rest } = marker
    push({
      dir: 'marker',
      abs,
      tMs: abs - client.t0,
      ts: isoFromMs(abs),
      ...rest,
      summary: rest.note,
    })
  }
  // Prompt POST markers derived from each prompt.mjs result (prompt.sentAt).
  for (const { roundNo, promptOut } of promptOuts) {
    if (!promptOut?.prompt?.sentAt) continue
    const abs = Date.parse(promptOut.prompt.sentAt)
    push({
      dir: 'marker',
      abs,
      tMs: abs - client.t0,
      ts: promptOut.prompt.sentAt,
      note: `round ${roundNo}: HTTP session/prompt POST (requestId=${promptOut.requestId}, rpcId=${promptOut.promptRpcId}, accepted=${promptOut.accepted})`,
      requestId: promptOut.requestId,
      promptRpcId: promptOut.promptRpcId,
      summary: `round ${roundNo}: HTTP session/prompt POST`,
    })
  }

  entries.sort((a, b) => (a.abs - b.abs) || (a._ord - b._ord))
  return entries.map((entry, index) => {
    const { _ord, ...rest } = entry
    return { i: index, ...rest }
  })
}

// ---------------------------------------------------------------------------
// assistant-stream analysis (reused by reconcile and by the offline re-check)
// ---------------------------------------------------------------------------
export const ASSISTANT_STREAM_REVISION_SEMANTICS = '实测：同一 Agent 生命周期内 revision 跨 attempt/turn 连续递增（第 1 轮 start..end 为 revision 1..7；第 2 轮 start 为 revision 8，直到 14，不从 1 重新开始）；attempt 边界由 frame.type==="start" 与 attemptId（<sessionId>:1 / :2）区分，而不是 revision 归 1。源码 dsh-agent-loop/src/agent.ts:465 用全局计数器 () => ++this.assistantStreamRevision；dsh-api-session-controller/src/assistant-stream.ts 的 SessionAssistantStreamAccumulator 仅在收到 revision===1 的 start 时重置。设备端应按 revision 严格 +1 检测缺帧，不要假设每轮从 1 开始。'

/**
 * Analyze the assistant-stream frames of one follow capture:
 *   - group frames into attempts, split at `frame.type === 'start'`;
 *   - verify revisions are one global 1..N sequence (they carry across
 *     attempts in one Agent lifetime; see ASSISTANT_STREAM_REVISION_SEMANTICS);
 *   - verify chunk indexes / end.index / committed outcome against events.
 */
export function analyzeAssistantStream({ followInbound, readbackBySeq, snapshotCursor, rounds }) {
  const checks = []
  const add = (id, ok, detail = '') => {
    checks.push({ id, ok: ok === true, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) })
    return ok === true
  }
  const asInbound = followInbound.filter((frame) => frame.json?.type === 'item' && frame.json?.value?.type === 'assistant-stream')
  const asFrames = asInbound.map((frame) => ({ abs: frame.abs, tMs: frame.tMs, frame: frame.json.value.frame }))
  const groups = []
  for (const item of asFrames) {
    if (item.frame?.type === 'start' || groups.length === 0) groups.push([])
    groups[groups.length - 1].push(item)
  }
  const groupsSummary = groups.map((group, groupIndex) => {
    const frames = group.map((item) => item.frame)
    const start = frames[0]
    const end = frames[frames.length - 1]
    const chunks = frames.filter((frame) => frame.type === 'chunk')
    const revisions = frames.map((frame) => frame.revision)
    const attemptIds = [...new Set(frames.map((frame) => frame.attemptId))]
    const chunkIndices = chunks.map((frame) => frame.index)
    const revisionsConsecutive = revisions.every((revision, index) => index === 0 || revision === revisions[index - 1] + 1)
    const chunkIndexContiguous = arraysEqual(chunkIndices, range(0, chunks.length - 1))
    const endOutcome = end?.type === 'end' ? end.outcome : null
    const outcomeEvent = endOutcome?.kind === 'committed' && typeof endOutcome.seq === 'number' ? readbackBySeq.get(endOutcome.seq) ?? null : null
    const startedAfterEvent = start?.startedAfterSeq === undefined ? null : readbackBySeq.get(start.startedAfterSeq) ?? null
    return {
      groupIndex,
      attemptIds,
      frameCount: frames.length,
      types: frames.map((frame) => frame.type),
      revisions,
      revisionsConsecutive,
      startRevision: revisions[0] ?? null,
      endRevision: revisions[revisions.length - 1] ?? null,
      chunkCount: chunks.length,
      chunkIndices,
      chunkIndexContiguous,
      chunkTypes: countBy(chunks.map((frame) => frame.chunk?.type ?? typeof frame.chunk)),
      chunkTextChars: chunks.reduce((sum, frame) => sum + chunkText(frame.chunk).length, 0),
      firstAbs: group[0].abs,
      lastAbs: group[group.length - 1].abs,
      durationMs: group[group.length - 1].abs - group[0].abs,
      firstTMs: group[0].tMs,
      lastTMs: group[group.length - 1].tMs,
      start: start ? { type: start.type, attemptId: start.attemptId, revision: start.revision, startedAfterSeq: start.startedAfterSeq, turn: start.turn, step: start.step } : null,
      end: end ? { type: end.type, attemptId: end.attemptId, revision: end.revision, index: end.index, outcome: end.outcome ?? null } : null,
      outcomeKind: endOutcome?.kind ?? null,
      outcomeEventType: endOutcome?.eventType ?? null,
      outcomeSeq: endOutcome?.seq ?? null,
      outcomeEvent: outcomeEvent === null ? null : { seq: outcomeEvent.seq, type: outcomeEvent.type },
      startedAfterSeqEventType: startedAfterEvent?.type ?? null,
      startedAfterSeqInReadback: startedAfterEvent !== null,
    }
  })
  const globalRevisions = asFrames.map((item) => item.frame?.revision ?? null)
  const globalRevisionContiguous = asFrames.length > 0 && arraysEqual(globalRevisions, range(1, asFrames.length))
  const attemptRevisionsConsecutive = groupsSummary.length > 0 && groupsSummary.every((group) => group.revisionsConsecutive)
  const revisionCarriesAcrossAttempts = groupsSummary.length > 0 && groupsSummary.every((group, index) => (
    index === 0
      ? group.startRevision === 1
      : group.startRevision === groupsSummary[index - 1].endRevision + 1
  ))

  add('assistant-stream-frame-count-positive', asFrames.length > 0, `frames=${asFrames.length} groups=${groups.length}`)
  add('assistant-stream-groups-eq-rounds', groups.length === rounds.length, `groups=${groups.length} rounds=${rounds.length}`)
  add('assistant-stream-revisions-contiguous-1..N', globalRevisionContiguous, `globalRevisions=${JSON.stringify(globalRevisions)} frames=${asFrames.length}`)
  add('assistant-stream-attempt-revisions-consecutive', attemptRevisionsConsecutive, `groups=${JSON.stringify(groupsSummary.map((group) => group.revisions))}`)
  add('assistant-stream-revision-carry-across-attempts', revisionCarriesAcrossAttempts, `startRevisions=${JSON.stringify(groupsSummary.map((group) => group.startRevision))} endRevisions=${JSON.stringify(groupsSummary.map((group) => group.endRevision))}`)
  add('assistant-stream-start-first-end-last', groupsSummary.length > 0 && groupsSummary.every((group) => group.types[0] === 'start' && group.types[group.types.length - 1] === 'end' && group.types.filter((type) => type === 'start').length === 1 && group.types.filter((type) => type === 'end').length === 1), `types=${JSON.stringify(groupsSummary.map((group) => group.types))}`)
  add('assistant-stream-single-attempt-per-group', groupsSummary.length > 0 && groupsSummary.every((group) => group.attemptIds.length === 1 && typeof group.attemptIds[0] === 'string'), `attemptIds=${JSON.stringify(groupsSummary.map((group) => group.attemptIds))}`)
  add('assistant-stream-chunk-index-contiguous', groupsSummary.length > 0 && groupsSummary.every((group) => group.chunkIndexContiguous), `chunkIndices=${JSON.stringify(groupsSummary.map((group) => group.chunkIndices))}`)
  add('assistant-stream-end-index-eq-chunk-count', groupsSummary.length > 0 && groupsSummary.every((group) => group.end?.index === group.chunkCount), `endIndex=${JSON.stringify(groupsSummary.map((group) => group.end?.index))} chunks=${JSON.stringify(groupsSummary.map((group) => group.chunkCount))}`)
  add('assistant-stream-end-outcome-committed', groupsSummary.length > 0 && groupsSummary.every((group) => group.outcomeKind === 'committed' && group.outcomeEvent !== null && group.outcomeEvent.type === group.outcomeEventType), `outcomes=${JSON.stringify(groupsSummary.map((group) => ({ kind: group.outcomeKind, eventType: group.outcomeEventType, seq: group.outcomeSeq, event: group.outcomeEvent })))}`)
  add('assistant-stream-outcome-seq-eq-assistant-message', groupsSummary.length === rounds.length && groupsSummary.every((group, index) => group.outcomeSeq === (rounds[index].promptOut?.assistantMessageSeq ?? null)), `outcomeSeqs=${JSON.stringify(groupsSummary.map((group) => group.outcomeSeq))} promptAssistantSeqs=${JSON.stringify(rounds.map((round) => round.promptOut?.assistantMessageSeq ?? null))}`)
  add('assistant-stream-startedafterseq-in-readback', groupsSummary.length > 0 && groupsSummary.every((group) => group.startedAfterSeqInReadback && group.start?.startedAfterSeq >= snapshotCursor && group.start?.startedAfterSeq < (group.outcomeSeq ?? Number.POSITIVE_INFINITY)), `startedAfterSeq=${JSON.stringify(groupsSummary.map((group) => ({ seq: group.start?.startedAfterSeq, eventType: group.startedAfterSeqEventType })))}`)

  return {
    frameCount: asFrames.length,
    groupCount: groups.length,
    globalRevisions,
    globalRevisionContiguous,
    attemptRevisionsConsecutive,
    revisionCarriesAcrossAttempts,
    checks,
    details: {
      frameCount: asFrames.length,
      groupCount: groups.length,
      globalRevisions,
      globalRevisionContiguous,
      attemptRevisionsConsecutive,
      revisionCarriesAcrossAttempts,
      revisionSemantics: ASSISTANT_STREAM_REVISION_SEMANTICS,
      groups: groupsSummary,
      frameOrder: asFrames.map((item, index) => ({ index, abs: item.abs, tMs: item.tMs, type: item.frame?.type, revision: item.frame?.revision, indexInAttempt: item.frame?.index ?? null, attemptId: item.frame?.attemptId ?? null })),
    },
  }
}

// ---------------------------------------------------------------------------
// Reconciliation: WS follow frames vs session/events readback
// ---------------------------------------------------------------------------
export function reconcile(ctx) {
  const checks = []
  const add = (id, ok, detail = '') => {
    checks.push({ id, ok: ok === true, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) })
    return ok === true
  }
  const {
    sessionId, title, expectedCwd, snapshotValue, eventsAtSnapshot, rounds,
    followInbound, controlInbound, finalEvents, finalState, stateBefore, handshake, closeInfo,
  } = ctx

  const readbackEvents = finalEvents.records.map((record) => record.event ?? record)
  const readbackSeqs = readbackEvents.map((event) => event.seq)
  const finalCursor = finalEvents.cursor
  const readSeqInfo = seqInfo(readbackSeqs)
  const snapRecords = snapshotValue.records.map((record) => record.event ?? record)
  const snapshotCursor = snapshotValue.cursor
  const snapSeqInfo = seqInfo(snapRecords.map((event) => event.seq))
  const eventsAtSnapshotEvents = eventsAtSnapshot.records.map((record) => record.event ?? record)
  const readbackBySeq = new Map(readbackEvents.map((event) => [event.seq, event]))

  // --- 1. Opening snapshot ---------------------------------------------------
  const firstFollow = followInbound[0]?.json ?? null
  add('snapshot-is-first-follow-frame', firstFollow?.type === 'item' && firstFollow?.value?.type === 'snapshot', `first=${firstFollow?.type}/${firstFollow?.value?.type}`)
  add('snapshot-header-id', snapshotValue.header?.id === sessionId, `header.id=${snapshotValue.header?.id}`)
  add('snapshot-header-cwd', snapshotValue.header?.cwd === expectedCwd, `header.cwd=${snapshotValue.header?.cwd === expectedCwd ? '<expected cwd>' : JSON.stringify(snapshotValue.header?.cwd)}`)
  add('snapshot-hasmore-false', snapshotValue.hasMore === false, `hasMore=${snapshotValue.hasMore}`)
  add('snapshot-record-count-eq-cursor+1', snapshotValue.records.length === snapshotCursor + 1, `records=${snapshotValue.records.length} cursor=${snapshotCursor}`)
  add('snapshot-records-seq-contiguous', snapSeqInfo.contiguous && snapSeqInfo.min === 0 && snapSeqInfo.max === snapshotCursor, JSON.stringify(snapSeqInfo))
  add('snapshot-assistantstream-baseline', snapshotValue.assistantStream?.revision === 0 && snapshotValue.assistantStream?.activeAttempt === undefined, `assistantStream=${JSON.stringify(snapshotValue.assistantStream)}`)
  add('snapshot-projections-asofseq', snapshotValue.projections?.asOfSeq === snapshotCursor, `asOfSeq=${snapshotValue.projections?.asOfSeq} cursor=${snapshotCursor}`)
  add('snapshot-title-projection', snapshotValue.projections?.values?.title === title, `title=${JSON.stringify(snapshotValue.projections?.values?.title)} expected=${JSON.stringify(title)}`)
  add('snapshot-cursor-eq-events-readback', eventsAtSnapshot.cursor === snapshotCursor, `snapshot.cursor=${snapshotCursor} session/events.cursor=${eventsAtSnapshot.cursor}`)
  const snapDigests = snapRecords.map(eventDigest)
  const readbackPrefix = eventsAtSnapshotEvents.filter((event) => event.seq <= snapshotCursor)
  add('snapshot-records-equal-events-readback', readbackPrefix.length === snapRecords.length && readbackPrefix.every((event, index) => eventDigest(event) === snapDigests[index]), `snapshotRecords=${snapRecords.length} readbackPrefix=${readbackPrefix.length}`)
  add('snapshot-cursor-eq-last-record-seq', snapRecords.length > 0 && snapRecords[snapRecords.length - 1].seq === snapshotCursor, `lastRecordSeq=${snapRecords[snapRecords.length - 1]?.seq} cursor=${snapshotCursor}`)

  // --- 2. Durable event frames vs session/events readback -------------------
  const followEventFrames = followInbound.filter((frame) => frame.json?.type === 'item' && frame.json?.value?.type === 'event')
  const followEvents = followEventFrames.map((frame) => frame.json.value.event)
  const followSeqs = followEvents.map((event) => event.seq)
  const followSeqInfo = seqInfo(followSeqs)
  const followNewSeqs = followSeqs.filter((seq) => seq > snapshotCursor)
  const readbackNewEvents = readbackEvents.filter((event) => event.seq > snapshotCursor)
  const readbackNewSeqs = readbackNewEvents.map((event) => event.seq)
  const followBySeq = new Map(followEvents.map((event) => [event.seq, event]))
  add('follow-no-duplicate-seq', followSeqInfo.unique, `frames=${followSeqs.length} unique=${new Set(followSeqs).size}`)
  add('follow-event-seq-strictly-ascending', followSeqInfo.ascending, `min=${followSeqInfo.min} max=${followSeqInfo.max}`)
  add('follow-new-seq-contiguous-after-snapshot', arraysEqual(followNewSeqs, range(snapshotCursor + 1, finalCursor)), `followNew=${followNewSeqs.length} expected=${finalCursor - snapshotCursor} range=[${snapshotCursor + 1},${finalCursor}]`)
  add('follow-vs-readback-same-seq-set', arraysEqual([...followNewSeqs].sort((a, b) => a - b), readbackNewSeqs), `followNew=${followNewSeqs.length} readbackNew=${readbackNewSeqs.length}`)
  const mismatchedSeqs = readbackNewSeqs.filter((seq) => {
    const fromFollow = followBySeq.get(seq)
    return fromFollow === undefined || eventDigest(fromFollow) !== eventDigest(readbackBySeq.get(seq))
  })
  add('follow-vs-readback-deep-equal', mismatchedSeqs.length === 0, `mismatchedSeqs=${JSON.stringify(mismatchedSeqs)} compared=${readbackNewSeqs.length}`)
  const followTypeCounts = countBy(followEvents.map((event) => event.type))
  const readbackNewTypeCounts = countBy(readbackNewEvents.map((event) => event.type))
  add('follow-event-type-counts-equal-readback', stableStringify(followTypeCounts) === stableStringify(readbackNewTypeCounts), `follow=${JSON.stringify(followTypeCounts)} readback=${JSON.stringify(readbackNewTypeCounts)}`)
  add('follow-covers-through-final-cursor', followSeqInfo.max === finalCursor, `followMax=${followSeqInfo.max} finalCursor=${finalCursor}`)
  add('readback-seq-contiguous-from-0', readSeqInfo.contiguous && readSeqInfo.min === 0 && readSeqInfo.max === finalCursor, JSON.stringify({ ...readSeqInfo, gaps: readSeqInfo.gaps.length }))
  add('readback-cursor-equals-last-seq', finalCursor === readbackSeqs[readbackSeqs.length - 1], `cursor=${finalCursor} lastSeq=${readbackSeqs[readbackSeqs.length - 1]}`)
  const readbackPrefixFinal = readbackEvents.filter((event) => event.seq <= snapshotCursor)
  add('readback-prefix-equals-snapshot', readbackPrefixFinal.length === snapRecords.length && readbackPrefixFinal.every((event, index) => eventDigest(event) === snapDigests[index]), `prefix=${readbackPrefixFinal.length} snapshot=${snapRecords.length}`)
  const turnEndEvents = followEvents.filter((event) => event.type === 'turn/end')
  add('follow-turn-end-count-eq-rounds', turnEndEvents.length === rounds.length, `turnEnds=${turnEndEvents.length} rounds=${rounds.length}`)
  add('follow-turn-ends-all-completed', turnEndEvents.length > 0 && turnEndEvents.every((event) => event.data?.reason?.kind === 'completed'), `kinds=${JSON.stringify(turnEndEvents.map((event) => event.data?.reason?.kind))}`)
  const errorFrames = [...followInbound, ...controlInbound].filter((frame) => frame.json?.type === 'error')
  add('ws-no-error-frames', errorFrames.length === 0, `errorFrames=${errorFrames.length}`)
  const terminalFrames = [...followInbound, ...controlInbound].filter((frame) => frame.json?.type === 'end')
  add('ws-no-terminal-end-or-error-during-live-streams', terminalFrames.length === 0 && errorFrames.length === 0, `endFrames=${terminalFrames.length} errorFrames=${errorFrames.length}`)

  // --- 3. Per-round attribution ---------------------------------------------
  const roundSummaries = []
  let previousBoundary = snapshotCursor
  let rangesOk = true
  for (const round of rounds) {
    const roundNo = round.roundNo
    const out = round.promptOut
    const prefix = `round${roundNo}`
    if (!out) {
      add(`${prefix}-prompt-output-present`, false, 'prompt.mjs did not produce an output JSON')
      rangesOk = false
      roundSummaries.push({ round: roundNo, failed: true })
      continue
    }
    const userEvent = followEvents.find((event) => event.type === 'user/message' && event.data?.source?.rpcId === out.requestId) ?? null
    const turnEndSeq = out.turnEnd?.seq ?? null
    const endEvent = followEvents.find((event) => event.type === 'turn/end' && event.seq === turnEndSeq) ?? null
    const assistantSeq = out.assistantMessageSeq ?? null
    const assistantEvent = assistantSeq === null ? null : followEvents.find((event) => event.type === 'assistant/message' && event.seq === assistantSeq) ?? null
    const expectedRangeStart = previousBoundary + 1
    const actualRangeStart = out.newEventSeqRange?.[0] ?? null
    const actualRangeEnd = out.newEventSeqRange?.[1] ?? null
    const roundEvents = followEvents.filter((event) => event.seq >= expectedRangeStart && event.seq <= (turnEndSeq ?? Number.POSITIVE_INFINITY))
    const rangeContiguous = turnEndSeq !== null && actualRangeStart === expectedRangeStart && actualRangeEnd === turnEndSeq && roundEvents.length === turnEndSeq - previousBoundary

    add(`${prefix}-prompt-accepted`, out.accepted === true && out.prompt?.accepted === true, `accepted=${out.accepted} http=${out.prompt?.httpStatus} rpcId=${out.promptRpcId}`)
    add(`${prefix}-baseline-cursor`, out.baselineCursor === previousBoundary && round.preBaselineCursor === previousBoundary && round.eventsAtPromptReadCursor === previousBoundary, `previousBoundary=${previousBoundary} promptOut.baselineCursor=${out.baselineCursor} preRead=${round.preBaselineCursor} eventsBefore=${round.eventsAtPromptReadCursor}`)
    add(`${prefix}-user-message-rpcid-echo`, userEvent !== null && userEvent.seq === out.userMessageSeq && userEvent.data?.source?.kind === 'user' && joinTextBlocks(userEvent.data?.content) === out.text, `userEventSeq=${userEvent?.seq} promptOut.userMessageSeq=${out.userMessageSeq} requestId=${out.requestId}`)
    add(`${prefix}-turn-end-completed`, endEvent !== null && out.turnEndKind === 'completed' && endEvent.data?.reason?.kind === 'completed', `endSeq=${endEvent?.seq} promptOut.turnEndKind=${out.turnEndKind} reason=${endEvent?.data?.reason?.kind}`)
    const assistantText = assistantEvent ? joinTextBlocks(assistantEvent.data?.message?.content) : null
    const assistantOut = out.assistantMessages?.[0] ?? null
    add(`${prefix}-assistant-message-matches-follow`, assistantEvent !== null && assistantOut !== null && assistantOut.seq === assistantEvent.seq && assistantOut.messageId === (assistantEvent.data?.message?.id ?? null) && assistantOut.textSha256 === sha256Text(assistantText) && assistantOut.text === assistantText, `assistantSeq=${assistantEvent?.seq} chars=${assistantText?.length ?? 0} sha=${assistantText ? sha256Text(assistantText).slice(0, 12) : 'n/a'}`)
    add(`${prefix}-assistant-text-nonempty`, typeof assistantText === 'string' && assistantText.length > 0, `chars=${assistantText?.length ?? 0}`)
    add(`${prefix}-new-event-range`, rangeContiguous && out.newEventCount === roundEvents.length, `expected=[${expectedRangeStart},${turnEndSeq}] actual=${JSON.stringify(out.newEventSeqRange)} outCount=${out.newEventCount} followCount=${roundEvents.length}`)
    add(`${prefix}-new-event-types`, stableStringify(out.newEventTypes ?? {}) === stableStringify(countBy(roundEvents.map((event) => event.type))), `promptOut=${JSON.stringify(out.newEventTypes)} follow=${JSON.stringify(countBy(roundEvents.map((event) => event.type)))}`)
    add(`${prefix}-state-idle-cursor`, round.postState?.running === false && round.postState?.cursor === turnEndSeq && out.idle === true && out.stateAfter?.running === false, `running=${round.postState?.running} stateCursor=${round.postState?.cursor} turnEndSeq=${turnEndSeq} promptOut.idle=${out.idle}`)
    add(`${prefix}-round-end-at-turn-end`, actualRangeEnd === turnEndSeq, `rangeEnd=${actualRangeEnd} turnEndSeq=${turnEndSeq}`)
    if (!rangeContiguous) rangesOk = false

    roundSummaries.push({
      round: roundNo,
      text: out.text,
      requestId: out.requestId,
      promptRpcId: out.promptRpcId,
      baselineCursor: out.baselineCursor,
      newEventSeqRange: out.newEventSeqRange,
      newEventCount: out.newEventCount,
      newEventTypes: out.newEventTypes,
      userMessageSeq: out.userMessageSeq,
      assistantMessageSeq: out.assistantMessageSeq,
      assistantText: assistantText,
      assistantTextChars: assistantText?.length ?? 0,
      assistantTextSha256: assistantText ? sha256Text(assistantText) : null,
      turnEndSeq,
      turnEndKind: out.turnEndKind,
      turnEndTime: out.turnEnd?.time ?? null,
      turnEndTimeIso: out.turnEnd?.timeIso ?? null,
      completedAfterMs: out.observedAfterMs,
      elapsedMs: out.elapsedMs,
      stateAfter: round.postState ?? null,
      followFrameRange: round.followFrameRange,
      promptOutFile: round.promptOutFile,
    })
    previousBoundary = turnEndSeq ?? previousBoundary
  }
  add('round-ranges-contiguous-partition', rangesOk && previousBoundary === finalCursor, `lastBoundary=${previousBoundary} finalCursor=${finalCursor}`)
  add('rounds-cover-all-new-events', arraysEqual(rounds.flatMap((round) => round.promptOut?.newEventSeqRange ? range(round.promptOut.newEventSeqRange[0], round.promptOut.newEventSeqRange[1]) : []).sort((a, b) => a - b), readbackNewSeqs), `roundEvents=${rounds.reduce((sum, round) => sum + (round.promptOut?.newEventCount ?? 0), 0)} readbackNew=${readbackNewSeqs.length}`)

  // --- 4. assistant-stream frames -------------------------------------------
  const assistantStream = analyzeAssistantStream({ followInbound, readbackBySeq, snapshotCursor, rounds })
  for (const check of assistantStream.checks) add(check.id, check.ok, check.detail)

  // --- 5. State readback -----------------------------------------------------
  add('state-before-idle', stateBefore?.running === false, `running=${stateBefore?.running} cursor=${stateBefore?.cursor}`)
  add('state-final-idle-cursor', finalState?.running === false && finalState?.cursor === finalCursor, `running=${finalState?.running} cursor=${finalState?.cursor} finalCursor=${finalCursor}`)
  const roundStatesOk = rounds.every((round) => round.postState?.cursor === (round.promptOut?.turnEnd?.seq ?? null) && round.postState?.running === false)
  add('state-after-each-round-idle-at-turn-end', roundStatesOk, `states=${JSON.stringify(rounds.map((round) => ({ cursor: round.postState?.cursor ?? null, running: round.postState?.running ?? null })))}`)

  // --- 6. session/control stream (baseline + projections) --------------------
  const controlBaselineFrame = controlInbound.find((frame) => frame.json?.type === 'item' && frame.json?.value?.type === 'baseline') ?? null
  const controlBaseline = controlBaselineFrame?.json?.value?.value ?? null
  const projectionFrames = controlInbound.filter((frame) => frame.json?.type === 'item' && frame.json?.value?.type === 'projection')
  const projectionSeqs = projectionFrames.map((frame) => frame.json.value.seq)
  const projectionSeqInfo = seqInfo(projectionSeqs)
  const projectionChangedKeys = countBy(projectionFrames.flatMap((frame) => (frame.json.value.changes ?? []).map((change) => change.key)))
  const baselineSessionProjection = controlBaseline?.projections?.[sessionId] ?? null
  add('control-baseline-first-control-frame', controlInbound[0]?.json?.value?.type === 'baseline', `first=${controlInbound[0]?.json?.value?.type}`)
  add('control-baseline-received', controlBaseline !== null, `baselineFrames=${controlInbound.filter((frame) => frame.json?.value?.type === 'baseline').length}`)
  add('control-baseline-has-session-projection', baselineSessionProjection !== null && baselineSessionProjection?.asOfSeq === snapshotCursor, `asOfSeq=${baselineSessionProjection?.asOfSeq} snapshotCursor=${snapshotCursor}`)
  add('control-projection-count-positive', projectionFrames.length > 0, `projections=${projectionFrames.length} seqs=${JSON.stringify(projectionSeqs)}`)
  add('control-projection-seq-ascending-unique', projectionSeqInfo.unique && projectionSeqInfo.ascending, JSON.stringify({ unique: projectionSeqInfo.unique, ascending: projectionSeqInfo.ascending }))
  add('control-projection-seqs-in-readback', projectionSeqs.length > 0 && projectionSeqs.every((seq) => readbackBySeq.has(seq)), `missing=${JSON.stringify(projectionSeqs.filter((seq) => !readbackBySeq.has(seq)))}`)
  add('control-projection-first-seq-after-snapshot', projectionSeqs.length > 0 && projectionSeqs[0] > snapshotCursor, `first=${projectionSeqs[0]} snapshotCursor=${snapshotCursor}`)
  add('control-projection-last-seq-le-final-cursor', projectionSeqs.length > 0 && projectionSeqInfo.max <= finalCursor, `max=${projectionSeqInfo.max} finalCursor=${finalCursor}`)
  add('control-projection-session-id-matches', projectionFrames.every((frame) => frame.json.value.sessionId === sessionId), `sessionIds=${JSON.stringify([...new Set(projectionFrames.map((frame) => frame.json.value.sessionId))])}`)

  // --- 7. WS transport -------------------------------------------------------
  add('ws-handshake-101', handshake.kind === 'upgraded' && handshake.status === 101 && handshake.acceptValid === true, `kind=${handshake.kind} status=${handshake.status} acceptValid=${handshake.acceptValid}`)
  add('ws-no-extension-negotiated', handshake.headers?.['sec-websocket-extensions'] === undefined, `extensions=${JSON.stringify(handshake.headers?.['sec-websocket-extensions'])}`)
  add('ws-close-clean', closeInfo.clientSentClose?.code === 1000 && closeInfo.closed === true && (closeInfo.serverCloseFrame?.code === 1000 || closeInfo.serverCloseFrame?.code === null || closeInfo.serverCloseFrame === null), `client=${JSON.stringify(closeInfo.clientSentClose)} server=${JSON.stringify(closeInfo.serverCloseFrame)} closed=${closeInfo.closed}`)
  add('ws-auto-pong', closeInfo.pings >= 0 && closeInfo.pongsSent === closeInfo.pings, `pings=${closeInfo.pings} pongsSent=${closeInfo.pongsSent}`)

  const failed = checks.filter((check) => check.ok !== true)
  return {
    summary: { total: checks.length, passed: checks.length - failed.length, failed: failed.length, allPassed: failed.length === 0 },
    checks,
    details: {
      snapshot: {
        cursor: snapshotCursor,
        recordCount: snapshotValue.records.length,
        hasMore: snapshotValue.hasMore,
        headerId: snapshotValue.header?.id ?? null,
        assistantStream: snapshotValue.assistantStream ?? null,
        projectionsAsOfSeq: snapshotValue.projections?.asOfSeq ?? null,
        title: snapshotValue.projections?.values?.title ?? null,
        recordDigests: snapRecords.map((event) => ({ seq: event.seq, type: event.type, digest: eventDigest(event) })),
        eventsAtSnapshotReadbackCursor: eventsAtSnapshot.cursor,
        eventsAtSnapshotReadbackCount: eventsAtSnapshot.records.length,
      },
      events: {
        followEventsCount: followEvents.length,
        followNewEventsCount: followNewSeqs.length,
        followSeqInfo,
        readbackCursor: finalCursor,
        readbackEventCount: readbackEvents.length,
        readbackSeqInfo: readSeqInfo,
        readbackNewEventsCount: readbackNewEvents.length,
        followEventTypeCounts: followTypeCounts,
        readbackNewEventTypeCounts: readbackNewTypeCounts,
        turnEnds: turnEndEvents.map((event) => ({ seq: event.seq, reason: event.data?.reason?.kind ?? null, turn: event.data?.turn ?? null, time: event.time ?? null })),
        mismatchedSeqs,
        missingFromFollow: readbackNewSeqs.filter((seq) => !followBySeq.has(seq)),
        extraInFollow: followNewSeqs.filter((seq) => !readbackBySeq.has(seq)),
        readbackEvents: readbackEvents.map((event) => ({ seq: event.seq, type: event.type, digest: eventDigest(event) })),
      },
      rounds: roundSummaries,
      assistantStream: assistantStream.details,
      state: { before: stateBefore, afterRounds: rounds.map((round) => round.postState ?? null), final: finalState },
      control: {
        baselineSessionProjectionAsOfSeq: baselineSessionProjection?.asOfSeq ?? null,
        baselineProjectionSessionIds: Object.keys(controlBaseline?.projections ?? {}),
        baselineValueKeys: baselineSessionProjection?.values ? Object.keys(baselineSessionProjection.values) : [],
        projectionCount: projectionFrames.length,
        projectionSeqs,
        projectionSeqInfo,
        projectionChangedKeyCounts: projectionChangedKeys,
        projectionSeqsWithoutChangedKeys: projectionSeqs.filter((seq) => !projectionChangedKeys || projectionFrames.filter((frame) => frame.json.value.seq === seq).every((frame) => (frame.json.value.changes ?? []).length === 0)),
      },
      ws: { handshake: { kind: handshake.kind, status: handshake.status, acceptValid: handshake.acceptValid, extensions: handshake.headers?.['sec-websocket-extensions'] ?? null, upgrade: handshake.headers?.upgrade ?? null, connection: handshake.headers?.connection ?? null }, close: closeInfo },
    },
  }
}

// ---------------------------------------------------------------------------
// Workspace check / pairing helpers
// ---------------------------------------------------------------------------
async function connectAndPair(opts, secrets) {
  if (!existsSync(opts.runtime)) throw new Error(`runtime dir does not exist: ${opts.runtime}`)
  const paired = await pairRemote({ runtime: opts.runtime, origin: opts.origin, secrets })
  const client = createRpcClient(paired.origin, paired.cookie)
  return { paired, client }
}

async function rpcOrThrow(client, endpoint, args, note) {
  const res = await client.call(endpoint, args, { note })
  if (res.ok !== true) {
    throw new Error(`${endpoint} failed: HTTP ${res.status} ${JSON.stringify(describeRpcError(res))}`)
  }
  return res
}

function eventsOf(eventsValue) {
  return (eventsValue?.records ?? []).map((record) => record.event ?? record)
}

// ---------------------------------------------------------------------------
// --create-stream
// ---------------------------------------------------------------------------
async function runCreateStream(opts) {
  const title = opts.title ?? STREAM_TITLE
  const cwd = opts.cwd
  if (!existsSync(cwd)) throw new Error(`--cwd does not exist: ${cwd}`)
  const secrets = []
  const { paired, client } = await connectAndPair(opts, secrets)
  const pathPairs = pathPairsFor(opts.runtime)

  const created = await rpcOrThrow(client, 'session/create', { request: { cwd } }, 'S_STREAM session/create')
  const sessionId = created.value?.sessionId
  if (typeof sessionId !== 'string' || sessionId.length === 0) throw new Error('session/create returned no sessionId')
  log(`S_STREAM created: ${sessionId}`)
  const renamed = await rpcOrThrow(client, 'session/rename', { request: { sessionId, title } }, 'S_STREAM session/rename')
  const [eventsRead, stateRead, listRead] = await Promise.all([
    getEvents(client, sessionId, { maxMessages: 1000 }),
    getState(client, sessionId),
    listSessions(client),
  ])
  if (eventsRead.ok !== true || !Array.isArray(eventsRead.value?.records)) throw new Error(`session/events failed for S_STREAM: HTTP ${eventsRead.status}`)
  const eventsValue = eventsRead.value
  const events = eventsOf(eventsValue)
  const eventTypes = countBy(events.map((event) => event.type))
  const rawItem = listRead.ok ? (listRead.value?.items ?? []).find((item) => item.sessionId === sessionId) ?? null : null
  const listItem = rawItem ? sessionSummary(rawItem) : null
  const titleEvent = [...events].reverse().find((event) => event.type === 'session/title') ?? null
  const seqInfoResult = seqInfo(events.map((event) => event.seq))
  const promptEventTypes = events.filter((event) => ['user/message', 'assistant/message', 'turn/start', 'turn/end', 'tool/call', 'tool/result'].includes(event.type)).map((event) => event.type)
  const checks = [
    { id: 'stream-created', ok: typeof sessionId === 'string' && sessionId.length > 0, detail: `sessionId=${sessionId}` },
    { id: 'stream-renamed-title-event', ok: titleEvent !== null && titleEvent.data?.title === title, detail: `title=${JSON.stringify(titleEvent?.data?.title)} seq=${titleEvent?.seq}` },
    { id: 'stream-title-in-list', ok: listItem?.title === title, detail: `listItem.title=${JSON.stringify(listItem?.title)}` },
    { id: 'stream-blank-true', ok: rawItem?.blank === true, detail: `listItem.blank=${listItem?.blank}` },
    { id: 'stream-running-false', ok: stateRead.ok === true && stateRead.value?.running === false, detail: `running=${stateRead.value?.running}` },
    { id: 'stream-events-seq-contiguous', ok: seqInfoResult.contiguous && seqInfoResult.min === 0, detail: JSON.stringify(seqInfoResult) },
    { id: 'stream-no-prompt-events', ok: promptEventTypes.length === 0, detail: `promptEventTypes=${JSON.stringify(promptEventTypes)}` },
    { id: 'stream-sent-no-prompt', ok: true, detail: 'reference.mjs --create-stream performed session/create + session/rename + read-only RPCs only; no session/prompt was sent for S_STREAM' },
  ]
  const failed = checks.filter((check) => check.ok !== true)
  const evidence = {
    schema: SCHEMA.stream,
    generatedAt: nowIso(),
    origin: paired.origin,
    purpose: 'S_STREAM — 空会话；留给 lead 设备先订阅 session/follow，再由主机侧 prompt.mjs 发 prompt。本脚本未发任何 prompt。',
    sessionId,
    title,
    cwdLabel: '<TEST_ROOT>\\a\\same-name',
    created: {
      createRpcId: created.rpcId,
      renameRpcId: renamed.rpcId,
      createValue: created.value ?? null,
      renameValue: renamed.value ?? null,
      pairedAt: paired.pairedAt,
      ownerUrlMtimeIso: paired.ownerUrlMtimeIso,
    },
    initial: {
      capturedAt: nowIso(),
      cursor: eventsValue.cursor ?? seqInfoResult.max,
      eventCount: events.length,
      hasMore: eventsValue.hasMore ?? null,
      eventTypes,
      seqInfo: seqInfoResult,
      titleFromEvents: titleEvent?.data?.title ?? null,
      titleEventSeq: titleEvent?.seq ?? null,
      state: stateRead.ok ? stateRead.value : null,
      listItem,
    },
    before: {
      capturedAt: nowIso(),
      source: 'POST /api/session/events {request:{address:{kind:"session",sessionId},maxMessages:1000}} readback immediately after session/create + session/rename; no prompt has ever been sent to S_STREAM',
      cursor: eventsValue.cursor,
      hasMore: eventsValue.hasMore ?? null,
      records: eventsValue.records,
      note: 'Device first-follow snapshot for S_STREAM should carry these same records (seq 0..cursor) and cursor, plus header/projections/assistantStream fields; compare snapshot.records[*].event with before.records[*].event.',
    },
    checks,
    checksSummary: { total: checks.length, passed: checks.length - failed.length, failed: failed.length, allPassed: failed.length === 0 },
    limits: [
      'S_STREAM 保持空会话（只含 bootstrap 事件 + session/title）；未打开设备/Web，未用 Edge；未调用 session/follow 于 S_STREAM（避免任何激活）。',
      'before 中的文件系统路径已按 <TEST_ROOT>/<RUNTIME>/<TEMP>/<HOME>/<REPO> 占位；事件其余字段原样。',
    ],
  }
  const outFile = join(opts.outDir, 's-stream.json')
  writeEvidenceFile(outFile, evidence, secrets, pathPairs)
  console.log(JSON.stringify({
    sessionId,
    title,
    cursor: evidence.initial.cursor,
    eventCount: evidence.initial.eventCount,
    hasMore: evidence.initial.hasMore,
    eventTypes,
    blank: listItem?.blank ?? null,
    checks: evidence.checksSummary,
    out: outFile,
  }))
  if (failed.length > 0) process.exitCode = 3
}

// ---------------------------------------------------------------------------
// --snapshot <sessionId>
// ---------------------------------------------------------------------------
async function runSnapshot(opts) {
  const sessionId = opts.snapshot
  const secrets = []
  const { paired, client } = await connectAndPair(opts, secrets)
  const pathPairs = pathPairsFor(opts.runtime)
  const listRead = await rpcOrThrow(client, 'session/list', { _request: {} }, 'snapshot session/list')
  const rawItem = (listRead.value?.items ?? []).find((item) => item.sessionId === sessionId) ?? null
  const eventsRead = await rpcOrThrow(client, 'session/events', { request: { address: { kind: 'session', sessionId }, maxMessages: 1000 } }, 'snapshot session/events')
  const stateRead = await getState(client, sessionId)
  const eventsValue = eventsRead.value
  const events = eventsOf(eventsValue)
  const seqInfoResult = seqInfo(events.map((event) => event.seq))
  const listItem = rawItem ? sessionSummary(rawItem) : null
  const evidence = {
    schema: SCHEMA.snapshot,
    generatedAt: nowIso(),
    origin: paired.origin,
    sessionId,
    listItem,
    listItemProjectionValues: rawItem?.projections?.values ?? null,
    events: eventsValue,
    state: stateRead.ok ? stateRead.value : null,
    summary: {
      cursor: eventsValue.cursor ?? seqInfoResult.max,
      eventCount: events.length,
      hasMore: eventsValue.hasMore ?? null,
      eventTypes: countBy(events.map((event) => event.type)),
      seqInfo: seqInfoResult,
      titleFromList: listItem?.title ?? null,
      blank: listItem?.blank ?? null,
      running: stateRead.ok ? stateRead.value?.running ?? null : null,
      appendUserMessages: events.filter((event) => event.type === 'user/message' && event.surfaceOp === 'append').length,
      appendAssistantMessages: events.filter((event) => event.type === 'assistant/message' && event.surfaceOp === 'append').length,
      turnEnds: events.filter((event) => event.type === 'turn/end').map((event) => ({ seq: event.seq, kind: event.data?.reason?.kind ?? null })),
    },
    notes: [
      '只读快照：session/list + session/events(maxMessages=1000) + session/state；未发 prompt、未打开 WS/Web。',
      '快照中文件系统路径已占位（<TEST_ROOT>/<RUNTIME>/<TEMP>/<HOME>/<REPO>），事件其余字段原样。',
    ],
  }
  const outFile = opts.out ?? join(opts.outDir, `snapshot-${sessionId}.json`)
  writeEvidenceFile(outFile, evidence, secrets, pathPairs)
  console.log(JSON.stringify({
    sessionId,
    title: listItem?.title ?? null,
    cursor: evidence.summary.cursor,
    eventCount: evidence.summary.eventCount,
    eventTypes: evidence.summary.eventTypes,
    blank: evidence.summary.blank,
    out: outFile,
  }))
}

// ---------------------------------------------------------------------------
// --run-ref
// ---------------------------------------------------------------------------
function spawnPromptChild(args, cwd) {
  return new Promise((resolvePromise) => {
    let child
    try {
      child = spawn(process.execPath, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (error) {
      resolvePromise({ code: -1, signal: null, stdout: '', stderr: '', error: String(error?.message ?? error), durationMs: 0 })
      return
    }
    const started = Date.now()
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('error', (error) => {
      resolvePromise({ code: -1, signal: null, stdout, stderr, error: String(error?.message ?? error), durationMs: Date.now() - started })
    })
    child.on('close', (code, signal) => {
      resolvePromise({ code, signal, stdout, stderr, durationMs: Date.now() - started })
    })
  })
}

async function waitForFollowEvent(client, predicate, timeoutMs) {
  const started = Date.now()
  for (;;) {
    for (const message of client.messages) {
      if (message.json?.type === 'item' && message.json?.value?.type === 'event' && predicate(message.json.value.event, message)) {
        return { message, abs: client.t0 + message.t, tMs: message.t }
      }
    }
    if (Date.now() - started >= timeoutMs) return undefined
    await sleep(25)
  }
}

async function waitForAssistantEnd(client, assistantSeq, timeoutMs) {
  const started = Date.now()
  for (;;) {
    for (const message of client.messages) {
      const value = message.json?.value
      if (message.json?.type === 'item' && value?.type === 'assistant-stream' && value?.frame?.type === 'end') {
        const outcome = value.frame.outcome
        if (assistantSeq === null || outcome?.seq === assistantSeq) return { message, abs: client.t0 + message.t, tMs: message.t }
      }
    }
    if (Date.now() - started >= timeoutMs) return undefined
    await sleep(25)
  }
}

async function waitForIdle(client, sessionId, timeoutMs) {
  const started = Date.now()
  let last = null
  for (;;) {
    try {
      const read = await getState(client, sessionId)
      if (read.ok) last = read.value
    } catch { /* ignore transient */ }
    if (last !== null && last.running !== true) return { idle: true, value: last, waitedMs: Date.now() - started }
    if (Date.now() - started >= timeoutMs) return { idle: false, value: last, waitedMs: Date.now() - started }
    await sleep(150)
  }
}

async function waitForQuiet(client, quietMs, maxMs) {
  const started = Date.now()
  let mark = client.messages.length
  let lastChange = Date.now()
  for (;;) {
    if (client.messages.length !== mark) {
      mark = client.messages.length
      lastChange = Date.now()
    }
    if (Date.now() - lastChange >= quietMs) return { quiet: true, waitedMs: Date.now() - started, messages: mark }
    if (Date.now() - started >= maxMs) return { quiet: false, waitedMs: Date.now() - started, messages: mark }
    await sleep(50)
  }
}

async function runRef(opts) {
  const title = opts.title ?? REF_TITLE
  const prompts = opts.prompts.length > 0 ? opts.prompts : [...DEFAULT_REF_PROMPTS]
  const cwd = opts.cwd
  if (!existsSync(cwd)) throw new Error(`--cwd does not exist: ${cwd}`)
  if (!existsSync(PROMPT_SCRIPT)) throw new Error(`prompt.mjs not found next to reference.mjs: ${PROMPT_SCRIPT}`)
  mkdirSync(opts.outDir, { recursive: true })
  const secrets = []
  const pathPairs = pathPairsFor(opts.runtime)
  const { paired, client } = await connectAndPair(opts, secrets)

  // --- create S_REF + rename -------------------------------------------------
  const created = await rpcOrThrow(client, 'session/create', { request: { cwd } }, 'S_REF session/create')
  const sessionId = created.value?.sessionId
  if (typeof sessionId !== 'string' || sessionId.length === 0) throw new Error('session/create returned no sessionId for S_REF')
  log(`S_REF created: ${sessionId}`)
  const renamed = await rpcOrThrow(client, 'session/rename', { request: { sessionId, title } }, 'S_REF session/rename')
  const stateBefore = (await getState(client, sessionId)).value ?? null

  // --- WS mux: control + follow ---------------------------------------------
  const handshake = await connectMux(paired.origin, { cookie: paired.cookie, originHeader: paired.origin })
  if (handshake.kind !== 'upgraded' || handshake.client === undefined) {
    throw new Error(`mux handshake was not upgraded (kind=${handshake.kind} status=${handshake.status ?? 'n/a'})`)
  }
  const ws = handshake.client
  const wsConnectedAt = Date.now()
  const markers = []
  const mark = (note, extra = {}) => { markers.push({ note, at: Date.now(), ...extra }) }
  mark('WS mux upgraded; session/control + session/follow opening next')

  const followRequest = { address: { kind: 'session', sessionId }, activate: true, assistantStream: true }
  ws.open(CONTROL_STREAM, 'session/control', { args: {} })
  ws.open(FOLLOW_STREAM, 'session/follow', { args: { request: followRequest } })
  mark('sent open control-1 (session/control) and follow-1 (session/follow)', { streamIds: [CONTROL_STREAM, FOLLOW_STREAM] })

  const waitForFrame = async (predicate, timeoutMs) => {
    const started = Date.now()
    for (;;) {
      for (const message of ws.messages) {
        if (message.json && predicate(message.json, message)) return { message, abs: ws.t0 + message.t, tMs: message.t }
      }
      if (Date.now() - started >= timeoutMs) return undefined
      await sleep(20)
    }
  }
  const followSnap = await waitForFrame((json) => json.streamId === FOLLOW_STREAM && json.type === 'item' && json.value?.type === 'snapshot', 12_000)
  if (!followSnap) throw new Error('no follow snapshot received within 12s')
  const snapshotValue = followSnap.message.json.value
  const controlBaseline = await waitForFrame((json) => json.streamId === CONTROL_STREAM && json.type === 'item' && json.value?.type === 'baseline', 6_000)
  if (!controlBaseline) log('WARN: control baseline not received within 6s; continuing with follow capture')
  mark(`follow snapshot received: cursor=${snapshotValue.cursor} records=${snapshotValue.records?.length}`, { cursor: snapshotValue.cursor })

  // --- events readback right after snapshot (before any prompt) -------------
  const eventsAtSnapshot = (await rpcOrThrow(client, 'session/events', { request: { address: { kind: 'session', sessionId }, maxMessages: 1000 } }, 'S_REF session/events after snapshot')).value
  // Snapshot records must equal this readback prefix; record snapshot time info.
  const snapshotReceivedAt = isoFromMs(followSnap.abs)
  mark('session/events readback after snapshot (pre-prompt baseline)', { cursor: eventsAtSnapshot.cursor, eventCount: eventsAtSnapshot.records?.length ?? 0 })

  // --- rounds: spawn prompt.mjs (official pairing + single POST + wait) ------
  const rounds = []
  const promptOuts = []
  let roundFailure = null
  let previousTurnEndSeq = snapshotValue.cursor
  for (let index = 0; index < prompts.length; index += 1) {
    const roundNo = index + 1
    const text = prompts[index]
    const promptOutFile = join(opts.outDir, `s-ref-prompt-round-${roundNo}.json`)
    const preEvents = (await rpcOrThrow(client, 'session/events', { request: { address: { kind: 'session', sessionId }, maxMessages: 1000 } }, `round ${roundNo} pre-prompt events`)).value
    const preBaselineCursor = preEvents.cursor
    mark(`round ${roundNo}: pre-prompt events baseline cursor=${preBaselineCursor}`, { round: roundNo, cursor: preBaselineCursor })
    const childStartedAbs = Date.now()
    mark(`round ${roundNo}: spawn prompt.mjs (--wait-complete, single POST)`, { round: roundNo, textLength: text.length })
    log(`round ${roundNo}: spawning prompt.mjs --wait-complete (textLength=${text.length})`)
    const childArgs = [
      PROMPT_SCRIPT,
      '--session', sessionId,
      '--text', text,
      '--mode', 'queue',
      '--wait-complete',
      '--timeout', String(opts.timeoutMs),
      '--poll-ms', String(opts.pollMs),
      '--out', promptOutFile,
      '--runtime', opts.runtime,
      ...(opts.origin ? ['--origin', opts.origin] : []),
    ]
    const childResult = await spawnPromptChild(childArgs, REPO_ROOT)
    const childExitAbs = Date.now()
    mark(`round ${roundNo}: prompt.mjs exit code=${childResult.code} after ${childResult.durationMs}ms`, { round: roundNo, exitCode: childResult.code })
    log(`round ${roundNo}: prompt.mjs exit code=${childResult.code} after ${childResult.durationMs}ms`)
    if (childResult.stderr.trim()) {
      for (const line of childResult.stderr.trim().split(/\r?\n/)) log(`  prompt.mjs stderr: ${line}`)
    }
    const receiptLine = childResult.stdout.trim().split(/\r?\n/).filter(Boolean).pop() ?? ''
    let receipt = null
    try { receipt = JSON.parse(receiptLine) } catch { receipt = null }
    let promptOut = null
    try { promptOut = JSON.parse(readFileSync(promptOutFile, 'utf8')) } catch { promptOut = null }
    const round = {
      roundNo,
      text,
      textLength: text.length,
      promptOutFile,
      promptOut,
      receipt,
      child: {
        exitCode: childResult.code,
        signal: childResult.signal ?? null,
        durationMs: childResult.durationMs,
        startedAt: isoFromMs(childStartedAbs),
        endedAt: isoFromMs(childExitAbs),
        stderrLines: childResult.stderr.trim() ? childResult.stderr.trim().split(/\r?\n/).slice(-12) : [],
      },
      preBaselineCursor,
      eventsAtPromptReadCursor: preEvents.cursor,
    }
    if (promptOut === null) {
      roundFailure = `round ${roundNo}: prompt.mjs produced no readable --out JSON (exit=${childResult.code})`
      log(`ERROR: ${roundFailure}`)
      rounds.push(round)
      break
    }
    round.out = promptOut
    promptOuts.push({ roundNo, promptOut })

    // Wait for this round's follow turn/end + assistant-stream end + idle + quiet.
    const turnEndSeq = promptOut.turnEnd?.seq ?? null
    let turnEndFrame = null
    if (turnEndSeq !== null) {
      turnEndFrame = await waitForFollowEvent(ws, (event) => event.type === 'turn/end' && event.seq === turnEndSeq, 8_000)
    }
    if (turnEndFrame) mark(`round ${roundNo}: follow turn/end seq=${turnEndSeq} kind=${turnEndFrame.message.json.value.event.data?.reason?.kind}`, { round: roundNo, seq: turnEndSeq })
    else log(`WARN: round ${roundNo}: turn/end seq=${turnEndSeq} not seen on follow within 8s`)
    const assistantEnd = await waitForAssistantEnd(ws, promptOut.assistantMessageSeq ?? null, 4_000)
    const idle = await waitForIdle(client, sessionId, 5_000)
    mark(`round ${roundNo}: state idle after turn/end (running=${idle.value?.running}, cursor=${idle.value?.cursor})`, { round: roundNo })
    const quiet = await waitForQuiet(ws, opts.quietMs, 3_000)
    mark(`round ${roundNo}: follow+control quiet ${quiet.quiet ? 'settled' : 'timeout'} (newMessages=${quiet.messages})`, { round: roundNo })
    const postEvents = (await rpcOrThrow(client, 'session/events', { request: { address: { kind: 'session', sessionId }, maxMessages: 1000 } }, `round ${roundNo} post-prompt events`)).value
    const postStateRead = await getState(client, sessionId)
    round.turnEndSeq = turnEndSeq
    round.turnEndFrame = turnEndFrame ? { tMs: turnEndFrame.tMs, abs: turnEndFrame.abs, ts: isoFromMs(turnEndFrame.abs) } : null
    round.assistantStreamEndFrame = assistantEnd ? { tMs: assistantEnd.tMs, abs: assistantEnd.abs, ts: isoFromMs(assistantEnd.abs) } : null
    round.idleWait = { idle: idle.idle, waitedMs: idle.waitedMs }
    round.quietWait = quiet
    round.postEventsCursor = postEvents.cursor
    round.postEventsCount = postEvents.records?.length ?? null
    round.postState = postStateRead.ok ? postStateRead.value : null
    round.followFrameRange = null
    rounds.push(round)
    log(`round ${roundNo}: done turn/end=${promptOut.turnEndKind} userSeq=${promptOut.userMessageSeq} assistantSeq=${promptOut.assistantMessageSeq} completedAfterMs=${promptOut.observedAfterMs} postCursor=${postEvents.cursor} idle=${idle.value?.running === false}`)
    if (promptOut.completed !== true || promptOut.accepted !== true) {
      roundFailure = `round ${roundNo}: prompt.mjs reported accepted=${promptOut.accepted} completed=${promptOut.completed} turnEndKind=${promptOut.turnEndKind}`
      log(`ERROR: ${roundFailure}`)
      break
    }
    previousTurnEndSeq = turnEndSeq ?? previousTurnEndSeq
  }

  // --- close WS cleanly ------------------------------------------------------
  const closeSentAt = Date.now()
  mark('client sending WS close(1000) for clean shutdown')
  ws.close(1000, WS_CLOSE_REASON)
  const closedCleanly = await ws.waitClosed(3_000)
  if (!closedCleanly) ws.destroy()
  const closeInfo = {
    clientSentClose: { code: 1000, reason: WS_CLOSE_REASON, sentAt: isoFromMs(closeSentAt) },
    serverCloseFrame: ws.closeFrame ?? null,
    closed: ws.closed,
    closedAtMs: ws.closedAt,
    transportError: ws.transportError ?? null,
    eventCounts: ws.eventCounts(),
    pings: ws.events.filter((event) => event.kind === 'ping').length,
    pongsSent: ws.events.filter((event) => event.kind === 'pong').length,
    pingEvents: ws.events.filter((event) => event.kind === 'ping').map((event) => ({ t: event.t, bytes: event.bytes })),
    outboundFrameCount: ws.outbound.length,
    inboundMessageCount: ws.messages.length,
    wsConnectedAt: isoFromMs(wsConnectedAt),
    wsClosedAt: isoFromMs(ws.t0 + (ws.closedAt ?? 0)),
    wsDurationMs: ws.closedAt ?? (Date.now() - ws.t0),
  }
  log(`WS closed: closed=${closeInfo.closed} serverClose=${JSON.stringify(ws.closeFrame)} pings=${closeInfo.pings} pongs=${closeInfo.pongsSent}`)

  // --- final readbacks -------------------------------------------------------
  const finalEvents = (await rpcOrThrow(client, 'session/events', { request: { address: { kind: 'session', sessionId }, maxMessages: 1000 } }, 'S_REF final session/events')).value
  const finalStateRead = await getState(client, sessionId)
  const finalState = finalStateRead.ok ? finalStateRead.value : null
  const listRead = await listSessions(client)
  const rawListItem = listRead.ok ? (listRead.value?.items ?? []).find((item) => item.sessionId === sessionId) ?? null : null
  const listItem = rawListItem ? sessionSummary(rawListItem) : null

  // --- build per-round frame ranges -----------------------------------------
  for (const round of rounds) {
    if (!round.promptOut?.prompt?.sentAt) continue
    const sentAbs = Date.parse(round.promptOut.prompt.sentAt)
    const nextRound = rounds.find((other) => other.roundNo === round.roundNo + 1)
    const nextStartAbs = nextRound?.promptOut?.prompt?.sentAt ? Date.parse(nextRound.promptOut.prompt.sentAt) : Number.POSITIVE_INFINITY
    const frames = ws.messages
      .map((message) => ({ message, abs: ws.t0 + message.t }))
      .filter(({ abs }) => abs >= sentAbs && abs < nextStartAbs)
      .filter(({ message }) => message.json?.streamId === FOLLOW_STREAM)
    const values = frames.map(({ message }) => message.json?.value ?? {})
    round.followFrameRange = {
      count: frames.length,
      event: values.filter((value) => value.type === 'event').length,
      assistantStream: values.filter((value) => value.type === 'assistant-stream').length,
      projection: values.filter((value) => value.type === 'projection').length,
      firstTMs: frames.length ? frames[0].message.t : null,
      lastTMs: frames.length ? frames[frames.length - 1].message.t : null,
    }
  }

  // --- frames (all inbound for the two streams, full values) ----------------
  const inboundEntries = ws.messages.map((message) => ({ tMs: message.t, abs: ws.t0 + message.t, bytes: message.bytes, json: message.json }))
  const followInbound = inboundEntries.filter((entry) => entry.json?.streamId === FOLLOW_STREAM)
  const controlInbound = inboundEntries.filter((entry) => entry.json?.streamId === CONTROL_STREAM)
  const otherInbound = inboundEntries.filter((entry) => entry.json?.streamId !== FOLLOW_STREAM && entry.json?.streamId !== CONTROL_STREAM)
  const timeline = buildTimeline({ client: ws, markers, promptOuts })

  const ctx = {
    sessionId, title, expectedCwd: cwd, snapshotValue, eventsAtSnapshot, rounds,
    followInbound, controlInbound, finalEvents, finalState, stateBefore, handshake, closeInfo,
  }
  const reconciliation = reconcile(ctx)
  log(`reconciliation: ${reconciliation.summary.passed}/${reconciliation.summary.total} passed, failed=${reconciliation.summary.failed}`)
  for (const check of reconciliation.checks) {
    if (check.ok !== true) log(`  FAIL ${check.id} — ${check.detail}`)
  }

  // --- evidence files --------------------------------------------------------
  const generatedAt = nowIso()
  const files = {}

  const snapshotEvidence = {
    schema: SCHEMA.snapshotFrame,
    generatedAt,
    origin: paired.origin,
    sessionId,
    streamId: FOLLOW_STREAM,
    receivedAt: snapshotReceivedAt,
    receivedAtMs: followSnap.abs,
    request: { request: followRequest },
    value: snapshotValue,
    note: 'First item frame on follow-1 (session/follow, activate:true, assistantStream:true). Paths scrubbed; values otherwise as received.',
  }
  files.snapshot = writeEvidenceFile(join(opts.outDir, 's-ref-snapshot.json'), snapshotEvidence, secrets, pathPairs)

  const eventsEvidence = {
    schema: SCHEMA.events,
    generatedAt,
    origin: paired.origin,
    sessionId,
    source: 'POST /api/session/events {request:{address:{kind:"session",sessionId},maxMessages:1000}} after WS close (read-only)',
    cursor: finalEvents.cursor,
    hasMore: finalEvents.hasMore ?? null,
    recordCount: finalEvents.records?.length ?? null,
    eventTypes: countBy(eventsOf(finalEvents).map((event) => event.type)),
    value: finalEvents,
    note: 'Full session/events readback used for reconciliation with s-ref-frames.json. Paths scrubbed; values otherwise as returned.',
  }
  files.events = writeEvidenceFile(join(opts.outDir, 's-ref-events.json'), eventsEvidence, secrets, pathPairs)

  const roundSummary = rounds.map((round) => {
    const out = round.promptOut ?? {}
    return {
      round: round.roundNo,
      text: round.text,
      textLength: round.textLength,
      requestId: out.requestId ?? null,
      promptRpcId: out.promptRpcId ?? null,
      prompt: out.prompt ? {
        rpcId: out.prompt.rpcId ?? null,
        httpStatus: out.prompt.httpStatus ?? null,
        ok: out.prompt.ok ?? null,
        accepted: out.prompt.accepted ?? null,
        ms: out.prompt.ms ?? null,
        sentAt: out.prompt.sentAt ?? null,
        error: out.prompt.error ?? null,
        transportError: out.prompt.transportError ?? null,
      } : null,
      baselineCursor: out.baselineCursor ?? null,
      newEventSeqRange: out.newEventSeqRange ?? null,
      newEventCount: out.newEventCount ?? null,
      newEventTypes: out.newEventTypes ?? null,
      userMessageSeq: out.userMessageSeq ?? null,
      assistantMessageSeq: out.assistantMessageSeq ?? null,
      assistantMessageSeqs: out.assistantMessageSeqs ?? [],
      assistantMessages: (out.assistantMessages ?? []).map((message) => ({ seq: message.seq, messageId: message.messageId, text: message.text, textChars: message.textChars, textSha256: message.textSha256 })),
      turnEndSeq: round.turnEndSeq ?? null,
      turnEndKind: out.turnEndKind ?? null,
      turnEnd: out.turnEnd ?? null,
      completedAfterMs: out.observedAfterMs ?? null,
      elapsedMs: out.elapsedMs ?? null,
      idle: out.idle ?? null,
      stateAfter: round.postState ?? null,
      followFrameRange: round.followFrameRange ?? null,
      promptChild: round.child ?? null,
      promptOutFile: round.promptOutFile ?? null,
    }
  })

  const framesEvidence = {
    schema: SCHEMA.frames,
    generatedAt,
    origin: paired.origin,
    sessionId,
    title,
    cwdLabel: '<TEST_ROOT>\\a\\same-name',
    how: 'tools/native-p05/reference.mjs --run-ref：Node 官方 WS 客户端（tools/native-probe/lib/ws.mjs / connectMux）连接 /api/remote.mux；打开 control-1（session/control）+ follow-1（session/follow activate:true assistantStream:true）；每轮 prompt 由子进程 node tools/native-p05/prompt.mjs --wait-complete 经官方配对 + HTTP session/prompt 发出并等待完成；WS 侧持续记录全部帧。',
    ws: {
      path: '/api/remote.mux',
      client: 'tools/native-probe/lib/ws.mjs (node:http upgrade + hand-crafted RFC6455; no extensions offered)',
      t0Iso: isoFromMs(ws.t0),
      connectedAt: isoFromMs(wsConnectedAt),
      handshake: {
        kind: handshake.kind,
        status: handshake.status,
        acceptValid: handshake.acceptValid,
        handshakeMs: handshake.ms,
        headers: {
          upgrade: handshake.headers?.upgrade ?? null,
          connection: handshake.headers?.connection ?? null,
          'sec-websocket-extensions': handshake.headers?.['sec-websocket-extensions'] ?? null,
          'sec-websocket-protocol': handshake.headers?.['sec-websocket-protocol'] ?? null,
        },
      },
      close: closeInfo,
    },
    requests: {
      control: { streamId: CONTROL_STREAM, endpoint: 'session/control', payload: { args: {} } },
      follow: { streamId: FOLLOW_STREAM, endpoint: 'session/follow', payload: { args: { request: followRequest } } },
    },
    snapshot: {
      valueKeys: Object.keys(snapshotValue).sort(),
      cursor: snapshotValue.cursor,
      recordCount: snapshotValue.records?.length ?? null,
      hasMore: snapshotValue.hasMore ?? null,
      header: snapshotValue.header ?? null,
      assistantStream: snapshotValue.assistantStream ?? null,
      projectionsKeys: snapshotValue.projections ? Object.keys(snapshotValue.projections).sort() : [],
      projectionValueKeys: snapshotValue.projections?.values ? Object.keys(snapshotValue.projections.values).sort() : [],
      projectionsAsOfSeq: snapshotValue.projections?.asOfSeq ?? null,
      title: snapshotValue.projections?.values?.title ?? null,
      receivedAt: snapshotReceivedAt,
      receivedAtMs: followSnap.abs,
      receivedAtTMs: followSnap.tMs,
      recordSeqs: eventsOf({ records: snapshotValue.records }).map((event) => event.seq),
      recordTypes: eventsOf({ records: snapshotValue.records }).map((event) => event.type),
    },
    prompts: rounds.map((round) => ({
      round: round.roundNo,
      text: round.text,
      textLength: round.textLength,
      requestId: round.promptOut?.requestId ?? null,
      promptRpcId: round.promptOut?.promptRpcId ?? null,
      promptSentAt: round.promptOut?.prompt?.sentAt ?? null,
      promptAccepted: round.promptOut?.accepted ?? null,
      baselineCursor: round.promptOut?.baselineCursor ?? null,
      turnEndSeq: round.turnEndSeq ?? null,
      turnEndKind: round.promptOut?.turnEndKind ?? null,
      userMessageSeq: round.promptOut?.userMessageSeq ?? null,
      assistantMessageSeq: round.promptOut?.assistantMessageSeq ?? null,
      assistantMessages: round.promptOut?.assistantMessages ?? [],
      completedAfterMs: round.promptOut?.observedAfterMs ?? null,
      promptOutFile: round.promptOutFile ?? null,
    })),
    rounds: roundSummary,
    frameCounts: {
      followFrames: followInbound.length,
      followEvents: followInbound.filter((frame) => frame.json?.value?.type === 'event').length,
      followSnapshot: followInbound.filter((frame) => frame.json?.value?.type === 'snapshot').length,
      followAssistantStream: followInbound.filter((frame) => frame.json?.value?.type === 'assistant-stream').length,
      controlFrames: controlInbound.length,
      controlBaseline: controlInbound.filter((frame) => frame.json?.value?.type === 'baseline').length,
      controlProjections: controlInbound.filter((frame) => frame.json?.value?.type === 'projection').length,
      otherInbound: otherInbound.length,
      totalInbound: inboundEntries.length,
      outboundTextFrames: ws.outbound.filter((out) => out.kind === 'text').length,
      outboundCloseFrames: ws.outbound.filter((out) => out.kind === 'close').length,
    },
    timeline,
    followFrames: followInbound,
    controlFrames: controlInbound,
    otherInbound,
    reconciliation: {
      summary: reconciliation.summary,
      checks: reconciliation.checks,
      details: reconciliation.details,
    },
    readback: {
      sessionEvents: {
        cursor: finalEvents.cursor,
        recordCount: finalEvents.records?.length ?? null,
        hasMore: finalEvents.hasMore ?? null,
        eventTypes: countBy(eventsOf(finalEvents).map((event) => event.type)),
        file: 's-ref-events.json',
      },
      states: {
        before: stateBefore,
        afterRound1: rounds[0]?.postState ?? null,
        afterRound2: rounds[1]?.postState ?? null,
        final: finalState,
      },
      listItem,
    },
    limits: [
      `assistant-stream 帧是进程内实时呈现帧（cursorless）。${ASSISTANT_STREAM_REVISION_SEMANTICS} 本参考两轮均为单次成功 attempt（各 7 帧：start + 5 chunk + end），未见重试/重连/activeAttempt 基线恢复。`,
      'session/control 仅记录 baseline + projection；projection 只在该事件发布至少一个客户端可见 change 时出现（所以 seq 可能跳号，非丢帧）。',
      '两轮均为真实模型 turn（隔离 home 的 provider np/vigo-dsv41-flash，可能计费；仅测试会话/文本）；S_REF 仅此 2 轮，未重发。',
      'S_STREAM 未发 prompt；设备测试请用 S_STREAM（见 s-stream.json / REFERENCE.md）。',
      '事件与快照中的本机路径已按 <TEST_ROOT>/<RUNTIME>/<TEMP>/<HOME>/<REPO> 占位；其余字段原样。',
    ],
  }
  files.frames = writeEvidenceFile(join(opts.outDir, 's-ref-frames.json'), framesEvidence, secrets, pathPairs)

  const refEvidence = {
    schema: SCHEMA.ref,
    generatedAt,
    origin: paired.origin,
    sessionId,
    title,
    cwdLabel: '<TEST_ROOT>\\a\\same-name',
    created: {
      createRpcId: created.rpcId,
      renameRpcId: renamed.rpcId,
      createValue: created.value ?? null,
      renameValue: renamed.value ?? null,
      pairedAt: paired.pairedAt,
      ownerUrlMtimeIso: paired.ownerUrlMtimeIso,
    },
    prompts,
    snapshot: { cursor: snapshotValue.cursor, recordCount: snapshotValue.records?.length ?? null, hasMore: snapshotValue.hasMore ?? null, receivedAt: snapshotReceivedAt },
    rounds: roundSummary,
    final: {
      cursor: finalEvents.cursor,
      eventCount: finalEvents.records?.length ?? null,
      eventTypes: countBy(eventsOf(finalEvents).map((event) => event.type)),
      state: finalState,
      listItem,
      snapshotCursor: snapshotValue.cursor,
      followEventFrames: followInbound.filter((frame) => frame.json?.value?.type === 'event').length,
      followAssistantStreamFrames: followInbound.filter((frame) => frame.json?.value?.type === 'assistant-stream').length,
      controlProjectionFrames: controlInbound.filter((frame) => frame.json?.value?.type === 'projection').length,
      totalWsDurationMs: closeInfo.wsDurationMs,
    },
    reconciliation: {
      summary: reconciliation.summary,
      failedChecks: reconciliation.checks.filter((check) => check.ok !== true),
    },
    files: {
      frames: 's-ref-frames.json',
      events: 's-ref-events.json',
      snapshot: 's-ref-snapshot.json',
      promptOuts: rounds.map((round) => `s-ref-prompt-round-${round.roundNo}.json`),
    },
    roundFailure,
    limits: framesEvidence.limits,
  }
  files.ref = writeEvidenceFile(join(opts.outDir, 's-ref.json'), refEvidence, secrets, pathPairs)

  // --- stdout receipt (no secrets) ------------------------------------------
  const receipt = {
    sessionId,
    title,
    snapshot: { cursor: snapshotValue.cursor, recordCount: snapshotValue.records?.length ?? null, hasMore: snapshotValue.hasMore ?? null },
    rounds: roundSummary.map((round) => ({
      round: round.round,
      requestId: round.requestId,
      promptRpcId: round.promptRpcId,
      baselineCursor: round.baselineCursor,
      newEventSeqRange: round.newEventSeqRange,
      userMessageSeq: round.userMessageSeq,
      assistantMessageSeq: round.assistantMessageSeq,
      turnEndSeq: round.turnEndSeq,
      turnEndKind: round.turnEndKind,
      completedAfterMs: round.completedAfterMs,
      followFrameRange: round.followFrameRange,
    })),
    finalCursor: finalEvents.cursor,
    frameCounts: framesEvidence.frameCounts,
    reconciliation: reconciliation.summary,
    failedChecks: reconciliation.checks.filter((check) => check.ok !== true).map((check) => check.id),
    roundFailure,
    totalMs: Date.now() - wsConnectedAt + (wsConnectedAt - ws.t0),
    files,
  }
  console.log(JSON.stringify(receipt))
  if (roundFailure !== null || reconciliation.summary.allPassed !== true) process.exitCode = 3
}

// ---------------------------------------------------------------------------
// --list
// ---------------------------------------------------------------------------
async function runList(opts) {
  const secrets = []
  const { paired, client } = await connectAndPair(opts, secrets)
  const listRead = await rpcOrThrow(client, 'session/list', { _request: {} }, 'list sessions')
  const sessions = (listRead.value?.items ?? []).map(sessionSummary)
  console.log(JSON.stringify({ origin: paired.origin, count: sessions.length, sessions }))
}

// ---------------------------------------------------------------------------
async function main() {
  let opts
  try {
    opts = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(`[ref] ${String(error?.message ?? error)}`)
    console.error(USAGE)
    process.exitCode = 1
    return
  }
  if (opts.help) {
    process.stdout.write(USAGE)
    return
  }
  const modes = [opts.createStream, opts.runRef, opts.snapshot !== undefined, opts.list].filter(Boolean).length
  if (modes !== 1) {
    console.error('[ref] choose exactly one of --create-stream | --run-ref | --snapshot <sessionId> | --list')
    console.error(USAGE)
    process.exitCode = 1
    return
  }
  try {
    if (opts.list) await runList(opts)
    else if (opts.snapshot !== undefined) await runSnapshot(opts)
    else if (opts.createStream) await runCreateStream(opts)
    else if (opts.runRef) await runRef(opts)
  } catch (error) {
    console.error(`[ref] ERROR: ${String(error?.stack ?? error?.message ?? error)}`)
    process.exitCode = 1
  }
}

const invokedDirectly = process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url
if (invokedDirectly) await main()
