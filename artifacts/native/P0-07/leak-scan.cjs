// P0-07 author leak/evidence-hygiene scan (read-only; secret values never printed).
// Scans the repo text files for known isolated-runtime secrets and P0-07 text
// artifacts for high-risk literal patterns; also reports isolated test-path hits
// (C:\Users\...\Temp\dsh-p0-test) in P0-07 device dumps / web text for honest disclosure.
const fs = require('fs');
const path = require('path');
const os = require('os');
const ROOT = process.cwd();
const P07 = path.join(ROOT, 'artifacts/native/P0-07');
const TEXT_EXT = new Set(['.md','.txt','.json','.mjs','.cjs','.js','.ts','.ets','.ps1','.yml','.yaml','.html','.css','.csv','.log','.sh','.bat','.svg']);
const SKIP_DIR = new Set(['.git','node_modules','oh_modules','.hvigor','.idea','dist']);
function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (SKIP_DIR.has(e.name) || p.includes(path.join('entry', 'build'))) continue; walk(p, out); }
    else if (e.isFile()) { const ext = path.extname(e.name).toLowerCase(); if (TEXT_EXT.has(ext) || e.name === '.gitignore' || e.name === 'README') out.push(p); }
  }
}
const files = [];
walk(ROOT, files);
const lines = [];
lines.push('== P0-07 author leak / evidence-hygiene scan ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('repo text files scanned: ' + files.length + ' (excl .git/node_modules/oh_modules/entry-build/.hvigor; includes artifacts and P0-07 evidence)');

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
for (const f of [path.join(temp, 'p07-cookie.txt')]) {
  try {
    const v = fs.readFileSync(f, 'utf8').trim();
    if (v.length >= 12) add(v, 'p07-node-owner-cookie (TEMP-only)');
  } catch { /* optional */ }
}
for (const k of Object.keys(process.env)) { if (/API_KEY|TOKEN|SECRET/i.test(k) && (process.env[k] || '').length >= 16) add(process.env[k], 'env:' + k); }
const kinds = {}; for (const k of secrets.values()) { const kk = k.split(' (')[0]; kinds[kk] = (kinds[kk] || 0) + 1; }
lines.push('runtime dirs discovered: ' + runtimeDirs.length + ' (' + runtimeDirs.map((d) => path.basename(d)).join(', ') + ')');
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
lines.push('P0-07 high-risk pattern matches: ' + ph.length + ' (scanned ' + p07files.length + ' P0-07 text files)');
for (const h of ph.slice(0, 30)) lines.push('  HIGH ' + h.file + ':' + h.line + ' [' + h.rule + '] ' + h.sample);

// Lead docs fix after red P0-07 review (MUST-1): the first scan only matched 1x/2x
// backslash paths. Six host truth JSONs additionally embed the raw runtime-context
// text in summary.injectedUserMessages[].text, where the full user path is nested
// JSON-encoded with FOUR backslashes: each target (A or B) has 1 fixture cwd +
// 1 DSH install dir = 2 occurrences; A+B = 4 per file; 6 files = 24 (12+12).
// Add the 4-backslash rule below.
const NESTED_4_BS = '\\\\'.repeat(4);
const envPathRules = [
  ['literal-backslash', /C:\\Users\\sun\\AppData\\Local\\Temp/g],
  ['json-escaped-backslash', /C:\\\\Users\\\\sun\\\\AppData\\\\Local\\\\Temp/g],
  ['dash-encoded-dir', /C-Users-sun-AppData-Local-Temp/g],
  ['posix-users-sun', /\/Users\/sun\//g],
  ['json-escaped-x2-nested', new RegExp('C:' + NESTED_4_BS + 'Users' + NESTED_4_BS + 'sun', 'g')],
];
const envFiles = [];
const envRuleTotals = {};
for (const f of p07files) {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  const ruleCounts = {};
  let n = 0;
  for (const [ruleName, re] of envPathRules) {
    re.lastIndex = 0;
    const found = (t.match(re) || []).length;
    if (found > 0) { ruleCounts[ruleName] = found; n += found; envRuleTotals[ruleName] = (envRuleTotals[ruleName] || 0) + found; }
  }
  if (n > 0) envFiles.push({ file: path.relative(ROOT, f), matches: n, rules: Object.keys(ruleCounts), ruleCounts });
}
lines.push('P0-07 full/nested user-path occurrences (test fixture cwd + DSH install dir under the user profile; same class red accepted LOW in P0-04/P0-06): ' + envFiles.length + ' files');
lines.push('path pattern totals (literal-backslash / json-escaped-backslash / dash-encoded-dir / posix-users-sun / json-escaped-x2-nested): ' + JSON.stringify(envRuleTotals));
for (const e of envFiles.slice(0, 40)) lines.push('  TESTPATH ' + e.file + ' x' + e.matches);
lines.push('Note: user/temp paths are NOT secrets and are disclosed. P0-07 device UI dumps show the fixture cwd as %TEMP%\\dsh-p0-test\\native-p04\\a\\same-name (no C:\\Users path). Host truth JSONs: top-level runtime is redacted (<RUNTIME>), but 6 of 7 truth snapshots (all except baseline before-rec04) embed raw runtime-context text in summary.injectedUserMessages[].text with the FULL user path (4-backslash nested JSON): each target (A or B) has 1 fixture cwd + 1 DSH install dir = 2 occurrences; A+B = 4 per file; 6 files = 24 total (12 fixture + 12 install). Files are kept unmodified as original evidence; same LOW class as P0-04/P0-06. Screenshots are binary, reviewed to show no credentials/tokens.');
lines.push('Revision note (lead, after red first-round review MUST-1): added json-escaped-x2-nested (4-backslash) rule; rerun now reports the 6 host truth JSONs + leak-scan.cjs own regex literals. Red audit independently counted 1,012 text / 326 values / 0 secret hits / 0 high-risk / path 7 files (6 truth + scanner). Counts are a snapshot at P0-07 close (including red-audit/in-progress working files), not a claim about later states.');
lines.push('pass: ' + (hits.length === 0 && ph.length === 0));

const outTxt = path.join(P07, 'leak-scan.txt');
const outJson = path.join(P07, 'leak-scan.json');
fs.writeFileSync(outTxt, lines.join('\n') + '\n');
fs.writeFileSync(outJson, JSON.stringify({ generatedAt: new Date().toISOString(), scannedRepoTextFiles: files.length, knownSecrets: secrets.size, knownSecretKinds: kinds, knownSecretHits: hits.length, p07TextFiles: p07files.length, highRiskMatches: ph.length, envPathRuleTotals: envRuleTotals, envPathFiles: envFiles, pass: hits.length === 0 && ph.length === 0 }, null, 2) + '\n');
console.log(lines.slice(0, 6).join('\n'));
console.log('P0-07 high-risk matches:', ph.length, '| env-path files:', envFiles.length, '| pass:', hits.length === 0 && ph.length === 0);
for (const e of envFiles.slice(0, 20)) console.log('  TESTPATH', e.file, 'x' + e.matches);
for (const h of ph.slice(0, 20)) console.log('  HIGH', h.file + ':' + h.line, '[' + h.rule + ']');
process.exitCode = hits.length === 0 && ph.length === 0 ? 0 : 1;
