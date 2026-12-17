#!/usr/bin/env node
/**
 * P0-04 — post-Web `session/end-seed` investigation + current-state snapshot.
 *
 * After the 22:25 host-truth snapshot, the official Web UI (p04-web's capture run)
 * opened/restored three cold sessions (S_MULTI, S_TOOL, S_BLANK). The official
 * Host appended one `session/end-seed` event (data: {}) to each on restore
 * (`dsh-session-store/src/index.ts:271-281`, mode 'restore'). S_B was never
 * opened, so it did not change.
 *
 * This read-only script re-reads session/list + session/events + the isolated
 * HOME JSONL files and records the exact delta vs the 22:25 snapshot:
 *   - labels, old/new cursor, the added `session/end-seed` events (seq/time/data)
 *   - message counts, last-message hash, title, updatedAt unchanged or not
 *   - host file sha256/mtime before (host-truth.json) → now
 *   - correlation with p04-web capture artifact mtimes (timeline)
 *
 * Outputs (artifacts/native/P0-04/fixtures/):
 *   post-web-state.json      full investigation
 *   session-list-current.json  current session/list snapshot (5 items: 4 fixtures + smoke; S_DEL/S_DEL2 deleted)
 *
 * It performs only session/list + session/events reads. No writes.
 * Usage: node tools/native-p04/post-web-state.mjs
 */
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zstdDecompressSync } from 'node:zlib'
import { rawRequest } from '../native-probe/lib/http.mjs'
import { pairAndApprove } from '../native-probe/lib/pairing.mjs'
import { assertNoSecrets, scrubPaths } from '../native-probe/lib/evidence.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..', '..')
function arg(name, fallback) { const i = process.argv.indexOf(name); return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback }
const RUNTIME = resolve(arg('--runtime', join(tmpdir(), 'dsh-native-p04')))
const HOME_DIR = join(RUNTIME, 'home')
const ORIGIN = arg('--origin', 'http://2.0.1.3:3092').replace(/\/+$/, '')
const OUT = resolve(arg('--out', join(REPO, 'artifacts', 'native', 'P0-04', 'fixtures')))
const WEB_OUT = resolve(arg('--web-out', join(REPO, 'artifacts', 'native', 'P0-04', 'web')))
const TEST_ROOT = join(tmpdir(), 'dsh-p0-test', 'native-p04')
const CWD_LABELS = {
  [join(TEST_ROOT, 'a', 'same-name')]: '<TEST_ROOT>\\a\\same-name',
  [join(TEST_ROOT, 'b', 'same-name')]: '<TEST_ROOT>\\b\\same-name',
}
const SMOKE_ID = 'session-3083e742-13d0-4ba9-bf19-3dae1e2500b9'
const LABELS = ['S_BLANK', 'S_MULTI', 'S_TOOL', 'S_B']

const SECRETS = []
function track(label, value) { if (typeof value === 'string' && value.length >= 6 && !SECRETS.some((s) => s.value === value)) SECRETS.push({ label, value }) }
const log = (...p) => console.log(...p)
const nowIso = () => new Date().toISOString()
const iso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null)
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const sha256Text = (t) => sha256(Buffer.from(String(t), 'utf8'))
const countBy = (a) => { const o = {}; for (const v of a) o[v] = (o[v] ?? 0) + 1; return Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b))) }
const clip = (t, n = 300) => { const s = String(t ?? ''); return s.length <= n ? s : `${s.slice(0, n)}…<truncated>` }

const PATH_PAIRS = [
  [join(TEST_ROOT, 'a', 'same-name'), '<TEST_ROOT>\\a\\same-name'],
  [join(TEST_ROOT, 'b', 'same-name'), '<TEST_ROOT>\\b\\same-name'],
  [TEST_ROOT, '<TEST_ROOT>'], [RUNTIME, '<RUNTIME>'], [tmpdir(), '<TEMP>'], [REPO, '<REPO>'], ['C:\\Users\\sun', '<HOME>'],
  [TEST_ROOT.replaceAll('\\', '/'), '<TEST_ROOT>'], [RUNTIME.replaceAll('\\', '/'), '<RUNTIME>'], [tmpdir().replaceAll('\\', '/'), '<TEMP>'], [REPO.replaceAll('\\', '/'), '<REPO>'], ['C:/Users/sun', '<HOME>'],
]
function clean(value) {
  return JSON.parse(JSON.stringify(scrubPaths(value, PATH_PAIRS)).replace(/[A-Za-z]:[\\/]+Users[\\/]+sun/gi, '<HOME>').replace(/D:[\\/]+git[\\/]+myremotedsh/gi, '<REPO>'))
}
function writeEvidence(name, value) {
  const text = `${JSON.stringify(clean(value), null, 2)}\n`
  assertNoSecrets(text, SECRETS)
  for (const [label, pattern] of [['cookie-pair', /dsh-remote-[A-Za-z0-9_-]+=/], ['auth-cookie', /dsh-auth-[A-Za-z0-9_-]+=/], ['token-query', /[?&]token=/i], ['cookie-header', /\bCookie:\s*[^\s"'`]+/i], ['user-home', /[A-Za-z]:[\\/]+Users[\\/]+sun/i]]) {
    if (pattern.test(text)) throw new Error(`leak guard (${name}): ${label}`)
  }
  mkdirSync(OUT, { recursive: true })
  writeFileSync(join(OUT, name), text)
  return text
}
function readJson(name) { const f = join(OUT, name); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : undefined }

// zstd multi-frame decode (same as fixtures.mjs)
const ZSTD_MAGIC = 0xfd2fb528
function scanZstdFrames(buffer) {
  const frames = []; let offset = 0
  while (offset < buffer.length) {
    const start = offset
    if (buffer.readUInt32LE(offset) !== ZSTD_MAGIC) throw new Error('bad zstd magic at ' + offset)
    offset += 4
    const d = buffer.readUInt8(offset); offset += 1
    const csf = d >>> 6; const ss = (d & 0x20) !== 0; const ck = (d & 0x04) !== 0; const df = d & 0x03
    const db = df === 3 ? 4 : df
    const csb = csf === 0 ? (ss ? 1 : 0) : 1 << csf
    offset += (ss ? 0 : 1) + db + csb
    for (;;) {
      const h = buffer.readUIntLE(offset, 3); offset += 3
      const last = (h & 1) !== 0; const bt = (h >>> 1) & 3; const bs = h >>> 3
      offset += bt === 1 ? 1 : bs
      if (last) break
    }
    if (ck) offset += 4
    frames.push({ start, end: offset })
  }
  return frames
}
function decodeSessionFile(abs) {
  const buffer = readFileSync(abs)
  const frames = scanZstdFrames(buffer)
  let text = ''
  for (const f of frames) text += zstdDecompressSync(buffer.subarray(f.start, f.end)).toString('utf8')
  const lines = text.split('\n'); if (lines.at(-1) === '') lines.pop()
  const records = lines.map((l) => JSON.parse(l))
  return { frameCount: frames.length, plaintextBytes: Buffer.byteLength(text, 'utf8'), lineCount: records.length, header: records[0], events: records.slice(1), bufferBytes: buffer.length }
}
function walkFiles(root, cur = root, out = []) {
  if (!existsSync(cur)) return out
  for (const entry of readdirSync(cur, { withFileTypes: true })) {
    const abs = join(cur, entry.name)
    if (entry.isDirectory()) walkFiles(root, abs, out); else if (entry.isFile()) out.push({ abs, rel: relative(root, abs).split(sep).join('/') })
  }
  return out
}
function sanitizeRel(rel) { const p = rel.split('/'); if (p[0] === 'sessions' && p.length >= 2) p[1] = `<cwdKey:${sha256Text(p[1]).slice(0, 12)}>`; return p.join('/') }

// minimal event summary (same fields as fixtures.mjs summarizeEvents)
const MESSAGE_TYPES = new Set(['user/message', 'assistant/message'])
const isAppendMessage = (e) => MESSAGE_TYPES.has(e.type) && e.surfaceOp === 'append'
const joinText = (c) => Array.isArray(c) ? c.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('') : ''
const visibleText = (e) => e.type === 'assistant/message' ? joinText(e.data?.message?.content) : (e.type === 'user/message' ? joinText(e.data?.content) : '')
function summarize(records) {
  const events = records.map((r) => r.event ?? r)
  const append = events.filter(isAppendMessage)
  const last = append.at(-1)
  const lastAssistant = append.filter((e) => e.type === 'assistant/message').at(-1)
  const msg = (e) => e ? { seq: e.seq, type: e.type, messageId: e.type === 'assistant/message' ? (e.data?.message?.id ?? null) : (e.data?.id ?? null), text: visibleText(e), textSha256: sha256Text(visibleText(e)) } : null
  return {
    cursor: events.length ? events.at(-1).seq : -1,
    eventCount: events.length,
    eventTypes: countBy(events.map((e) => e.type)),
    appendMessageCount: append.length,
    humanUserMessageCount: events.filter((e) => e.type === 'user/message' && e.data?.source?.kind === 'user').length,
    assistantMessageCount: events.filter((e) => e.type === 'assistant/message').length,
    turnEndCount: events.filter((e) => e.type === 'turn/end').length,
    turnEndKinds: events.filter((e) => e.type === 'turn/end').map((e) => e.data?.reason?.kind ?? null),
    toolCallCount: events.filter((e) => e.type === 'tool/call').length,
    toolResultCount: events.filter((e) => e.type === 'tool/result').length,
    lastEvent: events.length ? { seq: events.at(-1).seq, type: events.at(-1).type } : null,
    lastMessage: msg(last),
    lastAssistantMessage: msg(lastAssistant),
    titleFromEvents: events.filter((e) => e.type === 'session/title').at(-1)?.data?.title ?? null,
  }
}

let COOKIE = null
const calls = []
async function rpc(endpoint, args, note) {
  const started = Date.now()
  const res = await rawRequest(ORIGIN, { method: 'POST', path: `/api/${endpoint}`, headers: { 'content-type': 'application/json', origin: ORIGIN, 'sec-fetch-site': 'same-origin', cookie: COOKIE }, body: JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method: endpoint, payload: { args } }) })
  const ok = res.json?.result?.ok === true
  calls.push({ endpoint, args, httpStatus: res.status, ok, ms: Date.now() - started, note })
  return { status: res.status, ok, value: res.json?.result?.value, error: res.json?.result?.ok === false ? res.json.result.error : undefined }
}
async function pairNow() {
  const ownerUrl = readFileSync(join(RUNTIME, 'owner-url.txt'), 'utf8').trim()
  const token = new URL(ownerUrl).searchParams.get('token')
  track('owner-url', ownerUrl); track('owner-token', token)
  const paired = await pairAndApprove({ origin: ORIGIN, token })
  track('remote-cookie', paired.remoteCookie); track('remote-cookie-value', paired.remoteCookie.slice(paired.remoteCookie.indexOf('=') + 1))
  if (paired.ownerCookie) track('owner-cookie', paired.ownerCookie)
  track('pairing-secret', paired.credential?.secret); track('pairing-code', paired.pairingCode)
  COOKIE = paired.remoteCookie
  log('[pair] post-web state: official pairing completed (cookie kept in memory)')
}

async function main() {
  const fixtureState = readJson('fixture-sessions.json')
  const hostTruth = readJson('host-truth.json')
  const listAfterRestart = readJson('session-list-after-restart.json')
  const oldListById = new Map((listAfterRestart?.items ?? []).map((it) => [it.sessionId, it]))
  if (!fixtureState?.fixtures) throw new Error('fixture-sessions.json missing')
  await pairNow()

  const listNow = await rpc('session/list', { _request: {} }, 'post-web current list')
  const itemsNow = listNow.value?.items ?? []
  const smallNow = itemsNow.map((it) => ({
    sessionId: it.sessionId,
    cwd: it.cwd ?? null,
    cwdLabel: CWD_LABELS[it.cwd] ?? null,
    title: it.projections?.values?.title ?? null,
    updatedAt: it.updatedAt ?? null,
    updatedAtIso: iso(it.updatedAt),
    running: it.running ?? null,
    blank: it.blank ?? null,
    agentAvailable: it.agentAvailable ?? null,
    formatStatus: it.formatStatus ?? null,
    projectionsKind: it.projections?.kind ?? null,
    projectionsAsOfSeq: it.projections?.asOfSeq ?? null,
    sessionListMetadata: it.projections?.values?.sessionListMetadata ?? null,
  }))
  writeEvidence('session-list-current.json', {
    schema: 'P0-04-session-list-v1',
    generatedAt: nowIso(),
    origin: ORIGIN,
    phase: 'current (after S_DEL2 device-delete demo deletion + after official Web UI opened/restored 3 cold sessions; 5 items)',
    request: { endpoint: 'session/list', args: { _request: {} } },
    response: { httpStatus: listNow.status, ok: listNow.ok, valueKeys: listNow.ok ? Object.keys(listNow.value ?? {}) : [], itemCount: itemsNow.length },
    items: smallNow,
    notes: [
      'Current list has 5 items: S_B > S_TOOL > S_MULTI > S_BLANK > lead smoke. S_DEL and S_DEL2 are both absent.',
      'projections.asOfSeq now shows the appended session/end-seed seq for S_MULTI (45), S_TOOL (26), S_BLANK (4); S_B stays 20; smoke 19. updatedAt/blank/title are unchanged.',
    ],
  })

  const targets = [
    ...LABELS.map((label) => ({ key: label, sessionId: fixtureState.fixtures[label].sessionId, baselineCursor: fixtureState.fixtures[label].finalCursor ?? null, source: 'fixture-sessions.json finalCursor (22:24)' })),
    { key: 'SMOKE', sessionId: SMOKE_ID, baselineCursor: 19, source: 'session-list.json projectionsAsOfSeq for the lead smoke session' },
  ]
  const current = {}
  const homeFiles = walkFiles(HOME_DIR)
  for (const target of targets) {
    const ev = await rpc('session/events', { request: { address: { kind: 'session', sessionId: target.sessionId }, maxMessages: 1000 } }, `post-web events ${target.key}`)
    if (!ev.ok) throw new Error(`events failed for ${target.key}: HTTP ${ev.status} ${ev.error?.code ?? ''}`)
    const events = ev.value.records.map((r) => r.event)
    const summary = summarize(ev.value.records)
    const baseline = target.baselineCursor
    const addedEvents = events.filter((e) => e.seq > baseline).map((e) => ({ seq: e.seq, type: e.type, time: e.time, timeIso: iso(e.time), data: e.data ?? null, surfaceOp: e.surfaceOp ?? null, ignorable: e.ignorable ?? null }))
    const oldInterval = oldListById.get(target.sessionId) ?? null
    const nowItem = smallNow.find((it) => it.sessionId === target.sessionId) ?? null
    const oldTruth = hostTruth?.sessions?.[target.key] ?? null
    const owned = homeFiles.filter((f) => f.rel.includes(target.sessionId))
    let hostFile = null
    const logFile = owned.find((f) => f.rel.startsWith('sessions/') && f.rel.endsWith('.jsonl.zstd')) ?? null
    if (logFile) {
      const st = statSync(logFile.abs)
      let decoded = null
      try { decoded = decodeSessionFile(logFile.abs) } catch (e) { decoded = { decodeError: clip(e.message) } }
      const oldSessionFile = oldTruth?.sessionFile ?? null
      hostFile = {
        path: sanitizeRel(logFile.rel),
        size: st.size,
        mtimeMs: st.mtimeMs,
        mtimeIso: iso(st.mtimeMs),
        sha256: sha256(readFileSync(logFile.abs)),
        sha256At2250: oldSessionFile?.sha256 ?? null,
        mtimeAt2250Iso: oldSessionFile?.mtimeIso ?? null,
        shaChangedSince2250: oldSessionFile ? oldSessionFile.sha256 !== sha256(readFileSync(logFile.abs)) : null,
        frameCount: decoded.frameCount ?? null,
        lineCount: decoded.lineCount ?? null,
        eventCount: decoded.events?.length ?? null,
        decodedHeaderId: decoded.header?.id ?? null,
        eventsMatchRpc: decoded.events ? decoded.events.every((e, i) => events[i] && e.seq === events[i].seq && e.type === events[i].type) && decoded.events.length === events.length : null,
      }
    }
    const projCache = owned.find((f) => f.rel.startsWith('storages/session_projcache/')) ?? null
    let projCacheNow = null
    if (projCache) {
      const st = statSync(projCache.abs)
      const oldProj = oldTruth?.projCacheFile ?? null
      const hash = sha256(readFileSync(projCache.abs))
      projCacheNow = { path: sanitizeRel(projCache.rel), size: st.size, mtimeIso: iso(st.mtimeMs), sha256: hash, sha256At2250: oldProj?.sha256 ?? null, shaChangedSince2250: oldProj ? oldProj.sha256 !== hash : null }
    }
    current[target.key] = {
      label: target.key,
      sessionId: target.sessionId,
      baselineCursor: baseline,
      baselineSource: target.source,
      cursorNow: summary.cursor,
      eventCountNow: summary.eventCount,
      deltaEvents: summary.cursor - baseline,
      addedEvents,
      onlyEndSeedAdded: addedEvents.every((e) => e.type === 'session/end-seed') && addedEvents.length === summary.cursor - baseline,
      summary,
      list: {
        updatedAt: nowItem?.updatedAt ?? null,
        updatedAtAt2250: oldInterval?.updatedAt ?? null,
        updatedAtUnchanged: nowItem?.updatedAt === (oldInterval?.updatedAt ?? null),
        title: nowItem?.title ?? null,
        titleUnchanged: nowItem?.title === (oldInterval?.title ?? null),
        blank: nowItem?.blank ?? null,
        running: nowItem?.running ?? null,
        agentAvailable: nowItem?.agentAvailable ?? null,
        projectionsKind: nowItem?.projectionsKind ?? null,
        projectionsAsOfSeq: nowItem?.projectionsAsOfSeq ?? null,
      },
      messageCountsUnchanged: (() => {
        const old = fixtureState.fixtures[target.key]?.finalSummary
        if (!old) return null
        return old.appendMessageCount === summary.appendMessageCount && old.humanUserMessageCount === summary.humanUserMessageCount && old.assistantMessageCount === summary.assistantMessageCount
      })(),
      lastMessageUnchanged: (() => {
        if (target.key === 'SMOKE') return true
        const old = fixtureState.fixtures[target.key]?.finalSummary?.lastMessage ?? null
        return (old?.textSha256 ?? null) === (summary.lastMessage?.textSha256 ?? null)
      })(),
      hostFile,
      projCache: projCacheNow,
    }
  }

  // deleted sessions must still be absent on disk / list
  const homeRels = homeFiles.map((f) => f.rel)
  const deletedCheck = {
    S_DEL: { sessionId: fixtureState.fixtures.S_DEL.sessionId, files: homeRels.filter((r) => r.includes(fixtureState.fixtures.S_DEL.sessionId)), inList: itemsNow.some((it) => it.sessionId === fixtureState.fixtures.S_DEL.sessionId) },
    S_DEL2: { sessionId: readJson('device-delete-demo.json')?.sessionId ?? null, files: homeRels.filter((r) => r.includes(readJson('device-delete-demo.json')?.sessionId ?? '__none__')), inList: itemsNow.some((it) => it.sessionId === readJson('device-delete-demo.json')?.sessionId) },
  }

  // correlation with p04-web capture artifact mtimes (only mtimes/names; no content copied)
  const webTimes = []
  if (existsSync(WEB_OUT)) {
    const want = ['web-sessions-default.state.json', 'web-multi.state.json', 'web-tool.before.state.json', 'web-tool.state.json', 'web-blank.state.json', 'host-events-S_MULTI.json', 'host-events-S_TOOL.json', 'host-events-S_BLANK.json', 'host-events-after-S_MULTI.json', 'host-events-after-S_TOOL.json', 'host-events-after-S_BLANK.json', 'host-events-S_BLANK-after.json']
    for (const name of want) {
      const f = join(WEB_OUT, name)
      if (existsSync(f)) webTimes.push({ file: `artifacts/native/P0-04/web/${name}`, mtimeIso: iso(statSync(f).mtimeMs) })
    }
  }
  const endSeedEvents = Object.values(current).flatMap((c) => c.addedEvents.map((e) => ({ label: c.label, seq: e.seq, timeIso: e.timeIso, type: e.type, data: e.data })))
  const correlation = {
    note: 'p04-web (official Web UI capture) ran ~22:27:42–22:28:17 (+08:00). Its own host-events snapshots cross-check the transition: at 22:27:45 S_MULTI was already cursor 45 while S_TOOL=25 and S_BLANK=3; at 22:28:16 S_TOOL=26 and S_BLANK=4. S_B was never opened in the Web capture (stays 20). Times below are artifact mtimes, used only as corroboration; the mechanism is from the rc.3 source.',
    endSeedEvents,
    webArtifactMtimes: webTimes,
    inferredSequence: [
      '22:27:42.824 — S_MULTI restored/opened by the official Web UI → append session/end-seed seq 45 {}.',
      '22:28:08.714 — S_TOOL opened by the official Web UI → append session/end-seed seq 26 {}.',
      '22:28:13.442 — S_BLANK restored via official Web restoreBlank (session/create reused it; no new session created) → append session/end-seed seq 4 {}.',
      'S_B never opened in Web → cursor stays 20; lead smoke untouched → 19.',
    ],
  }

  const expected = {
    S_BLANK: { delta: 1, cursorNow: 4 },
    S_MULTI: { delta: 1, cursorNow: 45 },
    S_TOOL: { delta: 1, cursorNow: 26 },
    S_B: { delta: 0, cursorNow: 20 },
    SMOKE: { delta: 0, cursorNow: 19 },
  }
  const checks = {
    listHasFiveItems: itemsNow.length === 5,
    listOrderUnchanged: JSON.stringify(smallNow.map((i) => i.sessionId)) === JSON.stringify(['session-9046f7db-bea7-4964-b8bd-5ef75e0a55e6', 'session-95f8fb94-6cb6-4481-9474-9761e75eac2e', 'session-26d59014-0e2b-4762-b20a-7cff453f774e', 'session-f7ef31a0-fd60-4921-a804-143f96f95688', SMOKE_ID]),
    sDelAndSDel2AbsentFromList: !deletedCheck.S_DEL.inList && !deletedCheck.S_DEL2.inList,
    sDelAndSDel2AbsentOnDisk: deletedCheck.S_DEL.files.length === 0 && deletedCheck.S_DEL2.files.length === 0,
    sMultiDeltaOneEndSeed: current.S_MULTI.deltaEvents === 1 && current.S_MULTI.addedEvents.length === 1 && current.S_MULTI.addedEvents[0].type === 'session/end-seed' && current.S_MULTI.cursorNow === 45,
    sToolDeltaOneEndSeed: current.S_TOOL.deltaEvents === 1 && current.S_TOOL.addedEvents.length === 1 && current.S_TOOL.addedEvents[0].type === 'session/end-seed' && current.S_TOOL.cursorNow === 26,
    sBlankDeltaOneEndSeed: current.S_BLANK.deltaEvents === 1 && current.S_BLANK.addedEvents.length === 1 && current.S_BLANK.addedEvents[0].type === 'session/end-seed' && current.S_BLANK.cursorNow === 4,
    sBUnchanged: current.S_B.deltaEvents === 0 && current.S_B.cursorNow === 20,
    smokeUnchanged: current.SMOKE.deltaEvents === 0 && current.SMOKE.cursorNow === 19,
    allAddedEventsAreEndSeedWithEmptyData: Object.values(current).every((c) => c.addedEvents.every((e) => e.type === 'session/end-seed' && e.data && typeof e.data === 'object' && Object.keys(e.data).length === 0)),
    messageCountsUnchanged: Object.values(current).every((c) => c.messageCountsUnchanged !== false),
    lastMessageHashesUnchanged: Object.values(current).every((c) => c.lastMessageUnchanged !== false),
    updatedAtUnchanged: Object.values(current).every((c) => c.list.updatedAtUnchanged === true),
    titlesUnchanged: Object.values(current).every((c) => c.list.titleUnchanged === true),
    allResourcesCold: smallNow.every((it) => it.agentAvailable === false && it.running === false),
    sBlankStillBlankTrue: smallNow.find((it) => it.sessionId === fixtureState.fixtures.S_BLANK.sessionId)?.blank === true,
    hostFilesMatchRpcAfterEndSeed: Object.values(current).every((c) => c.hostFile?.eventsMatchRpc === true),
    hostFilesChangedSince2250OnlyForEndSeedSessions: current.S_MULTI.hostFile?.shaChangedSince2250 === true && current.S_TOOL.hostFile?.shaChangedSince2250 === true && current.S_BLANK.hostFile?.shaChangedSince2250 === true && current.S_B.hostFile?.shaChangedSince2250 === false && current.SMOKE.hostFile?.shaChangedSince2250 !== true,
    // The lead smoke session was not part of host-truth.json (fixture scope only), so its 22:25 file hash is unknown (null);
    // its cursor (19) and event list are unchanged. S_B is the fixture that was never opened by the Web capture (sha unchanged).
  }
  checks.summary = { total: Object.keys(checks).filter((k) => k !== 'summary').length, pass: Object.entries(checks).filter(([k, v]) => k !== 'summary' && v === true).length, failed: Object.entries(checks).filter(([k, v]) => k !== 'summary' && v === false).map(([k]) => k) }

  const doc = {
    schema: 'P0-04-post-web-end-seed-state-v1',
    generatedAt: nowIso(),
    origin: ORIGIN,
    purpose: 'Explain and record the extra session/end-seed events that appeared after the 22:25 host-truth snapshot (S_MULTI 44→45, S_TOOL 25→26, S_BLANK 3→4), and snapshot the current state after S_DEL2 device-delete demo + Web capture.',
    conclusion: 'The three extra events are Host restore markers (`session/end-seed`, data {}) appended when the official Web UI opened/restored those cold sessions during p04-web\'s capture (~22:27:42–22:28:13 +08:00). Source: dsh-session-store/src/index.ts:271-281 — in mode "restore" (Session.fromData over opened stored data) the constructor appends `session/end-seed {}` unless the log already ends with an end-seed. NOT caused by fixtures create/prompt/rename (all finished 22:24:07) nor by the S_DEL/S_DEL2 deletion. NOT by lead\'s native list refresh (session/list is passive; S_B and smoke were listed by the device and unchanged). It is a write by the official Web UI path, so "opening a cold session in the Web UI" is not zero-write — but it does not add messages, tools, turns, or change title/updatedAt. S_B was never opened in the Web capture and stayed at cursor 20; smoke stayed 19. p04-web independently confirmed the same cursors and that its restoreBlank reused S_BLANK via session/create (no new session).',
    source: {
      file: 'dsh-session-store/src/index.ts',
      lines: '277-281',
      code: 'if (mode === \'create\' && needsInheritedSeedMarker(...)) this.append(\'session/end-seed\', { inherited: true }); else if ((mode === \'restore\' || (!this.header.isSeeded && !data.isEmpty)) && this.log.at(-1)?.type !== \'session/end-seed\') this.append(\'session/end-seed\', {});',
      notes: [
        'Event data is {} (not {inherited:true}), which matches the restore marker branch, not buildForkSeed (dsh-session/src/fork.ts, used only for forked children).',
        'A restore appends the marker only if the log does not already end with session/end-seed; re-opening again will not add more.',
        'session/end-seed has no surfaceOp; it is not user/message or assistant/message, so maxMessages / appendMessageCount / lastMessage are unaffected; list metadata blank/lastPromptAt/updatedAt/title are unaffected.',
        'The 22:25 host-truth.json and readonly-proof.json remain valid snapshots of that moment (before any Web open). They must not be used to claim zero-write after the Web UI opened the sessions; see readonly-proof.json notes and this file for the post-Web state.',
      ],
    },
    baseline: { at: '2026-12-17T22:25:50–53 +08:00 (host-truth.json)', cursors: { S_BLANK: 3, S_MULTI: 44, S_TOOL: 25, S_B: 20, SMOKE: 19 }, evidence: ['host-truth.json', 'readonly-proof.json'] },
    current,
    deleted: deletedCheck,
    checks,
    correlation,
    pass: checks.summary.failed.length === 0,
    calls: calls.map((c) => ({ endpoint: c.endpoint, httpStatus: c.httpStatus, ok: c.ok, ms: c.ms, note: c.note, ...(c.endpoint === 'session/events' ? { sessionId: c.args.request.address.sessionId } : {}) })),
  }
  writeEvidence('post-web-state.json', doc)
  log(`[post-web] checks=${JSON.stringify(checks.summary)}; cursors: ` + Object.entries(current).map(([k, v]) => `${k}=${v.cursorNow} (+${v.deltaEvents})`).join(' '))
  log(`[post-web] wrote post-web-state.json + session-list-current.json`)
  process.exitCode = checks.summary.failed.length === 0 ? 0 : 1
}
main().catch((error) => { console.error(`[post-web] FAILED: ${error?.stack ?? error}`); process.exitCode = 1 })
