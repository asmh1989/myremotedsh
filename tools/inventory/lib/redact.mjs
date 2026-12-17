/**
 * Redaction used for every text/JSON artifact of the P0-01 Web inventory.
 * Screenshots are redacted in-page before capture (token, host paths); this
 * module is the second safety net for text dumps and structured snapshots.
 * Handles both raw Windows paths and their JSON-escaped (doubled backslash) form.
 */

const REPLACEMENTS = [
  ['C:\\Users\\sun\\Documents\\deepseek-harness\\default-workspace', '<default-workspace>'],
  // In-page DOM redaction may already have replaced only the username prefix (paths split across text nodes).
  ['%USERPROFILE%\\Documents\\deepseek-harness\\default-workspace', '<default-workspace>'],
  ['%USERPROFILE%/Documents/deepseek-harness/default-workspace', '<default-workspace>'],
  ['C:\\Users\\sun\\AppData\\Local\\Temp\\dsh-native-inventory', '%TEMP%/dsh-native-inventory'],
  ['C:\\Users\\sun\\AppData\\Local\\Temp\\dsh-remote-e2e', '%TEMP%/dsh-remote-e2e'],
  ['C:\\Users\\sun', '%USERPROFILE%'],
]

const TOKEN_QUERY = /([?&])token=[A-Za-z0-9_~.-]{8,}/g
const PAIRING_CODE = /\b([2-9A-HJ-NP-Z]{4}) ([2-9A-HJ-NP-Z]{4})\b/g

function replaceAll(list, from, to) {
  // JSON-escaped variant first (doubled backslashes), then raw.
  const escaped = from.replace(/\\/g, '\\\\')
  return list.split(escaped).join(to).split(from).join(to)
}

export function redactText(input) {
  if (typeof input !== 'string') return input
  let out = input
  for (const [from, to] of REPLACEMENTS) out = replaceAll(out, from, to)
  out = out.replace(TOKEN_QUERY, '$1token=<已脱敏>').replace(PAIRING_CODE, '<pairing-code>')
  return out
}

/** Recursively redact every string in a JSON-compatible value. */
export function redactValue(value) {
  if (typeof value === 'string') return redactText(value)
  if (Array.isArray(value)) return value.map(redactValue)
  if (value && typeof value === 'object') {
    const out = {}
    for (const [key, item] of Object.entries(value)) out[key] = redactValue(item)
    return out
  }
  return value
}
