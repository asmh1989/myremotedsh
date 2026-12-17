/**
 * Launch and stop isolated official DeepSeek Harness 0.3.0-rc.3 `dsh web`
 * instances, using only Node built-ins and the installed Electron CLI entry.
 *
 * Isolation: every instance gets its own DSH_HOME under the probe runtime
 * directory in the OS temp folder. Nothing here touches the user's real DSH
 * home, the desktop app, or the 55064/5555 ports.
 *
 * The launch URL contains a bearer token. It is captured in memory only, written
 * to a temp owner-url-<port>.txt for recovery, never printed and never copied
 * into evidence. The token is non-enumerable on the returned handle so that
 * accidental JSON.stringify(handle) cannot include it.
 */
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { once } from 'node:events'

export const DEFAULT_HOST = '2.0.1.3'
export const DEFAULT_PORT = 3082
export const DEFAULT_RUNTIME = join(tmpdir(), 'dsh-native-probe')
export const DEFAULT_INSTALL = 'C:\\Users\\sun\\AppData\\Local\\Programs\\DeepSeek Harness'

export const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms))

export function redactLaunchToken(text) {
  return String(text ?? '').replace(/([?&]token=)[A-Za-z0-9_-]+/g, '$1[REDACTED]')
}

export function resolveInstall(explicit) {
  const install = resolve(explicit ?? DEFAULT_INSTALL)
  const exe = join(install, 'DeepSeek Harness.exe')
  const asar = join(install, 'resources', 'app.asar')
  const cli = join(asar, 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')
  if (!existsSync(exe) || !existsSync(asar)) {
    throw new Error(`official DeepSeek Harness install not found at ${install} (expected DeepSeek Harness.exe and resources/app.asar)`)
  }
  return { install, exe, cli }
}

/** Whether a TCP port can be bound on `host` right now. */
export function portIsFree(host, port) {
  return new Promise((resolvePromise) => {
    const server = createServer()
    server.unref()
    server.once('error', () => resolvePromise(false))
    server.once('listening', () => server.close(() => resolvePromise(true)))
    server.listen({ host, port, exclusive: true })
  })
}

/** First free port at or after `requested`, avoiding already chosen ports. */
export async function choosePort(host, requested, exclude = []) {
  for (let candidate = requested; candidate <= requested + 30; candidate += 1) {
    if (exclude.includes(candidate)) continue
    if (await portIsFree(host, candidate)) {
      return { port: candidate, requested, fallback: candidate !== requested }
    }
  }
  throw new Error(`no free port for ${host} in ${requested}..${requested + 30}`)
}

function extractEntryUrl(text) {
  const match = /^dsh web: (https?:\/\/\S+)\s*$/m.exec(text)
  if (!match) return undefined
  try {
    const url = new URL(match[1])
    if (url.searchParams.getAll('token').length !== 1) return undefined
    return url
  } catch {
    return undefined
  }
}

/**
 * Spawn one isolated `dsh --profile web` instance and wait for its printed URL.
 *
 * @param {{host: string, port: number, runtimeRoot: string, homeDir: string, role: string, install?: string}} options
 */
export async function launchDsh(options) {
  const { host, port, runtimeRoot, homeDir, role } = options
  const launcher = resolveInstall(options.install)
  mkdirSync(homeDir, { recursive: true })
  mkdirSync(runtimeRoot, { recursive: true })

  const env = { ...process.env }
  for (const key of Object.keys(env)) if (key.startsWith('DSH_')) delete env[key]
  delete env.NODE_OPTIONS
  env.DSH_HOME = homeDir
  env.ELECTRON_RUN_AS_NODE = '1'

  const startedAt = Date.now()
  const child = spawn(launcher.exe, [
    '--expose-internals', launcher.cli, '--profile', 'web',
    '--host', host, '--port', String(port), '--no-open',
  ], {
    cwd: homeDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })

  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  child.stdout.on('data', (chunk) => { stdout += chunk })
  child.stderr.on('data', (chunk) => { stderr += chunk })
  const exited = new Promise((resolvePromise) => {
    if (child.exitCode !== null || child.signalCode !== null) resolvePromise()
    else child.once('exit', () => resolvePromise())
  })

  let entry
  while (Date.now() - startedAt < 90_000) {
    entry = extractEntryUrl(stdout)
    if (entry) break
    if (child.exitCode !== null) break
    await sleep(120)
  }

  const safeOut = redactLaunchToken(stdout)
  const safeErr = redactLaunchToken(stderr)
  const outFile = join(runtimeRoot, `server-${port}.out.log`)
  const errFile = join(runtimeRoot, `server-${port}.err.log`)
  try {
    writeFileSync(outFile, safeOut)
    writeFileSync(errFile, safeErr)
  } catch { /* diagnostics only */ }

  if (!entry) {
    await stopChild(child)
    const tail = (text) => text.split(/\r?\n/).filter(Boolean).slice(-8).join('\n')
    throw new Error([
      child.exitCode !== null ? `dsh web exited early (code ${child.exitCode})` : 'timed out waiting for the dsh web entry URL',
      tail(safeErr) && `stderr: ${tail(safeErr)}`,
      tail(safeOut) && `stdout: ${tail(safeOut)}`,
    ].filter(Boolean).join('; '))
  }

  const token = entry.searchParams.get('token')
  const origin = entry.origin
  const url = new URL(origin)
  const actualPort = Number(url.port || (url.protocol === 'https:' ? 443 : 80))
  const instanceFile = join(runtimeRoot, `instance-${actualPort}.json`)
  const ownerUrlFile = join(runtimeRoot, `owner-url-${actualPort}.txt`)
  writeFileSync(instanceFile, JSON.stringify({
    pid: child.pid, port: actualPort, host: url.hostname.replace(/^\[|\]$/g, ''), origin,
    role, homeDir, startedAt: new Date(startedAt).toISOString(), dshHome: homeDir,
  }, null, 2))
  // Bearer secret: temp runtime only, removed as soon as the instance is stopped.
  writeFileSync(ownerUrlFile, `${entry.href}\n`)

  const handle = {
    role,
    origin,
    host: url.hostname.replace(/^\[|\]$/g, ''),
    port: actualPort,
    pid: child.pid,
    homeDir,
    runtimeRoot,
    instanceFile,
    ownerUrlFile,
    outFile,
    errFile,
    readyMs: Date.now() - startedAt,
    waitForExit() { return exited },
    async stop() {
      await stopChild(child)
      cleanupInstanceFiles(handle)
    },
  }
  Object.defineProperty(handle, 'token', { value: token, enumerable: false })
  Object.defineProperty(handle, 'entryUrl', { value: entry.href, enumerable: false })
  return handle
}

function cleanupInstanceFiles(handle) {
  for (const file of [handle.ownerUrlFile, handle.instanceFile]) {
    try { unlinkSync(file) } catch { /* ignore */ }
  }
}

async function stopChild(child) {
  if (child.exitCode !== null || child.signalCode !== null) return
  try { child.kill() } catch { /* ignore */ }
  await Promise.race([once(child, 'exit').catch(() => undefined), sleep(3_000)])
  if (child.exitCode === null && child.signalCode === null) {
    if (process.platform === 'win32') {
      try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }) } catch { /* ignore */ }
    } else {
      try { child.kill('SIGKILL') } catch { /* ignore */ }
    }
    await Promise.race([once(child, 'exit').catch(() => undefined), sleep(2_000)])
  }
}

/**
 * Verify a PID still belongs to an isolated DSH desktop-host CLI before killing.
 * Returns the command line (or undefined when the process is gone).
 */
export function processCommandLine(pid) {
  try {
    const command = execFileSync('powershell.exe', [
      '-NoProfile', '-Command',
      `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`,
    ], { encoding: 'utf8', timeout: 10_000 }).trim()
    return command || undefined
  } catch {
    return undefined
  }
}

/** Stop a process only when its command line proves it is a DSH web host. */
export async function stopByPid(pid, port) {
  const command = processCommandLine(pid)
  if (command === undefined) return { stopped: false, alreadyGone: true }
  if (!command.includes('dsh-desktop-host') || !command.includes('--profile') || !command.includes(`--port ${port}`)) {
    return { stopped: false, refused: true, commandHint: 'command line does not look like the recorded DSH web host' }
  }
  try { process.kill(pid) } catch { /* may already be gone */ }
  const deadline = Date.now() + 4_000
  while (Date.now() < deadline) {
    if (processCommandLine(pid) === undefined) break
    await sleep(150)
  }
  if (processCommandLine(pid) !== undefined && process.platform === 'win32') {
    try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }) } catch { /* ignore */ }
    await sleep(500)
  }
  return { stopped: processCommandLine(pid) === undefined, alreadyGone: false }
}

/** Read a previously recorded instance file (used by stop.mjs). */
export function readInstances(runtimeRoot) {
  const dir = resolve(runtimeRoot)
  if (!existsSync(dir)) return []
  const out = []
  for (const name of readdirSync(dir).sort()) {
    if (!/^instance-\d+\.json$/.test(name)) continue
    try {
      const instance = JSON.parse(readFileSync(join(dir, name), 'utf8'))
      instance.instanceFile = join(dir, name)
      instance.ownerUrlFile = join(dir, `owner-url-${instance.port}.txt`)
      out.push(instance)
    } catch { /* ignore malformed */ }
  }
  return out
}
