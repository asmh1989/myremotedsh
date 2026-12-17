#!/usr/bin/env node
/**
 * P0-06 RUN-07 — computer-side comparison in the official Web UI.
 * Read-only observation of the SAME session that the HarmonyOS native view
 * drove. A throwaway Edge profile opens the isolated owner URL (owner URL and
 * token stay in memory; never printed/written), expands the sidebar workspace
 * groups, clicks the session row, and extracts the rendered conversation DOM.
 * No typing / sending / renaming / deleting is done by this script.
 *
 * Known Host behavior: opening a cold session in the Web UI can append
 * `session/end-seed`; the caller re-runs readback with --stage after-web
 * afterwards and reports cursor/records delta honestly.
 *
 * Usage:
 *   node tools/native-p06/web-compare.mjs --session <sessionId> \
 *      --out-dir artifacts/native/P0-06/web
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchPage, sleep } from '../inventory/lib/cdp.mjs';
import { EXTRACT_APP_STATE } from '../../artifacts/native/P0-04/web/dom.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const argv = process.argv.slice(2);
function arg(name, fallback) { const i = argv.indexOf(name); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback; }
const runtimeDir = resolve(arg('--runtime', join(tmpdir(), 'dsh-native-p04')));
const outDir = resolve(arg('--out-dir', join(REPO, 'artifacts', 'native', 'P0-06', 'web')));
const sessionId = arg('--session', '');
const firstText = arg('--first-text', 'P0-06-a7c31f');
const secondPrefix = arg('--second-prefix', 'P0-06 长文本（RUN-04）');
const toolPrefix = arg('--tool-prefix', '请用只读工具读取当前目录的 p06-note.txt');
const nonce = arg('--note-nonce', 'P0-06-ONLY-READ-NONCE-4b9e');
const hostFalseMatch = arg('--host-readback', join(REPO, 'artifacts', 'native', 'P0-06', 'host', 'readback-04-final.json'));
const debugPort = Number(arg('--debug-port', '9356'));
const profileDir = resolve(arg('--profile-dir', join(tmpdir(), 'dsh-p06-web-edge')));
const WIDTH = 1440;
const HEIGHT = 1000;
if (!sessionId) throw new Error('--session is required');
mkdirSync(outDir, { recursive: true });

const ownerUrl = readFileSync(join(runtimeDir, 'owner-url.txt'), 'utf8').trim();
let ownerToken = '';
try { ownerToken = new URL(ownerUrl).searchParams.get('token') ?? ''; } catch { /* ignore */ }
if (!/^https?:\/\//.test(ownerUrl) || !ownerToken) throw new Error('owner-url unreadable');
const host = existsSync(hostFalseMatch) ? JSON.parse(readFileSync(hostFalseMatch, 'utf8')) : null;

function redact(value) {
  if (typeof value !== 'string') return value;
  return value
    .split(ownerUrl).join('<OWNER_URL>')
    .split(ownerToken).join('<OWNER_TOKEN>')
    .split(runtimeDir).join('<RUNTIME>')
    .split(join(tmpdir(), 'dsh-p0-test', 'native-p04')).join('<TEST_ROOT>')
    .split(tmpdir()).join('<TEMP>')
    .split('C:\\Users\\sun\\AppData\\Local\\Temp\\dsh-p0-test\\native-p04').join('<TEST_ROOT>');
}
function redactDeep(value) {
  if (Array.isArray(value)) return value.map(redactDeep);
  if (value && typeof value === 'object') { const o = {}; for (const [k, v] of Object.entries(value)) o[k] = redactDeep(v); return o; }
  return redact(value);
}
function killProfileEdge() {
  if (process.platform !== 'win32') return;
  try {
    const cmd = `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${profileDir.replace(/'/g, "''")}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { stdio: 'ignore', timeout: 8_000 });
  } catch { /* ignore */ }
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
    })()`);
    if (!clicked) return;
    await sleep(700);
  }
}

const steps = [];
function step(name, ok, detail) { steps.push({ name, ok: !!ok, at: new Date().toISOString(), ...(detail === undefined ? {} : { detail: redact(String(detail)).slice(0, 500) }) }); }
const warnings = [];
let browser = null;
let exitCode = 0;
const startedAt = new Date().toISOString();
let state = null;
try {
  killProfileEdge();
  try { rmSync(profileDir, { recursive: true, force: true }); } catch { /* ignore */ }
  mkdirSync(profileDir, { recursive: true });
  browser = await launchPage({ debugPort, profileDir, width: WIDTH, height: HEIGHT, keepProfile: true });
  const page = browser;

  await page.navigate(ownerUrl);
  await page.waitFor(`document.title.includes('DeepSeek Harness') && document.body.innerText.length > 20`, 30_000, 'app boot');
  await sleep(900);
  await dismissOnboarding(page);
  await sleep(600);
  await page.waitFor(`!!document.querySelector('[data-slot="sidebar"]')`, 15_000, 'sidebar');
  await sleep(1200);
  step('boot+login via owner URL', true, 'sidebar present');

  let foundRow = false;
  for (let round = 0; round < 10; round += 1) {
    const expanded = await page.evaluate(`(() => {
      const collapsed = [...document.querySelectorAll('[data-row-key^="workspace:"]')].filter((x) => x.getAttribute('aria-expanded') === 'false');
      let n = 0; for (const el of collapsed) { el.click(); n += 1; }
      return { collapsed: collapsed.length, clicked: n };
    })()`);
    await sleep(450);
    const exists = await page.evaluate(`!!document.querySelector('[data-row-key="session:${sessionId}"]')`);
    if (exists) { foundRow = true; break; }
    if (expanded.collapsed === 0 && round > 2) break;
  }
  if (!foundRow) {
    const keys = await page.evaluate(`JSON.stringify([...document.querySelectorAll('[data-row-key]')].map((e) => e.getAttribute('data-row-key')))`);
    throw new Error('session row not found in sidebar: ' + keys.slice(0, 400));
  }
  step('expand sidebar workspace groups and find session row', true);
  const clicked = await page.evaluate(`(() => { const el = document.querySelector('[data-row-key="session:${sessionId}"]'); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true; })()`);
  if (!clicked) throw new Error('row click failed');
  await page.waitFor(`(() => { const c = document.querySelector('[data-conversation-content]'); return !!c && c.getAttribute('data-conversation-session') === ${JSON.stringify(sessionId)}; })()`, 25_000, 'conversation for session');
  await sleep(1800);
  try { await page.waitFor(`document.querySelectorAll('[data-chat-flow-kind="user"]').length >= 3`, 12_000, '3 user nodes'); } catch (e) { warnings.push('wait user nodes: ' + e.message); }
  await sleep(600);
  step('open session row + conversation DOM', true);

  state = JSON.parse(await page.evaluate(EXTRACT_APP_STATE));
  await page.screenshot(join(outDir, 'web-p06-conversation.png'));
  step('screenshot web-p06-conversation.png', true);

  await page.evaluate(`(() => { const s = document.querySelector('[data-conversation-scroll]'); if (s) s.scrollTop = 0; })()`);
  await sleep(400);
  await page.screenshot(join(outDir, 'web-p06-conversation-top.png'));
  await page.evaluate(`(() => { const s = document.querySelector('[data-conversation-scroll]'); if (s) s.scrollTop = s.scrollHeight; })()`);
  await sleep(500);
  await page.screenshot(join(outDir, 'web-p06-conversation-bottom.png'));
  step('screenshots top/bottom', true);

  const conv = state.conversation ?? {};
  const userNodes = (conv.userNodes ?? []).filter((u) => u.bubbleText !== null || u.text);
  const userBubbleTexts = userNodes.map((u) => (u.bubbleText ?? u.text ?? '').trim()).filter(Boolean);
  const toolNodes = (conv.nodes ?? []).filter((n) => n.kind === 'tool-call');
  const errorNodes = (conv.nodes ?? []).filter((n) => n.kind === 'turn-error');
  const msgRoleCounts = (conv.messages ?? []).reduce((acc, m) => { acc[m.role] = (acc[m.role] || 0) + 1; return acc; }, {});
  const bodyText = state.bodyText ?? '';
  const userExpected = host?.summary?.userPromptTexts ?? [];
  const hostTitle = host?.sessionListItem?.item?.title ?? null;
  const rowInfo = (state.rows ?? []).find((r) => r.rowKey === `session:${sessionId}`) ?? null;

  const norm = (s) => String(s ?? '').replace(/\r\n/g, '\n').trim();
  const cmp = (s) => norm(s).replace(/[`*]/g, '').replace(/\s+/g, ' ').trim();
  const expectedUsers = userExpected.length ? userExpected : [firstText];
  const userMatch = expectedUsers.map((exp) => userBubbleTexts.some((t) => norm(t) === norm(exp)));
  const uniqueUsers = [...new Set(userBubbleTexts.map((t) => norm(t)))];
  const firstAssistantExact = host?.rounds?.first?.finalAssistant?.text ?? '';
  const toolAssistantExact = host?.rounds?.tool?.finalAssistant?.text ?? '';
  const visibleAssistantTexts = (conv.messages ?? []).filter((m) => m.role === 'assistant').map((m) => norm(m.text));
  const allAssistantVisible = visibleAssistantTexts.join('\n');
  const turnProcessNodes = (conv.nodes ?? []).filter((n) => n.kind === 'turn-process');
  const turn2Process = turnProcessNodes.find((n) => String(n.turn) === '2') ?? null;
  const stoppedVisible = bodyText.includes('已停止') || bodyText.includes('本轮已停止') || errorNodes.some((n) => /已停止|stopped|aborted/i.test(n.text ?? ''));
  const turn2Stopped = turn2Process !== null && /已停止/.test(turn2Process.text ?? '');
  const turn1Turn3Done = turnProcessNodes.filter((n) => ['1', '3'].includes(String(n.turn))).every((n) => /已完成/.test(n.text ?? ''));
  const nonceVisible = bodyText.includes(nonce);
  const toolReadVisible = (conv.toolRows ?? []).some((t) => /read/i.test(t.tool ?? '') || /p06-note\.txt/.test(t.text ?? '') || /p06-note\.txt/.test(t.outerHTML ?? ''));
  const anyRead = (conv.toolRows ?? []).map((t) => ({ tool: t.tool, state: t.state, visible: t.visible, text: String(t.text ?? '').slice(0, 160) }));

  const checks = [
    { name: 'Web conversation belongs to the same sessionId', ok: conv.sessionAttr === sessionId, actual: conv.sessionAttr ?? null, expected: sessionId },
    { name: 'Web sidebar row exists for session', ok: rowInfo !== null, actual: rowInfo ? rowInfo.rowKey : null, expected: `session:${sessionId}` },
    { name: 'Web sidebar row title equals host list title', ok: rowInfo !== null && norm(rowInfo.titleText ?? rowInfo.rowText) === norm(hostTitle), actual: rowInfo ? (rowInfo.titleText ?? rowInfo.rowText) : null, expected: hostTitle },
    { name: 'Web shows exactly 3 user bubbles (no duplicates)', ok: userBubbleTexts.length === 3 && uniqueUsers.length === 3, actual: { count: userBubbleTexts.length, unique: uniqueUsers.length }, expected: { count: 3, unique: 3 } },
    { name: 'Web user bubbles match the 3 host prompt texts', ok: userMatch.length === 3 && userMatch.every(Boolean), actual: userMatch, expected: [true, true, true] },
    { name: 'Web shows the first completed assistant answer (markdown-stripped compare)', ok: firstAssistantExact.length > 0 && cmp(allAssistantVisible).includes(cmp(firstAssistantExact).slice(0, 70)), actual: visibleAssistantTexts.map((t) => t.slice(0, 70)), expected: cmp(firstAssistantExact).slice(0, 70) },
    { name: 'Web shows stopped-round marker (已停止 in body or turn process)', ok: stoppedVisible, actual: { turn2Process: turn2Process ? turn2Process.text : null, bodyHasMarker: bodyText.includes('已停止') }, expected: true },
    { name: 'Web turn 2 process is 已停止 and turns 1/3 are 已完成', ok: turn2Stopped && turn1Turn3Done, actual: turnProcessNodes.map((n) => ({ turn: n.turn, text: n.text })), expected: 'turn2=已停止; turn1,3=已完成' },
    { name: 'Web shows the read-only nonce result', ok: nonceVisible, actual: nonceVisible, expected: true },
    { name: 'Web shows a read tool row for p06-note.txt', ok: toolReadVisible, actual: anyRead, expected: true },
    { name: 'Web message sequence has 3 user entries', ok: (conv.messages ?? []).filter((m) => m.role === 'user').length === 3, actual: (conv.messages ?? []).filter((m) => m.role === 'user').length, expected: 3 },
    { name: 'Web shows only known chat node kinds', ok: (conv.nodes ?? []).every((n) => ['user', 'steering', 'assistant-step', 'tool-call', 'turn-error', 'turn-process', 'turn-tail', 'context', 'reasoning'].includes(n.kind) || /assistant/.test(n.kind ?? '')), actual: [...new Set((conv.nodes ?? []).map((n) => n.kind))], expected: 'known kinds' },
    { name: 'Web shows the final read-only answer text (nonce + linearizability)', ok: visibleAssistantTexts.some((t) => t.includes(nonce) && /线性一致性/.test(t)), actual: visibleAssistantTexts.map((t) => t.length), expected: 'nonce + 线性一致性' },
  ];
  const failed = checks.filter((c) => !c.ok);
  const result = {
    schema: 'dsh-native-p06/web-compare@1',
    generatedAt: new Date().toISOString(),
    startedAt,
    sessionId,
    mode: 'official Web UI, throwaway Edge profile, headless CDP; read-only observation (script did not type/send/rename/archive/delete)',
    ownerUrlRedacted: '<OWNER_URL>',
    hostCompare: {
      title: hostTitle,
      cursorAtFinalReadback: host?.summary?.cursor ?? null,
      userPromptTexts: userExpected,
      turnEndKinds: host?.summary?.turnEndKinds ?? null,
      jsonlSha256: host?.hostTruth?.sha256 ?? null,
    },
    web: {
      documentTitle: state.title,
      pathname: state.pathname,
      viewport: state.viewport,
      headerText: conv.headerText ?? null,
      sessionAttr: conv.sessionAttr ?? null,
      contentPhase: conv.contentPhase ?? null,
      row: rowInfo ? { rowKey: rowInfo.rowKey, titleText: rowInfo.titleText, rowText: rowInfo.rowText, ariaSelected: rowInfo.ariaSelected } : null,
      userNodeCount: userNodes.length,
      userBubbleTexts: userBubbleTexts.map((t) => t.slice(0, 300)),
      messageRoleCounts: msgRoleCounts,
      assistantVisibleExcerpts: visibleAssistantTexts.map((t) => t.slice(0, 200)),
      errorNodes: errorNodes.map((n) => ({ kind: n.kind, turn: n.turn, text: String(n.text ?? '').slice(0, 200), visible: n.visible })),
      turnProcess: turnProcessNodes.map((n) => ({ turn: n.turn, text: n.text, visible: n.visible })),
      toolRows: anyRead,
      nodeKindCounts: (conv.nodes ?? []).reduce((acc, n) => { acc[n.kind] = (acc[n.kind] || 0) + 1; return acc; }, {}),
      bodyTextLength: bodyText.length,
    },
    checks,
    warnings,
    steps,
    pass: failed.length === 0,
  };
  writeFileSync(join(outDir, 'web-compare.json'), JSON.stringify(redactDeep(result), null, 2) + '\n');
  writeFileSync(join(outDir, 'web-state.json'), JSON.stringify(redactDeep({
    capturedAt: new Date().toISOString(),
    note: 'raw EXTRACT_APP_STATE from P0-04 dom.mjs, redacted; read-only DOM snapshot of the P0-06 session in official Web UI',
    state,
  }), null, 2) + '\n');
  const lines = [
    '# P0-06 RUN-07 official Web UI (read-only) — same session as native run',
    `# capturedAt: ${new Date().toISOString()}`,
    `# sessionId: ${sessionId}`,
    `# title: ${state.title}`,
    `# conversation session attr: ${conv.sessionAttr}`,
    `# sidebar title: ${rowInfo ? (rowInfo.titleText ?? rowInfo.rowText) : '(missing)'}`,
    `# user bubbles: ${userBubbleTexts.length}`,
    `# message roles: ${JSON.stringify(msgRoleCounts)}`,
    '',
    '--- user bubbles ---',
    ...userBubbleTexts.map((t, i) => `[${i + 1}] ${t}`),
    '',
    '--- visible assistant excerpts ---',
    ...visibleAssistantTexts.map((t, i) => `[${i + 1}] ${t.slice(0, 500)}`),
    '',
    '--- body text (redacted) ---',
    redact(bodyText),
  ];
  writeFileSync(join(outDir, 'web-conversation.txt'), lines.join('\n') + '\n');
  console.log(`[p06 web] ${failed.length === 0 ? 'PASS' : 'FAIL'} (${checks.length - failed.length}/${checks.length}) userBubbles=${userBubbleTexts.length} roles=${JSON.stringify(msgRoleCounts)} stopped=${stoppedVisible} nonce=${nonceVisible} read=${toolReadVisible} -> ${outDir}`);
  for (const f of failed) console.log('  FAILED:', f.name, 'actual=', JSON.stringify(f.actual), 'expected=', JSON.stringify(f.expected));
  if (warnings.length) console.log('  warnings:', warnings.join(' | '));
  if (failed.length > 0) exitCode = 1;
} catch (error) {
  const msg = redact(String(error?.stack ?? error));
  steps.push({ name: 'fatal', ok: false, at: new Date().toISOString(), detail: msg.slice(0, 1500) });
  writeFileSync(join(outDir, 'web-compare.json'), JSON.stringify(redactDeep({ schema: 'dsh-native-p06/web-compare@1', generatedAt: new Date().toISOString(), sessionId, pass: false, error: msg, steps }), null, 2) + '\n');
  console.error('[p06 web] FAILED:', msg.slice(0, 1200));
  exitCode = 1;
} finally {
  try { if (browser) await browser.close(); } catch { /* ignore */ }
  await sleep(500);
  killProfileEdge();
  try { rmSync(profileDir, { recursive: true, force: true }); } catch { /* ignore */ }
}
process.exitCode = exitCode;
