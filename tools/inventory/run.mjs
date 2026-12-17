#!/usr/bin/env node
/**
 * P0-01 Web workbench reproducible capture (zero npm dependencies).
 *
 * Starts (or reuses) an isolated official `dsh web` instance, drives a real
 * headless Edge over CDP, walks the no-model workbench flow and writes
 * redacted screenshots + innerText + control/overlay snapshots.
 *
 * Usage:
 *   node tools/inventory/run.mjs --runtime "%TEMP%\dsh-native-inventory" --out artifacts/native/P0-01/web/repro
 *
 * - Never prints/persists owner URL, token or cookie. Token text is replaced
 *   with `<已脱敏>` in-page before the remote-connection screenshot.
 * - Host paths are replaced with `<default-workspace>` / `%TEMP%/...` in-page
 *   before capture and again through lib/redact.mjs for every text/JSON dump.
 * - Uses only the project's own e2e start/stop helpers + Node 24 built-ins.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launchPage, sleep } from './lib/cdp.mjs'
import { CONTROLS_EXPR, OVERLAYS_EXPR, PAGE_INFO_EXPR, ROOT_SCOPES_EXPR, SLOT_SCOPES_EXPR } from './lib/inspect.mjs'
import { redactText, redactValue } from './lib/redact.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..', '..')
const args = process.argv.slice(2)
function arg(name, fallback) {
  const i = args.indexOf(name)
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback
}
const runtime = resolve(arg('--runtime', join(tmpdir(), 'dsh-native-inventory')))
const out = resolve(arg('--out', join(REPO, 'artifacts', 'native', 'P0-01', 'web', 'repro')))
const host = arg('--host', '2.0.1.3')
const port = arg('--port', '3081')
const origin = `http://${host}:${port}`
const fixture = join(runtime, 'fixtures', 'demo-workspace')
const ownerFile = join(runtime, 'owner-url.txt')
const debugPort = Number(arg('--debug-port', '9343'))
const steps = []
const captured = []

function log(message) { console.log(`[inventory] ${message}`) }
function stepError(name, error) { steps.push({ name, ok: false, error: String(error?.message ?? error).slice(0, 400) }); console.warn(`[inventory] step failed: ${name}: ${error?.message ?? error}`) }
function stepOk(name) { steps.push({ name, ok: true }) }

function ensureFixture() {
  mkdirSync(join(fixture, 'docs'), { recursive: true })
  mkdirSync(join(fixture, 'src'), { recursive: true })
  mkdirSync(join(fixture, '中文目录'), { recursive: true })
  writeFileSync(join(fixture, 'README.md'), '# Demo Workspace\n\nP0-01 inventory fixture. Not real user data.\n')
  writeFileSync(join(fixture, 'src', 'app.ts'), "export const greeting = 'hello from fixture'\n")
  writeFileSync(join(fixture, 'docs', 'notes.md'), '# Notes\n\n- item one\n- item two\n')
  writeFileSync(join(fixture, '中文目录', '说明.txt'), 'fixture\n')
}

/** In-page DOM redaction: host paths are replaced before taking a screenshot. */
const DOM_REDACT = [
  '(() => {',
  "  const repl = s => s.replace(/C:\\\\Users\\\\sun\\\\AppData\\\\Local\\\\Temp\\\\dsh-native-inventory/g, '%TEMP%\\\\dsh-native-inventory')",
  "    .replace(/C:\\\\Users\\\\sun\\\\Documents\\\\deepseek-harness\\\\default-workspace/g, '<default-workspace>')",
  "    .replace(/C:\\\\Users\\\\sun/g, '%USERPROFILE%');",
  '  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n = 0, c;',
  "  while ((c = w.nextNode())) { if (c.nodeValue && c.nodeValue.includes('Users\\\\sun')) { c.nodeValue = repl(c.nodeValue); n += 1 } }",
  '  // The file-tree header splits the path across several text nodes; replace the deepest container too.',
  "  for (const el of [...document.querySelectorAll('div,span')].filter(e => !e.querySelector('button') && e.textContent.includes('deepseek-harness')).sort((a, b) => a.textContent.length - b.textContent.length)) {",
  "    el.textContent = '<default-workspace>'; n += 1; break;",
  '  }',
  '  return n;',
  '})()',
].join('\n')

let browser = null
let startedHere = false
try {
  ensureFixture()
  mkdirSync(out, { recursive: true })

  if (!existsSync(ownerFile) || !readFileSync(ownerFile, 'utf8').trim()) {
    log('starting isolated dsh web instance (fresh runtime)')
    const started = spawnSync(process.execPath, [join(REPO, 'tools', 'e2e', 'start-dsh-web.mjs'), '--host', host, '--port', port, '--runtime', runtime], { stdio: 'inherit', timeout: 90_000 })
    if (started.status !== 0) throw new Error('start-dsh-web failed')
    startedHere = true
  } else {
    log('reusing instance recorded by owner-url.txt in runtime')
  }
  const ownerUrl = readFileSync(ownerFile, 'utf8').trim()

  browser = await launchPage({ debugPort, profileDir: join(tmpdir(), 'dsh-native-inventory-repro-edge'), width: 1440, height: 900 })
  const page = browser

  const snap = async (name) => {
    await page.evaluate(DOM_REDACT).catch(() => {})
    await sleep(150)
    const info = JSON.parse(await page.evaluate(PAGE_INFO_EXPR))
    const overlays = JSON.parse(await page.evaluate(OVERLAYS_EXPR))
    const controls = JSON.parse(await page.evaluate(CONTROLS_EXPR))
    await page.screenshot(join(out, `${name}.png`))
    writeFileSync(join(out, `${name}.text.txt`), redactText(info.text))
    writeFileSync(join(out, `${name}.snap.json`), JSON.stringify(redactValue({ name, info, overlays, controls }), null, 2) + '\n')
    captured.push(name)
    log(`captured ${name}`)
  }
  const clickText = async (text, mode = 'exact', nth = 0) => page.evaluate(`(() => {
    const l = [...document.querySelectorAll('button,[role=button],[role=menuitem],[role=option],a')].filter(b => {
      if (b.offsetParent === null && getComputedStyle(b).position !== 'fixed') return false;
      const t = b.innerText.trim().replace(/\\s+/g, ' ');
      return ${mode === 'exact' ? `t === ${JSON.stringify(text)}` : `t.startsWith(${JSON.stringify(text)})`};
    });
    const b = l[${nth}]; if (b) { b.click(); return true } return false;
  })()`)
  const clickAria = async (aria, nth = 0) => page.evaluate(`(() => {
    const l = [...document.querySelectorAll('button,[role=button]')].filter(b => b.getAttribute('aria-label') === ${JSON.stringify(aria)});
    const b = l[${nth}]; if (b) { b.click(); return true } return false;
  })()`)
  const clickAriaPrefix = async (prefix) => page.evaluate(`(() => {
    const l = [...document.querySelectorAll('button,[role=button]')].filter(b => (b.getAttribute('aria-label') || '').startsWith(${JSON.stringify(prefix)}));
    const b = l[0]; if (b) { b.click(); return true } return false;
  })()`)
  const clickCss = async (selector) => page.evaluate(`(() => { const b = document.querySelector(${JSON.stringify(selector)}); if (b) { b.click(); return true } return false })()`)
  const key = async (k, modifiers = []) => {
    const MODS = { alt: 1, ctrl: 2, meta: 4, shift: 8 }
    let mask = 0
    for (const m of modifiers) mask |= MODS[m] ?? 0
    const map = { Escape: ['Escape', 27], Enter: ['Enter', 13], Tab: ['Tab', 9], '/': ['Slash', 191], ',': ['Comma', 188], '`': ['Backquote', 192] }
    let [code, vk] = map[k] ?? (k.length === 1 && /[a-z]/i.test(k) ? ['Key' + k.toUpperCase(), k.toUpperCase().charCodeAt(0)] : [k, 0])
    await page.press(k, { modifiers: mask, code, windowsVirtualKeyCode: vk })
    await sleep(120)
  }
  const esc = async () => { await key('Escape'); await key('Escape') }
  const scrollBottom = async () => page.evaluate(`(() => { const e = [...document.querySelectorAll('*')].find(x => x.scrollHeight > x.clientHeight + 50 && getComputedStyle(x).overflowY !== 'visible'); if (e) { e.scrollTop = e.scrollHeight; return true } return false })()`)
  const waitText = (text, timeoutMs = 15000) => page.waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`, timeoutMs, text)

  // ── A. boot / onboarding ────────────────────────────────────────────────
  await page.navigate(ownerUrl)
  await page.waitFor(`document.title === 'DeepSeek Harness' && document.body.innerText.length > 20`, 30_000, 'app boot')
  await sleep(900)
  await snap('01-preview-notice')
  await clickText('继续'); await sleep(700)
  await snap('02-start-using-dialog')
  await clickText('添加 API Key'); await sleep(600)
  await snap('03-add-api-key-dialog')
  await clickText('稍后配置'); await sleep(600)
  await snap('04-welcome-empty')
  writeFileSync(join(out, 'dom-markers.json'), JSON.stringify(redactValue({
    plugins: JSON.parse(await page.evaluate(ROOT_SCOPES_EXPR)),
    slots: JSON.parse(await page.evaluate(SLOT_SCOPES_EXPR)),
  }), null, 2) + '\n')

  // ── B. composer / sidebar menus ─────────────────────────────────────────
  await clickAria('请选择模型'); await sleep(500); await snap('05-model-picker-empty'); await esc()
  await clickAria('添加文件或调用指令'); await sleep(500); await snap('06-composer-trigger-menu'); await esc()
  await clickAria('选择工作区'); await sleep(500); await snap('07-workspace-picker'); await esc()
  await clickText('标准模式'); await sleep(500); await snap('08-agent-preset-menu'); await esc()
  await clickAriaPrefix('访问模式'); await sleep(500); await snap('09-permission-preset-menu'); await esc()
  await clickAria('账号菜单'); await sleep(500); await snap('10-account-menu'); await esc()
  await page.evaluate(`(() => { const b = [...document.querySelectorAll('nav[aria-label="全局面板"] button')].find(x => x.getAttribute('aria-label') === '更多'); if (b) b.click() })()`); await sleep(500); await snap('11-sidebar-more-menu'); await esc()

  // ── C. plugins page ─────────────────────────────────────────────────────
  await clickAria('插件'); await sleep(900); await snap('12-plugins-page')
  await scrollBottom(); await sleep(300); await snap('13-plugins-page-bottom')
  await clickAria('查看 子智能体'); await sleep(800); await snap('14-plugin-detail-subagent')
  await clickAria('返回插件'); await sleep(700)
  await clickAria('选择添加插件方式'); await sleep(400); await snap('15-plugin-add-menu')
  await clickText('安装第三方插件', 'prefix'); await sleep(500); await snap('16-plugin-install-dialog'); await esc()
  await clickAria('插件说明'); await sleep(400); await snap('17-plugin-info-tooltip'); await esc()

  // ── D. settings ─────────────────────────────────────────────────────────
  await key(',', ['ctrl', 'alt']); await sleep(800); await snap('18-settings-general')
  await scrollBottom(); await sleep(300); await snap('19-settings-general-bottom')
  await clickText('模型'); await sleep(600); await snap('20-settings-models')
  await clickText('添加模型提供商'); await sleep(500); await snap('21-settings-add-provider')
  await clickText('Agent 预设'); await sleep(600); await snap('22-settings-agent-presets')
  await clickText('远程连接'); await sleep(700)
  await page.evaluate(`(() => { const c = [...document.querySelectorAll('code')].find(x => x.textContent.includes('token=')); if (c) c.textContent = 'http://${host}:${port}/?token=<已脱敏>'; })()`)
  await snap('23-settings-remote-connection')
  await clickText('通用设置'); await sleep(500)
  await clickText('深色'); await sleep(500); await snap('24-settings-theme-dark')
  await clickText('跟随系统'); await sleep(400)
  await clickText('关闭'); await sleep(500)

  // Back to the conversation from the plugin page: the right sidebar guide only
  // exists on the conversation main view, not on the plugin page.
  await page.evaluate(`(() => { const r = document.querySelector('[data-row-key^="session:"]'); if (r) r.click() })()`)
  await sleep(700)

  // ── E. shortcuts ────────────────────────────────────────────────────────
  await key('/', ['ctrl']); await sleep(600); await snap('25-shortcuts-overlay')
  await page.evaluate(`(() => { const s = [...document.querySelectorAll('section')].find(x => x.getAttribute('aria-label') === '应用操作'); if (s) s.scrollTop = s.scrollHeight })()`); await sleep(300)
  await snap('26-shortcuts-overlay-bottom')
  await clickAriaPrefix('修改分栏快捷键'); await sleep(500); await snap('27-shortcut-recording'); await esc()

  // ── F. right sidebar: guide, files(empty), terminal ─────────────────────
  await clickAria('打开右侧边栏'); await sleep(600); await snap('28-rightsidebar-guide')
  await clickText('更多工具'); await sleep(400); await snap('29-rightsidebar-more-tools'); await esc()
  await clickCss('[data-sidebar-right-guide-entry="files"]'); await sleep(900); await snap('30-files-empty-directory')
  await clickAria('新标签页'); await sleep(600); await snap('31-guide-new-tab')
  await page.evaluate(`(() => { const d = document.querySelector('[data-sidebar-right-guide-entry="terminal"]'); const b = d && d.querySelector('button'); if (b) b.click() })()`)
  await sleep(2600); await snap('32-terminal')
  if (!(await clickAria('收起右侧边栏'))) await key('b', ['ctrl', 'shift'])
  await sleep(500)

  // ── G. add workspace through Host directory browser ─────────────────────
  await clickAria('添加工作区'); await sleep(800)
  await clickAria('编辑路径'); await sleep(300)
  await page.click('input[aria-label="编辑路径"]'); await sleep(200)
  await key('a', ['ctrl']); await page.type(fixture); await sleep(200); await key('Enter'); await sleep(1000)
  await snap('33-directory-picker-fixture')
  await clickText('打开'); await sleep(1100); await snap('34-workspace-added')
  await page.hover('[data-row-key^="workspace:"]', 0); await sleep(500); await snap('35-workspace-row-hover')
  await clickAriaPrefix('工作区“demo-workspace”的操作'); await sleep(500); await snap('36-workspace-context-menu'); await esc()

  // ── H. files tree + document preview for fixture ────────────────────────
  await key('p', ['ctrl', 'alt']); await sleep(1200); await snap('37-files-tree-fixture')
  await clickText('README.md'); await sleep(1300); await snap('38-document-preview')
  await clickAria('打开方式'); await sleep(400); await snap('39-preview-renderer-menu'); await esc()
  await clickAria('收起右侧边栏'); await sleep(500)

  // ── I. schedule page ────────────────────────────────────────────────────
  await clickAria('自动化任务'); await sleep(800); await snap('40-schedule-page')
  await clickText('新建自动化任务'); await sleep(600); await snap('41-schedule-new-task')
  await clickText('放弃'); await sleep(500)

  // ── J. send without model -> MISSING_CREDENTIAL ─────────────────────────
  await page.evaluate(`(() => { const r = document.querySelector('[data-row-key^="session:"]'); if (r) r.click() })()`); await sleep(700)
  await clickCss('[data-lexical-editor="true"]'); await sleep(200)
  await page.type('hello-repro'); await sleep(300)
  await clickAria('发送消息'); await sleep(800)
  try { await waitText('处理失败', 20000) } catch { /* error text is still captured if present */ }
  await sleep(700); await snap('42-send-without-model-failure')
  await clickAriaPrefix('会话“'); await sleep(500); await snap('43-session-row-menu'); await esc()
  await clickText('轨迹'); await sleep(700); await snap('44-trajectory-tab')
  await clickText('对话'); await sleep(500)

  // ── K. search / view options ────────────────────────────────────────────
  await clickAria('搜索会话'); await sleep(300); await page.type('hello'); await sleep(500); await snap('45-session-search')
  await key('a', ['ctrl']); await page.type('zzzzz'); await sleep(500); await snap('46-session-search-empty')
  await clickAria('清除搜索'); await sleep(300)
  await clickAria('视图选项'); await sleep(400); await snap('47-view-options-menu'); await esc()

  // ── L. anonymous 401 login page ─────────────────────────────────────────
  await page.cdp.send('Network.clearBrowserCookies')
  await page.navigate(origin + '/')
  await sleep(1400); await snap('48-login-401')
  writeFileSync(join(out, '49-login-401.sanitized.html'), redactText(await page.evaluate('document.documentElement.outerHTML')))
  // Re-login through the one-shot owner URL (never written to disk outside the temp runtime).
  await page.navigate(ownerUrl)
  await page.waitFor(`document.title === 'DeepSeek Harness' && document.body.innerText.length > 20`, 30_000, 're-login boot')
  await sleep(800)
  steps.push({ name: 're-login', ok: true })
} catch (error) {
  stepError('run', error)
} finally {
  if (browser) await browser.close().catch(() => {})
  if (startedHere) {
    try { spawnSync(process.execPath, [join(REPO, 'tools', 'e2e', 'stop-dsh-web.mjs'), '--runtime', runtime], { stdio: 'inherit', timeout: 30_000 }) } catch { /* ignore */ }
  }
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'repro-manifest.json'), JSON.stringify(redactValue({
    generatedAt: new Date().toISOString(),
    origin, runtime: '%TEMP%/dsh-native-inventory', viewport: '1440x900', lang: 'zh-CN',
    note: 'Redacted reproducible capture; see docs/native-web-inventory.md §8.',
    steps, captured,
  }), null, 2) + '\n')
  log(`done: ${captured.length} snapshots, ${steps.filter((s) => !s.ok).length} failed step(s)`)
  process.exitCode = steps.every((s) => s.ok) ? 0 : 1
}
