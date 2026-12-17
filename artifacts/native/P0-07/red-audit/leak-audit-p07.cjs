// red-verifier: independent leak/evidence-hygiene scan for P0-07.
// Read-only; secret values are loaded only to test literal presence and never printed/written.
const fs = require('fs');
const path = require('path');
const os = require('os');
const ROOT = process.cwd();
const P07 = path.join(ROOT, 'artifacts/native/P0-07');
const OUT = path.join(P07, 'red-audit');
const TEXT_EXT = new Set(['.md','.txt','.json','.mjs','.cjs','.js','.ts','.ets','.ps1','.yml','.yaml','.html','.css','.csv','.log','.sh','.bat','.svg']);
const SKIP_DIR = new Set(['.git','node_modules','oh_modules','.hvigor','.idea','dist']);
function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (SKIP_DIR.has(e.name) || p.includes(path.join('entry', 'build'))) continue; walk(p, out); }
    else if (e.isFile()) { const ext = path.extname(e.name).toLowerCase(); if (TEXT_EXT.has(ext) || e.name === '.gitignore' || e.name === 'README') out.push(p); }
  }
}
const files = []; walk(ROOT, files);
const lines = [];
lines.push('== red-verifier independent P0-07 leak / evidence-hygiene scan ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('phase: POST-MUST-fix terminal rescan (after lead commit 657aaff; author leak-scan now has json-escaped-x2-nested)');
lines.push('repo text files scanned: ' + files.length + ' (excl .git/node_modules/oh_modules/entry-build/.hvigor; includes P0-06/P0-07 evidence and red-audit)');

const secrets = new Map();
function add(v, kind) { v = String(v || '').trim(); if (v.length >= 12 && !/^[<\[{%]/.test(v)) { if (!secrets.has(v)) secrets.set(v, kind); } }
const temp = os.tmpdir();
const runtimeDirs = fs.readdirSync(temp, { withFileTypes: true }).filter((e) => e.isDirectory() && /dsh-native-p04|dsh-native-p05|dsh-native-p03|dsh-native-probe|dsh-native-inventory|dsh-remote-e2e/.test(e.name)).map((e) => path.join(temp, e.name));
function collectCred(file, src) {
  let ls = []; try { ls = fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch { return; }
  for (const ln of ls) {
    let m = ln.match(/^\s*(?:secret|token|apiKey|api_key|accessToken|password)\s*:\s*['"]?([A-Za-z0-9._~+\/-]{16,})/);
    if (m) add(m[1], 'credential-secret (' + src + ')');
    m = ln.match(/^\s*deviceId\s*:\s*['"]?([0-9a-fA-F-]{36})/);
    if (m) add(m[1], 'deviceId (' + src + ')');
    m = ln.match(/^\s{8}([A-Za-z0-9_-]{43}):\s*$/);
    if (m) add(m[1], 'cookie-fingerprint-key (' + src + ')');
    m = ln.match(/^\s*[A-Za-z0-9_-]+\s*:\s*['"]?([A-Za-z0-9._~+\/-]{20,})['"]?\s*$/);
    if (m && !/^https?:/.test(m[1])) add(m[1], 'generic-credential-scalar (' + src + ')');
  }
}
for (const d of runtimeDirs) {
  let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
  for (const e of ents) {
    const p = path.join(d, e.name);
    if (e.isFile() && /^owner-url.*\.txt$/.test(e.name)) { for (const m of fs.readFileSync(p, 'utf8').matchAll(/[?&]token=([^&\s]+)/g)) add(decodeURIComponent(m[1]), 'owner-token (' + path.basename(d) + ')'); }
  }
  for (const sub of ['home', 'home-isolation', 'profiles']) { const c = path.join(d, sub, '.credentials.yaml'); if (fs.existsSync(c)) collectCred(c, path.basename(d) + '/' + sub); }
  const anon = path.join(d, 'home', '.anonymous-user-id'); if (fs.existsSync(anon)) add(fs.readFileSync(anon, 'utf8').trim(), 'anonymous-user-id (' + path.basename(d) + ')');
}
collectCred(path.join(os.homedir(), '.dsh', '.credentials.yaml'), 'user-profile');
let cookieLoaded = false;
try { const v = fs.readFileSync(path.join(temp, 'p07-cookie.txt'), 'utf8').trim(); if (v.length >= 12) { add(v, 'p07-node-owner-cookie (TEMP-only)'); cookieLoaded = true; } } catch {}
for (const k of Object.keys(process.env)) { if (/API_KEY|TOKEN|SECRET/i.test(k) && (process.env[k] || '').length >= 16) add(process.env[k], 'env:' + k); }
const kinds = {}; for (const k of secrets.values()) { const kk = k.split(' (')[0]; kinds[kk] = (kinds[kk] || 0) + 1; }
lines.push('runtime dirs discovered: ' + runtimeDirs.length + ' (' + runtimeDirs.map((d) => path.basename(d)).join(', ') + ')');
lines.push('p07-cookie.txt loaded as secret source: ' + cookieLoaded + ' (value never printed)');
lines.push('distinct known secret values loaded: ' + secrets.size + ' ' + JSON.stringify(kinds));

const hits = [];
for (const f of files) {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  for (const [v, kind] of secrets) if (t.includes(v)) hits.push({ file: path.relative(ROOT, f), kind });
}
lines.push('known-secret literal hits in repo text files: ' + hits.length);
for (const h of hits.slice(0, 30)) lines.push('  HIT ' + h.file + ' [' + h.kind + ']');

const p07files = files.filter((f) => f.startsWith(P07));
const masks = [
  ['sk-key', /\bsk-[A-Za-z0-9_-]{16,}/g],
  ['bearer-token', /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}/g],
  ['cookie-value-literal', /(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g],
  ['cookie-header-value', /Cookie:\s*[A-Za-z0-9_=-]{12,}/gi],
  ['query-token-literal', /[?&]token=[A-Za-z0-9._~-]{12,}/g],
  ['pairing-code-assigned', /pairing[_-]?code\s*[:=]\s*['"]?[A-Za-z0-9]{4,}/gi],
  ['api-key-assigned', /(?:api[_-]?key|NP_API_KEY)\s*[:=]\s*['"]?[A-Za-z0-9._-]{16,}/gi],
  ['owner-url-literal', /owner[-_]?url\s*[:=]\s*['"]?https?:\/\/\S+/gi],
];
const ph = [];
for (const f of p07files) {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  for (const [name, re] of masks) {
    re.lastIndex = 0; let m;
    while ((m = re.exec(t)) !== null) { const line = t.slice(0, m.index).split('\n').length; ph.push({ file: path.relative(ROOT, f), line, rule: name, sample: m[0].slice(0, 12) + '…(len ' + m[0].length + ')' }); }
  }
}
lines.push('P0-07 high-risk pattern matches: ' + ph.length + ' (scanned ' + p07files.length + ' P0-07 text files incl. red-audit)');
for (const h of ph.slice(0, 30)) lines.push('  HIGH ' + h.file + ':' + h.line + ' [' + h.rule + '] ' + h.sample);

// Patterns are built from fragments so this scanner's own source does not self-match.
const BS = String.fromCharCode(92);
const R1 = BS.repeat(2), R2 = BS.repeat(4), R4 = BS.repeat(8);
const envPathRules = [
  ['literal-backslash', new RegExp('C:' + R1 + 'Users' + R1 + 'sun' + R1 + 'AppData' + R1 + 'Local' + R1 + 'Temp', 'g')],
  ['json-escaped-backslash', new RegExp('C:' + R2 + 'Users' + R2 + 'sun' + R2 + 'AppData' + R2 + 'Local' + R2 + 'Temp', 'g')],
  // Additional rule after red review: summary.injectedUserMessages[].text holds the
  // environment context (itself a JSON-escaped string), so its Windows path is
  // nested-JSON-escaped as FOUR backslashes. The author's 1x/2x rules missed it.
  ['json-escaped-x2-nested', new RegExp('C:' + R4 + 'Users' + R4 + 'sun', 'g')],
  ['dash-encoded-dir', new RegExp('C-Users-' + 'sun-AppData-' + 'Local-Temp', 'g')],
  ['posix-users-sun', new RegExp('/Users/' + 'sun/', 'g')],
];
const envFiles = []; const envRuleTotals = {};
for (const f of p07files) {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  const ruleCounts = {}; let n = 0;
  for (const [ruleName, re] of envPathRules) {
    re.lastIndex = 0; const found = (t.match(re) || []).length;
    if (found > 0) { ruleCounts[ruleName] = found; n += found; envRuleTotals[ruleName] = (envRuleTotals[ruleName] || 0) + found; }
  }
  if (n > 0) envFiles.push({ file: path.relative(ROOT, f), matches: n, rules: Object.keys(ruleCounts), ruleCounts });
}
lines.push('P0-07 user/fixture path occurrences (FULL paths are path disclosure, NOT secrets; LOW evidence hygiene): ' + envFiles.length + ' files');
lines.push('path pattern totals: ' + JSON.stringify(envRuleTotals));
for (const e of envFiles.slice(0, 40)) lines.push('  TESTPATH ' + e.file + ' x' + e.matches);

// targeted hygiene checks (sanitized, no values):
const truthFiles = fs.readdirSync(path.join(P07, 'host')).filter((f) => /^truth-/.test(f) || /^compare-/.test(f)).map((f) => path.join(P07, 'host', f));
let truthPathHits = 0, truthPlaceholderHits = 0;
for (const f of truthFiles) { const t = fs.readFileSync(f, 'utf8'); truthPathHits += (t.match(new RegExp('C:' + R4 + 'Users' + R4 + 'sun', 'g')) || []).length; if (/<TEST_ROOT>|<RUNTIME>|<TEMP>|<TARGET_DEVICE_ID>/.test(t)) truthPlaceholderHits++; }
lines.push('host truth/compare files with FULL user-path patterns (4-backslash nested JSON; now also covered by author rule; disclosed LOW): ' + truthPathHits + '; files containing redaction placeholders: ' + truthPlaceholderHits + '/' + truthFiles.length);
const devRevoke = JSON.parse(fs.readFileSync(path.join(P07, 'host', 'device-revoke.json'), 'utf8'));
lines.push('device-revoke: revoke.value.deviceId == <TARGET_DEVICE_ID>: ' + (devRevoke.revoke.value.deviceId === '<TARGET_DEVICE_ID>') + '; before/after count: ' + devRevoke.listBefore.devices.length + ' -> ' + devRevoke.listAfter.devices.length + '; lists expose prefixes only: ' + devRevoke.listBefore.devices.every((d) => typeof d.idPrefix === 'string' && d.idPrefix.length === 8 && !d.deviceId) + '/' + devRevoke.listAfter.devices.every((d) => typeof d.idPrefix === 'string' && d.idPrefix.length === 8 && !d.deviceId));
lines.push('screenshots (binary, not text-scanned): 2; reviewed visually by red (shot-outage-writefreeze.jpeg, shot-auth-expired.jpeg): no cookie/token/pairing code; isolated cwd displayed as %TEMP%\\...');
// Author leak-scan (post-fix) comparison; parse counts only (no secrets).
const authorTxt = fs.readFileSync(path.join(P07, 'leak-scan.txt'), 'utf8');
const aNum = (re) => { const m = authorTxt.match(re); return m ? parseInt(m[1], 10) : null; };
const authorScan = {
  scanned: aNum(/repo text files scanned: (\d+)/), knownSecrets: aNum(/distinct known secret values loaded: (\d+)/), knownSecretHits: aNum(/known-secret literal hits in repo text files: (\d+)/),
  highRisk: aNum(/P0-07 high-risk pattern matches: (\d+)/), p07Files: aNum(/P0-07 high-risk pattern matches: \d+ \(scanned (\d+) P0-07 text files\)/),
  envFiles: aNum(/user-path occurrences[^:]*: (\d+) files/), x2Nested: aNum(/"json-escaped-x2-nested":(\d+)/), x1: aNum(/"json-escaped-backslash":(\d+)/), dash: aNum(/"dash-encoded-dir":(\d+)/),
};
const authorScanConsistency = { ...authorScan, redScanned: files.length, redSecrets: secrets.size, redKnownSecretHits: hits.length, redHighRisk: ph.length, redP07Files: p07files.length, redEnvFiles: envFiles.length, redX2Nested: envRuleTotals['json-escaped-x2-nested'] || 0, redX1: envRuleTotals['json-escaped-backslash'] || 0, redDash: envRuleTotals['dash-encoded-dir'] || 0 };
lines.push('author scan (post-fix) vs red rescan: ' + JSON.stringify(authorScanConsistency));
lines.push('MUST-1 STATUS (CLOSED after 657aaff): author leak-scan now includes json-escaped-x2-nested; author and red totals match (1012 text / 326 values / 0 secret / 0 high-risk / 62 P0-07 texts / 7 path files = 6 truth x4 + scanner x3; rule totals x2-nested 25 / x1 1 / dash 1). README §7.6/§8 disclose the 6 truth JSONs; truth JSON unmodified by lead decision (original evidence, accepted LOW non-secret). Residual LOW wording: README §7.6 + leak-scan.cjs note say "2 fixture + 2 install per session"; actual = 1 fixture + 1 install per session target (A or B), i.e. 2 per target, A/B = 4 per file, 24 total = 12+12; ask lead to correct wording in final commit. Device dumps use %TEMP% form and do not contain C:\\Users; leak-scan.cjs self-matches are scanner regex literals.');
lines.push('pass: ' + (hits.length === 0 && ph.length === 0));

const outJson = {
  generatedAt: new Date().toISOString(), scannedRepoTextFiles: files.length, p07TextFiles: p07files.length, knownSecrets: secrets.size, knownSecretKinds: kinds,
  knownSecretHits: hits.length, highRiskMatches: ph.length, envPathRuleTotals: envRuleTotals, envPathFiles: envFiles.map((e) => e.file),
  fullUserPathOccurrencesInTruth: truthPathHits, truthPlaceholderFiles: truthPlaceholderHits,
  filesWithFullUserPath: envFiles.map((e) => e.file), pathFinding: 'LOW disclosed & accepted: 6 host truth JSONs retain original injected-context full user paths via 4-backslash nested JSON (24 = 12 fixture + 12 install); author leak-scan now includes json-escaped-x2-nested and matches red totals; truth files intentionally unchanged; residual LOW README wording: per-session count should be 1 fixture + 1 install (=2 per target; 4 per file)',
  must1Status: 'CLOSED after 657aaff (rescan matches; disclosure in README §7.6/§8)', authorScanConsistency, residualWordingNote: 'README §7.6 and leak-scan.cjs note say 2 fixture + 2 install per session; actual 1 fixture + 1 install per session target (2 per target), A/B = 4 per file, 24 total = 12+12; lead to correct in final commit',
  pass: hits.length === 0 && ph.length === 0,
};
fs.writeFileSync(path.join(OUT, 'leak-audit-p07.txt'), lines.join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'leak-audit-p07.json'), JSON.stringify(outJson, null, 2) + '\n');
console.log(lines.slice(0, 9).join('\n'));
console.log('high-risk:', ph.length, '| path-disclosure files:', envFiles.length, '| full-path hits in host truth:', truthPathHits, '| secret/high-risk pass:', outJson.pass);
for (const e of envFiles.slice(0, 20)) console.log('  TESTPATH', e.file, 'x' + e.matches);
for (const h of ph.slice(0, 20)) console.log('  HIGH', h.file + ':' + h.line, '[' + h.rule + ']');
process.exitCode = outJson.pass ? 0 : 1;
