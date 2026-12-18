// red-verifier: independent leak / evidence-hygiene scan for P1-01 and P1-02.
// Read-only. Known secret values are loaded only to test literal presence and are
// never printed or written; only rule names, file names and counts are reported.
const fs = require('fs');
const path = require('path');
const os = require('os');
const ROOT = process.cwd();
const P1_DIRS = ['artifacts/native/P1-01', 'artifacts/native/P1-02'].map((d) => path.join(ROOT, d));
const OUT = path.join(ROOT, 'artifacts/native/P1-01/red-audit');
const TEXT_EXT = new Set(['.md', '.txt', '.json', '.mjs', '.cjs', '.js', '.ts', '.ets', '.ps1', '.yml', '.yaml', '.html', '.css', '.csv', '.log', '.sh', '.bat', '.svg']);
const SKIP_DIR = new Set(['.git', 'node_modules', 'oh_modules', '.hvigor', '.idea', 'dist']);
function walk(dir, out, skipEntryBuild) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIR.has(e.name) || (skipEntryBuild && p.includes(path.join('entry', 'build')))) continue;
      walk(p, out, skipEntryBuild);
    } else if (e.isFile()) {
      const ext = path.extname(e.name).toLowerCase();
      if (TEXT_EXT.has(ext) || e.name === '.gitignore' || e.name === 'README') out.push(p);
    }
  }
}
const files = [];
walk(ROOT, files, true);
const p1Files = files.filter((f) => P1_DIRS.some((d) => f.startsWith(d + path.sep)));
const p1Screens = [];
for (const d of P1_DIRS) {
  const sd = path.join(d, 'screenshots');
  for (const e of fs.readdirSync(sd, { withFileTypes: true })) if (e.isFile() && /\.(jpe?g|png)$/i.test(e.name)) p1Screens.push(path.join(sd, e.name));
}

const lines = [];
lines.push('== red-verifier independent P1-01/P1-02 leak / evidence-hygiene scan ==');
lines.push('generatedAt: ' + new Date().toISOString());
lines.push('scope: all repo text files for known-secret literals; P1-01/P1-02 evidence + red-audit text files for high-risk patterns and path disclosure; P1 screenshots also checked for known-secret byte literals');
lines.push('repo text files scanned: ' + files.length + ' (excl .git/node_modules/oh_modules/entry-build/.hvigor; includes P0/P1 evidence and red-audit)');
lines.push('P1 text files scanned: ' + p1Files.length + ' (P1-01 + P1-02, incl. red-audit; README/dumps/manifests)');
lines.push('P1 screenshots: ' + p1Screens.length + ' files (binary; known-secret byte literal test + visual review)');

const secrets = new Map();
function add(v, kind) { v = String(v || '').trim(); if (v.length >= 12 && !/^[<\[{%]/.test(v)) { if (!secrets.has(v)) secrets.set(v, kind); } }
const temp = os.tmpdir();
const runtimeDirs = fs.readdirSync(temp, { withFileTypes: true })
  .filter((e) => e.isDirectory() && /dsh-native-p0[3457]|dsh-native-p1|dsh-native-probe|dsh-native-inventory|dsh-remote-e2e/.test(e.name))
  .map((e) => path.join(temp, e.name));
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
    if (e.isFile() && /^owner-url.*\.txt$/.test(e.name)) {
      try { for (const m of fs.readFileSync(p, 'utf8').matchAll(/[?&]token=([^&\s]+)/g)) add(decodeURIComponent(m[1]), 'owner-token (' + path.basename(d) + ')'); } catch {}
    }
  }
  for (const sub of ['home', 'home-isolation', 'profiles']) {
    const c = path.join(d, sub, '.credentials.yaml');
    if (fs.existsSync(c)) collectCred(c, path.basename(d) + '/' + sub);
  }
  const anon = path.join(d, 'home', '.anonymous-user-id');
  if (fs.existsSync(anon)) { try { add(fs.readFileSync(anon, 'utf8').trim(), 'anonymous-user-id (' + path.basename(d) + ')'); } catch {} }
}
try { collectCred(path.join(os.homedir(), '.dsh', '.credentials.yaml'), 'user-profile'); } catch {}
let cookieLoaded = false;
try { const v = fs.readFileSync(path.join(temp, 'p07-cookie.txt'), 'utf8').trim(); if (v.length >= 12) { add(v, 'p07-node-owner-cookie (TEMP-only)'); cookieLoaded = true; } } catch {}
for (const k of Object.keys(process.env)) { if (/API_KEY|TOKEN|SECRET/i.test(k) && (process.env[k] || '').length >= 16) add(process.env[k], 'env:' + k); }
// P1 may have its own short-lived tokens in TEMP pairing dumps. Only harvest values
// that look like tokens/cookies; never echo them. The files themselves stay outside the repo.
let p1TempSecretCandidates = 0;
for (const e of fs.readdirSync(temp, { withFileTypes: true })) {
  if (!e.isFile() || !/^p1-.*\.(txt|json|log)$/i.test(e.name)) continue;
  let t = ''; try { t = fs.readFileSync(path.join(temp, e.name), 'utf8'); } catch { continue; }
  let found = 0;
  for (const m of t.matchAll(/[?&]token=([A-Za-z0-9._~-]{12,})/g)) { add(decodeURIComponent(m[1]), 'p1-temp-query-token'); found++; }
  for (const m of t.matchAll(/(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g)) { add(m[0], 'p1-temp-cookie-literal'); found++; }
  for (const m of t.matchAll(/Cookie:\s*([^\s;]{12,})/gi)) { add(m[1], 'p1-temp-cookie-header'); found++; }
  if (found) p1TempSecretCandidates += found;
}
const kinds = {}; for (const k of secrets.values()) { const kk = k.split(' (')[0]; kinds[kk] = (kinds[kk] || 0) + 1; }
lines.push('runtime dirs discovered: ' + runtimeDirs.length + ' (' + runtimeDirs.map((d) => path.basename(d)).join(', ') + ')');
lines.push('p07-cookie.txt loaded as secret source: ' + cookieLoaded + ' (value never printed)');
lines.push('P1-temp query-token/cookie candidates harvested (values never printed): ' + p1TempSecretCandidates);
lines.push('distinct known secret values loaded: ' + secrets.size + ' ' + JSON.stringify(kinds));

const hits = [];
for (const f of files) {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  for (const [v, kind] of secrets) if (t.includes(v)) hits.push({ file: path.relative(ROOT, f), kind });
}
lines.push('known-secret literal hits in repo text files: ' + hits.length);
for (const h of hits.slice(0, 30)) lines.push('  HIT ' + h.file + ' [' + h.kind + ']');

// Binary screenshots: known-secret UTF-8 byte literal test (JPEG bytes rarely match, but this closes the gap).
let screenSecretHits = 0;
for (const f of p1Screens) {
  let b; try { b = fs.readFileSync(f); } catch { continue; }
  for (const v of secrets.keys()) if (b.includes(Buffer.from(v, 'utf8'))) { screenSecretHits++; if (screenSecretHits <= 10) lines.push('  SCREEN-SECRET ' + path.relative(ROOT, f)); break; }
}
lines.push('known-secret byte literal hits in P1 screenshots: ' + screenSecretHits);

const masks = [
  ['sk-key', /\bsk-[A-Za-z0-9_-]{16,}/g],
  ['bearer-token', /\bBearer\s+[A-Za-z0-9._~+\/-]{16,}/g],
  ['cookie-value-literal', /(?:dsh-remote|dsh-auth)-[A-Za-z0-9_-]{12,}/g],
  ['cookie-header-value', /Cookie:\s*[A-Za-z0-9_=-]{12,}/gi],
  ['query-token-literal', /[?&]token=[A-Za-z0-9._~-]{12,}/g],
  ['pairing-code-assigned', /pairing[_-]?code\s*[:=]\s*['"]?[A-Za-z0-9]{4,}/gi],
  ['api-key-assigned', /(?:api[_-]?key|NP_API_KEY)\s*[:=]\s*['"]?[A-Za-z0-9._-]{16,}/gi],
  ['owner-url-literal', /owner[-_]?url\s*[:=]\s*['"]?https?:\/\/\S+/gi],
  ['authorization-header', /Authorization:\s*[A-Za-z0-9._~+\/-]{12,}/gi],
];
const ph = [];
for (const f of p1Files) {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  for (const [name, re] of masks) {
    re.lastIndex = 0; let m;
    while ((m = re.exec(t)) !== null) {
      const line = t.slice(0, m.index).split('\n').length;
      // Never print the match itself; only rule, location and length.
      ph.push({ file: path.relative(ROOT, f), line, rule: name, length: m[0].length });
    }
  }
}
lines.push('P1 high-risk pattern matches: ' + ph.length + ' (scanned ' + p1Files.length + ' P1 text files incl. red-audit)');
for (const h of ph.slice(0, 30)) lines.push('  HIGH ' + h.file + ':' + h.line + ' [' + h.rule + ' len=' + h.length + ']');

// Full user/fixture path disclosure: built from fragments so this scanner does not self-match.
const BS = String.fromCharCode(92);
const R1 = BS.repeat(2), R2 = BS.repeat(4), R4 = BS.repeat(8);
const envPathRules = [
  ['literal-user-path', new RegExp('C:' + R1 + 'Users' + R1 + 'sun' + R1, 'g')],
  ['json-escaped-user-path', new RegExp('C:' + R2 + 'Users' + R2 + 'sun' + R2, 'g')],
  ['json-escaped-x2-user-path', new RegExp('C:' + R4 + 'Users' + R4 + 'sun' + R4, 'g')],
  ['dash-encoded-user-path', new RegExp('C-Users-' + 'sun-', 'g')],
  ['posix-user-path', new RegExp('/Users/' + 'sun/', 'g')],
  ['posix-home-user-path', new RegExp('/home/' + 'sun/', 'g')],
];
const envFiles = []; const envRuleTotals = {};
for (const f of p1Files) {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  const ruleCounts = {}; let n = 0;
  for (const [ruleName, re] of envPathRules) {
    re.lastIndex = 0; const found = (t.match(re) || []).length;
    if (found > 0) { ruleCounts[ruleName] = found; n += found; envRuleTotals[ruleName] = (envRuleTotals[ruleName] || 0) + found; }
  }
  if (n > 0) envFiles.push({ file: path.relative(ROOT, f), matches: n, ruleCounts });
}
lines.push('P1 full user-path occurrences (path disclosure, NOT secrets): ' + envFiles.length + ' files; rule totals ' + JSON.stringify(envRuleTotals));
for (const e of envFiles.slice(0, 30)) lines.push('  TESTPATH ' + e.file + ' x' + e.matches + ' ' + JSON.stringify(e.ruleCounts));

// Short/hex evidence notes: P1 intentionally carries session UUIDs and HAP/file SHA-256,
// plus %TEMP% fixture paths. Count only (no secret matching).
let hex40 = 0; const hexFiles = new Set();
for (const f of p1Files) {
  let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
  const m = t.match(/\b[0-9a-fA-F]{40,}\b/g) || [];
  if (m.length) { hex40 += m.length; hexFiles.add(path.relative(ROOT, f)); }
}
lines.push('P1 40+ hex literals: ' + hex40 + ' in ' + hexFiles.size + ' files (expected: HAP/file SHA-256 in manifests/facts; no known secret matched separately)');

// Duplicate evidence map (byte-identical content is allowed, but must not be presented as an independent capture).
const crypto = require('crypto');
const allP1Artifacts = [];
for (const d of P1_DIRS) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isFile() && /\.(jpe?g|txt)$/i.test(e.name)) allP1Artifacts.push(path.join(d, e.name));
  }
  for (const sub of ['screenshots', 'ui']) {
    const sd = path.join(d, sub);
    for (const e of fs.readdirSync(sd, { withFileTypes: true })) if (e.isFile()) allP1Artifacts.push(path.join(sd, e.name));
  }
}
const byHash = new Map();
for (const f of allP1Artifacts) {
  const h = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  if (!byHash.has(h)) byHash.set(h, []);
  byHash.get(h).push(path.relative(ROOT, f));
}
const dupGroups = [...byHash.entries()].filter(([, v]) => v.length > 1 && v.some((x) => /screenshots/.test(x))).map(([h, v]) => ({ sha256: h, files: v }));
lines.push('byte-identical screenshot groups across P1 dirs: ' + dupGroups.length);
for (const g of dupGroups) lines.push('  DUP ' + g.sha256.slice(0, 12) + ' ' + g.files.join(' | '));

const pass = hits.length === 0 && ph.length === 0 && envFiles.length === 0 && screenSecretHits === 0;
lines.push('pass: ' + pass);

const outJson = {
  generatedAt: new Date().toISOString(),
  scannedRepoTextFiles: files.length,
  p1TextFiles: p1Files.length,
  p1ScreenshotFiles: p1Screens.length,
  runtimeDirs: runtimeDirs.map((d) => path.basename(d)),
  knownSecrets: secrets.size,
  knownSecretKinds: kinds,
  knownSecretHits: hits.length,
  screenshotSecretHits: screenSecretHits,
  highRiskMatches: ph.length,
  pathRuleTotals: envRuleTotals,
  p1FilesWithFullUserPath: envFiles.map((e) => e.file),
  hex40Literals: hex40,
  hex40Files: [...hexFiles],
  duplicateScreenshotGroups: dupGroups,
  pass,
};
fs.writeFileSync(path.join(OUT, 'leak-audit-p1-round2.txt'), lines.join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'leak-audit-p1-round2.json'), JSON.stringify(outJson, null, 2) + '\n');
console.log(lines.slice(0, 10).join('\n'));
console.log('known-secret hits:', hits.length, '| high-risk:', ph.length, '| path-disclosure files:', envFiles.length, '| screenshot-secret hits:', screenSecretHits, '| pass:', pass);
for (const h of hits.slice(0, 20)) console.log('  HIT', h.file, '[' + h.kind + ']');
for (const h of ph.slice(0, 20)) console.log('  HIGH', h.file + ':' + h.line, '[' + h.rule + ']');
for (const e of envFiles.slice(0, 20)) console.log('  TESTPATH', e.file, 'x' + e.matches);
for (const g of dupGroups) console.log('  DUP', g.files.join(' | '));
process.exitCode = pass ? 0 : 1;

