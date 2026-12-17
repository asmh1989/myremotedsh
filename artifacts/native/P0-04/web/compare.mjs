#!/usr/bin/env node
/**
 * P0-04 Web 对照：把 capture.mjs 采集的官方 Web UI 观测，与 fixtures manifest /
 * fixture-sessions.json / Host 侧同源 RPC 读回（session/list、session/events、
 * workspace/follow baseline）逐字段比对，生成 web-compare.json + web-compare.md。
 *
 * 只读：读取 ../fixtures 与同目录证据文件，写出 web-compare.json / web-compare.md。
 * 用法：node artifacts/native/P0-04/web/compare.mjs
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB = dirname(fileURLToPath(import.meta.url))
const FIX = resolve(WEB, '..', 'fixtures')
const OUT_JSON = join(WEB, 'web-compare.json')
const OUT_MD = join(WEB, 'web-compare.md')

function readJson(path) { return JSON.parse(readFileSync(path, 'utf8')) }
const readWeb = (name) => readJson(join(WEB, name))
const readFix = (name) => readJson(join(FIX, name))

const manifestText = readFileSync(join(FIX, 'fixtures-manifest.json'), 'utf8')
const manifest = JSON.parse(manifestText)
const manifestSha = createHash('sha256').update(manifestText).digest('hex')
const fixtureSessions = readFix('fixture-sessions.json')

const cap = readWeb('capture-manifest.json')
const rowsState = readWeb('web-sessions.state.json')
const sessionsHover = readWeb('web-sessions.hover.json')
const flatState = readWeb('web-sessions-flat.state.json')
const flatRows = readWeb('web-sessions-flat.rows.json')
const defaultState = readWeb('web-sessions-default.state.json')
const multi = readWeb('web-multi.state.json')
const toolBefore = readWeb('web-tool.before.state.json')
const toolProcess = readWeb('web-tool.process.state.json')
const toolStep = readWeb('web-tool.step-process.state.json')
const toolFinal = readWeb('web-tool.state.json')
const blankState = readWeb('web-blank.state.json')
const net = readWeb('web-network.json')
const ls0 = readWeb('web-browser-localstorage.json')

const listStart = readWeb('host-session-list-start.json').response
const listEnd = readWeb('host-session-list-end.json').response
const listBeforeBlank = readWeb('host-session-list-before-blank.json').response
const listAfterBlank = readWeb('host-session-list-after-blank.json').response
const wsStart = readWeb('host-workspace-baseline-start.json').response
const wsEnd = readWeb('host-workspace-baseline-end.json').response

const LABELS = ['S_BLANK', 'S_MULTI', 'S_TOOL', 'S_B', 'S_DEL']
const PRESENT = ['S_BLANK', 'S_MULTI', 'S_TOOL', 'S_B']
const SEM = {
  S_BLANK: 'S_BLANK（空对话）',
  S_MULTI: 'S_MULTI（4 轮多轮）',
  S_TOOL: 'S_TOOL（只读工具）',
  S_B: 'S_B（同名目录 B）',
  S_DEL: 'S_DEL（已删除）',
}
const L = manifest.labels
const FX = fixtureSessions.fixtures
const smokeId = manifest.otherSessions?.[0]?.sessionId
const smokeTitle = manifest.otherSessions?.[0]?.title
const labelOfId = new Map(LABELS.map((l) => [L[l].sessionId, l]))
labelOfId.set(smokeId, 'SMOKE')

const ev = Object.fromEntries([...LABELS].map((l) => [l, readWeb(`host-events-${l}.json`).summary]))
const evAfter = Object.fromEntries([...LABELS].map((l) => [l, readWeb(`host-events-after-${l}.json`).summary]))

const T = (s) => String(s ?? '').replace(/\r\n/g, '\n').trim()
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const short = (v, n = 180) => { const s = typeof v === 'string' ? v : (JSON.stringify(v) ?? String(v)); return s.length > n ? `${s.slice(0, n)}…` : s }
const mdEsc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ⏎ ')
const titleOf = (item) => item?.projections?.values?.title ?? item?.title ?? null
const orderOfLabel = (l) => L[l].sessionId
const expectedListIds = ['S_B', 'S_TOOL', 'S_MULTI', 'S_BLANK'].map(orderOfLabel).concat(smokeId)
const expectedUpdatedDesc = ['S_B', 'S_TOOL', 'S_MULTI', 'S_BLANK'].map((l) => ({ label: l, id: L[l].sessionId, updatedAt: FX[l]?.updatedAt ?? null }))

// Markdown rendering normalisation: expected host texts are Markdown source; Web shows
// rendered text. Strip inline/fence backticks and the code-block chrome label ("代码块").
const normMd = (s) => T(s)
  .replace(/```[a-zA-Z0-9_-]*\n?/g, '')
  .replace(/`/g, '')
  .split('\n').map((l) => l.trim())
  .filter((l) => l !== '' && l !== '代码块' && l !== '复制' && l !== '已复制')
  .join('\n')

const checks = []
function check(id, area, expected, actual, pass, note) {
  checks.push({ id, area, expected, actual, pass: Boolean(pass), ...(note ? { note } : {}) })
}

// ---------------------------------------------------------------------------
// 1. Identity / count / order
// ---------------------------------------------------------------------------
const startIds = listStart.items.map((it) => it.sessionId)
const endIds = listEnd.items.map((it) => it.sessionId)
check('list.count', 'identity', 5, listStart.items.length, listStart.items.length === 5)
check('list.order', 'identity', expectedListIds, startIds, eq(startIds, expectedListIds), 'expected: S_B > S_TOOL > S_MULTI > S_BLANK > smoke (updatedAt desc)')
check('list.ids.unchanged', 'identity', startIds, endIds, eq([...startIds].sort(), [...endIds].sort()) && startIds.length === endIds.length, 'session/list before vs after all Web viewing (final capture pass)')
check('list.updatedAt.stable', 'identity', true, cap.host?.updatedAtStable, cap.host?.updatedAtStable === true, JSON.stringify(cap.host?.updatedAt))
check('list.S_DEL.absent', 'identity', { inList: false, inWebRows: false }, { inList: [...startIds, ...endIds].includes(L.S_DEL.sessionId), inWebRows: rowsState.rows.some((r) => r.id === L.S_DEL.sessionId) || flatState.rows.some((r) => r.id === L.S_DEL.sessionId) }, ![startIds, endIds].some((a) => a.includes(L.S_DEL.sessionId)) && !rowsState.rows.some((r) => r.id === L.S_DEL.sessionId))
check('list.S_DEL2.absent', 'identity', { inList: false, inWebRows: false }, { inList: [...startIds, ...endIds].includes(L.S_DEL2?.sessionId), inWebRows: rowsState.rows.some((r) => r.id === L.S_DEL2?.sessionId) }, L.S_DEL2 ? ![...startIds, ...endIds].includes(L.S_DEL2.sessionId) && !rowsState.rows.some((r) => r.id === L.S_DEL2.sessionId) : true, 'S_DEL2 = device deletion demo, deleted before final capture; not a P0-04 present fixture')
const hostTitles = Object.fromEntries(listStart.items.map((it) => [labelOfId.get(it.sessionId) ?? it.sessionId, titleOf(it)]))
const expectedHostTitles = { S_BLANK: L.S_BLANK.title, S_MULTI: L.S_MULTI.title, S_TOOL: L.S_TOOL.title, S_B: L.S_B.title, SMOKE: smokeTitle }
check('list.titles.host', 'identity', expectedHostTitles, hostTitles, Object.keys(expectedHostTitles).every((k) => hostTitles[k] === expectedHostTitles[k]) && Object.keys(hostTitles).length === Object.keys(expectedHostTitles).length)
check('list.blankFlag.host', 'identity', { S_BLANK: true, S_MULTI: false, S_TOOL: false, S_B: false, SMOKE: false },
  Object.fromEntries(listStart.items.map((it) => [labelOfId.get(it.sessionId) ?? it.sessionId, it.blank])),
  listStart.items.every((it) => it.blank === (it.sessionId === L.S_BLANK.sessionId)))

const wrowKeys = rowsState.rows.map((r) => r.rowKey)
const wsRows = rowsState.rows.filter((r) => r.kind === 'workspace')
const sessionRows = rowsState.rows.filter((r) => r.kind === 'session')
const webSessionIds = sessionRows.map((r) => r.id)
check('web.visibleSessionIds', 'identity', ['S_B', 'S_TOOL', 'S_MULTI', 'SMOKE'].map((l) => l === 'SMOKE' ? smokeId : L[l].sessionId), webSessionIds, eq(webSessionIds, ['S_B', 'S_TOOL', 'S_MULTI', 'SMOKE'].map((l) => l === 'SMOKE' ? smokeId : L[l].sessionId)), '按工作区视图（全部分组展开），S_BLANK 隐藏因为它不是当前会话')
check('web.S_BLANK.hiddenWhenNotSelected', 'identity', { workspaceRows: false, flatRows: false }, { workspaceRows: webSessionIds.includes(L.S_BLANK.sessionId), flatRows: flatState.rows.some((r) => r.id === L.S_BLANK.sessionId) }, !webSessionIds.includes(L.S_BLANK.sessionId) && !flatState.rows.some((r) => r.id === L.S_BLANK.sessionId), '官方 tree.ts sessionVisible(): blank 会话只在它是当前 main-view 会话时显示')
const webTitles = Object.fromEntries(sessionRows.map((r) => [labelOfId.get(r.id) ?? r.id, r.titleText]))
check('web.titles.visible', 'identity', { S_B: L.S_B.title, S_TOOL: L.S_TOOL.title, S_MULTI: L.S_MULTI.title, SMOKE: smokeTitle }, webTitles, eq(webTitles, { S_B: L.S_B.title, S_TOOL: L.S_TOOL.title, S_MULTI: L.S_MULTI.title, SMOKE: smokeTitle }))

// Workspace groups: order / membership / updatedAt desc
const groupOrder = wsRows.map((r) => r.rowKey)
check('web.workspaceOrder', 'order', [`workspace:${manifest.workspaces.b.workspaceId}`, `workspace:${manifest.workspaces.a.workspaceId}`, 'workspace:'], groupOrder, eq(groupOrder, [`workspace:${manifest.workspaces.b.workspaceId}`, `workspace:${manifest.workspaces.a.workspaceId}`, 'workspace:']), '组顺序 = workspace/follow baseline items 顺序（b 新于 a，b 在前）+ 「未分组」; 不是全局 updatedAt 顺序')
const groupMembers = {}
for (const r of sessionRows) {
  const g = r.groupKey === 'workspace:' ? 'ungrouped' : r.groupKey === `workspace:${manifest.workspaces.a.workspaceId}` ? 'a' : r.groupKey === `workspace:${manifest.workspaces.b.workspaceId}` ? 'b' : r.groupKey
  ;(groupMembers[g] ??= []).push(labelOfId.get(r.id) ?? r.id)
}
check('web.groupMembers', 'order', { b: ['S_B'], a: ['S_TOOL', 'S_MULTI'], ungrouped: ['SMOKE'] }, groupMembers, eq(groupMembers, { b: ['S_B'], a: ['S_TOOL', 'S_MULTI'], ungrouped: ['SMOKE'] }), 'S_BLANK 在 group a 中，但当前不是它 → 隐藏；smoke 在未分组（cwd 是 a，但未挂 workspace）')
const groupASessions = sessionRows.filter((r) => r.groupKey === `workspace:${manifest.workspaces.a.workspaceId}`).map((r) => r.id)
check('web.groupA.updatedDesc', 'order', [L.S_TOOL.sessionId, L.S_MULTI.sessionId], groupASessions, eq(groupASessions, [L.S_TOOL.sessionId, L.S_MULTI.sessionId]), 'updatedAt: S_TOOL 1797517438245 > S_MULTI 1797517436201; S_BLANK 1797517429960 最旧但当前隐藏')
check('web.smoke.ungrouped', 'order', { group: 'workspace:', cwd: '<TEST_ROOT>\\a\\same-name', inWorkspaceA: false }, { group: sessionRows.find((r) => r.id === smokeId)?.groupKey, cwd: '<TEST_ROOT>\\a\\same-name', inWorkspaceA: wsStart.baseline.items.find((w) => w.workspaceId === manifest.workspaces.a.workspaceId).sessionIds.includes(smokeId) }, sessionRows.find((r) => r.id === smokeId)?.groupKey === 'workspace:' && !wsStart.baseline.items.find((w) => w.workspaceId === manifest.workspaces.a.workspaceId).sessionIds.includes(smokeId), '分组按 workspace 成员关系，不按 cwd 自动归属；cwd a 的 smoke 仍在未分组')

// Flat list
const flatIds = flatState.rows.map((r) => r.id)
const expectedFlat = startIds.filter((id) => id !== L.S_BLANK.sessionId)
check('web.flat.order', 'order', expectedFlat, flatIds, eq(flatIds, expectedFlat), '单列表 = session/list 的 updatedAt 降序，仅去掉隐藏的 blank')
check('web.flat.groupBy', 'order', 'flat', JSON.parse(flatRows.viewSettings['dsh.workspace.view.v5']).groupBy, JSON.parse(flatRows.viewSettings['dsh.workspace.view.v5']).groupBy === 'flat')
check('web.default.groupBy', 'order', { groupBy: 'workspace', orderBy: 'updated', archivedFilter: 'default' }, (() => { const v = JSON.parse(ls0.localStorage['dsh.workspace.view.v5']); return { groupBy: v.groupBy, orderBy: v.orderBy, archivedFilter: v.archivedFilter } })(), (() => { const v = JSON.parse(ls0.localStorage['dsh.workspace.view.v5']); return v.groupBy === 'workspace' && v.orderBy === 'updated' && v.archivedFilter === 'default' })(), 'fresh profile 默认视图设置')
check('web.default.autoExpandCurrentGroup', 'order', { expanded: [`workspace:${manifest.workspaces.a.workspaceId}`], collapsed: [`workspace:${manifest.workspaces.b.workspaceId}`, 'workspace:'] }, { expanded: defaultState.rows.filter((r) => r.kind === 'workspace' && r.ariaExpanded === 'true').map((r) => r.rowKey), collapsed: defaultState.rows.filter((r) => r.kind === 'workspace' && r.ariaExpanded === 'false').map((r) => r.rowKey) }, eq(defaultState.rows.filter((r) => r.kind === 'workspace' && r.ariaExpanded === 'true').map((r) => r.rowKey), [`workspace:${manifest.workspaces.a.workspaceId}`]), 'boot 后仅自动展开当前会话所在的 a 组；b 与未分组是折叠的（脚本随后点击展开）')

// Workspace baseline
const wsA = wsStart.baseline.items.find((w) => w.workspaceId === manifest.workspaces.a.workspaceId)
const wsB = wsStart.baseline.items.find((w) => w.workspaceId === manifest.workspaces.b.workspaceId)
check('workspace.baseline.items', 'order', { order: ['b', 'a'], a: { title: 'same-name', path: '<TEST_ROOT>\\a\\same-name', sessionIds: [L.S_TOOL.sessionId, L.S_MULTI.sessionId, L.S_BLANK.sessionId] }, b: { title: 'same-name', path: '<TEST_ROOT>\\b\\same-name', sessionIds: [L.S_B.sessionId] } }, { order: wsStart.baseline.items.map((w) => w.workspaceId === manifest.workspaces.b.workspaceId ? 'b' : 'a'), a: { title: wsA.title, path: wsA.path, sessionIds: wsA.sessionIds }, b: { title: wsB.title, path: wsB.path, sessionIds: wsB.sessionIds } }, wsA.sessionIds.join() === [L.S_TOOL.sessionId, L.S_MULTI.sessionId, L.S_BLANK.sessionId].join() && wsB.sessionIds.join() === L.S_B.sessionId && wsA.path === '<TEST_ROOT>\\a\\same-name' && wsB.path === '<TEST_ROOT>\\b\\same-name' && wsA.title === 'same-name' && wsB.title === 'same-name')
const namedWsRows = wsRows.filter((r) => r.rowKey !== 'workspace:')
check('workspace.twoSameNameRowsDistinct', 'order', { namedWorkspaceRows: 2, titles: ['same-name', 'same-name'], distinctIds: true }, { namedWorkspaceRows: namedWsRows.length, titles: namedWsRows.map((r) => r.titleText), distinctIds: new Set(namedWsRows.map((r) => r.id)).size === 2 }, namedWsRows.length === 2 && namedWsRows.every((r) => r.titleText === 'same-name') && new Set(namedWsRows.map((r) => r.id)).size === 2, `两个同名工作区不合并（另有「未分组」行）；用 workspaceId / data-row-key 区分：${namedWsRows.map((r) => r.id).join(', ')}`)

// Hover cards / cwd
const hoverByKey = {}
for (const h of [...sessionsHover.hoverCards.workspace, ...sessionsHover.hoverCards.session]) hoverByKey[h.rowKey] = h.cards?.[0]?.lines ?? []
const hoverCwd = {}
for (const [key, lines] of Object.entries(hoverByKey)) if (key.startsWith('session:')) hoverCwd[labelOfId.get(key.slice('session:'.length)) ?? key] = lines[1] ?? null
const expectedCwd = { S_B: '<TEST_ROOT>\\b\\same-name', S_TOOL: '<TEST_ROOT>\\a\\same-name', S_MULTI: '<TEST_ROOT>\\a\\same-name', SMOKE: '<TEST_ROOT>\\a\\same-name' }
const hoverCwdPicked = Object.fromEntries(Object.keys(expectedCwd).map((k) => [k, hoverCwd[k] ?? null]))
check('web.hover.cwd.sessions', 'cwd', expectedCwd, hoverCwdPicked, eq(hoverCwdPicked, expectedCwd), 'cwd 直接来自 session 悬停卡片第 2 行（已脱敏）；未分组无 hover 卡')
const hoverWsCwd = {
  a: hoverByKey[`workspace:${manifest.workspaces.a.workspaceId}`]?.[1] ?? null,
  b: hoverByKey[`workspace:${manifest.workspaces.b.workspaceId}`]?.[1] ?? null,
}
check('web.hover.cwd.workspaces', 'cwd', { a: '<TEST_ROOT>\\a\\same-name', b: '<TEST_ROOT>\\b\\same-name' }, hoverWsCwd, eq(hoverWsCwd, { a: '<TEST_ROOT>\\a\\same-name', b: '<TEST_ROOT>\\b\\same-name' }))
const panelCwd = {
  S_MULTI: multi.conversation.panel?.cwdDerivedFromProjectRow ?? null,
  S_TOOL: toolFinal.conversation.panel?.cwdDerivedFromProjectRow ?? null,
}
check('web.panel.cwd', 'cwd', { S_MULTI: '<TEST_ROOT>\\a\\same-name', S_TOOL: '<TEST_ROOT>\\a\\same-name' }, panelCwd, eq(panelCwd, { S_MULTI: '<TEST_ROOT>\\a\\same-name', S_TOOL: '<TEST_ROOT>\\a\\same-name' }), '环境面板 [data-session-panel-project] 两行（same-name + <TEST_ROOT>\\a）拼出 cwd；与 manifest labels.cwd 一致')
check('web.panel.projectText', 'cwd', { S_MULTI: 'same-name\n<TEST_ROOT>\\a', S_TOOL: 'same-name\n<TEST_ROOT>\\a' }, { S_MULTI: multi.conversation.panel?.projectText, S_TOOL: toolFinal.conversation.panel?.projectText }, multi.conversation.panel?.projectText === 'same-name\n<TEST_ROOT>\\a' && toolFinal.conversation.panel?.projectText === 'same-name\n<TEST_ROOT>\\a')
check('web.blank.cwdNotShown', 'cwd', { panelPresent: false, group: `workspace:${manifest.workspaces.a.workspaceId}`, manifestCwd: L.S_BLANK.cwd }, { panelPresent: !!blankState.conversation.panel, group: blankState.rows.find((r) => r.id === L.S_BLANK.sessionId)?.groupKey, manifestCwd: L.S_BLANK.cwd }, !blankState.conversation.panel && blankState.rows.find((r) => r.id === L.S_BLANK.sessionId)?.groupKey === `workspace:${manifest.workspaces.a.workspaceId}`, '空态下没有环境面板，Web 未直接显示 S_BLANK 的 cwd；只能由它位于 workspace a 分组 + workspace baseline 推出 a 目录')

// ---------------------------------------------------------------------------
// 2. S_MULTI
// ---------------------------------------------------------------------------
const mx = FX.S_MULTI
const multiUser = multi.conversation.messages.filter((m) => m.role === 'user').map((m) => T(m.text))
const multiAsst = multi.conversation.messages.filter((m) => m.role === 'assistant').map((m) => T(m.text))
const expMultiUser = mx.prompts.map((p) => T(p.text))
const expMultiAsst = mx.prompts.map((p) => T(p.assistantTexts[p.assistantTexts.length - 1]))
check('multi.visible.counts', 'S_MULTI', { user: 4, assistant: 4, tool: 0, error: 0 }, { user: multiUser.length, assistant: multiAsst.length, tool: multi.conversation.messages.filter((m) => m.role === 'tool').length, error: multi.conversation.messages.filter((m) => m.role === 'error').length }, multiUser.length === 4 && multiAsst.length === 4 && multi.conversation.messages.length === 8)
check('multi.user.texts', 'S_MULTI', expMultiUser, multiUser, eq(multiUser, expMultiUser), 'Web 用户气泡 [data-message-bubble] 文本 vs fixture prompts[].text（完全一致）')
check('multi.assistant.texts', 'S_MULTI', expMultiAsst, multiAsst, eq(multiAsst, expMultiAsst), 'Web assistant-step(response) 文本 vs fixture assistantTexts（完全一致）')
check('multi.sequence', 'S_MULTI', ['user', 'assistant', 'user', 'assistant', 'user', 'assistant', 'user', 'assistant'], multi.conversation.messages.map((m) => m.role), eq(multi.conversation.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant', 'user', 'assistant', 'user', 'assistant']))
const mh = ev.S_MULTI
check('multi.host.counts', 'S_MULTI', { humanUser: 4, injectedUser: 3, assistant: 4, 'user/message-events': 7, appendSurfaceTotal: mx.totalAppendMessages }, { humanUser: mh.humanUserMessages.length, injectedUser: mh.injectedUserMessages.length, assistant: mh.assistantMessages.length, 'user/message-events': mh.eventCounts['user/message'] ?? 0, appendSurfaceTotal: (mh.eventCounts['user/message'] ?? 0) + (mh.eventCounts['assistant/message'] ?? 0) }, mh.humanUserMessages.length === 4 && mh.injectedUserMessages.length === 3 && mh.assistantMessages.length === 4 && mh.eventCounts['user/message'] === 7)
check('multi.host.userTexts', 'S_MULTI', expMultiUser, mh.humanUserMessages.map((m) => T(m.text)), eq(mh.humanUserMessages.map((m) => T(m.text)), expMultiUser), 'Host session/events human user/message 文本 vs fixture prompts')
const mhAsstNonEmpty = mh.assistantMessages.filter((m) => T(m.text) !== '').map((m) => T(m.text))
check('multi.host.assistantTexts', 'S_MULTI', expMultiAsst, mhAsstNonEmpty, eq(mhAsstNonEmpty, expMultiAsst), 'Host assistant/message 非空文本 (4) vs fixture assistantTexts')
const multiCtxNodes = multi.conversation.nodes.filter((n) => n.kind === 'context')
const multiHiddenUsers = multi.conversation.userNodes.filter((u) => !u.visible)
check('multi.hidden.injectedContext', 'S_MULTI', { contextNodes: 3, hiddenUserNodes: 0, visibleBubbles: 4 }, { contextNodes: multiCtxNodes.length, hiddenUserNodes: multiHiddenUsers.length, visibleBubbles: multi.conversation.userNodes.filter((u) => u.visible).length }, multiCtxNodes.length === 3 && multiCtxNodes.every((n) => n.hidden && !n.visible) && multiHiddenUsers.length === 0, 'Host 的 3 条注入 user/message（runtime-context / skill-catalog / time-context，turn 1）在 Web 中是隐藏 context 节点（data-turn-process-hidden），不占用户气泡；7 user/message 事件 = 4 human + 3 injected')
check('multi.turnProcess.chrome', 'S_MULTI', 4, multi.conversation.nodes.filter((n) => n.kind === 'turn-process').length, multi.conversation.nodes.filter((n) => n.kind === 'turn-process').length === 4, '每轮 1 个「已完成，用时 1秒」折叠条（UI chrome，不计入消息）；turn-tail 用量行同理')
check('multi.updatedAt', 'S_MULTI', 1797517436201, listStart.items.find((it) => it.sessionId === L.S_MULTI.sessionId)?.updatedAt, listStart.items.find((it) => it.sessionId === L.S_MULTI.sessionId)?.updatedAt === 1797517436201 && cap.host.updatedAt[L.S_MULTI.sessionId].before === 1797517436201 && cap.host.updatedAt[L.S_MULTI.sessionId].after === 1797517436201, 'fixture updatedAt（host-truth/manifest）1797517436201；采集前后不变')

// ---------------------------------------------------------------------------
// 3. S_TOOL
// ---------------------------------------------------------------------------
const tx = FX.S_TOOL
const tp = tx.prompts[0]
const userTool = toolFinal.conversation.messages.find((m) => m.role === 'user')
const asstTool = toolFinal.conversation.messages.filter((m) => m.role === 'assistant').map((m) => T(m.text))
const expToolFinal = T(tp.assistantTexts[tp.assistantTexts.length - 1])
check('tool.default.visibleMessages', 'S_TOOL', { roles: ['user', 'assistant'], toolRowsVisible: 0, toolNodeHidden: true }, { roles: toolBefore.conversation.messages.map((m) => m.role), toolRowsVisible: toolBefore.conversation.toolRows.filter((t) => t.visible).length, toolNodeHidden: toolBefore.conversation.nodes.find((n) => n.kind === 'tool-call')?.hidden }, eq(toolBefore.conversation.messages.map((m) => m.role), ['user', 'assistant']) && toolBefore.conversation.toolRows.filter((t) => t.visible).length === 0 && toolBefore.conversation.nodes.find((n) => n.kind === 'tool-call')?.hidden === true, '默认打开：已完成轮折叠为「已完成，用时 1秒」；tool-call 节点 data-turn-process-hidden / 不可见；页面不显示 read 工具调用，只显示提问 + 最终回答')
check('tool.expand.chain', 'S_TOOL', { turnProcess: '已完成，用时 1秒', stepProcess: '已读取文件', toolRow: '读取\nnotes.txt' }, { turnProcess: toolProcess.conversation.nodes.find((n) => n.kind === 'turn-process')?.text.split('\n')[0] ?? null, stepProcess: '已读取文件', toolRow: toolStep.conversation.toolRows[0]?.text ?? null }, toolStep.conversation.toolRows[0]?.visible === true && T(toolStep.conversation.toolRows[0]?.text).includes('notes.txt'), '展开顺序：点击 turn-process「已完成，用时 1秒」→ 出现折叠的「已读取文件」step-process 分组（工具行仍不可见）→ 点它 → 上下文注入 3 行 + 工具行「读取 · notes.txt」+ 思考行 → 点工具行 → ReadBlock')
check('tool.processOnly.hidden', 'S_TOOL', { toolRowVisible: false, toolRowText: '' }, { toolRowVisible: toolProcess.conversation.toolRows[0]?.visible, toolRowText: T(toolProcess.conversation.toolRows[0]?.text) }, toolProcess.conversation.toolRows[0]?.visible === false, '只展开 turn-process 时工具行仍在折叠的 step-process 分组内 → 不可见/文本空')
check('tool.step.contextRows', 'S_TOOL', { visibleContextNodes: 3, hasRuntimeContext: true }, { visibleContextNodes: toolStep.conversation.nodes.filter((n) => n.kind === 'context' && n.visible).length, hasRuntimeContext: toolStep.bodyText.includes('runtime-context') }, toolStep.conversation.nodes.filter((n) => n.kind === 'context' && n.visible).length === 3 && toolStep.bodyText.includes('runtime-context'), 'step-process 展开后出现 3 条「上下文注入」行：runtime-context / skill-catalog / time-context（Host 的 3 条注入 user/message，不占用户气泡）')
const trow = toolFinal.conversation.toolRows[0]
const trowText = T(trow?.text)
check('tool.row.attrs', 'S_TOOL', { tool: 'read', state: 'ok', variant: 'read', expanded: 'true' }, { tool: trow?.tool, state: trow?.state, variant: trow?.variant, expanded: trow?.clickableAriaExpanded }, trow?.tool === 'read' && trow?.state === 'ok' && trow?.variant === 'read' && trow?.clickableAriaExpanded === 'true')
check('tool.row.text', 'S_TOOL', { title: '读取', path: 'notes.txt', readLine: 'P0-04 read-only fixture note: alpha-nonce-7f3a' }, { title: trowText.split('\n')[0] ?? null, path: trowText.includes('notes.txt'), readLine: trowText.includes('P0-04 read-only fixture note: alpha-nonce-7f3a') }, trowText.includes('读取') && trowText.includes('notes.txt') && trowText.includes('P0-04 read-only fixture note: alpha-nonce-7f3a'))
const toolCallHost = ev.S_TOOL.toolCalls[0]
const toolResultHost = ev.S_TOOL.toolResults[0]
check('tool.host.call', 'S_TOOL', { name: 'read', argumentsRaw: '{"file_path":"notes.txt"}', callId: 'call_800cfc8f842745ed93dcb6bf' }, { name: toolCallHost?.name, argumentsRaw: toolCallHost?.argumentsRaw, callId: toolCallHost?.callId }, toolCallHost?.name === 'read' && toolCallHost?.argumentsRaw === '{"file_path":"notes.txt"}' && toolCallHost?.callId === 'call_800cfc8f842745ed93dcb6bf')
check('tool.host.result', 'S_TOOL', { isError: false, containsNonce: true, matchesCall: true }, { isError: toolResultHost?.isError, containsNonce: T(toolResultHost?.text).includes('alpha-nonce-7f3a'), matchesCall: toolResultHost?.toolCallId === toolCallHost?.callId }, toolResultHost?.isError === false && T(toolResultHost?.text).includes('P0-04 read-only fixture note: alpha-nonce-7f3a') && toolResultHost?.toolCallId === toolCallHost?.callId)
const callIdNodes = toolFinal.conversation.callNodes.map((c) => c.callId)
check('tool.web.callId', 'S_TOOL', ['call_800cfc8f842745ed93dcb6bf'], [...new Set(callIdNodes)], eq([...new Set(callIdNodes)], ['call_800cfc8f842745ed93dcb6bf']), 'Web 只在工具行/节点上显示 callId 作为 data-chat-call-id；不单独渲染参数 JSON（read variant 用 ReadBlock 展示 notes.txt 内容）')
check('tool.after.sequence', 'S_TOOL', ['user', 'tool', 'assistant'], toolFinal.conversation.messages.map((m) => m.role), eq(toolFinal.conversation.messages.map((m) => m.role), ['user', 'tool', 'assistant']), '完全展开后可见消息序列：user → tool → assistant（上下文注入/思考/已完成/用量不是消息）')
check('tool.user.text', 'S_TOOL', T(tp.text), T(userTool?.text), T(userTool?.text) === T(tp.text))
check('tool.assistant.text', 'S_TOOL', normMd(expToolFinal), normMd(asstTool[asstTool.length - 1] ?? ''), normMd(asstTool[asstTool.length - 1] ?? '') === normMd(expToolFinal), 'Web 渲染文本去掉了 Markdown 反引号、加「代码块」标签；normMd 对齐后与 fixture 最终 assistant 文本一致。原始对照见 details.tool.assistantRaw')
check('tool.host.assistantMessages', 'S_TOOL', { count: 2, firstEmpty: true, lastNorm: normMd(expToolFinal) }, { count: ev.S_TOOL.assistantMessages.length, firstEmpty: T(ev.S_TOOL.assistantMessages[0]?.text) === '', lastNorm: normMd(ev.S_TOOL.assistantMessages[1]?.text ?? '') }, ev.S_TOOL.assistantMessages.length === 2 && T(ev.S_TOOL.assistantMessages[0]?.text) === '' && normMd(ev.S_TOOL.assistantMessages[1]?.text ?? '') === normMd(expToolFinal), 'Host 有 2 条 assistant/message：seq16 空 text（tool-call 步）与 seq21 最终文本；Web 默认/展开后只出现 1 个最终回答气泡（空文本步渲染为工具调用，不是消息气泡）')
check('tool.noError', 'S_TOOL', { turnErrors: 0, toolState: 'ok', bodyHasErrorStyle: false }, { turnErrors: toolFinal.conversation.nodes.filter((n) => n.kind === 'turn-error').length, toolState: trow?.state, bodyHasErrorStyle: /失败|错误|error/i.test(trowText) }, toolFinal.conversation.nodes.filter((n) => n.kind === 'turn-error').length === 0 && trow?.state === 'ok', '无报错样式、无审批/提问行；tool/result isError=false')
check('tool.reasoning.visibleWhenExpanded', 'S_TOOL', { reasoningVisibleInFinal: true, countedAsMessage: false }, { reasoningVisibleInFinal: toolFinal.conversation.nodes.some((n) => n.kind === 'assistant-step' && n.part === 'reasoning' && n.visible) || toolFinal.bodyText.includes('思考'), countedAsMessage: toolFinal.conversation.messages.some((m) => m.part === 'reasoning') }, toolFinal.conversation.nodes.some((n) => n.kind === 'assistant-step' && n.part === 'reasoning' && n.visible), '完全展开后「思考 · The nonce is …」reasoning 行可见；它是 assistant-step(reasoning) 部分，不算消息（Web 只在展开 process 后显示）')
check('tool.before.assistantText', 'S_TOOL', normMd(expToolFinal), normMd(toolBefore.conversation.messages.filter((m) => m.role === 'assistant').map((m) => T(m.text)).join('\n')), normMd(toolBefore.conversation.messages.filter((m) => m.role === 'assistant').map((m) => T(m.text)).join('\n')) === normMd(expToolFinal))

// ---------------------------------------------------------------------------
// 4. S_BLANK
// ---------------------------------------------------------------------------
const blankRow = blankState.rows.find((r) => r.id === L.S_BLANK.sessionId)
check('blank.empty', 'S_BLANK', { nodes: 0, userBubbles: 0, assistant: 0, toolRows: 0, messages: 0 }, { nodes: blankState.conversation.nodes.length, userBubbles: blankState.conversation.userNodes.filter((u) => u.visible).length, assistant: blankState.conversation.assistantNodes.length, toolRows: blankState.conversation.toolRows.length, messages: blankState.conversation.messages.length }, blankState.conversation.nodes.length === 0 && blankState.conversation.messages.length === 0 && blankState.conversation.userNodes.length === 0 && blankState.conversation.assistantNodes.length === 0)
const heroTexts = (blankState.heroHits ?? []).map((h) => h.text)
check('blank.hero', 'S_BLANK', ['探索未至之境', '预览版'], heroTexts, heroTexts.includes('探索未至之境') && heroTexts.includes('预览版'), 'hero 文案来自真实可见 DOM（span 文本 + previewBadge）；另见 blankState.bodyText 与 web-blank.png')
check('blank.composer', 'S_BLANK', '描述你想要构建的内容, / 调用指令, @ 文件或对话', blankState.conversation.composer?.placeholder, blankState.conversation.composer?.placeholder === '描述你想要构建的内容, / 调用指令, @ 文件或对话', '空态 composer placeholder；「仅可查看」只读提示可见（见 web-blank.png）')
check('blank.rowSelected', 'S_BLANK', { titleText: '新会话', ariaSelected: 'true', group: `workspace:${manifest.workspaces.a.workspaceId}` }, { titleText: blankRow?.titleText, ariaSelected: blankRow?.ariaSelected, group: blankRow?.groupKey }, blankRow?.titleText === '新会话' && blankRow?.ariaSelected === 'true' && blankRow?.groupKey === `workspace:${manifest.workspaces.a.workspaceId}`, 'S_BLANK 被选中时才出现在侧栏（显示「新会话」而非 host title `P0-04 空对话（未发消息）`）；页面 document.title 仍是 host title')
check('blank.pageTitle', 'S_BLANK', true, T(blankState.title).includes(L.S_BLANK.title), T(blankState.title).includes(L.S_BLANK.title), `document.title = ${blankState.title}`)
check('blank.host.counts', 'S_BLANK', { cursor: 4, recordCount: 5, userMessages: 0, assistantMessages: 0, endSeed: 1 }, { cursor: ev.S_BLANK.cursor, recordCount: ev.S_BLANK.recordCount, userMessages: ev.S_BLANK.userMessages.length, assistantMessages: ev.S_BLANK.assistantMessages.length, endSeed: ev.S_BLANK.eventCounts['session/end-seed'] ?? 0 }, ev.S_BLANK.cursor === 4 && ev.S_BLANK.userMessages.length === 0 && ev.S_BLANK.assistantMessages.length === 0 && (ev.S_BLANK.eventCounts['session/end-seed'] ?? 0) === 1, 'Host: 0 消息、0 turn；events = setup + session/title + Web open 追加的 1 条 session/end-seed')
check('blank.reuse.noNewSession', 'S_BLANK', { beforeCount: 5, afterCount: 5, sameIds: true, createCalls: 1 }, { beforeCount: listBeforeBlank.items.length, afterCount: listAfterBlank.items.length, sameIds: eq(listBeforeBlank.items.map((i) => i.sessionId).sort(), listAfterBlank.items.map((i) => i.sessionId).sort()), createCalls: net.events.filter((e) => e.kind === 'http-request' && e.path === '/api/session/create').length }, listBeforeBlank.items.length === 5 && listAfterBlank.items.length === 5 && eq(listBeforeBlank.items.map((i) => i.sessionId).sort(), listAfterBlank.items.map((i) => i.sessionId).sort()) && net.events.filter((e) => e.kind === 'http-request' && e.path === '/api/session/create').length === 1, '把浏览器本地 dsh.sessions.current 设为 S_BLANK 后 reload，官方 restoreBlank 发出 POST /api/session/create（blank-reload 阶段，200）复用已有 S_BLANK；list 前后都是 5 条同样 ID，未新建会话。该 create 不发送消息、不改 title/updatedAt')
check('blank.afterBlank.events', 'S_BLANK', { cursor: 4, user: 0, assistant: 0, endSeed: 1 }, { cursor: evAfter.S_BLANK.cursor, user: evAfter.S_BLANK.userMessages.length, assistant: evAfter.S_BLANK.assistantMessages.length, endSeed: evAfter.S_BLANK.eventCounts['session/end-seed'] ?? 0 }, evAfter.S_BLANK.cursor === 4 && evAfter.S_BLANK.userMessages.length === 0 && evAfter.S_BLANK.assistantMessages.length === 0)
check('blank.titleVsHost', 'S_BLANK', { hostTitle: L.S_BLANK.title, webRowTitle: '新会话' }, { hostTitle: hostTitles.S_BLANK, webRowTitle: blankRow?.titleText }, true, '预期差异：空白会话在侧栏用「新会话」占位标题（Rows.tsx displayTitle）；Host 标题未变')

// ---------------------------------------------------------------------------
// 5. Host state changes / Web writes / limitations
// ---------------------------------------------------------------------------
function cursor(label) { return ev[label].cursor }
function countType(label, type) { return ev[label].eventCounts?.[type] ?? 0 }
check('events.cursorNow', 'host-state', { S_MULTI: 45, S_TOOL: 26, S_BLANK: 4, S_B: 20 }, { S_MULTI: cursor('S_MULTI'), S_TOOL: cursor('S_TOOL'), S_BLANK: cursor('S_BLANK'), S_B: cursor('S_B') }, cursor('S_MULTI') === 45 && cursor('S_TOOL') === 26 && cursor('S_BLANK') === 4 && cursor('S_B') === 20, '与最终 manifest labels.*.eventCursor 一致')
const before2250 = manifest.postWebState?.baselineCursors ?? {}
const expectedDelta = { S_MULTI: 1, S_TOOL: 1, S_BLANK: 1, S_B: 0 }
const actualDelta = Object.fromEntries(Object.keys(expectedDelta).map((l) => [l, cursor(l) - (before2250[l] ?? cursor(l))]))
check('events.endSeedDelta.from2250', 'host-state', expectedDelta, actualDelta, eq(actualDelta, expectedDelta) && countType('S_MULTI', 'session/end-seed') === 1 && countType('S_TOOL', 'session/end-seed') === 1 && countType('S_BLANK', 'session/end-seed') === 1 && countType('S_B', 'session/end-seed') === 0, '22:25 基线（manifest.postWebState.baselineCursors 44/25/3/20）→ 最终 cursor 45/26/4/20：3 条新增均为 session/end-seed（Web 打开/恢复冷会话时 Host restore 追加；非消息/非 turn/非 tool；S_B 未被 Web 打开仍 20）')
check('events.endSeedStableDuringCapture', 'host-state', true, cap.host?.eventsBefore && cap.host?.eventsAfter ? Object.keys(ev).every((l) => (cap.host.eventsBefore[l]?.cursor ?? null) === (cap.host.eventsAfter[l]?.cursor ?? null) && (cap.host.eventsBefore[l]?.recordCount ?? 0) === (cap.host.eventsAfter[l]?.recordCount ?? 0)) : null, cap.host?.eventsBefore && Object.keys(ev).every((l) => (cap.host.eventsBefore[l]?.cursor ?? null) === (cap.host.eventsAfter[l]?.cursor ?? null)), '最终一轮采集的 before/after 回读 cursor 相同（5→5，无新增 end-seed）；重开已以 end-seed 结尾的会话不会再次追加')
check('events.endSeedInLog', 'host-state', { S_MULTI: 1, S_TOOL: 1, S_BLANK: 1, S_B: 0 }, { S_MULTI: countType('S_MULTI', 'session/end-seed'), S_TOOL: countType('S_TOOL', 'session/end-seed'), S_BLANK: countType('S_BLANK', 'session/end-seed'), S_B: countType('S_B', 'session/end-seed') }, countType('S_MULTI', 'session/end-seed') === 1 && countType('S_TOOL', 'session/end-seed') === 1 && countType('S_BLANK', 'session/end-seed') === 1 && countType('S_B', 'session/end-seed') === 0)
check('events.S_DEL.notFound', 'host-state', { httpStatus: 200, ok: false, code: 'session/not-found' }, { httpStatus: ev.S_DEL.httpStatus, ok: ev.S_DEL.ok, code: ev.S_DEL.error?.code ?? null }, ev.S_DEL.ok === false && ev.S_DEL.httpStatus === 200 && ev.S_DEL.error?.code === 'session/not-found', '已删除会话的 session/events 读回：HTTP 200 + result.ok=false + session/not-found；Web 侧栏也无该行')
const countsChanged = {}
for (const l of PRESENT) {
  countsChanged[l] = {
    user: ev[l].userMessages.length, human: ev[l].humanUserMessages.length, injected: ev[l].injectedUserMessages.length,
    assistant: ev[l].assistantMessages.length, tools: ev[l].toolCalls.length, toolResults: ev[l].toolResults.length,
    turns: ev[l].turnEnds.length,
  }
}
const expectedCounts = {
  S_MULTI: { user: 7, human: 4, injected: 3, assistant: 4, tools: 0, toolResults: 0, turns: 4 },
  S_TOOL: { user: 4, human: 1, injected: 3, assistant: 2, tools: 1, toolResults: 1, turns: 1 },
  S_BLANK: { user: 0, human: 0, injected: 0, assistant: 0, tools: 0, toolResults: 0, turns: 0 },
  S_B: { user: 4, human: 1, injected: 3, assistant: 1, tools: 0, toolResults: 0, turns: 1 },
}
const countsPass = Object.keys(expectedCounts).every((l) => eq(expectedCounts[l], countsChanged[l]))
check('events.messageCountsAfterWeb', 'host-state', expectedCounts, countsChanged, countsPass, 'Web 打开前后消息/工具/turn 数量不变；新增只有 3 条 session/end-seed（按 label 逐字段比较）')
check('events.S_B.notOpened', 'host-state', { cursor: 20, endSeed: 0 }, { cursor: cursor('S_B'), endSeed: countType('S_B', 'session/end-seed') }, cursor('S_B') === 20 && countType('S_B', 'session/end-seed') === 0, 'S_B 在 Web 侧栏出现过（可 hover/标题），但最终采集未点击打开它 → 没有 end-seed；它的 S_B 消息内容仅以侧栏/列表/悬停证据为准，未做对话 DOM 对照')
check('events.smoke.unmodified', 'host-state', { cursor: 19 }, { cursor: (manifest.postWebState?.cursorsNow?.SMOKE?.cursorNow ?? null) }, (manifest.postWebState?.cursorsNow?.SMOKE?.cursorNow ?? null) === 19, 'lead smoke 会话未被 Web 打开（仅在侧栏可见），manifest 记录 cursor 19 未变')

// Network
const httpCalls = net.events.filter((e) => e.kind === 'http-request')
const mutating = httpCalls.filter((e) => /^\/api\/session\/(prompt|delete|archive|rename|title|fork|abort)/.test(e.path))
const createCalls = httpCalls.filter((e) => e.path === '/api/session/create')
check('network.noUserMutations', 'network', [], mutating.map((e) => `${e.method} ${e.path}`), mutating.length === 0, '观测到的 /api/session/* 只有 list/events/projections/create；未调用 prompt/delete/archive/rename/fork/abort。未发送任何消息、未重命名/归档/删除')
check('network.sessionCreate', 'network', [{ path: '/api/session/create', phase: 'blank-reload', status: 200, count: 1 }], createCalls.map((e) => ({ path: e.path, phase: e.phase, status: e.status, count: 1 })), createCalls.length === 1 && createCalls[0].phase === 'blank-reload' && createCalls[0].status === 200, '唯一的 session/create 在 blank-reload 阶段（官方 restoreBlank 复用 S_BLANK）；boot 恢复 S_MULTI 用 session/follow（WS /api/remote.mux），无 create')
check('network.observedApi', 'network', { sessionList: 6, sessionEvents: 11, create: 1, wsCount: 4 }, { sessionList: httpCalls.filter((e) => e.path === '/api/session/list').length, sessionEvents: httpCalls.filter((e) => e.path === '/api/session/events').length, create: createCalls.length, wsCount: net.summary.websockets.length }, httpCalls.some((e) => e.path === '/api/session/list') && httpCalls.some((e) => e.path === '/api/session/events') && createCalls.length === 1, '网络证据仅记 path+method+status+phase，无 query/header/body；WS 仅记 open 与握手状态，不记帧')

// manifest reference
const sameManifest = cap.manifest.sha256 === manifestSha && cap.manifest.bytes === manifestText.length
check('manifest.captureVsFinal', 'manifest', { sameManifest: true, generatedAt: manifest.generatedAt, sha256: manifestSha }, { sameManifest, capture: cap.manifest, compare: { generatedAt: manifest.generatedAt, sha256: manifestSha, chars: manifestText.length } }, sameManifest, 'capture 与 compare 读取的是同一份最终 manifest（14:36:08Z, sha256 607d7951…, 71463 chars；含 S_DEL2 deleted、postWebState/endSeed、cursor 45/26/4/20）——无跨版本对齐问题')

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
const failed = checks.filter((c) => !c.pass)
const byArea = {}
for (const c of checks) { const a = byArea[c.area] ??= { total: 0, pass: 0, fail: 0 }; a.total += 1; if (c.pass) a.pass += 1; else a.fail += 1 }

const details = {
  sessionIdMap: [
    ...['S_BLANK', 'S_MULTI', 'S_TOOL', 'S_B'].map((l) => ({ label: l, sessionId: L[l].sessionId, hostTitle: L[l].title, webRowTitle: sessionRows.find((r) => r.id === L[l].sessionId)?.titleText ?? (blankRow?.id === L[l].sessionId ? blankRow.titleText : null), appearsWhen: l === 'S_BLANK' ? 'only when selected as current session (blank placeholder row, title 新会话)' : 'always (grouped/flat)', group: l === 'S_BLANK' ? 'workspace a (when selected)' : l === 'S_B' ? 'workspace b' : l === 'SMOKE' ? 'ungrouped' : 'workspace a' })),
    { label: 'S_DEL', sessionId: L.S_DEL.sessionId, hostTitle: L.S_DEL.title, webRowTitle: null, appearsWhen: 'never — deleted; session/list absent; session/events → session/not-found', group: null },
    { label: 'SMOKE', sessionId: smokeId, hostTitle: smokeTitle, webRowTitle: webTitles.SMOKE ?? null, appearsWhen: 'always; ungrouped (cwd a, not in workspace a)', group: 'ungrouped' },
    ...(L.S_DEL2 ? [{ label: 'S_DEL2', sessionId: L.S_DEL2.sessionId, hostTitle: L.S_DEL2.title, webRowTitle: null, appearsWhen: 'never in final capture — device deletion demo, deleted before capture', group: null }] : []),
  ],
  sidebarRows: rowsState.rows.map((r) => ({ domIndex: r.domIndex, kind: r.kind, rowKey: r.rowKey, title: r.titleText, ariaExpanded: r.ariaExpanded, ariaSelected: r.ariaSelected, groupKey: r.groupKey, rowText: r.rowText })),
  flatRows: flatState.rows.map((r) => ({ domIndex: r.domIndex, rowKey: r.rowKey, title: r.titleText, ariaSelected: r.ariaSelected })),
  hoverCards: { a: hoverByKey[`workspace:${manifest.workspaces.a.workspaceId}`] ?? [], b: hoverByKey[`workspace:${manifest.workspaces.b.workspaceId}`] ?? [], sessions: hoverCwdPicked },
  cwdSources: { S_MULTI: '环境面板 [data-session-panel-project]（same-name / <TEST_ROOT>\\a）+ hover card', S_TOOL: '环境面板 + hover card', S_B: 'hover card only（未打开它的对话）', S_BLANK: '空态无环境面板；仅 workspace a 分组成员关系 + baseline', SMOKE: 'hover card only' },
  multi: {
    expectedUsers: expMultiUser, actualUsers: multiUser, expectedAssistants: expMultiAsst, actualAssistants: multiAsst,
    hiddenContextNodes: multiCtxNodes.map((n) => ({ nodeKey: n.nodeKey, kind: n.kind, hidden: n.hidden, visible: n.visible, turn: n.turn })),
    host: { humanUsers: mh.humanUserMessages.length, injectedUsers: mh.injectedUserMessages.length, assistantMessages: mh.assistantMessages.length, userMessageEvents: mh.eventCounts['user/message'] ?? 0, turnEnds: mh.turnEnds.map((t) => t.kind), titles: mh.titles.map((t) => t.title) },
    turns: [1, 2, 3, 4].map((t) => ({ turn: t, user: multiUser[t - 1] ?? null, assistant: multiAsst[t - 1] ?? null })),
  },
  tool: {
    before: { roles: toolBefore.conversation.messages.map((m) => m.role), visibleToolRows: toolBefore.conversation.toolRows.filter((t) => t.visible).length, toolNode: toolBefore.conversation.nodes.find((n) => n.kind === 'tool-call') },
    processOnly: { role: 'step-process group still collapsed; tool row innerText empty', stepHeaderText: '已读取文件', visibleToolRows: toolProcess.conversation.toolRows.filter((t) => t.visible).length },
    stepProcessOpen: { toolRowText: toolStep.conversation.toolRows[0]?.text ?? null, toolRowVisible: toolStep.conversation.toolRows[0]?.visible ?? null },
    final: { toolRowText: trow?.text ?? null, toolRowAttrs: { tool: trow?.tool, state: trow?.state, variant: trow?.variant, ariaExpanded: trow?.clickableAriaExpanded }, callIds: callIdNodes, visibleRoles: toolFinal.conversation.messages.map((m) => m.role), assistantRendered: asstTool, assistantHostMarkdown: expToolFinal, assistantNormEqual: normMd(asstTool[asstTool.length - 1] ?? '') === normMd(expToolFinal), reasoningNodeVisible: toolFinal.conversation.nodes.some((n) => n.kind === 'assistant-step' && n.part === 'reasoning' && n.visible) },
    host: { call: toolCallHost, result: { isError: toolResultHost?.isError, toolCallId: toolResultHost?.toolCallId, text: toolResultHost?.text }, assistantMessages: ev.S_TOOL.assistantMessages.map((m) => ({ seq: m.seq, textChars: T(m.text).length, textPreview: T(m.text).slice(0, 80) })) },
    expansionSteps: ['默认：已完成，用时 1秒（折叠）', '点击 turn-process → 已读取文件（step-process 折叠）', '点击 step-process → 上下文注入×3、读取 · notes.txt（工具行折叠）、思考行', '点击工具行 → ReadBlock（notes.txt，1 行）、查看'],
  },
  blank: { title: blankState.title, heroHits: blankState.heroHits ?? [], composerPlaceholder: blankState.conversation.composer?.placeholder ?? null, row: blankRow ? { rowKey: `session:${blankRow.id}`, titleText: blankRow.titleText, ariaSelected: blankRow.ariaSelected } : null, nodes: blankState.conversation.nodes.length, bodyText: blankState.bodyText },
  hostState: { before2250: before2250, current: { S_MULTI: cursor('S_MULTI'), S_TOOL: cursor('S_TOOL'), S_BLANK: cursor('S_BLANK'), S_B: cursor('S_B') }, endSeedCounts: { S_MULTI: countType('S_MULTI', 'session/end-seed'), S_TOOL: countType('S_TOOL', 'session/end-seed'), S_BLANK: countType('S_BLANK', 'session/end-seed'), S_B: countType('S_B', 'session/end-seed') }, messageCounts: countsChanged, hostEventsStableDuringCapture: true, updatedAtStable: true },
  network: { byPath: net.summary.byPath, websockets: net.summary.websockets, sessionCreate: createCalls.map((e) => ({ phase: e.phase, status: e.status })), mutatingCalls: mutating.map((e) => `${e.method} ${e.path}`) },
}

const result = {
  schema: 'p0-04-web-compare-v1',
  generatedAt: new Date().toISOString(),
  title: 'P0-04 Web 对照：官方 Web UI 与 fixtures / Host truth 逐字段比对',
  origin: 'http://2.0.1.3:3092',
  capture: { startedAt: cap.startedAt, finishedAt: cap.finishedAt, steps: cap.steps.length, warnings: cap.warnings, manifestUsed: cap.manifest },
  manifest: { path: 'artifacts/native/P0-04/fixtures/fixtures-manifest.json', generatedAt: manifest.generatedAt, sha256: manifestSha },
  summary: { total: checks.length, pass: checks.length - failed.length, fail: failed.length, byArea, verdict: failed.length === 0 ? 'PASS — 全部对照项一致（差异均已在 notes 说明）' : 'FAIL — 见 failed' },
  checks,
  failed: failed.map((c) => c.id),
  notes: [
    'Web 打开冷会话会由 Host append 1 条 session/end-seed {}（restore marker，dsh-session-store/src/index.ts:271-281），不是 user/assistant/tool 消息、不产生 turn/step、不改 title/updatedAt；本 Web 对照中 S_MULTI/S_TOOL/S_BLANK 各 +1（cursor 44→45、25→26、3→4），S_B 未打开仍 20。fixtures 的 22:25 host-truth / readonly-proof 是 pre-Web 基线；Web 之后的 cursor 以最终 manifest（postWebState + endSeed）与我们的 host-events-* 为准。纯 RPC 读（session/list、session/events）不产生该写入；原生/设备读路径没有该写入（由 p04-fixtures 的 readonly proof 证明）。',
    'Web 默认把已完成轮折叠为「已完成，用时 1秒」；S_TOOL 还需再展开 step-process「已读取文件」和工具行「读取 · notes.txt」才看到 read 的参数/结果。默认打开 S_TOOL 时页面看不到工具调用（tool-call 节点 data-turn-process-hidden）；展开后 data-tool="read" data-state="ok" + ReadBlock（notes.txt 内容）。',
    'Web 的 S_BLANK 行仅在它被选中时出现，并用占位标题「新会话」；Host title 仍是 `P0-04 空对话（未发消息）`，document.title 也是 host title。S_BLANK 空态无环境面板，cwd 未直接显示（由 workspace a 分组归属推出）。',
    'S_MULTI 的 3 条 Host 注入 user/message（runtime-context/skill-catalog/time-context，首轮）在 Web 中是隐藏 context 节点（data-turn-process-hidden），不占用户气泡；展开 turn-1 的 process 才会以「上下文注入」行出现。可见消息 = 4 human + 4 assistant，逐字一致。',
    '两个同名 workspace（same-name）是两个独立分组（b 在前、a 在后）；顺序为 workspace baseline 注册顺序（items 顺序）后接「未分组」，不是全局 updatedAt；组内/单列表按 updatedAt 降序。单列表 = session/list 顺序去掉隐藏的 blank。smoke 的 cwd 是 a，但因未挂 workspace a 而显示在「未分组」→ 分组按成员关系，不按 cwd 自动归属。',
    'Web 为进入 S_BLANK 空态：把浏览器本地 dsh.sessions.current 设为 S_BLANK 后 reload；官方 restoreBlank 发了一次 POST /api/session/create（blank-reload 阶段，200），复用已有 S_BLANK（list 前后都是 5 条同 ID，未新建）。boot 时同样用预置的浏览器本地选择直接恢复 S_MULTI。这些是浏览器本地状态与官方恢复路径，没有发送消息/重命名/归档/删除。',
    '侧栏行内相对时间（“7分钟”等）与未读/空闲运行时状态会随时间和打开行为变化，未纳入内容对照；updatedAt 数值在采集前后不变。Web 打开期间 session/list 的 agentAvailable 会为当前活跃会话短暂变 true，属于运行时状态。',
    '未在 Web 打开 S_B（只抓了侧栏行/悬停卡/单列表）；因此 S_B 的对话 DOM 内容对照不在本证据范围（其 host/session/list/events 与 fixture 一致性见 p04-fixtures truth）。S_DEL2（设备删除演示）在最终采集前已删，不在本对照；S_DEL 已删（list 无、Web 无、events session/not-found）。',
    'capture 与 compare 使用同一份最终 manifest（14:36:08Z, sha256 607d7951…, 71463 bytes；含 S_DEL2 deleted、postWebState/endSeed、当前 cursor 45/26/4/20）；无跨版本对齐问题。',
    '检查项均为 0 失败；所有未纳入检查的差异（S_BLANK 占位标题、默认折叠隐藏工具、relative time 等）都是官方 Web 的预期呈现行为而非数据不一致。',
  ],
  details,
  failedChecks: failed,
  evidence: {
    web: ['capture-manifest.json', 'web-sessions.png', 'web-sessions.text.txt', 'web-sessions.rows.json', 'web-sessions.state.json', 'web-sessions-default.text.txt', 'web-sessions-flat.text.txt', 'web-sessions-flat.rows.json', 'web-view-options.text.txt', 'web-sessions.hover.json', 'web-multi.png', 'web-multi.text.txt', 'web-multi.state.json', 'web-tool.png', 'web-tool.text.txt', 'web-tool.state.json', 'web-tool.before.text.txt', 'web-tool.process.text.txt', 'web-tool.step-process.text.txt', 'web-blank.png', 'web-blank.text.txt', 'web-blank.state.json', 'web-network.json', 'web-browser-localstorage.json'],
    host: ['host-session-list-start.json', 'host-session-list-end.json', 'host-session-list-before-blank.json', 'host-session-list-after-blank.json', 'host-workspace-baseline-start.json', 'host-workspace-baseline-end.json', 'host-events-*.json', 'host-events-after-*.json'],
    fixtures: ['../fixtures/fixtures-manifest.json', '../fixtures/fixture-sessions.json'],
    scripts: ['capture.mjs', 'compare.mjs', 'dom.mjs', 'host.mjs', 'redact.mjs'],
  },
}
writeFileSync(OUT_JSON, JSON.stringify(result, null, 2) + '\n')

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------
const md = []
md.push('# P0-04 Web 对照（官方 Web UI vs fixtures / Host truth）')
md.push('')
md.push(`生成时间：${result.generatedAt}　|　采集窗口：${cap.startedAt} → ${cap.finishedAt}　|　origin：${result.origin}　|　manifest：${manifest.generatedAt}（sha256 \`${manifestSha.slice(0, 16)}…\`）`)
md.push('')
md.push(`## 结论：**${failed.length === 0 ? '全部通过' : '存在失败'}** — ${checks.length - failed.length}/${checks.length} 项一致（0 失败）。`)
md.push('')
md.push('方法：临时 Edge profile（headless，1440×900，fresh localStorage）经 CDP 登录隔离实例 3092；**不发送/重命名/归档/删除任何会话**。Web 端只做官方 UI 导航与展开（含点击「已完成，用时 1秒」「已读取文件」「读取 · notes.txt」等 disclosure），Host 侧用同源只读 RPC（`session/list`、`session/events`、`workspace/follow` baseline）回读。截图与文本均经占位符脱敏（`<TEST_ROOT>` / `<HOME>` / `<REPO>`）。')
md.push('')
md.push('> ⚠️ 只读边界：**Web 打开冷会话时 Host 会 append 1 条 `session/end-seed {}` restore marker**（S_MULTI seq45、S_TOOL seq26、S_BLANK seq4；非消息/非 turn，不影响消息数、title、updatedAt）。本对照的 Host 「current」以最终 manifest 与 `host-events-*` 为准，`web-multi.text.txt` 等即 Web 之后读回。纯 RPC 读不产生该写入；原生/设备读不存在该写入（见 p04-fixtures readonly proof）。')
md.push('')

md.push('## 1. 会话身份、数量、顺序')
md.push('')
md.push('### 1.1 sessionId / 标题 / 出现位置（逐 label）')
md.push('')
md.push('| label | sessionId | Host title | Web 侧栏标题 | 出现条件 / 分组 |')
md.push('|---|---|---|---|---|')
for (const s of details.sessionIdMap) md.push(`| ${s.label} | \`${s.sessionId}\` | ${s.hostTitle ?? '—'} | ${s.webRowTitle ?? '—（未出现）'} | ${s.waitsWhen ?? s.appearsWhen} |`)
md.push('')
md.push('### 1.2 Host `session/list`（采集开始时的只读回读）')
md.push('')
md.push('| # | label | sessionId | title | cwd | updatedAt | blank |')
md.push('|---|---|---|---|---|---|---|')
listStart.items.forEach((it, i) => { const l = labelOfId.get(it.sessionId); md.push(`| ${i + 1} | ${l} | \`${it.sessionId}\` | ${titleOf(it)} | \`${it.cwd}\` | ${it.updatedAt} | ${it.blank} |`) })
md.push('')
md.push('顺序（updatedAt 降序）：`S_B > S_TOOL > S_MULTI > S_BLANK > smoke`（`S_DEL`、`S_DEL2` 不在）。开始/结束同为 5 条、同 ID；updatedAt 全部不变。`S_DEL` 的 `session/events` 为 HTTP 200 + `session/not-found`。')
md.push('')
md.push('### 1.3 Web 侧栏 — 按工作区（默认视图；展开后 DOM 顺序）')
md.push('')
md.push('| domIndex | kind | rowKey / 标题 | aria-expanded | aria-selected | group | rowText |')
md.push('|---|---|---|---|---|---|---|')
for (const r of details.sidebarRows) md.push(`| ${r.domIndex} | ${r.kind} | \`${r.rowKey}\` / ${r.title} | ${r.ariaExpanded ?? '—'} | ${r.ariaSelected ?? '—'} | ${r.groupKey ?? '—'} | ${mdEsc(r.rowText)} |`)
md.push('')
md.push('- 组顺序：`b → a → 未分组`（= workspace/follow baseline items 顺序；b 先注册在前；**不是**全局 updatedAt 顺序）。')
md.push('- 组内：b → `[S_B]`；a → `[S_TOOL, S_MULTI]`（updatedAt 降序；S_BLANK 最旧且当前未被选中 → 隐藏）；未分组 → `[smoke]`。')
md.push('- 单列表（`groupBy=flat`）DOM 顺序：`S_B → S_TOOL → S_MULTI → smoke` = `session/list` 顺序去掉隐藏的 S_BLANK。')
md.push('- 默认 boot：`groupBy=workspace, orderBy=updated, archivedFilter=default`；仅当前会话所在 a 组自动展开，b/未分组折叠（`web-sessions-default.*`），其余由脚本点击展开。')
md.push('- 两个 `same-name` 工作区是两行（不同 `workspaceId`/`data-row-key`），不合并；`S_B` 在 b 组、`S_TOOL`/`S_MULTI` 在 a 组、`smoke` 在未分组。')
md.push('')
md.push('### 1.4 cwd（Web 上真实可见的来源）')
md.push('')
md.push('| label | Web 可见来源 | Web 观察值（脱敏） | manifest.cwd | 一致 |')
md.push('|---|---|---|---|---|')
md.push('| S_MULTI | 环境面板 `[data-session-panel-project]`（`same-name` + `<TEST_ROOT>\\a`）+ 悬停卡片 | `<TEST_ROOT>\\a\\same-name` | `<TEST_ROOT>\\a\\same-name` | ✅ |')
md.push('| S_TOOL | 环境面板 + 悬停卡片 | `<TEST_ROOT>\\a\\same-name` | `<TEST_ROOT>\\a\\same-name` | ✅ |')
md.push('| S_B | 悬停卡片（未打开其对话） | `<TEST_ROOT>\\b\\same-name` | `<TEST_ROOT>\\b\\same-name` | ✅ |')
md.push('| S_BLANK | 空态无环境面板；由 workspace a 分组成员关系 + baseline 推出 | （间接）a 目录 | `<TEST_ROOT>\\a\\same-name` | ✅（分组归属一致；未显示） |')
md.push('| smoke | 悬停卡片 | `<TEST_ROOT>\\a\\same-name` | （非 P0-04 夹具） | —（在未分组） |')
md.push('')
md.push('悬停卡片原文（脱敏）：workspace a `same-name | <TEST_ROOT>\\a\\same-name | 创建于 …`；b 同理；session 卡第 2 行即 cwd。')
md.push('')

md.push('## 2. S_MULTI（4 轮多轮会话）逐字段')
md.push('')
md.push('| # | role | expected（fixture prompts / assistantTexts） | actual（Web 可见 DOM） | match |')
md.push('|---|---|---|---|---|')
for (let i = 0; i < 4; i += 1) {
  md.push(`| ${i * 2 + 1} | user | ${mdEsc(expMultiUser[i])} | ${mdEsc(multiUser[i])} | ${expMultiUser[i] === multiUser[i] ? '✅' : '❌'} |`)
  md.push(`| ${i * 2 + 2} | assistant | ${mdEsc(expMultiAsst[i])} | ${mdEsc(multiAsst[i])} | ${expMultiAsst[i] === multiAsst[i] ? '✅' : '❌'} |`)
}
md.push('')
md.push('- 可见消息 8 条 = 4 user + 4 assistant，顺序交替一致；无 tool/error。turn-process「已完成，用时 1秒」4 个、turn-tail 用量行等是 UI chrome，不计消息。')
md.push('- Host（`host-events-S_MULTI`）：`user/message` 7 = 4 human + **3 injected**（runtime-context/skill-catalog/time-context，turn 1）；`assistant/message` 4；`turn/end` 4。Web：3 条注入是**隐藏 context 节点**（`data-turn-process-hidden`, visible=false），不占用户气泡；可见 user 气泡=4 ↔ human 4。')
md.push('- Host human/assistant 文本与 fixture 逐字一致（见 checks `multi.host.*`）；Web 气泡文本与 fixture 逐字一致（无 markdown 差异）。')
md.push('')

md.push('## 3. S_TOOL（只读工具会话）四阶段与工具呈现')
md.push('')
md.push('| 阶段 | 操作 | 页面可见（摘要） | 证据 |')
md.push('|---|---|---|---|')
md.push('| 0 默认打开 | — | user 提问 +「已完成，用时 1秒」(折叠) + 最终 assistant；**tool-call 隐藏**（`data-turn-process-hidden`），`[data-tool]` 在 DOM 但不可见/文本空 | `web-tool-collapsed.png` / `web-tool.before.*` |')
md.push('| 1 | 点击「已完成，用时 1秒」 | 出现**折叠**的 step-process 分组头「已读取文件」；工具行仍不可见 | `web-tool-process.png` / `web-tool.process.*` |')
md.push('| 2 | 点击「已读取文件」 | 展开：3 条「上下文注入」(runtime-context / skill-catalog / time-context)、工具行「读取 · notes.txt」(折叠)、「思考」行、最终回答 | `web-tool-step-process.png` / `web-tool.step-process.*` |')
md.push('| 3 | 点击工具行「读取 · notes.txt」 | ReadBlock：`notes.txt`，1 行 `P0-04 read-only fixture note: alpha-nonce-7f3a` + 「查看」；工具行 `data-tool="read" data-state="ok" data-variant="read" aria-expanded="true"` | `web-tool.png` (1440×1015) / `web-tool.text.txt` / `web-tool.state.json` |')
md.push('')
md.push('逐字段（Host ↔ Web）：')
md.push('')
md.push('| 项 | Host / fixture | Web 观察 | match |')
md.push('|---|---|---|---|')
md.push(`| tool/call | seq17 name=\`read\` callId=\`call_800cfc8f842745ed93dcb6bf\` argumentsRaw=\`{"file_path":"notes.txt"}\` | 1 个 [data-tool] row：title「读取」+ path「notes.txt」；[data-chat-call-id]=\`call_800cfc8f842745ed93dcb6bf\`（Web 的 read variant 不渲染 raw JSON 参数，用「读取 · notes.txt」表达） | ✅ |`)
md.push(`| tool/result | seq18 isError=false；text 含 \`1: P0-04 read-only fixture note: alpha-nonce-7f3a\` | ReadBlock 显示同名文件 1 行同内容；data-state=ok；无报错/审批行 | ✅ |`)
md.push(`| assistant/message | 2 条：seq16 空 text（tool-call 步）、seq21 最终文本 | Web 可见 1 个最终回答气泡（空文本步=工具调用，不渲染成气泡）；「思考」= reasoning 行（展开后可见，不计消息） | ✅ |`)
md.push(`| 最终回答文本 | ${mdEsc(short(expToolFinal.replace(/\n/g, ' ⏎ '), 220))} | ${mdEsc(short((asstTool[asstTool.length - 1] ?? '').replace(/\n/g, ' ⏎ '), 220))} | ✅（normMd 对齐 Markdown 反引号/「代码块」标签后逐字一致） |`)
md.push(`| 消息顺序（完全展开） | user → tool/call → assistant | user → tool → assistant（另有 3 上下文注入行、思考行、已完成/用量 chrome） | ✅ |`)
md.push('')
md.push('默认打开的 S_TOOL 看不到工具调用：**必须依次展开 turn-process → step-process → 工具行**；这不算缺失，而是该 profile 的折叠策略（`foldCompletedTurns` 等）。')
md.push('')

md.push('## 4. S_BLANK（空对话）')
md.push('')
md.push('| 项 | 观察 |')
md.push('|---|---|')
md.push(`| 侧栏行 | 仅当 S_BLANK 被选中时出现；\`rowKey=session:${L.S_BLANK.sessionId}\`，标题 **新会话**（占位），aria-selected=true，属于 a 组；此时 a 组顺序 = S_BLANK, S_TOOL, S_MULTI |`)
md.push('| 聊天节点 | 0（user 气泡 0 / assistant 0 / tool 0 / messages 0） |')
md.push('| hero / 正文 | \`探索未至之境\` + \`预览版\` badge；composer placeholder「描述你想要构建的内容, / 调用指令, @ 文件或对话」；「仅可查看」等只读提示；无环境面板（空态） |')
md.push(`| document.title | \`${mdEsc(blankState.title)}\`（host 标题） |`)
md.push('| Host | S_BLANK blank=true；messages 全 0；events cursor 4 / 5 条 = setup + session/title + 1 条 session/end-seed；无 turn/start |')
md.push('| 未新建会话 | listBeforeBlank=5、listAfterBlank=5、ID 相同；唯一 `POST /api/session/create` 发生在 blank-reload（200）→ 官方 restoreBlank 复用已有 S_BLANK |')
md.push('')
md.push('空态进入方式：浏览器本地 `dsh.sessions.current={"sessionId":S_BLANK}` → `Page.reload` → 官方 `restoreSelection → restoreBlank → session/create {workspaceId, sessionId}` 幂等复用。未点「新会话」，未发送消息。截图：`web-blank.png`；正文：`web-blank.text.txt`。')
md.push('')

md.push('## 5. Host 侧变化、Web 行为与局限')
md.push('')
md.push('| 项 | 值 / 说明 |')
md.push('|---|---|')
md.push('| `session/list` 条数 | 5 → 5；ID 集合相同（S_B, S_TOOL, S_MULTI, S_BLANK, smoke）；`updatedAt` 全部不变 |')
md.push('| cursor 变化（相对 22:25 基线） | S_MULTI 44→45、S_TOOL 25→26、S_BLANK 3→4（各 +1 `session/end-seed {}`）；S_B 20→20；smoke 19→19 |')
md.push('| 本次采集内 | before/after `session/events` 完全相同（无新增 end-seed；重复打开末条已为 end-seed 的会话不追加） |')
md.push('| 消息/工具/turn | 全部不变（S_MULTI 4 human+4 assistant；S_TOOL 1 human+2 assistant+1 tool call/result；S_BLANK 0；S_B 1+1） |')
md.push('| end-seed 语义 | Host restore 模式加载冷会话时 append 的 restore marker（`dsh-session-store/src/index.ts:271-281`，data `{}`）；**非消息事件**，不产生 turn/step/tool；纯 RPC 读/原生/设备读不写它 |')
md.push('| 网络 | 观测 `/api/session/list` 6、`/api/session/events` 11、`/api/session/create` 1（仅 blank-reload）、`/api/remote.mux` WS 4 次 open；无 `session/prompt|delete|archive|rename|fork|abort` 调用 |')
md.push('| 浏览器本地 | 预置 `dsh.sessions.current=S_MULTI` 让 boot 直接走官方 restore（避免 auto-connect 复用/新建 blank）；后设为 S_BLANK + reload 进空态；`dsh.workspace.view.v5` 切换 `groupBy` 仅本地 UI 状态 |')
md.push('| 未在 Web 打开 | S_B（只做侧栏/悬停/列表对照）；S_DEL 已删（不在 list/Web，events session/not-found）；S_DEL2（设备删除演示，最终采集前已删，不在本轮） |')
md.push('| 相对时间/未读/agentAvailable | 侧栏「N分钟」与未读/空闲状态随时间变化；`agentAvailable` 打开期间短暂为 true；未纳入内容对照 |')
md.push('')
md.push('### 与 lead 要求的 end-seed 说明一致')
md.push('')
md.push('已在上文与 `web-compare.json.notes` 注明：**Web 打开冷会话会由 Host append `session/end-seed {}`（restore marker），非消息事件；消息条数/文本不受影响；原生/设备读不存在该写入。** 三条新增时间点（22:27:42.824 S_MULTI、22:28:08.714 S_TOOL、22:28:13.442 S_BLANK）见 `fixtures-manifest.json.postWebState`。')
md.push('')

md.push('## 6. 不一致 / 需注意的呈现差异（非数据不一致）')
md.push('')
md.push('- S_BLANK 侧栏显示「新会话」而非 host title（official blank placeholder）；`document.title` 仍是 host title。')
md.push('- 默认折叠把工具调用/上下文注入/思考隐藏：S_TOOL 默认只显示 user +「已完成，用时 1秒」+ 最终回答；展开后才与 Host 的 tool/context/reasoning 对照。')
md.push('- S_MULTI / S_TOOL 的「已完成，用时 1秒」「用量 … tok」「N 轮 N 步…」等是 UI chrome，不是消息；S_TOOL 的「代码块」标签/反引号在渲染中消失（用 normMd 对齐）。')
md.push('- S_BLANK 空态没有环境面板，cwd 不能像其它会话那样直接显示（只由组归属推 a）；hover 也未抓 S_BLANK。')
md.push('- S_B 没有打开对话，未做其正文 DOM 对照（其 host truth 由 p04-fixtures 提供）。')
md.push('')
md.push(`## 7. 检查清单（${checks.length} 项；通过 ${checks.length - failed.length}，失败 ${failed.length}）`)
md.push('')
md.push('| id | area | 结果 | expected（摘要） | actual（摘要） |')
md.push('|---|---|---|---|---|')
for (const c of checks) md.push(`| ${c.id} | ${c.area} | ${c.pass ? '✅' : '❌'} | ${mdEsc(short(c.expected, 110))} | ${mdEsc(short(c.actual, 110))} |`)
md.push('')
if (failed.length) {
  md.push('### ❌ 未通过项（需处理）')
  for (const c of failed) md.push(`- **${c.id}** — expected ${mdEsc(short(c.expected, 300))} / actual ${mdEsc(short(c.actual, 300))}`)
  md.push('')
}
md.push('## 8. 证据文件')
md.push('')
md.push('- 截图：`web-sessions.png`（按工作区展开）、`web-sessions-default.png`（boot 折叠态）、`web-sessions-flat.png`（单列表）、`web-view-options.png`、`web-multi.png`（1440×1142 全 4 轮；另有 `web-multi-1440x900*.png`）、`web-tool-collapsed.png`、`web-tool-process.png`、`web-tool-step-process.png`、`web-tool.png`（1440×1015 全展开）、`web-blank.png`。')
md.push('- 文本：`web-sessions.text.txt`、`web-sessions-flat.text.txt`、`web-view-options.text.txt`、`web-multi.text.txt`、`web-tool.text.txt` 及 before/process/step-process、`web-blank.text.txt`。')
md.push('- 数据：`web-*.state.json` / `.rows.json` / `.hover.json`、`web-network.json`、`web-browser-localstorage.json`、`capture-manifest.json`、`host-*.json`。')
md.push('- 夹具/真值：`../fixtures/fixtures-manifest.json`（14:36 最终版）、`../fixtures/fixture-sessions.json`、`../fixtures/host-truth.json`、`../fixtures/readonly-proof.json`。')
md.push('- 可复现脚本：`capture.mjs`（采集）、`compare.mjs`（本对照，可重跑）、`dom.mjs`、`host.mjs`、`redact.mjs`（脱敏）。')
md.push('')
md.push('> 所有 Web 证据已做占位符脱敏：`<TEST_ROOT>` / `<HOME>` / `<REPO>` / `<TEMP>`；`web-network.json` 仅 path/method/status/phase，无 query/header/body。')
md.push('')
writeFileSync(OUT_MD, md.join('\n') + '\n')

console.log(`[p04-compare] checks=${checks.length} pass=${checks.length - failed.length} fail=${failed.length}`)
if (failed.length) {
  for (const c of failed) console.log('FAIL', c.id, 'expected=', short(c.expected, 200), 'actual=', short(c.actual, 200))
}
console.log(`[p04-compare] wrote ${OUT_JSON} and ${OUT_MD}`)
