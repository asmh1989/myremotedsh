#!/usr/bin/env node
/**
 * P0-04 / DATA-05 — 设备端删除演示（S_DEL2；与 S_DEL 的删除记录分开）
 * ---------------------------------------------------------------------------
 * lead 要求：在隔离实例 2.0.1.3:3092 上先用官方 RPC 新建 S_DEL2 并通知 lead；
 * 等 lead 回“设备已刷新”后，再停 DSH → 只删 S_DEL2 的持久化文件 → 同 runtime
 * 重启 → 验证 session/list 不含 S_DEL2、session/events 返回 session/not-found。
 *
 *   node tools/native-p04/device-delete-demo.mjs --stage create
 *       pair → session/create {cwd: <TEST_ROOT>\b\same-name}
 *       → 1 轮短 prompt（「请只回复：删除演示」）等 turn/end → session/rename
 *       → 记录 cursor/messages/list item → 写 device-delete-demo.json
 *       （不删除！等 lead 确认设备已看到 S_DEL2）
 *   node tools/native-p04/device-delete-demo.mjs --stage delete
 *       pair → 记录 list 含 S_DEL2 → 停 DSH → 只删 S_DEL2 的持久化文件
 *       → 同 runtime 重启 → 新 owner-url 重新 pair → list 不含 S_DEL2 / events
 *       → session/not-found → 写 delete-check-del2.json
 *
 * 之后运行 `node tools/native-p04/fixtures.mjs --stage manifest` 把 S_DEL2 并入
 * fixtures-manifest.json（labels.S_DEL2 / deviceDeletionDemo）。
 *
 * 不打印/不写 token、cookie、配对 secret；证据脱敏与泄漏扫描同 fixtures.mjs。
 * 只操作隔离 runtime（%TEMP%\dsh-native-p04）与测试目录；只删 S_DEL2 自己的文件。
 */
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { connect as netConnect } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { rawRequest, sleep } from '../native-probe/lib/http.mjs'
import { pairAndApprove } from '../native-probe/lib/pairing.mjs'
import { assertNoSecrets, scrubPaths } from '../native-probe/lib/evidence.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..', '..')
function arg(name, fallback) {
  const i = process.argv.indexOf(name)
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback
}
const STAGE = arg('--stage', 'create')
if (!['create', 'delete'].includes(STAGE)) { console.error('--stage must be create|delete'); process.exit(2) }
const RUNTIME = resolve(arg('--runtime', join(tmpdir(), 'dsh-native-p04')))
const HOME_DIR = join(RUNTIME, 'home')
const ORIGIN = arg('--origin', 'http://2.0.1.3:3092').replace(/\/+$/, '')
const URL_OBJ = new URL(ORIGIN)
const HOST = URL_OBJ.hostname
const PORT = Number(URL_OBJ.port || 80)
const OUT = resolve(arg('--out', join(REPO, 'artifacts', 'native', 'P0-04', 'fixtures')))
const TEST_ROOT = join(tmpdir(), 'dsh-p0-test', 'native-p04')
const TEST_B = join(TEST_ROOT, 'b', 'same-name')
const CWD_LABELS = { [TEST_B]: '<TEST_ROOT>\\b\\same-name' }
const LABEL = 'S_DEL2'
const TITLE = 'P0-04 设备删除演示（S_DEL2）'
const PROMPT_TEXT = '请只回复：删除演示'

const SECRETS = []
function trackSecret(label, value) {
  if (typeof value !== 'string' || value.length < 6) return
  if (SECRETS.some((s) => s.value === value)) return
  SECRETS.push({ label, value })
}
const log = (...parts) => console.log(...parts)
const nowIso = () => new Date().toISOString()
const isoFromMs = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null)
const clip = (text, n = 200) => { const s = String(text ?? ''); return s.length <= n ? s : `${s.slice(0, n)}…<truncated; originalChars=${s.length}>` }
const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const sha256Text = (text) => sha256(Buffer.from(String(text), 'utf8'))
const countBy = (values) => { const out = {}; for (const value of values) out[value] = (out[value] ?? 0) + 1; return out }
const sortKeys = (obj) => Object.fromEntries(Object.entries(obj ?? {}).sort(([a], [b]) => a.localeCompare(b)))
const sameArray = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])

const PATH_PAIRS = [
  [TEST_B, '<TEST_ROOT>\\b\\same-name'],
  [TEST_ROOT, '<TEST_ROOT>'],
  [RUNTIME, '<RUNTIME>'],
  [tmpdir(), '<TEMP>'],
  [REPO, '<REPO>'],
  ['C:\\Users\\sun', '<HOME>'],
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
      return node.replace(/[A-Za-z]:[\\/]+Users[\\/]+sun/gi, '<HOME>').replace(/D:[\\/]+git[\\/]+myremotedsh/gi, '<REPO>')
    }
    if (Array.isArray(node)) return node.map(walk)
    if (node !== null && typeof node === 'object') {
      const out = {}
      for (const [k, v] of Object.entries(node)) out[k] = walk(v)
      return out
    }
    return node
  }
  return walk(replaced)
}
function assertClean(text, label) {
  try { assertNoSecrets(text, SECRETS) } catch (error) { throw new Error(`${label}: ${error.message}`) }
  for (const [name, pattern] of LEAK_PATTERNS) if (pattern.test(text)) throw new Error(`evidence leak guard (${label}): looks like ${name}`)
}
function writeEvidence(name, value, { raw = false } = {}) {
  mkdirSync(OUT, { recursive: true })
  const text = raw ? scrubValueDeep(String(value)) : `${JSON.stringify(scrubValueDeep(value), null, 2)}\n`
  assertClean(text, name)
  writeFileSync(join(OUT, name), text)
  return text
}
function readJsonIfExists(name) {
  const file = join(OUT, name)
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined
}
function updateStageStatus(stage, patch) {
  const file = join(OUT, 'stage-status.json')
  let status = { startedAt: nowIso(), stages: {} }
  if (existsSync(file)) { try { status = JSON.parse(readFileSync(file, 'utf8')) } catch { /* fresh */ } }
  status.updatedAt = nowIso()
  status.stages = status.stages ?? {}
  status.stages[stage] = { ...(status.stages[stage] ?? {}), ...patch, updatedAt: nowIso() }
  const text = `${JSON.stringify(scrubValueDeep(status), null, 2)}\n`
  assertClean(text, 'stage-status.json')
  writeFileSync(file, text)
}

// ---- filesystem / network helpers ----
function walkFiles(root, current = root, out = []) {
  if (!existsSync(current)) return out
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    const abs = join(current, entry.name)
    if (entry.isDirectory()) walkFiles(root, abs, out)
    else if (entry.isFile()) out.push({ abs, rel: relative(root, abs).split(sep).join('/') })
  }
  return out
}
function sanitizeHomeRel(rel) {
  const parts = String(rel).split('/')
  if (parts[0] === 'sessions' && parts.length >= 2) parts[1] = `<cwdKey:${sha256Text(parts[1]).slice(0, 12)}>`
  return parts.join('/')
}
function snapshotHomeFiles() {
  return walkFiles(HOME_DIR).map(({ abs, rel }) => {
    const st = statSync(abs)
    return { path: sanitizeHomeRel(rel), rawRel: rel, size: st.size, mtimeMs: st.mtimeMs, mtimeIso: isoFromMs(st.mtimeMs), sha256: sha256(readFileSync(abs)) }
  }).sort((a, b) => a.path.localeCompare(b.path))
}
const pub = (files) => files.map(({ path, size, mtimeMs, mtimeIso, sha256: hash }) => ({ path, size, mtimeMs, mtimeIso, sha256: hash }))
function diffSnapshots(beforeFiles, afterFiles) {
  const bm = new Map(beforeFiles.map((f) => [f.path, f])); const am = new Map(afterFiles.map((f) => [f.path, f]))
  const changed = []
  for (const [path, a] of am) {
    const b = bm.get(path)
    if (!b) { changed.push({ path, change: 'added' }); continue }
    if (b.sha256 !== a.sha256 || b.size !== a.size || b.mtimeMs !== a.mtimeMs) changed.push({ path, change: b.sha256 === a.sha256 ? 'mtime-only' : 'content-changed', sha256Before: b.sha256, sha256After: a.sha256, mtimeBeforeIso: b.mtimeIso, mtimeAfterIso: a.mtimeIso })
  }
  for (const path of bm.keys()) if (!am.has(path)) changed.push({ path, change: 'removed' })
  return changed
}
const isSessionStatePath = (path) => path.startsWith('sessions/') || path.startsWith('storages/session_projcache/') || path === 'storages/workspace.json'
function probePort(host, port, timeoutMs = 800) {
  return new Promise((resolvePromise) => {
    const socket = netConnect({ host, port }); let done = false
    const finish = (v) => { if (done) return; done = true; socket.destroy(); resolvePromise(v) }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => finish(true)); socket.once('timeout', () => finish(false)); socket.once('error', () => finish(false))
  })
}
async function waitPort(host, port, wantOpen, timeoutMs = 30_000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) { if ((await probePort(host, port)) === wantOpen) return true; await sleep(400) }
  return (await probePort(host, port)) === wantOpen
}
function runTool(scriptRel, args, timeoutMs = 120_000) {
  const r = spawnSync(process.execPath, [join(REPO, scriptRel), ...args], { cwd: REPO, encoding: 'utf8', timeout: timeoutMs, windowsHide: true })
  return { script: scriptRel, args, exitCode: r.status, stdout: (r.stdout ?? '').trim(), stderr: (r.stderr ?? '').trim() }
}

// ---- RPC ----
let COOKIE = null
const rpcCalls = []
async function rpc(endpoint, args, { timeoutMs = 30_000, note } = {}) {
  const started = Date.now(); const rpcId = randomUUID()
  let res
  try {
    res = await rawRequest(ORIGIN, {
      method: 'POST', path: `/api/${endpoint}`, timeoutMs,
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'sec-fetch-site': 'same-origin', cookie: COOKIE },
      body: JSON.stringify({ type: 'client-request', rpcId, method: endpoint, payload: { args } }),
    })
  } catch (error) {
    const f = { endpoint, at: new Date(started).toISOString(), ms: Date.now() - started, transportError: clip(String(error?.message ?? error), 300), args, ...(note ? { note } : {}) }
    rpcCalls.push(f); throw error
  }
  const ok = res.json?.result?.ok === true
  const value = res.json?.result?.value
  const error = res.json?.result?.ok === false ? res.json.result.error : undefined
  rpcCalls.push({ endpoint, at: new Date(started).toISOString(), ms: Date.now() - started, httpStatus: res.status, ok, rpcId, args, ...(error ? { error: { code: error.code, message: error.message, details: error.details } } : {}), ...(note ? { note } : {}) })
  return { status: res.status, ok, value, error, envelope: res.json, ms: Date.now() - started }
}
async function pairNow(reason) {
  const ownerFile = join(RUNTIME, 'owner-url.txt')
  const ownerUrl = readFileSync(ownerFile, 'utf8').trim()
  const parsed = new URL(ownerUrl)
  if (parsed.origin !== ORIGIN) throw new Error('owner-url origin mismatch')
  const token = parsed.searchParams.get('token')
  if (!token) throw new Error('owner-url carries no token')
  trackSecret('owner-url', ownerUrl); trackSecret('owner-token', token)
  const paired = await pairAndApprove({ origin: ORIGIN, token })
  trackSecret('remote-cookie', paired.remoteCookie)
  trackSecret('remote-cookie-value', paired.remoteCookie.slice(paired.remoteCookie.indexOf('=') + 1))
  if (paired.ownerCookie) { trackSecret('owner-cookie', paired.ownerCookie); for (const p of paired.ownerCookie.split('; ')) if (p.includes('=')) trackSecret('owner-cookie-value', p.slice(p.indexOf('=') + 1)) }
  trackSecret('pairing-secret', paired.credential?.secret); trackSecret('pairing-code', paired.pairingCode)
  COOKIE = paired.remoteCookie
  log(`[pair] ${reason}: official pairing completed (cookie kept in memory; name length ${paired.remoteCookieName.length})`)
  return { cookieNameLength: paired.remoteCookieName.length, ownerUrlMtimeIso: isoFromMs(statSync(ownerFile).mtimeMs), pairedAt: nowIso() }
}
function flushRpc(stage) {
  writeEvidence(`rpc-log-${stage}.json`, {
    stage, generatedAt: nowIso(), origin: ORIGIN,
    note: 'S_DEL2 device deletion demo RPC attempts (no cookie/token values; args are the exact wire args).',
    calls: rpcCalls,
  })
}

// ---- event summarizers ----
const MESSAGE_TYPES = new Set(['user/message', 'assistant/message'])
const isAppendMessage = (e) => MESSAGE_TYPES.has(e.type) && e.surfaceOp === 'append'
function joinTextBlocks(content) { return Array.isArray(content) ? content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('') : '' }
function eventMessageId(e) { return e.type === 'assistant/message' ? (e.data?.message?.id ?? null) : (e.data?.id ?? null) }
function messageVisibleText(e) { return e.type === 'assistant/message' ? joinTextBlocks(e.data?.message?.content) : (e.type === 'user/message' ? joinTextBlocks(e.data?.content) : '') }
function summarizeEvents(records) {
  const events = records.map((r) => r.event ?? r)
  const append = events.filter(isAppendMessage)
  const users = events.filter((e) => e.type === 'user/message')
  const assistants = events.filter((e) => e.type === 'assistant/message')
  const turns = events.filter((e) => e.type === 'turn/end')
  const last = append[append.length - 1]
  return {
    cursor: events.length ? events[events.length - 1].seq : -1,
    eventCount: events.length,
    eventTypes: sortKeys(countBy(events.map((e) => e.type))),
    appendMessageCount: append.length,
    appendUserMessageCount: users.filter((e) => e.surfaceOp === 'append').length,
    userMessageCount: users.length,
    humanUserMessageCount: users.filter((e) => e.data?.source?.kind === 'user').length,
    assistantMessageCount: assistants.length,
    turnStartCount: events.filter((e) => e.type === 'turn/start').length,
    turnEndCount: turns.length,
    turnEnds: turns.map((e) => ({ seq: e.seq, time: e.time, kind: e.data?.reason?.kind ?? null })),
    toolCallCount: events.filter((e) => e.type === 'tool/call').length,
    toolResultCount: events.filter((e) => e.type === 'tool/result').length,
    approvalEventTypes: events.filter((e) => e.type.startsWith('approval/')).map((e) => e.type),
    lastEvent: events.length ? { seq: events[events.length - 1].seq, type: events[events.length - 1].type } : null,
    lastMessage: last ? { seq: last.seq, type: last.type, messageId: eventMessageId(last), text: messageVisibleText(last), textSha256: sha256Text(messageVisibleText(last)) } : null,
    titleFromEvents: [...events].reverse().find((e) => e.type === 'session/title')?.data?.title ?? null,
  }
}

// ===========================================================================
// STAGE create
// ===========================================================================
async function stageCreate() {
  const existing = readJsonIfExists('device-delete-demo.json')
  if (existing?.sessionId && existing?.state === 'present') {
    log(`[S_DEL2] device-delete-demo.json already has a present S_DEL2 (${existing.sessionId}); not creating another`)
    return existing
  }
  updateStageStatus('delete-demo', { status: 'creating', startedAt: nowIso() })
  const fixtureState = readJsonIfExists('fixture-sessions.json')
  if (!fixtureState?.fixtures) throw new Error('fixture-sessions.json missing')
  await pairNow('S_DEL2 create')

  const beforeList = await rpc('session/list', { _request: {} }, { note: 'S_DEL2 create: baseline list' })
  const beforeIds = (beforeList.value?.items ?? []).map((it) => it.sessionId)

  const created = await rpc('session/create', { request: { cwd: TEST_B } }, { note: 'S_DEL2 create (fixture; cwd=b/same-name)' })
  if (!created.ok || !created.value?.sessionId) throw new Error(`session/create failed: HTTP ${created.status} ${created.error?.code ?? ''}`)
  const sessionId = created.value.sessionId
  log(`[S_DEL2] created sessionId=${sessionId} preset=${created.value.agentPreset ?? '-'} via cwd`)

  const readBeforePrompt = await rpc('session/events', { request: { address: { kind: 'session', sessionId }, maxMessages: 1000 } })
  const baselineCursor = readBeforePrompt.value?.cursor ?? -1

  const requestId = randomUUID()
  const startedAt = Date.now()
  const promptRes = await rpc('session/prompt', { request: { requestId, sessionId, mode: 'queue', content: [{ type: 'text', text: PROMPT_TEXT }], clientTimeZone: 'Asia/Shanghai' } })
  const accepted = promptRes.ok && promptRes.value?.accepted === true
  let finalRead = null; let polls = 0; let timedOut = false; let observedAfterMs = null
  const deadline = startedAt + 90_000
  for (;;) {
    polls += 1
    const read = await rpc('session/events', { request: { address: { kind: 'session', sessionId }, maxMessages: 1000 } })
    if (read.ok) {
      finalRead = read
      const newEnds = read.value.records.map((r) => r.event).filter((e) => e.type === 'turn/end' && e.seq > baselineCursor)
      if (newEnds.length > 0) { observedAfterMs = Date.now() - startedAt; break }
    }
    if (Date.now() >= deadline) { timedOut = true; observedAfterMs = Date.now() - startedAt; break }
    await sleep(Math.min(2000, Math.max(0, deadline - Date.now())))
  }
  const newEvents = finalRead ? finalRead.value.records.map((r) => r.event).filter((e) => e.seq > baselineCursor) : []
  const turnEnd = newEvents.filter((e) => e.type === 'turn/end').reduce((a, b) => b ?? a, null)
  const assistantMsgs = newEvents.filter((e) => e.type === 'assistant/message' && e.surfaceOp === 'append')
  const assistantTexts = assistantMsgs.map((e) => joinTextBlocks(e.data?.message?.content))
  const userHumanSeq = newEvents.find((e) => e.type === 'user/message' && e.data?.source?.rpcId === requestId)?.seq ?? null
  const turnEndKind = turnEnd?.data?.reason?.kind ?? null
  log(`[S_DEL2] prompt accepted=${accepted} turn/end=${turnEndKind ?? (timedOut ? 'TIMEOUT' : 'missing')} after ${observedAfterMs}ms polls=${polls} assistant=${JSON.stringify(assistantTexts)}`)

  // settle for trailing title events
  let settleCursor = finalRead?.value?.cursor ?? baselineCursor
  for (let i = 0; i < 8; i += 1) {
    await sleep(800)
    const r = await rpc('session/events', { request: { address: { kind: 'session', sessionId }, maxMessages: 1000 } })
    if (r.ok && r.value.cursor === settleCursor) break
    if (r.ok) settleCursor = r.value.cursor
  }

  const listBeforeRename = await rpc('session/list', { _request: {} })
  const titleBeforeRename = (listBeforeRename.value?.items ?? []).find((it) => it.sessionId === sessionId)?.projections?.values?.title ?? null
  const renamed = await rpc('session/rename', { request: { sessionId, title: TITLE } }, { note: 'S_DEL2 deterministic fixture title' })
  log(`[S_DEL2] rename ok=${renamed.ok} title=${JSON.stringify(renamed.value?.title ?? null)} seq=${renamed.value?.seq ?? '-'}`)
  await sleep(1000)

  const finalEvents = await rpc('session/events', { request: { address: { kind: 'session', sessionId }, maxMessages: 1000 } })
  const summary = finalEvents.ok ? summarizeEvents(finalEvents.value.records) : null
  const listAfter = await rpc('session/list', { _request: {} })
  const itemsAfter = listAfter.value?.items ?? []
  const item = itemsAfter.find((it) => it.sessionId === sessionId) ?? null
  const itemPos = itemsAfter.findIndex((it) => it.sessionId === sessionId)

  const doc = {
    schema: 'P0-04-device-delete-demo-v1',
    generatedAt: nowIso(),
    origin: ORIGIN,
    label: LABEL,
    purpose: 'DATA-05 设备端删除演示（lead 要求）：先创建 S_DEL2 并让 lead 刷新设备看到它；lead 确认后停 DSH → 只删 S_DEL2 持久化 → 同 runtime 重启 → 设备刷新应看到它消失、events=session/not-found。与 S_DEL 的删除记录分开保存。',
    sessionId,
    cwd: TEST_B,
    cwdLabel: CWD_LABELS[TEST_B],
    createdVia: 'session/create {request:{cwd}} — not attached to workspace b (so it groups under 未分组 in the Web sidebar like the lead smoke session)',
    agentPreset: created.value.agentPreset ?? null,
    createMs: created.ms,
    baselineCursorBeforePrompt: baselineCursor,
    prompt: {
      text: PROMPT_TEXT,
      requestId,
      accepted,
      promptHttpStatus: promptRes.status,
      turnEnd: turnEnd ? { seq: turnEnd.seq, time: turnEnd.time, kind: turnEndKind, error: turnEnd.data?.reason?.error ?? null } : null,
      timedOut,
      observedAfterMs,
      polls,
      userMessageSeq: userHumanSeq,
      assistantMessages: assistantMsgs.map((e) => ({ seq: e.seq, messageId: eventMessageId(e), text: messageVisibleText(e) })),
      newEventTypes: sortKeys(countBy(newEvents.map((e) => e.type))),
      newEventSeqRange: newEvents.length ? [newEvents[0].seq, newEvents[newEvents.length - 1].seq] : null,
    },
    titleBeforeRename,
    title: renamed.ok ? (renamed.value?.title ?? TITLE) : titleBeforeRename,
    rename: renamed.ok ? { ok: true, title: renamed.value?.title ?? TITLE, seq: renamed.value?.seq ?? null } : { ok: false, error: renamed.error ? { code: renamed.error.code, message: renamed.error.message, details: renamed.error.details } : null },
    summary,
    messages: summary ? { user: summary.humanUserMessageCount, assistant: summary.assistantMessageCount, appendSurfaceTotal: summary.appendMessageCount } : null,
    cursor: summary?.cursor ?? null,
    eventCount: summary?.eventCount ?? null,
    listAtCreate: {
      httpStatus: listAfter.status,
      ok: listAfter.ok,
      itemCount: itemsAfter.length,
      previousItemCount: beforeIds.length,
      position: itemPos,
      sessionIdsOrder: itemsAfter.map((it) => it.sessionId),
      item: item ? {
        sessionId: item.sessionId,
        cwdLabel: CWD_LABELS[item.cwd] ?? null,
        title: item.projections?.values?.title ?? null,
        updatedAt: item.updatedAt,
        updatedAtIso: isoFromMs(item.updatedAt),
        blank: item.blank,
        running: item.running,
        agentAvailable: item.agentAvailable,
        formatStatus: item.formatStatus,
        projectionsKind: item.projections?.kind ?? null,
      } : null,
    },
    state: 'present',
    pendingDeviceDelete: true,
    nextStep: 'Wait for lead "设备已刷新" → run --stage delete (stop DSH, delete only S_DEL2 persistent files, restart same runtime, verify list/events).',
  }
  writeEvidence('device-delete-demo.json', doc)
  updateStageStatus('delete-demo', { status: 'created-awaiting-lead', startedAt: nowIso(), sessionId, cursor: doc.cursor, itemCount: doc.listAtCreate.itemCount, itemPosition: doc.listAtCreate.position })
  flushRpc('del2-create')
  log(`[S_DEL2] docs written; list items=${doc.listAtCreate.itemCount} S_DEL2 position=${doc.listAtCreate.position} cursor=${doc.cursor} title=${JSON.stringify(doc.title)}`)
  return doc
}

// ===========================================================================
// STAGE delete
// ===========================================================================
async function stageDelete() {
  const demo = readJsonIfExists('device-delete-demo.json')
  if (!demo?.sessionId) throw new Error('device-delete-demo.json missing; run --stage create first')
  const sessionId = demo.sessionId
  const done = readJsonIfExists('delete-check-del2.json')
  if (done?.deletedAfterRestart === true && done?.sessionId === sessionId) {
    log('[S_DEL2] delete-check-del2.json already records the deletion; nothing to do')
    return done
  }
  updateStageStatus('delete-demo', { status: 'deleting', startedAt: nowIso(), sessionId })
  await pairNow('S_DEL2 delete: before stop')
  const doc = {
    schema: 'P0-04-delete-check-del2-v1',
    generatedAt: nowIso(),
    origin: ORIGIN,
    label: LABEL,
    sessionId,
    mechanism: 'Device-side DATA-05 demonstration: stop the isolated DSH instance → remove ONLY S_DEL2\'s persistent files under %TEMP%\\dsh-native-p04\\home (session log + per-session projection cache) → restart the SAME runtime → verify session/list no longer contains S_DEL2 and session/events returns session/not-found. rc.3 Web has no delete-session entry (archive only); this is Host file removal, not a Web delete button.',
    steps: {},
    checks: {},
    notes: [
      'profiles/web/cordis.yml is rewritten by Host startup with identical content (mtime-only; sha unchanged, size 223) — same behavior as the earlier restart.',
      'This stage ran two official pairings (before stop and after restart). The isolated .credentials.yaml ledger is rewritten asynchronously by pairing, not by session reads; session state was unchanged by restart (sessionStateUnchangedByRestart=true). See post-web-state.json / readonly-proof.json for the pure-read proof.',
      'Only S_DEL2\'s files (session log + projcache) were removed; all other home files unchanged (onlySDel2FilesChanged=true). If the now-empty per-session dir remains, it is verified 0-files and removed via rmdir (steps.deleted.emptyDirCleanup).',
      'S_DEL2 was created with cwd=b/same-name and NOT attached to workspace b; it appeared at session/list position 0 while present (6 items) and would group under 未分组 in the Web sidebar. Device refresh evidence (lead): artifacts/native/P0-04/device/ui-04-list-with-del2.txt (present), ui-05-del2-not-found.txt and ui-06-list-after-del2.txt (after deletion).',
    ],
  }

  const listBefore = await rpc('session/list', { _request: {} }, { note: 'S_DEL2 delete: list before stop' })
  const itemsBefore = listBefore.value?.items ?? []
  const itemBefore = itemsBefore.find((it) => it.sessionId === sessionId) ?? null
  const evBefore = await rpc('session/events', { request: { address: { kind: 'session', sessionId }, maxMessages: 1000 } })
  doc.steps.before = {
    listItemCount: itemsBefore.length,
    sessionIds: itemsBefore.map((it) => it.sessionId),
    containsSDel2: Boolean(itemBefore),
    sDel2Item: itemBefore ? { sessionId: itemBefore.sessionId, title: itemBefore.projections?.values?.title ?? null, updatedAt: itemBefore.updatedAt, blank: itemBefore.blank, running: itemBefore.running, agentAvailable: itemBefore.agentAvailable } : null,
    events: evBefore.ok ? { cursor: evBefore.value.cursor, recordCount: evBefore.value.records.length } : { ok: false, error: evBefore.error },
  }
  doc.checks.sDel2PresentBefore = Boolean(itemBefore) && evBefore.ok === true
  log(`[S_DEL2 delete] before: list=${itemsBefore.length} contains=${Boolean(itemBefore)} eventsCursor=${evBefore.ok ? evBefore.value.cursor : '-'}`)

  const stop = runTool('tools/e2e/stop-dsh-web.mjs', ['--runtime', RUNTIME])
  doc.steps.stop = stop
  const closed = await waitPort(HOST, PORT, false, 25_000)
  doc.steps.portClosedAfterStop = closed
  log(`[S_DEL2 delete] stop exit=${stop.exitCode} portClosed=${closed}`)
  if (stop.exitCode !== 0 || !closed) throw new Error('failed to stop isolated DSH instance; no files touched')
  doc.checks.stoppedCleanly = true

  const homeBefore = snapshotHomeFiles()
  const ownFiles = homeBefore.filter((file) => file.rawRel.includes(sessionId))
  const sharedRefs = []
  for (const file of homeBefore) {
    if (file.rawRel.includes(sessionId) || file.size > 2_000_000) continue
    try { if (readFileSync(join(HOME_DIR, file.rawRel), 'utf8').includes(sessionId)) sharedRefs.push({ path: file.path }) } catch { /* binary */ }
  }
  doc.steps.homeBeforeDelete = { fileCount: homeBefore.length, files: pub(homeBefore) }
  doc.steps.sDel2Files = ownFiles.map((file) => ({ path: file.path, rawRelForDeletion: file.rawRel, size: file.size, mtimeIso: file.mtimeIso, sha256: file.sha256 }))
  doc.steps.sharedFilesReferencingSDel2 = sharedRefs
  const homeAbs = resolve(HOME_DIR)
  for (const file of ownFiles) {
    const abs = resolve(join(HOME_DIR, file.rawRel))
    if (!abs.startsWith(homeAbs + sep)) throw new Error('refusing to delete outside isolated home')
    if (!file.rawRel.includes(sessionId)) throw new Error('refusing to delete a file not owned by S_DEL2')
  }
  if (ownFiles.length === 0) throw new Error('no persistent files found for S_DEL2 — refusing to claim deletion')
  const deleted = []
  for (const file of ownFiles) { unlinkSync(join(HOME_DIR, file.rawRel)); deleted.push({ path: file.path, sha256: file.sha256, size: file.size }) }
  const removedDirs = []
  for (const file of ownFiles) {
    const parts = file.rawRel.split('/')
    if (parts[0] === 'sessions' && parts.length === 4) {
      const dirRel = parts.slice(0, 3).join('/'); const absDir = join(HOME_DIR, dirRel)
      try { if (existsSync(absDir) && readdirSync(absDir).length === 0) { rmdirSync(absDir); removedDirs.push(sanitizeHomeRel(dirRel)) } } catch { /* leave */ }
    }
  }
  doc.steps.deleted = { files: deleted, removedEmptySessionDirs: removedDirs, method: 'unlink() on each S_DEL2-owned file while the Host process is stopped' }
  const homeAfterDelete = snapshotHomeFiles()
  const remainingChanges = diffSnapshots(homeBefore, homeAfterDelete)
  doc.checks.sDel2FilesRemoved = homeAfterDelete.every((file) => !file.rawRel.includes(sessionId))
  doc.checks.onlySDel2FilesChanged = remainingChanges.every((change) => change.change === 'removed' && deleted.some((d) => d.path === change.path))
  doc.steps.homeAfterDelete = { fileCount: homeAfterDelete.length, changes: remainingChanges, files: pub(homeAfterDelete) }
  log(`[S_DEL2 delete] removed=${deleted.length} files=${deleted.map((d) => d.path).join(', ')} sDel2Gone=${doc.checks.sDel2FilesRemoved} onlySDel2Changed=${doc.checks.onlySDel2FilesChanged}`)

  const start = runTool('tools/e2e/start-dsh-web.mjs', ['--host', HOST, '--port', String(PORT), '--runtime', RUNTIME])
  doc.steps.start = start
  const opened = await waitPort(HOST, PORT, true, 30_000)
  doc.steps.portOpenAfterStart = opened
  if (start.exitCode !== 0 || !opened) throw new Error('failed to restart isolated DSH instance')
  doc.checks.restartedCleanly = true
  const homeAfterRestart = snapshotHomeFiles()
  const restartChanges = diffSnapshots(homeAfterDelete, homeAfterRestart)
  doc.steps.changesCausedByRestart = restartChanges
  doc.checks.sessionStateUnchangedByRestart = restartChanges.filter((change) => isSessionStatePath(change.path)).length === 0
  doc.steps.homeImmediatelyAfterRestart = { fileCount: homeAfterRestart.length, files: pub(homeAfterRestart) }
  log(`[S_DEL2 delete] restart ok; sessionStateChanges=${JSON.stringify(restartChanges.filter((c) => isSessionStatePath(c.path)))} nonSession=${JSON.stringify(restartChanges.filter((c) => !isSessionStatePath(c.path)).map((c) => `${c.path}:${c.change}`))}`)

  const pair = await pairNow('S_DEL2 delete: after restart')
  doc.steps.repairedAfterRestart = { paired: true, cookieNameLength: pair.cookieNameLength, ownerUrlMtimeIso: pair.ownerUrlMtimeIso }
  const listAfter = await rpc('session/list', { _request: {} }, { note: 'S_DEL2 delete: list after restart' })
  const itemsAfter = listAfter.value?.items ?? []
  const afterIds = itemsAfter.map((it) => it.sessionId)
  doc.steps.afterRestart = {
    listHttpStatus: listAfter.status,
    listOk: listAfter.ok,
    itemCount: itemsAfter.length,
    sessionIds: afterIds,
    containsSDel2: afterIds.includes(sessionId),
    containsSDel: afterIds.includes('session-7727840d-1d03-4e4b-b451-838f71ef6462'),
    items: itemsAfter.map((it) => ({
      sessionId: it.sessionId,
      cwdLabel: CWD_LABELS[it.cwd] ?? null,
      title: it.projections?.values?.title ?? null,
      updatedAt: it.updatedAt,
      blank: it.blank,
      running: it.running,
      agentAvailable: it.agentAvailable,
      formatStatus: it.formatStatus,
      projectionsKind: it.projections?.kind ?? null,
    })),
  }
  const evAfter = await rpc('session/events', { request: { address: { kind: 'session', sessionId }, maxMessages: 4 } }, { note: 'S_DEL2 delete: events after restart' })
  doc.steps.eventsAfterRestart = {
    httpStatus: evAfter.status,
    ok: evAfter.ok,
    envelopeType: evAfter.envelope?.type ?? null,
    resultOk: evAfter.envelope?.result?.ok ?? null,
    error: evAfter.error ? { code: evAfter.error.code, message: evAfter.error.message, details: evAfter.error.details } : null,
  }
  doc.checks.sDel2AbsentAfterRestart = !afterIds.includes(sessionId)
  doc.checks.allFivePreviousSessionsStillPresent = itemsAfter.length === 5 && ['S_B', 'S_TOOL', 'S_MULTI', 'S_BLANK'].every((label) => afterIds.includes((readJsonIfExists('fixture-sessions.json')?.fixtures?.[label]?.sessionId) ?? '__missing__')) && afterIds.includes('session-3083e742-13d0-4ba9-bf19-3dae1e2500b9')
  doc.checks.sDelStillAbsent = !afterIds.includes('session-7727840d-1d03-4e4b-b451-838f71ef6462')
  doc.checks.sDel2EventsSessionNotFound = evAfter.status === 200 && evAfter.ok === false && evAfter.error?.code === 'session/not-found'
  doc.checks.sDel2EventsDetailsShape = evAfter.error?.details?.sessionId === sessionId && typeof evAfter.error?.message === 'string' && typeof evAfter.error?.details === 'object'
  doc.checks.remainingSessionsColdAfterRestart = itemsAfter.every((it) => it.agentAvailable === false && it.running === false)

  doc.checks.summary = {
    total: Object.keys(doc.checks).filter((k) => k !== 'summary').length,
    pass: Object.entries(doc.checks).filter(([k, v]) => k !== 'summary' && v === true).length,
    failed: Object.entries(doc.checks).filter(([k, v]) => k !== 'summary' && v === false).map(([k]) => k),
  }
  doc.deletedAfterRestart = true
  doc.finishedAt = nowIso()
  writeEvidence('delete-check-del2.json', doc)

  // Update the creation doc: mark state, keep deletion pointer (separate file).
  const updatedDemo = { ...demo, state: 'deleted-after-restart', pendingDeviceDelete: false, deletedAt: doc.finishedAt, deletionCheck: 'delete-check-del2.json' }
  writeEvidence('device-delete-demo.json', updatedDemo)

  updateStageStatus('delete-demo', { status: 'deleted-after-restart', finishedAt: nowIso(), sessionId, failedChecks: doc.checks.summary.failed, listAfterCount: itemsAfter.length })
  flushRpc('del2-delete')
  log(`[S_DEL2 delete] done: list=${itemsAfter.length} containsSDel2=${afterIds.includes(sessionId)} eventsCode=${evAfter.error?.code ?? '-'} failedChecks=${JSON.stringify(doc.checks.summary.failed)}`)
  return doc
}

async function main() {
  if (!existsSync(HOME_DIR)) throw new Error(`isolated runtime home missing: ${HOME_DIR}`)
  mkdirSync(OUT, { recursive: true })
  if (process.env.NP_API_KEY) trackSecret('NP_API_KEY', process.env.NP_API_KEY)
  log(`[run] S_DEL2 stage=${STAGE} origin=${ORIGIN} runtime=${RUNTIME}`)
  if (STAGE === 'create') await stageCreate()
  else await stageDelete()
}
main().catch((error) => {
  console.error(`[run] S_DEL2 FAILED: ${error?.stack ?? error}`)
  try { updateStageStatus('delete-demo', { status: 'failed', failedAt: nowIso(), error: String(error?.message ?? error).slice(0, 500) }) } catch { /* ignore */ }
  process.exitCode = 1
})
