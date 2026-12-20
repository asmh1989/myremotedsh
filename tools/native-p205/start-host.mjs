#!/usr/bin/env node
/**
 * Start a FRESH, ISOLATED `dsh web` Host for the P2-05 interaction probes.
 *
 * Safety boundary:
 *   - dedicated DSH_HOME under --runtime (default %TEMP%\dsh-native-p205\home),
 *   - default origin 2.0.1.2:3093 (NOT the shared 2.0.1.2:3092 Host),
 *   - a single extra --patch overlay inserting only tools/native-p205/p205-test-plugin.mjs,
 *   - refuses to start if the port is in use or a previous recorded PID is alive,
 *   - the owner launch URL/token is written only to <runtime>/owner-url.txt and is
 *     never printed; cookies stay in memory in e2e-client.mjs,
 *   - the plugin control server is loopback-only on a separately allocated port.
 *
 * Usage:
 *   node tools/native-p205/start-host.mjs [--host 2.0.1.2] [--port 3093]
 *     [--runtime <dir>] [--install <DeepSeek Harness install dir>] [--patch <overlay.yml>]
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createConnection, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))

function arg(name, fallback) {
  const index = process.argv.indexOf(name)
  if (index === -1) return fallback
  if (index + 1 >= process.argv.length) throw new Error(`${name} needs a value`)
  return process.argv[index + 1]
}

const host = arg('--host', '2.0.1.2')
const port = Number(arg('--port', '3093'))
const runtime = resolve(arg('--runtime', join(tmpdir(), 'dsh-native-p205')))
const install = resolve(arg('--install', 'C:\\Users\\sun\\AppData\\Local\\Programs\\DeepSeek Harness'))
const patch = resolve(arg('--patch', join(scriptDir, 'p205.overlay.yml')))
const home = join(runtime, 'home')
const workspace = join(runtime, 'workspace')

if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port must be a valid TCP port')
if (port === 3092) throw new Error('refusing port 3092: that is the shared P0-04 Host; use a fresh port such as 3093')
if (!existsSync(join(install, 'DeepSeek Harness.exe'))) throw new Error(`DSH executable not found under --install: ${install}`)
if (!existsSync(patch)) throw new Error(`overlay not found: ${patch}`)

const exe = join(install, 'DeepSeek Harness.exe')
const cli = join(install, 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')
const dshRoot = resolve(dirname(cli), '../../../..')
const scopeModule = join(dshRoot, 'node_modules', '@deepseek-ai', 'dsh-scope', 'lib', 'index.js')

/** A previous recorded PID must really be gone before this runtime can be reused. */
const pidFile = join(runtime, 'server.pid')
if (existsSync(pidFile)) {
  const previous = Number(readFileSync(pidFile, 'utf8').trim())
  if (Number.isInteger(previous) && previous > 0) {
    let alive = false
    try { process.kill(previous, 0); alive = true } catch { alive = false }
    if (alive) {
      console.error(`refusing to start: recorded PID ${previous} is still alive for runtime ${runtime}; run stop-host.mjs or choose a fresh --runtime`)
      process.exit(1)
    }
  }
}

const portBusy = await new Promise((resolveBusy) => {
  const socket = createConnection({ host, port })
  socket.setTimeout(600)
  socket.once('connect', () => { socket.destroy(); resolveBusy(true) })
  socket.once('timeout', () => { socket.destroy(); resolveBusy(false) })
  socket.once('error', () => resolveBusy(false))
})
if (portBusy) {
  console.error(`refusing to start: ${host}:${port} is already in use (existing runtime files left untouched)`)
  process.exit(1)
}

/** Allocate a loopback-only control port for this run (the Host plugin validates it). */
const controlPort = await new Promise((resolvePort, reject) => {
  const probe = createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => {
    const address = probe.address()
    const chosen = typeof address === 'object' && address !== null ? address.port : undefined
    probe.close((error) => {
      if (error) reject(error)
      else if (typeof chosen !== 'number') reject(new Error('could not allocate a loopback control port'))
      else resolvePort(chosen)
    })
  })
})

mkdirSync(runtime, { recursive: true })
mkdirSync(home, { recursive: true })
mkdirSync(workspace, { recursive: true })

const outFile = join(runtime, 'server.out.log')
const errFile = join(runtime, 'server.err.log')
const ownerFile = join(runtime, 'owner-url.txt')
const launchFile = join(runtime, 'launch.json')
const controlFile = join(runtime, 'control.json')
for (const name of ['server.out.log', 'server.err.log', 'owner-url.txt', 'server.pid', 'launch.json', 'control.json']) {
  rmSync(join(runtime, name), { force: true })
}
writeFileSync(outFile, '')
writeFileSync(errFile, '')
writeFileSync(ownerFile, '')

const outFd = openSync(outFile, 'w')
const errFd = openSync(errFile, 'w')
const env = {
  ...process.env,
  ELECTRON_RUN_AS_NODE: '1',
  DSH_HOME: home,
  P205_CONTROL_PORT: String(controlPort),
  P205_SCOPE_MODULE: scopeModule,
  P205_RUNTIME: runtime,
}
for (const key of ['DSH_PROFILE', 'DSH_SESSION_ID', 'DSH_PROFILE_DIR', 'DSH_INSTALL_DIR',
  'DSH_NODE_EXECUTABLE', 'DSH_WEB_URL']) delete env[key]

const child = spawn(exe, [
  '--expose-internals', cli,
  '--profile', 'web',
  '--patch', patch,
  '--host', host,
  '--port', String(port),
  '--no-open',
], { env, detached: true, stdio: ['ignore', outFd, errFd], windowsHide: true })
child.unref()
writeFileSync(pidFile, String(child.pid))
writeFileSync(launchFile, JSON.stringify({ launcherPid: child.pid, host, port, runtime, patch }, null, 2) + '\n')
writeFileSync(controlFile, JSON.stringify({ host: '127.0.0.1', port: controlPort, url: `http://127.0.0.1:${controlPort}` }, null, 2) + '\n')
console.log(JSON.stringify({ launcherPid: child.pid, host, port, runtime, controlPort }))

const started = Date.now()
while (Date.now() - started < 60_000) {
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 500))
  let out = ''
  try { out = readFileSync(outFile, 'utf8') } catch { continue }
  const match = out.match(/^dsh web: (http:\/\/\S+)$/m)
  if (match) {
    // Secrets go to the runtime file only; stdout never echoes the URL/token.
    writeFileSync(ownerFile, match[1] + '\n')
    console.log(JSON.stringify({
      ready: true,
      elapsedMs: Date.now() - started,
      ownerUrlFile: ownerFile,
      controlUrl: `http://127.0.0.1:${controlPort}`,
      runtime,
      host,
      port,
    }))
    process.exit(0)
  }
  if (Date.now() - started > 5000) {
    // Only report a coarse startup marker; never print log lines (they may carry the token URL).
    let err = ''
    try { err = readFileSync(errFile, 'utf8') } catch { /* ignore */ }
    if (/EADDRINUSE|startup failed/i.test(out + err)) {
      console.error('dsh web failed to start (port busy or startup error); see runtime logs (do not share them)')
      process.exit(1)
    }
  }
}
console.error('timed out waiting for dsh web; the recorded PID is in server.pid; run stop-host.mjs --runtime <dir>')
process.exit(1)
