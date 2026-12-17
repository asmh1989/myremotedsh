#!/usr/bin/env node
/**
 * Stop DSH web instances launched by tools/native-probe, using only the
 * instance-<port>.json records written by lib/server.mjs.
 *
 * Safety: a PID is killed only after its current command line is verified to
 * contain `dsh-desktop-host` and `--port <recorded port>`. Nothing is matched
 * by process name and no unrelated PID is touched. The bearer owner-url file
 * and the PID record are removed after the process is gone.
 *
 * Usage:
 *   node tools/native-probe/stop.mjs [--runtime <dir>] [--port <port>]
 */
import { unlinkSync } from 'node:fs'
import { resolve } from 'node:path'
import { DEFAULT_RUNTIME, readInstances, stopByPid } from './lib/server.mjs'

function arg(name, fallback) {
  const index = process.argv.indexOf(name)
  if (index === -1) return fallback
  if (index + 1 >= process.argv.length) throw new Error(`${name} needs a value`)
  return process.argv[index + 1]
}

const runtimeRoot = resolve(arg('--runtime', DEFAULT_RUNTIME))
const portFilter = process.argv.includes('--port') ? Number(arg('--port')) : undefined
const instances = readInstances(runtimeRoot).filter((instance) => portFilter === undefined || instance.port === portFilter)

if (instances.length === 0) {
  console.log(JSON.stringify({ runtime: runtimeRoot, instances: 0, message: 'no recorded probe instances; nothing to stop' }))
  process.exit(0)
}

let ok = true
for (const instance of instances) {
  const result = await stopByPid(instance.pid, instance.port)
  if (result.refused === true) {
    console.error(`refusing to kill PID ${instance.pid}: its command line is not the recorded DSH web host for port ${instance.port}`)
    ok = false
    continue
  }
  if (result.stopped === true || result.alreadyGone === true) {
    for (const file of [instance.ownerUrlFile, instance.instanceFile]) {
      try { unlinkSync(file) } catch { /* already gone */ }
    }
    console.log(JSON.stringify({ role: instance.role, port: instance.port, pid: instance.pid, stopped: result.stopped, alreadyGone: result.alreadyGone === true }))
  } else {
    console.error(`failed to stop PID ${instance.pid} (port ${instance.port})`)
    ok = false
  }
}
process.exit(ok ? 0 : 1)
