#!/usr/bin/env node
/**
 * P0-04 evidence leak scan (zero dependencies).
 *
 * Scans artifacts/native/P0-04/fixtures/ (and this tools/native-p04/ directory)
 * for credential-shaped content, and — without ever printing a value — checks
 * that the isolated runtime's current owner token and the long literals in the
 * isolated DSH_HOME/.credentials.yaml do not appear in the evidence.
 *
 * Usage:
 *   node tools/native-p04/leak-scan.mjs
 *   node tools/native-p04/leak-scan.mjs --dir artifacts/native/P0-04/fixtures --tools tools/native-p04
 *   node tools/native-p04/leak-scan.mjs --runtime "%TEMP%\dsh-native-p04" --write-report
 *
 * Exit code 0 = no hit; 1 = at least one hit (file + pattern name only, no value).
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..', '..')
function arg(name, fallback) {
  const i = process.argv.indexOf(name)
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback
}
const DIR = resolve(arg('--dir', join(REPO, 'artifacts', 'native', 'P0-04', 'fixtures')))
const TOOLS = resolve(arg('--tools', join(REPO, 'tools', 'native-p04')))
const RUNTIME = resolve(arg('--runtime', join(tmpdir(), 'dsh-native-p04')))
const WRITE_REPORT = process.argv.includes('--write-report')

const PATTERNS = [
  ['remote-cookie-pair', /dsh-remote-[A-Za-z0-9_-]+=/],
  ['auth-cookie-pair', /dsh-auth-[A-Za-z0-9_-]+=/],
  ['token-query', /[?&]token=/i],
  ['cookie-header-with-value', /\bCookie:\s*[^\s"'`]+/i],
  ['api-key-assignment', /NP_API_KEY\s*[:=]\s*[^\s"']+/],
  ['windows-user-home', /[A-Za-z]:[\\/]+Users[\\/]+sun/i],
  ['repo-absolute-path', /D:[\\/]+git[\\/]+myremotedsh/i],
  ['owner-url-file-mention-with-token', /owner-url\.txt[^\n]{0,40}\?token=/i],
]

function walk(root, out = []) {
  if (!existsSync(root)) return out
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const abs = join(root, entry.name)
    if (entry.isDirectory()) walk(abs, out)
    else if (entry.isFile()) out.push(abs)
  }
  return out
}

const files = [...walk(DIR), ...walk(TOOLS)].filter((file) => /\.(json|md|mjs|txt|log)$/i.test(file))
// These tool sources contain the very regex/path literals used for scanning (e.g. the
// Cookie-header / token-query patterns, the scrubbed user-home path) or build requests
// with `cookie: <variable>` headers, so their own source text would self-match.
// They are still covered by the literal-secret comparison below.
const selfReferentialPatternFiles = new Set([
  join(TOOLS, 'fixtures.mjs'),
  join(TOOLS, 'leak-scan.mjs'),
  join(TOOLS, 'device-delete-demo.mjs'),
  join(TOOLS, 'post-web-state.mjs'),
  join(TOOLS, 'empty-profile-check.mjs'),
])
const findings = []
const secretHits = []
const vectorLog = []

// Literal secrets held only in memory: current owner token + long literals from the isolated credentials file.
const secretValues = []
try {
  const ownerUrl = readFileSync(join(RUNTIME, 'owner-url.txt'), 'utf8').trim()
  const token = new URL(ownerUrl).searchParams.get('token')
  if (token && token.length >= 20) secretValues.push({ label: 'runtime-owner-token', value: token })
} catch { /* runtime may be gone; scan still works */ }
try {
  const credText = readFileSync(join(RUNTIME, 'home', '.credentials.yaml'), 'utf8')
  let index = 0
  const candidates = []
  for (const line of credText.split(/\r?\n/)) {
    // YAML scalars (unquoted or quoted) and lone quoted strings.
    const scalar = /^\s*(?:-\s*)?[^:#\s][^:]*:\s*(.+?)\s*$/.exec(line)
    if (scalar) candidates.push(scalar[1].replace(/^["']|["']$/g, ''))
    for (const quoted of line.matchAll(/"([^"\r\n]{20,})"|'([^'\r\n]{20,})'/g)) candidates.push(quoted[1] ?? quoted[2])
  }
  for (const value of candidates) {
    index += 1
    if (value.length < 20) continue
    // skip obvious paths/timestamps/URLs; keep opaque long literals (API keys / bearer-like)
    if (/^[A-Za-z]:[\\/]|^https?:\/\/|^\d{4}-\d\d-\d\dT/.test(value)) continue
    secretValues.push({ label: `credentials-literal-${index}`, value })
  }
} catch { /* ignore */ }

for (const file of files) {
  const text = readFileSync(file, 'utf8')
  const rel = relative(REPO, file).split(sep).join('/')
  if (!selfReferentialPatternFiles.has(file)) {
    for (const [name, pattern] of PATTERNS) {
      const match = pattern.exec(text)
      if (match) {
        const line = text.slice(0, match.index).split('\n').length
        findings.push({ file: rel, pattern: name, line, matchLength: match[0].length })
      }
    }
  }
  for (const secret of secretValues) {
    if (text.includes(secret.value)) secretHits.push({ file: rel, label: secret.label })
  }
  vectorLog.push({ file: rel, bytes: statSync(file).size, sha256: createHash('sha256').update(text).digest('hex') })
}

const report = {
  schema: 'P0-04-leak-scan-v1',
  generatedAt: new Date().toISOString(),
  scannedDirs: [relative(REPO, DIR).split(sep).join('/'), relative(REPO, TOOLS).split(sep).join('/')],
  fileCount: files.length,
  patterns: PATTERNS.map(([name]) => name),
  selfReferentialPatternFilesSkipped: [...selfReferentialPatternFiles].map((file) => relative(REPO, file).split(sep).join('/')),
  patternHits: findings,
  literalsCompared: secretValues.length,
  literalLabels: [...new Set(secretValues.map((s) => s.label.replace(/-\d+$/, '-N')))],
  literalHits: secretHits,
  pass: findings.length === 0 && secretHits.length === 0,
  note: 'Values are never printed or written. Literal comparison uses the current runtime owner token and long quoted literals from the isolated %TEMP% credentials file (in memory only).',
}
console.log(JSON.stringify({ pass: report.pass, fileCount: report.fileCount, patternHits: findings, literalHits: secretHits, literalsCompared: report.literalsCompared }, null, 2))
if (WRITE_REPORT) writeFileSync(join(DIR, 'leak-scan.json'), `${JSON.stringify(report, null, 2)}\n`)
process.exitCode = report.pass ? 0 : 1
