#!/usr/bin/env node
/**
 * Minimal zero-dependency Edge/Chrome DevTools Protocol driver used by the
 * P0-01 Web workbench inventory. No npm modules; Node 24 global WebSocket/fetch.
 *
 * Nothing here prints or persists cookies, tokens, or launch URLs.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function findBrowser(explicit) {
  const candidates = []
  if (explicit) candidates.push(explicit)
  if (process.env.DSH_PROBE_BROWSER) candidates.push(process.env.DSH_PROBE_BROWSER)
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    )
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge')
  } else {
    candidates.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge')
  }
  for (const candidate of candidates) if (candidate && existsSync(candidate)) return candidate
  throw new Error('No Edge/Chrome found. Pass --browser <path> or set DSH_PROBE_BROWSER.')
}

export class Cdp {
  constructor(ws) {
    this.ws = ws
    this.nextId = 0
    this.pending = new Map()
    this.listeners = new Map()
    ws.addEventListener('message', (event) => {
      let message
      try { message = JSON.parse(String(event.data)) } catch { return }
      if (message.id !== undefined && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) reject(new Error(JSON.stringify(message.error))); else resolve(message.result)
        return
      }
      if (message.method) {
        for (const listener of this.listeners.get(message.method) ?? []) {
          try { listener(message.params) } catch { /* ignore listener errors */ }
        }
      }
    })
  }

  static async connect(url, timeoutMs = 10_000) {
    const ws = new WebSocket(url)
    await new Promise((resolvePromise, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP WebSocket open timed out')), timeoutMs)
      ws.addEventListener('open', () => { clearTimeout(timer); resolvePromise() }, { once: true })
      ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP WebSocket error')) }, { once: true })
    })
    return new Cdp(ws)
  }

  on(method, listener) {
    if (!this.listeners.has(method)) this.listeners.set(method, [])
    this.listeners.get(method).push(listener)
  }

  send(method, params = {}) {
    const id = ++this.nextId
    return new Promise((resolvePromise, reject) => {
      this.pending.set(id, { resolve: resolvePromise, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  close() { try { this.ws.close() } catch { /* ignore */ } }
}

/**
 * Launch a headless Chromium-family browser with a throwaway profile directory
 * and return a Page driver connected to a fresh tab. Proxy is disabled so the
 * LAN address (2.0.1.3) is reachable in this environment.
 */
export async function launchPage(options = {}) {
  const browserPath = findBrowser(options.browser)
  const debugPort = options.debugPort ?? 9333
  const profileDir = options.profileDir ?? join(tmpdir(), 'dsh-native-inventory-edge')
  const width = options.width ?? 1440
  const height = options.height ?? 900
  if (!options.keepProfile) {
    // A previous run may have left a profile; Edge tolerates reuse but we want clean state.
    try {
      const cleanup = `Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${profileDir.replace(/'/g, "''")}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`
      if (process.platform === 'win32') spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cleanup], { stdio: 'ignore', timeout: 8_000 })
    } catch { /* ignore */ }
  }
  mkdirSync(profileDir, { recursive: true })
  const child = spawn(browserPath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--hide-scrollbars',
    '--no-proxy-server', '--proxy-bypass-list=*',
    '--remote-debugging-port=' + String(debugPort),
    `--user-data-dir=${profileDir}`,
    `--window-size=${width},${height}`,
    '--force-device-scale-factor=1',
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true })

  let version
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/version`)
      if (response.ok) { version = await response.json(); break }
    } catch { /* retry */ }
    await sleep(250)
  }
  if (!version) throw new Error('browser CDP endpoint did not become ready')
  const targetResponse = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' })
  if (!targetResponse.ok) throw new Error(`could not create browser target: HTTP ${targetResponse.status}`)
  const target = await targetResponse.json()
  const cdp = await Cdp.connect(target.webSocketDebuggerUrl)
  await cdp.send('Runtime.enable')
  await cdp.send('Page.enable')
  await cdp.send('Network.enable')
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })

  const driver = new PageDriver(cdp, { browserPath, debugPort, profileDir, version, child })
  return driver
}

/**
 * Attach to an already-running headless browser started with `--remote-debugging-port`.
 * Picks the first page target (optionally matching a URL prefix) and returns a PageDriver.
 */
export async function attachPage(debugPort = 9333, urlPrefix = undefined) {
  let list
  let lastError
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`)
      if (response.ok) { list = await response.json(); break }
    } catch (error) { lastError = error }
    await sleep(250)
  }
  if (!list) throw new Error(`cannot reach CDP endpoint on ${debugPort}: ${lastError?.message}`)
  const pages = list.filter((item) => item.type === 'page')
  const target = (urlPrefix ? pages.find((item) => (item.url ?? '').startsWith(urlPrefix)) : pages[0])
  if (!target) throw new Error(`no page target found on ${debugPort}`)
  const cdp = await Cdp.connect(target.webSocketDebuggerUrl)
  await cdp.send('Runtime.enable')
  await cdp.send('Page.enable')
  await cdp.send('Network.enable')
  return new PageDriver(cdp, { debugPort, attached: true, targetId: target.id, child: { kill() {} } })
}

export class PageDriver {
  constructor(cdp, info) {
    this.cdp = cdp
    this.info = info
    this.console = []
    cdp.on('Runtime.consoleAPICalled', (params) => {
      const text = (params.args ?? []).map((arg) => arg.value ?? arg.description ?? '').join(' ')
      this.console.push({ type: params.type, text: String(text).slice(0, 500) })
    })
  }

  async evaluate(expression, { awaitPromise = true } = {}) {
    const result = await this.cdp.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, userGesture: true })
    if (result.exceptionDetails) {
      throw new Error('page exception: ' + JSON.stringify(result.exceptionDetails).slice(0, 500))
    }
    return result.result?.value
  }

  async waitFor(expression, timeoutMs = 20_000, label = expression) {
    const started = Date.now()
    let lastError
    while (Date.now() - started < timeoutMs) {
      try {
        const value = await this.evaluate(expression)
        if (value) return value
      } catch (error) { lastError = error }
      await sleep(200)
    }
    throw new Error(`timeout waiting for ${label}${lastError ? `; last error: ${lastError.message}` : ''}`)
  }

  async navigate(url) {
    await this.cdp.send('Page.navigate', { url })
    await sleep(300)
  }

  async screenshot(path) {
    const shot = await this.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, Buffer.from(shot.data, 'base64'))
    return path
  }

  /** Viewport-space click at the center of the first element matching selector (or a point). */
  async click(selector, { index = 0, button = 'left', clickCount = 1, timeoutMs = 8_000 } = {}) {
    const point = await this.pointOf(selector, index, timeoutMs)
    await this.clickPoint(point.x, point.y, { button, clickCount })
    return point
  }

  async pointOf(selector, index = 0, timeoutMs = 8_000) {
    const started = Date.now()
    while (Date.now() - started < timeoutMs) {
      const point = await this.evaluate(`(() => {
        const list = [...document.querySelectorAll(${JSON.stringify(selector)})]
        const el = list[${index}]
        if (!el) return null
        el.scrollIntoView({ block: 'center', inline: 'center' })
        const r = el.getBoundingClientRect()
        if (r.width === 0 && r.height === 0) return null
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) }
      })()`)
      if (point) return point
      await sleep(150)
    }
    throw new Error(`element not clickable: ${selector}[${index}]`)
  }

  async clickPoint(x, y, { button = 'left', clickCount = 1, modifiers = 0 } = {}) {
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    await sleep(60)
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons: button === 'left' ? 1 : 2, clickCount, modifiers })
    await sleep(40)
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount, modifiers })
    await sleep(120)
  }

  async hover(selector, index = 0) {
    const point = await this.pointOf(selector, index)
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
    await sleep(120)
    return point
  }

  async type(text) {
    await this.cdp.send('Input.insertText', { text })
    await sleep(80)
  }

  async press(key, { modifiers = 0, code = undefined, windowsVirtualKeyCode = undefined, text = undefined } = {}) {
    const base = { key, code: code ?? key, modifiers, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode }
    await this.cdp.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...base, ...(text ? { text } : {}) })
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
    await sleep(80)
  }

  async motion() {
    await this.cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  }

  async resize(width, height) {
    await this.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(250)
  }

  async fullText() {
    return this.evaluate('document.body.innerText')
  }

  async axTree() {
    const { nodes } = await this.cdp.send('Accessibility.getFullAXTree')
    return nodes ?? []
  }

  async close() {
    try { await Promise.race([this.cdp.send('Browser.close'), sleep(1500)]) } catch { /* ignore */ }
    try { this.cdp.close() } catch { /* ignore */ }
    try { this.info.child.kill() } catch { /* ignore */ }
  }
}
