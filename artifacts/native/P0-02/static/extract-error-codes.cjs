/**
 * P0-02 static evidence: collect every Remote failure code declared in the
 * rc3 source snapshot, with the declaring file and line.
 * Read-only over the extracted DSH 0.3.0-rc.3 snapshot (default
 * %TEMP%\dsh-src-rc3; override with DSH_SRC_SNAPSHOT or a positional path);
 * writes only artifacts/native/P0-02/static/.
 */
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const positionalRoot = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : undefined
const ROOT = process.env.DSH_SRC_SNAPSHOT || positionalRoot || path.join(os.tmpdir(), 'dsh-src-rc3')
const OUT = path.join(__dirname, 'error-codes-summary.json')

const files = []
function walk(dir) {
  let entries
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'lib' || entry.name === 'dist' || entry.name === '.git') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full)
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full)
  }
}
for (const pkg of fs.readdirSync(ROOT, { withFileTypes: true })) {
  if (!pkg.isDirectory()) continue
  const src = path.join(ROOT, pkg.name, 'src')
  if (fs.existsSync(src)) walk(src)
}

const codes = new Map()
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8')
  let pos = 0
  while (true) {
    const at = text.indexOf('interface RemoteErrorDetailsMap', pos)
    if (at === -1) break
    const open = text.indexOf('{', at)
    if (open === -1) break
    let depth = 0
    let end = -1
    for (let i = open; i < text.length; i++) {
      const ch = text[i]
      if (ch === '{') depth++
      else if (ch === '}') { depth--; if (depth === 0) { end = i; break } }
    }
    if (end === -1) break
    const block = text.slice(open + 1, end)
    // Top-level members only: track brace depth inside the block.
    let d = 0
    let lineStart = 0
    for (let i = 0; i <= block.length; i++) {
      const ch = block[i]
      if (ch === '{' || ch === '[' || ch === '(') d++
      else if (ch === '}' || ch === ']' || ch === ')') d--
      if ((ch === '\n' || i === block.length) && d === 0) {
        const line = block.slice(lineStart, i)
        const m = /^\s*(['"])([a-z0-9][a-z0-9-]*\/[a-z0-9:-]+)\1\s*:/.exec(line)
        if (m) {
          const code = m[2]
          const absOffset = open + 1 + lineStart + line.indexOf(m[0].trimStart())
          const lineNo = text.slice(0, absOffset).split('\n').length
          const rel = path.relative(ROOT, file).replaceAll('\\', '/')
          if (!codes.has(code)) codes.set(code, [])
          codes.get(code).push(`${rel}:${lineNo}`)
        }
        lineStart = i + 1
      }
    }
    pos = end + 1
  }
}

const sorted = [...codes.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([code, locations]) => ({ code, locations }))
const byPrefix = {}
for (const { code } of sorted) {
  const prefix = code.split('/')[0]
  byPrefix[prefix] = (byPrefix[prefix] || 0) + 1
}
fs.writeFileSync(OUT, JSON.stringify({
  generatedAt: new Date().toISOString(),
  tool: 'artifacts/native/P0-02/static/extract-error-codes.cjs',
  source: 'rc3 extracted source snapshot, src/**/*.ts RemoteErrorDetailsMap declarations (source of truth for wire codes)',
  count: sorted.length,
  byPrefix,
  codes: sorted,
}, null, 2) + '\n', 'utf8')
process.stdout.write(`wrote ${OUT} (${sorted.length} codes)\n`)
