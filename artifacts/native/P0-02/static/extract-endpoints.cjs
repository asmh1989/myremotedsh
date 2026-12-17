/**
 * P0-02 static evidence: extract every Remote endpoint declared by the installed
 * DSH 0.3.0-rc.3 generated `lib/typert.remote-client.js` descriptors.
 *
 * Read-only over the extracted source snapshot of the installed DSH 0.3.0-rc.3
 * app.asar (default: %TEMP%\dsh-src-rc3; override with DSH_SRC_SNAPSHOT or a
 * positional snapshot path), reading each package's lib/typert.remote-client.js.
 * Writes compact evidence inside artifacts/native/P0-02/static/.
 * The full generated parameter/result JSON Schemas (large, ~2.7 MB) are
 * reproducible via `node extract-endpoints.cjs --full <path>` and are NOT kept
 * in the repository.
 *
 * No credentials, no runtime network access.
 */
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const positionalRoot = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : undefined
const ROOT = process.env.DSH_SRC_SNAPSHOT || positionalRoot || path.join(os.tmpdir(), 'dsh-src-rc3')
const OUT_DIR = path.resolve(__dirname)
const OUT_FILE = path.join(OUT_DIR, 'endpoints-summary.json')

const fullFlagAt = process.argv.indexOf('--full')
const FULL_FILE = fullFlagAt === -1
  ? null
  : path.resolve(process.argv[fullFlagAt + 1] || path.join(os.tmpdir(), 'dsh-p0-02-endpoints-full.json'))

/** P0 必需：达到 docs/native-workspace.md §3 P0 只读/最小会话目标所需。 */
const P0 = new Set([
  'session/list',
  'session/events',
  'session/page', // deprecated alias of events, same implementation
  'session/follow',
  'session/state',
  'session/observeState',
  'session/control',
  'session/create',
  'session/prompt',
  'session/cancel',
  'session/wait',
  'workspace/follow',
])

/** P1 相关：docs §5（项目树/会话列表）与后续首屏数据，或 P0 的相邻只读/交互能力。 */
const P1_NAMESPACES = new Set([
  'workspace', 'workspaceFiles', 'settings', 'models', 'remoteAccess', 'remoteConnection',
  'userQuestions', 'subagents', 'commands', 'fileUploads', 'sessionStatus', 'sessionAutoResume',
  'messageFeedback', 'permissionPresets', 'skills', 'directoryPicker', 'agentPresets',
  'fileReferences', 'sessionReferenceResolver', 'sessionFeedback',
])
const P1_SESSION = new Set([
  'session/attachment', 'session/search', 'session/rename', 'session/fork', 'session/selectModel',
  'session/updateQueue', 'session/projections', 'session/observeProjections', 'session/observeEvent',
  'session/page',
])

/** The generated descriptors never call z at module load: every schema is a lazy arrow. */
const zStub = new Proxy(function () {}, { get: () => () => chainable, apply: () => chainable })
const chainable = new Proxy({}, { get: (_t, key) => (key === 'then' ? undefined : () => chainable) })

function loadSpec(file) {
  let text = fs.readFileSync(file, 'utf8')
  text = text.split(/\r?\n/).filter(line => !/^import\s/.test(line)).join('\n')
  text = text.replace(/^export\s+const\s+TYPERT_REMOTE\s*=/m, 'const TYPERT_REMOTE =')
  text = text.replace(/^export\s+default\s+TYPERT_REMOTE\s*;?\s*$/m, '')
  const fn = new Function('createTypertRemoteInfo', 'z', `${text}\nreturn TYPERT_REMOTE`)
  return fn((value) => value, zStub)
}

/** Shorten the generated typeSymbol, e.g. `@deepseek-ai/dsh-api-session-controller/types#SessionListRequest` -> `SessionListRequest`. */
function shortType(symbol) {
  if (typeof symbol !== 'string') return undefined
  const hash = symbol.lastIndexOf('#')
  return hash === -1 ? symbol : symbol.slice(hash + 1)
}

/**
 * Structural key points as a compact type text (not JSON Schema). Examples:
 * `{cursor?}`, `{kind:"session",sessionId:string}`, `{minMessages:number,minTurns:number}`,
 * `array<...>`, `"a"|"b"`, `null|{...}`. Full schemas live in --full output.
 */
function shapeText(schema, depth = 0) {
  if (schema === undefined || schema === null) return 'json'
  if (Array.isArray(schema)) return schema.map(s => shapeText(s, depth + 1)).join('|')
  if (schema.oneOf) return schema.oneOf.map(s => shapeText(s, depth + 1)).join('|')
  if (schema.enum) return schema.enum.map(v => JSON.stringify(v)).join('|')
  if (schema.const !== undefined) return JSON.stringify(schema.const)
  const type = schema.type
  if (type === 'string' || type === 'number' || type === 'boolean' || type === 'null') return type
  if (type === 'array') return depth > 2 ? 'array' : `array<${shapeText(schema.items, depth + 1)}>`
  if (type === 'object') {
    if (!schema.properties || Object.keys(schema.properties).length === 0) {
      return schema.additionalProperties === false ? '{}' : 'object'
    }
    if (depth > 2) return 'object'
    const required = schema.required || []
    const fields = Object.entries(schema.properties).map(([key, value]) =>
      `${key}${required.includes(key) ? '' : '?'}:${shapeText(value, depth + 1)}`)
    if (schema.additionalProperties !== false) fields.push('...')
    return `{${fields.join(',')}}`
  }
  return 'json'
}

/** First sentence of a description, whitespace-collapsed and capped. */
function brief(text, max = 110) {
  if (typeof text !== 'string') return undefined
  const one = text.replace(/\s+/g, ' ').trim()
  return one.length <= max ? one : `${one.slice(0, max - 1)}…`
}

const packages = fs.readdirSync(ROOT, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name)
  .sort()

const endpoints = []
const full = []
const packageNames = []
const parseFailures = []

for (const pkg of packages) {
  const file = path.join(ROOT, pkg, 'lib', 'typert.remote-client.js')
  if (!fs.existsSync(file)) continue
  let spec
  try {
    spec = loadSpec(file)
  } catch (error) {
    parseFailures.push({ package: pkg, error: String(error && error.stack || error) })
    continue
  }
  packageNames.push(pkg)
  for (const [endpoint, def] of Object.entries(spec.methods || {})) {
    const priority = P0.has(endpoint) ? 'P0' : (P1_SESSION.has(endpoint) || P1_NAMESPACES.has(endpoint.split('/')[0])) ? 'P1' : 'other'
    const args = (def.parameters || []).map((parameter) => {
      const wire = parameter.wire ?? parameter.name
      const codec = parameter.codec || {}
      const strictCodec = parameter.strictCodec || codec
      const entry = {
        wire,
        required: parameter.acceptsUndefined !== true,
        ...(parameter.source === 'json' ? {} : { source: parameter.source }),
        ...(shortType(codec.typeSymbol || strictCodec.typeSymbol) === undefined ? {} : { type: shortType(codec.typeSymbol || strictCodec.typeSymbol) }),
        ...(parameter.lookup === undefined ? {} : { lookup: parameter.lookup }),
      }
      const schema = strictCodec.jsonSchema ?? codec.jsonSchema
      if (schema !== undefined) entry.shape = shapeText(schema)
      else if (strictCodec.jsonSchemaError !== undefined) entry.schemaError = true
      return entry
    })
    const result = def.result || {}
    const entry = {
      endpoint,
      pkg,
      service: def.service,
      mode: def.mode === 'stream' ? 'stream' : 'unary',
      ...(def.cancellation === undefined ? {} : { cancellation: true }),
      priority,
      args,
      result: {
        ...(shortType(result.typeSymbol) === undefined ? {} : { type: shortType(result.typeSymbol) }),
        ...(priority === 'other' || brief(result.description) === undefined ? {} : { brief: brief(result.description) }),
        ...(result.jsonSchema === undefined ? { schemaError: true } : {}),
      },
      source: def.sourceLocation
        ? `${def.sourceLocation.file}:${def.sourceLocation.line}`
        : null,
    }
    endpoints.push(entry)
    if (FULL_FILE !== null) {
      full.push({
        endpoint, package: pkg, service: def.service, description: def.description,
        mode: entry.mode, invocation: def.invocation, cancellation: def.cancellation,
        parameters: (def.parameters || []).map((parameter) => ({
          name: parameter.name, wire: parameter.wire ?? parameter.name,
          ...(parameter.description === undefined ? {} : { description: parameter.description }),
          ...(parameter.acceptsUndefined === true ? { acceptsUndefined: true } : {}),
          ...(parameter.lookup === undefined ? {} : { lookup: parameter.lookup }),
          typeSymbol: parameter.codec?.typeSymbol ?? parameter.strictCodec?.typeSymbol,
          jsonSchema: parameter.codec?.jsonSchema ?? null,
          ...(parameter.codec?.jsonSchemaError === undefined ? {} : { jsonSchemaError: parameter.codec.jsonSchemaError }),
          strictJsonSchema: parameter.strictCodec?.jsonSchema ?? parameter.codec?.jsonSchema ?? null,
        })),
        result: {
          mode: result.mode, typeSymbol: result.typeSymbol,
          ...(result.description === undefined ? {} : { description: result.description }),
          ...(result.jsonSchema === undefined ? {} : { jsonSchema: result.jsonSchema }),
          ...(result.jsonSchemaError === undefined ? {} : { jsonSchemaError: result.jsonSchemaError }),
        },
        sourceLocation: def.sourceLocation,
      })
    }
  }
}

endpoints.sort((a, b) => a.priority.localeCompare(b.priority) || a.endpoint.localeCompare(b.endpoint) || a.pkg.localeCompare(b.pkg))

const byNamespace = {}
for (const e of endpoints) {
  const ns = e.endpoint.split('/')[0]
  byNamespace[ns] = (byNamespace[ns] || 0) + 1
}
const priorityCounts = { P0: 0, P1: 0, other: 0 }
for (const e of endpoints) priorityCounts[e.priority] += 1

const summary = {
  meta: {
    generatedAt: new Date().toISOString(),
    tool: 'artifacts/native/P0-02/static/extract-endpoints.cjs',
    source: 'DeepSeek Harness 0.3.0-rc.3 extracted snapshot: */lib/typert.remote-client.js (generated Client face of the Typert Remote definitions).',
    note: 'Wire args key = parameter.wire ?? parameter.name; HTTP payload = {args:{...}} (dsh-api-gateway/src/client/index.ts:460,494). Required = no acceptsUndefined. All 328 descriptors declare invocation.kind="direct". shape is compact type text derived from the strict Codec JSON Schema; result.brief is kept for P0/P1 only; full schemas are reproducible with --full and are not stored in the repo.',
    fullSchemaCommand: 'node artifacts/native/P0-02/static/extract-endpoints.cjs --full %TEMP%\\dsh-p0-02-endpoints-full.json (after setting DSH_SRC_SNAPSHOT if the snapshot moved)',
    priorityPolicy: {
      P0: 'required for docs/native-workspace.md §3 P0: session list/history/follow/state/control/create/prompt/cancel/wait + workspace/follow; session/page included as deprecated alias',
      P1: '§5 项目树/会话列表 adjacent reads+commands (workspace/*, session search/rename/fork/selectModel/updateQueue/…), first-use data (settings/describe, models/catalog, remoteAccess/follow, agentPresets/list, commands/list, skills/list) and interactive tools (userQuestions/*, subagents/*, fileUploads/upload, …)',
      other: 'remaining 300+ endpoints (P2+ / right-panel / terminal / plugins / experimental); not audited for native use',
    },
  },
  counts: {
    packagesWithRemote: packageNames.length,
    endpoints: endpoints.length,
    unary: endpoints.filter(e => e.mode === 'unary').length,
    stream: endpoints.filter(e => e.mode === 'stream').length,
    namespaces: Object.keys(byNamespace).length,
    parseFailures: parseFailures.length,
  },
  priorityCounts,
  byNamespace,
  parseFailures,
  packages: packageNames,
  endpoints,
}

// One endpoint per line keeps the file readable without pretty-print bloat.
const { endpoints: endpointRows, ...head } = summary
const headText = JSON.stringify(head)
const body = endpointRows.map(row => `    ${JSON.stringify(row)}`).join(',\n')
fs.writeFileSync(OUT_FILE, `${headText.slice(0, -1)},\n  "endpoints": [\n${body}\n  ]\n}\n`, 'utf8')
if (FULL_FILE !== null) {
  fs.writeFileSync(FULL_FILE, JSON.stringify({ meta: summary.meta, counts: summary.counts, endpoints: full }, null, 2) + '\n', 'utf8')
  process.stdout.write(`full schema -> ${FULL_FILE} (${fs.statSync(FULL_FILE).size} bytes)\n`)
}
process.stdout.write(`wrote ${OUT_FILE} (${fs.statSync(OUT_FILE).size} bytes, ${endpoints.length} endpoints: P0=${priorityCounts.P0} P1=${priorityCounts.P1} other=${priorityCounts.other}; ${parseFailures.length} parse failures)\n`)
