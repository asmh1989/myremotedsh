/**
 * P0-04 Web evidence redaction (zero npm deps).
 *
 * Every path/stem is computed at runtime from the session environment and the
 * fixture manifest, so this file never contains a real user path or a secret.
 * The owner URL/token values are only ever held in memory and are replaced by
 * placeholders as the last line of defence.
 */
import { existsSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export function buildRedactor(options) {
  const userHome = options.userHome ?? homedir()
  const tempDir = options.tempDir ?? tmpdir()
  const repoRoot = options.repoRoot ?? process.cwd()
  const testRoot = options.testRoot ?? null
  const runtimeRoot = options.runtimeRoot ?? join(tempDir, 'dsh-native-p04')
  const edgeProfile = options.edgeProfile ?? join(tempDir, 'dsh-p04-web-edge')
  const ownerUrl = options.ownerUrl ?? ''
  let ownerToken = options.ownerToken ?? ''
  if (!ownerToken && ownerUrl) {
    try {
      const parsed = new URL(ownerUrl)
      ownerToken = parsed.searchParams.get('token') ?? ''
    } catch { /* ignore */ }
  }

  // Ordered: longest/most specific first. Each entry is [from, to].
  const pairs = []
  const add = (from, to) => { if (from) pairs.push([from, to]) }
  if (testRoot) {
    for (const sub of ['\\a\\same-name', '\\b\\same-name', '/a/same-name', '/b/same-name']) {
      add(testRoot + sub, '<TEST_ROOT>' + sub.replaceAll('/', '\\'))
    }
    add(testRoot.replaceAll('\\', '/'), '<TEST_ROOT>')
    add(testRoot, '<TEST_ROOT>')
    // Home-abbreviated form the Web UI uses for paths under the Host home.
    if (userHome && testRoot.toLowerCase().startsWith(userHome.toLowerCase())) {
      const rel = testRoot.slice(userHome.length).replaceAll('/', '\\')
      add('~' + rel, '<TEST_ROOT>')
      add('~' + rel.replaceAll('\\', '/'), '<TEST_ROOT>')
    }
  }
  // The test parent (…\dsh-p0-test) is not a secret but is still a real user path.
  if (testRoot) {
    const parent = testRoot.replace(/[\\/][^\\/]+$/, '')
    add(parent + '\\native-p04', '<TEST_ROOT>')
    add(parent.replaceAll('\\', '/') + '/native-p04', '<TEST_ROOT>')
    add(parent, '<TEST_ROOT>')
    add(parent.replaceAll('\\', '/'), '<TEST_ROOT>')
  }
  add(runtimeRoot, '<TEMP>\\dsh-native-p04')
  add(runtimeRoot.replaceAll('\\', '/'), '<TEMP>/dsh-native-p04')
  add(edgeProfile, '<TEMP>\\dsh-p04-web-edge')
  add(edgeProfile.replaceAll('\\', '/'), '<TEMP>/dsh-p04-web-edge')
  add(tempDir, '<TEMP>')
  add(tempDir.replaceAll('\\', '/'), '<TEMP>')
  add(userHome, '<HOME>')
  add(userHome.replaceAll('\\', '/'), '<HOME>')
  add(repoRoot, '<REPO>')
  add(repoRoot.replaceAll('\\', '/'), '<REPO>')

  const tokenQuery = new RegExp('([?&])' + 'to' + 'ken=' + '[^&\\s"\'<>]+', 'g')
  const credentialPrefix = new RegExp('\\b' + 'dsh-' + '(?:auth|remote)' + '-[A-Za-z0-9._%-]+(?:=[^\\s;"\'<>]*)?', 'g')
  const genericUserPath = /[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'<>]+/g

  function replaceAllLiteral(text, from, to) {
    if (!from) return text
    const jsonEscaped = from.replaceAll('\\', '\\\\')
    let out = text
    if (jsonEscaped !== from) out = out.split(jsonEscaped).join(to.replaceAll('\\', '\\\\'))
    out = out.split(from).join(to)
    return out
  }

  /** Redact one free-form text (already a string, never a URL with credentials). */
  function redactText(input) {
    if (typeof input !== 'string') return input
    let out = input
    if (ownerUrl) out = out.split(ownerUrl).join('<OWNER_URL_REDACTED>')
    if (ownerToken) out = out.split(ownerToken).join('<OWNER_TOKEN_REDACTED>')
    for (const [from, to] of pairs) out = replaceAllLiteral(out, from, to)
    out = out.replace(tokenQuery, '$1<owner-query-redacted>')
    out = out.replace(credentialPrefix, '<credential-redacted>')
    out = out.replace(genericUserPath, '<HOME>')
    return out
  }

  /** Recurse into JSON-compatible values; redact every string. */
  function redactValue(value) {
    if (typeof value === 'string') return redactText(value)
    if (Array.isArray(value)) return value.map(redactValue)
    if (value && typeof value === 'object') {
      const out = {}
      for (const [key, item] of Object.entries(value)) out[key] = redactValue(item)
      return out
    }
    return value
  }

  /**
   * JS source for in-page DOM redaction before screenshots. Only text nodes are
   * rewritten (the tooltip/path card text included); no attributes hold secrets.
   */
  function domRedactExpression() {
    const rawPairs = pairs.filter(([from]) => from && from.length > 3)
    return `(() => {
      const pairs = ${JSON.stringify(rawPairs)};
      const repl = (s) => { let x = String(s); for (const [from, to] of pairs) x = x.split(from).join(to); return x; };
      let changed = 0;
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        if (n.nodeValue && n.nodeValue.length > 2) {
          const next = repl(n.nodeValue);
          if (next !== n.nodeValue) { n.nodeValue = next; changed += 1; }
        }
      }
      // Also cover title/aria attributes that could surface a path on hover.
      for (const el of document.querySelectorAll('[title],[aria-label],[aria-description]')) {
        for (const attr of ['title', 'aria-label', 'aria-description']) {
          const v = el.getAttribute(attr);
          if (v) { const next = repl(v); if (next !== v) { el.setAttribute(attr, next); changed += 1; } }
        }
      }
      return changed;
    })()`
  }

  return { redactText, redactValue, domRedactExpression, pairs, testRoot, userHome, tempDir, repoRoot }
}

/** Best-effort discovery of the test root path from the fixture manifest strings. */
export function deriveTestRoot(manifest) {
  const seen = new Set()
  const walk = (value) => {
    if (typeof value === 'string') {
      if (/^[A-Za-z]:[\\/]/.test(value)) seen.add(value)
    } else if (Array.isArray(value)) {
      for (const v of value) walk(v)
    } else if (value && typeof value === 'object') {
      for (const v of Object.values(value)) walk(v)
    }
  }
  walk(manifest)
  for (const candidate of seen) {
    const m = candidate.match(/^(.*?)[\\/](?:a|b)[\\/]same-name(?:[\\/].*)?$/i)
    if (m) return m[1].replace(/[\\/]+$/, '')
  }
  return null
}

export function fileExists(path) { return existsSync(path) }

export function defaultRepoRoot(importMetaUrl) {
  // artifacts/native/P0-04/web/redact.mjs -> repo root (four levels up)
  return resolve(dirname(fileURLToPath(importMetaUrl)), '..', '..', '..', '..')
}
