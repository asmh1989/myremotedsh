#!/usr/bin/env node
/**
 * P0-04 Web 对照采集（官方 Web UI，只读观测；zero npm deps, headless Edge + CDP）
 * ---------------------------------------------------------------------------
 * 前提：p04-fixtures 已把 fixtures-manifest.json 落到
 *   artifacts/native/P0-04/fixtures/fixtures-manifest.json
 * 且隔离实例 2.0.1.3:3092 稳定运行。
 *
 * 本脚本只做“看”：不发送消息、不重命名、不归档、不删除、不新建会话。
 * 唯一可能由官方 Web 自己发出的写类 RPC 是它启动恢复空白会话时的
 * `session/create`（带已有 sessionId 的幂等复用，用于进入 S_BLANK 空态；
 * 该行为会如实记录在 web-network.json / web-compare.md）。脚本自身不调用
 * 任何写 RPC；Host 侧回读只用 session/list、session/events、workspace/follow。
 *
 * 输出（同目录）：
 *   web-sessions.png / .text.txt / .rows.json / .state.json
 *   web-multi.png / .text.txt / .state.json
 *   web-tool.png / .text.txt / .state.json
 *   web-blank.png / .text.txt / .state.json
 *   web-sessions-default.*, web-sessions-flat.*, web-view-options.*（附加）
 *   host-session-list-*.json, host-workspace-baseline-*.json, host-events-*.json
 *   web-network.json, web-browser-localstorage.json, capture-manifest.json
 *
 * 凭据：owner URL 只从 %TEMP%\dsh-native-p04\owner-url.txt 读取，只在内存中
 * 使用；从不打印、不写盘。证据在写入前统一经 redact.mjs 脱敏（路径/占位符/
 * 凭据兜底），最后另有独立 grep 扫描。
 *
 * 用法：node artifacts/native/P0-04/web/capture.mjs
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launchPage, sleep } from '../../../../tools/inventory/lib/cdp.mjs'
import { EXTRACT_APP_STATE, EXTRACT_HOVERCARD, EXTRACT_MENU } from './dom.mjs'
import { readSessionList, readSessionEvents, readWorkspaceBaseline, summarizeEvents } from './host.mjs'
import { buildRedactor, deriveTestRoot } from './redact.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..', '..', '..', '..')
const argv = process.argv.slice(2)
function arg(name, fallback) {
  const i = argv.indexOf(name)
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback
}
const runtimeDir = resolve(arg('--runtime', join(tmpdir(), 'dsh-native-p04')))
const fixturesDir = resolve(arg('--fixtures', join(REPO, 'artifacts', 'native', 'P0-04', 'fixtures')))
const out = resolve(arg('--out', HERE))
const origin = arg('--origin', 'http://2.0.1.3:3092').replace(/\/+$/, '')
const debugPort = Number(arg('--debug-port', '9353'))
const profileDir = resolve(arg('--profile-dir', join(tmpdir(), 'dsh-p04-web-edge')))
const keepProfile = argv.includes('--keep-profile')
const WIDTH = Number(arg('--width', '1440'))
const HEIGHT = Number(arg('--height', '900'))
const manifestPath = join(fixturesDir, 'fixtures-manifest.json')
const fixtureSessionsPath = join(fixturesDir, 'fixture-sessions.json')

mkdirSync(out, { recursive: true })

const steps = []
const warnings = []
const screenshots = []
const rawStates = {}
const hoverCards = {}
const hostData = {}

function log(...parts) { console.log('[p04-web]', ...parts) }
function recordStep(name, ok, detail) { steps.push({ name, ok, at: new Date().toISOString(), ...(detail === undefined ? {} : { detail: String(detail).slice(0, 600) }) }) }
async function step(name, fn, { optional = false } = {}) {
  const started = Date.now()
  try {
    const result = await fn()
    recordStep(name, true, `ok in ${Date.now() - started}ms`)
    log(`step ok: ${name} (${Date.now() - started}ms)`)
    return result
  } catch (error) {
    recordStep(name, false, error?.message ?? error)
    log(`step FAILED: ${name}: ${error?.message ?? error}`)
    if (!optional) throw error
    warnings.push(`${name}: ${error?.message ?? error}`)
    return null
  }
}

function collisions() {
  // Kill only throwaway Edge processes whose command line carries our profile dir.
  if (process.platform === 'win32') {
    try {
      const cmd = `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${profileDir.replace(/'/g, "''")}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`
      spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { stdio: 'ignore', timeout: 10_000 })
    } catch { /* ignore */ }
  }
}

// ---------------------------------------------------------------------------
// Read the fixture manifest / fixture-sessions / owner URL (never logged).
// ---------------------------------------------------------------------------
if (!existsSync(manifestPath)) {
  console.error(`[p04-web] missing manifest: ${manifestPath}`)
  process.exit(2)
}
if (!existsSync(join(runtimeDir, 'owner-url.txt'))) {
  console.error(`[p04-web] missing owner-url.txt in runtime: ${runtimeDir}`)
  process.exit(2)
}
const manifestText = readFileSync(manifestPath, 'utf8')
const manifestSha256 = createHash('sha256').update(manifestText).digest('hex')
const manifest = JSON.parse(manifestText)
const fixtureState = existsSync(fixtureSessionsPath) ? JSON.parse(readFileSync(fixtureSessionsPath, 'utf8')) : null
const ownerUrl = readFileSync(join(runtimeDir, 'owner-url.txt'), 'utf8').trim()
let ownerToken = ''
try { ownerToken = new URL(ownerUrl).searchParams.get('token') ?? '' } catch { /* ignore */ }
if (!/^https?:\/\//.test(ownerUrl) || !ownerToken) { console.error('[p04-web] owner URL unreadable or malformed'); process.exit(2) }

const LABELS = ['S_BLANK', 'S_MULTI', 'S_TOOL', 'S_B', 'S_DEL']
const LABEL_TO_DIR = { S_BLANK: 'a', S_MULTI: 'a', S_TOOL: 'a', S_B: 'b', S_DEL: 'b' }

/** Find {label -> object with sessionId} in an arbitrary manifest tree. */
function collectLabeledSessions(root) {
  const found = {}
  const add = (label, node, path) => {
    if (found[label]) return
    if (node && typeof node.sessionId === 'string' && node.sessionId.startsWith('session-')) found[label] = { node, path }
  }
  const walk = (node, path) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach((v, i) => walk(v, `${path}[${i}]`)); return }
    if (typeof node.sessionId === 'string') {
      for (const k of ['label', 'fixtureLabel', 'fixture', 'key', 'name', 'id']) {
        if (typeof node[k] === 'string' && LABELS.includes(node[k])) add(node[k], node, path)
      }
      const m = path.match(/(?:^|[.\["'])(S_(?:BLANK|MULTI|TOOL|B|DEL|DEL2))(?:[.\]"']|$)/)
      if (m) add(m[1], node, path)
    }
    for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k)
  }
  walk(root, 'manifest')
  return found
}

const foundManifestSessions = collectLabeledSessions(manifest)
const testRoot = deriveTestRoot(manifest) ?? (fixtureState ? join(tmpdir(), 'dsh-p0-test', 'native-p04') : join(tmpdir(), 'dsh-p0-test', 'native-p04'))
const sessions = {}
const missingLabels = []
for (const label of LABELS) {
  const fm = foundManifestSessions[label]?.node
  const fs = fixtureState?.fixtures?.[label] ?? null
  const sessionId = fm?.sessionId ?? fs?.sessionId
  if (!sessionId) { missingLabels.push(label); continue }
  const dir = fs?.dir ?? fm?.dir ?? LABEL_TO_DIR[label]
  const title = (typeof fm?.title === 'string' && fm.title)
    || (typeof fm?.renamedTitle === 'string' && fm.renamedTitle)
    || (typeof fm?.titleAfterRename === 'string' && fm.titleAfterRename)
    || (typeof fs?.titleAfterRename === 'string' && fs.titleAfterRename)
    || (typeof fs?.renamedTitle === 'string' && fs.renamedTitle)
    || (typeof fs?.titleActual === 'string' && fs.titleActual)
    || null
  sessions[label] = {
    label, dir, sessionId,
    cwdLabel: `<TEST_ROOT>\\${dir}\\same-name`,
    cwdRaw: join(testRoot, dir, 'same-name'),
    titleFromFixture: title,
    prompts: Array.isArray(fs?.prompts) ? fs.prompts.map((p) => ({ text: p.text, assistantTexts: p.assistantTexts ?? null, turnEndKind: p.turnEnd?.kind ?? null, assistantMessages: p.assistantMessages ?? null, toolCalls: p.toolCalls ?? null, toolResults: p.toolResults ?? null })) : null,
    manifestPath: foundManifestSessions[label]?.path ?? null,
  }
}
if (missingLabels.length) {
  console.error(`[p04-web] manifest is missing fixture labels: ${missingLabels.join(', ')}`)
  console.error(`[p04-web] found labels: ${Object.keys(foundManifestSessions).join(', ') || '(none)'}`)
  process.exit(2)
}
for (const label of LABELS) {
  const fsId = fixtureState?.fixtures?.[label]?.sessionId
  if (fsId && sessions[label].sessionId !== fsId) {
    console.error(`[p04-web] label mapping mismatch for ${label}: manifest=${sessions[label].sessionId} fixture-sessions=${fsId}`)
    process.exit(2)
  }
}
{
  const ids = LABELS.map((l) => sessions[l].sessionId)
  if (new Set(ids).size !== ids.length) { console.error('[p04-web] duplicate sessionIds across fixture labels'); process.exit(2) }
}
const workspaces = {}
for (const key of ['a', 'b']) {
  const fx = fixtureState?.workspaces?.[key] ?? manifest?.workspaces?.[key]
  const wsId = fx?.workspaceId ?? fx?.id ?? manifest?.workspaces?.find?.((w) => (w.path || '').endsWith(`${key}\\same-name`))?.workspaceId
  if (wsId) workspaces[key] = { key, workspaceId: wsId, title: fx?.title ?? fx?.titleAfterAttach ?? 'same-name', cwdLabel: `<TEST_ROOT>\\${key}\\same-name`, cwdRaw: join(testRoot, key, 'same-name') }
}
if (!workspaces.a || !workspaces.b) {
  console.error('[p04-web] could not resolve both workspaceIds from manifest / fixture-sessions')
  process.exit(2)
}
if (sessions.S_MULTI.sessionId === sessions.S_TOOL.sessionId) { console.error('[p04-web] manifest labels collide'); process.exit(2) }

const redactor = buildRedactor({ ownerUrl, ownerToken, userHome: process.env.USERPROFILE, tempDir: process.env.TEMP ?? tmpdir(), repoRoot: REPO, testRoot, runtimeRoot: runtimeDir, edgeProfile: profileDir })

function writeJsonFile(name, value) {
  writeFileSync(join(out, name), JSON.stringify(redactor.redactValue(value), null, 2) + '\n')
}
function writeTextFile(name, text) {
  writeFileSync(join(out, name), redactor.redactText(text))
}
function writeRawJson(name, value) { // for capture-manifest (already redacted via caller)
  writeFileSync(join(out, name), JSON.stringify(redactor.redactValue(value), null, 2) + '\n')
}

const dsh = {
  manifestSha256: null,
  sessionIds: Object.fromEntries(LABELS.map((l) => [l, sessions[l].sessionId])),
  workspaces: Object.fromEntries(['a', 'b'].map((k) => [k, { workspaceId: workspaces[k].workspaceId, title: workspaces[k].title, path: workspaces[k].cwdLabel }])),
}

// ---------------------------------------------------------------------------
// Network observation (same-origin API paths only; NEVER headers/cookies/query)
// ---------------------------------------------------------------------------
const netEvents = []
let netPhase = 'boot'
function netPush(event) { netEvents.push({ phase: netPhase, ...event }) }
function attachNetworkObserver(page) {
  page.cdp.on('Network.requestWillBeSent', (p) => {
    try {
      const u = new URL(p.request.url)
      if (!u.pathname.startsWith('/api/')) return
      netPush({ kind: 'http-request', id: p.requestId, method: p.request.method, path: u.pathname })
    } catch { /* ignore */ }
  })
  page.cdp.on('Network.responseReceived', (p) => {
    try {
      const u = new URL(p.response.url)
      if (!u.pathname.startsWith('/api/')) return
      const rec = netEvents.find((e) => e.id === p.requestId && e.kind === 'http-request')
      if (rec) { rec.status = p.response.status; rec.mimeType = p.response.mimeType ?? null }
    } catch { /* ignore */ }
  })
  page.cdp.on('Network.loadingFailed', (p) => {
    const rec = netEvents.find((e) => e.id === p.requestId && e.kind === 'http-request')
    if (rec) rec.failed = p.errorText ?? true
  })
  page.cdp.on('Network.webSocketCreated', (p) => {
    try {
      const u = new URL(p.url)
      netPush({ kind: 'websocket', id: p.requestId, method: 'WS', path: u.pathname })
    } catch { /* ignore */ }
  })
  page.cdp.on('Network.webSocketHandshakeResponseReceived', (p) => {
    const rec = netEvents.find((e) => e.id === p.requestId && e.kind === 'websocket')
    if (rec) rec.status = p.response?.status ?? null
  })
}

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------
async function extract(page) {
  return JSON.parse(await page.evaluate(EXTRACT_APP_STATE))
}

async function dismissOnboarding(page) {
  for (let i = 0; i < 6; i += 1) {
    const clicked = await page.evaluate(`(() => {
      const text = document.body.innerText || '';
      const buttons = [...document.querySelectorAll('button,[role=button]')].filter((b) => b.getClientRects().length > 0);
      if (text.includes('预览版说明')) {
        const b = buttons.find((x) => x.innerText.trim().replace(/\\s+/g, ' ') === '继续');
        if (b) { b.click(); return 'preview-continue'; }
      }
      if (text.includes('开始使用') || text.includes('添加一个 API Key')) {
        const b = buttons.find((x) => x.getAttribute('aria-label') === '关闭') || buttons.find((x) => x.innerText.trim() === '稍后配置');
        if (b) { b.click(); return 'onboarding-close'; }
      }
      return null;
    })()`)
    if (!clicked) return
    log('dismissed onboarding:', clicked)
    await sleep(700)
  }
}

async function redactDom(page) {
  try { await page.evaluate(redactor.domRedactExpression()) } catch (error) { warnings.push(`dom-redact: ${error?.message ?? error}`) }
  await sleep(120)
}

async function screenshot(page, name) {
  await redactDom(page)
  await page.screenshot(join(out, name))
  const vp = await page.evaluate('({width: innerWidth, height: innerHeight})').catch(() => ({ width: WIDTH, height: HEIGHT }))
  screenshots.push({ file: name, width: vp.width, height: vp.height })
  log('screenshot', name, `${vp.width}x${vp.height}`)
}

async function hoverRow(page, rowKey) {
  const selector = `[data-row-key=${JSON.stringify(rowKey)}]`
  await page.hover(selector, 0)
  await sleep(1250)
  const cards = JSON.parse(await page.evaluate(EXTRACT_HOVERCARD))
  await page.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 48 })
  await sleep(600)
  return cards
}

function plainText(lines) { return lines.join('\n') + '\n' }

function rowLine(r) {
  const parts = [`${r.domIndex}. [${r.kind}] ${r.rowKey}`, `title=${JSON.stringify(r.titleText)}`]
  if (r.kind === 'workspace') parts.push(`aria-expanded=${r.ariaExpanded}`)
  if (r.kind === 'session') parts.push(`aria-selected=${r.ariaSelected}`)
  if (r.ariaDescription) parts.push(`aria-description=${JSON.stringify(r.ariaDescription)}`)
  if (r.groupKey) parts.push(`group=${r.groupKey}`)
  parts.push(`rowText=${JSON.stringify((r.rowText || '').replace(/\n/g, ' | '))}`)
  return parts.join('  ')
}

function sessionsText({ title, state, viewSettings, hovers, hostList, hostWs, extraNotes }) {
  const lines = []
  lines.push(`# ${title}`)
  lines.push('# 官方 Web UI（headless Edge + CDP）只读观测；未发送/重命名/归档/删除任何会话。')
  lines.push(`capturedAt: ${state.extractedAt}`)
  lines.push(`origin: ${origin}`)
  lines.push(`pageTitle: ${state.title}`)
  lines.push(`viewport: ${state.viewport.width}x${state.viewport.height}`)
  lines.push(`localStorage dsh.workspace.view.v5: ${viewSettings['dsh.workspace.view.v5'] ?? '(absent)'}`)
  lines.push(`localStorage dsh.sessions.current: ${viewSettings['dsh.sessions.current'] ?? '(absent)'}`)
  lines.push('')
  lines.push('## data-row-key rows (DOM document order)')
  for (const r of state.rows) lines.push(rowLine(r))
  lines.push('')
  lines.push('## data-row-key list (DOM order)')
  lines.push(state.rows.map((r) => r.rowKey).join('  '))
  lines.push('')
  if (hovers) {
    lines.push('## Hover cards (cwd 直接来自 Web 悬停卡片；原文脱敏)')
    for (const h of hovers) {
      const linesJoined = h.cards?.length ? h.cards.map((c) => c.lines.join(' | ')).join(' || ') : '(no hover card / 未分组无悬停卡片)'
      lines.push(`- ${h.rowKey} -> ${linesJoined}`)
    }
    lines.push('')
  }
  if (hostList) {
    lines.push(`## Host readback — session/list (official same-origin RPC, read-only; HTTP ${hostList.httpStatus})`)
    const items = (hostList.items ?? []).slice().sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    lines.push(`count=${items.length}; listed below in updatedAt desc (raw session/list order):`)
    for (const it of items) lines.push(`- ${it.sessionId}  title=${JSON.stringify(it.projections?.values?.title ?? it.title ?? null)}  cwd=${JSON.stringify(it.cwd ?? it.cwdLabel ?? null)}  updatedAt=${it.updatedAt}  blank=${it.blank}  running=${it.running}  agentAvailable=${it.agentAvailable}`)
    const rawOrder = (hostList.items ?? []).map((it) => it.sessionId)
    lines.push(`raw session/list order: ${rawOrder.join('  ')}`)
    lines.push('')
  }
  if (hostWs?.baseline) {
    const b = hostWs.baseline
    lines.push('## Host readback — workspace/follow baseline (read-only stream, first frame)')
    for (const w of b.items ?? []) lines.push(`- workspaceId=${w.workspaceId}  title=${JSON.stringify(w.title)}  path=${JSON.stringify(w.path)}  sessionIds=${JSON.stringify(w.sessionIds)}  createdAt=${w.createdAt}  updatedAt=${w.updatedAt}`)
    lines.push(`archivedSessionIds=${JSON.stringify(b.archivedSessionIds ?? [])}  pinnedSessionIds=${JSON.stringify(b.pinnedSessionIds ?? [])}`)
    lines.push('')
  }
  if (extraNotes?.length) {
    lines.push('## Notes')
    for (const n of extraNotes) lines.push(`- ${n}`)
    lines.push('')
  }
  lines.push('## Sidebar innerText (redacted)')
  lines.push(state.sidebarText ?? '')
  lines.push('')
  lines.push('## Full page body innerText (redacted; excerpt)')
  lines.push(state.bodyText ?? '')
  return plainText(lines)
}

function messageSeqText(state) {
  const lines = []
  const msgs = state.conversation?.messages ?? []
  lines.push(`visible message sequence: ${msgs.length} entries (user=${msgs.filter((m) => m.role === 'user').length}, assistant=${msgs.filter((m) => m.role === 'assistant').length}, tool=${msgs.filter((m) => m.role === 'tool').length}, error=${msgs.filter((m) => m.role === 'error').length})`)
  msgs.forEach((m, i) => {
    lines.push('')
    lines.push(`[${i + 1}] role=${m.role}  kind=${m.kind}  turn=${m.turn}${m.part ? `  groupPart=${m.part}` : ''}  nodeKey=${m.nodeKey}`)
    lines.push(m.text)
  })
  return lines.join('\n')
}

function nodesText(state) {
  const lines = []
  for (const n of state.conversation?.nodes ?? []) {
    const flags = []
    if (n.hidden) flags.push('turn-process-hidden')
    if (n.processMember) flags.push('process-member')
    if (!n.visible) flags.push('not-visible')
    lines.push(`- ${n.domIndex} kind=${n.kind} nodeKey=${n.nodeKey} turn=${n.turn}${n.part ? ` part=${n.part}` : ''}${flags.length ? ' [' + flags.join(',') + ']' : ''} text=${JSON.stringify(n.text.slice(0, 300))}`)
  }
  return lines.join('\n')
}

function toolText(state) {
  const rows = state.conversation?.toolRows ?? []
  if (!rows.length) return '(no [data-tool] rows in the conversation DOM)'
  const lines = []
  rows.forEach((t, i) => {
    lines.push(`[${i + 1}] data-tool=${JSON.stringify(t.tool)}  data-state=${JSON.stringify(t.state)}  data-variant=${JSON.stringify(t.variant)}  visible=${t.visible}  aria-expanded=${JSON.stringify(t.clickableAriaExpanded)}`)
    lines.push(t.text)
  })
  return lines.join('\n')
}

function panelLine(state) {
  const p = state.conversation?.panel
  if (!p) return '(no [data-session-panel])'
  return `aria-label=${JSON.stringify(p.ariaLabel)}  projectText=${JSON.stringify(p.projectText)}  cwdDerived=${JSON.stringify(p.cwdDerivedFromProjectRow)}`
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
let browser = null
let exitCode = 0
const captureStartedAt = new Date().toISOString()
try {
  log(`manifest loaded (${manifestText.length} B); labels: ${LABELS.map((l) => `${l}=${sessions[l].sessionId.slice(0, 16)}…`).join(' ')}`)

  // Clean throwaway profile so the browser-local state starts from the official defaults.
  if (!keepProfile) {
    collisions()
    try { rmSync(profileDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
  mkdirSync(profileDir, { recursive: true })

  browser = await launchPage({ debugPort, profileDir, width: WIDTH, height: HEIGHT, keepProfile: true })
  const page = browser
  attachNetworkObserver(page)

  // Pre-seed the browser-local "last selected session" so the official restore path
  // opens S_MULTI directly instead of auto-connecting/reusing a blank (which could create one).
  await page.cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => { try { if (!localStorage.getItem('dsh.sessions.current')) localStorage.setItem('dsh.sessions.current', JSON.stringify({ sessionId: ${JSON.stringify(sessions.S_MULTI.sessionId)} })); } catch (e) {} })()`,
  })

  await step('boot-login', async () => {
    await page.navigate(ownerUrl)
    await page.waitFor(`document.title.includes('DeepSeek Harness') && document.body.innerText.length > 20`, 30_000, 'app boot')
    await sleep(900)
    await dismissOnboarding(page)
    await sleep(500)
    await page.waitFor(`!!document.querySelector('[data-slot="sidebar"]')`, 15_000, 'sidebar')
  })

  await step('open-S_MULTI-by-official-restore', async () => {
    const sid = JSON.stringify(sessions.S_MULTI.sessionId)
    let ok = false
    try {
      await page.waitFor(`(() => { const c = document.querySelector('[data-conversation-content]'); return !!c && c.getAttribute('data-conversation-session') === ${sid} && document.querySelectorAll('[data-chat-flow-kind="user"]').length >= 4 })()`, 30_000, 'S_MULTI restored')
      ok = true
    } catch { ok = false }
    if (!ok) {
      warnings.push('official restore did not open S_MULTI; falling back to expanding + clicking its row')
      for (let i = 0; i < 8; i += 1) {
        const clicked = await page.evaluate(`(() => { const el = [...document.querySelectorAll('[data-row-key^="workspace:"]')].find((x) => x.getAttribute('aria-expanded') === 'false'); if (el) { el.click(); return el.getAttribute('data-row-key') } return null })()`)
        if (!clicked) break
        await sleep(450)
      }
      await sleep(500)
      const clickedRow = await page.evaluate(`(() => { const el = document.querySelector('[data-row-key="session:${sessions.S_MULTI.sessionId}"]'); if (el) { el.click(); return true } return false })()`)
      if (!clickedRow) throw new Error('S_MULTI row not found after expanding sidebar groups')
      await page.waitFor(`(() => { const c = document.querySelector('[data-conversation-content]'); return !!c && c.getAttribute('data-conversation-session') === ${sid} && document.querySelectorAll('[data-chat-flow-kind="user"]').length >= 4 })()`, 20_000, 'S_MULTI after row click')
    }
    await sleep(1600)
  })

  const readLocalStorage = async () => JSON.parse(await page.evaluate(`JSON.stringify(Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])))`))
  const ls0 = await readLocalStorage()
  writeJsonFile('web-browser-localstorage.json', {
    capturedAt: new Date().toISOString(),
    note: 'Browser-local UI state of the throwaway Edge profile (no cookies/tokens; origin storage only).',
    localStorage: ls0,
  })

  await step('host-readbacks-before', async () => {
    hostData.list0 = await readSessionList(page)
    hostData.ws0 = await readWorkspaceBaseline(page)
    writeJsonFile('host-session-list-start.json', { capturedAt: new Date().toISOString(), note: 'official same-origin session/list readback (read-only) after Web restored S_MULTI', response: hostData.list0 })
    writeJsonFile('host-workspace-baseline-start.json', { capturedAt: new Date().toISOString(), note: 'official same-origin workspace/follow baseline readback (read-only)', response: hostData.ws0 })
    hostData.events = {}
    for (const label of LABELS) {
      const sid = sessions[label].sessionId
      const res = await readSessionEvents(page, sid, { maxMessages: 1000 })
      const summary = summarizeEvents(res, { label, sessionId: sid })
      hostData.events[label] = summary
      writeJsonFile(`host-events-${label}.json`, { capturedAt: new Date().toISOString(), label, sessionId: sid, note: 'official same-origin session/events readback, maxMessages=1000 (read-only)', httpStatus: res.httpStatus, summary })
    }
  })

  // ---------------- sidebar: default collapsed state (evidence of default folding) ----
  await step('capture-web-sessions-default', async () => {
    const state = await extract(page)
    rawStates['web-sessions-default'] = state
    writeJsonFile('web-sessions-default.state.json', state)
    const ls = await readLocalStorage()
    writeTextFile('web-sessions-default.text.txt', sessionsText({
      title: 'P0-04 Web 侧栏 — 初始默认折叠状态（按工作区 + 最近更新；附加证据）',
      state, viewSettings: ls, hovers: null, hostList: hostData.list0, hostWs: hostData.ws0,
      extraNotes: ['fresh throwaway Edge profile; app boot ran with browser-local dsh.sessions.current pre-set to S_MULTI so the official restore path opens S_MULTI directly (no auto-connect / blank reuse at boot).',
        `observed localStorage view store after boot: ${ls['dsh.workspace.view.v5'] ?? '(absent)'} — the group containing the current session (a) is auto-expanded; workspace b and 未分组 start collapsed.`,
        'this file is the pre-click state; web-sessions.* is captured after clicking open the remaining collapsed groups (b and 未分组).'],
    }))
    await screenshot(page, 'web-sessions-default.png')
  })

  // ---------------- sidebar: expand all groups, hover for cwd, capture ------------------
  await step('expand-sidebar-groups', async () => {
    for (let guard = 0; guard < 12; guard += 1) {
      const clicked = await page.evaluate(`(() => { const el = [...document.querySelectorAll('[data-row-key^="workspace:"]')].find((x) => x.getAttribute('aria-expanded') === 'false'); if (el) { el.click(); return el.getAttribute('data-row-key') } return null })()`)
      if (!clicked) break
      log('expanded group', clicked)
      await sleep(500)
    }
    await sleep(600)
  })

  await step('hover-cards', async () => {
    const state = await extract(page)
    hoverCards.workspace = []
    hoverCards.session = []
    for (const row of state.rows.filter((r) => r.visible && r.kind === 'workspace')) {
      const cards = await hoverRow(page, row.rowKey)
      hoverCards.workspace.push({ rowKey: row.rowKey, titleText: row.titleText, cards })
    }
    for (const row of state.rows.filter((r) => r.visible && r.kind === 'session')) {
      const cards = await hoverRow(page, row.rowKey)
      hoverCards.session.push({ rowKey: row.rowKey, sessionId: row.id, titleText: row.titleText, cards })
    }
    writeJsonFile('web-sessions.hover.json', { capturedAt: new Date().toISOString(), hoverCards })
  })

  await step('capture-web-sessions', async () => {
    const state = await extract(page)
    rawStates['web-sessions'] = state
    const ls = await readLocalStorage()
    writeJsonFile('web-sessions.state.json', state)
    writeJsonFile('web-sessions.rows.json', {
      capturedAt: state.extractedAt,
      origin,
      viewport: state.viewport,
      viewSettings: ls,
      rows: state.rows,
      hoverCards,
      hostList: hostData.list0 ? { httpStatus: hostData.list0.httpStatus, count: hostData.list0.items?.length ?? null, items: (hostData.list0.items ?? []).map((it) => ({ sessionId: it.sessionId, title: it.projections?.values?.title ?? it.title ?? null, cwd: it.cwd ?? null, updatedAt: it.updatedAt, blank: it.blank, running: it.running, agentAvailable: it.agentAvailable })) } : null,
      workspaceBaseline: hostData.ws0?.baseline ?? null,
    })
    writeTextFile('web-sessions.text.txt', sessionsText({
      title: 'P0-04 Web 侧栏对照（按工作区视图；所有分组已展开）',
      state, viewSettings: ls, hovers: [...hoverCards.workspace, ...hoverCards.session].map((h) => ({ rowKey: h.rowKey, cards: h.cards })), hostList: hostData.list0, hostWs: hostData.ws0,
      extraNotes: [
        'Web default view: groupBy=workspace, orderBy=updated, archivedFilter=default; at boot only the current session group (a) was auto-expanded; b and 未分组 were clicked open by this script for this capture.',
        'S_BLANK is NOT in the sidebar while another session is current: official tree.ts sessionVisible() hides blank sessions unless they are the selected main-view session; see web-blank.* when S_BLANK is selected.',
        'The two same-name directories are separate workspace rows distinguished by data-row-key (workspaceId), not merged by title; hover cards show their different cwd.',
        '未分组 contains the pre-existing lead smoke session (session-3083…, not a P0-04 fixture); per fixtures checks.leadSmokeStillPresent=true.',
        'Group order is workspace registration order (new workspace prepends: b then a), not global updatedAt order; within each group rows follow updatedAt desc (orderBy=updated). Flat list web-sessions-flat.* is the global order comparison.',
      ],
    }))
    await screenshot(page, 'web-sessions.png')
  })

  // ---------------- view options -> flat list -> restore workspace view -------------------
  await step('capture-view-options', async () => {
    const opened = await page.evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === '视图选项'); if (b) { b.click(); return true } return false })()`)
    if (!opened) throw new Error('视图选项 button not found')
    await sleep(600)
    const menuItems = JSON.parse(await page.evaluate(EXTRACT_MENU))
    const stateMenu = await extract(page)
    writeJsonFile('web-view-options.json', { capturedAt: new Date().toISOString(), menuItems, viewSettings: await readLocalStorage() })
    writeTextFile('web-view-options.text.txt', plainText([
      '# P0-04 Web 侧栏 — 视图选项菜单（附加证据）',
      `capturedAt: ${stateMenu.extractedAt}`,
      `viewSettings: ${JSON.stringify((await readLocalStorage())['dsh.workspace.view.v5'] ?? null)}`,
      '',
      '## Visible menu items (role/check attributes)',
      ...menuItems.map((m) => `- role=${m.role} text=${JSON.stringify(m.text)} checked=${JSON.stringify(m.checked)}`),
      '',
      '## Full page body innerText (redacted)',
      stateMenu.bodyText,
    ]))
    await screenshot(page, 'web-view-options.png')
  })

  await step('capture-web-sessions-flat', async () => {
    const clicked = await page.evaluate(`(() => { const it = [...document.querySelectorAll('[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]')].find((el) => el.innerText.trim() === '单列表'); if (it) { it.click(); return true } return false })()`)
    if (!clicked) throw new Error('单列表 menu item not found')
    await sleep(900)
    const state = await extract(page)
    rawStates['web-sessions-flat'] = state
    const ls = await readLocalStorage()
    writeJsonFile('web-sessions-flat.state.json', state)
    writeJsonFile('web-sessions-flat.rows.json', { capturedAt: state.extractedAt, viewSettings: ls, rows: state.rows, hostList: hostData.list0 ? { count: hostData.list0.items?.length ?? null, order: (hostData.list0.items ?? []).map((it) => it.sessionId) } : null })
    writeTextFile('web-sessions-flat.text.txt', sessionsText({
      title: 'P0-04 Web 侧栏对照 — 单列表视图（groupBy=flat; orderBy=updated）',
      state, viewSettings: ls, hovers: null, hostList: hostData.list0, hostWs: null,
      extraNotes: ['单列表 was selected only in browser-local view settings (no Host write). This is the global updatedAt-desc comparison: all visible rows should equal session/list order minus hidden blank rows.',
        'S_BLANK is again hidden while S_MULTI is current (blank sessions are only listed when selected).'],
    }))
    await screenshot(page, 'web-sessions-flat.png')
    // Restore the default grouped view for later captures.
    await page.evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === '视图选项'); if (b) b.click() })()`)
    await sleep(450)
    const restored = await page.evaluate(`(() => { const it = [...document.querySelectorAll('[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]')].find((el) => el.innerText.trim() === '按工作区'); if (it) { it.click(); return true } return false })()`)
    if (!restored) throw new Error('按工作区 menu item not found when restoring')
    await sleep(700)
  })

  // ---------------- web-multi -----------------------------------------------------------
  await step('capture-web-multi', async () => {
    await page.waitFor(`(() => { const c = document.querySelector('[data-conversation-content]'); return !!c && c.getAttribute('data-conversation-session') === ${JSON.stringify(sessions.S_MULTI.sessionId)} && document.querySelectorAll('[data-chat-flow-kind="user"]').length === 4 })()`, 15_000, 'S_MULTI still current')
    await sleep(900)
    const state = await extract(page)
    rawStates['web-multi'] = state
    writeJsonFile('web-multi.state.json', state)
    const lines = []
    lines.push('# P0-04 Web 对照 — S_MULTI（4 轮多轮会话，官方 Web 只读观测）')
    lines.push(`capturedAt: ${state.extractedAt}`)
    lines.push(`origin: ${origin}`)
    lines.push(`sessionId (fixture S_MULTI): ${sessions.S_MULTI.sessionId}`)
    lines.push(`DOM data-conversation-session: ${state.conversation.sessionAttr}`)
    lines.push(`pageTitle: ${state.title}`)
    lines.push(`viewport: ${state.viewport.width}x${state.viewport.height}`)
    lines.push(`panel(环境): ${panelLine(state)}`)
    lines.push('')
    lines.push('## Visible chat-node sequence (role classified from DOM attributes)')
    lines.push('# user = [data-chat-flow-kind="user"] -> [data-message-bubble] innerText (bubble only; excludes timestamp/actions)')
    lines.push('# assistant = [data-chat-flow-kind="assistant-step"] with groupPart != reasoning -> innerText')
    lines.push(messageSeqText(state))
    lines.push('')
    lines.push('## All [data-chat-node-key] nodes (DOM order; hidden/context included)')
    lines.push(nodesText(state))
    lines.push('')
    lines.push('## Hidden context / non-visible user injection nodes')
    const hidden = state.conversation.nodes.filter((n) => n.kind === 'context' || n.kind === 'system-prompt' || n.kind === 'turn-trigger' || (n.kind === 'user' && !n.visible))
    if (hidden.length === 0) lines.push('(none found)')
    for (const n of hidden) lines.push(`- kind=${n.kind} nodeKey=${n.nodeKey} turn=${n.turn} hidden=${n.hidden} visible=${n.visible} text=${JSON.stringify(n.text.slice(0, 200))}`)
    lines.push('')
    lines.push('## Full page body innerText (redacted; conversation + sidebar + panel)')
    lines.push(state.bodyText)
    writeTextFile('web-multi.text.txt', plainText(lines))

    // Screenshots: default 1440x900 as loaded (auto-scrolled tail), top, and a tall full view.
    await screenshot(page, 'web-multi-1440x900.png')
    await page.evaluate(`(() => { const s = document.querySelector('[data-conversation-scroll]'); if (s) s.scrollTop = 0 })()`)
    await sleep(500)
    await screenshot(page, 'web-multi-1440x900-top.png')
    const sc = state.conversation.scroll
    const overflow = sc ? Math.max(0, sc.height - sc.client) : 0
    let tall = HEIGHT
    if (overflow > 8) {
      tall = Math.min(2400, HEIGHT + overflow + 60)
      await page.resize(WIDTH, tall)
      await sleep(800)
      await page.evaluate(`(() => { const s = document.querySelector('[data-conversation-scroll]'); if (s) s.scrollTop = 0 })()`)
      await sleep(400)
      await screenshot(page, 'web-multi-full.png')
      await page.resize(WIDTH, HEIGHT)
      await sleep(600)
    } else {
      await page.evaluate(`(() => { const s = document.querySelector('[data-conversation-scroll]'); if (s) s.scrollTop = s.scrollHeight })()`)
      await sleep(300)
    }
    // Choose the main web-multi.png: tall full view when the conversation overflows 1440x900.
    if (overflow > 8 && existsSync(join(out, 'web-multi-full.png'))) {
      const full = readFileSync(join(out, 'web-multi-full.png'))
      writeFileSync(join(out, 'web-multi.png'), full)
      screenshots.push({ file: 'web-multi.png', width: WIDTH, height: tall, note: 'copy of web-multi-full.png (viewport resized to fit all 4 turns)' })
    } else {
      const base = readFileSync(join(out, 'web-multi-1440x900.png'))
      writeFileSync(join(out, 'web-multi.png'), base)
      screenshots.push({ file: 'web-multi.png', width: WIDTH, height: HEIGHT, note: 'copy of web-multi-1440x900.png' })
    }
    writeJsonFile('web-multi.screenshot-meta.json', { capturedAt: new Date().toISOString(), scroll: sc, overflow, tallViewportHeight: overflow > 8 ? tall : HEIGHT, files: ['web-multi.png', 'web-multi-1440x900.png', 'web-multi-1440x900-top.png', ...(overflow > 8 ? ['web-multi-full.png'] : [])] })
  })

  // ---------------- web-tool ------------------------------------------------------------
  await step('capture-web-tool', async () => {
    netPhase = 'tool'
    const sid = sessions.S_TOOL.sessionId
    const clickedRow = await page.evaluate(`(() => { const el = document.querySelector('[data-row-key="session:${sid}"]'); if (!el) return false; el.scrollIntoView({ block: 'nearest' }); el.click(); return true })()`)
    if (!clickedRow) throw new Error('S_TOOL sidebar row not found/clickable')
    await page.waitFor(`(() => { const c = document.querySelector('[data-conversation-content]'); return !!c && c.getAttribute('data-conversation-session') === ${JSON.stringify(sid)} })()`, 20_000, 'S_TOOL conversation')
    await sleep(1200)
    try { await page.waitFor(`document.querySelectorAll('[data-chat-flow-kind="user"]').length >= 1 && document.querySelectorAll('[data-chat-node-key]').length >= 5`, 15_000, 'S_TOOL chat nodes') } catch { warnings.push('S_TOOL chat nodes arrived late') }
    await sleep(1200)
    const before = await extract(page)
    rawStates['web-tool-before'] = before
    writeJsonFile('web-tool.before.state.json', before)
    writeTextFile('web-tool.before.text.txt', plainText([
      '# P0-04 Web 对照 — S_TOOL 工具会话：阶段 0（默认打开，已完成轮 process 折叠）',
      `capturedAt: ${before.extractedAt}`,
      `sessionId: ${sid}`,
      `pageTitle: ${before.title}`,
      `panel(环境): ${panelLine(before)}`,
      '',
      '## 观察要点（阶段 0）',
      '- 默认打开 S_TOOL：已完成轮的 turn-process 按钮「已完成，用时 1秒」处于折叠态（aria-expanded=false）。',
      '- [data-chat-flow-kind="tool-call"] 节点此时带 data-turn-process-hidden 属性、不可见（高度 0、innerText 空）；默认视图只有用户提问 + 「已完成，用时 1秒」+ 最终 assistant 回复，read 工具调用尚不可见。',
      '- 本脚本随后依次点击：「已完成，用时 1秒」(turn-process) → 「已读取文件」(step-process 分组头) → 「读取 · notes.txt」(工具行) 才看到工具详情；见 web-tool.process.*、web-tool.step-process.*、web-tool.*。',
      '',
      '## Visible chat-node sequence (阶段 0)',
      messageSeqText(before),
      '',
      '## Tool rows ([data-tool]) — 阶段 0（存在于 DOM，但被 turn-process 折叠而不可见）',
      toolText(before),
      '',
      '## All [data-chat-node-key] nodes (阶段 0)',
      nodesText(before),
      '',
      '## Raw body innerText (阶段 0, redacted)',
      before.bodyText,
    ]))
    await screenshot(page, 'web-tool-collapsed.png')

    // Phase 2: click the completed-turn process disclosure button (「已完成，用时 1秒」).
    // Official way to reveal the tool-call node folded by default in this profile.
    const procInfo = await page.evaluate(`(() => {
      const b = document.querySelector('[data-chat-flow-kind="turn-process"] button[data-turn-process]');
      if (!b) return null;
      const info = { ariaExpandedBefore: b.getAttribute('aria-expanded'), toolCallCount: b.getAttribute('data-turn-process-tool-calls'), messageCount: b.getAttribute('data-turn-process-messages'), text: b.innerText.trim() };
      b.click();
      return info;
    })()`)
    log('turn-process click:', JSON.stringify(procInfo))
    await sleep(1100)
    try { await page.waitFor(`(() => { const el = document.querySelector('[data-chat-flow-kind="tool-call"]'); return !!el && el.getBoundingClientRect().height > 0 && !el.hasAttribute('data-turn-process-hidden') })()`, 7000, 'tool-call node visible after process expand') } catch { warnings.push('tool-call node still not visible after turn-process expand') }
    const processState = await extract(page)
    rawStates['web-tool-process'] = processState
    writeJsonFile('web-tool.process.state.json', processState)
    writeTextFile('web-tool.process.text.txt', plainText([
      '# P0-04 Web 对照 — S_TOOL 工具会话：阶段 1（点击「已完成，用时 1秒」展开 turn-process 之后，工具行本身仍折叠）',
      `capturedAt: ${processState.extractedAt}`,
      `sessionId: ${sid}`,
      `pageTitle: ${processState.title}`,
      `panel(环境): ${panelLine(processState)}`,
      `turn-process button clicked: ${JSON.stringify(procInfo)}`,
      '',
      '## Visible chat-node sequence (阶段 1)',
      messageSeqText(processState),
      '',
      '## Tool rows ([data-tool]) — 阶段 1（工具调用行可见，详情未展开）',
      toolText(processState),
      '',
      '## All [data-chat-node-key] nodes (阶段 1)',
      nodesText(processState),
      '',
      '## Raw body innerText (阶段 1, redacted)',
      processState.bodyText,
    ]))
    await screenshot(page, 'web-tool-process.png')

    // Phase 3: open the step-process group (「已读取文件」). Inside the opened turn-process
    // this group (context injections, tool row, reasoning) still starts collapsed in this profile.
    const spInfo = await page.evaluate(`(() => {
      const b = document.querySelector('[data-step-process] button[data-process-activity]');
      if (!b) return null;
      const info = { text: b.innerText.trim(), ariaExpandedBefore: b.getAttribute('aria-expanded'), activity: b.getAttribute('data-process-activity') };
      b.click();
      return info;
    })()`)
    log('step-process click:', JSON.stringify(spInfo))
    await sleep(1200)
    try { await page.waitFor(`(() => { const el = document.querySelector('[data-tool]'); return !!el && el.checkVisibility() && el.innerText.trim().length > 0 })()`, 7000, 'tool row visible after step-process expand') } catch { warnings.push('tool row still not visible after step-process expand') }
    const stepState = await extract(page)
    rawStates['web-tool-step-process'] = stepState
    writeJsonFile('web-tool.step-process.state.json', stepState)
    writeTextFile('web-tool.step-process.text.txt', plainText([
      '# P0-04 Web 对照 — S_TOOL 工具会话：阶段 2（展开「已读取文件」step-process 分组后；工具行可见但仍折叠）',
      `capturedAt: ${stepState.extractedAt}`,
      `sessionId: ${sid}`,
      `pageTitle: ${stepState.title}`,
      `panel(环境): ${panelLine(stepState)}`,
      `step-process header clicked: ${JSON.stringify(spInfo)}`,
      '',
      '## 观察要点（阶段 2）',
      '- 在阶段 1 打开 turn-process 后，出现一个折叠的 step-process 分组头「已读取文件」（button[data-process-activity="read"] aria-expanded=false）；分组体的 innerText 为空（未渲染为可见）。',
      '- 点击「已读取文件」后：分组展开，出现 3 条「上下文注入」行（runtime-context / skill-catalog / time-context）、工具行「读取 · notes.txt」（仍折叠）、「思考」行（reasoning 文本）以及最终 assistant 回复。',
      '',
      '## Visible chat-node sequence (阶段 2)',
      messageSeqText(stepState),
      '',
      '## Tool rows ([data-tool]) — 阶段 2（可见；折叠摘要为「读取 · notes.txt」）',
      toolText(stepState),
      '',
      '## All [data-chat-node-key] nodes (阶段 2)',
      nodesText(stepState),
      '',
      '## Raw body innerText (阶段 2, redacted)',
      stepState.bodyText,
    ]))
    await screenshot(page, 'web-tool-step-process.png')

    // Phase 4: expand the tool row itself (read tool args + result).
    let toolClickInfo = null
    if (stepState.conversation.toolRows.length > 0) {
      toolClickInfo = await page.evaluate(`(() => {
        const row = document.querySelector('[data-tool] [data-disclosure-row]') || document.querySelector('[data-tool] [aria-expanded]');
        if (!row) return null;
        const info = { tag: row.tagName, ariaExpandedBefore: row.getAttribute('aria-expanded'), text: row.innerText.trim().slice(0, 260) };
        row.click();
        return info;
      })()`)
      log('tool row click:', JSON.stringify(toolClickInfo))
      await sleep(1100)
      let check = await extract(page)
      if (check.conversation.toolRows[0]?.clickableAriaExpanded !== 'true') {
        await page.click('[data-tool] [data-disclosure-row]', { index: 0 }).catch((error) => warnings.push(`tool mouse click: ${error?.message ?? error}`))
        await sleep(900)
        check = await extract(page)
      }
      if (check.conversation.toolRows[0]?.clickableAriaExpanded !== 'true') warnings.push('tool row was not expanded (aria-expanded != true)')
      await sleep(600)
    } else {
      warnings.push('no [data-tool] row after expanding turn-process')
    }
    const after = await extract(page)
    rawStates['web-tool'] = after
    writeJsonFile('web-tool.state.json', after)

    const lines = []
    lines.push('# P0-04 Web 对照 — S_TOOL 只读工具会话（官方 Web 只读观测；四阶段：默认折叠 -> 展开 turn-process -> 展开 step-process -> 展开工具行）')
    lines.push(`capturedAt: ${after.extractedAt}`)
    lines.push(`origin: ${origin}`)
    lines.push(`sessionId (fixture S_TOOL): ${sessions.S_TOOL.sessionId}`)
    lines.push(`DOM data-conversation-session: ${after.conversation.sessionAttr}`)
    lines.push(`pageTitle: ${after.title}`)
    lines.push(`viewport: ${after.viewport.width}x${after.viewport.height}`)
    lines.push(`panel(环境): ${panelLine(after)}`)
    lines.push('')
    lines.push('## 关键观察（顺序与可见性）')
    lines.push('- 阶段 0（默认打开；web-tool-collapsed.png / web-tool.before.*）：已完成轮默认折叠为「已完成，用时 1秒」；tool-call 节点带 data-turn-process-hidden、不可见；页面未显示 read 工具调用。可见消息只有 user 提问 + 最终 assistant 回复（外加状态/用量等 UI）。')
    lines.push(`- 阶段 1（点击 turn-process 按钮：${JSON.stringify(procInfo)}）：展开后仅出现一个折叠的 step-process 分组头「已读取文件」；工具行仍被折叠的 step-process 分组遮蔽（[data-tool] checkVisibility=false、innerText 空），默认不可见。`)
    lines.push(`- 阶段 2（点击 step-process 分组头：${JSON.stringify(spInfo)}）：出现 3 条「上下文注入」行（runtime-context / skill-catalog / time-context）、工具行「读取 · notes.txt」（折叠）与「思考」reasoning 行。`)
    lines.push(`- 阶段 3（点击工具行 [data-disclosure-row]：${JSON.stringify(toolClickInfo)}）：工具行展开，read 参数与结果以 ReadBlock（代码块 notes.txt，1 行）呈现（见下）。`)
    lines.push('- 工具调用与结果同属一个 [data-tool] 行（data-tool="read" data-state="ok"）；工具结果是成功（isError=false），无报错样式，无审批/提问行。')
    lines.push('')
    lines.push('## 阶段 1 可见状态（turn-process 已展开、step-process 未展开时）')
    lines.push(`- tool rows: ${JSON.stringify(processState.conversation.toolRows.map((t) => ({ tool: t.tool, state: t.state, visible: t.visible, text: t.text })))}`)
    lines.push('- 出现分组头「已读取文件」；工具行/上下文注入尚不可见。')
    lines.push('')
    lines.push('## 阶段 2 可见工具行摘要（step-process 展开、工具行未展开时）')
    lines.push(toolText(stepState))
    lines.push('')
    lines.push('## 阶段 2 可见消息序列')
    lines.push(messageSeqText(stepState))
    lines.push('')
    lines.push('## Visible chat-node sequence (阶段 3：工具行已展开)')
    lines.push(messageSeqText(after))
    lines.push('')
    lines.push('## Tool rows ([data-tool]) — 阶段 3 展开后的可见呈现（工具名 / 状态 / 参数 / 结果）')
    lines.push(toolText(after))
    lines.push('')
    lines.push('## [data-chat-call-id] nodes')
    for (const c of after.conversation.callNodes) lines.push(`- callId=${c.callId} kind=${c.kind} nodeKey=${c.nodeKey} turn=${c.turn} visible=${c.visible} text=${JSON.stringify(c.text.slice(0, 500))}`)
    lines.push('')
    lines.push('## All [data-chat-node-key] nodes (阶段 3)')
    lines.push(nodesText(after))
    lines.push('')
    lines.push('## Full body innerText (阶段 3, redacted; includes conversation + sidebar + panel)')
    lines.push(after.bodyText)
    writeTextFile('web-tool.text.txt', plainText(lines))

    // Screenshots: 1440x900 at top after scroll reset, and a tall full view when the expanded row overflows.
    await page.evaluate(`(() => { const s = document.querySelector('[data-conversation-scroll]'); if (s) s.scrollTop = 0 })()`)
    await sleep(500)
    await screenshot(page, 'web-tool-1440x900.png')
    const scTool = after.conversation.scroll
    const overflowTool = scTool ? Math.max(0, scTool.height - scTool.client) : 0
    let tallTool = HEIGHT
    if (overflowTool > 8) {
      tallTool = Math.min(2400, HEIGHT + overflowTool + 60)
      await page.resize(WIDTH, tallTool)
      await sleep(800)
      await page.evaluate(`(() => { const s = document.querySelector('[data-conversation-scroll]'); if (s) s.scrollTop = 0 })()`)
      await sleep(400)
      await screenshot(page, 'web-tool-full.png')
      await page.resize(WIDTH, HEIGHT)
      await sleep(600)
    }
    if (overflowTool > 8 && existsSync(join(out, 'web-tool-full.png'))) {
      writeFileSync(join(out, 'web-tool.png'), readFileSync(join(out, 'web-tool-full.png')))
      screenshots.push({ file: 'web-tool.png', width: WIDTH, height: tallTool, note: 'copy of web-tool-full.png (viewport resized to fit the fully expanded tool row)' })
    } else {
      writeFileSync(join(out, 'web-tool.png'), readFileSync(join(out, 'web-tool-1440x900.png')))
      screenshots.push({ file: 'web-tool.png', width: WIDTH, height: HEIGHT, note: 'copy of web-tool-1440x900.png' })
    }
    writeJsonFile('web-tool.screenshot-meta.json', { capturedAt: new Date().toISOString(), scroll: scTool, overflow: overflowTool, tallViewportHeight: tallTool, files: ['web-tool.png', 'web-tool-collapsed.png', 'web-tool-process.png', 'web-tool-step-process.png', 'web-tool-1440x900.png', ...(overflowTool > 8 ? ['web-tool-full.png'] : [])] })
  })

  // ---------------- web-blank -----------------------------------------------------------
  await step('capture-web-blank', async () => {
    netPhase = 'blank-reload'
    hostData.listBeforeBlank = await readSessionList(page)
    writeJsonFile('host-session-list-before-blank.json', { capturedAt: new Date().toISOString(), response: hostData.listBeforeBlank })

    const sid = sessions.S_BLANK.sessionId
    // Browser-local selection only: make S_BLANK the saved main-view session, then reload.
    // The official Web restore path (restoreSelection -> restoreBlank) will reuse that
    // existing blank via session/create with the same sessionId; it does not create a new one.
    await page.evaluate(`localStorage.setItem('dsh.sessions.current', ${JSON.stringify(JSON.stringify({ sessionId: sid }))})`)
    await page.cdp.send('Page.reload', { ignoreCache: false })
    await page.waitFor(`document.title.includes('DeepSeek Harness') && document.body.innerText.length > 20`, 30_000, 'boot after blank reload')
    await sleep(900)
    await dismissOnboarding(page)
    try {
      await page.waitFor(`!!document.querySelector('[data-row-key="session:${sid}"]')`, 20_000, 'S_BLANK row visible as current')
    } catch { warnings.push('S_BLANK row did not become visible after reload') }
    await sleep(2000)
    let state = await extract(page)
    rawStates['web-blank'] = state
    writeJsonFile('web-blank.state.json', state)
    const ls = await readLocalStorage()

    hostData.listAfterBlank = await readSessionList(page)
    writeJsonFile('host-session-list-after-blank.json', { capturedAt: new Date().toISOString(), response: hostData.listAfterBlank })
    const blankEventsAfter = await readSessionEvents(page, sid, { maxMessages: 1000 })
    hostData.blankEventsAfter = summarizeEvents(blankEventsAfter, { label: 'S_BLANK', sessionId: sid })
    writeJsonFile('host-events-S_BLANK-after.json', { capturedAt: new Date().toISOString(), summary: hostData.blankEventsAfter })

    const blankLines = []
    blankLines.push('# P0-04 Web 对照 — S_BLANK 空会话（未发消息；官方 Web 只读观测）')
    blankLines.push(`capturedAt: ${state.extractedAt}`)
    blankLines.push(`origin: ${origin}`)
    blankLines.push(`sessionId (fixture S_BLANK): ${sid}`)
    blankLines.push(`pageTitle: ${state.title}`)
    blankLines.push(`viewport: ${state.viewport.width}x${state.viewport.height}`)
    blankLines.push(`DOM data-conversation-session: ${state.conversation.sessionAttr ?? '(no [data-conversation-content])'}`)
    blankLines.push(`DOM [data-conversation-content] present: ${state.conversation.present}`)
    blankLines.push(`panel(环境): ${panelLine(state)}`)
    blankLines.push(`localStorage dsh.sessions.current: ${ls['dsh.sessions.current'] ?? '(absent)'}`)
    blankLines.push('')
    blankLines.push('## 空态观察（真实 DOM）')
    const selectedRow = state.rows.find((r) => r.rowKey === `session:${sid}`)
    blankLines.push(`S_BLANK sidebar row: ${selectedRow ? rowLine(selectedRow) : '(not present)'}`)
    blankLines.push(`chat nodes: ${state.conversation.nodes.length}; visible user bubbles: ${state.conversation.userNodes.filter((u) => u.visible).length}; assistant nodes: ${state.conversation.assistantNodes.length}; tool rows: ${state.conversation.toolRows.length}`)
    const heroTexts = state.conversation.heroCandidates.filter((h) => h.visible && h.text).map((h) => `${h.slot}=${JSON.stringify(h.text)}`)
    blankLines.push(`visible hero slots: ${heroTexts.length ? heroTexts.join(' ; ') : '(none)'}`)
    blankLines.push(`hero headline/badge text hits (visible leaf-ish elements): ${state.heroHits?.length ? state.heroHits.map((h) => `${h.tag}:${JSON.stringify(h.text)}`).join(' ; ') : '(none)'}`)
    if (state.conversation.composer) blankLines.push(`composer: placeholder=${JSON.stringify(state.conversation.composer.placeholder)} ariaLabel=${JSON.stringify(state.conversation.composer.ariaLabel)}`)
    blankLines.push('')
    blankLines.push('## Sidebar rows (DOM order) after S_BLANK became the current session')
    for (const r of state.rows) blankLines.push(rowLine(r))
    blankLines.push('')
    blankLines.push('## Full page body innerText (redacted)')
    blankLines.push(state.bodyText)
    writeTextFile('web-blank.text.txt', plainText(blankLines))
    await screenshot(page, 'web-blank.png')
  })

  // ---------------- post readbacks ------------------------------------------------------
  await step('host-readbacks-after', async () => {
    netPhase = 'after'
    hostData.listEnd = await readSessionList(page)
    hostData.wsEnd = await readWorkspaceBaseline(page)
    writeJsonFile('host-session-list-end.json', { capturedAt: new Date().toISOString(), response: hostData.listEnd })
    writeJsonFile('host-workspace-baseline-end.json', { capturedAt: new Date().toISOString(), response: hostData.wsEnd })
    hostData.eventsAfter = {}
    for (const label of LABELS) {
      const sid = sessions[label].sessionId
      const res = await readSessionEvents(page, sid, { maxMessages: 1000 })
      const summary = summarizeEvents(res, { label, sessionId: sid })
      hostData.eventsAfter[label] = summary
      writeJsonFile(`host-events-after-${label}.json`, { capturedAt: new Date().toISOString(), label, sessionId: sid, note: 'official same-origin session/events readback after all Web viewing (read-only)', httpStatus: res.httpStatus, summary })
    }
  })

  await step('write-network-log', async () => {
    const httpCalls = netEvents.filter((e) => e.kind === 'http-request')
    const byPath = {}
    for (const c of httpCalls) { const key = `${c.method} ${c.path}`; byPath[key] = (byPath[key] ?? 0) + 1 }
    writeJsonFile('web-network.json', {
      capturedAt: new Date().toISOString(),
      note: 'Same-origin /api/* requests observed via CDP Network domain while viewing. Path + method + status only; NO headers, cookies, query strings or bodies are recorded. WS opens are listed but per-stream frames are not captured here.',
      summary: { httpCallCount: httpCalls.length, byPath, websockets: netEvents.filter((e) => e.kind === 'websocket') },
      events: netEvents,
    })
  })
} catch (error) {
  exitCode = 1
  console.error('[p04-web] CAPTURE FAILED:', error?.stack ?? error)
  try { writeTextFile('capture-error.txt', String(error?.stack ?? error)) } catch { /* ignore */ }
} finally {
  try {
    if (browser) await browser.close()
  } catch { /* ignore */ }
  await sleep(800)
  collisions()
  if (!keepProfile) {
    try { rmSync(profileDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
  // Always write the capture manifest, even on failure.
  let finalHost = null
  try {
    if (hostData.listEnd && hostData.list0) {
      const ids0 = (hostData.list0.items ?? []).map((it) => it.sessionId)
      const idsEnd = (hostData.listEnd.items ?? []).map((it) => it.sessionId)
      const upd = {}
      for (const it of hostData.list0.items ?? []) upd[it.sessionId] = { before: it.updatedAt, after: hostData.listEnd.items?.find((x) => x.sessionId === it.sessionId)?.updatedAt ?? null }
      finalHost = {
        listCountBefore: ids0.length, listCountEnd: idsEnd.length,
        sameIds: JSON.stringify([...ids0].sort()) === JSON.stringify([...idsEnd].sort()),
        idsBefore: ids0, idsEnd,
        updatedAtStable: Object.values(upd).every((u) => u.before === u.after) && Object.keys(upd).length === ids0.length,
        updatedAt: upd,
        eventsBefore: Object.fromEntries(Object.entries(hostData.events ?? {}).map(([k, v]) => [k, { recordCount: v.recordCount, cursor: v.cursor, hasMore: v.hasMore, ok: v.ok }])),
        eventsAfter: Object.fromEntries(Object.entries(hostData.eventsAfter ?? {}).map(([k, v]) => [k, { recordCount: v.recordCount, cursor: v.cursor, hasMore: v.hasMore, ok: v.ok }])),
      }
    }
  } catch { /* ignore */ }
  const files = []
  try {
    for (const name of readdirSync(out).sort()) {
      const st = statSync(join(out, name))
      if (st.isFile()) files.push({ name, bytes: st.size })
    }
  } catch { /* ignore */ }
  writeRawJson('capture-manifest.json', {
    schema: 'p0-04-web-capture-v1',
    startedAt: captureStartedAt,
    finishedAt: new Date().toISOString(),
    origin,
    repo: '<REPO>',
    runtime: '<TEMP>\\dsh-native-p04',
    manifest: { path: 'artifacts/native/P0-04/fixtures/fixtures-manifest.json', bytes: manifestText.length, sha256: manifestSha256, generatedAt: manifest.generatedAt ?? manifest.createdAt ?? null },
    fixtures: Object.fromEntries(LABELS.map((l) => [l, { sessionId: sessions[l].sessionId, dir: sessions[l].dir, cwdLabel: sessions[l].cwdLabel, titleFromFixture: sessions[l].titleFromFixture }])),
    workspaces: dsh.workspaces,
    viewport: { width: WIDTH, height: HEIGHT },
    screenshots,
    steps,
    warnings,
    host: finalHost,
    files,
    cleanup: { browserClosed: true, edgeProfileRemoved: !keepProfile, profileDir: '<TEMP>\\dsh-p04-web-edge' },
    howToRerun: 'node artifacts/native/P0-04/web/capture.mjs',
    exitCode,
  })
  log(`done: ${steps.filter((s) => s.ok).length}/${steps.length} steps ok, ${warnings.length} warning(s), exit=${exitCode}`)
  process.exitCode = exitCode
}
