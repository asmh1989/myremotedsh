#!/usr/bin/env node
/**
 * Stop ONLY the isolated P2-05 Host started by start-host.mjs.
 *
 * Verifies that the PID recorded in <runtime>/server.pid still has a command line
 * for the desktop-host CLI web profile on the port recorded in <runtime>/launch.json
 * (and, when present, the P2-05 --patch overlay). It never kills by name.
 *
 * Usage:
 *   node tools/native-p205/stop-host.mjs [--runtime <dir>]
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

function arg(name, fallback) {
  const index = process.argv.indexOf(name)
  if (index === -1) return fallback
  if (index + 1 >= process.argv.length) throw new Error(`${name} needs a value`)
  return process.argv[index + 1]
}

const runtime = resolve(arg('--runtime', join(tmpdir(), 'dsh-native-p205')))
const pidFile = join(runtime, 'server.pid')
if (!existsSync(pidFile)) {
  console.log('no server.pid; nothing to stop')
  process.exit(0)
}
const pid = Number(readFileSync(pidFile, 'utf8').trim())
if (!Number.isInteger(pid) || pid <= 0) {
  console.error('server.pid is not a valid PID')
  process.exit(1)
}

let launch
try { launch = JSON.parse(readFileSync(join(runtime, 'launch.json'), 'utf8')) } catch { launch = undefined }

function processAlive(target) {
  try { process.kill(target, 0); return true } catch { return false }
}

let command = ''
try {
  command = execFileSync('powershell.exe', [
    '-NoProfile', '-Command',
    `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`,
  ], { encoding: 'utf8' }).trim()
} catch {
  command = ''
}

const isOurHost = command.length > 0
  && command.includes('dsh-desktop-host')
  && command.includes('--profile')
  && command.includes('web')
  && command.includes('--patch')
  && (command.includes('native-p205') || command.includes('p205.overlay.yml') || command.includes('p205-test'))
  && (launch === undefined || command.includes(`--port ${launch.port}`) || command.includes(`--port=${launch.port}`)
    || command.includes(`"${launch.port}"`))

if (!isOurHost) {
  if (!processAlive(pid) && !command) {
    console.log(`recorded PID ${pid} is already gone; nothing to stop`)
    process.exit(0)
  }
  console.error(`PID ${pid} does not look like the isolated P2-05 Host for this runtime; refusing to kill`)
  process.exit(1)
}

try {
  process.kill(pid)
} catch {
  if (!processAlive(pid)) {
    console.log(`isolated P2-05 Host PID ${pid} already exited`)
    process.exit(0)
  }
  console.error(`could not stop PID ${pid}; process may require manual inspection`)
  process.exit(1)
}

const deadline = Date.now() + 5000
while (Date.now() < deadline && processAlive(pid)) await new Promise((r) => setTimeout(r, 200))
console.log(JSON.stringify({ stopped: !processAlive(pid), pid, runtime }))
if (processAlive(pid)) process.exit(1)
