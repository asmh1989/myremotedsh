/**
 * P2-05 test-only Cordis Host plugin: deterministic, harmless interaction probes.
 *
 * Loaded ONLY through the `--patch tools/native-p205/p205.overlay.yml` overlay of
 * the isolated `tools/native-p205/start-host.mjs` Host. This file is never part
 * of the app, the normal profile, or the production 3092 Host.
 *
 * It exposes a small loopback-only control server used by e2e-client.mjs:
 *   GET  /health   - plugin/control server status (never returns secrets)
 *   GET  /status   - trigger records with phase and settled outcome
 *   POST /trigger  - {kind:'approval'|'question', agentId, variant?}
 *
 * Two deterministic waterfalls are available:
 *
 * 1. approval/request: dispatched directly on the live agent's scope carrier with
 *    ctx.waterfall(...). The request is a synthetic, harmless probe
 *    (toolName "p205.safe-approval-probe"); NO tool exists, NO tool executes, and
 *    this plugin never submits an approval outcome itself. The result comes back
 *    through the real api-remotes -> gateway -> `$events` -> `$events/result`
 *    round trip. This does NOT call ApprovalService.request (which requires an
 *    open turn and writes approval/asked|decided audit events): the probe covers
 *    the remote waterfall wire, not the tool pipeline or its audit pair.
 *
 * 2. user-questions/request: calls the real ctx.userQuestions.ask({agent,
 *    questions}) service. The two-question blocking request (no wait/timeout)
 *    covers single-select, multi-select, custom text, and skip through the
 *    client's answer encoding. It is not tied to a tool call, so no tool result
 *    or userQuestions projection is created.
 *
 *    variant "timed" uses the real ctx.userQuestions.askTimed({agent,questions},
 *    "p205-timed-<uuid>", 8000): wait.timed + attachWait claim wire. variant
 *    "deadline" uses ask({agent,questions,timeoutMs:8000}): timeout:{id} +
 *    watchTimeout/holdTimeout wire. Neither is a tool call, so neither creates a
 *    userQuestions projection/continued card (continued cards need synthetic or
 *    real tool-call coverage).
 *
 * Safety: the control server binds 127.0.0.1 only. Trigger bodies cannot choose
 * arbitrary tool names, prompts, commands, or outcomes. The only outcomes this
 * plugin sees are those sent by an owner client over `$events/result`. Nothing
 * here submits an approval grant or `next`; the e2e client is rejection-only for
 * the synthetic approval probe.
 */
import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const name = 'p205-test-trigger'
export const inject = ['agents', 'userQuestions']

const APPROVAL_TOOL = 'p205.safe-approval-probe'
const APPROVAL_REASON = 'P2-05 synthetic approval/request waterfall probe; no tool is invoked'
const APPROVAL_DISPLAY = {
  en: 'P2-05 isolated approval probe. No tool, command, or file operation will run. Rejecting is always safe.',
  zh: 'P2-05 隔离审批探针：不会执行任何工具、命令或文件操作；拒绝始终安全。',
}

const MIXED_QUESTIONS = [
  {
    id: 'p205-single',
    question: 'P2-05 probe: choose one option (or type a custom answer).',
    detail: 'Synthetic user-questions/request from the isolated P2-05 test plugin. Nothing is written or executed.',
    header: 'P2-05 single',
    options: [
      { label: 'P2-05 Option A', description: 'First deterministic option' },
      { label: 'P2-05 Option B', description: 'Second deterministic option' },
    ],
  },
  {
    id: 'p205-multi',
    question: 'P2-05 probe: choose one or more options (or skip this question).',
    detail: 'Multiple selections and a custom note are allowed for this probe.',
    header: 'P2-05 multi',
    multiSelect: true,
    options: [
      { label: 'P2-05 Multi A', description: 'Alpha' },
      { label: 'P2-05 Multi B', description: 'Bravo' },
      { label: 'P2-05 Multi C', description: 'Charlie' },
    ],
  },
]

const FREEFORM_QUESTIONS = [
  {
    id: 'p205-text',
    question: 'P2-05 probe: type a custom answer (this question has no options).',
    detail: 'Typing text must submit custom with an empty selected list.',
    header: 'P2-05 text',
  },
  {
    id: 'p205-skip',
    question: 'P2-05 probe: this question is meant to be skipped.',
    detail: 'Skipping must submit an empty selected list and no custom field.',
    header: 'P2-05 skip',
    options: [
      { label: 'P2-05 Skip A', description: 'First option' },
      { label: 'P2-05 Skip B', description: 'Second option' },
    ],
  },
]

/** One quick question for the timed wait (`askTimed`, Host deadline 8s). */
const TIMED_QUESTIONS = [
  {
    id: 'p205-timed',
    question: 'P2-05 timed probe: answer before the 8 second Host deadline, or leave it to time out.',
    detail: 'Isolated timed user-questions probe. No tool call, file, or command is involved.',
    header: 'P2-05 timed',
    options: [
      { label: 'P2-05 Timed A', description: 'First timed option' },
      { label: 'P2-05 Timed B', description: 'Second timed option' },
    ],
  },
]

/** One blocking question with a Host timeout (`ask(...timeoutMs)`, 8s). */
const DEADLINE_QUESTIONS = [
  {
    id: 'p205-deadline',
    question: 'P2-05 deadline probe: answer within 8 seconds, or tap "keep waiting" to hold the deadline.',
    detail: 'Isolated blocking user-questions probe with watchTimeout/holdTimeout. No tool call is involved.',
    header: 'P2-05 deadline',
    options: [
      { label: 'P2-05 Deadline A', description: 'First deadline option' },
      { label: 'P2-05 Deadline B', description: 'Second deadline option' },
    ],
  },
]

/** Describe an error without dumping arbitrary objects (they could contain request data). */
function errorSummary(error) {
  if (error && typeof error === 'object') {
    return {
      name: typeof error.name === 'string' ? error.name : 'Error',
      ...(typeof error.code === 'string' ? { code: error.code } : {}),
      message: typeof error.message === 'string' ? error.message.slice(0, 400) : 'unknown error',
    }
  }
  return { name: 'Error', message: String(error).slice(0, 400) }
}

function sendJson(res, status, body) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store',
  })
  res.end(text)
}

function readSmallJson(req, limit = 16 * 1024) {
  return new Promise((resolveBody, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('control request body is too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
      } catch {
        reject(new Error('control request body is not JSON'))
      }
    })
    req.on('error', reject)
  })
}

export function apply(ctx) {
  const configPort = Number(process.env.P205_CONTROL_PORT)
  if (!Number.isInteger(configPort) || configPort < 1 || configPort > 65535) {
    throw new Error('p205-test-trigger: P205_CONTROL_PORT must be a valid loopback port')
  }

  /** Trigger records: only synthetic probe data and the settled outcome are kept, in memory. */
  const triggers = new Map()
  let scopeTarget
  let scopeImportError
  let listening = false
  let listenError

  function modulesPath() {
    if (process.env.P205_SCOPE_MODULE) return resolve(process.env.P205_SCOPE_MODULE)
    // process.argv[1] is .../app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js
    const cli = process.argv[1]
    if (typeof cli !== 'string' || !cli) return undefined
    const dshRoot = resolve(dirname(cli), '../../../..')
    return join(dshRoot, 'node_modules', '@deepseek-ai', 'dsh-scope', 'lib', 'index.js')
  }

  async function loadScopeTarget() {
    if (scopeTarget) return scopeTarget
    const path = modulesPath()
    if (!path) throw new Error('cannot locate @deepseek-ai/dsh-scope: P205_SCOPE_MODULE is unset')
    try {
      const mod = await import(pathToFileURL(path).href)
      if (typeof mod.scopeTarget !== 'function') throw new Error('dsh-scope does not export scopeTarget')
      scopeTarget = mod.scopeTarget
      return scopeTarget
    } catch (error) {
      scopeImportError = errorSummary(error)
      throw error
    }
  }

  function liveAgent(agentId) {
    const agent = ctx.agents.get(agentId)
    if (agent === undefined) return undefined
    if (ctx.agents.list().every((candidate) => candidate !== agent)) return undefined
    if (agent.session?.header?.origin === 'subagent') return undefined
    return agent
  }

  async function runApproval(agent, variant) {
    const scoped = await loadScopeTarget()
    const carrier = scoped(agent, agent)
    const request = {
      agent,
      toolName: APPROVAL_TOOL,
      ...(variant === 'minimal' ? {} : {
        callId: 'p205-call-' + randomUUID(),
        reason: APPROVAL_REASON,
        displayReason: { ...APPROVAL_DISPLAY },
      }),
    }
    // Same scoped waterfall the approval service dispatches. The fallback only
    // runs if every remote listener delegates with `next`; the e2e never sends it.
    return await ctx.waterfall(carrier, 'approval/request', request, () => Promise.resolve('unavailable'))
  }

  async function runQuestion(agent, variant) {
    if (variant === 'timed') {
      const callId = 'p205-timed-' + randomUUID()
      return await ctx.userQuestions.askTimed({ agent, questions: TIMED_QUESTIONS }, callId, 8000)
    }
    if (variant === 'deadline') {
      return await ctx.userQuestions.ask({ agent, questions: DEADLINE_QUESTIONS, timeoutMs: 8000 })
    }
    const questions = variant === 'freeform' ? FREEFORM_QUESTIONS : MIXED_QUESTIONS
    return await ctx.userQuestions.ask({ agent, questions })
  }

  function beginTrigger(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return { status: 400, body: { ok: false, error: { code: 'BAD_TRIGGER', message: 'body must be a JSON object' } } }
    }
    const keys = Object.keys(body)
    if (!keys.every((key) => key === 'kind' || key === 'agentId' || key === 'variant')) {
      return { status: 400, body: { ok: false, error: { code: 'BAD_TRIGGER', message: 'only kind, agentId, variant are accepted' } } }
    }
    const { kind, agentId, variant } = body
    if (kind !== 'approval' && kind !== 'question') {
      return { status: 400, body: { ok: false, error: { code: 'BAD_TRIGGER', message: 'kind must be approval or question' } } }
    }
    if (typeof agentId !== 'string' || agentId.length === 0) {
      return { status: 400, body: { ok: false, error: { code: 'BAD_TRIGGER', message: 'agentId must be a non-empty string' } } }
    }
    const allowedVariants = kind === 'approval' ? ['full', 'minimal'] : ['mixed', 'freeform', 'timed', 'deadline']
    const chosen = variant === undefined ? allowedVariants[0] : variant
    if (!allowedVariants.includes(chosen)) {
      return { status: 400, body: { ok: false, error: { code: 'BAD_TRIGGER', message: `variant must be one of ${allowedVariants.join(', ')}` } } }
    }
    const agent = liveAgent(agentId)
    if (agent === undefined) {
      return { status: 409, body: { ok: false, error: { code: 'AGENT_NOT_LIVE', message: 'agentId is not a live root Agent of this isolated Host' } } }
    }

    const record = {
      id: randomUUID(),
      kind,
      variant: chosen,
      agentId,
      phase: 'pending',
      startedAt: Date.now(),
      elapsedMs: undefined,
      outcome: undefined,
      error: undefined,
    }
    triggers.set(record.id, record)
    console.error(`[p205-test-trigger] trigger ${record.id} kind=${kind} variant=${chosen} phase=pending`)
    void (async () => {
      try {
        const outcome = kind === 'approval' ? await runApproval(agent, chosen) : await runQuestion(agent, chosen)
        record.outcome = outcome
        record.phase = 'settled'
      } catch (error) {
        record.error = errorSummary(error)
        record.phase = 'error'
      } finally {
        record.elapsedMs = Date.now() - record.startedAt
        console.error(`[p205-test-trigger] trigger ${record.id} kind=${kind} phase=${record.phase} elapsedMs=${record.elapsedMs}`)
      }
    })()
    return { status: 202, body: { ok: true, trigger: { id: record.id, kind, variant: chosen, phase: record.phase } } }
  }

  function snapshot(record) {
    return {
      id: record.id,
      kind: record.kind,
      variant: record.variant,
      phase: record.phase,
      startedAt: record.startedAt,
      elapsedMs: record.elapsedMs,
      ...(Object.hasOwn(record, 'outcome') ? { outcome: record.outcome } : {}),
      ...(record.error === undefined ? {} : { error: record.error }),
    }
  }

  const server = http.createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (req.method === 'GET' && url.pathname === '/health') {
        sendJson(res, 200, {
          ok: true,
          plugin: name,
          loopbackOnly: true,
          listening,
          ...(listenError ? { listenError } : {}),
          scopeTargetReady: typeof scopeTarget === 'function',
          ...(scopeImportError ? { scopeImportError } : {}),
        })
        return
      }
      if (req.method === 'GET' && url.pathname === '/status') {
        sendJson(res, 200, { ok: true, now: Date.now(), triggers: [...triggers.values()].map(snapshot) })
        return
      }
      if (req.method === 'POST' && url.pathname === '/trigger') {
        const body = await readSmallJson(req)
        const result = beginTrigger(body)
        sendJson(res, result.status, result.body)
        return
      }
      sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND' } })
    })().catch((error) => {
      try {
        sendJson(res, 500, { ok: false, error: errorSummary(error) })
      } catch {
        // The connection is already gone.
      }
    })
  })

  server.on('error', (error) => {
    listenError = errorSummary(error)
    console.error(`[p205-test-trigger] control server error: ${listenError.code ?? listenError.name}`)
  })

  ctx.effect(() => {
    server.listen(configPort, '127.0.0.1', () => {
      listening = true
      console.error(`[p205-test-trigger] control server listening on http://127.0.0.1:${configPort}`)
    })
    return () => new Promise((resolveClose) => {
      if (!server.listening) {
        resolveClose()
        return
      }
      server.close(() => resolveClose())
    })
  }, 'p205-test-trigger: loopback control server')
}
