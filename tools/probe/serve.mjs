#!/usr/bin/env node
/**
 * Small lifecycle helper for a long-lived, isolated official DSH web test
 * instance (for manual E2E / simulator testing; probe.mjs remains the
 * self-contained automated run).
 *
 *   node serve.mjs start --host 2.0.1.3 --port 3080
 *   node serve.mjs status --port 3080
 *   node serve.mjs url --port 3080          # prints ONLY the owner-url file path
 *   node serve.mjs stop --port 3080 [--purge]
 *
 * Layout under the OS temp dir (default: <tmp>/dsh-pairing-serve-<port>, override with --runtime):
 *   home/                 isolated DSH_HOME (kept across starts; not the user's ~/.dsh)
 *   owner-url.txt         the launch URL with token; secret; NEVER commit or paste into logs
 *   serve.pid / ready.txt  process bookkeeping (no secrets)
 *   serve.out.log / serve.err.log  sanitized helper logs (no launch token)
 *
 * Safety behavior:
 *   - `start` refuses if the port is busy or a live service state exists; it
 *     never truncates an existing owner-url.txt / logs before proving the old
 *     process is gone and the port is free.
 *   - `start` writes the owner URL only after the server printed it; it is
 *     written via temp-file rename.
 *   - `stop` kills only a process whose command line is this helper's `run`
 *     child for the same runtime, removes stale owner-url/pid files, and
 *     leaves home/ (use --purge to delete it).
 *
 * Zero third-party dependencies. Windows-first; a reasonable best effort on
 * POSIX (no process command-line verification there).
 */
import { spawn, spawnSync } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  detectLanHost,
  portIsFree,
  redactLaunchToken,
  resolveLauncher,
  sleep,
  startIsolatedDshWeb,
} from './lib/server.mjs'

const SELF = fileURLToPath(import.meta.url)
const HELP = `dsh web test service helper

Usage:
  node serve.mjs start --port 3080 [--host 2.0.1.3] [--runtime <dir>]
  node serve.mjs status --port 3080 [--runtime <dir>]
  node serve.mjs url --port 3080 [--runtime <dir>]
  node serve.mjs stop --port 3080 [--runtime <dir>] [--purge]

Options:
  --host <ip>       interface to bind on start (default: first detected LAN IPv4; pass 2.0.1.3 explicitly on this host)
  --port <n>        TCP port (default 3080); also selects default runtime <tmp>/dsh-pairing-serve-<port>
  --runtime <dir>   override the runtime/home/owner-url directory
  --purge           with stop: also delete the isolated home/runtime directory
  --help            this help

Artifacts (default runtime):
  <tmp>/dsh-pairing-serve-<port>/owner-url.txt   launch URL with owner token — secret, do not log/commit
  <tmp>/dsh-pairing-serve-<port>/ready.txt       origin + pid (no secrets)
  <tmp>/dsh-pairing-serve-<port>/serve.pid       helper pid
  <tmp>/dsh-pairing-serve-<port>/home/           isolated DSH_HOME

The instance is official \`dsh --profile web --host <host> --port <port> --no-open\`
started with the same launcher as the bundled dsh.cmd. It survives this process.
Use owner-cli.mjs with the owner-url file to list/approve pending requests.`

function parse(argv) {
  const opts = { command: undefined, host: undefined, port: 3080, runtime: undefined, purge: false, help: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--host') { opts.host = argv[++i]; if (!opts.host) throw new Error('--host needs a value') }
    else if (arg === '--port') { opts.port = Number(argv[++i]); if (!Number.isInteger(opts.port) || opts.port < 1 || opts.port > 65535) throw new Error('--port must be an integer 1..65535') }
    else if (arg === '--runtime') { opts.runtime = argv[++i]; if (!opts.runtime) throw new Error('--runtime needs a value') }
    else if (arg === '--purge') opts.purge = true
    else if (arg === '--help' || arg === '-h') opts.help = true
    else if (arg.startsWith('--')) throw new Error(`unknown option ${JSON.stringify(arg)}`)
    else if (opts.command === undefined) opts.command = arg
    else throw new Error(`unexpected argument ${JSON.stringify(arg)}`)
  }
  opts.runtime = resolve(opts.runtime ?? join(tmpdir(), `dsh-pairing-serve-${opts.port}`))
  return opts
}

const paths = (runtime) => ({
  runtime,
  home: join(runtime, 'home'),
  ownerUrl: join(runtime, 'owner-url.txt'),
  pid: join(runtime, 'serve.pid'),
  ready: join(runtime, 'ready.txt'),
  out: join(runtime, 'serve.out.log'),
  err: join(runtime, 'serve.err.log'),
})

function readText(path) {
  try { return readFileSync(path, 'utf8') } catch { return undefined }
}

function readReady(p) {
  const text = readText(p.ready)
  if (!text) return undefined
  try { return JSON.parse(text) } catch { return undefined }
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try { process.kill(pid, 0); return true } catch { return false }
}

function ownerUrlLooksValid(path) {
  const text = readText(path)
  if (!text) return false
  try {
    const url = new URL(text.trim())
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.searchParams.getAll('token').length === 1 && /^[A-Za-z0-9_-]{43}$/.test(url.searchParams.get('token'))
  } catch { return false }
}

function buildCommandLine(pid) {
  if (process.platform !== 'win32') return undefined
  try {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`], { encoding: 'utf8', timeout: 8_000 })
    return (r.stdout ?? '').trim() || undefined
  } catch { return undefined }
}

function readPid(path) {
  const text = readText(path)
  const pid = Number.parseInt((text ?? '').trim(), 10)
  return Number.isInteger(pid) ? pid : undefined
}

function isOurRunProcess(pid, p) {
  if (!pidAlive(pid)) return false
  if (process.platform !== 'win32') return true
  const cmd = buildCommandLine(pid)
  // Our detached child has: node <serve.mjs> run ... --runtime <path>
  return Boolean(cmd && /serve\.mjs/i.test(cmd) && cmd.includes(p.runtime))
}

function tailSanitized(path, lines = 12) {
  const text = readText(path) ?? ''
  return redactLaunchToken(text).split(/\r?\n/).filter(Boolean).slice(-lines).join('\n')
}

async function cmdStart(opts) {
  const p = paths(opts.runtime)
  const host = opts.host ?? detectLanHost().address
  const oldPid = readPid(p.pid)
  const oldReady = readReady(p)
  if (isOurRunProcess(oldPid, p) && ownerUrlLooksValid(p.ownerUrl)) {
    console.log(`already running: origin=${oldReady?.origin ?? '?'} pid=${oldPid}`)
    console.log(`runtime=${p.runtime}`)
    console.log(`owner-url-file=${p.ownerUrl}`)
    return 0
  }
  // Do NOT touch files before proving the port is free. A different instance may own it.
  if (!(await portIsFree(host, opts.port))) {
    console.error(`serve: ${host}:${opts.port} is already in use; refusing to start (nothing was modified).`)
    console.error('serve: use the existing instance, or pick another --port / --host; inspect this runtime:')
    console.error(`  runtime exists: ${existsSync(p.runtime)}  owner-url-file: ${existsSync(p.ownerUrl)}`)
    return 1
  }
  if (oldPid !== undefined && !isOurRunProcess(oldPid, p)) {
    // stale state from a dead/foreign helper; safe to clean now that the port is proved free
    for (const file of [p.ownerUrl, p.ready, p.pid]) { try { rmSync(file, { force: true }) } catch { /* ignore */ } }
  }
  mkdirSync(p.home, { recursive: true })
  mkdirSync(p.runtime, { recursive: true })
  // New clean helper logs; the old helper is dead and the port is free.
  const outFd = openSync(p.out, 'w')
  const errFd = openSync(p.err, 'w')
  let child
  try {
    child = spawn(process.execPath, [SELF, 'run', '--host', host, '--port', String(opts.port), '--runtime', p.runtime], {
      cwd: p.runtime,
      detached: true,
      stdio: ['ignore', outFd, errFd],
      windowsHide: true,
      env: { ...process.env },
    })
    child.unref()
    writeFileSync(p.pid, String(child.pid))
  } finally {
    try { closeSync(outFd) } catch { /* ignore */ }
    try { closeSync(errFd) } catch { /* ignore */ }
  }
  const started = Date.now()
  let lastNote = 0
  while (Date.now() - started < 90_000) {
    await sleep(300)
    if (ownerUrlLooksValid(p.ownerUrl) && existsSync(p.ready)) {
      const ready = readReady(p) ?? {}
      console.log(`started: origin=${ready.origin ?? `http://${host}:${opts.port}`}`)
      console.log(`runtime=${p.runtime}`)
      console.log(`owner-url-file=${p.ownerUrl}   (secret: do not copy into logs/commits)`)
      console.log(`helper-pid=${child.pid}   startedAt=${ready.startedAt ?? new Date().toISOString()}`)
      console.log(`stop: node serve.mjs stop --port ${opts.port}`)
      return 0
    }
    if (child.exitCode !== null || !pidAlive(child.pid)) break
    if (Date.now() - started - lastNote > 10_000) {
      lastNote = Date.now() - started
      console.log(`serve: still starting (${Math.round((Date.now() - started) / 1000)}s)…`)
    }
  }
  console.error('serve: failed to start. Logs (sanitized):')
  const outTail = tailSanitized(p.out)
  const errTail = tailSanitized(p.err)
  if (outTail) console.error(`--- ${p.out}\n${outTail}`)
  if (errTail) console.error(`--- ${p.err}\n${errTail}`)
  try { rmSync(p.ownerUrl, { force: true }) } catch { /* ignore */ }
  try { rmSync(p.ready, { force: true }) } catch { /* ignore */ }
  try { rmSync(p.pid, { force: true }) } catch { /* ignore */ }
  if (pidAlive(child.pid)) {
    try { if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); else child.kill('SIGTERM') } catch { /* ignore */ }
  }
  return 1
}

async function cmdStatus(opts) {
  const p = paths(opts.runtime)
  const ready = readReady(p)
  const pid = readPid(p.pid)
  const helperAlive = isOurRunProcess(pid, p)
  const ownerOk = ownerUrlLooksValid(p.ownerUrl)
  let reachable = false
  if (ready?.origin) {
    try {
      const response = await fetch(`${ready.origin}/`, { redirect: 'manual', signal: AbortSignal.timeout(5_000) })
      reachable = response.status === 401 || response.status === 200
    } catch { /* not reachable */ }
  }
  console.log(`runtime=${p.runtime}`)
  console.log(`helper-pid=${pid ?? 'none'} alive=${helperAlive}`)
  console.log(`origin=${ready?.origin ?? 'unknown'} reachable=${reachable}`)
  console.log(`owner-url-file=${p.ownerUrl} present=${ownerOk}`)
  return helperAlive && ownerOk && reachable ? 0 : 1
}

function cmdUrl(opts) {
  const p = paths(opts.runtime)
  if (!ownerUrlLooksValid(p.ownerUrl)) {
    console.error(`serve: no valid owner-url file at ${p.ownerUrl}; is the service running?`)
    return 1
  }
  console.log(p.ownerUrl)
  return 0
}

async function cmdStop(opts) {
  const p = paths(opts.runtime)
  const pid = readPid(p.pid)
  if (pid !== undefined && pidAlive(pid)) {
    if (!isOurRunProcess(pid, p)) {
      console.error(`serve: pid ${pid} in ${p.pid} does not look like this helper's run process; refusing to kill it. Remove stale files manually if you are sure.`)
      return 1
    }
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
    } else {
      try { process.kill(pid, 'SIGTERM') } catch { /* ignore */ }
    }
    for (let i = 0; i < 30 && pidAlive(pid); i += 1) await sleep(200)
    console.log(`stopped helper pid=${pid}${pidAlive(pid) ? ' (still alive?)' : ''}`)
  } else {
    console.log('serve: helper is not running (cleaning stale state)')
  }
  for (const file of [p.ownerUrl, p.ready, p.pid]) { try { rmSync(file, { force: true }) } catch { /* ignore */ } }
  if (opts.purge) {
    try { rmSync(p.runtime, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }); console.log(`purged ${p.runtime}`) } catch (error) { console.error(`serve: could not purge ${p.runtime}: ${error.message}`); return 1 }
  }
  return 0
}

async function cmdRun(opts) {
  const p = paths(opts.runtime)
  mkdirSync(p.home, { recursive: true })
  mkdirSync(p.runtime, { recursive: true })
  if (ownerUrlLooksValid(p.ownerUrl)) {
    console.error(`serve run: owner-url already exists at ${p.ownerUrl}; refusing to start a second instance in the same runtime`)
    return 1
  }
  let handle
  try {
    handle = await startIsolatedDshWeb({
      host: opts.host ?? detectLanHost().address,
      port: opts.port,
      requestedPort: opts.port,
      fallbackPort: false,
      launcher: resolveLauncher(undefined),
      home: p.home,
    })
  } catch (error) {
    console.error(`serve run: startup failed: ${redactLaunchToken(error instanceof Error ? error.message : String(error))}`)
    return 1
  }
  const ownerUrl = new URL(handle.origin)
  const token = handle.token
  ownerUrl.searchParams.set('token', token)
  const temp = join(p.runtime, `owner-url.${process.pid}.tmp`)
  writeFileSync(temp, ownerUrl.href)
  renameSync(temp, p.ownerUrl)
  const ready = { origin: handle.origin, host: handle.host, port: handle.port, helperPid: process.pid, startedAt: new Date().toISOString(), ownerUrlFile: p.ownerUrl }
  writeFileSync(join(p.runtime, 'ready.tmp'), JSON.stringify(ready))
  renameSync(join(p.runtime, 'ready.tmp'), p.ready)
  console.log(`serve run: listening on ${handle.origin}; owner URL saved to ${p.ownerUrl}`)

  let stopping = false
  const onSignal = (signal) => {
    if (stopping) return
    stopping = true
    console.log(`serve run: ${signal} received, stopping`)
    handle.stop().catch(() => undefined)
  }
  process.on('SIGINT', () => onSignal('SIGINT'))
  process.on('SIGTERM', () => onSignal('SIGTERM'))

  // Block until dsh web exits (normally on SIGINT/SIGTERM, or unexpectedly).
  await handle.waitForExit()
  try { await handle.stop() } catch { /* ignore */ }
  for (const file of [p.ownerUrl, p.ready]) { try { rmSync(file, { force: true }) } catch { /* ignore */ } }
  if (stopping) { console.log('serve run: stopped'); return 0 }
  console.error('serve run: dsh web exited unexpectedly')
  return 1
}

async function main() {
  let opts
  try { opts = parse(process.argv.slice(2)) } catch (error) { console.error(`serve: ${error.message}`); return 2 }
  if (opts.help || opts.command === undefined) { console.log(HELP); return opts.help ? 0 : 2 }
  switch (opts.command) {
    case 'start': return cmdStart(opts)
    case 'status': return cmdStatus(opts)
    case 'url': return cmdUrl(opts)
    case 'stop': return cmdStop(opts)
    case 'run': return cmdRun(opts)
    default: console.error(`serve: unknown command ${JSON.stringify(opts.command)} (expected start, status, url, stop)`); return 2
  }
}

process.exitCode = await main()
