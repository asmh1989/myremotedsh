#!/usr/bin/env node
/**
 * Reusable MF-2 device timing driver for the isolated Host.
 *
 * The driver never reads an owner token. Host truth comes from mf2-truth.mjs,
 * which reads the owner URL only into its own memory. This file logs only
 * UI text, bounds, paths, counts and timings; it does not screenshot secrets.
 *
 * Import UiDevice / suspendHost / hostSnapshot in a scenario module, or run:
 *   node tools/native-p206/mf2-device-driver.mjs inspect --out <dir>
 */
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const HERE = dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = resolve(HERE, '..', '..')
export const DEFAULT_TARGET = '127.0.0.1:5555'
const HOLD_HELPER = join(HERE, 'mf2-host-hold.ps1')
const TRUTH_HELPER = join(HERE, 'mf2-truth.mjs')

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export const normalizeText = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()

export function parseBounds(bounds) {
  const match = /^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/.exec(String(bounds ?? ''))
  if (!match) return null
  return { left: Number(match[1]), top: Number(match[2]), right: Number(match[3]), bottom: Number(match[4]) }
}

export function centerOf(node) {
  const bounds = parseBounds(node?.attributes?.bounds)
  if (!bounds) throw new Error('node has no parseable bounds')
  return {
    x: Math.round((bounds.left + bounds.right) / 2),
    y: Math.round((bounds.top + bounds.bottom) / 2),
  }
}

export function nodeText(node) {
  const parts = []
  if (node?.attributes?.text) parts.push(node.attributes.text)
  for (const child of node?.children ?? []) parts.push(nodeText(child))
  return normalizeText(parts.join(' '))
}

export function* walk(node) {
  if (!node) return
  yield node
  for (const child of node.children ?? []) yield* walk(child)
}

export function flat(ui) {
  return [...walk(ui)]
}

export function uiHasText(ui, text) {
  const needle = normalizeText(text)
  return flat(ui).some((node) => {
    const a = node.attributes ?? {}
    return a.type === 'Text' && normalizeText(a.text).includes(needle)
  })
}

export function findButton(ui, text, { exact = false } = {}) {
  const needle = normalizeText(text)
  return flat(ui).filter((node) => {
    if (node.attributes?.type !== 'Button') return false
    const value = nodeText(node)
    return exact ? value === needle : value.includes(needle)
  })
}

export function findClickableRows(ui, text) {
  const needle = normalizeText(text)
  return flat(ui).filter((node) => {
    const a = node.attributes ?? {}
    return a.type === 'Row' && a.clickable === 'true' && nodeText(node).includes(needle)
  })
}

export function summarizeUi(ui) {
  const nodes = flat(ui)
  const a = (node) => node.attributes ?? {}
  const textArea = nodes.find((node) => a(node).type === 'TextArea')
  const toggle = nodes.find((node) => a(node).type === 'Toggle')
  const text = nodes
    .filter((node) => a(node).type === 'Text' && normalizeText(a(node).text))
    .map((node) => normalizeText(a(node).text))
  return {
    textArea: textArea ? a(textArea).text ?? '' : null,
    textAreaEnabled: textArea ? a(textArea).enabled : null,
    saveChecked: toggle ? a(toggle).checked : null,
    eventHeaders: text.filter((value) => /^事件 \d+/.test(value)),
    buttons: nodes
      .filter((node) => a(node).type === 'Button')
      .map((node) => ({ text: nodeText(node), enabled: a(node).enabled, bounds: a(node).bounds }))
      .filter((button) => button.text),
    text,
  }
}

export class UiDevice {
  constructor({ target = DEFAULT_TARGET, outDir, hdc = 'hdc' } = {}) {
    if (!outDir) throw new Error('UiDevice needs outDir')
    this.target = target
    this.hdcBin = hdc
    this.outDir = resolve(outDir)
    mkdirSync(this.outDir, { recursive: true })
    this.remoteStem = `/data/local/tmp/dsh-mf2-driver-${process.pid}-${randomUUID().slice(0, 8)}`
    this.serial = 0
    this.startedAt = Date.now()
    this.tracePath = join(this.outDir, 'driver-trace.jsonl')
  }

  hdc(args, { timeoutMs = 30000 } = {}) {
    return execFileSync(this.hdcBin, ['-t', this.target, ...args], {
      encoding: 'utf8',
      timeout: timeoutMs,
      windowsHide: true,
    }).trim()
  }

  shell(command, options) {
    return this.hdc(['shell', command], options)
  }

  trace(event, details = {}) {
    appendFileSync(this.tracePath, JSON.stringify({
      at: new Date().toISOString(),
      elapsedMs: Date.now() - this.startedAt,
      event,
      ...details,
    }) + '\n')
  }

  readUi() {
    this.serial += 1
    const remote = `${this.remoteStem}-${this.serial}.json`
    const local = join(this.outDir, 'ui-latest.json')
    this.shell(`uitest dumpLayout -p ${remote}`)
    this.hdc(['file', 'recv', remote, local])
    return JSON.parse(readFileSync(local, 'utf8'))
  }

  screenshot(path) {
    const absolute = resolve(path)
    const remote = `${this.remoteStem}.png`
    this.shell(`uitest screenCap -p ${remote}`)
    this.hdc(['file', 'recv', remote, absolute])
    return absolute
  }

  capture(label) {
    const ui = this.readUi()
    const jsonPath = join(this.outDir, `${label}-ui.json`)
    writeFileSync(jsonPath, JSON.stringify(ui))
    const pngPath = this.screenshot(join(this.outDir, `${label}.png`))
    this.trace('capture', { label, jsonPath, pngPath })
    return ui
  }

  async waitFor(predicate, { timeoutMs = 15000, intervalMs = 250, description = 'UI condition' } = {}) {
    const start = Date.now()
    let lastError = null
    while (Date.now() - start <= timeoutMs) {
      try {
        const ui = this.readUi()
        if (predicate(ui)) {
          this.trace('waitFor ok', { description, waitedMs: Date.now() - start })
          return ui
        }
      } catch (error) {
        lastError = error
      }
      await sleep(intervalMs)
    }
    throw new Error(`waitFor timeout (${timeoutMs} ms): ${description}${lastError ? `: ${lastError.message}` : ''}`)
  }

  tapNode(node) {
    const center = centerOf(node)
    this.shell(`uinput -T -c ${center.x} ${center.y} 1`)
    this.trace('tap', { x: center.x, y: center.y, text: nodeText(node).slice(0, 120) })
  }

  async tapButton(text, { exact = false, timeoutMs = 10000 } = {}) {
    const description = `button ${exact ? '=' : 'contains'} ${JSON.stringify(text)}`
    const ui = await this.waitFor((candidate) => findButton(candidate, text, { exact }).length > 0, { timeoutMs, description })
    const matches = findButton(ui, text, { exact })
    if (matches.length !== 1) throw new Error(`${description} matched ${matches.length} buttons`)
    this.tapNode(matches[0])
    return matches[0]
  }

  async tapClickableText(text, { exact = true, timeoutMs = 10000 } = {}) {
    const needle = normalizeText(text)
    const find = (ui) => flat(ui).filter((node) => {
      if (node.attributes?.clickable !== 'true') return false
      return exact ? nodeText(node) === needle : nodeText(node).includes(needle)
    })
    const description = `clickable text ${exact ? '=' : 'contains'} ${JSON.stringify(text)}`
    const ui = await this.waitFor((candidate) => find(candidate).length > 0, { timeoutMs, description })
    const matches = find(ui)
    if (matches.length !== 1) throw new Error(`${description} matched ${matches.length} nodes`)
    this.tapNode(matches[0])
    return matches[0]
  }

  async tapRowContaining(text, { timeoutMs = 15000 } = {}) {
    const description = `Row containing ${JSON.stringify(text)}`
    const ui = await this.waitFor((candidate) => findClickableRows(candidate, text).length > 0, { timeoutMs, description })
    const rows = findClickableRows(ui, text)
    if (rows.length !== 1) throw new Error(`${description} matched ${rows.length} rows`)
    this.tapNode(rows[0])
    return rows[0]
  }

  async tapTextArea() {
    const ui = await this.waitFor((candidate) => flat(candidate).some((node) => node.attributes?.type === 'TextArea'), {
      description: 'TextArea present',
    })
    const textArea = flat(ui).find((node) => node.attributes?.type === 'TextArea')
    this.tapNode(textArea)
    return textArea
  }

  inputText(text, { x = 300, y = 1930 } = {}) {
    if (/[\s"'$`&|<>();\\]/.test(text)) throw new Error('UiDevice.inputText accepts simple marker text only')
    this.shell(`uitest uiInput inputText ${x} ${y} ${text}`)
    this.trace('inputText', { text })
  }

  back() {
    this.shell('uitest uiInput keyEvent Back')
    this.trace('keyEvent', { key: 'Back' })
  }

  keyCode(code) {
    this.shell(`uitest uiInput keyEvent ${code}`)
    this.trace('keyEvent', { code })
  }
}

async function waitForFile(path, timeoutMs, child) {
  const start = Date.now()
  while (Date.now() - start <= timeoutMs) {
    if (existsSync(path)) return true
    if (child.exitCode !== null) break
    await sleep(50)
  }
  return existsSync(path)
}

export async function suspendHost({ hostPid, outDir, timeoutSec = 120 }) {
  if (!Number.isInteger(hostPid) || hostPid <= 0) throw new Error('hostPid must be a positive integer')
  if (!existsSync(HOLD_HELPER)) throw new Error(`missing ${HOLD_HELPER}`)
  mkdirSync(outDir, { recursive: true })
  const tag = `${process.pid}-${Date.now()}`
  const ready = join(outDir, `host-hold-${tag}.ready`)
  const resume = join(outDir, `host-hold-${tag}.resume`)
  const done = join(outDir, `host-hold-${tag}.done`)
  for (const path of [ready, resume, done]) rmSync(path, { force: true })
  const powershell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const child = spawn(powershell, [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', HOLD_HELPER,
    '-TargetPid', String(hostPid), '-TimeoutSec', String(timeoutSec),
    '-ReadyFile', ready, '-ResumeFile', resume, '-DoneFile', done,
  ], { windowsHide: true, stdio: 'ignore' })
  return await (async () => {
    if (!(await waitForFile(ready, 10000, child))) {
      throw new Error(`host-hold helper did not signal ready (exit=${child.exitCode})`)
    }
    const suspendStatus = readFileSync(ready, 'utf8').trim()
    if (suspendStatus !== '0') {
      writeFileSync(resume, 'abort')
      await waitForFile(done, 5000, child)
      throw new Error(`NtSuspendProcess returned ${suspendStatus}`)
    }
    let resumed = false
    const controller = {
      readyFile: ready,
      resumeFile: resume,
      doneFile: done,
      async resume() {
        if (resumed) return
        writeFileSync(resume, 'go')
        if (!(await waitForFile(done, (timeoutSec + 5) * 1000, child))) {
          throw new Error('host-hold helper did not signal done after resume')
        }
        const outcome = readFileSync(done, 'utf8').trim()
        resumed = true
        if (outcome !== 'requested 0') throw new Error(`NtResumeProcess outcome: ${outcome}`)
      },
      async with(callback) {
        try { return await callback(controller) } finally { await controller.resume() }
      },
    }
    return controller
  })()
}

export function hostSnapshot({ runtime, sessionId, marker, outPath, node = process.execPath }) {
  const args = [TRUTH_HELPER, 'snapshot', '--runtime', runtime, '--session', sessionId]
  if (marker !== undefined) args.push('--marker', marker)
  args.push('--out', outPath)
  execFileSync(node, args, { timeout: 60000, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' })
  return JSON.parse(readFileSync(outPath, 'utf8'))
}

export function assertSnapshot(snapshot, { human, markerCount, label = 'snapshot' } = {}) {
  if (human !== undefined && snapshot.humanMessageCount !== human) {
    throw new Error(`${label}: humanMessageCount ${snapshot.humanMessageCount} != ${human}`)
  }
  if (markerCount !== undefined && snapshot.markerHumanCount !== markerCount) {
    throw new Error(`${label}: markerHumanCount ${snapshot.markerHumanCount} != ${markerCount}`)
  }
  for (const [rpcId, count] of Object.entries(snapshot.humanByRpcId ?? {})) {
    if (count !== 1) throw new Error(`${label}: rpcId ${rpcId} has ${count} human messages`)
  }
  return snapshot
}

export function parseFlags(argv) {
  const flags = { _: [] }
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) { flags._.push(argv[i]); continue }
    const key = argv[i].slice(2)
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--')) { flags[key] = next; i += 1 }
    else flags[key] = true
  }
  return flags
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const flags = parseFlags(process.argv.slice(2))
  const command = flags._[0]
  if (command !== 'inspect') {
    console.error('usage: node tools/native-p206/mf2-device-driver.mjs inspect [--out <dir>] [--target <addr>]')
    process.exit(2)
  }
  const device = new UiDevice({ outDir: flags.out ?? join(tmpdir(), 'mf2-ui-inspect'), target: flags.target ?? DEFAULT_TARGET })
  const ui = device.readUi()
  const summary = summarizeUi(ui)
  console.log(JSON.stringify({ ...summary, text: undefined }, null, 2))
}
