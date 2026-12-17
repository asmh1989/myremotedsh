#!/usr/bin/env node
/**
 * P0-04 / DATA-01 — empty session list on a brand-new isolated DSH_HOME.
 *
 * Starts a THROWAWAY official DSH 0.3.0-rc.3 instance on http://2.0.1.3:3093 with
 * a fresh DSH_HOME (%TEMP%\dsh-native-p04-empty\home, no model credentials, no
 * sessions), pairs through the official flow, calls session/list and expects
 * `{items: []}` (HTTP 200, result.ok=true, value has only `items`), then stops the
 * instance and removes the throwaway runtime. Does not touch the 3092 runtime.
 *
 * Evidence is written to artifacts/native/P0-04/fixtures/empty-profile-check.json;
 * no token/cookie value is printed or written.
 *
 * Usage: node tools/native-p04/empty-profile-check.mjs [--port 3093] [--host 2.0.1.3]
 */
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { rawRequest, sleep } from '../native-probe/lib/http.mjs'
import { pairAndApprove } from '../native-probe/lib/pairing.mjs'
import { assertNoSecrets } from '../native-probe/lib/evidence.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..', '..')
function arg(name, fallback) {
  const i = process.argv.indexOf(name)
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback
}
const HOST = arg('--host', '2.0.1.3')
const PORT = Number(arg('--port', '3093'))
const ORIGIN = `http://${HOST}:${PORT}`
const RUNTIME = resolve(arg('--runtime', join(tmpdir(), 'dsh-native-p04-empty')))
const OUT = resolve(arg('--out', join(REPO, 'artifacts', 'native', 'P0-04', 'fixtures')))
const OWNER_FILE = join(RUNTIME, 'owner-url.txt')
const secrets = []
const track = (label, value) => { if (typeof value === 'string' && value.length >= 6) secrets.push({ label, value }) }

function probe(port, timeoutMs = 700) {
  return new Promise((resolvePromise) => {
    const socket = connect({ host: HOST, port })
    let done = false
    const finish = (v) => { if (done) return; done = true; socket.destroy(); resolvePromise(v) }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
  })
}

function run(script, args) {
  const r = spawnSync(process.execPath, [join(REPO, script), ...args], { cwd: REPO, encoding: 'utf8', timeout: 120_000, windowsHide: true })
  return { script, exitCode: r.status, stdout: (r.stdout ?? '').trim(), stderr: (r.stderr ?? '').trim() }
}

async function main() {
  mkdirSync(OUT, { recursive: true })
  if (await probe(PORT)) throw new Error(`refusing: ${HOST}:${PORT} is already in use (not touching foreign instances)`)
  if (existsSync(RUNTIME)) throw new Error(`refusing: throwaway runtime already exists (${RUNTIME}); remove it manually or pass --runtime`)
  mkdirSync(join(RUNTIME, 'home'), { recursive: true })

  const doc = {
    schema: 'P0-04-empty-profile-check-v1',
    generatedAt: new Date().toISOString(),
    purpose: 'DATA-01 空列表: a brand-new isolated DSH_HOME has zero sessions; session/list returns {items: []}.',
    origin: ORIGIN,
    runtime: RUNTIME.startsWith(tmpdir()) ? `%TEMP%${RUNTIME.slice(tmpdir().length)}` : RUNTIME,
    steps: {},
    checks: {},
  }

  const started = Date.now()
  const start = run('tools/e2e/start-dsh-web.mjs', ['--host', HOST, '--port', String(PORT), '--runtime', RUNTIME])
  doc.steps.start = start
  doc.steps.startMs = Date.now() - started
  if (start.exitCode !== 0 || !existsSync(OWNER_FILE)) throw new Error(`throwaway instance failed to start (exit ${start.exitCode})`)
  doc.steps.ready = true
  console.log(`[empty] throwaway instance started on ${ORIGIN} (runtime ${doc.runtime}), ${doc.steps.startMs}ms`)

  try {
    const ownerUrl = readFileSync(OWNER_FILE, 'utf8').trim()
    track('owner-url', ownerUrl)
    const token = new URL(ownerUrl).searchParams.get('token')
    track('owner-token', token)
    const paired = await pairAndApprove({ origin: ORIGIN, token })
    track('remote-cookie', paired.remoteCookie)
    track('remote-cookie-value', paired.remoteCookie.slice(paired.remoteCookie.indexOf('=') + 1))
    track('pairing-secret', paired.credential?.secret)
    track('pairing-code', paired.pairingCode)
    track('owner-cookie', paired.ownerCookie)

    const rpc = async (endpoint, args) => {
      const t0 = Date.now()
      const res = await rawRequest(ORIGIN, {
        method: 'POST', path: `/api/${endpoint}`,
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'sec-fetch-site': 'same-origin', cookie: paired.remoteCookie },
        body: JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method: endpoint, payload: { args } }),
      })
      return { status: res.status, ms: Date.now() - t0, envelope: res.json }
    }

    const list1 = await rpc('session/list', { _request: {} })
    const value1 = list1.envelope?.result?.value
    const items1 = Array.isArray(value1?.items) ? value1.items : null
    const list2 = await rpc('session/list', { _request: { cursor: 'probe-empty-cursor' } })
    const value2 = list2.envelope?.result?.value
    const items2 = Array.isArray(value2?.items) ? value2.items : null
    // Side-effect free read: after both calls the home must still contain no session log files.
    const sessionDir = join(RUNTIME, 'home', 'sessions')
    const sessionFileCount = existsSync(sessionDir) ? (await import('node:fs')).readdirSync(sessionDir, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).length : 0

    doc.steps.sessionList = {
      request: { endpoint: 'session/list', args: { _request: {} } },
      httpStatus: list1.status,
      ms: list1.ms,
      resultOk: list1.envelope?.result?.ok ?? null,
      valueKeys: value1 && typeof value1 === 'object' ? Object.keys(value1) : null,
      itemCount: items1?.length ?? null,
      items: items1,
      rawEnvelopeShape: {
        type: list1.envelope?.type ?? null,
        rpcIdPresent: typeof list1.envelope?.rpcId === 'string',
        resultKeys: list1.envelope?.result ? Object.keys(list1.envelope.result) : null,
      },
    }
    doc.steps.sessionListWithCursor = {
      request: { endpoint: 'session/list', args: { _request: { cursor: 'probe-empty-cursor' } } },
      httpStatus: list2.status,
      resultOk: list2.envelope?.result?.ok ?? null,
      itemCount: items2?.length ?? null,
    }
    doc.steps.homeAfterReads = { sessionsDirExists: existsSync(sessionDir), sessionFileCount }
    doc.checks.emptyItems = list1.status === 200 && list1.envelope?.result?.ok === true && Array.isArray(items1) && items1.length === 0
    doc.checks.valueIsItemsOnly = Boolean(value1) && Object.keys(value1).sort().join(',') === 'items'
    doc.checks.cursorProbeAlsoEmpty = list2.status === 200 && items2?.length === 0
    doc.checks.readsCreatedNoSessionFiles = sessionFileCount === 0
    doc.checks.pairingOfficial = paired.remoteCookieName.length > 0
    console.log(`[empty] session/list: status=${list1.status} ok=${list1.envelope?.result?.ok} items=${items1?.length} valueKeys=${JSON.stringify(doc.steps.sessionList.valueKeys)}`)
  } finally {
    const stop = run('tools/e2e/stop-dsh-web.mjs', ['--runtime', RUNTIME])
    doc.steps.stop = stop
    const t0 = Date.now()
    while (Date.now() - t0 < 20_000 && (await probe(PORT))) await sleep(300)
    doc.steps.portClosedAfterStop = !(await probe(PORT))
    doc.steps.stopped = stop.exitCode === 0 && doc.steps.portClosedAfterStop
    // Remove the throwaway runtime (its owner-url.txt/server.out.log hold the launch token).
    // This is ONLY the throwaway %TEMP%\dsh-native-p04-empty runtime, never the 3092 runtime.
    try {
      const base = RUNTIME.slice(tmpdir().length + 1)
      if (doc.steps.stopped && RUNTIME.startsWith(tmpdir()) && base.startsWith('dsh-native-p04-empty')) {
        rmSync(RUNTIME, { recursive: true, force: true })
        doc.steps.throwawayRuntimeRemoved = !existsSync(RUNTIME)
      }
    } catch { doc.steps.throwawayRuntimeRemoved = false }
  }

  doc.checks.stoppedCleanly = doc.steps.stopped === true
  doc.checks.summary = {
    total: Object.keys(doc.checks).filter((k) => k !== 'summary').length,
    pass: Object.entries(doc.checks).filter(([k, v]) => k !== 'summary' && v === true).length,
    failed: Object.entries(doc.checks).filter(([k, v]) => k !== 'summary' && v === false).map(([k]) => k),
  }
  doc.finishedAt = new Date().toISOString()
  // Scrub absolute paths: this doc is bare (no full event streams), so a plain textual scrub is enough.
  const text = `${JSON.stringify(doc, null, 2)}\n`
    .replace(/[A-Za-z]:\\+Users\\+sun\\+AppData\\+Local\\+Temp/gi, '<TEMP>')
    .replace(/[A-Za-z]:\\+Users\\+sun/gi, '<HOME>')
    .replace(/[A-Za-z]:\\+git\\+myremotedsh/gi, '<REPO>')
  assertNoSecrets(text, secrets)
  if (/(?:[?&]token=)[A-Za-z0-9_-]{20,}/.test(text) || /dsh-remote-[A-Za-z0-9_-]+=/.test(text) || /C:\\+Users\\+sun/i.test(text)) {
    throw new Error('evidence leak guard: empty-profile-check.json failed pattern scan')
  }
  writeFileSync(join(OUT, 'empty-profile-check.json'), text)
  console.log(`[empty] done: ${JSON.stringify(doc.checks.summary)}`)
  process.exitCode = doc.checks.summary.failed.length === 0 ? 0 : 1
}

main().catch((error) => {
  console.error(`[empty] FAILED: ${error?.stack ?? error}`)
  process.exitCode = 1
})
