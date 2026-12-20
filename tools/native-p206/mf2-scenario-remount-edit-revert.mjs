#!/usr/bin/env node
/**
 * Automated MF-2 A3 "edit then revert while unconfirmed" timing scenario.
 *
 * It uses the isolated Host, a real HAP on the emulator, and the same
 * NtSuspendProcess/NtResumeProcess timing control the manual runs used.
 * It intentionally sends one identifiable marker to the supplied session.
 * Run only in an isolated test session. It never prints owner credentials.
 *
 * Example:
 *   node tools/native-p206/mf2-scenario-remount-edit-revert.mjs \
 *     --session session-... --marker MF2-AUTO-A3-20261220T1730 \
 *     --runtime %TEMP%\dsh-native-p205 --host-pid 6344 \
 *     --out %TEMP%\mf2-auto-a3
 *
 * Preconditions: the app is foregrounded on the test session, its TextArea
 * is empty, "本机保存" is ON, and the history has been loaded.
 */
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  UiDevice, assertSnapshot, findButton, flat, hostSnapshot, nodeText, parseFlags,
  sleep, summarizeUi, suspendHost, uiHasText,
} from './mf2-device-driver.mjs'

const flags = parseFlags(process.argv.slice(2))
function required(name) {
  if (!flags[name]) throw new Error(`missing --${name}`)
  return String(flags[name])
}
const sessionId = required('session')
const marker = required('marker')
const runtime = resolve(required('runtime'))
const outDir = resolve(required('out'))
const hostPid = Number(required('host-pid'))
if (!Number.isInteger(hostPid) || hostPid <= 0) throw new Error('--host-pid must be a positive integer')
if (/[\s"'$`&|<>();\\]/.test(marker)) throw new Error('--marker must be simple non-space text')
if (!/^\d+$/.test(flags['expected-human'] ?? '0') && flags['expected-human'] !== undefined) {
  throw new Error('--expected-human must be an integer')
}

const expectedHumanArg = flags['expected-human'] === undefined ? undefined : Number(flags['expected-human'])
const device = new UiDevice({ target: flags.target ? String(flags.target) : undefined, outDir })
const pass = []
function check(condition, message) {
  if (!condition) throw new Error(message)
  pass.push(message)
  device.trace('check', { message })
}
function button(ui, text, { exact = true } = {}) {
  const matches = findButton(ui, text, { exact })
  check(matches.length === 1, `button ${JSON.stringify(text)} is unique (${matches.length})`)
  return matches[0]
}
function buttonEnabled(ui, text, { exact = true } = {}) {
  return button(ui, text, { exact }).attributes.enabled === 'true'
}
function hasEnabledButton(ui, text, { exact = true } = {}) {
  const matches = findButton(ui, text, { exact })
  return matches.length === 1 && matches[0].attributes.enabled === 'true'
}
function snapshotAt(name, extra = {}) {
  const path = join(outDir, `${name}.json`)
  const snapshot = hostSnapshot({ runtime, sessionId, marker, outPath: path })
  device.trace('host snapshot', { name, human: snapshot.humanMessageCount, markerCount: snapshot.markerHumanCount, ...extra })
  return snapshot
}
function rpcAdded(before, after) {
  return Object.keys(after.humanByRpcId).filter((rpcId) => !Object.hasOwn(before.humanByRpcId, rpcId))
}

let finalSummary
try {
  const initial = await device.waitFor((ui) => {
    const summary = summarizeUi(ui)
    return summary.eventHeaders.length > 0 && summary.textArea !== null
  }, { description: 'loaded test session' })
  const initialSummary = summarizeUi(initial)
  check(initialSummary.textArea === '', 'start state TextArea is empty')
  check(initialSummary.saveChecked === 'true', 'start state 本机保存 Toggle is ON')
  device.trace('scenario start', {
    sessionId, marker, hostPid, eventHeader: initialSummary.eventHeaders[0],
    saveChecked: initialSummary.saveChecked,
  })

  const baseline = snapshotAt('host-baseline')
  assertSnapshot(baseline, { human: expectedHumanArg, markerCount: 0, label: 'baseline' })
  if (expectedHumanArg !== undefined && baseline.humanMessageCount !== expectedHumanArg) {
    throw new Error(`baseline human ${baseline.humanMessageCount} != --expected-human ${expectedHumanArg}`)
  }
  const expectedHuman = baseline.humanMessageCount + 1

  // 1. Type and save the marker, hide the keyboard, verify the enabled Send button.
  device.inputText(marker)
  await device.waitFor((ui) => summarizeUi(ui).textArea === marker, { description: 'marker appears after typing' })
  device.back()
  const savedUi = await device.waitFor((ui) => summarizeUi(ui).textArea === marker &&
    uiHasText(ui, '已加密保存本机') && hasEnabledButton(ui, '发送'), {
    description: 'keyboard hidden, marker saved, Send enabled',
  })
  device.capture('01-saved')

  // 2. Hold Host, send, unmount the page via Back/dialog/离开, then resume.
  const hold1 = await suspendHost({ hostPid, outDir, timeoutSec: 120 })
  device.trace('host suspended', { phase: 'first' })
  try {
    await device.tapButton('发送')
    await device.waitFor((ui) => uiHasText(ui, '正在发送'), { timeoutMs: 5000, description: 'posting' })
    device.capture('02-posting')
    device.back()
    await sleep(600)
    device.back()
    await device.waitFor((ui) => uiHasText(ui, '离开 DSH？'), { timeoutMs: 5000, description: 'leave dialog' })
    device.capture('03-dialog')
    await device.tapButton('离开')
    await device.waitFor((ui) => uiHasText(ui, '继续上次会话'), { timeoutMs: 5000, description: 'connect view' })
    device.capture('04-connect')
  } finally {
    await hold1.resume()
  }
  device.trace('host resumed', { phase: 'first' })

  let afterFirst = snapshotAt('host-after-first-resume')
  for (let i = 0; i < 30 && (afterFirst.humanMessageCount !== expectedHuman || afterFirst.markerHumanCount !== 1); i += 1) {
    await sleep(300)
    afterFirst = snapshotAt('host-after-first-resume')
  }
  assertSnapshot(afterFirst, { human: expectedHuman, markerCount: 1, label: 'after first resume' })
  check(rpcAdded(baseline, afterFirst).length === 1, 'exactly one new rpcId after the send')
  check(afterFirst.humanMessageCount === baseline.humanMessageCount + 1, 'Host human count increased by exactly 1')

  // 3. Continue last session, reload the list, hold Host again, open the same row.
  await device.tapButton('继续上次会话', { exact: false })
  const listUi = await device.waitFor((ui) => flat(ui).some((node) =>
    node.attributes?.type === 'Row' && nodeText(node).includes(sessionId)), { description: 'session row in list' })
  device.capture('05-list')
  const hold2 = await suspendHost({ hostPid, outDir, timeoutSec: 120 })
  device.trace('host suspended', { phase: 'second' })
  let unconfirmedUi
  try {
    await device.tapRowContaining(sessionId)
    unconfirmedUi = await device.waitFor((ui) => uiHasText(ui, '尚未完成历史核对') &&
      summarizeUi(ui).textArea === marker, { description: 'unconfirmed UI before history' })
    device.capture('06-prehistory')
    const pre = summarizeUi(unconfirmedUi)
    check(pre.textArea === marker, 'pre-history TextArea still has the original marker')
    check(pre.saveChecked === 'true', 'pre-history 本机保存 Toggle is ON')
    check(buttonEnabled(unconfirmedUi, '待确认') === false, 'pre-history 待确认 button is disabled')
    check(!hasEnabledButton(unconfirmedUi, '发送'), 'pre-history has no enabled 发送 button')

    // 4. Real edit then revert while Host is held and the guard is unconfirmed.
    device.inputText('X')
    const editedUi = await device.waitFor((ui) => {
      const text = summarizeUi(ui).textArea
      return typeof text === 'string' && text !== marker && text.includes('X')
    }, { timeoutMs: 5000, description: 'edited text while unconfirmed' })
    const editedText = summarizeUi(editedUi).textArea
    check(uiHasText(editedUi, '尚未完成历史核对'), 'unconfirmed warning stays after editing')
    check(buttonEnabled(editedUi, '待确认') === false, '待确认 button stays disabled after editing')
    device.capture('07-edited')

    device.keyCode(2055) // KEYCODE_DEL
    await device.waitFor((ui) => summarizeUi(ui).textArea === marker, {
      timeoutMs: 5000, description: 'reverted to exact original text',
    })
    device.back() // hide keyboard
    unconfirmedUi = await device.waitFor((ui) => uiHasText(ui, '尚未完成历史核对') &&
      summarizeUi(ui).textArea === marker && findButton(ui, '待确认').length === 1, {
      description: 'reverted unconfirmed UI with keyboard hidden',
    })
    check(buttonEnabled(unconfirmedUi, '待确认') === false, '待确认 button stays disabled after revert')
    device.capture('08-reverted')
    device.trace('edit revert restored', { editedText, revertedText: marker })
  } finally {
    await hold2.resume()
  }
  device.trace('host resumed', { phase: 'second' })

  // 5. History arrives; the original rpcId reconciles, but the newer version
  //    must remain in the field even though the visible text is the same.
  const finalUi = await device.waitFor((ui) => uiHasText(ui, '已回读确认：消息已受理（未重复发送）') &&
    summarizeUi(ui).textArea === marker, { timeoutMs: 15000, description: 'reconciled final UI with newer draft preserved' })
  check(buttonEnabled(finalUi, '发送'), 'final Send button is enabled after reconciliation')
  check(summarizeUi(finalUi).saveChecked === 'true', 'final 本机保存 Toggle is ON')
  device.capture('09-final')
  device.trace('final ui', { eventHeaders: summarizeUi(finalUi).eventHeaders })

  const final = snapshotAt('host-final')
  assertSnapshot(final, { human: expectedHuman, markerCount: 1, label: 'final' })
  check(final.humanMessageCount === afterFirst.humanMessageCount &&
    JSON.stringify(final.humanByRpcId) === JSON.stringify(afterFirst.humanByRpcId),
  'no additional human message after reconciliation (assistant records may still arrive)')

  // 6. Cleanup via the real 清除 control.
  await device.tapClickableText('清除')
  const clearedUi = await device.waitFor((ui) => summarizeUi(ui).textArea === '' &&
    uiHasText(ui, '已清除本机保存的草稿'), { description: 'draft cleared' })
  device.capture('10-cleared')
  const cleared = snapshotAt('host-after-clear')
  assertSnapshot(cleared, { human: expectedHuman, markerCount: 1, label: 'after clear' })
  finalSummary = {
    ok: true,
    sessionId,
    marker,
    baselineHuman: baseline.humanMessageCount,
    finalHuman: final.humanMessageCount,
    addedRpcIds: rpcAdded(baseline, afterFirst),
    eventAfter: summarizeUi(finalUi).eventHeaders[0],
    checks: pass.length,
  }
  writeFileSync(join(outDir, 'result.json'), JSON.stringify(finalSummary, null, 2) + '\n')
  console.log(JSON.stringify(finalSummary, null, 2))
} catch (error) {
  device.trace('ERROR', { message: error.message })
  console.error(`scenario failed: ${error.message}`)
  console.error(`outDir: ${outDir}`)
  process.exitCode = 1
}
