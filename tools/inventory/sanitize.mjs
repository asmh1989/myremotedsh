#!/usr/bin/env node
/**
 * Redact host paths / tokens / pairing codes in the P0-01 text & JSON evidence.
 * Screenshots are redacted in-page before they are captured; this is the safety
 * net for dumps. Usage:
 *   node tools/inventory/sanitize.mjs [artifactDir]
 * Defaults to artifacts/native/P0-01/web. Recurses into subdirectories and
 * rewrites .txt/.json/.html files.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { redactText } from './lib/redact.mjs'

const dir = resolve(process.argv[2] ?? join(process.cwd(), 'artifacts', 'native', 'P0-01', 'web'))
let changed = 0
let scanned = 0
function walk(current) {
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    if (entry.isDirectory()) { walk(join(current, entry.name)); continue }
    if (!/\.(txt|json|html)$/.test(entry.name)) continue
    scanned += 1
    const file = join(current, entry.name)
    const before = readFileSync(file, 'utf8')
    const after = redactText(before)
    if (before !== after) { writeFileSync(file, after); changed += 1; console.log('sanitized', file.slice(dir.length + 1)) }
  }
}
walk(dir)
console.log(`sanitize: ${changed} of ${scanned} file(s) changed in ${dir}`)
