/**
 * Launch, discover, and stop an isolated official DSH Web instance for probe
 * runs. The Windows Desktop installation is driven through the same Electron
 * runtime and CLI entry that its bundled `dsh.cmd` wrapper uses, so no archive
 * files need to be unpacked.
 *
 * Isolation: a fresh `DSH_HOME` is created under the OS temp directory, so the
 * probe's credentials, sessions, and web profile never touch the user's DSH
 * home or the currently running Desktop application.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { networkInterfaces, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { once } from 'node:events'

export const DEFAULT_PORT = 3080
const READY_TIMEOUT_MS = 90_000
const DSH_WEB_LINE = /^dsh web: (https?:\/\/\S+)\s*$/m

export const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms))

/** Redact the one-time launch token from text that may be printed or logged. */
export function redactLaunchToken(text) {
  return String(text ?? '').replace(/([?&]token=)[A-Za-z0-9_-]+/g, '$1[REDACTED]')
}

/**
 * Choose a concrete local IPv4 address for `--host`. The probe is meant for
 * the LAN-address pairing flow, so loopback interfaces are skipped. Pass
 * `--host` explicitly when a machine has several usable addresses.
 */
export function detectLanHost() {
  const interfaces = networkInterfaces()
  const candidates = []
  for (const [name, addresses] of Object.entries(interfaces)) {
    for (const address of addresses ?? []) {
      if (address.internal) continue
      if (address.family !== 'IPv4' && address.family !== 4) continue
      if (address.address.startsWith('169.254.')) continue
      candidates.push({ name, address: address.address })
    }
  }
  const preferred = candidates.find((candidate) => !/vethernet|hyper-v|wsl|docker|vmware|virtual/i.test(candidate.name))
  return preferred ?? candidates[0] ?? { name: '(loopback)', address: '127.0.0.1' }
}

function isFile(path) {
  try { return statSync(path).isFile() } catch { return false }
}

function isDirectory(path) {
  try { return statSync(path).isDirectory() } catch { return false }
}

/**
 * Recognize the Desktop layout:
 *   <app>/DeepSeek Harness.exe
 *   <app>/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js
 * The CLI JavaScript lives inside app.asar, which only Electron's runtime can
 * read; a plain `existsSync` on that path is expected to be false.
 */
function electronLauncher(exePath) {
  const exe = resolve(exePath)
  const install = dirname(exe)
  if (!isFile(exe)) return undefined
  if (!existsSync(join(install, 'resources', 'app.asar'))) return undefined
  return {
    kind: 'electron',
    exe,
    cli: join(install, 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js'),
    wrapper: 'dsh.cmd',
  }
}

function launcherFromWrapper(wrapperPath) {
  if (!isFile(wrapperPath)) return undefined
  // <app>/resources/runtime/cli/bin/dsh.cmd -> four parents = <app>
  const install = resolve(dirname(wrapperPath), '..', '..', '..', '..')
  return electronLauncher(join(install, 'DeepSeek Harness.exe'))
}

/**
 * Resolve the installed DSH launcher. Precedence: explicit option/env,
 * `DSH_NODE_EXECUTABLE` from the current DSH session, the standard Windows
 * Desktop install path, then `dsh.cmd` on PATH.
 */
export function resolveLauncher(explicit) {
  const tries = []
  const push = (label, result) => { if (result) tries.push({ label, ...result }) }
  if (explicit) {
    const path = resolve(explicit)
    if (/\.(cmd|bat)$/i.test(path)) push('--dsh-cmd wrapper', launcherFromWrapper(path))
    else push('--dsh-cmd executable', electronLauncher(path))
  }
  if (tries.length === 0 && process.env.DSH_PROBE_DSH_CMD) {
    const path = resolve(process.env.DSH_PROBE_DSH_CMD)
    if (/\.(cmd|bat)$/i.test(path)) push('DSH_PROBE_DSH_CMD wrapper', launcherFromWrapper(path))
    else push('DSH_PROBE_DSH_CMD executable', electronLauncher(path))
  }
  if (tries.length === 0 && process.env.DSH_NODE_EXECUTABLE) {
    push('DSH_NODE_EXECUTABLE', electronLauncher(process.env.DSH_NODE_EXECUTABLE))
  }
  if (tries.length === 0 && process.env.LOCALAPPDATA) {
    push('standard Windows Desktop install', launcherFromWrapper(join(
      process.env.LOCALAPPDATA, 'Programs', 'DeepSeek Harness', 'resources', 'runtime', 'cli', 'bin', 'dsh.cmd',
    )))
  }
  if (tries.length === 0) {
    for (const dir of (process.env.PATH ?? '').split(';')) {
      if (!dir) continue
      const found = launcherFromWrapper(join(dir.replace(/^"|"$/g, ''), 'dsh.cmd'))
      if (found) { push(`PATH dsh.cmd (${dir})`, found); break }
    }
  }
  if (tries.length === 0) {
    throw new Error(
      'Could not locate the installed DeepSeek Harness CLI. Pass --dsh-cmd <path to the official dsh.cmd> '
      + 'or set DSH_PROBE_DSH_CMD. The probe needs the Windows Desktop installation layout.',
    )
  }
  return tries[0]
}

/** Check whether a TCP port can currently be bound on `host`. */
export function portIsFree(host, port) {
  return new Promise((resolvePromise) => {
    const server = createServer()
    server.unref()
    server.once('error', () => resolvePromise(false))
    server.once('listening', () => server.close(() => resolvePromise(true)))
    server.listen({ host, port, exclusive: true })
  })
}

/**
 * Prefer the requested port (3080 by default); if it is taken, pick the next
 * free port on the same host so runs remain repeatable on a busy machine.
 */
export async function choosePort(host, requested = DEFAULT_PORT) {
  if (requested === 0) return { port: 0, requested, fallback: false }
  if (await portIsFree(host, requested)) return { port: requested, requested, fallback: false }
  for (let candidate = requested + 1; candidate <= requested + 20; candidate += 1) {
    if (await portIsFree(host, candidate)) return { port: candidate, requested, fallback: true }
  }
  throw new Error(`No free port found on ${host} in ${requested}..${requested + 20}`)
}

function extractEntryUrl(text) {
  const match = DSH_WEB_LINE.exec(text)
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
 * Read the launch URL printed by an already-running `dsh web` from a file.
 * Accepts either the bare URL or a log line such as `dsh web: http://...`.
 */
export function readEntryUrlFromFile(path) {
  const text = readFileSync(path, 'utf8')
  const candidates = text.match(/https?:\/\/[^\s"'<>]+/g) ?? []
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate)
      if (url.searchParams.getAll('token').length === 1) return url
    } catch { /* try the next candidate */ }
  }
  throw new Error(`No launch URL with exactly one token parameter was found in ${path}`)
}

/**
 * Spawn an isolated official `dsh --profile web --host <host> --port <port> --no-open`
 * instance and wait for its printed `dsh web:` entry URL.
 *
 * @param {{host: string, port: number, requestedPort?: number, fallbackPort?: boolean, launcher: object, home?: string, keep?: boolean}} options
 */
export async function startIsolatedDshWeb(options) {
  const { host, launcher } = options
  const chosenPort = options.port ?? DEFAULT_PORT
  const ownTemp = options.home === undefined
  const root = ownTemp ? mkdtempSync(join(tmpdir(), 'dsh-pairing-probe-')) : resolve(options.home)
  const home = ownTemp ? join(root, 'home') : root
  const runtime = ownTemp ? join(root, 'runtime') : join(root, '.probe-runtime')
  mkdirSync(home, { recursive: true })
  mkdirSync(runtime, { recursive: true })

  const env = { ...process.env }
  for (const key of Object.keys(env)) if (key.startsWith('DSH_')) delete env[key]
  env.DSH_HOME = home
  if (launcher.kind === 'electron') env.ELECTRON_RUN_AS_NODE = '1'
  delete env.NODE_OPTIONS

  const args = []
  if (launcher.kind === 'electron') args.push('--expose-internals', launcher.cli)
  args.push('--profile', 'web', '--host', host, '--port', String(chosenPort), '--no-open')

  const child = spawn(launcher.exe, args, {
    cwd: home,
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

  const startedAt = Date.now()
  let entry
  while (Date.now() - startedAt < READY_TIMEOUT_MS) {
    entry = extractEntryUrl(stdout)
    if (entry) break
    if (child.exitCode !== null) break
    await sleep(100)
  }

  // Persist only sanitized logs; the launch token is a bearer credential.
  try {
    writeFileSync(join(runtime, 'server.out.log'), redactLaunchToken(stdout))
    writeFileSync(join(runtime, 'server.err.log'), redactLaunchToken(stderr))
  } catch { /* diagnostics only */ }

  if (!entry) {
    const tail = (text) => redactLaunchToken(text).split(/\r?\n/).filter(Boolean).slice(-8).join('\n')
    await stopChild(child)
    const detail = [
      child.exitCode !== null ? `dsh web exited early (code ${child.exitCode})` : 'timed out waiting for the dsh web entry URL',
      tail(stderr) && `stderr: ${tail(stderr)}`,
      tail(stdout) && `stdout: ${tail(stdout)}`,
    ].filter(Boolean).join('; ')
    if (ownTemp && !options.keep) { try { rmSync(root, { recursive: true, force: true }) } catch { /* ignore */ } }
    throw new Error(detail)
  }

  const token = entry.searchParams.get('token')
  const origin = entry.origin
  const url = new URL(origin)
  const actualPort = Number(url.port || (url.protocol === 'https:' ? 443 : 80))
  const exited = new Promise((resolvePromise) => {
    if (child.exitCode !== null || child.signalCode !== null) resolvePromise()
    else child.once('exit', () => resolvePromise())
  })
  const handle = {
    mode: 'launched',
    origin,
    host: url.hostname.replace(/^\[|\]$/g, ''),
    port: actualPort,
    token,
    root,
    home,
    runtime,
    pid: child.pid,
    launcher: launcher.label ?? launcher.kind,
    fallbackPort: Boolean(options.fallbackPort),
    requestedPort: options.requestedPort ?? chosenPort,
    keep: Boolean(options.keep),
    async stop() {
      await stopChild(child)
      if (ownTemp && !options.keep) {
        try { rmSync(root, { recursive: true, force: true }) } catch { /* ignore */ }
      }
    },
    /** Resolves when the spawned `dsh web` child exits (including via stop()). */
    waitForExit() { return exited },
    stdoutTail() { return redactLaunchToken(stdout).split(/\r?\n/).filter(Boolean).slice(-10).join('\n') },
    stderrTail() { return redactLaunchToken(stderr).split(/\r?\n/).filter(Boolean).slice(-10).join('\n') },
  }
  // Keep the launch token out of accidental object logging.
  Object.defineProperty(handle, 'token', { value: token, enumerable: false })
  return handle
}

async function stopChild(child) {
  if (child.exitCode !== null || child.signalCode !== null) return
  child.kill()
  await Promise.race([once(child, 'exit').catch(() => undefined), sleep(3_000)])
  if (child.exitCode === null && child.signalCode === null) {
    if (process.platform === 'win32') {
      try { spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }) } catch { /* ignore */ }
    } else {
      try { child.kill('SIGKILL') } catch { /* ignore */ }
    }
    await Promise.race([once(child, 'exit').catch(() => undefined), sleep(2_000)])
  }
}
